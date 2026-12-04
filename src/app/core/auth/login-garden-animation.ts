/**
 * Motion ของหน้าเข้าสู่ระบบ (ตกแต่งอย่างเดียว ไม่แตะข้อมูลหรือฟอร์ม):
 * กลีบดอกไม้ร่วง, ดาวสี่แฉกกะพริบ, หิ่งห้อยเรืองแสง, ประกายตามเคอร์เซอร์ และประกายแตกออกเมื่อกดปุ่ม
 * รวมถึงพื้นหลังขยับตามเมาส์ (parallax), การ์ดกระจกเอียงเล็กน้อย และแสงส่องตามเคอร์เซอร์
 * ปิดทั้งหมดเมื่อผู้ใช้ขอลดการเคลื่อนไหว ไม่มี canvas ในเบราว์เซอร์ (เช่น jsdom ของ test) หรือแท็บถูกซ่อน
 * คืนฟังก์ชันสำหรับหยุดและเก็บกวาด listener ทั้งหมด
 */
export function startLoginMotion(scene: HTMLElement): () => void {
  const win = scene.ownerDocument.defaultView;
  const canvas = scene.querySelector<HTMLCanvasElement>('canvas.fireflies');
  if (!win || !canvas || typeof win.requestAnimationFrame !== 'function' || /jsdom/i.test(win.navigator.userAgent))
    return () => {};
  // Reduced motion (Windows "Show animations" off) keeps a gentle twinkle: no petals, drift or pointer effects.
  const gentle = !!win.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let ctx: CanvasRenderingContext2D | null = null;
  try {
    ctx = canvas.getContext('2d');
  } catch {
    ctx = null;
  }
  if (!ctx) return () => {};

  const doc = scene.ownerDocument;
  const root = doc.documentElement;
  const art = scene.querySelector<HTMLElement>('.login-art');
  const card = scene.querySelector<HTMLElement>('.login-card');
  const finePointer = !!win.matchMedia?.('(hover: hover) and (pointer: fine)').matches;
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

  /* ---------- particles ---------- */
  type Kind = 'mote' | 'petal' | 'star' | 'spark';
  interface P {
    kind: Kind;
    x: number;
    y: number;
    vx: number;
    vy: number;
    r: number;
    ph: number;
    sp: number;
    c: string;
    rot: number;
    vr: number;
    life: number;
    decay: number;
  }
  const dpr = Math.min(win.devicePixelRatio || 1, 2);
  const glowSprites = new Map<string, HTMLCanvasElement>();
  let width = 0,
    height = 0,
    ambient: P[] = [],
    sparks: P[] = [],
    frame = 0,
    last = 0,
    running = true;

  const isLight = () => root.dataset['theme'] === 'light';
  const glowColors = () => (isLight() ? ['#ee8fc8', '#c48ee6', '#f3b07e'] : ['#ffd8a0', '#f7b5e0', '#dcc4ff']);
  const petalColors = () => (isLight() ? ['#f19ccb', '#e48cc4', '#f7b8d9'] : ['#f6b7dc', '#f2a2d2', '#fbcde6']);
  const starColor = () => (isLight() ? '#ffffff' : '#fff4fb');
  const pick = (list: string[]) => list[Math.floor(Math.random() * list.length)];

  /** ดวงไฟเรืองแสงหนึ่งสี วาดครั้งเดียวแล้วใช้ซ้ำ (ถูกกว่าการวาด gradient ทุกเฟรม) */
  const glow = (color: string): HTMLCanvasElement => {
    let s = glowSprites.get(color);
    if (s) return s;
    s = doc.createElement('canvas');
    s.width = s.height = 64;
    const g = s.getContext('2d')!;
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, '#fff');
    gr.addColorStop(0.12, color);
    gr.addColorStop(0.4, color + '55');
    gr.addColorStop(1, color + '00');
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    glowSprites.set(color, s);
    return s;
  };
  /** ดาวสี่แฉกมีรัศมีเรืองรอบ ๆ */
  const drawStar = (c: CanvasRenderingContext2D, x: number, y: number, r: number, rot: number, color: string) => {
    c.save();
    c.translate(x, y);
    c.rotate(rot);
    c.drawImage(glow(isLight() ? '#ef9ad0' : '#f7c3ea'), -r * 1.6, -r * 1.6, r * 3.2, r * 3.2);
    c.fillStyle = color;
    c.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4,
        d = i % 2 === 0 ? r : r * 0.22;
      c.lineTo(Math.cos(a) * d, Math.sin(a) * d);
    }
    c.closePath();
    c.fill();
    c.restore();
  };
  /** กลีบดอกไม้ที่พลิกไปมาขณะร่วง */
  const drawPetal = (c: CanvasRenderingContext2D, p: P) => {
    c.save();
    c.translate(p.x, p.y);
    c.rotate(p.rot);
    c.scale(1, 0.55 + 0.45 * Math.abs(Math.sin(p.ph)));
    const g = c.createLinearGradient(-p.r, 0, p.r, 0);
    g.addColorStop(0, p.c);
    g.addColorStop(1, '#fff0f8');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(-p.r, 0);
    c.quadraticCurveTo(0, -p.r * 0.9, p.r, 0);
    c.quadraticCurveTo(0, p.r * 0.9, -p.r, 0);
    c.fill();
    c.restore();
  };

  const spawn = (kind: Kind, anywhere: boolean): P => {
    const base = { ph: Math.random() * 6.28, rot: Math.random() * 6.28, life: 1, decay: 0 };
    if (kind === 'petal')
      return {
        ...base,
        kind,
        x: Math.random() * width,
        y: anywhere ? Math.random() * height : -20,
        vx: 0.15 + Math.random() * 0.45,
        vy: 0.35 + Math.random() * 0.55,
        r: 5 + Math.random() * 6,
        sp: 0.02 + Math.random() * 0.03,
        c: pick(petalColors()),
        vr: (Math.random() - 0.5) * 0.04,
      };
    if (kind === 'star')
      return {
        ...base,
        kind,
        x: Math.random() * width,
        y: Math.random() * height * 0.85,
        vx: 0,
        vy: 0,
        r: 2.5 + Math.random() * 4.5,
        sp: 0.03 + Math.random() * 0.05,
        c: starColor(),
        vr: 0.004,
      };
    return {
      ...base,
      kind: 'mote',
      x: Math.random() * width,
      y: anywhere ? Math.random() * height : height + 20,
      vx: (Math.random() - 0.5) * 0.25,
      vy: -(0.12 + Math.random() * 0.35),
      r: 3 + Math.random() * 6,
      sp: 0.01 + Math.random() * 0.025,
      c: pick(glowColors()),
      vr: 0,
    };
  };
  const resize = () => {
    const box = scene.getBoundingClientRect();
    width = box.width;
    height = box.height;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
    const area = width * height;
    ambient = [
      ...Array.from({ length: Math.round(Math.min(gentle ? 24 : 64, area / 18000)) }, () => spawn('mote', true)),
      ...Array.from({ length: Math.round(gentle ? 0 : Math.min(24, area / 50000)) }, () => spawn('petal', true)),
      ...Array.from({ length: Math.round(Math.min(70, area / 16000)) }, () => spawn('star', true)),
    ];
  };
  /** ประกายเล็ก ๆ ที่จุดหนึ่ง ใช้ทั้งกับเส้นทางเคอร์เซอร์และตอนกดปุ่ม */
  const sparkle = (x: number, y: number, count: number, force: number) => {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * 6.28,
        v = force * (0.3 + Math.random());
      sparks.push({
        kind: 'spark',
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v - force * 0.4,
        r: 2 + Math.random() * 4,
        ph: 0,
        sp: 0,
        c: Math.random() < 0.5 ? starColor() : pick(glowColors()),
        rot: Math.random() * 6.28,
        vr: (Math.random() - 0.5) * 0.2,
        life: 1,
        decay: 0.012 + Math.random() * 0.02,
      });
    }
    if (sparks.length > 360) sparks.splice(0, sparks.length - 260);
  };

  const tick = (t: number) => {
    if (!running) return;
    const dt = Math.min(3, (t - last) / 16.7 || 1);
    last = t;
    const c = ctx!;
    const blend: GlobalCompositeOperation = isLight() ? 'source-over' : 'lighter';
    c.clearRect(0, 0, width, height);
    for (const p of ambient) {
      p.ph += p.sp * dt;
      if (p.kind === 'mote') {
        const md = gentle ? dt * 0.3 : dt;
        p.x += (p.vx + Math.sin(p.ph * 0.7) * 0.25) * md;
        p.y += p.vy * md;
        if (p.y < -20 || p.x < -20 || p.x > width + 20) Object.assign(p, spawn('mote', false));
        c.globalCompositeOperation = blend;
        c.globalAlpha = 0.25 + 0.5 * (0.5 + 0.5 * Math.sin(p.ph * 2));
        const d = p.r * 2;
        c.drawImage(glow(p.c), p.x - d, p.y - d, d * 2, d * 2);
      } else if (p.kind === 'petal') {
        p.x += (p.vx + Math.sin(p.ph) * 0.6) * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        if (p.y > height + 20 || p.x > width + 20)
          Object.assign(p, spawn('petal', false), { x: Math.random() * width * 1.1 - width * 0.1 });
        c.globalCompositeOperation = 'source-over';
        c.globalAlpha = 0.78;
        drawPetal(c, p);
      } else {
        // Stars hold still and twinkle; now and then one reappears somewhere else.
        const tw = Math.max(0, Math.sin(p.ph * 2));
        if (tw < 0.01 && Math.random() < 0.02) Object.assign(p, spawn('star', true));
        c.globalCompositeOperation = blend;
        c.globalAlpha = tw;
        p.rot += p.vr * dt;
        drawStar(c, p.x, p.y, p.r * (0.6 + 0.6 * tw), p.rot, p.c);
        if (tw > 0.5) {
          c.globalAlpha = (tw - 0.5) * 0.9;
          const h = p.r * 4;
          c.drawImage(glow(pick(glowColors())), p.x - h, p.y - h, h * 2, h * 2);
        }
      }
    }
    // ประกายผุดเองรอบ ๆ การ์ด และดาวตกเป็นพัก ๆ
    if (card && Math.random() < (gentle ? 0.04 : 0.12) * dt) {
      const b = card.getBoundingClientRect(),
        o = scene.getBoundingClientRect();
      const edge = Math.random();
      const x = b.left - o.left + (edge < 0.5 ? Math.random() * b.width : edge < 0.75 ? 0 : b.width);
      const y = b.top - o.top + (edge < 0.5 ? (Math.random() < 0.5 ? 0 : b.height) : Math.random() * b.height);
      sparkle(x, y, 1 + Math.floor(Math.random() * 3), 0.5);
    }
    if (!gentle && Math.random() < 0.004 * dt) {
      const sx = Math.random() * width * 0.8,
        sy = Math.random() * height * 0.35;
      for (let i = 0; i < 14; i++)
        sparks.push({
          kind: 'spark',
          x: sx + i * 9,
          y: sy + i * 5,
          vx: 4.5,
          vy: 2.4,
          r: 3.2 - i * 0.15,
          ph: 0,
          sp: 0,
          c: starColor(),
          rot: Math.random() * 6.28,
          vr: 0.1,
          life: 1 - i * 0.02,
          decay: 0.03,
        });
    }
    c.globalCompositeOperation = blend;
    sparks = sparks.filter((s) => (s.life -= s.decay * dt) > 0);
    for (const s of sparks) {
      s.vy += 0.045 * dt;
      s.vx *= 0.97;
      s.vy *= 0.985;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.rot += s.vr * dt;
      c.globalAlpha = Math.min(1, s.life * 1.4);
      drawStar(c, s.x, s.y, s.r * (0.4 + 0.6 * s.life), s.rot, s.c);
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
    if (running) {
      last = performance.now();
      frame = win.requestAnimationFrame(tick);
    }
  });
  // Recolour everything when the theme flips.
  const themeWatch = new MutationObserver(() =>
    ambient.forEach((p) => {
      p.c = p.kind === 'petal' ? pick(petalColors()) : p.kind === 'star' ? starColor() : pick(glowColors());
    }),
  );
  themeWatch.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  cleanups.push(() => themeWatch.disconnect());

  // A burst of sparkles from any wide button that is pressed (sign in, Google, register).
  listen(scene, 'pointerdown', (e: PointerEvent) => {
    const button = (e.target as Element | null)?.closest?.('button.wide') as HTMLButtonElement | null;
    if (!button || button.disabled) return;
    const box = scene.getBoundingClientRect();
    sparkle(e.clientX - box.left, e.clientY - box.top, 26, 3.2);
  });

  /* ---------- pointer: glitter trail, parallax, card tilt, spotlight (mouse / trackpad only) ---------- */
  if (finePointer && art && card && !gentle) {
    let pending = 0,
      mx = 0,
      my = 0,
      lastTrail = 0;
    listen(
      win,
      'pointermove',
      (e: PointerEvent) => {
        mx = e.clientX;
        my = e.clientY;
        const now = performance.now();
        if (now - lastTrail > 40) {
          lastTrail = now;
          const box = scene.getBoundingClientRect();
          sparkle(mx - box.left, my - box.top, 1, 0.7);
        }
        if (pending) return;
        pending = win.requestAnimationFrame(() => {
          pending = 0;
          const nx = mx / win.innerWidth - 0.5,
            ny = my / win.innerHeight - 0.5;
          art.style.setProperty('--px', `${(-nx * 18).toFixed(1)}px`);
          art.style.setProperty('--py', `${(-ny * 12).toFixed(1)}px`);
          const box = card.getBoundingClientRect();
          const cx = (mx - box.left) / box.width,
            cy = (my - box.top) / box.height;
          const near = cx > -0.15 && cx < 1.15 && cy > -0.15 && cy < 1.15;
          card.style.setProperty('--mx', `${(cx * 100).toFixed(1)}%`);
          card.style.setProperty('--my', `${(cy * 100).toFixed(1)}%`);
          card.style.setProperty('--ry', near ? `${((cx - 0.5) * 4).toFixed(2)}deg` : '0deg');
          card.style.setProperty('--rx', near ? `${((0.5 - cy) * 4).toFixed(2)}deg` : '0deg');
        });
      },
      { passive: true },
    );
    listen(doc, 'pointerleave', () => {
      card.style.setProperty('--rx', '0deg');
      card.style.setProperty('--ry', '0deg');
    });
    cleanups.push(() => win.cancelAnimationFrame(pending));
  }

  return () => {
    running = false;
    win.cancelAnimationFrame(frame);
    cleanups.forEach((stop) => stop());
  };
}
