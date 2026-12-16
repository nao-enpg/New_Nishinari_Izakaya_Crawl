// 画面いっぱいの写真の背景（トップと問い合わせ。docs/legacy/screens.md S01・S08、research.md S-08）。
// 画面に固定した層に敷くので、ヘッダーの下にも続く。飾りなので読み上げない。
// - F9（specs/009-design-refresh の contracts/screens.md の 9、tasks.md T011）: 写真は今のまま。層の地を暗い地（--background）にし、
//   写真を読み込む前と読み込めないときも、暗い地で出す（白や透明にしない。C-029）
export function PhotoBackground() {
  return <div aria-hidden="true" className="bg-photo-top fixed inset-0 -z-10 bg-background bg-cover bg-center" />;
}
