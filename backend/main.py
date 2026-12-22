"""FastAPI entrypoint for DermAI Lab — Skin Cancer HAM10000 Analysis & AI Chat."""

from __future__ import annotations

from pathlib import Path

from fastapi import Body, FastAPI, HTTPException, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .local_model_hook import local_model_hook
from .providers import (
    ProviderError,
    analyze_skin_image,
    check_colab_health,
    colab_origin,
    chat_with_assistant,
    list_provider_models,
    test_provider_connection,
)
from .schemas import (
    AnalyzeRequest,
    AnalyzeResponse,
    ChatRequest,
    ChatResponse,
    ConnectionTestRequest,
    ConnectionTestResponse,
    HAM10000_CLASSES,
)

BASE_DIR = Path(__file__).resolve().parent.parent
FRONTEND_DIR = BASE_DIR / "frontend"

app = FastAPI(
    title="DermAI Lab API",
    description="API-key tabanlı (0% yerel GPU) HAM10000 cilt kanseri görsel analizi ve AI sohbet arayüzü.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


MODEL_PRESETS = {
    "gemini": [
        {
            "id": "gemini-3.8-flash",
            "label": "Gemini 3.8 Flash (Önerilen • Güncel & Hızlı)",
            "note": "Google AI Studio Free Tier API Key ile çalışır, yerel GPU kullanmaz.",
        },
        {
            "id": "gemini-2.5-flash",
            "label": "Gemini 2.5 Flash (Hızlı & Dengeli)",
            "note": "Google AI Studio API Key ile çalışır, yerel GPU kullanmaz.",
        },
        {
            "id": "gemini-2.5-pro",
            "label": "Gemini 2.5 Pro (En Detaylı Muhakeme)",
            "note": "Karmaşık dermoskopi görselleri ve derinlemesine sohbet için.",
        },
        {
            "id": "gemma-3-27b-it",
            "label": "Gemma 3 27B (Açık Ağırlıklı • Google AI Studio)",
            "note": "Aynı Google AI Studio API Key ile çalışan açık model.",
        },
        {
            "id": "gemma-3-12b-it",
            "label": "Gemma 3 12B (Açık Ağırlıklı • Google AI Studio)",
            "note": "Daha hafif açık model.",
        },
    ],
    "openai_compatible": [
        {
            "id": "google/medgemma-1.5-4b-it",
            "label": "Google Colab (T4 4-bit) — MedGemma 1.5 4B (Önerilen Tıbbi Model)",
            "base_url": "https://BURAYA-COLAB-URL.trycloudflare.com/v1",
            "note": "colab/medgemma_1_5_4bit_server.ipynb çalıştırılınca üretilen Base URL ve Oturum Key'i girin (0% yerel GPU).",
        },
        {
            "id": "google/gemma-3-27b-it",
            "label": "Hugging Face Router — Gemma 3 27B (HF Token)",
            "base_url": "https://router.huggingface.co/v1",
            "note": "Hugging Face Access Token (hf_...) ile bulutta çalışır (0% yerel GPU).",
        },
        {
            "id": "google/gemma-3-27b-it:free",
            "label": "OpenRouter — Gemma 3 27B (Bulut Açık Model)",
            "base_url": "https://openrouter.ai/api/v1",
            "note": "OpenRouter API Key gerektirir (0% yerel GPU).",
        },
        {
            "id": "gemma3:12b",
            "label": "Ollama (Yerel) — Gemma 3 12B",
            "base_url": "http://localhost:11434/v1",
            "note": "Eğitimin bitince kendi GPU'nda çalıştırmak için.",
        },
        {
            "id": "amsaravi/medgemma-4b-it:q8",
            "label": "Ollama (Yerel) — MedGemma 4B (Tıbbi Görsel)",
            "base_url": "http://localhost:11434/v1",
            "note": "Tıbbi görüntüler için özelleştirilmiş açık ağırlıklı Gemma.",
        },
        {
            "id": "gemma-3-12b-it",
            "label": "LM Studio (Yerel) — Gemma 3",
            "base_url": "http://localhost:1234/v1",
            "note": "LM Studio yerel sunucusu açıkken kullanın.",
        },
    ],
}


@app.get("/api/health")
async def health() -> dict:
    return {
        "status": "ok",
        "local_gpu_used": False,
        "local_cnn_vit_hook_enabled": local_model_hook.enabled,
    }


@app.post("/api/colab-health")
async def colab_health(base_url: str = Body(embed=True, max_length=256)) -> dict:
    origin = colab_origin(base_url)
    if not origin:
        return {"status": "unsupported"}
    return {"status": "online" if await check_colab_health(origin) else "offline"}


@app.get("/api/meta")
async def metadata(response: Response) -> dict:
    response.headers["Cache-Control"] = "no-store"
    return {
        "classes": HAM10000_CLASSES,
        "presets": MODEL_PRESETS,
        "local_cnn_vit_hook_enabled": local_model_hook.enabled,
    }


@app.post("/api/list-models")
async def api_list_models(req: ConnectionTestRequest) -> dict:
    try:
        models = await list_provider_models(req.config)
        return {"models": models, "count": len(models)}
    except ProviderError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Model listesi alınamadı: {exc}") from exc


@app.post("/api/test-connection", response_model=ConnectionTestResponse)
async def api_test_connection(req: ConnectionTestRequest) -> ConnectionTestResponse:
    try:
        reply = await test_provider_connection(req.config)
        return ConnectionTestResponse(
            ok=True,
            message=f"Bağlantı başarılı! Model yanıtı: {reply[:120]}",
            model_used=req.config.model,
            provider_used=req.config.provider,
        )
    except ProviderError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Beklenmeyen hata: {exc}") from exc


@app.post("/api/analyze", response_model=AnalyzeResponse)
async def api_analyze(req: AnalyzeRequest) -> AnalyzeResponse:
    if not req.image_base64 or len(req.image_base64) < 50:
        raise HTTPException(status_code=400, detail="Geçerli bir görsel yüklenmedi.")
    try:
        return await analyze_skin_image(
            image_base64=req.image_base64,
            mime_type=req.mime_type,
            clinical_note=req.clinical_note,
            config=req.config,
        )
    except ProviderError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Analiz sırasında beklenmeyen hata: {exc}") from exc


@app.post("/api/chat", response_model=ChatResponse)
async def api_chat(req: ChatRequest) -> ChatResponse:
    try:
        reply = await chat_with_assistant(
            messages=req.messages,
            image_base64=req.image_base64,
            mime_type=req.mime_type,
            analysis_context=req.analysis_context,
            config=req.config,
        )
        return ChatResponse(
            reply=reply,
            model_used=req.config.model,
            provider_used=req.config.provider,
        )
    except ProviderError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Sohbet sırasında beklenmeyen hata: {exc}") from exc


# Serve frontend static files
if FRONTEND_DIR.exists():
    app.mount("/static", StaticFiles(directory=str(FRONTEND_DIR)), name="static")


@app.get("/")
async def serve_index() -> FileResponse:
    index_path = FRONTEND_DIR / "index.html"
    if not index_path.exists():
        raise HTTPException(status_code=404, detail="Frontend dosyası bulunamadı.")
    return FileResponse(str(index_path))
