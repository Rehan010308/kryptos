/**
 * THE MISSING IDEA — Google Apps Script backend.
 *
 * Deploy as a web app: Execute as "Me", Who has access "Anyone".
 * All answers, stage text and the speaker path live only on the server
 * (see Config.gs). The website talks to this script with JSON:
 *
 *   POST  { action: 'login' | 'me' | 'stage' | 'submit' | 'hints' | 'revealCurator'
 *                   | 'status' | 'leaderboard' | 'admin*', ... }
 *   GET   ?action=status | leaderboard          (public, cache-friendly)
 *
 * Sheet tabs (created by setupSheets / the "Hunt Control" menu):
 *   Teams: TeamID | PIN | TeamName | S1 | S3 | S4 | S5 | FinalTries | Email (optional)
 *   Log:   Time | TeamID | Stage | Answer | Timestamp | Correct
 *
 * Log "Correct" values: TRUE, FALSE, REPEAT (already solved), LOCKED (stage
 * not unlocked yet), NO_TRIES (final attempts used up), INVALID (unreadable).
 */

var TEAM_HEADERS = ['TeamID', 'PIN', 'TeamName', 'S1', 'S3', 'S4', 'S5', 'FinalTries', 'Email'];
var LOG_HEADERS = ['Time', 'TeamID', 'Stage', 'Answer', 'Timestamp', 'Correct'];
var SOLVE_COL = { 1: 'S1', 3: 'S3', 4: 'S4', 5: 'S5' };
var PUBLIC_GET = { status: true, leaderboard: true };

/* ---------------------------------------------------------------- entry */

function doGet(e) {
  var req = (e && e.parameter) || {};
  if (!PUBLIC_GET[req.action]) return json_(fail_('USE_POST', 'Use POST for this action.'));
  return route_(req);
}

function doPost(e) {
  var req;
  try {
    req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return json_(fail_('BAD_REQUEST', 'The Curator cannot read that.'));
  }
  return route_(req || {});
}

var ROUTES = {
  status: function (req) { return status_(); },
  leaderboard: function (req) { return leaderboard_(); },
  login: login_,
  me: me_,
  stage: stage_,
  hints: hints_,
  submit: submit_,
  revealCurator: revealCurator_,
  adminLogin: adminLogin_,
  adminOverview: adminOverview_,
  adminTeams: adminTeams_,
  adminLogs: adminLogs_,
  adminSetStatus: adminSetStatus_,
  adminSetHint: adminSetHint_,
};

function route_(req) {
  var started = Date.now();
  try {
    var fn = ROUTES[String(req.action || '')];
    if (!fn) return json_(fail_('UNKNOWN_ACTION', 'Unknown action.'));
    var out = fn(req);
    out.serverTime = new Date().toISOString();
    return json_(out);
  } catch (err) {
    if (err && err.isHuntError) return json_(fail_(err.code, err.message, err.extra));
    console.error('route_ ' + req.action + ' failed after ' + (Date.now() - started) + 'ms: ' + (err && err.stack || err));
    return json_(fail_('SERVER_ERROR', "The Curator's machine stuttered. Try again in a moment."));
  }
}

/* ---------------------------------------------------------- helpers */

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function fail_(code, message, extra) {
  var o = { ok: false, error: code, message: message };
  if (extra) for (var k in extra) o[k] = extra[k];
  return o;
}

function huntError_(code, message, extra) {
  var e = new Error(message);
  e.isHuntError = true;
  e.code = code;
  e.extra = extra;
  return e;
}

function norm_(s) {
  return String(s == null ? '' : s).toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function normPin_(p) {
  var d = String(p == null ? '' : p).replace(/\D/g, '');
  return d ? ('0000' + d).slice(-4) : '';
}

function normTeamId_(id) {
  return String(id == null ? '' : id).trim().toUpperCase();
}

function iso_(v) {
  if (v instanceof Date) return isNaN(v.getTime()) ? '' : v.toISOString();
  return String(v == null ? '' : v).trim();
}

function hex_(bytes) {
  return bytes.map(function (b) { return ('0' + ((b + 256) % 256).toString(16)).slice(-2); }).join('');
}

function sha256Hex_(s) {
  return hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8));
}

