#!/usr/bin/env bash
# 旧 DB から移行用の CSV を書き出す（工程計画 P2-1）。読み取り専用（export.sql）。
#
#   read -rs LEGACY_DATABASE_URL && export LEGACY_DATABASE_URL   # 接続文字列を貼り付けて Enter
#   scripts/legacy-db/export.sh .migration/legacy-export
#   unset LEGACY_DATABASE_URL
#
# - 出力にはメールアドレスが入る。出力先がこのリポジトリの中なら、git が無視する場所（.migration/ の下）に限る。
# - 出力先のファイルは本人だけが読めるようにする（umask 077）。使い終わったら削除する。
# - 標準出力には、書き出したファイル名と件数だけを出す（行の値は出さない）。
set -euo pipefail

: "${LEGACY_DATABASE_URL:?LEGACY_DATABASE_URL に旧 DB の接続文字列を設定してください}"
out="${1:?使い方: $0 <出力先のディレクトリ>}"
here="$(cd "$(dirname "$0")" && pwd)"
umask 077
created=0
[ -d "$out" ] || created=1
mkdir -p "$out"
out="$(cd "$out" && pwd)"

repo="$(git -C "$here" rev-parse --show-toplevel 2>/dev/null || true)"
if [ -n "$repo" ]; then
  case "$out/" in
    "$repo"/*)
      if ! git -C "$repo" check-ignore -q "$out/users.csv"; then
        echo "出力先 ${out} は git で管理される場所です。.migration/ の下など、git が無視する場所を指定してください" >&2
        if [ "$created" = 1 ]; then rmdir "$out"; fi
        exit 1
      fi
      ;;
  esac
fi

# URL に sslmode が書かれていればそちらが優先される。Koyeb は TLS 必須
export PGSSLMODE="${PGSSLMODE:-require}"
export PGAPPNAME=legacy-db-export
export PGCONNECT_TIMEOUT=15

(cd "$out" && psql "$LEGACY_DATABASE_URL" --no-psqlrc --quiet --set ON_ERROR_STOP=1 --file "$here/export.sql")

echo "書き出した（${out}）:"
for f in izakayas tags izakaya_tags users authentications plans izakaya_plans favorites sequences; do
  # 件数は、引用符の中の改行を数えないように Python の csv で数える
  n="$(python3 -c 'import csv,sys; print(sum(1 for _ in csv.reader(open(sys.argv[1], newline="", encoding="utf-8"))) - 1)' "$out/$f.csv")"
  printf '  %-20s %s 件\n' "$f.csv" "$n"
done
