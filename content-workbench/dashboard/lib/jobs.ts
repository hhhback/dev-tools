import { SYNTHESIS, comparisonInput, comparisonFindings } from "./comparison";
import { z } from "zod";
import type { State, Run } from "./model";
import {
  event,
  hash,
  id,
  now,
  selectedVersions,
  validateEvidence,
} from "./domain";
export interface AIConfig {
  model: string;
  input: number;
  output: number;
  monthly: number;
  run: number;
}
export function config(): AIConfig {
  const n = (key: string) => {
    const value = Number(process.env[key]);
    if (!Number.isFinite(value) || value <= 0)
      throw Error("AI 가격·예산 설정이 필요합니다.");
    return value;
  };
  if (
    !process.env.OPENAI_API_KEY ||
    !process.env.OPENAI_MODEL ||
    !process.env.CRON_SECRET ||
    process.env.CRON_SECRET.length < 32
  )
    throw Error("AI와 작업 실행기 연결 설정이 필요합니다.");
  return {
    model: process.env.OPENAI_MODEL,
    input: n("AI_INPUT_USD_PER_MILLION"),
    output: n("AI_OUTPUT_USD_PER_MILLION"),
    monthly: n("AI_MONTHLY_BUDGET_USD"),
    run: n("AI_RUN_BUDGET_USD"),
  };
}
export function providerInput(
  prompt: string,
  project: Run["projectSnapshot"],
  version: { id: string; text: string },
) {
  return JSON.stringify({
    research_prompt: prompt,
    project,
    source: { id: version.id, text: version.text },
  });
}
export const maxOutput = 2000,
  maxInputBytes = 100000;
export const reservation = (c: AIConfig) =>
  (105000 * c.input + maxOutput * c.output) / 1e6;
