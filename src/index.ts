// 旅ガチャ: one pull = one real place in the world.
// The place comes from a bundled list (data/places.json, built from Wikidata), so it always exists.
// The model only writes the words about it.

import places from "../data/places.json";

interface Env {
  OPENROUTER_API_KEY: string;
}

type Place = { id: string; name: string; kind: string; country: string; lat: number; lon: number; image: string; links: number };
type Rarity = "SSR" | "SR" | "R" | "N";

const MODEL = "anthropic/claude-haiku-5.5";

// The fewer Wikipedia language editions write about a place, the rarer it is.
// Ranked once at start-up: the least known 5% are SSR, the next 15% SR, the next 30% R.
const rarityOf = new Map<string, Rarity>();
[...(places as Place[])]
  .sort((a, b) => a.links - b.links)
  .forEach((place, rank, all) => {
    const share = rank / all.length;
    rarityOf.set(place.id, share < 0.05 ? "SSR" : share < 0.2 ? "SR" : share < 0.5 ? "R" : "N");
  });

const COPY_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["name", "catch", "story", "todo"],
  properties: {
    name: { type: "string", description: "この場所の日本語での呼び名。短く" },
    catch: { type: "string", description: "行きたくなる一言。20字以内" },
    story: { type: "string", description: "どんな場所で、なぜ行く価値があるか。2文、合わせて80字以内" },
    todo: { type: "string", description: "そこでやること一つ。20字以内" },
  },
};

async function writeCopy(env: Env, place: Place): Promise<Record<string, string>> {
  const prompt =
    `旅ガチャで次の場所が当たりました。旅に出たくなる紹介を日本語で書いてください。` +
    `確かだと言えることだけを書き、不確かな年号や数字は書かないでください。` +
    `文化財に触れるなど、現地で禁じられていそうな行動は勧めないでください。字数の上限は必ず守ってください。\n` +
    `場所: ${place.name}\n国: ${place.country || "不明"}\n種別: 世界遺産またはその構成資産\n緯度経度: ${place.lat}, ${place.lon}`;
  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.OPENROUTER_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 300,
      reasoning: { enabled: false },
      response_format: { type: "json_schema", json_schema: { name: "copy", strict: true, schema: COPY_SCHEMA } },
      messages: [{ role: "user", content: prompt }],
    }),
  });
  if (!response.ok) throw new Error(`model ${response.status}: ${(await response.text()).slice(0, 300)}`);
  const data = (await response.json()) as { choices: { message: { content: string } }[] };
  return JSON.parse(data.choices[0].message.content);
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

async function copyResponse(env: Env, id: string | null): Promise<Response> {
  const place = id ? byId.get(id) : undefined;
  if (!place) return Response.json({ error: "unknown place" }, { status: 404 });
  try {
    return Response.json(await writeCopy(env, place));
  } catch (error) {
    console.error(error);
    return Response.json({ error: String(error) }, { status: 500 });
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/api/gacha") {
      const count = url.searchParams.get("count") === "10" ? 10 : 1;
      return Response.json(drawPlaces(count).map(cardOf));
    }
    // Every place as [lat, lon] for the background dot map; its length is the total for "発見 n / total".
    if (url.pathname === "/api/map") return Response.json(mapPoints, { headers: { "Cache-Control": "public, max-age=3600" } });
    if (url.pathname === "/api/copy") return copyResponse(env, url.searchParams.get("id"));
    return Response.json({ error: "not found" }, { status: 404 });
  },
};
