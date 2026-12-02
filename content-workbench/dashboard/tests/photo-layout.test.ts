import test from "node:test";
import assert from "node:assert/strict";
import {
  arrangePhotos,
  placedPhotos,
  photoNumbers,
} from "../lib/drafting/photos";
import { assertEditorialBody } from "../lib/drafting/editorial";
import { generatedDraft } from "../lib/drafting/model";
import { validateDraft } from "../lib/drafting/codex";
import type { DraftJob } from "../lib/drafting/model";
test("grouping moves selected photos in selected order while retaining prose and remaining group members", () => {
  const before = "앞\n[사진 1,2,3]\n중간\n[사진 4]\n끝";
  const result = arrangePhotos(before, [4, 2], before.length, true);
  assert.equal(result.body, "앞\n[사진 1,3]\n중간\n\n끝\n\n[사진 4,2]\n\n");
  assert.equal(result.cursor, result.body.length);
  assert.deepEqual(placedPhotos(result.body), [1, 3, 4, 2]);
  const split = arrangePhotos(result.body, [4, 2], 0, false);
  assert.deepEqual(placedPhotos(split.body), [4, 2, 1, 3]);
  assert.ok(split.body.startsWith("\n\n[사진 4]\n\n[사진 2]\n\n"));
  assertEditorialBody(result.body);
  assert.equal(photoNumbers("[사진 없음]"), null);
});
test("30 photo results accept grouped placements; 31 notes, missing, duplicate and unknown placements fail", () => {
  const photos = Array.from({ length: 30 }, (_, i) => ({
    id: `photo-${i + 1}`,
    filename: `${i + 1}.jpg`,
    caption: "",
  }));
  const result = {
    titles: ["제목"],
    body:
      "실제 음식 구성과 메모에 근거한 본문입니다. ".repeat(5) +
      Array.from(
        { length: 10 },
        (_, i) => `[사진 ${i * 3 + 1},${i * 3 + 2},${i * 3 + 3}]`,
      ).join("\n"),
    photoNotes: photos.map((p) => ({
      photoId: p.id,
      observation: "관찰",
      caption: "캡션",
    })),
    referenceLessons: [
      {
        referenceId: "ref",
        quote: "원문",
        lesson: "전개",
        application: "응용",
      },
    ],
    checks: [],
    hashtags: [],
  };
  const job = { photos, references: [{ id: "ref", text: "원문" }] } as DraftJob;
  assert.doesNotThrow(() => validateDraft(job, generatedDraft.parse(result)));
  assert.equal(
    generatedDraft.safeParse({
      ...result,
      photoNotes: [...result.photoNotes, result.photoNotes[0]],
    }).success,
    false,
  );
  assert.throws(() =>
    validateDraft(job, { ...result, body: result.body.replace(",30]", "]") }),
  );
  assert.throws(() =>
    validateDraft(job, { ...result, body: result.body + "[사진 1]" }),
  );
  assert.throws(() =>
    validateDraft(job, { ...result, body: result.body + "[사진 31]" }),
  );
  assert.throws(() =>
    validateDraft(job, {
      ...result,
      body: `[사진 ${Array.from({ length: 30 }, (_, i) => i + 1).join(",")}]`,
    }),
  );
});

test("text-only draft validates without photos and rejects invented photo placements", () => {
  const job = {
    photos: [],
    references: [{ id: "ref", text: "원문 근거" }],
  } as unknown as DraftJob;
  const result = generatedDraft.parse({
    titles: ["맛집 소개"],
    body: "실제 참고 자료로 정리한 메뉴 소개입니다. ".repeat(8),
    photoNotes: [],
    referenceLessons: [
      {
        referenceId: "ref",
        quote: "원문",
        lesson: "전개",
        application: "메뉴 소개",
      },
    ],
    checks: [],
    hashtags: [],
  });
  assert.doesNotThrow(() => validateDraft(job, result));
  assert.throws(() =>
    validateDraft(job, { ...result, body: result.body + "[사진 1]" }),
  );
});
