// 訳語の差し込み（app/i18n/fill.ts。specs/005-plans の data-model.md の 5）。
// 辞書は文字列だけのまま、差し込み口（{n}・{name}）を持つ訳語を、呼ぶ側が値で埋める。
import { describe, expect, it } from "vitest";

import { fillMessage } from "../app/i18n/fill";
import { en, ja } from "../app/i18n";

describe("fillMessage", () => {
  it("{n}・{name} を値で置き換える", () => {
    expect(fillMessage("{n} 番目", { n: 3 })).toBe("3 番目");
    expect(fillMessage("{name}を {n} 番目に動かしました", { name: "架空酒場 いろは", n: 2 })).toBe("架空酒場 いろはを 2 番目に動かしました");
    expect(fillMessage("Moved {name} to position {n}", { name: "Synthetic", n: 1 })).toBe("Moved Synthetic to position 1");
  });

  it("同じ差し込み口が 2 回あれば、両方を置き換える", () => {
    expect(fillMessage("{n} と {n}", { n: 4 })).toBe("4 と 4");
  });

  it("値の無い差し込み口は、そのまま残す", () => {
    expect(fillMessage("{name}を {n} 番目", { n: 2 })).toBe("{name}を 2 番目");
    expect(fillMessage("{n} 番目", {})).toBe("{n} 番目");
  });

  it("差し込み口の無い文字は、そのまま", () => {
    expect(fillMessage("上へ", { n: 1 })).toBe("上へ");
    expect(fillMessage("", { n: 1 })).toBe("");
  });

  it("値の中の { は置き換えない（値の中の差し込み口を、さらに埋めない）", () => {
    expect(fillMessage("{name}を {n} 番目", { name: "{n}", n: 5 })).toBe("{n}を 5 番目");
    expect(fillMessage("{name}", { name: "$& {n} $1" })).toBe("$& {n} $1");
  });

  it("値は文字列と数のどちらでもよい", () => {
    expect(fillMessage("{n}", { n: "7" })).toBe("7");
    expect(fillMessage("{n}", { n: 0 })).toBe("0");
  });

  it("辞書の型は文字列だけのまま（関数にしない）", () => {
    expect(typeof ja.flash.messages.oauth_login_success).toBe("string");
    expect(typeof en.flash.messages.oauth_login_success).toBe("string");
  });
});
