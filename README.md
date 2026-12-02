# DermAI Lab — Cilt Kanseri (HAM10000) AI Analiz & Sohbet Arayüzü

API key tabanlı (**0% yerel GPU kullanımı**), model eğitimi gerektirmeyen, HAM10000 7-sınıf cilt kanseri ön analizi ve çok turlu AI sohbet web uygulaması.

## Özellikler
- **0% Yerel GPU / VRAM Kullanımı:** Tüm çıkarım Gemini API veya uzak/açık model API'leri üzerinden çalışır; arka planda çalışan CNN/ViT eğitimini etkilemez.
- **HAM10000 7 Sınıf Ön Analizi:** `MEL`, `BCC`, `AKIEC`, `BKL`, `DF`, `NV`, `VASC` için kanser şüphesi özeti, olasılık dağılımı, ABCDE dermoskopik bulgular ve JSON dışa aktarım.
- **Çok Turlu AI Sohbet:** Yüklenen görsel ve analiz bağlamı korunarak AI ile doğrudan soru-cevap.
- **Çoklu Model / Sağlayıcı Desteği:**
  - **Google AI Studio (Gemini API Key):** Güncel Gemini modelleri (`gemini-3.8-flash`, `gemini-2.5-flash`, `gemini-2.5-pro`) ve açık ağırlıklı **Gemma 3** (`gemma-3-27b-it`, `gemma-3-12b-it`) + tek tıkla **Canlı Modelleri Getir**.
  - **OpenAI-Uyumlu Açık Modeller:** OpenRouter, yerel Ollama (`gemma3`, `medgemma`), LM Studio veya özel endpoint.
- **Geleceğe Hazır CNN/ViT Entegrasyonu:** `backend/local_model_hook.py` dosyası, kendi eğittiğiniz PyTorch CNN/ViT `.pt`/`.pth` modelini hibrit olarak bağlayabilmeniz için hazır şablon içerir.
- **Güvenli Anahtar Yönetimi:** API anahtarları koda veya `.env` dosyasına kaydedilmez; yalnızca kullanıcının kendi tarayıcısındaki `localStorage` alanında tutulur.

## Kurulum ve Çalıştırma

```bash
git clone https://github.com/kdrhanegrilmez/DermAILab.git
cd DermAILab
```

### Hızlı Başlatma (Windows)
`run.bat` dosyasına çift tıklamanız veya terminalden çalıştırmanız yeterlidir:
```powershell
.\run.bat
```

### Manuel Başlatma (Windows / Linux / macOS)
```bash
python -m venv .venv
# Windows:
.venv\Scripts\activate
# Linux / macOS:
# source .venv/bin/activate

pip install -r requirements.txt
uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload
```

Ardından tarayıcıda şu adresi açın:
**http://127.0.0.1:8000**

## İlk Kullanım
1. Sağ üstteki **API & Model Ayarları** butonuna tıklayın.
2. Google AI Studio'dan aldığınız Gemini API anahtarını girin (veya OpenRouter / yerel Ollama seçin).
3. **Canlı Modelleri Getir** → **Bağlantıyı Test Et** → **Kaydet** adımlarını tamamlayın.
4. Bir cilt/dermoskopi görseli sürükle-bırak (veya `Ctrl+V` ile yapıştırın) ve **Görseli Analiz Et** butonuna tıklayın.

> **Tıbbi Uyarı:** Bu uygulama yalnızca akademik araştırma, eğitim ve karar destek prototipi amaçlıdır; kesin tıbbi tanı yerine geçmez.
