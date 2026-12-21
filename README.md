# Design-System Drift Benchmark

**Does a live production site still match its published design tokens?**  
A deterministic, reproducible measurement of **design-system drift**, run against real production pages, with the rules frozen *before* the run and **every failure named**.

- Instrument: `scripts/measure.mjs` (Node built-ins only; no browser at measure time; **no LLM in the pipeline**).
- Report: [`docs/benchmark/2026-12-21-drift-report.md`](docs/benchmark/2026-12-21-drift-report.md), the full results, method note, and an appendix naming **every** drifted value.
- Rules: [`docs/frozen-rules.md`](docs/frozen-rules.md), committed before any run.

---

## Headline results (2026-12-21)

Two systems, five production pages each (10 pages), measured against each system's **published token file**:

| system | site | pages | matched | drifted | drift |
|---|---|---|---|---|---|
| **Carbon** | ibm.com | 5 | 818 | 373 | **31.3 %** |
| **Primer** | github.com | 5 | 768 | 651 | **45.9 %** |
| **total** | - | 10 | 1586 | 1024 | **39.2 %** |

Per category (matched / drifted):

| system | colour | spacing | radius | border-width | font-family |
|---|---|---|---|---|---|
| **Carbon** | 417 / 64 | 336 / 230 | 60 / 52 | - | 5 / 27 |
| **Primer** | 200 / 442 | 476 / 114 | 60 / 76 | 27 / 0 | 5 / 19 |

> **"Drifted" means the computed value matched no token in its category**, a *false token / uncovered* value, not necessarily a defect. Where a system's published token file is a documented subset of its full palette, an unmatched-but-legitimate value is reported here as drift rather than hidden. Every one is named in the [report appendix](docs/benchmark/2026-12-21-drift-report.md).

### Why two systems?

The benchmark's target is **≥ 3 design systems, or 2 with a written decision**. This run publishes **two**, Carbon and Primer, under a recorded decision (`D-2026-12-21-TWO-SYSTEM-PUBLISH`). A third system (Porsche Design System) was captured and extracted but is **deferred**: its published palette is overlay-heavy and the extractor kept only 8 of its 33 colour tokens, so its drift number would have measured a **reference-set coverage gap, not drift**. It is held back rather than published as a false number.

---

## Method (frozen before the run)

- **Colour** matches when **CIEDE2000 (ΔE00) ≤ 1.0**; **sizes** (spacing / radius / border-width) match when the CSS px value is within **± 0.5 px** (after `rem → px` at 16 px).
- Matching is **category-first**, by semantic category, **never by token name**.
- **Deterministic.** Pages are captured **once** as committed computed-value dumps (`measure/systems/<system>/*.dump.json`); measurement runs on those dumps offline. Same inputs → same output, byte for byte.

## Reproduce it

Requires Node 18+. No dependencies.

```bash
node scripts/report.mjs          # → docs/benchmark/2026-12-21-drift-report.md + measure/report/2026-12-21-drift.json
node scripts/measure.mjs measure/systems/carbon.tokens.json measure/systems/carbon/home.dump.json out.json
```

## Sample

| system | published tokens | site | pages |
|---|---|---|---|
| Carbon (`@carbon/*` 11.x) | 269 | ibm.com | 5 |
| Primer (`@primer/primitives` 11.10.1) | 835 | github.com | 5 |

The **reference sets** are each system's published token file, extracted to `measure/systems/<system>.tokens.json`; each file records its own documented omissions in `metadata.gaps`.

## Limitations

- The reference set is the system's *published* token file as extracted, a subset where the public palette is larger or overlay-based. Uncovered values are reported as drift (see above), not silently dropped.
- Five pages per system, fixed in advance. This is a sample, not a census.
- The `Dembrandt` and naive-frequency-count **baselines are parked** (they need a richer report harness); the "where every extractor fails" section describes the matcher's own failures, not a tool-vs-tool comparison.

## Licensing & attribution

- This repository's code is **MIT** (see [`LICENSE`](LICENSE)).
- Reference token files derive from **Carbon Design System** (Apache-2.0, © IBM) and **Primer Primitives** (MIT, © GitHub) and retain their upstream licences.
- The dumps are **computed CSS values captured from public production pages**, facts about those pages. No site assets, fonts, or icons are redistributed. See [`NOTICE`](NOTICE).

---

## Author

**Mohamed Ali Ghouila** (magdesigns), Nürnberg. Backend/full-stack developer and design-systems & accessibility designer.

- GitHub: [@MohamedAliGH](https://github.com/MohamedAliGH)
- LinkedIn: [linkedin.com/in/mohamedalighouila](https://www.linkedin.com/in/mohamedalighouila)

**Cite this:** Mohamed Ali Ghouila, *Design-System Drift Benchmark* (2026-12-21), github.com/MohamedAliGH/design-system-drift-benchmark
