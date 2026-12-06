// 脳汁ジャーニー: one pull = one real place in the world.
// The place comes from a bundled list (data/places.json, built from Wikidata), so it always exists.
// The model only writes the words about it.

import places from "../data/places.json";

interface Env {
  OPENROUTER_API_KEY: string;
  ASSETS: Fetcher;
}

type Place = { id: string; name: string; kind: string; country: string; lat: number; lon: number; image: string; links: number };
type Rarity = "SSR" | "SR" | "R" | "N";

const MODEL = "anthropic/claude-haiku-5.5";

// The fewer Wikipedia language editions write about a place, the rarer it is.
// Ranked once at start-up: the least known 5% are SSR, the next 15% SR, the next 30% R, the rest N.
// The table also records each rarity's language-count range, which the page shows in "等級のしくみ".
const rarityTable = ([["SSR", 5], ["SR", 15], ["R", 30], ["N", 50]] as [Rarity, number][]).map(([rarity, percent]) => ({
  rarity, percent, minLanguages: Infinity, maxLanguages: 0,
}));
const rarityOf = new Map<string, Rarity>();
[...(places as Place[])]
  .sort((a, b) => a.links - b.links)
  .forEach((place, rank, all) => {
    let upTo = 0;
    const row = rarityTable.find((candidate) => (upTo += candidate.percent) > (rank / all.length) * 100) ?? rarityTable[rarityTable.length - 1];
    rarityOf.set(place.id, row.rarity);
    row.minLanguages = Math.min(row.minLanguages, place.links);
    row.maxLanguages = Math.max(row.maxLanguages, place.links);
  });

const COPY_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["name", "catch", "story", "todo", "highlights", "era"],
  properties: {
    name: { type: "string", description: "この場所の日本語での呼び名。短く" },
    catch: { type: "string", description: "行きたくなる一言。20字以内" },
    story: { type: "string", description: "どんな場所で、なぜ行く価値があるか。2文、合わせて80字以内" },
    todo: { type: "string", description: "そこでやること一つ。20字以内" },
    highlights: { type: "array", items: { type: "string" }, description: "見どころをちょうど3つ。それぞれ具体的に、25字以内" },
    era: { type: "string", description: "いつの時代の、何の場所か。20字以内。確かでなければ空文字" },
  },
};
type Copy = { name: string; catch: string; story: string; todo: string; highlights: string[]; era: string };

const LOOKUP_TIMEOUT_MS = 2000;
const USER_AGENT = "tabigacha/0.1";

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response.json() as Promise<T>;
}

type Sitelink = { site: string; title: string };
// The place's Wikipedia intro (the Japanese article if there is one, else the English one), or null when either lookup fails.
async function wikipediaIntro(id: string): Promise<{ url: string; extract: string } | null> {
  try {
    const entity = await fetchJson<{ entities: Record<string, { sitelinks?: Record<string, Sitelink> }> }>(
      `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${id}&props=sitelinks&sitefilter=jawiki%7Cenwiki&format=json`,
    );
    const sitelinks = entity.entities[id]?.sitelinks ?? {};
    const link = sitelinks.jawiki ?? sitelinks.enwiki;
    if (!link) return null;
    const lang = link.site.replace("wiki", "");
    const summary = await fetchJson<{ extract?: string; content_urls?: { desktop: { page: string } } }>(
      `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(link.title.replaceAll(" ", "_"))}`,
    );
    return summary.extract ? { url: summary.content_urls?.desktop.page ?? `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(link.title)}`, extract: summary.extract } : null;
  } catch (error) {
    console.error(error);
    return null;
  }
}

async function writeCopy(env: Env, place: Place, source: string | undefined): Promise<Copy> {
  // With a Wikipedia intro the model may only use its facts; without one it falls back to what it is sure of.
  const grounding = source ? `次の資料にある事実だけを使ってください。資料にないことは書かないでください。\n資料:\n${source}\n` : "";
  const prompt =
    `脳汁ジャーニーで次の場所が当たりました。旅に出たくなる紹介を日本語で書いてください。` +
    `確かだと言えることだけを書き、不確かな年号や数字は書かないでください。` +
    `文化財に触れるなど、現地で禁じられていそうな行動は勧めないでください。字数の上限は必ず守ってください。\n` +
    grounding +
    `場所: ${place.name}\n国: ${place.country || "不明"}\n種別: 世界遺産またはその構成資産\n緯度経度: ${place.lat}, ${place.lon}`;
  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.OPENROUTER_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 600,
      reasoning: { enabled: false },
      response_format: { type: "json_schema", json_schema: { name: "copy", strict: true, schema: COPY_SCHEMA } },
      messages: [{ role: "user", content: prompt }],
    }),
  });
  if (!response.ok) throw new Error(`model ${response.status}: ${(await response.text()).slice(0, 300)}`);
  const data = (await response.json()) as { choices: { message: { content: string } }[] };
  const copy = JSON.parse(data.choices[0].message.content) as Copy;
  return { ...copy, highlights: copy.highlights.slice(0, 3) }; // the schema cannot enforce "exactly 3"
}

