import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';

const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'inventory/member' },
  {
    path: 'inventory',
    loadChildren: () => import('./modules/seed-inventory/seed-inventory.module').then((m) => m.SeedInventoryModule),
  },
  { path: '**', redirectTo: 'inventory/member' },
];

@NgModule({
  imports: [RouterModule.forRoot(routes)],
  exports: [RouterModule],
})
export class AppRoutingModule {}
