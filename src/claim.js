// /api/claim — the Verified Claim Builder. Members sign in with their UEN (or mobile) plus a contact email on file,
// then chat with an AI coach that drafts one claim at a time into the Verified Claims table.
// The coach's rules are NOT in this repo: they live in Airtable (Resources table, record below) and are read at runtime.
import shared from "../netlify/functions/_shared.js";
const { at, F, S, SIGNUPS, cleanUen, validUen, cleanMobile, validMobile, findAccount, getAccount, findAccountsByMobile, isEligible, findSignup, emailMatches } = shared;

const RESOURCES = "tblPzZAMF1BG3eBm1", RULES_REC = "recMNXN3Gciqzi80N", RULES_FIELD = "fldiZJvrfZR9eq2wK";
const CLAIMS = "tblE86sJXDmFuDHIL", ACC_CLAIMS = "fldO2jzswd80ke9PI";
const V = {
  headline: "fldvRCvMgpaoWqilw", statement: "fldm0BIUukG3TBbGa", area: "fld0tms49yS2NzRBs", subArea: "fldWiB2V3dBDKF2V7",
  figure: "fldVWrSPsRPI4tgrL", base: "fld0KR11OLI0b7QbX", period: "fldvnPxsSlr036A9D", label: "fld5Q6q3BBWGst7M7",
  proof: "fldyqE7HYC81AUDMH", confirmerName: "fldTaoesB3FtBbiPV", confirmerOrg: "fldNfY4CJIOrawiXP", confirmerEmail: "fldKohwAllae8MvGJ",
  notes: "fldIxcSHkZtL6WW4A", convo: "fld90MQZSfA4BzjzI", status: "fld2JytukksZUDYJU", saved: "fld111OeDyy5zauyQ",
  signup: "fldseMXNl6jLICGz0", account: "fld4ZTKgjObt95F0b",
};
const TEXT = ["headline", "statement", "subArea", "figure", "base", "period", "proof", "confirmerName", "confirmerOrg", "confirmerEmail"];
const AREAS6 = ["Inclusive business", "Good jobs and skills", "Community giving", "Carbon measured and reduced", "Waste and circularity", "Certified products"];
const LABELS = ["Confirmed", "Listed", "Declared"];
const EDITABLE = new Set(["", "Drafting", "Ready for coach"]);
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const LOCKED = "Your claim coach is already looking at this claim, so it can't be changed here. WhatsApp Jessie on +65 8752 8845 if something needs fixing.";

const TOOL = {
  name: "coach_reply",
  description: "Reply to the member and update the claim draft.",
  input_schema: {
    type: "object",
    properties: {
      message: { type: "string", description: "What you say to the member: 2-4 short sentences and one question." },
      suggestions: { type: "array", items: { type: "string" }, maxItems: 3, description: "Up to 3 short replies the member could tap." },
      draft: {
        type: "object",
        properties: {
          headline: { type: "string" }, statement: { type: "string" },
          area: { type: "string", enum: ["", ...AREAS6] }, subArea: { type: "string" },
          figure: { type: "string" }, base: { type: "string" }, period: { type: "string" },
          label: { type: "string", enum: ["", ...LABELS] }, proof: { type: "string" },
          confirmerName: { type: "string" }, confirmerOrg: { type: "string" }, confirmerEmail: { type: "string" },
        },
      },
      missing: { type: "array", items: { type: "string" }, description: "What is still needed, in plain words." },
      coachNotes: { type: "string", description: "Short notes for the human claim coach (other claims spotted, doubts, related parties)." },
      ready: { type: "boolean" },
    },
    required: ["message", "draft", "missing", "ready"],
  },
};

