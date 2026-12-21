import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { LeagueScoreBarsComponent } from './components/league-score-bars/league-score-bars.component';
import { DetailDialogComponent } from './components/detail-dialog/detail-dialog.component';
import { FlowerBloomComponent } from './components/flower-bloom/flower-bloom.component';
import { IntegerRangeDirective } from './validation/integer-range.directive';
import { TranslatePipe } from '../core/i18n/translate.pipe';

@NgModule({
  declarations: [LeagueScoreBarsComponent, IntegerRangeDirective],
  imports: [CommonModule, ReactiveFormsModule, RouterModule, DetailDialogComponent, FlowerBloomComponent, TranslatePipe],
  exports: [
    CommonModule,
    ReactiveFormsModule,
    RouterModule,
    LeagueScoreBarsComponent,
    IntegerRangeDirective,
    DetailDialogComponent,
    FlowerBloomComponent,
    TranslatePipe,
  ],
})
export class SharedModule {}
