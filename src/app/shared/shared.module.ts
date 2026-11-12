import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { ScoreBarsComponent } from './performance/score-bars.component';
import { AppModalComponent } from './modal/app-modal.component';
import { FlowerBloomComponent } from './flower/flower-bloom.component';
import { IntegerRangeDirective } from './validation/integer-range.directive';

@NgModule({
  declarations: [ScoreBarsComponent, IntegerRangeDirective],
  imports: [CommonModule, FormsModule, RouterModule, AppModalComponent, FlowerBloomComponent],
  exports: [CommonModule, FormsModule, RouterModule, ScoreBarsComponent, IntegerRangeDirective, AppModalComponent, FlowerBloomComponent],
})
export class SharedModule {}
