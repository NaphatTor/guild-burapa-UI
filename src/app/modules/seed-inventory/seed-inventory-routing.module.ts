import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { MemberSeedsPageComponent } from './pages/member-seeds/member-seeds-page.component';
import { GuildOverviewPageComponent } from './pages/guild-overview/guild-overview-page.component';
import { GuildLeaguePageComponent } from './pages/guild-league/guild-league-page.component';
import { adminGuard } from '../../core/auth/auth.guards';

const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'member' },
  { path: 'member', component: MemberSeedsPageComponent, data: { pageTitle: 'คลังดอกไม้' },
    // Leaving with unsaved picks asks first; signing out (navigation to /auth/...) always proceeds.
    canDeactivate: [(page: MemberSeedsPageComponent, _route: unknown, _state: unknown, next?: { url: string }) => !!next?.url.startsWith('/auth/') || page.confirmLeave()] },
  { path: 'overview', component: GuildOverviewPageComponent, data: { pageTitle: 'ดอกไม้ในกิลด์' } },
  { path: 'league', component: GuildLeaguePageComponent, canActivate: [adminGuard], data: { pageTitle: 'คะแนนลีกกิลด์' },
    // Same rule as the member page: unsaved score edits ask first; signing out always proceeds.
    canDeactivate: [(page: GuildLeaguePageComponent, _route: unknown, _state: unknown, next?: { url: string }) => !!next?.url.startsWith('/auth/') || page.confirmLeave()] },
];

@NgModule({ imports: [RouterModule.forChild(routes)], exports: [RouterModule] })
export class SeedInventoryRoutingModule {}
