import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { ScoreBarsComponent } from './performance/score-bars.component';

@NgModule({
  declarations: [ScoreBarsComponent],
  imports: [CommonModule, FormsModule, RouterModule],
  exports: [CommonModule, FormsModule, RouterModule, ScoreBarsComponent],
})
export class SharedModule {}
