import test from "node:test";
import assert from "node:assert/strict";
import { load } from "cheerio";
import { buildPublication } from "../lib/drafting/publication";
import type { DraftJob } from "../lib/drafting/model";
const job = {
  id: "job",
  input: { disclosure: "unknown" },
  photos: [
    { id: "one", caption: "입구", filename: "photo-1.jpg" },
    { id: "two", caption: "상차림", filename: "photo-2.jpg" },
  ],
  result: {
    photoNotes: [{ photoId: "two", caption: "장어 & 계란찜" }],
    checks: ["검수 항목"],
  },
} as DraftJob;
test("publication exports edited text with ordered photo placeholders, separate title and no private analysis", () => {
  const result = buildPublication(
    job,
    "편집한 제목",
    "수정한 본문\n두 번째 줄\n\n[사진 2,1]\n\n## 소제목\n\n마지막 문단",
  );
  const $ = load(result.html);
  assert.equal($("title").text(), "편집한 제목");
  assert.equal($("body h1").length, 0);
  assert.equal($("h2").text(), "소제목");
  assert.equal($("br").length, 1);
  assert.ok(
    result.text.indexOf("photo-02.jpg") < result.text.indexOf("photo-01.jpg"),
  );
  assert.ok(result.text.includes("장어 & 계란찜"));
  assert.equal($("img,script,iframe,link").length, 0);
  assert.ok(!result.html.includes("/api/drafts"));
  assert.ok(!result.html.includes("검수 항목"));
  assert.ok(result.warnings.some((w) => w.includes("협찬")));
});
test("untrusted prose, title and captions stay inert; missing or duplicated photos are flagged", () => {
  const malicious = {
    ...job,
    result: {
      ...job.result!,
      photoNotes: [
        {
          photoId: "one",
          caption: "<img src=x onerror=alert(1)>",
          observation: "",
        },
      ],
    },
  };
  const result = buildPublication(
    malicious,
    "</title><script>alert(1)</script>",
    "<script>alert(2)</script>\n\n[사진 1,1,3]",
  );
  const $ = load(result.html);
  assert.equal($("script,img").length, 0);
  assert.ok($("body").text().includes("<script>alert(2)</script>"));
  assert.ok(result.warnings.some((w) => w.includes("여러 번")));
  assert.ok(result.warnings.some((w) => w.includes("사진 3")));
  assert.deepEqual(result.unplaced, [2]);
});
