import { NgModule } from '@angular/core';
import { LotusIconComponent } from './components/lotus-icon.component';
import { SearchIconComponent, SaveIconComponent, CheckIconComponent } from './components/flower-inventory-icons.component';
import { SharedModule } from '../../shared/shared.module';
import { FlowerInventoryRoutingModule } from './flower-inventory-routing.module';
import { MemberFlowerInventoryPageComponent } from './pages/member-flower-inventory/member-flower-inventory-page.component';
import { GuildFlowerInventoryPageComponent } from './pages/guild-flower-inventory/guild-flower-inventory-page.component';
import { GuildLeagueScoresPageComponent } from './pages/guild-league-scores/guild-league-scores-page.component';
import { MemberScoreAndDonationSummaryComponent } from './components/member-score-and-donation-summary/member-score-and-donation-summary.component';
import { LeagueMemberStandingsComponent } from './components/league-member-standings/league-member-standings.component';
import { LeagueScoreManagementComponent } from './components/league-score-management/league-score-management.component';
import { LeagueScoreEditHistoryComponent } from './components/league-score-edit-history/league-score-edit-history.component';

@NgModule({
  declarations: [
    MemberFlowerInventoryPageComponent,
    GuildFlowerInventoryPageComponent,
    GuildLeagueScoresPageComponent,
    MemberScoreAndDonationSummaryComponent,
    LeagueMemberStandingsComponent,
    LeagueScoreManagementComponent,
    LeagueScoreEditHistoryComponent,
  ],
  imports: [
    SharedModule,
    FlowerInventoryRoutingModule,
    LotusIconComponent,
    SearchIconComponent,
    SaveIconComponent,
    CheckIconComponent,
  ],
})
export class FlowerInventoryModule {}