function safeEqual_(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  var r = 0;
  for (var i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

function pick_(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

var props_cache_ = null;
function props_() {
  if (!props_cache_) props_cache_ = PropertiesService.getScriptProperties().getProperties();
  return props_cache_;
}
function setProp_(k, v) {
  PropertiesService.getScriptProperties().setProperty(k, String(v));
  props_cache_ = null;
}

function secret_(name) {
  var v = props_()[name];
  if (v) return v;
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    props_cache_ = null;
    v = props_()[name];
    if (!v) {
      v = Utilities.getUuid() + Utilities.getUuid();
      setProp_(name, v);
    }
    return v;
  } finally {
    lock.releaseLock();
  }
}

function cache_() { return CacheService.getScriptCache(); }

function cacheIncr_(key, ttlSeconds) {
  var c = cache_();
  var n = Number(c.get(key) || 0) + 1;
  c.put(key, String(n), ttlSeconds);
  return n;
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(CONFIG.LOCK_WAIT_MS)) {
    throw huntError_('BUSY', 'Too many detectives at the door. Try again in a few seconds.');
  }
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

/* ----------------------------------------------------------- sheets */

function ss_() {
  return CONFIG.SPREADSHEET_ID ? SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
}

function sheet_(name) {
  var sh = ss_().getSheetByName(name);
  if (!sh) throw new Error('Missing sheet tab "' + name + '". Run setupSheets().');
  return sh;
}

/** Reads the Teams tab into objects. fresh=true bypasses the short cache (use inside locks). */
function readTeams_(fresh) {
  if (!fresh) {
    var cached = cache_().get('teams');
    if (cached) {
      try { return JSON.parse(cached); } catch (e) { /* fall through */ }
    }
  }
  var sh = sheet_('Teams');
  var values = sh.getDataRange().getValues();
  var header = values[0].map(function (h) { return String(h).trim(); });
  var col = {};
  header.forEach(function (h, i) { col[h] = i; });
  ['TeamID', 'PIN', 'TeamName', 'S1', 'S3', 'S4', 'S5', 'FinalTries'].forEach(function (h) {
    if (col[h] == null) throw new Error('Teams tab is missing the "' + h + '" column.');
  });
  var teams = [];
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    var id = normTeamId_(row[col.TeamID]);
    if (!id) continue;
    teams.push({
      row: r + 1,
      id: id,
      pin: normPin_(row[col.PIN]),
      name: String(row[col.TeamName] || id).trim(),
      s1: iso_(row[col.S1]),
      s3: iso_(row[col.S3]),
      s4: iso_(row[col.S4]),
      s5: iso_(row[col.S5]),
      tries: Number(row[col.FinalTries] || 0) || 0,
    });
  }
  var data = { col: col, teams: teams };
  try { cache_().put('teams', JSON.stringify(data), CONFIG.TEAMS_CACHE_SECONDS); } catch (e) { /* too big to cache: fine */ }
  return data;
}

function invalidateTeams_() {
  cache_().removeAll(['teams', 'leaderboard']);
}

function findTeam_(data, id) {
  id = normTeamId_(id);
  for (var i = 0; i < data.teams.length; i++) if (data.teams[i].id === id) return data.teams[i];
  return null;
}

function writeCell_(data, team, header, value) {
  var c = data.col[header];
  var sh = sheet_('Teams');
  var range = sh.getRange(team.row, c + 1);
  if (typeof value === 'string') range.setNumberFormat('@');
  range.setValue(value);
}

function log_(teamId, stage, answer, timestamp, correct) {
  try {
    sheet_('Log').appendRow([new Date().toISOString(), teamId, stage, String(answer || '').slice(0, 200), timestamp || '', correct]);
  } catch (e) {
    console.error('log_ failed: ' + e);
  }
}

/* -------------------------------------------------------- hunt state */

function status_() {
  var p = props_();
  var mode = String(p.HUNT_STATUS || 'AUTO').toUpperCase();
  var launchAt = p.LAUNCH_AT || CONFIG.DEFAULT_LAUNCH_AT;
  var launchMs = Date.parse(launchAt);
  if (isNaN(launchMs)) launchMs = Date.parse(CONFIG.DEFAULT_LAUNCH_AT);
  var now = Date.now();
  var state;
  if (mode === 'LIVE') state = 'live';
  else if (mode === 'PAUSED') state = 'paused';
  else if (mode === 'ENDED') state = 'ended';
  else state = now >= launchMs ? 'live' : 'scheduled';
  var openedAt = launchMs;
  if (mode === 'LIVE' && p.LIVE_SINCE && Date.parse(p.LIVE_SINCE) < launchMs) openedAt = Date.parse(p.LIVE_SINCE);
  return {
    ok: true,
    state: state,
    mode: mode,
    launchAt: new Date(launchMs).toISOString(),
    openedAt: new Date(openedAt).toISOString(),
    eventName: CONFIG.EVENT_NAME,
  };
}

function requireLive_() {
  var s = status_();
  if (s.state === 'live') return s;
  if (s.state === 'scheduled') throw huntError_('NOT_LIVE', 'Not yet. The trail opens at launch.', { launchAt: s.launchAt });
  if (s.state === 'paused') throw huntError_('PAUSED', 'The Curator has paused the hunt. Hold on to your answers.');
  throw huntError_('ENDED', 'The hunt is over. The idea has already found its way home.');
}

function unlockedStages_(t) {
  var u = [1];
  if (t.s1) u.push(2, 3);
  if (t.s3) u.push(4);
  if (t.s4) u.push(5);
  return u;
}

function solvedAt_(t, stage) {
  if (stage === 0) return 'start';
  if (stage === 2) return t.s1;
  return t['s' + stage] || '';
}

function rankOf_(data, team) {
  if (!team.s5) return null;
  var rank = 1;
  data.teams.forEach(function (o) {
    if (o.id !== team.id && o.s5 && (o.s5 < team.s5 || (o.s5 === team.s5 && o.row < team.row))) rank++;
  });
  return rank;
}

function teamState_(data, t) {
  var fragments = [];
  [1, 3, 4, 5].forEach(function (s) {
    if (solvedAt_(t, s)) {
      FRAGMENTS[s].forEach(function (f) { fragments.push({ stage: s, label: f.label, value: f.value }); });
    }
  });
  return {
    teamId: t.id,
    teamName: t.name,
    solved: { 1: t.s1 || null, 3: t.s3 || null, 4: t.s4 || null, 5: t.s5 || null },
    unlocked: unlockedStages_(t),
    fragments: fragments,
    finalTriesLeft: Math.max(0, CONFIG.FINAL_MAX_TRIES - t.tries),
    finish: t.s5 ? { at: t.s5, rank: rankOf_(data, t), teamName: t.name, word: FINAL.word, lines: FINAL.success } : null,
  };
}

/* ---------------------------------------------------------- sessions */

function sign_(payload) {
  var sig = Utilities.computeHmacSha256Signature(payload, secret_('SESSION_SECRET'));
  return Utilities.base64EncodeWebSafe(sig).replace(/=+$/, '');
}

function makeToken_(type, subject, fingerprint, hours) {
  var exp = Date.now() + hours * 3600 * 1000;
  var payload = [type, subject, exp, fingerprint, Utilities.getUuid().slice(0, 8)].join('|');
  var body = Utilities.base64EncodeWebSafe(payload, Utilities.Charset.UTF_8).replace(/=+$/, '');
  return body + '.' + sign_(payload);
}

function readToken_(token, type) {
  token = String(token || '');
  var dot = token.indexOf('.');
  if (dot < 1) return null;
  var body = token.slice(0, dot);
  var sig = token.slice(dot + 1);
  var payload;
  try {
    var padded = body + '===='.slice(0, (4 - body.length % 4) % 4);
    payload = Utilities.newBlob(Utilities.base64DecodeWebSafe(padded)).getDataAsString();
  } catch (e) {
    return null;
  }
  if (!safeEqual_(sign_(payload), sig)) return null;
  var parts = payload.split('|');
  if (parts[0] !== type || Number(parts[2]) < Date.now()) return null;
  return { subject: parts[1], fingerprint: parts[3] };
}

function pinFingerprint_(pin) {
  return sha256Hex_(secret_('SESSION_SECRET') + ':' + pin).slice(0, 12);
}

/** Verifies the session token and returns { data, team }. Revoked if the PIN changes. */
function requireTeam_(req, fresh) {
  var s = readToken_(req.token, 'T');
  if (!s) throw huntError_('AUTH', 'Your session has expired. Log in again with your Team ID and PIN.');
  var data = readTeams_(fresh);
  var team = findTeam_(data, s.subject);
  if (!team || !safeEqual_(pinFingerprint_(team.pin), s.fingerprint)) {
    throw huntError_('AUTH', 'Your session is no longer valid. Log in again.');
  }
  return { data: data, team: team };
}

function login_(req) {
  var id = normTeamId_(req.teamId);
  var pin = normPin_(req.pin);
  if (!id || pin.length !== 4) return fail_('BAD_LOGIN', 'Enter your Team ID and four-digit PIN.');
  var key = 'lf:' + id;
  var fails = Number(cache_().get(key) || 0);
  if (fails >= CONFIG.LOGIN_MAX_FAILS) {
    return fail_('LOCKED_OUT', 'Too many wrong PINs. This Team ID is locked for ' + CONFIG.LOGIN_LOCK_MINUTES + ' minutes.');
  }
  var data = readTeams_(false);
  var team = findTeam_(data, id);
  if (!team || !team.pin || !safeEqual_(team.pin, pin)) {
    cacheIncr_(key, CONFIG.LOGIN_LOCK_MINUTES * 60);
    return fail_('BAD_LOGIN', "The Curator doesn't recognise that Team ID and PIN.");
  }
  cache_().remove(key);
  return {
    ok: true,
    token: makeToken_('T', team.id, pinFingerprint_(team.pin), CONFIG.SESSION_HOURS),
    state: teamState_(data, team),
    status: status_(),
  };
}

function me_(req) {
  var ctx = requireTeam_(req);
  return { ok: true, state: teamState_(ctx.data, ctx.team), status: status_() };
}

/* ------------------------------------------------------- stage access */

function speakerPath_() {
  var p = props_().SPEAKER_PATH;
  var path = p ? String(p).split(',') : CONFIG.SPEAKER_PATH;
  return path.map(function (s) { return String(s).trim(); }).filter(String);
}

function videoUrl_() {
  return props_().VIDEO_URL || CONFIG.VIDEO_URL || '';
}

function stage_(req) {
  var ctx = requireTeam_(req);
  var stage = Number(req.stage);
  var st = status_();
  if (st.state === 'scheduled') return fail_('NOT_LIVE', 'Not yet. The trail opens at launch.', { launchAt: st.launchAt });
  if (unlockedStages_(ctx.team).indexOf(stage) < 0) return fail_('LOCKED', 'This door is still locked. Finish what came before it.');
  var content;
  if (stage === 1) content = PUZZLES[1];
  else if (stage === 2 || stage === 3) content = { title: PUZZLES[2].title, videoUrl: videoUrl_(), caption: PUZZLES[2].caption, prompt: PUZZLES[2].prompt };
  else if (stage === 4) {
    var path = speakerPath_();
    var salt = secret_('PATH_SALT');
    content = {
      pathLength: path.length,
      pathSalt: salt,
      pathHash: sha256Hex_(salt + '|' + path.join('|')),
      card: ctx.team.s4 ? PUZZLES[4] : null,
    };
  } else if (stage === 5) content = PUZZLES[5];
  else return fail_('BAD_STAGE', 'There is no such door.');
  return { ok: true, stage: stage, content: content, state: teamState_(ctx.data, ctx.team), status: st };
}

function revealCurator_(req) {
  var ctx = requireTeam_(req);
  if (!ctx.team.s3) return fail_('LOCKED', 'This door is still locked. Finish what came before it.');
  var n = cacheIncr_('rv:' + ctx.team.id, 600);
  if (n > 40) return fail_('SLOW_DOWN', 'Slow down. I never clicked that fast.');
  var path = speakerPath_();
  var given = (req.path || []).map(String);
  if (given.join('|') !== path.join('|')) return fail_('WRONG_PATH', 'Not the way I walked it.');
  return { ok: true, card: PUZZLES[4] };
}

/* ------------------------------------------------------------- hints */

function hintOverrides_() {
  try { return JSON.parse(props_().HINT_OVERRIDES || '{}'); } catch (e) { return {}; }
}

/** Stage open times: when the first team could see that stage. */
function stageOpenTimes_(data) {
  var st = status_();
  function earliest(key) {
    var m = '';
    data.teams.forEach(function (t) { if (t[key] && (!m || t[key] < m)) m = t[key]; });
    return m ? Date.parse(m) : null;
  }
  return {
    1: st.state === 'scheduled' ? null : Date.parse(st.openedAt),
    3: earliest('s1'),
    4: earliest('s3'),
    5: earliest('s4'),
  };
}

function hintList_(data) {
  var opens = stageOpenTimes_(data);
  var ov = hintOverrides_();
  var now = Date.now();
  return HINTS.map(function (h) {
    var o = ov[h.id] || {};
    var mode = o.mode || 'auto';
    var releaseAt = opens[h.stage] != null ? opens[h.stage] + h.minutes * 60000 : null;
    var released = mode === 'released' || (mode === 'auto' && releaseAt != null && now >= releaseAt);
    return {
      id: h.id, stage: h.stage, level: h.level, minutes: h.minutes,
      text: o.text || h.text, mode: mode,
      releaseAt: releaseAt ? new Date(releaseAt).toISOString() : null,
      released: released,
    };
  });
}

function hints_(req) {
  var ctx = requireTeam_(req);
  var stage = Number(req.stage);
  if (unlockedStages_(ctx.team).indexOf(stage) < 0) return fail_('LOCKED', 'This door is still locked.');
  if (status_().state === 'scheduled') return { ok: true, hints: [], nextAt: null };
  var list = hintList_(ctx.data).filter(function (h) { return h.stage === stage; });
  var nextAt = null;
  list.forEach(function (h) {
    if (!h.released && h.mode === 'auto' && h.releaseAt && (!nextAt || h.releaseAt < nextAt)) nextAt = h.releaseAt;
  });
  return {
    ok: true,
    hints: list.filter(function (h) { return h.released; }).map(function (h) { return { level: h.level, text: h.text }; }),
    nextAt: nextAt,
  };
}

/* ------------------------------------------------------------ submit */

/** Accepts 1:27, 01:27, 0:01:27, 87, 87s, 87 seconds, 1m27s, 1 min 27 sec, 1.27. Returns seconds or NaN. */
function parseTimestamp_(raw) {
  var s = String(raw == null ? '' : raw).trim().toLowerCase().replace(/\s+/g, ' ');
  if (!s) return NaN;
  var m;
  if ((m = s.match(/^(\d{1,2}):(\d{1,2}):(\d{1,2}(?:\.\d+)?)$/))) return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  if ((m = s.match(/^(\d{1,3}):(\d{1,2}(?:\.\d+)?)$/))) return Number(m[1]) * 60 + Number(m[2]);
  if ((m = s.match(/^(\d{1,3}) ?m(?:in(?:ute)?s?)? ?(\d{1,2}(?:\.\d+)?) ?s?(?:ec(?:ond)?s?)?$/))) return Number(m[1]) * 60 + Number(m[2]);
  if ((m = s.match(/^(\d{1,2})\.(\d{2})$/)) && Number(m[2]) < 60) return Number(m[1]) * 60 + Number(m[2]);
  if ((m = s.match(/^(\d{1,4}(?:\.\d+)?) ?(?:s|sec|secs|second|seconds)?$/))) return Number(m[1]);
  return NaN;
}

function nearMiss_(stage, normalized) {
  var list = NEAR_MISSES[stage] || [];
  for (var i = 0; i < list.length; i++) {
    var n = list[i];
    if (n.exact && n.exact === normalized) return n.reply;
    if (n.pattern && new RegExp(n.pattern).test(normalized)) return n.reply;
  }
  return null;
}

function submit_(req) {
  var stage = Number(req.stage);
  if (!SOLVE_COL[stage]) return fail_('BAD_STAGE', 'There is no such door.');
  var ctx = requireTeam_(req);
  var team = ctx.team;
  requireLive_();

  var answer = String(req.answer == null ? '' : req.answer).slice(0, 200);
  var normalized = norm_(answer);
  if (!normalized) return fail_('EMPTY', 'Say something. I am listening.');

  // Duplicate request protection: the same requestId returns the same response.
  var reqKey = req.requestId ? 'rq:' + team.id + ':' + String(req.requestId).slice(0, 64) : null;
  if (reqKey) {
    var prev = cache_().get(reqKey);
    if (prev) return JSON.parse(prev);
  }
  if (cacheIncr_('rl:' + team.id + ':' + Math.floor(Date.now() / 60000), 120) > CONFIG.SUBMIT_MAX_PER_MINUTE) {
    return fail_('SLOW_DOWN', 'Slow down. Guessing fast is still guessing.');
  }

  var out = stage === 5 ? submitFinal_(ctx, answer, normalized, req.time) : submitStage_(ctx, stage, answer, normalized);
  if (reqKey) {
    try { cache_().put(reqKey, JSON.stringify(out), 600); } catch (e) { /* ignore */ }
  }
  return out;
}

function submitStage_(ctx, stage, answer, normalized) {
  var cfg = STAGES[stage];
  var team = ctx.team;
  if (!solvedAt_(team, cfg.needs)) {
    log_(team.id, stage, answer, '', 'LOCKED');
    return fail_('LOCKED', 'You skipped a door. Go back.');
  }
  if (solvedAt_(team, stage)) {
    log_(team.id, stage, answer, '', 'REPEAT');
    return { ok: true, correct: true, repeat: true, message: cfg.success, next: cfg.next, state: teamState_(ctx.data, team) };
  }
  var correct = cfg.answers.indexOf(normalized) >= 0;
  if (!correct) {
    log_(team.id, stage, answer, '', false);
    return { ok: true, correct: false, message: [nearMiss_(stage, normalized) || pick_(GENERIC_WRONG)] };
  }
  var result = withLock_(function () {
    var data = readTeams_(true);
    var fresh = findTeam_(data, team.id);
    if (!solvedAt_(fresh, cfg.needs)) return { locked: true };
    if (solvedAt_(fresh, stage)) return { data: data, team: fresh, repeat: true };
    var ts = new Date().toISOString();
    writeCell_(data, fresh, SOLVE_COL[stage], ts);
    fresh['s' + stage] = ts;
    invalidateTeams_();
    return { data: data, team: fresh };
  });
  if (result.locked) {
    log_(team.id, stage, answer, '', 'LOCKED');
    return fail_('LOCKED', 'You skipped a door. Go back.');
  }
  log_(team.id, stage, answer, '', result.repeat ? 'REPEAT' : true);
  return {
    ok: true, correct: true, repeat: !!result.repeat, message: cfg.success, next: cfg.next,
    solvedAt: result.team['s' + stage], state: teamState_(result.data, result.team),
  };
}

function submitFinal_(ctx, answer, normalized, timeRaw) {
  var team = ctx.team;
  if (!team.s4) {
    log_(team.id, 5, answer, timeRaw, 'LOCKED');
    return fail_('LOCKED', 'You skipped a door. Go back.');
  }
  var seconds = parseTimestamp_(timeRaw);
  if (isNaN(seconds)) {
    log_(team.id, 5, answer, timeRaw, 'INVALID');
    return fail_('BAD_TIME', 'Give me the moment as minutes:seconds, for example 0:42. This did not cost you an attempt.');
  }
  var correct = normalized === FINAL.word && Math.abs(seconds - FINAL.seconds) <= CONFIG.FINAL_TOLERANCE_SECONDS;

  var result = withLock_(function () {
    var data = readTeams_(true);
    var fresh = findTeam_(data, team.id);
    if (!fresh.s4) return { code: 'LOCKED' };
    if (fresh.s5) return { code: 'REPEAT', data: data, team: fresh };
    if (fresh.tries >= CONFIG.FINAL_MAX_TRIES) return { code: 'NO_TRIES', data: data, team: fresh };
    fresh.tries += 1;
    writeCell_(data, fresh, 'FinalTries', fresh.tries);
    if (correct) {
      // Strictly increasing finish times: no two teams can share a millisecond.
      var latest = 0;
      data.teams.forEach(function (o) { if (o.s5) latest = Math.max(latest, Date.parse(o.s5)); });
      var ts = new Date(Math.max(Date.now(), latest + 1)).toISOString();
      writeCell_(data, fresh, 'S5', ts);
      fresh.s5 = ts;
    }
    invalidateTeams_();
    return { code: correct ? 'SOLVED' : 'WRONG', data: data, team: fresh };
  });

  if (result.code === 'LOCKED') {
    log_(team.id, 5, answer, timeRaw, 'LOCKED');
    return fail_('LOCKED', 'You skipped a door. Go back.');
  }
  if (result.code === 'REPEAT') {
    log_(team.id, 5, answer, timeRaw, 'REPEAT');
    var st = teamState_(result.data, result.team);
    return { ok: true, correct: true, repeat: true, message: FINAL.success, finish: st.finish, state: st };
  }
  if (result.code === 'NO_TRIES') {
    log_(team.id, 5, answer, timeRaw, 'NO_TRIES');
    return fail_('NO_TRIES', 'You have used all ' + CONFIG.FINAL_MAX_TRIES + ' attempts. The idea stays with me.', { state: teamState_(result.data, result.team) });
  }
  log_(team.id, 5, answer, timeRaw, result.code === 'SOLVED');
  var state = teamState_(result.data, result.team);
  if (result.code === 'SOLVED') {
    return { ok: true, correct: true, message: FINAL.success, finish: state.finish, state: state };
  }
  var reply;
  if (normalized === FINAL.word) reply = "Right word, wrong moment. Show me you didn't guess.";
  else reply = nearMiss_(5, normalized) || pick_(GENERIC_WRONG);
  var left = state.finalTriesLeft;
  return {
    ok: true, correct: false, state: state,
    message: [reply, left === 1 ? 'One attempt left.' : left + ' attempts left.'],
  };
}

/* -------------------------------------------------------- leaderboard */

function leaderboardRows_(data) {
  var rows = data.teams.map(function (t) {
    var solvedCount = (t.s1 ? 1 : 0) + (t.s3 ? 1 : 0) + (t.s4 ? 1 : 0) + (t.s5 ? 1 : 0);
    var stage = t.s5 ? 5 : t.s4 ? 5 : t.s3 ? 4 : t.s1 ? 3 : 1;
    var last = t.s5 || t.s4 || t.s3 || t.s1 || '';
    return { team: t.name, stage: stage, solved: solvedCount, finished: !!t.s5, finishedAt: t.s5 || null, lastSolveAt: last || null, _row: t.row };
  });
  rows.sort(function (a, b) {
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    if (a.finished) return a.finishedAt < b.finishedAt ? -1 : a.finishedAt > b.finishedAt ? 1 : a._row - b._row;
    if (a.solved !== b.solved) return b.solved - a.solved;
    if (a.lastSolveAt !== b.lastSolveAt) {
      if (!a.lastSolveAt) return 1;
      if (!b.lastSolveAt) return -1;
      return a.lastSolveAt < b.lastSolveAt ? -1 : 1;
    }
    return a._row - b._row;
  });
  return rows.map(function (r, i) {
    return { rank: i + 1, team: r.team, stage: r.stage, solved: r.solved, finished: r.finished, finishedAt: r.finishedAt, lastSolveAt: r.lastSolveAt };
  });
}

function leaderboard_() {
  var c = cache_();
  var hit = c.get('leaderboard');
  if (hit) return JSON.parse(hit);
  var data = readTeams_(false);
  var out = {
    ok: true,
    updatedAt: new Date().toISOString(),
    totalTeams: data.teams.length,
    finishedTeams: data.teams.filter(function (t) { return !!t.s5; }).length,
    rows: leaderboardRows_(data),
    status: status_(),
  };
  try { c.put('leaderboard', JSON.stringify(out), CONFIG.LEADERBOARD_CACHE_SECONDS); } catch (e) { /* too big to cache */ }
  return out;
}

/* -------------------------------------------------------------- admin */

function adminLogin_(req) {
  var hash = props_().ADMIN_PASSWORD_HASH;
  if (!hash) return fail_('ADMIN_NOT_SET', 'No organiser password is set. Use Hunt Control -> Set organiser password in the sheet.');
  var fails = Number(cache_().get('alf') || 0);
  if (fails >= CONFIG.ADMIN_MAX_FAILS) return fail_('LOCKED_OUT', 'Too many attempts. Organiser login is locked for 15 minutes.');
  var given = sha256Hex_(secret_('ADMIN_SALT') + ':' + String(req.password || ''));
  if (!safeEqual_(given, hash)) {
    cacheIncr_('alf', 900);
    return fail_('BAD_LOGIN', 'Wrong organiser password.');
  }
  cache_().remove('alf');
  return { ok: true, token: makeToken_('A', 'organiser', hash.slice(0, 12), CONFIG.ADMIN_SESSION_HOURS) };
}

function requireAdmin_(req) {
  var s = readToken_(req.token, 'A');
  var hash = props_().ADMIN_PASSWORD_HASH || '';
  if (!s || !hash || !safeEqual_(s.fingerprint, hash.slice(0, 12))) {
    throw huntError_('AUTH', 'Organiser session expired. Log in again.');
  }
}

function readLog_() {
  var sh = sheet_('Log');
  var last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, LOG_HEADERS.length).getValues().map(function (r) {
    return { time: iso_(r[0]), teamId: String(r[1]), stage: Number(r[2]) || r[2], answer: String(r[3]), timestamp: iso_(r[4]), correct: String(r[5]).toUpperCase() };
  });
}

