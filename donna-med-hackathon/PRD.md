# Donna — Product Requirements Document (Medical)

> **Donna** is the AI front desk + clinical intelligence layer for a clinic.
> A patient calls, Donna answers, triages, transcribes, and builds/updates their
> longitudinal record — then hands the provider a doctor-ready SOAP note and an
> explainable acuity triage. **And the system gets sharper with every call.**

- **Status:** v1 spec — Self-Evolving Agents Hackathon build (tokens&, SF, 2026-07-24, ~10 hrs)
- **Working name:** Donna (medical). Fusion of **Donna** (food-bank dispatcher) + **KyronScribe** (clinical scribe).
- **Team:** Vivek Patel, Sharique Khatri
- **Repos being fused:** `vivekp-05/Donna` (telephony + agents + deterministic core + state machine) · `sharique2004/KyronScribe` (SOAP engine + ICD-10 + self-improving diagnostics)

---

## 0. The one-line reframe

Donna-for-food-banks was **"AI at the edges, deterministic fairness math in the middle."**

Donna-for-medicine is **"AI drafts, humans decide, and every clinical action is governed and audited — while the agents self-evolve from each doctor's corrections."**

The signature architectural move survives the refactor: the **allocation/scoring engine** becomes a **deterministic, explainable triage-acuity engine**. You cannot hand a black box the decision "is this a heart attack or heartburn?" — so you don't. The LLM structures the messy human edges; a transparent rubric owns the acuity call; the doctor owns the medicine.

---

## 1. The Problem

Primary-care and specialty clinics run on two broken bottlenecks:

**The front desk is drowning.**
- Patients wait on hold; calls get missed; after-hours callers hit voicemail voids.
- Intake is manual — a receptionist types symptoms into a box while the patient talks.
- Context evaporates between calls. The same patient calls three times about the same cough and each call starts from zero.
- Telephone triage is high-stakes and error-prone — a non-clinician deciding "come in now vs. book next week."

**The doctor is drowning in documentation.**
- Clinicians spend ~2 hrs on paperwork for every 1 hr of patient care ("pajama time"). Documentation burden is a top driver of physician burnout.
- The note is written *after* the encounter, from memory, losing detail.
- Prior-visit context is buried in the EHR; the doctor re-reads charts instead of seeing patients.

**The gap between them.** What the patient said on the phone at 8am rarely reaches the doctor in structured form at 2pm. The handoff is lossy.

### Who feels it
- **Patient** — waits, repeats themselves, isn't sure if their symptom is urgent.
- **Receptionist / front desk** — phone tag, manual intake, no triage backup.
- **Nurse / triage** — needs a prioritized queue, not a random call list.
- **Doctor / provider** — wants the chart pre-built and the context surfaced.
- **Clinic admin** — wants throughput, compliance, and an audit trail.

---

## 2. The Solution — in one breath

A patient calls → Donna answers by voice → transcribes and **extracts structured symptoms** → **matches or creates the patient (Patient ID)** → runs a **deterministic acuity triage** (with red-flag / 911 detection) → writes a live **SOAP note** with **ICD-10 codes** → drops it on the **receptionist's live board** and into the **doctor's dashboard** → the doctor reviews, corrects, and signs → **the corrections become training signal, and Donna's triage/scribe models self-improve.**

Two screens, one brain, a closed learning loop.

---

## 3. Users & Personas

| Persona | Primary screen | Core need |
|---|---|---|
| **Patient (caller)** | (phone, no screen) | Be heard, be routed correctly, not repeat themselves |
| **Receptionist** | **Screen 1 — Live Call Console** | See the call land structured; confirm/patch; never miss urgency |
| **Triage nurse** | Screen 1 (queue view) | Patients sorted by acuity, not arrival order |
| **Doctor / provider** | **Screen 2 — Provider Dashboard** | Pre-built chart, prior context, sign off fast |
| **Clinic admin** | Analytics / control plane | Throughput, compliance, audit, model quality |

