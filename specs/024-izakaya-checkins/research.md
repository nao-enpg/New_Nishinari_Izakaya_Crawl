# Research: 居酒屋のチェックインと来店回数（F24）

spec: [spec.md](spec.md)。R-xx は作り方（Nao の判断が要らないもの）、S-xx は関門1で Nao が選ぶもの。

## 今の形（2026-12-25 の main。PR #111 まで）

- **現在地の部品**（改善点のフェーズ1。PR #108。差分台帳 A-009）: `app/lib/current-position.ts` の `requestCurrentPosition(options)` は、ブラウザに現在地を1回聞き、成功すると置き場（モジュールの変数。タブのメモリだけ。15 分）に入れ、`{ ok: true, position }` を返す。失敗は投げずに `{ ok: false, reason }`（`denied`・`timeout`・`unavailable`・`unsupported`）を返す。コメントに「後のチェックイン機能も、このモジュールで現在地を取る（取り方の引数は呼ぶ側が決める）」「断られたときだけ許可の案内を出すため」とある。
- **距離の関数**: `app/lib/walking-distance.ts` の `walkingDistance(from, to)` は大円の距離（`nearby.ts` の `distanceKm`）を m で返し、`formatWalkingDistance` は 1km 未満を 10m 単位（「約250m」）、1km 以上を小数第1位の km で出す。コメントに「後のチェックイン機能（半径 100m の判定）もこの関数を使う」とある。
- **詳細**（`app/routes/izakaya.tsx`）: 並びは、店名（h1）と右のハート（ログイン中だけ。A-010） → タグ → 丸いボタンの列（`DetailActions`。ログイン中は4つ。C-043） → 写真の部品 → 紹介文 → クチコミの節（A-008）。loader は店の座標を返さない（今は要らないため）。`getIzakayaDetail` は `batch()` の1回（店・タグ・クチコミ2文、ログイン中はお気に入りの1文）。
- **一覧**（`app/lib/izakaya-list.server.ts` の `listIzakayas`）: `batch()` の1回で店（有効な座標つき）・店のタグ・タグ、ログイン中はお気に入りを読む。カードは `app/components/izakaya-card.tsx`（店名・近い10件のときの番号と距離・タグの行・ハート）。
- **マイページ**（`app/routes/profile.tsx`）: `listProfileFavorites`（1文）でお気に入りを読み、同じ `IzakayaCard` を出す（10件ずつ。C-045）。
- **画面を移らない操作の口**（F14・F23）: 画面の経路で action を持ち、`inline=1` の要求に値（JSON）で返す。帯は `app/lib/action-notice.ts`（操作ごとの成功・失敗の文）と `ActionNoticeBar`。通信・サーバーの失敗は `runServerAction`。
- **日本時間の日付**: `app/lib/oji/day-jst.ts` の `dayJst(now)`（0 時区切り）。おぢの相談とクチコミの1日の数に使っている。
- **座標の有効**: `app/lib/izakaya-rules.ts` の `isLocationValid`（`location_fetched_at` が「今 − 30 日」より新しい）と `locationExpiryCutoff(now)`。
- **戻ったときの値**（F19。`app/lib/back-cache.ts`）: 送信（fetcher を含む）の始まりと終わりに全部捨てる。チェックインの送信の後に一覧へ戻ると、新しい回数を読み直す。
- **ログインの紹介**（`app/components/login-intro.tsx`。A-004）: 4枚（お気に入り → 旅程表 → おぢ → マイページ）。各枚は見出し・説明・SVG の絵（架空の店名）。`e2e/login-intro.spec.ts` が枚数（`[role="group"][aria-roledescription]`）と見出しの順と「n / 4」を確かめる。
- **プライバシーポリシー**（`app/content/privacy-policy.tsx`）: 「お客様から取得する情報」に「お客様の位置情報」がもうある。「西成おぢに相談」「クチコミ」の節が追記の形の手本。
- **マイグレーション**: `0005_izakaya_reviews.sql` まで。同じフェーズ2のタグの見出し分けが、次のマイグレーションを足す予定（2026-12-25 の整理で、マイグレーションはタグの見出し分けとチェックインだけにし、順番を固定した）。

