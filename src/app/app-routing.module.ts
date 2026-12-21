import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { adminGuard, cleanLoginUrl, memberGuard } from './core/auth/auth.guards';

export const APP_ROUTES: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'inventory/member' },
  {
    path: 'auth/login',
    canActivate: [cleanLoginUrl],
    loadComponent: () => import('./core/auth/login-page/login-page.component').then((m) => m.LoginPageComponent),
  },
  {
    path: 'auth/access-denied',
    loadComponent: () => import('./core/auth/login-page/login-page.component').then((m) => m.LoginPageComponent),
  },
  {
    path: 'inventory',
    canActivate: [memberGuard],
    canActivateChild: [memberGuard],
    loadChildren: () => import('./modules/flower-inventory/flower-inventory.module').then((m) => m.FlowerInventoryModule),
  },
  {
    path: 'admin',
    canActivate: [adminGuard],
    loadComponent: () => import('./modules/admin/admin-page/admin-page.component').then((m) => m.AdminPageComponent),
  },
  { path: '**', redirectTo: 'inventory/member' },
];

@NgModule({
  imports: [RouterModule.forRoot(APP_ROUTES)],
  exports: [RouterModule],
})
export class AppRoutingModule {}
