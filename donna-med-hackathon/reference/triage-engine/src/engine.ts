// @donna/triage-engine — the deterministic acuity engine (PRD §6).
//
//   acuity(encounter) =
//       red_flag_gate            HARD GATE: any life-threat → Level 1 + 911, stop
//     + vitals_severity          deviation of HR/BP/SpO2/temp/RR from safe bands
//     + symptom_acuity_weights   per-symptom base acuity from the tunable rubric
//     + risk_modifiers           age / comorbidities / meds / pregnancy
//     + trajectory               worsening across recent encounters raises acuity
//
// Pure, reproducible, no I/O, no LLM. Same input ⇒ same output, always.

import type {
  Encounter,
  Symptom,
  Severity,
  Vitals,
  VitalMetric,
  RedFlagRule,
  SymptomCondition,
  VitalsCondition,
  TriageConfig,
  BreakdownFactor,
  FiredRedFlag,
  AcuityLevel,
  TriageResult,
  ComponentTotals,
} from './types';
import { DEFAULT_TRIAGE_CONFIG, LEVEL_LABELS } from './rubric';
import { buildRationale } from './explain';

const DAY_MS = 24 * 60 * 60 * 1000;
const SEVERITY_RANK: Record<Severity, number> = { mild: 1, moderate: 2, severe: 3 };

/** Normalize a token: lowercase, trim, collapse spaces/hyphens to underscores. */
export function norm(s: string): string {
  return s.trim().toLowerCase().replace(/[\s-]+/g, '_');
}

/** Effective categorical severity of a symptom (defaults to moderate). */
export function severityOf(s: Symptom): Severity {
  if (s.severity) return s.severity;
  if (typeof s.severityScore === 'number') {
    if (s.severityScore >= 7) return 'severe';
    if (s.severityScore >= 4) return 'moderate';
    return 'mild';
  }
  return 'moderate';
}

function round2(x: number): number {
  return Math.round(x * 100) / 100;
}

// ── Red-flag gate ──────────────────────────────────────────────────────────

function symptomSatisfies(cond: SymptomCondition, s: Symptom): boolean {
  if (s.negated) return false;
  if (cond.name && cond.name !== '*' && norm(cond.name) !== norm(s.name)) return false;
  const mods = (s.modifiers ?? []).map(norm);
  if (cond.anyModifier && !cond.anyModifier.some((m) => mods.includes(norm(m)))) return false;
  if (cond.allModifiers && !cond.allModifiers.every((m) => mods.includes(norm(m)))) return false;
  if (cond.minSeverity && SEVERITY_RANK[severityOf(s)] < SEVERITY_RANK[cond.minSeverity]) {
    return false;
  }
  return true;
}

function vitalsSatisfies(cond: VitalsCondition, vitals?: Vitals): boolean {
  const v = vitals?.[cond.metric];
  if (typeof v !== 'number') return false;
  switch (cond.op) {
    case 'lt':
      return v < cond.value;
    case 'lte':
      return v <= cond.value;
    case 'gt':
      return v > cond.value;
    case 'gte':
      return v >= cond.value;
    default:
      return false;
  }
}

function describeSymptom(s: Symptom): string {
  const mods = (s.modifiers ?? []).length ? ` (${(s.modifiers ?? []).join(', ')})` : '';
  return `${s.name}${mods}`;
}

