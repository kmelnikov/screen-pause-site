import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";
import { extractPageView, onRequest } from "../functions/_middleware.js";

const root = new URL("../", import.meta.url);
const read = (rel) => readFile(new URL(rel, root), "utf8");

test("CNAME, SEO discovery files, trailing-slash sitemap, and static assets exist for screenpause.melnikov.pl", async () => {
  const cname = (await read("CNAME")).trim();
  assert.equal(cname, "screenpause.melnikov.pl");
  for (const rel of [
    ".nojekyll",
    "robots.txt",
    "sitemap.xml",
    "styles.css",
    "demo.js",
    "icon.png",
    "og-v2.png",
    "demo-25s.mp4",
    "demo-25s.webm",
    "demo-25s-poster.jpg",
    "downloads/Screen-Pause-Demo-1.6.68.dmg",
    "compare/index.html",
    "screenshots/manual-pause.jpg",
    "screenshots/auto-pause-series.png",
    "screenshots/menu-bar.png",
    "screenshots/adaptive-prompt.jpg",
  ]) {
    await access(new URL(rel, root));
  }
  const robots = await read("robots.txt");
  const sitemap = await read("sitemap.xml");
  assert.match(robots, /Sitemap:\s*https:\/\/screenpause\.melnikov\.pl\/sitemap\.xml/);
  for (const loc of ["/", "/compare/", "/support/", "/privacy/"]) {
    assert.ok(sitemap.includes(`<loc>https://screenpause.melnikov.pl${loc}</loc>`), `Missing trailing-slash sitemap URL: ${loc}`);
  }
});

test("all four pages use screenpause.melnikov.pl, align trailing-slash canonicals, and load zero third-party scripts", async () => {
  const pages = [
    ["index.html", "https://screenpause.melnikov.pl/"],
    ["compare/index.html", "https://screenpause.melnikov.pl/compare/"],
    ["privacy/index.html", "https://screenpause.melnikov.pl/privacy/"],
    ["support/index.html", "https://screenpause.melnikov.pl/support/"],
  ];
  for (const [rel, canonical] of pages) {
    const html = await read(rel);
    assert.doesNotMatch(html, /chatgpt\.site/i);
    assert.ok(html.includes(`<link rel="canonical" href="${canonical}">`), `Canonical mismatch in ${rel}`);
    assert.match(html, /href="\/styles\.css"/);
    assert.doesNotMatch(html, /<script[^>]+src="https?:/i);
    assert.doesNotMatch(html, /coming soon|currently in apple review|upcoming mac app store/i);
    assert.doesNotMatch(html, /lifetime updates|free updates forever|money-back guarantee|unlimited devices/i);
  }
});

test("home page promotes 25s tour without eager autoplay, includes edition comparison, valid JSON-LD, and full Gumroad utm_campaign", async () => {
  const home = await read("index.html");
  assert.match(home, /id="demo-video"/);
  assert.match(home, /data-tour-video/);
  assert.doesNotMatch(home, /<video[^>]*\bautoplay\b/i, "Video must not eagerly autoplay before visibility");
  assert.doesNotMatch(home, /\bTTT\b/, "Do not leak internal TTT acronym in public markup");
  assert.match(home, /id="editions"/);
  assert.match(home, /id="trial-and-updates"/);
  assert.match(home, /\/downloads\/Screen-Pause-Demo-1\.6\.68\.dmg/);
  assert.match(home, /Zero cookies or JS tracking/);
  assert.doesNotMatch(home, /No free trial|25\/2 and 60\/5 stay completely independent|No account or website tracking/i);
  assert.match(home, /requires neither Accessibility nor Input Monitoring/);
  assert.match(home, /aria-label="Screen Pause setup"/);
  assert.match(home, /<script src="\/demo\.js" defer><\/script>/);
  assert.match(home, /src="\/demo-25s\.mp4"/);
  assert.match(home, /src="\/demo-25s\.webm"/);
  assert.match(home, /poster="\/demo-25s-poster\.jpg"/);

  const masTags = [...home.matchAll(/<a\b[^>]*class="store-button store-button-secondary"[^>]*href="https:\/\/apps\.apple\.com\/app\/apple-store\/id6806326339\?pt=129210440&amp;ct=site&amp;mt=8"[^>]*>/g)];
  assert.equal(masTags.length, 3);

  const ldMatch = home.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(ldMatch, "Missing JSON-LD block on home page");
  const ld = JSON.parse(ldMatch[1]);
  assert.equal(ld["@type"], "SoftwareApplication");
  assert.equal(ld.softwareVersion, "1.6.68");
  assert.equal(ld.sameAs, "https://apps.apple.com/app/id6806326339");
  assert.ok(Array.isArray(ld.offers) && ld.offers.length === 2);
  for (const offer of ld.offers) {
    assert.equal(offer.price, "19.99");
    assert.equal(offer.priceCurrency, "USD");
  }

  const gumroadTags = [...home.matchAll(/<a\b[^>]*href="(https:\/\/melnikov28\.gumroad\.com\/l\/screen-pause-for-macos\?[^"]+)"[^>]*>/g)];
  assert.equal(gumroadTags.length, 4);
  for (const [tag, href] of gumroadTags) {
    assert.match(href, /utm_source=screenpause_site/);
    assert.match(href, /utm_medium=web/);
    assert.match(href, /utm_campaign=site/, `Gumroad skips UTM without utm_campaign: ${href}`);
    assert.match(href, /utm_content=(hero|editions|teams|closing)/);
    assert.doesNotMatch(tag, /noreferrer/);
  }

  const links = [...home.matchAll(/<a\b[^>]*href="(#[^"]+)"/g)].map((m) => m[1]);
  for (const href of links) {
    assert.ok(home.includes(`id="${href.slice(1)}"`), `Missing home anchor: ${href}`);
  }
});

test("compare page covers Direct vs MAS, StandLock overlapping-schedule limit, zero-network verification, and attributed links", async () => {
  const compare = await read("compare/index.html");
  for (const term of [
    "Direct DMG vs. Mac App Store",
    "Disables overlapping regular schedules",
    "LookAway",
    "StandLock",
    "Stretchly",
    "Time Out",
    "otool -L",
    "nm -u",
    "data-copy-target",
  ]) {
    assert.ok(compare.includes(term), `Missing compare term: ${term}`);
  }
  const gumroadLinks = [...compare.matchAll(/href="(https:\/\/melnikov28\.gumroad\.com\/l\/screen-pause-for-macos\?[^"]+)"/g)];
  assert.equal(gumroadLinks.length, 2);
  for (const [, href] of gumroadLinks) {
    assert.match(href, /utm_campaign=site/);
  }
  assert.match(compare, /class="store-button store-button-secondary"[^>]*href="https:\/\/apps\.apple\.com\/app\/apple-store\/id6806326339\?pt=129210440&amp;ct=site_compare&amp;mt=8"/);
  assert.doesNotMatch(compare, /noreferrer/);
});

test("support and privacy pages preserve anchors, include Apple purchase help, binary verification, and zero website tracking", async () => {
  const [privacy, support] = await Promise.all([
    read("privacy/index.html"),
    read("support/index.html"),
  ]);
  assert.match(privacy, /The Mac App Store build runs inside App Sandbox and does not request/);
  assert.match(privacy, /This statement applies to Screen Pause 1\.6\.68\./);
  assert.match(privacy, /otool -L/);
  assert.match(privacy, /nm -u/);
  assert.match(privacy, /zero cookies, zero[\s\S]*client-side analytics/);

  assert.match(support, /href="#end-pause">End a pause now<\/a>/);
  assert.match(support, /https:\/\/support\.apple\.com\/en-us\/118223/);
  assert.ok(support.indexOf('id="end-pause"') < support.indexOf('id="contact"'), "#end-pause must appear first on support page");
  assert.doesNotMatch(support, /TestFlight/i);
  for (const match of support.matchAll(/href="#([^"\s]+)"/g)) {
    assert.ok(support.includes(`id="${match[1]}"`), `Missing support anchor: ${match[1]}`);
  }
});

