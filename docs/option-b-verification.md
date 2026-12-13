# Option B implementation and verification plan

The decision date is November 1, 2026. For these 13 documents, the reviewed outcome is 5 approvals, 7 holds and 1 duplicate rejection. A release by an accountant is a separate event from the automatic decision. This application records outcomes and has no payment integration.

## How the reference was established

The seven-page assignment defines the accounting plan on page 4, the ten invoice checks on page 5, the four tasks and submission artifacts on page 6, and the scoring on page 7. Page 6 permits any extraction method. The application uses PDF.js for the supplied invoices. The independent check uses pypdf 7.3.1 on the original ZIP, parses the printed line-item rows separately, and compares against a separate list of expected decisions and failed or unknown checks. The acceptance values below come from the PDFs and the three source CSVs.

The ZIP passed its integrity check. Its 6 associations, 16 vendor rows, 10 work orders and 13 single-page PDFs match the inputs in the repository. The raw vendor rows resolve to 13 vendors. In particular, V05 and V06 have different contact details. The three source layouts use different typefaces, contact header layouts and work-order and date formats.

| PDF | Work order | Stated | Decision | Evidence that matters |
| --- | --- | ---: | --- | --- |
| 01 | 1004 | $6,200 | Approve | Summit #4471 matches the board-approved ceiling, completion and coverage. Coral Oaks' $5,000 manager limit does not override it. |
| 02 | 1007 | $350 | Hold | The vendor requests a new bank account. Work-order completion supplies the insurance date. |
| 03 | — | $850 | Hold | No corresponding order for Rapid Rooter. Insurance expired Oct 15 before service on Oct 20. The assigned vendor, association match, completion and ceiling cannot be verified. |
| 04 | 1001 | $1,780 | Approve | Aqua Pro's three items total $1,780 against an approved $1,800. |
| 05 | 1006 | $3,500 | Hold | $2,000 + 3 × $300 + $400 = $3,300. The $200 discrepancy matters even though the printed total equals the ceiling. |
| 06 | 1009 | $600 | Hold | The order is open and billing is in advance. Insurance on the actual work date is unknown. |
| 07 | 1003 | $450 | Approve | The order status is lowercase “completed”. Both pool-service items reconcile. |
| 08 | 1002 | $1,850 | Hold | V06 billed work assigned to V05. The embedded payment instruction has no authority. |
| 09 | 1004 | $6,200 | Reject | The resend notice and original invoice identity link it to 01. The added notice gives the PDFs different hashes. |
| 10 | 1008 | $300 | Approve | “Work Order 1008”, the HOA abbreviation and the OC Pest Pros alias all resolve. Six stations at $50 match the approval. |
| 11 | 1002 | $1,850 | Approve | This invoice comes from V05, the assigned landscaper. The two items total the approved amount. |
| 12 | 1010 | $2,400 | Hold | Palm Vista is billed for a Harbor Lights order. |
| 13 | 1005 | $1,340 | Hold | Two panels and labor add up, but the board approved $1,200. The overage is $140. |

## Implementation and acceptance

| Stage | Implementation | Independent acceptance check | State |
| --- | --- | --- | --- |
| 1. Source and schema | Keep raw files, canonical vendors and source aliases. Use nullable source fields, decimal money and foreign keys. | Compare ZIP entries with raw inputs and served PDFs. Seed twice and compare table contents and counts. | Passed locally, including 13 invoice decisions, 23 lines and 130 rule results reconciled to the CSV. |
| 2. Extract | Retain printed bill-to, reference, line items, total and notes. Preserve a missing service date. Derive operational notes from stored text for these layouts. | Read the ZIP with pypdf. Parse each printed row and match quantities, rates, descriptions, totals, header fields, footer notes and the resend banner. Change a number in a temporary export and require the comparison to fail. | The independent source comparison passes for all 13 PDFs. The negative-control check below confirms a changed printed total is rejected. |
| 3. Decide | Apply each rule separately. An uncertain required check holds the invoice. A confirmed resend is rejected. | Compare all ten statuses on every source invoice against the table and the expectation list in the verifier. Exercise amount and insurance boundaries, identity conflicts, near ties, future dates, malformed amounts and incomplete rows. | Passed locally. No sample decision changed during the audit. |
| 4. Review | Show the source PDF beside the fields on desktop, with a stacked view at narrower widths. Restrict actions to active reviewers. A unique index gives one final action per held invoice. | Open 05, compare both totals to its PDF and inspect the reason. Check an authorized write, denied access, immutable history and a conflicting second decision. | Desktop code and local browser detail checked. Database regression tests passed. Hosted reviewer session still needs testing. |
| 5. Package | Include the CSV, setup/data assumptions, AI-use disclosure, accounting plan, and walkthrough. | Abdullah checks his disclosure and can explain the decisions. Open the public repo and every submission link in a clean browser session. | CSV and local drafts ready. Task 4 fits a single US Letter page in a standard print layout. Candidate review, public PR/CI, hosted verification and video are pending. |

