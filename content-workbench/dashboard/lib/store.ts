import type { SupabaseClient } from "@supabase/supabase-js";
import {
  mkdir,
  readFile,
  writeFile,
  rename,
  unlink,
  open,
} from "node:fs/promises";
import path from "node:path";
import { emptyState, type State } from "./model";
export function localMode() {
  return (
    process.env.NODE_ENV === "development" &&
    process.env.LOCAL_DEMO === "1" &&
    !process.env.VERCEL
  );
}
export function db(): SupabaseClient {
  throw new Error("공개 소스 예제에서는 클라우드 연결을 제공하지 않습니다.");
}
const dir = () =>
  path.resolve(
    process.cwd(),
    localMode() && process.env.LOCAL_DATA_DIR
      ? process.env.LOCAL_DATA_DIR
      : ".data",
  );
export async function readState(): Promise<{ revision: number; data: State }> {
  if (localMode()) {
    try {
      return JSON.parse(
        await readFile(path.join(dir(), "workspace.json"), "utf8"),
      );
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT")
        return { revision: 0, data: emptyState() };
      throw e;
    }
  }
  const { data, error } = await db()
    .from("workspace")
    .select("revision,data")
    .eq("id", 1)
    .single();
  if (error)
    throw Error("작업 공간을 읽지 못했습니다. 마이그레이션을 확인하세요.");
  return data;
}
export async function mutate<T>(fn: (state: State) => T): Promise<T> {
  if (localMode()) {
    await mkdir(dir(), { recursive: true });
    const lock = path.join(dir(), "lock");
    let handle;
    for (let i = 0; i < 50; i++) {
      try {
        handle = await open(lock, "wx");
        await handle.writeFile(
          JSON.stringify({
            pid: process.pid,
            createdAt: new Date().toISOString(),
          }),
        );
        break;
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
        await new Promise((r) => setTimeout(r, 40));
      }
    }
    if (!handle)
      throw Error("다른 저장 작업이 진행 중입니다. 잠시 후 다시 시도하세요.");
    try {
      const snapshot = await readState();
      const result = fn(snapshot.data);
      if (Buffer.byteLength(JSON.stringify(snapshot.data)) > 15_000_000)
        throw Error("작업 공간 15MB 한도입니다.");
      const temp = path.join(dir(), `workspace-${process.pid}.tmp`);
      await writeFile(
        temp,
        JSON.stringify({
          revision: snapshot.revision + 1,
          data: snapshot.data,
        }),
        { mode: 0o600 },
      );
      await rename(temp, path.join(dir(), "workspace.json"));
      return result;
    } finally {
      await handle.close();
      await unlink(lock);
    }
  }
  for (let attempt = 0; attempt < 8; attempt++) {
    const { revision, data } = await readState();
    const result = fn(data);
    const serialized = JSON.stringify(data);
    if (Buffer.byteLength(serialized) > 15_000_000)
      throw Error("작업 공간 15MB 한도입니다. 저장소 분리가 필요합니다.");
    const response = await db().rpc("cas_workspace", {
      expected_revision: revision,
      next_data: data,
    });
    if (response.error) throw Error("저장에 실패했습니다.");
    if (response.data) return result;
  }
  throw Error("동시 변경이 많습니다. 다시 시도하세요.");
}
