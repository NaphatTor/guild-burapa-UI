import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { memberGuard } from './core/auth/auth.guards';

const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'inventory/member' },
  { path: 'auth/login', loadComponent: () => import('./core/auth/login-page.component').then((m) => m.LoginPageComponent) },
  { path: 'auth/access-denied', loadComponent: () => import('./core/auth/login-page.component').then((m) => m.LoginPageComponent) },
  {
    path: 'inventory',
    canActivate: [memberGuard],
    canActivateChild: [memberGuard],
    loadChildren: () => import('./modules/seed-inventory/seed-inventory.module').then((m) => m.SeedInventoryModule),
  },
  { path: '**', redirectTo: 'inventory/member' },
];

@NgModule({
  imports: [RouterModule.forRoot(routes)],
  exports: [RouterModule],
})
export class AppRoutingModule {}
