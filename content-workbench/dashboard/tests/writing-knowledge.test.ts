import test from "node:test";
import assert from "node:assert/strict";
import {
  validateAnalysis,
  validateBlueprint,
  type SourceAnalysis,
  type WritingBlueprint,
} from "../lib/drafting/knowledge";
const ref = {
  id: "reference-1",
  url: "https://example.com/test/123",
  title: "찜닭",
  text: "당면부터 먹어요. 메뉴 구성을 살펴봅니다.",
  score: 1,
  strengths: [],
};
const analysis: SourceAnalysis = {
  referenceId: ref.id,
  patterns: [
    {
      category: "tip",
      quote: "당면부터 먹어요.",
      technique: "먹는 순서",
      readerBenefit: "순서 판단",
      reuse: "제안으로 사용",
      boundary: "직접 먹은 경험으로 쓰지 않음",
    },
  ],
  information: [
    { claim: "메뉴 구성", quote: "메뉴 구성을 살펴봅니다.", kind: "general" },
  ],
};
test("pattern extraction must cite the correct source and exact evidence", () => {
  assert.doesNotThrow(() => validateAnalysis(ref, analysis));
  assert.throws(() =>
    validateAnalysis(ref, { ...analysis, referenceId: "reference-2" }),
  );
  assert.throws(() =>
    validateAnalysis(ref, {
      ...analysis,
      patterns: [{ ...analysis.patterns[0], quote: "대기시간은 30분" }],
    }),
  );
  assert.throws(() =>
    validateAnalysis(ref, {
      ...analysis,
      information: [{ ...analysis.information[0], quote: "가격은 3만원" }],
    }),
  );
});
test("blueprint only references extracted source knowledge and existing pattern IDs", () => {
  const blueprint: WritingBlueprint = {
    angle: "메뉴 구성",
    patterns: [
      {
        id: "p1",
        sourceIds: [ref.id],
        rule: "순서",
        application: "팁",
        boundary: "경험 아님",
      },
    ],
    outline: [
      {
        heading: "먹는 순서",
        purpose: "순서 설명",
        patternIds: ["p1"],
        points: ["당면", "조합"],
        targetCharacters: 300,
      },
    ],
    avoid: [],
  };
  assert.doesNotThrow(() => validateBlueprint([analysis], blueprint));
  assert.throws(() =>
    validateBlueprint([analysis], {
      ...blueprint,
      patterns: [{ ...blueprint.patterns[0], sourceIds: ["invented"] }],
    }),
  );
  assert.throws(() =>
    validateBlueprint([analysis], {
      ...blueprint,
      outline: [{ ...blueprint.outline[0], patternIds: ["invented"] }],
    }),
  );
  assert.throws(() =>
    validateBlueprint([analysis], {
      ...blueprint,
      patterns: [blueprint.patterns[0], blueprint.patterns[0]],
    }),
  );
});

