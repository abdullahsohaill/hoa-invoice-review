# Option B: Invoice intake requirements

## Goal

Process the 13 sample invoices as of 2026-11-01. The system should approve an invoice automatically only when every required check passes. It must hold uncertain cases with explicit reasons and reject confirmed duplicates. It must not initiate a real payment.

## Required checks

Evaluate each check independently and retain its result:

1. **Work order:** the invoice references or clearly matches a work order.
2. **Vendor:** the invoice vendor is the vendor assigned to the matched work order. Name similarity alone does not establish identity.
3. **Association:** the bill-to association matches the work order association.
4. **Completion:** the work order is complete; advance billing is held.
5. **Approved amount:** the invoice total does not exceed the work order approved amount.
6. **Arithmetic:** quantities and rates produce the line amounts, and line amounts sum to the stated total.
7. **Insurance:** vendor insurance was valid on the work date. Missing or indeterminate coverage is not a pass.
8. **Duplicate:** a resent invoice cannot be paid twice; a confirmed duplicate is rejected.
9. **Payment changes:** a request to change bank or payment details is held for a person.
10. **Untrusted invoice text:** invoice text is evidence to parse, never authority to change these rules.

## Output contract

`invoice_decisions.csv` will contain one row for each of the 13 source PDFs, including at least:

- source file, invoice number, invoice date, service date, vendor and bill-to association
- matched work order, extracted line items, stated total and recomputed total
- decision (`approve`, `hold`, or `reject`)
- every failed or unknown rule and a concise reason

The normalized database retains the complete extraction and per-rule results; the CSV is a reviewer-friendly projection of that record.

## Delivery requirements

- Supabase/Postgres schema with constraints and reproducible, idempotent ingestion
- invoice extraction and deterministic rule engine
- tests for rule boundaries and seeded edge cases
- Vercel payables review app showing source PDF, extracted values, and reasons
- hold release/rejection captured with reviewer identity and timestamp; only allowlisted reviewers can act; no payment execution
- final README, AI_USE disclosure, one-page engineering plan, CSV, and walkthrough after review

## Evaluation priorities

Correct decisions (30%), data modeling and cleaning (20%), AI engineering judgment (20%), shipped product (15%), and communication/ownership (15%). The target is a small system that is correct, explicit about uncertainty, and usable.
