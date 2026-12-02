import test from "node:test";
import assert from "node:assert/strict";
import { pastedReferences, referenceQuality } from "../lib/drafting/references";
import { draftInput } from "../lib/drafting/model";
import { codexEnvironment } from "../lib/drafting/codex";
test("pasted references preserve the text and work without a URL", () => {
  assert.deepEqual(pastedReferences("  "), []);
  const [ref] = pastedReferences("  예약 메뉴 안내  ");
  assert.equal(ref.text, "예약 메뉴 안내");
  assert.equal(ref.url, "");
  assert.equal(ref.id, "reference-1");
});
test("reference usefulness is explained by information categories", () => {
  const r = referenceQuality(
    "메뉴 가격 12000원, 주차 위치, 예약 대기, 혼밥 좌석, 아쉬운 점",
  );
  assert.equal(r.strengths.length, 5);
  assert.equal(referenceQuality("").score, 0);
});
test("input requires a keyword and bounds pasted reference text", () => {
  assert.equal(draftInput.safeParse({ keyword: "" }).success, false);
  assert.equal(
    draftInput.safeParse({
      keyword: "성수 맛집",
      referenceText: "가".repeat(12001),
    }).success,
    false,
  );
});
test("local Codex never inherits API key overrides", () => {
  const before = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "test-only";
  assert.equal(codexEnvironment().OPENAI_API_KEY, undefined);
  if (before === undefined) delete process.env.OPENAI_API_KEY;
  else process.env.OPENAI_API_KEY = before;
});

test("matching region and menu outrank a nearby-area keyword-only result", async () => {
  const { topicRelevance } = await import("../lib/drafting/references");
  assert.ok(
    topicRelevance("성수 보끔당 찜닭 후기", "성수 찜닭 맛집") >
      topicRelevance("건대 찜닭 맛집", "성수 찜닭 맛집"),
  );
});
test("unfinished instructions from the original draft are rejected but photo markers are allowed", async () => {
  const { assertEditorialBody } = await import("../lib/drafting/editorial");
  assert.throws(() =>
    assertEditorialBody("[가게 이름과 성수 소재 여부 확인 후 입력]"),
  );
  assert.throws(() =>
    assertEditorialBody("[양념의 단맛·짠맛·매운맛에 대한 한 줄 후기 입력]"),
  );
  assert.doesNotThrow(() =>
    assertEditorialBody(
      "안녕하세요! 콘텐츠 워크벤치이에요.\n[사진 1]\n치즈가 수북하게 올라가 있어요.",
    ),
  );
});

test("review submission is bounded and validates the exact edited snapshot", async () => {
  const { reviewRequest } = await import("../lib/drafting/model");
  const input = {
    id: "543b1e77-b77f-4c26-b09a-d14412408c6e",
    title: "수정 제목",
    body: "직접 수정한 경험입니다. ".repeat(20),
  };
  assert.equal(reviewRequest.parse(input).body, input.body.trim());
  assert.equal(
    reviewRequest.safeParse({ ...input, body: "짧음" }).success,
    false,
  );
  assert.equal(
    reviewRequest.safeParse({ ...input, body: "x".repeat(18001) }).success,
    false,
  );
  assert.equal(
    reviewRequest.safeParse({ ...input, id: "../workspace" }).success,
    false,
  );
});
