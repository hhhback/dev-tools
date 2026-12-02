import test from "node:test";
import assert from "node:assert/strict";
import { emptyState, type Run } from "../lib/model";
import { importData } from "../lib/domain";
import { comparisonInput, comparisonFindings } from "../lib/comparison";
test("comparison substring stays within supplied 2026 passage instead of earlier identical 2020 text", () => {
  const s = emptyState();
  s.projects.push({
    id: "p",
    title: "t",
    region: "",
    purpose: "",
    period: "",
    createdAt: "",
    createdBy: "",
  });
  const text = "2020년: 주차 가능.\n2026년: 주차 가능하나 예약 필요.";
  importData(
    s,
    {
      schemaVersion: 1,
      projectId: "p",
      sources: [
        { key: "a", url: "https://example.org/a", title: "a", text },
        {
          key: "b",
          url: "https://example.org/b",
          title: "b",
          text: "현재 주차 가능하나 예약 필요.",
        },
      ],
      report: {
        title: "r",
        original: "r",
        findings: [
          {
            title: "a",
            detail: "2026년 조건",
            kind: "observation",
            citations: [
              { sourceKey: "a", quote: "2026년: 주차 가능하나 예약 필요." },
            ],
          },
        ],
      },
    },
    "test",
  );
  const r = {
    reportId: s.reports[0].id,
    versionIds: s.versions.map((v) => v.id),
    promptText: "비교",
    projectSnapshot: { title: "t", region: "", purpose: "", period: "" },
    attempts: s.versions.map((v) => ({ versionId: v.id, status: "done" })),
  } as Run;
  const input = comparisonInput(s, r);
  const output = {
    findings: [
      {
        title: "예약 조건",
        detail: "비교",
        kind: "interpretation",
        citations: s.versions.map((v) => ({
          versionId: v.id,
          quote: "주차 가능",
        })),
        comparison: "2026년 및 현재 주장, 실제 방문일 미확인",
        counterexample: "미확인",
        alternatives: "미확인",
        limitations: "본문만 확인",
        period: null,
      },
    ],
  };
  const findings = comparisonFindings(s, r, output, input);
  assert.equal(findings[0].evidence[0].start, text.lastIndexOf("주차 가능"));
  assert.notEqual(findings[0].evidence[0].start, text.indexOf("주차 가능"));
});
