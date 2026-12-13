import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export async function GET(request: NextRequest) {
  if (!isSupabaseConfigured()) return redirectNoStore(new URL("/login?error=not-configured", request.url));
  const code = request.nextUrl.searchParams.get("code");
  if (!code) return redirectNoStore(new URL("/login?error=missing-code", request.url));
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return redirectNoStore(new URL("/login?error=sign-in-failed", request.url));
  return redirectNoStore(new URL("/", request.url));
}

function redirectNoStore(url: URL) {
  const response = NextResponse.redirect(url);
  response.headers.set("cache-control", "private, no-cache, no-store, must-revalidate, max-age=0");
  response.headers.set("expires", "0");
  response.headers.set("pragma", "no-cache");
  return response;
}
