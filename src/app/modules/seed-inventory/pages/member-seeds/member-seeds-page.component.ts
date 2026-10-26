import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { GuildMember, memberDisplayName } from '../../../../shared/models/guild-member.model';
import { SeedInventoryService } from '../../services/seed-inventory.service';

@Component({
  standalone: false,
  selector: 'app-member-seeds-page',
  templateUrl: './member-seeds-page.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ['./member-seeds-page.component.scss'],
})
export class MemberSeedsPageComponent implements OnInit {
  members: GuildMember[] = [];
  currentMemberId = '';
  selectedSeeds: string[] = [];
  searchTerm = '';
  savedMessage = '';
  flowerMessage = '';

  constructor(private readonly inventoryService: SeedInventoryService) {}

  ngOnInit(): void {
    this.members = this.inventoryService.getMembers();
    this.currentMemberId = this.members[0]?.id ?? '';
    this.loadMember();
  }

  memberName(member: GuildMember): string { return memberDisplayName(member); }

  get suggestions(): string[] {
    const q = this.inventoryService.normalize(this.searchTerm);
    if (!q) return [];
    return this.inventoryService.getFlowers()
      .filter((flower) => this.inventoryService.normalize(flower).includes(q))
      .filter((flower) => !this.selectedSeeds.includes(flower))
      .slice(0, 12);
  }

  get canCreateFlower(): boolean {
    const q = this.inventoryService.normalize(this.searchTerm);
    if (!q) return false;
    return !this.inventoryService.getFlowers().some((flower) => this.inventoryService.normalize(flower).includes(q));
  }

  onMemberChange(): void { this.loadMember(); }

  addSeed(flower: string): void {
    if (!this.selectedSeeds.includes(flower)) this.selectedSeeds = [...this.selectedSeeds, flower];
    this.searchTerm = '';
    this.savedMessage = '';
    this.flowerMessage = '';
  }

  createFlower(): void {
    const clean = this.searchTerm.trim().replace(/\s+/g, ' ');
    if (!clean || clean.length > 120) return;
    if (!window.confirm(`เพิ่ม “${clean}” เป็นดอกไม้ใหม่ใช่ไหม?\nตรวจสอบการสะกดก่อนเพิ่มนะคะ`)) return;
    const result = this.inventoryService.createFlower(clean);
    this.addSeed(result.name);
    this.flowerMessage = result.created ? `เพิ่ม “${result.name}” ลงรายการดอกไม้แล้ว ✓` : 'มีดอกไม้นี้อยู่แล้ว จึงเลือกชื่อเดิมให้ค่ะ';
  }

  removeSeed(index: number): void {
    this.selectedSeeds = this.selectedSeeds.filter((_, itemIndex) => itemIndex !== index);
    this.savedMessage = '';
  }

  clearSeeds(): void { this.selectedSeeds = []; this.savedMessage = ''; }

  save(): void {
    if (!this.currentMemberId) return;
    this.inventoryService.saveMemberSeeds(this.currentMemberId, this.selectedSeeds);
    this.savedMessage = 'บันทึกข้อมูลทดลองในเบราว์เซอร์นี้แล้ว ✓';
  }

  private loadMember(): void {
    this.selectedSeeds = this.inventoryService.getMember(this.currentMemberId)?.seeds ?? [];
    this.searchTerm = '';
    this.savedMessage = '';
    this.flowerMessage = '';
  }
}
