import { Component, inject, signal } from '@angular/core';
import { LEVEL_NAMES } from '../../core/models';
import { ProgressService } from '../../core/progress.service';
import { VerbService } from '../../core/verb.service';

@Component({
  selector: 'app-settings',
  templateUrl: './settings.html',
  styleUrl: './settings.scss',
})
export class SettingsPage {
  readonly p = inject(ProgressService);
  readonly vs = inject(VerbService);
  readonly levelNames = LEVEL_NAMES;
  readonly confirmReset = signal(false);
  readonly msg = signal('');

  get editedCount(): number {
    return Object.keys(this.vs.overrides()).length;
  }

  setNew(value: string): void {
    const n = Math.max(1, Math.min(50, Math.round(Number(value) || 10)));
    this.p.setSettings({ newPerDay: n });
  }

  download(name: string, text: string): void {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  exportProgress(): void {
    this.download(
      `bulgarian-trainer-progress-${new Date().toISOString().slice(0, 10)}.json`,
      this.p.exportJson(),
    );
  }

  exportVerbs(): void {
    this.download('verbs.json', this.vs.exportJson());
  }

  async importProgress(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    if (!file) return;
    try {
      this.p.importJson(await file.text());
      this.msg.set('Прогресс загружен.');
    } catch {
      this.msg.set('Не получилось прочитать файл — это точно экспорт прогресса?');
    }
    input.value = '';
  }

  reset(): void {
    if (!this.confirmReset()) {
      this.confirmReset.set(true);
      return;
    }
    this.p.reset();
    this.confirmReset.set(false);
    this.msg.set('Прогресс сброшен.');
  }
}