---

## 4. The Two Screens (core ask)

### Screen 1 — Receptionist / Live Call Console
*Refactor of Donna's `DemoStage` / `Feed` + KyronScribe intake.*

- **Live call board** — inbound calls as cards; state (ringing → in-call → triaged → saved).
- **Live transcript** — streaming ASR, speaker-labeled, as the patient talks.
- **Real-time entity extraction** — chief complaint, symptoms, onset, severity, meds, allergies light up in a structured panel *while the call is happening*.
- **Patient match / create** — Donna searches the patient store by name + DOB + phone; either attaches to an existing **Patient ID** (and shows "returning patient — 2 prior encounters") or mints a new one.
- **Acuity badge** — deterministic triage level (ESI-style 1–5) with a color and the one-line "why."
- **Red-flag / 911 banner** — if the caller reports stroke/MI/anaphylaxis-type symptoms, a loud banner + Donna verbally instructs them to hang up and dial 911.
- **Receptionist "whisper" assist** — Donna suggests the next question / flags missing intake fields.
- **Save to record** — one click writes the encounter to the patient's file and pushes it to the doctor's dashboard (real-time via BAND).

### Screen 2 — Doctor / Provider Dashboard
*Refactor of KyronScribe provider view + Donna's `DetailPanel`.*

- **Patient sidebar** — searchable, sortable by acuity / recency / unsigned; badges for red flags and new encounters.
- **Patient detail** on click:
  - **Longitudinal timeline** — every prior call/visit, symptom trends ("3rd cough call in 2 weeks → escalate").
  - **Current-visit SOAP note** — streams in (Subjective / Objective / Assessment / Plan) with a **red-flag pre-scan banner**.
  - **ICD-10 codes** — semantic-matched, click to accept/replace.
  - **Prior-encounter context** — surfaced inline (model tool-calls `get_patient_history`).
  - **Version diff** — word-level diff vs. the last signed note; immutable version history.
  - **Provider Copilot** — chat: "summarize her last 3 visits," "draft a referral to cardiology," "what changed since March?"
  - **Sign-off** — doctor edits, signs; note becomes an immutable version; **the edit delta is captured as a learning signal.**
  - **Print / export** — clinical-styled PDF.

---

## 5. Full Functionality — prioritized (MoSCoW)

