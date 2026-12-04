import { execFileSync } from "node:child_process";
import { resolve, sep } from "node:path";

/**
 * 個人データを含むファイルの書き出し先を確かめる。
 * このリポジトリの中なら、git が無視する場所（.migration/ の下など）だけを許す。
 */
export function assertUntrackedOutput(path: string): void {
  const abs = resolve(path);
  let top: string;
  try {
    top = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
  } catch {
    return; // git のリポジトリの外で動かしている
  }
  if (!abs.startsWith(top + sep)) return;
  try {
    execFileSync("git", ["check-ignore", "-q", abs], { cwd: top });
  } catch {
    throw new Error(`${path} は git で管理される場所です。.migration/ の下など、git が無視する場所を指定してください`);
  }
}
