# Donna — Demo Call Scripts

> All patients, providers, and phone numbers are **synthetic**. Bayview Family Health is an invented clinic. No real PHI anywhere in this file.
>
> Stage directions in `[brackets]` show what the system does live on the Receptionist Console while the audio plays. Donna structures and escalates — she **never diagnoses**.

---

## Script A — The Red-Flag Escalation (Margaret Chen, ESI 1)

*8:02 AM. Inbound call. This is the canned demo-day path.*

`[inbound call · 8:02 AM · caller ID (415) 555-0186]`
`[consent-to-record notice played · accepted]`

**Donna:** Good morning, you've reached Bayview Family Health. This is Donna, the clinic's automated assistant — this call is recorded so your care team can review it. How can I help you today?

**Margaret:** Oh — hi. This is Margaret Chen. I'm a patient there. I... I've got this tightness in my chest and I wasn't sure if I should bother anyone this early.

`[matches patient · Margaret Chen · ID 10023 · returning — 2 prior encounters]`
`[history surfaced: HTN · GERD · omeprazole trial started 6/20 · age 71]`

**Donna:** You're never a bother, Margaret — I have your record right here, and I'm glad you called. I want to understand this quickly, okay? When did the tightness start?

**Margaret:** Maybe forty minutes ago? I was making tea. I thought it was my heartburn acting up again — I've been taking that new pill for it — but the antacid isn't touching it this time. It feels... heavier.

`[extracts: chest tightness · onset ~40 min · pressure quality · not relieved by antacid]`

**Donna:** Heavier — thank you, that's helpful. Does the feeling stay in your chest, or does it move anywhere — your arm, your jaw, your back?

**Margaret:** [pause] It's sort of... going down my left arm. That's strange, isn't it?

`[extracts: radiation → left arm]`
`[red-flag gate: chest pressure + left-arm radiation + age 71 → TRIPPED]`

**Donna:** You're doing great. Two more quick things. Are you sweaty or sick to your stomach at all? Any trouble breathing?

**Margaret:** A little clammy, yes. And a bit queasy. Breathing's... okay, I think. Charlie isn't home and I didn't want to make a fuss over heartburn.

`[extracts: diaphoresis · nausea · dyspnea: denied · alone at home]`
`[acuity → ESI 1 · RED FLAG · cardiac pattern]`
`[receptionist console: RED FLAG banner · audible alert]`
`[pages on-call provider · Dr. Osei]`

**Donna:** Margaret, listen to me carefully, because this part matters. I'm not a doctor and I can't tell you what this is. But chest tightness that moves into your arm, with sweating and nausea — we treat that as an emergency, every single time. I need you to hang up with me and **call 911 right now**.

**Margaret:** 911? Oh, I don't want to cause a scene, the neighbors—

**Donna:** This is exactly what 911 is for, and calling is the right thing to do — no one will think twice. Don't drive yourself, and if you can, unlock your front door and sit down near it. I've already alerted Dr. Osei and the front desk, and everything you told me is in your chart, so the paramedics and your care team will have it. You will not have to repeat yourself.

**Margaret:** Okay. Okay, yes. I'll call them now.

**Donna:** Good. Hang up and dial 911 the moment we're done. The clinic will call to check on you within the hour. You did the right thing calling, Margaret.

**Margaret:** Thank you, dear. Calling now.

`[call ends · 8:04 AM · duration 2m 41s]`
`[encounter saved · status: escalated-911 · Patient ID 10023]`
`[SOAP draft queued to provider dashboard · red-flag pre-scan: POSITIVE]`
`[callback task created: welfare check ≤ 60 min]`
`[audit event written: red_flag_gate → 911 script · actor: agent · governed]`

**The beat for the judges:** Donna never guessed "heart attack." A deterministic gate saw *chest pressure + left-arm radiation + age + diaphoresis*, forced ESI 1, and ran the 911 script — explainable, reproducible, and fail-safe. Her prior GERD visit is in the note precisely so the doctor sees why she almost stayed home.

---

## Script B — The Routine Call (Tyler Okafor, ESI 4)

*11:47 AM. The everyday value: calm intake, low acuity, booked and charted before the receptionist would have finished asking for a date of birth.*

`[inbound call · 11:47 AM · caller ID (415) 555-0134]`
`[consent-to-record notice played · accepted]`

**Donna:** Good morning, Bayview Family Health, this is Donna. This call is recorded for your care team. What can I do for you?

**Tyler:** Hey, yeah — this is Tyler Okafor. I've had this cough that just won't quit and I figured I should probably get it looked at.

`[matches patient · Tyler Okafor · ID 10031 · returning — 1 prior encounter]`
`[history surfaced: mild persistent asthma · albuterol PRN · fluticasone BID · allergy: sulfa]`

**Donna:** Hi Tyler, good to hear from you — I've got your chart open. Tell me about the cough. How long has it been going on?

**Tyler:** About ten days? It's mostly dry. Worse at night, kind of annoying at work.

`[extracts: dry cough · duration 10 days · worse at night]`

**Donna:** Ten days, mostly dry, worse at night — got it. Since you have asthma on file, I want to check a few things. Any wheezing, or reaching for your albuterol more than usual?

**Tyler:** Honestly, no. Maybe used the inhaler twice all week, which is normal for me.

**Donna:** Good. Any fever, chills, or coughing anything up? Any chest pain or trouble catching your breath?

**Tyler:** No fever. No chest pain. Breathing's fine — it's really just the cough hanging around.

`[negative screen: fever ✗ · wheeze ✗ · dyspnea ✗ · chest pain ✗ · albuterol use: baseline]`
`[red-flag gate: clear]`
`[trajectory: 2nd respiratory contact in 9 months — logged, below escalation threshold]`

**Donna:** That's all reassuring to hear. Are you still on the fluticasone inhaler twice a day, and still just the sulfa allergy on file?

**Tyler:** Yep, both right.

`[meds reconciled · allergies confirmed: sulfa]`
`[acuity → ESI 4 · routine · "persistent cough, no red flags, stable asthma"]`

**Donna:** Perfect. A cough that lingers past a week is worth a look, but nothing you've told me sounds urgent — so let's get you seen soon rather than right now. Dr. Osei has a 9:40 tomorrow morning or a 2:15 tomorrow afternoon. Any preference?

**Tyler:** 9:40 works. Before work, nice.

`[books: Dr. Osei · tomorrow 9:40 AM · reason: persistent cough]`
`[SOAP draft queued to provider dashboard · ICD-10 suggestions attached]`
`[whisper → receptionist: confirm pharmacy on file at check-in]`

**Donna:** You're booked — tomorrow, 9:40 AM with Dr. Osei. Everything you told me is already in your chart, so you won't have to repeat any of it. If anything changes tonight — fever, wheezing, or any trouble breathing — call us back or seek care right away, okay?

**Tyler:** Will do. That was easy. Thanks, Donna.

**Donna:** That's the idea. See you tomorrow, Tyler.

`[call ends · 11:50 AM · duration 2m 58s]`
`[encounter saved · status: triaged · Patient ID 10031]`
`[nurse queue: sorted by acuity — Tyler placed below two ESI-3 calls]`

**The beat for the judges:** the unglamorous 95% of clinic calls — history gathered, meds and allergies reconciled, acuity computed with a visible "why," visit booked, chart pre-built. The 8 AM phone call reaches the 9:40 AM doctor, structured and live.