let rulesCache = { text: "", at: 0 };
async function rules() {
  if (rulesCache.text && Date.now() - rulesCache.at < 5 * 60 * 1000) return rulesCache.text;
  const q = new URLSearchParams({ filterByFormula: `RECORD_ID()="${RULES_REC}"`, maxRecords: "1", returnFieldsByFieldId: "true" });
  q.append("fields[]", RULES_FIELD);
  const j = await at(`${RESOURCES}?${q}`);
  const text = (j.records[0] && j.records[0].fields[RULES_FIELD]) || "";
  if (!text) throw new Error("Claim rules record is empty");
  rulesCache = { text, at: Date.now() };
  return text;
}

// Signed session token: accountId.expiry.signature (12 hours).
const enc = new TextEncoder();
const secret = () => process.env.CLAIM_SECRET || "claim:" + (process.env.AIRTABLE_TOKEN || "");
async function sign(s) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret()), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(s)));
  return btoa(String.fromCharCode(...sig)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function makeToken(id) { const s = `${id}.${Date.now() + 12 * 3600 * 1000}`; return `${s}.${await sign(s)}`; }
async function readToken(t) {
  const [id, exp, sig] = String(t || "").split(".");
  if (!/^rec[A-Za-z0-9]{14}$/.test(id || "") || !(Number(exp) > Date.now())) return null;
  return sig === (await sign(`${id}.${exp}`)) ? id : null;
}

const out = (code, body) => ({ code, body });
const clip = (v, n) => String(v == null ? "" : v).trim().slice(0, n);
function cleanDraft(d) {
  d = d || {};
  const o = {};
  TEXT.forEach((k) => (o[k] = clip(d[k], k === "statement" || k === "proof" ? 1200 : 300)));
  o.area = AREAS6.includes(d.area) ? d.area : "";
  o.label = LABELS.includes(d.label) ? d.label : "";
  return o;
}
const fromRecord = (r) => {
  const f = r.fields, d = {};
  TEXT.forEach((k) => (d[k] = f[V[k]] || ""));
  d.area = (f[V.area] && f[V.area].name) || f[V.area] || "";
  d.label = (f[V.label] && f[V.label].name) || f[V.label] || "";
  const st = (f[V.status] && f[V.status].name) || f[V.status] || "";
  return { id: r.id, status: st, editable: EDITABLE.has(st), saved: f[V.saved] || "", draft: d };
};

async function accountClaims(accId) {
  const q = new URLSearchParams({ filterByFormula: `RECORD_ID()="${accId}"`, maxRecords: "1", returnFieldsByFieldId: "true" });
  q.append("fields[]", ACC_CLAIMS);
  const a = await at(`tblFiemoda4RhdYy0?${q}`);
  const ids = ((a.records[0] && a.records[0].fields[ACC_CLAIMS]) || []).slice(0, 40);
  if (!ids.length) return [];
  const cq = new URLSearchParams({ filterByFormula: `OR(${ids.map((i) => `RECORD_ID()="${i}"`).join(",")})`, returnFieldsByFieldId: "true" });
  const j = await at(`${CLAIMS}?${cq}`);
  return j.records.map(fromRecord).sort((x, y) => String(y.saved).localeCompare(String(x.saved)));
}
async function member(accId) {
  const acc = await getAccount(accId);
  if (!acc || !isEligible(acc)) return null;
  const su = await findSignup(acc.id);
  const brands = acc.fields[F.brands];
  return {
    acc, signupId: su ? su.id : "",
    company: acc.fields[F.company] || "", brand: Array.isArray(brands) ? brands.join(", ") : brands || "",
    signup: su ? { area: (su.fields[S.areas] || [])[0] || "", claim: su.fields[S.claim] || "", confirmer: su.fields[S.cName] || "" } : null,
  };
}

async function accountFromSignupUen(uen, email) {
  const f = `UPPER(SUBSTITUTE(SUBSTITUTE({UEN entered}," ",""),"-",""))="${uen}"`;
  const q = new URLSearchParams({ filterByFormula: f, maxRecords: "5", returnFieldsByFieldId: "true" });
  q.append("fields[]", S.account);
  const j = await at(`${SIGNUPS}?${q}`);
  for (const r of j.records || []) for (const id of r.fields[S.account] || []) {
    const full = await getAccount(id);
    if (full && emailMatches(full, email)) return full;
  }
  return null;
}

async function signin(b) {
  const email = clip(b.email, 160).toLowerCase();
  const NO = out(403, { error: "We couldn't sign you in. Use your company's registration number (UEN) or your mobile, and the email we have on file." });
  if (!EMAIL_RE.test(email)) return out(400, { error: "Please check your email address." });
  let acc = null;
  const uen = cleanUen(b.uen), mob = cleanMobile(b.mobile);
  if (uen) {
    if (!validUen(uen)) return out(400, { error: "Please check the registration number." });
    acc = await findAccount(uen);
    if (acc && !emailMatches(acc, email)) acc = null;
    // Also accept the UEN the member typed on their Verified sign-up, which can differ from the one on file.
    if (!acc) acc = await accountFromSignupUen(uen, email);
  } else if (validMobile(mob)) {
    const { accounts } = await findAccountsByMobile(mob);
    for (const a of accounts.filter(isEligible)) {
      const full = await getAccount(a.id);
      if (full && emailMatches(full, email)) { acc = full; break; }
    }
  } else return out(400, { error: "Add your company's registration number (UEN) or your mobile." });
  if (!acc || !isEligible(acc)) return NO;
  const m = await member(acc.id);
  if (!m || !m.signup) return out(403, { error: "The Claim Builder is for Verified pilot members. Sign up at verify.bfg.sg first, or WhatsApp Jessie on +65 8752 8845." });
  return out(200, { token: await makeToken(acc.id), company: m.company, brand: m.brand, signup: m.signup, claims: await accountClaims(acc.id) });
}

async function chat(accId, b) {
  if (!process.env.ANTHROPIC_API_KEY) return out(503, { error: "The claim coach isn't switched on yet. Please try again later." });
  const m = await member(accId);
  if (!m) return out(403, { error: "Please sign in again." });
  const draft = cleanDraft(b.draft);
  const hasDraft = Object.values(draft).some(Boolean);
  const start = b.fresh
    ? "[Start] The member wants to start a NEW claim, separate from any earlier one. Greet them briefly and ask what they did."
    : `[Start] Greet ${m.brand || m.company} by name, reflect their one-line sign-up claim back in plain words, and ${hasDraft ? "pick up from the current draft" : "ask your first question"}.`;
  const msgs = [{ role: "user", content: start }];
  (Array.isArray(b.messages) ? b.messages : []).slice(-40).forEach((x) => {
    const role = x && x.role === "assistant" ? "assistant" : "user";
    const content = clip(x && x.content, 1500);
    if (!content) return;
    const last = msgs[msgs.length - 1];
    if (last.role === role) last.content += "\n\n" + content; else msgs.push({ role, content });
  });
  if (msgs[msgs.length - 1].role !== "user") msgs.push({ role: "user", content: "(continue)" });
  const about = [
    "ABOUT THIS MEMBER",
    `Company: ${m.company}`, `Brand: ${m.brand || "-"}`,
    `Sign-up area: ${(m.signup && m.signup.area) || "-"}`, `One-line sign-up claim: ${(m.signup && m.signup.claim) || "-"}`,
    `Confirmer named at sign-up: ${(m.signup && m.signup.confirmer) || "-"}`,
    `Current draft: ${JSON.stringify(draft)}`,
    `Today: ${new Date().toLocaleDateString("en-SG", { timeZone: "Asia/Singapore", day: "numeric", month: "long", year: "numeric" })}`,
  ].join("\n");
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: process.env.CLAIM_MODEL || "claude-sonnet-5-5", max_tokens: 4000,
      system: [{ type: "text", text: await rules(), cache_control: { type: "ephemeral" } }, { type: "text", text: about + "\n\nALWAYS answer by calling the coach_reply tool exactly once. Do not write any other text." }],
      tools: [TOOL], tool_choice: { type: "auto" }, messages: msgs,
    }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { console.error("Anthropic", r.status, JSON.stringify(j).slice(0, 500)); return out(502, { error: "The claim coach is busy. Please try again in a minute." }); }
  const use = (j.content || []).find((c) => c.type === "tool_use" && c.name === "coach_reply");
  const said = (j.content || []).filter((c) => c.type === "text").map((c) => c.text).join("\n").trim();
  if (!use && !said) return out(502, { error: "The claim coach didn't reply. Please try again." });
  // If the model answered in plain text instead of the tool, keep the draft as it was.
  const x = use ? use.input || {} : { message: said, draft, missing: [], ready: false };
  const nd = cleanDraft(x.draft);
  if (nd.confirmerEmail && !EMAIL_RE.test(nd.confirmerEmail)) nd.confirmerEmail = "";
  return out(200, {
    message: clip(x.message, 2000), suggestions: (x.suggestions || []).slice(0, 3).map((s) => clip(s, 120)).filter(Boolean),
    draft: nd, missing: (x.missing || []).slice(0, 10).map((s) => clip(s, 200)), coachNotes: clip(x.coachNotes, 1500), ready: x.ready === true,
  });
}

