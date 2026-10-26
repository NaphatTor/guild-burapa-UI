import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { FlowerInventoryRow } from '../../../../shared/models/flower-inventory.model';
import { memberDisplayName } from '../../../../shared/models/guild-member.model';
import { SeedInventoryService } from '../../services/seed-inventory.service';

@Component({
  standalone: false,
  selector: 'app-guild-overview-page',
  templateUrl: './guild-overview-page.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ['./guild-overview-page.component.scss'],
})
export class GuildOverviewPageComponent implements OnInit {
  query = '';
  inventory: FlowerInventoryRow[] = [];
  expandedFlower = '';

  constructor(private readonly inventoryService: SeedInventoryService) {}
  ngOnInit(): void { this.refresh(); }

  get activeCount(): number { return this.inventoryService.getActiveMembers().length; }
  get masterCount(): number { return this.inventoryService.getFlowers().length; }
  get ownedCount(): number { return this.inventory.filter((row) => row.owners.length > 0).length; }

  get rows(): FlowerInventoryRow[] {
    const q = this.inventoryService.normalize(this.query);
    return this.inventory.filter((row) => this.inventoryService.normalize(row.flowerName).includes(q) && (q.length > 0 || row.owners.length > 0));
  }

  ownerName(ownerIndex: number, row: FlowerInventoryRow): string { return memberDisplayName(row.owners[ownerIndex]); }
  toggle(flowerName: string): void { this.expandedFlower = this.expandedFlower === flowerName ? '' : flowerName; }
  refresh(): void { this.inventory = this.inventoryService.buildInventory(); }
}
