#!/usr/bin/env node
/**
 * Checks src/app/data/verbs.json against dictionaries:
 *  - the conjugation rule (conjugate() from src/app/core/conjugation.ts) against Wiktionary tables;
 *  - the stress ("st") of every verb against Wiktionary and, with --chitanka, rechnik.chitanka.info;
 *  - for verbs without "st", proposes one, and with --write saves the confirmed proposals.
 *
 * Usage:
 *   npm run check-verbs -- <kaikki.jsonl> [--chitanka] [--write]
 *
 * <kaikki.jsonl> is the Wiktionary dump for Bulgarian (about 180 MB):
 *   https://kaikki.org/dictionary/Bulgarian/kaikki.org-dictionary-Bulgarian.jsonl
 * --chitanka  also looks verbs up on rechnik.chitanka.info, 3 s apart (the site answers 429 when
 *             asked faster). Answers are cached in node_modules/.cache/check-verbs/, so only new
 *             verbs are fetched on later runs; the first full run takes about 30 minutes.
 * --write     adds "st" to verbs that have none, when the sources agree. Existing values are never
 *             changed: a disagreement is only reported.
 *
 * Requires Node.js 22.18+ (it imports conjugation.ts directly). Exit code 1 if problems are found.
 */
import { createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { conjugate, stressOf } from '../src/app/core/conjugation.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const VERBS = join(root, 'src/app/data/verbs.json');
const CACHE = join(root, 'node_modules/.cache/check-verbs/chitanka.json');

const args = process.argv.slice(2);
const dump = args.find((a) => !a.startsWith('--'));
const useChitanka = args.includes('--chitanka');
const write = args.includes('--write');
if (!dump || !existsSync(dump)) {
  console.error('Usage: npm run check-verbs -- <kaikki.jsonl> [--chitanka] [--write]');
  console.error(
    'Download: https://kaikki.org/dictionary/Bulgarian/kaikki.org-dictionary-Bulgarian.jsonl',
  );
  process.exit(2);
}

/** Verbs whose "st" was checked by hand, by id: not reported again. Add a reason when adding one. */
const REVIEWED = {
  21: 'чета́: chitanka gives the verb the stress of the noun чѐта',
  268: 'суша́: chitanka gives the verb the stress of the noun су̀ша',
  419: 'кли́квам: in neither dictionary; confirmed by the user (ИБЕ БАН via Google)',
};

const original = readFileSync(VERBS, 'utf8');
const verbs = JSON.parse(original);

// --- Text helpers ---------------------------------------------------------------------------

const VOWEL = /[аеиоуъюяѝ]/i;
/** Without stress marks. */
const plain = (s) =>
  s
    .normalize('NFD')
    .replace(/[\u0300\u0301]/g, '')
    .normalize('NFC');
const vowelCount = (s) => [...plain(s)].filter((c) => VOWEL.test(c)).length;
/** Stressed syllable from a marked form (acute or grave); 1 for an unmarked monosyllable. */
function syllable(s) {
  let n = 0;
  for (const c of s.normalize('NFD')) {
    if (VOWEL.test(c)) n++;
    if (c === '\u0301' || c === '\u0300') return n;
  }
  return n === 1 ? 1 : null;
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** "st" from six stressed forms: one number if it doesn't move, else one per person. */
function stFromForms(forms) {
  const s = forms.map(syllable);
  if (s.includes(null)) return null;
  return new Set(s).size === 1 ? s[0] : s;
}

// --- Wiktionary -----------------------------------------------------------------------------

const PERSONS = [
  ['first-person', 'singular'],
  ['second-person', 'singular'],
  ['third-person', 'singular'],
  ['first-person', 'plural'],
  ['second-person', 'plural'],
  ['third-person', 'plural'],
];

/**
 * For each verb: Wiktionary entries for "аз" or "аз се" with their present tense, and
 * stressed "аз" forms found in other verb entries (e.g. as the imperfective of a perfective verb).
 */
async function readWiktionary(path) {
  const byWord = new Map(verbs.map((v) => [v.az, { entries: [], asForm: new Set() }]));
  const lemma = (w) => (byWord.has(w) ? w : w.endsWith(' се') ? w.slice(0, -3) : null);
  const rl = createInterface({ input: createReadStream(path, 'utf8'), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line) continue;
    const e = JSON.parse(line);
    if (e.pos !== 'verb') continue;
    const own = lemma(e.word);
    if (own && byWord.has(own)) {
      const present = PERSONS.map(([person, number]) =>
        (e.forms ?? [])
          .filter((f) => {
            const t = f.tags ?? [];
            return (
              t.includes('present') &&
              t.includes('indicative') &&
              t.includes(person) &&
              t.includes(number) &&
              !t.includes('participle')
            );
          })
          .map((f) => f.form.normalize('NFC').replace(/ се$/, ''))
          .filter((f) => !/\s/.test(f)),
      );
      const head = (e.head_templates ?? [])[0]?.expansion?.split(' •')[0].replace(/ се$/, '');
      const gloss = (e.senses ?? [])
        .map((s) => s.glosses?.[0])
        .filter(Boolean)
        .slice(0, 2)
        .join('; ');
      byWord.get(own).entries.push({ present, head: head?.normalize('NFC'), gloss });
    }
    for (const f of e.forms ?? []) {
      const p = plain(f.form ?? '');
      if (p !== e.word && byWord.has(p)) byWord.get(p).asForm.add(f.form.normalize('NFC'));
    }
  }
  return byWord;
}

// --- rechnik.chitanka.info ------------------------------------------------------------------

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const decode = (s) => s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).trim();

/** Stressed headwords of the verb entries on one page; null if the page doesn't exist. */
async function fetchChitanka(word) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch('https://rechnik.chitanka.info/w/' + encodeURIComponent(word), {
      headers: { 'User-Agent': 'check-verbs/1.0' },
    });
    if (res.status === 429) {
      await sleep(60_000);
      continue;
    }
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`${word}: HTTP ${res.status}`);
    const html = await res.text();
    return [
      ...html.matchAll(
        /<span id="name-stressed_\d+">([\s\S]*?)<\/span>[\s\S]*?<span id="type_\d+">([\s\S]*?)<\/span>/g,
      ),
    ]
      .filter((m) => /глагол/.test(m[2])) // verbs only: noun homographs have their own stress
      .map((m) => decode(m[1]).replace(/ се$/, ''));
  }
  throw new Error(`${word}: still HTTP 429 after retries`);
}

