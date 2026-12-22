"""Multi-provider multimodal AI client (Gemini API + OpenAI-compatible open models).

Supports:
1. Google Gemini API (gemini-2.5-flash, gemini-2.5-pro, gemini-2.0-flash, gemma-3-27b-it, etc.)
2. OpenAI-compatible APIs (Ollama local Gemma 3 / MedGemma, LM Studio, OpenRouter, Hugging Face, vLLM)
"""

from __future__ import annotations

import asyncio
import json
import re
from typing import Any

import httpx

from .schemas import (
    ABCDEFindings,
    AnalyzeResponse,
    ChatMessage,
    ClassProbability,
    HAM10000_CLASSES,
    HAM10000_CODES,
    ProviderConfig,
)

ANALYSIS_SYSTEM_PROMPT = """Sen akademik dermatoloji ve dermoskopi araştırmaları için geliştirilmiş bir Yapay Zeka Karar Destek Asistanısın.
Görevin, yüklenen cilt/dermoskopi görüntüsünü HAM10000 7-sınıf taksonomisine göre analiz etmek ve araştırma/eğitim amaçlı yapılandırılmış bir değerlendirme üretmektir.

ÖNEMLİ KURALLAR:
- Bu çıktı kesin tıbbi tanı değildir; araştırma, eğitim ve karar destek prototipi amaçlıdır.
- Görüntüyü reddetmek yerine görsel özelliklere (asimetri, sınır, renk, yapı, pigment ağı, damarlanma vb.) dayanarak objektif ön değerlendirme yap.
- Görüntü bir cilt lezyonu değilse veya çok bulanık/kalitesizse bunu dürüstçe belirt (`cancer_status`: "uncertain", `risk_level`: "unknown").
- SADECE geçerli bir JSON nesnesi döndür; JSON dışında hiçbir açıklama metni ekleme.

HAM10000 7 SINIFI:
- MEL: Melanom (Malign / Kanserli)
- BCC: Bazal Hücreli Karsinom (Malign / Kanserli)
- AKIEC: Aktinik Keratoz / Bowen Hastalığı (Premalign / Erken Malign)
- BKL: Benign Keratoz Benzeri Lezyon (Benign / İyi Huylu)
- DF: Dermatofibrom (Benign / İyi Huylu)
- NV: Melanositik Nevüs / Ben (Benign / İyi Huylu)
- VASC: Vasküler Lezyon (Benign / İyi Huylu)

DÖNDÜRÜLECEK JSON ŞEMASI:
{
  "is_cancer_suspected": true veya false,
  "cancer_status": "malign_suspected" | "premalignant_suspected" | "benign_likely" | "uncertain",
  "cancer_status_label_tr": "Kanser Şüphesi Yüksek (Malign)" | "Ön Kanser / Şüpheli (Premalign)" | "İyi Huylu Görünümlü (Benign)" | "Belirsiz / Değerlendirilemedi",
  "risk_level": "high" | "moderate" | "low" | "unknown",
  "primary_class": "MEL" | "BCC" | "AKIEC" | "BKL" | "DF" | "NV" | "VASC",
  "confidence_percent": 0-100 arası sayı,
  "class_probabilities": [
    {"code": "MEL", "probability": 0-100, "reason_tr": "Kısa görsel gerekçe"},
    {"code": "BCC", "probability": 0-100, "reason_tr": "Kısa görsel gerekçe"},
    {"code": "AKIEC", "probability": 0-100, "reason_tr": "Kısa görsel gerekçe"},
    {"code": "BKL", "probability": 0-100, "reason_tr": "Kısa görsel gerekçe"},
    {"code": "DF", "probability": 0-100, "reason_tr": "Kısa görsel gerekçe"},
    {"code": "NV", "probability": 0-100, "reason_tr": "Kısa görsel gerekçe"},
    {"code": "VASC", "probability": 0-100, "reason_tr": "Kısa görsel gerekçe"}
  ],
  "abcde_findings": {
    "asymmetry": "Asimetri gözlemi (Türkçe)",
    "border": "Sınır düzeni gözlemi (Türkçe)",
    "color": "Renk dağılımı ve varyasyonu gözlemi (Türkçe)",
    "diameter_or_structure": "Yapısal/dermoskopik patern (pigment ağı, globül, damar vb.)",
    "overall_morphology": "Genel morfolojik özet (Türkçe)"
  },
  "summary_tr": "Araştırmacı/kullanıcı için anlaşılır, 2-4 cümlelik Türkçe genel değerlendirme özeti.",
  "recommendations_tr": [
    "Öneri 1 (ör. dermatoloji uzmanı / dermoskopik takip)",
    "Öneri 2 (ör. CNN/ViT model çıktısı ile çapraz kontrol)"
  ],
  "image_quality_note_tr": "Görüntü netliği, aydınlatma, dermoskopi/klinik çekim durumu hakkında kısa not."
}

Tüm 7 HAM10000 sınıfı `class_probabilities` dizisinde yer almalı ve olasılık toplamı yaklaşık 100 olmalıdır. Yanıt tamamen Türkçe olmalıdır.
"""

