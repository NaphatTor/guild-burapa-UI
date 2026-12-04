import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { AppShellComponent } from './components/app-shell/app-shell.component';
import { ThemeToggleComponent } from '../shared/theme-toggle/theme-toggle.component';
import { AmbientBackgroundComponent } from '../shared/ambient/ambient-background.component';
import { TranslatePipe } from './i18n/translate.pipe';

@NgModule({
  declarations: [AppShellComponent],
  imports: [CommonModule, RouterModule, ThemeToggleComponent, AmbientBackgroundComponent, TranslatePipe],
  exports: [AppShellComponent],
})
export class CoreModule {}
