// Per-camera detection setup, stored in the browser (localStorage).
import { DEFAULT_RULES, DEFAULT_SPEED } from "./rules.js";

const key = (id) => `trafficCalib:${id}`;

export const DEFAULT_CALIB = {
  line: null, // [[x1,y1],[x2,y2]] normalised stop line
  signal: null, // [x,y] normalised point on the traffic light
  direction: "down", // direction normal traffic moves across the frame
  speed: { ...DEFAULT_SPEED }, // two lines + real distance + limit for over-speeding
  rules: { ...DEFAULT_RULES },
};

export function loadCalib(id) {
  try {
    const saved = JSON.parse(localStorage.getItem(key(id)) || "null");
    return saved
      ? { ...DEFAULT_CALIB, ...saved, rules: { ...DEFAULT_RULES, ...(saved.rules || {}) }, speed: { ...DEFAULT_SPEED, ...(saved.speed || {}) } }
      : { ...DEFAULT_CALIB, rules: { ...DEFAULT_RULES }, speed: { ...DEFAULT_SPEED } };
  } catch {
    return { ...DEFAULT_CALIB, rules: { ...DEFAULT_RULES }, speed: { ...DEFAULT_SPEED } };
  }
}

export function saveCalib(id, calib) {
  try {
    localStorage.setItem(key(id), JSON.stringify(calib));
  } catch {
    /* storage full or blocked: setup just won't persist */
  }
}

// ---- Video source per camera: recorded clip, webcam, or live stream URL ----
const skey = (id) => `trafficSource:${id}`;
export const DEFAULT_SOURCE = { mode: "recording", url: "" };

export function loadSource(id) {
  try {
    return { ...DEFAULT_SOURCE, ...(JSON.parse(localStorage.getItem(skey(id)) || "null") || {}) };
  } catch {
    return { ...DEFAULT_SOURCE };
  }
}

export function saveSource(id, source) {
  try {
    localStorage.setItem(skey(id), JSON.stringify(source));
  } catch {
    /* ignore */
  }
}
