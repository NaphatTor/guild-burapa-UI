import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { LeagueScoreBarsComponent } from './performance/league-score-bars.component';
import { DetailDialogComponent } from './modal/detail-dialog.component';
import { FlowerBloomComponent } from './flower/flower-bloom.component';
import { IntegerRangeDirective } from './validation/integer-range.directive';
import { TranslatePipe } from '../core/i18n/translate.pipe';

@NgModule({
  declarations: [LeagueScoreBarsComponent, IntegerRangeDirective],
  imports: [CommonModule, FormsModule, RouterModule, DetailDialogComponent, FlowerBloomComponent, TranslatePipe],
  exports: [
    CommonModule,
    FormsModule,
    RouterModule,
    LeagueScoreBarsComponent,
    IntegerRangeDirective,
    DetailDialogComponent,
    FlowerBloomComponent,
    TranslatePipe,
  ],
})
export class SharedModule {}
