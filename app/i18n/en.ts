// 英語の訳語。ja と同じ形でないと型チェックで失敗する（FR-011）。
// 文言は docs/legacy/source/locales/views.en.yml から。
import type { Messages } from "./index";

export const en = {
  layouts: {
    application: {
      title: "Nishinari Izakaya Crawl",
    },
  },
  header: {
    title: "Nishinari Izakaya Crawl",
    login: "Google Login",
    locale_ja: "JP",
    locale_en: "EN",
    google_logo_alt: "Google logo",
  },
  flash: {
    types: {
      success: "Success",
      danger: "Error",
      notice: "Notice",
      alert: "Warning",
    },
    messages: {},
  },
} satisfies Messages;
