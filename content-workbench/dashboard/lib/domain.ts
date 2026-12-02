import { createHash, randomUUID } from "node:crypto";
import { load } from "cheerio";
import { z } from "zod";
import type { State, Evidence, Finding, Group } from "./model";
export const id = () => randomUUID();
export const now = () => new Date().toISOString();
export const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export const canonical = (s: string) =>
  s.replace(/\r\n?/g, "\n").normalize("NFC").trim();
export function textFromHtml(html: string) {
  const $ = load(html);
  $("script,style,iframe,object,noscript,svg").remove();
  $("br").replaceWith("\n");
  $("p,div,section,h1,h2,h3,li").append("\n");
  return canonical(
    $("body")
      .text()
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .join("\n"),
  );
}
export function normalizeUrl(value: string) {
  const u = new URL(value);
  if (!["https:", "http:"].includes(u.protocol) || u.username || u.password)
    throw Error("http(s) 원문 URL만 허용합니다.");
  u.hash = "";
  for (const k of [...u.searchParams.keys()])
    if (k.startsWith("utm_") || k === "referrerCode") u.searchParams.delete(k);
  return u.toString();
}
const short = z.string().max(2000),
  nullable = z.string().max(2000).nullable().default(null);
const sourceSchema = z
  .object({
    key: z.string().min(1).max(100),
    versionId: z.string().min(1).max(100).optional(),
    hash: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
    url: z.string().url().max(2000),
    title: short.min(1),
    author: short.default(""),
    group: z
      .enum(["external_restaurant", "external_beauty", "owner"])
      .default("external_restaurant"),
    place: short.default(""),
    region: short.default(""),
    publishedAt: nullable,
    visitedAt: nullable,
    text: z.string().max(200000).default(""),
    format: z.enum(["text", "html"]).default("text"),
  })
  .strict();
const quoteSchema = z
  .object({
    sourceKey: z.string(),
    quote: z.string().min(1).max(10000),
    start: z.number().int().nonnegative().optional(),
  })
  .strict();
const coverageSchema = z
  .object({
    candidates: z.number().int().nonnegative().nullable(),
    selected: z.number().int().nonnegative().nullable(),
    excluded: z.number().int().nonnegative().nullable(),
    reasons: short.default(""),
  })
  .strict()
  .refine(
    (x) =>
      x.candidates === null ||
      x.selected === null ||
      x.selected <= x.candidates,
    "선택 수가 후보 수를 초과합니다.",
  )
  .refine(
    (x) =>
      x.candidates === null ||
      x.excluded === null ||
      x.excluded <= x.candidates,
    "제외 수가 후보 수를 초과합니다.",
  );
const findingSchema = z
  .object({
    title: short.min(1),
    detail: z.string().max(20000),
    kind: z.enum(["observation", "interpretation", "hypothesis"]),
    citations: z.array(quoteSchema).max(30).default([]),
    unresolved: z.array(short).max(30).default([]),
    limitations: short.default(""),
    alternatives: short.default(""),
    sampleSize: z.number().int().nonnegative().nullable().default(null),
    denominator: z.number().int().nonnegative().nullable().default(null),
    comparison: short.default(""),
    period: nullable,
  })
  .strict();
const metricSchema = z
  .object({
    name: short,
    value: z.number().finite().nullable(),
    nullReason: nullable,
    unit: short,
    period: nullable,
    level: short,
    provider: short,
    provenance: short,
    conditions: short.default(""),
  })
  .strict()
  .refine(
    (x) => x.value !== null || !!x.nullReason,
    "null 지표에는 누락 이유가 필요합니다.",
  );
