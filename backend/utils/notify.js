// Email (SMTP via nodemailer) and SMS (Twilio REST) alerts. Both are optional:
// with nothing configured, alerts are simply skipped. Alerts go to the control-room
// recipients you list in .env (ALERT_EMAILS / ALERT_SMS_TO), NOT to vehicle owners
// (owner lookup needs official RTO access, which this project does not have).

import nodemailer from "nodemailer";

const list = (v) => String(v || "").split(",").map((x) => x.trim()).filter(Boolean);

export function createNotifier({ env = process.env, transport = null, fetchImpl = globalThis.fetch, now = () => Date.now() } = {}) {
  const emails = list(env.ALERT_EMAILS);
  const phones = list(env.ALERT_SMS_TO);
  const emailOn = !!(transport || (env.SMTP_HOST && emails.length));
  const smsOn = !!(env.TWILIO_SID && env.TWILIO_TOKEN && env.TWILIO_FROM && phones.length);
  const alertTypes = new Set(list(env.ALERT_TYPES || "red_light,wrong_side,overspeeding"));
  const cooldownMs = (Number(env.ALERT_COOLDOWN_SEC) || 60) * 1000;
  const lastSent = new Map();
  let mailer = transport;

  function getMailer() {
    mailer ||= nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: Number(env.SMTP_PORT) || 587,
      secure: Number(env.SMTP_PORT) === 465,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    });
    return mailer;
  }

  async function send({ subject, text }) {
    const result = { email: "skipped", sms: "skipped" };
    if (emailOn) {
      try {
        await getMailer().sendMail({ from: env.SMTP_FROM || env.SMTP_USER || "traffic@localhost", to: emails.join(","), subject, text });
        result.email = "sent";
      } catch (err) {
        result.email = `failed: ${err.message}`;
      }
    }
    if (smsOn) {
      try {
        const url = `https://api.twilio.com/2010-04-01/Accounts/${env.TWILIO_SID}/Messages.json`;
        const auth = Buffer.from(`${env.TWILIO_SID}:${env.TWILIO_TOKEN}`).toString("base64");
        const outcomes = await Promise.all(
          phones.map((to) =>
            fetchImpl(url, {
              method: "POST",
              headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/x-www-form-urlencoded" },
              body: new URLSearchParams({ To: to, From: env.TWILIO_FROM, Body: `${subject}\n${text}`.slice(0, 300) }).toString(),
            }).then((r) => r.ok)
          )
        );
        result.sms = outcomes.every(Boolean) ? "sent" : "failed for some numbers";
      } catch (err) {
        result.sms = `failed: ${err.message}`;
      }
    }
    return result;
  }

  // Called for every new violation; only configured types alert, at most once per camera+type per cooldown.
  async function notifyViolation(v) {
    if ((!emailOn && !smsOn) || !alertTypes.has(v.type)) return { skipped: true };
    const key = `${v.cameraLabel || v.camera}|${v.type}`;
    if (now() - (lastSent.get(key) || 0) < cooldownMs) return { skipped: true, reason: "cooldown" };
    lastSent.set(key, now());
    return send({
      subject: `[TrafficX] ${v.severity?.toUpperCase() || "ALERT"}: ${v.type.replace(/_/g, " ")}`,
      text: `${v.type.replace(/_/g, " ")} at ${v.cameraLabel || "camera"}\nVehicle: ${v.vehicle?.plateNumber || "plate not read"} (${v.vehicle?.vehicleType || "unknown"})\nConfidence: ${Math.round((v.confidence || 0) * 100)}%\nID: ${v.violationCode}\nAwaiting officer review.`,
    });
  }

  const notifyChallanIssued = (c) =>
    send({ subject: `[TrafficX] Challan ${c.challanNo} issued`, text: `${c.type.replace(/_/g, " ")} - ${c.plateNumber || "plate not read"} - ${c.currency} ${c.amount}` });

  return { send, notifyViolation, notifyChallanIssued, status: () => ({ email: emailOn, sms: smsOn, types: [...alertTypes] }) };
}

export const notifier = createNotifier();
