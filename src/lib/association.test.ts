import { describe, expect, it } from "vitest";
import { normalizeAssociation } from "@/lib/association";
import type { Association } from "@/lib/domain";

const association: Association = {
  hoa_code: " PV-01 ",
  association_name: " Palm Vista Villas ",
  city: " Irvine ",
  units: "48",
  streets: " Palm Vista Dr; Palm Vista Ct ",
  manager_approval_limit: "$2,500",
};

describe("normalizeAssociation", () => {
  it("preserves directory streets while normalizing the approval limit", () => {
    expect(normalizeAssociation(association)).toEqual({
      hoa_code: "PV-01",
      association_name: "Palm Vista Villas",
      city: "Irvine",
      units: 48,
      streets: "Palm Vista Dr; Palm Vista Ct",
      manager_approval_limit: 2500,
    });
  });

  it("keeps missing streets and limits missing", () => {
    expect(normalizeAssociation({ ...association, streets: "", manager_approval_limit: "N/A" })).toMatchObject({
      streets: null,
      manager_approval_limit: null,
    });
  });

  it("keeps a zero approval limit distinct from a missing limit", () => {
    expect(normalizeAssociation({ ...association, manager_approval_limit: "$0" }).manager_approval_limit).toBe(0);
  });
});
