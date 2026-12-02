"use client";
import { intentKey, confirmIntent } from "@/lib/run-intent";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  ArrowUpRight,
  ArrowRight,
  BookOpen,
  Check,
  ChevronRight,
  ClipboardList,
  FileText,
  FolderOpen,
  LayoutDashboard,
  LogOut,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  X,
  Download,
  Quote,
  LoaderCircle,
} from "lucide-react";
import type {
  State,
  Source,
  Finding,
  Knowledge,
  Project,
  Report,
} from "@/lib/model";
type Payload = {
  state: State;
  member: { name: string; role: string };
  local: boolean;
  aiConfigured: boolean;
  workerConfigured: boolean;
};
const groups = {
  external_restaurant: "외부 맛집",
  external_beauty: "외부 뷰티",
  owner: "내 블로그",
};
const reviews = {
  unreviewed: "검토 전",
  accepted: "승인",
  deferred: "보류",
  rejected: "기각",
};
const nav = [
  ["home", "워크스페이스", LayoutDashboard],
  ["sources", "자료함", FolderOpen],
  ["research", "조사 & 프롬프트", Sparkles],
  ["results", "발견 & 검토", ClipboardList],
  ["knowledge", "지식 라이브러리", BookOpen],
  ["settings", "운영 관리", Settings],
] as const;
const fmt = (d: string) => new Date(d).toLocaleDateString("ko-KR");
export default function Dashboard() {
  const [data, setData] = useState<Payload | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [toast, setToast] = useState(""),
    [page, setPage] = useState("home"),
    [search, setSearch] = useState(""),
    [group, setGroup] = useState("external_restaurant"),
    [modal, setModal] = useState<string | null>(null),
    [detail, setDetail] = useState<
      Source | Finding | Knowledge | Report | null
    >(null),
    [busy, setBusy] = useState(false),
    [activeProject, setActiveProject] = useState(""),
    [selected, setSelected] = useState<string[]>([]),
    [promptId, setPromptId] = useState(""),
    [importRaw, setImportRaw] = useState(""),
    [preview, setPreview] = useState<Record<string, number> | null>(null),
    [importMode, setImportMode] = useState("source"),
    [draft, setDraft] = useState({
      url: "",
      title: "",
      text: "",
      group: "external_restaurant",
      format: "text",
    }),
    [editingProject, setEditingProject] = useState<Project | null>(null);
  async function refresh() {
    const r = await fetch("/api/workspace", { cache: "no-store" });
    const d = await r.json();
    if (!r.ok) {
      setData(null);
      throw Error(d.error);
    }
    setData((previous) => {
      if (previous) {
        d.state.versions = d.state.versions.map(
          (v: State["versions"][number]) =>
            previous.state.versions.find((x) => x.id === v.id && x.text) || v,
        );
      }
      return d;
    });
    return d as Payload;
  }
  useEffect(() => {
    refresh()
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 5000);
    return () => clearTimeout(t);
  }, [toast]);
  async function request(body: unknown, endpoint = "/api/workspace") {
    const r = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const d = await r.json();
    if (!r.ok) throw Error(d.error);
    return d;
  }
  async function act(body: unknown, message = "저장했습니다.") {
    setBusy(true);
    setError("");
    try {
      const r = await request(body);
      await refresh();
      setToast(message);
      return r;
    } catch (e) {
      setError((e as Error).message);
      return null;
    } finally {
      setBusy(false);
    }
  }
  const [matches, setMatches] = useState<
      { id: string; snippet: string }[] | null
    >(null),
    [visibleCount, setVisibleCount] = useState(100);
  useEffect(() => {
    setVisibleCount(100);
    setMatches(null);
    if (page !== "sources" || !search) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch(
        "/api/workspace?search=" +
          encodeURIComponent(search) +
          "&group=" +
          group,
        { signal: controller.signal },
      )
        .then(async (r) => {
          const d = await r.json();
          if (!r.ok) throw Error(d.error);
          setMatches(d.matches);
        })
        .catch((e) => {
          if (e.name !== "AbortError") setError(e.message);
        });
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [search, group, page]);
  const [captureKey, setCaptureKey] = useState("source-1");
  useEffect(() => setCaptureKey(crypto.randomUUID()), []);
  const [estimate, setEstimate] = useState<{
    reservation: number;
    remaining: number;
    model: string;
    versionIds: string[];
    projectSnapshot: Record<string, string>;
    sourceCount: number;
    inputBound: number;
    runLimit: number;
  } | null>(null);
  useEffect(() => setEstimate(null), [activeProject, promptId, selected]);
  const state = data?.state;
  function open(name: string) {
    setError("");
    setModal(name);
    setPreview(null);
  }
  async function inspect(item: Source | Finding | Knowledge | Report) {
    setBusy(true);
    try {
      const r = await fetch(
        "/api/workspace?detail=" + encodeURIComponent(item.id),
      );
      const d = await r.json();
      if (!r.ok) throw Error(d.error);
      setData((previous) =>
        previous
          ? {
              ...previous,
              state: {
                ...previous.state,
                versions: previous.state.versions.map(
                  (v) =>
                    d.versions.find(
                      (x: State["versions"][number]) => x.id === v.id,
                    ) || v,
                ),
              },
            }
          : previous,
      );
      setDetail(d.report || item);
      open("detail");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function close() {
    setModal(null);
    setDetail(null);
    setError("");
  }
  function go(p: string) {
    setPage(p);
    setSearch("");
    setDetail(null);
  }
  const external =
    state?.sources.filter((s) => s.group === "external_restaurant") || [];
  const pending =
    state?.findings.filter((f) => f.review === "unreviewed") || [];
  function importPayload() {
    if (importMode === "json") {
      const parsed = JSON.parse(importRaw);
      if (parsed.report && activeProject) parsed.projectId = activeProject;
      return parsed;
    }
    if (importMode === "report")
      return {
        schemaVersion: 1,
        projectId: activeProject,
        sources: [],
        report: {
          title: draft.title,
          original: draft.text,
          findings: [],
          limitations: "자유 형식 보고서: 인용 연결 및 구조화 전입니다.",
        },
      };
    return { schemaVersion: 1, sources: [{ key: captureKey, ...draft }] };
  }
  async function previewImport() {
    setBusy(true);
    setError("");
    try {
      setPreview(
        await request({ action: "preview", payload: importPayload() }),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function commitImport() {
    const result = await act(
      { action: "import", payload: importPayload() },
      "자료를 가져왔습니다. 동일한 내용은 중복 저장하지 않습니다.",
    );
    if (result) {
      close();
      setDraft({
        url: "",
        title: "",
        text: "",
        group: "external_restaurant",
        format: "text",
      });
      setImportRaw("");
      setCaptureKey(crypto.randomUUID());
    }
  }
  async function fileRead(file?: File) {
    if (!file) return;
    if (file.size > 3_000_000) {
      setError("3MB 이하의 파일을 선택하세요.");
      return;
    }
    const text = await file.text();
    setPreview(null);
    if (file.name.endsWith(".json")) {
      setImportMode("json");
      setImportRaw(text);
    } else
      setDraft({
        ...draft,
        title: draft.title || file.name,
        text,
        format: file.name.endsWith(".html") ? "html" : "text",
      });
  }
  const form = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    return Object.fromEntries(new FormData(e.currentTarget));
  };
  if (loading)
    return (
      <div className="splash">
        <span className="brandmark">h.</span>
        <LoaderCircle className="spin" />
        <p>작업 공간을 열고 있어요.</p>
      </div>
    );
  if (!data)
    return (
      <div className="login">
        <div>
          <span className="eyebrow">PRIVATE RESEARCH WORKSPACE</span>
          <h1>
            좋은 발견은
            <br />
            좋은 근거에서.
          </h1>
          <p>
            우리 셋의 자료와 생각을 모으는
            <br />
            콘텐츠 리서치에 오신 것을 환영해요.
          </p>
          <span className="login-foot">
            콘텐츠 리서치 <span>●</span> 초대 멤버 전용
          </span>
        </div>
        <form
          className="login-card"
          onSubmit={async (e) => {
            const payload = form(e);
            setBusy(true);
            try {
              await request(payload, "/api/auth");
              await refresh();
              setError("");
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <ShieldCheck size={32} />
          <h2>작업 공간 로그인</h2>
          <p>운영자가 등록한 계정으로 접속하세요.</p>
          <label>
            이메일
            <input type="email" name="email" required autoComplete="username" />
          </label>
          <label>
            비밀번호
            <input
              type="password"
              name="password"
              required
              autoComplete="current-password"
            />
          </label>
          {error && (
            <div role="alert" className="error">
              {error}
            </div>
          )}
          <button className="primary" disabled={busy}>
            로그인 <ArrowRight size={16} />
          </button>
          <small>공개 회원가입은 제공하지 않습니다.</small>
        </form>
      </div>
    );
  const s = state!;
  const filteredSources = s.sources.filter(
    (x) =>
      x.group === group && (!search || !!matches?.some((m) => m.id === x.id)),
  );
  const project = s.projects.find((p) => p.id === activeProject);
  function notes(targetId: string) {
    return (
      <section className="notes">
        <h3>팀 메모</h3>
        {s.notes
          .filter((n) => n.targetId === targetId)
          .map((n) => (
            <div className="note" key={n.id}>
              <small>
                {n.author} · {fmt(n.createdAt)}
              </small>
              <p>{n.text}</p>
            </div>
          ))}
        <form
          onSubmit={async (e) => {
            const el = e.currentTarget;
            const f = form(e);
            if (await act({ action: "note", targetId, text: f.text }))
              el.reset();
          }}
        >
          <textarea
            name="text"
            placeholder="추가로 확인할 점이나 다른 해석을 남겨주세요."
            required
            maxLength={5000}
          />
          <button className="secondary" disabled={busy}>
            메모 남기기
          </button>
        </form>
      </section>
    );
  }
  function findingCard(f: Finding) {
    return (
      <article className="finding-card" key={f.id}>
        <div className="row">
          <span className={`badge ${f.review === "accepted" ? "green" : ""}`}>
            {reviews[f.review]}
          </span>
          <span className="muted">
            {f.kind === "hypothesis"
              ? "가설"
              : f.kind === "interpretation"
                ? "해석"
                : "관찰"}
          </span>
        </div>
        <button
          className="text-title"
          onClick={() => {
            void inspect(f);
          }}
        >
          {f.title}
          <ArrowUpRight size={18} />
        </button>
        <p>{f.detail}</p>
        <div className="row muted">
          <Quote size={15} /> 근거 {f.evidence.length}개 · 미해결{" "}
          {f.unresolved.length}개
        </div>
      </article>
    );
  }
  return (
    <div className="app">
      <aside className="sidebar">
        <a
          className="brand"
          href="#"
          onClick={(e) => {
            e.preventDefault();
            go("home");
          }}
        >
          <span className="brandmark">h.</span>
          <span>
            콘텐츠 리서치<small>PRIVATE WORKSPACE</small>
          </span>
        </a>
        <div className="workspace-label">
          <span className="dot" /> 우리의 리서치 노트{" "}
          <span className="badge">3인</span>
        </div>
        <nav>
          {nav.map(([key, label, Icon]) => (
            <button
              key={key}
              onClick={() => go(key)}
              className={page === key ? "active" : ""}
            >
              <Icon size={19} />
              {label}
              {key === "results" && pending.length > 0 && (
                <span className="nav-count">{pending.length}</span>
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="scope-note">
            <ShieldCheck size={20} />
            <p>
              근거는 명확하게.
              <br />
              <span>모르는 것은 모르는 채로.</span>
            </p>
          </div>
          <button onClick={() => go("settings")} className="profile">
            <span className="avatar">
              {data.local ? "L" : data.member.name.slice(0, 1)}
            </span>
            <span>
              {data.member.name}
              <small>{data.local ? "로컬 미리보기" : "비공개 공유 공간"}</small>
            </span>
            <ChevronRight size={16} />
          </button>
        </div>
      </aside>
      <main>
        <header className="topbar">
          <span>
            워크스페이스 <ChevronRight size={13} />{" "}
            <b>{nav.find((n) => n[0] === page)?.[1]}</b>
          </span>
          <div className="row">
            <span className="privacy">
              <ShieldCheck size={14} />
              {data.local ? "로컬 · 협업 미검증" : "멤버 전용"}
            </span>
            <button
              className="icon-button"
              title="로그아웃"
              onClick={async () => {
                await fetch("/api/auth", { method: "DELETE" });
                setData(null);
              }}
            >
              <LogOut size={17} />
            </button>
          </div>
        </header>
        <div className="content">
          {error && !modal && (
            <div role="alert" className="error">
              {error}
            </div>
          )}
          {page === "home" && (
            <>
              <div className="page-heading">
                <div>
                  <span className="eyebrow">RESEARCH, WITH EVIDENCE</span>
                  <h1>
                    흩어진 자료를,
                    <br className="mobile" /> 쓸모 있는 발견으로.
                  </h1>
                  <p>맛집 블로그를 읽고, 비교하고, 우리만의 지식을 쌓아요.</p>
                </div>
                <button className="primary" onClick={() => open("import")}>
                  <Plus size={17} /> 자료 가져오기
                </button>
              </div>
              <div className="stats">
                {[
                  [
                    "외부 맛집 자료",
                    external.length,
                    "새로운 조사를 시작할 자료",
                  ],
                  ["검토할 발견", pending.length, "근거와 해석을 함께 확인"],
                  [
                    "쌓인 지식",
                    s.knowledge.filter((k) => !k.supersededBy).length,
                    "기존 지침과 팀의 발견",
                  ],
                  [
                    "보관 중인 자료",
                    s.sources.length,
                    "내 블로그 · 외부 뷰티 포함",
                  ],
                ].map(([label, count, sub], i) => (
                  <div className="stat" key={label}>
                    <span>{label}</span>
                    <strong>
                      {count}
                      <small>{i === 1 ? "건" : "개"}</small>
                    </strong>
                    <p>{sub}</p>
                  </div>
                ))}
              </div>
              <div className="home-grid">
                <section className="start-card">
                  <div className="row">
                    <span className="pill">FOCUS 01</span>
                    <span className="muted">맛집 리서치</span>
                  </div>
                  <h2>
                    사람들은 맛집 후기에서
                    <br />
                    무엇을 알고 싶을까요?
                  </h2>
                  <p>
                    메뉴와 가격부터 대기, 주차, 방문 맥락까지.
                    <br />
                    실제 글에서 확인할 수 있는 정보부터 모아보세요.
                  </p>
                  <div className="workflow">
                    <span>01 자료 모으기</span>
                    <ArrowRight size={14} />
                    <span>02 근거 검토</span>
                    <ArrowRight size={14} />
                    <span>03 지식으로</span>
                  </div>
                  <button
                    className="primary"
                    onClick={() => {
                      setEditingProject(null);
                      open("project");
                    }}
                  >
                    새 조사 만들기 <ArrowUpRight size={17} />
                  </button>
                  <div className="abstract">
                    <div />
                    <div />
                    <div />
                    <Quote size={54} />
                  </div>
                </section>
                <section className="panel">
                  <div className="section-title">
                    <h2>조사 현황</h2>
                    <button onClick={() => go("research")}>
                      전체 보기 <ArrowRight size={14} />
                    </button>
                  </div>
                  {s.projects.length ? (
                    s.projects
                      .slice(-3)
                      .reverse()
                      .map((p) => (
                        <button
                          className="project-row"
                          key={p.id}
                          onClick={() => {
                            setActiveProject(p.id);
                            go("research");
                          }}
                        >
                          <span className="file-icon">
                            <FolderOpen size={18} />
                          </span>
                          <span>
                            <b>{p.title}</b>
                            <small>
                              {p.region || "지역 미정"} ·{" "}
                              {p.purpose || "목적 미정"}
                            </small>
                          </span>
                          <ChevronRight size={16} />
                        </button>
                      ))
                  ) : (
                    <div className="empty compact">
                      <FolderOpen size={28} />
                      <h3>첫 조사를 기다리고 있어요</h3>
                      <p>
                        지역과 방문 목적을 정하면
                        <br />
                        비교할 기준이 선명해져요.
                      </p>
                    </div>
                  )}
                </section>
              </div>
              <div className="home-grid bottom">
                <section>
                  <div className="section-title">
                    <h2>함께 검토할 발견</h2>
                    <button onClick={() => go("results")}>
                      모두 보기 <ArrowRight size={14} />
                    </button>
                  </div>
                  {pending.length ? (
                    <div className="cards">
                      {pending.slice(0, 2).map(findingCard)}
                    </div>
                  ) : (
                    <div className="empty horizontal">
                      <Quote size={27} />
                      <div>
                        <h3>아직 등록된 발견이 없어요</h3>
                        <p>
                          조사 결과를 가져오면 원문과 함께 검토할 수 있어요.
                        </p>
                      </div>
                      <button
                        className="secondary"
                        onClick={() => {
                          setImportMode("report");
                          open("import");
                        }}
                      >
                        결과 가져오기
                      </button>
                    </div>
                  )}
                </section>
                <section className="principle">
                  <span className="eyebrow">OUR RESEARCH PRINCIPLE</span>
                  <h3>많이 쓰는 주제 ≠ 실제 독자 수요</h3>
                  <p>
                    공개 본문으로 알 수 있는 것과
                    <br />
                    성과 데이터가 필요한 것을 구분합니다.
                  </p>
                  <button onClick={() => go("knowledge")}>
                    분석 원칙 읽기 <ArrowUpRight size={15} />
                  </button>
                </section>
              </div>
            </>
          )}
          {page === "sources" && (
            <>
              <div className="page-heading">
                <div>
                  <span className="eyebrow">SOURCE LIBRARY</span>
                  <h1>자료함</h1>
                  <p>원문은 보존하고, 근거는 정확하게 연결합니다.</p>
                </div>
                <button
                  className="primary"
                  onClick={() => {
                    setImportMode("source");
                    open("import");
                  }}
                >
                  <Plus size={17} /> 자료 가져오기
                </button>
              </div>
              <div className="toolbar">
                <div className="tabs">
                  {Object.entries(groups).map(([key, label]) => (
                    <button
                      className={key === group ? "selected" : ""}
                      key={key}
                      onClick={() => {
                        setGroup(key);
                        setSearch("");
                      }}
                    >
                      {label}
                      <span>
                        {s.sources.filter((x) => x.group === key).length}
                      </span>
                    </button>
                  ))}
                </div>
                <SearchField value={search} change={setSearch} />
              </div>
              {group === "owner" && (
                <div className="info">
                  운영자 글은 외부 맛집 분석에서 제외됩니다. 전체 391개 · 본문
                  390개 · 접근 불가 1개. 사진과 성과는 검증하지 않았습니다.
                </div>
              )}
              {filteredSources.length ? (
                <div className="source-list">
                  <div className="table-head">
                    <span>자료 / 작성자</span>
                    <span>본문 상태</span>
                    <span>버전</span>
                    <span />
                  </div>
                  {filteredSources.slice(0, visibleCount).map((x) => (
                    <button
                      className="source-row"
                      key={x.id}
                      onClick={() => {
                        void inspect(x);
                      }}
                    >
                      <span className="row">
                        <span className="file-icon">
                          <FileText size={18} />
                        </span>
                        <span>
                          <b>{x.title}</b>
                          <small>
                            {x.author || "작성자 미입력"} ·{" "}
                            {x.region || groups[x.group]}
                          </small>
                          {matches?.find((m) => m.id === x.id)?.snippet && (
                            <small>
                              {matches.find((m) => m.id === x.id)!.snippet}
                            </small>
                          )}
                        </span>
                      </span>
                      <span
                        className={`badge ${x.status === "ok" ? "green" : "orange"}`}
                      >
                        {x.status === "ok" ? "본문 확보" : "접근 불가"}
                      </span>
                      <span className="muted">{x.versions.length}</span>
                      <ArrowUpRight size={17} />
                    </button>
                  ))}
                  {filteredSources.length > visibleCount && (
                    <button
                      className="secondary"
                      onClick={() => setVisibleCount((v) => v + 100)}
                    >
                      더 보기 ({visibleCount}/{filteredSources.length})
                    </button>
                  )}
                </div>
              ) : (
                <Empty
                  title="아직 맛집 자료가 없어요"
                  text="조사 중인 글의 URL과 본문을 등록하거나, 결과 파일을 가져오세요."
                  action={() => open("import")}
                  label="첫 자료 가져오기"
                />
              )}
            </>
          )}
          {page === "research" && (
            <>
              <div className="page-heading">
                <div>
                  <span className="eyebrow">RESEARCH STUDIO</span>
                  <h1>조사 & 프롬프트</h1>
                  <p>조사 조건과 자료, 프롬프트를 함께 기록합니다.</p>
                </div>
                <button
                  className="primary"
                  onClick={() => {
                    setEditingProject(null);
                    open("project");
                  }}
                >
                  <Plus size={17} /> 새 조사
                </button>
              </div>
              <div className="research-grid">
                <section className="panel">
                  <h2>진행할 조사</h2>
                  <label>
                    조사 선택
                    <select
                      aria-label="조사 선택"
                      value={activeProject}
                      onChange={(e) => setActiveProject(e.target.value)}
                    >
                      <option value="">조사를 선택하세요</option>
                      {s.projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title}
                        </option>
                      ))}
                    </select>
                  </label>
                  {project && (
                    <div className="project-detail">
                      <h3>{project.title}</h3>
                      <small>조사 ID: {project.id}</small>
                      <p>
                        {project.region || "지역 미정"} /{" "}
                        {project.purpose || "방문 목적 미정"} /{" "}
                        {project.period || "기간 미정"}
                      </p>
                      <button
                        className="secondary"
                        onClick={() => {
                          setEditingProject(project);
                          open("project");
                        }}
                      >
                        조건 수정
                      </button>
                    </div>
                  )}
                  <label>
                    프롬프트 버전
                    <select
                      aria-label="프롬프트 버전"
                      value={promptId}
                      onChange={(e) => setPromptId(e.target.value)}
                    >
                      <option value="">버전을 선택하세요</option>
                      {s.prompts.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title} · {fmt(p.createdAt)}{" "}
                          {p.supersededBy ? "(이전 버전)" : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                  {promptId && (
                    <details>
                      <summary>프롬프트 내용 보기</summary>
                      <pre>
                        {s.prompts.find((p) => p.id === promptId)?.text}
                      </pre>
                    </details>
                  )}
                  <button className="secondary" onClick={() => open("prompt")}>
                    프롬프트 새 버전
                  </button>
                  <hr />
                  <h3>
                    분석 대상{" "}
                    <span className="muted">{selected.length}/10</span>
                  </h3>
                  <p className="muted">외부 맛집 본문만 선택할 수 있습니다.</p>
                  {external
                    .filter((x) => x.status === "ok")
                    .map((x) => (
                      <label className="checkbox" key={x.id}>
                        <input
                          type="checkbox"
                          checked={selected.includes(x.id)}
                          onChange={(e) =>
                            setSelected(
                              e.target.checked
                                ? [...selected, x.id]
                                : selected.filter((v) => v !== x.id),
                            )
                          }
                        />
                        {x.title}
                      </label>
                    ))}
                  {!external.length && (
                    <p className="info">
                      자료함에서 외부 맛집 글을 먼저 등록하세요.
                    </p>
                  )}
                  <section className="info">
                    <h3>ChatGPT · Codex에서 분석하기</h3>
                    <p>
                      ① 요청 파일 다운로드 → ② 이 대화에 첨부해 분석 요청 → ③
                      결과 JSON 가져오기
                    </p>
                    <p>
                      별도 API 연결 없이 사용할 수 있어요. 선택한 본문·조사
                      조건·프롬프트가 파일에 포함됩니다. 다운로드만으로 AI에
                      전송되지는 않습니다.
                    </p>
                    <div className="row wrap">
                      <button
                        className="primary"
                        disabled={
                          busy ||
                          !activeProject ||
                          !promptId ||
                          !selected.length ||
                          selected.length > 10
                        }
                        onClick={async () => {
                          setBusy(true);
                          setError("");
                          try {
                            const response = await fetch("/api/workspace", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                action: "export-analysis",
                                projectId: activeProject,
                                promptId,
                                sourceIds: selected,
                              }),
                            });
                            if (!response.ok) {
                              const error = await response.json();
                              throw Error(error.error);
                            }
                            const blob = await response.blob(),
                              url = URL.createObjectURL(blob),
                              a = document.createElement("a");
                            a.href = url;
                            a.download =
                              response.headers
                                .get("content-disposition")
                                ?.match(/filename="([^"]+)"/)?.[1] ||
                              "analysis-request.json";
                            document.body.appendChild(a);
                            a.click();
                            a.remove();
                            setTimeout(() => URL.revokeObjectURL(url), 1000);
                            setToast(
                              "요청 파일을 이 대화에 첨부해 분석을 요청하세요.",
                            );
                          } catch (e) {
                            setError((e as Error).message);
                          } finally {
                            setBusy(false);
                          }
                        }}
                      >
                        <Download size={16} /> 분석 요청 패키지 내보내기
                      </button>
                      <button
                        className="secondary"
                        onClick={() => {
                          setImportMode("json");
                          open("import");
                        }}
                      >
                        분석 결과 JSON 가져오기
                      </button>
                    </div>
                  </section>
                  <h3>
                    API 자동 분석 <span className="muted">선택 기능</span>
                  </h3>
                  <button
                    className="secondary"
                    disabled={
                      busy ||
                      !data.aiConfigured ||
                      !activeProject ||
                      !promptId ||
                      !selected.length
                    }
                    onClick={async () => {
                      setBusy(true);
                      setError("");
                      try {
                        setEstimate(
                          await request({
                            action: "estimate",
                            projectId: activeProject,
                            promptId,
                            sourceIds: selected,
                          }),
                        );
                      } catch (e) {
                        setEstimate(null);
                        setError((e as Error).message);
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    분석 비용 확인
                  </button>
                  {estimate && (
                    <div className="info">
                      {estimate.sourceCount}개 원문{" "}
                      {estimate.sourceCount >= 2 ? "+ 비교 1회" : ""} ·{" "}
                      {estimate.model}
                      <br />
                      상한 예약 ${estimate.reservation.toFixed(4)} · 월 잔여 $
                      {estimate.remaining.toFixed(4)}
                      <br />
                      실제 청구 예상액과 다릅니다. 실행 시 예산·원문 버전을 다시
                      검사합니다.
                    </div>
                  )}
                  <button
                    className="primary"
                    disabled={
                      busy ||
                      !data.aiConfigured ||
                      !activeProject ||
                      !promptId ||
                      !selected.length ||
                      !estimate
                    }
                    onClick={async () => {
                      const signature = JSON.stringify([
                        activeProject,
                        promptId,
                        [...estimate!.versionIds].sort(),
                        estimate!.projectSnapshot,
                        estimate!.model,
                      ]);
                      const key = intentKey(sessionStorage, signature, () =>
                        crypto.randomUUID(),
                      );
                      const r = await act(
                        {
                          action: "run",
                          projectId: activeProject,
                          promptId,
                          sourceIds: selected,
                          requestKey: key,
                          expectedVersionIds: estimate!.versionIds,
                          expectedProjectSnapshot: estimate!.projectSnapshot,
                        },
                        "분석을 대기열에 등록했습니다.",
                      );
                      if (r) {
                        confirmIntent(sessionStorage, signature);
                        setEstimate(null);
                        go("research");
                      }
                    }}
                  >
                    <Sparkles size={16} /> 분석 실행
                  </button>
                  {!data.aiConfigured && (
                    <small className="connection">
                      AI 미연결 · 모델과 비용 한도 설정 후 사용할 수 있어요.
                    </small>
                  )}
                </section>
                <section>
                  <div className="section-title">
                    <h2>실행 기록</h2>
                    <button
                      onClick={() =>
                        refresh().catch((e) => setError(e.message))
                      }
                    >
                      새로고침
                    </button>
                  </div>
                  {s.runs.length ? (
                    s.runs
                      .slice()
                      .reverse()
                      .map((r) => (
                        <article className="panel run" key={r.id}>
                          <div className="row">
                            <b>
                              {
                                s.projects.find((p) => p.id === r.projectId)
                                  ?.title
                              }
                            </b>
                            <span className="badge">{r.status}</span>
                          </div>
                          <p>
                            {r.model} ·{" "}
                            {
                              r.attempts.filter((a) => a.status === "done")
                                .length
                            }
                            /{r.attempts.length} 작업 완료
                          </p>
                          {r.attempts
                            .filter((a) => a.error)
                            .map((a) => (
                              <p key={a.id} className="error">
                                {a.error}
                              </p>
                            ))}
                          <small>
                            상한 예약 $
                            {r.attempts
                              .reduce((v, a) => v + a.reserved, 0)
                              .toFixed(4)}{" "}
                            · 청구 미확인{" "}
                            {r.calls.filter((a) => a.uncertain).length}건
                          </small>
                          <div className="row">
                            {["queued", "running"].includes(r.status) && (
                              <button
                                className="secondary"
                                disabled={busy}
                                onClick={() =>
                                  act({ action: "cancel", id: r.id })
                                }
                              >
                                취소
                              </button>
                            )}
                            {["partial", "failed"].includes(r.status) && (
                              <button
                                className="secondary"
                                disabled={busy}
                                onClick={() =>
                                  act({ action: "retry", id: r.id })
                                }
                              >
                                실패 자료 재시도
                              </button>
                            )}
                          </div>
                        </article>
                      ))
                  ) : (
                    <Empty
                      title="아직 실행 기록이 없어요"
                      text="이미 조사한 결과는 AI 연결 없이도 가져올 수 있어요."
                    />
                  )}
                  <div className="info">
                    작업 실행기:{" "}
                    {data.workerConfigured ? "연결 설정 있음" : "미설정"}
                    <br />
                    마지막 호출:{" "}
                    {s.workerHeartbeat
                      ? new Date(s.workerHeartbeat).toLocaleString("ko-KR")
                      : "아직 없음"}
                    <br />
                    연결 설정만으로 실행이 보장되지는 않습니다.
                  </div>
                </section>
              </div>
            </>
          )}
          {page === "results" && (
            <>
              <div className="page-heading">
                <div>
                  <span className="eyebrow">FINDINGS & REVIEW</span>
                  <h1>발견 & 검토</h1>
                  <p>관찰과 해석을 구분하고, 원문으로 돌아가 확인하세요.</p>
                </div>
                <button
                  className="primary"
                  onClick={() => {
                    setImportMode("json");
                    open("import");
                  }}
                >
                  <Plus size={17} /> 조사 결과 가져오기
                </button>
              </div>
              {s.reports.length ? (
                <>
                  <div className="report-list">
                    {s.reports.map((r) => (
                      <button
                        className="panel report"
                        key={r.id}
                        onClick={() => {
                          void inspect(r);
                        }}
                      >
                        <span className="badge">
                          {r.origin === "imported"
                            ? "외부 조사 결과"
                            : "앱 분석"}
                        </span>
                        <h3>{r.title}</h3>
                        <p>
                          첨부 {r.coverage.selected} · 본문{" "}
                          {r.coverage.successful} · 실패 {r.coverage.failed}
                          <br />
                          외부 조사 후보{" "}
                          {r.studyCoverage?.candidates ?? "미확인"} · 제외{" "}
                          {r.studyCoverage?.excluded ?? "미확인"}
                        </p>
                        <small>
                          {r.model || "모델 미확인"} ·{" "}
                          {r.cost === null
                            ? "비용 미확인"
                            : `$${r.cost.toFixed(4)}`}
                        </small>
                      </button>
                    ))}
                  </div>
                  <div className="cards">{s.findings.map(findingCard)}</div>
                  {!s.findings.length && (
                    <div className="info">
                      원본 보고서를 보관했습니다. 아직 구조화된 발견은 없습니다.
                      인용을 연결하려면 JSON 형식의 조사 결과를 가져오세요.
                    </div>
                  )}
                </>
              ) : (
                <Empty
                  title="발견의 첫 페이지를 채워보세요"
                  text="조사 결과를 가져오면 확인된 인용과 미해결 근거를 나누어 볼 수 있습니다."
                  action={() => {
                    setImportMode("json");
                    open("import");
                  }}
                  label="조사 결과 가져오기"
                />
              )}
            </>
          )}
          {page === "knowledge" && (
            <>
              <div className="page-heading">
                <div>
                  <span className="eyebrow">KNOWLEDGE LIBRARY</span>
                  <h1>지식 라이브러리</h1>
                  <p>대화에서 정리한 원칙부터, 팀이 검토한 발견까지.</p>
                </div>
                <button className="primary" onClick={() => open("knowledge")}>
                  <Plus size={17} /> 지식 노트
                </button>
              </div>
              <div className="toolbar">
                <span className="muted">
                  {s.knowledge.filter((k) => !k.supersededBy).length}개의 문서 ·
                  승인된 발견도 한계와 출처를 유지합니다.
                </span>
                <SearchField value={search} change={setSearch} />
              </div>
              <div className="knowledge-grid">
                {s.knowledge
                  .filter((k) => !k.supersededBy)
                  .filter((k) =>
                    `${k.title} ${k.text}`
                      .toLowerCase()
                      .includes(search.toLowerCase()),
                  )
                  .map((k, i) => (
                    <button
                      className="knowledge-card"
                      key={k.id}
                      onClick={() => {
                        void inspect(k);
                      }}
                    >
                      <div className="row">
                        <span className="document-number">
                          {String(i + 1).padStart(2, "0")}
                        </span>
                        <ArrowUpRight size={18} />
                      </div>
                      <span className="eyebrow">
                        {k.kind === "guidance"
                          ? "GUIDE & CONTEXT"
                          : k.kind === "finding"
                            ? `FINDING · ${reviews[k.reviewStatus || "unreviewed"]}`
                            : "TEAM NOTE"}
                      </span>
                      <h3>{k.title}</h3>
                      <p>{k.text.replace(/[#|>*\[\]]/g, "").slice(0, 105)}…</p>
                      <small>
                        {k.createdBy} · {fmt(k.createdAt)}
                      </small>
                    </button>
                  ))}
              </div>
            </>
          )}
          {page === "settings" && (
            <>
              <div className="page-heading">
                <div>
                  <span className="eyebrow">WORKSPACE SETTINGS</span>
                  <h1>운영 관리</h1>
                  <p>연결 상태와 기록을 확인합니다.</p>
                </div>
              </div>
              <div className="research-grid">
                <section className="panel">
                  <h2>접근 & 연결</h2>
                  <Status
                    name="현재 모드"
                    value={
                      data.local ? "명시적 로컬 미리보기" : "Supabase 인증"
                    }
                  />
                  <Status
                    name="현재 사용자"
                    value={`${data.member.name} · ${data.member.role}`}
                  />
                  <Status
                    name="운영 계정"
                    value="운영자 1명 + 멤버 최대 2명 · 서버에서 등록"
                  />
                  <Status
                    name="AI 분석"
                    value={
                      data.aiConfigured
                        ? "설정 있음 · 실제 호출 별도 확인"
                        : "미연결"
                    }
                  />
                  <Status
                    name="작업 실행기"
                    value={
                      data.workerConfigured
                        ? "비밀키 설정 있음 · 호출 기록 확인 필요"
                        : "미설정"
                    }
                  />
                  <Status
                    name="성과 지표"
                    value="유입·예약·매출 데이터 미연결"
                  />
                  {data.local && (
                    <div className="info">
                      현재 화면은 실제 보관 자료를 사용하는 로컬 개발
                      모드입니다. 세 계정 인증과 배포된 공유 작업은 아직
                      검증하지 않았습니다.
                    </div>
                  )}
                </section>
                <section className="panel">
                  <h2>내보내기</h2>
                  <p>원문·근거·메모·검토 상태를 함께 보관하세요.</p>
                  <a className="secondary" href="/api/workspace?export=json">
                    <Download size={16} /> 전체 JSON
                  </a>{" "}
                  <a className="secondary" href="/api/workspace?export=md">
                    <Download size={16} /> 문서 Markdown
                  </a>
                  <hr />
                  <h3>최근 작업</h3>
                  <div className="activity">
                    {s.events
                      .slice(-12)
                      .reverse()
                      .map((e) => (
                        <div key={e.id}>
                          <span className="dot" />
                          <p>
                            {e.action}
                            <small>
                              {e.author} ·{" "}
                              {new Date(e.createdAt).toLocaleString("ko-KR")}
                            </small>
                          </p>
                        </div>
                      ))}
                  </div>
                </section>
              </div>
            </>
          )}
          <footer>
            콘텐츠 리서치 <span>관찰 · 해석 · 가설을 구분하는 작업 공간</span>
          </footer>
        </div>
      </main>
      {toast && (
        <div role="status" className="toast">
          <Check size={17} />
          {toast}
        </div>
      )}
      {modal && (
        <div className="overlay" onClick={close}>
          <section
            role="dialog"
            aria-modal="true"
            aria-label={modal === "detail" ? "상세 보기" : "자료 편집"}
            className={`modal ${modal === "detail" ? "wide" : ""}`}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="close icon-button"
              aria-label="닫기"
              onClick={close}
            >
              <X size={22} />
            </button>
            {error && (
              <div role="alert" className="error">
                {error}
              </div>
            )}
            {modal === "project" && (
              <>
                <span className="eyebrow">RESEARCH PROJECT</span>
                <h2>{editingProject ? "조사 조건 수정" : "새 조사 만들기"}</h2>
                <form
                  onSubmit={async (e) => {
                    const payload = form(e);
                    const r = await act({
                      action: "project",
                      id: editingProject?.id,
                      payload,
                    });
                    if (r) {
                      setActiveProject(r.id);
                      close();
                      go("research");
                    }
                  }}
                >
                  {[
                    ["title", "조사 제목", "예: 성수 데이트 맛집의 정보 공백"],
                    ["region", "지역", "예: 성수동"],
                    ["purpose", "방문 목적", "예: 주말 데이트"],
                    ["period", "대상 기간", "예: 2026년 8~10월"],
                  ].map(([key, label, ph]) => (
                    <label key={key}>
                      {label}
                      <input
                        name={key}
                        required={key === "title"}
                        maxLength={200}
                        defaultValue={
                          editingProject?.[key as keyof Project] || ""
                        }
                        placeholder={ph}
                      />
                    </label>
                  ))}
                  <button className="primary" disabled={busy}>
                    조사 저장
                  </button>
                </form>
              </>
            )}
            {modal === "import" && (
              <>
                <span className="eyebrow">BRING YOUR RESEARCH</span>
                <h2>자료 가져오기</h2>
                <div className="tabs">
                  <button
                    className={importMode === "source" ? "selected" : ""}
                    onClick={() => {
                      setImportMode("source");
                      setPreview(null);
                    }}
                  >
                    원문 자료
                  </button>
                  <button
                    className={importMode === "json" ? "selected" : ""}
                    onClick={() => {
                      setImportMode("json");
                      setPreview(null);
                    }}
                  >
                    구조화 JSON
                  </button>
                  <button
                    className={importMode === "report" ? "selected" : ""}
                    onClick={() => {
                      setImportMode("report");
                      setPreview(null);
                    }}
                  >
                    자유 형식 보고서
                  </button>
                </div>
                <label className="file-input">
                  TXT · HTML · JSON 파일 (최대 3MB)
                  <input
                    type="file"
                    accept=".txt,.md,.html,.json"
                    onChange={(e) => fileRead(e.target.files?.[0])}
                  />
                </label>
                {importMode === "json" ? (
                  <>
                    <label>
                      연결할 조사
                      <select
                        value={activeProject}
                        onChange={(e) => {
                          setActiveProject(e.target.value);
                          setPreview(null);
                        }}
                      >
                        <option value="">JSON의 projectId 사용</option>
                        {s.projects.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.title}
                          </option>
                        ))}
                      </select>
                    </label>
                    <p className="muted">
                      schemaVersion: 1 형식 ·{" "}
                      <a href="/api/template">입력 예시 다운로드</a>
                    </p>
                    <textarea
                      aria-label="조사 결과 JSON"
                      rows={12}
                      value={importRaw}
                      onChange={(e) => {
                        setImportRaw(e.target.value);
                        setPreview(null);
                      }}
                    />
                  </>
                ) : (
                  <>
                    {importMode === "report" ? (
                      <label>
                        조사
                        <select
                          value={activeProject}
                          onChange={(e) => {
                            setActiveProject(e.target.value);
                            setPreview(null);
                          }}
                        >
                          <option value="">조사를 먼저 선택하세요</option>
                          {s.projects.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.title}
                            </option>
                          ))}
                        </select>
                      </label>
                    ) : (
                      <>
                        <label>
                          원문 URL
                          <input
                            value={draft.url}
                            onChange={(e) => {
                              setDraft({ ...draft, url: e.target.value });
                              setPreview(null);
                            }}
                            placeholder="https://example.com/article"
                          />
                        </label>
                        <label>
                          자료 구분
                          <select
                            value={draft.group}
                            onChange={(e) => {
                              setDraft({ ...draft, group: e.target.value });
                              setPreview(null);
                            }}
                          >
                            {Object.entries(groups).map(([v, l]) => (
                              <option key={v} value={v}>
                                {l}
                              </option>
                            ))}
                          </select>
                        </label>
                      </>
                    )}
                    <label>
                      제목
                      <input
                        value={draft.title}
                        onChange={(e) => {
                          setDraft({ ...draft, title: e.target.value });
                          setPreview(null);
                        }}
                      />
                    </label>
                    <label>
                      {importMode === "report"
                        ? "조사 결과 원본"
                        : "본문 (없으면 접근 불가로 등록)"}
                      <textarea
                        rows={9}
                        value={draft.text}
                        onChange={(e) => {
                          setDraft({ ...draft, text: e.target.value });
                          setPreview(null);
                        }}
                      />
                    </label>
                    {importMode === "source" && (
                      <label>
                        입력 형식
                        <select
                          value={draft.format}
                          onChange={(e) => {
                            setDraft({ ...draft, format: e.target.value });
                            setPreview(null);
                          }}
                        >
                          <option value="text">텍스트</option>
                          <option value="html">HTML · 텍스트로 추출</option>
                        </select>
                      </label>
                    )}
                  </>
                )}
                {preview && (
                  <div className="info">
                    새 자료 {preview.newSources}개 · 보고서 {preview.newReports}
                    개 · 발견 {preview.newFindings}개<br />
                    미해결 인용 {preview.unresolved}개
                  </div>
                )}
                <div className="row">
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={previewImport}
                  >
                    가져오기 미리보기
                  </button>
                  <button
                    className="primary"
                    disabled={busy || !preview}
                    onClick={commitImport}
                  >
                    확인 후 저장
                  </button>
                </div>
              </>
            )}
            {(modal === "prompt" || modal === "knowledge") && (
              <>
                <span className="eyebrow">
                  {modal === "prompt" ? "PROMPT VERSION" : "TEAM KNOWLEDGE"}
                </span>
                <h2>
                  {modal === "prompt" ? "프롬프트 새 버전" : "지식 노트 작성"}
                </h2>
                <form
                  onSubmit={async (e) => {
                    const payload = form(e);
                    if (await act({ action: modal, payload })) close();
                  }}
                >
                  <label>
                    제목
                    <input name="title" required maxLength={200} />
                  </label>
                  <label>
                    내용
                    <textarea
                      name="text"
                      required
                      rows={15}
                      maxLength={modal === "prompt" ? 12000 : 50000}
                      defaultValue={
                        modal === "prompt"
                          ? s.prompts.find((p) => p.id === promptId)?.text || ""
                          : ""
                      }
                    />
                  </label>
                  <p className="muted">
                    저장된 버전과 실행 기록은 변경하지 않습니다.
                  </p>
                  <button className="primary" disabled={busy}>
                    저장
                  </button>
                </form>
              </>
            )}
            {modal === "detail" && detail && (
              <>
                <span className="eyebrow">EVIDENCE & CONTEXT</span>
                <h2>{detail.title}</h2>
                {"url" in detail ? (
                  <>
                    <div className="row">
                      <span className="badge">{groups[detail.group]}</span>
                      <a href={detail.url} target="_blank" rel="noreferrer">
                        원문 열기 ↗
                      </a>
                    </div>
                    <p className="muted">{detail.reviewScope}</p>
                    {detail.versions.map((key, i) => {
                      const v = s.versions.find((v) => v.id === key)!;
                      return (
                        <details
                          key={key}
                          open={
                            key ===
                            (detail.currentVersionId || detail.versions.at(-1))
                          }
                        >
                          <summary>
                            원문 버전 {i + 1} · {v.text.length.toLocaleString()}
                            자
                          </summary>
                          <small className="hash">SHA-256 {v.hash}</small>
                          <pre>{v.text}</pre>
                        </details>
                      );
                    })}
                    {!detail.versions.length && (
                      <div className="info">
                        본문 접근 불가 · 제목과 주소만 보관했습니다.
                      </div>
                    )}
                    {notes(detail.id)}
                  </>
                ) : "evidence" in detail ? (
                  (() => {
                    const f = s.findings.find((f) => f.id === detail.id)!;
                    return (
                      <>
                        <span className="badge">
                          {reviews[f.review]} · {f.kind}
                        </span>
                        <p className="prose">{f.detail}</p>
                        <div className="info">
                          표본 {f.sampleSize ?? "미확인"} / 분모{" "}
                          {f.denominator ?? "미확인"} · 기간{" "}
                          {f.period || "미확인"}
                          <br />
                          비교 조건: {f.comparison || "미입력"}
                          <br />
                          한계: {f.limitations || "미입력"}
                          <br />
                          대안 설명: {f.alternatives || "미입력"}
                        </div>
                        <h3>원문 근거</h3>
                        {f.evidence.map((e, i) => {
                          const v = s.versions.find(
                              (v) => v.id === e.versionId,
                            ),
                            src = s.sources.find((x) => x.id === v?.sourceId);
                          return (
                            <details className="evidence" key={i}>
                              <summary>
                                {src?.title} · [{e.start}, {e.end})
                              </summary>
                              <blockquote>{e.quote}</blockquote>
                              <small>
                                본문 버전 {e.versionId} · UTF-16 범위
                              </small>
                              <pre>
                                {v?.text.slice(
                                  Math.max(0, e.start - 150),
                                  e.start,
                                )}
                                <mark>{e.quote}</mark>
                                {v?.text.slice(e.end, e.end + 150)}
                              </pre>
                              <a
                                href={src?.url}
                                target="_blank"
                                rel="noreferrer"
                              >
                                원문 열기 ↗
                              </a>
                            </details>
                          );
                        })}
                        {f.unresolved.map((u, i) => (
                          <p className="error" key={i}>
                            {u}
                          </p>
                        ))}
                        <p className="muted">
                          인용 일치는 글쓴이의 주장을 확인합니다. 외부 사실
                          검증과는 다릅니다.
                        </p>
                        <div className="row wrap">
                          {Object.entries(reviews).map(([value, label]) => (
                            <button
                              className={
                                f.review === value ? "primary" : "secondary"
                              }
                              disabled={busy}
                              key={value}
                              onClick={() =>
                                act({
                                  action: "review",
                                  id: f.id,
                                  status: value,
                                  expected: f.review,
                                })
                              }
                            >
                              {label}
                            </button>
                          ))}
                          <button
                            className="secondary"
                            disabled={busy || f.review !== "accepted"}
                            onClick={() =>
                              act(
                                { action: "promote", id: f.id },
                                "출처와 한계를 함께 지식으로 저장했습니다.",
                              )
                            }
                          >
                            <BookOpen size={16} /> 지식으로 저장
                          </button>
                        </div>
                        {notes(f.id)}
                        <details>
                          <summary>검토 이력</summary>
                          {s.events
                            .filter((e) => e.targetId === f.id)
                            .map((e) => (
                              <p key={e.id}>
                                {e.action} · {e.author} · {fmt(e.createdAt)}
                              </p>
                            ))}
                        </details>
                      </>
                    );
                  })()
                ) : "origin" in detail ? (
                  <>
                    <span className="badge">
                      {detail.origin === "imported"
                        ? "외부 조사 원본"
                        : "앱 분석 결과"}
                    </span>
                    <p>
                      조사자 {detail.researcher || "미확인"} · 완료 시각{" "}
                      {detail.completedAt || "미확인"}
                    </p>
                    <p className="muted">{detail.unknownReason}</p>
                    <p>한계: {detail.limitations}</p>
                    <p>
                      외부 조사 표본: 후보{" "}
                      {detail.studyCoverage?.candidates ?? "미확인"} · 선택{" "}
                      {detail.studyCoverage?.selected ?? "미확인"} · 제외{" "}
                      {detail.studyCoverage?.excluded ?? "미확인"}
                      <br />
                      {detail.studyCoverage?.reasons}
                    </p>
                    {detail.metrics.map((m, i) => (
                      <div className="info" key={i}>
                        {m.name}: {m.value ?? `미확인 (${m.nullReason})`}{" "}
                        {m.unit}
                        <br />
                        {m.provider} · {m.level} · {m.period || "기간 미확인"}
                        <br />
                        출처: {m.provenance} · 외부 제공값, 앱 검증 전
                      </div>
                    ))}
                    <pre>{detail.original}</pre>
                    {notes(detail.id)}
                  </>
                ) : (
                  <>
                    <span className="badge">
                      {"reviewStatus" in detail
                        ? `발견 · ${reviews[detail.reviewStatus || "unreviewed"]}`
                        : "기존 지침 / 팀 지식"}
                    </span>
                    {detail.findingId && (
                      <button
                        className="secondary"
                        onClick={() => {
                          const f = s.findings.find(
                            (f) => f.id === detail.findingId,
                          );
                          if (f) void inspect(f);
                        }}
                      >
                        원래 발견과 검토 이력 보기
                      </button>
                    )}
                    <pre>{detail.text}</pre>
                    {notes(detail.id)}
                  </>
                )}
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
function SearchField({
  value,
  change,
}: {
  value: string;
  change: (v: string) => void;
}) {
  return (
    <label className="search">
      <Search size={17} />
      <input
        aria-label="자료 검색"
        placeholder="제목, 내용으로 검색"
        value={value}
        onChange={(e) => change(e.target.value)}
      />
    </label>
  );
}
function Empty({
  title,
  text,
  action,
  label,
}: {
  title: string;
  text: string;
  action?: () => void;
  label?: string;
}) {
  return (
    <div className="empty">
      <div className="empty-icon">
        <FolderOpen size={30} />
      </div>
      <h3>{title}</h3>
      <p>{text}</p>
      {action && (
        <button className="secondary" onClick={action}>
          {label}
          <ArrowRight size={15} />
        </button>
      )}
    </div>
  );
}
function Status({ name, value }: { name: string; value: ReactNode }) {
  return (
    <div className="status">
      <span>{name}</span>
      <b>{value}</b>
    </div>
  );
}
