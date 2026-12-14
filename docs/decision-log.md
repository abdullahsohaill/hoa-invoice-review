# Decision log

This log records implementation choices and their evidence. It is intentionally separate from the final README and AI_USE disclosure, which will be written after the implementation is verified and reviewed.

## D-001 — Choose Option B

- **Decision:** Build vendor invoice intake.
- **Reason:** The supplied set has 13 invoices and explicit payment controls, allowing the work to stay bounded while demonstrating extraction, normalized data, deterministic checks, and a reviewer queue.
- **Status:** Selected by the candidate in chat.

## D-002 — Fail closed on unknown checks

- **Decision:** A missing or uncertain required field cannot satisfy a payment rule; hold the invoice and name the missing evidence.
- **Reason:** The brief prohibits approving invoices that should not be paid and requires a specific hold reason.
- **Status:** Implemented.

## D-003 — Keep extraction separate from decisions

- **Decision:** Extraction produces candidate fields and evidence only. A deterministic engine evaluates the ten business rules.
- **Reason:** A model must not approve an invoice or override the work-order, arithmetic, insurance, duplicate, or payment-change rules.
- **Status:** Implemented.

## D-004 — Preserve source invoices, including duplicates

- **Decision:** Store every PDF as its own invoice record. Detect a duplicate by canonical vendor identity plus normalized invoice number; retain a reference to the original record.
- **Reason:** Both the original and resend must remain visible for audit, while only the resent copy is rejected.
- **Status:** Implemented; source filenames are sorted naturally so the first copy remains the original and later matching copies are rejected.

## D-005 — Merge vendor rows only on strong identifiers

- **Decision:** Use matching normalized contact identifiers and reviewed aliases for duplicate rows. Do not fuzzy-merge vendors based on name similarity.
- **Reason:** The brief distinguishes one company with slightly different names from separate companies with similar names. Greenline Landscaping and Green Line Landscape Co have different contact details in the source data.
- **Status:** Implemented.

## D-006 — Do not call a payment provider

- **Decision:** Review actions change only the case-study state and create an audit record; they never move money.
- **Reason:** The assignment asks for an invoice review workflow, not payment execution. This keeps the demo safely within the supplied scope.
- **Status:** Implemented.

## D-007 — No scheduled ingestion for the sample pack

- **Decision:** Use an explicit, repeatable ingestion command rather than a scheduler.
- **Reason:** There are 13 static PDFs and the brief asks for reproducible ingestion. A schedule would add moving parts without serving a real recurring source.
- **Status:** Implemented; no scheduled job is configured.

## D-008 — Keep publication behind review

- **Decision:** Build and verify locally first. Do not push code or final README/AI_USE content until the candidate has cross-checked the deliverables.
- **Reason:** The repository is public, and the candidate explicitly requested final review before publishing.
- **Status:** Active release gate.

## D-009 — Keep timeline and attribution factual

- **Decision:** Use real commit times and the actual contributor identity; do not invent elapsed hours, human decisions, or staged commit dates. The final AI_USE file will describe actual AI assistance and actual corrections.
- **Reason:** The hiring brief requests honest AI disclosure and says the candidate must explain the work.
- **Status:** Active.

## D-010 — Lightweight AI-DLC-inspired checkpoints

