/* One-off diagnostic: which way of introducing ourselves makes Chalkpad
   email the OTP?  Run on the home machine (a home IP the portal accepts):

     node relay/otp-probe.mjs <variant>      variants: current original webview iphone

   It asks for a roll number and password (typed hidden, never stored or
   printed), makes ONE login call as a brand-new device, and prints only the
   portal's status words: no names, no tokens, no data values. Each run that
   gets "4" makes Chalkpad email a code to that student, so run one variant at
   a time and check the inbox (and junk) before trying the next. Nothing is
   verified or saved: ignore the code. */

import crypto from "node:crypto";
import readline from "node:readline";

const WEBVIEW = "Mozilla/5.0 (Linux; Android 14; Pixel 7 Build/AP2A.240805.005; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.135 Mobile Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";
const FORM = "application/x-www-form-urlencoded; charset=UTF-8";
const FULL = { Accept: "application/json, text/javascript, */*; q=0.01", "Accept-Language": "en-US,en;q=0.9", Origin: "null", Connection: "close" };
const VARIANTS = {
  current:  { ua: IPHONE, device: "android", extra: FULL, note: "what production sends now (iPhone browser string, device android, full headers)" },
  original: { ua: "Dalvik/2.1.0 (Linux; U; Android 10; SM-G960F)", device: "android", extra: { Accept: "*/*" }, note: "what Synora sent before December (Dalvik agent, device android, plain headers)" },
  webview:  { ua: WEBVIEW, device: "android", extra: { Accept: "*/*" }, note: "Android WebView string, device android, plain headers" },
  iphone:   { ua: IPHONE, device: "iOS", extra: { Accept: "*/*" }, note: "iPhone browser string, device iOS, plain headers" },
};

const name = process.argv[2];
const v = VARIANTS[name];
if (!v) { console.error("Usage: node relay/otp-probe.mjs <" + Object.keys(VARIANTS).join("|") + ">"); process.exit(2); }

const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: !!process.stdin.isTTY });
const lines = [];
let waiting = null;
rl.on("line", (l) => { if (waiting) { const w = waiting; waiting = null; w(l.trim()); } else lines.push(l.trim()); });
let muted = false;
const write = rl._writeToOutput;
rl._writeToOutput = function (s) { if (!muted) write.call(rl, s); };
function ask(question, hidden) {
  process.stdout.write(question);
  muted = !!(hidden && process.stdin.isTTY);
  return new Promise((resolve) => {
    const done = (a) => { muted = false; if (hidden && process.stdin.isTTY) process.stdout.write("\n"); resolve(a); };
    if (lines.length) done(lines.shift()); else waiting = done;
  });
}
const clean = (s) => String(s ?? "").replace(/\d{6,}/g, "…").slice(0, 160);

const roll = await ask("Roll number: ", false);
const password = await ask("Chalkpad password (hidden): ", true);
rl.close();
if (!roll || !password) { console.error("Both are needed."); process.exit(2); }

const meta = await (await fetch("https://gdemo.schoolpad.in/mobile/getClientDetails", { method: "POST", headers: { "Content-Type": FORM }, body: "schoolCode=800002" })).json();
const base = `https://${meta[0].client_abbr}.${meta[0].baseUrl}`;
const res = await fetch(`${base}/mobilev2/appLoginAuthV2`, {
  method: "POST", redirect: "manual",
  headers: { "User-Agent": v.ua, "Content-Type": FORM, ...v.extra },
  body: new URLSearchParams({ deviceIdUUID: crypto.randomUUID().toUpperCase(), device: v.device, txtUsername: roll, txtPassword: password }).toString(),
});
const text = await res.text();
let j = null; try { j = JSON.parse(text); } catch { /* not JSON */ }
console.log("\nvariant:", name, "-", v.note);
console.log("HTTP", res.status, "| server:", res.headers.get("server"), "| content-type:", res.headers.get("content-type"));
if (!j) { console.log("Not JSON. First 120 characters:", clean(text.slice(0, 120))); process.exit(1); }
const d = Array.isArray(j.data) ? j.data[0] : j.data;
console.log("status:", clean(j.status), "| verificationStatus:", clean(j.verificationStatus));
console.log("mobileString (where the code went):", clean(j.mobileString));
console.log("message:", clean(j.error || j.validation || j.message));
/* The short top-level fields (flags, status words), never the data object. */
for (const [k, val] of Object.entries(j)) {
  if (k !== "data" && (val === null || ["string", "number", "boolean"].includes(typeof val))) console.log("  " + k + " =", JSON.stringify(typeof val === "string" ? clean(val) : val));
}
console.log("top-level keys:", Object.keys(j).join(", "));
console.log("data keys:", d && typeof d === "object" ? Object.keys(d).join(", ") : "(none)");
console.log("\nNow check the inbox and junk folder for a Chalkpad code (give it a few minutes), then tell Claude: variant + arrived yes/no.");
