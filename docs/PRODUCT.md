# Product direction

LearnFlow helps independent learners turn a set of notes into a daily recall routine. The first measure of success is whether someone can create three useful cards in five minutes and return for another session without help.

## v0.2.0 · Study material management

- **Homepage** — Visitors can practice four example cards without changing their study data.
- **Library** — Each source has a title, plain-text notes and optional subject and topic labels. Editing labels updates how its cards are grouped. Move a card through its source selector. Editing preserves its rating count and next review.
- **Search** — Source matches include their cards. Question or answer matches show individual cards. Combine text with subject, topic and schedule filters. Filters apply to the library only.
- **Review** — The queue shows all due cards, oldest due first. Learners can compare their answer with their own notes. Each self-rating displays the next interval before it is saved.
- **History** — Reviews are recorded individually. A gap of 30 minutes or more separates sessions. Session details use current card wording. Removing a card deletes its history. Removing a source deletes its cards and linked history after confirmation.
- **Portability** — Versioned JSON backups include sources, cards, schedules and session events. A validated preview and explicit confirmation precede replacement. The app preserves v0.1 totals without inventing timestamps.
- **Public site** — The [Cloudflare Pages guide](CLOUDFLARE.md) covers hosting. The learner guide is part of the deployable site at `/guide/`.

## v0.3.0 · Document intelligence

- PDF.js runs in a same-origin worker and loads its bundled font and character mapping assets. No remote AI or file upload.
- PDF, TXT and Markdown share an import preview. Editable extracted text retains the original PDF page numbering, including blank pages. The accepted pages are kept separately from editable study notes. A text file has one excerpt reference.
- Source type filtering and full-text search cover imported content. Duplicate detection compares normalized extracted page text.
- A card may link to a readable document page. References follow card edits, are cleared when moving between sources and disappear with deleted cards or sources.
- Definition-pattern suggestions propose questions from explicit definitions and retain a page and excerpt for learner inspection. Cards require explicit save.
- v3 backups preserve accepted page text and references. v2 schedules and review history migrate lazily. Original file bytes are never stored.

Limits: 20 MiB file, 100 PDF pages, 50,000 extracted characters, browser storage quota. No OCR, original PDF rendering, password support or layout reconstruction. PDF extraction is bounded and cancellable. Long or complex documents may require splitting or correction.

## Scheduling and storage

A new card is immediately due. Again retries after 10 minutes and resets the day interval. Hard, Good and Easy multiply the previous day interval by 1.2, 2 and 3, with minimums of 1, 1 and 3 days. Results round up and stop at 365 days. This is a fixed scheduling heuristic. The review count measures practice activity and cannot establish mastery.

The browser key remains `lknzmzd.learnflow.v1`. Its value changes to schema 3 after a successful save. The backup envelope has format `learnflow-backup`, version 3, an ISO export time and a workspace. The importer also accepts valid raw v1, v2 and v3 workspaces and v2/v3 backup envelopes. Validation checks field types, limits, IDs, links and review data. Saving checks the last-read snapshot and uses a browser lock when available. A failed storage write leaves the previous in-memory state intact.

The free core works without accounts or external services. Browser storage and JSON files are unencrypted. The app works with one local library per origin and browser profile. A backup can move that library between devices. It cannot synchronize simultaneous edits.

## What to validate next

Observe ten learners adding a source, making cards, returning to the due queue, and restoring a backup. Ask what they remembered after a week. Keep commercial pricing as a hypothesis until learners demonstrate willingness to pay.

The next proposed milestone could generate candidate questions grounded in exact passages, subject to opt-in transmission and learner review. Keep provider keys server-side and treat document text as untrusted input. AI generation, accounts, subscriptions and cloud sync are outside this release.
