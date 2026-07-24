// @donna/triage-engine — the tunable data.
//
// Everything a clinic can change lives here as plain data: red-flag rules,
// vitals bands, per-symptom acuity weights, risk points, trajectory settings,
// and the point→level thresholds. Analog of the food-bank rubric/config: policy
// is an EXPLICIT human choice, not a hidden model behavior.

import type {
  RedFlagRule,
  VitalsRubric,
  TriageConfig,
  AcuityLevel,
} from './types';

/** Human-readable ESI level names. */
export const LEVEL_LABELS: Record<AcuityLevel, string> = {
  1: 'resuscitation',
  2: 'emergent',
  3: 'urgent',
  4: 'less-urgent',
  5: 'non-urgent',
};

// ── Red-flag rules (the hard safety gate) ──────────────────────────────────
//
// Any fired rule → Level 1 + (for all of these) the 911 path. Fail SAFE:
// over-escalate. Add a rule = push an object here; nothing else changes.
export const RED_FLAG_RULES: RedFlagRule[] = [
  {
    id: 'suspected_mi',
    label: 'Suspected heart attack',
    category: 'cardiac',
    dispatch911: true,
    forcesLevel: 1,
    script:
      'This could be a heart attack. Hang up and dial 911 now. Do not drive ' +
      'yourself — stay on the line with the 911 dispatcher.',
    // Chest pain WITH radiation or diaphoresis (sweating) — classic MI pattern.
    allOf: [
      {
        name: 'chest_pain',
        anyModifier: [
          'radiation',
          'radiating',
          'radiating_arm',
          'radiating_to_arm',
          'left_arm',
          'jaw',
          'radiating_jaw',
          'diaphoresis',
          'sweating',
          'cold_sweat',
        ],
      },
    ],
  },
  {
    id: 'stroke_fast',
    label: 'Possible stroke (FAST)',
    category: 'neuro',
    dispatch911: true,
    forcesLevel: 1,
    script:
      'These are stroke warning signs. Call 911 immediately — note the time ' +
      'symptoms started. Every minute counts.',
    // Any single FAST sign warrants 911 (fail-safe).
    anyOf: [
      { name: 'facial_droop' },
      { name: 'face_droop' },
      { name: 'facial_drooping' },
      { name: 'arm_weakness' },
      { name: 'one_sided_weakness' },
      { name: 'slurred_speech' },
      { name: 'difficulty_speaking' },
      { name: 'sudden_vision_loss' },
    ],
  },
  {
    id: 'anaphylaxis',
    label: 'Anaphylaxis',
    category: 'allergic',
    dispatch911: true,
    forcesLevel: 1,
    script:
      'This looks like a severe allergic reaction. Use an epinephrine auto-' +
      'injector if you have one and call 911 now.',
    // Airway/throat involvement PLUS a systemic allergic sign or exposure.
    allOf: [{ name: 'throat_swelling' }],
    anyOf: [
      { name: 'hives' },
      { name: 'allergen_exposure' },
      { name: 'known_allergen_exposure' },
      { name: 'tongue_swelling' },
      { name: 'lip_swelling' },
      { name: 'difficulty_breathing' },
    ],
  },
  {
    id: 'severe_respiratory_distress',
    label: 'Severe respiratory distress',
    category: 'respiratory',
    dispatch911: true,
    forcesLevel: 1,
    script:
      'You are having serious trouble breathing. Call 911 now and sit upright.',
    anyOf: [
      { name: 'difficulty_breathing', minSeverity: 'severe' },
      { name: 'shortness_of_breath', minSeverity: 'severe' },
      { name: 'unable_to_speak_full_sentences' },
      { name: 'gasping' },
      { name: 'cyanosis' },
    ],
  },
  {
    id: 'suicidal_ideation_plan',
    label: 'Suicidal ideation with plan',
    category: 'psychiatric',
    dispatch911: true,
    forcesLevel: 1,
    script:
      'Your safety matters and help is available right now. I am connecting ' +
      'you to 911 / the 988 Suicide & Crisis Lifeline — please stay with me.',
    allOf: [
      {
        name: 'suicidal_ideation',
        anyModifier: [
          'with_plan',
          'plan',
          'with_means',
          'means',
          'with_intent',
          'intent',
        ],
      },
    ],
  },
  {
    id: 'uncontrolled_hemorrhage',
    label: 'Uncontrolled hemorrhage',
    category: 'hemorrhage',
    dispatch911: true,
    forcesLevel: 1,
    script:
      'Apply firm direct pressure to the bleeding and call 911 immediately.',
    anyOf: [
      { name: 'uncontrolled_bleeding' },
      { name: 'hemorrhage' },
      { name: 'severe_bleeding' },
      { name: 'bleeding', minSeverity: 'severe' },
      { name: 'bleeding', anyModifier: ['uncontrolled', 'spurting', 'pulsatile'] },
    ],
  },
  {
    id: 'active_seizure',
    label: 'Active / prolonged seizure',
    category: 'neuro',
    dispatch911: true,
    forcesLevel: 1,
    script:
      'Call 911 now. Protect them from injury, do not restrain, and time the ' +
      'seizure.',
    anyOf: [
      { name: 'active_seizure' },
      { name: 'status_epilepticus' },
      { name: 'seizure', anyModifier: ['ongoing', 'continuous', 'status', 'prolonged'] },
    ],
  },
  {
    id: 'unresponsive',
    label: 'Unresponsive / not breathing',
    category: 'neuro',
    dispatch911: true,
    forcesLevel: 1,
    script:
      'Call 911 immediately. If they are not breathing normally, begin CPR — ' +
      'the dispatcher will coach you.',
    anyOf: [
      { name: 'unresponsive' },
      { name: 'unconscious' },
      { name: 'not_breathing' },
      { name: 'no_pulse' },
    ],
  },
  {
    id: 'thunderclap_headache',
    label: 'Thunderclap headache',
    category: 'neuro',
    dispatch911: true,
    forcesLevel: 1,
    script:
      'A sudden, worst-ever headache needs emergency evaluation. Call 911 now.',
    allOf: [
      {
        name: 'headache',
        anyModifier: ['thunderclap', 'worst_of_life', 'worst_ever', 'sudden_severe'],
      },
    ],
  },
  {
    id: 'critical_hypoxia',
    label: 'Critical hypoxia',
    category: 'respiratory',
    dispatch911: true,
    forcesLevel: 1,
    script: 'Oxygen level is dangerously low. Call 911 now.',
    vitalsAllOf: [{ metric: 'spo2Pct', op: 'lt', value: 85 }],
  },
  {
    id: 'critical_hypotension',
    label: 'Critical hypotension / shock',
    category: 'cardiac',
    dispatch911: true,
    forcesLevel: 1,
    script: 'Blood pressure is critically low. Call 911 now and lie down flat.',
    vitalsAllOf: [{ metric: 'systolicBp', op: 'lt', value: 80 }],
  },
];

