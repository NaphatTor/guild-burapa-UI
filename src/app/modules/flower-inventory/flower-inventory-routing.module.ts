import { NgModule, inject } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { MemberFlowerInventoryPageComponent } from './pages/member-flower-inventory/member-flower-inventory-page.component';
import { GuildFlowerInventoryPageComponent } from './pages/guild-flower-inventory/guild-flower-inventory-page.component';
import { GuildLeagueScoresPageComponent } from './pages/guild-league-scores/guild-league-scores-page.component';
import { adminGuard } from '../../core/auth/auth.guards';
import { AuthService } from '../../core/auth/auth.service';

/** Redirects caused by an auth state change (signed out elsewhere, access lost) go to /auth/... without asking; an explicit logout asks. */
const authRedirect = (next?: { url: string }) => !!next?.url.startsWith('/auth/') && !inject(AuthService).logoutPending;

const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'member' },
  {
    path: 'member',
    component: MemberFlowerInventoryPageComponent,
    data: { pageTitle: 'คลังดอกไม้' },
    // Leaving with unsaved picks asks first, also on an explicit logout; an auth-driven redirect to /auth/... always proceeds.
    canDeactivate: [
      (page: MemberFlowerInventoryPageComponent, _route: unknown, _state: unknown, next?: { url: string }) =>
        authRedirect(next) || page.confirmLeave(),
    ],
  },
  { path: 'overview', component: GuildFlowerInventoryPageComponent, data: { pageTitle: 'ดอกไม้ในกิลด์' } },
  {
    path: 'league',
    component: GuildLeagueScoresPageComponent,
    canActivate: [adminGuard],
    data: { pageTitle: 'คะแนนลีกกิลด์' },
    // Same rule as the member page: unsaved score edits ask first, also on an explicit logout.
    canDeactivate: [
      (page: GuildLeagueScoresPageComponent, _route: unknown, _state: unknown, next?: { url: string }) =>
        authRedirect(next) || page.confirmLeave(),
    ],
  },
];

@NgModule({ imports: [RouterModule.forChild(routes)], exports: [RouterModule] })
export class FlowerInventoryRoutingModule {}
