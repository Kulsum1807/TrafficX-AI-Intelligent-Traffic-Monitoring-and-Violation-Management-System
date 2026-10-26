// Turns noisy OCR text into a valid Indian number plate, or null.
// Pure functions (no DOM) so they can be tested in Node.

const STATE_CODES = new Set(
  "AN AP AR AS BR CH CG DD DL DN GA GJ HP HR JH JK KA KL LA LD MH ML MN MP MZ NL OD OR PB PY RJ SK TN TR TS UK UP WB".split(" ")
);

const TO_LETTER = { 0: "O", 1: "I", 2: "Z", 5: "S", 6: "G", 8: "B" };
const TO_DIGIT = { O: "0", Q: "0", D: "0", I: "1", L: "1", Z: "2", S: "5", G: "6", B: "8" };

const isLetter = (c) => c >= "A" && c <= "Z";
const isDigit = (c) => c >= "0" && c <= "9";

function coerce(chars, pattern) {
  let out = "";
  for (let i = 0; i < pattern.length; i++) {
    const c = chars[i];
    if (pattern[i] === "L") {
      if (isLetter(c)) out += c;
      else if (TO_LETTER[c]) out += TO_LETTER[c];
      else return null;
    } else {
      if (isDigit(c)) out += c;
      else if (TO_DIGIT[c]) out += TO_DIGIT[c];
      else return null;
    }
  }
  return out;
}

// e.g. GJ01AB1234 (LLDDLLDDDD), GJ01A1234 (LLDDLDDDD), MH12ABC1234
const PATTERNS = ["LLDDLLDDDD", "LLDDLDDDD", "LLDDLLLDDDD"];

export function parsePlate(raw) {
  if (!raw) return null;
  const clean = String(raw).toUpperCase().replace(/[^A-Z0-9]/g, "");
  for (const pattern of PATTERNS) {
    for (let start = 0; start + pattern.length <= clean.length; start++) {
      const candidate = coerce(clean.slice(start, start + pattern.length), pattern);
      if (candidate && STATE_CODES.has(candidate.slice(0, 2))) return candidate;
    }
  }
  return null;
}
