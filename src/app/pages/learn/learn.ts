import {
  Component,
  ElementRef,
  HostListener,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { conjugate, PRONOUNS } from '../../core/conjugation';
import { GROUP_NAMES, Verb } from '../../core/models';
import { ProgressService } from '../../core/progress.service';
import { isCorrect, shuffle, splitEnding } from '../../core/text';
import { VerbService } from '../../core/verb.service';

type Step = 'intro' | 'az' | 'ti';

interface SessionItem {
  verb: Verb;
  isNew: boolean;
  /** In-session repeat after a mistake; no longer affects progress */
  retry: boolean;
  failed: boolean;
}

const MODE_TITLES: Record<string, string> = {
  today: 'Занятие на сегодня',
  custom: 'Мой набор',
  hard: 'Сложные глаголы',
  level: 'Тренировка уровня',
};

@Component({
  selector: 'app-learn',
  imports: [RouterLink],
  templateUrl: './learn.html',
  styleUrl: './learn.scss',
})
export class Learn {
  private readonly progress = inject(ProgressService);
  private readonly verbs = inject(VerbService);
  private readonly route = inject(ActivatedRoute);

  readonly groupNames = GROUP_NAMES;
  readonly letters = ['ъ', 'щ', 'ю', 'я', 'ь', 'ы'];
  readonly mode = this.route.snapshot.queryParamMap.get('mode') ?? 'today';
  readonly title = MODE_TITLES[this.mode] ?? MODE_TITLES['today'];

  readonly queue = signal<SessionItem[]>([]);
  readonly item = computed(() => this.queue()[0]);
  readonly step = signal<Step>('az');
  readonly answer = signal('');
  /** null = not checked yet, true/false = result */
  readonly result = signal<boolean | null>(null);
  readonly picked = signal<string | null>(null);
  readonly options = signal<string[]>([]);

  readonly total = signal(0);
  readonly finished = signal(0);
  readonly perfect = signal(0);
  readonly started = signal(false);

  readonly input = viewChild<ElementRef<HTMLInputElement>>('inp');

  readonly stepNo = computed(() => ({ intro: 0, az: 1, ti: 2 })[this.step()]);
  readonly expected = computed(() => {
    const v = this.item()?.verb;
    if (!v) return '';
    return this.step() === 'az' ? v.az : this.step() === 'ti' ? v.ti : '';
  });
  readonly parts = computed(() => {
    const v = this.item()?.verb;
    return v ? splitEnding(v.az, v.ti) : ['', ''];
  });
  /** Full present tense for the intro card, with endings split off for highlighting. */
  readonly forms = computed(() => {
    const v = this.item()?.verb;
    if (!v) return [];
    return conjugate(v).map((f, i) => ({ pr: PRONOUNS[i], parts: splitEnding(v.az, f) }));
  });

  constructor() {
    this.build();
    effect(() => {
      this.step();
      this.item();
      const el = this.input()?.nativeElement;
      if (el) queueMicrotask(() => el.focus());
    });
  }

  private build(): void {
    let items: { verb: Verb; isNew: boolean }[] = [];
    if (this.mode === 'custom') {
      items = shuffle(
        [...this.progress.custom()].map((id) => this.verbs.get(id)).filter((v): v is Verb => !!v),
      ).map((verb) => ({ verb, isNew: !this.progress.card(verb.id) }));
    } else if (this.mode === 'hard') {
      items = this.progress
        .hard()
        .slice(0, 20)
        .map((verb) => ({ verb, isNew: false }));
    } else if (this.mode === 'level') {
      const lvl = Number(this.route.snapshot.queryParamMap.get('level') ?? 1);
      const seen = this.verbs.verbs().filter((v) => v.level === lvl && this.progress.card(v.id));
      items = shuffle(seen)
        .slice(0, 20)
        .map((verb) => ({ verb, isNew: false }));
    } else {
      items = this.progress.todayQueue();
    }
    this.queue.set(items.map((i) => ({ ...i, retry: false, failed: false })));
    this.total.set(items.length);
    this.started.set(true);
    if (items.length) this.beginItem();
  }

  private beginItem(): void {
    const it = this.item();
    if (!it) return;
    this.reset();
    this.step.set(it.isNew && !it.retry ? 'intro' : 'az');
    this.makeOptions();
  }

  private reset(): void {
    this.answer.set('');
    this.result.set(null);
    this.picked.set(null);
  }

  /** Answer options for the current step. */
  private makeOptions(): void {
    const v = this.item()?.verb;
    if (!v) return;
    const s = this.step();
    const opts = new Set<string>([this.expected()]);
    const others = shuffle(this.verbs.verbs().filter((x) => x.id !== v.id && x.ru !== v.ru));
    const sameLevel = others.filter((x) => x.level === v.level);
    if (s === 'az') {
      // Two verbs, each with one wrong form. A shared stem gives no hint,
      // so picking the answer takes both the meaning and the form.
      const other = sameLevel[0] ?? others[0];
      opts.add(wrongAz(v));
      if (other) {
        opts.add(other.az);
        opts.add(wrongAz(other));
      }
      for (const x of sameLevel) if (opts.size < 4) opts.add(x.az);
    } else if (s === 'ti') {
      for (const f of shuffle(fakeForms(v, 'ti'))) if (opts.size < 4) opts.add(f);
      if (opts.size < 4) opts.add(v.az);
      for (const x of sameLevel) if (opts.size < 4) opts.add(x.ti);
    }
    this.options.set(shuffle([...opts]));
  }

  /** true = this step is answered by picking an option, not by typing. */
  readonly choice = computed(() => !this.progress.settings().typing);

  pick(opt: string): void {
    const s = this.step();
    if (this.result() !== null || s === 'intro') return;
    this.picked.set(opt);
    this.mark(isCorrect(this.expected(), opt, s));
  }

  check(): void {
    if (this.result() !== null) return this.next();
    const s = this.step();
    if (s === 'intro') return this.next();
    if (this.choice() || !this.answer().trim()) return;
    this.mark(isCorrect(this.expected(), this.answer(), s));
  }

  giveUp(): void {
    if (this.result() !== null) return;
    this.mark(false);
  }

  private mark(ok: boolean): void {
    this.result.set(ok);
    if (!ok) this.queue.update((q) => [{ ...q[0], failed: true }, ...q.slice(1)]);
  }

  next(): void {
    const s = this.step();
    if (s !== 'intro' && this.result() === null) return;
    const order: Step[] = ['intro', 'az', 'ti'];
    if (s !== 'ti') {
      this.reset();
      this.step.set(order[order.indexOf(s) + 1]);
      this.makeOptions();
      return;
    }
    this.finishItem();
  }

  private finishItem(): void {
    const [it, ...rest] = this.queue();
    if (!it.retry) {
      this.progress.grade(it.verb.id, !it.failed, it.isNew);
      this.finished.update((n) => n + 1);
      if (!it.failed) this.perfect.update((n) => n + 1);
    }
    if (it.failed) {
      const again: SessionItem = { verb: it.verb, isNew: false, retry: true, failed: false };
      rest.splice(Math.min(3, rest.length), 0, again);
    }
    this.queue.set(rest);
    this.beginItem();
  }

  type(letter: string): void {
    const el = this.input()?.nativeElement;
    const v = this.answer();
    const start = el?.selectionStart ?? v.length;
    const end = el?.selectionEnd ?? v.length;
    this.answer.set(v.slice(0, start) + letter + v.slice(end));
    if (el) {
      el.value = this.answer();
      el.focus();
      el.setSelectionRange(start + 1, start + 1);
    }
  }

  @HostListener('document:keydown', ['$event'])
  onKey(e: KeyboardEvent): void {
    if (!this.item()) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      this.check();
    } else if (
      this.choice() &&
      this.step() !== 'intro' &&
      this.result() === null &&
      /^[1-4]$/.test(e.key)
    ) {
      const opt = this.options()[Number(e.key) - 1];
      if (opt) this.pick(opt);
    }
  }
}

