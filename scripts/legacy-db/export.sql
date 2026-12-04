-- 旧 DB から、移行に使う列だけを CSV に書き出す（工程計画 P2-1）。読み取り専用。
--
-- - 出力には**メールアドレスなどの個人データが入る**。リポジトリにも Actions のログにも残さないこと。
-- - export.ts（Node）が実行する。psql のコマンドは `\o <ファイル名>` だけを使い、ファイル名は出力先のディレクトリの直下（export.ts が確かめる）。
--   読み取り専用の形（BEGIN … READ ONLY・SET LOCAL・COPY … TO STDOUT・ROLLBACK）以外の文を足すと、export.ts が実行の前に止める。
-- - Google 由来の列（formatted_address・lat・lng・photo_reference・image・opening_hours）と、
--   パスワードの列（crypted_password・salt）は書き出さない（差分台帳 D-X05）。
-- - 日時は UTC（Rails の既定）として、ISO 8601 の文字列にする。NULL は \N、空文字は空のセル。
-- - 全テーブルを1つのトランザクション（REPEATABLE READ）で読むので、テーブルの間で食い違わない。

BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '60s';
SET LOCAL lock_timeout = '5s';

\o izakayas.csv
COPY (
  SELECT id, name, description, url,
         to_char(created_at, 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at,
         to_char(updated_at, 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS updated_at
  FROM izakayas ORDER BY id
) TO STDOUT WITH (FORMAT csv, HEADER, NULL '\N');

\o tags.csv
COPY (
  SELECT id, name,
         to_char(created_at, 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at,
         to_char(updated_at, 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS updated_at
  FROM tags ORDER BY id
) TO STDOUT WITH (FORMAT csv, HEADER, NULL '\N');

\o izakaya_tags.csv
COPY (
  SELECT id, izakaya_id, tag_id,
         to_char(created_at, 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at,
         to_char(updated_at, 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS updated_at
  FROM izakaya_tags ORDER BY id
) TO STDOUT WITH (FORMAT csv, HEADER, NULL '\N');

\o users.csv
COPY (
  SELECT id, name, email,
         to_char(created_at, 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at,
         to_char(updated_at, 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS updated_at
  FROM users ORDER BY id
) TO STDOUT WITH (FORMAT csv, HEADER, NULL '\N');

\o authentications.csv
COPY (
  SELECT id, user_id, provider, uid,
         to_char(created_at, 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at,
         to_char(updated_at, 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS updated_at
  FROM authentications ORDER BY id
) TO STDOUT WITH (FORMAT csv, HEADER, NULL '\N');

\o plans.csv
COPY (
  SELECT id, user_id, name, public, description,
         to_char(created_at, 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at,
         to_char(updated_at, 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS updated_at
  FROM plans ORDER BY id
) TO STDOUT WITH (FORMAT csv, HEADER, NULL '\N');

\o izakaya_plans.csv
COPY (
  SELECT id, plan_id, izakaya_id, row_order,
         to_char(created_at, 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at,
         to_char(updated_at, 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS updated_at
  FROM izakaya_plans ORDER BY id
) TO STDOUT WITH (FORMAT csv, HEADER, NULL '\N');

\o favorites.csv
COPY (
  SELECT id, user_id, izakaya_id,
         to_char(created_at, 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at,
         to_char(updated_at, 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS updated_at
  FROM favorites ORDER BY id
) TO STDOUT WITH (FORMAT csv, HEADER, NULL '\N');

-- シーケンスの値。削除された最後の行の分だけ最大の番号より進んでいることがある。新しい番号はこの続きから振る
\o sequences.csv
COPY (
  SELECT t.table_name, s.last_value
  FROM (VALUES ('izakayas'), ('tags'), ('izakaya_tags'), ('users'), ('authentications'),
               ('plans'), ('izakaya_plans'), ('favorites')) AS t(table_name)
  LEFT JOIN pg_sequences AS s
    ON format('%I.%I', s.schemaname, s.sequencename) = pg_get_serial_sequence(t.table_name, 'id')
  ORDER BY t.table_name
) TO STDOUT WITH (FORMAT csv, HEADER, NULL '\N');

\o
ROLLBACK;