async function readChitanka() {
  const cache = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, 'utf8')) : {};
  const todo = verbs.filter((v) => !(v.az in cache));
  if (todo.length)
    console.log(
      `rechnik.chitanka.info: fetching ${todo.length} verbs, about ${Math.ceil((todo.length * 3.3) / 60)} min`,
    );
  mkdirSync(dirname(CACHE), { recursive: true });
  for (const [i, v] of todo.entries()) {
    let words = await fetchChitanka(v.az);
    if (!words?.length) {
      await sleep(3000);
      words = await fetchChitanka(v.az + ' се');
    }
    cache[v.az] = words ?? [];
    writeFileSync(CACHE, JSON.stringify(cache));
    if ((i + 1) % 50 === 0) console.log(`  ${i + 1}/${todo.length}`);
    await sleep(3000);
  }
  return cache;
}

// --- Checks ---------------------------------------------------------------------------------

const wikt = await readWiktionary(dump);
const chit = useChitanka ? await readChitanka() : null;

const report = {
  rule: [],
  conflict: [],
  sourcesDisagree: [],
  unverified: [],
  proposed: [],
  unresolved: [],
};
const updates = new Map();
let ok = 0;

for (const v of verbs) {
  const ours = conjugate(v);
  const w = wikt.get(v.az);

  // Conjugation rule: compare with every Wiktionary table that has all six forms
  const tables = w.entries.filter((e) => e.present.every((p) => p.length));
  const fits = (t) =>
    ours.length === 6 && t.present.every((p, i) => p.some((f) => plain(f) === ours[i]));
  if (tables.length && !tables.some(fits)) {
    report.rule.push(
      `${v.id} ${v.az}: ours ${ours.join(' ')} | Wiktionary ${tables[0].present.map((p) => p.map(plain).join('/')).join(' ')}`,
    );
  }

  // Stress candidates from Wiktionary: full tables first, else head words, else forms elsewhere
  const candidates = [];
  for (const t of tables.filter(fits)) {
    const forms = ours.map((f, i) => t.present[i].find((x) => plain(x) === f));
    const st = stFromForms(forms);
    if (st !== null) candidates.push({ st, label: forms[0], gloss: t.gloss });
  }
  if (!candidates.length) {
    for (const e of w.entries) {
      const s = e.head && plain(e.head) === v.az && vowelCount(v.az) > 1 ? syllable(e.head) : null;
      if (s) candidates.push({ st: s, label: e.head, gloss: e.gloss });
    }
  }
  if (!candidates.length && vowelCount(v.az) > 1) {
    for (const f of w.asForm)
      if (syllable(f)) candidates.push({ st: syllable(f), label: f, gloss: '' });
  }
  const wSt = [...new Map(candidates.map((c) => [JSON.stringify(c.st), c])).values()];
  const azSt = (st) => (typeof st === 'number' ? st : st[0]);

  // Stress from chitanka ("аз" form only; a monosyllable tells nothing)
  const cWords = chit?.[v.az] ?? [];
  const cSt = vowelCount(v.az) > 1 ? [...new Set(cWords.map(syllable).filter(Boolean))] : [];

  const describe = () =>
    `Wiktionary: ${wSt.map((c) => c.label + (c.gloss ? ` (${c.gloss})` : '')).join(' / ') || '-'}` +
    (chit ? ` | chitanka: ${cWords.join(' / ') || '-'}` : '');

  if (v.st !== undefined && REVIEWED[v.id]) {
    ok++;
    continue;
  }
  if (v.st !== undefined) {
    const wOk = wSt.some((c) => same(c.st, v.st));
    const cOk = cSt.includes(stressOf(v, 0));
    const wHas = wSt.length > 0;
    const cHas = cSt.length > 0;
    if ((wHas && !wOk && (!cHas || !cOk)) || (!wHas && cHas && !cOk)) {
      report.conflict.push(`${v.id} ${v.az} st=${JSON.stringify(v.st)} | ${describe()}`);
    } else if (wHas && cHas && wOk !== cOk) {
      report.sourcesDisagree.push(
        `${v.id} ${v.az} st=${JSON.stringify(v.st)} matches ${wOk ? 'Wiktionary' : 'chitanka'} | ${describe()}`,
      );
    } else if (!wHas && !cHas) {
      report.unverified.push(`${v.id} ${v.az} st=${JSON.stringify(v.st)}`);
    } else ok++;
    continue;
  }

  // No "st" yet: propose one if the sources agree
  const wAz = [...new Set(wSt.map((c) => azSt(c.st)))];
  let proposal = null;
  if (wSt.length === 1 && (!cSt.length || cSt.includes(azSt(wSt[0].st)))) proposal = wSt[0].st;
  else if (!wSt.length && cSt.length === 1) proposal = cSt[0];
  if (proposal !== null && !(wSt.length && cSt.length && !cSt.some((s) => wAz.includes(s)))) {
    report.proposed.push(`${v.id} ${v.az} st=${JSON.stringify(proposal)} | ${describe()}`);
    updates.set(v.id, proposal);
  } else {
    report.unresolved.push(`${v.id} ${v.az} (${v.ru}) | ${describe()}`);
  }
}

