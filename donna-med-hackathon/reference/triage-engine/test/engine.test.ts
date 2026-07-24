import { describe, it, expect } from 'vitest';
import {
  triage,
  evaluateRedFlags,
  scoreVitals,
  cloneConfig,
  DEFAULT_TRIAGE_CONFIG,
} from '../index';
import type { Encounter } from '../index';

// A fixed reference time so trajectory windows are deterministic.
const NOW = '2026-07-24T08:00:00.000Z';

function enc(partial: Partial<Encounter>): Encounter {
  return { symptoms: [], startedAt: NOW, ...partial };
}

// ── 1. Red-flag gate: every 911 path forces Level 1 ─────────────────────────
describe('red-flag gate → ESI Level 1 + 911', () => {
  const cases: Array<{ name: string; ruleId: string; enc: Encounter }> = [
    {
      name: 'suspected MI — chest pain radiating',
      ruleId: 'suspected_mi',
      enc: enc({ symptoms: [{ name: 'chest_pain', modifiers: ['radiation'] }] }),
    },
    {
      name: 'suspected MI — chest pain + diaphoresis',
      ruleId: 'suspected_mi',
      enc: enc({ symptoms: [{ name: 'chest_pain', modifiers: ['diaphoresis'] }] }),
    },
    {
      name: 'stroke FAST — facial droop',
      ruleId: 'stroke_fast',
      enc: enc({ symptoms: [{ name: 'facial_droop' }] }),
    },
    {
      name: 'stroke FAST — arm weakness',
      ruleId: 'stroke_fast',
      enc: enc({ symptoms: [{ name: 'arm_weakness' }] }),
    },
    {
      name: 'stroke FAST — slurred speech',
      ruleId: 'stroke_fast',
      enc: enc({ symptoms: [{ name: 'slurred speech' }] }), // note: space, normalized
    },
    {
      name: 'anaphylaxis — throat swelling + hives',
      ruleId: 'anaphylaxis',
      enc: enc({ symptoms: [{ name: 'throat_swelling' }, { name: 'hives' }] }),
    },
    {
      name: 'severe respiratory distress',
      ruleId: 'severe_respiratory_distress',
      enc: enc({ symptoms: [{ name: 'difficulty_breathing', severity: 'severe' }] }),
    },
    {
      name: 'suicidal ideation with plan',
      ruleId: 'suicidal_ideation_plan',
      enc: enc({ symptoms: [{ name: 'suicidal_ideation', modifiers: ['with_plan'] }] }),
    },
    {
      name: 'uncontrolled hemorrhage',
      ruleId: 'uncontrolled_hemorrhage',
      enc: enc({ symptoms: [{ name: 'uncontrolled_bleeding' }] }),
    },
    {
      name: 'active seizure',
      ruleId: 'active_seizure',
      enc: enc({ symptoms: [{ name: 'seizure', modifiers: ['ongoing'] }] }),
    },
    {
      name: 'unresponsive',
      ruleId: 'unresponsive',
      enc: enc({ symptoms: [{ name: 'unresponsive' }] }),
    },
    {
      name: 'thunderclap headache',
      ruleId: 'thunderclap_headache',
      enc: enc({ symptoms: [{ name: 'headache', modifiers: ['thunderclap'] }] }),
    },
    {
      name: 'critical hypoxia (vitals gate)',
      ruleId: 'critical_hypoxia',
      enc: enc({ symptoms: [], vitals: { spo2Pct: 82 } }),
    },
    {
      name: 'critical hypotension (vitals gate)',
      ruleId: 'critical_hypotension',
      enc: enc({ symptoms: [], vitals: { systolicBp: 75 } }),
    },
  ];

  for (const c of cases) {
    it(`${c.name} → Level 1, dispatch911, rule ${c.ruleId}`, () => {
      const r = triage(c.enc);
      expect(r.level).toBe(1);
      expect(r.levelLabel).toBe('resuscitation');
      expect(r.dispatch911).toBe(true);
      expect(r.redFlags.map((f) => f.id)).toContain(c.ruleId);
      expect(r.script && r.script.length).toBeGreaterThan(0);
      expect(r.rationale).toContain('RED FLAG');
    });
  }

  it('gate overrides a high point score (respiratory distress + fever + risk)', () => {
    const r = triage(
      enc({
        symptoms: [
          { name: 'difficulty_breathing', severity: 'severe' },
          { name: 'fever', severity: 'severe' },
        ],
        vitals: { heartRateBpm: 135 },
        patient: { age: 80, comorbidities: ['copd', 'cardiac'] },
      }),
    );
    expect(r.level).toBe(1);
    expect(r.dispatch911).toBe(true);
  });
});

