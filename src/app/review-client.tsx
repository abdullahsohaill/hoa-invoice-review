"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  AlertCircle,
  ArrowUpRight,
  BadgeCheck,
  Building2,
  CalendarDays,
  Check,
  CheckCircle2,
  CircleHelp,
  Clock3,
  ExternalLink,
  FileText,
  LockKeyhole,
  LogIn,
  Search,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { createBrowserClient } from "@supabase/ssr";
import type { DashboardInvoice, DashboardPayload } from "@/lib/dashboard";

type Props = DashboardPayload & {
  reviewer: { id: string; email: string | null } | null;
  reviewerAccessDenied: { id: string; email: string | null } | null;
};
type Filter = "all" | "needs_review" | "approved" | "rejected" | "reviewed";

function money(value: number | null) {
  if (value === null) return "—";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(value);
}

function statusFor(invoice: DashboardInvoice) {
  if (invoice.latestReview?.action === "release") return { label: "Released by reviewer", tone: "released" };
  if (invoice.latestReview?.action === "reject") return { label: "Rejected by reviewer", tone: "reject" };
  if (invoice.decision === "approve") return { label: "Approved", tone: "approve" };
  if (invoice.decision === "reject") return { label: "Duplicate · rejected", tone: "reject" };
  return { label: "Needs review", tone: "hold" };
}

function dateLabel(date: string | null) {
  if (!date) return "Not provided";
  const parsed = new Date(`${date}T12:00:00Z`);
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(parsed);
}

function ruleIcon(status: string) {
  if (status === "pass") return <CheckCircle2 size={16} aria-hidden="true" />;
  if (status === "fail") return <XCircle size={16} aria-hidden="true" />;
  return <CircleHelp size={16} aria-hidden="true" />;
}

