// 規約とプライバシーポリシーの本文の枠（FR-016、Q-006、docs/architecture.md「日本語だけのもの」）。
// 本文は日本語だけなので、英語の画面でも本文を囲む要素に lang="ja" を付ける（読み上げソフトが日本語として読む）。
// 現行の見た目（大きな見出し、番号つきと点つきの箇条書き）を、藍の配色で出す。
// F9（specs/009-design-refresh の contracts/screens.md の 9、docs/design.md の 3・5、FR-015、tasks.md T033）: 見出し（h1・h2）の書体と太さは base の層（font-bold は付けない）。
import type { ReactNode } from "react";

export function LegalDocument({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto max-w-3xl px-4 py-8 md:py-12">
      <article
        lang="ja"
        className="leading-relaxed [&_a]:font-medium [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-4 [&_h1]:mb-6 [&_h1]:text-3xl md:[&_h1]:text-4xl [&_h2]:mt-10 [&_h2]:mb-4 [&_h2]:text-xl md:[&_h2]:text-2xl [&_li]:mb-2 [&_ol]:mb-4 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:mb-4 [&_ul]:mb-4 [&_ul]:list-disc [&_ul]:pl-6 [&_ul_ul]:mt-2"
      >
        {children}
      </article>
    </main>
  );
}