### MUST (demo-critical, win-in-a-day)
- Inbound voice call → live transcript → structured symptom extraction.
- Patient match/create with persistent **Patient ID**; returning-caller recognition.
- **Deterministic acuity triage** (ESI-style 1–5) with visible reasoning — *the IP*.
- **Red-flag / 911 emergency deflection** on the live call (safety-critical + demo wow).
- Streaming **SOAP note** + **ICD-10** on the doctor dashboard.
- Two live screens updating in real time (receptionist ↔ doctor).
- **Self-evolving loop**: capture doctor corrections → measurable model/triage improvement, shown as a live curve.
- Canned/cached demo path so no live latency can stall the pitch (inherit Donna's mock mode + `demo.sh`).

### SHOULD
- Longitudinal patient timeline + symptom trends across encounters.
- Provider Copilot chat (summarize / draft referral / ask about history).
- Immutable note versioning + word-level version diff (from KyronScribe).
- Receptionist "whisper" assist (suggested questions, missing-field prompts).
- Medication & allergy capture with basic interaction/allergy conflict flags.
- Multilingual intake (patient calls in Spanish → Donna handles + transcribes/translates) — accessibility + equity + demo wow.
- Consent-to-record capture at call start (compliance).
- Patient callback for missing info / results / appointment confirmation (outbound VAPI — Donna already does outbound).
- Nurse triage queue sorted by acuity.
- After-hours / voicemail mode.

### COULD
- Appointment scheduling / booking during the call.
- Referral & prescription draft generation (Provider Copilot).
- Insurance + reason-for-visit capture.
- Confidence flags — Donna marks where it's unsure and routes to a human.
- Analytics dashboard — call volume, avg acuity, documentation-time saved, model-improvement curve.
- Symptom body-map visualization (repurpose Donna's `MapView`).
- De-identification pipeline for the training/label store (privacy for the learning loop).

### WON'T (this hackathon)
- Real EHR (Epic/Cerner) write-back — show the interface seam, don't build it.
- Full auth / multi-tenant / production hardening.
- Autonomous diagnosis or autonomous prescribing — **Donna never decides medicine.**
- Wearable/vitals bedside ingestion (mention as the Actian-edge roadmap).

---

## 6. The Triage Engine (the IP — direct analog of the scoring engine)

Runs **per encounter**. Deterministic, transparent, tunable — no LLM touches the acuity decision.

```
acuity(encounter) =
    red_flag_gate            # HARD GATE: any life-threat symptom → level 1, 911 path, stop
  + vitals_severity          # if vitals given (HR/BP/SpO2/temp), score deviation from safe range
  + symptom_acuity_weights   # per-symptom base acuity from a tunable rubric
  + risk_modifiers           # age, comorbidities, meds, pregnancy from patient memory
  + trajectory               # worsening across recent encounters raises acuity
  → ESI-style level 1 (resuscitation) … 5 (non-urgent), with a visible breakdown
```

- **Red-flag gate** — chest pain + radiating arm, facial droop / slurred speech (FAST), anaphylaxis, suicidal ideation → immediate level 1 + 911 script. This is the cold-chain "hard gate" reborn as a safety gate.
- **Weights are clinician-tunable** (like the food-bank sliders) — policy is an explicit human choice, not a hidden model behavior. A clinic can raise the weight on respiratory symptoms during flu season.
- **Explainable** — every acuity level ships with "why this level" so a nurse can trust and override it. Doctor override in one click; the override feeds the learning loop.

*Why deterministic:* it's fast, reproducible, and **defensible**. A clinician will not hand triage to a black box, and a regulator will not accept "the LLM felt it was urgent."

---

## 7. Data Model

*Storage-agnostic — the shape behind a `PatientStore` interface (Donna's `MemoryStore` pattern, ~14 methods). JSON store for the demo; Postgres (KyronScribe) or Cloudflare D1 in prod; **Actian VectorAI DB** for the vector/semantic side.*

```
patient
  id (Patient ID) · name · dob · phone · language · created_at
  allergies[] · medications[] · conditions[]        # reconciled over time
  risk_flags[]                                       # age, pregnancy, comorbidities

encounter            (1 patient → N encounters — the "donation → items" analog)
  id · patient_id · channel (phone|walkin|portal) · started_at · raw_transcript
  chief_complaint · status: intake | triaged | charted | signed

symptom              (1 encounter → N symptoms — first-class entities)
  id · encounter_id · name · onset · severity · duration · body_site · negated?

triage_record
  encounter_id · acuity_level (1-5) · red_flags[] · rubric_breakdown{} · routed_to

soap_note
  encounter_id · subjective · objective · assessment · plan · icd10[]
  provider_id · signed_at

note_version          # append-only, immutable (KyronScribe pattern)
  id · note_id · content · author · created_at · is_ai_draft?

clinical_lesson       # self-improving memory (KyronScribe): correction → future prompt
  id · pattern_embedding · lesson_text · source_correction_id · created_at

audit_event           # every agent/human action (Guild-governed)
  id · actor (agent|user) · action · encounter_id · at · payload_hash

triage_config
  weights{red_flag, vitals, symptom, risk, trajectory}
  autopilot: bool · red_flag_rules[]                 # clinician-editable
```

---

## 8. The Self-Evolving Loop (theme centerpiece)

The hackathon theme is **Self-Evolving Agents.** Donna self-evolves through **two complementary mechanisms** — one at the weights, one at the memory:

**(A) Weight-level — Fastino Pioneer adaptive inference.**
The symptom-extraction (NER) and triage-classification tasks run on a **task-specific model (TLM / GLiNER)** served by Pioneer. Every time a doctor accepts or corrects a triage level or an extracted symptom, that correction is a labeled example. Pioneer **continuously retrains the deployed model on live traffic and auto-promotes improved checkpoints.** The model literally gets better at *this clinic's* patients over the day. This is not a bolt-on — Pioneer's "adaptive inference" *is* the hackathon theme.

**(B) Memory-level — clinical-lesson RAG (KyronScribe, on Actian).**
When a doctor revises a SOAP assessment, the delta is distilled into a **clinical lesson**, embedded, and stored. On the next similar encounter, the lesson is **semantically retrieved and injected into the scribe's prompt** — so the note is drafted right the second time. Vector search runs on **Actian VectorAI DB**, on-prem/edge, so PHI never leaves the clinic.

**The money-shot metric (show on stage):** *SOAP edit-distance* and *triage-correction rate* over successive calls — a live curve that **trends down** as Donna learns. "Call #1 needed 8 doctor edits. Call #12 needed 1." That is a self-evolving agent, quantified.

---

## 9. Agent Roster (refactor of Donna's 5 agents)

| # | Food-bank agent | → Medical agent | Trigger | Runtime |
|---|---|---|---|---|
| 0 | Intake Receptionist | **Intake Receptionist** | Patient phones in | VAPI in-call · Gemini |
| 1 | Intake Parser | **Clinical Intake Parser** — transcript → structured symptoms/meds/allergies | Transcript arrives | **Pioneer TLM/GLiNER** (NER) + Gemini |
| — | Scoring Engine | **Triage Acuity Engine** — deterministic ESI + red-flag gate | Encounter stored | **Deterministic code** |
| 2 | Offer Drafter | **Scribe / SOAP Generator** — streaming SOAP + ICD-10 | After triage | Gemini streaming + **Actian** (ICD-10) |
| 3 | Recipient Caller | **Patient Callback** — missing info / results / appt confirm (outbound) | Info needed / follow-up | VAPI + Gemini |
| 4 | Manager Copilot | **Provider Copilot** — summarize, draft referral, tune config | Doctor chats | Gemini |
| 5 | Donor Callback | *(merged into Patient Callback)* | — | — |
| — | — | **Care Room (BAND)** — real-time agent↔agent↔human sync | Every call | **BAND** |
| — | — | **Control Plane (Guild)** — governs + audits every agent action | Always | **Guild** |

Keep Donna's `dispatchMachine.ts` state machine (webhook-driven, no blocking promises), `voice/inbound.ts` + `voice/vapi.ts` for telephony, and the `PatientStore` interface. Graft KyronScribe's SSE SOAP streaming, `note_versions`, ICD-10 semantic search, red-flag pre-scan, and self-improving-diagnostics loop where the food-bank "offer/score" output used to be.

---

## 10. Sponsor Integration & "Brownie Points" Strategy

Every sponsor maps to a **real** component — nothing forced. Multiple judges per sponsor.

| Sponsor | What they are | Donna component | Judge(s) in the room | Pitch line |
|---|---|---|---|---|
| **Google DeepMind** | Gemini (headline) | Conversation, SOAP generation, reasoning, function-calling, multilingual | **Paige Bailey** (speaker + judge) | "Gemini is Donna's voice and clinical brain." |
| **Fastino / Pioneer** | Adaptive inference, TLMs, self-retraining | **The self-evolving triage/NER model** | **Kelton Zhang** (speaker + judge) | "Pioneer *is* the self-evolving agent — our triage model retrains on doctor corrections, live." |
| **BAND** | Real-time agent↔agent↔human comms | The **Care Room**: receptionist ↔ doctor ↔ agents in one synchronized room | **Ofer Mendelevitch** (judge) | "The 8am phone call reaches the 2pm doctor, structured and live, over BAND." |
| **Actian** | Portable vector DB for edge / regulated AI | Patient-history RAG, ICD-10 search, clinical-lesson memory — **on-prem/edge** | *(judging TBD)* | "PHI never leaves the clinic. Named use case: remote healthcare monitoring." |
| **Guild** | Control plane for AI agents (governance + audit) | Governs + audits every agent action touching PHI | **Tamao Nakahara, Elijah Seabock** (2 judges) | "Every AI action on a chart is governed and fully traceable — table stakes for medicine." |
| **Replay** | Drop-in QA for web apps | QA the two React dashboards | **Brian Hackett** (speaker + judge) | "We ship tested UIs — Replay covers both consoles." |

**Prize-track strategy.** Hackathons like this award a grand prize **plus per-sponsor bounties.** Donna authentically qualifies for **all six** — realistically we deeply wire **3** (Gemini + Pioneer + one of BAND/Actian/Guild) and credibly narrate the rest with a working seam. Pioneer is the highest-leverage: it's a sponsor bounty *and* the theme. Guild is second (two judges, easy real integration). BAND third (one judge, natural fit, flashy).

**Reality check:** integrating 6 SDKs in 10 hours is not real. Pick 3 to wire, stub the rest behind clean interfaces (Donna already does this — `LlmClient`, `MemoryStore`, `VOICE_PROVIDER`), and be honest on stage about which are live.

---

## 11. Trust, Safety & Compliance

Medicine is unforgiving — this section is a differentiator, not boilerplate.

- **Human-in-the-loop, always.** Donna drafts; the doctor decides and signs. No autonomous diagnosis or prescription.
- **Deterministic, explained triage** — every acuity level shows its reasoning; one-click override.
- **Red-flag / 911 deflection** — life-threat symptoms trigger an immediate 911 instruction to the caller and a loud receptionist banner. Fail *safe* (over-escalate).
- **Hallucination guards** (carry over both codebases' hard-won lessons):
  - KyronScribe's `<INSUFFICIENT>` tag — if the transcript lacks content, Donna says so instead of inventing a note.
  - Donna's live-call lesson — an in-call model *fabricated* a name and provenance; prompts now name the operator and **forbid invention**. Same guard here: Donna never invents a symptom, med, or history.
- **Audit trail (Guild)** — every agent + human action on a chart is logged and traceable.
- **PHI residency (Actian)** — patient data + vectors stay on-prem/edge; HIPAA-friendly by construction.
- **Consent-to-record** captured at call start.
- **De-identification** before anything enters the training/label store.
- **Immutable versioning** — notes are append-only; nothing is silently edited.

---

## 12. Architecture (data flow)

```
  Patient phone call ─▶ VAPI (Twilio) ─▶ inbound.ts / dispatchMachine.ts
        │  Deepgram ASR + Gemini in-call                    │
        ▼                                                   ▼
  Live transcript ─▶ Clinical Intake Parser ────────▶  PatientStore  ◀── Actian VectorAI
        │            (Pioneer TLM/GLiNER + Gemini)    (patient match/create,        (RAG:
        ▼                                              encounters, symptoms)     history · ICD-10 · lessons)
  Triage Acuity Engine (deterministic ESI + red-flag gate)
        │  acuity 1–5 + 911 path + explained breakdown
        ▼
  Scribe / SOAP Generator (Gemini streaming SSE) ─▶ SOAP + ICD-10 + red-flag pre-scan
        │
        ├──────────── BAND Care Room (real-time sync) ───────────┐
        ▼                                                        ▼
  Screen 1: Receptionist Console                    Screen 2: Provider Dashboard
  (live call, transcript, entities, acuity,         (sidebar, timeline, SOAP, ICD-10,
   patient match, 911 banner, save)                  diff, Copilot, sign-off)
                                                             │
                                    doctor corrections ──────┘
                                                             ▼
                          Self-evolving loop:  Pioneer retrains TLM  +  clinical-lesson RAG (Actian)
                                                             │
                          Guild control plane governs + audits every step above ───────────────┘

  Patient Callback (outbound VAPI) ⇄ PatientStore  — results, missing info, appt confirm
```

**Stack (locked 2026-07-24):** VAPI+Twilio (voice) · Deepgram (ASR) · Gemini (brains/SOAP/multilingual) · Pioneer (self-evolving triage/NER) · Actian VectorAI (on-prem vectors, local-embedding fallback) · BAND (real-time care room) · Guild (control plane/audit) · **Node/Express (KyronScribe base) deployed to Railway/Render/Fly** (public HTTPS URL so VAPI/Twilio webhooks hit it directly; long-lived process) · React+Vite+Tailwind (both dashboards) · **managed Postgres (Neon/Supabase)** behind `PatientStore` · Replay (QA). *No AWS.*

---

## 13. Build Plan — hour-by-hour (~10 hrs, 9:30a–7:30p)

Build the **intelligence for real**; simulate the **expensive plumbing** (inherit Donna's mock mode so the demo works offline).

| Time | Build |
|---|---|
| 0–1h | Fork KyronScribe as the base (it's already medical). Rename → Donna. Stand up `PatientStore` + seed patients (incl. returning "Margaret Chen"). |
| 1–2.5h | **Triage Acuity Engine** (deterministic ESI + red-flag gate). Unit-test the red-flag gate + one 911 path. *This is the star — build it real.* |
| 2.5–4h | Clinical Intake Parser: transcript → structured symptoms (Gemini; wire Pioneer/GLiNER if time). Patient match/create + Patient ID. |
| 4–5.5h | **Screen 1 — Receptionist Console**: live transcript, entity panel, acuity badge, 911 banner, save. (Refactor `DemoStage`/`Feed`.) |
| 5.5–7h | **Screen 2 — Provider Dashboard**: sidebar + streaming SOAP + ICD-10 + timeline. (KyronScribe view + `DetailPanel`.) |
| 7–8h | **Self-evolving loop**: capture doctor edits → retrain/lesson stub → **live improvement curve**. |
| 8–9h | Wire the flashiest sponsor (BAND care-room OR Guild audit panel). Provider Copilot chat. |
| 9–10h | Canned demo scenario + one real inbound VAPI call if ahead. Polish. Rehearse pitch. |

**Non-negotiables for demo day:**
1. A **canned/cached path** (Margaret Chen scenario) so no live latency stalls the pitch.
2. The **self-evolving improvement curve** — the theme, quantified.
3. The **911 red-flag moment** — the emotional/safety beat judges remember.

---

## 14. Demo Script (2-minute pitch)

1. *"Margaret Chen, 71, calls her clinic at 8am with chest tightness."* Play/trigger the inbound call.
2. Donna answers, asks 3 questions; the **transcript streams** on the Receptionist Console; symptoms extract live.
3. **Red-flag fires** — chest pain + radiating arm → acuity **Level 1**, Donna tells her to hang up and call 911, banner blares. *(Safety beat.)*
4. Reset to a routine case (or continue post-stabilization): Donna **recognizes Margaret** — "returning patient, 2 prior encounters" — mints/attaches her Patient ID.
5. Switch to **Screen 2 — Provider Dashboard**: the doctor opens Margaret; her **SOAP note streams in** with ICD-10 and a red-flag pre-scan; her **prior visits** are right there.
6. Doctor **corrects one line** and signs. That correction is captured.
7. **Closer — the self-evolving curve:** "Watch call #12. Same symptom cluster — but now Donna drafts it with *one* edit instead of eight, because Pioneer retrained on Dr. Chen's corrections and the clinical-lesson memory kicked in. **The agent evolved itself, on our data, in one afternoon.**"

---

## 15. Impact & Win-Probability Scorecard

Honest assessment. Scored 0–10 per axis (10 = best).

| Axis | Score | Rationale |
|---|---:|---|
| **Sponsor fit** | **9.5** | All 6 sponsors map to real components; Pioneer *is* the theme; Guild has 2 judges, DeepMind/Pioneer/BAND/Replay each have a judge. Rare coverage. |
| **Theme fit (self-evolving)** | **8.5** | Two genuine self-evolution mechanisms (Pioneer weights + lesson RAG), quantified live. Slightly at risk of "is the retrain real?" scrutiny. |
| **Head start / feasibility** | **9.0** | Two working codebases already exist; KyronScribe is *already* medical. Fusion + reskin is realistic in 10 hrs. |
| **Impact / resonance** | **8.0** | Healthcare burnout + telephone triage is real, understandable, emotional. 911 beat lands. |
| **Novelty / differentiation** | **6.0** | *Weakest axis.* "AI medical scribe" is crowded (Abridge, Nabla, Ambience, Suki). Differentiators = self-evolving triage + live-call-to-record loop + on-prem edge. Must be pitched sharply or it reads as "exists." |
| **Demo wow** | **8.5** | Live call → structured chart → 911 moment → self-improvement curve is a strong arc. |
| **Execution risk** | **6.5** | Fusing 2 codebases + wiring sponsors in a day is ambitious; integration + latency risk. Mocks mitigate. |

**Composite read:**
- **Win *a* prize (sponsor bounty):** **~65–75%.** Sponsor fit is the strongest lever and there are multiple tracks. Pioneer + Guild are the most winnable.
- **Win the grand prize:** **~25–35%.** Strong contender, but the "medical scribe is a done idea" perception and execution risk cap it. The self-evolving angle + the 911 safety beat are what push it up.

**Biggest levers to raise the odds:**
1. **Lean all-in on self-evolving** (the theme) — make the improvement curve undeniable and central, not a footnote.
2. **Wire Pioneer for real** — it's the theme *and* a bounty; a live retrain-on-corrections demo is the single highest-value build.
3. **Sharpen novelty** — lead with "the front desk and the chart, learning together" — not "another scribe."
4. **Nail the 911 safety beat** — it's the memorable, responsible-AI moment judges quote later.
5. **Don't over-integrate** — 3 real sponsors beats 6 broken ones.

---

## 16. Open Questions & Risks

- **DECIDED — codebase base:** base on KyronScribe (Node/Express/Postgres, already medical); graft Donna's `voice/` + `dispatchMachine.ts`. Less to rebuild than the reverse.
- **DECIDED — hosting:** Node/Express on a lightweight PaaS (Railway/Render/Fly) → public HTTPS URL for VAPI/Twilio webhooks; managed Postgres (Neon/Supabase). No AWS, no tunnel.
- **DECIDED — sponsors to wire for real:** Pioneer + Guild + BAND + Actian (Gemini + VAPI given). All four in ~10 hrs is ambitious — descope on the day behind clean interfaces if time-boxed; keep Actian's local-embedding fallback.
- **Still open — how "real" is the retrain in 10 hrs?** A live Pioneer checkpoint promotion in one afternoon is ambitious. Fallback: a genuine few-shot / lesson-RAG improvement, framed honestly.
- **PHI in a hackathon demo** — use only synthetic patients (Margaret Chen). Never real data.
- **Scope creep** — the MoSCoW list is long; protect the MUST row ruthlessly.

---

## 17. Out of Scope (v1)

- Real EHR write-back (Epic/Cerner) — show the seam only.
- Auth / multi-tenant / production hardening.
- Autonomous diagnosis or prescribing — permanent non-goal.
- Wearable/vitals bedside ingestion (Actian-edge roadmap).
- Billing / RCM coding beyond ICD-10 suggestion.

---

*Fusion of `vivekp-05/Donna` + `sharique2004/KyronScribe`. Built for the tokens& Self-Evolving Agents Hackathon, San Francisco, 2026-07-24.*
