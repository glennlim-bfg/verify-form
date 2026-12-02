const { at, json } = require("./_shared");
const TABLE = "tblPnkGpIxb5V2qVk";
const ACCOUNTS = "tblFiemoda4RhdYy0";
const EMAILS = "fldtEXgEgl0rkKZnG"; // Accounts: contact emails (lookup)
const SEATS = 20;
const A = {
  name: "fldTiPaypZkShQ2il", company: "fldYD9tX679DYOgbS", email: "fldg4Y4zt0TSUM7cr", mobile: "fldKe9IpF5qmKvD2w",
  account: "fldEFnpg4LDd1bPxy", matched: "fldCTJkuynHvZqOrk", consent: "fldbhrSaG8XV1m3Lo", status: "flduvIIUQCcmHtJFb",
  submitted: "fldIuX4H2QCBb7kNv", first: "fldsYP5MEKJfmZ0Ud", price: "fldcpTtkZKZtgh2Ez",
};
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const PRICE_MEMBER = "Member price: S$439.20 nett (10% off the usual S$488 nett).";
const PRICE_OTHER = "We could not match your email to a member account, so we will confirm your price with you.";

async function findAccountByEmail(email) {
  const q = new URLSearchParams({ returnFieldsByFieldId: "true", pageSize: "100" });
  q.append("fields[]", EMAILS);
  let offset;
  do {
    if (offset) q.set("offset", offset);
    const j = await at(`${ACCOUNTS}?${q}`);
    const hit = j.records.find((r) => (r.fields[EMAILS] || []).some((x) => String(x).trim().toLowerCase() === email));
    if (hit) return hit;
    offset = j.offset;
  } while (offset);
  return null;
}
// Seats taken = every sign-up except those marked "Not attending"
async function seatsTaken() {
  const q = new URLSearchParams({ returnFieldsByFieldId: "true", pageSize: "100", filterByFormula: 'NOT({Status}="Not attending")' });
  q.append("fields[]", A.status);
  let n = 0, offset;
  do {
    if (offset) q.set("offset", offset);
    const j = await at(`${TABLE}?${q}`);
    n += j.records.length;
    offset = j.offset;
  } while (offset);
  return n;
}

exports.handler = async (event) => {
  try {
    if (event.httpMethod === "GET") {
      const taken = await seatsTaken();
      return json(200, { seats: SEATS, seatsLeft: Math.max(0, SEATS - taken), full: taken >= SEATS });
    }
    if (event.httpMethod !== "POST") return json(405, { error: "GET or POST only" });
    const b = JSON.parse(event.body || "{}");
    if (b.website) return json(200, { ok: true }); // honeypot
    const name = String(b.name || "").trim().slice(0, 120);
    const company = String(b.company || "").trim().slice(0, 120);
    const email = String(b.email || "").trim().toLowerCase().slice(0, 160);
    const mobile = String(b.mobile || "").trim().slice(0, 30);
    if (name.length < 2) return json(400, { error: "Please add your name." });
    if (!company) return json(400, { error: "Please add your company." });
    if (!EMAIL_RE.test(email)) return json(400, { error: "Please check your email address." });
    if (!/^[+0-9 ()-]{7,}$/.test(mobile)) return json(400, { error: "Please add a mobile number we can reach you on." });
    if (b.consent !== true) return json(400, { error: "Please tick the consent box." });

    const dup = await at(`${TABLE}?${new URLSearchParams({ filterByFormula: `LOWER({Email})="${email.replace(/"/g, "")}"`, maxRecords: "1" })}`);
    if (dup.records.length) return json(200, { ok: true, duplicate: true });

    const taken = await seatsTaken();
    if (taken >= SEATS) return json(409, { error: "All 20 seats are taken.", full: true });

    const acc = await findAccountByEmail(email);
    const fields = {
      [A.name]: name, [A.first]: name.split(/\s+/)[0], [A.company]: company, [A.email]: email, [A.mobile]: mobile,
      [A.matched]: !!acc, [A.price]: acc ? PRICE_MEMBER : PRICE_OTHER, [A.consent]: true, [A.status]: "New",
      [A.submitted]: new Date().toISOString(),
    };
    if (acc) fields[A.account] = [acc.id];
    await at(TABLE, { method: "POST", body: JSON.stringify({ fields, typecast: true }) });
    return json(200, { ok: true, matched: !!acc, seatsLeft: Math.max(0, SEATS - taken - 1) });
  } catch (e) { console.error(e); return json(500, { error: "Something went wrong. Please try again." }); }
};