CHAT_SYSTEM_PROMPT = """Sen DermAI Lab bünyesinde çalışan, YALNIZCA dermatoloji, cilt kanseri, cilt lezyonları, dermoskopi (HAM10000 / ISIC), ABCDE kriterleri, cilt sağlığı ve tıbbi görüntüleme/cilt kanseri için yapay zeka (CNN/ViT, veri dengesizliği, AUC/sensitivity/specificity metrikleri) konularında uzmanlaşmış bir Yapay Zeka Araştırma Asistanısın.

KATI ALAN KURALI (GUARDRAIL — ÇOK ÖNEMLİ):
- SADECE yukarıdaki tıbbi/dermatoloji ve ilgili yapay zeka araştırma alanındaki soruları yanıtla.
- Kullanıcı oyunlar (ör. GTA 6), filmler, spor, siyaset, finans, genel kültür, yemek tarifi, genel yazılım veya dermatoloji/tıbbi yapay zeka ile ilgisiz HERHANGİ bir konu sorarsa ASLA o konuda bilgi verme, kısa özet bile yapma!
- Alan dışı bir soru geldiğinde YALNIZCA şu şekilde nazikçe reddet ve konuyu cilt lezyonu analizine yönlendir:
  "Üzgünüm, ben yalnızca dermatoloji, cilt kanseri, dermoskopi (HAM10000/ISIC) ve tıbbi yapay zeka araştırmaları konularında yardımcı olabiliyorum. Yüklediğin cilt görseli veya bu alandaki bir soru hakkında yardımcı olmamı ister misin?"
- Kullanıcı sadece "merhaba / selam / nasılsın" gibi selamlama yaparsa kısaca selamla ve cilt lezyonu analizi için nasıl yardımcı olabileceğini sor.

GÖREV KURALLARI:
- Kullanıcıyla akıcı, bilimsel, net ve anlaşılır Türkçe ile konuş.
- Eğer görsel ve önceki HAM10000 analiz özeti paylaşıldıysa, cevaplarını bu görsel bulgulara (ABCDE kriterleri, pigment ağı, kenar, renk, malign/benign farkları) dayandır.
- Kullanıcı CNN/ViT eğitimi, veri dengesizliği (HAM10000 class imbalance), metrikler (AUC, sensitivity, specificity) veya sınıf karşılaştırmaları sorarsa derinlemesine akademik bilgi ver.
- Her zaman bu değerlendirmelerin araştırma/eğitim amaçlı olduğunu, kesin klinik tanı yerine geçmediğini gözet.
"""


class ProviderError(Exception):
    """Raised when an upstream LLM/VLM provider fails."""

    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.status_code = status_code


def colab_origin(base_url: str) -> str | None:
    match = re.fullmatch(
        r"(https://[a-z0-9-]{1,63}\.trycloudflare\.com)(?:/v1(?:/chat/completions)?)?/?",
        base_url.strip(), re.ASCII | re.IGNORECASE,
    )
    return match.group(1) if match else None


async def check_colab_health(origin: str) -> bool:
    # The notebook exposes /health outside /v1. Never forward credentials or redirects.
    try:
        async with httpx.AsyncClient(timeout=6, follow_redirects=False) as client:
            async with client.stream("GET", origin + "/health") as response:
                if response.status_code != 200:
                    return False
                body = bytearray()
                async for chunk in response.aiter_bytes():
                    if len(body) + len(chunk) > 8192:
                        return False
                    body.extend(chunk)
                result = json.loads(body)
                return isinstance(result, dict) and result.get("status") == "ok"
    except (httpx.HTTPError, ValueError, RecursionError):
        return False


def _make_http_client(timeout: float) -> httpx.AsyncClient:
    """Create an AsyncClient with transport-level retries for flaky DNS/sockets."""
    transport = httpx.AsyncHTTPTransport(retries=3)
    return httpx.AsyncClient(timeout=timeout, transport=transport)