export const importSchema = z
  .object({
    schemaVersion: z.literal(1),
    projectId: z.string().optional(),
    sources: z.array(sourceSchema).max(100),
    report: z
      .object({
        title: short.min(1),
        original: z.string().max(500000),
        studyCoverage: coverageSchema.nullable().default(null),
        researcher: nullable,
        completedAt: nullable,
        model: nullable,
        promptId: nullable,
        limitations: short.default(""),
        findings: z.array(findingSchema).max(100).default([]),
        metrics: z.array(metricSchema).max(100).default([]),
      })
      .strict()
      .optional(),
  })
  .strict()
  .refine(
    (x) => x.sources.length > 0 || !!x.report,
    "자료 또는 보고서가 필요합니다.",
  );
export type ImportInput = z.infer<typeof importSchema>;
export function validateEvidence(
  state: State,
  e: Evidence,
  selected: string[],
) {
  const v = state.versions.find((v) => v.id === e.versionId),
    s = v && state.sources.find((s) => s.id === v.sourceId);
  if (
    !v ||
    !s ||
    s.status !== "ok" ||
    !selected.includes(v.id) ||
    v.hash !== e.hash ||
    e.start < 0 ||
    e.end <= e.start ||
    e.end > v.text.length ||
    v.text.slice(e.start, e.end) !== e.quote
  )
    throw Error("원문 버전·인용 범위가 일치하지 않습니다.");
}
export function importData(state: State, raw: unknown, actor: string) {
  const input = importSchema.parse(raw);
  const digest = hash(JSON.stringify(input));
  const receipt = state.receipts.find((r) => r.hash === digest);
  if (receipt) return receipt;
  if (input.projectId && !state.projects.some((p) => p.id === input.projectId))
    throw Error("조사를 먼저 선택하세요.");
  if (input.report && !input.projectId)
    throw Error("보고서에는 조사 ID가 필요합니다.");
  if (new Set(input.sources.map((s) => s.key)).size !== input.sources.length)
    throw Error("자료 key가 중복되었습니다.");
  const mapping = new Map<string, string>();
  const sourceIds: string[] = [];
  for (const item of input.sources) {
    const url = normalizeUrl(item.url);
    let src = state.sources.find((s) => s.url === url);
    if (item.versionId || item.hash) {
      const version = state.versions.find((v) => v.id === item.versionId);
      if (
        !src ||
        !version ||
        version.sourceId !== src.id ||
        version.hash !== item.hash ||
        src.group !== item.group ||
        !src.versions.includes(version.id)
      )
        throw Error("분석 패키지의 원문 버전과 해시를 확인하세요.");
      if (item.text && canonical(item.text) !== version.text)
        throw Error("분석 패키지의 원문을 변경할 수 없습니다.");
      sourceIds.push(src.id);
      mapping.set(item.key, version.id);
      continue;
    }

    if (src && src.group !== item.group)
      throw Error("같은 URL의 자료 구분을 변경할 수 없습니다.");
    const body =
      item.format === "html" ? textFromHtml(item.text) : canonical(item.text);
    if (!src) {
      src = {
        id: hash("source:" + url),
        url,
        title: item.title,
        author: item.author,
        group: item.group,
        place: item.place,
        region: item.region,
        publishedAt: item.publishedAt,
        visitedAt: item.visitedAt,
        collectedAt: now(),
        status: body ? "ok" : "unavailable",
        versions: [],
        reviewScope: "본문 등록 · 사진/성과 미검증",
      };
      state.sources.push(src);
    }
    sourceIds.push(src.id);
    if (body) {
      const digest = hash(body);
      let v = state.versions.find(
        (v) => v.sourceId === src!.id && v.hash === digest,
      );
      if (!v) {
        v = {
          id: hash(src.id + ":" + digest),
          sourceId: src.id,
          text: body,
          original: item.text,
          hash: digest,
          parser:
            item.format === "html" ? "inert-html-v1" : "canonical-text-v1",
          createdAt: now(),
        };
        state.versions.push(v);
        src.versions.push(v.id);
      }
      src.status = "ok";
      src.currentVersionId = v.id;
      mapping.set(item.key, v.id);
    }
  }
  let reportId: string | null = null;
  if (input.report) {
    const r = input.report;
    reportId = id();
    const selected = [...new Set(mapping.values())];
    state.reports.push({
      studyCoverage: r.studyCoverage,
      id: reportId,
      projectId: input.projectId!,
      title: r.title,
      origin: "imported",
      researcher: r.researcher,
      completedAt: r.completedAt,
      importedAt: now(),
      original: r.original,
      hash: hash(r.original),
      model: r.model,
      promptId: r.promptId,
      usage: null,
      cost: null,
      unknownReason:
        "외부 조사 결과: 원래 실행의 사용량·비용은 검증하지 않았습니다.",
      versionIds: selected,
      coverage: {
        selected: input.sources.length,
        successful: mapping.size,
        failed: input.sources.length - mapping.size,
        excluded: 0,
      },
      metrics: r.metrics.map((m) => ({ ...m, verified: false })),
      limitations: r.limitations,
    });
    for (const f of r.findings) {
      const evidence: Evidence[] = [];
      const unresolved = [...f.unresolved];
      for (const c of f.citations) {
        const v = state.versions.find((v) => v.id === mapping.get(c.sourceKey));
        const quote = canonical(c.quote);
        const start = c.start ?? v?.text.indexOf(quote) ?? -1;
        if (
          !v ||
          start < 0 ||
          v.text.slice(start, start + quote.length) !== quote
        ) {
          unresolved.push(`미해결 인용 ${c.sourceKey}: ${c.quote}`);
          continue;
        }
        const e = {
          versionId: v.id,
          hash: v.hash,
          quote,
          start,
          end: start + quote.length,
        };
        validateEvidence(state, e, selected);
        evidence.push(e);
      }
      state.findings.push({
        id: id(),
        reportId,
        title: f.title,
        detail: f.detail,
        kind: evidence.length ? f.kind : "hypothesis",
        evidence,
        unresolved,
        limitations: f.limitations,
        alternatives: f.alternatives,
        sampleSize: f.sampleSize,
        denominator: f.denominator,
        comparison: f.comparison,
        period: f.period,
        review: "unreviewed",
      });
    }
  }
  const result = { hash: digest, reportId, sourceIds };
  state.receipts.push(result);
  event(state, reportId || sourceIds[0], "자료 가져오기", actor);
  return result;
}
export function event(
  state: State,
  targetId: string,
  action: string,
  actor: string,
) {
  state.events.push({
    id: id(),
    targetId,
    action,
    author: actor,
    createdAt: now(),
  });
}
export function selectedVersions(
  state: State,
  ids: string[],
  group: Group = "external_restaurant",
) {
  if (ids.length < 1 || ids.length > 10 || new Set(ids).size !== ids.length)
    throw Error("서로 다른 자료 1~10개를 선택하세요.");
  return ids.map((key) => {
    const s = state.sources.find((s) => s.id === key);
    if (!s || s.group !== group || s.status !== "ok")
      throw Error("외부 맛집 본문만 분석할 수 있습니다.");
    return s.currentVersionId || s.versions.at(-1)!;
  });
}
export function promote(state: State, f: Finding, actor: string) {
  if (f.review !== "accepted")
    throw Error("팀 검토 승인 후 지식으로 저장하세요.");
  if (state.knowledge.some((k) => k.findingId === f.id)) return;
  state.knowledge.push({
    reviewStatus: f.review,
    id: id(),
    title: f.title,
    text: [
      f.detail,
      `분류: ${f.kind}`,
      `한계: ${f.limitations}`,
      `대안 설명: ${f.alternatives}`,
      `미해결: ${f.unresolved.join("; ")}`,
      ...f.evidence.map((e) => {
        const v = state.versions.find((v) => v.id === e.versionId),
          src = state.sources.find((x) => x.id === v?.sourceId);
        return `근거 [${src?.title}](${src?.url}) · ${e.versionId} [${e.start},${e.end}): ${e.quote}`;
      }),
    ].join("\n\n"),
    kind: "finding",
    findingId: f.id,
    createdAt: now(),
    createdBy: actor,
  });
  event(state, f.id, "지식 저장", actor);
}
