/**
 * Motion ของหน้าเข้าสู่ระบบ (ตกแต่งอย่างเดียว ไม่แตะข้อมูลหรือฟอร์ม):
 * หิ่งห้อยเรืองแสงลอยบน canvas, พื้นหลังขยับตามเมาส์ (parallax), การ์ดกระจกเอียงเล็กน้อย และแสงส่องตามเคอร์เซอร์
 * ปิดทั้งหมดเมื่อผู้ใช้ขอลดการเคลื่อนไหว ไม่มี canvas ในเบราว์เซอร์ (เช่น jsdom ของ test) หรือแท็บถูกซ่อน
 * คืนฟังก์ชันสำหรับหยุดและเก็บกวาด listener ทั้งหมด
 */
export function startLoginMotion(scene: HTMLElement): () => void {
  const win = scene.ownerDocument.defaultView;
  const canvas = scene.querySelector<HTMLCanvasElement>('canvas.fireflies');
  if (!win || !canvas || typeof win.requestAnimationFrame !== 'function' || /jsdom/i.test(win.navigator.userAgent)) return () => {};
  const reduce = !!win.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (reduce) return () => {};
  let ctx: CanvasRenderingContext2D | null = null;
  try { ctx = canvas.getContext('2d'); } catch { ctx = null; }
  if (!ctx) return () => {};

  const doc = scene.ownerDocument;
  const root = doc.documentElement;
  const art = scene.querySelector<HTMLElement>('.login-art');
  const card = scene.querySelector<HTMLElement>('.login-card');
  const cleanups: Array<() => void> = [];
  const listen = <K extends keyof WindowEventMap>(target: Window | Document, type: K | string, fn: (e: never) => void, opts?: AddEventListenerOptions) => {
    target.addEventListener(type, fn as EventListener, opts);
    cleanups.push(() => target.removeEventListener(type, fn as EventListener, opts));
  };

  /* ---------- fireflies ---------- */
  interface Fly { x: number; y: number; r: number; vx: number; vy: number; ph: number; sp: number; c: string; }
  const dpr = Math.min(win.devicePixelRatio || 1, 2);
  const sprites = new Map<string, HTMLCanvasElement>();
  let width = 0, height = 0, flies: Fly[] = [], frame = 0, last = 0, running = true;

  const isLight = () => root.dataset['theme'] === 'light';
  const palette = () => isLight() ? ['#e79bc6', '#c79be0', '#f0b98a'] : ['#ffd59a', '#f4b3dc', '#d9c2ff'];
  /** วาดดวงไฟเรืองแสงหนึ่งสีเก็บไว้ใช้ซ้ำ (ถูกกว่าการวาด gradient ทุกเฟรม) */
  const sprite = (color: string): HTMLCanvasElement => {
    let s = sprites.get(color);
    if (s) return s;
    s = doc.createElement('canvas'); s.width = s.height = 64;
    const g = s.getContext('2d')!;
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, '#fff'); gr.addColorStop(.12, color); gr.addColorStop(.4, color + '55'); gr.addColorStop(1, color + '00');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    sprites.set(color, s);
    return s;
  };
  const newFly = (anywhere: boolean): Fly => {
    const p = palette();
    return { x: Math.random() * width, y: anywhere ? Math.random() * height : height + 20, r: 3 + Math.random() * 7,
      vx: (Math.random() - .5) * .25, vy: -(.12 + Math.random() * .35), ph: Math.random() * 6.28,
      sp: .01 + Math.random() * .025, c: p[Math.floor(Math.random() * p.length)] };
  };
  const resize = () => {
    const box = scene.getBoundingClientRect();
    width = box.width; height = box.height;
    canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
    ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = Math.round(Math.min(46, width * height / 26000));
    flies = Array.from({ length: count }, () => newFly(true));
  };
  const tick = (t: number) => {
    if (!running) return;
    const dt = Math.min(3, (t - last) / 16.7 || 1); last = t;
    const c = ctx!;
    c.clearRect(0, 0, width, height);
    c.globalCompositeOperation = isLight() ? 'source-over' : 'lighter';
    for (const f of flies) {
      f.ph += f.sp * dt;
      f.x += (f.vx + Math.sin(f.ph * .7) * .25) * dt; f.y += f.vy * dt;
      if (f.y < -20 || f.x < -20 || f.x > width + 20) Object.assign(f, newFly(false));
      c.globalAlpha = .25 + .55 * (.5 + .5 * Math.sin(f.ph * 2));
      const d = f.r * 2;
      c.drawImage(sprite(f.c), f.x - d, f.y - d, d * 2, d * 2);
    }
    c.globalAlpha = 1;
    frame = win.requestAnimationFrame(tick);
  };
  resize();
  frame = win.requestAnimationFrame(tick);
  // The card grows when messages or the registration form appear, so follow the scene's own size.
  if (typeof ResizeObserver === 'function') {
    const sizeWatch = new ResizeObserver(() => resize());
    sizeWatch.observe(scene);
    cleanups.push(() => sizeWatch.disconnect());
  } else {
    listen(win, 'resize', resize);
  }
  listen(doc, 'visibilitychange', () => {
    running = !doc.hidden;
    win.cancelAnimationFrame(frame);
    if (running) { last = performance.now(); frame = win.requestAnimationFrame(tick); }
  });
  // Recolour the fireflies when the theme flips.
  const themeWatch = new MutationObserver(() => flies.forEach((f) => { const p = palette(); f.c = p[Math.floor(Math.random() * p.length)]; }));
  themeWatch.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  cleanups.push(() => themeWatch.disconnect());

  /* ---------- pointer: parallax, card tilt, spotlight (mouse / trackpad only) ---------- */
  if (win.matchMedia?.('(hover: hover) and (pointer: fine)').matches && art && card) {
    let pending = 0, mx = 0, my = 0;
    listen(win, 'pointermove', (e: PointerEvent) => {
      mx = e.clientX; my = e.clientY;
      if (pending) return;
      pending = win.requestAnimationFrame(() => {
        pending = 0;
        const nx = mx / win.innerWidth - .5, ny = my / win.innerHeight - .5;
        art.style.setProperty('--px', `${(-nx * 18).toFixed(1)}px`);
        art.style.setProperty('--py', `${(-ny * 12).toFixed(1)}px`);
        const box = card.getBoundingClientRect();
        const cx = (mx - box.left) / box.width, cy = (my - box.top) / box.height;
        const near = cx > -.15 && cx < 1.15 && cy > -.15 && cy < 1.15;
        card.style.setProperty('--mx', `${(cx * 100).toFixed(1)}%`);
        card.style.setProperty('--my', `${(cy * 100).toFixed(1)}%`);
        card.style.setProperty('--ry', near ? `${((cx - .5) * 4).toFixed(2)}deg` : '0deg');
        card.style.setProperty('--rx', near ? `${((.5 - cy) * 4).toFixed(2)}deg` : '0deg');
      });
    }, { passive: true });
    listen(doc, 'pointerleave', () => { card.style.setProperty('--rx', '0deg'); card.style.setProperty('--ry', '0deg'); });
    cleanups.push(() => win.cancelAnimationFrame(pending));
  }

  return () => {
    running = false;
    win.cancelAnimationFrame(frame);
    cleanups.forEach((stop) => stop());
  };
}
