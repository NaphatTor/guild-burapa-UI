import { inject } from '@angular/core';
import { CanActivateFn, RedirectCommand, Router } from '@angular/router';
import { filter, map, take } from 'rxjs';
import { AuthService } from './auth.service';
import { UserRole } from './auth.models';

export const cleanLoginUrl: CanActivateFn = (route) => {
  const { returnUrl, ...queryParams } = route.queryParams;
  if (returnUrl === undefined) return true;
  const login = inject(Router).createUrlTree(['/auth/login'], {
    queryParams,
    fragment: route.fragment ?? undefined,
  });
  return new RedirectCommand(login, { replaceUrl: true, state: { returnUrl } });
};

/**
 * สร้าง guard ตามสิทธิ์: รอจน auth พร้อม แล้วอนุญาตเมื่อบัญชี active และ role อยู่ในรายการ
 * ไม่งั้นพาไปหน้าเข้าสู่ระบบ (ยังไม่ล็อกอิน) หรือหน้าไม่มีสิทธิ์ นี่เป็นแค่ด่านฝั่งหน้าเว็บ เซิร์ฟเวอร์ตรวจสิทธิ์ซ้ำเสมอ
 */
function requireRoles(roles: UserRole[], returnUrl: string) {
  const router = inject(Router);
  return inject(AuthService).state$.pipe(
    filter((state) => state.status !== 'initializing' && state.status !== 'loadingProfile'),
    take(1),
    map((state) => {
      if (state.status === 'authenticated' && state.profile?.active && roles.includes(state.profile.role)) return true;
      if (state.status === 'signedOut') {
        return new RedirectCommand(router.createUrlTree(['/auth/login']), { state: { returnUrl } });
      }
      return router.createUrlTree(['/auth/access-denied'], { queryParams: { returnUrl } });
    }),
  );
}

/** อนุญาต MEMBER และ ADMIN */
// Shared inventory is available to both roles. ADMIN also has MEMBER access.
export const memberGuard: CanActivateFn = (_route, state) => requireRoles(['MEMBER', 'ADMIN'], state.url);
/** ชื่อเรียกอีกชื่อของ memberGuard (alias) ใช้ guard ตัวเดียวกัน */
export const authGuard = memberGuard;
/** อนุญาตเฉพาะ ADMIN */
export const adminGuard: CanActivateFn = (_route, state) => requireRoles(['ADMIN'], state.url);
