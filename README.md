# LKNZMZD LearnFlow

A local-first learning workspace that turns study material into an actionable study routine. The first release is intentionally narrow: capture source notes, create grounded recall cards, review due cards and monitor progress.

## Run locally

Requires Node.js 20+ (no npm dependencies). Run `node server.mjs`, then open http://127.0.0.1:4173. Run `node --test` for the domain tests.

## Privacy and limitations

Study content stays in this browser's local storage. No AI provider, upload service, telemetry, account or cloud sync is connected. Browser storage is not encrypted or a backup; avoid sensitive material. Clearing browser data deletes the workspace. v0.1 accepts pasted text, not PDF files. Cards are authored by the learner and self-graded; progress measures review activity, not proven mastery.

## Roadmap

- v0.1: local study workspace, source notes, recall cards, scheduled reviews.
- v0.2: versioned import/export, search, topic management and accessibility testing.
- v0.3: PDF/text ingestion, extraction previews and page-level provenance.
- v0.4: opt-in AI-assisted card/quiz generation with source citations and human review.
- v0.5: learning goals, study plans, weakness analysis and practice assessments.
- v1.0: authenticated, consent-based sync and deployment after security and learner validation.

Product principle: retrieval practice and source-grounded learning, not an unrestricted chatbot. No subscription until real learner demand is established.
