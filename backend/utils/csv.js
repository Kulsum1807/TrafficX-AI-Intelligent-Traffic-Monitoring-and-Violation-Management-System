// CSV cell escaping. Cells starting with = + - @ are prefixed with ' so spreadsheet
// apps do not execute them as formulas (CSV injection).
export function csvCell(value) {
  if (value === null || value === undefined) return "";
  let s = value instanceof Date ? value.toISOString() : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export const csvRow = (cells) => cells.map(csvCell).join(",") + "\n";