- **Decision:** Adapt the public AI-DLC Inception → Construction → Operations model. Persist requirements and decisions, track small work units on the GitHub project, and require a human review before public release.
- **Reason:** It keeps case intent, implementation, tests, and operations connected across work sessions. The amount of ceremony stays proportionate to this case study.
- **Status:** Active. This project does not use Amazon Q or AWS infrastructure and is not an official AWS workflow. Reference: [AWS AI-DLC overview](https://aws.amazon.com/blogs/devops/ai-driven-development-life-cycle/).

## D-011 — Use work-order completion date only as insurance evidence

- **Decision:** If an invoice omits the service date, retain the invoice service-date field as missing. For the insurance rule only, use the matched work order's completion date when present.
- **Reason:** Insurance must be valid when the work was performed. The work-order completion date is source evidence for that date, while copying it into the invoice extraction would misstate what the invoice says.
- **Status:** Implemented; the insurance reason names which date source was used.

## D-012 — Match vendors with exact identity evidence

- **Decision:** Canonicalize duplicate directory records only when normalized phone and email both match. Match an invoice by exact normalized company name plus at least one matching supplied contact field, or by an exact phone-and-email pair when the invoice name varies. Compare the resulting canonical vendor ID with the work order assignment.
- **Reason:** It accepts directory formatting duplicates, allows the Summit invoice's billing mailbox when its company and phone match, and prevents Green Line Landscape Co from being merged with Greenline Landscaping by name similarity.
- **Status:** Implemented.

## D-013 — Work-order approval is the payment ceiling

- **Decision:** Compare the invoice amount with the work order's approved amount. Do not apply the manager approval limit as a second ceiling.
- **Reason:** The case instructions say a board-approved work order may exceed the manager limit. The approved work order is the controlling evidence for this task.
- **Status:** Implemented; the manager limit is retained in the association data but not used to override board approval.

## D-014 — Optional AI extraction must not approve

- **Decision:** Use AI SDK structured output only when an operator explicitly enables `pnpm ingest:ai` and supplies a model and gateway key. Store its output as an AI candidate and hold it for human verification.
- **Reason:** The provided PDFs have extractable text and a deterministic parser is sufficient for this finite set. AI can help with an unfamiliar layout, but validating a schema does not prove the extracted values are correct.
- **Status:** Implemented as an optional path; the supplied CSV was produced using deterministic extraction.

## D-015 — Require complete coverage evidence across merged vendor rows

- **Decision:** If rows merged into one canonical vendor have different insurance expiry dates, use the earliest expiry. If any merged source row has no valid expiry, treat coverage as unknown.
- **Reason:** Merging duplicate contacts should not hide a missing or earlier insurance record.
- **Status:** Implemented; the supplied duplicate groups have matching valid dates.

## D-016 — Require a clear lead for inferred work orders

- **Decision:** When an invoice omits its work-order reference, infer a match only when the best description score is at least 0.65 and at least 0.20 above the next candidate. Equal or near-equal matches stay unknown.
- **Reason:** A slight text-score difference is not enough evidence to attach an invoice to one of several plausible jobs.
- **Status:** Implemented; a near-tie test verifies the invoice stays on hold.

## D-017 — Separate sign-in from reviewer authorization

- **Decision:** Only active user IDs explicitly added to `public.reviewers` can read review history or record an action. The API, row-level security policies, and database trigger all check this access list.
- **Reason:** A valid Supabase session proves identity, but does not by itself grant authority to release or reject an invoice.
- **Status:** Implemented in code and migration; verified in the hosted demo with a reviewer action recorded with reviewer ID, server time, and note.

## D-018 — Keep the sample queue read-only and review actions restricted

- **Decision:** The supplied case-study queue can be read anonymously, but only active IDs in `public.reviewers` can append a review action. Reviews cannot be edited or deleted.
- **Reason:** The assignment distributes this finite sample pack and asks for an app that reviewers can open; the review action still needs explicit authorization and an audit trail. A production HOA system would need association-scoped read policies and a private document store.
- **Status:** Migration policies and database tests cover the case-study boundary.

## D-019 — Preserve association directory values in the normalized dataset

- **Decision:** Carry `streets` into the processed association rows, store it as nullable, and parse manager limits without converting zero to null.
- **Reason:** The seed run exposed that the ingestor dropped a source column required by the schema. The CSV supplies street values, but the normalized shape must still represent blanks as null. Zero and missing are different values.
- **Status:** Implemented and covered by normalization tests; the local seed now loads all six associations.

## D-020 — Allow the exact local Auth callback URLs

- **Decision:** Allow HTTP callback URLs for both `127.0.0.1` and `localhost` in local Supabase Auth.
- **Reason:** The sign-in form redirects to `/auth/callback`; the generated local config allowed only an HTTPS root URL. The local browser also changed between `127.0.0.1` and `localhost`, which split the cookie origin.
- **Status:** Configured and verified with a local Mailpit magic link using `localhost` consistently.

## D-021 — Require an explicit opt-in before seeding a hosted project

- **Decision:** The seed script accepts localhost Supabase URLs by default. It refuses other hosts unless `ALLOW_REMOTE_SEED=1` is set for that command.
- **Reason:** The case data loader replaces invoice line items and rule results for the supplied sample. A misconfigured secret URL should not silently write to an unintended hosted project.
- **Status:** Implemented and covered by URL validation tests; hosted seeding remains a deliberate operator action.
