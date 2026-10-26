import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { MemberSeedsPageComponent } from './pages/member-seeds/member-seeds-page.component';
import { GuildOverviewPageComponent } from './pages/guild-overview/guild-overview-page.component';

const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'member' },
  { path: 'member', component: MemberSeedsPageComponent, data: { pageTitle: 'เมล็ดพันธุ์ของฉัน' } },
  { path: 'overview', component: GuildOverviewPageComponent, data: { pageTitle: 'ภาพรวมเมล็ดพันธุ์ในกิล' } },
];

@NgModule({ imports: [RouterModule.forChild(routes)], exports: [RouterModule] })
export class SeedInventoryRoutingModule {}
