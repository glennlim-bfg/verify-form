// Cloudflare Worker for verify.bfg.sg: serves the pages (static assets) and the /api routes.
// The /api logic is shared with the old Netlify functions, so the Netlify site keeps working as a fallback.
import lookup from "../netlify/lib/lookup-handler.js";
import submit from "../netlify/lib/submit-handler.js";
import load from "../netlify/functions/load.js";
import aiSignup from "../netlify/functions/ai-signup.js";
import { handleClaim } from "./claim.js";

const ROUTES = {
  "/api/lookup": { h: lookup.handler, limit: "LOOKUP_LIMIT" },
  "/api/submit": { h: submit.handler, limit: "SUBMIT_LIMIT" },
  "/api/load": { h: load.handler, limit: "SUBMIT_LIMIT" },
  "/api/ai-signup": { h: aiSignup.handler, limit: "SUBMIT_LIMIT", postOnly: true },
};
const HEADERS = { "Content-Type": "application/json", "Cache-Control": "no-store" };
const tooMany = () => new Response(JSON.stringify({ error: "Too many tries. Please wait a minute and try again." }), { status: 429, headers: HEADERS });

async function limited(env, name, req, path) {
  const rl = env[name];
  if (!rl) return false;
  const ip = req.headers.get("cf-connecting-ip") || "unknown";
  const { success } = await rl.limit({ key: `${path}:${ip}` });
  return !success;
}

export default {
  async fetch(req, env) {
    // Copy secrets and settings into process.env for the shared Node-style code.
    for (const k of ["AIRTABLE_TOKEN", "ANTHROPIC_API_KEY", "CLAIM_MODEL", "CLAIM_SECRET"]) if (env[k]) process.env[k] = env[k];
    const url = new URL(req.url);
    const path = url.pathname.replace(/\/+$/, "");

    // The AI course moved to join.bfg.sg/ai (5 Dec 2026).
    if (path === "/ai" || path === "/ai.html") return Response.redirect("https://join.bfg.sg/ai" + url.search, 301);

    if (path === "/api/claim") {
      if (req.method !== "POST") return new Response(JSON.stringify({ error: "POST only" }), { status: 405, headers: HEADERS });
      if (await limited(env, "CLAIM_LIMIT", req, path)) return tooMany();
      let b = {};
      try { b = JSON.parse(await req.text()); } catch {}
      const r = await handleClaim(b || {});
      return new Response(JSON.stringify(r.body), { status: r.code, headers: HEADERS });
    }
    const route = ROUTES[path];
    if (route) {
      if (route.limit && (req.method === "POST" || path === "/api/lookup") && !(path === "/api/lookup" && !url.search) && await limited(env, route.limit, req, path)) return tooMany();
      const event = {
        httpMethod: req.method,
        queryStringParameters: Object.fromEntries(url.searchParams),
        body: req.method === "GET" || req.method === "HEAD" ? null : await req.text(),
      };
      const r = await route.h(event);
      return new Response(r.body, { status: r.statusCode, headers: r.headers });
    }
    if (path.startsWith("/api/")) return new Response(JSON.stringify({ error: "Not found" }), { status: 404, headers: HEADERS });
    return env.ASSETS.fetch(req);
  },
};
