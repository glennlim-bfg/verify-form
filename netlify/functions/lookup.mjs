// Public endpoint /api/lookup with a per-visitor limit: 10 requests per 3 minutes (Netlify blocks the rest with HTTP 429).
// The logic lives in netlify/lib/lookup-handler.js; this file adapts it to Netlify's newer function format,
// which is the only one that supports rate limits in code. The free plan allows 2 such rules per project.
import mod from "../lib/lookup-handler.js";

export default async (req) => {
  const url = new URL(req.url);
  const event = {
    httpMethod: req.method,
    queryStringParameters: Object.fromEntries(url.searchParams),
    body: req.method === "GET" || req.method === "HEAD" ? null : await req.text(),
  };
  const r = await mod.handler(event);
  return new Response(r.body, { status: r.statusCode, headers: r.headers });
};

export const config = {
  path: "/api/lookup",
  rateLimit: { windowLimit: 10, windowSize: 180, aggregateBy: ["ip", "domain"] },
};
