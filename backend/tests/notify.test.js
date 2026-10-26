import "./helpers.js";
import test from "node:test";
import assert from "node:assert/strict";
import { createNotifier } from "../utils/notify.js";

const violation = { type: "red_light", severity: "critical", cameraLabel: "CG Road", vehicle: { plateNumber: "GJ01AB1234", vehicleType: "car" }, confidence: 0.9, violationCode: "V-1" };

test("nothing configured: alerts are skipped", async () => {
  const n = createNotifier({ env: {} });
  assert.deepEqual(n.status(), { email: false, sms: false, types: ["red_light", "wrong_side", "overspeeding"] });
  assert.equal((await n.notifyViolation(violation)).skipped, true);
});

test("email alert is sent for configured types only, with cooldown", async () => {
  const sent = [];
  let clock = 1_000_000;
  const n = createNotifier({ env: { ALERT_EMAILS: "ops@example.com", ALERT_TYPES: "red_light", ALERT_COOLDOWN_SEC: "60" }, transport: { sendMail: async (m) => sent.push(m) }, now: () => clock });
  assert.equal((await n.notifyViolation(violation)).email, "sent");
  assert.equal(sent.length, 1);
  assert.match(sent[0].subject, /CRITICAL: red light/);
  assert.match(sent[0].text, /GJ01AB1234/);
  assert.equal((await n.notifyViolation(violation)).reason, "cooldown");
  assert.equal((await n.notifyViolation({ ...violation, type: "no_helmet" })).skipped, true, "type not configured");
  clock += 61_000;
  assert.equal((await n.notifyViolation(violation)).email, "sent");
  assert.equal(sent.length, 2);
});

test("SMS goes through the Twilio REST API with basic auth", async () => {
  const calls = [];
  const fetchImpl = async (url, opts) => (calls.push({ url, opts }), { ok: true });
  const n = createNotifier({ env: { TWILIO_SID: "AC123", TWILIO_TOKEN: "tok", TWILIO_FROM: "+15550001", ALERT_SMS_TO: "+911111111111,+922222222222" }, fetchImpl });
  assert.equal((await n.send({ subject: "S", text: "T" })).sms, "sent");
  assert.equal(calls.length, 2);
  assert.match(calls[0].url, /Accounts\/AC123\/Messages\.json$/);
  assert.equal(calls[0].opts.headers.Authorization, `Basic ${Buffer.from("AC123:tok").toString("base64")}`);
  assert.match(calls[0].opts.body, /To=%2B911111111111/);
});

test("a failing channel never throws", async () => {
  const n = createNotifier({ env: { ALERT_EMAILS: "x@y.z" }, transport: { sendMail: async () => { throw new Error("smtp down"); } } });
  assert.match((await n.send({ subject: "S", text: "T" })).email, /failed: smtp down/);
});
