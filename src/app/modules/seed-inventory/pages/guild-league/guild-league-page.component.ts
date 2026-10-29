import { ChangeDetectionStrategy, Component } from '@angular/core';
import type { PerformanceOverview } from '../../../../core/api/api.models';

export type LeagueTab = 'overview' | 'record';

/**
 * ADMIN-only league page. The route is protected by adminGuard and the API checks the role again on every write;
 * nothing here relies on hiding a menu item. Both tabs stay mounted so a half-filled score sheet survives a tab switch.
 */
@Component({
  standalone: false,
  selector: 'app-guild-league-page',
  templateUrl: './guild-league-page.component.html',
  styleUrls: ['./guild-league-page.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class GuildLeaguePageComponent {
  tab: LeagueTab = 'overview';
  overview: PerformanceOverview | null = null;
  readonly tabs: { key: LeagueTab; text: string }[] = [
    { key: 'overview', text: 'ภาพรวมคะแนน' }, { key: 'record', text: 'บันทึกคะแนน' }
  ];

  /** เปลี่ยนแท็บที่แสดง (ทั้งสองแท็บยังคง mount อยู่ เพื่อไม่ให้ฟอร์มที่กรอกค้างหาย) */
  select(tab: LeagueTab): void { this.tab = tab; }

  /** Arrow keys, Home and End move between the two tabs (WAI-ARIA tabs pattern). */
  onTabKey(event: KeyboardEvent): void {
    const index = this.tabs.findIndex((item) => item.key === this.tab);
    let next = index;
    if (event.key === 'ArrowRight') next = (index + 1) % this.tabs.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + this.tabs.length) % this.tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = this.tabs.length - 1;
    else return;
    event.preventDefault();
    this.tab = this.tabs[next].key;
    queueMicrotask(() => document.getElementById('league-tab-' + this.tab)?.focus());
  }
}
