# Bulgarian Trainer

A Bulgarian language trainer built with Angular 21. It currently covers verbs: the dictionary has 562 imperfective verbs split into three levels. Each verb comes with a Russian translation, its "аз" (1st person singular) and "ти" (2nd person singular) forms, and its perfective pair where one exists.

The app's interface is in Russian.

## Getting started

Requires Node.js 20.19+ or 22.12+.

```bash
npm install
npm start          # or: ng serve
```

Open http://localhost:4200.

To build for hosting, run `npm run build`. The output goes to `dist/bulgarian-trainer/browser`. It is a static site with no server, so you can deploy it to GitHub Pages, Netlify and similar hosts. The host must serve `index.html` for every path (SPA fallback).

## How it teaches

Each verb goes through three steps. On every step you pick the answer from 4 options:

1. **Meaning:** "аз спя" → pick the translation.
2. **"аз" form:** "спать" → pick "аз спя".
3. **"ти" form:** "аз спя" → pick "ти спиш".

A new verb is first shown on a hint card.

Review is spaced (Leitner system). A verb completed without mistakes moves to the next box and comes back after 1 → 3 → 7 → 14 → 30 → 60 → 120 days. After a mistake, the verb comes back tomorrow and is also shown again later in the same session. A verb counts as learned once its interval reaches 7 days.

- **Today** («Сегодня»): verbs due for review, plus N new verbs from the selected levels. You set N in the settings; the default is 10.
- **My set** («Мой набор»): verbs you ticked on the Verbs page.
- **Hard** («Сложные»): verbs you made mistakes on.

In the settings you can switch to typing the forms on the keyboard instead of picking them.

## Data

- The dictionary is `src/app/data/verbs.json`. Fields: `az`, `ti`, `ru`, `pf` (perfective), `level` (1–3), `group` (conjugation: `1`, `2`, `3`, `irr`).
- The dictionary was generated automatically, so rare verbs may contain errors. To fix a verb, click «править» (edit) on the Verbs page. The fix takes effect in the app right away. To carry your fixes into the project, download `verbs.json` from the settings and replace the file with it.
- Progress is stored in the browser's `localStorage`. To move it to another device, use «Сохранить прогресс в файл» (save progress to file) and «Загрузить из файла» (load from file) in the settings.

## Project structure

```
src/app/
  core/        models, dictionary service, progress service (intervals), utilities
  data/        verbs.json
  pages/
    home/      "Today": levels, progress, start a session
    learn/     session: cards and answer options
    verbs/     verb list, search, filters, custom set, editing
    settings/  new-verb limit, levels, input mode, export/import
```