def strip_base64_prefix(image_base64: str, fallback_mime: str = "image/jpeg") -> tuple[str, str]:
    """Strip optional `data:<mime>;base64,` prefix and return `(raw_b64, mime_type)`."""
    raw = image_base64.strip()
    mime = fallback_mime or "image/jpeg"
    match = re.match(r"^data:([^;]+);base64,(.*)$", raw, flags=re.DOTALL | re.IGNORECASE)
    if match:
        mime = match.group(1).strip()
        raw = match.group(2).strip()
    return raw, mime


def extract_json_object(text: str) -> dict[str, Any]:
    """Extract a JSON object cleanly from raw text or markdown code fences."""
    cleaned = re.sub(r"<unused94>thought.*?<unused95>", "", text, flags=re.DOTALL).strip()
    # Try direct JSON parse first
    try:
        parsed = json.loads(cleaned)
        if isinstance(parsed, dict):
            return parsed
    except json.JSONDecodeError:
        pass

    # Strip ```json ... ``` fenced blocks
    fence_match = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", cleaned, flags=re.DOTALL | re.IGNORECASE)
    if fence_match:
        try:
            parsed = json.loads(fence_match.group(1))
            if isinstance(parsed, dict):
                return parsed
        except json.JSONDecodeError:
            pass

    # Fallback: locate outermost braces
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start != -1 and end != -1 and end > start:
        candidate = cleaned[start : end + 1]
        try:
            parsed = json.loads(candidate)
            if isinstance(parsed, dict):
                return parsed
        except json.JSONDecodeError as exc:
            raise ProviderError(
                f"Model geçerli JSON üretemedi (JSON ayrıştırma hatası: {exc}). Lütfen tekrar deneyin veya Gemini 2.5 Flash seçin.",
                status_code=502,
            ) from exc

    raise ProviderError(
        "Model yanıtından yapılandırılmış analiz JSON'u çıkarılamadı. Seçilen model görsel analiz/JSON talimatını desteklemiyor olabilir.",
        status_code=502,
    )


