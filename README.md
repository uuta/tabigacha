# 旅ガチャ

ボタンを押すと、世界遺産が一つ当たるガチャ。行き先を決められない人のための旅の入口。

デモ: https://tabigacha.nightrage-metal66.workers.dev

## 仕組み

- 場所: Wikidata から取得した世界遺産 1451 か所（`data/places.json`）。実在する地点だけが出る。
- 等級: Wikipedia で紹介されている言語の数が少ない場所ほどレア（N / R / SR / SSR）。
- 紹介文: 当たった場所について Claude Haiku 5.5（OpenRouter 経由）がその場で書く。
- 図鑑・レベル: ブラウザの localStorage に保存。
- 配信: Cloudflare Workers 一つ（静的ページと API）。

## API

- `GET /api/gacha?count=1|10` 場所を引く
- `GET /api/copy?id=<Wikidata QID>` 紹介文を生成する
- `GET /api/map` 全地点の緯度経度（背景の地図用）

## 動かし方

```sh
npx wrangler secret put OPENROUTER_API_KEY
npx wrangler deploy
```

場所の一覧を作り直す場合: `python3 scripts/fetch_places.py data/places.json`

## データの出典

場所の一覧は Wikidata（CC0）、写真は Wikimedia Commons（各ファイルのライセンスに従う）。
