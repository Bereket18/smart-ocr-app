# Smart OCR → Document Intelligence & Verification Platform

> Product & engineering roadmap. This is a living plan: phases are ordered, each item has an
> acceptance test, and every phase ends green (tests + typecheck + lint + CI).
>
> Branch: `docs/product-roadmap` (docs only). Code phases land on their own branches.

---

## 0. TL;DR — the decisions I'm making

We stop being "an OCR app" and become **a document verification layer that works offline and
doesn't leak data**. The wedge is Ethiopia + Amharic/Ge'ez + offline-first + privacy, then B2B
verification (airlines, hotels, banks). Three decisive bets:

1. **On-device first.** OCR, barcodes, and structured parsers run on the phone by default.
   Cloud is a fallback, not the default. This kills most API cost, works offline, and removes
   the "passport sent to Google before consent" problem.
2. **Deterministic before generative.** MRZ, cheque MICR, dates, boarding passes, IDs are parsed
   with tested rules — not an LLM. LLMs are used only for fuzzy prose, on the free tier.
3. **Verify, don't just read.** The value is confirming a document is *valid, authentic, and
   consistent* (expiry, checksums, name match, chip signature), not dumping text.

**Immediate next three (after the security gate):** (1) finish SEC‑01/SEC‑02 + BUG‑02,
(2) `OcrProvider` abstraction with an on‑device ML Kit provider, (3) barcode/boarding‑pass
reading with ML Kit. Those three unlock the airport story.

### Decisions locked (2026‑12‑07)

- **Beachhead:** travel‑agency + **Airport Mode** (passport + boarding pass + name/expiry checks).
  The consumer vault/reminders are supporting, not the lead.
- **Distribution/tech:** move to an **EAS development build now** (ML Kit, later NFC). Expo Go is
  for quick UI checks only.
- **Cost ceiling:** **strictly $0** — every choice must fit free tiers; no paid path until this
  decision is revisited.

### Airport Mode — the first vertical slice (Phase 1)

Deterministic, offline, no LLM, no network:

1. `parseBcbp` — IATA BCBP (M1) barcode payload → passenger name, route, flight, Julian date, seat.
2. `verifyTravelDocuments` — MRZ validity + passport expiry vs travel date + passenger‑name match.
3. `boardingPassProcessor` registered in the pipeline → `boarding_pass.*` fields.
4. Airport screen: scan passport + boarding pass → green/amber/red card with reasons.
5. (Later, native) ML Kit barcode scan of the PDF417/QR → the same `parseBcbp` input.

---

## 1. Positioning & wedge

| Market | Job to be done | Why we win |
|---|---|---|
| Consumer (Ethiopia first) | "Keep my passport/ID/licence and warn me before it expires" | Offline, Amharic, local calendar, no data leaves the phone |
| Travel agencies / tour ops | "Check 40 travellers' documents before the trip" | Batch, completeness checks, expiry vs travel date |
| Airlines (pilot: Ethiopian Airlines) | "Cut check‑in time and document errors" | On‑device pre‑check + verification record; works at the gate offline |
| Banks / telecoms / hotels | "KYC intake with a verifiable record" | Verification API + audit trail, data stays on device |

**Beachhead demo that lands a meeting:** *Airport Mode* — scan passport MRZ **and** boarding
pass barcode, confirm the name matches, confirm passport expiry > travel date, output a
timestamped verification record. Everything on‑device.

**Honest boundary:** we verify *structure and consistency* (checksums, expiry, cross‑field,
chip signature). We do **not** claim forensic forgery detection (UV/ink/hologram) — that needs
special hardware and would be a credibility risk.

---

## 2. Principles (non‑negotiables)

- **Layers point down:** UI → hooks → domains/services → data → core. Enforced by review.
- **Free‑first:** default path costs $0 at our volume. Paid paths are opt‑in and metered.
- **Offline‑first:** every core feature works with airplane mode on. Cloud is an enhancement.
- **Privacy‑by‑default:** PII stays on device unless the user explicitly uploads. Sensitive
  docs never go to an LLM/translation.
