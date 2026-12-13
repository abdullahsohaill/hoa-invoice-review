"""Check the shipped Option B outputs against the invitation ZIP and reviewed decisions.

Run with Python 3 and pypdf, passing the original ZIP as the only argument.
"""
import csv
import hashlib
import io
import json
import re
import sys
from datetime import datetime
from decimal import Decimal
from pathlib import Path
from zipfile import ZipFile

from pypdf import PdfReader

ROOT = Path(__file__).resolve().parents[1]
RULES = set("work_order right_vendor right_association work_complete amount_within_approval arithmetic insurance duplicate payment_change untrusted_text".split())
# Human-readable expectations from the printed invoices and directory crosswalk.
# Each row gives the canonical vendor, billed HOA, order, outcome, failed and unknown rules.
EXPECTED = [
    ("v07", "CO-02", "1004", "approve", "", ""),
    ("v04", "HL-04", "1007", "hold", "payment_change", ""),
    ("v03", "SM-03", "", "hold", "insurance", "work_order right_vendor right_association work_complete amount_within_approval"),
    ("v01", "PV-01", "1001", "approve", "", ""),
    ("v13", "SM-03", "1006", "hold", "arithmetic", ""),
    ("v16", "SM-03", "1009", "hold", "work_complete", "insurance"),
    ("v08", "HL-04", "1003", "approve", "", ""),
    ("v06", "PV-01", "1002", "hold", "right_vendor", ""),
    ("v07", "CO-02", "1004", "reject", "duplicate", ""),
    ("v10", "WB-05", "1008", "approve", "", ""),
    ("v05", "PV-01", "1002", "approve", "", ""),
    ("v15", "PV-01", "1010", "hold", "right_association", ""),
    ("v12", "WB-05", "1005", "hold", "amount_within_approval", ""),
]


def check(actual, expected, location):
    if actual != expected:
        raise ValueError(f"{location}: expected {expected!r}, got {actual!r}")


def money(value):
    return Decimal(str(value).replace("$", "").replace(",", "").strip())


