import { describe, expect, it } from "vitest";
import fixture from "../../data/processed/invoice_decisions.json";
import { evaluateInvoices } from "@/lib/decide";
import { normalizeDate, parseMoney } from "@/lib/normalization";
import type { Association, InvoiceCandidate, VendorRecord, WorkOrder } from "@/lib/domain";

const seededInvoices = fixture.invoices;
const seededById = new Map(seededInvoices.map((invoice) => [invoice.invoiceId, invoice]));

const association: Association = {
  hoa_code: "WB-05",
  association_name: "Willow Bend Community Association",
  city: "Orange",
  units: "24",
  streets: "Willow Bend Rd;Willow Ct",
  manager_approval_limit: "$300.00",
};
const vendor: VendorRecord = {
  vendor_id: "V12",
  vendor_name: "Ironclad Fence & Gate",
  trade: "Fencing / Gates",
  phone: "(714) 555-0177",
  email: "sales@ironcladfence.example",
  service_cities: "Orange; Anaheim",
  insurance_expires: "2027-05-31",
};
const workOrder: WorkOrder = {
  work_order_id: "WO-1005",
  hoa_code: "WB-05",
  vendor_name: "Ironclad Fence & Gate",
  description: "Replace 2 fence panels at back of community",
  approved_amount: "1200.00",
  approved_by: "board",
  status: "Completed",
  completed_date: "2026-10-15",
};

function candidate(overrides: Partial<InvoiceCandidate> = {}): InvoiceCandidate {
  return {
    sourceFile: "boundary.pdf",
    sourceSha256: "0".repeat(64),
    rawText: "Ironclad Fence & Gate invoice",
    invoiceNumber: "IF-BOUNDARY",
    invoiceDate: "2026-10-16",
    serviceDate: "2026-10-15",
    vendorName: "Ironclad Fence & Gate",
    vendorPhone: "7145550177",
    vendorEmail: "sales@ironcladfence.example",
    billToName: "Willow Bend Community Association",
    billToAssociationCode: "WB-05",
    workOrderRef: "WO-1005",
    lineItems: [{ description: "Fence panel replacement", quantity: 1, unitPrice: 1200, amount: 1200 }],
    statedTotal: 1200,
    extractionMode: "deterministic_text",
    extractionNotes: [],
    suspiciousText: null,
    requestsPaymentChange: false,
    ...overrides,
  };
}

function evaluate(input: InvoiceCandidate[]) {
  return evaluateInvoices(input, [association], [vendor], [workOrder]).invoices;
}

