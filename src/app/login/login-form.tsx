"use client";

import { useState, type FormEvent } from "react";
import { createBrowserClient } from "@supabase/ssr";

export function LoginForm() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) {
      setMessage("Sign-in is not configured for this demo.");
      setBusy(false);
      return;
    }
    const supabase = createBrowserClient(url, key);
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
    });
    setMessage(error ? "We could not send the sign-in link. Check the email and Supabase Auth settings." : "Check your email for a sign-in link.");
    setBusy(false);
  }

  return (
    <form className="login-form" onSubmit={submit}>
      <label htmlFor="reviewer-email">Reviewer email</label>
      <input id="reviewer-email" name="email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@company.com" />
      <button className="button button-primary button-full" type="submit" disabled={busy}>{busy ? "Sending link…" : "Email me a sign-in link"}</button>
      {message && <p className="form-message" role="status">{message}</p>}
    </form>
  );
}
