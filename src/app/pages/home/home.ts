import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LEVEL_NAMES } from '../../core/models';
import { ProgressService } from '../../core/progress.service';

@Component({
  selector: 'app-home',
  imports: [RouterLink],
  templateUrl: './home.html',
  styleUrl: './home.scss',
})
export class Home {
  readonly p = inject(ProgressService);
  readonly levelNames = LEVEL_NAMES;

  readonly levels = computed(() => {
    this.p.state();
    return [1, 2, 3].map((l) => ({
      level: l,
      active: this.p.settings().levels.includes(l),
      ...this.p.levelStats(l),
    }));
  });

  readonly todayCount = computed(() => this.p.due().length + this.p.newToday().length);
}