/** Evaluate one rule against an encounter; returns match + what triggered it. */
function ruleFires(
  rule: RedFlagRule,
  encounter: Encounter,
): { fired: boolean; matched: string[] } {
  const matched: string[] = [];
  const symptoms = encounter.symptoms ?? [];

  // allOf: every clause must be satisfied by SOME present symptom.
  for (const cond of rule.allOf ?? []) {
    const hit = symptoms.find((s) => symptomSatisfies(cond, s));
    if (!hit) return { fired: false, matched: [] };
    matched.push(describeSymptom(hit));
  }

  // anyOf: at least one clause must match (if the array is present & non-empty).
  if (rule.anyOf && rule.anyOf.length > 0) {
    let any = false;
    for (const cond of rule.anyOf) {
      const hit = symptoms.find((s) => symptomSatisfies(cond, s));
      if (hit) {
        any = true;
        matched.push(describeSymptom(hit));
        break;
      }
    }
    if (!any) return { fired: false, matched: [] };
  }

  // vitalsAllOf: every vitals clause must be satisfied by provided vitals.
  for (const cond of rule.vitalsAllOf ?? []) {
    if (!vitalsSatisfies(cond, encounter.vitals)) return { fired: false, matched: [] };
    const v = encounter.vitals?.[cond.metric];
    matched.push(`${cond.metric} ${cond.op} ${cond.value} (=${v})`);
  }

  // Guard: a rule with no clauses at all never fires.
  const hasClause =
    (rule.allOf?.length ?? 0) + (rule.anyOf?.length ?? 0) + (rule.vitalsAllOf?.length ?? 0) > 0;
  if (!hasClause) return { fired: false, matched: [] };

  return { fired: true, matched };
}

/** Run every red-flag rule; return the ones that fired (the hard safety gate). */
export function evaluateRedFlags(
  encounter: Encounter,
  config: TriageConfig = DEFAULT_TRIAGE_CONFIG,
): FiredRedFlag[] {
  const fired: FiredRedFlag[] = [];
  for (const rule of config.redFlagRules) {
    const res = ruleFires(rule, encounter);
    if (res.fired) {
      fired.push({
        id: rule.id,
        label: rule.label,
        category: rule.category,
        dispatch911: rule.dispatch911,
        script: rule.script,
        matched: res.matched,
      });
    }
  }
  return fired;
}

// ── Vitals severity ────────────────────────────────────────────────────────

function bandFor(value: number, rubric: TriageConfig['vitalsRubric'][number]) {
  return rubric.bands.find(
    (b) => (b.min === undefined || value >= b.min) && (b.max === undefined || value < b.max),
  );
}

/** Score deviation of provided vitals from safe bands. Missing vitals ⇒ 0. */
export function scoreVitals(
  encounter: Encounter,
  config: TriageConfig = DEFAULT_TRIAGE_CONFIG,
): { points: number; factors: Array<{ label: string; detail: string; points: number }> } {
  const factors: Array<{ label: string; detail: string; points: number }> = [];
  let points = 0;
  const vitals = encounter.vitals;
  if (!vitals) return { points, factors };

  for (const entry of config.vitalsRubric) {
    const v = vitals[entry.metric as VitalMetric];
    if (typeof v !== 'number') continue;
    const band = bandFor(v, entry);
    if (!band || band.points === 0) continue;
    points += band.points;
    factors.push({
      label: entry.label,
      detail: `${v}${entry.unit} — ${band.severity}`,
      points: band.points,
    });
  }
  return { points, factors };
}

// ── Symptom acuity weights ─────────────────────────────────────────────────

/** Score each non-negated symptom by base weight × severity multiplier. */
export function scoreSymptoms(
  encounter: Encounter,
  config: TriageConfig = DEFAULT_TRIAGE_CONFIG,
): { points: number; factors: Array<{ label: string; detail: string; points: number }> } {
  const factors: Array<{ label: string; detail: string; points: number }> = [];
  let points = 0;

  for (const s of encounter.symptoms ?? []) {
    if (s.negated) continue;
    const key = norm(s.name);
    const base = config.symptomWeights[key] ?? config.defaultSymptomPoints;
    const sev = severityOf(s);
    const mult = config.severityMultipliers[sev] ?? 1;
    const pts = round2(base * mult);
    if (pts === 0) continue;
    points += pts;
    factors.push({
      label: s.name,
      detail: `${sev} (base ${base} × ${mult})`,
      points: pts,
    });
  }
  return { points: round2(points), factors };
}

// ── Risk modifiers ─────────────────────────────────────────────────────────

