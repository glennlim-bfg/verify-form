const { S, cleanUen, validUen, findAccount, getAccount, isEligible, findSignup, emailMatches, json } = require("./_shared");

// Returns an existing sign-up for editing, only if the caller proves they know a registered contact email.
exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return json(405, { error: "POST only" });
  try {
    const b = JSON.parse(event.body || "{}");
    const accId = /^rec[A-Za-z0-9]{14}$/.test(b.accountId || "") ? b.accountId : "";
    const uen = cleanUen(b.uen);
    if (!accId && !validUen(uen)) return json(400, { error: "Check the registration number." });
    const acc = accId ? await getAccount(accId) : await findAccount(uen);
    if (!acc || !isEligible(acc) || !emailMatches(acc, b.email)) return json(403, { error: "That email doesn't match our records for this company." });
    const rec = await findSignup(acc.id);
    if (!rec) return json(404, { error: "We couldn't find a sign-up to edit." });
    const f = rec.fields;
    return json(200, {
      areas: f[S.areas] || [], claim: f[S.claim] || "",
      confirmerName: f[S.cName] || "", confirmerEmail: f[S.cEmail] || "",
    });
  } catch (e) { console.error(e); return json(500, { error: "Something went wrong. Please try again." }); }
};
