import test from "node:test";
import assert from "node:assert/strict";
import { emptyState } from "../lib/model";
import { importData } from "../lib/domain";
import {
  enqueue,
  claim,
  complete,
  cancel,
  retry,
  monthReserved,
  reservation,
  type AIConfig,
} from "../lib/jobs";
const c: AIConfig = {
  model: "test-model",
  input: 1,
  output: 3,
  monthly: 10,
  run: 3,
};
function fixture(count = 1) {
  const s = emptyState();
  s.projects.push({
    id: "p",
    title: "테스트",
    region: "",
    purpose: "",
    period: "",
    createdAt: "",
    createdBy: "",
  });
  s.prompts.push({
    id: "q",
    title: "프롬프트",
    text: "분석",
    createdAt: "",
    createdBy: "",
  });
  for (let i = 0; i < count; i++)
    importData(
      s,
      {
        schemaVersion: 1,
        sources: [
          {
            key: `k${i}`,
            url: `https://example.org/${i}`,
            title: "검증 원문",
            text: "주차가 불가합니다.",
          },
        ],
      },
      "검증",
    );
  enqueue(
    s,
    {
      projectId: "p",
      promptId: "q",
      sourceIds: s.sources.map((s) => s.id),
      requestKey: crypto.randomUUID(),
    },
    "검증",
    c,
  );
  return s;
}
const result = {
  output: {
    findings: [
      {
        title: "주차 정보",
        detail: "주차 불가를 명시함",
        kind: "observation",
        quote: "주차가 불가합니다.",
        limitations: "단일 글",
        alternatives: "방문 시점 변경 가능",
      },
    ],
  },
  input: 20,
  outputTokens: 30,
};
test("budget reserved before call, duplicate key cannot create another paid job", () => {
  const s = fixture();
  const r = s.runs[0];
  enqueue(
    s,
    {
      projectId: "p",
      promptId: "q",
      sourceIds: s.sources.map((s) => s.id),
      requestKey: r.requestKey,
    },
    "검증",
    c,
  );
  assert.equal(s.runs.length, 1);
  assert.equal(monthReserved(s), reservation(c));
  assert.throws(() =>
    enqueue(
      s,
      {
        projectId: "p",
        promptId: "q",
        sourceIds: s.sources.map((s) => s.id),
        requestKey: crypto.randomUUID(),
      },
      "검증",
      { ...c, monthly: 0.01 },
    ),
  );
});
test("exclusive claim, fencing, expired lease and late old completion", () => {
  const s = fixture();
  const a = claim(s, 100)!;
  assert.equal(claim(s, 101), null);
  claim(s, 100000);
  assert.equal(s.runs[0].status, "failed");
  assert.equal(s.runs[0].attempts[0].uncertain, true);
  assert.equal(
    complete(s, a.run.id, a.attempt.id, a.attempt.token!, result),
    false,
  );
  assert.equal(s.findings.length, 0);
  retry(s, a.run.id, "검증", c);
  const b = claim(s, 100001)!;
  assert.notEqual(a.attempt.token, b.attempt.token);
  complete(s, b.run.id, b.attempt.id, b.attempt.token!, result);
  assert.equal(s.runs[0].status, "completed");
  assert.equal(s.findings.length, 1);
  assert.equal(monthReserved(s), 2 * reservation(c));
});
test("partial failures keep valid results and retry only failed source", () => {
  const s = fixture(2);
  let w = claim(s)!;
  complete(s, w.run.id, w.attempt.id, w.attempt.token!, result);
  w = claim(s)!;
  complete(s, w.run.id, w.attempt.id, w.attempt.token!, null, "timeout");
  assert.equal(s.runs[0].status, "partial");
  assert.equal(s.reports[0].coverage.successful, 1);
  assert.equal(s.findings.length, 1);
  retry(s, w.run.id, "검증", c);
  assert.equal(
    s.runs[0].attempts.filter(
      (a) => a.status === "pending" && a.versionId !== "__comparison__",
    ).length,
    1,
  );
});
test("cancelled running response never publishes findings; invalid evidence fails", () => {
  let s = fixture(),
    w = claim(s)!;
  cancel(s, w.run.id, "검증");
  complete(s, w.run.id, w.attempt.id, w.attempt.token!, result);
  assert.equal(s.findings.length, 0);
  assert.equal(s.runs[0].status, "cancelled");
  s = fixture();
  w = claim(s)!;
  complete(s, w.run.id, w.attempt.id, w.attempt.token!, {
    ...result,
    output: {
      findings: [{ ...result.output.findings[0], quote: "없는 내용" }],
    },
  });
  assert.equal(s.runs[0].status, "failed");
  assert.equal(s.findings.length, 0);
  assert.ok(s.runs[0].attempts[0].cost! > 0);
});