test("Cloudflare Pages server-side middleware blocks internal repo paths, filters 206/IP/PII, and survives analytics errors", async () => {
  for (const blocked of ["/wrangler.toml", "/scripts/cf-traffic.sh", "/tests/verify-static.mjs", "/CNAME", "/.nojekyll"]) {
    const res = await onRequest({
      request: new Request(`https://screenpause.melnikov.pl${blocked}`),
      env: {},
      next: async () => new Response("leaked", { status: 200 }),
    });
    assert.equal(res.status, 404, `Internal path must return 404: ${blocked}`);
  }

  const req = new Request("https://screenpause.melnikov.pl/compare?utm_source=hn&utm_campaign=launch", {
    headers: {
      "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
      referer: "https://news.ycombinator.com/item?id=123",
    },
  });
  const point = extractPageView(req);
  assert.deepEqual(point, {
    blobs: ["/compare/", "news.ycombinator.com", "hn", "launch", "UNKNOWN"],
    doubles: [1],
    indexes: ["/compare/"],
  });

  const piiReq = new Request("https://screenpause.melnikov.pl/?utm_source=customer_4827&ref=user_999", {
    headers: {
      "user-agent": "Mozilla/5.0 (Macintosh)",
      referer: "http://192.0.2.9/private",
    },
  });
  const piiPoint = extractPageView(piiReq);
  assert.deepEqual(piiPoint.blobs, ["/", "direct", "none", "none", "UNKNOWN"]);

  const botReq = new Request("https://screenpause.melnikov.pl/", {
    headers: { "user-agent": "Googlebot/2.1" },
  });
  assert.equal(extractPageView(botReq), null);

  const assetReq = new Request("https://screenpause.melnikov.pl/styles.css", {
    headers: { "user-agent": "Mozilla/5.0 (Macintosh)" },
  });
  assert.equal(extractPageView(assetReq), null);

  const demoReq = new Request("https://screenpause.melnikov.pl/downloads/Screen-Pause-Demo-1.6.68.dmg?utm_source=hn", {
    headers: { "user-agent": "Mozilla/5.0 (Macintosh)" },
  });
  const demoPoint = extractPageView(demoReq);
  assert.equal(demoPoint.blobs[0], "/downloads/Screen-Pause-Demo-1.6.68.dmg");
  assert.equal(demoPoint.blobs[2], "hn");

  const recorded = [];
  const res206 = await onRequest({
    request: demoReq,
    env: { PAGE_LOGS: { writeDataPoint: (dp) => recorded.push(dp) } },
    next: async () => new Response("partial", { status: 206 }),
  });
  assert.equal(res206.status, 206);
  assert.equal(recorded.length, 0, "206 Partial Content must not inflate DMG download counts");

  const resThrowing = await onRequest({
    request: req,
    env: { PAGE_LOGS: { writeDataPoint: () => { throw new Error("quota"); } } },
    next: async () => new Response("ok", { status: 200 }),
  });
  assert.equal(resThrowing.status, 200, "Analytics exception must never break public response");
});
