/**
 * Motion ของหน้าเข้าสู่ระบบ (ตกแต่งอย่างเดียว ไม่แตะข้อมูลหรือฟอร์ม):
 * กลีบดอกไม้ร่วง หิ่งห้อยแสงอ่อน และดาวสี่แฉกบนพื้นหลังที่มีจังหวะของตัวเอง:
 * ผุดขึ้น (ขยายจากจุด หมุนรับแสง) → อยู่สั้น ๆ ที่ความชัด 60–90% → หดหายจนหมด → ว่างไปพักหนึ่ง → ไปเกิดที่ตำแหน่งสุ่มใหม่
 * รวมถึงพื้นหลังขยับตามเมาส์ (parallax), การ์ดกระจกเอียงเล็กน้อย และแสงส่องตามเคอร์เซอร์
 * ปิดทั้งหมดเมื่อผู้ใช้ขอลดการเคลื่อนไหว ไม่มี canvas ในเบราว์เซอร์ (เช่น jsdom ของ test) หรือแท็บถูกซ่อน
 * คืนฟังก์ชันสำหรับหยุดและเก็บกวาด listener ทั้งหมด
 */
export function startLoginMotion(scene: HTMLElement): () => void {
  const win = scene.ownerDocument.defaultView;
  const canvas = scene.querySelector<HTMLCanvasElement>('canvas.fireflies');
  if (!win || !canvas || typeof win.requestAnimationFrame !== 'function' || /jsdom/i.test(win.navigator.userAgent))
    return () => {};
  // Reduced motion (Windows "Show animations" off) keeps a faint background glow: no petals, drift or pointer effects.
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
  type Kind = 'mote' | 'petal' | 'star';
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
    /** star only: seconds into its life (negative = waiting to appear), and how long it rests between appear/fade */
    age?: number;
    hold?: number;
  }
  const dpr = Math.min(win.devicePixelRatio || 1, 2);
  const glowSprites = new Map<string, HTMLCanvasElement>();
  let width = 0,
    height = 0,
    ambient: P[] = [],
    frame = 0,
    last = 0,
    running = true;

  const isLight = () => root.dataset['theme'] === 'light';
  const glowColors = () => (isLight() ? ['#ee8fc8', '#c48ee6', '#f3b07e'] : ['#ffd8a0', '#f7b5e0', '#dcc4ff']);
  const petalColors = () => (isLight() ? ['#f19ccb', '#e48cc4', '#f7b8d9'] : ['#f6b7dc', '#f2a2d2', '#fbcde6']);
  const starColors = () => (isLight() ? ['#ffffff', '#fff4e2', '#fde8f6'] : ['#fff6e8', '#ffeefa', '#f1e6ff']);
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

  /* ---------- background stars: a small choreographed life per star ---------- */
  const STAR_IN = 0.7, // seconds to bloom in
    STAR_OUT = 0.8, // seconds to fade out completely
    GLINT = 1; // seconds of the cross-flare
  const easeOutBack = (k: number) => 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2);
  const easeInOut = (k: number) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
  const starPath = (c: CanvasRenderingContext2D, r: number) => {
    c.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 - Math.PI / 2,
        d = i % 2 === 0 ? r : r * 0.2;
      c.lineTo(Math.cos(a) * d, Math.sin(a) * d);
    }
    c.closePath();
  };
  /** Thin horizontal + vertical light lines through the star, brightest at the centre. */
  const flare = (c: CanvasRenderingContext2D, len: number, color: string) => {
    for (const vertical of [false, true]) {
      const g = vertical ? c.createLinearGradient(0, -len, 0, len) : c.createLinearGradient(-len, 0, len, 0);
      g.addColorStop(0, color + '00');
      g.addColorStop(0.5, color);
      g.addColorStop(1, color + '00');
      c.fillStyle = g;
      if (vertical) c.fillRect(-0.6, -len, 1.2, len * 2);
      else c.fillRect(-len, -0.6, len * 2, 1.2);
    }
  };
  /** Draws one star at its point in life; returns false when the life is over (the caller re-spawns it). */
  const drawStar = (c: CanvasRenderingContext2D, p: P): boolean => {
    const age = p.age ?? 0,
      hold = p.hold ?? 4;
    if (age < 0) return true;
    const end = STAR_IN + hold + STAR_OUT;
    if (age > end) return false;
    let scale = 1,
      alpha: number,
      turn = 0,
      flareK = 0;
    const breathe = 0.6 + 0.3 * (0.5 + 0.5 * Math.sin(p.ph)); // 60%..90%
    if (age < STAR_IN) {
      const k = age / STAR_IN;
      scale = Math.max(0, easeOutBack(k));
      alpha = breathe * Math.min(1, k * 1.6);
      turn = (1 - k) * (Math.PI / 4); // turns a quarter into place as it opens
    } else if (age < STAR_IN + hold) {
      alpha = breathe;
      const glintAt = STAR_IN + (hold - GLINT) * 0.5;
      if (p.vr > 0 && hold > GLINT + 0.4 && age > glintAt && age < glintAt + GLINT) {
        flareK = Math.sin((Math.PI * (age - glintAt)) / GLINT); // 0 → 1 → 0
        alpha = breathe + (0.9 - breathe) * flareK; // lifts to 90% at the peak, never above
        scale = 1 + 0.12 * flareK;
      }
    } else {
      const k = easeInOut((age - STAR_IN - hold) / STAR_OUT);
      scale = 1 - k;
      alpha = breathe * (1 - k);
      turn = -k * (Math.PI / 4);
    }
    if (alpha <= 0.005 || scale <= 0.01) return true;
    const r = p.r * scale;
    c.save();
    c.translate(p.x, p.y);
    c.rotate(p.rot + turn);
    c.globalCompositeOperation = isLight() ? 'source-over' : 'lighter';
    c.globalAlpha = alpha * (0.24 + 0.16 * flareK);
    c.drawImage(glow(p.c), -r * 2.4, -r * 2.4, r * 4.8, r * 4.8);
    if (flareK > 0.01) {
      c.globalAlpha = 0.55 * flareK;
      c.rotate(-(p.rot + turn)); // flare stays upright like a lens glint
      flare(c, p.r * (3 + 3 * flareK), p.c);
      c.rotate(p.rot + turn);
    }
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = alpha;
    c.fillStyle = p.c;
    starPath(c, r);
    c.fill();
    c.restore();
    return true;
  };

  const spawn = (kind: Kind, anywhere: boolean): P => {
    const base = { ph: Math.random() * 6.28, rot: Math.random() * 6.28 };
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
    if (kind === 'star') {
      // Scatter over the wallpaper but keep clear of the card, so the form stays clean.
      let x = 0,
        y = 0;
      const box = card?.getBoundingClientRect(),
        o = scene.getBoundingClientRect();
      for (let tries = 0; tries < 12; tries++) {
        x = Math.random() * width;
        y = Math.random() * height;
        if (
          !box ||
          x < box.left - o.left - 24 ||
          x > box.right - o.left + 24 ||
          y < box.top - o.top - 24 ||
          y > box.bottom - o.top + 24
        )
          break;
      }
      return {
        ...base,
        kind,
        x,
        y,
        vx: 0,
        vy: 0,
        r: 2.8 + Math.random() * 3.4,
        sp: (gentle ? 0.5 : 1) * (0.012 + Math.random() * 0.02),
        c: pick(starColors()),
        vr: (Math.random() - 0.5) * 0.002,
        // First stars appear one after another over ~5s; after vanishing, each stays gone 1.5–5s
        // and comes back somewhere new.
        age: anywhere ? -Math.random() * 5 : -(1.5 + Math.random() * 3.5),
        hold: 1.2 + Math.random() * 2.3,
      };
    }
    return {
      ...base,
      kind: 'mote',
      x: Math.random() * width,
      y: anywhere ? Math.random() * height : height + 20,
      vx: (Math.random() - 0.5) * 0.25,
      vy: -(0.12 + Math.random() * 0.35),
      r: 4 + Math.random() * 6,
      sp: 0.008 + Math.random() * 0.012,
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
      ...Array.from({ length: Math.round(Math.min(gentle ? 14 : 38, area / 34000)) }, () => spawn('mote', true)),
      ...Array.from({ length: Math.round(gentle ? 0 : Math.min(24, area / 50000)) }, () => spawn('petal', true)),
      ...Array.from({ length: Math.round(Math.min(40, area / 30000)) }, () => spawn('star', true)),
    ];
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
        // Slow breathing, never a flash: 0.10–0.28.
        c.globalAlpha = 0.1 + 0.18 * (0.5 + 0.5 * Math.sin(p.ph));
        const d = p.r * 2;
        c.drawImage(glow(p.c), p.x - d, p.y - d, d * 2, d * 2);
      } else if (p.kind === 'star') {
        p.rot += p.vr * dt;
        p.age = (p.age ?? 0) + (dt / 60) * (gentle ? 0.7 : 1);
        if (!drawStar(c, p)) Object.assign(p, spawn('star', false));
      } else {
        p.x += (p.vx + Math.sin(p.ph) * 0.6) * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        if (p.y > height + 20 || p.x > width + 20)
          Object.assign(p, spawn('petal', false), { x: Math.random() * width * 1.1 - width * 0.1 });
        c.globalCompositeOperation = 'source-over';
        c.globalAlpha = 0.78;
        drawPetal(c, p);
      }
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
      p.c = p.kind === 'petal' ? pick(petalColors()) : p.kind === 'star' ? pick(starColors()) : pick(glowColors());
    }),
  );
  themeWatch.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  cleanups.push(() => themeWatch.disconnect());

  /* ---------- pointer: layered parallax, card tilt, glass reflection, frame glint (mouse / trackpad only) ----------
     The pointer only sets targets; a separate frame loop eases every value toward them, so the motion glides
     instead of snapping, and settles back to rest when the pointer leaves. */
  if (finePointer && art && card && !gentle) {
    const target = { nx: 0, ny: 0, cx: 0.5, cy: 0.5, near: 0 };
    const now = { ...target };
    let easeFrame = 0;
    listen(
      win,
      'pointermove',
      (e: PointerEvent) => {
        const box = card.getBoundingClientRect();
        target.nx = e.clientX / win.innerWidth - 0.5;
        target.ny = e.clientY / win.innerHeight - 0.5;
        target.cx = (e.clientX - box.left) / box.width;
        target.cy = (e.clientY - box.top) / box.height;
        target.near = target.cx > -0.4 && target.cx < 1.4 && target.cy > -0.3 && target.cy < 1.3 ? 1 : 0;
      },
      { passive: true },
    );
    listen(doc, 'pointerleave', () => {
      Object.assign(target, { nx: 0, ny: 0, cx: 0.5, cy: 0.5, near: 0 });
    });
    const ease = () => {
      easeFrame = win.requestAnimationFrame(ease);
      if (!running) return;
      let moving = false;
      for (const key of Object.keys(target) as Array<keyof typeof target>) {
        const gap = target[key] - now[key];
        if (Math.abs(gap) > 0.0005) {
          now[key] += gap * (key === 'near' ? 0.06 : 0.09);
          moving = true;
        }
      }
      if (!moving) return;
      // Depth: the garden drifts most, the petals and fireflies a little less, the card tilts toward the pointer.
      art.style.setProperty('--px', `${(-now.nx * 40).toFixed(2)}px`);
      art.style.setProperty('--py', `${(-now.ny * 26).toFixed(2)}px`);
      canvas.style.setProperty('--fx', `${(-now.nx * 18).toFixed(2)}px`);
      canvas.style.setProperty('--fy', `${(-now.ny * 12).toFixed(2)}px`);
      const tx = Math.max(-0.5, Math.min(0.5, now.cx - 0.5)),
        ty = Math.max(-0.5, Math.min(0.5, now.cy - 0.5));
      card.style.setProperty('--ry', `${(tx * 14 * now.near).toFixed(2)}deg`);
      card.style.setProperty('--rx', `${(-ty * 14 * now.near).toFixed(2)}deg`);
      card.style.setProperty('--mx', `${(now.cx * 100).toFixed(1)}%`);
      card.style.setProperty('--my', `${(now.cy * 100).toFixed(1)}%`);
      card.style.setProperty('--near', now.near.toFixed(3));
      // The frame's glint sits on the edge closest to the pointer.
      const angle = (Math.atan2(now.cx - 0.5, -(now.cy - 0.5) * (card.offsetHeight / card.offsetWidth)) * 180) / Math.PI;
      card.style.setProperty('--glint', `${angle.toFixed(1)}deg`);
    };
    easeFrame = win.requestAnimationFrame(ease);
    cleanups.push(() => win.cancelAnimationFrame(easeFrame));
  }

  return () => {
    running = false;
    win.cancelAnimationFrame(frame);
    cleanups.forEach((stop) => stop());
  };
}
