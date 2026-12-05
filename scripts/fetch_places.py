"""Build data/places.json: world places with coordinates from Wikidata (read-only SPARQL queries).

Each place: id, name (Japanese label when there is one), country, lat, lon, image, links
(how many Wikipedia language editions have an article: a rough measure of how well known it is).
"""
import json, sys, time, urllib.parse, urllib.request
from pathlib import Path

OUT = Path(sys.argv[1])
UA = {"User-Agent": "tabigacha/0.1 (hackathon prototype)", "Accept": "application/sparql-results+json"}

def body(kind_clause, min_links):
    return f"""
SELECT ?item ?itemLabel ?countryLabel ?lat ?lon ?image ?links WHERE {{
  {kind_clause}
  ?item wikibase:sitelinks ?links . FILTER(?links >= {min_links})
  ?item p:P625/psv:P625 [ wikibase:geoLatitude ?lat ; wikibase:geoLongitude ?lon ] .
  OPTIONAL {{ ?item wdt:P17 ?country }}
  OPTIONAL {{ ?item wdt:P18 ?image }}
  SERVICE wikibase:label {{ bd:serviceParam wikibase:language "ja,en" . }}
}}"""

QUERIES = {
    "world heritage": body("?item wdt:P1435 wd:Q9259 .", 3),
    "tourist attraction": body("?item wdt:P31 wd:Q570116 .", 8),
    "national park": body("?item wdt:P31 wd:Q46169 .", 12),
    "waterfall": body("?item wdt:P31 wd:Q34038 .", 12),
    "castle": body("?item wdt:P31 wd:Q23413 .", 15),
    "archaeological site": body("?item wdt:P31 wd:Q839954 .", 15),
}

places = {}
for label, query in QUERIES.items():
    url = "https://query.wikidata.org/sparql?" + urllib.parse.urlencode({"query": query})
    start = time.time()
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=90) as r:
            rows = json.load(r)["results"]["bindings"]
    except Exception as error:
        print(f"{label}: FAILED {error}")
        continue
    before = len(places)
    for row in rows:
        qid = row["item"]["value"].rsplit("/", 1)[1]
        name = row["itemLabel"]["value"]
        if qid in places or name == qid:  # keep the first row per place; skip places with no label
            continue
        places[qid] = {
            "id": qid, "name": name, "kind": label,
            "country": row.get("countryLabel", {}).get("value", ""),
            "lat": round(float(row["lat"]["value"]), 4), "lon": round(float(row["lon"]["value"]), 4),
            "image": row.get("image", {}).get("value", ""), "links": int(row["links"]["value"]),
        }
    print(f"{label}: {len(rows)} rows, {len(places) - before} new places, {time.time() - start:.1f}s")
    time.sleep(1)

OUT.write_text(json.dumps(list(places.values()), ensure_ascii=False))
print(len(places), "places ->", OUT, OUT.stat().st_size // 1024, "KB")
