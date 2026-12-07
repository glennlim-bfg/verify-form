# Brands For Good Verified: verify.bfg.sg

From 2.0.0 the site runs as a Cloudflare Worker (src/worker.js, config in wrangler.jsonc): sign-up form (index.html), AI course (/ai), Claim Builder (/claim) and the /api routes. The Netlify setup below stays as a fallback until the DNS switch.

## Cloudflare
- Secrets (Worker > Settings > Variables and Secrets): AIRTABLE_TOKEN, ANTHROPIC_API_KEY. Optional: CLAIM_MODEL (default claude-sonnet-5-5), CLAIM_SECRET (signs member sessions).
- Deploys: Workers Builds connected to this repo; main = production, dev = preview.
- The AI coach rules live in Airtable (Resources table, record recMNXN3Gciqzi80N), not in this repo. Edit them there.
- Files that are not part of the site are kept out by .assetsignore.

## Netlify (fallback)

Netlify project. Static page (index.html) plus functions that talk to Airtable: lookup and submit (netlify/functions/*.mjs, rate-limited, logic in netlify/lib/), load and ai-signup.

## Deploy
1. Netlify > Add new site > Deploy manually > drag this folder in (or connect a repo).
2. Site settings > Environment variables > add AIRTABLE_TOKEN
   (Airtable personal access token for base "Brands For Good Members"; scopes: data.records:read and data.records:write).
3. Redeploy so the functions pick up the token.
4. Point bfg.sg/verify at the Netlify URL (redirect, or custom domain).

## Rules in the code
- 22 places: 4 each in Inclusive business and Good jobs and skills, 5 in Community giving, 3 each in the other three areas, no flex places; closes 10 December 2026 23:59 SGT (edit CAPS / FLEX / FLEX_AUTO / CLOSES in netlify/functions/_shared.js).
- Active members only: eligible Status = Active, New, Secondary or At Risk (ELIGIBLE in _shared.js). Expired and Offline are turned away with a rejoin prompt.
- Match found: row saved as Confirmed if its area has room, otherwise Waitlist. "Not sure yet" is saved as Needs review so the team can help choose an area. Not found: row saved as Needs review, which does not use a place.
- One sign-up per account. A UEN lookup shows only company, brand and a masked email; a mobile lookup shows none of these.
- Rate limits: 10 lookups and 5 submits per visitor per 3 minutes (config at the bottom of lookup.mjs and submit.mjs).
Version: see CHANGELOG.md (also shown in the page footer; edit VERSION in index.html).

## Publishing (from 3 Dec 2026)
Code lives in GitHub (glennlim-bfg/verify-form); Netlify deploys it automatically.
- `main` = live site. Every push to main is a production deploy (15 Netlify credits; the free plan has 300 a month, shared by all our Netlify sites).
- `dev` = work in progress. Branch deploys are free: check changes on the dev preview link, then merge dev into main once to go live.
- Pushes that change only .md files (README, CHANGELOG) skip the deploy.
