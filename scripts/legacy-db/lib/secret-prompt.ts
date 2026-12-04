// 端末から、画面に表示せずに1行を読む（旧 DB の接続文字列を入れるため）。
// Windows の PowerShell・Mac・Linux の端末で動く。貼り付け（Ctrl+V・右クリック）もそのまま受け付ける。

/**
 * 問いを出し、入力を表示せずに Enter までを読む。
 * - 端末でないとき（パイプなど）は、入力が見えてしまうことがあるので読まずに止める。環境変数で渡すこと。
 * - Ctrl+C で中止する。Backspace で1文字消せる。矢印キーなどは無視する。
 */
export async function readSecret(question: string): Promise<string> {
  const { stdin, stderr } = process;
  if (!stdin.isTTY) {
    throw new Error("端末（PowerShell など）から実行してください。パイプからは接続文字列を読みません");
  }
  stderr.write(question);
  stdin.setRawMode(true);
  stdin.setEncoding("utf8");
  stdin.resume();

  return new Promise<string>((resolve, reject) => {
    let value = "";
    const finish = (error?: Error): void => {
      stdin.off("data", onData);
      stdin.setRawMode(false);
      stdin.pause();
      stderr.write("\n");
      if (error) reject(error);
      else resolve(value);
    };
    const onData = (chunk: string): void => {
      for (let i = 0; i < chunk.length; i++) {
        const c = chunk[i]!;
        if (c === "\r" || c === "\n") return finish();
        if (c === "\u0003") return finish(new Error("中止しました"));
        if (c === "\u007f" || c === "\b") {
          value = value.slice(0, -1);
        } else if (c === "\u001b") {
          // 矢印キーなどのエスケープシーケンス（ESC [ … 終端の文字）を読み飛ばす
          if (chunk[i + 1] === "[") {
            i += 2;
            while (i < chunk.length && !/[@-~]/.test(chunk[i]!)) i++;
          }
        } else if (c >= " ") {
          value += c;
        }
      }
    };
    stdin.on("data", onData);
  });
}
