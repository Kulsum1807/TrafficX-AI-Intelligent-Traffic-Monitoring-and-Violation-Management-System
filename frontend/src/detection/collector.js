// Collects rider-head crops from your own footage to train the helmet model.
// Start collecting on a camera, let it run, then download the zip and sort the
// images into two folders (helmet / no_helmet) for Teachable Machine.

const MAX_CROPS = 400;

export function createCollector() {
  return { on: false, crops: [], lastAt: 0, n: 0 };
}

export function cropHead(video, person) {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const x = Math.max(0, (person.x + person.w * 0.05) * vw);
  const y = Math.max(0, person.y * vh);
  const w = Math.min(vw - x, person.w * 0.9 * vw);
  const h = Math.min(vh - y, person.h * 0.38 * vh);
  if (w < 24 || h < 24) return null; // too small to be useful for training
  const scale = Math.min(1, 224 / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.round(w * scale);
  c.height = Math.round(h * scale);
  c.getContext("2d").drawImage(video, x, y, w, h, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.9);
}

export async function downloadZip(camId, crops) {
  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();
  const folder = zip.folder("rider-heads");
  crops.forEach((dataUrl, i) => {
    folder.file(`${camId}-${String(i + 1).padStart(4, "0")}.jpg`, dataUrl.split(",")[1], { base64: true });
  });
  zip.file("README.txt", "Sort these into two folders named 'helmet' and 'no_helmet', then upload each folder as a class in Teachable Machine (Image Project).\n");
  const blob = await zip.generateAsync({ type: "blob" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${camId}-rider-heads.zip`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

export { MAX_CROPS };
