// 自動で動くブラウザ（検索のクローラー・ヘッドレスのブラウザ・自動操作）かどうか（Places UI Kit の回数を減らす案 A。2026-12-26 Nao「A と E を入れて staging で試す」）。
// - 自動で動くブラウザには Google の部品（写真の部品・地図）を作らせない。部品は作るごとに課金される
//   （Places UI Kit の概要「billed per component instantiation」）。検索のクローラーは JavaScript を動かし、画面に入った部品を読み込む。
// - 見分けは2つ: navigator.webdriver が true（自動操作の印）、または User-Agent にボットの言葉がある。どちらかで true。
// - 呼ぶのはブラウザの読み込み口（app/lib/google/maps-loader.ts）だけ。E2E のビルドは読み込み口ごと偽物に替わるので、ここを通らない
//   （Playwright は webdriver が true で、ヘッドレスでは User-Agent に HeadlessChrome が入る）。
// - 本文と店の情報は人と同じものを出し、Google の部品だけを代替の画像にする（Google 検索の「クローキング」に当たらないように、中身は変えない）。

/** navigator のうち、見分けに使う所だけ */
export type AgentNavigator = { readonly webdriver?: boolean; readonly userAgent?: string };

/**
 * ボットの言葉（大文字小文字を区別しない）。名の知れた検索・SNS・AI のクローラーと計測の道具とヘッドレスのブラウザ、
 * それに「(compatible; ○○bot/1.0; +https://…)」の形（多くのクローラーの名乗り方）。スマホの機種名などに当たらないよう、広すぎる言葉（bot 単独）は使わない
 */
const BOT_PATTERN =
  /googlebot|google-inspectiontool|googleother|adsbot-google|mediapartners-google|storebot-google|bingbot|bingpreview|duckduckbot|baiduspider|yandexbot|applebot|petalbot|ahrefsbot|semrushbot|mj12bot|dotbot|bytespider|gptbot|oai-searchbot|chatgpt-user|claudebot|claude-user|perplexitybot|ccbot|amazonbot|facebookexternalhit|meta-externalagent|twitterbot|linespider|slackbot|discordbot|chrome-lighthouse|headlesschrome|phantomjs|compatible;[^)]*(bot|crawler|spider)/i;

export function isAutomatedAgent(nav: AgentNavigator | null | undefined): boolean {
  if (nav === null || nav === undefined) return false;
  if (nav.webdriver === true) return true;
  return BOT_PATTERN.test(nav.userAgent ?? "");
}