// ── 2. Gate specificity: near-miss patterns do NOT fire ─────────────────────
describe('gate specificity', () => {
  it('plain chest pain (no radiation/diaphoresis) does NOT fire MI', () => {
    const r = triage(enc({ symptoms: [{ name: 'chest_pain', severity: 'moderate' }] }));
    expect(r.redFlags).toHaveLength(0);
    expect(r.level).not.toBe(1);
    // chest_pain base 3 × moderate 1 = 3 → Level 3 (urgent)
    expect(r.level).toBe(3);
  });

  it('negated chest pain with radiation does NOT fire MI', () => {
    const r = triage(
      enc({ symptoms: [{ name: 'chest_pain', modifiers: ['radiation'], negated: true }] }),
    );
    expect(r.redFlags).toHaveLength(0);
    expect(r.level).not.toBe(1);
  });

  it('suicidal ideation WITHOUT a plan does NOT fire the gate', () => {
    const r = triage(enc({ symptoms: [{ name: 'suicidal_ideation' }] }));
    expect(r.redFlags.map((f) => f.id)).not.toContain('suicidal_ideation_plan');
  });
});

// ── 3. Vitals severity scoring ──────────────────────────────────────────────
describe('vitals severity', () => {
  it('mild single-vital deviation scores fewer points than moderate', () => {
    const mild = triage(enc({ vitals: { spo2Pct: 93 } }));
    const moderate = triage(enc({ vitals: { spo2Pct: 90 } }));
    expect(mild.components.vitals).toBe(1);
    expect(moderate.components.vitals).toBe(2);
    expect(moderate.components.vitals).toBeGreaterThan(mild.components.vitals);
    // 1 pt and 2 pts both land in the less-urgent band
    expect(mild.level).toBe(4);
    expect(moderate.level).toBe(4);
  });

  it('multiple abnormal vitals sum and raise acuity', () => {
    const r = triage(enc({ vitals: { heartRateBpm: 130, systolicBp: 150, tempC: 38.5 } }));
    // HR 130 → 2, systolic 150 → 1, temp 38.5 → 1 = 4 pts → Level 3
    expect(r.components.vitals).toBe(4);
    expect(r.level).toBe(3);
    expect(r.redFlags).toHaveLength(0);
  });

  it('scoreVitals returns per-metric factors', () => {
    const v = scoreVitals(enc({ vitals: { spo2Pct: 90, tempC: 39.5 } }));
    expect(v.points).toBe(4); // 2 + 2
    expect(v.factors).toHaveLength(2);
  });

  it('no vitals → zero vitals points', () => {
    expect(scoreVitals(enc({})).points).toBe(0);
  });
});

// ── 4. Routine low-acuity → Level 4/5 ───────────────────────────────────────
describe('routine low-acuity', () => {
  it('mild sore throat + mild cough → Level 5 (non-urgent)', () => {
    const r = triage(
      enc({
        chiefComplaint: 'sore throat',
        symptoms: [
          { name: 'sore_throat', severity: 'mild' },
          { name: 'cough', severity: 'mild' },
        ],
      }),
    );
    expect(r.dispatch911).toBe(false);
    expect(r.redFlags).toHaveLength(0);
    expect(r.level).toBeGreaterThanOrEqual(4); // 4 or 5
    expect(r.level).toBe(5);
    expect(r.rationale).toContain('ESI Level 5');
  });
});

// ── 5. Worsening trajectory escalates ───────────────────────────────────────
describe('trajectory escalation', () => {
  const symptoms = [{ name: 'cough', severity: 'moderate' as const }];

  const baseline = enc({ chiefComplaint: 'cough', symptoms });
  const worsening = enc({
    chiefComplaint: 'cough',
    symptoms,
    recentEncounters: [
      { at: '2026-07-20T09:00:00.000Z', chiefComplaint: 'cough', maxSeverity: 'mild' },
      { at: '2026-07-14T09:00:00.000Z', chiefComplaint: 'cough', maxSeverity: 'mild' },
    ],
  });

  it('same single cough visit is low acuity', () => {
    const r = triage(baseline);
    expect(r.level).toBe(5);
    expect(r.components.trajectory).toBe(0);
  });

  it('a 3rd cough call in 2 weeks escalates acuity', () => {
    const base = triage(baseline);
    const esc = triage(worsening);
    // 2 priors × 1 = 2, worsening bonus +1 → trajectory 3; +0.75 symptom = 3.75 → Level 3
    expect(esc.components.trajectory).toBeGreaterThan(0);
    expect(esc.level).toBeLessThan(base.level);
    expect(esc.level).toBeLessThanOrEqual(3);
  });

  it('prior encounters outside the window do not count', () => {
    const stale = enc({
      chiefComplaint: 'cough',
      symptoms,
      recentEncounters: [
        { at: '2026-01-01T09:00:00.000Z', chiefComplaint: 'cough', maxSeverity: 'mild' },
      ],
    });
    expect(triage(stale).components.trajectory).toBe(0);
  });
});

