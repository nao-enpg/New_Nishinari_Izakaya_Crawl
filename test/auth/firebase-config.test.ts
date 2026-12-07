// Firebase の設定を読む関数（app/lib/auth/firebase-config.server.ts。specs/003-auth-mypage の data-model.md の 8、research.md S-03）。
// 3つ（FIREBASE_PROJECT_ID・FIREBASE_AUTH_DOMAIN・FIREBASE_API_KEY）がそろったときだけ設定を返す。合成の値だけを使う。
import { describe, expect, it } from "vitest";

import { readFirebaseConfig, toBrowserFirebaseConfig } from "../../app/lib/auth/firebase-config.server";

const FULL = {
  FIREBASE_PROJECT_ID: "synthetic-project",
  FIREBASE_AUTH_DOMAIN: "synthetic-project.invalid",
  FIREBASE_API_KEY: "synthetic-api-key",
};

describe("readFirebaseConfig", () => {
  it("3つがそろっていれば設定を返す", () => {
    expect(readFirebaseConfig(FULL)).toEqual({
      projectId: "synthetic-project",
      authDomain: "synthetic-project.invalid",
      apiKey: "synthetic-api-key",
    });
  });

  it.each(["FIREBASE_PROJECT_ID", "FIREBASE_AUTH_DOMAIN", "FIREBASE_API_KEY"] as const)("%s が無ければ null", (name) => {
    const env: Record<string, string | undefined> = { ...FULL };
    delete env[name];
    expect(readFirebaseConfig(env)).toBeNull();
    env[name] = undefined;
    expect(readFirebaseConfig(env)).toBeNull();
  });

  it.each(["FIREBASE_PROJECT_ID", "FIREBASE_AUTH_DOMAIN", "FIREBASE_API_KEY"] as const)(
    "%s が空の文字列・空白だけなら null",
    (name) => {
      expect(readFirebaseConfig({ ...FULL, [name]: "" })).toBeNull();
      expect(readFirebaseConfig({ ...FULL, [name]: "  " })).toBeNull();
    },
  );

  it("何も無ければ null", () => {
    expect(readFirebaseConfig({})).toBeNull();
  });
});

describe("toBrowserFirebaseConfig", () => {
  it("ブラウザに渡すのは、プロジェクトの ID と API キーだけ（authDomain を含めない）", () => {
    const config = readFirebaseConfig(FULL);
    expect(config).not.toBeNull();
    const browser = toBrowserFirebaseConfig(config!);
    expect(browser).toEqual({ projectId: "synthetic-project", apiKey: "synthetic-api-key" });
    expect(Object.keys(browser).sort()).toEqual(["apiKey", "projectId"]);
    expect(JSON.stringify(browser)).not.toContain("invalid");
  });
});
