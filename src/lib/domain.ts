export type Decision = "approve" | "hold" | "reject";
export type RuleStatus = "pass" | "fail" | "unknown";

export type LineItem = {
  description: string;
  quantity: number | null;
  unitPrice: number | null;
  amount: number | null;
};

export type RuleResult = {
  key: string;
  label: string;
  status: RuleStatus;
  reason: string;
};

export type InvoiceCandidate = {
  sourceFile: string;
  sourceSha256: string;
  rawText: string;
  invoiceNumber: string | null;
  invoiceDate: string | null;
  serviceDate: string | null;
  vendorName: string | null;
  vendorPhone: string | null;
  vendorEmail: string | null;
  billToName: string | null;
  billToAssociationCode: string | null;
  workOrderRef: string | null;
  lineItems: LineItem[];
  statedTotal: number | null;
  extractionMode: "deterministic_text" | "ai_candidate";
  extractionNotes: string[];
  suspiciousText: string | null;
  requestsPaymentChange: boolean;
};

export type VendorRecord = {
  vendor_id: string;
  vendor_name: string;
  trade: string;
  phone: string;
  email: string;
  service_cities: string;
  insurance_expires: string;
};

export type Association = {
  hoa_code: string;
  association_name: string;
  city: string;
  units: string;
  streets: string;
  manager_approval_limit: string;
};

export type WorkOrder = {
  work_order_id: string;
  hoa_code: string;
  vendor_name: string;
  description: string;
  approved_amount: string;
  approved_by: string;
  status: string;
  completed_date: string;
};

export type DecisionRecord = InvoiceCandidate & {
  invoiceId: string;
  canonicalVendorId: string | null;
  matchedWorkOrderId: string | null;
  approvedAmount: number | null;
  recomputedTotal: number | null;
  duplicateOf: string | null;
  decision: Decision;
  decisionReason: string;
  ruleResults: RuleResult[];
  latestReview?: {
    action: "release" | "reject";
    reviewerId: string;
    createdAt: string;
    note: string | null;
  } | null;
};

export type Dataset = {
  generatedAt: string;
  asOfDate: string;
  associations: Array<{
    hoa_code: string;
    association_name: string;
    city: string;
    units: number;
    streets: string | null;
    manager_approval_limit: number | null;
  }>;
  vendors: Array<{
    canonical_vendor_id: string;
    canonical_name: string;
    vendor_rows: VendorRecord[];
    insurance_expires: string | null;
  }>;
  workOrders: WorkOrder[];
  invoices: DecisionRecord[];
};