const list = places as Place[];
const byId = new Map(list.map((place) => [place.id, place]));
const mapPoints = list.map((place) => [Math.round(place.lat * 10) / 10, Math.round(place.lon * 10) / 10]);

function cardOf(place: Place) {
  return {
    id: place.id,
    rarity: rarityOf.get(place.id),
    name: place.name,
    country: place.country,
    lat: place.lat,
    lon: place.lon,
    image: place.image && `${place.image.replace("http://", "https://")}?width=900`,
    languages: place.links,
  };
}

// N distinct places: shuffle the first N slots of a copy of the indexes (partial Fisher-Yates).
function drawPlaces(count: number): Place[] {
  const indexes = list.map((_, index) => index);
  for (let slot = 0; slot < count; slot++) {
    const pick = slot + Math.floor(Math.random() * (indexes.length - slot));
    [indexes[slot], indexes[pick]] = [indexes[pick], indexes[slot]];
  }
  return indexes.slice(0, count).map((index) => list[index]);
}

const escapeAttribute = (value: string) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

// Link previews for a shared place: the page's own og/twitter tags are swapped for the place's (data label only, no model call).
function withLinkPreview(page: Response, place: Place, pageUrl: string): Response {
  const title = `${place.name}｜脳汁ジャーニー`;
  const tags: [string, string, string][] = [
    ["property", "og:title", title],
    ["property", "og:description", `${place.country || "世界"}・${rarityOf.get(place.id)}・世界遺産ガチャで引いた場所`],
    ["property", "og:image", place.image ? `${place.image.replace("http://", "https://")}?width=1200` : ""],
    ["property", "og:url", pageUrl],
    ["property", "og:type", "website"],
    ["name", "twitter:card", "summary_large_image"],
  ];
  const meta = tags.filter(([, , content]) => content).map(([kind, key, content]) => `<meta ${kind}="${key}" content="${escapeAttribute(content)}">`).join("\n");
  return new HTMLRewriter()
    .on("title", { element: (element) => { element.setInnerContent(title); } })
    .on('meta[property^="og:"], meta[name^="twitter:"]', { element: (element) => { element.remove(); } })
    .on("head", { element: (element) => { element.append(meta, { html: true }); } })
    .transform(page);
}

// One copy per place, kept in the edge cache so a place that comes up again answers at once.
async function copyResponse(env: Env, ctx: ExecutionContext, request: Request, id: string | null): Promise<Response> {
  const place = id ? byId.get(id) : undefined;
  if (!place) return Response.json({ error: "unknown place" }, { status: 404 });
  const cacheKey = new Request(new URL(`/api/copy?id=${place.id}&v=2`, request.url));
  const cached = await caches.default.match(cacheKey);
  if (cached) return cached;
  try {
    const intro = await wikipediaIntro(place.id);
    const copy = await writeCopy(env, place, intro?.extract);
    const response = Response.json({ ...copy, wiki: intro?.url ?? null }, { headers: { "Cache-Control": "public, max-age=604800" } });
    ctx.waitUntil(caches.default.put(cacheKey, response.clone()));
    return response;
  } catch (error) {
    console.error(error);
    return Response.json({ error: String(error) }, { status: 500 });
  }
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/api/gacha") {
      const count = url.searchParams.get("count") === "10" ? 10 : 1;
      return Response.json(drawPlaces(count).map(cardOf));
    }
    // Every place as [lat, lon] for the background dot map; its length is the total for "発見 n / total".
    if (url.pathname === "/api/map") return Response.json(mapPoints, { headers: { "Cache-Control": "public, max-age=3600" } });
    if (url.pathname === "/api/rarity") return Response.json(rarityTable);
    // Roughly where the connection comes from (Cloudflare's estimate, rounded to about 10 km), for distances
    // before the visitor shares a position. Answered to the visitor only; nothing is stored.
    if (url.pathname === "/api/where") {
      const { latitude, longitude } = (request as { cf?: { latitude?: string; longitude?: string } }).cf ?? {};
      const area = latitude && longitude ? { lat: Math.round(Number(latitude) * 10) / 10, lon: Math.round(Number(longitude) * 10) / 10 } : null;
      return Response.json(area, { headers: { "Cache-Control": "no-store" } });
    }
    if (url.pathname === "/api/place") {
      const place = byId.get(url.searchParams.get("id") ?? "");
      return place ? Response.json(cardOf(place)) : Response.json({ error: "unknown place" }, { status: 404 });
    }
    // A shared place link (/p/<QID>) is the same single page; the page reads the path and shows that place.
    if (url.pathname.startsWith("/p/")) {
      const page = await env.ASSETS.fetch(new Request(new URL("/", request.url), request));
      const place = byId.get(url.pathname.slice(3));
      return place ? withLinkPreview(page, place, url.href) : page;
    }
    if (url.pathname === "/api/copy") return copyResponse(env, ctx, request, url.searchParams.get("id"));
    return Response.json({ error: "not found" }, { status: 404 });
  },
};
