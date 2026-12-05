// 画面いっぱいの写真の背景（トップと問い合わせ。docs/legacy/screens.md S01・S08、research.md S-08）。
// 画面に固定した層に敷くので、ヘッダーの下にも続く。飾りなので読み上げない。
export function PhotoBackground() {
  return <div aria-hidden="true" className="bg-photo-top fixed inset-0 -z-10 bg-cover bg-center" />;
}
