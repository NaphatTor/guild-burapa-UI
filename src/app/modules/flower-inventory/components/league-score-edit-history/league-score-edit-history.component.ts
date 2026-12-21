import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  Input,
  OnChanges,
  OnDestroy,
  SimpleChanges,
} from '@angular/core';
import { FormControl } from '@angular/forms';
import { Subscription } from 'rxjs';
import { PerformanceApiService } from '../../../../core/api/performance-api.service';
import { toApiError } from '../../../../core/api/api-error';
import type { CompetitionRound, PerformanceOverview, ScoreHistoryEntry } from '../../../../core/api/api.models';
import { ACTION_LABEL, displayName, historyTime, scoreValueText } from '../../../../shared/performance/league-standings-and-history-formatters';
import { thaiDate } from '../../../../shared/performance/league-score-and-donation-display';

/**
 * "ประวัติการแก้คะแนน" tab (ADMIN). Read-only: one row per real change, newest first. The API checks the ADMIN role on
 * every read; history starts from the day this feature went live, so older rounds can show an empty list.
 */
@Component({
  standalone: false,
  selector: 'app-league-score-edit-history',
  templateUrl: './league-score-edit-history.component.html',
  styleUrls: ['./league-score-edit-history.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class LeagueScoreEditHistoryComponent implements OnChanges, OnDestroy {
  @Input() overview: PerformanceOverview | null = null;
  /** Reload when the tab becomes visible, so edits made in the record tab show up. */
  @Input() active = false;

  readonly roundControl = new FormControl<number | null>({ value: null, disabled: true });
  entries: ScoreHistoryEntry[] = [];
  loading = false;
  loaded = false;
  errorMessage = '';
  readonly actionLabel = ACTION_LABEL;
  readonly valueText = scoreValueText;
  readonly time = historyTime;
  readonly thaiDate = thaiDate;
  private request = new Subscription();
  private readonly selection = this.roundControl.valueChanges.subscribe(() => this.load());

  /** รับ API กับ ChangeDetectorRef สำหรับสั่งวาดหน้าใหม่หลังโหลดข้อมูลแบบ async */
  constructor(
    private readonly api: PerformanceApiService,
    private readonly changeDetector: ChangeDetectorRef,
  ) {}

  /** รอบทั้งหมดเรียงใหม่ไปเก่า */
  get rounds(): CompetitionRound[] {
    return [...(this.overview?.rounds ?? [])].sort((a, b) => b.roundNo - a.roundNo);
  }

  /** ปิดปุ่มโหลดใหม่ระหว่างโหลด หรือเมื่อยังไม่มีรอบให้เลือก */
  get reloadDisabled(): boolean {
    return this.loading || this.roundControl.value === null;
  }
  /** ได้ภาพรวมแล้วแต่ยังไม่มีรอบแข่งเลย */
  get showNoRounds(): boolean {
    return !!this.overview && !this.rounds.length;
  }
  /** โหลดประวัติของรอบนี้เสร็จแล้วแต่ไม่มีรายการแก้ */
  get showEmptyHistory(): boolean {
    return this.loaded && !this.entries.length;
  }

  /** เลือกรอบเริ่มต้น (รอบใหม่สุด) เมื่อได้ overview และโหลดใหม่ทุกครั้งที่แท็บถูกเปิด */
  ngOnChanges(changes: SimpleChanges): void {
    if (changes['overview']) {
      const rounds = this.rounds;
      if (!rounds.some((round) => round.roundNo === this.roundControl.value))
        this.roundControl.setValue(rounds[0]?.roundNo ?? null, { emitEvent: false });
      if (rounds.length && this.roundControl.disabled) this.roundControl.enable({ emitEvent: false });
      else if (!rounds.length && this.roundControl.enabled) this.roundControl.disable({ emitEvent: false });
    }
    if (this.active && (changes['active'] || !this.loaded)) this.load();
  }

  /** ยกเลิกคำขอที่ค้างเมื่อออกจากหน้า */
  ngOnDestroy(): void {
    this.request.unsubscribe();
    this.selection.unsubscribe();
  }

  /** โหลดประวัติของรอบที่เลือก ทิ้งผลถ้าผู้ใช้เปลี่ยนรอบก่อนโหลดเสร็จ */
  load(): void {
    this.request.unsubscribe();
    this.errorMessage = '';
    this.entries = [];
    this.loaded = false;
    const roundNo = this.roundControl.value;
    if (roundNo === null) {
      this.loading = false;
      return;
    }
    this.loading = true;
    this.request = this.api.scoreHistory(roundNo).subscribe({
      next: (entries) => {
        if (roundNo !== this.roundControl.value) return;
        this.entries = entries;
        this.loading = false;
        this.loaded = true;
        this.changeDetector.markForCheck();
      },
      error: (error: unknown) => {
        if (roundNo !== this.roundControl.value) return;
        this.loading = false;
        this.errorMessage = toApiError(error).message;
        this.changeDetector.markForCheck();
      },
    });
  }

  /**
   * ชื่อสมาชิกแบบเดียวกับแท็บอื่น "ชื่อในเกม (ชื่อเล่น)" จาก overview ปัจจุบัน ถ้าสมาชิกออกจากกิลด์แล้ว (ไม่อยู่ใน overview)
   * ใช้ชื่อที่ API บันทึกไว้กับประวัติ
   */
  memberLabel(entry: ScoreHistoryEntry): string {
    const member = this.overview?.members.find((item) => item.memberId === entry.memberId);
    return member ? displayName(member) : entry.memberName;
  }

  /** trackBy ของรายการประวัติ */
  trackEntry(_: number, entry: ScoreHistoryEntry): string {
    return entry.id;
  }
  /** trackBy ของรอบ */
  trackRound(_: number, round: CompetitionRound): number {
    return round.roundNo;
  }
}
