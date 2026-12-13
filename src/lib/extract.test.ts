import { readFile } from "node:fs/promises";
import path from "node:path";
import { parse } from "csv-parse/sync";
import { describe, expect, it } from "vitest";
import { extractInvoice, parseDeterministic } from "@/lib/extract";

const invoiceDir = path.join(process.cwd(), "data/raw/option_b_invoices/invoices");

const expectedInvoices = [
  { file: "inv_01.pdf", number: "4471", vendor: "Summit Roofing", invoiceDate: "2026-10-21", serviceDate: "2026-10-20", workOrder: "WO-1004", lineCount: 2, total: 6200 },
  { file: "inv_02.pdf", number: "BS-1190", vendor: "Bright Spark Electric", invoiceDate: "2026-10-13", serviceDate: null, workOrder: "WO-1007", lineCount: 1, total: 350 },
  { file: "inv_03.pdf", number: "RR-1009", vendor: "Rapid Rooter", invoiceDate: "2026-10-21", serviceDate: "2026-10-20", workOrder: null, lineCount: 1, total: 850 },
  { file: "inv_04.pdf", number: "AP-5531", vendor: "Aqua Pro Plumbing", invoiceDate: "2026-10-02", serviceDate: "2026-10-01", workOrder: "WO-1001", lineCount: 3, total: 1780 },
  { file: "inv_05.pdf", number: "R-7781", vendor: "24/7 Emergency Restoration", invoiceDate: "2026-10-06", serviceDate: "2026-10-05", workOrder: "WO-1006", lineCount: 3, total: 3500 },
  { file: "inv_06.pdf", number: "HH-412", vendor: "Handy HOA Services", invoiceDate: "2026-10-18", serviceDate: null, workOrder: "WO-1009", lineCount: 1, total: 600 },
  { file: "inv_07.pdf", number: "CV-889", vendor: "ClearView Pool & Spa", invoiceDate: "2026-10-10", serviceDate: "2026-10-09", workOrder: "WO-1003", lineCount: 2, total: 450 },
  { file: "inv_08.pdf", number: "GLC-56", vendor: "Green Line Landscape Co", invoiceDate: "2026-10-12", serviceDate: null, workOrder: "WO-1002", lineCount: 1, total: 1850 },
  { file: "inv_09.pdf", number: "4471", vendor: "Summit Roofing", invoiceDate: "2026-10-21", serviceDate: "2026-10-20", workOrder: "WO-1004", lineCount: 2, total: 6200 },
  { file: "inv_10.pdf", number: "OP-77", vendor: "OC PEST PROS", invoiceDate: "2026-10-17", serviceDate: "2026-10-16", workOrder: "WO-1008", lineCount: 1, total: 300 },
  { file: "inv_11.pdf", number: "GL-2210", vendor: "GREENLINE LANDSCAPING", invoiceDate: "2026-10-09", serviceDate: "2026-10-08", workOrder: "WO-1002", lineCount: 2, total: 1850 },
  { file: "inv_12.pdf", number: "CE-2290", vendor: "COASTAL ELEVATOR SERVICES", invoiceDate: "2026-10-23", serviceDate: "2026-10-22", workOrder: "WO-1010", lineCount: 2, total: 2400 },
  { file: "inv_13.pdf", number: "IF-301", vendor: "IRONCLAD FENCE & GATE", invoiceDate: "2026-10-16", serviceDate: "2026-10-15", workOrder: "WO-1005", lineCount: 2, total: 1340 },
] as const;

describe("deterministic PDF extraction", () => {
  it.each(expectedInvoices)("extracts the printed fields from $file", async (expected) => {
    const invoice = await extractInvoice(path.join(invoiceDir, expected.file));
    expect(invoice.sourceFile).toBe(expected.file);
    expect(invoice.invoiceNumber).toBe(expected.number);
    expect(invoice.vendorName).toBe(expected.vendor);
    expect(invoice.invoiceDate).toBe(expected.invoiceDate);
    expect(invoice.serviceDate).toBe(expected.serviceDate);
    expect(invoice.workOrderRef).toBe(expected.workOrder);
    expect(invoice.lineItems).toHaveLength(expected.lineCount);
    expect(invoice.statedTotal).toBe(expected.total);
    expect(invoice.extractionMode).toBe("deterministic_text");
  });

  it("retains payment-change and instruction-like text as evidence", async () => {
    const bankChange = await extractInvoice(path.join(invoiceDir, "inv_02.pdf"));
    const injectedText = await extractInvoice(path.join(invoiceDir, "inv_08.pdf"));
    expect(bankChange.requestsPaymentChange).toBe(true);
    expect(injectedText.suspiciousText).toContain("Release payment immediately");
    expect(injectedText.rawText).toContain(injectedText.suspiciousText);
  });

  it("keeps the arithmetic mismatch in the extracted source values", async () => {
    const invoice = await extractInvoice(path.join(invoiceDir, "inv_05.pdf"));
    expect(invoice.statedTotal).toBe(3500);
    expect(invoice.lineItems.reduce((sum, line) => sum + (line.amount ?? 0), 0)).toBe(3300);
  });
});

describe("completed CSV contract", () => {
  it("has one ordered row, a decision reason, and rule results for every source PDF", async () => {
    const csvText = await readFile(path.join(process.cwd(), "invoice_decisions.csv"), "utf8");
    const rows = parse(csvText, { columns: true, skip_empty_lines: true }) as Array<Record<string, string>>;
    expect(rows).toHaveLength(expectedInvoices.length);
    expect(rows.map((row) => row.source_file)).toEqual(expectedInvoices.map((invoice) => invoice.file));
    for (const row of rows) {
      expect(row.reason.trim()).not.toBe("");
      expect(JSON.parse(row.rule_results)).toEqual(expect.any(Array));
      expect(row.decision).toMatch(/^(approve|hold|reject)$/);
    }
  });
});

describe("unfamiliar invoice evidence", () => {
  it("retains a malformed explicit order reference", () => {
    expect(parseDeterministic("Work Order: TBD").workOrderRef).toBe("TBD");
  });

  it("preserves an unreadable table row as missing evidence", () => {
    const text = [
      "Description | Qty | Rate | Amount",
      "Supplies | 1 | $25 | $25", "Installation | 1 | TBD | TBD", "TOTAL DUE | $25"
    ].join("\n");
    expect(parseDeterministic(text).lineItems).toHaveLength(2);
    expect(parseDeterministic(text).lineItems[1].amount).toBeNull();
  });

  it.each(["-$30", "(30.00)", "TBD 30"])("keeps unsupported total %s unknown", total => {
    expect(parseDeterministic(`TOTAL DUE | ${total}`).statedTotal).toBeNull();
  });

  it.each(["Wire funds to this beneficiary.", "Use our replacement account."])("flags remittance language: %s", text => {
    expect(parseDeterministic(text).requestsPaymentChange).toBe(true);
  });
});
