export function parseMoney(value: string | null | undefined): number | null {
  if (!value) return null;
  const input = value.trim();
  if (!/^\$?\s*(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(input)) return null;
  const clean = input.replace(/[$,\s]/g, "");
  const parsed = Number(clean);
  return Number.isFinite(parsed) ? Math.round((parsed + Number.EPSILON) * 100) / 100 : null;
}

export function normalizeDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const input = value.trim().replace(/,$/, "");
  const iso = input.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (iso) return validIso(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const numeric = input.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (numeric) return validIso(Number(numeric[3]), Number(numeric[1]), Number(numeric[2]));
  const monthName = input.match(/^(\d{1,2})[-\s]+([A-Za-z]{3,9})[-,\s]+(\d{4})$/);
  const monthNameFirst = input.match(/^([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})$/);
  const months = new Map([
    ["jan", 1], ["feb", 2], ["mar", 3], ["apr", 4], ["may", 5], ["jun", 6],
    ["jul", 7], ["aug", 8], ["sep", 9], ["oct", 10], ["nov", 11], ["dec", 12],
  ]);
  if (monthName) {
    const month = months.get(monthName[2].slice(0, 3).toLowerCase());
    if (month) return validIso(Number(monthName[3]), month, Number(monthName[1]));
  }
  if (monthNameFirst) {
    const month = months.get(monthNameFirst[1].slice(0, 3).toLowerCase());
    if (month) return validIso(Number(monthNameFirst[3]), month, Number(monthNameFirst[2]));
  }
  return null;
}

function validIso(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}
