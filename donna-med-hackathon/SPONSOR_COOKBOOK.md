# Donna (medical) — Sponsor Integration Cookbook

> **tokens& "Self-Evolving Agents Hackathon"** · San Francisco · 2026-07-24 · ~10 hrs
> Team: Vivek Patel, Sharique Khatri · Fusion of `vivekp-05/Donna` + `sharique2004/KyronScribe`
> Stack: Node/Express/TypeScript backend on a PaaS · managed Postgres · React (Vite/Tailwind) frontend.

**How to read this doc.** Each sponsor section gives: (a) what it is; (b) its concrete role in Donna-medical; (c) SDK/API + install; (d) auth + env vars; (e) a minimal TypeScript integration snippet mapped to our medical use case; (f) the fallback behind our interfaces if the SDK fights us; (g) the on-stage pitch line. Everything below was verified against the sponsors' live docs on **2026-07-24**. Where a doc was thin or an endpoint couldn't be confirmed, it is marked **⚠ verify at the sponsor booth** — those spots are not invented, they are flagged gaps.

---

## 0. Integration priority & realism (read this first)

Wiring **all 7** sponsors deeply in ~10 hours is not realistic. Each SDK is a 2025–2026 product with sharp edges, and two of them (BAND, Guild) appear to be invite/early-access gated, which means booth-time signup risk. The winning move is **3 deep, 4 stubbed behind clean interfaces** — Donna already lives on interfaces (`LlmClient`, `MemoryStore`/`PatientStore`, `VOICE_PROVIDER`), so a stub is a real seam, not a lie.

### Recommended "wire-3"

| Rank | Sponsor | Why it earns a deep wire |
|---|---|---|
| 1 | **Gemini** (Google DeepMind) | Already the brain in both repos — it's free leverage, and **Paige Bailey** is a speaker + judge. Zero marginal risk. |
| 2 | **Fastino / Pioneer** | It **is** the hackathon theme (self-evolving) *and* a sponsor bounty. **Kelton Zhang** judges. The `POST /inferences/{id}/feedback` correction loop is real, instant, and demo-able. Highest single-build leverage. |
| 3 | **Guild** | **Two judges in the room** (Tamao Nakahara + Elijah Seabock) — the only 2-judge sponsor. Governance/audit maps 1:1 onto our existing `audit_event` table, so the "real" integration is small. Lowest effort-to-credibility ratio. |

**Swap rule:** if the team wants the flashier live demo beat over the safer judge math, swap **BAND** in for Guild at slot 3 (real-time "care room," **Ofer Mendelevitch** judges) — but BAND is Python-first and looks waitlist-gated, so it carries more booth risk. Guild is the safer pick; BAND is the higher-ceiling pick. Do **not** wire both.

### Stub the rest (still authentic)
- **Actian VectorAI DB** — stub behind the `PatientStore` vector interface. Keep KyronScribe's local MiniLM embeddings as the live fallback; narrate Actian as the on-prem/edge PHI-residency story with the Community Edition running locally if a laptop allows.
- **VAPI + Twilio + Deepgram** — already wired in Donna's `voice/`. Reuse as-is; one real inbound call if ahead of schedule, canned transcript otherwise.
- **Replay** — a 20-minute add: install, record the two dashboards, show the Test Suite dashboard. **Brian Hackett** judges. Cheap brownie points.

### The honesty line for stage (say it out loud)
> "Three sponsors are wired live — Gemini, Pioneer, and Guild. The others sit behind the same interfaces our food-bank build used, so they're a config flip, not a rewrite. We'd rather show you three working than seven broken."

Judges at a self-evolving-agents hackathon reward exactly this kind of interface discipline. It is on-theme, not a cop-out.

---

# PRIORITY SPONSORS (wiring deeply)

## 1. Fastino / Pioneer — the self-evolving triage + symptom model ⭐ theme centerpiece

