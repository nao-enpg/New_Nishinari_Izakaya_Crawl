# キーが漏れたときの手順

本番の準備（[../STATUS.md](../STATUS.md) の T26）で用意する手順。Claude が書き、Nao が確かめる。公開の後も、この手順をそのまま使う。

## どのキーがどこにあるか

| キー | 置き場所 | 人に見えるか | 守り |
| --- | --- | --- | --- |
| Maps のブラウザ用キー（`MAPS_BROWSER_KEY`） | Worker の secret。サーバーが HTML に入れる | **見える**（ブラウザに渡る） | リファラーと API の制限、日次クォータ、予算アラート |
| Firebase の API キー（`FIREBASE_API_KEY`） | Worker の secret。ブラウザに渡る | **見える** | ウェブサイトの制限。キーだけでは利用者のデータに触れない |
| Places のサーバー用キー（`PLACES_SERVER_KEY`） | Worker の secret | 見えない | API の制限（Places API (New) だけ）、予算アラート |
| Gemini のキー（`GEMINI_API_KEY`） | Worker の secret | 見えない | 前払いの月の上限（¥800） |
| Cloudflare のデプロイ用トークン | GitHub の environment の secret | 見えない | 権限を最小にしている（Workers Editor・D1 Write・Account Settings Read） |
| Cloudflare の D1 の編集のトークン | どこにも置かない（取り込みのたびに作る） | 見えない | 期限つき |

ブラウザ用の2つは、もともと見える値なので、「見えた」だけでは漏れではない。**制限の外から使われた**（予算アラート・日次クォータに当たった・知らないリファラーからの使用）ときに、この手順を使う。

## 気づき方

- Google Cloud の予算アラートのメール。
- Google Cloud の「API とサービス → 指標」で、地図の読み込み・Places UI Kit・Places API (New) の件数が急に増えている。日次クォータに当たると、サイトの地図と写真が出なくなる。
- Google AI Studio の使用量が急に増えている。前払いの残高の補充のメールが、いつもより早く来る。
- GitHub から「secret が見つかった」の知らせ（リポジトリは public）。

## 手順（どのキーでも同じ流れ）

1. **止めるかを決める**: 今まさに使われていて、費用が増えているなら、先に古いキーを止める（Google Cloud の認証情報でキーを削除するか、制限をきつくする）。サイトの地図やログインは、新しいキーを入れるまで止まる。費用が増えていなければ、2 から順に行い、止まる時間をなくす。
2. **新しいキーを作る**: 古いキーと同じ制限（リファラーやウェブサイト、API の制限）を付ける。
3. **入れ替える**: Workers & Pages → `nishinari-next`（staging なら `nishinari-next-staging`）→ 設定 → 変数とシークレット で、同じ名前のシークレットの値を新しいキーにして、**Deploy** を押す（新しい版がすぐ出る。Actions のデプロイは要らない）。
4. **動くのを確かめる**: 地図と写真（Maps）、ログイン（Firebase）、西成おぢ（Gemini）を、スマホで一度ずつ。座標の定期の更新（Places のサーバー用）は、次の毎時 23 分の Workers Logs の `location-refresh` の行で、`denied` が無いことを見る。
5. **古いキーを消す**: Google Cloud の認証情報（Gemini は Google AI Studio）で削除する。
6. **使用量と課金を見る**: Google Cloud の「お支払い → レポート」と「API とサービス → 指標」で、漏れていた間の件数と金額を見る。思い当たらない請求があれば、Google Cloud のサポートに問い合わせる。
7. **記録する**: 日時・どのキーか・何をしたかを Claude に伝え、Claude が記録する（キーの値は書かない）。

## キーごとの違い

- **Firebase の API キー**: キーを作り直すときは、本番の Firebase のプロジェクトの Google Cloud の認証情報で作り、ウェブサイトの制限に `https://nishinari-izakaya.net/*` を付ける（付けないとログインが 403 で失敗する）。
- **Cloudflare のデプロイ用トークン**: Cloudflare → アカウントの管理 → Account API Tokens で、トークンを「Roll」するか作り直し、GitHub の environment（`staging` と `production`）の secret `CLOUDFLARE_API_TOKEN` を入れ替える。権限は今のまま（Workers Editor・D1 Write・Account Settings Read）。Cloudflare の監査ログで、知らない操作が無いかを見る。
- **キーをコミットしてしまった**: リポジトリは public なので、消すコミットを足しても履歴に残る。**先に上の手順でキーを止めて作り直す**。履歴の書き換えは要らない（古いキーは使えなくなっている）。
