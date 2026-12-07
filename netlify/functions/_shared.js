// Shared Airtable helpers. The token lives only in Netlify environment variables.
const BASE = "appzKq2TUAKUbnsz2";
const ACCOUNTS = "tblFiemoda4RhdYy0";
const SIGNUPS = "tblWwzd9JxL5iLCnj";
const F = {
  company: "fld53VFpkBQIm5rpm",
  uen: "fld7KMqL648T4sOYV",
  brands: "flddQZaWvBSCGZASh",
  emails: "fldtEXgEgl0rkKZnG",
  contacts: "fldwYiKhhJrTJhce6",
  status: "fldkYeiyyzQ1RvtzT",
};
const S = {
  uen: "fldB5wVgJfm1Wwixe", account: "fldQXhEoP2L1l18me", contact: "fld7L3zPUTW5fQs5p",
  areas: "fldF2wn15VCp8dWXx", claim: "fldyVCbTINgtKCP3c", cName: "fldy0zPPkQeGkXGGr",
  cEmail: "fldZ4xuWnz34Atvu4", consent: "fldOFIwilomKFtE2D", status: "fldIlrDmVg1wJxcZg",
  source: "fldx9IAwt6pML6MfC", submitted: "fldxJSFazsjW0Iriw",
  uCompany: "fld9LDKVmYGhaWHY4", uEmail: "fld2Hso0aGmUFG9pf", uMobile: "fldgN8odYC3jtbAYu",
};
const CONTACTS = "tbldsufF6jTDDfpsS";
const C = { account: "fld0SELSISKfKoRVT", company: "fldYggVuwzyzVoKtg", status: "flduri20RQBEtxssj" };
// Only current members can sign up. Everything except Expired and Offline counts as current.
const ELIGIBLE = new Set(["Active", "New", "Secondary", "At Risk"]);
const isEligible = (acc) => ELIGIBLE.has(acc.fields ? acc.fields[F.status] : acc.status);
// Places by claim area, for a good mix (22 in total): 4 in Inclusive business and Good jobs, 5 in Community giving, 3 in each planet and product area.
const CAPS = {
  "Inclusive business": 4, "Good jobs and skills": 4, "Community giving": 5,
  "Carbon measured and reduced": 3, "Waste and circularity": 3, "Certified products": 3,
};
const FLEX = 0; // flex places taken by full areas or "Not sure yet"; 0 since 3 Dec 2026 (moved to the people areas)
// true: once an area is full, the next sign-up takes a flex place automatically (first come, first served).
// false: full areas go to the waitlist, and the team gives out the flex places by hand.
const FLEX_AUTO = true;
const PLACES = Object.values(CAPS).reduce((a, b) => a + b, 0) + FLEX;
const CLOSES = new Date("2026-12-10T23:59:59+08:00");
const AREAS = ["Inclusive business","Community giving","Good jobs and skills","Carbon measured and reduced","Waste and circularity","Certified products","Not sure yet"];

