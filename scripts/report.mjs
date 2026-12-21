#!/usr/bin/env node
/**
 * report.mjs — deterministic drift report generator
 * Runs scripts/measure.mjs once per committed dump, aggregates per system / category / page,
 * and writes the JSON + Markdown report. Node builtins only. No randomness. No LLM.
 * Usage: node scripts/report.mjs [--systems carbon,primer]
 */

import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MATCHER = path.join(ROOT, 'scripts', 'measure.mjs');
const DATE = '2026-12-21';
const DEFAULT_SYSTEMS = ['carbon', 'primer'];
const SITES = { carbon: 'ibm.com', primer: 'github.com' };
const CATEGORY_COLUMNS = [
    { label: 'colour', type: 'color' },
    { label: 'spacing', type: 'spacing' },
    { label: 'radius', type: 'radius' },
    { label: 'border-width', type: 'border-width' },
    { label: 'font-family', type: 'font-family' },
];

const METHOD_NOTE = `## Method note

- **Frozen rules** (\`docs/frozen-rules.md\`, committed before any run): colour matches when **CIEDE2000 (ΔE00) ≤ 1.0**; sizes (spacing/radius/border-width) match when the CSS px value is within **± 0.5 px** (after rem→px at 16 px). Matching is **category-first** — by semantic category, never by token name. Output is value + category, exit 0/1.
- **Why two systems.** P0-02 asks for **≥ 3 design systems**, *or* **2 with a written decision**. This run publishes **two** — Carbon and Primer — under the recorded decision \`D-2026-12-21-TWO-SYSTEM-PUBLISH\`. A third system (Porsche Design System) was captured and extracted but is **deferred**: its published palette is overlay-heavy, and our extractor kept only 8 of its 33 colour tokens, so its drift number would measure a **reference-set coverage gap, not drift**. It is held back rather than published as a false number (see the decision for the evidence).
- **Reference sets** (the published token file per system, extracted to \`measure/systems/<system>.tokens.json\`): **Carbon 269 tokens** (244 colour · 13 spacing · 7 radius · 5 font-family), **Primer 835 tokens** (797 colour · 25 spacing · 5 radius · 4 border-width · 4 font-family). Each extractor's documented omissions are in the token file's \`metadata.gaps\`.
- **Offline & deterministic.** Pages are captured **once** as committed computed-value dumps (\`measure/systems/<system>/<page>.dump.json\`); measurement runs on those dumps with Node built-ins only. No browser at measure time, no randomness, no LLM in the pipeline.
- **Sample size.** 5 pages per system = **10 pages**, fixed in advance (within the frozen rules' 5–10 per site). ibm.com → Carbon (\`cds--\`); github.com → Primer.
- **Claimed categories.** colour and spacing (the two the frozen rules define), plus radius and typography (font-family) — **kept for this run after the #32 alias fix** (the browser canonicalizes \`BlinkMacSystemFont\` → \`system-ui\`; the matcher now folds the alias and de-duplicates). border-width is measured and reported where the token set defines it. elevation is **not claimed** (it is not a CSS property); motion / z-index / opacity are measured and reported, never claimed.
- **Coverage caveat.** "Drifted" means the computed value matched **no** token in its category — i.e. a **false token / uncovered** value, not necessarily a defect. The reference set is the system's *published* token file as extracted; where that file is a subset of the system's full palette (documented in \`metadata.gaps\`), unmatched-but-legitimate values are reported here as drift. Every such value is named in the appendix.
- **Every failure is published** — the appendix below names every drifted value (selector · property · value · category · nearest ΔE).`;

const EXTRACTOR_FAILS = `## Where every extractor fails

- **Baselines are parked** (DECISION-2026-12-16 §4): the Dembrandt and naive-frequency-count comparisons are **not** run in this benchmark. This section therefore describes where the **matcher/extractors** fail on these inputs, not a tool-vs-tool comparison. Running the baselines requires the richer report harness, which is parked — do not resurrect it without a new recorded decision (R1).
- **font-family alias canonicalization (window #32, fixed).** The browser canonicalizes font aliases (\`BlinkMacSystemFont\` → \`system-ui\`) and emits \`system-ui\` twice; the matcher now folds the alias and de-duplicates. Before the fix, font-family was **0 matched / 100 % drift on both systems** — a false positive by construction. After the fix: carbon 5/27, primer 5/19.
- **Colour is the strongest signal; radius is the weakest.** Colour matches well on carbon (13 % drift) but poorly on primer (69 %). Radius drifts 46–56 % across the two systems.
- **border-width: carbon defines none** in its token file (a documented gap), so the category is absent for carbon and only measured for primer.
- **False tokens / coverage.** Every row in the appendix is a computed value that matched **no** token in its category — the false-token / uncovered set for that page. Where the reference file is a documented subset of the system's palette (\`metadata.gaps\`), an unmatched value is a **coverage gap**, not necessarily a defect; it is reported here rather than hidden.`;