export function ReviewClient({ invoices, asOfDate, dataSource, databaseNotice, reviewer, reviewerAccessDenied }: Props) {
  const [selectedId, setSelectedId] = useState(invoices[0]?.invoiceId ?? "");
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [actionMessage, setActionMessage] = useState("");
  const [actionError, setActionError] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const identity = reviewer ?? reviewerAccessDenied;

  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchRef.current?.focus();
      }
      if (event.key === "Escape") searchRef.current?.blur();
    }
    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, []);

  const counts = useMemo(() => ({
    all: invoices.length,
    needs_review: invoices.filter((invoice) => invoice.decision === "hold" && !invoice.latestReview).length,
    approved: invoices.filter((invoice) => invoice.decision === "approve").length,
    rejected: invoices.filter((invoice) => invoice.decision === "reject" || invoice.latestReview?.action === "reject").length,
    reviewed: invoices.filter((invoice) => Boolean(invoice.latestReview)).length,
  }), [invoices]);

  const visibleInvoices = useMemo(() => invoices.filter((invoice) => {
    const statusMatch = filter === "all"
      || (filter === "needs_review" && invoice.decision === "hold" && !invoice.latestReview)
      || (filter === "approved" && invoice.decision === "approve")
      || (filter === "rejected" && (invoice.decision === "reject" || invoice.latestReview?.action === "reject"))
      || (filter === "reviewed" && Boolean(invoice.latestReview));
    const query = search.trim().toLowerCase();
    const searchMatch = !query || [invoice.invoiceId, invoice.invoiceNumber, invoice.vendorName, invoice.billToName, invoice.billToAssociationCode, invoice.matchedWorkOrderId]
      .some((value) => value?.toLowerCase().includes(query));
    return statusMatch && searchMatch;
  }), [filter, invoices, search]);

  const selected = visibleInvoices.find((invoice) => invoice.invoiceId === selectedId) ?? visibleInvoices[0];
  const note = selected ? draftNotes[selected.invoiceId] ?? "" : "";

  async function recordReview(action: "release" | "reject") {
    if (!selected) return;
    setBusy(true);
    setActionError("");
    setActionMessage("");
    try {
      const response = await fetch("/api/reviews", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ invoiceId: selected.invoiceId, action, note: note.trim() || null }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not record the review.");
      window.location.reload();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Could not record the review.");
      setBusy(false);
    }
  }

  async function signOut() {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (url && key) {
      await createBrowserClient(url, key).auth.signOut();
      window.location.reload();
    }
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand-lockup">
          <div className="brand-mark"><Building2 size={20} strokeWidth={1.8} /></div>
          <div><strong>HOA Simplified</strong><span>Payables review</span></div>
        </div>
        <div className="topbar-right">
          <span className="demo-label"><span className="demo-dot" />Case study · {dataSource}</span>
          {identity ? (
            <button className="identity-button" onClick={signOut} title="Sign out">
              <span className="avatar">{identity.email?.charAt(0).toUpperCase() ?? "R"}</span>
              <span className="identity-copy"><strong>{identity.email ?? "Reviewer"}</strong><small>{reviewer ? "Sign out" : "Not invited · Sign out"}</small></span>
            </button>
          ) : (
            <Link className="sign-in-link" href="/login"><LogIn size={15} /> Reviewer sign in</Link>
          )}
        </div>
      </header>

      <div className="page-content">
        <section className="page-intro">
          <div>
            <p className="eyebrow">Accounts payable</p>
            <h1>Invoice review</h1>
            <p className="intro-copy">Review vendor invoices against work orders, association records, and payment controls.</p>
          </div>
          <div className="as-of"><CalendarDays size={16} /><span>Reviewing invoices as of <strong>{dateLabel(asOfDate)}</strong></span></div>
        </section>

        {databaseNotice && <div className="notice notice-warn" role="status"><AlertCircle size={17} />{databaseNotice}</div>}

        <section className="summary-grid" aria-label="Invoice summary">
          <SummaryCard label="Invoices received" value={counts.all} caption="Across six associations" icon={<FileText size={18} />} tone="blue" />
          <SummaryCard label="Needs review" value={counts.needs_review} caption="Waiting for a reviewer" icon={<Clock3 size={18} />} tone="amber" />
          <SummaryCard label="Approved" value={counts.approved} caption="Passed all automatic checks" icon={<BadgeCheck size={18} />} tone="green" />
          <SummaryCard label="Rejected" value={counts.rejected} caption="Confirmed duplicate or reviewer decision" icon={<ShieldAlert size={18} />} tone="red" />
        </section>

        <section className="workspace-grid">
          <div className="queue-panel">
            <div className="queue-heading">
              <div><h2>Invoice queue</h2><p>{invoices.length} invoices · sorted by source file</p></div>
              <span className="queue-count">{visibleInvoices.length} shown</span>
            </div>
            <label className="search-box">
              <Search size={17} />
              <input ref={searchRef} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search vendor, invoice, association…" aria-label="Search invoices" />
              <kbd>⌘ K</kbd>
            </label>
            <div className="filter-tabs" role="tablist" aria-label="Filter invoices">
              <FilterTab label="All" value="all" count={counts.all} selected={filter === "all"} onSelect={setFilter} />
              <FilterTab label="Review" value="needs_review" count={counts.needs_review} selected={filter === "needs_review"} onSelect={setFilter} />
              <FilterTab label="Approved" value="approved" count={counts.approved} selected={filter === "approved"} onSelect={setFilter} />
              <FilterTab label="Rejected" value="rejected" count={counts.rejected} selected={filter === "rejected"} onSelect={setFilter} />
              {counts.reviewed > 0 && <FilterTab label="Reviewed" value="reviewed" count={counts.reviewed} selected={filter === "reviewed"} onSelect={setFilter} />}
            </div>
            <div className="invoice-list">
              {visibleInvoices.map((invoice) => {
                const status = statusFor(invoice);
                return (
                  <button key={invoice.invoiceId} className={`invoice-row ${selected?.invoiceId === invoice.invoiceId ? "selected" : ""}`} onClick={() => { setSelectedId(invoice.invoiceId); setActionMessage(""); setActionError(""); }}>
                    <span className={`row-status-icon tone-${status.tone}`}>{invoice.decision === "approve" ? <Check size={15} /> : invoice.decision === "reject" || invoice.latestReview?.action === "reject" ? <XCircle size={16} /> : invoice.latestReview?.action === "release" ? <Check size={15} /> : <Clock3 size={16} />}</span>
                    <span className="row-main">
                      <span className="row-title"><strong>{invoice.vendorName ?? "Unknown vendor"}</strong><span>{invoice.invoiceNumber ? `#${invoice.invoiceNumber}` : invoice.invoiceId}</span></span>
                      <span className="row-meta"><span>{invoice.billToAssociationCode ?? "Unmatched association"}</span><span className="meta-separator">·</span><span>{dateLabel(invoice.invoiceDate)}</span></span>
                    </span>
                    <span className="row-end"><strong>{money(invoice.statedTotal)}</strong><span className={`status-pill status-${status.tone}`}>{status.label}</span></span>
                  </button>
                );
              })}
              {visibleInvoices.length === 0 && <div className="empty-state">No invoices match that search.</div>}
            </div>
            <div className="queue-footer"><ShieldCheck size={15} /> Every approval is rule-based; uncertain evidence stays in review.</div>
          </div>

          {selected ? (
            <section className="detail-panel" aria-label="Selected invoice details">
              <div className="detail-header">
                <div className="detail-title-row">
                  <div><p className="eyebrow">{selected.invoiceId} <span className="eyebrow-divider">/</span> {selected.sourceFile}</p><h2>{selected.vendorName ?? "Unknown vendor"}</h2></div>
                  <span className={`status-pill status-${statusFor(selected).tone}`}>{statusFor(selected).label}</span>
                </div>
                <p className="detail-invoice-number">Invoice {selected.invoiceNumber ? `#${selected.invoiceNumber}` : "number unavailable"}</p>
                <div className="amount-band">
                  <div><span>Invoice total</span><strong>{money(selected.statedTotal)}</strong></div>
                  <span className="amount-arrow">→</span>
                  <div><span>Work order limit</span><strong>{money(selected.approvedAmount)}</strong></div>
                </div>
              </div>

              <div className="source-comparison">
                <div className="detail-section">
                  <div className="section-title-row"><h3>Invoice details</h3><a className="text-link" href={`/invoices/${selected.sourceFile}`} target="_blank" rel="noreferrer">Open PDF <ExternalLink size={13} /></a></div>
                  <div className="details-grid">
                    <Detail label="Bill to" value={selected.billToName ?? "Not provided"} subvalue={selected.billToAssociationCode ?? "Association not matched"} />
                    <Detail label="Work order" value={selected.matchedWorkOrderId ?? "No match"} subvalue={selected.workOrderRef ? `Invoice reference ${selected.workOrderRef}` : "No reference on invoice"} />
                    <Detail label="Invoice date" value={dateLabel(selected.invoiceDate)} />
                    <Detail label="Service date" value={dateLabel(selected.serviceDate)} />
                  </div>
                </div>
                <div className="detail-section pdf-section">
                  <div className="section-title-row"><div><h3>Original invoice</h3><p>Compare the source document with extracted fields.</p></div><a className="text-link" href={`/invoices/${selected.sourceFile}`} target="_blank" rel="noreferrer">Open full PDF <ExternalLink size={13} /></a></div>
                  <iframe className="pdf-frame" title={`Original invoice ${selected.invoiceNumber ?? selected.sourceFile}`} src={`/invoices/${selected.sourceFile}#toolbar=0&navpanes=0`} />
                </div>
              </div>

              <div className="detail-section checks-section">
                <div className="section-title-row"><div><h3>Automated checks</h3><p>Decision rules run independently of invoice text.</p></div><span className="checks-count">{selected.ruleResults.filter((item) => item.status === "pass").length}/{selected.ruleResults.length} passed</span></div>
                <div className="rule-list">
                  {selected.ruleResults.map((result) => (
                    <div className={`rule-row rule-${result.status}`} key={`${result.key}-${result.label}`}>
                      <span className="rule-icon">{ruleIcon(result.status)}</span>
                      <div><strong>{result.label}</strong><p>{result.reason}</p></div>
                      <span className="rule-status-label">{result.status === "pass" ? "Passed" : result.status === "fail" ? "Failed" : "Unknown"}</span>
                    </div>
                  ))}
                </div>
              </div>

              {selected.lineItems.length > 0 && (
                <div className="detail-section line-items-section">
                  <div className="section-title-row"><div><h3>Line items</h3><p>Recomputed total: <strong>{money(selected.recomputedTotal)}</strong></p></div></div>
                  <div className="line-table-wrap"><table className="line-table"><thead><tr><th>Description</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead><tbody>
                    {selected.lineItems.map((line, index) => <tr key={`${selected.invoiceId}-${index}`}><td>{line.description}</td><td>{line.quantity ?? "—"}</td><td>{money(line.unitPrice)}</td><td>{money(line.amount)}</td></tr>)}
                  </tbody></table></div>
                </div>
              )}

              {selected.printedNotes && !selected.suspiciousText && <div className="detail-section"><h3>Invoice notes</h3><p>{selected.printedNotes}</p></div>}

              {selected.suspiciousText && <div className="untrusted-note"><div><ShieldAlert size={16} /><strong>Untrusted text found in invoice</strong><span>Retained as source evidence; ignored by payment rules.</span></div><blockquote>{selected.suspiciousText}</blockquote></div>}

              {selected.latestReview && <div className={`review-outcome review-${selected.latestReview.action}`}><CheckCircle2 size={17} /><div><strong>{selected.latestReview.action === "release" ? "Released from hold by reviewer" : "Rejected by reviewer"}</strong><span>{selected.latestReview.reviewerId} · {new Date(selected.latestReview.createdAt).toLocaleString()}</span>{selected.latestReview.note && <p>{selected.latestReview.note}</p>}<small>No payment was sent.</small></div></div>}

              {selected.decision === "hold" && !selected.latestReview && (
                <div className="review-actions">
                  <div className="review-action-heading"><div><h3>Human review</h3><p>Recording a release does not send a payment.</p></div><LockKeyhole size={17} /></div>
                  {reviewerAccessDenied ? (
                    <div className="notice notice-warn compact"><AlertCircle size={16} />This account is not on the reviewer list. Ask the project owner to grant access.</div>
                  ) : reviewer && dataSource === "Supabase" ? (
                    <>
                      <label className="note-label" htmlFor="review-note">Review note <span>Optional · max 500 characters</span></label>
                      <textarea id="review-note" value={note} onChange={(event) => setDraftNotes({ ...draftNotes, [selected.invoiceId]: event.target.value })} maxLength={500} rows={2} placeholder="What evidence did you verify?" />
                      {actionError && <p className="action-error" role="alert">{actionError}</p>}
                      {actionMessage && <p className="action-success" role="status">{actionMessage}</p>}
                      <div className="action-buttons"><button className="button button-outline-danger" disabled={busy} onClick={() => void recordReview("reject")}>{busy ? "Saving…" : "Reject invoice"}</button><button className="button button-primary" disabled={busy} onClick={() => void recordReview("release")}>{busy ? "Saving…" : "Release hold"}</button></div>
                      <p className="signed-in-as"><ShieldCheck size={14} /> Action will be recorded as {reviewer.email ?? reviewer.id} with server timestamp.</p>
                    </>
                  ) : reviewer ? (
                    <div className="notice notice-warn compact"><AlertCircle size={16} />Seed the Supabase tables before recording reviewer actions.</div>
                  ) : (
                    <div className="sign-in-prompt"><span><LockKeyhole size={16} /> Sign in with an invited reviewer account to record an action.</span><Link href="/login" className="button button-primary">Reviewer sign in <ArrowUpRight size={15} /></Link></div>
                  )}
                </div>
              )}

              <div className="detail-footer"><span>Source: {selected.sourceFile}</span><a href={`/invoices/${selected.sourceFile}`} target="_blank" rel="noreferrer">View original document <ArrowUpRight size={13} /></a></div>
            </section>
          ) : <div className="detail-panel empty-detail">Select an invoice to review its extracted fields and checks.</div>}
        </section>

        <footer className="page-footer"><span><ShieldCheck size={15} /> Review workflow only · no payment provider connected</span><span>Sample data · as of {dateLabel(asOfDate)}</span></footer>
      </div>
    </main>
  );
}

function SummaryCard({ label, value, caption, icon, tone }: { label: string; value: number; caption: string; icon: ReactNode; tone: string }) {
  return <div className="summary-card"><span className={`summary-icon summary-${tone}`}>{icon}</span><div><span className="summary-label">{label}</span><strong className="summary-value">{value}</strong><small>{caption}</small></div></div>;
}

function FilterTab({ label, value, count, selected, onSelect }: { label: string; value: Filter; count: number; selected: boolean; onSelect: (value: Filter) => void }) {
  return <button className={`filter-tab ${selected ? "active" : ""}`} onClick={() => onSelect(value)} role="tab" aria-selected={selected}>{label}<span>{count}</span></button>;
}

function Detail({ label, value, subvalue }: { label: string; value: string; subvalue?: string }) {
  return <div className="detail-item"><span>{label}</span><strong>{value}</strong>{subvalue && <small>{subvalue}</small>}</div>;
}
