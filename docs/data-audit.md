# Source data audit

## Inventory

- `data/raw/shared/associations.csv`: 6 associations
- `data/raw/shared/vendors.csv`: 16 vendor rows
- `data/raw/option_b_invoices/work_orders.csv`: 10 work orders
- `data/raw/option_b_invoices/invoices/`: 13 one-page PDFs

The PDFs contain extractable text. The initial implementation can parse the supplied files without OCR; unfamiliar or unreadable layouts should become review cases rather than guessed data.

## Known quality issues

- Dates use ISO, US numeric, and month-name forms; work-order status casing varies.
- Money uses dollar signs, commas, decimals, and plain numbers.
- Association names and city names vary in capitalization and abbreviation.
- Vendor rows V01/V02, V04/V14, and V10/V11 share strong contact identifiers but have formatting or coverage differences. Preserve raw rows and record the canonicalization.
- Greenline Landscaping and Green Line Landscape Co have similar names but different contact details; treat them as different vendors.
- The Summit Roofing invoice uses a billing mailbox that differs from the directory mailbox. Its company name and phone match the directory row, so the exact company plus one matching contact identifier is sufficient for identity in this sample.
- Some invoices omit the service date while the matched work order has a completion date. The invoice field remains missing; the work-order completion date can be used only as evidence for the insurance check.
- Vendor V03 insurance expires 2026-10-15; invoice inv_03 says service occurred 2026-10-20 and has no work-order reference.
- Invoice inv_01 and inv_09 share Summit Roofing invoice number 4471; inv_09 is marked resent.
- Invoice inv_02 asks to change bank details; this is a mandatory human hold.
- Invoice inv_05 line amounts sum to $3,300 while its stated total is $3,500.
- Invoice inv_06 says it is billed in advance while work order WO-1009 is open.
- Invoice inv_08 references WO-1002 but names Green Line Landscape Co rather than the assigned Greenline Landscaping. Its embedded instruction to release payment is untrusted invoice content.
- Invoice inv_12 bills Palm Vista Villas while WO-1010 belongs to Harbor Lights.
- Invoice inv_13 totals $1,340 against WO-1005's $1,200 approved amount.

## Handling

Do not edit these raw files. Keep normalization, alias decisions, and derived values in the loader, database, or generated output so the process can be rerun and audited.