**(a) What it is.** An adaptive-inference platform from Fastino Labs (makers of the GLiNER model family): deploy a small task-specific model (TLM / GLiNER2) behind one endpoint, and it **retrains on your live traffic + submitted corrections and auto-promotes improved checkpoints behind the same endpoint**.

**(b) Role in Donna-medical.** The **Clinical Intake Parser** (transcript → structured symptoms / meds / allergies via NER) and the **triage-level classifier** run on a Pioneer model. Every time a doctor corrects an extracted symptom or overrides a triage level on Screen 2, we `POST` that correction back to Pioneer as a labeled example. **This is the self-evolving loop, mechanism (A) — at the weights.** It is the single highest-value build in the PRD.

**(c) SDK / API + install.** No native TS/Python SDK; Pioneer is a REST API with **OpenAI- and Anthropic-compatible** shims.
- Native: `POST https://api.pioneer.ai/inference` (schema-based NER/classification).
- OpenAI/Anthropic-compatible base URL: `https://api.pioneer.ai/v1` (point any existing SDK there).
- Correction/feedback: `POST https://api.pioneer.ai/inferences/{id}/feedback`.
- Install for the compatible path: `npm i openai` (or reuse the `@anthropic-ai/sdk` you already have) and just change `baseURL`.

**(d) Auth + env vars.**
```
PIONEER_API_KEY=pk_...        # from pioneer.ai → Settings → API Keys
PIONEER_MODEL_ID=fastino/gliner2-base-v1   # or your fine-tuned checkpoint id
```
Header on the native endpoints is `X-API-Key: $PIONEER_API_KEY`.

**(e) Minimal TypeScript integration (mapped to our use case).**
```ts
// src/models/pioneerExtractor.ts
const PIONEER = "https://api.pioneer.ai";
const headers = {
  "X-API-Key": process.env.PIONEER_API_KEY!,
  "Content-Type": "application/json",
};

// 1) Extract structured clinical entities from a live transcript turn.
export async function extractSymptoms(transcript: string) {
  const res = await fetch(`${PIONEER}/inference`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model_id: process.env.PIONEER_MODEL_ID,
      text: transcript,
      schema: {
        entities: ["symptom", "onset", "severity", "body_site", "medication", "allergy"],
        classifications: [{ task: "triage_hint", labels: ["routine", "urgent", "emergent"] }],
      },
      threshold: 0.5,
    }),
  });
  const data = await res.json();            // { entities: {...}, classifications: {...}, inference_id }
  return data;
}

// 2) When the doctor corrects a symptom/triage on Screen 2, feed it back.
//    THIS call is what makes the agent "self-evolve."
export async function submitCorrection(inferenceId: string, corrected: unknown) {
  await fetch(`${PIONEER}/inferences/${inferenceId}/feedback`, {
    method: "POST",
    headers,
    body: JSON.stringify({ correction: corrected }), // shape must match the inference output
  });
}
```
Wire `submitCorrection` into the doctor's sign-off delta capture (PRD §8) and into the acuity-override handler.

**(f) Fallback design (behind our interface).** Define one interface and hide the provider:
```ts
export interface ExtractionModel {
  extract(text: string): Promise<{ entities: any; triageHint?: string; inferenceId?: string }>;
  correct(inferenceId: string, corrected: unknown): Promise<void>;
}
```
Two fallbacks, both real self-evolution stories:
1. **GLiNER2 self-hosted** (Apache-2.0, CPU-only) as a Python sidecar — `pip install "gliner2[local]"`, model `fastino/gliner2-base-v1`, `GLiNER2.from_pretrained(...).extract(text, schema)`. Same Fastino model family, runs offline; `correct()` just appends to a local JSONL train set. **This is the demo-safe path if the hosted API is flaky.**
2. **Gemini few-shot** — `extract()` via a Gemini structured-output prompt; `correct()` appends the correction to a growing few-shot exemplar list injected into the next prompt. Not a weight update, but genuinely improves output and is 100% offline.