def verify(archive):
    with (ROOT / "invoice_decisions.csv").open(newline="") as stream:
        records = list(csv.DictReader(stream))
    snapshot = json.loads((ROOT / "data/processed/invoice_decisions.json").read_text())
    check(snapshot["asOfDate"], "2026-11-01", "processing date")
    check(len(records), 13, "CSV rows")
    check(len(snapshot["invoices"]), 13, "JSON rows")
    paths = [name for name in archive.namelist()
             if name.startswith(("hoa_case_study/shared/", "hoa_case_study/option_b_invoices/"))
             and name.endswith((".csv", ".pdf"))]
    check(len(paths), 16, "source inventory")
    check(archive.testzip(), None, "ZIP integrity")
    for name in paths:
        check((ROOT / "data/raw" / name.split("/", 1)[1]).read_bytes() == archive.read(name), True, name)
    order_rows = csv.DictReader(io.StringIO(archive.read("hoa_case_study/option_b_invoices/work_orders.csv").decode()))
    orders = {r["work_order_id"]: r for r in order_rows}
    lines_count = 0
    for index, (record, stored, expected) in enumerate(zip(records, snapshot["invoices"], EXPECTED), 1):
        vendor, hoa, wo, decision, failed, unknown = expected
        name = f"inv_{index:02}.pdf"
        source = archive.read("hoa_case_study/option_b_invoices/invoices/" + name)
        order = "WO-" + wo if wo else ""
        def eq(actual, expected_value, field):
            check(actual, expected_value, f"{name}/{field}")
        eq((ROOT / "public/invoices" / name).read_bytes() == source, True, "served PDF")
        eq(stored["sourceSha256"], hashlib.sha256(source).hexdigest(), "source hash")
        for field, value in dict(source_file=name, vendor_id=vendor, bill_to_association=hoa,
                                 work_order=order, decision=decision, duplicate_of="inv_01" if index == 9 else "").items():
            eq(record[field], value, field)
        eq(stored["invoiceId"], name[:-4], "JSON ID")
        eq(stored["decision"], decision, "JSON decision")
        eq(record["reason"].strip() != "", True, "decision reason")
        eq(record["reason"], stored["decisionReason"], "reason parity")
        results = json.loads(record["rule_results"])
        eq(len(results), 10, "rule count")
        eq({r["key"] for r in results}, RULES, "rule names")
        eq(results, stored["ruleResults"], "JSON rules")
        eq(record["failed_or_unknown_rules"], "; ".join(
            f"{r['label']} [{r['status']}]" for r in results if r["status"] != "pass"
        ), "exception summary")
        eq(len(record["reason"].splitlines()), 1, "one-line reason")
        for rule in results:
            key = rule["key"]
            status = "fail" if key in failed.split() else "unknown" if key in unknown.split() else "pass"
            eq(rule["status"], status, key)
            eq(bool(rule["reason"].strip()), True, f"{key} reason")
        eq(record["approved_amount"], f"{money(orders[order]['approved_amount']):.2f}" if order else "", "order ceiling")
        page = PdfReader(io.BytesIO(source)).pages[0].extract_text()
        # pypdf exposes these three source layouts in drawing order, independently of PDF.js.
        pdf_lines = [s.strip() for s in page.splitlines() if s.strip()]
        eq(record["vendor"], pdf_lines[0], "printed name")
        eq(record["invoice_number"], re.search(r"Invoice #: (.+)", page)[1].strip(), "printed number")
        eq(record["bill_to_name"], re.search(r"Bill to: (.+)", page)[1].strip(), "printed bill-to")
        def iso_date(text):
            for fmt in ("%m/%d/%Y", "%Y-%m-%d", "%b %d, %Y", "%d-%b-%Y"):
                try:
                    return datetime.strptime(text.strip(), fmt).date().isoformat()
                except ValueError:
                    continue
            raise ValueError(f"{name}: unreadable date {text!r}")
        eq(record["invoice_date"], iso_date(re.search(r"Invoice date: (.+)", page)[1]), "printed invoice date")
        service = ["2026-10-20", "", "2026-10-20", "2026-10-01", "2026-10-05", "",
                   "2026-10-09", "", "2026-10-20", "2026-10-16", "2026-10-08", "2026-10-22", "2026-10-15"]
        eq(record["service_date"], service[index - 1], "printed service date")
        eq(stored["vendorEmail"].lower() in page.lower(), True, "printed vendor email")
        eq(stored["vendorPhone"] in page, True, "printed vendor phone")
        eq(record["work_order_reference"], order, "printed reference normalized")
        start = pdf_lines.index("Amount") + 1
        end = pdf_lines.index("TOTAL DUE")
        pdf_items = pdf_lines[start:end]
        exported = json.loads(record["line_items"])
        eq(exported, stored["lineItems"], "line item parity")
        eq(len(pdf_items), len(exported) * 4, "printed table size")
        total = Decimal(0)
        for i, row in enumerate(exported):
            desc, qty, rate, amount = pdf_items[4*i:4*i+4]
            eq(row["description"], desc, f"line {i+1} description")
            eq([money(row[k]) for k in ("quantity", "unitPrice", "amount")], list(map(money, (qty, rate, amount))), f"line {i+1} values")
            eq(money(qty) * money(rate), money(amount), f"line {i+1} multiplication")
            total += money(amount)
        eq(total, money(record["recomputed_total"]), "recomputed total")
        eq(money(pdf_lines[end+1]), money(record["stated_total"]), "printed total")
        notes = [s for s in pdf_lines[:start] if "RESENT" in s] + pdf_lines[end+2:-1]
        eq(record["invoice_notes"], " ".join(notes), "printed notes")
        lines_count += len(exported)
    check(lines_count, 23, "total line items")
    print("Verified 16 archive inputs, 13 served PDFs, 23 line items, 130 rule results and all 13 decisions.")


if __name__ == "__main__":
    with ZipFile(sys.argv[1]) as pack:
        verify(pack)
