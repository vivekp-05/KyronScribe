// @donna/triage-engine — public entrypoint.
//
// The deterministic, explainable clinical acuity engine for Donna-for-medicine.
// No external APIs, no keys, no LLM in the acuity decision.
//
//   import { triage, DEFAULT_TRIAGE_CONFIG } from '@donna/triage-engine';
//   const result = triage(encounter);
//   // result.level (1–5), result.dispatch911, result.redFlags,
//   // result.breakdown, result.rationale

export * from './src/types';
export {
  triage,
  evaluateRedFlags,
  scoreVitals,
  scoreSymptoms,
  scoreRisk,
  scoreTrajectory,
  levelFromPoints,
  severityOf,
  norm,
} from './src/engine';
export { buildRationale } from './src/explain';
export {
  DEFAULT_TRIAGE_CONFIG,
  RED_FLAG_RULES,
  VITALS_RUBRIC,
  SYMPTOM_WEIGHTS,
  LEVEL_LABELS,
  cloneConfig,
} from './src/rubric';
