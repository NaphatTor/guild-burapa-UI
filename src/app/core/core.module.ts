import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { AppShellComponent } from './components/app-shell/app-shell.component';
import { ThemeToggleComponent } from '../shared/theme-toggle/theme-toggle.component';
import { AmbientComponent } from '../shared/ambient/ambient.component';

@NgModule({
  declarations: [AppShellComponent],
  imports: [CommonModule, RouterModule, ThemeToggleComponent, AmbientComponent],
  exports: [AppShellComponent],
})
export class CoreModule {}