function adminOverview_(req) {
  requireAdmin_(req);
  var data = readTeams_(true);
  var logs = readLog_();
  var names = {};
  data.teams.forEach(function (t) { names[t.id] = t.name; });
  var activeSince = new Date(Date.now() - CONFIG.ACTIVE_WINDOW_MINUTES * 60000).toISOString();
  var active = {};
  var counts = { correct: 0, incorrect: 0, other: 0 };
  var perStage = {};
  logs.forEach(function (l) {
    if (l.time >= activeSince) active[l.teamId] = true;
    if (l.correct === 'TRUE') counts.correct++;
    else if (l.correct === 'FALSE') counts.incorrect++;
    else counts.other++;
    var k = String(l.stage);
    perStage[k] = perStage[k] || { correct: 0, incorrect: 0 };
    if (l.correct === 'TRUE') perStage[k].correct++;
    else if (l.correct === 'FALSE') perStage[k].incorrect++;
  });
  var finishers = data.teams.filter(function (t) { return t.s5; })
    .sort(function (a, b) { return a.s5 < b.s5 ? -1 : 1; })
    .slice(0, 3)
    .map(function (t, i) { return { rank: i + 1, teamId: t.id, teamName: t.name, at: t.s5 }; });
  var recent = logs.slice(-30).reverse().map(function (l) {
    l.teamName = names[l.teamId] || '';
    return l;
  });
  return {
    ok: true,
    status: status_(),
    totals: {
      registered: data.teams.length,
      active: Object.keys(active).length,
      started: data.teams.filter(function (t) { return t.s1; }).length,
      submissions: logs.length,
      correct: counts.correct,
      incorrect: counts.incorrect,
      other: counts.other,
    },
    stageSolves: {
      1: data.teams.filter(function (t) { return t.s1; }).length,
      3: data.teams.filter(function (t) { return t.s3; }).length,
      4: data.teams.filter(function (t) { return t.s4; }).length,
      5: data.teams.filter(function (t) { return t.s5; }).length,
    },
    perStage: perStage,
    finishers: finishers,
    recent: recent,
    hints: hintList_(data),
    settings: {
      videoUrlSet: !!videoUrl_(),
      speakerPath: speakerPath_(),
      finalMaxTries: CONFIG.FINAL_MAX_TRIES,
    },
  };
}

