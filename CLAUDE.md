# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

"Bulgarian Trainer" (`bulgarian-trainer`) is a Bulgarian language trainer built with Angular 22. It currently covers verbs only; other vocabulary is planned, so keep names and UI copy that aren't verb-specific generic. It is a static SPA with no backend. The UI is in Russian and the learning content is in Bulgarian, so user-facing strings must stay in Russian. Code comments are in English.

## Commands

```bash
npm install
npm start                                  # ng serve, dev server at http://localhost:4300
npm run build                              # production build to dist/bulgarian-trainer/browser
npm run watch                              # dev build in watch mode
npx prettier --write "src/**/*.{ts,html,scss}"   # formatting (.prettierrc: width 100, single quotes)
npm run check-verbs -- <kaikki.jsonl> [--chitanka] [--write]   # check verbs.json against dictionaries
```

- Requires Node.js 22.22.3+ or 24.15+ (Angular 22).
- **There are no tests and no linter.** `npm test` (`ng test`) is in the scripts and `tsconfig.spec.json` expects Vitest, but `vitest` is not installed, there are no `*.spec.ts` files, and the schematics in `angular.json` generate files with `skipTests: true`. Use `npm run build` to verify changes: `tsconfig.json` enables `strict` and `strictTemplates`, so the build catches errors in both TS and templates.
- Production build budgets: initial bundle 800 kB (warning) / 2 MB (error), per-component styles 4 kB (warning) / 8 kB (error). Shared styles (`.btn`, `.seg`, `.lnk`, CSS variables using `light-dark()`) live in `src/styles.scss`; don't duplicate them in components.

## Architecture

All components are standalone. State lives in signals (`signal`/`computed`/`effect`); there are no NgModules and no RxJS store. The app is zoneless and components use the Angular 22 default change detection (OnPush), so anything a template shows must be a signal: a plain field changed after an `await` or timer will not re-render. Each component has its own `.html` and `.scss`, and templates use the new control flow (`@if`/`@for`). Routes are in `src/app/app.routes.ts`: `''` (Home), `learn`, `verbs`, `settings`.

### Data: two layers

1. **Dictionary.** `src/app/data/verbs.json` is loaded with a static `import` (`resolveJsonModule`) and is bundled into the app. Its fields are described by `Verb` in `core/models.ts`: `id`, `az`, `ti`, `ru`, `pf?`, `level` 1–3, `group` `'1'|'2'|'3'|'irr'`, `st?` (stressed syllable, see below). **`id` is the key for progress and edits in localStorage, so never change or reuse existing ids.**
2. **User edits.** `VerbService` (`core/verb.service.ts`) stores partial `VerbOverride` objects by id in localStorage under `bulgarian-trainer.overrides`. `verbs()` is the base dictionary with the edits applied on top. All other code reads verbs through `VerbService.verbs()`/`get()` and never imports the JSON directly. The settings page can export the dictionary with edits applied, to replace `verbs.json`.

### Progress: `ProgressService` (`core/progress.service.ts`)

- A single signal `state: ProgressState` (`cards`, `settings`, `custom`, `daily`, `streak`) is stored in localStorage under `bulgarian-trainer.progress`. Every change goes through the private `update(fn)`: it runs `structuredClone`, applies the mutation, calls `set` and saves. Don't mutate state any other way.
- `storage.load()` merges saved data with the defaults **at the top level only**. A new field inside `settings` or another nested object will be `undefined` for existing users. Make such fields optional (like `typing?`) or give them a default when reading.
- Leitner spaced repetition: `INTERVALS = [0,1,3,7,14,30,60,120]` days, where the array index is the box number. `grade(id, ok, wasNew)` moves the verb up one box after a mistake-free answer and back to box 1 after a mistake. A verb is "learned" when `box >= LEARNED_BOX` (3, a 7-day interval).
- Dates are stored as `YYYY-MM-DD` strings in **local** time, produced by `today()`/`addDays()`/`dateKey()` in `core/text.ts`. The strings are compared lexicographically (`due <= today`). Don't use `toISOString()` for these keys: it returns the UTC date.
- Derived lists: `due()` (due for review, active levels only), `newToday()` (`newPerDay` limit minus verbs already started today), `hard()` (had mistakes and `box < 3`). `todayQueue()` returns `due` first, then new verbs.

### Session: `pages/learn/learn.ts`

- The mode comes from the query parameter `?mode=today|custom|hard|level` (plus `&level=N` for `level`). The component reads the snapshot once, in its constructor. The route sets `runGuardsAndResolvers: 'always'`.
- Each verb goes through the steps `intro` (new verbs only) → `az` → `ti`. There is no separate "what does it mean" step: `az` asks for the Bulgarian form from the Russian meaning, which also trains recognition. A mistake on any step marks the item `failed`. When the item ends, `grade()` is called, and a failed verb is reinserted at position 3 of the queue with the `retry` flag. Retries don't affect progress.
- `makeOptions()` builds the wrong answer options. For `az` they are three other verbs, from the same conjugation group where possible, so the endings look alike and only the meaning tells them apart. For `ti` it uses `fakeForms()`: the same stem with endings from other conjugation groups, plus the "аз" form. Fake forms for `irr` verbs are listed by hand in `IRREGULAR_FAKES`.
- When `typing` is enabled in the settings, the `az`/`ti` steps are typed on the keyboard. `isCorrect()` in `core/text.ts` checks the answer: it normalizes case, `ё→е` and punctuation, strips the pronoun "аз/ти", and accepts alternatives from `ALT_AZ`. Hotkeys: Enter, digits 1–4.

### Other

- Moving progress between devices: `exportJson`/`importJson` in `ProgressService`. Import only checks that the file contains `cards`.
- `conjugate()` in `core/conjugation.ts` derives all six present-tense forms from `az` and `ti` (the dictionary stores only those two). The intro card shows them, and so does every verb's "ти" step once it is answered. Verbs the rule gets wrong (съм, знам, ям) are listed by id in `IRREGULAR_PRESENT`.
- Stress: `st` is the stressed syllable counted from the start of the word. It is the same in all six present-tense forms (checked on 400 verbs), so one number per verb is enough; only ям needs a per-person array. `addStress()`/`stressParts()` in `core/conjugation.ts` add an acute accent (U+0301) for display, `normalize()` strips it from typed answers, and answer options never show it (it would give the right option away). The values come from Wiktionary (kaikki.org dump) cross-checked against rechnik.chitanka.info. Never guess `st` for a new verb: run `npm run check-verbs` (see the header of `scripts/check-verbs.mjs`), which also checks `conjugate()` against Wiktionary's tables and looks up reflexive verbs under their "се" form. It imports `conjugation.ts` directly, so that file must keep only type imports (`import type`). Verbs checked by hand are listed in its `REVIEWED`. Editing "аз" or "ти" in the app drops `st`.
- `splitEnding(verb, form)` splits a form into the stem it shares with the "аз" form and the ending, so the UI can highlight the ending. The stem is at most "аз" minus 1 letter, or minus 2 in group 3, so the ending keeps its vowel (казв|ам, казв|а).
- Hosting requires an SPA fallback (every path serves `index.html`); `index.html` sets `<base href="/">`.
- Renaming the localStorage keys (`bulgarian-trainer.progress`, `bulgarian-trainer.overrides`) wipes users' saved progress and edits, so once the app has real users any rename needs a migration from the old keys.
- `.vscode/mcp.json` configures the Angular CLI MCP server (`npx @angular/cli mcp`).