export function monthReserved(s: State, date = now()) {
  return s.runs
    .filter((r) => r.createdAt.slice(0, 7) === date.slice(0, 7))
    .reduce((n, r) => n + r.attempts.reduce((v, a) => v + a.reserved, 0), 0);
}
export function enqueue(
  s: State,
  b: {
    projectId: string;
    promptId: string;
    sourceIds: string[];
    requestKey: string;
    expectedVersionIds?: string[];
    expectedProjectSnapshot?: Run["projectSnapshot"];
  },
  actor: string,
  c: AIConfig,
) {
  z.object({
    projectId: z.string(),
    promptId: z.string(),
    sourceIds: z.array(z.string()).min(1).max(10),
    requestKey: z.string().uuid(),
  }).parse(b);
  const old = s.runs.find((r) => r.requestKey === b.requestKey);

  if (!s.projects.some((p) => p.id === b.projectId))
    throw Error("조사를 선택하세요.");
  const prompt = s.prompts.find((p) => p.id === b.promptId);
  if (!prompt || prompt.text.length > 12000)
    throw Error("프롬프트는 12,000자 이하여야 합니다.");
  const project = s.projects.find((p) => p.id === b.projectId)!;
  const projectSnapshot = {
    title: project.title,
    region: project.region,
    purpose: project.purpose,
    period: project.period,
  };
  const versions = selectedVersions(s, b.sourceIds);
  for (const vId of versions) {
    const v = s.versions.find((v) => v.id === vId)!;
    if (
      Buffer.byteLength(providerInput(prompt.text, projectSnapshot, v)) >
      maxInputBytes
    )
      throw Error(
        "원문과 프롬프트가 요청 한도(100KB)를 초과합니다. 원문을 임의로 자르지 않습니다.",
      );
  }
  if (old) {
    if (
      old.projectId !== b.projectId ||
      old.promptId !== b.promptId ||
      old.model !== c.model ||
      JSON.stringify([...old.versionIds].sort()) !==
        JSON.stringify([...versions].sort()) ||
      JSON.stringify(old.projectSnapshot) !== JSON.stringify(projectSnapshot)
    )
      throw Error(
        "같은 실행 키에 다른 입력을 사용할 수 없습니다. 비용을 다시 확인하세요.",
      );
    return { id: old.id };
  }
  if (
    b.expectedProjectSnapshot &&
    JSON.stringify(b.expectedProjectSnapshot) !==
      JSON.stringify(projectSnapshot)
  )
    throw Error("조사 조건이 변경되었습니다. 비용을 다시 확인하세요.");
  if (
    b.expectedVersionIds &&
    JSON.stringify([...b.expectedVersionIds].sort()) !==
      JSON.stringify([...versions].sort())
  )
    throw Error("자료 버전이 변경되었습니다. 비용과 대상을 다시 확인하세요.");
  const unit = reservation(c),
    total = unit * (versions.length + (versions.length >= 2 ? 1 : 0));
  if (total > c.run || monthReserved(s) + total > c.monthly)
    throw Error(
      "설정된 분석/월 예산을 초과합니다. 예약 금액과 미확정 청구도 포함합니다.",
    );
  const rid = id(),
    reportId = id();
  const run: Run = {
    calls: [],
    projectSnapshot,
    id: rid,
    projectId: b.projectId,
    promptId: prompt.id,
    promptText: prompt.text,
    model: c.model,
    versionIds: versions,
    createdAt: now(),
    createdBy: actor,
    status: "queued",
    attempts: [...versions, ...(versions.length >= 2 ? [SYNTHESIS] : [])].map(
      (versionId) => ({
        id: id(),
        versionId,
        status: "pending",
        token: null,
        leaseUntil: 0,
        tries: 0,
        error: null,
        reserved: unit,
        usage: null,
        cost: null,
        uncertain: false,
      }),
    ),
    reportId,
    rates: { input: c.input, output: c.output },
    unitReservation: unit,
    budget: c.run,
    requestKey: b.requestKey,
  };
  s.runs.push(run);
  s.reports.push({
    id: reportId,
    projectId: b.projectId,
    title: `${s.projects.find((p) => p.id === b.projectId)!.title} · 본문 분석`,
    origin: "provider_run",
    researcher: actor,
    completedAt: null,
    importedAt: now(),
    original:
      versions.length >= 2
        ? "자료별 분석 후 각 글의 첫 검증 관찰/발췌를 비교합니다. 조건 차이와 반례를 기록하며 인과·성과를 확정하지 않습니다."
        : "단일 자료 본문 분석",
    hash: hash(""),
    model: c.model,
    promptId: prompt.id,
    usage: null,
    cost: null,
    unknownReason: "실행 전 · 청구 미확인",
    versionIds: versions,
    coverage: {
      selected: versions.length,
      successful: 0,
      failed: 0,
      excluded: 0,
    },
    metrics: [],
    limitations:
      "공개 본문만 분석 · 사진/유입/예약/매출 미확인 · 비교는 각 글의 첫 관찰/발췌에 한정, 팀 검토 필요",
  });
  const report = s.reports.find((x) => x.id === reportId)!;
  report.hash = hash(report.original);
  event(s, rid, "분석 대기열 등록", actor);
  return { id: rid };
}
export function finalize(s: State, r: Run) {
  const synthesis = r.attempts.find(
    (a) => a.versionId === SYNTHESIS && a.status === "pending",
  );
  const sources = r.attempts.filter((a) => a.versionId !== SYNTHESIS);
  if (
    synthesis &&
    sources.every((a) => ["done", "failed"].includes(a.status)) &&
    sources.some((a) => a.status === "failed")
  ) {
    synthesis.status = "failed";
    synthesis.error = "원문 분석 실패를 먼저 복구해야 비교할 수 있습니다.";
  }

  const done = r.attempts.filter((a) => a.status === "done").length,
    failed = r.attempts.filter((a) => a.status === "failed").length;
  const report = s.reports.find((x) => x.id === r.reportId)!;
  report.coverage.successful = r.attempts.filter(
    (a) => a.versionId !== SYNTHESIS && a.status === "done",
  ).length;
  report.coverage.failed = r.attempts.filter(
    (a) => a.versionId !== SYNTHESIS && a.status === "failed",
  ).length;
  const calls = r.calls || [];
  const usage = calls
    .filter((a) => a.usage)
    .reduce(
      (sum, a) => ({
        input: sum.input + a.usage!.input,
        output: sum.output + a.usage!.output,
      }),
      { input: 0, output: 0 },
    );
  report.usage = calls.some((a) => a.usage) ? usage : null;
  report.cost = calls.some((a) => a.cost !== null)
    ? calls.reduce((sum, a) => sum + (a.cost || 0), 0)
    : null;
  report.unknownReason = calls.some((a) => a.uncertain)
    ? "청구 미확정 요청 포함. 비용은 확인된 사용량의 추정치만 합산."
    : "비용은 설정 단가와 보고된 사용량으로 계산한 추정치.";
  if (r.status === "cancelled") return;
  if (r.attempts.some((a) => ["pending", "running"].includes(a.status))) return;
  r.status =
    done === r.attempts.length ? "completed" : done ? "partial" : "failed";
  report.completedAt = now();
}
export function claim(s: State, time = Date.now()) {
  s.workerHeartbeat = now();
  for (const r of s.runs)
    for (const a of r.attempts) {
      if (a.status === "running" && a.leaseUntil < time) {
        a.status = "failed";
        a.uncertain = true;
        a.error = "작업 임대 만료 · 원격 청구 결과 미확정";
        const record = r.calls.find((c) => c.token === a.token);
        if (record) {
          record.uncertain = true;
          record.status = "lease_expired";
          record.endedAt = now();
        }
        a.token = null;
        finalize(s, r);
      }
    }
  for (const old of s.runs.filter(
    (r) => r.createdAt.slice(0, 7) !== now().slice(0, 7),
  )) {
    for (const a of old.attempts.filter((a) => a.status === "pending")) {
      a.status = "failed";
      a.error = "이전 달 예약은 새 분석으로 실행하세요.";
    }
    finalize(s, old);
  }
  for (const run of s.runs) {
    const synthesis = run.attempts.find(
      (a) => a.versionId === SYNTHESIS && a.status === "pending",
    );
    if (
      synthesis &&
      run.attempts
        .filter((a) => a.versionId !== SYNTHESIS)
        .every((a) => ["done", "failed"].includes(a.status)) &&
      run.attempts.some(
        (a) => a.versionId !== SYNTHESIS && a.status === "failed",
      )
    ) {
      synthesis.status = "failed";
      synthesis.error = "원문 분석 실패를 먼저 복구해야 비교할 수 있습니다.";
      finalize(s, run);
    }
  }
  const r = s.runs.find(
    (r) =>
      ["queued", "running"].includes(r.status) &&
      r.attempts.some((a) => a.status === "pending"),
  );
  if (!r) return null;
  // Only one remote call at a time across all runs.
  if (s.runs.some((r) => r.attempts.some((a) => a.status === "running")))
    return null;
  const a = r.attempts.find((a) => a.status === "pending")!;
  const source = s.versions.find((v) => v.id === a.versionId);
  a.inputSnapshot =
    a.versionId === SYNTHESIS
      ? comparisonInput(s, r)
      : providerInput(r.promptText, r.projectSnapshot, source!);
  if (Buffer.byteLength(a.inputSnapshot) > maxInputBytes) {
    a.status = "failed";
    a.error = "비교 입력 크기 한도 초과";
    finalize(s, r);
    return null;
  }
  a.status = "running";
  a.token = id();
  a.leaseUntil = time + 90_000;
  a.tries++;
  r.status = "running";
  r.calls.push({
    token: a.token,
    versionId: a.versionId,
    startedAt: now(),
    endedAt: null,
    usage: null,
    cost: null,
    uncertain: true,
    status: "running",
  });
  return {
    run: structuredClone(r),
    attempt: structuredClone(a),
    version: structuredClone(source || null),
  };
}
export const outputSchema = z
  .object({
    findings: z
      .array(
        z
          .object({
            title: z.string().max(300),
            detail: z.string().max(1500),
            kind: z.enum(["observation", "interpretation", "hypothesis"]),
            quote: z.string().min(1).max(3000),
            limitations: z.string().max(1000),
            alternatives: z.string().max(1000),
          })
          .strict(),
      )
      .max(5),
  })
  .strict();