/** Score patient-level risk: age, pregnancy, comorbidities, meds. */
export function scoreRisk(
  encounter: Encounter,
  config: TriageConfig = DEFAULT_TRIAGE_CONFIG,
): { points: number; factors: Array<{ label: string; detail: string; points: number }> } {
  const factors: Array<{ label: string; detail: string; points: number }> = [];
  let points = 0;
  const r = encounter.patient;
  const rc = config.risk;
  if (!r) return { points, factors };

  if (typeof r.age === 'number') {
    if (r.age >= rc.elderlyAge) {
      points += rc.elderlyPoints;
      factors.push({ label: 'age', detail: `age ${r.age} ≥ ${rc.elderlyAge}`, points: rc.elderlyPoints });
    } else if (r.age < rc.infantAge) {
      points += rc.infantPoints;
      factors.push({ label: 'age', detail: `infant (age ${r.age})`, points: rc.infantPoints });
    }
  }

  if (r.pregnant) {
    points += rc.pregnancyPoints;
    factors.push({ label: 'pregnancy', detail: 'pregnant', points: rc.pregnancyPoints });
  }

  for (const c of r.comorbidities ?? []) {
    const pts = rc.comorbidityPoints[norm(c)] ?? rc.defaultComorbidityPoints;
    if (pts === 0) continue;
    points += pts;
    factors.push({ label: 'comorbidity', detail: c, points: pts });
  }

  for (const m of r.medications ?? []) {
    const pts = rc.medicationPoints[norm(m)] ?? rc.defaultMedicationPoints;
    if (pts === 0) continue;
    points += pts;
    factors.push({ label: 'medication', detail: m, points: pts });
  }

  return { points: round2(points), factors };
}

// ── Trajectory ─────────────────────────────────────────────────────────────

function complaintKey(encounter: Encounter): string {
  if (encounter.chiefComplaint) return norm(encounter.chiefComplaint);
  const first = (encounter.symptoms ?? []).find((s) => !s.negated);
  return first ? norm(first.name) : '';
}

function complaintMatches(a: string, b: string): boolean {
  if (!a || !b) return false;
  return a === b || a.includes(b) || b.includes(a);
}

/**
 * Score worsening trajectory: repeat same-complaint encounters within the
 * window raise acuity, plus a bonus if current severity exceeds prior severity.
 * `now` is the reference time (defaults to encounter.startedAt, else Date.now()).
 */
export function scoreTrajectory(
  encounter: Encounter,
  config: TriageConfig = DEFAULT_TRIAGE_CONFIG,
  now?: number,
): { points: number; factors: Array<{ label: string; detail: string; points: number }> } {
  const factors: Array<{ label: string; detail: string; points: number }> = [];
  const tc = config.trajectory;
  const priors = encounter.recentEncounters ?? [];
  if (priors.length === 0) return { points: 0, factors };

  const ref =
    now ?? (encounter.startedAt ? Date.parse(encounter.startedAt) : Date.now());
  const key = complaintKey(encounter);
  const windowMs = tc.windowDays * DAY_MS;

  const matched = priors.filter((p) => {
    const at = Date.parse(p.at);
    if (Number.isNaN(at)) return false;
    const age = ref - at;
    if (age < 0 || age > windowMs) return false;
    // If either side lacks a complaint, count it (same-patient recency signal).
    if (!key || !p.chiefComplaint) return true;
    return complaintMatches(key, norm(p.chiefComplaint));
  });

  if (matched.length === 0) return { points: 0, factors };

  let points = 0;

  const repeat = Math.min(matched.length * tc.repeatVisitPoints, tc.repeatVisitCap);
  if (repeat > 0) {
    points += repeat;
    factors.push({
      label: 'repeat visits',
      detail: `${matched.length} prior encounter(s) for "${key || 'same complaint'}" in ${tc.windowDays}d`,
      points: round2(repeat),
    });
  }

  // Worsening: current worst severity vs the worst recorded prior severity.
  const currentRank = Math.max(
    0,
    ...(encounter.symptoms ?? []).filter((s) => !s.negated).map((s) => SEVERITY_RANK[severityOf(s)]),
  );
  const priorRank = Math.max(
    0,
    ...matched.map((p) => (p.maxSeverity ? SEVERITY_RANK[p.maxSeverity] : 0)),
  );
  if (currentRank > priorRank && priorRank > 0) {
    points += tc.worseningPoints;
    factors.push({
      label: 'worsening severity',
      detail: `current severity exceeds prior encounters`,
      points: tc.worseningPoints,
    });
  }

  return { points: round2(points), factors };
}