## Selections for Gate 1（関門1で Nao が承認するもの）

**関門1の決定（1つずつ聞いている）**: S-01 は A（2026-12-25 Nao「1 最初から押せなく」）、S-02 は A（2026-12-25 Nao「1 3つに分ける」）、S-03 は A（2026-12-25 Nao「1で」。モックの a.png・b.png を見て）。文言は「最後は」を「最終来店」に替えた（同じ日の Nao の言葉「最後は　という文言は　最終来店　に変更」）。S-04 は A（2026-12-25 Nao「1 しっかり見る」）。文言の案は全部承認（2026-12-25 Nao「この文言でよい」）。

### S-01 その日もうチェックインした店の詳細のボタン（FR-007、US1 の場面 4）

| 案 | 中身 | 良い点 | 気になる点 |
| --- | --- | --- | --- |
| **A（決定。2026-12-25 Nao）** | 開いた時点で済んでいれば、ボタンを「今日はチェックイン済み」の押せない形（チェックの印つき）で出す。押した後に済んでいた（ほかのタブ）ときは帯で「今日はチェックイン済みです」 | 押す前に済んでいると分かり、位置情報を聞かずに済む。間違って押しても何も起きない | 朝5時をまたいで開いたままの画面は、読み直すまで押せない（Edge Cases） |
| B | ボタンはいつも「チェックイン」で押せる。押すと現在地を確かめ、送った結果が「済み」なら帯で知らせる | 画面の形が1つで、作りが少し軽い | 済んでいるのに位置情報の確かめを毎回待つ。押してから分かる |

### S-02 位置情報が使えないときの文の分け方（FR-011、US3 の場面 1・2）

| 案 | 中身 | 良い点 | 気になる点 |
| --- | --- | --- | --- |
| **A（決定。2026-12-25 Nao）** | 3つに分ける。断られた（`denied`）: 「位置情報の利用が許可されていないため、チェックインできません。ブラウザの設定で許可してください。」／取れない・時間切れ（`unavailable`・`timeout`）: 「現在地を確かめられませんでした。電波のよい所で、もう一度お試しください。」／使えないブラウザ（`unsupported`）: 「このブラウザでは現在地を使えないため、チェックインできません。」 | 何をすればよいかが分かる（許可・やり直し・あきらめる）。フェーズ1で理由を分けた目的（許可の案内）に合う | 文が3つ増える |
| B | 1つにまとめる: 「位置情報が使えないため、チェックインできません。」（論点 Doc の文） | 文が1つ | 断ったのか電波が悪いのかで、することが違うのに分からない |

### S-03 詳細の中のボタンの置き場所（FR-001、US1 の場面 1）

| 案 | 中身 | 良い点 | 気になる点 |
| --- | --- | --- | --- |
| **A（決定。2026-12-25 Nao）** | 店名（とハート）とタグの下、丸いボタンの列の上 | 店名とタグのまとまりを崩さない。最初の画面の、指の届く高さに入る | 丸いボタンの列が1段下がる |
| B | 店名（とハート）のすぐ下、タグの上 | 論点 Doc の「店名の下」の字のまま | 店名とタグが離れ、タグがボタンの下に埋もれる |

どちらも、来店回数の文（「来店 n回・最終来店 M月D日」）はボタンのすぐ下に置く。

### S-04 画面の撮影（関門2）

| 案 | 中身 |
| --- | --- |
| **A（決定。2026-12-25 Nao）** | スマホ・日本語の5枚（詳細のチェックインの前・チェックインの後〈来店 1回〉・遠いときの帯・一覧のカードの「来店 n回」・紹介の4枚目）、スマホ・英語の1枚（詳細のチェックインの後）、パソコン・日本語の1枚（詳細） |
| B | スマホ・日本語の3枚だけ（詳細の前と後・一覧のカード） |

### 文言の案（FR-025。2026-12-25 関門1で Nao が承認〈「この文言でよい」〉。規約の追記の文案は関門2）

