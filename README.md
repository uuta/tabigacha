# 脳汁ジャーニー

<img src="docs/nousumiso.svg" width="200" alt="脳みそ君">

「回す」を押すと、脳みそ君が脳汁を噴き出して、世界のどこかにある実在の世界遺産を一つカードで見せてくれるガチャです。

デモ: https://tabigacha.nightrage-metal66.workers.dev

札幌すごいAIハッカソン 2026冬（2026-12-05）で、午後のうちに作りました。

## スクリーンショット

| ホーム | 場所のカード（共有リンク `/p/Q188754` 姫路城） |
| --- | --- |
| <img src="docs/home.png" width="240" alt="ホーム画面"> | <img src="docs/card-full.png" width="240" alt="姫路城のカード"> |

幅 500px のヘッドレス Chrome で撮影しました。カードの画像では、メイン写真がまだ読み込み中の暗い状態で写っています。

## なぜ作ったか

この日のテーマは「1年前の自分が、喉から手が出るほど欲しかったものを作れ」でした。

1年前、ボタンを一つ押すとランダムな場所が出てくる旅行アプリを作り始めましたが、完成させられませんでした。今日、それを Web のガチャとして一から作り直しました。

（ここに1年前の自分の話を書く）

## 遊び方

| 操作 | 内容 |
| --- | --- |
| 回す | 1か所引きます。最初は白いカプセルが、R、SR、SSR と一段ずつ昇格する演出のあとに開き、カードが出ます。 |
| 10連 | 10か所をまとめて引きます。演出は10枚のうち一番高い等級に合わせます。並んだ札をめくってカードを見ます。 |
| カードで見られるもの | 写真（Wikimedia Commons）、紹介文（名前・一言・説明・見どころ3つ・やること・時代）、近くで撮られた写真、衛星写真 / ストリートビューの切り替え、Google マップ・ストリートビュー・Wikipedia へのリンク、紹介している言語の数、等級、国、今いる場所からの距離 |
| 図鑑とレベル | 引いた場所はパスポートのスタンプとして残り、「発見 n / 1451 か所・n か国」と等級ごとの数が出ます。経験値は N 10 / R 25 / SR 60 / SSR 150、すでに持っている場所は半分です。レベルが上がると称号が「旅人見習い」から「世界の旅人」まで9段階で変わります。 |
| 共有 | カードを開くとその場所専用の URL（`/p/<Wikidata ID>`）になります。「共有」ボタンは端末の共有シートを開き、使えない環境では URL をコピーします。リンクを SNS に貼ると、その場所の名前と写真がプレビューに出ます。 |

そのほか、次のような動きがあります。

- 脳みそ君は吹き出しでしゃべり、声も出ます（13の場面、41本の音声）。
- 距離は、位置情報を許可していれば現在地から、許可していなければ札幌から測ります。位置情報はサーバーに送りません。
- 対応する端末では、等級に応じて振動します。

## しくみ

### 全体の構成

```mermaid
flowchart LR
  subgraph Browser["ブラウザ"]
    Page["ページ index.html"]
    LS[("localStorage: 図鑑・レベル")]
    WA["Web Audio: 効果音・音楽・声"]
  end
  subgraph Worker["Cloudflare Worker"]
    Assets["静的ファイル public/"]
    API["API /api/*"]
    Places[("data/places.json 同梱")]
    Cache[("Cache API: 紹介文")]
  end
  Page <--> Assets
  Page <--> API
  Page --- LS
  Page --- WA
  API --> Places
  API --> Cache
  API -->|"紹介文の材料"| Wiki["Wikidata / Wikipedia"]
  API -->|"紹介文を書く"| OR["OpenRouter"]
  OR --> Haiku["Claude Haiku 5.5"]
  Page -->|"メイン写真・近くの写真"| Commons["Wikimedia Commons"]
  Page -->|"衛星写真・ストリートビュー"| GMaps["Google Maps 埋め込み"]
  subgraph Build["ビルド時（手元で実行）"]
    SPARQL["Wikidata SPARQL"] -->|"fetch_places.py"| Places
    EL["ElevenLabs"] -->|"make_sfx.py: 効果音・音楽"| Assets
    EL -->|"make_voice.py: 声"| Assets
  end
```

### 1回引くときの流れ