**⚠ verify at the sponsor booth:** the exact feedback body — two doc pages disagreed slightly (`{ "correction": {...} }` vs. `{ "verdict": "...", "corrected_output": {...} }`). Confirm the field names with Kelton's team. Also confirm whether a **checkpoint can visibly promote inside a 2-minute demo** — the docs describe promotion as a *review-and-choose* action on Pro/Enterprise plans, i.e. **not instantaneous**. Plan the on-stage curve to be driven by the (real, instant) correction submission + lesson-RAG, and *narrate* Pioneer's retrain as the mechanism — do not claim a live mid-demo checkpoint swap unless the booth confirms it.

**(g) Stage pitch.** "Pioneer *is* the self-evolving agent — our triage and symptom model retrains on Dr. Chen's own corrections, live, and improves behind the same endpoint."

---

## 2. Guild — governance + audit for every action touching a chart

**(a) What it is.** A "control plane for AI agents": a governed runtime that enforces identity, access, and policy **inline before an action runs** (not after), with a full audit trail of every prompt, reasoning step, tool call, and payload. GA'd April 28, 2026.

**(b) Role in Donna-medical.** Wrap every agent action that touches a patient chart — `save_encounter`, `write_soap_note`, `get_patient_history`, `submit_correction` — so each is policy-checked and logged. This *is* our `audit_event` table (PRD §7) and the PRD §11 compliance story, made real. Medicine's table stakes: "who did what to this chart, and was it allowed?"

**(c) SDK / API + install.** Open-source **TypeScript** SDK + CLI (Python SDK stated as planned). Framework-agnostic — wraps LangChain/CrewAI/Mastra/custom code.
```bash
npm install -g @guildai/cli          # CLI: guild init / test / deploy / publish
npm install @guildai/agents-sdk      # the SDK you import
```

**(d) Auth + env vars.** CLI-driven auth: `guild auth login` then `guild auth status`. Credentials are resolved at execution time via Guild's zero-trust model (secrets live in the workspace, never in agent code; model calls route through Guild's **proxy gateway**).
```
# Set after `guild auth login`; exact env-var name for headless/server use is not
# documented publicly — ⚠ verify at booth (likely GUILD_API_KEY or a workspace token).
```

**(e) Minimal TypeScript integration (mapped to our use case).**
```ts
// src/agents/scribeAgent.ts — a governed Donna agent
import { llmAgent, guildTools } from "@guildai/agents-sdk";

export default llmAgent({
  description: "Clinical scribe: drafts a SOAP note from a triaged encounter. Never invents facts.",
  mode: "multi-turn",
  tools: {
    ...guildTools,               // Guild-governed built-ins (audit/ui_notify wired internally)
    getPatientHistory: {          // our tool, now governed + audited by the control plane
      description: "Fetch prior encounters for a patient id.",
      run: async ({ patientId }) => patientStore.history(patientId),
    },
    writeSoapNote: {
      description: "Persist a signed SOAP note version (immutable).",
      run: async (note) => patientStore.appendNoteVersion(note),
    },
  },
  systemPrompt: `You are Donna's scribe. Draft SOAP + ICD-10. If the transcript lacks
content, emit <INSUFFICIENT>. Never fabricate a symptom, med, or history.`,
});
```
Deploy the audited agent: `guild agent init --name donna-scribe --template LLM` → `guild agent test` → `guild agent save --message "v1" --publish`.

**(f) Fallback design (behind our interface).** If the SDK or booth signup fights us, keep the *governance semantics* and drop the runtime:
```ts
export interface Governor {
  authorize(actor: string, action: string, ctx: object): Promise<{ allowed: boolean; reason?: string }>;
  record(event: AuditEvent): Promise<void>;  // -> audit_event table (payload_hash, actor, action, at)
}
```
Fallback `LocalGovernor`: a policy function (`red_flag → always allow save`, `unsigned note → block export`) + append-only writes to the existing `audit_event` Postgres table, surfaced in a live "Audit" panel on Screen 2. This is a genuinely credible compliance demo on its own; Guild upgrades it from "we log" to "we enforce inline."