async function at(path, opts = {}) {
  const r = await fetch(`https://api.airtable.com/v0/${BASE}/${path}`, {
    ...opts,
    headers: { Authorization: `Bearer ${process.env.AIRTABLE_TOKEN}`, "Content-Type": "application/json", ...(opts.headers || {}) },
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`Airtable ${r.status}: ${JSON.stringify(j)}`);
  return j;
}
const cleanUen = (v) => String(v || "").toUpperCase().replace(/[^0-9A-Z]/g, "");
const validUen = (u) => /^[0-9A-Z]{6,12}$/.test(u);
const cleanMobile = (v) => String(v || "").replace(/\D/g, "");
const validMobile = (m) => m.length >= 8 && m.length <= 15;
const waLink = (text) => `https://wa.me/6587528845?text=${encodeURIComponent(text)}`;

async function findAccount(uen) {
  const formula = `UPPER(SUBSTITUTE(SUBSTITUTE({ACRA / UEN}," ",""),"-",""))="${uen}"`;
  const q = new URLSearchParams({ filterByFormula: formula, maxRecords: "1", returnFieldsByFieldId: "true" });
  Object.values(F).forEach((f) => q.append("fields[]", f));
  const j = await at(`${ACCOUNTS}?${q}`);
  return j.records[0] || null;
}
async function getAccount(id) {
  // The single-record endpoint ignores fields[], so fetch through the list endpoint with a record id filter.
  if (!/^rec[A-Za-z0-9]{14}$/.test(id)) return null;
  const q = new URLSearchParams({ filterByFormula: `RECORD_ID()="${id}"`, maxRecords: "1", returnFieldsByFieldId: "true" });
  Object.values(F).forEach((f) => q.append("fields[]", f));
  const j = await at(`${ACCOUNTS}?${q}`); return j.records[0] || null;
}
async function findAccountsByMobile(mobile) {
  // Stored as a number with country code (e.g. 6591234567). Try as typed and with 65 added to an 8-digit number.
  // One person can sit on several accounts, so return every distinct account (id, company, status) from the contact's lookups.
  const cands = [mobile]; if (mobile.length === 8) cands.push("65" + mobile);
  const conds = cands.flatMap((c) => [`{Mobile}=${Number(c)}`, `""&{Mobile}="${c}"`]);
  const q = new URLSearchParams({ filterByFormula: `OR(${conds.join(",")})`, maxRecords: "50", returnFieldsByFieldId: "true" });
  [C.account, C.company, C.status].forEach((f) => q.append("fields[]", f));
  const j = await at(`${CONTACTS}?${q}`);
  const seen = new Map();
  for (const r of j.records) {
    const ids = r.fields[C.account] || [], names = r.fields[C.company] || [], sts = r.fields[C.status] || [];
    ids.forEach((id, i) => { if (!seen.has(id)) seen.set(id, { id, company: names[i] || "", status: sts[i] && sts[i].name ? sts[i].name : sts[i] || "" }); });
  }
  return { found: j.records.length, accounts: [...seen.values()].slice(0, 10) };
}
const holdsPlace = (st) => st !== "Waitlist" && st !== "Needs review";
const primaryArea = (r) => (r.fields[S.areas] || [])[0] || "";
// Work out who holds which place: oldest first, each sign-up takes a place in its first area,
// and overflow (a full area, or "Not sure yet") counts against the flex places.
function allocate(rows) {
  const used = Object.fromEntries(Object.keys(CAPS).map((a) => [a, 0]));
  let flex = 0;
  rows.slice().sort((a, b) => a.at.localeCompare(b.at)).forEach((r) => {
    if (CAPS[r.area] != null && used[r.area] < CAPS[r.area]) used[r.area]++; else flex++;
  });
  const left = Object.fromEntries(Object.keys(CAPS).map((a) => [a, Math.max(0, CAPS[a] - used[a])]));
  const flexLeft = Math.max(0, FLEX - flex);
  const taken = Object.values(used).reduce((a, b) => a + b, 0) + flex;
  return { used, left, flex, flexLeft, taken };
}
// Which place a new sign-up in this area would get: "area", "flex", or null (waitlist).
function placeFor(area, alloc) {
  if (CAPS[area] != null && alloc.left[area] > 0) return "area";
  if (FLEX_AUTO && alloc.flexLeft > 0) return "flex";
  return null;
}
async function counts(excludeId) {
  // Read every sign-up once: place-holders (not Waitlist or Needs review) and the accounts already signed up.
  const q = new URLSearchParams({ returnFieldsByFieldId: "true", pageSize: "100" });
  [S.account, S.status, S.areas, S.submitted].forEach((f) => q.append("fields[]", f));
  const rows = []; const accounts = new Set(); let offset;
  do {
    if (offset) q.set("offset", offset);
    const j = await at(`${SIGNUPS}?${q}`);
    for (const r of j.records) {
      (r.fields[S.account] || []).forEach((a) => accounts.add(a));
      if (r.id !== excludeId && holdsPlace(r.fields[S.status]))
        rows.push({ id: r.id, area: primaryArea(r), at: r.fields[S.submitted] || r.createdTime || "" });
    }
    offset = j.offset;
  } while (offset);
  const alloc = allocate(rows);
  return { ...alloc, accounts };
}
async function findSignup(accId) {
  const q = new URLSearchParams({ returnFieldsByFieldId: "true", pageSize: "100" });
  let offset;
  do {
    if (offset) q.set("offset", offset);
    const j = await at(`${SIGNUPS}?${q}`);
    const hit = j.records.find((r) => (r.fields[S.account] || []).includes(accId));
    if (hit) return hit;
    offset = j.offset;
  } while (offset);
  return null;
}
const emailMatches = (acc, email) => {
  const e = String(email || "").trim().toLowerCase();
  return !!e && (acc.fields[F.emails] || []).some((x) => String(x).trim().toLowerCase() === e);
};
// "Brands For Good Ltd" -> "Br**** Fo* Go** Ltd": enough for a person to recognise their own company in a pick list.
const KEEP = new Set(["PTE", "LTD", "PRIVATE", "LIMITED", "LLP", "CO", "INC", "&"]);
const maskName = (n) => String(n || "").split(/\s+/).filter(Boolean).map((w) => (KEEP.has(w.replace(/[.,()]/g, "").toUpperCase()) || w.length <= 2 ? w : w.slice(0, 2) + "*".repeat(w.length - 2))).join(" ");
const mask = (e) => { if (!e || !e.includes("@")) return ""; const [u, d] = e.split("@"); return `${u[0]}${"*".repeat(Math.max(2, Math.min(u.length - 1, 6)))}@${d}`; };
const json = (code, body) => ({ statusCode: code, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }, body: JSON.stringify(body) });

module.exports = { maskName, CAPS, FLEX, FLEX_AUTO, placeFor, holdsPlace, isEligible, getAccount, findAccountsByMobile, cleanMobile, validMobile, waLink, findSignup, emailMatches, S, F, PLACES, CLOSES, AREAS, SIGNUPS, at, cleanUen, validUen, findAccount, counts, mask, json };
