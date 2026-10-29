import { NgModule } from '@angular/core';
import { SharedModule } from '../../shared/shared.module';
import { SeedInventoryRoutingModule } from './seed-inventory-routing.module';
import { MemberSeedsPageComponent } from './pages/member-seeds/member-seeds-page.component';
import { GuildOverviewPageComponent } from './pages/guild-overview/guild-overview-page.component';
import { GuildLeaguePageComponent } from './pages/guild-league/guild-league-page.component';
import { MemberPerformanceStripComponent } from './components/member-performance-strip/member-performance-strip.component';
import { GuildRosterComponent } from './components/guild-roster/guild-roster.component';
import { PerformanceAdminComponent } from './components/performance-admin/performance-admin.component';

@NgModule({
  declarations: [MemberSeedsPageComponent, GuildOverviewPageComponent, GuildLeaguePageComponent, MemberPerformanceStripComponent,
    GuildRosterComponent, PerformanceAdminComponent],
  imports: [SharedModule, SeedInventoryRoutingModule],
})
export class SeedInventoryModule {}