function capitalize(s) {
    return s.charAt(0).toUpperCase() + s.slice(1);
}

function pct(drifted, matched) {
    const total = matched + drifted;
    return total === 0 ? '0.0' : ((drifted / total) * 100).toFixed(1);
}

function parseArgs(argv) {
    const i = argv.indexOf('--systems');
    if (i === -1) return DEFAULT_SYSTEMS;
    const list = argv[i + 1];
    if (!list) throw new Error('--systems needs a value, e.g. --systems carbon,primer');
    return list.split(',').map(s => s.trim()).filter(Boolean);
}

function runMatcher(tokensPath, dumpPath, tmpDir) {
    const out = path.join(tmpDir, 'result.json');
    execFileSync('node', [MATCHER, tokensPath, dumpPath, out], { stdio: ['ignore', 'ignore', 'pipe'] });
    const result = JSON.parse(fs.readFileSync(out, 'utf8'));
    fs.rmSync(out);
    return result;
}

function buildPage(label, dump, result) {
    const categories = {};
    const driftedByKey = new Map();
    let matched = 0;
    let drifted = 0;

    for (const cat of Object.keys(result.categories).sort()) {
        const bucket = result.categories[cat];
        categories[cat] = { matched: bucket.matched.length, drifted: bucket.drifted.length };
        matched += bucket.matched.length;
        drifted += bucket.drifted.length;
        for (const d of bucket.drifted) driftedByKey.set(`${cat}\u0000${d.value}`, d.deltaE);
    }

    const driftedValues = [];
    for (const v of dump.values) {
        const key = `${v.category}\u0000${v.value}`;
        if (!driftedByKey.has(key)) continue;
        driftedValues.push({
            selector: v.selector,
            property: v.property,
            value: v.value,
            category: v.category,
            nearestDeltaE: driftedByKey.get(key),
        });
    }

    if (driftedValues.length !== drifted) {
        throw new Error(`${label}: recovered ${driftedValues.length} drifted rows, matcher reported ${drifted}`);
    }

    return { page: label, url: dump.url, matched, drifted, categories, driftedValues };
}

function measureSystem(system, tmpDir) {
    const tokensRel = `measure/systems/${system}.tokens.json`;
    const tokensPath = path.join(ROOT, tokensRel);
    const tokens = JSON.parse(fs.readFileSync(tokensPath, 'utf8'));
    const types = new Set(Object.values(tokens.tokens).map(t => t.type));

    const dumpDir = path.join(ROOT, 'measure', 'systems', system);
    const dumpFiles = fs.readdirSync(dumpDir).filter(f => f.endsWith('.dump.json')).sort();

    const pages = dumpFiles.map(file => {
        const dumpPath = path.join(dumpDir, file);
        const dump = JSON.parse(fs.readFileSync(dumpPath, 'utf8'));
        const result = runMatcher(tokensPath, dumpPath, tmpDir);
        return buildPage(file.replace(/\.dump\.json$/, ''), dump, result);
    });

    const perCategory = {};
    let matched = 0;
    let drifted = 0;
    for (const p of pages) {
        matched += p.matched;
        drifted += p.drifted;
        for (const [cat, c] of Object.entries(p.categories)) {
            perCategory[cat] = perCategory[cat] || { matched: 0, drifted: 0 };
            perCategory[cat].matched += c.matched;
            perCategory[cat].drifted += c.drifted;
        }
    }
    const sortedPerCategory = {};
    for (const cat of Object.keys(perCategory).sort()) sortedPerCategory[cat] = perCategory[cat];

    return {
        site: SITES[system],
        types,
        data: {
            site: SITES[system],
            tokens: tokensRel,
            pages,
            totals: { matched, drifted, perCategory: sortedPerCategory },
        },
    };
}

function table(header, rows) {
    return [
        `| ${header.join(' | ')} |`,
        `|${header.map(() => '---').join('|')}|`,
        ...rows.map(r => `| ${r.join(' | ')} |`),
    ].join('\n');
}

