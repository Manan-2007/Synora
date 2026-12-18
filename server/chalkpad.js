/* =========================================================
   Chalkpad Pro — the college portal behind cuiet.codebrigade.in.

   Synora talks to it the way the official phone app does, through
   its mobile API (the website itself sits behind a captcha). There
   is no public documentation: the calls below were worked out from
   two open-source student projects (BunkWise, Presynce) and checked
   against a real account with chalkpad-probe in December 2026.

     sign in    POST /mobilev2/appLoginAuthV2   roll no + password
                  status "1" signed in, "4" an OTP was emailed,
                  "0" wrong details, "8" password expired
                POST /mobilev2/verifyOtp        the emailed OTP
                POST /mobilev2/savetoken        → the token every data
                                                  call needs
     attendance POST /mobilev2/commonPage       commonPageId 28: one box
                                                  per subject (held,
                                                  attended, DL, ML, %);
                                                  "Attendance Not Uploaded"
                                                  for a semester with none yet
     register   POST /mobilev2/showAttendance   (sets the web cookie) then
                POST /chalkpadpro/studentDetails/getAttendanceRegister:
                                                  every class, its date,
                                                  period and P / X / DL / ML
     grades     POST /mobilev2/commonPage       commonPageId 31: the grade
                                                  card, every semester
     semesters  POST /mobilev2/getAllSession    every academic session with
                                                  its dates; the same token
                                                  reads any of them, so a new
                                                  semester needs no new sign-in

   Only reads, never writes. The password is used for the one
   sign-in request and never kept; what is kept (encrypted, see
   portal.js) is the session the portal hands back.
   ========================================================= */

import crypto from "node:crypto";
import { seal, open } from "../relay/seal.mjs";

/* CUIET's code on the login page ("Mobile App Code"). Other Chalkpad
   colleges have their own; only this one has been checked. */
export const SCHOOL_CODE = "800002";
const RESOLVE_URL = "https://gdemo.schoolpad.in/mobile/getClientDetails";
/* How Synora introduces itself to the portal: as an iPhone's Safari, the
   way the Presynce project signs in from a Vercel server. Since December
   2026 the portal's firewall turns away the login call from anything that
   doesn't look like a browser (a "Dalvik" agent got 403, and an Android
   WebView agent didn't help). PORTAL_UA and PORTAL_DEVICE in the server's
   environment replace these without a code change. */
const DEFAULT_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";
const UA = (process.env.PORTAL_UA || "").trim() || DEFAULT_UA;
const DEVICE = (process.env.PORTAL_DEVICE || "").trim() || "iOS";
const TIMEOUT_MS = 15000;
/* The portal's firewall turns away Vercel's servers (December 2026). With
   PORTAL_RELAY_URL and PORTAL_RELAY_SECRET set, every portal call goes
   through relay/relay.mjs on a machine with an ordinary home connection
   instead (see relay/README.md). Unset, calls go straight to the portal. */
const relayUrl = () => (process.env.PORTAL_RELAY_URL || "").trim().replace(/\/+$/, "");
const relaySecret = () => String(process.env.PORTAL_RELAY_SECRET || "");

/* A failure the app can explain. code: wrong-credentials, password-expired,
   wrong-otp, otp-expired, expired (the saved session no longer works),
   portal-down, otp-not-sent (the portal answered "send an OTP" but flagged
   the request with integrityBlocked and sent none), blocked (the portal's firewall turned the request away:
   not the student's fault, and not a sign the session ended), unexpected. */
export class PortalError extends Error {
  constructor(code, message) {
    super(message || code);
    this.code = code;
  }
}

/* Messages from the portal can carry a half-masked email: keep them short
   and mask long digit runs. */
const clean = (s) => String(s || "").replace(/\d{6,}/g, "…").slice(0, 160);

function cookieHeader(cookies) {
  return Object.entries(cookies || {}).map(([k, v]) => `${k}=${v}`).join("; ");
}

const portalDown = (err) => new PortalError("portal-down", err && err.name === "TimeoutError" ? "The portal took too long to answer." : "Couldn't reach the portal.");

