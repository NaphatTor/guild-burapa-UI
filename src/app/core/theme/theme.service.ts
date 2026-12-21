import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { BehaviorSubject } from 'rxjs';

export type Theme = 'dark' | 'light';
/** Key in this browser's storage. It holds only the chosen look, never account or guild data. */
export const THEME_STORAGE_KEY = 'gb-theme';

interface ViewTransitionLike {
  finished: Promise<unknown>;
}
type StartViewTransition = (update: () => void) => ViewTransitionLike;

/**
 * เก็บและสลับธีมของทั้งแอป (dark เป็นค่าเริ่มต้น) โดยตั้ง data-theme บน <html> แล้วให้ CSS token เปลี่ยนสีทั้งหมด
 * ตัวเลือกจำไว้ในเบราว์เซอร์นี้เท่านั้น ถ้าเบราว์เซอร์ไม่ให้เก็บก็ยังสลับได้ตามปกติ แค่ไม่จำหลังรีเฟรช
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly doc = inject(DOCUMENT);
  private readonly state = new BehaviorSubject<Theme>(this.read());
  readonly theme$ = this.state.asObservable();

  /** ใส่ธีมที่อ่านได้ลงหน้าทันทีที่ service ถูกสร้าง และตามธีมที่เปลี่ยนจากแท็บอื่นของเบราว์เซอร์นี้ */
  constructor() {
    this.apply(this.state.value);
    // 'storage' fires only in the other tabs; apply their choice without saving it again or animating.
    this.doc.defaultView?.addEventListener('storage', (event: StorageEvent) => {
      try {
        if (event.key !== THEME_STORAGE_KEY) return;
        const next = event.newValue;
        if ((next === 'light' || next === 'dark') && next !== this.theme) {
          this.apply(next);
          this.state.next(next);
        }
      } catch (error) {
        console.debug('Could not apply theme from storage event', error instanceof Error ? error.name : typeof error);
        /* storage blocked: keep the current theme */
      }
    });
  }

  /** ธีมปัจจุบัน */
  get theme(): Theme {
    return this.state.value;
  }

  /** สลับ dark กับ light ส่งพิกัดปุ่มมาเพื่อให้ภาพเปลี่ยนแบบวงกลมขยายออกจากจุดที่กด */
  toggle(origin?: { x: number; y: number }): void {
    this.set(this.theme === 'dark' ? 'light' : 'dark', origin);
  }

  /**
   * เปลี่ยนเป็นธีมที่ระบุ: ใช้ View Transition ถ้าเบราว์เซอร์รองรับและผู้ใช้ไม่ได้ขอลดการเคลื่อนไหว
   * ไม่รองรับก็ค่อย ๆ เปลี่ยนสีด้วย transition ส่วนผู้ที่ขอลดการเคลื่อนไหวจะเปลี่ยนทันที
   */
  set(next: Theme, origin?: { x: number; y: number }): void {
    if (next === this.theme) return;
    const root = this.doc.documentElement;
    const win = this.doc.defaultView;
    const reduce = !!win?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const commit = () => {
      this.apply(next);
      this.state.next(next);
      this.save(next);
    };
    const start = (this.doc as Document & { startViewTransition?: StartViewTransition }).startViewTransition;
    if (!reduce && typeof start === 'function' && origin && win) {
      const radius = Math.hypot(
        Math.max(origin.x, win.innerWidth - origin.x),
        Math.max(origin.y, win.innerHeight - origin.y),
      );
      root.style.setProperty('--vt-x', `${origin.x}px`);
      root.style.setProperty('--vt-y', `${origin.y}px`);
      root.style.setProperty('--vt-r', `${Math.ceil(radius)}px`);
      root.classList.add('vt-theme');
      start.call(this.doc, commit).finished.finally(() => root.classList.remove('vt-theme'));
      return;
    }
    if (!reduce && win) {
      root.classList.add('theme-fade');
      win.setTimeout(() => root.classList.remove('theme-fade'), 600);
    }
    commit();
  }

  /** อ่านธีมจาก <html> (สคริปต์ใน index.html ตั้งไว้ก่อนแอปโหลด) แล้วค่อยดูที่เก็บ ไม่พบใช้ dark */
  private read(): Theme {
    const attr = this.doc.documentElement.getAttribute('data-theme');
    if (attr === 'light' || attr === 'dark') return attr;
    try {
      const saved = this.doc.defaultView?.localStorage?.getItem(THEME_STORAGE_KEY);
      if (saved === 'light' || saved === 'dark') return saved;
    } catch (error) {
      console.debug('Could not read stored theme', error instanceof Error ? error.name : typeof error);
      /* storage blocked: fall back to the default */
    }
    return 'dark';
  }

  /** ตั้ง data-theme บน <html> */
  private apply(theme: Theme): void {
    this.doc.documentElement.setAttribute('data-theme', theme);
  }

  /** จำตัวเลือกไว้ ถ้าเก็บไม่ได้ก็ข้ามไปเงียบ ๆ */
  private save(theme: Theme): void {
    try {
      this.doc.defaultView?.localStorage?.setItem(THEME_STORAGE_KEY, theme);
    } catch (error) {
      console.debug('Could not save theme', error instanceof Error ? error.name : typeof error);
      /* not persisted */
    }
  }
}
