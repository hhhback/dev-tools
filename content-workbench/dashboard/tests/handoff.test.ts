import test from "node:test";
import assert from "node:assert/strict";
import { emptyState } from "../lib/model";
import { importData } from "../lib/domain";
import { analysisPackage } from "../lib/handoff";
function fixture() {
  const s = emptyState();
  s.projects.push({
    id: "p",
    title: "주차 비교",
    region: "성수",
    purpose: "데이트",
    period: "미확인",
    createdAt: "",
    createdBy: "tester",
  });
  s.prompts.push({
    id: "q",
    title: "맛집",
    text: "근거와 조건 차이를 분석",
    createdAt: "",
    createdBy: "tester",
  });
  importData(
    s,
    {
      schemaVersion: 1,
      sources: [
        {
          key: "a",
          url: "https://example.org/food",
          title: "원문",
          text: "주차가 불가합니다.",
        },
      ],
    },
    "tester",
  );
  return s;
}
test("API-free package roundtrip resolves pinned evidence, preserves newer source and is idempotent", () => {
  const s = fixture(),
    before = JSON.stringify(s);
  const pack = JSON.parse(
    analysisPackage(s, {
      projectId: "p",
      promptId: "q",
      sourceIds: [s.sources[0].id],
    }).content,
  );
  assert.equal(JSON.stringify(s), before);
  assert.equal(pack.sources[0].text, "주차가 불가합니다.");
  assert.equal(pack.project.region, "성수");
  assert.equal(pack.prompt.text, "근거와 조건 차이를 분석");
  assert.ok(pack.resultSchema);
  const original = pack.sources[0].versionId;
  importData(
    s,
    {
      schemaVersion: 1,
      sources: [
        {
          key: "b",
          url: "https://example.org/food",
          title: "원문",
          text: "새로운 내용입니다.",
        },
      ],
    },
    "tester",
  );
  const current = s.sources[0].currentVersionId;
  const result = pack.resultTemplate;
  result.report.original = "분석 요약";
  result.report.findings = [
    {
      title: "주차 안내",
      detail: "주차가 불가하다고 작성함",
      kind: "observation",
      citations: [
        { sourceKey: pack.sources[0].key, quote: "주차가 불가합니다." },
      ],
      limitations: "본문 주장만 확인",
    },
  ];
  const receipt = importData(s, result, "tester");
  assert.equal(s.findings[0].evidence[0].versionId, original);
  assert.equal(s.sources[0].currentVersionId, current);
  assert.equal(s.versions.length, 2);
  assert.equal(s.runs.length, 0);
  assert.equal(s.reports[0].cost, null);
  assert.deepEqual(importData(s, result, "tester"), receipt);
  assert.equal(s.reports.length, 1);
});
test("tampered references and wrong scope are rejected", () => {
  const s = fixture();
  const pack = JSON.parse(
    analysisPackage(s, {
      projectId: "p",
      promptId: "q",
      sourceIds: [s.sources[0].id],
    }).content,
  );
  pack.resultTemplate.sources[0].hash = "0".repeat(64);
  assert.throws(() => importData(s, pack.resultTemplate, "tester"), /해시/);
  assert.throws(() =>
    analysisPackage(s, {
      projectId: "missing",
      promptId: "q",
      sourceIds: [s.sources[0].id],
    }),
  );
  s.sources[0].group = "owner";
  assert.throws(
    () =>
      analysisPackage(s, {
        projectId: "p",
        promptId: "q",
        sourceIds: [s.sources[0].id],
      }),
    /외부 맛집/,
  );
});