// ── Level mapping ──────────────────────────────────────────────────────────

/** Map total weighted points to an ESI level (2–5); Level 1 is gate-only. */
export function levelFromPoints(points: number, config: TriageConfig = DEFAULT_TRIAGE_CONFIG): AcuityLevel {
  const t = config.levelThresholds;
  if (points >= t.level2) return 2;
  if (points >= t.level3) return 3;
  if (points >= t.level4) return 4;
  return 5;
}

// ── The engine entrypoint ──────────────────────────────────────────────────

/**
 * Compute an explainable acuity result for an encounter. Deterministic.
 *
 * @param encounter the unit to triage
 * @param config    the tunable rubric (defaults to DEFAULT_TRIAGE_CONFIG)
 * @param now       reference epoch-ms for trajectory windows (test determinism)
 */
export function triage(
  encounter: Encounter,
  config: TriageConfig = DEFAULT_TRIAGE_CONFIG,
  now?: number,
): TriageResult {
  const w = config.weights;

  const redFlags = evaluateRedFlags(encounter, config);
  const vitals = scoreVitals(encounter, config);
  const symptom = scoreSymptoms(encounter, config);
  const risk = scoreRisk(encounter, config);
  const trajectory = scoreTrajectory(encounter, config, now);

  const components: ComponentTotals = {
    vitals: round2(vitals.points * w.vitals),
    symptom: round2(symptom.points * w.symptom),
    risk: round2(risk.points * w.risk),
    trajectory: round2(trajectory.points * w.trajectory),
  };
  const totalPoints = round2(
    components.vitals + components.symptom + components.risk + components.trajectory,
  );

  // Build the transparent breakdown (always shown — even under a gate).
  const breakdown: BreakdownFactor[] = [];
  for (const rf of redFlags) {
    breakdown.push({
      component: 'red_flag',
      label: rf.label,
      detail: `HARD GATE → Level 1${rf.dispatch911 ? ' + 911' : ''} · matched: ${rf.matched.join('; ')}`,
      basePoints: 0,
      weight: w.redFlag,
      points: 0,
    });
  }
  const pushFactors = (
    component: BreakdownFactor['component'],
    weight: number,
    factors: Array<{ label: string; detail: string; points: number }>,
  ) => {
    for (const f of factors) {
      breakdown.push({
        component,
        label: f.label,
        detail: f.detail,
        basePoints: f.points,
        weight,
        points: round2(f.points * weight),
      });
    }
  };
  pushFactors('vitals', w.vitals, vitals.factors);
  pushFactors('symptom', w.symptom, symptom.factors);
  pushFactors('risk', w.risk, risk.factors);
  pushFactors('trajectory', w.trajectory, trajectory.factors);

  // The gate wins: any fired red flag forces Level 1.
  const gated = redFlags.length > 0;
  const level: AcuityLevel = gated ? 1 : levelFromPoints(totalPoints, config);
  const dispatch911 = redFlags.some((r) => r.dispatch911);

  const result: TriageResult = {
    level,
    levelLabel: LEVEL_LABELS[level],
    dispatch911,
    redFlags,
    totalPoints,
    components,
    breakdown,
    rationale: '', // filled below
    ...(dispatch911 ? { script: redFlags.find((r) => r.dispatch911)?.script } : {}),
  };
  result.rationale = buildRationale(result);
  return result;
}