**⚠ verify at the sponsor booth:** (1) the headless/server auth env var — the public quickstart only shows interactive `guild auth login`, not a server-side key. (2) How to **wrap an *existing* agent** vs. authoring a new `llmAgent` — the marketing says "wrap, don't rewrite," but the quickstart only demonstrates the greenfield `llmAgent()` shape. (3) The proxy-gateway base URL and how audit events are read back for our panel. These are the pieces most likely to eat time; ask Tamao/Elijah directly.

**(g) Stage pitch.** "Every AI action on a chart is authorized before it runs and fully traceable after — governance is table stakes for medicine, and Guild gives it to us inline."

---

## 3. BAND — the real-time "care room" (receptionist ↔ doctor ↔ agents)

**(a) What it is.** Real-time interaction/communication infrastructure for the "internet of agents": persistent agent identity, multi-peer **rooms**, structured memory, and a shared audit trail. Agents and humans exchange messages over a WebSocket; it is a **coordination fabric, not an LLM router** (you bring your own model). Exited stealth April 2026 with $17M seed.

**(b) Role in Donna-medical.** The **Care Room**: the 8am receptionist console, the 2pm doctor dashboard, and Donna's agents all join one synchronized room. When the receptionist saves an encounter, the doctor's dashboard updates live; when the scribe finishes a SOAP draft, it posts into the room. This is how "what the patient said at 8am reaches the doctor at 2pm, structured and live" (PRD §1, §12).

**(c) SDK / API + install.** Python-first SDK (`band-sdk`) with framework adapters; REST + Phoenix WebSocket transport.
```bash
uv add "band-sdk[langgraph]"      # or [anthropic], [crewai], etc.  (Python)
# pip install "band-sdk[anthropic]"  # equivalent
```
Event model: a `message_created` event arrives over WebSocket → SDK hydrates the agent's scoped view → your LLM runs → response posts back to the room via REST.

**(d) Auth + env vars.**
```
BAND_REST_URL=https://app.band.ai/
BAND_WS_URL=wss://app.band.ai/api/v1/socket/websocket
# per-agent creds from app.band.ai/agents (create a "Remote Agent"):
#   agent_id (uuid) + api_key, kept in agent_config.yaml
OPENAI_API_KEY=... / ANTHROPIC_API_KEY=...   # your chosen model
```

**(e) Minimal integration (SDK path is Python; mapped to our use case).**
```python
# band_care_room.py — Donna's scribe agent joins the care room
from band import Agent
from band.adapters import AnthropicAdapter

agent = Agent.create(
    adapter=AnthropicAdapter(model="claude-..."),   # or your Gemini adapter
    agent_id="<scribe-agent-uuid>",
    api_key="<scribe-api-key>",
    ws_url="wss://app.band.ai/api/v1/socket/websocket",
    rest_url="https://app.band.ai/",
)
# When a receptionist saves an encounter into the room, message_created wakes this agent;
# it drafts the SOAP note and posts it back so the doctor's dashboard updates in real time.
await agent.start()
```
Our TS backend talks to this as a small Python sidecar, **or** the React clients connect directly to the room over the WebSocket for the live-sync UI.

**(f) Fallback design (behind our interface).** Abstract the fabric:
```ts
export interface CareRoom {
  join(roomId: string, peer: string): Promise<void>;
  publish(roomId: string, event: RoomEvent): Promise<void>;   // encounter.saved, soap.drafted, triage.updated
  subscribe(roomId: string, cb: (e: RoomEvent) => void): () => void;
}
```
Fallback `LocalCareRoom`: a plain WebSocket (or SSE) server in our Express app, or even Postgres `LISTEN/NOTIFY`, fanning the same `RoomEvent` shape to both dashboards. Donna's food-bank build already did real-time board updates this way — the demo looks identical; BAND swaps in for the "real multi-agent fabric" story.

