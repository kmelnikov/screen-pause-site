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
const BLOCKED_PREFIXES = ["/scripts/", "/tests/"];
const BLOCKED_EXACT = new Set(["/wrangler.toml", "/cname", "/package.json", "/package-lock.json"]);
const BOT_UA_RE = /bot|crawl|spider|slurp|mediapartners|facebookexternalhit|curl|wget|python|headless|lighthouse|uptime|monitor|pingdom|ahrefs|semrush/i;
const IP_LITERAL_RE = /^(?:\d{1,3}\.){3}\d{1,3}$|:/;
const PII_TAG_RE = /(?:^|[_-])(user|uid|cust|customer|client|email|mail|id)[_-]?\d|^\d{5,}$/i;

function isBlockedInternalPath(pathname) {
  const lower = pathname.toLowerCase();
  if (BLOCKED_EXACT.has(lower)) return true;
  if (lower.includes("/.")) return true;
  return BLOCKED_PREFIXES.some((prefix) => lower.startsWith(prefix));
}

function cleanCampaignTag(value, fallback) {
  if (!value) return fallback;
  const cleaned = String(value).trim().toLowerCase().replace(/[^a-z0-9._-]/g, "").slice(0, 32);
  if (!cleaned || PII_TAG_RE.test(cleaned)) return fallback;
  return cleaned;
}

function parseRefererHost(rawReferer, selfHost) {
  if (!rawReferer) return "direct";
  try {
    const host = new URL(rawReferer).hostname.toLowerCase().replace(/^www\./, "");
    if (!host || host === selfHost || IP_LITERAL_RE.test(host)) return host === selfHost ? "internal" : "direct";
    return host.slice(0, 64);
  } catch {
    return "direct";
  }
}

export function extractPageView(request) {
  if (request.method !== "GET") return null;
  const purpose = (request.headers.get("sec-purpose") || request.headers.get("purpose") || "").toLowerCase();
  if (purpose.includes("prefetch")) return null;
  const range = (request.headers.get("range") || "").trim();
  if (range && !range.startsWith("bytes=0-")) return null;
  const ua = request.headers.get("user-agent") || "";
  if (!ua || BOT_UA_RE.test(ua)) return null;

  const url = new URL(request.url);
  if (!TRACKED_PATHS.has(url.pathname)) return null;
  const path = url.pathname === "/" || url.pathname.endsWith("/") || url.pathname.endsWith(".dmg")
    ? url.pathname
    : `${url.pathname}/`;
  const selfHost = url.hostname.toLowerCase().replace(/^www\./, "");
  const refererHost = parseRefererHost(request.headers.get("referer"), selfHost);
  const utmSource = cleanCampaignTag(url.searchParams.get("utm_source"), "none");
  const utmCampaign = cleanCampaignTag(url.searchParams.get("utm_campaign"), "none");
  const country = cleanCampaignTag(request.cf && request.cf.country, "unknown").toUpperCase();

  return {
    blobs: [path, refererHost, utmSource, utmCampaign, country],
    doubles: [1],
    indexes: [path],
  };
}

export async function onRequest(context) {
  const url = new URL(context.request.url);
  if (isBlockedInternalPath(url.pathname)) {
    return new Response("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  }
  const response = await context.next();
  if (response.status === 200) {
    const point = extractPageView(context.request);
    if (point && context.env && context.env.PAGE_LOGS && typeof context.env.PAGE_LOGS.writeDataPoint === "function") {
      try {
        context.env.PAGE_LOGS.writeDataPoint(point);
      } catch (err) {
        console.error("PAGE_LOGS writeDataPoint failed:", err instanceof Error ? err.message : String(err));
      }
    }
  }
  return response;
}