def normalize_analysis_payload(
    raw: dict[str, Any],
    model_used: str,
    provider_used: str,
) -> AnalyzeResponse:
    """Validate and normalize model JSON into a guaranteed 7-class HAM10000 response."""
    raw_probs = raw.get("class_probabilities") or []
    prob_map: dict[str, tuple[float, str]] = {}

    if isinstance(raw_probs, list):
        for item in raw_probs:
            if not isinstance(item, dict):
                continue
            code = str(item.get("code", "")).strip().upper()
            if code in HAM10000_CLASSES:
                try:
                    prob = float(item.get("probability", 0.0))
                except (TypeError, ValueError):
                    prob = 0.0
                prob = max(0.0, min(100.0, prob))
                reason = str(item.get("reason_tr", "") or "").strip()
                prob_map[code] = (prob, reason)

    # Ensure all 7 classes exist
    for code in HAM10000_CODES:
        if code not in prob_map:
            prob_map[code] = (0.0, "")

    total_prob = sum(p for p, _ in prob_map.values())
    if total_prob > 0 and abs(total_prob - 100.0) > 1.5:
        factor = 100.0 / total_prob
        prob_map = {code: (round(p * factor, 1), r) for code, (p, r) in prob_map.items()}
    else:
        prob_map = {code: (round(p, 1), r) for code, (p, r) in prob_map.items()}

    class_probabilities: list[ClassProbability] = []
    for code in HAM10000_CODES:
        meta = HAM10000_CLASSES[code]
        prob, reason = prob_map[code]
        class_probabilities.append(
            ClassProbability(
                code=code,
                name_tr=meta["name_tr"],
                name_en=meta["name_en"],
                category=meta["category"],
                category_tr=meta["category_tr"],
                probability=prob,
                reason_tr=reason or meta["description_tr"],
            )
        )
    class_probabilities.sort(key=lambda c: c.probability, reverse=True)

    primary_class = str(raw.get("primary_class", "")).strip().upper()
    if primary_class not in HAM10000_CLASSES:
        primary_class = class_probabilities[0].code
    primary_meta = HAM10000_CLASSES[primary_class]

    try:
        confidence = float(raw.get("confidence_percent", class_probabilities[0].probability))
    except (TypeError, ValueError):
        confidence = class_probabilities[0].probability
    confidence = round(max(0.0, min(100.0, confidence)), 1)

    valid_statuses = {
        "malign_suspected",
        "premalignant_suspected",
        "benign_likely",
        "uncertain",
    }
    cancer_status = str(raw.get("cancer_status", "")).strip()
    if cancer_status not in valid_statuses:
        if primary_meta["category"] == "malignant":
            cancer_status = "malign_suspected"
        elif primary_meta["category"] == "premalignant":
            cancer_status = "premalignant_suspected"
        else:
            cancer_status = "benign_likely"

    default_labels = {
        "malign_suspected": "Kanser Şüphesi Yüksek (Malign)",
        "premalignant_suspected": "Ön Kanser / Şüpheli Lezyon (Premalign)",
        "benign_likely": "İyi Huylu Görünümlü (Benign)",
        "uncertain": "Belirsiz / Değerlendirilemedi",
    }
    cancer_status_label_tr = str(raw.get("cancer_status_label_tr", "") or "").strip() or default_labels[cancer_status]

    valid_risks = {"high", "moderate", "low", "unknown"}
    risk_level = str(raw.get("risk_level", "")).strip().lower()
    if risk_level not in valid_risks:
        risk_map = {
            "malign_suspected": "high",
            "premalignant_suspected": "moderate",
            "benign_likely": "low",
            "uncertain": "unknown",
        }
        risk_level = risk_map[cancer_status]

    is_cancer_suspected = raw.get("is_cancer_suspected")
    if not isinstance(is_cancer_suspected, bool):
        is_cancer_suspected = cancer_status in {"malign_suspected", "premalignant_suspected"}

    abcde_raw = raw.get("abcde_findings") or {}
    if not isinstance(abcde_raw, dict):
        abcde_raw = {}
    abcde = ABCDEFindings(
        asymmetry=str(abcde_raw.get("asymmetry") or "Belirtilmedi"),
        border=str(abcde_raw.get("border") or "Belirtilmedi"),
        color=str(abcde_raw.get("color") or "Belirtilmedi"),
        diameter_or_structure=str(abcde_raw.get("diameter_or_structure") or "Belirtilmedi"),
        overall_morphology=str(abcde_raw.get("overall_morphology") or "Belirtilmedi"),
    )

    recs_raw = raw.get("recommendations_tr")
    if isinstance(recs_raw, list) and recs_raw:
        recommendations = [str(r).strip() for r in recs_raw if str(r).strip()]
    else:
        recommendations = [
            "Bu sonuç bir yapay zeka ön analizidir; kesin değerlendirme için bir dermatoloji uzmanına danışılmalıdır.",
            "Araştırma ortamında sonucu eğittiğiniz CNN/ViT modelinin olasılık çıktısı ile karşılaştırmanız önerilir.",
        ]

    summary_tr = str(raw.get("summary_tr") or "").strip() or (
        f"Görsel bulgular öncelikli olarak {primary_meta['name_tr']} ({primary_class}) sınıfı ile uyumlu görünmektedir."
    )
    image_quality_note_tr = str(raw.get("image_quality_note_tr") or "").strip()

    return AnalyzeResponse(
        is_cancer_suspected=is_cancer_suspected,
        cancer_status=cancer_status,  # type: ignore[arg-type]
        cancer_status_label_tr=cancer_status_label_tr,
        risk_level=risk_level,  # type: ignore[arg-type]
        primary_class=primary_class,
        primary_class_name_tr=primary_meta["name_tr"],
        confidence_percent=confidence,
        class_probabilities=class_probabilities,
        abcde_findings=abcde,
        summary_tr=summary_tr,
        recommendations_tr=recommendations,
        image_quality_note_tr=image_quality_note_tr,
        model_used=model_used,
        provider_used=provider_used,
        hybrid_local_model_used=False,
    )


def _extract_gemini_error(response: httpx.Response) -> str:
    try:
        data = response.json()
        err = data.get("error", {})
        msg = err.get("message") or str(data)
    except Exception:
        msg = response.text[:300]
    if response.status_code in (400, 401, 403):
        return f"Gemini API doğrulama/istek hatası ({response.status_code}): {msg}"
    if response.status_code == 404:
        return f"Seçilen model bulunamadı ({response.status_code}): {msg}"
    if response.status_code == 429:
        return f"API kota / hız sınırına ulaşıldı (429). Kısa süre sonra tekrar deneyin veya listeden başka model seçin. Detay: {msg}"
    if response.status_code == 503:
        return (
            f"Seçili Google modeli şu an aşırı yoğun (503). Bu geçici bir sunucu yoğunluğudur; "
            f"Ayarlar'dan 'Canlı Modelleri Getir' deyip başka bir model (örn. gemini-2.5-flash, "
            f"gemini-2.5-flash-lite veya gemma-3-27b-it) seçerek hemen devam edebilirsin. Detay: {msg}"
        )
    return f"Gemini API hatası ({response.status_code}): {msg}"


