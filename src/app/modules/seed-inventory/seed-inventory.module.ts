import { NgModule } from '@angular/core';
import { SharedModule } from '../../shared/shared.module';
import { SeedInventoryRoutingModule } from './seed-inventory-routing.module';
import { MemberSeedsPageComponent } from './pages/member-seeds/member-seeds-page.component';
import { GuildOverviewPageComponent } from './pages/guild-overview/guild-overview-page.component';

@NgModule({
  declarations: [MemberSeedsPageComponent, GuildOverviewPageComponent],
  imports: [SharedModule, SeedInventoryRoutingModule],
})
export class SeedInventoryModule {}
