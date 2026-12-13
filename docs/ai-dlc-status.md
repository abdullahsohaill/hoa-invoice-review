# Working plan

This project adapts the public AWS AI-DLC phase model—Inception, Construction, and Operations—to a small case study. It is not an AWS deployment, does not use Amazon Q, and is not an official AWS workflow. The reference is the [AWS AI-DLC overview](https://aws.amazon.com/blogs/devops/ai-driven-development-life-cycle/).

The working rule is simple: Codex can draft plans and implementation; Abdullah decides scope, validates business rules, and controls publication. Decisions stay in `decision-log.md`; completed work is checked before its issue is closed. Commits use their actual creation time and record a meaningful completed unit.

## Inception — complete

| Output | Record |
| --- | --- |
| Option and output contract | `requirements.md`; issue #1 |
| Source inventory and data problems | `data-audit.md` |
| Business decisions and assumptions | `decision-log.md` |
| Architecture and release boundary | `architecture.md` |

The scope is Option B: review the 13 supplied vendor invoices as of November 1, 2026. Unknown evidence stays on hold, duplicates are rejected, and the app cannot send payments.

## Construction — active

| Work unit | State | Board item |
| --- | --- | --- |
| Parse and normalize the supplied data; produce the CSV and rule tests | Local implementation complete; 65 unit tests pass | #2–#5 |
| Build the queue and protect reviewer actions with an allowlist | Complete locally; filter/search, Mailpit sign-in, release/reject, audit details, and outsider denial verified | #6 (Done) |
| Test extraction directly against all 13 original PDFs | Complete; no model or network call, including source-field and CSV contract checks | #8 (Done) |
| Apply and replay the migration; run the seed twice; verify RLS and append-only history | Complete locally; 16 pgTAP tests pass; the seed refuses hosted URLs without explicit opt-in; 13 invoices, 23 lines, and 130 rule results stay stable across two seed runs | #2, #9 (Done) |
| Finish the package notes and candidate AI-use disclosure | README, one-page plan, and walkthrough script will be published with the implementation; AI_USE stays local until Abdullah shortens and reviews it | #7 |

Construction is complete only when the output CSV matches the reviewed decisions and the final notes reflect the shipped behavior.

## Operations — not started

Publish the verified implementation, migrations, ingestion script, tests, CSV, README, plan, and walkthrough script. Keep AI_USE out of this push until Abdullah shortens and reviews it, then add it in a follow-up change. Run CI on the public branch. Complete Vercel setup and live verification as the final platform step, with Abdullah guiding Vercel access. Record the video against the deployed app and update the handoff notes with its real URL.

See the [source audit and verification plan](option-b-verification.md) for the per-invoice results and remaining release checks.
