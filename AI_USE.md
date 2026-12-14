# AI use

I instructed Codex to use AWS AI-DLC as the project workflow: work in stages, track work with issues and a kanban board, and bring decisions to me. I kept final decision-making and approval. Codex helped with implementation, tests, and documentation. No hosted LLM processed the 13 invoices; the CSV came from deterministic local PDF parsing. Optional AI extraction was not run on this dataset.

## Where I stepped in

- **Source verification:** I rejected an earlier “passed” note and required a fresh comparison with the original ZIP. It exposed a PDF text-layout assumption; the checker now parses line items and totals separately and checks 13 PDFs, 23 lines, 130 rule results, and decisions.
- **Data quality:** I asked for source-to-schema checks. They caught streets being dropped and a `$0` manager limit being treated as missing; both distinctions are now preserved.
- **Reviewer access:** I asked for explicit access checks. Tests showed sign-in alone was too broad; the API, RLS policies, and database trigger now require an active allowlisted reviewer.
- **Hosted review setup:** I started without a Supabase project, then set up hosted Supabase and added my account as an active reviewer. The public queue now reads the hosted sample; release and reject actions require an allowlisted reviewer and create an audit record. The demo records a decision but does not initiate payment.