test("verified cache is reused with remapped IDs; changed source never reuses stale analysis", async () => {
  const { mkdtemp, mkdir, writeFile, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const path = await import("node:path");
  const { createHash } = await import("node:crypto");
  const { analyzeReference, KNOWLEDGE_VERSION } =
    await import("../lib/drafting/knowledge");
  const dir = await mkdtemp(path.join(tmpdir(), "honey-knowledge-test-"));
  const keys = ["NODE_ENV", "LOCAL_DEMO", "LOCAL_DATA_DIR", "VERCEL", "PATH"];
  const prior = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  try {
    Object.assign(process.env, {
      NODE_ENV: "development",
      LOCAL_DEMO: "1",
      LOCAL_DATA_DIR: dir,
      PATH: "",
    });
    delete process.env.VERCEL;
    const keyword = "성수 찜닭";
    const cached = {
      ...analysis,
      patterns: [
        analysis.patterns[0],
        analysis.patterns[0],
        analysis.patterns[0],
      ],
    };
    const hash = createHash("sha256")
      .update(
        JSON.stringify({
          version: KNOWLEDGE_VERSION,
          keyword,
          url: ref.url,
          text: ref.text,
        }),
      )
      .digest("hex");
    await mkdir(path.join(dir, "drafts", "knowledge-cache"), {
      recursive: true,
    });
    await writeFile(
      path.join(dir, "drafts", "knowledge-cache", hash + ".json"),
      JSON.stringify(cached),
    );
    const job: import("../lib/drafting/model").DraftJob = {
      id: "test",
      input: {
        keyword,
        place: "",
        notes: "",
        disclosure: "unknown",
        referenceText: "",
      },
      photos: [],
      status: "analyzing",
      message: "test",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      pid: null,
      references: [ref],
      warnings: [],
      result: null,
      error: null,
    };
    const result = await analyzeReference(job, dir, {
      ...ref,
      id: "reference-7",
    });
    assert.equal(result.referenceId, "reference-7");
    assert.equal(result.patterns.length, 3);
    await assert.rejects(
      () =>
        analyzeReference(job, dir, { ...ref, text: "내용이 변경되었습니다." }),
      /공개 소스 예제에서는 외부 프로세스 실행을 제공하지 않습니다/,
    );
  } finally {
    for (const key of keys) {
      if (prior[key] === undefined) delete process.env[key];
      else process.env[key] = prior[key];
    }
    await rm(dir, { recursive: true, force: true });
  }
});

test("body evidence requires exact extracted provenance and cannot turn another visitor opinion into a fact", () => {
  const source: SourceAnalysis = {
    ...analysis,
    information: [
      ...analysis.information,
      { claim: "맛 평가", quote: "부드러웠다", kind: "personal_experience" },
    ],
  };
  const base: WritingBlueprint = {
    angle: "메뉴 설명",
    patterns: [],
    outline: [],
    avoid: [],
  };
  const evidence = {
    referenceId: ref.id,
    quote: "부드러웠다",
    topic: "식감",
    useAs: "reported_opinion" as const,
    framing: "참고 후기 작성자는 부드럽다고 평가했다.",
  };
  assert.doesNotThrow(() =>
    validateBlueprint([source], { ...base, contentEvidence: [evidence] }),
  );
  assert.throws(() =>
    validateBlueprint([source], {
      ...base,
      contentEvidence: [{ ...evidence, quote: "없는 인용" }],
    }),
  );
  assert.throws(() =>
    validateBlueprint([source], {
      ...base,
      contentEvidence: [{ ...evidence, referenceId: "other" }],
    }),
  );
  assert.throws(() =>
    validateBlueprint([source], {
      ...base,
      contentEvidence: [{ ...evidence, useAs: "reported_fact" }],
    }),
  );
  assert.throws(() =>
    validateBlueprint([source], {
      ...base,
      contentEvidence: [{ ...evidence, useAs: "background" }],
    }),
  );
  assert.doesNotThrow(() =>
    validateBlueprint([source], {
      ...base,
      contentEvidence: [
        {
          ...evidence,
          useAs: "do_not_use",
          framing: "다른 후기와 상충해 제외",
        },
      ],
    }),
  );
});

test("owner recollections need an exact quote from the selected owner version", () => {
  const owner = {
    sourceId: "owner",
    versionId: "version-1",
    title: "야탑 진수사 장어덮밥 후기",
    url: "https://example.com/sample-author/1",
    text: "당시 우나쥬는 29000원. 살은 부드러웠다.",
  };
  const base: WritingBlueprint = {
    angle: "기존 후기 재구성",
    patterns: [],
    outline: [],
    avoid: [],
    ownerEvidence: [
      {
        sourceId: "owner",
        quote: "살은 부드러웠다.",
        topic: "식감",
        matchReason: "입간판 상호와 지역 일치",
        framing: "기존 방문 당시 느낀 식감으로 회고",
      },
    ],
  };
  assert.doesNotThrow(() => validateBlueprint([], base, [owner]));
  assert.throws(() => validateBlueprint([], base, []));
  assert.throws(() =>
    validateBlueprint(
      [],
      {
        ...base,
        ownerEvidence: [{ ...base.ownerEvidence![0], quote: "불향이 강했다." }],
      },
      [owner],
    ),
  );
});

test("owner candidate matching avoids same menu in a different region and generic-only keywords", async () => {
  const { ownerReviewScore } = await import("../lib/drafting/voice");
  assert.ok(
    ownerReviewScore(
      "[맛집] 야탑맛집 진수사 우나쥬 장어덮밥 후기",
      "야탑 장어 맛집",
      "",
    ) > 0,
  );
  assert.equal(ownerReviewScore("효창공원 장어 맛집", "야탑 장어 맛집", ""), 0);
  assert.equal(ownerReviewScore("야탑 진수사 후기", "맛집 후기", ""), 0);
  assert.ok(ownerReviewScore("야탑 진수사 후기", "장어 맛집", "진수사") > 0);
});

test("explicit place excludes other restaurants even when region and menu match", async () => {
  const { ownerReviewScore } = await import("../lib/drafting/voice");
  assert.equal(
    ownerReviewScore("야탑 장어이야기 장어 후기", "야탑 장어 맛집", "진수사"),
    0,
  );
});
