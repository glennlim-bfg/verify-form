# Changelog

## 2.0.4 (7 Dec 2026)
- One more place in Community giving (5 instead of 4), so 22 places in total.

## 2.0.3 (5 Dec 2026)
- Removed the old AI course page (ai.html) and its /api/ai-signup function. The /ai redirect to join.bfg.sg/ai stays.

## 2.0.2 (5 Dec 2026)
- The AI course sign-up moved to join.bfg.sg/ai. verify.bfg.sg/ai and /ai.html now send visitors there (permanent redirect). ai.html and /api/ai-signup are left in place but no longer reachable from the page.

## 2.0.0 (4 Dec 2026)
- Moving to Cloudflare: one Worker (src/worker.js, wrangler.jsonc) serves the sign-up form, /ai and the new /claim page plus every /api route. Netlify keeps working as a fallback until the switch.
- New Claim Builder at /claim (claim.html, src/claim.js): pilot members sign in with UEN or mobile plus their email on file, then an AI claim coach helps them draft one claim at a time. Drafts save to the Verified Claims table in Airtable; "Send to my claim coach" sets the status to Ready for coach. Claims the coach has picked up are locked.
- The AI coach rules are not in this repo. They live in Airtable (Resources > "Verified Claim Builder - AI coach rules") and are read at runtime, refreshed every 5 minutes.
- Attempt limits on Cloudflare (per visitor per minute): lookup 6, submit/load/ai-signup 4, claim 12. The page-load count call is not limited.

## 1.8.1 (3 Dec 2026)
- A mobile lookup now shows the member's company name partly hidden (e.g. "Br**** Fo* Go** Ltd"), so members can see we found the right membership.

## 1.8.0 (3 Dec 2026)
- Mobile lookups no longer show the company name, brand or masked email, so a phone number can't be used to find out which company a person belongs to. A number linked to several companies shows partly hidden names (e.g. "Br**** Fo* Go** Ltd") to choose from. UEN lookups are unchanged.
- Attempt limits: /api/lookup allows 10 requests and /api/submit 5 requests per visitor every 3 minutes; Netlify blocks the rest and the page asks the person to wait. (The free plan allows 2 such rules.)
- Removed the debug=1 switch from /api/lookup.
- lookup and submit moved to Netlify's newer function format (netlify/functions/*.mjs, logic in netlify/lib/) because rate limits only work there.

## 1.7.0 (3 Dec 2026)
- 21 places: the 2 flex places are replaced by an extra place in each "people" area. Inclusive business, Good jobs and skills and Community giving now have 4 places each; Carbon, Waste and Certified products keep 3 each.
- "Not sure yet" is saved as Needs review (no place used) and the member is told we'll help them choose an area.
- The "pilot is full" message shows the real total.
- Netlify skips the deploy when a push changes only .md files (each production deploy costs 15 credits).

## 1.6.0 (3 Dec 2026)
- Places are now capped by claim area for a good mix: 3 in each of the six areas, plus 2 flex places (20 in total). Edit CAPS, FLEX and FLEX_AUTO in netlify/functions/_shared.js.
- Members choose one main area (was: one or more). Each area shows how many places are left.
- Places are worked out oldest first: a sign-up takes a place in its area; once the area is full (or for "Not sure yet") it takes a flex place; when those are gone it goes to the Waitlist.
- FLEX_AUTO = false hands the flex places out by hand instead: full areas go to the Waitlist and the team confirms flex places in Airtable.
- Editing a sign-up cannot move it into a full area.
- The waitlist message names the area that is full. The form closes when all 20 places are taken or on 10 December.

## 1.5.2 (26 Nov 2026)
- Mobile lookup reads each contact's company and status straight from the Contacts table (one call) and matches the number as a number or as text. A failed account fetch can no longer turn into "not found".
- /api/lookup?mobile=...&debug=1 returns only how many contacts and accounts matched, to help diagnose.

## 1.5.1 (26 Nov 2026)
- Fix: mobile lookup never matched because the account was fetched with a call that ignores field selection. Accounts are now fetched through the list call.
- A mobile number linked to several accounts now shows a "Which company?" pick list instead of taking the first account (which could be a former one).

## 1.5.0 (26 Nov 2026)
- Verified form is for active members only: wording on the page, and the check now rejects former members (Status Expired or Offline) with a prompt to rejoin at bfg.sg/join or WhatsApp Jessie (+65 8752 8845).
- First page accepts a mobile number as well as a UEN. The mobile is matched to a contact, then to their account.
- When no match is found, a WhatsApp Jessie button (prefilled message) is shown above the leave-your-details form. That form now also takes a mobile and stores company, email and mobile in new "Unmatched" columns on Verified Sign-ups. An Airtable automation (draft) emails hello@ when a row becomes "Needs review".
- "Needs review" rows no longer use up one of the 20 places.
- Sign-ups are tied to the account record, so accounts with no UEN on file can still sign up through a mobile match.

## 1.4.0 (25 Nov 2026)
- Course page: capped at 20 seats (live count on the page; a full message once taken). Last page is now a plain confirmation with no WhatsApp step; the confirmation email is sent by an Airtable automation.
- Sign-ups also store first name and a price note for the email.

## 1.3.0 (25 Nov 2026)
- New page /ai: member registration for the Building Your Executive Assistant course (11 Dec 2026). Saves name, company, email, mobile and consent to the AI Course Sign-ups table, matches the email to a member account, then hands off to the course provider on WhatsApp.

## 1.2.0 (25 Nov 2026)
- Label changed to "Your Business Registration Number (e.g. ACRA UEN)"; sample number is no longer a real member's.
- Existing sign-ups can be edited: confirm the email on file, then change areas, claim and confirmer.
- Logo links back to the start. Version shown in the page footer.

## 1.1.0 (25 Nov 2026)
- Registration number check loosened (6 to 12 letters and digits) so test numbers work.
- Confirmation wording: "We have sent a confirmation email for your records."

## 1.0.0 (25 Nov 2026)
- First release: registration number lookup, claim areas, one-line claim, optional confirmer, consent, 20-place counter, waitlist.
