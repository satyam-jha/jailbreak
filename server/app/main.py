from fastapi import FastAPI

app = FastAPI(title="Jailbreak dialogue server")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
