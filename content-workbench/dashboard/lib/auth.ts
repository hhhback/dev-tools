import type { SupabaseClient } from "@supabase/supabase-js";
import { NextRequest } from "next/server";
import { db, localMode } from "./store";
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export function originCheck(req: Request) {
  const origin = req.headers.get("origin");
  const allowed = process.env.APP_ORIGIN;
  if (!allowed || origin !== allowed)
    throw new HttpError(403, "허용되지 않은 요청 출처입니다.");
}
export function loopback(req: Request) {
  const host = new URL(req.url).hostname;
  return ["127.0.0.1", "localhost", "[::1]"].includes(host);
}
export async function memberFor(
  token: string | null,
  verify: (token: string) => Promise<string | null>,
  lookup: (
    id: string,
  ) => Promise<{
    id: string;
    name: string;
    role: string;
    active: boolean;
  } | null>,
) {
  if (!token) throw new HttpError(401, "로그인이 필요합니다.");
  const uid = await verify(token);
  if (!uid)
    throw new HttpError(401, "세션이 만료되었습니다. 다시 로그인하세요.");
  const m = await lookup(uid);
  if (!m?.active) throw new HttpError(403, "초대된 멤버만 접근할 수 있습니다.");
  return m;
}
export async function requireMember(req: NextRequest) {
  if (localMode()) {
    if (!loopback(req)) throw new HttpError(403, "로컬 미리보기 전용입니다.");
    return {
      id: "local-owner",
      name: "로컬 사용자",
      role: "owner",
      active: true,
    };
  }
  return memberFor(
    req.cookies.get("session")?.value || null,
    async (token) => {
      const { data, error } = await db().auth.getUser(token);
      return error ? null : data.user?.id || null;
    },
    async (uid) => {
      const { data, error } = await db()
        .from("members")
        .select("id,name,role,active")
        .eq("id", uid)
        .single();
      return error ? null : data;
    },
  );
}
export function authClient(): SupabaseClient {
  throw new Error("공개 소스 예제에서는 클라우드 연결을 제공하지 않습니다.");
}
export function errorResponse(e: unknown) {
  const status = e instanceof HttpError ? e.status : 400;
  return Response.json(
    { error: e instanceof Error ? e.message : "요청을 처리하지 못했습니다." },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}
export async function boundedJson(req: Request) {
  const reader = req.body?.getReader();
  if (!reader) throw new HttpError(400, "입력이 비어 있습니다.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 3_000_000) {
      await reader.cancel();
      throw new HttpError(413, "파일은 3MB 이하로 나누어 올려주세요.");
    }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
