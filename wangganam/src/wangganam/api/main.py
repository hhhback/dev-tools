from fastapi import FastAPI
from fastapi.responses import JSONResponse

app = FastAPI()

@app.get("/healthz")
def healthz():
    return {"provider": "disabled", "available": False}

@app.post("/chat")
def chat():
    return JSONResponse(
        status_code=503,
        content={"error": "공개 소스 예제에서는 채팅 실행을 제공하지 않습니다."},
    )