| 所（キーの案） | 日本語 | 英語 |
| --- | --- | --- |
| ボタン（`izakaya_checkins.button`） | チェックイン | Check in |
| 確かめている間（`izakaya_checkins.checking`） | 現在地を確かめています… | Checking your location… |
| 済み（`izakaya_checkins.done_today`。S-01 の A のボタン） | 今日はチェックイン済み | Checked in today |
| 座標の無い店の添え書き（`izakaya_checkins.no_location`） | この店は位置を確かめられないため、今はチェックインできません | We can't confirm this izakaya's location, so check-in isn't available right now |
| 詳細の回数（`izakaya_checkins.visits_detail`。`{n}` 回数・`{date}` 日付） | 来店 {n}回・最終来店 {date} | {n} visits · last visit {date} |
| 詳細の回数（1回のときの英語。`izakaya_checkins.visits_detail_one`） | （日本語は上と同じ） | 1 visit · last visit {date} |
| カードの回数（`izakaya_checkins.visits_card`） | 来店 {n}回 | Visits: {n} |
| 成功の帯（`flash.izakaya_checkins_success`） | チェックインしました | Checked in |
| 済みの帯（`flash.izakaya_checkins_already`） | 今日はチェックイン済みです | You've already checked in here today |
| 遠いときの帯（`flash.izakaya_checkins_far`。`{distance}` は「約230m」「約1.2km」） | お店から{distance}離れています（100m 以内でチェックインできます） | You're {distance} away (check-in works within 100 m) |
| 遠いときの距離（`izakaya_checkins.distance_m`・`distance_km`） | 約{m}m／約{km}km | about {m} m／about {km} km |
| 断られた（`flash.izakaya_checkins_denied`。S-02 の A） | 位置情報の利用が許可されていないため、チェックインできません。ブラウザの設定で許可してください。 | Location access is turned off, so you can't check in. Allow it in your browser settings. |
| 取れない・時間切れ（`flash.izakaya_checkins_unavailable`） | 現在地を確かめられませんでした。電波のよい所で、もう一度お試しください。 | We couldn't get your location. Try again where the signal is better. |
| 使えないブラウザ（`flash.izakaya_checkins_unsupported`） | このブラウザでは現在地を使えないため、チェックインできません。 | This browser can't share your location, so you can't check in. |
| 上限（`flash.izakaya_checkins_limited`） | 今日のチェックインは上限（30店）に達しました | You've reached today's limit of 30 check-ins |
| 店が無い・座標が無い（`flash.izakaya_checkins_unavailable_shop`） | この店には今はチェックインできません | Check-in isn't available for this izakaya right now |
| 送信の失敗 | 今の失敗の帯（`flash.*_failure` の形。`flash.izakaya_checkins_failure`）: チェックインできませんでした。もう一度お試しください。 | Couldn't check in. Please try again. |
| 紹介の4枚目の見出し（`login_intro.checkin.title`） | お店でチェックイン | Check in at the bar |
| 紹介の4枚目の説明（`login_intro.checkin.body`） | お店の近くでチェックインすると、来店した回数があなたのカードに残ります。 | Check in near an izakaya, and your visit count shows on its card. |

- 日付（`{date}`）の形は、日本語は「12月24日」、英語は「Dec 24」（年は出さない。今年でない日も同じ。R-05）。
- ログイン切れ（`unauthenticated`）・通信・サーバーの失敗は、今の帯の文（C-028）をそのまま使う。

## Decisions（作り方。Nao の判断が要らないもの）

### R-01 判定の流れ（US1。FR-003・FR-004・FR-009）

新しい部品 `CheckinButton`（`app/components/checkin-button.tsx`）が、詳細の中で次の順に動く。

