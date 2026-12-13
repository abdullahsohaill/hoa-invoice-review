// These layouts put terms and service notes after the total. A resend notice
// may instead appear in the header. Keep the original PDF text for other layouts.
export function printedNotes(rawText: string): string | null {
  const lines = rawText.split("\n").map(line => line.replace(/\s*\|\s*/g, " ").trim());
  const total = lines.findIndex(line => /^total\s+(due|amount)\b/i.test(line));
  const notices = lines.slice(0, total < 0 ? lines.length : total)
    .filter(line => /\b(?:resent|second notice)\b/i.test(line));
  const footer = total < 0 ? [] : lines.slice(total + 1)
    .filter(line => line && !/^thank you for your business\.?$/i.test(line));
  return [...notices, ...footer].join(" ") || null;
}