function adminTeams_(req) {
  requireAdmin_(req);
  var data = readTeams_(true);
  return {
    ok: true,
    teams: data.teams.map(function (t) {
      return {
        teamId: t.id, teamName: t.name, s1: t.s1, s3: t.s3, s4: t.s4, s5: t.s5,
        finalTries: t.tries, rank: rankOf_(data, t),
      };
    }),
  };
}

function adminLogs_(req) {
  requireAdmin_(req);
  var data = readTeams_(false);
  var names = {};
  data.teams.forEach(function (t) { names[t.id] = t.name; });
  var q = String(req.query || '').trim().toLowerCase();
  var logs = readLog_().reverse().map(function (l) { l.teamName = names[l.teamId] || ''; return l; });
  if (q) logs = logs.filter(function (l) { return l.teamId.toLowerCase().indexOf(q) >= 0 || l.teamName.toLowerCase().indexOf(q) >= 0; });
  var offset = Math.max(0, Number(req.offset) || 0);
  var limit = Math.min(20000, Math.max(1, Number(req.limit) || 200));
  return { ok: true, total: logs.length, rows: logs.slice(offset, offset + limit) };
}

function adminSetStatus_(req) {
  requireAdmin_(req);
  var mode = String(req.mode || '').toUpperCase();
  if (['AUTO', 'LIVE', 'PAUSED', 'ENDED'].indexOf(mode) < 0) return fail_('BAD_MODE', 'Mode must be AUTO, LIVE, PAUSED or ENDED.');
  if (req.launchAt) {
    var ms = Date.parse(req.launchAt);
    if (isNaN(ms)) return fail_('BAD_DATE', 'Launch time is not a valid date.');
    setProp_('LAUNCH_AT', new Date(ms).toISOString());
  }
  if (mode === 'LIVE' && !props_().LIVE_SINCE) setProp_('LIVE_SINCE', new Date().toISOString());
  setProp_('HUNT_STATUS', mode);
  cache_().remove('leaderboard');
  return { ok: true, status: status_() };
}