/* One request straight to the portal. → { status, text, setCookie, headers } */
async function sendDirect(url, headers, body) {
  let res;
  try {
    res = await fetch(url, { method: "POST", headers, body, redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (err) {
    throw portalDown(err);
  }
  const text = await res.text();
  return { status: res.status, text, headers: res.headers, setCookie: typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [] };
}

/* The same request, made by the home relay. The request is sealed (so the
   tunnel in between can't read a password) and signed with an HMAC of the
   sealed body and the time, so only Synora can use the relay; the reply
   comes back sealed too. See relay/seal.mjs. */
async function sendViaRelay(url, headers, body) {
  const secret = relaySecret();
  const began = Date.now();
  const time = String(Date.now());
  const payload = JSON.stringify({ e: seal(secret, { url, headers, body }, "req:" + time) });
  const sig = crypto.createHmac("sha256", secret).update(time + "\n" + payload).digest("hex");
  let res;
  try {
    res = await fetch(relayUrl() + "/relay", {
      method: "POST", body: payload, signal: AbortSignal.timeout(TIMEOUT_MS + 5000),
      headers: { "Content-Type": "application/json", "X-Relay-Time": time, "X-Relay-Sig": sig, "ngrok-skip-browser-warning": "1" },
    });
  } catch (err) {
    console.error("Portal relay unreachable:", err.name);
    throw portalDown(err);
  }
  let reply = null;
  try { reply = await res.json(); } catch { /* not the relay's JSON */ }
  let out = null;
  if (res.status === 200 && reply && typeof reply.e === "string") {
    try { out = open(secret, reply.e, "res:" + time); } catch { /* wrong secret, or the reply was altered */ }
  }
  if (!out || typeof out.status !== "number") {
    console.error("Portal relay refused:", res.status, reply && reply.error ? String(reply.error).slice(0, 60) : "-");
    throw new PortalError("portal-down", "Synora's relay couldn't make the request.");
  }
  /* total = the whole trip; portal = how long the portal itself took, as the
     relay timed it. The difference is the tunnel and the home connection. */
  const total = Date.now() - began;
  if (total > 4000) console.warn("Portal relay slow:", new URL(url).pathname, JSON.stringify({ totalMs: total, portalMs: Number(out.ms) || null, bytes: String(out.body || "").length }));
  const h = out.headers || {};
  return {
    status: out.status, text: String(out.body || ""),
    headers: { get: (n) => h[String(n).toLowerCase()] || null },
    setCookie: Array.isArray(out.setCookie) ? out.setCookie.map(String) : [],
  };
}

/* POST form fields; returns { status, text, json } and folds any cookies
   the portal sets into `cookies`. A 5xx means the portal is in trouble,
   except where `allowError` says that call answers 500 by habit. */
async function post(url, fields, cookies, { allowError = false } = {}) {
  const headers = {
    "User-Agent": UA,
    "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
    Accept: "application/json, text/javascript, */*; q=0.01",
    "Accept-Language": "en-US,en;q=0.9",
    Origin: "null",
    Connection: "close",
  };
  if (cookies && Object.keys(cookies).length) headers.Cookie = cookieHeader(cookies);
  const body = new URLSearchParams(fields).toString();
  const viaRelay = !!(relayUrl() && relaySecret() && url !== RESOLVE_URL);
  const res = viaRelay ? await sendViaRelay(url, headers, body) : await sendDirect(url, headers, body);
  const text = res.text;
  if (cookies) {
    for (const c of res.setCookie) {
      const pair = c.split(";")[0];
      const i = pair.indexOf("=");
      if (i > 0) cookies[pair.slice(0, i).trim()] = pair.slice(i + 1).trim();
    }
  }
  let json = null;
  try { json = JSON.parse(text); } catch { /* HTML */ }
  /* A firewall's page (403 with HTML, no JSON) is a block, not the portal's
     own "session expired", which comes back as JSON. */
  if (res.status === 403 && !json) {
    const h = (n) => res.headers.get(n) || "-";
    const relayed = viaRelay ? "relay" : "direct";
    console.error("Portal blocked a request:", new URL(url).pathname, JSON.stringify({
      status: res.status, server: h("server"), cfRay: h("cf-ray"), via: h("via"), contentType: h("content-type"),
      region: process.env.VERCEL_REGION || "-", path: relayed, body: text.slice(0, 200),
    }));
    throw new PortalError("blocked", "The portal turned the request away (HTTP 403).");
  }
  if (res.status >= 500 && !allowError) throw new PortalError("portal-down", "The portal is having trouble (HTTP " + res.status + ").");
  return { status: res.status, text, json };
}

const firstOf = (data) => (Array.isArray(data) ? data[0] : data) || null;

/* School code → the college's portal address. */
export async function resolveBase(code = SCHOOL_CODE) {
  const r = await post(RESOLVE_URL, { schoolCode: code });
  const item = Array.isArray(r.json) ? r.json[0] : null;
  if (!item || !/^[a-z0-9-]+$/i.test(item.client_abbr || "") || !/^[a-z0-9.-]+$/i.test(item.baseUrl || "")) {
    throw new PortalError("unexpected", "Couldn't look up the college.");
  }
  return `https://${item.client_abbr}.${item.baseUrl}`;
}

/* The parts of the signed-in user every later call needs. */
function userPart(u) {
  return {
    userId: String(u.userId),
    sessionId: String(u.sessionId ?? ""),
    roleId: String(u.roleId ?? ""),
    studentId: u.studentId ? String(u.studentId) : null,
    apiKey: u.apiKey ? String(u.apiKey) : null,
  };
}

/* Step 1: roll number + password.
   → { otp: true, pending, hint }  an OTP was emailed; keep `pending`
   → { otp: false, session }       signed in without one */
/* `device`: the device id of an earlier session for this student, when
   there is one. Chalkpad may trust a device it has seen (and skip the OTP);
   a new one is made otherwise. */
export async function startSignIn(rollNo, password, code = SCHOOL_CODE, device = null) {
  const base = await resolveBase(code);
  const deviceUUID = /^[0-9A-F-]{36}$/.test(String(device || "")) ? device : crypto.randomUUID().toUpperCase();
  const cookies = {};
  const r = await post(`${base}/mobilev2/appLoginAuthV2`,
    { deviceIdUUID: deviceUUID, device: DEVICE, txtUsername: rollNo, txtPassword: password }, cookies);
  const j = r.json;
  if (!j) throw new PortalError("unexpected", "The portal's answer wasn't readable.");
  const status = String(j.status ?? "");
  const user = firstOf(j.data);
  if (status === "0") throw new PortalError("wrong-credentials", clean(j.error || j.validation || j.message));
  if (status === "8" || String(j.verificationStatus ?? "") === "8") throw new PortalError("password-expired");
  if (!["1", "4"].includes(status) || !user || !user.userId) {
    throw new PortalError("unexpected", clean(j.error || j.validation || j.message) || "Unexpected answer (" + status + ").");
  }

  const pending = { base, code, deviceUUID, cookies, ...userPart(user), profile: profilePart(user), startedAt: Date.now() };
  if (status === "1") return { otp: false, session: await finish(pending, user) };
  /* December 2026: the portal answers status "4" (the app would show its OTP box)
     but, for requests it flags with integrityBlocked, sends no email and gives no
     address. Say so, rather than leave the student waiting for mail. */
  if (String(j.integrityBlocked ?? "") === "1") {
    console.error("Portal sent no OTP:", JSON.stringify({ integrityBlocked: String(j.integrityBlocked), hasAddress: !!j.mobileString }));
    throw new PortalError("otp-not-sent", "The portal flagged the request and sent no code.");
  }
  /* mobileString is the masked address the OTP went to (e.g. "man****@…"). */
  return { otp: true, pending, hint: String(j.mobileString || "").slice(0, 80) };
}

/* Step 2: the OTP from the college email. → session */
export async function verifyOtp(pending, otp) {
  if (!pending || Date.now() - pending.startedAt > 15 * 60 * 1000) throw new PortalError("otp-expired");
  const cookies = { ...pending.cookies };
  const r = await post(`${pending.base}/mobilev2/verifyOtp`,
    { deviceIdUUID: pending.deviceUUID, OTPText: String(otp).trim(), authUserId: pending.userId }, cookies);
  const j = r.json;
  if (!j || String(j.status) !== "1") throw new PortalError("wrong-otp", clean(j && (j.error || j.validation || j.message)));
  const user = firstOf(j.data) || {};
  return finish({ ...pending, cookies }, user);
}

/* Register this "device" (as the app does) and keep what the data calls
   need. The probe found the token from savetoken is the one commonPage
   accepts; verifyOtp's is kept as a fallback. */
async function finish(pending, user) {
  const cookies = { ...pending.cookies };
  const merged = { ...pending, ...Object.fromEntries(Object.entries(userPart({ ...pending, ...user })).filter(([, v]) => v)) };
  const r = await post(`${pending.base}/mobilev2/savetoken`,
    { user_id: merged.userId, roleId: merged.roleId, clientId: pending.code, deviceIdUUID: pending.deviceUUID }, cookies);
  const tokens = [r.json && r.json.token, user.token].filter(Boolean).map(String);
  if (!tokens.length) throw new PortalError("unexpected", "The portal didn't hand back a session token.");
  return {
    v: 1, base: pending.base, code: pending.code, deviceUUID: pending.deviceUUID,
    userId: merged.userId, sessionId: merged.sessionId, roleId: merged.roleId,
    studentId: merged.studentId, apiKey: merged.apiKey,
    tokens: [...new Set(tokens)], cookies, profile: pending.profile || null,
  };
}

/* The student's name and course as the login reply gives them:
   name "MANAN …", profileDesig "(2025-BE-CSE-AI&ML-3 SEM-3 SEM)". */
function profilePart(u) {
  return { name: String(u.name || u.profileName || "").trim().slice(0, 120), course: String(u.profileDesig || "").trim().slice(0, 120) };
}

const DEGREES = {
  BE: "B.E.", BTECH: "B.Tech", ME: "M.E.", MTECH: "M.Tech", BCA: "BCA", MCA: "MCA", BBA: "BBA", MBA: "MBA",
  BSC: "B.Sc", MSC: "M.Sc", BA: "B.A.", MA: "M.A.", BCOM: "B.Com", MCOM: "M.Com", BPHARM: "B.Pharm", MPHARM: "M.Pharm",
  DPHARM: "D.Pharm", PHARMD: "Pharm.D", BARCH: "B.Arch", BDES: "B.Des", MDES: "M.Des", BPT: "BPT", MPT: "MPT",
  BHM: "BHM", BHMCT: "BHMCT", LLB: "LLB", LLM: "LLM", BALLB: "BA LLB", BBALLB: "BBA LLB", PHD: "Ph.D",
};
const capitalise = (w) => (w.length <= 2 && !/[aeiou]/i.test(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1).toLowerCase());

/* The course line, whatever the stream. Chalkpad writes it as
   batch-degree-branch-N SEM, with the branch optional and sometimes in
   several parts:
     "(2025-BE-CSE-AI&ML-3 SEM-3 SEM)"   login reply (profileDesig)
     "2025-BE-CSE-AI&ML-3 SEM 3 SEM"     getUserDetails (stuClassName)
     "2024-BBA-5 SEM", "2023-B.Pharm-7 SEM-7 SEM", "2024-BA-JMC-3 SEM"
   → { batch: "2025", degree: "B.E.", branch: "CSE-AI&ML", semester: "3",
       program: "B.E. CSE-AI&ML" }; fields Chalkpad left out are "". */
export function parseCourse(line) {
  const s = String(line || "").replace(/[()]/g, " ").replace(/\s+/g, " ").trim();
  const out = { batch: "", degree: "", branch: "", semester: "", program: "" };
  if (!s) return out;
  const sem = /(\d{1,2})\s*SEM\b/i.exec(s);
  const parts = (sem ? s.slice(0, sem.index) : s).split("-").map((x) => x.trim()).filter(Boolean);
  if (parts.length && /^\d{4}$/.test(parts[0])) out.batch = parts.shift();
  const degree = parts.shift() || "";
  out.degree = DEGREES[degree.replace(/[.\s&]/g, "").toUpperCase()] || degree;
  out.branch = parts.join("-").toUpperCase();
  out.semester = sem ? String(Number(sem[1])) : "";
  out.program = [out.degree, out.branch].filter(Boolean).join(" ");
  return out;
}

/* → { firstName, lastName, program: "B.E. CSE-AI&ML", semester: "3", branch: "CSE-AI&ML", batch: "2025" } */
export function describeStudent(profile) {
  const words = String((profile && profile.name) || "").split(/\s+/).filter(Boolean).map(capitalise);
  const c = parseCourse(profile && profile.course);
  return { firstName: words[0] || "", lastName: words.slice(1).join(" "), program: c.program, semester: c.semester, branch: c.branch, batch: c.batch };
}

/* A reply that means "sign in again": {"status":"error","code":"403",
   "message":"Your session has expired. Please login again."}. */
/* The portal's own word that the session is over: its JSON "session
   expired" (seen as {"status":"error","code":"403",...}), a 401, or a
   redirect to the sign-in page. An HTML 403 never gets here: post()
   reports that as "blocked". */
function isExpiredReply(r) {
  if (r.status === 401 || (r.status === 403 && r.json) || (r.status >= 300 && r.status < 400)) return true;
  const j = r.json;
  if (!j) return false;
  return (j.status === "error" || String(j.status) === "0") &&
    (String(j.code) === "403" || /expire|log\s*in|session|unauthori/i.test(String(j.message || j.error || "")));
}

const commonPage = (session, id, token, sessionId, cookies) => post(`${session.base}/mobilev2/commonPage`, {
  commonObj: "", commonPageId: String(id), device: DEVICE,
  userId: session.userId, sessionId: sessionId || session.sessionId, roleId: session.roleId,
  securityToken: token, deviceIdUUID: session.deviceUUID,
}, cookies);

/* Subject-wise attendance for `sessionId` (default: the session's own
   semester). Tries the session's tokens in turn and puts the one that
   worked first, so the caller can store the updated session.
   → { subjects, session } — subjects is [] while the college hasn't
   uploaded any attendance for that semester — or throws
   PortalError("expired"). */
export async function fetchAttendance(session, sessionId) {
  const cookies = { ...session.cookies };
  let expired = 0;
  for (const token of session.tokens) {
    const r = await commonPage(session, 28, token, sessionId, cookies);
    if (isExpiredReply(r)) { expired++; continue; }
    const content = r.json && typeof r.json.content === "string" ? r.json.content : "";
    const subjects = parseAttendance(content);
    if (!subjects.length && !/not\s+uploaded/i.test(plain(content))) {
      throw new PortalError("unexpected", content ? "The attendance page changed shape." : "The portal sent no attendance.");
    }
    const tokens = [token, ...session.tokens.filter((t) => t !== token)];
    return { subjects, session: { ...session, tokens, cookies } };
  }
  throw new PortalError(expired ? "expired" : "unexpected");
}

/* Every academic session, oldest first: [{ id, name, start, end }]. */
export async function listSessions(session) {
  const r = await post(`${session.base}/mobilev2/getAllSession`, {
    userId: session.userId, roleId: session.roleId, sessionId: session.sessionId, apiKey: session.apiKey || "",
    securityToken: session.tokens[0], deviceIdUUID: session.deviceUUID, device: DEVICE,
  }, { ...session.cookies });
  let list = r.json;
  if (!list) { try { list = JSON.parse(r.text.trim()); } catch { list = null; } }   // the reply starts with blank lines
  if (!Array.isArray(list)) throw new PortalError(isExpiredReply(r) ? "expired" : "unexpected", "No session list.");
  return list
    .filter((x) => x && /^\d+$/.test(String(x.sessionId)) && /^\d{4}-\d{2}-\d{2}$/.test(x.startDate || ""))
    .map((x) => ({ id: String(x.sessionId), name: String(x.sessionName || "").slice(0, 40), start: x.startDate, end: x.endDate || null }))
    .sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
}

/* The semester running on `today` (YYYY-MM-DD): the newest one that has
   started. (The portal's own "active" flag is 0 for every session.) */
export function pickSession(list, today) {
  const started = (list || []).filter((x) => x.start <= today);
  return started.length ? started[started.length - 1] : null;
}

/* Every class this semester: { code: [["2026-12-01", period, "P"|"A"|"DL"|"ML"], …] }.
   A web endpoint: a mobile call first sets the cookie it needs. That
   call always answers HTTP 500 (December 2026) yet sets the cookie, so
   its status is ignored. */
export async function fetchRegister(session, sessionId) {
  const cookies = {};
  const token = session.tokens[0];
  const sid = sessionId || session.sessionId;
  await post(`${session.base}/mobilev2/showAttendance`, {
    prevNext: "0", userId: session.userId, sessionId: sid, apiKey: session.apiKey || "",
    roleId: session.roleId, month: "", securityToken: token, deviceIdUUID: session.deviceUUID,
  }, cookies, { allowError: true });
  const r = await post(`${session.base}/chalkpadpro/studentDetails/getAttendanceRegister`, {
    studentId: session.studentId || session.userId, sessionId: sid, userId: session.userId,
    apiKey: session.apiKey || "", roleId: session.roleId, securityToken: token, deviceIdUUID: session.deviceUUID,
  }, cookies);
  if (r.status !== 200) throw new PortalError("unexpected", "Register: HTTP " + r.status);
  return parseRegister(r.text);
}

/* The grade card: [{ sem, sgpa, cgpa, subjects: [{ code, name, credits, grade }] }]. */
export async function fetchGradeCard(session) {
  const r = await commonPage(session, 31, session.tokens[0], null, { ...session.cookies });
  if (isExpiredReply(r)) throw new PortalError("expired");
  const content = r.json && typeof r.json.content === "string" ? r.json.content : "";
  return parseGradeCard(content);
}

/* ---- Who the student is ----
   getUserDetails answers with the whole admission record: parents,
   addresses, phone numbers, date of birth. Synora takes the roll number,
   name, course line and photo link and drops the rest right here, so
   nothing else is ever kept or logged. → { rollNo, name, course, photo } */
export async function fetchStudent(session) {
  let expired = 0;
  for (const token of session.tokens) {
    const r = await post(`${session.base}/mobilev2/getUserDetails`, {
      userId: session.userId, sessionId: session.sessionId, roleId: session.roleId, apiKey: session.apiKey || "",
      securityToken: token, deviceIdUUID: session.deviceUUID,
    }, { ...session.cookies });
    if (isExpiredReply(r)) { expired++; continue; }
    const j = r.json;
    const row = Array.isArray(j) ? j[0] : j && Array.isArray(j.data) ? j.data[0] : null;
    if (!row || typeof row !== "object") throw new PortalError("unexpected", "No student details.");
    return studentPart(row);
  }
  throw new PortalError(expired ? "expired" : "unexpected");
}

export function studentPart(row) {
  const roll = String(row.rollNo || row.regNo || "").trim();
  const photo = String(row.photo || "").trim();
  return {
    rollNo: /^[A-Za-z0-9]{4,20}$/.test(roll) ? roll : "",
    name: String(row.firstName || "").replace(/\s+/g, " ").trim().slice(0, 120),
    course: String(row.stuClassName || "").replace(/\s+/g, " ").trim().slice(0, 120),
    photo: isPhotoUrl(photo) ? photo : "",
  };
}

/* Student photos sit in the college's public S3 bucket. Only such a link
   is ever fetched (server/app.js, /api/portal/photo). */
export function isPhotoUrl(u) {
  try {
    const url = new URL(u);
    return url.protocol === "https:" && /(^|\.)amazonaws\.com$/i.test(url.hostname) && /\.(jpe?g|png|webp)$/i.test(url.pathname);
  } catch { return false; }
}

/* This semester's subjects as the college registered them (commonPage 80,
   "Subject(s) Details (3 SEM)"): name, code, type, group and credits —
   every subject, including ones with no attendance yet.
   → { semester: "3", subjects: [{ code, name, type, group, credits, optional }] } */
export async function fetchSubjectDetails(session, sessionId) {
  const r = await commonPage(session, 80, session.tokens[0], sessionId, { ...session.cookies });
  if (isExpiredReply(r)) throw new PortalError("expired");
  const content = r.json && typeof r.json.content === "string" ? r.json.content : "";
  const out = parseSubjectDetails(content);
  if (!out.subjects.length && !out.semester) throw new PortalError("unexpected", "The subject list changed shape.");
  return out;
}

export function parseSubjectDetails(html) {
  const text = String(html);
  const head = /Subject\(s\)\s*Details\s*\(\s*(\d{1,2})\s*SEM/i.exec(plain(text));
  const subjects = [];
  for (const box of text.split(/class\s*=\s*["'][^"']*\bui-subject-wrap\b/i).slice(1)) {
    const field = (label) => {
      const m = new RegExp("<b>\\s*" + label + "\\s*:?\\s*</b>([\\s\\S]*?)</div>", "i").exec(box);
      return m ? plain(m[1]) : "";
    };
    const codeField = field("Subject Code");
    const code = (codeField.match(/[A-Z0-9]{4,20}/i) || [""])[0].toUpperCase();
    const name = field("Subject Name").slice(0, 100);
    if (!CODE_RE.test(code) || !name) continue;
    const credits = Number(field("Credits"));
    const blank = (v) => (/^-*$/.test(v) ? "" : v);
    subjects.push({
      code, name,
      type: blank(field("Subject Type")).slice(0, 30),
      group: blank(field("Group")).slice(0, 40),
      credits: Number.isFinite(credits) && credits > 0 && credits <= 30 ? credits : null,
      optional: /optional/i.test(codeField),
    });
  }
  return { semester: head ? String(Number(head[1])) : "", subjects };
}

/* ---- Parsing commonPage 28 ----
   <div class='tt-box-new'> … <div class='tt-period-number'><span>Database
   Management System</span><span>24CSE0209</span></div> … <b>Delivered :&nbsp</b>104
   … Attended, Absent, DL, ML, Total Percentage, Total Approved DL / ML. */

const decode = (s) => String(s)
  .replace(/&nbsp;?/gi, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<")
  .replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'");
const plain = (html) => decode(String(html).replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
const num = (re, s) => { const m = s.match(re); return m ? Number(m[1]) : null; };
const CODE_RE = /^[A-Z0-9]{4,20}$/;

/* "02 Jul 2026" → "2026-07-02" */
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
function isoDate(s) {
  const m = /(\d{1,2})[\s-]+([A-Za-z]{3})[A-Za-z]*[\s-]+(\d{4})/.exec(s || "");
  if (!m || !MONTHS[m[2].toLowerCase()]) return null;
  return `${m[3]}-${String(MONTHS[m[2].toLowerCase()]).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
}

export function parseAttendance(html) {
  const out = [];
  const boxes = String(html).split(/<div[^>]*class\s*=\s*["'][^"']*\btt-box-new\b[^"']*["'][^>]*>/i).slice(1);
  for (const box of boxes) {
    const head = box.match(/tt-period-number[^>]*>[\s\S]*?<span[^>]*>([\s\S]*?)<\/span>\s*<span[^>]*>([\s\S]*?)<\/span>/i);
    if (!head) continue;
    const name = plain(head[1]).slice(0, 100);
    const code = plain(head[2]).replace(/[()\s]/g, "").toUpperCase();
    const t = plain(box);
    const held = num(/Delivered\s*:\s*(\d+)/i, t);
    if (!name || !CODE_RE.test(code) || held === null) continue;
    const attended = num(/\bAttended\s*:\s*(\d+)/i, t) ?? 0;
    const dl = num(/(?<!Approved\s)\bDL\s*:\s*(\d+)/i, t) ?? 0;
    const ml = num(/(?<!Approved\s)\bML\s*:\s*(\d+)/i, t) ?? 0;
    const from = t.match(/From\s*:\s*(.+?)\s+TO\s*:/i);
    const to = t.match(/TO\s*:\s*(\d{1,2}\s+\w+\s+\d{4})/i);
    out.push({
      code, name, held, attended, dl, ml,
      pct: num(/Percentage\s*:\s*([\d.]+)/i, t),
      from: from ? isoDate(from[1]) : null,
      to: to ? isoDate(to[1]) : null,
    });
  }
  return out;
}

/* ---- Parsing the register ----
   One <thead> per subject ("<th>Database Management System<br>(24CSE0209)</th>"),
   then one cell per class whose id carries the date and period:
   <td id='subject_10580_2026_07_02_1'>1</td> — a running count when present,
   X absent, DL / ML leave. */
export function parseRegister(html) {
  const out = {};
  for (const sec of String(html).split(/<thead[^>]*>/i).slice(1)) {
    const head = sec.match(/<th[^>]*>\s*[^<]+?\s*<br\s*\/?>\s*\(([A-Za-z0-9]{4,20})\)\s*<\/th>/i);
    if (!head) continue;
    const list = [];
    for (const m of sec.matchAll(/<td[^>]*\bid\s*=\s*['"]subject_\d+_(\d{4})_(\d{2})_(\d{2})_(\d{1,2})['"][^>]*>([\s\S]*?)<\/td>/gi)) {
      const v = plain(m[5]);
      const mark = /^(\d+|p)$/i.test(v) ? "P" : /^(x|a)$/i.test(v) ? "A" : /^dl$/i.test(v) ? "DL" : /^ml$/i.test(v) ? "ML" : null;
      if (mark) list.push([`${m[1]}-${m[2]}-${m[3]}`, Number(m[4]), mark]);
    }
    out[head[1].toUpperCase()] = list;
  }
  return out;
}

/* ---- Parsing the grade card ----
   Rows "1 | 24CSE0101 | PROBLEM SOLVING USING PYTHON PROGRAMMING | 5.00 | A",
   then "Study Period: 1 SEM SGPA: 8.84 CGPA: 8.84" closes each semester.
   The header (name, roll number, parents) is skipped: only rows with a
   course code are read. */
const SMALL = new Set(["and", "of", "in", "the", "for", "to", "with", "using", "a", "an", "on"]);
const KEEP = new Set(["AI", "ML", "IOT", "IT", "OS", "DBMS", "UI", "UX", "API", "C", "II", "III", "IV", "VI", "I"]);
function titleCase(s) {
  return String(s).toLowerCase().replace(/[a-z0-9&+#]+/gi, (w, i) => {
    if (KEEP.has(w.toUpperCase())) return w.toUpperCase();
    if (i > 0 && SMALL.has(w)) return w;
    return w[0].toUpperCase() + w.slice(1);
  });
}

export function parseGradeCard(html) {
  const sems = [];
  let rows = [];
  for (const m of String(html).matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...m[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => plain(c[1]));
    const t = cells.join(" ");
    const period = t.match(/Study\s+Period\s*:\s*(\d+)\s*SEM/i);
    if (period) {
      sems.push({ sem: Number(period[1]), sgpa: num(/SGPA\s*:\s*([\d.]+)/i, t), cgpa: num(/CGPA\s*:\s*([\d.]+)/i, t), subjects: rows });
      rows = [];
      continue;
    }
    const code = (cells[1] || "").toUpperCase();
    if (cells.length >= 5 && /^\d{2}[A-Z]{2,5}\d{3,5}$/.test(code) && /^\d+(\.\d+)?$/.test(cells[3])) {
      rows.push({ code, name: titleCase(cells[2]).slice(0, 100), credits: Number(cells[3]), grade: cells[4].toUpperCase().replace(/\s+/g, "") });
    }
  }
  return sems;
}
