import { ReviewClient } from "@/app/review-client";
import { getDashboardPayload } from "@/lib/dashboard";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const payload = await getDashboardPayload();
  let reviewer: { id: string; email: string | null } | null = null;
  let reviewerAccessDenied: { id: string; email: string | null } | null = null;
  const latestActions = new Map<string, { action: "release" | "reject"; reviewerId: string; createdAt: string; note: string | null }>();

  if (isSupabaseConfigured()) {
    try {
      const supabase = await createSupabaseServerClient();
      const { data: claimsData } = await supabase.auth.getClaims();
      const claims = claimsData?.claims;
      const userId = typeof claims?.sub === "string" ? claims.sub : null;
      if (claims && userId) {
        const identity = { id: userId, email: typeof claims.email === "string" ? claims.email : null };
        const { data: access, error: accessError } = await supabase
          .from("reviewers")
          .select("reviewer_id")
          .eq("reviewer_id", userId)
          .eq("active", true)
          .maybeSingle();
        if (accessError || !access) {
          reviewerAccessDenied = identity;
        } else {
          reviewer = identity;
          const { data: actions } = await supabase
            .from("review_actions")
            .select("invoice_id, action, reviewer_id, created_at, note, review_action_id")
            .order("review_action_id", { ascending: false });
          for (const action of actions ?? []) {
            if (!latestActions.has(action.invoice_id)) {
              latestActions.set(action.invoice_id, {
                action: action.action,
                reviewerId: action.reviewer_id,
                createdAt: action.created_at,
                note: action.note,
              });
            }
          }
        }
      }
    } catch {
      // The public invoice queue stays available when reviewer auth is not configured.
    }
  }

  const invoices = payload.invoices.map((invoice) => ({
    ...invoice,
    latestReview: latestActions.get(invoice.invoiceId) ?? null,
  }));
  return <ReviewClient {...payload} invoices={invoices} reviewer={reviewer} reviewerAccessDenied={reviewerAccessDenied} />;
}
