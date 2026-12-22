// @ts-nocheck
// Text messages through Twilio. Off until these Supabase secrets exist:
// TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM (your Twilio number in +... form, or a Messaging Service SID, MG...).
const env = (k) => globalThis.Deno?.env.get(k)?.trim() || "";
export const smsReady = () => !!(env("TWILIO_ACCOUNT_SID") && env("TWILIO_AUTH_TOKEN") && env("TWILIO_FROM"));

// "+49 (151) 234-567" becomes "+49151234567". Null when it is not a full international number.
export function cleanPhone(v) {
  const p = String(v || "").replace(/[\s().\/-]/g, "").replace(/^00/, "+");
  return /^\+[1-9]\d{7,14}$/.test(p) ? p : null;
}
export const maskPhone = (p) => (p ? p.slice(0, 3) + "•••" + p.slice(-3) : null);

// Plain characters keep a text short, because an emoji or a dash like "–" more than halves what fits in one message.
export const smsText = (title, body) => `Marcus: ${title}. ${body}`.normalize("NFKD").replace(/[^\x20-\x7e]/g, "").replace(/\s+/g, " ").replace(": .", ":").trim().slice(0, 300);

export async function sendSms(to, text) {
  const sid = env("TWILIO_ACCOUNT_SID"), from = env("TWILIO_FROM");
  const form = new URLSearchParams({ To: to, Body: text, [from.startsWith("MG") ? "MessagingServiceSid" : "From"]: from });
  try {
    const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
      method: "POST", headers: { Authorization: "Basic " + btoa(sid + ":" + env("TWILIO_AUTH_TOKEN")) }, body: form, signal: AbortSignal.timeout(15000),
    });
    // Twilio's error text can contain the number, so only the codes are logged.
    if (!r.ok) console.error("sms failed:", r.status, (await r.json().catch(() => ({})))?.code);
    return r.ok;
  } catch (e) { console.error("sms failed:", e?.name); return false; }
}
