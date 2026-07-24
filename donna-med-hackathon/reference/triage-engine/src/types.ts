// @donna/triage-engine — public types.
//
// The triage engine is the deterministic "IP" of Donna-for-medicine: given an
// Encounter (symptoms + optional vitals + patient risk + recent history) it
// returns an explainable ESI-style acuity level. NO LLM touches this decision.
//
// Analog of the food-bank scoring engine's `types.ts` — every field a nurse or
// clinic admin could tune is a plain, inspectable data structure.

/** ESI-style acuity level. 1 = resuscitation (most acute) … 5 = non-urgent. */
export type AcuityLevel = 1 | 2 | 3 | 4 | 5;

/** Categorical symptom severity. */
export type Severity = 'mild' | 'moderate' | 'severe';

/** Which grouped term of the model a breakdown factor came from. */
export type TriageComponent =
  | 'red_flag'
  | 'vitals'
  | 'symptom'
  | 'risk'
  | 'trajectory';

/** The measurable vitals the engine understands. */
export type VitalMetric =
  | 'heartRateBpm'
  | 'systolicBp'
  | 'diastolicBp'
  | 'spo2Pct'
  | 'tempC'
  | 'respRateBpm';

/** Vitals as (optionally) captured at intake. Any subset may be present. */
export interface Vitals {
  heartRateBpm?: number;
  systolicBp?: number;
  diastolicBp?: number;
  /** Oxygen saturation, percent. */
  spo2Pct?: number;
  /** Core temperature, Celsius. */
  tempC?: number;
  /** Respiratory rate, breaths per minute. */
  respRateBpm?: number;
}

/**
 * A first-class symptom entity (PRD §7). `name` is a canonical snake_case token
 * (e.g. `chest_pain`, `facial_droop`); `modifiers` carry the discriminating
 * qualifiers that red-flag rules key on (e.g. `radiation`, `diaphoresis`,
 * `with_plan`). Matching is normalization-insensitive to spaces/hyphens/case.
 */
export interface Symptom {
  name: string;
  severity?: Severity;
  /** Optional 0–10 numeric severity; mapped to categorical when `severity` absent. */
  severityScore?: number;
  onset?: string;
  duration?: string;
  bodySite?: string;
  /** Discriminating qualifiers, e.g. ['radiation','diaphoresis']. */
  modifiers?: string[];
  /** Patient explicitly denied this symptom — never contributes points or fires a gate. */
  negated?: boolean;
}

/** Patient-level risk facts reconciled over time (PRD §7 `patient.risk_flags`). */
export interface PatientRisk {
  /** Age in years. <1 is treated as infant. */
  age?: number;
  pregnant?: boolean;
  /** Canonical condition tokens, e.g. ['cardiac','copd']. */
  comorbidities?: string[];
  /** Canonical med tokens, e.g. ['anticoagulant','insulin']. */
  medications?: string[];
}

/** A lightweight summary of a prior encounter, for trajectory scoring. */
export interface PriorEncounter {
  /** ISO timestamp of the prior encounter. */
  at: string;
  chiefComplaint?: string;
  acuityLevel?: AcuityLevel;
  /** Worst symptom severity recorded at that encounter. */
  maxSeverity?: Severity;
}

/** The unit the engine scores (PRD §7 `encounter`). */
export interface Encounter {
  id?: string;
  patientId?: string;
  channel?: 'phone' | 'walkin' | 'portal';
  /** ISO timestamp; used as the reference "now" for trajectory windows. */
  startedAt?: string;
  chiefComplaint?: string;
  symptoms: Symptom[];
  vitals?: Vitals;
  patient?: PatientRisk;
  /** Recent prior encounters for the same patient, most-recent-first is fine. */
  recentEncounters?: PriorEncounter[];
}

// ── Red-flag rule model (data-driven, extensible) ──────────────────────────

/** A single symptom-matching clause inside a red-flag rule. */
export interface SymptomCondition {
  /** Canonical symptom name to match; omit or '*' matches any symptom. */
  name?: string;
  /** Symptom must carry at least one of these modifiers. */
  anyModifier?: string[];
  /** Symptom must carry every one of these modifiers. */
  allModifiers?: string[];
  /** Symptom severity must be >= this. */
  minSeverity?: Severity;
}

/** A single vitals-threshold clause inside a red-flag rule. */
export interface VitalsCondition {
  metric: VitalMetric;
  op: 'lt' | 'lte' | 'gt' | 'gte';
  value: number;
}

/**
 * A red-flag rule. Fires when EVERY `allOf` clause is satisfied by some present
 * (non-negated) symptom, AND (if given) at least one `anyOf` clause matches, AND
 * (if given) every `vitalsAllOf` clause is satisfied by provided vitals. A fired
 * rule hard-forces `forcesLevel` (Level 1) and, if `dispatch911`, the 911 path.
 */
