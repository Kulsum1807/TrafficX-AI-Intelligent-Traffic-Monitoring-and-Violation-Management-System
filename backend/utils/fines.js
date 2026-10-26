// Demo fine amounts in INR. These are EDITABLE DEFAULTS, not legal advice:
// set FINES_JSON in .env (e.g. {"red_light":5000,"no_helmet":1000}) to match
// the rules that apply where you operate.
export const DEFAULT_FINES = {
  red_light: 5000,
  wrong_side: 5000,
  overspeeding: 2000,
  triple_riding: 1000,
  no_helmet: 1000,
  stop_line: 500,
  distracted_driving: 1000,
  no_plate: 500,
};

export function fineFor(type, env = process.env) {
  let table = DEFAULT_FINES;
  if (env.FINES_JSON) {
    try {
      table = { ...DEFAULT_FINES, ...JSON.parse(env.FINES_JSON) };
    } catch {
      /* ignore bad JSON, use defaults */
    }
  }
  return Number(table[type]) || 500;
}