```mermaid
sequenceDiagram
  participant U as ユーザー
  participant P as ページ
  participant W as Worker
  participant WP as Wikidata / Wikipedia
  participant L as OpenRouter + Claude Haiku 5.5
  participant C as Commons + Google Maps
  U->>P: 回す をタップ
  P->>W: GET /api/gacha
  W-->>P: 場所と等級（LLM を使わないのですぐ返る）
  P->>P: 昇格演出（N から一段ずつ）、写真の先読み
  P->>U: カードを表示
  P->>W: GET /api/copy?id=QID
  alt キャッシュにある
    W-->>P: 保存済みの紹介文
  else ない
    W->>WP: 日本語版、なければ英語版の冒頭
    W->>L: 冒頭の事実だけで紹介文を書く
    L-->>W: JSON の紹介文
    W-->>P: 紹介文（エッジにキャッシュ）
  end
  P->>U: 紹介文が入る
  P->>C: 近くの写真と地図を読み込む
```

## 等級の決め方

知られていない場所ほど、当たり。

その場所が Wikidata から何言語の記事にリンクされているか（サイトリンク数）で決めます。数が少ないほどレアです。全1451か所をこの数で並べ、少ない方から次のように分けます。

| 等級 | 割合 | サイトリンク数（`/api/rarity` の実際の値） |
| --- | --- | --- |
| SSR | 少ない方から5% | 3 |
| SR | 次の15% | 3〜6 |
| R | 次の30% | 6〜28 |
| N | 残りの50% | 28〜343 |

どの場所も同じ確率で出ます。SSR が出る確率は5%です。境目の数の場所は、並び順によって隣り合う等級に分かれます。アプリの「等級のしくみ」にも同じ表が出ます。

## 設計と技術選定

- **場所は実データから選び、LLM は文章だけを書く。** 場所は Wikidata の世界遺産一覧から作った `data/places.json` から選ぶので、存在しない場所は出ません。紹介文は Wikipedia の冒頭を資料として渡し、「資料にある事実だけを使う」よう指示しています。
- **結果を LLM 待ちにしない。** 引く `/api/gacha` と紹介文の `/api/copy` を分けています。演出とカードはすぐ出て、紹介文はあとから入ります。
- **Worker 一つ、データベースなし。** 場所の一覧は Worker に同梱し、図鑑とレベルはブラウザの localStorage に保存します。
- **音は事前に作り、なければシンセ音。** 効果音・音楽・声は ElevenLabs で事前に生成して mp3 で配信します。ファイルがない効果音は Web Audio のシンセ音で鳴らします。
- **フロントは1ファイル、ビルドなし。** `public/index.html` に HTML・CSS・JS をまとめ、近くの写真だけ `public/nearby.js` に分けています。
- **紹介文はエッジにキャッシュ。** 一度書いた紹介文は Cache API に7日間置き、同じ場所が出たときはすぐ返します。

## 外部サービスとの連携

| サービス | 使いみち | いつ | キー |
| --- | --- | --- | --- |
| Wikidata | 世界遺産の一覧（SPARQL）、Wikipedia 記事の特定 | ビルド時 / 実行時 | 不要 |
| Wikipedia | 紹介文の材料になる記事の冒頭（日本語版、なければ英語版） | 実行時（Worker） | 不要 |
| Wikimedia Commons | メイン写真、近くで撮られた写真（位置で検索） | 実行時（ブラウザ） | 不要 |
| OpenRouter + Claude Haiku 5.5 | 紹介文を書く（JSON スキーマで出力） | 実行時（Worker） | 要（`OPENROUTER_API_KEY`） |
| ElevenLabs | 効果音（Sound Effects）、引くときの音楽（Music）、脳みそ君の声（Text to Speech, `eleven_v3`） | ビルド時 | 要（`ELEVENLABS_API_KEY`） |
| Google Maps | カード内の衛星写真・ストリートビューの埋め込み、地図・ストリートビューへのリンク | 実行時（ブラウザ） | 不要 |
| Cloudflare Workers | ページと API の配信、Cache API | 実行時 | デプロイ時に Cloudflare アカウント |
| ブラウザの API | Geolocation（距離）、Web Share / Clipboard（共有）、Web Audio（音）、Vibration（振動） | 実行時 | 不要 |

## API

すべて `GET` です。

