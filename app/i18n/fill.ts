// 訳語の差し込み（specs/005-plans の data-model.md の 5）。
// 辞書は文字列だけのまま（app/i18n/index.ts の Shape と test/i18n.test.ts の leafPaths を変えない）で、
// 値を入れる訳語（`{n} 番目`・`{name}を {n} 番目に動かしました`）は差し込み口 `{n}`・`{name}` を持つ文字にし、呼ぶ側がここで埋める。

/**
 * `{名前}` の差し込み口を values の値で置き換える。同じ差し込み口が複数あれば、すべて置き換える。
 * 値の無い差し込み口はそのまま残す。値の中の `{` は、さらに置き換えない（1回の走査で置き換える）
 */
export function fillMessage(template: string, values: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{(\w+)\}/g, (slot: string, key: string) => {
    const value = Object.hasOwn(values, key) ? values[key] : undefined;
    return value === undefined ? slot : String(value);
  });
}
