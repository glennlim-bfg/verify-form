const { placeFor, holdsPlace, isEligible, getAccount, cleanMobile, validMobile, findSignup, emailMatches, S, F, PLACES, CLOSES, AREAS, SIGNUPS, at, cleanUen, validUen, findAccount, counts, json } = require("../functions/_shared");

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return json(405, { error: "POST only" });
  try {
    const b = JSON.parse(event.body || "{}");
    if (b.website) return json(200, { ok: true }); // honeypot
    const uen = cleanUen(b.uen);
    // One main area per sign-up: it decides which place the member takes.
    const area = [b.area, ...(Array.isArray(b.areas) ? b.areas : [])].find((a) => AREAS.includes(a)) || "";
    const areas = area ? [area] : [];
    let claim = String(b.claim || "").trim().slice(0, 400);
    const cName = String(b.confirmerName || "").trim().slice(0, 120);
    const cEmail = String(b.confirmerEmail || "").trim().slice(0, 160);
    const accId = /^rec[A-Za-z0-9]{14}$/.test(b.accountId || "") ? b.accountId : "";
    if (!accId && !validUen(uen) && !(b.companyName && b.contactEmail)) return json(400, { error: "Please check the registration number." });
    if (!area) return json(400, { error: "Choose the area for your claim." });
    if (claim.length < 10) return json(400, { error: "Write your claim in one line." });
    if (cEmail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cEmail)) return json(400, { error: "Check the confirmer's email." });
    if (b.consent !== true) return json(400, { error: "Please tick the consent box." });

    let acc = accId ? await getAccount(accId) : await findAccount(uen);
    if (acc && !isEligible(acc)) return json(403, { error: "This company is not an active member.", inactive: true });
    if (b.edit) {
      if (!acc || !emailMatches(acc, b.email)) return json(403, { error: "That email doesn't match our records for this company." });
      const rec = await findSignup(acc.id);
      if (!rec) return json(404, { error: "We couldn't find a sign-up to edit." });
      const oldArea = (rec.fields[S.areas] || [])[0] || "";
      if (area !== oldArea && holdsPlace(rec.fields[S.status])) {
        const others = await counts(rec.id);
        if (!placeFor(area, others)) return json(409, { error: `${area} is full. Keep your current area (${oldArea}), or WhatsApp Jessie on +65 8752 8845 to talk it through.`, areaFull: true });
      }
      await at(`${SIGNUPS}/${rec.id}`, { method: "PATCH", body: JSON.stringify({ fields: {
        [S.areas]: areas, [S.claim]: claim, [S.cName]: cName, [S.cEmail]: cEmail || null }, typecast: true }) });
      return json(200, { ok: true, edited: true });
    }
    let nm = "", em = "", mob = "";
    const alloc = await counts();
    const { accounts } = alloc;
    if (acc && accounts.has(acc.id)) return json(409, { error: "This company has already signed up." });

    if (!acc) {
      nm = String(b.companyName || "").trim().slice(0, 120); em = String(b.contactEmail || "").trim().slice(0, 160);
      mob = cleanMobile(b.contactMobile);
      if (!nm || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) return json(400, { error: "Add your company name and a contact email so we can find you." });
      if (mob && !validMobile(mob)) return json(400, { error: "Check the mobile number." });
    }
    const place = new Date() <= CLOSES ? placeFor(area, alloc) : null;
    // "Not sure yet" with no flex place: our team helps choose an area by hand, without using a place.
    const unsure = !!acc && !place && area === "Not sure yet" && new Date() <= CLOSES;
    const status = !acc || unsure ? "Needs review" : place ? "Confirmed" : "Waitlist";
    const fields = {
      [S.uen]: uen || (acc && acc.fields[F.uen]) || "", [S.areas]: areas, [S.claim]: claim, [S.consent]: true, [S.status]: status,
      [S.source]: "Form", [S.submitted]: new Date().toISOString(),
    };
    if (acc) { fields[S.account] = [acc.id]; const c = (acc.fields[F.contacts] || [])[0]; if (c) fields[S.contact] = [c]; }
    if (!acc) { fields[S.uCompany] = nm; fields[S.uEmail] = em; if (mob) fields[S.uMobile] = mob; }
    if (cName) fields[S.cName] = cName;
    if (cEmail) fields[S.cEmail] = cEmail;
    const rec = await at(SIGNUPS, { method: "POST", body: JSON.stringify({ fields, typecast: true }) });
    return json(200, { ok: true, status, place, area, unsure, matched: !!acc, id: rec.id });
  } catch (e) { console.error(e); return json(500, { error: "Something went wrong. Please try again." }); }
};
