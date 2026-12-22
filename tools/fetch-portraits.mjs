/**
 * Downloads the official TED talk stills for the speaker directory into
 * public/speakers/. Run once: `node tools/fetch-portraits.mjs`.
 * Source URLs are the og:image of each talk page on ted.com.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, '..', 'public', 'speakers');

const SHOTS = [
  ['simon-sinek', 'https://pi.tedcdn.com/r/pe.tedcdn.com/images/ted/04916ee6e81065c8333e6546184af512eee37bbe_2880x1620.jpg'],
  ['brene-brown', 'https://pi.tedcdn.com/r/talkstar-photos.s3.amazonaws.com/uploads/9595cdc1-fd8e-4aa1-863a-2c6641ae3cbb/BreneBrown_2010X-embed.jpg'],
  ['ken-robinson', 'https://pi.tedcdn.com/r/pe.tedcdn.com/images/ted/6b6eb940bceab359ca676a9b486aae475c1df883_2880x1620.jpg'],
  ['amy-cuddy', 'https://pi.tedcdn.com/r/talkstar-photos.s3.amazonaws.com/uploads/8ff886f0-7953-4f9b-8726-1ce98cae10c6/AmyCuddy_2012G-embed.jpg'],
  ['pranav-mistry', 'https://pi.tedcdn.com/r/pe.tedcdn.com/images/ted/565a3ead73aaf1781d6eff7a25615cd3de7920cf_2880x1620.jpg'],
  ['jill-bolte-taylor', 'https://pi.tedcdn.com/r/pe.tedcdn.com/images/ted/eefe30d20338d800bdc70a09dc0f6007e7355a74_2880x1620.jpg'],
  ['tim-urban', 'https://pi.tedcdn.com/r/talkstar-photos.s3.amazonaws.com/uploads/d5d00454-d7aa-434c-8fae-ff2bc97c5f02/TimUrban_2016-embed.jpg'],
  ['julian-treasure', 'https://pi.tedcdn.com/r/talkstar-photos.s3.amazonaws.com/uploads/46964e3c-1231-42b7-9288-671ff9fdde2e/JulianTreasure_2013U-embed.jpg'],
];

await mkdir(out, { recursive: true });
for (const [name, url] of SHOTS) {
  try {
    const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'image/*' }, redirect: 'follow' });
    if (!res.ok) { console.log(`FAIL ${name}: HTTP ${res.status}`); continue; }
    const buf = Buffer.from(await res.arrayBuffer());
    await writeFile(resolve(out, `${name}.jpg`), buf);
    console.log(`ok   ${name}.jpg  ${(buf.length / 1024).toFixed(0)} kB`);
  } catch (e) {
    console.log(`FAIL ${name}: ${e.message}`);
  }
}
