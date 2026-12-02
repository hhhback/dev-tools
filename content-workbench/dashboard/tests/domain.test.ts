import test from "node:test";
import assert from "node:assert/strict";
import { emptyState } from "../lib/model";
import {
  importData,
  normalizeUrl,
  validateEvidence,
  selectedVersions,
  textFromHtml,
  promote,
} from "../lib/domain";
const actor = "테스트";
function fixture() {
  const s = emptyState();
  s.projects.push({
    id: "project",
    title: "검증용 조사",
    region: "",
    purpose: "",
    period: "",
    createdAt: "2026-11-02",
    createdBy: actor,
  });
  return s;
}
const payload = () => ({
  schemaVersion: 1,
  projectId: "project",
  sources: [
    {
      key: "a",
      url: "https://example.com/test/123?referrerCode=1",
      title: "테스트 원문",
      text: "🍜 주차는 불가합니다.\r\n평일에 방문했습니다.",
    },
  ],
  report: {
    title: "테스트 보고서",
    original: "원본 보관",
    findings: [
      {
        title: "주차 안내",
        detail: "주차 불가라고 작성함",
        kind: "observation",
        citations: [{ sourceKey: "a", quote: "주차는 불가합니다.", start: 3 }],
      },
    ],
  },
});
test("URL normalization preserves distinct posts", () => {
  assert.equal(
    normalizeUrl("https://example.com/test/123?utm_source=demo#section"),
    "https://example.com/test/123",
  );
  assert.notEqual(
    normalizeUrl("https://example.com/test/124"),
    normalizeUrl("https://example.com/test/123"),
  );
  assert.throws(() => normalizeUrl("javascript:alert(1)"));
});
test("idempotent reports, immutable versions and UTF16 evidence survive revisions", () => {
  const s = fixture();
  const r = importData(s, payload(), actor);
  assert.deepEqual(importData(s, payload(), actor), r);
  assert.equal(s.sources.length, 1);
  assert.equal(s.findings.length, 1);
  const e = s.findings[0].evidence[0];
  assert.equal(e.start, 3);
  validateEvidence(s, e, s.reports[0].versionIds);
  const changed = payload();
  changed.sources[0].text = "새 본문";
  importData(s, changed, actor);
  assert.equal(s.sources.length, 1);
  assert.equal(s.versions.length, 2);
  validateEvidence(s, e, s.reports[0].versionIds);
  assert.throws(() =>
    validateEvidence(s, { ...e, start: 2 }, s.reports[0].versionIds),
  );
  assert.throws(() => validateEvidence(s, e, [s.versions[1].id]));
});
test("unavailable source cannot fabricate evidence or local provenance", () => {
  const s = fixture();
  const p = payload();
  p.sources[0].text = "";
  importData(s, p, actor);
  assert.equal(s.sources[0].status, "unavailable");
  assert.equal(s.findings[0].kind, "hypothesis");
  assert.equal(s.findings[0].unresolved.length, 1);
  assert.equal(s.reports[0].model, null);
  assert.equal(s.reports[0].cost, null);
  assert.equal(s.reports[0].origin, "imported");
  assert.equal(s.findings[0].review, "unreviewed");
});
test("owner and beauty sources are excluded from restaurant analysis", () => {
  const s = fixture();
  importData(
    s,
    {
      schemaVersion: 1,
      sources: [
        {
          key: "b",
          url: "https://example.org/beauty",
          title: "뷰티",
          group: "external_beauty",
          text: "본문",
        },
      ],
    },
    actor,
  );
  assert.throws(() => selectedVersions(s, [s.sources[0].id]));
});
test("HTML is inert text and unknown metrics cannot become zero", () => {
  assert.equal(
    textFromHtml("<p>본문</p><script>secret()</script><iframe>bad</iframe>"),
    "본문",
  );
  const s = fixture();
  assert.throws(() =>
    importData(
      s,
      {
        schemaVersion: 1,
        projectId: "project",
        sources: [],
        report: {
          title: "r",
          original: "x",
          metrics: [
            {
              name: "조회수",
              value: null,
              unit: "회",
              level: "글",
              provider: "미확인",
              provenance: "없음",
            },
          ],
        },
      },
      actor,
    ),
  );
});
test("only locally accepted findings can be promoted, preserving limitations", () => {
  const s = fixture();
  importData(s, payload(), actor);
  const f = s.findings[0];
  assert.throws(() => promote(s, f, actor));
  f.review = "accepted";
  f.limitations = "단일 표본";
  promote(s, f, actor);
  promote(s, f, actor);
  assert.equal(s.knowledge.length, 1);
  assert.match(s.knowledge[0].text, /단일 표본/);
});

test("A-B-A recapture selects newest capture while retaining immutable versions", () => {
  const s = fixture();
  const ingest = (text: string, key: string) =>
    importData(
      s,
      {
        schemaVersion: 1,
        sources: [
          { key, url: "https://example.org/recapture", title: "원문", text },
        ],
      },
      actor,
    );
  ingest("본문 A", "1");
  const a = s.versions[0].id;
  ingest("본문 B", "2");
  ingest("본문 A", "3");
  assert.equal(s.versions.length, 2);
  assert.deepEqual(selectedVersions(s, [s.sources[0].id]), [a]);
});