test("retry preserves uncertain prior call and all known usage/cost", () => {
  const s = fixture();
  let w = claim(s)!;
  complete(s, w.run.id, w.attempt.id, w.attempt.token!, null, "timeout");
  retry(s, w.run.id, "tester", c);
  w = claim(s)!;
  complete(s, w.run.id, w.attempt.id, w.attempt.token!, result);
  assert.equal(s.runs[0].calls.length, 2);
  assert.equal(s.runs[0].calls[0].uncertain, true);
  assert.equal(s.runs[0].calls[1].uncertain, false);
  assert.match(s.reports[0].unknownReason, /미확정/);
  assert.equal(s.reports[0].usage?.input, 20);
});
test("budget input bound covers JSON escaping and immutable project conditions", () => {
  const s = fixture();
  assert.equal(s.runs[0].projectSnapshot.title, "테스트");
  s.projects[0].title = "변경";
  assert.equal(s.runs[0].projectSnapshot.title, "테스트");
  importData(
    s,
    {
      schemaVersion: 1,
      sources: [
        {
          key: "control",
          url: "https://example.org/control",
          title: "control",
          text: "x" + String.fromCharCode(1).repeat(20000),
        },
      ],
    },
    "tester",
  );
  assert.throws(
    () =>
      enqueue(
        s,
        {
          projectId: "p",
          promptId: "q",
          sourceIds: [s.sources.at(-1)!.id],
          requestKey: crypto.randomUUID(),
        },
        "tester",
        c,
      ),
    /100KB/,
  );
});

test("cross-source stage reserves once and validates agreement/counterexample against two exact versions", () => {
  const s = emptyState();
  s.projects.push({
    id: "p",
    title: "주차 비교",
    region: "가상 지역",
    purpose: "점심",
    period: "미확인",
    createdAt: "",
    createdBy: "",
  });
  s.prompts.push({
    id: "q",
    title: "비교",
    text: "조건 차이와 반례를 확인",
    createdAt: "",
    createdBy: "",
  });
  const texts = [
    "주차는 불가합니다. 평일에 방문했습니다.",
    "주차는 불가합니다. 일요일에는 인근 공영주차장을 이용했습니다.",
  ];
  for (let i = 0; i < 2; i++)
    importData(
      s,
      {
        schemaVersion: 1,
        sources: [
          {
            key: String(i),
            url: `https://example.test/compare/${i}`,
            title: `가상 원문 ${i}`,
            text: texts[i],
          },
        ],
      },
      "tester",
    );
  enqueue(
    s,
    {
      projectId: "p",
      promptId: "q",
      sourceIds: s.sources.map((x) => x.id),
      requestKey: crypto.randomUUID(),
    },
    "tester",
    c,
  );
  assert.equal(s.runs[0].attempts.length, 3);
  assert.equal(monthReserved(s), 3 * reservation(c));
  for (let i = 0; i < 2; i++) {
    const w = claim(s)!;
    complete(s, w.run.id, w.attempt.id, w.attempt.token!, {
      ...result,
      output: { findings: [{ ...result.output.findings[0], quote: texts[i] }] },
    });
  }
  const w = claim(s)!;
  assert.equal(w.attempt.versionId, "__comparison__");
  assert.ok(w.attempt.inputSnapshot?.includes("일요일"));
  const output = {
    findings: [
      {
        title: "직접 주차 불가에 동의하지만 대안은 다름",
        detail: "두 글 모두 주차 불가를 적었고 두 번째는 일요일 대안을 언급함.",
        kind: "interpretation",
        citations: s.versions.map((v, i) => ({
          versionId: v.id,
          quote: texts[i],
        })),
        comparison: "평일 방문과 일요일 방문 조건이 다름; 방문 날짜 미확인",
        counterexample: "일요일 인근 공영주차장 이용 사례",
        alternatives: "동일 매장인지 확인 전",
        limitations: "본문 주장만 확인",
        period: null,
      },
    ],
  };
  complete(s, w.run.id, w.attempt.id, w.attempt.token!, {
    output,
    input: 200,
    outputTokens: 100,
  });
  assert.equal(s.runs[0].status, "completed");
  assert.equal(s.findings.at(-1)?.evidence.length, 2);
  assert.equal(s.findings.at(-1)?.sampleSize, 2);
  assert.equal(s.findings.at(-1)?.denominator, 2);
  assert.match(s.findings.at(-1)!.alternatives, /일요일/);
  assert.equal(s.reports[0].coverage.successful, 2);
  assert.equal(s.reports[0].coverage.failed, 0);
});
test("same intent key with changed immutable conditions is rejected", () => {
  const s = fixture();
  const r = s.runs[0];
  s.projects[0].region = "changed";
  assert.throws(
    () =>
      enqueue(
        s,
        {
          projectId: "p",
          promptId: "q",
          sourceIds: s.sources.map((s) => s.id),
          requestKey: r.requestKey,
        },
        "tester",
        c,
      ),
    /다른 입력/,
  );
});