// ── Vitals bands ───────────────────────────────────────────────────────────
// A value matches a band when (min===undefined || v>=min) && (max===undefined || v<max).
// Bands are non-overlapping; points 0 = within safe range.
export const VITALS_RUBRIC: VitalsRubric[] = [
  {
    metric: 'heartRateBpm',
    label: 'Heart rate',
    unit: 'bpm',
    bands: [
      { min: 60, max: 100, points: 0, severity: 'normal' },
      { min: 100, max: 120, points: 1, severity: 'mild tachycardia' },
      { min: 120, max: 140, points: 2, severity: 'moderate tachycardia' },
      { min: 140, points: 3, severity: 'severe tachycardia' },
      { min: 50, max: 60, points: 1, severity: 'mild bradycardia' },
      { max: 50, points: 2, severity: 'bradycardia' },
    ],
  },
  {
    metric: 'systolicBp',
    label: 'Systolic BP',
    unit: 'mmHg',
    bands: [
      { min: 90, max: 140, points: 0, severity: 'normal' },
      { min: 140, max: 160, points: 1, severity: 'stage 1 hypertension' },
      { min: 160, max: 180, points: 2, severity: 'stage 2 hypertension' },
      { min: 180, points: 3, severity: 'hypertensive crisis' },
      { min: 80, max: 90, points: 1, severity: 'borderline hypotension' },
      { max: 80, points: 3, severity: 'hypotension / shock' },
    ],
  },
  {
    metric: 'diastolicBp',
    label: 'Diastolic BP',
    unit: 'mmHg',
    bands: [
      { min: 60, max: 90, points: 0, severity: 'normal' },
      { min: 90, max: 100, points: 1, severity: 'stage 1 hypertension' },
      { min: 100, max: 120, points: 2, severity: 'stage 2 hypertension' },
      { min: 120, points: 3, severity: 'hypertensive crisis' },
      { min: 50, max: 60, points: 1, severity: 'borderline low' },
      { max: 50, points: 2, severity: 'low diastolic' },
    ],
  },
  {
    metric: 'spo2Pct',
    label: 'SpO2',
    unit: '%',
    bands: [
      { min: 95, points: 0, severity: 'normal' },
      { min: 92, max: 95, points: 1, severity: 'mild hypoxia' },
      { min: 88, max: 92, points: 2, severity: 'moderate hypoxia' },
      { max: 88, points: 3, severity: 'severe hypoxia' },
    ],
  },
  {
    metric: 'tempC',
    label: 'Temperature',
    unit: '°C',
    bands: [
      { min: 36, max: 38, points: 0, severity: 'normal' },
      { min: 38, max: 39, points: 1, severity: 'fever' },
      { min: 39, max: 40, points: 2, severity: 'high fever' },
      { min: 40, points: 3, severity: 'hyperpyrexia' },
      { min: 35, max: 36, points: 1, severity: 'mild hypothermia' },
      { max: 35, points: 3, severity: 'hypothermia' },
    ],
  },
  {
    metric: 'respRateBpm',
    label: 'Respiratory rate',
    unit: 'breaths/min',
    bands: [
      { min: 12, max: 20, points: 0, severity: 'normal' },
      { min: 20, max: 24, points: 1, severity: 'mild tachypnea' },
      { min: 24, max: 30, points: 2, severity: 'moderate tachypnea' },
      { min: 30, points: 3, severity: 'severe tachypnea' },
      { min: 8, max: 12, points: 1, severity: 'mild bradypnea' },
      { max: 8, points: 3, severity: 'bradypnea' },
    ],
  },
];

