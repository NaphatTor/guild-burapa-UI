import { NgModule, inject } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { MemberSeedsPageComponent } from './pages/member-seeds/member-seeds-page.component';
import { GuildOverviewPageComponent } from './pages/guild-overview/guild-overview-page.component';
import { GuildLeaguePageComponent } from './pages/guild-league/guild-league-page.component';
import { adminGuard } from '../../core/auth/auth.guards';
import { AuthService } from '../../core/auth/auth.service';

/** Redirects caused by an auth state change (signed out elsewhere, access lost) go to /auth/... without asking; an explicit logout asks. */
const authRedirect = (next?: { url: string }) => !!next?.url.startsWith('/auth/') && !inject(AuthService).logoutPending;

const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'member' },
  {
    path: 'member',
    component: MemberSeedsPageComponent,
    data: { pageTitle: 'คลังดอกไม้' },
    // Leaving with unsaved picks asks first, also on an explicit logout; an auth-driven redirect to /auth/... always proceeds.
    canDeactivate: [
      (page: MemberSeedsPageComponent, _route: unknown, _state: unknown, next?: { url: string }) =>
        authRedirect(next) || page.confirmLeave(),
    ],
  },
  { path: 'overview', component: GuildOverviewPageComponent, data: { pageTitle: 'ดอกไม้ในกิลด์' } },
  {
    path: 'league',
    component: GuildLeaguePageComponent,
    canActivate: [adminGuard],
    data: { pageTitle: 'คะแนนลีกกิลด์' },
    // Same rule as the member page: unsaved score edits ask first, also on an explicit logout.
    canDeactivate: [
      (page: GuildLeaguePageComponent, _route: unknown, _state: unknown, next?: { url: string }) =>
        authRedirect(next) || page.confirmLeave(),
    ],
  },
];

@NgModule({ imports: [RouterModule.forChild(routes)], exports: [RouterModule] })
export class SeedInventoryRoutingModule {}
