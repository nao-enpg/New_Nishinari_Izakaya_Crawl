import { execFileSync } from "node:child_process";
import nodePath, { resolve } from "node:path";

/**
 * path が dir の中（dir そのものを含む）にあるか。Windows では大文字・小文字と / \ の違いを無視する。
 * p はテストで path.win32 を渡すためのもの。
 */
export function isInside(dir: string, path: string, p: nodePath.PlatformPath = nodePath): boolean {
  const rel = p.relative(p.resolve(dir), p.resolve(path));
  return rel === "" || (rel !== ".." && !rel.startsWith(`..${p.sep}`) && !p.isAbsolute(rel));
}

/**
 * 個人データを含むファイルの書き出し先を確かめる。
 * このリポジトリの中なら、git が無視する場所（.migration/ の下など）だけを許す。
 */
export function assertUntrackedOutput(path: string): void {
  const abs = resolve(path);
  let top: string;
  try {
    // Windows の git は C:/Users/… の形で返すので、resolve で C:\Users\… の形にそろえてから比べる
    top = resolve(
      execFileSync("git", ["rev-parse", "--show-toplevel"], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      }).trim(),
    );
  } catch {
    return; // git のリポジトリの外で動かしている
  }
  if (!isInside(top, abs)) return;
  try {
    execFileSync("git", ["check-ignore", "-q", abs], { cwd: top, stdio: "ignore" });
  } catch {
    throw new Error(`${path} は git で管理される場所です。.migration/ の下など、git が無視する場所を指定してください`);
  }
}