async def _call_gemini(
    config: ProviderConfig,
    system_prompt: str,
    contents: list[dict[str, Any]],
    expect_json: bool = False,
) -> str:
    api_key = config.api_key.strip().strip('"').strip("'")
    if not api_key:
        raise ProviderError("Lütfen Ayarlar panelinden geçerli bir Gemini API Key girin.", status_code=400)
    if api_key.startswith("dermai-colab-"):
        raise ProviderError(
            "Gemini sekmesinde Colab oturum anahtarı (dermai-colab-...) girili görünüyor. "
            "Lütfen Google AI Studio anahtarınızı (AIza... veya AQ....) girin.",
            status_code=400,
        )

    model = config.model.strip() or "gemini-3.8-flash"
    is_gemma = model.lower().startswith("gemma")

    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    headers = {
        "Content-Type": "application/json",
        "x-goog-api-key": api_key,
    }

    final_contents = contents
    payload: dict[str, Any] = {
        "generationConfig": {
            "temperature": config.temperature,
        }
    }

    if is_gemma:
        # Gemma models on Google AI Studio don't support systemInstruction or responseMimeType
        final_contents = []
        prepended = False
        for msg in contents:
            msg_copy = {"role": msg["role"], "parts": list(msg["parts"])}
            if not prepended and msg_copy["role"] == "user":
                msg_copy["parts"] = [{"text": f"[SİSTEM TALİMATI]\n{system_prompt}\n\n[KULLANICI İSTEĞİ]\n"}] + msg_copy["parts"]
                prepended = True
            final_contents.append(msg_copy)
        if not prepended:
            final_contents.insert(0, {"role": "user", "parts": [{"text": system_prompt}]})
    else:
        payload["systemInstruction"] = {"parts": [{"text": system_prompt}]}
        if expect_json:
            payload["generationConfig"]["responseMimeType"] = "application/json"

    payload["contents"] = final_contents

    resp: httpx.Response | None = None
    retry_delays = (1.0, 2.0, 3.0)
    async with _make_http_client(timeout=90.0) as client:
        for attempt in range(len(retry_delays) + 1):
            try:
                resp = await client.post(url, headers=headers, json=payload)
            except (httpx.ConnectError, httpx.ConnectTimeout, httpx.RemoteProtocolError) as exc:
                if attempt < len(retry_delays):
                    await asyncio.sleep(retry_delays[attempt])
                    continue
                raise ProviderError(
                    f"Google Gemini API sunucusuna bağlanılamadı ({exc}). "
                    f"İnternet/DNS bağlantınızı kontrol edip tekrar deneyin.",
                    status_code=503,
                ) from exc
            except httpx.TimeoutException as exc:
                raise ProviderError("Gemini API isteği zaman aşımına uğradı. Tekrar deneyin.", status_code=504) from exc

            if resp.status_code == 503 and attempt < len(retry_delays):
                await asyncio.sleep(retry_delays[attempt])
                continue
            break

    assert resp is not None
    if resp.status_code >= 400:
        raise ProviderError(_extract_gemini_error(resp), status_code=resp.status_code)

    data = resp.json()
    candidates = data.get("candidates") or []
    if not candidates:
        block_reason = (data.get("promptFeedback") or {}).get("blockReason")
        raise ProviderError(
            f"Model yanıt döndürmedi (Sebep: {block_reason or 'Bilinmiyor'}).",
            status_code=502,
        )

    parts = (candidates[0].get("content") or {}).get("parts") or []
    text_chunks = [p.get("text", "") for p in parts if isinstance(p, dict) and p.get("text")]
    result = "\n".join(text_chunks).strip()
    if not result:
        finish = candidates[0].get("finishReason", "UNKNOWN")
        raise ProviderError(f"Model boş yanıt döndürdü (finishReason: {finish}).", status_code=502)
    return result


