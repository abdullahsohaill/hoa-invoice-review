import Decimal from "decimal.js";
import type { Association, Dataset, Decision, DecisionRecord, InvoiceCandidate, RuleResult, VendorRecord, WorkOrder } from "@/lib/domain";
import { normalizeDate, parseMoney } from "@/lib/normalization";

export const CASE_DATE = "2026-11-01";

export type AssociationRow = Association;

const CHECKS = [
  ["work_order", "Work order"],
  ["right_vendor", "Right vendor"],
  ["right_association", "Right association"],
  ["work_complete", "Work complete"],
  ["amount_within_approval", "Amount within approval"],
  ["arithmetic", "Arithmetic"],
  ["insurance", "Insured vendor"],
  ["duplicate", "Not a duplicate"],
  ["payment_change", "No payment changes"],
  ["untrusted_text", "Invoice text is data"],
] as const;

function norm(value: string | null | undefined): string {
  return (value ?? "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}

function normalizePhone(value: string | null | undefined): string {
  return (value ?? "").replace(/\D/g, "").slice(-10);
}

function vendorCanonicalKey(row: VendorRecord): string {
  const phone = normalizePhone(row.phone);
  const email = row.email.toLowerCase().trim();
  if (phone && email) return `contact:${phone}:${email}`;
  return `row:${row.vendor_id}`;
}

function canonicalVendors(rows: VendorRecord[]) {
  const byKey = new Map<string, { id: string; name: string; rows: VendorRecord[] }>();
  for (const row of rows) {
    const key = vendorCanonicalKey(row);
    if (!byKey.has(key)) {
      byKey.set(key, { id: row.vendor_id.toLowerCase(), name: row.vendor_name, rows: [] });
    }
    byKey.get(key)!.rows.push(row);
  }
  const byId = new Map<string, { id: string; name: string; rows: VendorRecord[]; insuranceExpires: string | null }>();
  for (const group of byKey.values()) {
    const id = group.rows[0].vendor_id.toLowerCase();
    const dates = group.rows.map((row) => normalizeDate(row.insurance_expires)).filter((date): date is string => Boolean(date)).sort();
    const allRowsHaveCoverage = group.rows.every((row) => Boolean(normalizeDate(row.insurance_expires)));
    byId.set(id, { ...group, id, insuranceExpires: allRowsHaveCoverage && dates.length ? dates[0] : null });
  }
  return byId;
}

function canonicalForName(name: string | null, vendors: ReturnType<typeof canonicalVendors>): string | null {
  if (!name) return null;
  const normalized = norm(name);
  const matches = [...vendors.values()].filter((group) => group.rows.some((row) => norm(row.vendor_name) === normalized));
  return matches.length === 1 ? matches[0].id : null;
}

function canonicalForInvoice(candidate: InvoiceCandidate, vendors: ReturnType<typeof canonicalVendors>): string | null {
  if (!candidate.vendorName) return null;
  const name = norm(candidate.vendorName);
  const exactGroups = [...vendors.values()].filter((group) => group.rows.some((row) => norm(row.vendor_name) === name));
  const email = candidate.vendorEmail?.toLowerCase().trim();
  const phone = normalizePhone(candidate.vendorPhone);
  if (email && phone) {
    const strongMatches = [...vendors.values()].filter((group) => group.rows.some((row) =>
      row.email.toLowerCase().trim() === email && normalizePhone(row.phone) === phone,
    ));
    if (strongMatches.length === 1) {
      const contactMatch = strongMatches[0];
      if (exactGroups.length && !exactGroups.some(group => group.id === contactMatch.id)) return null;
      return contactMatch.id;
    }
  }
  if (exactGroups.length !== 1) return null;
  const group = exactGroups[0];
  if (!email && !phone) return null;
  const contactMatches = group.rows.some((row) =>
    (email && row.email.toLowerCase().trim() === email) || (phone && normalizePhone(row.phone) === phone),
  );
  return contactMatches ? group.id : null;
}

function resolveAssociation(name: string | null, associations: Association[]): string | null {
  if (!name) return null;
  const normalized = norm(name).replace(/\b(hoa|homeowners association|homeowners assoc|owners association|owners assoc|community association|comm assn|association|assn|assoc)\b/g, "").replace(/\s+/g, " ").trim();
  const matches = associations.filter((row) => {
    const official = norm(row.association_name).replace(/\b(hoa|homeowners association|homeowners assoc|owners association|owners assoc|community association|comm assn|association|assn|assoc)\b/g, "").replace(/\s+/g, " ").trim();
    const aliases = [
      norm(row.association_name),
      norm(row.association_name.replace(/Homeowners Assn/i, "Homeowners Association")),
      norm(row.association_name.replace(/Community Association/i, "Comm. Assn.")),
      norm(row.association_name.replace(/Owners Association/i, "Owners Assn.")),
      norm(row.association_name.replace(/HOA/i, "Homeowners Association")),
    ];
    return normalized === official || aliases.some((alias) => norm(name) === alias);
  });
  return matches.length === 1 ? matches[0].hoa_code : null;
}

function phraseTokens(value: string): Set<string> {
  const stopwords = new Set(["and", "the", "of", "at", "to", "for", "near", "a", "an", "on", "in", "by", "work", "order", "service", "repair"]);
  return new Set(norm(value).split(" ").filter((token) => token.length > 2 && !stopwords.has(token)));
}

function descriptionSimilarity(a: string, b: string): number {
  const left = phraseTokens(a);
  const right = phraseTokens(b);
  if (!left.size || !right.size) return 0;
  let common = 0;
  for (const token of left) if (right.has(token)) common += 1;
  return common / (left.size + right.size - common);
}

function inferWorkOrder(candidate: InvoiceCandidate, invoiceVendorId: string | null, billToCode: string | null, workOrders: WorkOrder[], vendors: ReturnType<typeof canonicalVendors>): WorkOrder | null {
  if (!invoiceVendorId || !billToCode || !candidate.lineItems.length) return null;
  const vendorByName = (name: string) => canonicalForName(name, vendors);
  const possible = workOrders.filter((order) => order.hoa_code === billToCode && vendorByName(order.vendor_name) === invoiceVendorId);
  const scored = possible.map((order) => ({ order, score: descriptionSimilarity(candidate.lineItems.map((item) => item.description).join(" "), order.description) }))
    .sort((a, b) => b.score - a.score);
  if (!scored.length || scored[0].score < 0.65 || (scored.length > 1 && scored[0].score - scored[1].score < 0.2)) return null;
  return scored[0].order;
}

function rule(key: typeof CHECKS[number][0], status: RuleResult["status"], reason: string): RuleResult {
  const check = CHECKS.find(([checkKey]) => checkKey === key)!;
  return { key, label: check[1], status, reason };
}

function calculateLines(lines: InvoiceCandidate["lineItems"], statedTotal: number | null): { recomputed: number | null; arithmetic: RuleResult } {
  if (!lines.length || lines.some((line) => line.quantity === null || line.unitPrice === null || line.amount === null)) {
    return { recomputed: null, arithmetic: rule("arithmetic", "unknown", "At least one line item quantity, rate, or amount is missing.") };
  }
  const mismatches: string[] = [];
  let sum = new Decimal(0);
  for (const [index, line] of lines.entries()) {
    const expected = new Decimal(line.quantity!).mul(line.unitPrice!).toDecimalPlaces(2);
    if (!expected.equals(new Decimal(line.amount!).toDecimalPlaces(2))) mismatches.push(`line ${index + 1} should be $${expected.toFixed(2)} but states $${line.amount!.toFixed(2)}`);
    sum = sum.plus(line.amount!);
  }
  const recomputed = Number(sum.toDecimalPlaces(2).toFixed(2));
  if (mismatches.length) return { recomputed, arithmetic: rule("arithmetic", "fail", mismatches.join("; ")) };
  if (statedTotal === null) return { recomputed, arithmetic: rule("arithmetic", "unknown", "Line items were parsed, but the stated invoice total is missing.") };
  if (!sum.toDecimalPlaces(2).equals(new Decimal(statedTotal).toDecimalPlaces(2))) {
    return { recomputed, arithmetic: rule("arithmetic", "fail", `Line items sum to $${recomputed.toFixed(2)} but the invoice states $${statedTotal.toFixed(2)}.`) };
  }
  return { recomputed, arithmetic: rule("arithmetic", "pass", `Line amounts multiply correctly and sum to $${recomputed.toFixed(2)}.`) };
}

export function evaluateInvoices(
  candidates: InvoiceCandidate[],
  associations: Association[],
  vendorsRaw: VendorRecord[],
  workOrders: WorkOrder[],
): { invoices: DecisionRecord[]; vendors: Dataset["vendors"] } {
  const vendors = canonicalVendors(vendorsRaw);
  const result: DecisionRecord[] = [];
  const seen = new Map<string, string>();
  for (const candidate of candidates) {
    const sourceId = candidate.sourceFile.replace(/\.pdf$/i, "");
    const canonicalVendorId = canonicalForInvoice(candidate, vendors);
    const billToAssociationCode = resolveAssociation(candidate.billToName, associations);
    const referencedWorkOrder = candidate.workOrderRef
      ? workOrders.find((order) => norm(order.work_order_id) === norm(candidate.workOrderRef)) ?? null
      : null;
    const matchedWorkOrder = candidate.workOrderRef
      ? referencedWorkOrder
      : inferWorkOrder(candidate, canonicalVendorId, billToAssociationCode, workOrders, vendors);
    const resolvedReference = matchedWorkOrder?.work_order_id ?? null;
    const workOrderVendorId = matchedWorkOrder ? canonicalForName(matchedWorkOrder.vendor_name, vendors) : null;
    const approvedAmount = matchedWorkOrder ? parseMoney(matchedWorkOrder.approved_amount) : null;
    const { recomputed, arithmetic } = calculateLines(candidate.lineItems, candidate.statedTotal);
    const duplicateKey = canonicalVendorId && candidate.invoiceNumber ? `${canonicalVendorId}:${norm(candidate.invoiceNumber)}` : null;
    const duplicateOf = duplicateKey ? seen.get(duplicateKey) ?? null : null;
    if (duplicateKey && !duplicateOf) seen.set(duplicateKey, sourceId);

    const ruleResults: RuleResult[] = [];
    if (resolvedReference) {
      ruleResults.push(rule("work_order", "pass", candidate.workOrderRef ? `Matched referenced work order ${resolvedReference}.` : `Matched unique work order ${resolvedReference} from vendor, association, and description.`));
    } else if (candidate.workOrderRef) {
      ruleResults.push(rule("work_order", "fail", `Referenced work order ${candidate.workOrderRef} was not found.`));
    } else {
      ruleResults.push(rule("work_order", "unknown", "No work order reference or unique evidence-backed match was found."));
    }

    if (!canonicalVendorId) ruleResults.push(rule("right_vendor", "unknown", "Invoice vendor name did not uniquely match the vendor directory."));
    else if (!matchedWorkOrder || !workOrderVendorId) ruleResults.push(rule("right_vendor", "unknown", "A matched work order and assigned vendor could not be established."));
    else if (canonicalVendorId !== workOrderVendorId) ruleResults.push(rule("right_vendor", "fail", `Invoice vendor ${candidate.vendorName ?? "(missing)"} does not match the work order's assigned vendor ${matchedWorkOrder.vendor_name}.`));
    else ruleResults.push(rule("right_vendor", "pass", `Invoice and work order resolve to the same vendor record (${matchedWorkOrder.vendor_name}).`));

    if (!billToAssociationCode) ruleResults.push(rule("right_association", "unknown", "Bill-to association did not uniquely match the association directory."));
    else if (!matchedWorkOrder) ruleResults.push(rule("right_association", "unknown", "No matched work order association is available for comparison."));
    else if (billToAssociationCode !== matchedWorkOrder.hoa_code) ruleResults.push(rule("right_association", "fail", `Bill-to association ${billToAssociationCode} differs from work order association ${matchedWorkOrder.hoa_code}.`));
    else ruleResults.push(rule("right_association", "pass", `Bill-to association matches ${matchedWorkOrder.hoa_code}.`));

    const completed = matchedWorkOrder ? /^completed$/i.test(matchedWorkOrder.status.trim()) : null;
    const advanceBilling = /\b(?:billing|billed|invoice)\s+in\s+advance\b/i.test(candidate.rawText);
    if (!matchedWorkOrder) ruleResults.push(rule("work_complete", "unknown", "Work-order completion could not be verified."));
    else if ([candidate.serviceDate, normalizeDate(matchedWorkOrder.completed_date)].some(date => date && date > CASE_DATE)) ruleResults.push(rule("work_complete", "fail", `Work is dated after the processing date ${CASE_DATE}.`));
    else if (completed === false || advanceBilling) ruleResults.push(rule("work_complete", "fail", advanceBilling ? "Invoice states that it is billed in advance." : `Work order ${matchedWorkOrder.work_order_id} is ${matchedWorkOrder.status}.`));
    else ruleResults.push(rule("work_complete", "pass", `Work order ${matchedWorkOrder.work_order_id} is marked completed.`));

    if (!matchedWorkOrder || candidate.statedTotal === null || approvedAmount === null) ruleResults.push(rule("amount_within_approval", "unknown", "Invoice total or work-order approved amount is missing."));
    else if (candidate.statedTotal > approvedAmount) ruleResults.push(rule("amount_within_approval", "fail", `Invoice total $${candidate.statedTotal.toFixed(2)} exceeds approved amount $${approvedAmount.toFixed(2)}.`));
    else ruleResults.push(rule("amount_within_approval", "pass", `Invoice total $${candidate.statedTotal.toFixed(2)} is within the $${approvedAmount.toFixed(2)} approval.`));

    ruleResults.push(arithmetic);
    const insuranceExpires = canonicalVendorId ? vendors.get(canonicalVendorId)?.insuranceExpires ?? null : null;
    const workDate = candidate.serviceDate ?? normalizeDate(matchedWorkOrder?.completed_date);
    const dateBasis = candidate.serviceDate ? "invoice service date" : matchedWorkOrder?.completed_date ? "work-order completion date" : "work date";
    if (!canonicalVendorId || !workDate || !insuranceExpires) ruleResults.push(rule("insurance", "unknown", "Vendor identity, work date, or insurance expiration is missing."));
    else if (workDate <= insuranceExpires) ruleResults.push(rule("insurance", "pass", `Coverage expires ${insuranceExpires}, after the ${dateBasis} ${workDate}.`));
    else ruleResults.push(rule("insurance", "fail", `Coverage expired ${insuranceExpires} before the ${dateBasis} ${workDate}.`));

    if (!canonicalVendorId || !candidate.invoiceNumber) ruleResults.push(rule("duplicate", "unknown", "Vendor identity or invoice number is missing; duplicate status cannot be established."));
    else if (duplicateOf) ruleResults.push(rule("duplicate", "fail", `Same vendor and invoice number as ${duplicateOf}; this is a duplicate submission.`));
    else ruleResults.push(rule("duplicate", "pass", "No earlier invoice for this vendor has the same normalized invoice number."));

    ruleResults.push(candidate.requestsPaymentChange
      ? rule("payment_change", "fail", "Invoice requests a change to bank or payment details; a human must verify it.")
      : rule("payment_change", "pass", "No bank or payment detail change request was detected."));
    ruleResults.push(rule("untrusted_text", "pass", candidate.suspiciousText
      ? "Invoice contains an instruction-like note; it was retained as source text and ignored by the decision engine."
      : "Invoice text was treated as evidence only; it cannot change payment rules."));
    if (candidate.extractionMode === "deterministic_text" && (!candidate.invoiceDate || candidate.invoiceDate > CASE_DATE || candidate.extractionNotes.length)) {
      const reason = !candidate.invoiceDate ? "Missing or unreadable invoice date." : candidate.invoiceDate > CASE_DATE ? `Invoice is dated after ${CASE_DATE}.` : candidate.extractionNotes.join(" ");
      ruleResults.push({ key: "extraction_review", label: "Extraction review", status: "unknown", reason });
    }
    if (candidate.extractionMode === "ai_candidate") {
      ruleResults.push({ key: "extraction_review", label: "Extraction review", status: "unknown", reason: "AI-extracted fields require human verification before payment." });
    }

    const hasDuplicate = ruleResults.find((item) => item.key === "duplicate")?.status === "fail";
    const decision: Decision = hasDuplicate ? "reject" : ruleResults.every((item) => item.status === "pass") ? "approve" : "hold";
    const failedOrUnknown = ruleResults.filter((item) => item.status === "fail" || item.status === "unknown");
    const decisionReason = decision === "approve"
      ? "All required checks passed."
      : decision === "reject"
        ? ruleResults.find((item) => item.key === "duplicate")!.reason
        : failedOrUnknown.map((item) => `${item.label}: ${item.reason}`).join(" ");

    result.push({
      ...candidate,
      invoiceId: sourceId,
      billToAssociationCode,
      canonicalVendorId,
      matchedWorkOrderId: resolvedReference,
      approvedAmount,
      recomputedTotal: recomputed,
      duplicateOf,
      decision,
      decisionReason,
      ruleResults,
    });
  }
  const vendorOutput = [...vendors.values()].map((group) => ({
    canonical_vendor_id: group.id,
    canonical_name: group.name,
    vendor_rows: group.rows,
    insurance_expires: group.insuranceExpires,
  }));
  return { invoices: result, vendors: vendorOutput };
}

export function summarizeDecision(decision: Decision): string {
  return ({ approve: "Ready for review", hold: "Needs human review", reject: "Duplicate / do not pay" })[decision];
}
