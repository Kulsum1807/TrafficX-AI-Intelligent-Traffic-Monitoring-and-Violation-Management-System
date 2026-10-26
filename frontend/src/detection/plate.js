// Number-plate reading with Tesseract.js (OCR in the browser, no Python).
// There is no dedicated plate-detector model here: we crop the lower part of
// a tracked vehicle, enhance it, OCR it, and accept the result only if it
// parses as a valid Indian plate (valid state code + format). Repeated reads
// of the same vehicle are voted on in the engine. Works best when the vehicle
// is large in frame and the plate is facing the camera; low-resolution CCTV
// footage will often yield nothing, and that is reported honestly as null.

import { parsePlate } from "./plateParse.js";

let workerPromise = null;

export function loadPlateReader() {
  if (!workerPromise) {
    workerPromise = (async () => {
      const { createWorker } = await import("tesseract.js");
      const worker = await createWorker("eng");
      await worker.setParameters({
        tessedit_char_whitelist: "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789",
        tessedit_pageseg_mode: "11", // sparse text: find text anywhere in the crop
      });
      return worker;
    })().catch((err) => {
      workerPromise = null;
      throw err;
    });
  }
  return workerPromise;
}

// Normalised box -> plate search region (lower part of the vehicle).
export function plateRegion(box, cls) {
  const bike = cls === "motorcycle";
  return {
    x: box.x + box.w * (bike ? 0.1 : 0.12),
    y: box.y + box.h * (bike ? 0.55 : 0.58),
    w: box.w * (bike ? 0.8 : 0.76),
    h: box.h * (bike ? 0.45 : 0.42),
  };
}

function enhance(canvas) {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data;
  let min = 255;
  let max = 0;
  for (let i = 0; i < d.length; i += 4) {
    const g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    d[i] = d[i + 1] = d[i + 2] = g;
    if (g < min) min = g;
    if (g > max) max = g;
  }
  const range = Math.max(1, max - min);
  for (let i = 0; i < d.length; i += 4) {
    const v = ((d[i] - min) / range) * 255;
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  ctx.putImageData(img, 0, 0);
}

// Returns { plate, confidence } where plate may be null.
export async function readPlate(video, region) {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const sx = Math.max(0, region.x * vw);
  const sy = Math.max(0, region.y * vh);
  const sw = Math.min(vw - sx, region.w * vw);
  const sh = Math.min(vh - sy, region.h * vh);
  if (sw < 24 || sh < 12) return { plate: null, confidence: 0 };

  const scale = Math.min(6, Math.max(1, 420 / sw));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(sw * scale);
  canvas.height = Math.round(sh * scale);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  enhance(canvas);

  const worker = await loadPlateReader();
  const { data } = await worker.recognize(canvas);
  return { plate: parsePlate(data.text), confidence: Math.round(data.confidence || 0) / 100 };
}
