// プライバシーポリシー（`/privacy_policy`。FR-016、docs/legacy/screens.md S10）。本文は日本語だけ（英語の画面でも。Q-006）。
import { LegalDocument } from "~/components/legal-document";
import { PrivacyPolicyContent } from "~/content/privacy-policy";

export default function PrivacyPolicy() {
  return (
    <LegalDocument>
      <PrivacyPolicyContent />
    </LegalDocument>
  );
}