1. 押すと状態を「確かめている」にし（ボタンは押せない・`aria-busy`・文字は「現在地を確かめています…」）、`requestCurrentPosition(CHECKIN_POSITION_OPTIONS, { store: false })` を呼ぶ（R-02。置き場に入れない）。
2. 失敗なら、理由ごとの帯を出して終わる（R-10。何も送らない）。
3. 成功なら、`walkingDistance(現在地, 店の座標).meters` を計る。100 より大きければ遠いときの帯（距離の文は R-10）を出して終わる。100 以下（ちょうど 100 を含む）なら次へ。
4. `useFetcher` で `POST /izakaya_checkins?locale=<言語>` に、本文 `izakaya_id=<番号>&inline=1` を送る（R-03）。座標・距離は送らない。
5. 応答で、成功（`created`）・済み（`already`）なら来店回数の表示を応答の値に替え（R-06）、帯を出す。断られた・失敗なら帯を出す（R-10）。

判定の決まり（半径・日付・上限・取り方の引数・距離の丸め）は `app/lib/checkins/rules.ts` の純粋な関数と定数にし、部品とテストが使う。

### R-02 現在地の取り方（FR-003）

- `CHECKIN_POSITION_OPTIONS = { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 }`（壁打ちの決定）。近い10件の取り方（高精度オフ・10 秒・1 分前まで）とは別に持つ。
- チェックインで取った現在地は、その場の判定（100m 以内か・遠いときの距離）にだけ使い、今の置き場（タブのメモリ。近い10件とおぢの距離が使う）には入れない（2026-12-25 Nao「1 使わない」。A-009 の「近い10件で取ってから15分」の決まりと FR-024 を変えないため）。そのため `requestCurrentPosition` に、置き場に入れるかの引数（`{ store: false }`。省いたときは今と同じく入れる）を足し、チェックインは `store: false` で呼ぶ。判定が終わったら、部品の中でも現在地を持ち続けない（変数に残さない）。置き場から読む値は、チェックインの判定には使わない（いつも取り直す）。
- 位置の粗さ（`accuracy`）は見ない（壁打ちの決定）。マージの後に staging で、店の中での粗さを確かめる（quickstart の 3）。

### R-03 チェックインの口（FR-004・FR-005・FR-008）

| 案 | 中身 | 決め |
| --- | --- | --- |
| **採る: 画面の経路で action を持つ `POST /izakaya_checkins`**（F14・F23・お気に入りと同じ） | `app/routes/izakaya-checkins.tsx`。loader はいつも 404、部品は null。本文はフォームで、読むのは `izakaya_id` と `inline` だけ（1,024 バイトまで）。`inline=1` が無ければ、ログインの確かめより前に 400 を投げる（JavaScript 無しの口は作らない。FR-008）。`clientAction` は `runServerAction` | 今の帯・失敗の種類・先読み（`ActionRoutePreload`）・読み直しの止め方がそのまま使える |
| 見送る: `POST /izakayas/:id/checkins` | 店の番号が URL に入る | 要求の URL を記録する Workers Logs に、どの店にいたかが残る（FR-004）。番号は本文で送る |
| 見送る: リソースの経路（action だけ） | GET に React Router の 400 の JSON が出る | F4 の R-09 と同じ理由 |

確かめる順（contracts/http.md の 1）: 方法（POST でなければ 404）→ 本文を1回読む → `inline=1` が無ければ 400 → 未ログインは 401 の値 → 番号の形（`parseId`）が合わなければ `not_found` → 書く文（R-04）の結果で応答を分ける。CSRF は入口（`workers/csrf.ts`）で先に確かめる。

### R-04 1日1回・30店・載せている店・座標を1つの文で守る（FR-005・FR-006・FR-019）

- 書くのは1つの `INSERT … SELECT … ON CONFLICT DO NOTHING RETURNING id`（data-model.md の 3.2）。`SELECT` の条件に、載せている店であること（`hidden = 0 AND place_id IS NOT NULL`）、有効な座標を持つこと（`lat`・`lng` が NULL でなく、`location_fetched_at` が `locationExpiryCutoff(now)` より新しい。`isLocationValid` と同じ境）、その人のその日の行の数が 30 未満であることを持つ。同じ人・同じ店・同じ日の行は、一意の索引と `ON CONFLICT DO NOTHING` で作らない。
- 作らなかったときの理由は、同じ `batch()` の後ろの文で分ける: 同じ日の同じ店の行がある → `already`（成功と同じ 200。回数は増えない）、店が載っていない → `not_found`、座標が無い → `no_location`、ほかは `limited`。`already` を上限より先に見る（上限の日でも、済んだ店には「済み」と出す）。
- 読んでから書く形にしない（D1 は文を1つずつ流すので、1つの文の中の数え上げと書き込みの間にほかの書き込みは入らない。F23 の R-05 と同じ考え）。
- 同じ `batch()` の最後に、その人のその店の回数と最後の日を読む文を置き、応答に入れる（R-06）。往復は1回。