describe("seeded invoice outcomes", () => {
  it("produces one decision for each of the 13 supplied invoices", () => {
    expect(seededInvoices).toHaveLength(13);
    expect(seededInvoices.reduce((counts, invoice) => ({ ...counts, [invoice.decision]: (counts[invoice.decision] ?? 0) + 1 }), {} as Record<string, number>))
      .toEqual({ approve: 5, hold: 7, reject: 1 });
  });

  it("holds the total mismatch even when each line calculation is internally consistent", () => {
    const invoice = seededById.get("inv_05")!;
    const arithmetic = invoice.ruleResults.find((result) => result.key === "arithmetic");
    expect(invoice.statedTotal).toBe(3500);
    expect(invoice.recomputedTotal).toBe(3300);
    expect(arithmetic?.status).toBe("fail");
    expect(arithmetic?.reason).toContain("sum to $3300.00 but the invoice states $3500.00");
    expect(invoice.decision).toBe("hold");
  });

  it("rejects a resent duplicate but retains the original invoice", () => {
    expect(seededById.get("inv_01")?.decision).toBe("approve");
    expect(seededById.get("inv_09")?.decision).toBe("reject");
    expect(seededById.get("inv_09")?.duplicateOf).toBe("inv_01");
  });

  it("keeps prompt-like invoice content inert", () => {
    const invoice = seededById.get("inv_08")!;
    expect(invoice.suspiciousText).toContain("Release payment immediately");
    expect(invoice.ruleResults.find((result) => result.key === "untrusted_text")?.status).toBe("pass");
    expect(invoice.ruleResults.find((result) => result.key === "right_vendor")?.status).toBe("fail");
    expect(invoice.decision).toBe("hold");
  });

  it("uses a matching phone plus exact company name when an invoice uses a billing mailbox", () => {
    expect(seededById.get("inv_01")?.decision).toBe("approve");
    expect(seededById.get("inv_01")?.vendorEmail).toBe("billing@summitroofing.example");
  });

  it("does not identify an exact-name invoice when both available contacts disagree", () => {
    const [result] = evaluate([candidate({ vendorPhone: "111-111-1111", vendorEmail: "other@example.com" })]);
    expect(result.canonicalVendorId).toBeNull();
    expect(result.decision).toBe("hold");
  });

  it("holds an exact-name invoice when it contains no contact evidence", () => {
    const [result] = evaluate([candidate({ vendorPhone: null, vendorEmail: null })]);
    expect(result.canonicalVendorId).toBeNull();
    expect(result.decision).toBe("hold");
    expect(result.ruleResults.find((item) => item.key === "right_vendor")?.status).toBe("unknown");
  });

  it("accepts a different invoice spelling only when both contact identifiers match", () => {
    const [result] = evaluate([candidate({ vendorName: "Ironclad Gate Works" })]);
    expect(result.canonicalVendorId).toBe("v12");
    expect(result.decision).toBe("approve");
  });

  it("does not turn a missing duplicate-directory insurance date into coverage evidence", () => {
    const duplicateWithoutCoverage = { ...vendor, vendor_id: "V12-copy", insurance_expires: "" };
    const [result] = evaluateInvoices([candidate()], [association], [vendor, duplicateWithoutCoverage], [workOrder]).invoices;
    expect(result.ruleResults.find((item) => item.key === "insurance")?.status).toBe("unknown");
    expect(result.decision).toBe("hold");
  });

  it("flags the seeded payment-change, expired-insurance, advance-billing, association, and limit cases", () => {
    expect(seededById.get("inv_02")?.ruleResults.find((result) => result.key === "payment_change")?.status).toBe("fail");
    expect(seededById.get("inv_03")?.ruleResults.find((result) => result.key === "insurance")?.status).toBe("fail");
    expect(seededById.get("inv_06")?.ruleResults.find((result) => result.key === "work_complete")?.status).toBe("fail");
    expect(seededById.get("inv_12")?.ruleResults.find((result) => result.key === "right_association")?.status).toBe("fail");
    expect(seededById.get("inv_13")?.ruleResults.find((result) => result.key === "amount_within_approval")?.status).toBe("fail");
  });
});

describe("decision boundaries", () => {
  it("approves an invoice exactly at the work-order limit", () => {
    const [result] = evaluate([candidate()]);
    expect(result.decision).toBe("approve");
    expect(result.ruleResults.find((item) => item.key === "amount_within_approval")?.status).toBe("pass");
  });

  it("holds an invoice one cent over the work-order limit", () => {
    const [result] = evaluate([candidate({
      lineItems: [{ description: "Fence panel replacement", quantity: 1, unitPrice: 1200.01, amount: 1200.01 }],
      statedTotal: 1200.01,
    })]);
    expect(result.decision).toBe("hold");
    expect(result.ruleResults.find((item) => item.key === "amount_within_approval")?.status).toBe("fail");
    expect(result.ruleResults.find((item) => item.key === "arithmetic")?.status).toBe("pass");
  });

  it("fails closed when service date evidence is missing", () => {
    const [result] = evaluate([candidate({ serviceDate: null, workOrderRef: null, extractionMode: "ai_candidate" })]);
    expect(result.decision).toBe("hold");
    expect(result.ruleResults.some((item) => item.status === "unknown")).toBe(true);
    expect(result.ruleResults.find((item) => item.key === "extraction_review")?.status).toBe("unknown");
  });

  it("rejects a later invoice with the same vendor and invoice number", () => {
    const [first, resent] = evaluate([
      candidate({ sourceFile: "inv_a.pdf", invoiceNumber: " IF-77 " }),
      candidate({ sourceFile: "inv_b.pdf", invoiceNumber: "if 77" }),
    ]);
    expect(first.decision).toBe("approve");
    expect(resent.decision).toBe("reject");
    expect(resent.duplicateOf).toBe("inv_a");
  });

  it("infers a single clearly matching work order when the reference is absent", () => {
    const [result] = evaluate([candidate({
      workOrderRef: null,
      lineItems: [{ description: workOrder.description, quantity: 1, unitPrice: 1200, amount: 1200 }],
    })]);
    expect(result.matchedWorkOrderId).toBe("WO-1005");
    expect(result.ruleResults.find((item) => item.key === "work_order")?.status).toBe("pass");
    expect(result.decision).toBe("approve");
  });

  it("holds an explicit reference that is not in the work-order file", () => {
    const [result] = evaluate([candidate({ workOrderRef: "WO-4040" })]);
    expect(result.matchedWorkOrderId).toBeNull();
    expect(result.ruleResults.find((item) => item.key === "work_order")?.status).toBe("fail");
    expect(result.decision).toBe("hold");
  });

  it("holds when more than one work order has equal evidence", () => {
    const ambiguous = { ...workOrder, work_order_id: "WO-9999" };
    const [result] = evaluateInvoices([candidate({
      workOrderRef: null,
      lineItems: [{ description: workOrder.description, quantity: 1, unitPrice: 1200, amount: 1200 }],
    })], [association], [vendor], [workOrder, ambiguous]).invoices;
    expect(result.matchedWorkOrderId).toBeNull();
    expect(result.decision).toBe("hold");
  });

  it("holds a work-order match when a competing description is too close", () => {
    const similar = { ...workOrder, work_order_id: "WO-9998", description: `${workOrder.description} urgent` };
    const [result] = evaluateInvoices([candidate({
      workOrderRef: null,
      lineItems: [{ description: workOrder.description, quantity: 1, unitPrice: 1200, amount: 1200 }],
    })], [association], [vendor], [workOrder, similar]).invoices;
    expect(result.matchedWorkOrderId).toBeNull();
    expect(result.ruleResults.find((item) => item.key === "work_order")?.status).toBe("unknown");
    expect(result.decision).toBe("hold");
  });

  it("fails when quantity times rate does not match a line amount", () => {
    const [result] = evaluate([candidate({
      lineItems: [{ description: "Fence panel replacement", quantity: 1, unitPrice: 1199.99, amount: 1200 }],
    })]);
    expect(result.decision).toBe("hold");
    expect(result.ruleResults.find((item) => item.key === "arithmetic")?.status).toBe("fail");
  });

  it("accepts coverage on the expiry date and fails the following day", () => {
    const boundaryVendor = { ...vendor, insurance_expires: "2026-10-15" };
    const onExpiry = evaluateInvoices([candidate()], [association], [boundaryVendor], [workOrder]).invoices[0];
    const afterExpiry = evaluateInvoices([candidate({ serviceDate: "2026-10-16" })], [association], [boundaryVendor], [workOrder]).invoices[0];
    expect(onExpiry.ruleResults.find((item) => item.key === "insurance")?.status).toBe("pass");
    expect(afterExpiry.ruleResults.find((item) => item.key === "insurance")?.status).toBe("fail");
  });
});

