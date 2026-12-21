import { Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { GROUP_NAMES, Verb, VerbStatus } from '../../core/models';
import { ProgressService } from '../../core/progress.service';
import { addStress, stressOf, stressParts } from '../../core/conjugation';
import { splitEnding } from '../../core/text';
import { VerbService } from '../../core/verb.service';

type StatusFilter = 'all' | VerbStatus | 'custom';

@Component({
  selector: 'app-verbs',
  templateUrl: './verbs.html',
  styleUrl: './verbs.scss',
})
export class Verbs {
  readonly vs = inject(VerbService);
  readonly p = inject(ProgressService);
  private readonly router = inject(Router);

  readonly groupNames = GROUP_NAMES;
  readonly query = signal('');
  readonly level = signal<number>(0);
  readonly status = signal<StatusFilter>('all');
  readonly editing = signal<number | null>(null);

  readonly statusLabels: Record<VerbStatus, string> = {
    new: 'новый',
    learning: 'учу',
    learned: 'выучен',
  };
  readonly statusFilters: [StatusFilter, string][] = [
    ['all', 'Все'],
    ['new', 'Новые'],
    ['learning', 'Учу'],
    ['learned', 'Выученные'],
    ['custom', 'Мой набор'],
  ];

  readonly list = computed(() => {
    const q = this.query().trim().toLowerCase().replace(/ё/g, 'е');
    const lvl = this.level();
    const st = this.status();
    const custom = this.p.custom();
    this.p.state();
    return this.vs
      .verbs()
      .filter(
        (v) =>
          (!lvl || v.level === lvl) &&
          (!q ||
            v.az.includes(q) ||
            v.ti.includes(q) ||
            v.ru.toLowerCase().replace(/ё/g, 'е').includes(q) ||
            v.pf?.includes(q)) &&
          (st === 'all' || (st === 'custom' ? custom.has(v.id) : this.p.status(v.id) === st)),
      );
  });

  ending(v: Verb): [string, string] {
    return stressParts(splitEnding(v, v.ti), stressOf(v, 1));
  }

  az(v: Verb): string {
    return addStress(v.az, stressOf(v, 0));
  }

  selectShown(): void {
    this.p.setCustom([...this.p.custom(), ...this.list().map((v) => v.id)]);
  }

  unselectShown(): void {
    const shown = new Set(this.list().map((v) => v.id));
    this.p.setCustom([...this.p.custom()].filter((id) => !shown.has(id)));
  }

  train(): void {
    this.router.navigate(['/learn'], { queryParams: { mode: 'custom' } });
  }

  saveEdit(v: Verb, az: string, ti: string, ru: string, pf: string): void {
    this.vs.edit(v.id, { az, ti, ru, pf });
    this.editing.set(null);
  }
}
