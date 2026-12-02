"""Pydantic schemas and HAM10000 7-class definitions."""

from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field


HAM10000_CLASSES: dict[str, dict[str, str]] = {
    "MEL": {
        "code": "MEL",
        "name_tr": "Melanom",
        "name_en": "Melanoma",
        "category": "malignant",
        "category_tr": "Malign (Kanserli)",
        "description_tr": "Melanositlerden kaynaklanan, erken teşhisin kritik olduğu agresif cilt kanseri türü.",
    },
    "BCC": {
        "code": "BCC",
        "name_tr": "Bazal Hücreli Karsinom",
        "name_en": "Basal Cell Carcinoma",
        "category": "malignant",
        "category_tr": "Malign (Kanserli)",
        "description_tr": "En sık görülen cilt kanseri türüdür; genellikle yavaş büyür ve lokal invazivdir.",
    },
    "AKIEC": {
        "code": "AKIEC",
        "name_tr": "Aktinik Keratoz / Bowen Hastalığı",
        "name_en": "Actinic Keratoses / Intraepithelial Carcinoma",
        "category": "premalignant",
        "category_tr": "Premalign / Erken Malign",
        "description_tr": "Güneş hasarına bağlı gelişen, skuamöz hücreli karsinoma dönüşebilen ön kanser veya in-situ lezyon.",
    },
    "BKL": {
        "code": "BKL",
        "name_tr": "Benign Keratoz Benzeri Lezyon",
        "name_en": "Benign Keratosis-like Lesions",
        "category": "benign",
        "category_tr": "Benign (İyi Huylu)",
        "description_tr": "Seboreik keratoz, solar lentigo ve liken planus benzeri keratozları içeren iyi huylu grup.",
    },
    "DF": {
        "code": "DF",
        "name_tr": "Dermatofibrom",
        "name_en": "Dermatofibroma",
        "category": "benign",
        "category_tr": "Benign (İyi Huylu)",
        "description_tr": "Genellikle küçük travmalar sonrası oluşan sert, iyi huylu fibröz cilt nodülü.",
    },
    "NV": {
        "code": "NV",
        "name_tr": "Melanositik Nevüs (Ben)",
        "name_en": "Melanocytic Nevi",
        "category": "benign",
        "category_tr": "Benign (İyi Huylu)",
        "description_tr": "Melanositlerin iyi huylu proliferasyonu sonucu oluşan yaygın pigmentli benler.",
    },
    "VASC": {
        "code": "VASC",
        "name_tr": "Vasküler Lezyon",
        "name_en": "Vascular Lesions",
        "category": "benign",
        "category_tr": "Benign (İyi Huylu)",
        "description_tr": "Anjiyom, anjiyokeratom, piyojenik granülom ve kanama kaynaklı iyi huylu damarsal lezyonlar.",
    },
}

HAM10000_CODES = list(HAM10000_CLASSES.keys())


class ProviderConfig(BaseModel):
    provider: Literal["gemini", "openai_compatible"] = "gemini"
    api_key: str = Field(default="", description="API key for selected provider")
    model: str = Field(default="gemini-3.8-flash", description="Model identifier")
    base_url: str = Field(
        default="https://openrouter.ai/api/v1",
        description="Base URL for OpenAI-compatible endpoints (Ollama, LM Studio, OpenRouter, etc.)",
    )
    temperature: float = Field(default=0.2, ge=0.0, le=1.5)


class AnalyzeRequest(BaseModel):
    image_base64: str = Field(..., description="Base64-encoded image string (with or without data URL prefix)")
    mime_type: str = Field(default="image/jpeg")
    clinical_note: str = Field(default="", description="Optional clinical/context note from user")
    config: ProviderConfig


class ClassProbability(BaseModel):
    code: str
    name_tr: str
    name_en: str
    category: str
    category_tr: str
    probability: float = Field(ge=0.0, le=100.0)
    reason_tr: str = ""


class ABCDEFindings(BaseModel):
    asymmetry: str = "Değerlendirilemedi"
    border: str = "Değerlendirilemedi"
    color: str = "Değerlendirilemedi"
    diameter_or_structure: str = "Değerlendirilemedi"
    overall_morphology: str = "Değerlendirilemedi"


class AnalyzeResponse(BaseModel):
    is_cancer_suspected: bool
    cancer_status: Literal[
        "malign_suspected",
        "premalignant_suspected",
        "benign_likely",
        "uncertain",
    ]
    cancer_status_label_tr: str
    risk_level: Literal["high", "moderate", "low", "unknown"]
    primary_class: str
    primary_class_name_tr: str
    confidence_percent: float = Field(ge=0.0, le=100.0)
    class_probabilities: list[ClassProbability]
    abcde_findings: ABCDEFindings
    summary_tr: str
    recommendations_tr: list[str]
    image_quality_note_tr: str = ""
    model_used: str = ""
    provider_used: str = ""
    hybrid_local_model_used: bool = False


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class ChatRequest(BaseModel):
    messages: list[ChatMessage]
    image_base64: str | None = None
    mime_type: str = "image/jpeg"
    analysis_context: dict | None = None
    config: ProviderConfig


class ChatResponse(BaseModel):
    reply: str
    model_used: str
    provider_used: str


class ConnectionTestRequest(BaseModel):
    config: ProviderConfig


class ConnectionTestResponse(BaseModel):
    ok: bool
    message: str
    model_used: str
    provider_used: str
