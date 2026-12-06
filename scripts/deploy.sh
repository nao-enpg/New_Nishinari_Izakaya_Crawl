#!/usr/bin/env bash
# staging か本番にデプロイする。GitHub Actions（Deploy staging / Deploy production）も、手元の PC もこのスクリプトを使う。
#
#   scripts/deploy.sh staging
#   scripts/deploy.sh production
#
# 手順（順番に意味がある）
#   1. CLOUDFLARE_ENV を付けてビルドし、ビルドの出力を検査する（pnpm check:build。テスト用ログインが入っていたら止まる）。
#      環境はビルド時に決まり、wrangler deploy --env だけでは切り替わらない
#   2. D1 のマイグレーションを適用する（後方互換のものだけを置く約束。コードより先に当てる）
#   3. D1 の参照の壊れ（PRAGMA foreign_key_check）を確かめる。1行でもあれば、コードを出さずに止まる
#      （specs/002-data-migration の research.md S-01、contracts/checks-and-seed.md。出すのはテーブルの名前と行の番号だけ）
#   4. Worker をデプロイする。--env を付けておくと、ビルドした環境と食い違ったときに wrangler が止める
#
# 前提: pnpm install と prisma generate が済んでいること。
# 認証: CI では環境変数 CLOUDFLARE_API_TOKEN と CLOUDFLARE_ACCOUNT_ID。手元では wrangler login でもよい。
set -euo pipefail

target="${1:-}"
case "$target" in
  staging | production) ;;
  *)
    echo "使い方: $0 staging|production" >&2
    exit 2
    ;;
esac

sha="$(git rev-parse --short=12 HEAD)"
branch="$(git rev-parse --abbrev-ref HEAD)"

if [ "$target" = production ]; then
  # 本番は main からだけ（Actions の Deploy production も同じ確認をする。手元から出すときのため）
  if [ "$branch" != main ]; then
    echo "本番には main からだけデプロイする（今のブランチは ${branch}）" >&2
    exit 1
  fi
  # 本番は、コミット済みの内容だけを出す（手元の未コミットの変更を出さない）
  if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
    echo "本番には、コミットしていない変更がある状態ではデプロイしない" >&2
    exit 1
  fi
fi

echo "== ${target} に ${sha}（${branch}）をデプロイする"

echo "== 1/4 ビルド（CLOUDFLARE_ENV=${target}）"
CLOUDFLARE_ENV="$target" pnpm build
# テスト用ログイン（E2E のビルドだけ）が入っていないことを確かめる。失敗したら set -e で止まる（specs/003-auth-mypage の contracts/test-login.md）
pnpm check:build

echo "== 2/4 D1 のマイグレーション"
pnpm exec wrangler d1 migrations apply DB --env "$target" --remote

echo "== 3/4 D1 の参照の確かめ"
fk_json="$(pnpm exec wrangler d1 execute DB --env "$target" --remote --json --command "PRAGMA foreign_key_check")"
# 結果の JSON から、テーブルの名前と行の番号だけを取り出す（行の中身は出さない）
if ! violations="$(printf '%s' "$fk_json" | node -e '
  let s = "";
  process.stdin.on("data", (d) => (s += d)).on("end", () => {
    const rows = JSON.parse(s).flatMap((r) => r.results ?? []);
    for (const r of rows) console.log(`${String(r.table)} の行 ${Number(r.rowid)}`);
  });
')"; then
  echo "参照の確かめの結果を読めなかったので、Worker をデプロイせずに止まる" >&2
  exit 1
fi
if [ -n "$violations" ]; then
  echo "D1 に参照の壊れがあるので、Worker をデプロイせずに止まる（specs/002-data-migration/research.md S-01）:" >&2
  printf '%s\n' "$violations" >&2
  exit 1
fi

echo "== 4/4 Worker のデプロイ"
pnpm exec wrangler deploy --env "$target" --tag "$sha" --message "${sha} (${branch})"

echo "== 完了: ${target} = ${sha}（${branch}）"
