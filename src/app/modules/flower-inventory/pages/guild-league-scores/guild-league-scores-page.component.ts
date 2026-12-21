import { ChangeDetectionStrategy, Component, HostListener, ViewChild } from '@angular/core';
import type { PerformanceOverview } from '../../../../core/api/api.models';
import { LeagueScoreManagementComponent } from '../../components/league-score-management/league-score-management.component';
import { LeagueMemberStandingsComponent } from '../../components/league-member-standings/league-member-standings.component';
import { nextTabIndex, rovingTabIndex } from '../../../../shared/utils/tab-keys';
import { confirmLeaveIfDirty, warnBeforeUnloadIfDirty } from '../../../../shared/utils/unsaved-changes';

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
  /** ปุ่มแท็บ พร้อม id ของปุ่มและ panel ที่ผูกกัน (aria-controls / aria-labelledby) */
  readonly tabs: { key: LeagueTab; text: string; tabId: string; panelId: string }[] = [
    { key: 'overview', text: 'ภาพรวมคะแนน', tabId: 'league-tab-overview', panelId: 'league-panel-overview' },
    { key: 'record', text: 'บันทึกคะแนน', tabId: 'league-tab-record', panelId: 'league-panel-record' },
    { key: 'history', text: 'ประวัติการแก้', tabId: 'league-tab-history', panelId: 'league-panel-history' },
  ];
  /** ตารางภาพรวมคะแนน (อยู่ในหน้าตลอด) ใช้อ่าน error ตอนโหลดภาพรวมไม่สำเร็จ */
  @ViewChild('roster', { static: true }) private roster!: LeagueMemberStandingsComponent;
  /** The score sheet; absent until the first overview arrives. */
  @ViewChild(LeagueScoreManagementComponent) private admin?: LeagueScoreManagementComponent;

  /** แท็บนี้คือแท็บที่เลือกอยู่ */
  isSelected(tab: LeagueTab): boolean {
    return this.tab === tab;
  }
  /** เฉพาะแท็บที่เลือกอยู่กด Tab เข้าถึงได้ แท็บอื่นใช้ลูกศรแทน (WAI-ARIA tabs pattern) */
  tabIndexFor(tab: LeagueTab): number {
    return rovingTabIndex(this.isSelected(tab));
  }
  /** ซ่อน panel ของแท็บที่ไม่ได้เลือก (ยัง mount ไว้ ฟอร์มที่กรอกค้างจึงไม่หาย) */
  isPanelHidden(tab: LeagueTab): boolean {
    return !this.isSelected(tab);
  }
  /** แท็บบันทึกคะแนนกำลังรอภาพรวมรอบแรก */
  get showWaitingForOverview(): boolean {
    return !this.overview && !this.roster.errorMessage;
  }
  /** โหลดภาพรวมรอบแรกไม่สำเร็จ แสดง error พร้อมปุ่มลองใหม่ในแท็บบันทึกคะแนน */
  get showOverviewError(): boolean {
    return !this.overview && !!this.roster.errorMessage;
  }

  /** รับภาพรวมล่าสุดจากตารางภาพรวม ส่งต่อให้แท็บบันทึกคะแนนและประวัติ */
  onOverviewChange(overview: PerformanceOverview): void {
    this.overview = overview;
  }

  /** มีคะแนนที่แก้ไว้แต่ยังไม่ได้บันทึกหรือไม่ (อ่านจากฟอร์มบันทึกคะแนน) */
  get dirty(): boolean {
    return (this.admin?.dirtyCount ?? 0) > 0;
  }

  /** ถามก่อนออกจากหน้าเมื่อยังมีคะแนนที่ยังไม่ได้บันทึก (เรียกจาก canDeactivate ของ route) */
  confirmLeave(): boolean {
    return confirmLeaveIfDirty(this.dirty, 'มีคะแนนที่แก้ไว้แต่ยังไม่ได้บันทึก ถ้าออกจากหน้านี้ รายการที่แก้จะหายไป ต้องการออกใช่ไหม?');
  }

  /** ปิดแท็บหรือรีเฟรชระหว่างที่ยังไม่บันทึก ให้เบราว์เซอร์ถามก่อน */
  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent): void {
    warnBeforeUnloadIfDirty(event, this.dirty);
  }

  /** เปลี่ยนแท็บที่แสดง (ทั้งสองแท็บยังคง mount อยู่ เพื่อไม่ให้ฟอร์มที่กรอกค้างหาย) */
  select(tab: LeagueTab): void {
    this.tab = tab;
  }

  /** Arrow keys, Home and End move between the two tabs (WAI-ARIA tabs pattern). */
  onTabKey(event: KeyboardEvent): void {
    const next = nextTabIndex(event.key, this.tabs.findIndex((item) => item.key === this.tab), this.tabs.length);
    if (next === null) return;
    event.preventDefault();
    const nextTab = this.tabs[next];
    this.tab = nextTab.key;
    queueMicrotask(() => document.getElementById(nextTab.tabId)?.focus());
  }
}
