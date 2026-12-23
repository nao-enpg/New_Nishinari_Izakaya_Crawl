// 欄の誤りの理由のキーと、最初の誤りの欄（app/lib/field-errors.ts。specs/007-error-notices の data-model.md の 3、research.md R-06〜R-08、tasks.md T006）。
// 店の追加（旅程表を選んでいない）の欄の下の文は flash.messages.izakaya_plans_plan_required の1つで、field_errors には置かない（tasks.md T024）。
import { describe, expect, it } from "vitest";

import { messages } from "../app/i18n";
import { fieldErrorKey, firstInvalidField } from "../app/lib/field-errors";

describe("fieldErrorKey（data-model.md の 3 のすべての組）", () => {
  it.each([
    ["profile", "blank", "name_blank"],
    ["profile", "too_long", "name_too_long"],
    ["plan", "blank", "plan_name_blank"],
    ["plan", "name_too_long", "plan_name_too_long"],
    ["plan", "description_too_long", "plan_description_too_long"],
    ["contact", "email_blank", "contact_email_blank"],
    ["contact", "message_blank", "contact_message_blank"],
    // クチコミの本文（F23。specs/023-izakaya-reviews の research.md の「文言の案」。理由は validateReviewForm の blank・too_long）
    ["review", "blank", "review_body_blank"],
    ["review", "too_long", "review_body_too_long"],
  ] as const)("%s × %s → field_errors.%s", (form, reason, key) => {
    expect(fieldErrorKey(form, reason as never)).toBe(key);
  });

  it("返すキーは、日英の辞書の field_errors にある", () => {
    for (const key of [
      fieldErrorKey("profile", "blank"),
      fieldErrorKey("profile", "too_long"),
      fieldErrorKey("plan", "blank"),
      fieldErrorKey("plan", "name_too_long"),
      fieldErrorKey("plan", "description_too_long"),
      fieldErrorKey("contact", "email_blank"),
      fieldErrorKey("contact", "message_blank"),
      fieldErrorKey("review", "blank"),
      fieldErrorKey("review", "too_long"),
    ]) {
      expect(messages.ja.field_errors[key], key).toBeTypeOf("string");
      expect(messages.en.field_errors[key], key).toBeTypeOf("string");
    }
  });

  it("field_errors のキーは、上の9つだけ（店の追加の理由は field_errors に置かない）", () => {
    expect(Object.keys(messages.ja.field_errors).sort()).toEqual(
      [
        "contact_email_blank",
        "contact_message_blank",
        "name_blank",
        "name_too_long",
        "plan_description_too_long",
        "plan_name_blank",
        "plan_name_too_long",
        "review_body_blank",
        "review_body_too_long",
      ].sort(),
    );
  });
});

describe("firstInvalidField（欄の順は画面の上から）", () => {
  it("名前: 誤りがあれば name", () => {
    expect(firstInvalidField("profile", ["blank"])).toBe("name");
    expect(firstInvalidField("profile", ["too_long"])).toBe("name");
  });

  it("旅程表: name → description の順", () => {
    expect(firstInvalidField("plan", ["blank"])).toBe("name");
    expect(firstInvalidField("plan", ["name_too_long"])).toBe("name");
    expect(firstInvalidField("plan", ["description_too_long"])).toBe("description");
    // 理由の並びによらず、画面の上の欄
    expect(firstInvalidField("plan", ["description_too_long", "blank"])).toBe("name");
    expect(firstInvalidField("plan", ["description_too_long", "name_too_long"])).toBe("name");
  });

  it("問い合わせ: email → message の順", () => {
    expect(firstInvalidField("contact", ["email_blank"])).toBe("email");
    expect(firstInvalidField("contact", ["message_blank"])).toBe("message");
    expect(firstInvalidField("contact", ["message_blank", "email_blank"])).toBe("email");
  });

  it("クチコミ: 誤りがあれば body（F23）", () => {
    expect(firstInvalidField("review", ["blank"])).toBe("body");
    expect(firstInvalidField("review", ["too_long"])).toBe("body");
  });

  it("クチコミの文言: 空と長すぎ（{max} は上限の数）", () => {
    expect(messages.ja.field_errors.review_body_blank).toBe("クチコミを入力してください。");
    expect(messages.ja.field_errors.review_body_too_long).toBe("{max}文字以内で入力してください。");
    expect(messages.en.field_errors.review_body_blank).toBe("Please enter a review.");
    expect(messages.en.field_errors.review_body_too_long).toBe("Please keep it within {max} characters.");
  });

  it("誤りが無ければ null", () => {
    expect(firstInvalidField("profile", [])).toBeNull();
    expect(firstInvalidField("plan", [])).toBeNull();
    expect(firstInvalidField("contact", [])).toBeNull();
    expect(firstInvalidField("review", [])).toBeNull();
  });
});