### R-05 朝5時区切りの日付（FR-006、US1 の場面 5）

- `visitDayJst(now)` = 日本時間で5時間戻した時刻の日付（`dayJst(new Date(now.getTime() - 5 時間))`）。日本は夏時間が無いので、UTC の 20 時が区切り。`app/lib/checkins/rules.ts` に置く（`dayJst` は `app/lib/oji/day-jst.ts` のものを使う）。
- 列の名前は `visit_day`（クチコミ・おぢの `day_jst` は 0 時区切りなので、名前を分けて取り違えを防ぐ）。
- 時計は経路の関数が `new Date()` を1回だけ取り、日付と作った日時の両方に使う（テストで時刻を固定できるように。F10・F23 と同じ）。
- 詳細の「最終来店 M月D日」は `visit_day`（朝5時区切りの日付）を出す（12月25日の 1 時のチェックインは「12月24日」。ひと晩を1日として見せる）。形は日本語「12月24日」、英語「Dec 24」（`formatVisitDay`）。

### R-06 成功の後の画面（FR-007）

- 口の応答に、その人のその店の新しい回数と最後の日（`visits: { count, lastDay }`）を入れ、詳細はそれで来店回数の表示を替える。詳細の loader は読み直さない（`shouldRevalidate` で、チェックインの送信の後は呼び直さない。写真の部品・クチコミを読み直さず、D1 の読みと CPU を足さないため）。root も読み直さない。
- 一覧・マイページの回数は、F19 の戻ったときの値が送信で捨てられる（R の「今の形」）ので、移った・戻ったときに新しい値を読む。
- 「済み」の形（S-01 の A）も応答の `status` で替える（`created`・`already` のどちらでも、その日は済み）。

### R-07 詳細の loader の値（FR-007・FR-013・FR-016）

- ログイン中だけ `checkin: { location, visits }` を足す。`location` は店の有効な座標（`{ lat, lng }`）か `null`、`visits` は `{ count, lastDay, today }`（`today` はその日〈朝5時区切り〉にもう記録があるか）。ログインしていなければ `checkin: null`（座標も回数も返さない。ボタンはログインへのリンクなので要らない）。
- 読むのは `getIzakayaDetail` の同じ `batch()` に足す文で、店の文に `lat, lng, location_fetched_at` を足し、ログイン中だけ回数の1文（`COUNT(*)`・`MAX(visit_day)`・今日の有無）を足す。往復は今のまま（ログイン中 2、ログインしていないとき 1）。
- 店の座標は一覧で既に誰にでも渡している値と同じ（Google の規約の「30 日を過ぎる前に取り直し、過ぎたら消す」座標）。ブラウザでの判定に要るので、ログイン中の詳細にも渡す。
- loader は今の時刻を1回取り、座標の有効と今日の判定に使う。

### R-08 一覧とマイページの回数（FR-015・FR-017）

- 一覧（`listIzakayas`）: ログイン中だけ、同じ `batch()` に `SELECT izakaya_id, COUNT(*) AS n FROM izakaya_checkins WHERE user_id = ? GROUP BY izakaya_id` を足し、値に `visitCounts`（店の番号 → 回数。1回以上の店だけ）を足す。ログインしていなければ空のまま（文を足さない）。店ごとの値に欄を足さず、上の段に1回だけ持つ（値を小さくする。S-08 の考え）。
- マイページ（`listProfileFavorites`）: 今の1文を `batch()` にし、同じ回数の文を足す（往復は1回のまま）。お気に入りの店の回数だけを使う。
- `IzakayaCard` に任意の `visitCount`（1以上のときだけ描く）を足す。一覧とマイページだけが渡す。旅程表・おぢのシートは渡さない（FR-015）。
- 回数の文は、索引 `(user_id, izakaya_id, visit_day)` の前の2列で読める（data-model.md の 1）。