function adminSetHint_(req) {
  requireAdmin_(req);
  var exists = HINTS.some(function (h) { return h.id === req.id; });
  if (!exists) return fail_('BAD_HINT', 'Unknown hint.');
  var mode = String(req.mode || 'auto').toLowerCase();
  if (['auto', 'released', 'hidden'].indexOf(mode) < 0) return fail_('BAD_MODE', 'Mode must be auto, released or hidden.');
  return withLock_(function () {
    props_cache_ = null;
    var ov = hintOverrides_();
    ov[req.id] = { mode: mode };
    if (req.text != null && String(req.text).trim()) ov[req.id].text = String(req.text).trim().slice(0, 500);
    setProp_('HINT_OVERRIDES', JSON.stringify(ov));
    return { ok: true, hints: hintList_(readTeams_(false)) };
  });
}

/* ------------------------------------------------------- sheet setup */

/** Adds the Hunt Control menu to the spreadsheet. */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('Hunt Control')
    .addItem('1. Set up / repair sheet tabs', 'setupSheets')
    .addItem('2. Set organiser password', 'promptAdminPassword')
    .addItem('3. Fill missing Team IDs and PINs', 'generateCredentials')
    .addItem('4. Email credentials to teams', 'emailCredentials')
    .addSeparator()
    .addItem('Sign out every team and organiser', 'rotateSessions')
    .addItem('Reset hunt progress (keeps teams)', 'resetProgress')
    .addToUi();
}

