# Donna — for medicine

**An AI front desk + clinical scribe.** A patient calls, Donna (a voice agent) triages, transcribes, extracts structured symptoms, matches/creates the patient record, runs a deterministic acuity triage with a **911 red-flag gate**, and hands the doctor a streaming SOAP note — and the system self-improves from every doctor correction.

A fusion of [`vivekp-05/Donna`](https://github.com/vivekp-05/Donna) (voice dispatcher — telephony, agents, deterministic core, state machine) and [`sharique2004/KyronScribe`](https://github.com/sharique2004/KyronScribe) (clinical SOAP engine — SOAP streaming, ICD-10, note versioning, self-improving diagnostics).

Built for the **tokens& Self-Evolving Agents Hackathon** · San Francisco · 2026-07-24.

## What's in here

| File / dir | What it is |
|---|---|
| **`demo-app.html`** | ▶ **Runnable demo** — open in a browser. Two live screens (receptionist + doctor), real triage engine, all 6 sponsors as visible adapters. Mock-mode, zero keys. |
| **`pitch.html`** | 8-slide pitch deck (open in a browser; ← → to navigate, `f` for fullscreen). |
| **`plan.html`** | Reviewable strategy page — scorecard, sponsor map, risks. |
| **`PRD.md`** | Full product requirements document. |
| **`BUILD_BLUEPRINT.md`** | File-level refactor map, Postgres DDL, endpoints, deploy runbook, hour-by-hour task board. |
| **`SPONSOR_COOKBOOK.md`** | Per-sponsor integration playbook (Gemini · Pioneer · BAND · Actian · Guild · VAPI · Replay), verified against live docs. |
| **`reference/triage-engine/`** | The deterministic acuity engine as a standalone TypeScript package — 11 red-flag rules, explainable output, **35/35 vitest tests passing**. |
| **`demo-content/`** | Synthetic demo data (no PHI): 6 patients incl. "Margaret Chen", 2 call scripts, ICD-10 samples, self-evolving curve, pitch copy. |

## Stack (locked)

Node/Express (KyronScribe base) on Railway/Render/Fly · managed Postgres (Neon/Supabase) · **Gemini** (voice + SOAP) · **VAPI + Twilio + Deepgram** (telephony) · **Fastino Pioneer** (self-evolving triage/NER) · **Actian VectorAI** (on-prem patient vectors, local-embedding fallback) · **BAND** (real-time care room) · **Guild** (control plane / audit) · React + Vite + Tailwind · **Replay** (QA).

## Run the demo

```bash
open demo-app.html          # the interactive two-screen demo (offline, zero keys)
open pitch.html             # the pitch deck
cd reference/triage-engine && npm install && npm test   # 35/35 green
```

## Safety posture

Donna **never diagnoses**. It structures, triages (with a deterministic, explainable rubric), and escalates — the doctor decides and signs. Life-threat symptoms fail *safe* (over-escalate to 911). All demo patients are synthetic; no real PHI anywhere.

---
*Team: Vivek · Sharique. Status: hackathon build.*