### R-09 ほかの人の値を出さない（FR-018、SC-004）

- 回数・最後の日・今日の有無は、いつもセッションのユーザーの番号（`userContext`。要求の値から取らない）の条件で読む。ログインしていなければ文を流さない。
- loader の値と口の応答の型に、ほかの人の回数・チェックインの番号・作った日時（時刻まで）・ユーザーの番号を入れる欄を持たない。チェックインの番号は応答にも出さない（要らない）。
- 確かめ方: 結合テストで、合成の2人（A は 3 回、B は 0 回）の画面の値を `toStrictEqual` で固定し、B と未ログインの値に A の回数が無いこと。E2E で `.data` の応答に、ほかの人の回数の印（合成データの決まった回数の店の番号と回数の組）が無いこと。

### R-10 押せないときの知らせ（FR-011〜FR-014）

- 帯は今の `ActionNoticeBar` に、操作 `checkin_create` の文を足して出す（`app/lib/action-notice.ts`）。成功（`created`）は通知の帯、済み（`already`）は通知の帯、ほかは赤の帯。
- ブラウザの中の失敗（位置情報・遠い）は口を通らないので、部品が同じ帯の仕組みに直接、文のキーを渡す（帯を出す今の関数を使う。新しい帯の部品は作らない）。
- 遠いときの距離の文は、10m 単位で切り上げる（`formatCheckinDistance`。100.1〜109.9m は「約110m」、230m は「約230m」、234m は「約240m」）。近い10件の距離（`formatWalkingDistance`）の四捨五入にすると、100.1〜104.9m が「約100m離れています（100m 以内で…）」になり、文が食い違うため（レビューの指摘）。切り上げた値が 1,000m 以上なら、0.1km 単位で切り上げた km（1,234m は「約1.3km」。実装の後のレビューで、四捨五入だと 1,049m が「約1.0km」と近く見える指摘を受けて切り上げにそろえた）。徒歩の分は出さない。
- 座標の無い店（`checkin.location === null`）は、ボタンを `disabled` にし、すぐ下に添え書き（`aria-describedby` でボタンに結ぶ）。
- ログインしていない人のボタンは `<a href="/login?locale=…&return_to=/izakayas/<番号>?locale=…">`（今のログインへの誘導と同じ形。動き出す前も動く）。
- 例外: `requestCurrentPosition` は投げない。部品の中の送信も `runServerAction` で失敗を値にする。どの道でもボタンの状態は元に戻る（確かめている状態のまま固まらない）。

### R-11 見た目（FR-001・FR-015・FR-016）

- ボタンは shadcn/ui の `Button`（主なボタンのシアンの塗り。F22 の形。角は丸い）を幅いっぱい・高さ 48px で、左に印のアイコン（lucide-react の `MapPinCheck`。今の版〈1.87.0〉にある名前で、無ければ `MapPin`）。済みの形は副の塗り（暗い塗り）とチェックのアイコン（`CircleCheck`）で押せない。
- 詳細の回数の文は、ボタンのすぐ下の弱い色の小さな文字（`text-sm text-muted-foreground`）。
- カードの「来店 n回」は、タグの行の終わりに、アイコン（`MapPinCheck`、14px、`aria-hidden`）と文字（`text-sm text-primary`）。タグの札とは形を変える（札にしない）。タグが無い店でも、回数があれば同じ行を出す。
- 新しい色の組（シアンの文字をカードの地に、弱い色の文字を地に）は今の組と同じ変数なので、コントラストの新しい組は無い見込み。`test/node/contrast.test.ts` で、使う組がもう確かめた組に入っていることを確かめる。

### R-12 ログインの紹介の4枚目（FR-023、US4）