function setupSheets() {
  var ss = ss_();
  var teams = ss.getSheetByName('Teams') || ss.insertSheet('Teams');
  var log = ss.getSheetByName('Log') || ss.insertSheet('Log');
  ensureHeaders_(teams, TEAM_HEADERS);
  ensureHeaders_(log, LOG_HEADERS);
  // Keep PINs with leading zeros and ISO timestamps exactly as written.
  teams.getRange(1, 1, teams.getMaxRows(), 2).setNumberFormat('@');
  teams.getRange(1, 4, teams.getMaxRows(), 4).setNumberFormat('@');
  log.getRange(1, 1, log.getMaxRows(), 1).setNumberFormat('@');
  log.getRange(1, 5, log.getMaxRows(), 1).setNumberFormat('@');
  teams.setFrozenRows(1);
  log.setFrozenRows(1);
  secret_('SESSION_SECRET');
  secret_('PATH_SALT');
  secret_('ADMIN_SALT');
  if (!props_().HUNT_STATUS) setProp_('HUNT_STATUS', 'AUTO');
  try {
    ss.rename('HUNT CONTROL');
    SpreadsheetApp.getUi().alert('HUNT CONTROL is ready. Next: set the organiser password, add teams, then deploy the web app.');
  } catch (e) { /* run from the editor without a UI */ }
}

