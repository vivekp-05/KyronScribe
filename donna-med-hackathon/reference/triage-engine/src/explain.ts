// @donna/triage-engine — deterministic rationale.
//
// Turns a computed TriageResult into a plain-language "why this level" a nurse
// can read, trust, and override. NO LLM, no network — the explanation is a pure
// function of the numbers, so it can never contradict the decision. (A clinic
// could optionally pass this string to an LLM to soften the wording; the
// grounded facts stay here.)

import type { TriageResult, BreakdownFactor } from './types';

const COMPONENT_LABELS: Record<BreakdownFactor['component'], string> = {
  red_flag: 'red-flag gate',
  vitals: 'vitals',
  symptom: 'symptoms',
  risk: 'risk',
  trajectory: 'trajectory',
};

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

/** The top N scoring factors (excluding the gate), most-weighty first. */
function topDrivers(result: TriageResult, n = 3): string[] {
  return result.breakdown
    .filter((f) => f.component !== 'red_flag' && f.points > 0)
    .sort((a, b) => b.points - a.points)
    .slice(0, n)
    .map((f) => `${COMPONENT_LABELS[f.component]}: ${f.label} (+${fmt(f.points)})`);
}

/**
 * Build the deterministic rationale for a triage result. Safe on any result;
 * never throws.
 */
export function buildRationale(result: TriageResult): string {
  // Red-flag path — the gate overrides everything.
  if (result.redFlags.length > 0) {
    const flags = result.redFlags
      .map((rf) => `${rf.label}${rf.matched.length ? ` [${rf.matched.join('; ')}]` : ''}`)
      .join('; ');
    const action = result.dispatch911
      ? ' Caller is instructed to hang up and dial 911.'
      : '';
    return (
      `RED FLAG — ${flags}. Hard-forced to ESI Level 1 (resuscitation).` +
      `${action} This safety gate overrides all point-based scoring ` +
      `(informational subtotal was ${fmt(result.totalPoints)} pts).`
    );
  }

  // Scored path.
  const c = result.components;
  const parts = [
    `vitals ${fmt(c.vitals)}`,
    `symptoms ${fmt(c.symptom)}`,
    `risk ${fmt(c.risk)}`,
    `trajectory ${fmt(c.trajectory)}`,
  ].join(' + ');

  const drivers = topDrivers(result);
  const driverStr = drivers.length
    ? ` Top drivers: ${drivers.join(', ')}.`
    : ' No point-scoring factors were present.';

  return (
    `ESI Level ${result.level} (${result.levelLabel}). ` +
    `Score ${fmt(result.totalPoints)} pts = ${parts}.${driverStr} ` +
    `No red-flag criteria met.`
  );
}