// ── Per-symptom base acuity weights ────────────────────────────────────────
// Base points BEFORE the severity multiplier. A clinic raises, say, respiratory
// weights during flu season by editing these numbers.
export const SYMPTOM_WEIGHTS: Record<string, number> = {
  chest_pain: 3,
  difficulty_breathing: 3,
  shortness_of_breath: 2.5,
  palpitations: 2,
  syncope: 2.5,
  confusion: 3,
  numbness: 2,
  weakness: 1.5,
  seizure: 3,
  severe_abdominal_pain: 3,
  abdominal_pain: 2,
  vomiting: 1.5,
  diarrhea: 1.25,
  dehydration: 1.5,
  headache: 1,
  dizziness: 1.5,
  fever: 1.5,
  cough: 0.75,
  sore_throat: 0.5,
  congestion: 0.25,
  runny_nose: 0.25,
  rash: 0.75,
  hives: 1.5,
  allergic_reaction: 1.5,
  back_pain: 1,
  laceration: 1.25,
  fall: 1.5,
  fatigue: 0.75,
  ear_pain: 0.5,
  eye_pain: 1,
  urinary_symptoms: 1,
  anxiety: 1,
  depression: 1,
  suicidal_ideation: 3,
};

// ── The default, fully-tunable config ──────────────────────────────────────
export const DEFAULT_TRIAGE_CONFIG: TriageConfig = {
  weights: { redFlag: 1, vitals: 1, symptom: 1, risk: 1, trajectory: 1 },
  levelThresholds: { level2: 6, level3: 3, level4: 1 },
  severityMultipliers: { mild: 0.5, moderate: 1, severe: 1.5 },
  defaultSymptomPoints: 1,
  symptomWeights: SYMPTOM_WEIGHTS,
  redFlagRules: RED_FLAG_RULES,
  vitalsRubric: VITALS_RUBRIC,
  risk: {
    elderlyAge: 65,
    elderlyPoints: 1,
    infantAge: 1,
    infantPoints: 1,
    pregnancyPoints: 1,
    defaultComorbidityPoints: 0.25,
    comorbidityPoints: {
      cardiac: 1,
      chf: 1.5,
      copd: 1,
      asthma: 0.75,
      diabetes: 0.5,
      ckd: 0.75,
      immunocompromised: 1,
      cancer: 1,
      hypertension: 0.5,
      stroke_history: 1,
      seizure_disorder: 0.75,
    },
    defaultMedicationPoints: 0,
    medicationPoints: {
      anticoagulant: 1,
      warfarin: 1,
      insulin: 0.5,
      immunosuppressant: 1,
      chemotherapy: 1,
      steroids: 0.5,
      opioid: 0.5,
    },
  },
  trajectory: {
    windowDays: 30,
    repeatVisitPoints: 1,
    repeatVisitCap: 3,
    worseningPoints: 1,
  },
};

/**
 * Shallow-ish clone helper so callers can tune a copy without mutating the
 * shared default. Deep-clones the nested objects the engine reads.
 */
export function cloneConfig(config: TriageConfig = DEFAULT_TRIAGE_CONFIG): TriageConfig {
  return {
    ...config,
    weights: { ...config.weights },
    levelThresholds: { ...config.levelThresholds },
    severityMultipliers: { ...config.severityMultipliers },
    symptomWeights: { ...config.symptomWeights },
    redFlagRules: config.redFlagRules.map((r) => ({ ...r })),
    vitalsRubric: config.vitalsRubric.map((v) => ({ ...v, bands: v.bands.map((b) => ({ ...b })) })),
    risk: {
      ...config.risk,
      comorbidityPoints: { ...config.risk.comorbidityPoints },
      medicationPoints: { ...config.risk.medicationPoints },
    },
    trajectory: { ...config.trajectory },
  };
}