function ensureHeaders_(sh, headers) {
  var existing = sh.getRange(1, 1, 1, headers.length).getValues()[0];
  headers.forEach(function (h, i) {
    if (String(existing[i]).trim() !== h) sh.getRange(1, i + 1).setValue(h);
  });
  sh.getRange(1, 1, 1, headers.length).setFontWeight('bold');
}

function promptAdminPassword() {
  var ui = SpreadsheetApp.getUi();
  var res = ui.prompt('Organiser password', 'Choose a strong password (at least 10 characters). It is stored only as a salted hash.', ui.ButtonSet.OK_CANCEL);
  if (res.getSelectedButton() !== ui.Button.OK) return;
  var pw = res.getResponseText();
  if (pw.length < 10) { ui.alert('Too short. Use at least 10 characters.'); return; }
  setAdminPassword_(pw);
  ui.alert('Organiser password saved. Existing organiser sessions were signed out.');
}

function setAdminPassword_(pw) {
  setProp_('ADMIN_PASSWORD_HASH', sha256Hex_(secret_('ADMIN_SALT') + ':' + pw));
}

function generateCredentials() {
  var sh = sheet_('Teams');
  var values = sh.getDataRange().getValues();
  var used = {};
  var maxN = 0;
  values.slice(1).forEach(function (r) {
    var id = normTeamId_(r[0]);
    if (id) { used[id] = true; var m = id.match(/(\d+)$/); if (m) maxN = Math.max(maxN, Number(m[1])); }
  });
  var made = 0;
  for (var i = 1; i < values.length; i++) {
    var r = values[i];
    if (!String(r[2]).trim()) continue;
    if (!normTeamId_(r[0])) {
      var id;
      do { maxN++; id = 'TX-' + ('000' + maxN).slice(-3); } while (used[id]);
      used[id] = true;
      sh.getRange(i + 1, 1).setNumberFormat('@').setValue(id);
      made++;
    }
    if (!normPin_(r[1])) {
      sh.getRange(i + 1, 2).setNumberFormat('@').setValue(('000' + Math.floor(Math.random() * 10000)).slice(-4));
    }
  }
  invalidateTeams_();
  try { SpreadsheetApp.getUi().alert('Generated ' + made + ' Team IDs. Teams without a name were skipped.'); } catch (e) { /* editor */ }
}

