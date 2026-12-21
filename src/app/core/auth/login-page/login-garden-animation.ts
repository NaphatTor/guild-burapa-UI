/**
 * หิมะโปรยบนฉากหน้าเข้าสู่ระบบ
 * หยุดเมื่อแท็บถูกซ่อน และเคารพค่าลดการเคลื่อนไหว ยกเว้นเมื่อเปิด preview
 * คืนฟังก์ชันล้าง listener และ animation frame
 */
export function startLoginMotion(scene: HTMLElement, previewMotion = false): () => void {
  const win = scene.ownerDocument.defaultView;
  const canvas = scene.querySelector<HTMLCanvasElement>('canvas.fireflies');
  if (!win || !canvas || typeof win.requestAnimationFrame !== 'function' || /jsdom/i.test(win.navigator.userAgent))
    return () => {};
  let ctx: CanvasRenderingContext2D | null = null;
  try {
    ctx = canvas.getContext('2d');
  } catch (error) {
    console.debug('Login garden canvas context unavailable', error instanceof Error ? error.name : typeof error);
    ctx = null;
  }
  if (!ctx) return () => {};

  const doc = scene.ownerDocument;
  const root = doc.documentElement;
  const art = scene.querySelector<HTMLElement>('.login-art');
  const cleanups: Array<() => void> = [];
  const listen = (
    target: Window | Document | HTMLElement,
    type: string,
    fn: (e: never) => void,
    opts?: AddEventListenerOptions,
  ) => {
    target.addEventListener(type, fn as EventListener, opts);
    cleanups.push(() => target.removeEventListener(type, fn as EventListener, opts));
  };

  // Draw snow at three depths. Near flakes fall faster and have softer edges.
  interface Snowflake {
    x: number;
    y: number;
    radius: number;
    speed: number;
    phase: number;
    depth: number;
    opacity: number;
  }

  const dpr = Math.min(win.devicePixelRatio || 1, 2);
  const reducedMotion = win.matchMedia?.('(prefers-reduced-motion: reduce)');
  const sprites = new Map<string, HTMLCanvasElement>();
  let width = 0;
  let height = 0;
  let flakes: Snowflake[] = [];
  let frame = 0;
  let last = 0;
  let running = true;

  const snowSprite = (near: boolean, light: boolean) => {
    const key = near + ':' + light;
    const cached = sprites.get(key);
    if (cached) return cached;
    const sprite = doc.createElement('canvas');
    sprite.width = sprite.height = 48;
    const painter = sprite.getContext('2d')!;
    const gradient = painter.createRadialGradient(24, 24, 0, 24, 24, 24);
    gradient.addColorStop(0, '#ffffff');
    gradient.addColorStop(near ? 0.22 : 0.52, '#fff9f2');
    gradient.addColorStop(near ? 0.62 : 0.73, light ? 'rgba(111,92,163,.3)' : 'rgba(218,227,255,.42)');
    gradient.addColorStop(1, 'rgba(218,227,255,0)');
    painter.fillStyle = gradient;
    painter.fillRect(0, 0, 48, 48);
    sprites.set(key, sprite);
    return sprite;
  };

  const spawn = (initial: boolean): Snowflake => {
    const depth = Math.random();
    return {
      depth,
      x: Math.random() * (width + 40) - 20,
      y: initial ? Math.random() * height : -12,
      radius: 1.15 + depth ** 2 * 4.7,
      speed: 22 + depth ** 1.6 * 65 + Math.random() * 10,
      phase: Math.random() * Math.PI * 2,
      opacity: 0.6 + Math.random() * 0.34,
    };
  };

  const resize = () => {
    const box = scene.getBoundingClientRect();
    width = box.width;
    height = Math.min(box.height, art?.getBoundingClientRect().height ?? box.height);
    canvas.style.height = `${height}px`;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
    const compact = win.matchMedia('(max-width: 900px), (max-aspect-ratio: 1/1)').matches;
    const area = width * height;
    const count = compact
      ? Math.max(18, Math.min(36, Math.round(area / 6000)))
      : Math.max(52, Math.min(240, Math.round(area / 2600)));
    flakes = Array.from({ length: count }, () => spawn(true)).sort((a, b) => a.depth - b.depth);
  };

  const tick = (time: number) => {
    if (!running) return;
    const dt = Math.min(0.05, (time - last) / 1000 || 0);
    last = time;
    const c = ctx!;
    c.clearRect(0, 0, width, height);
    if (previewMotion || !reducedMotion?.matches) {
      const light = root.dataset['theme'] === 'light';
      for (const flake of flakes) {
        flake.phase += dt * (0.65 + flake.depth);
        flake.x += dt * (9 + 16 * flake.depth + Math.sin(flake.phase) * 12);
        flake.y += dt * flake.speed;
        if (flake.y > height + 12 || flake.x > width + 12) {
          Object.assign(flake, spawn(false));
        }
        const edgeFade = Math.max(0, Math.min(1, (height - flake.y) / 22));
        const entryFade = Math.max(0, Math.min(1, (flake.y + 6) / 18));
        c.globalAlpha = flake.opacity * edgeFade * entryFade;
        const radius = flake.radius;
        c.drawImage(snowSprite(flake.depth > 0.78, light), flake.x - radius, flake.y - radius, radius * 2, radius * 2);
      }
      c.globalAlpha = 1;
    }
    frame = win.requestAnimationFrame(tick);
  };
  resize();
  frame = win.requestAnimationFrame(tick);
  if (typeof ResizeObserver === 'function') {
    const sizeWatch = new ResizeObserver(resize);
    sizeWatch.observe(scene);
    if (art) sizeWatch.observe(art);
    cleanups.push(() => sizeWatch.disconnect());
  } else {
    listen(win, 'resize', resize);
  }
  listen(doc, 'visibilitychange', () => {
    running = !doc.hidden;
    win.cancelAnimationFrame(frame);
    if (running) {
      last = performance.now();
      frame = win.requestAnimationFrame(tick);
    }
  });

  return () => {
    running = false;
    win.cancelAnimationFrame(frame);
    cleanups.forEach((stop) => stop());
  };
}
