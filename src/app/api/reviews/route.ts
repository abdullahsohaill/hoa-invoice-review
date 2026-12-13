import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

const ReviewRequest = z.object({
  invoiceId: z.string().regex(/^inv_\d{2}$/),
  action: z.enum(["release", "reject"]),
  note: z.string().trim().max(500).nullable().optional(),
});

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: {
      "cache-control": "private, no-cache, no-store, must-revalidate, max-age=0",
      expires: "0",
      pragma: "no-cache",
    },
  });
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  const requestHost = (request.headers.get("x-forwarded-host") ?? request.headers.get("host"))?.toLowerCase() ?? null;
  let originHost: string | null = null;
  try {
    if (origin) {
      const parsedOrigin = new URL(origin);
      if (parsedOrigin.protocol === "https:" || parsedOrigin.protocol === "http:") originHost = parsedOrigin.host.toLowerCase();
    }
  } catch {
    originHost = null;
  }
  if (!originHost || originHost !== requestHost) {
    return json({ error: "This review request did not come from this site." }, 403);
  }
  if (!isSupabaseConfigured()) {
    return json({ error: "Review actions are unavailable until Supabase is configured." }, 503);
  }
  const body = ReviewRequest.safeParse(await request.json().catch(() => null));
  if (!body.success) return json({ error: "The review action is invalid." }, 400);

  const supabase = await createSupabaseServerClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const reviewerId = claimsData?.claims?.sub;
  if (claimsError || typeof reviewerId !== "string") {
    return json({ error: "Sign in with an invited reviewer account before recording a decision." }, 401);
  }

  const { data: reviewerAccess, error: reviewerAccessError } = await supabase
    .from("reviewers")
    .select("reviewer_id")
    .eq("reviewer_id", reviewerId)
    .eq("active", true)
    .maybeSingle();
  if (reviewerAccessError) return json({ error: "Could not verify reviewer access." }, 500);
  if (!reviewerAccess) return json({ error: "This account is not authorized to review invoices." }, 403);

  const { data: invoice, error: invoiceError } = await supabase
    .from("invoices")
    .select("automated_decision")
    .eq("invoice_id", body.data.invoiceId)
    .maybeSingle();
  if (invoiceError) return json({ error: "Could not confirm the invoice state." }, 500);
  if (!invoice) return json({ error: "That invoice is not loaded in Supabase." }, 404);
  if (invoice.automated_decision !== "hold") {
    return json({ error: "Only held invoices can receive a manual review action." }, 409);
  }

  const { data: action, error: insertError } = await supabase
    .from("review_actions")
    .insert({
      invoice_id: body.data.invoiceId,
      reviewer_id: reviewerId,
      action: body.data.action,
      note: body.data.note || null,
    })
    .select("action, reviewer_id, created_at, note")
    .single();
  if (insertError?.code === "23505") return json({ error: "Another review was already recorded. Refresh to see the result." }, 409);
  if (insertError) return json({ error: "The review could not be recorded." }, 500);
  return json({ action });
}