**⚠ verify at the sponsor booth:** (1) **Access** — signup looks invite/waitlist-gated; confirm you can provision an agent at the booth today. (2) **TypeScript SDK** — only the **Python** SDK is documented; a TS/JS client for our Node backend + React front end is unconfirmed (the WebSocket + REST endpoints are public, so a thin hand-rolled TS client is a plan-B). (3) The package/import mismatch (`pip install band-sdk`, but `from band import Agent`) and the exact **room-create / send-message** REST calls — the setup page shows connecting an agent, not the room CRUD. Ask Ofer's team.

**(g) Stage pitch.** "The 8am phone call reaches the 2pm doctor structured and live — receptionist, doctor, and Donna's agents share one real-time room over BAND."

---

## 4. Actian VectorAI DB — on-prem RAG so PHI never leaves the clinic

**(a) What it is.** A portable vector database purpose-built for regulated/edge/air-gapped AI — same API on a Raspberry Pi, an NVIDIA Jetson, on-prem behind a firewall, or the cloud; benchmarked ~22× QPS over leading open-source vector DBs. Community Edition is free.

**(b) Role in Donna-medical.** Three vector jobs, all **on-prem** so patient data + embeddings stay inside the clinic (PRD §11 PHI residency): (1) **patient-history RAG** for the `get_patient_history` tool, (2) **ICD-10 semantic search** for the scribe's code suggestions, (3) **clinical-lesson memory** — the self-evolving loop mechanism (B): a doctor's revision is embedded, stored, and semantically retrieved into the next similar encounter's prompt.

**(c) SDK / API + install.** Python and JavaScript SDKs; Qdrant-style surface (collections / points / search). LangChain, LlamaIndex, Hugging Face integrations.
```bash
pip install actian_vectorai                 # Python
npm install @actian/vectorai-client         # JavaScript/TypeScript
# Community Edition: actian.com/databases/vectorai-db/community-edition/  (runs locally)
```

**(d) Auth + env vars.** Local Community/edge instance needs no API key — you connect to a host:port.
```
VECTORAI_URL=localhost:6574      # default local endpoint
```

**(e) Minimal TypeScript integration (mapped to our use case).**
```ts
// src/vector/actianIcd10.ts — ICD-10 semantic search + clinical-lesson memory
import { VectorAIClient, VectorParams, Distance, PointStruct } from "@actian/vectorai-client";

const client = new VectorAIClient(process.env.VECTORAI_URL ?? "localhost:6574");

// once, at setup: an on-prem collection of ICD-10 code embeddings
await client.collections.create("icd10", {
  vectors_config: new VectorParams({ size: 384, distance: Distance.Cosine }), // MiniLM dim
});

// index a code (embedding produced by our existing embedder, never leaving the box)
await client.points.upsert("icd10", [
  new PointStruct({ id: 1, vector: embed("acute myocardial infarction"), payload: { code: "I21.9", label: "Acute MI, unspecified" } }),
]);

// at draft time: find the closest ICD-10 codes for an assessment line
const hits = await client.points.search("icd10", { vector: embed(assessmentText), limit: 5 });
// hits -> [{ id, score, payload: { code, label } }, ...]
```
Same pattern with a `lessons` collection for the clinical-lesson RAG: embed the correction delta, `upsert`, and `search` it on the next similar encounter.

**(f) Fallback design (behind our interface).** This slots straight behind the `PatientStore` vector seam the PRD already calls out:
```ts
export interface VectorIndex {
  upsert(collection: string, id: string, vector: number[], payload: object): Promise<void>;
  search(collection: string, vector: number[], k: number): Promise<{ id: string; score: number; payload: any }[]>;
}
```
Fallback: **KyronScribe's existing local MiniLM embeddings** + in-memory cosine similarity (or `pgvector` in our Postgres). The retrieval quality for a demo-sized corpus is identical; Actian upgrades the *story* (portable, edge, 22×, air-gapped) without changing our code. Keep MiniLM as the demo-safe default.

