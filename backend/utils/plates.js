// Deterministic pool of demo plates per vehicle type.
// The first two plates of every pool are "habitual offenders": they are picked
// far more often, so the repeat-offender score has real data to work with.
// Remove this file's use in the simulator once real ANPR output is flowing.

function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildPool(seed, size) {
  const rand = mulberry32(seed);
  const plates = new Set();
  while (plates.size < size) {
    const rto = String(1 + Math.floor(rand() * 5)).padStart(2, "0");
    const letters = Array.from({ length: 2 }, () =>
      String.fromCharCode(65 + Math.floor(rand() * 26))
    ).join("");
    const num = String(1000 + Math.floor(rand() * 9000));
    plates.add(`GJ${rto}${letters}${num}`);
  }
  return [...plates];
}

const POOLS = {
  motorcycle: buildPool(11, 14),
  car: buildPool(22, 14),
  auto: buildPool(33, 8),
  bus: buildPool(44, 6),
  truck: buildPool(55, 6),
};

export function pickPlate(vehicleType = "car") {
  const r = Math.random();
  if (r < 0.1) return null; // plate unreadable / missing
  const pool = POOLS[vehicleType] || POOLS.car;
  if (r < 0.45) return pool[Math.floor(Math.random() * 2)]; // habitual offenders
  return pool[2 + Math.floor(Math.random() * (pool.length - 2))];
}
