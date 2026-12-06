// ID トークンの確かめ（app/lib/auth/verify-id-token.server.ts。specs/003-auth-mypage の contracts/session.md の「ID トークンの確かめ」、
// research.md R-06・R-23、SC-002）。鍵の組はテストの中で作り、その鍵で署名した合成のトークンを使う。値はすべて合成。
import { CompactSign, SignJWT, generateKeyPair, type JWTPayload } from "jose";
import { beforeAll, describe, expect, it } from "vitest";

import { KeysUnavailableError, type KeyStore } from "../../app/lib/auth/firebase-keys.server";
import { IdTokenError, verifyIdToken, type IdTokenErrorCode } from "../../app/lib/auth/verify-id-token.server";

const PROJECT = "synthetic-project";
const NOW = new Date("2026-12-06T03:00:00.000Z");
const nowSec = NOW.getTime() / 1000;
const GOOGLE_SUB = "123456789012345678901";
const NAME = "合成 太郎";
const MAX_AUTH_AGE = 300;

type KeyPair = Awaited<ReturnType<typeof generateKeyPair>>;
let pair: KeyPair;
let otherPair: KeyPair;
let store: KeyStore;

beforeAll(async () => {
  pair = await generateKeyPair("RS256");
  otherPair = await generateKeyPair("RS256");
  store = { get: async (kid) => (kid === "kid-1" ? pair.publicKey : null) };
});

function claims(overrides: Record<string, unknown> = {}): JWTPayload {
  return {
    iss: `https://securetoken.google.com/${PROJECT}`,
    aud: PROJECT,
    sub: "synthetic-firebase-uid",
    iat: nowSec - 10,
    exp: nowSec + 3600,
    auth_time: nowSec - 10,
    name: NAME,
    email: "synthetic@example.com",
    email_verified: true,
    firebase: {
      sign_in_provider: "google.com",
      identities: { "google.com": [GOOGLE_SUB], email: ["synthetic@example.com"] },
    },
    ...overrides,
  };
}

async function sign(payload: JWTPayload, options: { kid?: string; key?: CryptoKey } = {}): Promise<string> {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "RS256", kid: options.kid ?? "kid-1", typ: "JWT" })
    .sign(options.key ?? pair.privateKey);
}

