"""Check the shipped Option B outputs against the invitation ZIP and reviewed decisions.

Run with Python 3 and scripts/requirements-verification.txt, passing the original ZIP.
"""
import argparse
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


def normalize_space(value):
    return " ".join(value.split())


def parse_printed_date(value):
    for fmt in ("%m/%d/%Y", "%Y-%m-%d", "%b %d, %Y", "%d-%b-%Y"):
        try:
            return datetime.strptime(value.strip(), fmt).date().isoformat()
        except ValueError:
            continue
    raise ValueError(f"Unrecognized printed date: {value!r}")


def service_date_from_page(page):
    range_match = re.search(
        r"Emergency response\s+(\d{1,2}/\d{1,2}/\d{4})\s*[-–]\s*(\d{1,2}/\d{1,2}/\d{4})",
        page,
        re.IGNORECASE,
    )
    if range_match:
        return parse_printed_date(range_match.group(2))
    match = re.search(
        r"(?:job completed|service date|serviced|work completed|completed|installed)\s*:?\s*"
        r"(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/-]\d{1,2}[/-]\d{4}|"
        r"\d{1,2}[-\s]+[A-Za-z]{3,9}[-,\s]+\d{4}|[A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4})",
        page,
        re.IGNORECASE,
    )
    return parse_printed_date(match.group(1)) if match else ""


def line_items_from_page(page, name):
    lines = [line.strip() for line in page.splitlines() if line.strip()]
    header_index = next(
        (i for i, line in enumerate(lines)
         if re.fullmatch(r"Description\s+Qty\s+Rate\s+Amount", line, re.IGNORECASE)),
        None,
    )
    total_index = next((i for i, line in enumerate(lines) if line.startswith("TOTAL DUE")), None)
    if header_index is None or total_index is None or total_index <= header_index:
        raise ValueError(f"{name}: could not find invoice table boundaries")

    pattern = re.compile(
        r"^(?P<description>.*?)\s+(?P<quantity>\d+(?:\.\d+)?)\s+"
        r"(?P<rate>\$[\d,]+\.\d{2})\s+(?P<amount>\$[\d,]+\.\d{2})$"
    )
    extracted = []
    for line in lines[header_index + 1:total_index]:
        match = pattern.fullmatch(line)
        if not match:
            raise ValueError(f"{name}: unrecognized printed line item {line!r}")
        extracted.append({
            "description": normalize_space(match.group("description")),
            "quantity": money(match.group("quantity")),
            "unitPrice": money(match.group("rate")),
            "amount": money(match.group("amount")),
        })
    return lines, header_index, total_index, extracted


def printed_notes(lines, total_index):
    resend = [line for line in lines[:total_index] if "RESENT" in line.upper()]
    footer = []
    for line in lines[total_index + 1:]:
        if line.lower() == "thank you for your business.":
            break
        footer.append(line)
    return normalize_space(" ".join(resend + footer))


def verify(archive, csv_path, json_path):
    with csv_path.open(newline="") as stream:
        records = list(csv.DictReader(stream))
    snapshot = json.loads(json_path.read_text())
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
        pdf_lines, header_index, total_index, pdf_items = line_items_from_page(page, name)
        # Some PDFs put the word INVOICE and address on the vendor line, so
        # compare the parsed name as a prefix instead of assuming one line is one field.
        eq(pdf_lines[0].startswith(record["vendor"]), True, "printed vendor")
        eq(record["invoice_number"], re.search(r"Invoice #: (.*?)\s+Invoice date:", page)[1].strip(), "printed number")
        eq(record["bill_to_name"], re.search(r"Bill to: ([^\n]+)", page)[1].strip(), "printed bill-to")
        invoice_date = re.search(r"Invoice date: ([^\n]+)", page)
        eq(record["invoice_date"], parse_printed_date(invoice_date[1]), "printed invoice date")
        eq(record["service_date"], service_date_from_page(page), "printed service date")
        eq(stored["vendorEmail"].lower() in page.lower(), True, "printed vendor email")
        printed_phone = re.sub(r"\D", "", stored["vendorPhone"] or "")
        page_phone = re.sub(r"\D", "", page)
        eq(bool(printed_phone) and printed_phone in page_phone, True, "printed vendor phone")
        reference = re.search(r"(?:Work\s*Order|Ref)\s*:?\s*(WO[- ]?\d+|\d{3,})", page, re.IGNORECASE)
        normalized_reference = ""
        if reference:
            digits = re.search(r"\d+", reference.group(1))[0]
            normalized_reference = f"WO-{digits}"
        eq(record["work_order_reference"], normalized_reference, "printed reference normalized")
        exported = json.loads(record["line_items"])
        eq(exported, stored["lineItems"], "line item parity")
        eq(len(pdf_items), len(exported), "printed table size")
        total = Decimal(0)
        for i, row in enumerate(exported):
            source_line = pdf_items[i]
            eq(normalize_space(row["description"]), source_line["description"], f"line {i+1} description")
            values = [money(row[k]) for k in ("quantity", "unitPrice", "amount")]
            eq(values, [source_line[key] for key in ("quantity", "unitPrice", "amount")], f"line {i+1} values")
            eq(source_line["quantity"] * source_line["unitPrice"], source_line["amount"], f"line {i+1} multiplication")
            total += source_line["amount"]
        eq(total, money(record["recomputed_total"]), "recomputed total")
        total_match = re.search(r"TOTAL DUE\s+(\$[\d,]+\.\d{2})$", pdf_lines[total_index])
        if not total_match:
            raise ValueError(f"{name}: could not parse printed total")
        eq(money(total_match.group(1)), money(record["stated_total"]), "printed total")
        eq(normalize_space(record["invoice_notes"]), printed_notes(pdf_lines, total_index), "printed notes")
        lines_count += len(exported)
    check(lines_count, 23, "total line items")
    print("Verified 16 archive inputs, 13 served PDFs, 23 line items, 130 rule results and all 13 decisions.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path, help="original hoa_case_study.zip")
    parser.add_argument("--csv", type=Path, default=ROOT / "invoice_decisions.csv")
    parser.add_argument("--json", type=Path, default=ROOT / "data/processed/invoice_decisions.json")
    args = parser.parse_args()
    with ZipFile(args.archive) as pack:
        verify(pack, args.csv, args.json)
