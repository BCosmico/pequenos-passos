# 006 · Assess a Cascais family events feed

**P2 · Completed · 16 December 2026** · [Plan index](README.md) · [Handoff](../workstreams/cascais-events/HANDOFF.md)

Assessment and fixtures complete. Official agenda linked. [Permission requests](../workstreams/cascais-events/permission-request.md) unsent. Automated sources remain off.

Extend event coverage beyond Agenda LX while preserving Lisbon results during source failures.

## Ownership and output

Work in `workstreams/cascais-events/`. Write `sources.json` with source ID, publisher, URL, licence, access method, pagination, occurrence semantics, cancellation signal and assessment date. Include a short handoff and a Playwright spec in this folder. Leave shared production files to the integration owner.

## Tasks

1. Review the municipal cultural calendar and at least one other official programme. Record whether automated reuse is permitted, including attribution requirements.
2. Select a viable feed or document why each source is unsuitable. Never bypass access restrictions. Use synthetic fixtures if redistribution rights are unclear.
3. Prototype a standalone normaliser with source-prefixed IDs, occurrence dates in Europe/Lisbon, explicit family audiences and unknown setting by default.
4. Model independent source health and deduplication against Agenda LX. Keep uncertain matches separate for review.

## Acceptance checks

Test missing pages, duplicate occurrences, cancellation, daylight-saving changes, an event spanning a weekend without a weekend session, and drops to 49% and 50% of prior volume. A failed Cascais feed must leave Lisbon intact. If no feed qualifies, deliver the source assessment and fixture tests without activating an importer.

## Integration handoff

Add the feed to scripts/import.mjs only after confirming reuse rights and per-source fallback. Review coverage reporting and municipality filters together.
