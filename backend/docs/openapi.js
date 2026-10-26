// OpenAPI 3 description of the API, served as Swagger UI at /api-docs.
// Click "Authorize" and paste a token from POST /api/auth/login (or an X-API-Key).

const json = (schema) => ({ "application/json": { schema } });
const obj = (properties = {}, required) => ({ type: "object", properties, ...(required ? { required } : {}) });
const str = { type: "string" };
const num = { type: "number" };
const ok = (description = "OK", schema) => ({ description, ...(schema ? { content: json(schema) } : {}) });
const errs = { 401: ok("Not logged in"), 403: ok("Role not allowed") };
const idParam = (name = "id") => ({ name, in: "path", required: true, schema: str });
const q = (name, description) => ({ name, in: "query", required: false, schema: str, description });
const body = (schema) => ({ required: true, content: json(schema) });
const sec = { security: [{ bearerAuth: [] }] };
const ingest = { security: [{ bearerAuth: [] }, { apiKey: [] }] };

const op = (summary, tag, extra = {}) => ({ summary, tags: [tag], ...sec, responses: { 200: ok(), ...errs }, ...extra });

export default {
  openapi: "3.0.3",
  info: {
    title: "TrafficX AI API",
    version: "1.0.0",
    description:
      "Traffic monitoring and violation management. Roles: admin (everything), officer (review, run detection, issue challans), viewer (read-only). A CV service may use the X-API-Key header on the ingest endpoints.",
  },
  components: {
    securitySchemes: {
      bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
      apiKey: { type: "apiKey", in: "header", name: "X-API-Key" },
    },
  },
  tags: ["Auth", "Cameras", "Violations", "Evidence", "Challans", "Reports", "Dashboard", "Integrity", "Admin"].map((name) => ({ name })),
  paths: {
    "/api/auth/login": { post: { summary: "Log in, returns a JWT", tags: ["Auth"], requestBody: body(obj({ username: str, password: str }, ["username", "password"])), responses: { 200: ok("token + user"), 401: ok("Invalid credentials"), 429: ok("Too many attempts") } } },
    "/api/auth/me": { get: op("Current user", "Auth") },
    "/api/auth/me/password": { post: op("Change own password", "Auth", { requestBody: body(obj({ currentPassword: str, newPassword: str })) }) },
    "/api/auth/users": {
      get: op("List users (admin)", "Admin"),
      post: op("Create user (admin)", "Admin", { requestBody: body(obj({ username: str, name: str, password: str, role: { type: "string", enum: ["admin", "officer", "viewer"] } })) }),
    },
    "/api/auth/users/{id}": { patch: op("Update role / active / password (admin)", "Admin", { parameters: [idParam()], requestBody: body(obj({ role: str, active: { type: "boolean" }, password: str, name: str })) }) },
    "/api/audit": { get: op("Audit log (admin)", "Admin", { parameters: [q("limit"), q("action"), q("username")] }) },

    "/api/cameras": {
      get: op("List cameras", "Cameras"),
      post: op("Register a camera (admin)", "Cameras", { requestBody: body(obj({ cameraId: str, name: str, location: obj({ lat: num, lng: num }) })) }),
    },
    "/api/cameras/{id}": {
      get: op("Get camera", "Cameras", { parameters: [idParam()] }),
      patch: op("Update camera (admin)", "Cameras", { parameters: [idParam()] }),
      delete: op("Delete camera (admin)", "Cameras", { parameters: [idParam()] }),
    },
    "/api/cameras/telemetry/{cameraId}": {
      post: { summary: "Live vehicle count + congestion (detector)", tags: ["Cameras"], ...ingest, parameters: [idParam("cameraId")], requestBody: body(obj({ vehiclesInFrame: num, newVehicles: num })), responses: { 200: ok() } },
    },

    "/api/violations": {
      get: op("List violations (filters, paging; each item has risk score)", "Violations", { parameters: [q("type"), q("severity"), q("status"), q("camera"), q("limit"), q("page")] }),
      post: {
        summary: "Report a violation (detector). Sealed into the hash chain.",
        tags: ["Violations"],
        ...ingest,
        requestBody: body(obj({ type: str, cameraId: str, confidence: num, vehicle: obj({ trackId: num, vehicleType: str, plateNumber: str }), evidence: obj({ imageUrl: str, imageHash: str, clipUrl: str, clipHash: str }), explanation: obj({ summary: str, steps: { type: "array", items: obj({ t: num, label: str, detail: str }) } }) }, ["type", "cameraId", "confidence"])),
        responses: { 201: ok("Created"), 400: ok("Invalid"), 404: ok("Unknown camera"), ...errs },
      },
    },
    "/api/violations/{id}": { get: op("Get violation", "Violations", { parameters: [idParam()] }) },
    "/api/violations/{id}/verify": { get: op("Check one record's evidence seal", "Integrity", { parameters: [idParam()] }) },
    "/api/violations/{id}/review": { patch: op("Verify or dismiss (officer, admin). Verifying drafts a challan.", "Violations", { parameters: [idParam()], requestBody: body(obj({ status: { type: "string", enum: ["verified", "rejected"] }, reviewNotes: str }, ["status"])) }) },

    "/api/evidence": { post: { summary: "Upload an evidence frame (JPEG data URL)", tags: ["Evidence"], ...ingest, requestBody: body(obj({ cameraId: str, image: str })), responses: { 201: ok("imageUrl + imageHash") } } },
    "/api/evidence/clip": { post: { summary: "Upload a video/webm evidence clip", tags: ["Evidence"], ...ingest, parameters: [q("cameraId")], requestBody: { required: true, content: { "video/webm": { schema: { type: "string", format: "binary" } } } }, responses: { 201: ok("clipUrl + clipHash") } } },

    "/api/challans": { get: op("List challans", "Challans", { parameters: [q("status"), q("limit")] }) },
    "/api/challans/from-violation/{violationId}": { post: op("Draft a challan from a verified violation", "Challans", { parameters: [idParam("violationId")] }) },
    "/api/challans/{id}/issue": { patch: op("Issue a draft challan (officer, admin); sends control-room alert", "Challans", { parameters: [idParam()] }) },
    "/api/challans/{id}/cancel": { patch: op("Cancel a challan (admin)", "Challans", { parameters: [idParam()] }) },
    "/api/challans/{id}/pdf": { get: op("Challan as PDF", "Challans", { parameters: [idParam()] }) },

    "/api/reports/summary": { get: op("Report numbers (JSON)", "Reports", { parameters: [q("from", "YYYY-MM-DD"), q("to", "YYYY-MM-DD"), q("camera"), q("type"), q("status")] }) },
    "/api/reports/violations.csv": { get: op("Violations as CSV", "Reports", { parameters: [q("from"), q("to"), q("camera"), q("type"), q("status")] }) },
    "/api/reports/summary.pdf": { get: op("Summary report as PDF", "Reports", { parameters: [q("from"), q("to"), q("camera"), q("type"), q("status")] }) },
    "/api/reports/heatmap-time": { get: op("Violations by weekday x hour", "Reports", { parameters: [q("days"), q("camera")] }) },

    "/api/dashboard/summary": { get: op("Top stat cards", "Dashboard") },
    "/api/dashboard/violation-trends": { get: op("Hourly violation counts", "Dashboard", { parameters: [q("hours")] }) },
    "/api/dashboard/violations-by-type": { get: op("Counts by type", "Dashboard") },
    "/api/dashboard/heatmap": { get: op("Violations per camera", "Dashboard") },
    "/api/dashboard/patrol-forecast": { get: op("Predicted workload and officers for the next 6 hours", "Dashboard") },
    "/api/offenders": { get: op("Repeat offenders ranked by risk score", "Dashboard", { parameters: [q("limit")] }) },

    "/api/integrity/status": { get: op("Evidence chain summary", "Integrity") },
    "/api/integrity/verify": { get: op("Re-hash the whole evidence chain", "Integrity") },
    "/api/alerts/status": { get: op("Configured alert channels (admin)", "Admin") },
    "/api/alerts/test": { post: op("Send a test email/SMS (admin)", "Admin") },
  },
};
