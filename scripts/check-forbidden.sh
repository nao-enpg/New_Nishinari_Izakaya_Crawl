#!/usr/bin/env bash
# 本格的な lint（ESLint）を入れるまでの暫定の検査（憲法 II）。D1 では原子性が無く、テーブルの作り直しで子の行が消えうるため、次を禁止する。
#  - prisma.$transaction（対話型は例外、配列形式は原子性なしで1文ずつ実行される）
#  - スキーマの onDelete:・onUpdate: の NoAction 以外（Cascade・SetNull・Restrict・SetDefault）
#  - migrations/*.sql の ON DELETE / ON UPDATE の CASCADE・SET NULL
# テストは scripts/test/check-forbidden.test.ts。マイグレーションの参照の動作は scripts/check-migrations.ts（項目 5）でも確かめる。
set -euo pipefail
status=0

# 無いディレクトリを grep に渡すと、見つかっても終了コードが 2 になり、検査が素通りする。あるものだけを渡す
code_dirs=()
for d in app workers scripts test; do
  [ -d "$d" ] && code_dirs+=("$d")
done

if [ ${#code_dirs[@]} -gt 0 ] &&
  grep -rn --include='*.ts' --include='*.tsx' --include='*.mjs' -E '\$transaction\s*[<(]' "${code_dirs[@]}" | grep -v '^app/generated/'; then
  echo "::error::\$transaction は使わない。原子性が必要なら env.DB.batch() か1本の SQL で書く（CLAUDE.md）"
  status=1
fi

if [ -f prisma/schema.prisma ] &&
  grep -n -o -E 'on(Delete|Update):\s*[A-Za-z]+' prisma/schema.prisma | grep -v -E ':\s*NoAction$'; then
  echo "::error::スキーマの関係は onDelete: NoAction, onUpdate: NoAction にする。連鎖削除などは使わない（CLAUDE.md、憲法 II）"
  status=1
fi

shopt -s nullglob
sql_files=(migrations/*.sql)
if [ ${#sql_files[@]} -gt 0 ] && grep -n -i -E 'ON\s+(DELETE|UPDATE)\s+(CASCADE|SET\s+NULL)' "${sql_files[@]}"; then
  echo "::error::マイグレーションに ON DELETE CASCADE・SET NULL などがある。参照は ON DELETE NO ACTION ON UPDATE NO ACTION にする（CLAUDE.md、憲法 II）"
  status=1
fi

[ $status -eq 0 ] && echo "forbidden patterns OK"
exit $status
