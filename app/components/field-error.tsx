// 欄の下の理由（specs/007-error-notices の research.md R-06、contracts/screens.md の 3、tasks.md T014）。
// 印（△）と文で出し、色だけに頼らない。欄は aria-invalid="true" と、aria-describedby に この id（理由）→ 決まりの説明・残りの文字数の id の順で並べる。
// 役割（role）は付けない。送った後は最初の誤りの欄へフォーカスを移し、欄の説明として読み上げる
import { TriangleAlert } from "lucide-react";

export function FieldError({ id, message }: { id: string; message: string }) {
  return (
    <p id={id} className="flex items-start gap-1.5 text-sm text-destructive">
      <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <span>{message}</span>
    </p>
  );
}