| エンドポイント | 内容 |
| --- | --- |
| `/api/gacha?count=1\|10` | 重複なしで1か所または10か所を引く |
| `/api/place?id=<QID>` | 1か所のカード情報（共有リンクを開いたとき用） |
| `/api/copy?id=<QID>` | 紹介文を返す（なければ書いてキャッシュする） |
| `/api/map` | 全地点の緯度経度（背景の点の地図と「発見 n / 1451」の分母） |
| `/api/rarity` | 等級ごとの割合とサイトリンク数の範囲 |
| `/p/<QID>` | 場所ごとのページ。中身は同じ1ページで、リンクプレビュー用のタグだけ差し替える |

例（ライブ環境の応答を一部省略）:

```jsonc
// GET /api/gacha
[{"id":"Q4115349","rarity":"N","name":"古代都市アレッポ","country":"シリア","lat":36.1833,"lon":37.15,"image":"https://commons.wikimedia.org/wiki/Special:FilePath/Aleppo%2003.jpg?width=900","languages":34}]

// GET /api/copy?id=Q188754
{"name":"姫路城","catch":"白鷺城と呼ばれる、白く優美な世界遺産の城へ。","highlights":["江戸時代初期に建てられた天守", "..."],"era":"江戸時代初期の城","wiki":"https://ja.wikipedia.org/wiki/%E5%A7%AB%E8%B7%AF%E5%9F%8E", "...": "..."}

// GET /api/map
[[47.6,4.4],[28.1,-17.2],[-27.3,-55.5], "..."]

// GET /api/rarity
[{"rarity":"SSR","percent":5,"minLanguages":3,"maxLanguages":3}, "..."]
```

## ディレクトリ構成

```
src/index.ts          Worker 本体（API、等級の計算、紹介文の生成、リンクプレビュー）
data/places.json      世界遺産 1451 か所（Wikidata から生成、Worker に同梱）
public/index.html     ページ全体（HTML / CSS / JS、ビルドなし）
public/nearby.js      近くで撮られた写真の帯
public/sfx/           効果音と音楽の mp3、一覧 index.json、音量調整 trim.json
public/voice/         脳みそ君のセリフ lines.json と音声 mp3
public/sfx.html       効果音の聞き比べページ
scripts/              places.json・効果音・音声を作るスクリプト（Python 標準ライブラリのみ）
wrangler.jsonc        Workers の設定
```

## 動かし方

```sh
npx wrangler secret put OPENROUTER_API_KEY
npx wrangler deploy
```

作り直すとき:

- 場所の一覧: `python3 scripts/fetch_places.py data/places.json`
- 効果音と音楽: 環境変数 `ELEVENLABS_API_KEY` を設定して `python3 scripts/make_sfx.py`。既存のファイルは `--force` を付けない限り作り直しません。回すときの音楽は `public/index.html` の `SPIN_SOUND` で切り替えます。
- 脳みそ君の声: 環境変数 `ELEVENLABS_API_KEY` を設定して `python3 scripts/make_voice.py [--force] [id ...]`。`public/voice/lines.json` のセリフを読み上げます。

どれも作り直したあとに `npx wrangler deploy` が必要です。

## 既知の制限

- 図鑑とレベルはブラウザごとの保存です。別の端末やブラウザには引き継がれず、サイトデータを消すとなくなります。
- 日本語版にも英語版にも Wikipedia 記事がない場所や、記事の取得に失敗したとき（2秒で打ち切り）は、資料なしで紹介文を書きます。この場合は事実の裏付けがありません。
- 紹介文の生成に失敗すると「紹介文を用意できませんでした」と出ます。もう一度開くと書き直します。
- ストリートビューは座標をそのまま Google に渡すだけで、その地点に画像があるかは確かめていません。
- 紹介文のキャッシュは Cloudflare のデータセンターごとなので、別の地域から開くと書き直すことがあります。
- 音はブラウザの制限により、最初に「回す」を押すまで鳴りません。
- 場所の一覧は Worker に同梱しているので、更新するには作り直してデプロイし直す必要があります。

## データの出典とライセンス

- 場所の一覧: [Wikidata](https://www.wikidata.org/)（CC0）
- 紹介文の材料: [Wikipedia](https://www.wikipedia.org/) の記事（CC BY-SA）。カードの「Wikipedia で読む」から元の記事を開けます。
- 写真: [Wikimedia Commons](https://commons.wikimedia.org/)（各ファイルのライセンスに従います）
- 地図・衛星写真・ストリートビュー: Google
