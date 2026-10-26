import axios from "axios";
import { getToken, handleUnauthorized } from "../auth";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";

export const api = axios.create({ baseURL: `${API_URL}/api` });

api.interceptors.request.use((config) => {
  const t = getToken();
  if (t) config.headers.Authorization = `Bearer ${t}`;
  return config;
});

api.interceptors.response.use(
  (r) => r,
  (err) => {
    // An expired or invalid token sends the user back to the login screen.
    if (err.response?.status === 401 && !err.config?.url?.includes("/auth/login")) handleUnauthorized();
    return Promise.reject(err);
  }
);

export const getCameras = () => api.get("/cameras").then((r) => r.data);

export const getViolations = (params = {}) =>
  api.get("/violations", { params }).then((r) => r.data);

export const reviewViolation = (id, payload) =>
  api.patch(`/violations/${id}/review`, payload).then((r) => r.data);

export const getSummary = () => api.get("/dashboard/summary").then((r) => r.data);

export const getViolationTrends = (hours = 24) =>
  api.get("/dashboard/violation-trends", { params: { hours } }).then((r) => r.data);

export const getViolationsByType = () =>
  api.get("/dashboard/violations-by-type").then((r) => r.data);

export const getHeatmap = () => api.get("/dashboard/heatmap").then((r) => r.data);

// ---- Intelligence features ----
export const getOffenders = (limit = 8) =>
  api.get("/offenders", { params: { limit } }).then((r) => r.data);

export const getPatrolForecast = () =>
  api.get("/dashboard/patrol-forecast").then((r) => r.data);

export const getIntegrityStatus = () => api.get("/integrity/status").then((r) => r.data);
export const verifyChain = () => api.get("/integrity/verify").then((r) => r.data);
export const verifyViolation = (id) => api.get(`/violations/${id}/verify`).then((r) => r.data);
export const demoTamper = () => api.post("/integrity/demo/tamper").then((r) => r.data);
export const demoRestore = () => api.post("/integrity/demo/restore").then((r) => r.data);

// ---- Authentication, users, audit ----
export const login = (username, password) =>
  api.post("/auth/login", { username, password }).then((r) => r.data);
export const getUsers = () => api.get("/auth/users").then((r) => r.data);
export const createUser = (body) => api.post("/auth/users", body).then((r) => r.data);
export const updateUser = (id, body) => api.patch(`/auth/users/${id}`, body).then((r) => r.data);
export const changePassword = (body) => api.post("/auth/me/password", body).then((r) => r.data);
export const getAudit = (params = {}) => api.get("/audit", { params }).then((r) => r.data);

// ---- Challans, reports, alerts ----
export const getChallans = (params = {}) => api.get("/challans", { params }).then((r) => r.data);
export const issueChallan = (id, notes) => api.patch(`/challans/${id}/issue`, { notes }).then((r) => r.data);
export const cancelChallan = (id) => api.patch(`/challans/${id}/cancel`).then((r) => r.data);
export const getReportSummary = (params = {}) => api.get("/reports/summary", { params }).then((r) => r.data);
export const getTimeHeatmap = (params = {}) => api.get("/reports/heatmap-time", { params }).then((r) => r.data);
export const getAlertStatus = () => api.get("/alerts/status").then((r) => r.data);
export const sendTestAlert = () => api.post("/alerts/test").then((r) => r.data);
