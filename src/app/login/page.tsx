import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { LoginForm } from "@/app/login/login-form";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export default function LoginPage() {
  const configured = isSupabaseConfigured();
  return (
    <main className="login-shell">
      <Link href="/" className="back-link"><ArrowLeft size={16} /> Back to invoice review</Link>
      <section className="login-card">
        <div className="login-icon"><ShieldCheck size={23} /></div>
        <p className="eyebrow">Reviewer access</p>
        <h1>Sign in to record a review</h1>
        <p className="login-copy">Use an invited reviewer email. We’ll send a one-time sign-in link.</p>
        {configured ? <LoginForm /> : (
          <div className="notice notice-warn">Supabase is not configured yet. The included case data remains available in read-only mode.</div>
        )}
        <p className="login-footnote">This app records review actions only. It does not initiate payments.</p>
      </section>
    </main>
  );
}
