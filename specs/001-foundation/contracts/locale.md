# Contract: 表示言語の決め方とリンク

**Feature**: F1 | **Requirements**: FR-006〜FR-013 | **Decision**: research.md S-05・R-04・R-05

## 表示言語の決め方（`getLocale(url)`）

要求の URL のクエリ `locale` だけで決める。Cookie・`Accept-Language`・前の要求には頼らない（D-023）。

| URL のクエリ | 表示言語 | 備考 |
| --- | --- | --- |
| （無し） | ja | 既定 |
| `?locale=ja` | ja | |
| `?locale=en` | en | |
| `?locale=` | ja | 空 |
| `?locale=EN`、`?locale=Ja` | ja | 大文字は無効（S-05） |
| `?locale=fr`、`?locale=<script>` | ja | 未知の値。500 にしない（D-009） |
| `?locale=en&locale=ja` | ja | 最後の値（現行の Rails と同じ） |
| `?locale=ja&locale=en` | en | 同上 |
| `?locale=en&locale=fr` | ja | 最後の値が無効 |
| `?locale[]=en` | ja | キーが違うので「無し」と同じ |

- 同じ関数を、サーバーの描画、ブラウザでの移動、エラーページ、`meta` で使う。
- 表示言語は `<html lang>` に付ける（`ja` か `en`。FR-012）。

## サイト内のリンク（`LocaleLink`）

- サイト内のリンクは、いつも `?locale=<表示言語>` を付ける（日本語でも `?locale=ja`）。
- リンク先に別のクエリがあるときは、それを残して `locale` を足す。
- F1 の対象: ヘッダーのサイト名、トップのカード2枚、フッター（問い合わせ・規約・プライバシーポリシー）、エラーページの戻るリンク。

| 表示言語 | リンク先 | 出す `href` |
| --- | --- | --- |
| ja | `/` | `/?locale=ja` |
| en | `/contact` | `/contact?locale=en` |
| en | `/izakayas?tag=1` | `/izakayas?tag=1&locale=en` |

## 言語の切り替え（JP / EN）

- 今のページの URL（パスとクエリと `#`）の `locale` だけを置き換える（`withLocale`）。ほかのクエリは順序も含めて残す（D-008）。
- `#` はサーバーに届かないので、サーバーで描いたリンクには付かない。ブラウザで動き出した後に付ける（JavaScript が無いときは `#` が消える。F1 の画面には `#` の飛び先が無い）。
- 表示中の言語のボタンも、リンクとして出す（現行どおり）。

| 今の URL | 押したボタン | 移動先 |
| --- | --- | --- |
| `/` | EN | `/?locale=en` |
| `/contact?locale=ja` | EN | `/contact?locale=en` |
| `/izakayas?tag=1&tag=2&locale=ja` | EN | `/izakayas?tag=1&tag=2&locale=en` |
| `/izakayas?locale=en&locale=fr` | JP | `/izakayas?locale=ja`（重複は1つにまとめる） |

## 外部へのリンク

- Google フォームの送信先、X の共有の URL は、言語の指定を付けない。
- X の共有の本文は、表示言語の `footer.tag` とサイトの URL（現行どおり `https://nishinari-izakaya.net`）。

## 訳語の辞書

- `app/i18n/ja.ts`（正）と `app/i18n/en.ts`（`satisfies Messages`）。en にキーが欠けると型チェックで失敗する（FR-011）。
- キーは現行の訳語のキーを使う（識別子に使えない `-` は `_` に置き換える）。
- 「Welcome to DEEP OSAKA」は、両方の辞書に同じ英語の文言で持つ（Q-007）。
- 規約・プライバシーポリシーの本文は辞書に入れず、`app/content/` に日本語だけで持つ（Q-006）。英語の画面では、本文を囲む要素に `lang="ja"` を付ける。日本語の画面の「Welcome to DEEP OSAKA」には `lang="en"` を付ける。
- エラーページの文言は、両方の言語で辞書に持つ（Q-006・C-013）。
- 現行の使われていない訳語（i18n.md「使われていない訳語」）は入れない。辞書のキーがすべて画面のコードで使われていることをテストで確かめる（FR-013）。
- 画面のコードでは、訳語を `t.<道筋>` か `messages[locale].<道筋>` で、道筋を省略せずに書く（テストがこの書き方を探す）。種類で引く `flash.types` だけは例外（data-model.md）。