export interface RedFlagRule {
  id: string;
  label: string;
  category:
    | 'cardiac'
    | 'neuro'
    | 'respiratory'
    | 'psychiatric'
    | 'hemorrhage'
    | 'allergic'
    | 'other';
  dispatch911: boolean;
  /** Always 1 for a life-threat gate; kept explicit for future rule types. */
  forcesLevel: 1;
  /** What Donna verbally instructs the caller to do. */
  script: string;
  allOf?: SymptomCondition[];
  anyOf?: SymptomCondition[];
  vitalsAllOf?: VitalsCondition[];
}

// ── Vitals rubric ──────────────────────────────────────────────────────────

/** One value-band for a vital sign → severity points. */
export interface VitalsBand {
  /** Inclusive lower bound (value >= min). Omit for open-ended low. */
  min?: number;
  /** Exclusive upper bound (value < max). Omit for open-ended high. */
  max?: number;
  points: number;
  /** Human label for the band, e.g. 'moderate hypoxia'. */
  severity: string;
}

/** The full band ladder for one metric. */
export interface VitalsRubric {
  metric: VitalMetric;
  label: string;
  unit: string;
  bands: VitalsBand[];
}

// ── Config (clinician-tunable) ─────────────────────────────────────────────

/** Component weights (PRD §7 `triage_config.weights`). */
export interface TriageWeights {
  redFlag: number;
  vitals: number;
  symptom: number;
  risk: number;
  trajectory: number;
}

export interface RiskRubric {
  elderlyAge: number;
  elderlyPoints: number;
  infantAge: number;
  infantPoints: number;
  pregnancyPoints: number;
  /** Points for a listed comorbidity with no explicit weight. */
  defaultComorbidityPoints: number;
  comorbidityPoints: Record<string, number>;
  /** Points for a listed medication with no explicit weight. */
  defaultMedicationPoints: number;
  medicationPoints: Record<string, number>;
}

export interface TrajectoryRubric {
  /** Only prior encounters within this many days count. */
  windowDays: number;
  /** Points added per prior same-complaint encounter. */
  repeatVisitPoints: number;
  /** Cap on the repeat-visit contribution. */
  repeatVisitCap: number;
  /** Bonus when current severity exceeds the worst prior severity. */
  worseningPoints: number;
}

export interface LevelThresholds {
  /** total points >= level2 → Level 2 (emergent). */
  level2: number;
  /** >= level3 → Level 3 (urgent). */
  level3: number;
  /** >= level4 → Level 4 (less-urgent); below → Level 5 (non-urgent). */
  level4: number;
}

/**
 * The whole tunable rubric. A clinic edits THIS — like the food-bank manager
 * sliders — to change policy explicitly, instead of a hidden model behavior.
 */
export interface TriageConfig {
  weights: TriageWeights;
  levelThresholds: LevelThresholds;
  /** Multiplier applied to a symptom's base points by its severity. */
  severityMultipliers: Record<Severity, number>;
  /** Base points for a symptom not in `symptomWeights`. */
  defaultSymptomPoints: number;
  /** Canonical symptom name → base acuity points. */
  symptomWeights: Record<string, number>;
  redFlagRules: RedFlagRule[];
  vitalsRubric: VitalsRubric[];
  risk: RiskRubric;
  trajectory: TrajectoryRubric;
}

// ── Output ─────────────────────────────────────────────────────────────────

/** A single contributing factor in the transparent breakdown. */
export interface BreakdownFactor {
  component: TriageComponent;
  label: string;
  detail: string;
  /** Points before the component weight was applied. */
  basePoints: number;
  /** The component weight that was applied. */
  weight: number;
  /** basePoints * weight — the actual contribution to the total. */
  points: number;
}

/** A red-flag rule that fired, with what triggered it. */
export interface FiredRedFlag {
  id: string;
  label: string;
  category: RedFlagRule['category'];
  dispatch911: boolean;
  script: string;
  /** Human descriptions of the symptoms/vitals that satisfied the rule. */
  matched: string[];
}

/** Grouped weighted subtotals per component. */
export interface ComponentTotals {
  vitals: number;
  symptom: number;
  risk: number;
  trajectory: number;
}

/** The full, explainable triage result. */
export interface TriageResult {
  level: AcuityLevel;
  levelLabel: string;
  dispatch911: boolean;
  redFlags: FiredRedFlag[];
  /** Sum of the weighted component subtotals (informational when a gate fired). */
  totalPoints: number;
  components: ComponentTotals;
  breakdown: BreakdownFactor[];
  /** Plain-language "why this level" a nurse can read and trust. */
  rationale: string;
  /** The 911 caller script, present only when `dispatch911` is true. */
  script?: string;
}