// --- Report and write -----------------------------------------------------------------------

const SECTIONS = [
  ['rule', 'conjugate() differs from Wiktionary'],
  ['conflict', 'st contradicts the dictionaries'],
  ['sourcesDisagree', 'dictionaries disagree (st matches one of them; check by meaning)'],
  ['unverified', 'st not found in any dictionary'],
  ['proposed', write ? 'st added' : 'st proposed (run with --write to save)'],
  ['unresolved', 'no st and no reliable source: look it up by hand'],
];
console.log(
  `\n${verbs.length} verbs, ${ok} with st confirmed${chit ? '' : ' by Wiktionary (add --chitanka for a second source)'}`,
);
for (const [key, title] of SECTIONS) {
  if (!report[key].length) continue;
  console.log(`\n${title}: ${report[key].length}`);
  for (const line of report[key]) console.log('  ' + line);
}

if (write && updates.size) {
  const out = verbs.map((v) => (updates.has(v.id) ? { ...v, st: updates.get(v.id) } : v));
  // Same layout as verbs.json: no indentation, number arrays on one line
  const text = JSON.stringify(out, null, 1)
    .split('\n')
    .map((l) => l.trimStart())
    .join('\n')
    .replace(/\[\n((?:\d+,\n)*\d+)\n\]/g, (_, body) => '[' + body.split(',\n').join(', ') + ']');
  writeFileSync(VERBS, text + (original.endsWith('\n') ? '\n' : ''));
  console.log(`\nverbs.json: st added to ${updates.size} verbs`);
}

process.exit(report.rule.length || report.conflict.length || report.unresolved.length ? 1 : 0);
