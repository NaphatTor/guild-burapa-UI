import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { filter, map, take } from 'rxjs';
import { AuthService } from './auth.service';
import { UserRole } from './auth.models';

function requireRoles(roles: UserRole[], returnUrl: string) {
  const router = inject(Router);
  return inject(AuthService).state$.pipe(
    filter((state) => state.status !== 'initializing' && state.status !== 'loadingProfile'),
    take(1),
    map((state) => {
      if (state.status === 'authenticated' && state.profile?.active && roles.includes(state.profile.role)) return true;
      return router.createUrlTree([state.status === 'signedOut' ? '/auth/login' : '/auth/access-denied'], {
        queryParams: { returnUrl }
      });
    })
  );
}

// Shared inventory is available to both roles. ADMIN also has MEMBER access.
export const memberGuard: CanActivateFn = (_route, state) => requireRoles(['MEMBER', 'ADMIN'], state.url);
export const authGuard = memberGuard;
export const adminGuard: CanActivateFn = (_route, state) => requireRoles(['ADMIN'], state.url);
