// Firebase の設定を読む関数（specs/003-auth-mypage の data-model.md の 8、research.md S-03）。
// `FIREBASE_PROJECT_ID`・`FIREBASE_AUTH_DOMAIN`（wrangler.jsonc の vars）と `FIREBASE_API_KEY`（Workers の secret。FirebaseSecretEnv）の
// 3つがそろったときだけ設定を返す。ひとつでも欠けたら（空の文字列・空白だけも）`null`（ログインの口と中継は 404 になる）。
// 生成された Env では型が文字列の決まった値になるので、ここでは `string | undefined` にそろえた形で受ける（Env をそのまま渡せる）。

/** 設定を読む元の環境変数（Env と FirebaseSecretEnv の一部） */
export interface FirebaseEnv {
  FIREBASE_PROJECT_ID?: string;
  FIREBASE_AUTH_DOMAIN?: string;
  FIREBASE_API_KEY?: string;
}

/** サーバーが持つ Firebase の設定 */
export interface FirebaseServerConfig {
  projectId: string;
  /** 中継先（`<プロジェクト>.firebaseapp.com`）。サーバーだけが使う。ブラウザには渡さない */
  authDomain: string;
  apiKey: string;
}

/** ブラウザに渡す Firebase の設定（プロジェクトの ID と API キー）。authDomain はブラウザが自サイトのホストを使うので含めない */
export interface FirebaseBrowserConfig {
  projectId: string;
  apiKey: string;
}

function present(value: string | undefined): value is string {
  return typeof value === "string" && value.trim() !== "";
}

/** 3つがそろっていれば設定、ひとつでも欠けていれば `null` */
export function readFirebaseConfig(env: FirebaseEnv): FirebaseServerConfig | null {
  const { FIREBASE_PROJECT_ID: projectId, FIREBASE_AUTH_DOMAIN: authDomain, FIREBASE_API_KEY: apiKey } = env;
  if (!present(projectId) || !present(authDomain) || !present(apiKey)) return null;
  return { projectId, authDomain, apiKey };
}

/** ブラウザに渡す値（プロジェクトの ID と API キーだけ） */
export function toBrowserFirebaseConfig(config: FirebaseServerConfig): FirebaseBrowserConfig {
  return { projectId: config.projectId, apiKey: config.apiKey };
}
