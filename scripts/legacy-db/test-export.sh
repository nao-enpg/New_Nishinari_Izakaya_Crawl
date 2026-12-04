#!/usr/bin/env bash
# export.sql を合成データ（fixture.sql）に流し、書き出した CSV を期待値と比べる。
# 書き出しは本番と同じ export.ts（Node）で行う。準備（DB の作成と合成データの投入）にだけ psql を使う。
# 期待値は scripts/migrate/test/fixtures/legacy-export/ にあり、移行の変換のテスト（scripts/migrate）でも使う。
# 手元の PostgreSQL と、pnpm install 済みの node_modules が必要。
#
#   TEST_DATABASE_URL='postgres://user:pass@localhost:5432/postgres' scripts/legacy-db/test-export.sh
#   UPDATE=1 TEST_DATABASE_URL=… scripts/legacy-db/test-export.sh   # 期待値を作り直す
#
# テスト用の DB は、旧 DB と同じ C ロケールで作る（文字列の並び順が接続先の既定のロケールに左右されないように）。
# 指定した接続先に legacy_export_test というデータベースを作り、終わったら削除する。
set -euo pipefail

: "${TEST_DATABASE_URL:?TEST_DATABASE_URL に手元の PostgreSQL の接続文字列を設定してください（旧 DB を指定しないこと）}"
dir="$(cd "$(dirname "$0")" && pwd)"
expected="$dir/../migrate/test/fixtures/legacy-export"
db=legacy_export_test
test_url="${TEST_DATABASE_URL%/*}/$db"
export PGSSLMODE="${PGSSLMODE:-disable}"
work="$(mktemp -d)"

psql "$TEST_DATABASE_URL" --no-psqlrc -q -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS $db" -c "CREATE DATABASE $db TEMPLATE template0 ENCODING 'UTF8' LOCALE 'C'"
trap 'psql "$TEST_DATABASE_URL" --no-psqlrc -q -c "DROP DATABASE IF EXISTS $db"; rm -rf "$work"' EXIT

psql "$test_url" --no-psqlrc -q -v ON_ERROR_STOP=1 -f "$dir/fixture.sql" >/dev/null
LEGACY_DATABASE_URL="$test_url?sslmode=disable" node "$dir/export.ts" "$work" >/dev/null

if [ "${UPDATE:-}" = 1 ]; then
  mkdir -p "$expected"
  cp "$work"/*.csv "$expected/"
  echo "期待値を更新した: $expected"
else
  diff -ru "$expected" "$work"
  echo "export.sql OK"
fi
