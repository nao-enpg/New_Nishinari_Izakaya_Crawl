// 英語の訳語。ja と同じ形でないと型チェックで失敗する（FR-011）。
// 文言は docs/legacy/source/locales/views.en.yml から。
import type { Messages } from "./index";

export const en = {
  layouts: {
    application: {
      title: "Nishinari Izakaya Crawl",
    },
  },
  meta: {
    description:
      "An izakaya guide for bar-hopping in Nishinari, Osaka. Find the izakayas you want to visit and plan your izakaya crawl.",
  },
  static_pages: {
    top: {
      welcome: "Welcome to DEEP OSAKA",
      description: "Providing the best izakaya information for you to izakaya crawl in Osaka Nishinari",
      izakaya: "Go Drinking",
      izakaya_description: "You can search for the izakaya you want to go to",
      plan: "Make a Drinking Plan",
      plan_description: "You can create the best izakaya crawl plan",
    },
    contact: {
      contact_form: "Contact form",
      e_mail: "E-mail address",
      msg: "Content of inquiry",
      submit: "Send",
      email_placeholder: "example@mail.co.jp",
    },
  },
  header: {
    title: "Nishinari Izakaya Crawl",
    login: "Google Login",
    mypage: "My Page",
    logout: "Logout",
    locale_ja: "JP",
    locale_en: "EN",
  },
  login: {
    // 文案（Nao の承認待ち。tasks.md T059）
    heading: "Log in",
    // 文案（Nao の承認待ち。tasks.md T059）
    description: "Log in with your Google account. If you used the previous version of this site, you can keep your account.",
    // 文案（Nao の承認待ち。tasks.md T059）
    noscript: "JavaScript is required to log in. Please enable JavaScript and reload the page.",
  },
  // アプリ内ブラウザの案内（新しい文言。実装の中で出した文案で、Nao の承認待ち。tasks.md T070。契約: contracts/screens.md）
  in_app_browser: {
    // 文案（Nao の承認待ち。tasks.md T070）
    message: "You can't log in with Google in this app's built-in browser. Please open this page in an external browser such as Safari or Chrome.",
  },
  profiles: {
    profile: "Profile",
    edit_name: "Edit Name",
    // 文案（Nao の承認待ち。tasks.md T072）
    name_label: "Name",
    show: {
      back: "Back to Top Page",
    },
    edit: {
      submit: "Update",
    },
  },
  footer: {
    title: "©Nishinari Izakaya Crawl",
    contact: "Contact Us",
    terms_of_use: "Terms of Use",
    privacy_policy: "Privacy Policy",
    tag: "#Nishinari_Izakaya_Crawl",
    x_logo_alt: "Share on X",
  },
  errors: {
    not_found: {
      title: "Page not found",
      body: "The page you are looking for may have been moved or deleted, or the URL may be incorrect.",
    },
    server_error: {
      title: "Something went wrong",
      body: "Sorry, a problem occurred on the server. Please try again later.",
    },
    back_to_top: "Back to top",
  },
  flash: {
    types: {
      success: "Success",
      danger: "Error",
      notice: "Notice",
      alert: "Warning",
    },
    messages: {
      oauth_login_success: "Logged in with Google account",
      oauth_login_failure: "Failed to log in with Google account",
      user_sessions_logout_success: "Logged out",
      profiles_update_success: "Profile updated successfully",
      profiles_update_danger: "Failed to update profile",
    },
  },
} satisfies Messages;