- `login-intro.tsx` の枚の一覧に `checkin` を、おぢとマイページの間に足す（5枚）。`IntroSlide` の `id` に `"checkin"` を足す。
- 絵（`CheckinIllustration`）は、詳細を簡単にしたもの: 架空の店名（`login_intro.illustration.shop_1`）、タグの札2つ、横長のシアンのボタン（アイコンと「チェックイン」の文字。辞書の `izakaya_checkins.button`）、その下に弱い色で「来店 3回・最終来店 12月24日」（辞書の文で、数と日付は絵のための決まった値）。viewBox は今と同じ 280×150。色は今の class だけ。
- 枚数を数える所（読み上げの「n / 5」、前後のボタンの端）は、今の作りが枚の一覧の長さから出しているので、一覧を足すだけで変わる。`e2e/login-intro.spec.ts` の見出しの一覧と枚数の期待を5枚に直す。

### R-13 プライバシーポリシーの追記（FR-020）

- 新しい節「チェックイン」を「クチコミ」の後に足す。骨子: (1) 保存する情報: チェックインした店舗、日付と日時、お客様のアカウント（本サービスでお客様を示す番号）との結び付け。(2) 位置情報の扱い: チェックインのときに端末の位置情報を使って、店舗の近くにいるかをお客様の端末の中で確かめる。位置情報（緯度経度）と店舗までの距離は、当社のサーバーに送らず、保存もしない。(3) 利用する目的: お客様本人に、店舗ごとの来店回数と最後に来た日を表示するため、1日の上限を守るため。(4) 表示する範囲: ほかの利用者には表示しない。(5) 外部への提供: Gemini API（西成おぢ）などの外部のサービスには送らない。(6) 削除: 退会の機能が無いので、お問い合わせを受けて当社が消去する。消去した後も、障害に備えた復元の記録（Cloudflare の機能）に最大30日残る（クチコミの節と同じ書き方）。
- 「お客様から取得する情報」は、位置情報と行動履歴がもうあるので直さない（関門2で Nao と確かめる）。
- 文案は実装の中で出し、関門2で Nao が承認する（F23 と同じ）。

### R-14 運営がチェックインを消す手順書（FR-021）

- `docs/operations/checkin-removal.md`（新しい）。クチコミの手順書（`review-removal.md`）と同じ形で、(1) 問い合わせの本人を確かめる（問い合わせのメールアドレスと、ログインのアカウントのメールアドレスが同じこと）、(2) ユーザーの番号を引く（値をメモや記録に残さない）、(3) 件数を数える、(4) 消す文 `DELETE FROM izakaya_checkins WHERE user_id = <番号>`（特定の店だけなら `AND izakaya_id = <番号>`）、(5) 消したことを本人に返事する。参照するテーブルが無いので、連鎖も参照の壊れも無い。

### R-15 依存

足さない。現在地は `navigator.geolocation`（今の部品）、距離は今の関数、送信は React Router の `useFetcher`、見た目は shadcn/ui と lucide-react の今の版。

### R-16 マイグレーションの番号と順番

- `migrations/0007_izakaya_checkins.sql`（足すだけ。テーブルの作り直しは無い）。`0006` はタグの見出し分け（`0006_tag_categories.sql`。PR #113 で 2026-12-25 に main 入り）。フェーズ3を始める時点で main にほかのマイグレーションが増えていたら、その次の番号にして、この文書の番号を直す。
- 作り方は `prisma migrate diff --from-schema <直前の schema> --to-schema prisma/schema.prisma --script`（CLAUDE.md）。出力が空でないことを確かめる。`node scripts/check-migrations.ts` で参照の動作（NO ACTION）を確かめる。

### R-17 テストの方針（FR-026。憲法 VI）

