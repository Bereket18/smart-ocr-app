# Smart OCR — Architecture & Scale Plan

> Status: **Foundation scaffold (not yet wired to screens).** The existing app keeps
> running; new code lives alongside it and is migrated in screen by screen.

## 1. Principles

1. **Layers point downward only:** UI → domains/hooks → data → core. Never the reverse.
2. **Core is framework-agnostic.** No React, no Firebase, no Expo in `src/core`.
3. **Features are vertical slices.** A new capability (cheque, MRZ, diploma, forgery)
   is a `Processor` + optional `DocumentTypeHandler`, not a new screen rewrite.
4. **One extensible model.** `SmartDocument` replaces today's narrow `Scan`; it carries
   pages, fields, tags, deadlines, audit trail and a `schemaVersion`.
5. **Swap-friendly boundaries.** OCR/LLM/translation live behind services; storage lives
   behind `DocumentRepository`. Providers can change without touching UI.
6. **Secrets never ship.** Billable keys live in the Cloudflare Worker; the app only
   knows `EXPO_PUBLIC_API_BASE_URL`.

## 2. Target structure

```
app/                         thin Expo Router routes only
src/
  core/                      framework-agnostic
    config/env.ts            typed env + feature flags (literal process.env access)
    errors.ts                AppError + Result
    logger.ts                prod-safe, redacting logger
    types/document.ts        SmartDocument domain model
    pipeline/types.ts        Processor + ProcessorContext
    pipeline/registry.ts     ProcessorRegistry + runPipeline
  data/
    repositories/            DocumentRepository + LocalDocumentRepository
  domains/                   vertical slices (next milestones)
    documents/  ocr/  summarize/  translate/  export/  auth/
    intelligence/            cheque, mrz, diploma, deadlines, forgery
  ui/
    theme/ThemeProvider.tsx  runtime theme (fixes the static-Theme bug)
  components/ constants/ store/ types/ utils/   ← legacy, migrated gradually
workers/
  api-proxy/                 Cloudflare Worker: hides keys, enforces quota
```

## 3. Domain model (`src/core/types/document.ts`)

`SmartDocument` is the single source of truth:

- `type`: `unknown | invoice | receipt | cheque | passport | id_card | diploma | lease | contract | bank_statement | form`
- `pages[]`: per-page image + text + language
- `fields[]`: `{ key, value, confidence, source, boundingBox? }`
- `tags[]`, `folderId`: organization (already half-present in the old `Scan`)
- `expiresAt`: derived deadline → local reminders
- `audit[]`: append-only history (created / edited / signed / verified)
- `schemaVersion`: optimistic migration anchor

Adding a field for a new domain should prefer `fields[]` (typed by `key`) or a
registered `DocumentTypeHandler`, **not** mutating the base interface.

## 4. The pipeline (the "open to grow" core)

```ts
const registry = new ProcessorRegistry()
  .registerAll([ocrProcessor, classifyProcessor, fieldExtractor, deadlineExtractor, summarizer]);

const result = await runPipeline(document, registry, { config, log });
// result.applied  -> ids that succeeded
// result.failed   -> per-processor errors, pipeline keeps going
```

- Each `Processor` declares `id`, `order`, optional `supports(doc)` and `run(doc, ctx)`.
- Processors run in `order`, are skipped by `supports`, and **failure is isolated** —
  a broken cheque reader never kills OCR.
- Add-ons (forgery, redaction) are just more processors.

## 5. Data access

`DocumentRepository` (interface) ← `LocalDocumentRepository` (AsyncStorage) today,
`FirestoreDocumentRepository` in Milestone 1, with an offline-first composite later.
UI never touches Firestore directly.

## 6. Config & secrets

- `src/core/config/env.ts` reads `EXPO_PUBLIC_*` with **literal** `process.env.X`
  access (Expo only inlines literals; bracket access breaks at runtime).
- Feature flags (`EXPO_PUBLIC_FLAG_CHEQUE`, …) gate unfinished domains.
- The Worker holds `VISION_KEY`, `GROQ_KEY`, `TRANSLATE_KEY` as encrypted secrets and
  verifies the Firebase ID token before proxying. Clients call `EXPO_PUBLIC_API_BASE_URL`.

## 7. Migration plan (strangler, app never breaks)

| Milestone | Work | Touches |
|---|---|---|
| 0 (done here) | core/ + data/ + ui/ scaffold, Worker skeleton | new files only |
| 1 | Dedicated Firebase project; `FirestoreDocumentRepository`; wire History + Results to it | `useFirebase`, `history.tsx`, `results.tsx` |
| 2 | Point services at the Worker; add quota | `ocr/summarize/translate.service` |
| 3 | First processor: deadline extraction + reminders | `core/pipeline`, `expo-notifications` |
| 4 | Cheque / MRZ / diploma processors | `domains/intelligence/*` |

Old `Scan`/`scanStore` remain until Milestone 1 migration completes, then are deleted.

## 8. Conventions

- Strict TS; no `any` in new code (use `unknown` + narrowing).
- Services return data or throw `AppError`; hooks never leak raw provider errors.
- Every new feature ships with a `Processor` test and a feature flag.
- Keep `app/` routes thin: parse params, call a domain hook, render.

## 9. Deliberately out of scope (for now)

Signature *verification* (identity), in-image editing, on-device LLM, blockchain.
Signature *placement*, OCR-text extraction, deadlines, TTS and QR verification are in.
