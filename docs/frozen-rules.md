<!-- GSD:task-start source:T0.3 Frozen Rules -->

# Frozen Benchmark Rules — Design-System & Agentic-Brand Observatory

**Status:** COMMITTED BEFORE ANY RUN  
**Date:** 2026-12-07  
**Phase:** 0 — Go/No-Go Validation  
**Task:** T0.3  

---

## Purpose

These rules are **frozen before any benchmark run**. They cannot be edited after this commit without recording a version change in the README and documenting the reason. This is the "deterministic refusal" differentiator: rules that cannot be massaged post-hoc.

**Source:** `positioning-brief.md` §5, drift-auditor plan §4, elaborated in `01-CONTEXT.md`.

---

## Rule 1: Pages to Measure (Part A — Drift)

**Count:** 5 pages per design system  
**Selection:** Deterministic selection order

### Selection Order:
1. **Home page** — `/` or front-end entry point
2. **About/Legal page** — documents the project + attribution requirements
3. **Tokens component page** — shows the token set / design tokens in Storybook/docs
4. **Random 1:** A random component category (e.g., typography, layout)
5. **Random 2:** Another random component category

**Note:** If a site has fewer than 5 pages, measure all available. Publish this as "sample size < N" in the README.

---

## Rule 2: Matching Methodology

Match by **value + category**, never by token name alone.

### Tolerance Thresholds:
- **Colour:** ΔE00 ≤ 1.0 (CIEDE2002 perceptual threshold)
- **Spacing/Radius/Fill:** px ±0.5 (pixel-perfect within half-pixel rounding)
- **Font-family:** Exact match (case-sensitive, including font-weight/style variants)
- **Border-width:** px ±0.5

### Why no token-name matching?
Token names are not standardized across systems (`bg-primary` vs `surface-level-1`). Matching by value + category ensures semantic correctness even when names differ.

---

## Rule 3: Recall Reporting

Report recall **twice**:
1. **Reachable set (fair):** Tokens found in rendered styles that match a token from the system's public file
2. **Full token set (strict):** Only tokens actually rendered in production; excludes private/internal tokens not in spec

**Reason:** The reachable set accounts for incomplete token documentation; the strict set is the true compliance baseline. Both must be published.

---

## Rule 4: False Token Reporting

Every unmatched value must be **named explicitly**:
- Include hex/px values that have no match
- Group by category (e.g., "3 unmatched colours in Button component")
- Do not hide failures — this is the "where every extractor fails" section

**Reason:** Honesty + transparency = credibility. No post-hoc filtering.

---

## Rule 5: Baselines

Include these two baselines for comparison:
1. **Dembrandt** — the reference implementation from `nicbarker/dembrandt` (MIT licence)
2. **Naive frequency count** — simple CSS custom property extraction with no semantic grouping

**Why:** The Dembrandt baseline shows what's possible today; the naive baseline shows the starting point before any tooling. LLM screenshot baselines are optional (Part B only).

---

## Rule 6: Failure Criteria

A tool "fails" Part A if:
1. **0 output** — cannot extract any values for a given page
2. **False match rate >5%** of reachable set
3. **Precision <60%** — too many mismatches relative to total extracted values

**Publish failures:** Every failure is recorded as a named row in the benchmark README with reasoning. The README includes a "Limitations" section that states sample size, the benchmark-led decision, and exact methodology.

---

## Rule 7: Exit Code (Part A — Drift)

- **Exit code 0:** No drift detected (all values match tolerances)
- **Exit code 1:** Drift detected (any rule violation above threshold)

**CI use case:** The benchmark is usable as a gate; the CI pipeline fails when drift exists.

---

## Rule 8: Determinism — No LLM in Pipeline

- **No model inference** for value matching or categorization
- **No probabilistic scoring** — only deterministic thresholds
- **Authority belongs to whatever layer can refuse deterministically:** A schema, not a model (per drift plan §9)

**Reason:** An LLM can be talked around; a pre-registered threshold cannot.

---

## Rule 9: Part B — AI-UI Adherence Rules (Future Phase)

When measuring AI-generated UI adherence to a token set:
1. **One token set input** — the generator's declared tokens
2. **3 fixed UI prompts:** pricing, settings, dashboard
3. **3 fixed measurement arms:**
   - (A) Tokens only — standard generation
   - (B) Tokens + knowledge skill — packaged facts about brand constraints
   - (C) Tokens + deterministic audit harness — static read-only JSON + Markdown findings
4. **2–3 generators × 3 runs each** — identical inputs per arm, prompts published

**Publication:** Part B reports off-token counts, states sample is small and prompt-sensitive, names only products actually run. README records the differentiated-vs-benchmark-led decision and stated sample limits.

---

## Rule 10: Version Control

- Rules committed to `.planning/frozen-rules.md` before any run
- Any change requires:
  - New version number appended (e.g., `v2026-12-08`)
  - Git commit message citing reason for change
  - README update noting the version shift

**Reason:** Frozen rules are credible only if they cannot be edited post-hoc.

---

## Rule 11: Publication Policy

All results — including failures — are published in:
- Benchmark README (`README.md`) with "where every extractor fails" section
- Git commit log shows all runs and their exit codes
- No result is hidden; the repository is public

**Reason:** The benchmark's value is the visibility of failure, not just success.

---

## Rule 12: Asset Restrictions (Porsche PDS)

For Porsche Design System results:
- Code/tokens are Apache-2.0 ✅
- Fonts/icons/assets are under separate Assets License Agreement ❌
- **Benchmark README must include:** "Porsche assets not redistributed; code/tokens only benchmarked"

**Reason:** Respect the dual-license terms while still measuring what's permitted.

---

## Git Status

```bash
# Commit this file before any benchmark run:
git add .planning/frozen-rules.md
git commit -m "docs(rules): freeze benchmark rules — P-GO gate"
```

---

<!-- GSD:task-end -->
