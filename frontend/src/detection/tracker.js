// Lightweight multi-object tracker (IoU + centroid fallback), no dependencies.
// Boxes are normalised: { x, y, w, h } in 0..1 of the video frame.
// The reference point used for rules is the bottom-centre of the box
// (where the vehicle touches the road).

export function iou(a, b) {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w);
  const y2 = Math.min(a.y + a.h, b.y + b.h);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const union = a.w * a.h + b.w * b.h - inter;
  return union > 0 ? inter / union : 0;
}

const groupOf = (cls) => (cls === "motorcycle" ? "bike" : "vehicle");

export class Tracker {
  constructor({ iouThreshold = 0.15, maxDist = 0.12, maxMissed = 5, historyLen = 40 } = {}) {
    this.iouThreshold = iouThreshold;
    this.maxDist = maxDist;
    this.maxMissed = maxMissed;
    this.historyLen = historyLen;
    this.reset();
  }

  reset() {
    this.nextId = 1;
    this.tracks = [];
  }

  // dets: [{ cls, score, box }]   t: video time in seconds
  update(dets, t) {
    const pairs = [];
    this.tracks.forEach((tr, i) => {
      dets.forEach((d, j) => {
        if (groupOf(d.cls) !== groupOf(tr.cls)) return;
        const o = iou(tr.box, d.box);
        const dist = Math.hypot(tr.px - (d.box.x + d.box.w / 2), tr.py - (d.box.y + d.box.h));
        let score = -1;
        if (o >= this.iouThreshold) score = o + 1;
        else if (dist < this.maxDist) score = 1 - dist / this.maxDist;
        if (score > 0) pairs.push({ i, j, score });
      });
    });
    pairs.sort((a, b) => b.score - a.score);

    const usedTracks = new Set();
    const usedDets = new Set();
    for (const { i, j } of pairs) {
      if (usedTracks.has(i) || usedDets.has(j)) continue;
      usedTracks.add(i);
      usedDets.add(j);
      this._apply(this.tracks[i], dets[j], t);
    }

    dets.forEach((d, j) => {
      if (usedDets.has(j)) return;
      const tr = {
        id: this.nextId++,
        cls: d.cls,
        score: d.score,
        box: d.box,
        px: d.box.x + d.box.w / 2,
        py: d.box.y + d.box.h,
        history: [],
        hits: 0,
        missed: 0,
        firstT: t,
        lastT: t,
        updated: true,
      };
      this._apply(tr, d, t);
      this.tracks.push(tr);
    });

    this.tracks.forEach((tr, i) => {
      if (!usedTracks.has(i) && tr.lastT !== t) {
        tr.missed++;
        tr.updated = false;
      }
    });
    this.tracks = this.tracks.filter((tr) => tr.missed <= this.maxMissed);

    return this.tracks.filter((tr) => tr.updated);
  }

  _apply(tr, d, t) {
    tr.cls = d.cls;
    tr.score = d.score;
    tr.box = d.box;
    tr.px = d.box.x + d.box.w / 2;
    tr.py = d.box.y + d.box.h;
    tr.hits++;
    tr.missed = 0;
    tr.lastT = t;
    tr.updated = true;
    tr.history.push({ t, x: tr.px, y: tr.py });
    if (tr.history.length > this.historyLen) tr.history.shift();
  }
}