function renderMarkdown(systems) {
    const names = Object.keys(systems);
    const totalPages = names.reduce((n, s) => n + systems[s].data.pages.length, 0);
    const perSystem = systems[names[0]].data.pages.length;
    for (const s of names) {
        if (systems[s].data.pages.length !== perSystem) {
            throw new Error(`page counts differ across systems; cannot state a per-system sample`);
        }
    }
    const roster = names.map(s => `${capitalize(s)} (\`${SITES[s]}\`)`).join(' · ');

    const title = [
        `# Design-System Drift — production measurements (${DATE})`,
        '',
        '**Instrument:** `scripts/measure.mjs` (offline, deterministic; no browser at measure time; no LLM).',
        `**Sample:** ${totalPages} committed computed-value dumps — ${perSystem} pages per system, captured ${DATE}.`,
        `**Roster:** ${roster}.`,
    ].join('\n');

    const headline = [
        '## Headline — drift by system',
        '',
        table(
            ['system', 'site', 'pages', 'matched', 'drifted', 'drift'],
            names.map(s => {
                const t = systems[s].data.totals;
                return [`**${s}**`, SITES[s], String(systems[s].data.pages.length), String(t.matched), String(t.drifted), `**${pct(t.drifted, t.matched)}%**`];
            }),
        ),
    ].join('\n');

    const cell = (s, type) => {
        if (!systems[s].types.has(type)) return '—';
        const c = systems[s].data.totals.perCategory[type] || { matched: 0, drifted: 0 };
        return `${c.matched} / ${c.drifted}`;
    };
    const perCategory = [
        '## Per-category drift (matched / drifted)',
        '',
        table(
            ['system', ...CATEGORY_COLUMNS.map(c => c.label)],
            names.map(s => [`**${s}**`, ...CATEGORY_COLUMNS.map(c => cell(s, c.type))]),
        ),
    ].join('\n');

    const perPage = [
        '## Per page (matched / drifted)',
        ...names.map(s => [
            `### ${s} — ${SITES[s]}`,
            '',
            table(
                ['page', 'url', 'matched', 'drifted', 'drift'],
                systems[s].data.pages.map(p => [p.page, p.url, String(p.matched), String(p.drifted), `${pct(p.drifted, p.matched)}%`]),
            ),
        ].join('\n')),
    ].join('\n\n');

    const appendix = [
        '## Appendix — every drifted value',
        ...names.map(s => [
            `### ${s} — ${SITES[s]} (${systems[s].data.totals.drifted} drifted)`,
            '',
            table(
                ['page', 'selector', 'property', 'value', 'category', 'nearest ΔE'],
                systems[s].data.pages.flatMap(p => p.driftedValues.map(d => [p.page, d.selector, d.property, d.value, d.category, String(d.nearestDeltaE)])),
            ),
        ].join('\n')),
    ].join('\n\n');

    return [title, METHOD_NOTE, headline, perCategory, perPage, EXTRACTOR_FAILS, appendix].join('\n\n') + '\n';
}

function renderJson(systems) {
    const names = Object.keys(systems);
    const matched = names.reduce((n, s) => n + systems[s].data.totals.matched, 0);
    const drifted = names.reduce((n, s) => n + systems[s].data.totals.drifted, 0);
    const out = {
        date: DATE,
        matcher: 'scripts/measure.mjs',
        rules: {
            color: 'CIEDE2000 (dE00) <= 1.0',
            size: 'CSS px +/- 0.5',
            matchBy: 'category-first (never token name)',
            exit: '0 pass / 1 fail',
        },
        systems: Object.fromEntries(names.map(s => [s, systems[s].data])),
        totals: { matched, drifted },
    };
    return JSON.stringify(out, null, 2) + '\n';
}

function main() {
    const names = parseArgs(process.argv.slice(2));
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'report-'));
    let systems;
    try {
        systems = {};
        for (const s of names) systems[s] = measureSystem(s, tmpDir);
    } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }

    const jsonPath = path.join(ROOT, 'measure', 'report', `${DATE}-drift.json`);
    const mdPath = path.join(ROOT, 'docs', 'benchmark', `${DATE}-drift-report.md`);
    fs.writeFileSync(jsonPath, renderJson(systems));
    fs.writeFileSync(mdPath, renderMarkdown(systems));
    console.log(`wrote ${path.relative(ROOT, jsonPath)}`);
    console.log(`wrote ${path.relative(ROOT, mdPath)}`);
}

main();
