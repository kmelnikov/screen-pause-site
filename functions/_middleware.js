const TRACKED_PATHS = new Set([
  "/",
  "/compare",
  "/compare/",
  "/support",
  "/support/",
  "/privacy",
  "/privacy/",
  "/downloads/Screen-Pause-Demo-1.6.68.dmg",
]);
const BOT_UA_RE = /bot|crawl|spider|slurp|mediapartners|facebookexternalhit|curl|wget|python|headless|lighthouse|uptime|monitor|pingdom|ahrefs|semrush/i;

function cleanTag(value, fallback) {
  if (!value) return fallback;
  const cleaned = String(value).trim().toLowerCase().replace(/[^a-z0-9._-]/g, "").slice(0, 48);
  return cleaned || fallback;
}

function parseRefererHost(rawReferer, selfHost) {
  if (!rawReferer) return "direct";
  try {
    const host = new URL(rawReferer).hostname.toLowerCase().replace(/^www\./, "");
    if (!host || host === selfHost) return "internal";
    return host.slice(0, 64);
  } catch {
    return "direct";
  }
}

export function extractPageView(request) {
  if (request.method !== "GET") return null;
  const purpose = (request.headers.get("sec-purpose") || request.headers.get("purpose") || "").toLowerCase();
  if (purpose.includes("prefetch")) return null;
  const ua = request.headers.get("user-agent") || "";
  if (!ua || BOT_UA_RE.test(ua)) return null;

  const url = new URL(request.url);
  if (!TRACKED_PATHS.has(url.pathname)) return null;
  const path = url.pathname === "/" || url.pathname.endsWith("/") || url.pathname.endsWith(".dmg")
    ? url.pathname
    : `${url.pathname}/`;
  const selfHost = url.hostname.toLowerCase().replace(/^www\./, "");
  const refererHost = parseRefererHost(request.headers.get("referer"), selfHost);
  const utmSource = cleanTag(url.searchParams.get("utm_source") || url.searchParams.get("ref"), "none");
  const utmCampaign = cleanTag(url.searchParams.get("utm_campaign"), "none");
  const country = cleanTag(request.cf && request.cf.country, "unknown").toUpperCase();

  return {
    blobs: [path, refererHost, utmSource, utmCampaign, country],
    doubles: [1],
    indexes: [path],
  };
}

export async function onRequest(context) {
  const response = await context.next();
  if (response.status >= 200 && response.status < 300) {
    const point = extractPageView(context.request);
    if (point && context.env && context.env.PAGE_LOGS && typeof context.env.PAGE_LOGS.writeDataPoint === "function") {
      context.env.PAGE_LOGS.writeDataPoint(point);
    }
  }
  return response;
}
