import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { loadEnvConfig } from "@next/env";
import { parse } from "csv-parse/sync";
import { stringify } from "csv-stringify/sync";
import { CASE_DATE, evaluateInvoices } from "@/lib/decide";
import { normalizeAssociation } from "@/lib/association";
import { printedNotes } from "@/lib/invoice-notes";
import { extractInvoice } from "@/lib/extract";
import type { Association, Dataset, VendorRecord, WorkOrder } from "@/lib/domain";

loadEnvConfig(process.cwd());

const root = process.cwd();
const raw = path.join(root, "data/raw");
const processed = path.join(root, "data/processed");

async function readCsv<T>(filePath: string): Promise<T[]> {
  const contents = await readFile(filePath, "utf8");
  return parse(contents, { columns: true, skip_empty_lines: true, trim: true, bom: true }) as T[];
}

function cents(value: number | null): string {
  return value === null ? "" : value.toFixed(2);
}

async function main() {
  const invoiceDirectory = path.join(raw, "option_b_invoices/invoices");
  const invoiceFiles = (await readdir(invoiceDirectory))
    .filter((name) => name.toLowerCase().endsWith(".pdf"))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  if (invoiceFiles.length !== 13) throw new Error(`Expected 13 invoice PDFs; found ${invoiceFiles.length}.`);

  const [associations, vendors, workOrders] = await Promise.all([
    readCsv<Association>(path.join(raw, "shared/associations.csv")),
    readCsv<VendorRecord>(path.join(raw, "shared/vendors.csv")),
    readCsv<WorkOrder>(path.join(raw, "option_b_invoices/work_orders.csv")),
  ]);
  const candidates = [];
  for (const filename of invoiceFiles) {
    candidates.push(await extractInvoice(path.join(invoiceDirectory, filename)));
  }
  const { invoices, vendors: canonicalVendors } = evaluateInvoices(candidates, associations, vendors, workOrders);
  const associationRecords = associations.map(normalizeAssociation);
  const dataset: Dataset = {
    generatedAt: new Date().toISOString(),
    asOfDate: CASE_DATE,
    associations: associationRecords,
    vendors: canonicalVendors,
    workOrders,
    invoices,
  };
  await mkdir(processed, { recursive: true });
  await writeFile(path.join(processed, "invoice_decisions.json"), `${JSON.stringify(dataset, null, 2)}\n`);

  const rows = invoices.map((invoice) => ({
    source_file: invoice.sourceFile,
    invoice_number: invoice.invoiceNumber ?? "",
    invoice_date: invoice.invoiceDate ?? "",
    service_date: invoice.serviceDate ?? "",
    vendor: invoice.vendorName ?? "",
    vendor_id: invoice.canonicalVendorId ?? "",
    bill_to_association: invoice.billToAssociationCode ?? "",
    work_order: invoice.matchedWorkOrderId ?? "",
    bill_to_name: invoice.billToName ?? "",
    work_order_reference: invoice.workOrderRef ?? "",
    invoice_notes: printedNotes(invoice.rawText) ?? "",
    line_items: JSON.stringify(invoice.lineItems),
    stated_total: cents(invoice.statedTotal),
    recomputed_total: cents(invoice.recomputedTotal),
    approved_amount: cents(invoice.approvedAmount),
    decision: invoice.decision,
    duplicate_of: invoice.duplicateOf ?? "",
    failed_or_unknown_rules: invoice.ruleResults
      .filter((result) => result.status !== "pass")
      .map((result) => `${result.label} [${result.status}]`)
      .join("; "),
    reason: invoice.decisionReason,
    rule_results: JSON.stringify(invoice.ruleResults),
    extraction_mode: invoice.extractionMode,
  }));
  const csv = stringify(rows, { header: true, record_delimiter: "\n" });
  await writeFile(path.join(root, "invoice_decisions.csv"), csv);
  console.log(`Processed ${invoices.length} invoices as of ${dataset.asOfDate}.`);
  console.log(`Decisions: ${JSON.stringify(invoices.reduce((counts, invoice) => ({ ...counts, [invoice.decision]: (counts[invoice.decision] ?? 0) + 1 }), {} as Record<string, number>))}`);
  console.log("Wrote data/processed/invoice_decisions.json and invoice_decisions.csv.");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