// ── 6. Risk modifiers ───────────────────────────────────────────────────────
describe('risk modifiers', () => {
  it('elderly + comorbidities + anticoagulant add risk points', () => {
    const r = triage(
      enc({
        symptoms: [{ name: 'headache', severity: 'moderate' }],
        patient: { age: 78, comorbidities: ['cardiac'], medications: ['anticoagulant'] },
      }),
    );
    // age 1 + cardiac 1 + anticoagulant 1 = 3 risk pts
    expect(r.components.risk).toBe(3);
    expect(r.breakdown.some((f) => f.component === 'risk')).toBe(true);
  });

  it('pregnancy adds a risk point', () => {
    const r = triage(enc({ symptoms: [], patient: { pregnant: true } }));
    expect(r.components.risk).toBe(1);
  });
});

// ── 7. Config tunability changes the result ─────────────────────────────────
describe('config tunability', () => {
  const routine = enc({
    chiefComplaint: 'cough',
    symptoms: [
      { name: 'sore_throat', severity: 'mild' },
      { name: 'cough', severity: 'mild' },
    ],
  });

  it('raising the global symptom weight escalates the level', () => {
    const base = triage(routine);
    const tuned = cloneConfig();
    tuned.weights.symptom = 4;
    const r = triage(routine, tuned);
    expect(base.level).toBe(5);
    expect(r.level).toBeLessThan(base.level);
  });

  it('flu-season: raising the per-symptom cough weight escalates the level', () => {
    const base = triage(routine);
    const flu = cloneConfig();
    flu.symptomWeights.cough = 10; // clinic bumps respiratory weight
    const r = triage(routine, flu);
    expect(r.level).toBeLessThan(base.level);
  });

  it('lowering thresholds escalates without touching weights', () => {
    const base = triage(routine); // ~0.625 pts → Level 5
    const strict = cloneConfig();
    strict.levelThresholds = { level2: 3, level3: 1, level4: 0.5 };
    const r = triage(routine, strict);
    expect(r.level).toBeLessThan(base.level);
  });

  it('cloneConfig does not mutate the shared default', () => {
    const c = cloneConfig();
    c.weights.symptom = 99;
    c.symptomWeights.cough = 99;
    expect(DEFAULT_TRIAGE_CONFIG.weights.symptom).toBe(1);
    expect(DEFAULT_TRIAGE_CONFIG.symptomWeights.cough).toBe(0.75);
  });
});

// ── 8. Explainability contract ──────────────────────────────────────────────
describe('explainable output', () => {
  it('every result carries a breakdown and a human rationale', () => {
    const r = triage(
      enc({
        symptoms: [{ name: 'abdominal_pain', severity: 'severe' }],
        vitals: { heartRateBpm: 110 },
        patient: { age: 70 },
      }),
    );
    expect(r.breakdown.length).toBeGreaterThan(0);
    expect(r.rationale.length).toBeGreaterThan(0);
    // breakdown points reconcile with the weighted component totals
    const sum = r.breakdown
      .filter((f) => f.component !== 'red_flag')
      .reduce((a, f) => a + f.points, 0);
    expect(Math.round(sum * 100) / 100).toBe(r.totalPoints);
  });

  it('red-flag breakdown includes a red_flag component entry', () => {
    const r = triage(enc({ symptoms: [{ name: 'facial_droop' }] }));
    expect(r.breakdown.some((f) => f.component === 'red_flag')).toBe(true);
  });

  it('evaluateRedFlags reports what matched', () => {
    const flags = evaluateRedFlags(
      enc({ symptoms: [{ name: 'chest_pain', modifiers: ['radiation'] }] }),
    );
    expect(flags).toHaveLength(1);
    expect(flags[0].matched.join(' ')).toContain('chest_pain');
  });
});
