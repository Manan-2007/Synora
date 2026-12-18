/* =========================================================
   Synora portal relay.

   The college portal's firewall turns away requests that come from
   Vercel's servers. This small service runs on a machine with an
   ordinary home connection and makes those requests on Synora's
   behalf. It is NOT an open proxy:

     - every request must carry an HMAC signature (RELAY_SECRET) and
       a fresh timestamp, so strangers and replays are refused;
     - the request and the reply are sealed (AES-256-GCM, key from the
       same secret), so the tunnel in between (ngrok and the like) sees
       only ciphertext, never a password or a session token;
     - it only talks to https hosts ending in RELAY_ALLOWED_HOST
       (default ".codebrigade.in"), and only to the /mobilev2/ and
       /chalkpadpro/ paths Synora uses;
     - it forwards a short list of headers, nothing else;
     - it makes at most RELAY_MAX_PER_MIN requests a minute and
       RELAY_CONCURRENCY at a time (extra ones queue briefly), so it
       never leans on the portal;
     - it never logs a request or reply body, only method, path and
       status. Passwords pass straight through.

   Run:  RELAY_SECRET=<32+ random characters> node relay/relay.mjs
   No dependencies; needs Node 20 or later. See relay/README.md.
   ========================================================= */

import http from "node:http";
import crypto from "node:crypto";
import { seal, open } from "./seal.mjs";

const SECRET = String(process.env.RELAY_SECRET || "");
const PORT = Number(process.env.RELAY_PORT) || 8787;
const HOST = process.env.RELAY_BIND || "127.0.0.1";
const ALLOWED_HOST = String(process.env.RELAY_ALLOWED_HOST || ".codebrigade.in").toLowerCase();
const ALLOWED_PATHS = ["/mobilev2/", "/chalkpadpro/"];
const MAX_PER_MIN = Number(process.env.RELAY_MAX_PER_MIN) || 60;
const CONCURRENCY = Number(process.env.RELAY_CONCURRENCY) || 3;
/* A request over either limit waits its turn, up to this long, before it is refused. */
const QUEUE_MS = Number(process.env.RELAY_QUEUE_MS) || 20000;
const SKEW_MS = 60 * 1000;
const UPSTREAM_TIMEOUT_MS = 15000;
const MAX_REQUEST_BYTES = 64 * 1024;
const MAX_REPLY_BYTES = 5 * 1024 * 1024;
/* The only headers passed on to the portal. */
const FORWARD = new Set(["user-agent", "content-type", "accept", "accept-language", "origin", "connection", "cookie"]);

if (SECRET.length < 32) {
  console.error("RELAY_SECRET must be at least 32 characters.");
  process.exit(1);
}

export const sign = (time, body) => crypto.createHmac("sha256", SECRET).update(time + "\n" + body).digest("hex");

function signatureOk(time, sig, body, now = Date.now()) {
  const t = Number(time);
  if (!Number.isFinite(t) || Math.abs(now - t) > SKEW_MS) return false;
  const want = Buffer.from(sign(String(time), body), "hex");
  let got;
  try { got = Buffer.from(String(sig || ""), "hex"); } catch { return false; }
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

/* → the URL to call, or null when it isn't one this relay may touch. */
export function allowedTarget(raw) {
  let u;
  try { u = new URL(String(raw)); } catch { return null; }
  if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
  const host = u.hostname.toLowerCase();
  if (!(host.endsWith(ALLOWED_HOST) && host.length > ALLOWED_HOST.length)) return null;
  if (!ALLOWED_PATHS.some((p) => u.pathname.startsWith(p)) || u.pathname.includes("..")) return null;
  return u;
}

/* A window of the last minute's request times, and a count in flight.
   A request over a limit waits (a sync makes several calls in a row, and
   the nightly job runs a few syncs at once); only one that would wait
   longer than QUEUE_MS is turned away. → true once it may go ahead. */
const recent = [];
let inFlight = 0;
async function admit() {
  const deadline = Date.now() + QUEUE_MS;
  for (;;) {
    const now = Date.now();
    while (recent.length && now - recent[0] > 60000) recent.shift();
    if (recent.length < MAX_PER_MIN && inFlight < CONCURRENCY) { recent.push(now); inFlight++; return true; }
    if (now >= deadline) return false;
    await new Promise((r) => setTimeout(r, 25));
  }
}

const readBody = (req) => new Promise((resolve, reject) => {
  const chunks = [];
  let size = 0;
  req.on("data", (c) => {
    size += c.length;
    if (size > MAX_REQUEST_BYTES) { reject(new Error("too large")); req.destroy(); } else chunks.push(c);
  });
  req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
  req.on("error", reject);
});

const send = (res, status, obj) => {
  const text = JSON.stringify(obj);
  res.writeHead(status, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(text), "Cache-Control": "no-store" });
  res.end(text);
};

async function handle(req, res) {
  if (req.method === "GET" && req.url === "/health") return send(res, 200, { ok: true });
  if (req.method !== "POST" || req.url !== "/relay") return send(res, 404, { error: "not found" });

  let raw;
  try { raw = await readBody(req); } catch { return send(res, 413, { error: "too large" }); }
  if (!signatureOk(req.headers["x-relay-time"], req.headers["x-relay-sig"], raw)) return send(res, 401, { error: "unauthorised" });

  const time = String(req.headers["x-relay-time"]);
  let job;
  try { job = open(SECRET, JSON.parse(raw).e, "req:" + time); } catch { return send(res, 400, { error: "bad request" }); }
  const target = allowedTarget(job && job.url);
  if (!target || typeof job.body !== "string") return send(res, 403, { error: "target not allowed" });

  const headers = {};
  for (const [k, v] of Object.entries(job.headers || {})) {
    if (FORWARD.has(String(k).toLowerCase()) && typeof v === "string" && v.length < 4096) headers[k] = v;
  }

  if (!(await admit())) return send(res, 429, { error: "slow down" });
  const started = Date.now();
  try {
    const r = await fetch(target, {
      method: "POST", headers, body: job.body, redirect: "manual", signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > MAX_REPLY_BYTES) return send(res, 502, { error: "reply too large" });
    const ms = Date.now() - started;
    console.log(new Date().toISOString(), "POST", target.pathname, r.status, ms + "ms");
    send(res, 200, { e: seal(SECRET, {
      status: r.status, ms,
      headers: {
        server: r.headers.get("server") || "", via: r.headers.get("via") || "",
        "cf-ray": r.headers.get("cf-ray") || "", "content-type": r.headers.get("content-type") || "",
      },
      setCookie: typeof r.headers.getSetCookie === "function" ? r.headers.getSetCookie() : [],
      body: buf.toString("utf8"),
    }, "res:" + time) });
  } catch (err) {
    console.log(new Date().toISOString(), "POST", target.pathname, err.name === "TimeoutError" ? "timeout" : "unreachable", (Date.now() - started) + "ms");
    send(res, 502, { error: err.name === "TimeoutError" ? "portal timeout" : "portal unreachable" });
  } finally {
    inFlight--;
  }
}

export const server = http.createServer((req, res) => {
  handle(req, res).catch(() => { if (!res.headersSent) send(res, 500, { error: "relay error" }); });
});

if (import.meta.url === `file://${process.argv[1]}`) {
  server.listen(PORT, HOST, () => console.log(`Synora relay listening on http://${HOST}:${PORT}`));
}
