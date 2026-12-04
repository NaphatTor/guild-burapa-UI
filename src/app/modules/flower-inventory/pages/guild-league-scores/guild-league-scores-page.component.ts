import { ChangeDetectionStrategy, Component, HostListener, ViewChild } from '@angular/core';
import type { PerformanceOverview } from '../../../../core/api/api.models';
import { LeagueScoreManagementComponent } from '../../components/league-score-management/league-score-management.component';

export type LeagueTab = 'overview' | 'record' | 'history';

/**
 * ADMIN-only league page. The route is protected by adminGuard and the API checks the role again on every write;
 * nothing here relies on hiding a menu item. Both tabs stay mounted so a half-filled score sheet survives a tab switch.
 */
@Component({
  standalone: false,
  selector: 'app-guild-league-scores-page',
  templateUrl: './guild-league-scores-page.component.html',
  styleUrls: ['./guild-league-scores-page.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class GuildLeagueScoresPageComponent {
  tab: LeagueTab = 'overview';
  overview: PerformanceOverview | null = null;
  readonly tabs: { key: LeagueTab; text: string }[] = [
    { key: 'overview', text: 'ภาพรวมคะแนน' },
    { key: 'record', text: 'บันทึกคะแนน' },
    { key: 'history', text: 'ประวัติการแก้' },
  ];
  /** The score sheet; absent until the first overview arrives. */
  @ViewChild(LeagueScoreManagementComponent) private admin?: LeagueScoreManagementComponent;

  /** มีคะแนนที่แก้ไว้แต่ยังไม่ได้บันทึกหรือไม่ (อ่านจากฟอร์มบันทึกคะแนน) */
  get dirty(): boolean {
    return (this.admin?.dirtyCount ?? 0) > 0;
  }

  /** ถามก่อนออกจากหน้าเมื่อยังมีคะแนนที่ยังไม่ได้บันทึก (เรียกจาก canDeactivate ของ route) */
  confirmLeave(): boolean {
    return !this.dirty || window.confirm('มีคะแนนที่แก้ไว้แต่ยังไม่ได้บันทึก ถ้าออกจากหน้านี้ รายการที่แก้จะหายไป ต้องการออกใช่ไหม?');
  }

  /** ปิดแท็บหรือรีเฟรชระหว่างที่ยังไม่บันทึก ให้เบราว์เซอร์ถามก่อน */
  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.dirty) {
      event.preventDefault();
      event.returnValue = '';
    }
  }

  /** เปลี่ยนแท็บที่แสดง (ทั้งสองแท็บยังคง mount อยู่ เพื่อไม่ให้ฟอร์มที่กรอกค้างหาย) */
  select(tab: LeagueTab): void {
    this.tab = tab;
  }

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
