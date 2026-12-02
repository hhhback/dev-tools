export type Group = "external_restaurant" | "external_beauty" | "owner";
export type Review = "unreviewed" | "accepted" | "deferred" | "rejected";
export interface Source {
  currentVersionId?: string;
  rawPublishedAt?: string;
  archivePath?: string;
  collectionPrecision?: "date" | "instant";
  id: string;
  url: string;
  title: string;
  author: string;
  group: Group;
  place: string;
  region: string;
  publishedAt: string | null;
  visitedAt: string | null;
  collectedAt: string;
  status: "ok" | "unavailable";
  versions: string[];
  reviewScope: string;
}
export interface Version {
  id: string;
  sourceId: string;
  hash: string;
  text: string;
  original: string;
  parser: string;
  createdAt: string;
}
export interface Evidence {
  versionId: string;
  hash: string;
  quote: string;
  start: number;
  end: number;
}
export interface Metric {
  name: string;
  value: number | null;
  nullReason: string | null;
  unit: string;
  period: string | null;
  level: string;
  provider: string;
  provenance: string;
  conditions: string;
  verified: false;
}
export interface Finding {
  id: string;
  reportId: string;
  kind: "observation" | "interpretation" | "hypothesis";
  title: string;
  detail: string;
  evidence: Evidence[];
  unresolved: string[];
  limitations: string;
  alternatives: string;
  sampleSize: number | null;
  denominator: number | null;
  comparison: string;
  period: string | null;
  review: Review;
}
export interface Report {
  studyCoverage?: {
    candidates: number | null;
    selected: number | null;
    excluded: number | null;
    reasons: string;
  } | null;
  id: string;
  projectId: string;
  title: string;
  origin: "imported" | "provider_run";
  researcher: string | null;
  completedAt: string | null;
  importedAt: string;
  original: string;
  hash: string;
  model: string | null;
  promptId: string | null;
  usage: null | { input: number; output: number };
  cost: number | null;
  unknownReason: string;
  versionIds: string[];
  coverage: {
    selected: number;
    successful: number;
    failed: number;
    excluded: number;
  };
  metrics: Metric[];
  limitations: string;
}
export interface Project {
  id: string;
  title: string;
  region: string;
  purpose: string;
  period: string;
  createdBy: string;
  createdAt: string;
}
export interface Prompt {
  logicalId?: string;
  contentHash?: string;
  supersededBy?: string;
  id: string;
  title: string;
  text: string;
  createdAt: string;
  createdBy: string;
}
export interface Knowledge {
  logicalId?: string;
  contentHash?: string;
  supersededBy?: string;
  reviewStatus?: Review;
  id: string;
  title: string;
  text: string;
  kind: "guidance" | "finding" | "note";
  findingId: string | null;
  createdAt: string;
  createdBy: string;
}
export interface Note {
  id: string;
  targetId: string;
  text: string;
  author: string;
  createdAt: string;
}
export interface Event {
  id: string;
  targetId: string;
  action: string;
  author: string;
  createdAt: string;
}
export interface Attempt {
  inputSnapshot?: string;
  id: string;
  versionId: string;
  status: "pending" | "running" | "done" | "failed";
  token: string | null;
  leaseUntil: number;
  tries: number;
  error: string | null;
  reserved: number;
  usage: { input: number; output: number } | null;
  cost: number | null;
  uncertain: boolean;
}
export interface CallRecord {
  token: string;
  versionId: string;
  startedAt: string;
  endedAt: string | null;
  usage: { input: number; output: number } | null;
  cost: number | null;
  uncertain: boolean;
  status: string;
}
export interface Run {
  projectSnapshot: Pick<Project, "title" | "region" | "purpose" | "period">;
  calls: CallRecord[];
  id: string;
  projectId: string;
  promptId: string;
  promptText: string;
  model: string;
  versionIds: string[];
  createdAt: string;
  createdBy: string;
  status:
    "queued" | "running" | "completed" | "partial" | "failed" | "cancelled";
  attempts: Attempt[];
  reportId: string;
  rates: { input: number; output: number };
  unitReservation: number;
  budget: number;
  requestKey: string;
}
export interface State {
  schema: 1;
  sources: Source[];
  versions: Version[];
  projects: Project[];
  prompts: Prompt[];
  reports: Report[];
  findings: Finding[];
  knowledge: Knowledge[];
  notes: Note[];
  events: Event[];
  runs: Run[];
  receipts: { hash: string; reportId: string | null; sourceIds: string[] }[];
  workerHeartbeat: string | null;
}
export const emptyState = (): State => ({
  schema: 1,
  sources: [],
  versions: [],
  projects: [],
  prompts: [],
  reports: [],
  findings: [],
  knowledge: [],
  notes: [],
  events: [],
  runs: [],
  receipts: [],
  workerHeartbeat: null,
});
