#!/usr/bin/env bash
# Nao の PC で、旧 DB の書き出し → 保存済みリストとの突き合わせ → 移行データの作成を、まとめて行う（工程計画 P2）。
#
#   scripts/migrate/run-local.sh "<テイクアウトの 保存済み/リスト名.csv>"
#
# - 旧 DB の接続文字列は、実行中に聞く（画面にも履歴にも残らない）。
# - 出力はすべて .migration/ の下（git が無視する）。
#     .migration/legacy-export/   旧 DB の書き出し（メールアドレスを含む。人に渡さない）
#     .migration/dataset.json     移行データ（メールアドレスを含む。人に渡さない）
#     .migration/izakaya-match.csv 突き合わせの表（個人データなし。Nao が確認し、Claude に渡してよい）
# - 画面に出るのは件数・番号・店名だけ。この画面の内容は Claude に貼ってよい。
set -euo pipefail

takeout="${1:?使い方: $0 <テイクアウトの保存済みリストの CSV>}"
root="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$root"

# 必要なもの
if ! command -v psql >/dev/null; then
  echo "psql（PostgreSQL のクライアント）が見つかりません。Mac なら brew install libpq のあと、表示される手順で PATH に足してください" >&2
  exit 1
fi
node_major="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
node_minor="$(node -p 'process.versions.node.split(".")[1]' 2>/dev/null || echo 0)"
if [ "$node_major" -lt 22 ] || { [ "$node_major" -eq 22 ] && [ "$node_minor" -lt 18 ]; }; then
  echo "Node 22.18 以降が必要です（今は $(node -v 2>/dev/null || echo なし)）" >&2
  exit 1
fi
if [ ! -f "$takeout" ]; then
  echo "保存済みリストの CSV が見つかりません: $takeout" >&2
  exit 1
fi
if [ ! -d node_modules/zod ]; then
  echo "先に pnpm install を実行してください" >&2
  exit 1
fi

if [ -z "${LEGACY_DATABASE_URL:-}" ]; then
  printf '旧 DB の接続文字列（Koyeb の postgres://…）を貼り付けて Enter（表示されません）: '
  read -rs LEGACY_DATABASE_URL
  echo
fi
export LEGACY_DATABASE_URL

echo "== 1. 旧 DB から書き出す（読み取り専用）"
scripts/legacy-db/export.sh .migration/legacy-export
unset LEGACY_DATABASE_URL

echo
echo "== 2. 保存済みリストと突き合わせる"
node scripts/migrate/match-takeout.ts --legacy .migration/legacy-export --takeout "$takeout" --out .migration/izakaya-match.csv

echo
echo "== 3. 移行データを作る"
node scripts/migrate/build-dataset.ts --legacy .migration/legacy-export --out .migration/dataset.json

echo
echo "終わりました。この画面の内容と、.migration/izakaya-match.csv を Claude に渡してください。"
echo ".migration/legacy-export/ と .migration/dataset.json にはメールアドレスが入っているので、人に渡さないでください。"