function b64url(value: string): string {
  return btoa(String.fromCharCode(...new TextEncoder().encode(value)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function verify(token: string, options: { keys?: KeyStore; maxAuthAgeSeconds?: number; now?: Date } = {}) {
  return verifyIdToken(token, {
    projectId: PROJECT,
    keys: options.keys ?? store,
    now: options.now ?? NOW,
    maxAuthAgeSeconds: options.maxAuthAgeSeconds ?? MAX_AUTH_AGE,
  });
}

async function expectCode(promise: Promise<unknown>, code: IdTokenErrorCode) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(IdTokenError);
  expect((error as IdTokenError).code).toBe(code);
}

describe("正しいトークン", () => {
  it("通り、{ googleSub, name, authTime } だけを返す（email を返さない）", async () => {
    const result = await verify(await sign(claims()));
    expect(result).toEqual({ googleSub: GOOGLE_SUB, name: NAME, authTime: nowSec - 10 });
    expect(Object.keys(result).sort()).toEqual(["authTime", "googleSub", "name"]);
    expect(JSON.stringify(result)).not.toContain("synthetic@example.com");
  });

  it("名前の前後の空白を除く。空白だけ・空・無い・文字列でないときは null", async () => {
    expect((await verify(await sign(claims({ name: `  ${NAME}　` })))).name).toBe(NAME);
    expect((await verify(await sign(claims({ name: " \t　 " })))).name).toBeNull();
    expect((await verify(await sign(claims({ name: "" })))).name).toBeNull();
    expect((await verify(await sign(claims({ name: undefined })))).name).toBeNull();
    expect((await verify(await sign(claims({ name: 123 })))).name).toBeNull();
  });

  it("email が無くても通る（読まない）", async () => {
    const result = await verify(await sign(claims({ email: undefined, email_verified: undefined })));
    expect(result.googleSub).toBe(GOOGLE_SUB);
  });

  it("sub は 128 文字まで、googleSub は 64 桁まで", async () => {
    await expect(verify(await sign(claims({ sub: "a".repeat(128) })))).resolves.toBeDefined();
    const sub64 = "1".repeat(64);
    const result = await verify(
      await sign(claims({ firebase: { sign_in_provider: "google.com", identities: { "google.com": [sub64] } } })),
    );
    expect(result.googleSub).toBe(sub64);
  });
});

describe("形・alg・kid・署名", () => {
  it.each([
    ["空", ""],
    ["部分が1つ", "abc"],
    ["部分が2つ", "a.b"],
    ["部分が4つ", "a.b.c.d"],
    ["ヘッダーが base64url でない", "!!!.!!!.!!!"],
    ["ヘッダーが JSON でない", `${b64url("not json")}.${b64url("{}")}.sig`],
    ["ヘッダーが JSON のオブジェクトでない", `${b64url("[]")}.${b64url("{}")}.sig`],
  ])("%s は malformed", async (_name, token) => {
    await expectCode(verify(token), "malformed");
  });

  it("文字列でない入力は malformed", async () => {
    await expectCode(verify(undefined as unknown as string), "malformed");
    await expectCode(verify(null as unknown as string), "malformed");
    await expectCode(verify(123 as unknown as string), "malformed");
  });

  it("署名された本文が JSON でなければ malformed", async () => {
    const token = await new CompactSign(new TextEncoder().encode("not json"))
      .setProtectedHeader({ alg: "RS256", kid: "kid-1" })
      .sign(pair.privateKey);
    await expectCode(verify(token), "malformed");
  });

  it("alg が none なら unsupported_alg", async () => {
    const token = `${b64url(JSON.stringify({ alg: "none", kid: "kid-1" }))}.${b64url(JSON.stringify(claims()))}.`;
    await expectCode(verify(token), "unsupported_alg");
  });

  it("alg が HS256（公開鍵の文字を秘密に見立てたもの）なら unsupported_alg", async () => {
    const token = await new SignJWT(claims())
      .setProtectedHeader({ alg: "HS256", kid: "kid-1" })
      .sign(new TextEncoder().encode("synthetic-shared-secret-synthetic-shared-secret"));
    await expectCode(verify(token), "unsupported_alg");
  });

  it("alg が RS256 以外の非対称（PS256）なら unsupported_alg", async () => {
    const ps = await generateKeyPair("PS256");
    const token = await new SignJWT(claims()).setProtectedHeader({ alg: "PS256", kid: "kid-1" }).sign(ps.privateKey);
    await expectCode(verify(token), "unsupported_alg");
  });

  it("alg が無ければ unsupported_alg", async () => {
    const token = `${b64url(JSON.stringify({ kid: "kid-1" }))}.${b64url(JSON.stringify(claims()))}.c2ln`;
    await expectCode(verify(token), "unsupported_alg");
  });

  it("知らない kid は unknown_kid", async () => {
    await expectCode(verify(await sign(claims(), { kid: "kid-unknown" })), "unknown_kid");
  });

  it("kid が無い・文字列でない・空なら unknown_kid", async () => {
    const payload = b64url(JSON.stringify(claims()));
    for (const header of [{ alg: "RS256" }, { alg: "RS256", kid: 1 }, { alg: "RS256", kid: "" }]) {
      await expectCode(verify(`${b64url(JSON.stringify(header))}.${payload}.c2ln`), "unknown_kid");
    }
  });

  it("同じ kid で別の鍵が署名したものは bad_signature", async () => {
    await expectCode(verify(await sign(claims(), { key: otherPair.privateKey })), "bad_signature");
  });

  it("本文を書き換えたものは bad_signature", async () => {
    const [header, , signature] = (await sign(claims())).split(".");
    const forged = `${header}.${b64url(JSON.stringify(claims({ sub: "synthetic-other-uid" })))}.${signature}`;
    await expectCode(verify(forged), "bad_signature");
  });
});

describe("exp（60 秒のずれを許す）", () => {
  it("今 − 59 秒に切れたものは通り、今 − 60 秒に切れたものは expired", async () => {
    await expect(verify(await sign(claims({ exp: nowSec - 59 })))).resolves.toBeDefined();
    await expectCode(verify(await sign(claims({ exp: nowSec - 60 }))), "expired");
    await expectCode(verify(await sign(claims({ exp: nowSec - 3600 }))), "expired");
  });

  it("exp が無い・数値でないものは claim_invalid", async () => {
    await expectCode(verify(await sign(claims({ exp: undefined }))), "claim_invalid");
    await expectCode(verify(await sign(claims({ exp: "soon" }))), "claim_invalid");
  });
});

describe("iat・auth_time（未来の値）", () => {
  it("iat は今 + 60 秒まで通り、61 秒先は claim_invalid", async () => {
    await expect(verify(await sign(claims({ iat: nowSec + 60 })))).resolves.toBeDefined();
    await expectCode(verify(await sign(claims({ iat: nowSec + 61 }))), "claim_invalid");
  });

  it("auth_time は今 + 60 秒まで通り、61 秒先は claim_invalid", async () => {
    await expect(verify(await sign(claims({ auth_time: nowSec + 60 })))).resolves.toBeDefined();
    await expectCode(verify(await sign(claims({ auth_time: nowSec + 61 }))), "claim_invalid");
  });

  it("iat・auth_time が無い・数値でないものは claim_invalid", async () => {
    for (const name of ["iat", "auth_time"]) {
      await expectCode(verify(await sign(claims({ [name]: undefined }))), "claim_invalid");
      await expectCode(verify(await sign(claims({ [name]: String(nowSec - 10) }))), "claim_invalid");
      await expectCode(verify(await sign(claims({ [name]: null }))), "claim_invalid");
    }
  });
});

describe("aud・iss", () => {
  it("aud が別のプロジェクトなら claim_invalid", async () => {
    await expectCode(verify(await sign(claims({ aud: "synthetic-other-project" }))), "claim_invalid");
  });

  it("aud が無ければ claim_invalid", async () => {
    await expectCode(verify(await sign(claims({ aud: undefined }))), "claim_invalid");
  });

  it("aud が配列なら、プロジェクトの ID を含んでいても claim_invalid", async () => {
    await expectCode(verify(await sign(claims({ aud: [PROJECT] }))), "claim_invalid");
    await expectCode(verify(await sign(claims({ aud: [PROJECT, "synthetic-other-project"] }))), "claim_invalid");
    await expectCode(verify(await sign(claims({ aud: ["synthetic-other-project", PROJECT] }))), "claim_invalid");
  });

  it("iss が別のプロジェクト・別の形・無いものは claim_invalid", async () => {
    await expectCode(
      verify(await sign(claims({ iss: "https://securetoken.google.com/synthetic-other-project" }))),
      "claim_invalid",
    );
    await expectCode(verify(await sign(claims({ iss: PROJECT }))), "claim_invalid");
    await expectCode(verify(await sign(claims({ iss: `https://securetoken.google.com/${PROJECT}/` }))), "claim_invalid");
    await expectCode(verify(await sign(claims({ iss: undefined }))), "claim_invalid");
  });
});

describe("sub", () => {
  it("空・無い・129 文字・文字列でないものは claim_invalid", async () => {
    await expectCode(verify(await sign(claims({ sub: "" }))), "claim_invalid");
    await expectCode(verify(await sign(claims({ sub: undefined }))), "claim_invalid");
    await expectCode(verify(await sign(claims({ sub: "a".repeat(129) }))), "claim_invalid");
    await expectCode(verify(await sign(claims({ sub: 12345 }))), "claim_invalid");
  });
});

describe("maxAuthAgeSeconds（ログインから 300 秒以内）", () => {
  it("auth_time が今 − 299 秒なら通り、今 − 300 秒以前は stale_login", async () => {
    await expect(verify(await sign(claims({ auth_time: nowSec - 299 })))).resolves.toBeDefined();
    await expectCode(verify(await sign(claims({ auth_time: nowSec - 300 }))), "stale_login");
    await expectCode(verify(await sign(claims({ auth_time: nowSec - 301 }))), "stale_login");
    await expectCode(verify(await sign(claims({ auth_time: nowSec - 86_400 }))), "stale_login");
  });

  it("上限は引数で決まる（古い auth_time も、上限が大きければ通る）", async () => {
    const token = await sign(claims({ auth_time: nowSec - 3600 }));
    await expectCode(verify(token, { maxAuthAgeSeconds: 300 }), "stale_login");
    await expect(verify(token, { maxAuthAgeSeconds: 7200 })).resolves.toBeDefined();
  });
});

describe("firebase.sign_in_provider・identities", () => {
  it("firebase が無い・sign_in_provider が google.com でないものは not_google", async () => {
    await expectCode(verify(await sign(claims({ firebase: undefined }))), "not_google");
    await expectCode(verify(await sign(claims({ firebase: "google.com" }))), "not_google");
    await expectCode(verify(await sign(claims({ firebase: null }))), "not_google");
    for (const provider of ["anonymous", "password", "github.com", "custom", undefined, 1]) {
      await expectCode(
        verify(await sign(claims({ firebase: { sign_in_provider: provider, identities: { "google.com": [GOOGLE_SUB] } } }))),
        "not_google",
      );
    }
  });

  it.each([
    ["identities が無い", undefined],
    ["identities が空", {}],
    ["google.com が空の配列", { "google.com": [] }],
    ["google.com が配列でない", { "google.com": GOOGLE_SUB }],
    ["先頭が数字でない", { "google.com": ["abc"] }],
    ["先頭が数値", { "google.com": [123456] }],
    ["先頭が空", { "google.com": [""] }],
    ["先頭が 65 桁", { "google.com": ["1".repeat(65)] }],
    ["先頭の後ろに改行", { "google.com": ["123\n"] }],
    ["先頭の前に空白", { "google.com": [" 123"] }],
    ["先頭が合成の Google 以外の形", { "google.com": ["synthetic-user-0001"] }],
  ])("%s なら not_google", async (_name, identities) => {
    await expectCode(
      verify(await sign(claims({ firebase: { sign_in_provider: "google.com", identities } }))),
      "not_google",
    );
  });
});

describe("公開鍵の置き場の失敗", () => {
  it("置き場が keys_unavailable を投げたら keys_unavailable", async () => {
    const failing: KeyStore = {
      get: async () => {
        throw new KeysUnavailableError();
      },
    };
    await expectCode(verify(await sign(claims()), { keys: failing }), "keys_unavailable");
  });

  it("置き場が別のエラーを投げても keys_unavailable（元のエラーを持ち回らない）", async () => {
    const failing: KeyStore = {
      get: async () => {
        throw new Error("synthetic-internal-detail");
      },
    };
    const token = await sign(claims());
    const error = await verify(token, { keys: failing }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(IdTokenError);
    expect((error as IdTokenError).code).toBe("keys_unavailable");
    expect(String(error)).not.toContain("synthetic-internal-detail");
  });

  it("形がおかしいトークンでは、置き場を呼ばない", async () => {
    let called = 0;
    const counting: KeyStore = {
      get: async () => {
        called += 1;
        return pair.publicKey;
      },
    };
    await expectCode(verify("a.b", { keys: counting }), "malformed");
    expect(called).toBe(0);
  });
});

describe("エラーの中身", () => {
  async function failures(): Promise<{ error: IdTokenError; secrets: string[] }[]> {
    const secretSub = "synthetic-secret-sub";
    const secretName = "合成の秘密の名前";
    const secretGoogleSub = "987654321098765432109";
    const variants: Record<string, unknown>[] = [
      { exp: nowSec - 3600 },
      { aud: "synthetic-other-project" },
      { aud: [PROJECT, secretSub] },
      { iat: nowSec + 600 },
      { sub: "" },
      { auth_time: nowSec - 3600 },
      { firebase: { sign_in_provider: "anonymous", identities: { "google.com": [secretGoogleSub] } } },
    ];
    const results: { error: IdTokenError; secrets: string[] }[] = [];
    for (const variant of variants) {
      const token = await sign(claims({ name: secretName, email: "secret@example.com", ...variant, uid: secretSub }));
      const error = await verify(token).catch((e: unknown) => e);
      results.push({ error: error as IdTokenError, secrets: [token, secretSub, secretName, secretGoogleSub, "secret@example.com", GOOGLE_SUB, NAME] });
    }
    // 署名の失敗
    const forged = await sign(claims({ name: secretName }), { key: otherPair.privateKey });
    results.push({
      error: (await verify(forged).catch((e: unknown) => e)) as IdTokenError,
      secrets: [forged, secretName, GOOGLE_SUB],
    });
    return results;
  }

  it("理由のコードだけを持つ。トークン・名前・googleSub を、message・cause・列挙できる項目・stack のどれにも持たない", async () => {
    for (const { error, secrets } of await failures()) {
      expect(error).toBeInstanceOf(IdTokenError);
      expect(error.name).toBe("IdTokenError");
      expect(error.cause).toBeUndefined();
      expect(error.message).toBe(error.code);
      expect(Object.keys(error).sort()).toEqual(["code", "name"]);
      const text = [
        JSON.stringify(error),
        String(error),
        error.message,
        ...Object.getOwnPropertyNames(error).map((name) => String((error as unknown as Record<string, unknown>)[name])),
      ].join("\n");
      for (const secret of secrets) expect(text).not.toContain(secret);
    }
  });
});
