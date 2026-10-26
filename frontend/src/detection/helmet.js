// Helmet detection with a small image classifier you train yourself
// (Teachable Machine -> export "TensorFlow.js" -> put the 3 files in
// frontend/public/models/helmet/). For every rider on a motorcycle we crop the
// head and ask the classifier "helmet" or "no helmet".
// If the model files are missing the rest of the system works normally.

const BASE = "/models/helmet/";

// Which output is the "no helmet" class? Uses the labels from metadata.json.
export function findNoHelmetIndex(labels) {
  if (!Array.isArray(labels) || labels.length === 0) return -1;
  const no = labels.findIndex((l) => /(^|[^a-z])(no|without|bare)([^a-z]|$)|nohelmet/i.test(String(l)));
  if (no >= 0) return no;
  // Two classes where exactly one mentions "helmet" without a negation: the other is "no helmet"
  if (labels.length === 2) {
    const yes = labels.findIndex((l) => /helmet/i.test(String(l)));
    if (yes >= 0) return 1 - yes;
  }
  return -1;
}

async function isJson(url) {
  try {
    const res = await fetch(url);
    // Vite/SPA servers answer 200 with index.html for missing files, so check the type too.
    return res.ok && (res.headers.get("content-type") || "").includes("json") ? res : null;
  } catch {
    return null;
  }
}

export async function loadHelmetModel(tf) {
  if (!(await isJson(BASE + "model.json"))) return null;
  const model = await tf.loadLayersModel(BASE + "model.json");
  const metaRes = await isJson(BASE + "metadata.json");
  const labels = metaRes ? (await metaRes.json()).labels : null;
  let noIdx = findNoHelmetIndex(labels);
  if (noIdx < 0) {
    console.warn('[helmet] could not tell which class is "no helmet". Name your classes "helmet" and "no_helmet". Assuming the 2nd class.');
    noIdx = 1;
  }
  const shape = model.inputs[0].shape; // [null, h, w, 3]
  return { tf, model, noIdx, size: [shape[1] || 224, shape[2] || 224], labels };
}

// Probability (0..1) that the batch input [1,h,w,3], scaled to -1..1, shows NO helmet.
export async function noHelmetProbability(h, input) {
  const out = h.model.predict(input);
  const data = await out.data();
  out.dispose();
  return data[h.noIdx] ?? 0;
}

// Normalised head region of a person box (top of the body).
export function headRegion(person) {
  return { x: person.x + person.w * 0.05, y: person.y, w: person.w * 0.9, h: person.h * 0.38 };
}

let scratch;
export async function classifyHead(h, video, person) {
  const r = headRegion(person);
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const [H, W] = h.size;
  scratch ||= document.createElement("canvas");
  scratch.width = W;
  scratch.height = H;
  const ctx = scratch.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(video, Math.max(0, r.x * vw), Math.max(0, r.y * vh), Math.max(2, r.w * vw), Math.max(2, r.h * vh), 0, 0, W, H);
  const input = h.tf.tidy(() => h.tf.browser.fromPixels(scratch).toFloat().div(127.5).sub(1).expandDims(0));
  try {
    return await noHelmetProbability(h, input);
  } finally {
    input.dispose();
  }
}