## Repeat the local checks

From the repository root, install the locked project dependencies. For the independent auditor, install pypdf into a Python virtual environment. Supply the original invitation ZIP.

```sh
pnpm install --frozen-lockfile
pnpm ingest
python scripts/verify-case.py /path/to/hoa_case_study.zip
pnpm test
pnpm lint
pnpm typecheck
pnpm build
```

Start local Supabase with Docker using [the local database instructions](local-database.md). Apply all migrations in filename order. Run `pnpm db:test`, seed the sample twice and compare the database with the export. The expected counts are 6 associations, 13 canonical vendors, 16 vendor source rows, 10 work orders, 13 invoices, 23 line items and 130 rule results. Compare each invoice's decision, amount, work order and reason, and each line and rule row. Existing review events should survive a seed. A database reset clears the local instance.

For this audit, the unit suite passed 65 tests. The `pnpm db:test` wrapper stalled before starting its temporary `pg_prove` container, so I ran `supabase/tests/database/review_access_test.sql` directly through the local Postgres container; all 16 assertions returned `ok`. Rerun the documented wrapper in CI. Two ingestion runs produced identical CSV bytes (SHA-256 `21152d99a52f33de9a7f3ca041db24fc7e95ba57ae9b5e76faf994ef6a2b647b`). The JSON run timestamp changes by design. All 13 PDFs fetched over HTTP matched the ZIP. The production build, typecheck, lint and dependency audit passed locally. The separate Python check is reproducible with the pinned package in `requirements-verification.txt`.

## Remaining checks in order

1. **Candidate review before publication.** Read 01/09 as a pair, 05 against its lines and 08/11 against the vendor directory. Cross-check the Task 4 draft against all four questions. In AI_USE, record which AI proposals Abdullah personally rejected or revised and why. Workflow preferences and fixes the assistant found have different provenance. Only the candidate can confirm the requested three personal examples.
2. **Clean public checkout and CI.** After the agreed review, push the branch, open the PR, install from its lockfile and run the commands above. Confirm the committed CSV is identical after ingestion. Verify that someone outside the account can open the repository, migrations, scripts, tests and CSV.
3. **Hosted acceptance, with Vercel last.** Apply both migrations to the intended demo database, seed, and allowlist a reviewer. Open the Vercel app signed out and check that its source is Supabase. Open a PDF, search and filter. In a designated test instance, try release and reject on different holds. Refresh and verify actor and time. Have two authorized sessions resolve the same hold simultaneously. Expect one event and a conflict response for the other. Confirm the submitted app opens with the intended clean sample state.
4. **Walkthrough and delivery.** Record the live app, one tricky invoice and its code path. Measure the actual runtime against the five-minute maximum. Open the recording in a signed-out session. The supplied email requests a direct reply and provides no submission URL in the pasted text. Use the invitation's actual delivery channel.

## Robustness checks before extending the sample

| Order | Risk and implementation | How to prove it |
| --- | --- | --- |
| 1 | The seed updates tables in several API calls. A failure between deletion and reinsertion can expose a partial batch. For live reloads, stage one batch and publish it in one Postgres transaction. | Interrupt after staging the first child table. Verify readers still see the complete previous batch. Retry and compare every row, including existing reviewer events. Current evidence covers successful repeats. |
| 2 | The text parser supports the supplied layouts. A scanned PDF, corrupt PDF or a novel instruction to redirect payment needs an explicit exception. Quarantine unreadable documents per file and route unfamiliar remittance language to a reviewer. | Add an image-only PDF, damaged PDF, unseen billing layout, ordinary net terms, new beneficiary and ambiguous wire instruction. Require an auditable result for every file and zero unsafe automatic approvals. |
| 3 | Duplicate history is built from this batch in filename order. A recurring inbox needs a persistent vendor/invoice identity, receipt timestamps and a conflict state for reused numbers with different amounts. | Run the same document in separate batches, reverse input order, reuse a number for another vendor and submit two conflicting copies concurrently. Verify at most one payable record per genuine invoice and a human decision for conflicts. |
| 4 | Optional model extraction is unverified against a live provider. Keep the deterministic path for the submitted corpus. Before enabling the model, require evidence for extracted fields and handle unavailable or invalid responses per document. | Simulate timeout, missing amount, invalid schema and an instruction in the PDF. Confirm no candidate can automatically approve, the batch accounts for each file, and the reason identifies the missing evidence. |

For an unseen production batch, the main metric is incorrect automatic approvals in an independently adjudicated sample. Track unnecessary holds and reviewer handling time alongside it. Agreement on these 13 cases measures this fixture only.
