import { printedNotes } from "@/lib/invoice-notes";
import { createClient } from "@supabase/supabase-js";
import fixture from "../../data/processed/invoice_decisions.json";
import type { Dataset, DecisionRecord, RuleResult } from "@/lib/domain";
import { isSupabaseConfigured, supabaseEnv } from "@/lib/supabase/env";

export type DashboardInvoice = Omit<DecisionRecord, "rawText" | "sourceSha256"> & { printedNotes: string | null };
export type DashboardPayload = {
  invoices: DashboardInvoice[];
  asOfDate: string;
  dataSource: "included case data" | "Supabase";
  databaseNotice: string | null;
};

export async function getDashboardPayload(): Promise<DashboardPayload> {
  const data = fixture as unknown as Dataset;
  const fixtureInvoices = data.invoices as DecisionRecord[];
  let invoices = fixtureInvoices;
  let dataSource: DashboardPayload["dataSource"] = "included case data";
  let databaseNotice: string | null = null;

  if (isSupabaseConfigured()) {
    try {
      const { url, publishableKey } = supabaseEnv();
      const supabase = createClient(url, publishableKey, { auth: { persistSession: false, autoRefreshToken: false } });
      const [invoiceResult, lineResult, ruleResult] = await Promise.all([
        supabase.from("invoices").select("*").order("source_file"),
        supabase.from("invoice_line_items").select("*").order("line_number"),
        supabase.from("invoice_rule_results").select("*"),
      ]);
      const error = invoiceResult.error ?? lineResult.error ?? ruleResult.error;
      if (error) throw error;
      const dbInvoices = invoiceResult.data ?? [];
      const lineRows = lineResult.data ?? [];
      const ruleRows = ruleResult.data ?? [];
      if (dbInvoices.length) {
        const linesByInvoice = new Map<string, typeof lineRows>();
        for (const line of lineRows) linesByInvoice.set(line.invoice_id, [...(linesByInvoice.get(line.invoice_id) ?? []), line]);
        const rulesByInvoice = new Map<string, typeof ruleRows>();
        for (const result of ruleRows) rulesByInvoice.set(result.invoice_id, [...(rulesByInvoice.get(result.invoice_id) ?? []), result]);
        const fixturesById = new Map(fixtureInvoices.map((invoice) => [invoice.invoiceId, invoice]));
        invoices = dbInvoices.map((row) => {
          const base = fixturesById.get(row.invoice_id);
          const dbLines = linesByInvoice.get(row.invoice_id) ?? [];
          const dbRules = rulesByInvoice.get(row.invoice_id) ?? [];
          const mappedRules: RuleResult[] = dbRules.map((item) => ({ key: item.rule_key, label: item.label, status: item.status, reason: item.reason }));
          return {
            ...(base ?? {} as DecisionRecord),
            invoiceId: row.invoice_id,
            sourceFile: row.source_file,
            rawText: row.raw_text,
            sourceSha256: row.source_sha256,
            invoiceNumber: row.invoice_number,
            invoiceDate: row.invoice_date,
            serviceDate: row.service_date,
            vendorName: row.raw_vendor_name,
            vendorPhone: row.vendor_phone,
            vendorEmail: row.vendor_email,
            billToName: row.bill_to_name,
            billToAssociationCode: row.bill_to_hoa_code,
            workOrderRef: row.work_order_reference,
            canonicalVendorId: row.canonical_vendor_id,
            matchedWorkOrderId: row.matched_work_order_id,
            lineItems: dbLines.map((line) => ({ description: line.description, quantity: line.quantity === null ? null : Number(line.quantity), unitPrice: line.unit_price === null ? null : Number(line.unit_price), amount: line.line_amount === null ? null : Number(line.line_amount) })),
            statedTotal: row.stated_total === null ? null : Number(row.stated_total),
            recomputedTotal: row.recomputed_total === null ? null : Number(row.recomputed_total),
            approvedAmount: row.approved_amount === null ? null : Number(row.approved_amount),
            extractionMode: row.extraction_mode,
            extractionNotes: row.extraction_notes,
            suspiciousText: row.suspicious_text,
            requestsPaymentChange: row.requests_payment_change,
            duplicateOf: row.duplicate_of,
            decision: row.automated_decision,
            decisionReason: row.decision_reason,
            ruleResults: mappedRules,
          } satisfies DecisionRecord;
        });
        dataSource = "Supabase";
      } else {
        databaseNotice = "Supabase is configured, but no invoice rows are loaded yet. Showing the included sample data.";
      }
    } catch (error) {
      databaseNotice = `Could not read the Supabase case tables. Showing the included sample data. ${error instanceof Error ? error.message : "Check the database setup."}`;
    }
  }

  const safeInvoices = invoices.map((invoice) => {
    const safe = { ...invoice } as Partial<DecisionRecord>;
    delete safe.rawText;
    delete safe.sourceSha256;
    return { ...safe, printedNotes: printedNotes(invoice.rawText) } as DashboardInvoice;
  });
  return { invoices: safeInvoices, asOfDate: data.asOfDate, dataSource, databaseNotice };
}