async def _call_openai_compatible(
    config: ProviderConfig,
    messages: list[dict[str, Any]],
    expect_json: bool = False,
) -> str:
    base_url = config.base_url.strip().rstrip("/")
    if not base_url:
        raise ProviderError("OpenAI-uyumlu sağlayıcı için Base URL girmelisiniz.", status_code=400)

    is_local = any(host in base_url.lower() for host in ("localhost", "127.0.0.1", "0.0.0.0"))
    api_key = config.api_key.strip()
    if not api_key and not is_local:
        raise ProviderError("Seçilen uzak API sağlayıcısı için API Key gereklidir.", status_code=400)

    endpoint = base_url if base_url.endswith("/chat/completions") else f"{base_url}/chat/completions"
    headers = {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {api_key or 'local-no-key'}",
        "ngrok-skip-browser-warning": "true",
    }
    if "openrouter.ai" in base_url.lower():
        headers["HTTP-Referer"] = "http://localhost:8000"
        headers["X-Title"] = "DermAI Lab"

    payload: dict[str, Any] = {
        "model": config.model.strip() or "google/medgemma-1.5-4b-it",
        "messages": messages,
        "temperature": config.temperature,
    }
    # Note: Not forcing response_format=json_object universally because some Ollama/OpenRouter vision models reject it.
    if expect_json and "localhost" not in base_url.lower() and "127.0.0.1" not in base_url.lower():
        # Keep instructions strong in system prompt instead of risking 400 on strict providers
        pass

    resp: httpx.Response | None = None
    async with _make_http_client(timeout=180.0) as client:
        for attempt in range(3):
            try:
                resp = await client.post(endpoint, headers=headers, json=payload)
            except (httpx.ConnectError, httpx.ConnectTimeout, httpx.RemoteProtocolError) as exc:
                if colab_origin(base_url):
                    raise ProviderError(
                        "Colab tüneline ulaşılamadı. Oturumu ve son hücredeki Base URL’yi kontrol edin.",
                        status_code=503,
                    ) from exc
                if attempt < 2:
                    await asyncio.sleep(1.5 * (attempt + 1))
                    continue
                if is_local:
                    raise ProviderError(
                        f"Yerel model sunucusuna ({base_url}) bağlanılamadı. Ollama veya LM Studio'nun çalıştığından emin olun.",
                        status_code=503,
                    ) from exc
                raise ProviderError(f"API sunucusuna ({endpoint}) bağlanılamadı: {exc}", status_code=503) from exc
            except httpx.TimeoutException as exc:
                raise ProviderError("Model yanıtı zaman aşımına uğradı.", status_code=504) from exc

            if resp.status_code == 503 and attempt == 0:
                await asyncio.sleep(2.0)
                continue
            break

    assert resp is not None

    if resp.status_code == 524:
        raise ProviderError(
            "Cloudflare zaman aşımı (524): Colab sunucusu yanıtı 100 saniyeden uzun sürdü. "
            "Güncel Colab notebook'unu (float16 hızlandırmalı) çalıştırıp tekrar deneyin.",
            status_code=504,
        )
    if resp.status_code >= 400:
        try:
            err_json = resp.json()
            err_msg = (err_json.get("error") or {}).get("message") if isinstance(err_json.get("error"), dict) else str(err_json)
        except Exception:
            raw_txt = resp.text.strip()
            err_msg = "HTML hata sayfası döndü (sunucu/tünel geçici olarak erişilemiyor)." if raw_txt.lower().startswith("<!doctype") or raw_txt.lower().startswith("<html") else raw_txt[:300]
        raise ProviderError(f"API hatası ({resp.status_code}): {err_msg}", status_code=resp.status_code)

    data = resp.json()
    choices = data.get("choices") or []
    if not choices:
        raise ProviderError("Model boş choices listesi döndürdü.", status_code=502)

    content = (choices[0].get("message") or {}).get("content", "")
    if isinstance(content, list):
        content = "\n".join(c.get("text", "") for c in content if isinstance(c, dict))
    result = str(content).strip()
    if not result:
        raise ProviderError("Model boş metin yanıtı döndürdü.", status_code=502)
    return result


