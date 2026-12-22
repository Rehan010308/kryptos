import { useEffect, useRef } from 'react';

/** Film grain + vignette over everything. Pure CSS, no canvas, cheap on phones. */
export function Atmosphere() {
  return (
    <>
      <div className="gridlines" aria-hidden />
      <div className="grain" aria-hidden />
      <div className="vignette" aria-hidden />
    </>
  );
}

/** A red ring that trails the pointer on mouse/trackpad devices only. */
export function Cursor() {
  const ring = useRef<HTMLDivElement>(null);
  const dot = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const fine = window.matchMedia('(pointer: fine)').matches;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!fine || reduce) return;
    let x = -100, y = -100, rx = -100, ry = -100, raf = 0;

    /*
     * The button currently being pulled. Held so it can be released the
     * moment the pointer leaves its reach, rather than on its own mouseout —
     * a button that keeps its lean after you have walked away looks broken.
     */
    let pulled: HTMLElement | null = null;
    const REACH = 64;     // px beyond the button's own box
    const PULL = 7;       // px at the very edge of reach

    const release = () => {
      if (!pulled) return;
      pulled.style.setProperty('--px', '0');
      pulled.style.setProperty('--py', '0');
      pulled = null;
    };

    /** The nearest button whose box the pointer is within REACH of. */
    const magnetise = (e: PointerEvent) => {
      const t = e.target as HTMLElement | null;
      let el = t?.closest<HTMLElement>('.btn') ?? null;
      if (!el) {
        // nothing under the pointer, but something may still be in reach
        let best = Infinity;
        for (const b of document.querySelectorAll<HTMLElement>('.btn')) {
          const r = b.getBoundingClientRect();
          if (!r.width) continue;
          const dx = Math.max(r.left - e.clientX, 0, e.clientX - r.right);
          const dy = Math.max(r.top - e.clientY, 0, e.clientY - r.bottom);
          const d = Math.hypot(dx, dy);
          if (d < REACH && d < best) { best = d; el = b; }
        }
      }
      if (!el) { release(); return; }
      if (pulled && pulled !== el) release();
      pulled = el;
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      // falls off with distance from the centre, so the lean eases out
      const fall = Math.max(0, 1 - Math.hypot(e.clientX - cx, e.clientY - cy) / (Math.max(r.width, r.height) / 2 + REACH));
      el.style.setProperty('--px', String(((e.clientX - cx) / (r.width / 2)) * PULL * fall));
      el.style.setProperty('--py', String(((e.clientY - cy) / (r.height / 2)) * PULL * fall));
    };

    const onMove = (e: PointerEvent) => {
      x = e.clientX;
      y = e.clientY;
      const t = e.target as HTMLElement | null;
      const interactive = !!t?.closest('a, button, [role="button"], input, select, textarea, label, [data-cursor]');
      ring.current?.classList.toggle('is-active', interactive);
      magnetise(e);
    };
    const loop = () => {
      rx += (x - rx) * 0.2;
      ry += (y - ry) * 0.2;
      if (ring.current) ring.current.style.transform = `translate3d(${rx}px, ${ry}px, 0)`;
      if (dot.current) dot.current.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      raf = requestAnimationFrame(loop);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    raf = requestAnimationFrame(loop);
    return () => {
      window.removeEventListener('pointermove', onMove);
      release();
      cancelAnimationFrame(raf);
    };
  }, []);
  return (
    <div className="hidden [@media(pointer:fine)]:block" aria-hidden>
      <div ref={ring} className="cursor-ring" />
      <div ref={dot} className="cursor-dot" />
    </div>
  );
}