const ENDINGS = ['еш', 'иш', 'аш', 'яш'];
const IRREGULAR_FAKES: Record<string, { az: string[]; ti: string[] }> = {
  съм: { az: ['сме', 'са', 'е'], ti: ['сте', 'е', 'са'] },
  ям: { az: ['ядя', 'ядем', 'яде'], ti: ['яш', 'ядиш', 'яде'] },
};

/** A random wrong "аз" option for a verb: its "ти" form (mixing up the person) or a wrong ending. */
function wrongAz(v: Verb): string {
  const wrong = [v.ti, ...fakeForms(v, 'az')].filter((f) => !isCorrect(v.az, f, 'az'));
  return shuffle(wrong)[0] ?? v.ti;
}

/** Plausible but wrong forms: the same stem with another ending. */
function fakeForms(v: Verb, person: 'az' | 'ti'): string[] {
  if (v.group === 'irr') return IRREGULAR_FAKES[v.az]?.[person] ?? [];
  const stem = v.group === '3' ? v.az.slice(0, -2) : v.az.slice(0, -1);
  const out =
    person === 'ti'
      ? ENDINGS.map((e) => stem + e)
      : v.group === '3'
        ? [stem + 'я', stem + 'а']
        : [stem + 'ам', stem + (v.az.endsWith('я') ? 'а' : 'я')];
  const right = person === 'ti' ? v.ti : v.az;
  return out.filter((f) => f !== right && f.length > 2);
}
