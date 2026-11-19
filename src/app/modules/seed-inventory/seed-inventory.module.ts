import { NgModule } from '@angular/core';
import { LotusIconComponent } from './components/lotus-icon.component';
import { SearchIconComponent, SaveIconComponent, CheckIconComponent } from './components/member-seeds-icons.component';
import { SharedModule } from '../../shared/shared.module';
import { SeedInventoryRoutingModule } from './seed-inventory-routing.module';
import { MemberSeedsPageComponent } from './pages/member-seeds/member-seeds-page.component';
import { GuildOverviewPageComponent } from './pages/guild-overview/guild-overview-page.component';
import { GuildLeaguePageComponent } from './pages/guild-league/guild-league-page.component';
import { MemberPerformanceStripComponent } from './components/member-performance-strip/member-performance-strip.component';
import { GuildRosterComponent } from './components/guild-roster/guild-roster.component';
import { PerformanceAdminComponent } from './components/performance-admin/performance-admin.component';
import { ScoreHistoryComponent } from './components/score-history/score-history.component';

@NgModule({
  declarations: [
    MemberSeedsPageComponent, 
    GuildOverviewPageComponent, 
    GuildLeaguePageComponent, 
    MemberPerformanceStripComponent,
    GuildRosterComponent, 
    PerformanceAdminComponent,
    ScoreHistoryComponent],
  imports: [
    SharedModule, 
    SeedInventoryRoutingModule, 
    LotusIconComponent, 
    SearchIconComponent, 
    SaveIconComponent, 
    CheckIconComponent],
})
export class SeedInventoryModule { }