async function save(accId, b) {
  const m = await member(accId);
  if (!m) return out(403, { error: "Please sign in again." });
  const d = cleanDraft(b.draft);
  if (d.confirmerEmail && !EMAIL_RE.test(d.confirmerEmail)) return out(400, { error: "Check the confirmer's email." });
  const ready = b.ready === true;
  const missing = (Array.isArray(b.missing) ? b.missing : []).slice(0, 10).map((s) => clip(s, 200)).filter(Boolean);
  const notes = [clip(b.notes, 1500), missing.length ? "Still needed: " + missing.join("; ") : ""].filter(Boolean).join("\n\n");
  const transcript = (Array.isArray(b.transcript) ? b.transcript : []).slice(-80)
    .map((x) => `${x && x.role === "assistant" ? "Coach (AI)" : "Member"}: ${clip(x && x.content, 1500)}`).join("\n\n").slice(0, 90000);
  const fields = {
    [V.status]: ready ? "Ready for coach" : "Drafting", [V.saved]: new Date().toISOString(),
    [V.notes]: notes, [V.convo]: transcript, [V.account]: [accId],
    [V.area]: d.area || null, [V.label]: d.label || null,
  };
  TEXT.forEach((k) => (fields[V[k]] = d[k]));
  if (!fields[V.headline]) fields[V.headline] = "Draft claim";
  if (m.signupId) fields[V.signup] = [m.signupId];
  let id = /^rec[A-Za-z0-9]{14}$/.test(b.claimId || "") ? b.claimId : "";
  if (id) {
    const mine = await accountClaims(accId);
    const c = mine.find((x) => x.id === id);
    if (!c) return out(404, { error: "We couldn't find that claim." });
    if (!c.editable) return out(409, { error: LOCKED, locked: true });
    await at(`${CLAIMS}/${id}`, { method: "PATCH", body: JSON.stringify({ fields, typecast: true }) });
  } else {
    const r = await at(CLAIMS, { method: "POST", body: JSON.stringify({ fields, typecast: true }) });
    id = r.id;
  }
  return out(200, { ok: true, claimId: id, status: fields[V.status] });
}

export async function handleClaim(b) {
  try {
    if (b.website) return out(200, { ok: true }); // honeypot
    if (b.action === "signin") return await signin(b);
    const accId = await readToken(b.token);
    if (!accId) return out(401, { error: "Your session has ended. Please sign in again.", signin: true });
    if (b.action === "chat") return await chat(accId, b);
    if (b.action === "save") return await save(accId, b);
    if (b.action === "claims") return out(200, { claims: await accountClaims(accId) });
    return out(400, { error: "Unknown action." });
  } catch (e) { console.error(e); return out(500, { error: "Something went wrong. Please try again." }); }
}
