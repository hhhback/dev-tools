import {
  mkdir,
  readFile,
  writeFile,
  rename,
  readdir,
  unlink,
  rm,
} from "node:fs/promises";
import path from "node:path";
import type { DraftJob } from "./model";
export function draftRoot() {
  if (
    process.env.NODE_ENV !== "development" ||
    process.env.LOCAL_DEMO !== "1" ||
    process.env.VERCEL
  )
    throw Error("사진 초안 생성은 현재 로컬 모드에서만 사용할 수 있습니다.");
  return path.resolve(
    process.cwd(),
    process.env.LOCAL_DATA_DIR || ".data",
    "drafts",
  );
}
export function jobDir(id: string) {
  if (!/^[a-f0-9-]{36}$/.test(id)) throw Error("잘못된 작업 ID입니다.");
  return path.join(draftRoot(), id);
}
export async function saveJob(job: DraftJob) {
  const dir = jobDir(job.id);
  await mkdir(dir, { recursive: true });
  job.updatedAt = new Date().toISOString();
  const temp = path.join(dir, `job-${process.pid}.tmp`);
  await writeFile(temp, JSON.stringify(job), { mode: 0o600 });
  await rename(temp, path.join(dir, "job.json"));
}
export async function readJob(id: string): Promise<DraftJob> {
  return JSON.parse(await readFile(path.join(jobDir(id), "job.json"), "utf8"));
}
export function alive(pid: number | null) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code !== "ESRCH";
  }
}
export async function recentJobs() {
  await mkdir(draftRoot(), { recursive: true });
  const names = (await readdir(draftRoot())).filter((x) =>
    /^[a-f0-9-]{36}$/.test(x),
  );
  const all = await Promise.all(
    names.map(async (id) => {
      try {
        const j = await readJob(id);
        return {
          id: j.id,
          keyword: j.input.keyword,
          status: j.status,
          createdAt: j.createdAt,
          title: j.result?.titles[0] || null,
        };
      } catch {
        return null;
      }
    }),
  );
  return all
    .filter((x) => x !== null)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 20);
}
export async function acquireDraftLock() {
  const lock = path.join(draftRoot(), "active");
  await mkdir(draftRoot(), { recursive: true });
  try {
    await mkdir(lock);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
    let owner: { pid: number; createdAt: number };
    try {
      owner = JSON.parse(await readFile(path.join(lock, "owner.json"), "utf8"));
    } catch {
      throw Error("다른 초안을 준비 중입니다. 잠시 후 다시 시도하세요.");
    }
    if (alive(owner.pid))
      throw Error("이미 초안을 생성 중입니다. 완료 후 다시 시도하세요.");
    await rm(lock, { recursive: true });
    await mkdir(lock);
  }
  await writeFile(
    path.join(lock, "owner.json"),
    JSON.stringify({ pid: process.pid, createdAt: Date.now() }),
  );
  return lock;
}
export async function releaseDraftLock(id: string) {
  const lock = path.join(draftRoot(), "active");
  try {
    const owner = JSON.parse(
      await readFile(path.join(lock, "owner.json"), "utf8"),
    );
    if (owner.id === id) await rm(lock, { recursive: true });
  } catch {}
}
