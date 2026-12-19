// 同じ中身で「CI」が通ったかを探す（「Deploy staging」の最初のジョブ。2026-12-19 Nao の選択「自動で飛ばす」）。
//
//   node scripts/find-passed-ci.ts   # GitHub Actions の中で。GITHUB_REPOSITORY・GITHUB_SHA・GITHUB_TOKEN を読む
//
// - デプロイするコミット（GITHUB_SHA）とファイルの木（tree）が同じコミットで、ワークフロー「CI」（ci.yml）の実行が成功していれば、
//   GITHUB_OUTPUT に passed=true と、その実行の番号を書く。無ければ passed=false（「Deploy staging」は今までどおり CI を流す）。
// - 木で比べるのは、PR の最後のコミットで CI を流してからマージすると、マージのコミットは番号が違っても中身（木）が同じになるため。
//   CI の後に記録だけのコミットを足すと木が変わるので、飛ばさない（安全な側）。
// - 見るのは、成功した CI の実行の新しい順の 30 件まで。API が失敗したときも passed=false にする（CI を流す側に倒す）。
// - 読むだけ（actions: read と contents: read）。値は GitHub のものだけで、ログに出すのは実行の番号とコミットの番号だけ。
import { appendFileSync } from "node:fs";

export type CiRun = { id: number; headSha: string };

export type CiApi = {
  /** 成功した「CI」の実行（新しい順） */
  successfulCiRuns(): Promise<CiRun[]>;
  /** コミットのファイルの木の番号 */
  commitTree(sha: string): Promise<string>;
};

export type FindResult = { found: true; runId: number; headSha: string } | { found: false; reason: "no_match" | "api_error" };

/** デプロイするコミットと木が同じコミットで成功した CI の実行を、新しい順に探す。見つけたらそこで止める */
export async function findPassedCiRun(targetSha: string, api: CiApi): Promise<FindResult> {
  try {
    const targetTree = await api.commitTree(targetSha);
    const runs = await api.successfulCiRuns();
    const trees = new Map<string, string>([[targetSha, targetTree]]);
    for (const run of runs) {
      let tree = trees.get(run.headSha);
      if (tree === undefined) {
        tree = await api.commitTree(run.headSha);
        trees.set(run.headSha, tree);
      }
      if (tree === targetTree) return { found: true, runId: run.id, headSha: run.headSha };
    }
    return { found: false, reason: "no_match" };
  } catch {
    return { found: false, reason: "api_error" };
  }
}

const SHA = /^[0-9a-f]{40}$/;

/** GitHub の REST API（GITHUB_TOKEN で読むだけ） */
function githubApi(repository: string, token: string): CiApi {
  const get = async (path: string): Promise<unknown> => {
    const response = await fetch(`https://api.github.com/repos/${repository}${path}`, {
      headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${token}`, "X-GitHub-Api-Version": "2022-11-28" },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  };
  return {
    async successfulCiRuns() {
      const body = (await get("/actions/workflows/ci.yml/runs?status=success&per_page=30")) as {
        workflow_runs?: { id?: unknown; head_sha?: unknown }[];
      };
      return (body.workflow_runs ?? []).flatMap((run) =>
        typeof run.id === "number" && typeof run.head_sha === "string" && SHA.test(run.head_sha) ? [{ id: run.id, headSha: run.head_sha }] : [],
      );
    },
    async commitTree(sha) {
      if (!SHA.test(sha)) throw new Error("bad sha");
      const body = (await get(`/git/commits/${sha}`)) as { tree?: { sha?: unknown } };
      const tree = body.tree?.sha;
      if (typeof tree !== "string" || !SHA.test(tree)) throw new Error("no tree");
      return tree;
    },
  };
}

async function main(): Promise<void> {
  const { GITHUB_REPOSITORY: repository, GITHUB_SHA: sha, GITHUB_TOKEN: token, GITHUB_OUTPUT: output } = process.env;
  if (!repository || !sha || !token || !output) {
    console.error("GITHUB_REPOSITORY・GITHUB_SHA・GITHUB_TOKEN・GITHUB_OUTPUT が要る（GitHub Actions の中で流す）");
    process.exit(2);
  }
  const result = await findPassedCiRun(sha, githubApi(repository, token));
  if (result.found) {
    console.log(`同じ中身で CI が通っている（実行 ${result.runId}、コミット ${result.headSha.slice(0, 12)}）。CI を飛ばす`);
    appendFileSync(output, `passed=true\nrun_id=${result.runId}\nhead_sha=${result.headSha}\n`);
  } else {
    const why = result.reason === "api_error" ? "CI の記録を読めなかった" : "同じ中身で通った CI が無い";
    console.log(`${why}。CI を流す`);
    appendFileSync(output, "passed=false\n");
  }
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
