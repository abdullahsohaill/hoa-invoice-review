import { describe, expect, it } from "vitest";
import { assertSeedTarget } from "@/lib/supabase/seed-target";

describe("assertSeedTarget", () => {
  it.each(["http://localhost:54321", "http://127.0.0.1:54321", "http://supabase.localhost:54321"])(
    "allows local target %s",
    (url) => expect(() => assertSeedTarget(url)).not.toThrow(),
  );

  it("rejects a hosted target unless remote seeding is explicitly enabled", () => {
    expect(() => assertSeedTarget("https://project.supabase.co")).toThrow(/ALLOW_REMOTE_SEED=1/);
    expect(() => assertSeedTarget("https://project.supabase.co", true)).not.toThrow();
  });

  it("rejects invalid URLs even with remote seeding enabled", () => {
    expect(() => assertSeedTarget("not a URL", true)).toThrow(/valid HTTP or HTTPS URL/);
    expect(() => assertSeedTarget("file:///tmp/db", true)).toThrow(/valid HTTP or HTTPS URL/);
  });
});
