# Architecture

## Shape

- **Web:** Next.js App Router with TypeScript, deployed on Vercel.
- **Database:** Supabase Postgres. The SQL migration is the schema source of truth.
- **Ingestion:** `pnpm ingest` reads the original CSV/PDF files, hashes each PDF, extracts candidate fields, applies the deterministic rules, and writes a JSON snapshot and reviewer CSV. It does not modify `data/raw`.
- **Optional AI extraction:** `pnpm ingest:ai` uses AI SDK structured output through AI Gateway when both `AI_GATEWAY_API_KEY` and `AI_MODEL` are configured. It extracts fields only. An AI extraction is marked as a candidate and held for human verification.
- **Decision engine:** pure TypeScript applies each business rule independently. Extraction never sets an approval decision.
- **Review:** the public queue is read-only. A signed-in reviewer can release or reject a held invoice; the app writes a new append-only audit event and never calls a payment provider.
- **Files:** input PDFs remain under `data/raw`. Copies under `public/invoices` let reviewers view the supplied source PDF beside the extracted fields.

## Data flow

```text
original CSVs + invoice PDFs
            |
            v
text extraction -> normalized fields -> per-field validation
                                         |
                           +-------------+-------------+
                           |                           |
                    deterministic parser       optional AI candidate
                           |                    (human review required)
                           +-------------+-------------+
                                         |
                              deterministic rule engine
                                         |
                  +----------------------+-------------------+
                  |                      |                   |
               approve                  hold         reject duplicate
                  +----------------------+-------------------+
                                         |
                              Supabase + output CSV
                                         |
                             Vercel review queue
```

Missing values stay missing. A required check that cannot be established is `unknown` and prevents automatic approval. When an invoice omits its service date, the insurance check may use the matched work order completion date as evidence; the extracted invoice service date remains null. A reviewer action changes the human review state only; it does not send or queue money.

## Database model

- `associations`: one row per HOA code.
- `vendors`: canonical vendor rows.
- `vendor_source_records`: all original vendor rows, including duplicate directory entries and their source values.
- `work_orders`: assigned canonical vendor, association, approved amount, approval authority, status, and completion date.
- `invoices`: one row per source PDF, including hash, extracted values, deterministic outcome, rule summary, and original extracted text.
- `invoice_line_items`: quantity, rate, and stated amount for each parsed line.
- `invoice_rule_results`: one row per invoice and rule, with `pass`, `fail`, or `unknown` and a short reason.
- `reviewers`: explicit allowlist of active Supabase user IDs authorized to see review history and act on held invoices.
- `review_actions`: append-only reviewer action with authenticated user ID, timestamp, and optional note.

Database constraints prevent negative monetary values, invalid statuses, and orphan references. Duplicate invoices remain separate source rows and point to the first matching invoice. Review actions are limited to held invoices, bound to `auth.uid()`, require an active row in `reviewers`, and cannot be updated or deleted.

## Security and operating boundaries

- No payment API or payment credentials are used.
- The supplied case data is the public demo dataset; all app users can read it. Reviewer history and mutations require an authenticated Supabase user whose ID is active in `public.reviewers`.
- The review route checks the verified Supabase claim and allowlist, confirms the invoice is held, and relies on RLS plus a database trigger for the write.
- Use a Supabase publishable key in the browser. The secret key is for the local ingestion command only and must never enter source control or a browser bundle.
- Invoice text is untrusted evidence. It cannot alter prompts, vendor identity, rule definitions, or approval status.
- Ingestion is an explicit CLI run for this finite case study. There is no recurring upstream source that would justify a scheduler.

## Build sequence

1. Confirm the rules and inspect the source data.
2. Create the schema, parser, loader, and deterministic decision function.
3. Verify rule boundaries and seeded edge cases; produce the output CSV.
4. Build the review interface over the stored decisions and source PDFs.
5. Configure Supabase and Vercel, deploy a reviewer-ready build, and complete the final communication artifacts after candidate review.