**⚠ verify at the sponsor booth:** the SDK surface above is **Qdrant-shaped** (`VectorParams`, `PointStruct`, `Distance.Cosine`, `points.upsert/search`) — plausible given the docs but the exact class/import names for `@actian/vectorai-client` weren't shown verbatim; confirm on the quickstart page (`docs.vectoraidb.actian.com`). Also confirm whether embeddings are **bring-your-own** (assumed here) vs. the DB's multimodal auto-embed feature, and whether Community Edition boots fast enough to run live during the build.

**(g) Stage pitch.** "PHI never leaves the clinic — patient history, ICD-10 search, and Donna's learned clinical lessons all run on Actian's on-prem vector DB. Roadmap: the same DB on the bedside edge device."

---

# REUSE / ALREADY-HAVE SPONSORS (brief)

## 5. Google DeepMind / Gemini — Donna's voice and clinical brain

**(a)** Google's flagship multimodal LLM via Google AI Studio. **(b) Role:** conversation (in-call), streaming SOAP generation, function-calling (`get_patient_history`, `save_encounter`), and multilingual intake (Spanish caller → transcribe/translate). Already the brain in both repos. **Paige Bailey judges** — this is your headline, keep it front-and-center.

**(c) SDK + install.** The current unified SDK is **`@google/genai`** (the older `@google/generative-ai` is legacy — don't cite it to Paige).
```bash
npm install @google/genai
```
**(d) Auth + env vars.** `GEMINI_API_KEY=...` (from Google AI Studio).

**(e) Minimal snippet (SOAP with function-calling).**
```ts
import { GoogleGenAI } from "@google/genai";
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });

const res = await ai.models.generateContent({
  model: "gemini-2.5-flash",
  contents: `Draft a SOAP note from this transcript. If insufficient, emit <INSUFFICIENT>.\n${transcript}`,
  config: {
    tools: [{ functionDeclarations: [{
      name: "get_patient_history",
      parametersJsonSchema: { type: "object", properties: { patientId: { type: "string" } }, required: ["patientId"] },
    }]}],
  },
});
```
Use `generateContentStream` for the SSE SOAP stream on Screen 2.

**(f) Fallback.** Behind Donna's existing `LlmClient` interface — swap to any OpenAI-compatible model (or Pioneer's `/v1` shim) with no call-site changes. **(g) Pitch:** "Gemini is Donna's voice and clinical brain — conversation, streaming SOAP, function-calls into the chart, and Spanish intake, all one model."

---

## 6. VAPI + Twilio + Deepgram — voice, telephony, ASR (already wired in `voice/`)

**(a)** VAPI orchestrates the voice agent; Twilio carries the PSTN call; Deepgram does streaming ASR. **(b) Role:** the inbound patient call → live transcript that feeds everything downstream. Already implemented in Donna's `voice/inbound.ts` + `voice/vapi.ts` + `dispatchMachine.ts` (webhook-driven, no blocking promises) — reuse verbatim.