export function complete(
  s: State,
  runId: string,
  attemptId: string,
  token: string,
  result: { output: unknown; input: number; outputTokens: number } | null,
  error?: string,
) {
  const r = s.runs.find((r) => r.id === runId),
    a = r?.attempts.find((a) => a.id === attemptId);
  if (!r || !a || a.token !== token || a.status !== "running") return false;
  const record = r.calls.find((c) => c.token === token)!;
  record.endedAt = now();
  a.token = null;
  a.leaseUntil = 0;
  if (!result) {
    a.status = "failed";
    a.uncertain = true;
    a.error = error || "원격 호출 결과 미확인";
    record.status = "failed";
    record.uncertain = true;
    finalize(s, r);
    return true;
  }
  a.usage = { input: result.input, output: result.outputTokens };
  a.cost =
    (result.input * r.rates.input + result.outputTokens * r.rates.output) / 1e6;
  a.uncertain = false;
  record.usage = a.usage;
  record.cost = a.cost;
  record.uncertain = false;
  record.status = "responded";
  if (r.status === "cancelled") {
    a.status = "failed";
    a.error = "취소 후 도착한 결과는 저장하지 않았습니다.";
    finalize(s, r);
    return true;
  }
  try {
    if (a.versionId === SYNTHESIS) {
      const findings = comparisonFindings(
        s,
        r,
        result.output,
        a.inputSnapshot!,
      );
      s.findings.push(...findings);
      a.status = "done";
      a.error = null;
      finalize(s, r);
      return true;
    }
    const parsed = outputSchema.parse(result.output);
    const v = s.versions.find((v) => v.id === a.versionId)!;
    const findings = parsed.findings.map((f) => {
      const start = v.text.indexOf(f.quote);
      if (start !== v.text.lastIndexOf(f.quote))
        throw Error("중복 문구입니다. 유일한 문맥 인용이 필요합니다.");
      const evidence = {
        versionId: v.id,
        hash: v.hash,
        quote: f.quote,
        start,
        end: start + f.quote.length,
      };
      validateEvidence(s, evidence, r.versionIds);
      const unsupported =
        /조회수|유입|전환율|예약률|매출|클릭률|검색\s*순위|상위\s*노출|시각적|사진\s*품질/.test(
          f.title + " " + f.detail,
        );
      return {
        id: id(),
        reportId: r.reportId,
        title: f.title,
        detail: f.detail,
        kind: unsupported ? ("hypothesis" as const) : f.kind,
        evidence: [evidence],
        unresolved: unsupported
          ? ["성과·시각 관련 주장: 공개 본문 외 추가 검증 필요"]
          : [],
        limitations: f.limitations,
        alternatives: f.alternatives,
        sampleSize: 1,
        denominator: r.versionIds.length,
        comparison: "자료별 추출 · 비교 조건 통제 전",
        period: null,
        review: "unreviewed" as const,
      };
    });
    s.findings.push(...findings);
    a.status = "done";
    a.error = null;
  } catch {
    a.status = "failed";
    a.error = "출력 형식 또는 원문 인용 검증 실패 · 결과 미반영";
  }
  finalize(s, r);
  return true;
}
export function cancel(s: State, id: string, actor: string) {
  const r = s.runs.find((r) => r.id === id);
  if (!r || !["queued", "running"].includes(r.status))
    throw Error("취소할 실행이 없습니다.");
  r.status = "cancelled";
  for (const a of r.attempts)
    if (a.status === "pending") {
      a.status = "failed";
      a.error = "실행 전 취소";
    }
  finalize(s, r);
  event(s, id, "분석 취소", actor);
}
export function retry(s: State, id: string, actor: string, c: AIConfig) {
  const r = s.runs.find((r) => r.id === id);
  if (!r || !["failed", "partial"].includes(r.status))
    throw Error("재시도할 실행이 없습니다.");
  if (r.createdAt.slice(0, 7) !== now().slice(0, 7))
    throw Error("이전 달 실행은 새로운 분석으로 시작하세요.");
  if (
    r.attempts.some(
      (a) => a.versionId !== SYNTHESIS && a.status === "failed" && a.tries >= 2,
    )
  )
    throw Error("원문 재시도 한도 초과입니다. 새 분석으로 시작하세요.");
  const failed = r.attempts.filter((a) => a.status === "failed" && a.tries < 2);
  if (!failed.length) throw Error("자료별 최대 2회 호출 한도입니다.");
  const amount = failed.length * r.unitReservation;
  if (
    r.attempts.reduce((n, a) => n + a.reserved, 0) + amount >
      Math.min(r.budget, c.run) ||
    monthReserved(s) + amount > c.monthly
  )
    throw Error("재시도 예약 비용이 예산을 초과합니다.");
  for (const a of failed) {
    a.status = "pending";
    a.reserved += r.unitReservation;
    a.error = null;
  }
  r.status = "queued";
  event(s, id, "실패 자료 재시도 · 이전 청구 위험 유지", actor);
}