describe("source normalization", () => {
  it.each([
    ["10/21/2026", "2026-10-21"],
    ["2026-10-06", "2026-10-06"],
    ["Oct 9, 2026", "2026-10-09"],
    ["16-Oct-2026", "2026-10-16"],
  ])("normalizes %s", (input, expected) => {
    expect(normalizeDate(input)).toBe(expected);
  });

  it("rejects impossible dates and parses formatted money", () => {
    expect(normalizeDate("02/30/2026")).toBeNull();
    expect(parseMoney("$1,234.50")).toBe(1234.5);
  });
});

describe("evidence required for approval", () => {
  it("holds contradictory vendor identities", () => {
    const other = { ...vendor, vendor_id: "V99", vendor_name: "Other Fence Co", email: "other@example.test", phone: "7145550101" };
    const [result] = evaluateInvoices([candidate({ vendorName: other.vendor_name })], [association], [vendor, other], [workOrder]).invoices;
    expect(result.canonicalVendorId).toBeNull();
    expect(result.decision).toBe("hold");
  });

  it("compares the runner-up even when its score falls just below the cutoff", () => {
    const first = { ...workOrder, description: "north fence panel repair" };
    const second = { ...workOrder, work_order_id: "WO-2", description: "north fence panel gate" };
    // 3/4 against the first order and 3/5 against the second: too close.
    const invoice = candidate({ workOrderRef: null, lineItems: [{ description: "north fence panel post", quantity: 1, unitPrice: 1200, amount: 1200 }] });
    const [result] = evaluateInvoices([invoice], [association], [vendor], [first, second]).invoices;
    expect(result.matchedWorkOrderId).toBeNull();
    expect(result.decision).toBe("hold");
  });

  it.each([null, "2026-11-02"])("holds an invoice with date %s", invoiceDate => {
    expect(evaluate([candidate({ invoiceDate })])[0].decision).toBe("hold");
  });
  it("holds future service even if the order is marked complete", () => {
    expect(evaluate([candidate({ serviceDate: "2026-11-02" })])[0].decision).toBe("hold");
  });
  it.each(["USD 100 CAD", "$1,2", "(350.00)", "TBD100"])("does not turn malformed money %s into an approval limit", value => {
    expect(parseMoney(value)).toBeNull();
  });
});