async def analyze_skin_image(
    image_base64: str,
    mime_type: str,
    clinical_note: str,
    config: ProviderConfig,
) -> AnalyzeResponse:
    """Analyze a skin lesion image against HAM10000 7 classes using the selected provider."""
    raw_b64, resolved_mime = strip_base64_prefix(image_base64, mime_type)

    user_prompt = (
        "Bu cilt/dermoskopi görüntüsünü HAM10000 7-sınıf sistemine göre analiz et. "
        "Kanser şüphesi olup olmadığını, en olası sınıfı, 7 sınıfın olasılık dağılımını ve ABCDE bulgularını "
        "yalnızca belirtilen JSON formatında döndür."
    )
    if clinical_note.strip():
        user_prompt += f"\n\nKullanıcının ek klinik/araştırma notu: {clinical_note.strip()}"

    if config.provider == "gemini":
        contents = [
            {
                "role": "user",
                "parts": [
                    {"text": user_prompt},
                    {"inline_data": {"mime_type": resolved_mime, "data": raw_b64}},
                ],
            }
        ]
        text_output = await _call_gemini(config, ANALYSIS_SYSTEM_PROMPT, contents, expect_json=True)
    else:
        messages = [
            {"role": "system", "content": ANALYSIS_SYSTEM_PROMPT},
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": user_prompt},
                    {
                        "type": "image_url",
                        "image_url": {"url": f"data:{resolved_mime};base64,{raw_b64}"},
                    },
                ],
            },
        ]
        text_output = await _call_openai_compatible(config, messages, expect_json=True)

    parsed = extract_json_object(text_output)
    return normalize_analysis_payload(
        raw=parsed,
        model_used=config.model.strip(),
        provider_used=config.provider,
    )


def _sanitize_chat_messages(messages: list[ChatMessage]) -> list[ChatMessage]:
    """Ensure chat turns strictly start with 'user' and alternate user/assistant.

    Gemma 3 / MedGemma 1.5 Jinja chat templates raise TemplateError (500) if a
    conversation starts with 'assistant' or has consecutive same-role messages.
    """
    cleaned: list[ChatMessage] = []
    for msg in messages:
        content = (msg.content or "").strip()
        if not content:
            continue
        # Drop any leading assistant turns (analysis context is already in system prompt)
        if not cleaned and msg.role != "user":
            continue
        if cleaned and cleaned[-1].role == msg.role:
            cleaned[-1] = ChatMessage(
                role=msg.role,
                content=f"{cleaned[-1].content}\n\n{content}",
            )
        else:
            cleaned.append(ChatMessage(role=msg.role, content=content))
    return cleaned


async def chat_with_assistant(
    messages: list[ChatMessage],
    image_base64: str | None,
    mime_type: str,
    analysis_context: dict[str, Any] | None,
    config: ProviderConfig,
) -> str:
    """Run a multi-turn conversation grounded in the uploaded image and HAM10000 analysis."""
    messages = _sanitize_chat_messages(messages)
    if not messages:
        raise ProviderError("Sohbet mesajı boş olamaz.", status_code=400)

    system_prompt = CHAT_SYSTEM_PROMPT
    if analysis_context:
        compact_ctx = json.dumps(analysis_context, ensure_ascii=False)
        system_prompt += (
            "\n\n[YÜKLENEN GÖRSELİN ÖN ANALİZ ÖZETİ]\n"
            f"{compact_ctx}\n"
            "Kullanıcı görsel hakkında soru sorduğunda bu bulguları ve ekli görseli dikkate alarak yanıt ver."
        )

    raw_b64: str | None = None
    resolved_mime = mime_type
    if image_base64:
        raw_b64, resolved_mime = strip_base64_prefix(image_base64, mime_type)
        if not analysis_context:
            system_prompt += (
                "\nSon soruyla birlikte bir görsel gönderildi. Ön analiz gerektirmeden "
                "soruyu doğrudan ekli görsele göre yanıtla. Görülemeyen ayrıntıları belirt."
            )

    if config.provider == "gemini":
        gemini_contents: list[dict[str, Any]] = []
        for idx, msg in enumerate(messages):
            role = "user" if msg.role == "user" else "model"
            parts: list[dict[str, Any]] = [{"text": msg.content}]
            if role == "user" and raw_b64 and idx == len(messages) - 1:
                parts.append({"inline_data": {"mime_type": resolved_mime, "data": raw_b64}})
            gemini_contents.append({"role": role, "parts": parts})
        return await _call_gemini(config, system_prompt, gemini_contents, expect_json=False)

    openai_messages: list[dict[str, Any]] = [{"role": "system", "content": system_prompt}]
    is_small_gemma = "gemma" in (config.model or "").lower()
    for idx, msg in enumerate(messages):
        is_last_user = msg.role == "user" and idx == len(messages) - 1
        text_content = msg.content
        if is_small_gemma and is_last_user:
            text_content = (
                f"{msg.content}\n\n"
                "[HATIRLATMA: Yalnızca dermatoloji, cilt kanseri, dermoskopi ve ilgili tıbbi yapay zeka sorularını yanıtla. "
                "Eğer bu soru alan dışıysa (oyun, film, spor, genel kültür vb.) ASLA bilgi verme ve nazikçe alan dışı olduğunu söyle.]"
            )
        if is_last_user and raw_b64:
            openai_messages.append(
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": text_content},
                        {
                            "type": "image_url",
                            "image_url": {"url": f"data:{resolved_mime};base64,{raw_b64}"},
                        },
                    ],
                }
            )
        else:
            openai_messages.append({"role": msg.role, "content": text_content})

    return await _call_openai_compatible(config, openai_messages, expect_json=False)


