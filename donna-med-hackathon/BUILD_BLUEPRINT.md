# Donna (Medical) — Executable Build Blueprint

> The doc the team executes from. Fusion of **KyronScribe** (Node/Express/Postgres clinical scribe — the base) + **Donna** (food-bank telephony + deterministic engine + state machine — the graft). ~10 hrs, 2 builders (Vivek, Sharique).
>
> Read the PRD for *why*. This is *how* and *in what order*. Every path below is a real path in one of the two repos.

**Ground truth discovered while writing this (do not re-litigate):**
- KyronScribe is *further along than the PRD implies*. It already ships: `patients`, `encounters`, `notes`, `note_versions` (append-only), `icd10_codes` (MiniLM-embedded), `audit_log`, `clinical_lessons`, plus SSE SOAP streaming with `<RED_FLAGS>`, mid-stream `get_patient_history` tool-calling, MiniLM ICD-10 search, the reflect→lesson→retrieve loop, MRN + `pg_trgm` fuzzy patient search, and a full `client/src/components/ui/` design system. **We are not building a scribe. We are adding a phone and a triage brain to a scribe.**
- Donna's `scoring/`, `voice/`, and `dispatchMachine.ts` are **framework-agnostic pure logic** — they depend on interfaces (`MemoryStore`, `LlmClient`, `VoiceProvider`), never on Hono `req/res`. They port into Express by rewriting only the thin HTTP wrapper in `server.ts`, not the logic.
- The two hard grafts are: (1) **`MemoryStore` → `PatientStore`** (KyronScribe has no store abstraction — it calls `query()` inline), and (2) **Hono routes → Express Routers** for the voice/webhook endpoints.

---

## 0. The single most important sequencing insight

**The deterministic triage engine (`scoring/engine.ts` + `terms.ts` + `explain.ts`) is the demo-critical IP AND the least-entangled module in the entire system — it imports nothing but types.** Build and unit-test it *first and in parallel*, before the telephony graft, before the DB is even up. It has zero dependency on Postgres, VAPI, Gemini, or React. If everything else slips, a working, explainable, red-flag-gated triage engine with a passing 911 unit test is still a demo. Conversely, if it's blocked behind the voice graft, one integration failure kills the star of the pitch.

Corollary: the red-flag gate is **not new code** — it is the exact same shape as `scoreItem()`'s existing `feas.hardFail` / `cold.hardFail` short-circuit. The cold-chain hard gate *becomes* the life-threat safety gate. Port the pattern, swap the rubric.

---

## 1. Repo strategy — clone, rename, land the graft

We keep KyronScribe's `client/` + `server/` monorepo layout. Donna's telephony lands as new modules under `server/src/`.

```bash
# 1. Clone the base (KyronScribe is the trunk)
gh repo clone sharique2004/KyronScribe donna-med
cd donna-med
git remote rename origin kyron
git checkout -b donna-medical

# 2. Bring Donna's voice/engine source in as a reference checkout (do NOT merge histories)
git clone https://github.com/vivekp-05/Donna /tmp/donna-food   # or use local ~/Desktop/.../supplychainhackathon

# 3. Rename surface identity (not the internals — time-box this)
#    - client/index.html <title>, client/src/components/AppShell.tsx wordmark → "Donna"
#    - server/package.json "name": "donna-med-server"
#    - docs/ can stay; we add BUILD_BLUEPRINT.md + the medical PRD at repo root
```

**Where Donna's files land in the Express app:**

| Donna source (food repo) | Lands at (donna-med) | Note |
|---|---|---|
| `backend/src/core/voice/vapi.ts` | `server/src/telephony/vapi.ts` | verbatim logic; retype `Recipient/Donation` → `Patient/Encounter` shapes |
| `backend/src/core/voice/inbound.ts` | `server/src/telephony/inbound.ts` | swap `FOOD_BANK_NAME`→`CLINIC_NAME`, rewrite the two system prompts for clinical intake |
| `backend/src/core/voice/caller.ts` | `server/src/telephony/voiceProvider.ts` | `VoiceProvider` interface + `createVoice()` factory, unchanged |
| `backend/src/core/voice/dispatchMachine.ts` | `server/src/telephony/callMachine.ts` | rename semantics: dispatch→intake-call; keep the webhook-driven, no-blocking-promise design |
| `backend/src/core/voice/simulator.ts` | `server/src/telephony/simulator.ts` | canned-call path for offline demo |
| `backend/src/core/memory/store.ts` | `server/src/store/patientStore.ts` | interface renamed `MemoryStore`→`PatientStore` (§4) |
| `backend/src/core/memory/jsonStore.ts` | `server/src/store/jsonPatientStore.ts` | demo-mode fallback store (keeps app keyless/DB-less) |
| `backend/src/core/scoring/*` | `server/src/triage/{engine,terms,explain,config}.ts` | the deterministic engine (§2) |
| `backend/src/core/agents/intake.ts` | `server/src/services/ai/intakeParser.ts` | transcript → structured symptoms/meds/allergies |
| `backend/src/core/agents/llm.ts` + `llmMock.ts` + `protocol.ts` | reuse KyronScribe's `server/src/services/ai/` (it already has gemini/mock/parser/prompts) | keep ONE llm abstraction — KyronScribe's `effectiveProvider()`; Donna's `LlmClient` collapses into it |
| `frontend/src/components/{DemoStage,Feed,DetailPanel,ManagerDrawer,IntakeModal}.tsx` | `client/src/components/console/` (new dir) | reskinned into the two medical screens (§6) |
| `frontend/src/state.tsx` (`DonnaProvider`) | merge into KyronScribe client state / react-query | the live-call polling hooks are the reusable part |

