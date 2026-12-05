// 日本語の訳語（正）。キーは現行の訳語のキー（docs/legacy/source/locales/views.ja.yml）を引き継ぐ。
// 識別子に使えない文字は _ にする。現行の直書きを訳語にしたもの（D-007）と、新しい文言は、使う場所のキーの下に足す。
// 使わないキーは置かない（FR-013。test/i18n.test.ts が確かめる）。
export const ja = {
  layouts: {
    application: {
      title: "西成泥酔旅行",
    },
  },
  header: {
    title: "西成泥酔旅行",
    login: "Googleログイン",
    locale_ja: "JP", // 現行の直書き（D-007）
    locale_en: "EN", // 現行の直書き（D-007）
    google_logo_alt: "Googleのロゴ", // 新しい文言（文案。T057 で Nao が確かめる）
  },
  flash: {
    // フラッシュの種類の読み上げの名前（D-020。新しい文言。文案は T057 で Nao が確かめる）
    types: {
      success: "成功",
      danger: "エラー",
      notice: "お知らせ",
      alert: "注意",
    },
    // 操作ごとの文言。使う機能（F3 以降）が足す
    messages: {},
  },
} as const;
