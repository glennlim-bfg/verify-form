const { CAPS, FLEX, FLEX_AUTO, F, PLACES, CLOSES, cleanUen, validUen, cleanMobile, validMobile, findAccount, findAccountsByMobile, getAccount, isEligible, counts, mask, maskName, json } = require("../functions/_shared");

exports.handler = async (event) => {
  try {
    const qs = event.queryStringParameters || {};
    const uen = cleanUen(qs.uen), mobile = cleanMobile(qs.mobile), pick = String(qs.accountId || "");
    const { taken, accounts, left, flexLeft } = await counts();
    const placesLeft = Object.values(left).reduce((a, b) => a + b, 0) + flexLeft;
    // Open while any place is left before the closing date. With manual flex, flex places don't keep the form open on their own.
    const open = new Date() <= CLOSES && (Object.values(left).some((n) => n > 0) || (FLEX_AUTO && flexLeft > 0));
    const areas = Object.keys(CAPS).map((a) => ({ name: a, cap: CAPS[a], left: left[a] }));
    const base = { open, placesLeft, total: PLACES, taken, areas, flex: FLEX, flexLeft, flexAuto: FLEX_AUTO };
    if (!uen && !mobile && !pick) return json(200, base);

    // UEN lookups show the company (UENs and company names are public on ACRA).
    // Mobile lookups (and picks from the mobile list) never show the company name, brand or email,
    // so nobody can type in a phone number to find out which company a person belongs to.
    const reply = (acc, hide) => {
      const company = hide ? "" : acc.fields[F.company] || "";
      // Former members (Expired or Offline) cannot sign up: nudge them to rejoin.
      if (!isEligible(acc)) return json(200, { ...base, found: true, eligible: false, company });
      const emails = acc.fields[F.emails] || [], brands = acc.fields[F.brands];
      return json(200, { ...base, found: true, eligible: true, accountId: acc.id, uen: hide ? "" : acc.fields[F.uen] || "",
        alreadySignedUp: accounts.has(acc.id), company, hidden: !!hide, maskedCompany: hide ? maskName(acc.fields[F.company] || "") : "",
        brand: hide ? "" : Array.isArray(brands) ? brands.join(", ") : brands || "", maskedEmail: hide ? "" : mask(emails[0]) });
    };

    if (pick) { const acc = await getAccount(pick); return acc ? reply(acc, true) : json(200, { ...base, found: false, reason: "notfound" }); }
    if (uen) {
      if (!validUen(uen)) return json(200, { ...base, found: false, reason: "format" });
      const acc = await findAccount(uen);
      return acc ? reply(acc) : json(200, { ...base, found: false, reason: "notfound" });
    }
    if (!validMobile(mobile)) return json(200, { ...base, found: false, reason: "format" });
    const { accounts: accs } = await findAccountsByMobile(mobile);
    if (!accs.length) return json(200, { ...base, found: false, reason: "notfound" });
    const ok = accs.filter(isEligible);
    if (ok.length > 1) return json(200, { ...base, found: true, choose: ok.map((a) => ({ accountId: a.id, company: maskName(a.company) })) });
    if (!ok.length) return json(200, { ...base, found: true, eligible: false, company: "" });
    const full = await getAccount(ok[0].id).catch((e) => { console.error(e); return null; });
    if (full) return reply(full, true);
    return json(200, { ...base, found: true, eligible: true, accountId: ok[0].id, uen: "", alreadySignedUp: accounts.has(ok[0].id), company: "", hidden: true, maskedCompany: maskName(ok[0].company), brand: "", maskedEmail: "" });
  } catch (e) { console.error(e); return json(500, { error: "Something went wrong. Please try again." }); }
};