**ESM note:** both repos are ESM TypeScript with `.js` import specifiers. KyronScribe uses `import … from '../db.js'`; Donna uses the same convention. Ported files keep their `.js` specifiers — no change needed.

---

## 2. File-by-file graft map

The four load-bearing grafts: **telephony**, **state machine**, **intake parser**, **deterministic engine (→ triage)**.

| Donna file | → Target module | Keep | Change |
|---|---|---|---|
| `core/scoring/engine.ts` (`scoreItem`, `rankRecipients`) | `triage/engine.ts` (`scoreEncounter`, `triageEncounter`) | The weighted-sum + hard-fail short-circuit structure; the `hardFail` sink-to-bottom sort | Inputs become `(encounter, symptoms[], patient, config)`; output is `TriageRecord` (acuity 1–5 + `rubric_breakdown` + `red_flags[]`) not a recipient ranking. The `wSum`-normalized weighted average → acuity score, then bucketed to ESI 1–5. |
| `core/scoring/terms.ts` (`feasibilityTerm`, `coldchainTerm`, `capacityTerm`, `equityTerm`, `prefsTerm`) | `triage/terms.ts` | The per-term `{score, hardFail}` return shape — this is exactly what makes it explainable | Rewrite the five terms as PRD §6's five: `redFlagGate` (hard gate → level 1 + 911), `vitalsSeverity`, `symptomAcuityWeights`, `riskModifiers` (age/comorbidity/pregnancy/meds from patient), `trajectory` (worsening across recent encounters). `coldchainTerm`'s hard-fail is the template for `redFlagGate`. |
| `core/scoring/explain.ts` (`explainRanking`, `templateExplanation`) | `triage/explain.ts` (`explainAcuity`) | The **deterministic number-grounded fallback** — never needs the network; `biggestEdge`/`topStrengths` logic | Produces the "why this level" one-liner per PRD §4/§6; feeds the acuity badge and the doctor's override tooltip. |
| `config.ts` `DEFAULT_WEIGHTS` / `AgentConfig` | `triage/config.ts` `DEFAULT_TRIAGE_WEIGHTS` / `TriageConfig` | The clinician-tunable weights pattern (the food-bank sliders) | Weights become `{red_flag, vitals, symptom, risk, trajectory}`; add `autopilot` + editable `red_flag_rules[]` (persisted in `triage_config` table). |
| `core/agents/intake.ts` (`parseDonation`) | `services/ai/intakeParser.ts` (`parseIntake`) | The strict-JSON-contract → tolerant-extract → coerce → **heuristic fallback that never throws** pattern | Prompt extracts `{chief_complaint, symptoms[{name,onset,severity,duration,body_site,negated}], medications[], allergies[], vitals?}` instead of donation line-items. Wire Pioneer TLM/GLiNER behind this same function signature as the primary extractor, Gemini as fallback, heuristic as last resort. |
| `core/voice/vapi.ts` (`VapiVoice`, `parseWebhook`, `deriveOutcome`, `normalizeTranscript`) | `telephony/vapi.ts` | ALL VAPI request/webhook shapes stay in ONE file; the dual-end-of-call-report dedup gate (`call.in-progress.*`); the `IN_CALL_MODEL = google/gemini-2.5-flash`; the webhook-secret handling | `deriveOutcome` (accept/decline) → `deriveIntakeComplete` (did we capture chief complaint + enough to triage?). Voice stays `11labs/burt` or swap to a clinical voice. |
| `core/voice/inbound.ts` (`buildInboundAssistant`, `isInboundCall`, `transcriptToRawText`) | `telephony/inbound.ts` | The transient-assistant-on-`assistant-request` pattern (7.5s budget → static config, no model call); the **`serverMessages: ['end-of-call-report','transcript']`** for live captions; the **anti-fabrication system prompt** (the hard-won "never invent" lesson — carries over verbatim in spirit: Donna never invents a symptom/med/history) | Rewrite `INBOUND_SYSTEM` for clinical intake: ask chief complaint, onset, severity, meds, allergies; capture consent-to-record at greeting; **red-flag verbal script** ("if you're having these symptoms, hang up and call 911"). |
| `core/voice/dispatchMachine.ts` (`startDispatch`, `onCallReport`, `sweepStaleCalls`, `MachineDeps`) | `telephony/callMachine.ts` | The entire event-driven design: **every transition reads state from the store and writes it back**, so any invocation on any instance carries the call forward; the `claimCall` idempotency guard against VAPI's duplicate reports; the cron `sweepStaleCalls` backstop | Collapse the multi-item cursor loop (donation→items) to a single-encounter flow: `onCallReport` → run intake parser → patient match/create → triage → kick SOAP. No shortlist/candidate-walk (that was recipient ranking). |
| `core/voice/caller.ts` (`VoiceProvider`, `createVoice`) | `telephony/voiceProvider.ts` | The interface + `sim`/`vapi` factory; `synthesizeReport` for the simulator so canned + live run the identical code path | Add `startCallback()` for the outbound Patient Callback agent (results/missing-info/appt). |
| `core/memory/store.ts` (`MemoryStore`, `createStore`) | `store/patientStore.ts` (`PatientStore`) | The in-flight-call methods (`saveCall/getCall/claimCall/listUnhandledCallsBefore`) and live-transcript methods (`appendLiveLine/getLiveLines/listLiveCalls/clearLiveLines/setCallPhase`) — these are pure telephony plumbing and port 1:1 | The domain methods become patient/encounter/symptom/triage/note CRUD (§4). Two impls: `PgPatientStore` (wraps KyronScribe's `query()`) + `ActianPatientStore` for vectors. |
| `server.ts` Hono routes (`/api/vapi/webhook`, `/api/live`, `/api/donations/:id/approve`) | `server/src/routes/calls.ts` + `routes/vapiWebhook.ts` (Express `Router`) | The webhook decision tree: `assistant-request`→inbound assistant, `transcript`→live caption, `end-of-call-report`→`onCallReport`; the `waitUntil`-vs-`void` background-work note (Express = just `void`, Node process outlives the response — the Workers gotcha is gone) | Rewrite from `c.json(...)`/`c.req` to `res.json(...)`/`req.body`. Mount with `app.use('/api/calls', callsRouter)`. |
| `frontend/src/components/DemoStage.tsx` (live call stage) | `client/src/components/console/LiveCallConsole.tsx` | The live-call-card + streaming-caption + phase-rail UX | Becomes Screen 1 (§6). |
| `frontend/src/components/DetailPanel.tsx` (ranked breakdown + tune sliders) | `client/src/components/console/TriageDetail.tsx` | The **micro-bar rubric breakdown** + the **weight-tune sliders** — this is the acuity "why" visualization, already built | Bars show the 5 triage terms; the tune sliders write `triage_config` (clinician-tunable weights). |

---

## 3. Data model / Postgres DDL

KyronScribe's `001_init.sql` already defines `users`, `patients`, `templates`, `encounters`, `notes`, `note_versions`, `icd10_codes`, `audit_log`; `003` adds `clinical_lessons`; `004` adds MRN + `pg_trgm`. **We add three migrations, and extend two tables.** Follow PRD §7 shapes; reuse the existing pgcrypto/`gen_random_uuid()` idiom.

### `005_triage.sql` — the new medical-triage tables + symptom entity

```sql
-- Encounter gains channel + chief complaint + a status that matches PRD §7
ALTER TABLE encounters ADD COLUMN IF NOT EXISTS channel text NOT NULL DEFAULT 'phone';   -- phone|walkin|portal
ALTER TABLE encounters ADD COLUMN IF NOT EXISTS chief_complaint text;
ALTER TABLE encounters ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'intake';   -- intake|triaged|charted|signed
ALTER TABLE encounters ADD COLUMN IF NOT EXISTS raw_transcript text;                      -- (transcript col already exists; this mirrors PRD naming)

-- Patient gains the reconciled clinical arrays + risk flags + language (PRD §7)
ALTER TABLE patients ADD COLUMN IF NOT EXISTS phone       text;
ALTER TABLE patients ADD COLUMN IF NOT EXISTS language    text NOT NULL DEFAULT 'en';
ALTER TABLE patients ADD COLUMN IF NOT EXISTS allergies   jsonb NOT NULL DEFAULT '[]';
ALTER TABLE patients ADD COLUMN IF NOT EXISTS medications jsonb NOT NULL DEFAULT '[]';
ALTER TABLE patients ADD COLUMN IF NOT EXISTS conditions  jsonb NOT NULL DEFAULT '[]';
ALTER TABLE patients ADD COLUMN IF NOT EXISTS risk_flags  jsonb NOT NULL DEFAULT '[]';   -- age, pregnancy, comorbidity tags

-- Symptom: first-class entity, 1 encounter → N symptoms (the donation→items analog)
CREATE TABLE symptom (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  encounter_id uuid NOT NULL REFERENCES encounters(id),
  name         text NOT NULL,
  onset        text,                 -- free text: "2 days ago", "sudden"
  severity     text,                 -- mild|moderate|severe or 1-10
  duration     text,
  body_site    text,
  negated      boolean NOT NULL DEFAULT false,   -- "denies chest pain" → negated=true
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX symptom_encounter_idx ON symptom (encounter_id);

-- Triage record: the deterministic engine's output, 1:1 with encounter
CREATE TABLE triage_record (
  encounter_id     uuid PRIMARY KEY REFERENCES encounters(id),
  acuity_level     integer NOT NULL CHECK (acuity_level BETWEEN 1 AND 5),  -- ESI 1..5
  red_flags        jsonb NOT NULL DEFAULT '[]',    -- [{rule, symptom, severity}]
  rubric_breakdown jsonb NOT NULL DEFAULT '{}',    -- {red_flag, vitals, symptom, risk, trajectory: {score, detail}}
  routed_to        text,                            -- 911 | ED-now | same-day | routine-queue
  why              text,                            -- deterministic one-line explanation
  config_version   integer NOT NULL DEFAULT 1,      -- which triage_config produced this (for the learning curve)
  created_at       timestamptz NOT NULL DEFAULT now()
);
```

### `006_soap_signoff.sql` — SOAP note anchor + sign-off metadata

> `notes` + `note_versions` already exist and already hold `subjective/objective/assessment/plan/icd_codes/red_flags` per version (append-only, `UNIQUE(note_id, version_no)`). We only add the **signed** projection and the **AI-draft flag** that the learning loop keys on.

```sql
-- soap_note: signed-state projection over the version chain (PRD §7 soap_note shape)
CREATE TABLE soap_note (
  encounter_id uuid PRIMARY KEY REFERENCES encounters(id),
  note_id      uuid NOT NULL REFERENCES notes(id),
  provider_id  uuid REFERENCES users(id),
  signed_version_no integer,                 -- points into note_versions; NULL until signed
  signed_at    timestamptz
);

-- note_versions already append-only. Add the learning-signal flags PRD §7 note_version wants.
ALTER TABLE note_versions ADD COLUMN IF NOT EXISTS is_ai_draft boolean NOT NULL DEFAULT false;
ALTER TABLE note_versions ADD COLUMN IF NOT EXISTS edit_distance_from_prev integer;   -- the money-shot metric per version
```

### `007_triage_config_and_audit.sql` — clinician-tunable config + Guild audit bridge

> `audit_log` already exists (`user_id, action, entity_type, entity_id, meta, created_at`). PRD §7 names it `audit_event` with `actor/action/encounter_id/at/payload_hash`. Rather than rename (breaks existing `audit()` calls), **add a compatible view + the payload_hash column** so Guild can consume it.

```sql
ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS payload_hash text;   -- sha256 of meta, for tamper-evidence (Guild)

CREATE VIEW audit_event AS
  SELECT id,
         COALESCE(user_id::text, 'agent') AS actor,   -- NULL user_id = an agent action
         action,
         (meta->>'encounterId')           AS encounter_id,
         created_at                        AS at,
         payload_hash
  FROM audit_log;

-- Clinician-editable triage policy. Versioned so the self-evolving curve can attribute
-- improvement to config changes vs. model retrains.
CREATE TABLE triage_config (
  version        integer PRIMARY KEY,
  weights        jsonb NOT NULL,          -- {red_flag, vitals, symptom, risk, trajectory}
  autopilot      boolean NOT NULL DEFAULT false,
  red_flag_rules jsonb NOT NULL DEFAULT '[]',   -- [{id, match, action}] clinician-editable
  created_by     uuid REFERENCES users(id),
  created_at     timestamptz NOT NULL DEFAULT now()
);
INSERT INTO triage_config (version, weights) VALUES
  (1, '{"red_flag":1.0,"vitals":0.25,"symptom":0.30,"risk":0.20,"trajectory":0.15}');
```

### `008_clinical_lesson_vector.sql` — vector column note (Actian)

> `clinical_lessons` already exists with an `embedding jsonb` (384-dim MiniLM). For Actian we keep the Postgres row as the system-of-record and mirror the vector into Actian VectorAI. If a `pgvector`-capable Postgres (Neon supports it) is used for the fallback, add a real vector column; otherwise the JSONB stays and Actian owns similarity.

```sql
-- Optional (Neon/Supabase with pgvector) — the local MiniLM fallback path:
-- CREATE EXTENSION IF NOT EXISTS vector;
-- ALTER TABLE clinical_lessons ADD COLUMN embedding_vec vector(384);
-- ALTER TABLE icd10_codes      ADD COLUMN embedding_vec vector(384);
-- Actian is the primary vector index; embedding jsonb remains the portable source-of-truth.
```

---

## 4. `PatientStore` interface

Donna's `MemoryStore` pattern (~14 domain methods + the telephony plumbing methods). The app codes against this interface; two impls behind `createPatientStore()` keyed on `DB_PROVIDER`.

```ts
// server/src/store/patientStore.ts
export interface PatientStore {
  init(): Promise<void>;                                             // migrate/seed; seed Margaret Chen

  // ── patients ──────────────────────────────────────────────────────────────
  findPatient(q: { first: string; last: string; dob: string; phone?: string }):
    Promise<{ patientId: string; mrn: string; encounterCount: number; lastSeen?: string } | null>;   // match by identity triple (+phone tiebreak)
  getPatient(id: string): Promise<Patient | null>;
  createPatient(input: NewPatient): Promise<Patient>;               // mints Patient ID (uuid) + MRN
  reconcilePatient(id: string, patch: {                             // merge allergies/meds/conditions/risk over time
    allergies?: string[]; medications?: string[]; conditions?: string[]; riskFlags?: string[];
  }): Promise<Patient>;
  searchPatients(text: string): Promise<PatientSummary[]>;          // pg_trgm fuzzy sidebar search

  // ── encounters + symptoms ───────────────────────────────────────────────────
  createEncounter(input: NewEncounter): Promise<Encounter>;         // channel, raw_transcript, chief_complaint, status='intake'
  getEncounter(id: string): Promise<Encounter | null>;
  updateEncounter(id: string, patch: Partial<Encounter>): Promise<Encounter>;   // status transitions intake→triaged→charted→signed
  listEncounters(patientId?: string): Promise<Encounter[]>;         // longitudinal timeline; provider queue when no id
  addSymptoms(encounterId: string, symptoms: Symptom[]): Promise<void>;         // first-class symptom rows
  listSymptoms(encounterId: string): Promise<Symptom[]>;

  // ── triage + SOAP ───────────────────────────────────────────────────────────
  saveTriage(record: TriageRecord): Promise<void>;                  // deterministic engine output
  getTriage(encounterId: string): Promise<TriageRecord | null>;
  appendNoteVersion(v: NewNoteVersion): Promise<NoteVersion>;       // APPEND-ONLY; race-safe max+1 (reuse KyronScribe's retry)
  listNoteVersions(noteId: string): Promise<NoteVersion[]>;         // for the word-level diff
  signNote(encounterId: string, providerId: string, versionNo: number): Promise<void>;   // → soap_note.signed_*, capture edit delta

  // ── vector / RAG (Actian primary, MiniLM+JSONB fallback) ────────────────────
  addLesson(lesson: NewLesson): Promise<void>;                      // reflect() output; embed + upsert to Actian
  searchLessons(queryText: string, k?: number): Promise<LessonHit[]>;           // semantic inject into scribe prompt
  searchPatientHistory(patientId: string, queryText: string, k?: number): Promise<HistoryEntry[]>;   // history RAG
  searchIcd(queryText: string, k?: number): Promise<IcdSearchResult[]>;         // ICD-10 semantic search

  // ── config + audit ───────────────────────────────────────────────────────────
  getTriageConfig(): Promise<TriageConfig>;
  setTriageConfig(patch: Partial<TriageConfig>): Promise<TriageConfig>;         // bumps version (learning-curve attribution)
  addAuditEvent(e: AuditEvent): Promise<void>;                      // actor|action|encounter_id|payload_hash (Guild)
  listAuditEvents(encounterId?: string): Promise<AuditEvent[]>;

  // ── telephony plumbing (ports 1:1 from Donna's MemoryStore — do not redesign) ─
  saveCall(c: CallRecord): Promise<void>;
  getCall(callId: string): Promise<CallRecord | null>;
  claimCall(callId: string, at: string): Promise<boolean>;         // idempotency vs. duplicate VAPI reports
  listUnhandledCallsBefore(before: string): Promise<CallRecord[]>; // cron sweep backstop
  appendLiveLine(callId: string, speaker: 'agent' | 'patient', text: string): Promise<void>;
  getLiveLines(callId: string): Promise<LiveLine[]>;
  listLiveCalls(): Promise<LiveCallRow[]>;
  clearLiveLines(callId: string): Promise<void>;
  setCallPhase(callId: string, phase: 'ringing' | 'on_call' | 'thinking' | 'triaged'): Promise<void>;
}
```

**Implementations:**
- **`PgPatientStore`** (`store/pgPatientStore.ts`) — wraps KyronScribe's existing `server/src/db.ts` `query()` / `pg.Pool`. The patient/encounter/note methods are a thin layer over SQL that KyronScribe *already writes inline* in `routes/patients.ts`, `routes/generate.ts`, `routes/encounters.ts`, `routes/notes.ts` — lift those queries behind the interface. `appendNoteVersion` reuses KyronScribe's race-safe max+1 retry. Vector methods delegate to `services/embeddings.ts` (MiniLM) + `services/lessons.ts`.
- **`ActianPatientStore`** (`store/actianPatientStore.ts`) — **only the four vector methods** (`searchLessons`, `searchPatientHistory`, `searchIcd`, and the embed side of `addLesson`) route to Actian VectorAI; everything else delegates to `PgPatientStore` (composition, not reimplementation). Behind the same interface, so `searchIcd` swaps MiniLM↔Actian by env alone — exactly Donna's `VOICE_PROVIDER`/`LLM_PROVIDER` swap pattern.
- **`JsonPatientStore`** (`store/jsonPatientStore.ts`) — Donna's `jsonStore.ts` ported; keeps the app runnable keyless/DB-less for the offline canned demo.

Factory: `createPatientStore()` reads `DB_PROVIDER` (`pg` | `actian` | `json`), mirroring `createStore()` / `createVoice()` / `createLlm()`.

---

## 5. API endpoint list

Express Routers mounted under `/api`. **Bold = new (Donna graft)**; the rest exist in KyronScribe and are reused/extended.

| Method | Path | Purpose |
|---|---|---|
| **POST** | **`/api/vapi/webhook`** | VAPI sink. Branches: `assistant-request`→return inbound assistant; `transcript`→`appendLiveLine`+`setCallPhase('on_call')`; `end-of-call-report`→`onCallReport` (parse intake → match/create patient → triage → kick SOAP). Ports `server.ts` §webhook. |
| **GET** | **`/api/calls/live`** | Live call board (Screen 1): who's on the phone + phase. Ports `/api/live`. |
| **GET** | **`/api/calls/live/:callId`** | Streaming transcript lines for one call (poll or upgrade to SSE). Ports `/api/live/:callId`. |
| **GET** | **`/api/calls/:callId/stream`** *(SSE)* | Optional SSE upgrade of live captions + entity-extraction events for the console. |
| **POST** | **`/api/intake/parse`** | Transcript → structured `{chief_complaint, symptoms[], meds[], allergies[], vitals?}`. Pioneer/GLiNER primary, Gemini fallback. (Also called internally by the webhook.) |
| GET | `/api/patients/lookup?first=&last=&dob=` | Patient match by identity triple → `{exists, patientId, mrn, encounterCount, lastSeen}`. **Exists in KyronScribe** — reused for returning-caller recognition. |
| GET | `/api/patients/search?q=` | `pg_trgm` fuzzy sidebar search. **Exists.** |
| **POST** | **`/api/patients`** | Create patient (mint Patient ID + MRN) when lookup misses. |
| **POST** | **`/api/encounters/:id/triage`** | Run the deterministic triage engine → persist `triage_record`, return acuity 1–5 + `rubric_breakdown` + `red_flags` + `why`. **The IP endpoint.** |
| **PUT** | **`/api/triage/config`** | Clinician-tunable weights + red-flag rules; bumps `triage_config.version`. (Reskin of `/api/config`.) |
| POST | `/api/generate` *(SSE)* | Streaming SOAP + ICD-10. **Exists in KyronScribe** — events: `status, red_flags, delta, history, learned, insufficient, complete, error, done`. Reused as-is; `history` tool-call + `learned` lesson-inject are already wired. |
| GET | `/api/encounters?patientId=` | Longitudinal timeline / provider queue (sort by acuity via join to `triage_record`). **Extends** KyronScribe's `encounters` route with acuity sort. |
| GET | `/api/notes/:noteId/versions` | Immutable version list for word-level diff. **Exists.** |
| **POST** | **`/api/encounters/:id/sign`** | Doctor signs → `soap_note.signed_*`; **captures edit delta as learning signal** (edit_distance_from_prev) and fires `reflect()`. |
| **POST** | **`/api/copilot`** | Provider Copilot chat (summarize last N visits / draft referral / "what changed since March"). Reskin of Donna's `/api/manager/chat` (declarative-patch + validate pattern) + KyronScribe function-calling. |
| **POST** | **`/api/callback`** | Outbound Patient Callback (missing info / results / appt confirm) via `VoiceProvider.startCallback`. Ports Donna's donor-callback path. |
| GET | `/api/audit?encounterId=` | Guild-consumable audit event stream (`actor/action/encounter_id/payload_hash`). **Extends** `audit_log`. |
| GET | `/api/icd/search?q=` | ICD-10 semantic search (MiniLM/Actian). **Exists in KyronScribe.** |
| **GET** | **`/api/metrics/learning-curve`** | The money-shot: SOAP edit-distance + triage-correction-rate over successive encounters → the live down-trending curve. |
| **POST** | **`/api/demo/canned`** / **`/api/demo/reset`** | Margaret Chen scenario (offline, mock LLM path) + seed reset. Ports Donna's demo controls. |
| GET | `/api/health` | Reports `{llm, db, voice, vector}` provider modes. **Exists**, extend with `vector`. |
| POST | `/api/auth/login` / `/api/auth/signup` | JWT HS256 httpOnly cookie. **Exists** — keep as-is (single demo provider "Dr. Chen"). |

---

## 6. Frontend component list — two screens

KyronScribe ships a reusable design system at `client/src/components/ui/` (`Badge, Banner, Button, Card, Modal, Table, Tabs, Toast, Spinner, PageHeader, SectionLabel…`) — **use it for everything net-new** so the two screens read as one product. Workspace primitives at `client/src/components/workspace/` are the SOAP building blocks.

### Screen 1 — Receptionist / Live Call Console (`client/src/pages/console/CallConsole.tsx`)

| Component | Basis | New / Reused |
|---|---|---|
| `LiveCallBoard` | Donna `Feed.tsx` (item cards + colored state rule) | **Reskin** — cards = inbound calls; state ring: ringing→in-call→triaged→saved |
| `LiveTranscript` | Donna `DemoStage.tsx` caption rail + KyronScribe `VoiceDictation.tsx` | **Reskin** — speaker-labeled streaming ASR |
| `EntityPanel` | net-new; uses `workspace/format.ts` chips | **New** — chief complaint/onset/severity/meds/allergies light up live |
| `PatientMatchCard` | KyronScribe `workspace/PatientForm.tsx` + `ContextPanel.tsx` ("returning patient / N prior") | **Reused** — the returning-patient badge already exists |
| `AcuityBadge` | Donna `DetailPanel.tsx` micro-bars + `ui/Badge` | **Reskin** — ESI 1–5 color + "why" one-liner |
| `RedFlag911Banner` | KyronScribe `workspace/RedFlagChips.tsx` + `ui/Banner` | **Reused/loud** — the safety beat; blares on level-1 gate |
| `WhisperAssist` | net-new (Copilot suggestion strip) | **New (SHOULD)** — suggested next question / missing-field prompts |
| `SaveToRecord` | Donna dispatch button → `POST /api/encounters/:id/triage`+save | **Reskin** — pushes to doctor dashboard (BAND) |

### Screen 2 — Doctor / Provider Dashboard (`client/src/pages/provider/Workspace.tsx` — already exists)

| Component | Basis | New / Reused |
|---|---|---|
| `PatientSidebar` | KyronScribe `pages/provider/EncounterList.tsx` + `pages/admin/AdminEncounters.tsx` | **Reused** — add acuity/recency/unsigned sort + red-flag badges |
| `LongitudinalTimeline` | KyronScribe `workspace/ContextPanel.tsx` (prior encounters) + Donna `DetailPanel` activity list | **Extend** — symptom trends ("3rd cough call in 2wks") |
| `SoapStream` | KyronScribe `workspace/{NotePane,SoapSection,streamParser}.tsx` + `api/generateStream.ts` | **Reused verbatim** — SSE section-by-section render already built |
| `RedFlagPrescan` | KyronScribe `workspace/RedFlagChips.tsx` | **Reused** — `<RED_FLAGS>` renders first, already wired |
| `IcdCodes` | KyronScribe `workspace/{CodeChips,IcdSearch}.tsx` | **Reused** — click-to-accept/replace, semantic search |
| `VersionDiff` | KyronScribe `workspace/SectionDiff.tsx` | **Reused verbatim** — word-level diff, immutable history |
| `ProviderCopilot` | Donna `ManagerDrawer.tsx` chat + KyronScribe function-calling | **Reskin** — summarize/referral/history chat → `POST /api/copilot` |
| `SignOffBar` | KyronScribe workspace save → `POST /api/encounters/:id/sign` | **Extend** — capture edit delta as learning signal |
| `LessonsApplied` | KyronScribe `workspace/LessonsPanel.tsx` ("Applying learned pattern") | **Reused** — already surfaces the `learned` SSE event |
| `LearningCurve` | net-new; `dataviz` chart from `/api/metrics/learning-curve` | **New (MUST)** — the self-evolving down-trend curve; the closer |
| `PrintExport` | KyronScribe print stylesheet | **Reused** — clinical PDF |

---

## 7. Env var manifest

Grouped by readiness. `CLINIC_NAME` replaces `FOOD_BANK_NAME` (same anti-fabrication rules: must be an org you actually operate; prompts interpolate after an article → bare proper noun).

### HAVE (from the two existing repos / Vivek's keychain)
```
GEMINI_API_KEY=            # brains + SOAP + in-call + multilingual (both repos use it)
GEMINI_MODEL=gemini-2.5-flash
AI_PROVIDER=gemini         # KyronScribe effectiveProvider(); anthropic = fallback
SCRIBE_MODEL=              # KyronScribe scribe model id
SCRIBE_MOCK=               # set for offline canned path
ANTHROPIC_API_KEY=         # Claude fallback (KyronScribe already wires it)
VAPI_API_KEY=              # Donna telephony
VAPI_PHONE_NUMBER_ID=
JWT_SECRET=                # KyronScribe auth (generate one)
JWT_TTL_HOURS=12
CLINIC_NAME="Donna Health"  # bare proper noun
PORT=8080
TRANSFORMERS_CACHE=/var/cache/minilm   # MiniLM cache survives redeploys
```

### GRAB AT BOOTH (sponsor SDKs — get keys day-of)
```
PIONEER_API_KEY=           # Fastino Pioneer — self-evolving triage/NER (the theme; wire for real)
PIONEER_BASE_URL=
PIONEER_MODEL_ID=          # deployed TLM/GLiNER checkpoint
GUILD_API_KEY=             # control plane / audit (2 judges; easy real integration)
GUILD_PROJECT_ID=
BAND_API_KEY=              # real-time care room (flashy; wire if ahead)
BAND_ROOM_URL=
ACTIAN_VECTOR_URL=         # Actian VectorAI DB — PHI-resident vectors
ACTIAN_API_KEY=
ACTIAN_DB=donna
DEEPGRAM_API_KEY=          # ASR — configured as a VAPI transcriber credential, not called directly
```

### CONFIG (set once at deploy)
```
DATABASE_URL=              # Neon/Supabase managed Postgres (pgvector-capable)
PUBLIC_WEBHOOK_URL=        # the deployed HTTPS origin VAPI posts to (no trailing path)
VAPI_WEBHOOK_SECRET=       # shared secret echoed in X-Vapi-Secret
LIVE_CALL_PHONE_OVERRIDE=  # E.164 — every live call rings THIS handset (demo safety valve)
LLM_PROVIDER=gemini        # gemini|anthropic|mock
DB_PROVIDER=pg             # pg|actian|json
VOICE_PROVIDER=vapi        # vapi|sim
VECTOR_PROVIDER=actian     # actian|minilm  (behind PatientStore vector methods)
```

**Twilio note:** Twilio is owned *inside* VAPI (VAPI dials via its Twilio + Deepgram credentials configured on the VAPI dashboard). No raw Twilio creds in the app unless we bypass VAPI — we don't.

---

## 8. Deploy runbook

Goal: a public HTTPS URL, a live DB, wired VAPI webhook — in ~30 min, early, so the webhook path is real all day.

```bash
# ── 1. Managed Postgres (Neon) ──────────────────────────────────────────────
#   Neon console → new project "donna" → copy pooled connection string → DATABASE_URL
#   Enable pgvector: `CREATE EXTENSION vector;`  (Supabase has it by default)

# ── 2. Migrate + seed (from server/) ────────────────────────────────────────
DATABASE_URL=... npm run migrate        # runs 001..008 via server/scripts/migrate.ts
DATABASE_URL=... npm run seed           # seeds icd10_codes + MiniLM embeddings + Margaret Chen
#   (KyronScribe's seed calls embedAll(pool) — first run downloads MiniLM; ~1-2 min)

# ── 3. Deploy the long-lived Node server (Railway) ──────────────────────────
#   Railway → New Project → Deploy from repo → root = server/
#   Build: npm ci && npm run build   Start: node dist/main.js
#   Set ALL env vars from §7 (HAVE + CONFIG; add booth keys as they arrive)
#   Railway assigns https://donna-med.up.railway.app  → this is PUBLIC_WEBHOOK_URL
#   (Render/Fly identical: any PaaS giving a stable HTTPS URL + long-lived process.
#    NOT Vercel functions for the server — the call flow needs a persistent process.)

# ── 4. Point VAPI at the webhook ────────────────────────────────────────────
#   VAPI dashboard → your phone number → assistant: null (transient), server.url:
#     https://donna-med.up.railway.app/api/vapi/webhook   secret: VAPI_WEBHOOK_SECRET
#   (inbound.ts's buildInboundAssistant sets this per-call too — belt & suspenders)
#   Attach Twilio number + Deepgram transcriber + Google/Gemini credential on the VAPI account.
#   Set PUBLIC_WEBHOOK_URL + VAPI_WEBHOOK_SECRET in Railway → redeploy.

# ── 5. Actian VectorAI (once booth key is in hand) ──────────────────────────
#   Provision Actian instance → ACTIAN_VECTOR_URL/API_KEY/DB → set VECTOR_PROVIDER=actian
#   Backfill: re-run the embed step writing to Actian (falls back to MiniLM if unset).

# ── 6. Front-end (Vercel) ───────────────────────────────────────────────────
#   Vercel → import repo → root = client/ → framework Vite
#   Env: VITE_API_BASE=https://donna-med.up.railway.app
#   Two screens are routes in ONE Vercel app (/console, /provider).

# ── 7. Smoke test the whole seam ────────────────────────────────────────────
#   Set LIVE_CALL_PHONE_OVERRIDE to a builder's phone. Call the VAPI number.
#   Watch: /api/calls/live lights up → transcript streams → parse → triage → SOAP.
```

**Health gate before demo:** `GET /api/health` returns `{llm:gemini, db:pg, voice:vapi, vector:actian}` and `POST /api/demo/canned` renders the Margaret Chen scenario end-to-end offline.

---

## 9. Hour-by-hour task board (2 builders)

Owners: **V** = Vivek (telephony + triage engine + state machine — his home turf), **S** = Sharique (KyronScribe base + SOAP + DB + vectors — his codebase). Protected demo-critical path is **bold**.

| Time | Task | Owner | Depends on |
|---|---|---|---|
| 0:00–0:30 | Clone KyronScribe → `donna-med`, branch, rename surface identity; Neon project + `DATABASE_URL` | **S** | — |
| 0:00–0:30 | Scaffold `server/src/triage/` + copy Donna `scoring/*` in; stub `TriageRecord` types | **V** | — |
| 0:30–1:30 | **Write `005`–`008` migrations, run `migrate` + `seed`, deploy skeleton to Railway → live URL** | **S** | Neon |
| 0:30–2:00 | **Triage engine: rewrite the 5 terms (redFlagGate/vitals/symptom/risk/trajectory), ESI bucketing, `explainAcuity`. Unit-test the red-flag hard gate + one 911 path (chest pain + radiating arm → L1).** ⭐ | **V** | triage scaffold |
| 1:30–2:30 | **Wire VAPI webhook: point number → Railway `/api/vapi/webhook`; `LIVE_CALL_PHONE_OVERRIDE`; live smoke call** | **S** | Railway URL |
| 2:00–3:30 | Port `voice/{vapi,inbound,callMachine,voiceProvider}.ts` → Express Routers; rewrite inbound system prompt (clinical + consent + 911 script) | **V** | webhook live |
| 2:30–4:00 | **`PatientStore` interface + `PgPatientStore` (lift KyronScribe inline SQL); `intakeParser.ts` (Gemini primary, heuristic fallback); patient match/create wired to `onCallReport`** | **S**+**V** | migrations, engine |
| 4:00–5:30 | **Screen 1 — Live Call Console: reskin `Feed`/`DemoStage` → board+transcript+EntityPanel+AcuityBadge+911 banner+save** | **V** | live calls, triage |
| 4:00–5:30 | **Screen 2 — Provider Dashboard: `/api/generate` SSE already works; wire triage acuity into sidebar sort + timeline + red-flag prescan** | **S** | PatientStore |
| 5:30–7:00 | **Self-evolving loop: sign-off captures edit-delta; `reflect()`→lesson→retrieve (KyronScribe has this); `/api/metrics/learning-curve` + `LearningCurve` chart** | **S** | sign-off, lessons |
| 5:30–7:00 | Pioneer: wire TLM/GLiNER behind `intakeParser.ts` signature; correction → labeled example → retrain call (real if key works, else honest lesson-RAG) | **V** | intake parser, booth key |
| 7:00–8:00 | Wire flashiest live sponsor: **Guild** audit panel (`/api/audit`, 2 judges, easy) OR **BAND** care-room (Screen1↔Screen2 realtime). Provider Copilot chat. | **V**+**S** | audit, both screens |
| 8:00–9:00 | **Canned demo: `POST /api/demo/canned` Margaret Chen full path offline; rehearse the 911 beat + the curve; `demo/reset`** ⭐ | **V** | everything |
| 8:00–9:00 | Actian swap (if key in hand): `ACTIAN_*`, `VECTOR_PROVIDER=actian`, backfill; MiniLM stays as fallback | **S** | Actian key |
| 9:00–10:00 | Polish, Replay QA pass on both screens, pitch rehearsal ×2. Freeze. | both | — |

**Non-negotiables protected above (⭐ + bold):** deterministic triage engine (built real, first), two live screens, the 911 red-flag moment, the self-evolving curve, the canned Margaret Chen path.

---

## 10. Risk register

| # | Risk | Likelihood | Mitigation |
|---|---|---|---|
| 1 | **6 sponsor SDKs in 10h is not real** — trying to wire all of them cascades into 0 working. | High | **Wire 3 for real (Gemini + Pioneer + Guild), stub 3 (BAND/Actian/Replay) behind clean interfaces** — Donna's `VOICE_PROVIDER`/`LLM_PROVIDER`/`DB_PROVIDER` swap pattern already does this. `VECTOR_PROVIDER=minilm` is a *working* fallback if Actian slips (KyronScribe's MiniLM path is live today). Be honest on stage about which are live. |
| 2 | **The Pioneer "live retrain" isn't visibly real in one afternoon** — the theme centerpiece under-delivers. | High | Two-track the self-evolution: **(A)** Pioneer weight retrain (attempt real, best-effort), **(B)** KyronScribe's reflect→lesson→retrieve loop, which *already works and is genuinely a self-improvement*. The `LearningCurve` (edit-distance ↓ over calls) is driven by (B) so it's true regardless of (A). Frame honestly: "two mechanisms, one quantified live." |
| 3 | **`MemoryStore`→`PatientStore` + Hono→Express port eats the day** — the two hard grafts stall everything. | Medium | Lift KyronScribe's *existing inline SQL* (it's already written in `routes/*`) rather than authoring fresh queries. `JsonPatientStore` (Donna's `jsonStore.ts`) keeps the app runnable while `PgPatientStore` is half-done. The voice files port with only HTTP-wrapper rewrites — logic is untouched. |
| 4 | **Live VAPI call latency/failure stalls the pitch** — the demo hangs on stage. | Medium | The canned Margaret Chen path (`/api/demo/canned`, mock LLM, `simulator.ts` synth report) runs the *identical state machine* offline — inherited from Donna. Demo the canned path; attempt one live call only if ahead. `LIVE_CALL_PHONE_OVERRIDE` guarantees calls ring a controlled handset. |
| 5 | **Red-flag gate mis-fires (misses a real emergency, or false-alarms constantly)** — undermines the safety-beat credibility. | Medium | The gate is deterministic and unit-tested *first* (task board 0:30–2:00). It fails *safe* (over-escalate, per PRD §11). Rules live in `triage_config.red_flag_rules[]` (clinician-editable), and the acuity carries a visible "why" so a false alarm is explainable, not mysterious. One golden 911 test (chest pain + radiating arm → L1) is a hard CI gate. |

---

*Build the intelligence for real (triage engine, SOAP loop, self-evolution); simulate the expensive plumbing (canned call path). Protect the MUST row ruthlessly.*
