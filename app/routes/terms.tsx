// 利用規約（`/terms`。FR-016、docs/legacy/screens.md S09）。本文は日本語だけ（英語の画面でも。Q-006）。
import { LegalDocument } from "~/components/legal-document";
import { TermsContent } from "~/content/terms";

export default function Terms() {
  return (
    <LegalDocument>
      <TermsContent />
    </LegalDocument>
  );
}