- **Deterministic over probabilistic:** rules > small models > LLMs, in that order.
- **Every capability is a `Processor` or a provider behind an interface**, with tests.
- **Fail closed:** auth, quotas, and data access default to deny.

---

## 3. Where we are today (honest)

**Real and tested**
- Extensible domain model (`SmartDocument` with pages/fields/audit/`expiresAt`/`schemaVersion`).
- Processor pipeline with isolated failures; `classify`, `mrz`, `deadline` processors.
- ICAO TD3 MRZ parser with check digits + OCR‑confusion repair (specimen tests).
- Deadline/expiry parser (dd/mm default for Ethiopia, month names, ISO).
- DocumentRepository abstraction, Firestore‑backed History, mapping `Scan ↔ SmartDocument`.
- Cloudflare Worker proxy with real Firebase token verification, quotas, kill switch; rules
  tests (emulator) and 163 unit tests in CI.
- Sensitive‑doc consent gate; AI/translate blocked for sensitive text; first‑run notice.

**Known gaps (from `docs/INSPECTION_REPORT.md`)**
- SEC‑01/SEC‑02 code‑fixed but not deployed; BUG‑02 (Clear All History doesn't cascade).
- Offline queue exists but is dead code (BUG‑03); local store isn't durable (SEC‑06).
- OCR still goes to Google Vision by default (cost + privacy); ML Kit unused.
- Multi‑page is a stub; no reminders; no barcodes; no verification beyond MRZ.

---

## 4. Target architecture

```
app/                          thin routes (camera, results, history, airport, settings)
src/
  core/                       framework-agnostic: types, pipeline, config, logger, errors
  data/
    repositories/             DocumentRepository (Local ⇄ Firestore, offline-first composite)
    sync/                     outbox + conflict resolution (finishes BUG-03)
  domains/
    ocr/                      OcrProvider interface + providers (mlkit, vision-proxy, ge-ez)
    barcode/                  BarcodeProvider + BCBP/boarding-pass + QR parsers
    documents/                SmartDocument pipeline + processors per type
      processors/             classify, mrz, deadline, barcode, boarding-pass, cheque-micr,
                              tin/phone/plate (Ethiopian), invoice-lines, visa
    verification/             Verifier interface: checksum, expiry, cross-field, chip (NFC)
    reminders/                expiry → local notifications/calendar
    intelligence/             (optional costed path) LLM/translate via Worker
    export/                   TXT/PDF/share
  ui/ components/ constants/ store/ utils/
workers/api-proxy/            keys + quota + allow-list (only costed calls reach it)
```

**Key interfaces (write these first, they de‑risk everything else):**

```ts
interface OcrProvider {
  id: "mlkit" | "vision" | "ge-ez";
  supports(input: { langHint?: string; script?: "latin" | "geez" }): boolean;
  recognize(image: LocalImage): Promise<{ text: string; language: string; blocks?: OcrBlock[] }>;
}

interface BarcodeProvider {
  scan(image: LocalImage): Promise<BarcodeResult[]>;   // QR, PDF417 (BCBP), Code128 (MICR-ish)
}

interface Verifier {
  id: string;                       // "mrz", "passport-expiry", "name-match", "chip"
  verify(doc: SmartDocument, ctx: { now: Date; travelDate?: string }): Promise<VerificationCheck[]>;
}
```

Routing rule (Decision): **ML Kit for Latin script; Vision proxy for Amharic/Ge'ez until a
Ge'ez model exists; user setting overrides; offline forces ML Kit.** This is the single
highest‑leverage change.

---

## 5. Free‑first stack

| Capability | Default (free) | Fallback (metered) | Notes |
|---|---|---|---|
| OCR | Google ML Kit Text Recognition v2 (on‑device, offline, Latin) | Vision via Worker | ML Kit has no Ge'ez |
| Amharic/Ge'ez OCR | — (roadmap: TFLite/ONNX model) | Vision `languageHints` | Custom model is a differentiator |
| Barcodes | ML Kit Barcode Scanning (free, offline) | — | Boarding passes (PDF417/BCBP), QR |
| Structured extraction | Regex/deterministic parsers + checksums | Groq (Llama) free tier | Only fuzzy fields hit an LLM |
| Summaries | Groq free tier via Worker | Gemini free tier | Cached per doc hash |
| Translation | Worker → Google Translate (metered) | LibreTranslate/MyMemory self‑host | Blocked for sensitive docs |
| Backend | Firebase Spark + Cloudflare Workers free | Workers Paid ($5) | KV limits documented |
| Counter store | Durable Object (free: 100k writes/day) | KV/Paid | Fixes hot‑key + consistency |
| Reminders | `expo-notifications` (local) | — | No push server needed |
| Calendar | `expo-calendar` | — | Push deadlines to device calendar |
| Flight status | OpenSky (free) / AeroDataBox free tier | — | Only for travel features |
| e‑passport chip | `react-native-nfc-manager` (dev build) | — | Real cryptographic verification |

---

## 6. Roadmap

### Phase 0 — Security gate (blocks everything)
- [ ] Deploy Worker on **new** keys; set `EXPO_PUBLIC_API_BASE_URL`; test on device.
- [ ] Create dedicated Firebase project (us‑central1); `firebase deploy --only firestore:rules,storage`.
- [ ] Decouple shared `netflix-replica-02`; rotate + delete old keys.
- [ ] **BUG‑02**: cascading delete (Firestore docs + Storage images) + test.
- [x] Rules tests + Worker auth tests in CI (emulator + real JWT).

*Exit test:* user B's token cannot read user A's `users/{A}/scans`; “Clear All History” leaves
zero objects in Firebase.

### Phase 1 — On‑device core (2–4 weeks)
- [ ] `OcrProvider` interface + `mlkitProvider`; route by script; feature flag `EXPO_PUBLIC_OCR_PROVIDER`.
- [ ] Dev build (`expo prebuild` / EAS dev client) so ML Kit loads; keep Expo Go for UI work.
- [ ] Compress/downscale before any cloud OCR (kills BUG‑12/PERF‑02; drop base64 peak).
- [ ] **Offline‑first repository** + outbox (finishes BUG‑03): scan offline → sync when online.
- [ ] Durable local store for sensitive docs (finishes SEC‑06 durability).
- [ ] Expiry → **local notifications** + “add to calendar” (`expiresAt` already exists).
- [ ] Search/filters/tags over `SmartDocument`; multi‑page completion (currently a stub).
- [ ] Firebase `persist` for theme; fix PERF‑01 (`useScanStore` selectors) app‑wide.

*Exit test:* scan a passport and an invoice in airplane mode; both extract, save, reopen after
restart; passport never leaves the device; an expiry reminder fires.

### Phase 2 — Verification & intelligence (3–5 weeks)
- [ ] `Verifier` interface + checks: MRZ checksum (done), expiry vs `travelDate`,
      name/DOB cross‑field consistency, document completeness per type.
- [ ] Passport/ID “validity card”: green/amber/red with reasons (extend `MRZCard`).
- [ ] Ethiopian locals: TIN, phone, plate, region codes; Ethiopian ↔ Gregorian date display.
- [ ] Cheque/MICR + bank‑statement processors; invoice total/tax consistency.
- [ ] Boarding pass (BCBP) parser + **passport↔boarding‑pass name match** → Airport Mode.
- [ ] Tamper *signals* (not forensic claims): font/checksum/format anomalies → amber, human review.

*Exit test:* Airport Mode flags an expired passport or a name mismatch on a specimen set; every
verifier has unit tests with positive/negative vectors.

### Phase 3 — Integrations & travel (4–6 weeks)
- [ ] Airline/travel‑agency batch mode: import many docs, produce a per‑traveller report (PDF/CSV).
- [ ] Verification **record** (hash + timestamp + checks) exported/shareable; optional QR to
      verify a record without exposing the passport image.
- [ ] Flight‑status via OpenSky/AeroDataBox to enrich Airport Mode (optional, online).
- [ ] Share/export to calendar, email, WhatsApp (Ethiopian market reality).
- [ ] Signed verification API for partners (Worker endpoint) with per‑call metering.

*Exit test:* a travel agency can process N travellers, get a report, and a partner can verify a
record hash without seeing PII.

### Phase 4 — Platform & B2B (ongoing)
- [ ] Organizations/roles, audit dashboard, SLAs; multi‑tenant `orgs/{orgId}/...` rules.
- [ ] e‑passport **NFC chip** verification (BAC/PACE) → true authenticity, offline.
- [ ] Web console for agencies/airlines; REST/SDK verification API; webhooks.
- [ ] Sanitized `SECURITY.md` + privacy policy + DPA pack for enterprise buyers.

---

## 7. Performance workstream (continuous)

| Area | Budget / action |
|---|---|
| Cold start | < 2 s to interactive on a mid‑range Android |
| Scan → text | < 3 s on‑device (ML Kit); < 8 s cloud fallback |
| Image | Downscale to ≤ 1600 px, JPEG ≤ 300 KB before OCR/upload |
| Lists | `FlatList` virtualization, `getItemLayout`, memoized rows (PERF‑03) |
| State | Zustand selectors everywhere (PERF‑01); no whole‑store subscriptions |
| Memory | No full‑resolution base64 in JS (PERF‑02); stream via file URI where possible |
| Bundle | Lazy‑load heavy screens; keep Hermes; audit deps (DEP‑01/02) |
| Grouping | Run independent OCR/parse/barcode work concurrently, cancel on unmount |

**Instrumentation:** p50/p95 scan latency, OCR accuracy on a curated corpus, crash‑free sessions,
sync success rate, and $/1000 scans.

---

## 8. Privacy, security, compliance

- On‑device OCR removes the pre‑consent cloud upload for Latin docs (biggest privacy win).
- Keep the consent gate: sensitive docs never auto‑upload, never hit LLM/translate.
- Account + data deletion (cascade), data export, privacy policy — required for store review.
- Rules enforce `users/{uid}` isolation; org data under `orgs/{orgId}` with role checks.
- Ethiopia data‑protection review before any B2B data processing; document residency.
- Public repo hygiene: no secrets, no `INSPECTION_REPORT.md`; ship a sanitized `SECURITY.md`.

---

## 9. Business model (so the free tier stays free)

- **Free consumer:** on‑device scan, extraction, reminders, local vault. Cloud sync capped.
- **Pro (consumer):** more cloud sync, batch, PDF reports, priority cloud OCR (Amharic).
- **B2B (airlines/agencies/banks):** verification API + console, per‑verification pricing,
  SLA, on‑prem/edge option. This is where the revenue and the moat are.

Cost control: deterministic‑first keeps LLM/OCR spend tiny; the Worker meters and caps; a global
Durable‑Object counter stops abuse (KV limits are documented in the Worker README).

---

## 10. Metrics

- **North star:** verified documents per active user per month.
- Guardrails: crash‑free sessions ≥ 99.5 %, p95 scan latency < 5 s, 0 sensitive uploads without
  consent, $ spend per 1k scans < target.

---

## 11. Risks & anti‑goals

| Risk | Mitigation |
|---|---|
| ML Kit has no Ge'ez | Vision fallback now; own model later (differentiator) |
| Airline sales cycle is long | Lead with travel‑agency pilots + Airport Mode demo |
| Over‑claiming forgery detection | Only structural/consistency checks; amber + human review |
| KV free limits | Durable Object counter; documented thresholds |
| Regulatory/data residency | Local‑first default; legal review before B2B processing |
| Native modules break Expo Go | Dev build for ML Kit/NFC; keep UI work in Expo Go |

**Anti‑goals (deliberately not now):** blockchain, full forensic forgery detection, on‑device
LLM, in‑image editing, anything requiring paid Apple hardware for core features.

---

## 12. Now (next three)

1. **Close Phase 0** (security deploy + BUG‑02) — it's the gate and the trust story.
2. **`OcrProvider` + ML Kit** behind a flag — free, private, offline, highest leverage.
3. **Barcode/boarding‑pass** with ML Kit — unlocks Airport Mode and the airline pitch.

Each item ships with tests and lands on its own branch; nothing merges until CI is green and the
relevant exit test passes.