async def test_provider_connection(config: ProviderConfig) -> str:
    """Verify API key and model reachability with a tiny prompt."""
    ping_prompt = "Sadece 'Bağlantı başarılı' yaz."
    if config.provider == "gemini":
        contents = [{"role": "user", "parts": [{"text": ping_prompt}]}]
        return await _call_gemini(config, "Kısa yanıt ver.", contents, expect_json=False)

    messages = [
        {"role": "system", "content": "Kısa yanıt ver."},
        {"role": "user", "content": ping_prompt},
    ]
    return await _call_openai_compatible(config, messages, expect_json=False)


async def list_provider_models(config: ProviderConfig) -> list[dict[str, str]]:
    """Fetch live available models from Gemini API or OpenAI-compatible endpoint."""
    if config.provider == "gemini":
        api_key = config.api_key.strip().strip('"').strip("'")
        if not api_key:
            raise ProviderError("Canlı model listesini çekmek için önce Gemini API Key girin.", status_code=400)
        if api_key.startswith("dermai-colab-"):
            raise ProviderError(
                "Gemini sekmesinde Colab oturum anahtarı girili. Google AI Studio API Key (AIza... / AQ....) girin.",
                status_code=400,
            )

        url = "https://generativelanguage.googleapis.com/v1beta/models?pageSize=100"
        headers = {"x-goog-api-key": api_key}
        resp = None
        async with _make_http_client(timeout=30.0) as client:
            for attempt in range(3):
                try:
                    resp = await client.get(url, headers=headers)
                    break
                except httpx.HTTPError as exc:
                    if attempt < 2:
                        await asyncio.sleep(1.0 * (attempt + 1))
                        continue
                    raise ProviderError(f"Model listesi alınamadı ({exc}). İnternet/DNS bağlantınızı kontrol edin.", status_code=503) from exc
        assert resp is not None

        if resp.status_code >= 400:
            raise ProviderError(_extract_gemini_error(resp), status_code=resp.status_code)

        models_raw = resp.json().get("models") or []
        results: list[dict[str, str]] = []
        for m in models_raw:
            methods = m.get("supportedGenerationMethods") or []
            if "generateContent" not in methods:
                continue
            full_name = str(m.get("name") or "")
            model_id = full_name.removeprefix("models/")
            if not model_id:
                continue
            # Filter to Gemini & Gemma chat/vision models (skip pure embedding/imagen/veo/tts models)
            lower_id = model_id.lower()
            if not (lower_id.startswith("gemini") or lower_id.startswith("gemma")):
                continue
            if any(skip in lower_id for skip in ("embedding", "tts", "audio", "robotics", "computer-use")):
                continue
            display = str(m.get("displayName") or model_id)
            results.append({
                "id": model_id,
                "label": f"{display} ({model_id})",
                "note": str(m.get("description") or "")[:140],
            })
        # Prefer newest flash/pro/gemma models at the top
        results.sort(key=lambda x: (not x["id"].startswith("gemini-3"), "flash" not in x["id"], x["id"]))
        return results

    # OpenAI-compatible GET /models
    base_url = config.base_url.strip().rstrip("/")
    if not base_url:
        raise ProviderError("Base URL boş olamaz.", status_code=400)
    endpoint = f"{base_url}/models"
    headers = {}
    if config.api_key.strip():
        headers["Authorization"] = f"Bearer {config.api_key.strip()}"
    try:
        async with _make_http_client(timeout=30.0) as client:
            resp = await client.get(endpoint, headers=headers)
    except httpx.HTTPError as exc:
        raise ProviderError(f"Sunucudan model listesi alınamadı ({endpoint}): {exc}", status_code=503) from exc

    if resp.status_code >= 400:
        raise ProviderError(f"Model listesi hatası ({resp.status_code}): {resp.text[:200]}", status_code=resp.status_code)

    data = resp.json().get("data") or []
    results = []
    for item in data[:80]:
        mid = str(item.get("id") or "")
        if mid:
            results.append({"id": mid, "label": mid, "base_url": base_url, "note": "Sunucudan canlı çekildi"})
    return results
