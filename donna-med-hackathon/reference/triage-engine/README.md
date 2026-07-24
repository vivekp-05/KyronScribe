# @donna/triage-engine

The deterministic, explainable **clinical acuity engine** for *Donna — for
medicine* (PRD §6). It is the medical analog of the food-bank scoring engine:
transparent, tunable math in the middle, with the messy human edges handled by
an LLM elsewhere. **No LLM touches the acuity decision. No external APIs, no
keys, no network.** Same input ⇒ same output, always.

> "You cannot hand a black box the decision *is this a heart attack or
> heartburn?* — so you don't."

## The model

```
acuity(encounter) =
    red_flag_gate            HARD GATE: any life-threat symptom → Level 1 + 911, stop
  + vitals_severity          HR / BP / SpO2 / temp / RR deviation from safe bands
  + symptom_acuity_weights   per-symptom base acuity from a tunable rubric
  + risk_modifiers           age, comorbidities, meds, pregnancy
  + trajectory               worsening across recent encounters raises acuity
  → ESI-style Level 1 (resuscitation) … 5 (non-urgent), with a visible breakdown
```

1. **Red-flag gate (fail-safe).** A data-driven rule list. If any rule fires,
   the encounter is hard-forced to **ESI Level 1** with `dispatch911: true` and a
   caller script — all point scoring is bypassed. Fail *safe*: over-escalate.
2. **Point scoring.** When no gate fires, the four scored components are summed
   (each scaled by its component weight) and mapped to a level via thresholds:

   | Total points | Level | Label        |
   |-------------:|:-----:|--------------|
   | ≥ 6          | 2     | emergent     |
   | ≥ 3          | 3     | urgent       |
   | ≥ 1          | 4     | less-urgent  |
   | < 1          | 5     | non-urgent   |

   (Level 1 is reachable *only* through the gate — that is the safety design.)

### Red-flag rules encoded

| Rule id | Fires on | 911 |
|---|---|:---:|
| `suspected_mi` | chest pain **with** radiation (arm/jaw) or diaphoresis | ✅ |
| `stroke_fast` | any FAST sign — facial droop / arm weakness / slurred speech / sudden vision loss | ✅ |
| `anaphylaxis` | throat swelling **plus** hives, allergen exposure, tongue/lip swelling, or breathing trouble | ✅ |
| `severe_respiratory_distress` | severe difficulty breathing / gasping / cyanosis / can't speak in full sentences | ✅ |
| `suicidal_ideation_plan` | suicidal ideation **with** a plan / means / intent | ✅ |
| `uncontrolled_hemorrhage` | uncontrolled / severe / spurting bleeding | ✅ |
| `active_seizure` | ongoing / prolonged / status seizure | ✅ |
| `unresponsive` | unresponsive / unconscious / not breathing / no pulse | ✅ |
| `thunderclap_headache` | sudden "worst-ever" headache | ✅ |
| `critical_hypoxia` | SpO2 < 85% (vitals gate) | ✅ |
| `critical_hypotension` | systolic BP < 80 mmHg (vitals gate) | ✅ |

Rules are plain data in `src/rubric.ts` — add one by pushing an object onto
`RED_FLAG_RULES`. A rule fires when **every** `allOf` clause is matched by some
present (non-negated) symptom, **and** (if given) at least one `anyOf` clause
matches, **and** (if given) every `vitalsAllOf` threshold is met. `negated`
symptoms never fire a gate or score points.

## Everything is tunable (`TriageConfig`)

A clinic edits data, not code — the analog of the food-bank manager sliders:

- `weights` — per-component multipliers (`{ redFlag, vitals, symptom, risk, trajectory }`).
- `symptomWeights` — per-symptom base acuity. *Raise `cough` during flu season.*
- `severityMultipliers` — how mild/moderate/severe scale a symptom.
- `levelThresholds` — the point cutoffs for Levels 2–4.
- `vitalsRubric` — the value→points bands per vital sign.
- `risk` — age cutoffs and per-comorbidity / per-medication points.
- `trajectory` — window, per-repeat-visit points, cap, and worsening bonus.
- `redFlagRules` — the safety gate itself.

Use `cloneConfig()` to tune a copy without mutating `DEFAULT_TRIAGE_CONFIG`.

## Explainable output (`TriageResult`)

```ts
{
  level: 1 | 2 | 3 | 4 | 5,
  levelLabel: string,          // 'resuscitation' … 'non-urgent'
  dispatch911: boolean,
  redFlags: FiredRedFlag[],    // which rules fired + what matched
  totalPoints: number,
  components: { vitals, symptom, risk, trajectory },
  breakdown: BreakdownFactor[],// every contributing factor + weighted points
  rationale: string,           // plain-language "why this level" for a nurse
  script?: string,             // the 911 caller instruction, when applicable
}
```

The `rationale` is a **pure function of the numbers** — it can never contradict
the decision. A nurse reads it, trusts it, and overrides in one click; the
override is what feeds Donna's self-evolving loop upstream.

## Usage

```ts
import { triage, cloneConfig } from '@donna/triage-engine';

const result = triage({
  chiefComplaint: 'chest pain',
  symptoms: [{ name: 'chest_pain', modifiers: ['radiation'], severity: 'severe' }],
  vitals: { heartRateBpm: 110, spo2Pct: 96 },
  patient: { age: 71, comorbidities: ['cardiac'] },
});

result.level;        // 1
result.dispatch911;  // true
result.script;       // "This could be a heart attack. Hang up and dial 911 now…"
result.rationale;    // "RED FLAG — Suspected heart attack [chest_pain (radiation)]…"
```

Symptom `name` and `modifiers` are matched normalization-insensitively
(case / spaces / hyphens → snake_case), so `"slurred speech"` and
`"slurred_speech"` are equivalent.

## Run it

```bash
npm install
npm test        # vitest run
npm run typecheck   # tsc --noEmit (optional)
```

## Files

| File | What |
|---|---|
| `src/types.ts` | `Encounter`, `Symptom`, `Vitals`, `PatientRisk`, `TriageConfig`, `TriageResult`, … |
| `src/rubric.ts` | the tunable data: red-flag rules, vitals bands, symptom weights, risk/trajectory config |
| `src/engine.ts` | the deterministic scoring + gate + level mapping |
| `src/explain.ts` | the deterministic rationale builder |
| `index.ts` | public entrypoint (re-exports) |
| `test/engine.test.ts` | vitest suite (gate paths, vitals, routine, trajectory, tunability, explainability) |

## Design notes

- **No I/O, no LLM, no randomness** in the acuity path — reproducible and
  defensible ("the LLM felt it was urgent" is not an answer a regulator accepts).
- **Fail safe.** The gate over-escalates by design; ambiguous FAST/airway signs
  round *toward* Level 1.
- **Storage-agnostic.** The engine takes a plain `Encounter` object; where it
  comes from (JSON store, Postgres, D1) is not its concern.
