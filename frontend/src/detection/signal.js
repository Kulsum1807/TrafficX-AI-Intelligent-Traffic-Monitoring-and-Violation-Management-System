// Reads a traffic-light colour from the video by sampling pixels.
// region: normalised { x, y, w, h }. Returns "red" | "green" | "unknown".

let scratch;

export function sampleSignal(video, region) {
  if (!video.videoWidth) return "unknown";
  scratch ||= document.createElement("canvas");
  const sw = 24;
  const sh = 24;
  scratch.width = sw;
  scratch.height = sh;
  const ctx = scratch.getContext("2d", { willReadFrequently: true });
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  try {
    ctx.drawImage(video, region.x * vw, region.y * vh, Math.max(2, region.w * vw), Math.max(2, region.h * vh), 0, 0, sw, sh);
    const { data } = ctx.getImageData(0, 0, sw, sh);
    let red = 0;
    let green = 0;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      if (r > 150 && r > g * 1.8 && r > b * 1.8) red++;
      else if (g > 140 && g > r * 1.3 && g > b * 1.0) green++;
    }
    if (red >= 4 && red > green * 1.5) return "red";
    if (green >= 4 && green > red * 1.5) return "green";
  } catch {
    /* tainted canvas or video not ready */
  }
  return "unknown";
}
