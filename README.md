# 脳汁ジャーニー

ボタンを押すと、世界遺産が一つ当たるガチャ。行き先を決められない人のための旅の入口。

デモ: https://tabigacha.nightrage-metal66.workers.dev

## 仕組み

- 場所: Wikidata から取得した世界遺産 1451 か所（`data/places.json`）。実在する地点だけが出る。
- 等級: Wikipedia で紹介されている言語の数が少ない場所ほどレア（N / R / SR / SSR）。
- 紹介文: 当たった場所について Claude Haiku 5.5（OpenRouter 経由）がその場で書く。
- 図鑑・レベル: ブラウザの localStorage に保存。
- 配信: Cloudflare Workers 一つ（静的ページと API）。

## 等級

知られていない場所ほど、当たり。

その場所を紹介する Wikipedia の記事が、何言語にあるかで決めています。言語が少ないほどレアです。全 1451 か所を言語の数で並べ、少ない方から次のように分けます。

| 等級 | 範囲 |
| --- | --- |
| SSR | 少ない方から5% |
| SR | 次の15% |
| R | 次の30% |
| N | 残りの50% |

どの場所も同じ確率で出ます。SSRが出る確率は5%です。各等級の実際の言語数の範囲は `GET /api/rarity` で返し、アプリの「等級のしくみ」に表示しています。

## API

- `GET /api/gacha?count=1|10` 場所を引く
- `GET /api/copy?id=<Wikidata QID>` 紹介文を生成する
- `GET /api/map` 全地点の緯度経度（背景の地図用）
- `GET /api/rarity` 等級ごとの割合と言語数の範囲（「等級のしくみ」用）

## 動かし方

```sh
npx wrangler secret put OPENROUTER_API_KEY
npx wrangler deploy
```

場所の一覧を作り直す場合: `python3 scripts/fetch_places.py data/places.json`

効果音と音楽（ElevenLabs）を作る場合: `ELEVENLABS_API_KEY=... python3 scripts/make_sfx.py && npx wrangler deploy`。`public/sfx/` に mp3 と一覧 `index.json` を書き出す（既存のファイルは `--force` を付けない限り作り直さない）。ファイルがない効果音はシンセ音で鳴る。聞き比べは `/sfx.html`。回すときの音楽は `public/index.html` の `SPIN_SOUND` 一行で切り替える。

## データの出典

場所の一覧は Wikidata（CC0）、写真は Wikimedia Commons（各ファイルのライセンスに従う）。