- **単体（ドメインロジック）** `test/checkins-rules.test.ts`: `visitDayJst`（JST 4:59 と 5:00、UTC 19:59 と 20:00、月末・年末の境）、`isWithinCheckinRadius`（99.9・100・100.1m）、`formatCheckinDistance`（100.1m は「約110m」・104.9m は「約110m」・110m は「約110m」・234m は「約240m」・990.1m は「約1.0km」・1,049m は「約1.1km」・1,234m は「約1.3km」。どの値でも 100m 以下の文にならない）、`formatVisitDay`（日本語・英語）、`checkinFailureNotice`（`denied`・`timeout`・`unavailable`・`unsupported` → 文のキー）、`CHECKIN_POSITION_OPTIONS` の値。`test/current-position.test.ts` に、`store: false` で成功しても置き場が変わらないこと（前の値のまま・無ければ null のまま）と、引数を省くと今どおり入ることを足す。
- **結合（ローカルの D1）** `test/db/izakaya-checkins.test.ts`: 書く文（作る・同じ日の2回目は `already` で行が1つ・朝5時の境で2行・30 店目は通り 31 店目は `limited`・同じ店の2回目は数に入らない・非表示の店と place_id の無い店は `not_found`・座標が無い店と期限切れの境は `no_location`・応答の回数と最後の日）、読み出し（一覧・マイページ・詳細の回数は本人だけ・0回の店は出さない）。`test/izakaya-checkins-route.test.ts`: 口（方法・`inline` が無いと 400・未ログインは 401・番号の形・CSRF は入口の今のテストに1件足す・応答の欄の一覧を `toStrictEqual` で固定し、座標とチェックインの番号が無いこと）。`test/izakaya-route.test.ts`・`test/izakayas-route.test.ts`・`test/db/profile-favorites.test.ts`: loader の値の欄（`checkin`・`visitCounts`）と、ほかの人・未ログインに出ないこと（R-09）。
- **ログ**（FR-022）: 口のテストで `console` を見張り、チェックインの要求の間に、店の番号・ユーザーの番号・日付を含む行が出ないこと（`test/oji-log.test.ts` の見張り方に倣う）。
- **単体（サーバーの描画）** `test/checkin-button.test.tsx`（新しい）: ログインの前（リンクと戻り先）、ログイン中の動き出す前（`disabled`）、座標の無い店（`disabled` と添え書きの結び付き）、済みの形、回数の文の有無。`test/izakaya-page.test.tsx`: 並び（タグの下・丸いボタンの列の上。S-03 の A）。`test/card-link-cards.test.tsx` か新しい `test/izakaya-card-visits.test.tsx`: カードの「来店 n回」は1以上のときだけ。紹介は `e2e` で確かめる（今の作りに合わせる）。
- **E2E** `e2e/checkins.spec.ts`（新しい）: 位置情報を許可し `context.setGeolocation` で店の近く（合成データの座標から 50m）に置いて押すと記録・帯・回数（US1 の場面 1〜3）、同じ店の2回目と済みの形（場面 4）、要求の本文と URL に座標が無いこと（場面 6。要求を見張る）、遠い（300m）・許可しない・座標の無い店・ログインしていない人（US3 の場面 1・3・4・6）、一覧と近い10件とマイページのカードの「来店 n回」と、ほかの人・未ログインで出ないこと（US2 の場面 1〜5）。チェックインの後に一覧でおぢのおすすめを開いても距離が出ないこと（置き場に入れない）も1本。時間切れ（場面 2）はブラウザで作りにくいので、部品の単体テストで `requestCurrentPosition` の結果を差し替えて確かめる。朝5時の境（場面 5）は結合テストで確かめる。上限（場面 5）は結合テスト。
- **今の E2E の直し**: `e2e/login-intro.spec.ts`（5枚・順・「n / 5」）。詳細・一覧・マイページ・近い10件の今の E2E は変えずに通ること（SC-006。ボタンが1つ増えるので、詳細の並びを数える所があれば直す〈`izakaya-detail.spec.ts`・`detail-actions.spec.ts` を確かめる〉）。
- **合成データ**（`scripts/seed/`）: E2E のユーザー本人のチェックイン（3回の店〈日付を3日に分ける〉・1回の店）、ほかの合成のユーザーのチェックイン（ほかの人に出ないことの確かめ）、座標の無い店（もうある。無ければ1つ足す）。日付は合成の値で、E2E は今日の日付に頼らない（済みの形は E2E の中で押して作る）。
