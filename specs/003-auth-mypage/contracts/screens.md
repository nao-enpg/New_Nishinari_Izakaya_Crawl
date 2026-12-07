# Contract: 画面（ヘッダー・ログインの画面・マイページ）

**Feature**: F3 | **Requirements**: FR-001・FR-006・FR-007・FR-013〜FR-017・FR-030・FR-031・FR-033 | **Decision**: research.md R-09・R-11〜R-13・R-15・R-16

文言のキーと訳は [data-model.md](../data-model.md) の 4・5。新しい文言（`login.*`・`in_app_browser.*`）は実装の中で出し、Nao が承認する。配色・ライト／ダーク・フラッシュの見た目は F1 のまま（C-008、D-019、D-020）。

## ヘッダー（`app/components/site-header.tsx`）

| 状態 | 出すもの（左から） |
| --- | --- |
| 未ログイン（F1） | サイト名・JP / EN・「Googleログイン」（`header.login`） |
| ログイン中 | サイト名・JP / EN・「マイページ」（`header.mypage`。`/profile?locale=<言語>` へのリンク）・「ログアウト」（`header.logout`。`/logout?locale=<言語>` への POST のフォームのボタン。`reloadDocument` で画面全体を読み直す） |

- 「Googleログイン」は `/login?locale=<言語>&return_to=<今の画面のパスとクエリ>` へのリンク。JavaScript が動いていれば、押したときにその場で Google ログインを始める（contracts/session.md の流れ）。
- ログアウトのボタンは JavaScript が無くても動く。
- 名前はヘッダーに出さない（現行どおり）。

## ログインの画面（`/login`。FR-033）

- 見出し、短い説明（`login.*`）、「Googleログイン」のボタン（`header.login`）。
- ボタンは、画面が動き出すまで押せない（`disabled`）。`<noscript>` で、JavaScript が要る旨の案内（`login.*`）を出す。
- 押した後の動きはヘッダーと同じ。戻り先は `return_to`。
- 押した後にブラウザの「戻る」で戻ったとき（bfcache から戻ったときを含む）は、ボタンを押せる状態に戻す（R-09）。ヘッダーのボタンも同じ。
- ログイン済みで開いたら、画面を出さずに移す（contracts/http.md）。
- Google から戻って移り直すまで、ボタンの場所に処理中の印を出す（文言が要るなら `login.*`）。

## アプリ内ブラウザの案内（A-002。R-13）

- ヘッダーか `/login` の「Googleログイン」を押したときに、ボタンの近くに出す（`in_app_browser.*`）。読み上げで伝わるように、知らせの役割（`role="status"` など）を付ける。
- 中身（実装の中で文案を出し、2026-12-07 に Nao が承認。`in_app_browser.message`）: 外部のブラウザ（Safari・Chrome など）で開き直す案内。URL を写すボタンは付けない（2026-12-07 に Nao が決めた。アプリ内ブラウザによってはコピーが使えないため、案内の文だけにする）。

## マイページ（`/profile`。FR-013〜FR-017）

| 状態 | 出すもの |
| --- | --- |
| 表示 | 見出し「プロフィール」（`profiles.profile`）、名前、「名前を編集」（`profiles.edit_name`）のボタン、「トップページに戻る」（`profiles.show.back`。`/?locale=<言語>` へのリンク） |
| 編集中（「名前を編集」を押した） | 名前の入力欄（今の名前が入っている。`name="user[name]"`）と「更新」（`profiles.edit.submit`）。ページは移らない |
| 送信中 | 「更新」を押せなくする |
| 成功（action のデータが `{ ok: true }`） | 入力欄を閉じ、新しい名前を出す（loader を読み直す）。フラッシュに `profiles_update_success`。履歴は増えない |
| 失敗（422 の `{ error, name }`） | 入力欄が入力した値のまま残る。フラッシュに `profiles_update_danger` |

- 「名前を編集」は、JavaScript が無いときは `/profile/edit?locale=<言語>` へのリンクとして動く（押すと、その場の編集でなく、編集の画面に移る）。
- 何度でも続けて編集できる（D-012。SC-007 の3回をテスト）。失敗の後に直して送ったときも、成功で入力欄を閉じ、失敗の知らせを消す（テストする）。
- 送信には隠しの値 `inline=1` を付ける（contracts/http.md の「名前の更新」）。
- お気に入り一覧（F4）と旅程表一覧（F5）は、この画面の「名前を編集」の下、「トップページに戻る」の上に足す見込み（F3 では出さない）。

## 名前の編集の画面（`/profile/edit`。FR-014）

- 見出し「プロフィール」、名前の入力欄（今の名前）、「更新」。フォームは `<Form method="post" action="/profile?locale=<言語>" reloadDocument>`（JavaScript が動いていても、ふつうのフォームの POST で送る。`flashContext` の失敗の知らせは、ページ全体の要求の応答にだけ出るため。R-15）。
- 成功したら `/profile` に移り、知らせが出る。失敗したら 422 で、入力した値のまま、この形のフォームが `/profile` の URL で出る。

## フラッシュ（R-16）

- 場所と見た目は F1 の `FlashMessage`（ヘッダーの下）。
- Cookie から（移った先）: ログインの成功、ログアウト、名前の更新の成功。
- その場で（ブラウザ側の `useClientFlash`）: ログインの失敗、その場の編集の失敗。次にサイトの中で移動したら消す（`location.key` の変化で見る）。その場の編集が成功したときは、マイページの部品が消す（画面を移らないので `location.key` は変わらない）。
- 同じ文の知らせが続けて出たとき（名前を続けて変えた）も読み上げ直されるよう、知らせごとに `key` を替えて出し直す（R-16）。
- 同じ応答の画面に（`flashContext`。`app/lib/flash-context.ts`）: ふつうのフォームの POST（JavaScript が無いとき、または `/profile/edit` のフォーム）の名前の更新の失敗。

## 画面が動き出した印

- root の `Layout` の中の部品（`LoginFlowBridge`）は、画面が動き出したら（`useEffect`）、`<html>` に `data-hydrated` を付ける。`App` ではなく `Layout` に置くので、エラーページ（404・500）でも付く。
- E2E は、ボタンやリンクを押す前に、いつもこの印を待つ（`e2e/helpers/login.ts` の待つ関数）。動き出す前に押すと、その場で始める処理の代わりに `/login` へのリンクとして動き、テストが揺れるため。
- 見た目と読み上げには影響しない。

## 画面の撮影（PR の関門2）

合成データのユーザーで、ライト／ダーク × 日本語／英語を撮る（`pnpm screenshots`。保存先は `specs/003-auth-mypage/screenshots/`）。

- ログイン中のヘッダー（トップ）
- ログインの画面（`/login`）
- アプリ内ブラウザの案内
- マイページ（表示・編集中・失敗）
- 名前の編集の画面（`/profile/edit`）
- ログインの成功・ログアウト・名前の更新の成功の知らせ