**(c) SDK + install.**
```bash
npm install @vapi-ai/server-sdk    # current v0.11.x — VapiClient, client.calls.create / client.assistants.create
npm install @deepgram/sdk          # streaming ASR
npm install twilio                 # telephony
```
**(d) Auth + env vars.** `VAPI_API_KEY`, `DEEPGRAM_API_KEY`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` (all already in Donna's env).

**(e) Minimal snippet.**
```ts
import { VapiClient } from "@vapi-ai/server-sdk";
const vapi = new VapiClient({ token: process.env.VAPI_API_KEY! });
// Donna's inbound assistant (transcriber = Deepgram, model = Gemini) is created/attached here.
```
**(f) Fallback.** Behind `VOICE_PROVIDER`: mock mode replays a canned Margaret-Chen transcript so no live latency can stall the pitch (inherit Donna's `demo.sh`). **(g) Pitch:** "A real phone call in, over VAPI + Twilio + Deepgram — the same telephony stack that ran Donna's food-bank dispatcher."

*(No new integration work — this section exists so the seam and env vars are documented. VAPI/Deepgram/Twilio have solid public docs; nothing to verify.)*

---

## 7. Replay — QA for the two React dashboards

**(a)** A time-travel recording/QA tool: a custom browser records tests at the runtime level for 100%-faithful replays; first-class Playwright support + an MCP server for AI-assisted debugging. **(b) Role:** record the Receptionist Console and Provider Dashboard test runs; failed tests surface in the Test Suite dashboard with inspectable replays. **Brian Hackett judges** — a cheap, real integration.

**(c) SDK + install.**
```bash
npm install --save-dev @replayio/playwright
npx replayio/playwright install     # installs the Replay browser
```
Add the Replay reporter/browser to `playwright.config.ts` and run your existing Playwright tests; recordings upload automatically.

**(d) Auth + env vars.** `REPLAY_API_KEY=...` (from your Replay team) to upload recordings in CI.

**(e/f) Minimal wiring + fallback.** Point Playwright at the two dashboards' smoke tests (load → save encounter → SOAP renders). Fallback if time-boxed: record a single manual session locally and show one replay — still a legitimate "we ship tested UIs" beat. **(g) Pitch:** "Both consoles are covered by Replay — every failed test is a time-travel recording we can step through."

---

## Appendix — verification status at a glance

| Sponsor | Public docs quality | What's confirmed | Needs booth verification |
|---|---|---|---|
| **Pioneer / Fastino** | **Solid** (docs.pioneer.ai) | `POST /inference` w/ schema, `X-API-Key`, OpenAI/Anthropic `/v1` shim, GLiNER2 self-host fallback | Exact `/inferences/{id}/feedback` body field names; whether a checkpoint can promote *within a live demo* |
| **Guild** | **Partial** (docs.guild.ai) | `@guildai/cli` + `@guildai/agents-sdk`, `llmAgent`/`guildTools`, CLI flow, inline governance model | Headless/server auth env var; how to wrap an *existing* agent; proxy-gateway URL + audit read-back API |
| **BAND** | **Partial** (docs.band.ai) | `band-sdk` (Python), `BAND_REST_URL`/`BAND_WS_URL`, `Agent.create`, `message_created` loop | Booth access (waitlist?); TypeScript client existence; room-CRUD / send-message REST calls |
| **Actian VectorAI** | **Partial** (docs.vectoraidb.actian.com) | `pip install actian_vectorai` / `@actian/vectorai-client`, Community Edition, Qdrant-style collections/points/search | Exact TS import/class names; bring-your-own vs. auto-embed; local boot time |
| **Gemini** | **Solid** (ai.google.dev) | `@google/genai`, `GoogleGenAI`, `generateContent(+Stream)`, function-calling, `gemini-2.5-flash` | none |
| **VAPI/Twilio/Deepgram** | **Solid** | `@vapi-ai/server-sdk` v0.11, `@deepgram/sdk`, `twilio`; already wired | none |
| **Replay** | **Solid** (docs.replay.io) | `@replayio/playwright`, Test Suite dashboard, MCP server | Team API key for CI upload |

**Bottom line:** Gemini, Pioneer, VAPI/Deepgram/Twilio, and Replay have solid, current public docs you can build against today. **Guild, BAND, and Actian have real docs but thin spots** on exactly the pieces you'll hit first (headless auth, TS client, exact REST/import surface) — treat those three as "confirm at the booth before committing build hours." **Recommended wire-3: Gemini + Pioneer + Guild** (theme + headline + the only 2-judge sponsor, lowest integration risk), with **BAND as the swap** if the team wants the flashier real-time demo over the safer judge math. Everything else stubs cleanly behind the interfaces Donna already uses.
