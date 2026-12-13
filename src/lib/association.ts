import type { Association, Dataset } from "@/lib/domain";
import { parseMoney } from "@/lib/normalization";

export function normalizeAssociation(row: Association): Dataset["associations"][number] {
  return {
    hoa_code: row.hoa_code.trim(),
    association_name: row.association_name.trim(),
    city: row.city.trim(),
    units: Number(row.units),
    streets: row.streets.trim() || null,
    manager_approval_limit: parseMoney(row.manager_approval_limit),
  };
}
