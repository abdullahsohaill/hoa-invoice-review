# HOA invoice review

A small payables review application for Option B of the HOA Simplified AI Engineer case study. It processes the supplied 13 vendor invoices against the association directory, vendor records, and work orders. The app records review outcomes; it never sends a payment.

The decision snapshot is dated **November 1, 2026**. It contains **5 approvals, 7 holds, and 1 duplicate rejection**. The required [output CSV](invoice_decisions.csv) is the deterministic pre-review result, with one row per invoice. An approval means the invoice passed every coded case-study check; it is not a payment instruction. The hosted demo also has one clearly labeled audit verification event; it is not included in the CSV.

The [one-page engineering plan](ENGINEERING_PLAN.md), [AI use disclosure](AI_USE.md), and [source verification plan](docs/option-b-verification.md) are included in the repository.

## Live demo

[Open the production app](https://hoa-invoice-review-one.vercel.app). The invoice queue is available without signing in and reads the 13 case-study invoices from hosted Supabase. Review history and release/reject actions are limited to accounts explicitly enabled in `public.reviewers`.

The demo uses Supabase email magic links. Supabase's default mail service only delivers to project organization members; another reviewer needs a configured SMTP provider before their sign-in link can be sent. The Vercel deployment contains only the public Supabase URL and publishable key. The Supabase secret key is not used by the browser app or stored in Vercel.

## Requirements

- Node.js 24 (checked with 24.1.0)
- pnpm 11.25.0
- Docker Desktop only for local Supabase

## Run the read-only app

From the repository root:

```sh
pnpm install --frozen-lockfile
pnpm ingest
pnpm dev
```

Open http://localhost:3000. Without Supabase environment values, the queue uses the checked-in JSON snapshot and is read-only. The original PDFs are available beside the invoice details.

`pnpm ingest` reads the source files under `data/raw/`, applies deterministic extraction and rules, then rewrites `data/processed/invoice_decisions.json` and the root-level `invoice_decisions.csv`. It does not change the source files. The CSV has one row per PDF and includes every rule result and a reason for each hold or rejection.

## Checks

```sh
pnpm test
pnpm lint
pnpm typecheck
pnpm build
pnpm audit
```

For the local Postgres and pgTAP checks:

```sh
pnpm db:start
pnpm db:reset
pnpm db:test
```

To compare the output with the original invitation ZIP using an independent PDF reader:

```sh
python3 -m venv .venv-audit
source .venv-audit/bin/activate
python -m pip install -r scripts/requirements-verification.txt
python scripts/verify-case.py /path/to/hoa_case_study.zip
```

The independent verifier checks the archived source files against the raw inputs and served PDFs, then compares printed invoice fields, all 23 line items, the 130 rule results, decision reasons and output totals. It does not use the application's PDF.js extraction code.

These commands use only the local database. `pnpm db:reset` recreates it and clears local data, including review actions.

## Local reviewer flow

The Postgres-only commands above do not start Auth or the Supabase API. For local sign-in and seeding, start the rest of the local stack:

```sh
pnpm exec supabase start --exclude studio,imgproxy,realtime,storage-api,edge-runtime,logflare,vector,supavisor,postgres-meta
cp .env.example .env.local
```

Copy the local API URL, publishable key, and secret key from `pnpm exec supabase status -o env` into the matching fields in the ignored `.env.local`. Do not commit or share the secret key. Then run:

```sh
pnpm db:reset
pnpm db:seed
pnpm dev
```

Local email links appear in Mailpit at http://localhost:54324. Use one host name consistently in the browser so the Auth callback and cookies share the same origin. To allow a reviewer, sign in locally, copy that user's UUID from `auth.users`, then add it to the local `public.reviewers` table. The migration, RLS policies, API route, and trigger all check reviewer access. Actions are append-only and only apply to held invoices.

`pnpm db:seed` refuses non-local URLs by default. For an intentional hosted setup, verify the target and then run `ALLOW_REMOTE_SEED=1 pnpm db:seed`; this loads the supplied sample rows and replaces their line items and rule results while leaving review actions alone. Do not set that opt-in for production data.

Stop local services with `pnpm exec supabase stop`.

## Optional AI extraction

The supplied PDFs contain extractable text, so the included CSV was generated with the deterministic parser. To try structured extraction through the Vercel AI Gateway, set `AI_GATEWAY_API_KEY` and `AI_MODEL`, then run:

```sh
pnpm ingest:ai
```

AI output is candidate data only. It cannot approve an invoice; AI-extracted records are held for human verification. The AI path was not used to produce the submitted CSV.

## Rules and data notes

- Missing invoice fields remain null. If the invoice omits its service date, the matched work order's completion date may be used for the insurance check only.
- The work order's approved amount is the payment ceiling. A board-approved amount may exceed the manager approval limit.
- Directory vendor rows merge only when normalized phone and email both match. Invoice identity needs an exact normalized company name plus one matching contact, or an exact phone-and-email pair when the name varies. Similar names alone are insufficient.
- An inferred work order requires a description score of at least 0.65 and a lead of at least 0.20 over the next candidate. Ambiguous matches stay on hold.
- A repeated invoice number for the same canonical vendor is rejected as a duplicate while the original remains visible.
- Payment-change requests or instruction-like invoice text cannot change the rules; payment-change requests require human review.
- A missing manager limit remains null, and a zero limit stays zero.

The source inventory and observed data problems are in [docs/data-audit.md](docs/data-audit.md). Assumptions and their reasons are in [docs/decision-log.md](docs/decision-log.md); the schema and access boundaries are in [docs/architecture.md](docs/architecture.md).

## Source cross-check

The [Option B verification plan](docs/option-b-verification.md) lists the source evidence and expected outcome for every invoice. The CSV retains the printed invoice notes, bill-to name and normalized work-order reference. The separate Python verifier reads the invitation ZIP with pypdf and compares all 23 line items and 130 rule outcomes.

The report uses November 1 as its cutoff. Future work or a missing or future invoice date requires review. If contacts and a known company name point to different vendors, identity remains unknown. On the supplied response spanning two dates, the final day is used for the insurance expiry check. A human release or rejection resolves the hold once.

## Hosted setup

The production app is deployed at [hoa-invoice-review-one.vercel.app](https://hoa-invoice-review-one.vercel.app). Both Supabase migrations are applied, and the sample load contains 6 associations, 13 canonical vendors, 10 work orders, 13 invoices, 23 line items, and 130 rule results. The public page has been checked against the hosted data. Review actions remain gated by the active reviewer allowlist and are recorded in an append-only audit table.

One reviewer rejection has been recorded in the hosted demo to verify the action and audit path. Its review note labels it as an audit check; no payment was sent. The case-study queue is a public demo dataset. A production HOA deployment would need association-scoped access policies, private document storage, and a configured email provider for reviewer sign-in.