/** Sends each team its Team ID and PIN, using the optional Email column. Gmail quotas apply. */
function emailCredentials() {
  var data = sheet_('Teams').getDataRange().getValues();
  var header = data[0].map(String);
  var emailCol = header.indexOf('Email');
  if (emailCol < 0) throw new Error('Add an "Email" column to the Teams tab first.');
  var sent = 0;
  for (var i = 1; i < data.length; i++) {
    var r = data[i];
    var email = String(r[emailCol] || '').trim();
    if (!email || !r[0]) continue;
    MailApp.sendEmail({
      to: email,
      subject: 'THE MISSING IDEA: your credentials for ' + CONFIG.EVENT_NAME,
      body: 'Team ' + r[2] + ',\n\nThe closing talk is gone. The Curator left a trail.\n\n' +
        'Team ID: ' + r[0] + '\nPIN: ' + normPin_(r[1]) + '\n\n' +
        'Keep your PIN inside your team. The trail opens at launch. Start at the bridge.\n\n— ' + CONFIG.EVENT_NAME,
    });
    sent++;
  }
  try { SpreadsheetApp.getUi().alert('Sent ' + sent + ' emails. Remaining daily quota: ' + MailApp.getRemainingDailyQuota()); } catch (e) { /* editor */ }
}

function rotateSessions() {
  setProp_('SESSION_SECRET', Utilities.getUuid() + Utilities.getUuid());
  try { SpreadsheetApp.getUi().alert('Every team and organiser has been signed out.'); } catch (e) { /* editor */ }
}

/** Clears S1-S5 and FinalTries (for rehearsals). Does not touch the Log tab. */
function resetProgress() {
  try {
    var ui = SpreadsheetApp.getUi();
    if (ui.alert('Reset all progress?', 'This clears S1, S3, S4, S5 and FinalTries for every team.', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  } catch (e) { /* editor */ }
  var sh = sheet_('Teams');
  var n = sh.getLastRow() - 1;
  if (n > 0) sh.getRange(2, 4, n, 5).clearContent();
  invalidateTeams_();
}
