export const dynamic = "force-dynamic";

function disabled() {
  return Response.json(
    { error: "공개 소스 예제에서는 서버 작업을 제공하지 않습니다." },
    { status: 503, headers: { "Cache-Control": "no-store" } },
  );
}

export const GET = disabled;
export const POST = disabled;
export const DELETE = disabled;
export const PUT = disabled;
export const PATCH = disabled;
