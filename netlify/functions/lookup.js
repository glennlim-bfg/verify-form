const { CAPS, FLEX, FLEX_AUTO, F, PLACES, CLOSES, cleanUen, validUen, cleanMobile, validMobile, findAccount, findAccountsByMobile, getAccount, isEligible, counts, mask, json } = require("./_shared");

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

    const reply = (acc) => {
      const company = acc.fields[F.company] || "";
      // Former members (Expired or Offline) cannot sign up: nudge them to rejoin.
      if (!isEligible(acc)) return json(200, { ...base, found: true, eligible: false, company });
      const emails = acc.fields[F.emails] || [], brands = acc.fields[F.brands];
      return json(200, { ...base, found: true, eligible: true, accountId: acc.id, uen: acc.fields[F.uen] || "",
        alreadySignedUp: accounts.has(acc.id), company,
        brand: Array.isArray(brands) ? brands.join(", ") : brands || "", maskedEmail: mask(emails[0]) });
    };

    if (pick) { const acc = await getAccount(pick); return acc ? reply(acc) : json(200, { ...base, found: false, reason: "notfound" }); }
    if (uen) {
      if (!validUen(uen)) return json(200, { ...base, found: false, reason: "format" });
      const acc = await findAccount(uen);
      return acc ? reply(acc) : json(200, { ...base, found: false, reason: "notfound" });
    }
    if (!validMobile(mobile)) return json(200, { ...base, found: false, reason: "format" });
    const { found: nContacts, accounts: accs } = await findAccountsByMobile(mobile);
    if (qs.debug) return json(200, { contactsMatched: nContacts, accountsFound: accs.length });
    if (!accs.length) return json(200, { ...base, found: false, reason: "notfound" });
    const ok = accs.filter(isEligible);
    if (ok.length > 1) return json(200, { ...base, found: true, choose: ok.map((a) => ({ accountId: a.id, company: a.company })) });
    if (!ok.length) return json(200, { ...base, found: true, eligible: false, company: accs[0].company });
    const full = await getAccount(ok[0].id).catch((e) => { console.error(e); return null; });
    if (full) return reply(full);
    return json(200, { ...base, found: true, eligible: true, accountId: ok[0].id, uen: "", alreadySignedUp: accounts.has(ok[0].id), company: ok[0].company, brand: "", maskedEmail: "" });
  } catch (e) { console.error(e); return json(500, { error: "Something went wrong. Please try again." }); }
};
