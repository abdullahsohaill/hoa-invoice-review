import { readFile } from "node:fs/promises";
import path from "node:path";
import { loadEnvConfig } from "@next/env";
import { createClient } from "@supabase/supabase-js";
import type { Dataset } from "@/lib/domain";
import { normalizeDate, parseMoney } from "@/lib/normalization";
import { assertSeedTarget } from "@/lib/supabase/seed-target";

loadEnvConfig(process.cwd());

const normalized = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!url || !publishableKey || !secretKey) {
    throw new Error("Set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, and SUPABASE_SECRET_KEY in .env.local.");
  }
  assertSeedTarget(url, process.env.ALLOW_REMOTE_SEED === "1");
  const dataPath = path.join(process.cwd(), "data/processed/invoice_decisions.json");
  const dataset = JSON.parse(await readFile(dataPath, "utf8")) as Dataset;
  const supabase = createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const write = async (label: string, request: PromiseLike<{ error: { message: string } | null }>) => {
    const { error } = await request;
    if (error) throw new Error(`${label}: ${error.message}`);
  };

  await write("associations", supabase.from("associations").upsert(dataset.associations, { onConflict: "hoa_code" }));
  const vendorRows = dataset.vendors.map((vendor) => ({
    canonical_vendor_id: vendor.canonical_vendor_id,
    canonical_name: vendor.canonical_name,
    insurance_expires: vendor.insurance_expires,
  }));
  await write("vendors", supabase.from("vendors").upsert(vendorRows, { onConflict: "canonical_vendor_id" }));
  const vendorSourceRows = dataset.vendors.flatMap((vendor) => vendor.vendor_rows.map((row) => ({
    vendor_id: row.vendor_id,
    canonical_vendor_id: vendor.canonical_vendor_id,
    vendor_name: row.vendor_name,
    trade: row.trade,
    phone: row.phone,
    email: row.email,
    service_cities: row.service_cities,
    insurance_expires: normalizeDate(row.insurance_expires),
  })));
  await write("vendor source records", supabase.from("vendor_source_records").upsert(vendorSourceRows, { onConflict: "vendor_id" }));

  const vendorIdForName = (name: string) => dataset.vendors.find((vendor) =>
    vendor.vendor_rows.some((row) => normalized(row.vendor_name) === normalized(name)),
  )?.canonical_vendor_id;
  const workOrderRows = dataset.workOrders.map((workOrder) => {
    const vendorId = vendorIdForName(workOrder.vendor_name);
    if (!vendorId) throw new Error(`No canonical vendor mapping for work order ${workOrder.work_order_id} (${workOrder.vendor_name}).`);
    return {
      work_order_id: workOrder.work_order_id,
      hoa_code: workOrder.hoa_code,
      vendor_id: vendorId,
      description: workOrder.description,
      approved_amount: parseMoney(workOrder.approved_amount),
      approved_by: workOrder.approved_by,
      status: workOrder.status,
      completed_date: normalizeDate(workOrder.completed_date),
    };
  });
  await write("work orders", supabase.from("work_orders").upsert(workOrderRows, { onConflict: "work_order_id" }));

  const invoices = dataset.invoices.map((invoice) => ({
    invoice_id: invoice.invoiceId,
    source_file: invoice.sourceFile,
    source_sha256: invoice.sourceSha256,
    invoice_number: invoice.invoiceNumber,
    invoice_date: invoice.invoiceDate,
    service_date: invoice.serviceDate,
    raw_vendor_name: invoice.vendorName,
    canonical_vendor_id: invoice.canonicalVendorId,
    vendor_phone: invoice.vendorPhone,
    vendor_email: invoice.vendorEmail,
    bill_to_name: invoice.billToName,
    bill_to_hoa_code: invoice.billToAssociationCode,
    work_order_reference: invoice.workOrderRef,
    matched_work_order_id: invoice.matchedWorkOrderId,
    stated_total: invoice.statedTotal,
    recomputed_total: invoice.recomputedTotal,
    approved_amount: invoice.approvedAmount,
    extraction_mode: invoice.extractionMode,
    extraction_notes: invoice.extractionNotes,
    suspicious_text: invoice.suspiciousText,
    requests_payment_change: invoice.requestsPaymentChange,
    raw_text: invoice.rawText,
    duplicate_of: invoice.duplicateOf,
    automated_decision: invoice.decision,
    decision_reason: invoice.decisionReason,
    generated_at: dataset.generatedAt,
  }));
  await write("invoices", supabase.from("invoices").upsert(invoices, { onConflict: "invoice_id" }));

  const invoiceIds = dataset.invoices.map((invoice) => invoice.invoiceId);
  await write("clear old line items", supabase.from("invoice_line_items").delete().in("invoice_id", invoiceIds));
  await write("clear old rule results", supabase.from("invoice_rule_results").delete().in("invoice_id", invoiceIds));
  const lineRows = dataset.invoices.flatMap((invoice) => invoice.lineItems.map((line, index) => ({
    invoice_id: invoice.invoiceId,
    line_number: index + 1,
    description: line.description,
    quantity: line.quantity,
    unit_price: line.unitPrice,
    line_amount: line.amount,
  })));
  const ruleRows = dataset.invoices.flatMap((invoice) => invoice.ruleResults.map((result) => ({
    invoice_id: invoice.invoiceId,
    rule_key: result.key,
    label: result.label,
    status: result.status,
    reason: result.reason,
  })));
  await write("invoice line items", supabase.from("invoice_line_items").insert(lineRows));
  await write("invoice rule results", supabase.from("invoice_rule_results").insert(ruleRows));
  console.log(`Loaded ${dataset.invoices.length} invoices, ${lineRows.length} line items, and ${ruleRows.length} rule results.`);
  console.log("Existing reviewer actions were left untouched.");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
