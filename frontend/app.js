/* DermLab Frontend Logic */

const LEGACY_STORAGE_KEY = "dermai_lab_config_v1";
const PROFILES_STORAGE_KEY = "dermai_lab_profiles_v2";
const TAB_PROFILE_SESSION_KEY = "dermai_lab_tab_profile_v2";
const LAST_PROFILE_KEY = "dermai_lab_last_profile_v2";
const THEME_KEY = "dermai_lab_theme";

const DEFAULT_PROFILES = {
  gemini: {
    provider: "gemini",
    api_key: "",
    model: "gemini-3.8-flash",
    base_url: "",
    temperature: 0.2,
  },
  medgemma_colab: {
    provider: "openai_compatible",
    api_key: "",
    model: "google/medgemma-1.5-4b-it",
    base_url: "",
    temperature: 0.2,
  },
  openai_compatible: {
    provider: "openai_compatible",
    api_key: "",
    model: "google/gemma-3-27b-it",
    base_url: "https://router.huggingface.co/v1",
    temperature: 0.2,
  },
};

function cloneProfiles(src) {
  return {
    gemini: { ...DEFAULT_PROFILES.gemini, ...(src && src.gemini) },
    medgemma_colab: { ...DEFAULT_PROFILES.medgemma_colab, ...(src && src.medgemma_colab) },
    openai_compatible: { ...DEFAULT_PROFILES.openai_compatible, ...(src && src.openai_compatible) },
  };
}

function loadProfiles() {
  try {
    const saved = localStorage.getItem(PROFILES_STORAGE_KEY);
    if (saved) {
      const parsed = cloneProfiles(JSON.parse(saved));
      if (parsed.gemini.model === "gemini-2.0-flash") {
        parsed.gemini.model = "gemini-3.8-flash";
      }
      return parsed;
    }
    // Migrate legacy single-config storage into the appropriate isolated profile
    const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw);
      const profiles = cloneProfiles(DEFAULT_PROFILES);
      const key = (legacy.api_key || "").trim();
      const model = (legacy.model || "").trim();
      const baseUrl = (legacy.base_url || "").trim();
      if (legacy.provider === "gemini" && !key.startsWith("dermai-colab-")) {
        profiles.gemini = {
          ...profiles.gemini,
          api_key: key,
          model: model === "gemini-2.0-flash" ? "gemini-3.8-flash" : (model || profiles.gemini.model),
          temperature: legacy.temperature ?? 0.2,
        };
      } else if (model.includes("medgemma") || baseUrl.includes("trycloudflare.com") || key.startsWith("dermai-colab-")) {
        profiles.medgemma_colab = {
          ...profiles.medgemma_colab,
          api_key: key,
          model: model || "google/medgemma-1.5-4b-it",
          base_url: baseUrl,
          temperature: legacy.temperature ?? 0.2,
        };
      } else {
        profiles.openai_compatible = {
          ...profiles.openai_compatible,
          api_key: key,
          model: model || profiles.openai_compatible.model,
          base_url: baseUrl || profiles.openai_compatible.base_url,
          temperature: legacy.temperature ?? 0.2,
        };
      }
      localStorage.setItem(PROFILES_STORAGE_KEY, JSON.stringify(profiles));
      return profiles;
    }
  } catch {
    // ignore storage errors
  }
  return cloneProfiles(DEFAULT_PROFILES);
}

function loadActiveProfileForTab() {
  try {
    const fromTab = sessionStorage.getItem(TAB_PROFILE_SESSION_KEY);
    if (fromTab && DEFAULT_PROFILES[fromTab]) return fromTab;
    const last = localStorage.getItem(LAST_PROFILE_KEY);
    if (last && DEFAULT_PROFILES[last]) return last;
  } catch {
    // ignore
  }
  return "gemini";
}

const initialProfiles = loadProfiles();
const initialActiveProfile = loadActiveProfileForTab();

const state = {
  profiles: initialProfiles,
  activeProfile: initialActiveProfile,
  config: { ...initialProfiles[initialActiveProfile] },
  meta: null,
  imageBase64: null,
  imageMime: "image/jpeg",
  imageFileName: "",
  analysis: null,
  chatHistory: [], // [{role: "user"|"assistant", content: "..."}]
  busyAnalyze: false,
  busyChat: false,
};

// DOM Elements
const els = {
  activeModelLabel: document.getElementById("activeModelLabel"),
  apiKeyDot: document.getElementById("apiKeyDot"),
  openSettingsBtn: document.getElementById("openSettingsBtn"),

  dropzone: document.getElementById("dropzone"),
  fileInput: document.getElementById("fileInput"),
  pickFileBtn: document.getElementById("pickFileBtn"),
  dropzoneEmpty: document.getElementById("dropzoneEmpty"),
  previewWrapper: document.getElementById("previewWrapper"),
  imagePreview: document.getElementById("imagePreview"),
  imageMeta: document.getElementById("imageMeta"),
  clearImageBtn: document.getElementById("clearImageBtn"),
  clinicalNoteInput: document.getElementById("clinicalNoteInput"),
  analyzeBtn: document.getElementById("analyzeBtn"),
  analyzeSpinner: document.getElementById("analyzeSpinner"),
  analyzeBtnText: document.getElementById("analyzeBtnText"),
  analyzeError: document.getElementById("analyzeError"),

  hamLegendGrid: document.getElementById("hamLegendGrid"),
  resultsContainer: document.getElementById("resultsContainer"),
  verdictCard: document.getElementById("verdictCard"),
  verdictTitle: document.getElementById("verdictTitle"),
  riskBadge: document.getElementById("riskBadge"),
  exportJsonBtn: document.getElementById("exportJsonBtn"),
  primaryClassCode: document.getElementById("primaryClassCode"),
  primaryClassName: document.getElementById("primaryClassName"),
  primaryClassSub: document.getElementById("primaryClassSub"),
  confidenceValue: document.getElementById("confidenceValue"),
  summaryText: document.getElementById("summaryText"),
  qualityNote: document.getElementById("qualityNote"),
  probList: document.getElementById("probList"),
  abcdeGrid: document.getElementById("abcdeGrid"),
  recsList: document.getElementById("recsList"),

  chatContextChip: document.getElementById("chatContextChip"),
  clearChatBtn: document.getElementById("clearChatBtn"),
  chatMessages: document.getElementById("chatMessages"),
  quickPrompts: document.getElementById("quickPrompts"),
  chatInput: document.getElementById("chatInput"),
  sendChatBtn: document.getElementById("sendChatBtn"),
  chatSpinner: document.getElementById("chatSpinner"),
  sendBtnText: document.getElementById("sendBtnText"),

  settingsModal: document.getElementById("settingsModal"),
  closeSettingsBtn: document.getElementById("closeSettingsBtn"),
  medgemmaColabBanner: document.getElementById("medgemmaColabBanner"),
  refreshModelsBtn: document.getElementById("refreshModelsBtn"),
  presetSelect: document.getElementById("presetSelect"),
  presetNote: document.getElementById("presetNote"),
  modelInput: document.getElementById("modelInput"),
  baseUrlGroup: document.getElementById("baseUrlGroup"),
  baseUrlInput: document.getElementById("baseUrlInput"),
  apiKeyInput: document.getElementById("apiKeyInput"),
  apiKeyHelpLink: document.getElementById("apiKeyHelpLink"),
  toggleKeyVisBtn: document.getElementById("toggleKeyVisBtn"),
  tempRange: document.getElementById("tempRange"),
  tempValue: document.getElementById("tempValue"),
  testResultBox: document.getElementById("testResultBox"),
  wipeKeyBtn: document.getElementById("wipeKeyBtn"),
  testConnBtn: document.getElementById("testConnBtn"),
  testSpinner: document.getElementById("testSpinner"),
  saveSettingsBtn: document.getElementById("saveSettingsBtn"),
};

// ---------------- Config & Theme ----------------

function persistProfiles(profiles) {
  state.profiles = cloneProfiles(profiles);
  state.config = { ...state.profiles[state.activeProfile] };
  try {
    localStorage.setItem(PROFILES_STORAGE_KEY, JSON.stringify(state.profiles));
  } catch {
    // ignore
  }
  updateTopbarStatus();
}

function setActiveProfileForTab(profileKey) {
  if (!DEFAULT_PROFILES[profileKey]) return;
  state.activeProfile = profileKey;
  state.config = { ...state.profiles[profileKey] };
  try {
    sessionStorage.setItem(TAB_PROFILE_SESSION_KEY, profileKey);
    localStorage.setItem(LAST_PROFILE_KEY, profileKey);
  } catch {
    // ignore
  }
  updateTopbarStatus();
}

function applyTheme(mode) {
  const theme = mode === "dark" ? "dark" : "light";
  document.documentElement.dataset.theme = theme;
  document.querySelectorAll("[data-mode]").forEach(button => {
    button.setAttribute("aria-pressed", String(button.dataset.mode === theme));
  });
}

function initTheme() {
  applyTheme(localStorage.getItem(THEME_KEY));
  document.querySelectorAll("[data-mode]").forEach(button => {
    button.addEventListener("click", () => {
      applyTheme(button.dataset.mode);
      localStorage.setItem(THEME_KEY, button.dataset.mode);
    });
  });
  window.addEventListener("storage", e => {
    if (e.key === THEME_KEY) applyTheme(e.newValue);
  });
}

function isProfileReady(cfg) {
  if (!cfg) return false;
  if (cfg.provider === "gemini") {
    const key = (cfg.api_key || "").trim();
    return Boolean(key) && !key.startsWith("dermai-colab-");
  }
  const url = (cfg.base_url || "").trim().toLowerCase();
  if (!url || url.includes("buraya-colab-url")) return false;
  const isLocal = url.includes("localhost") || url.includes("127.0.0.1");
  return isLocal || Boolean(cfg.api_key && cfg.api_key.trim());
}

function isConfigReady() {
  return isProfileReady(state.config);
}

let colabProbe;
let colabTimer;

function renderConnection(status) {
  const [color, label, description] = {
    missing: ["amber", "", "Bağlantı ayarları eksik"],
    configured: ["neutral", "", "Ayarlar kayıtlı, bağlantı kontrol edilmedi"],
    checking: ["amber", "Kontrol ediliyor", "Colab tüneli kontrol ediliyor"],
    online: ["green", "Bağlı", "Colab sunucusu erişilebilir. Anahtar için ayarlardan bağlantıyı test edin."],
    offline: ["red", "Erişilemiyor", "Colab’a ulaşılamıyor. Oturumu kontrol edin. Tünel yenilendiyse son hücredeki Base URL ve oturum anahtarını güncelleyin."],
    unknown: ["amber", "Belirsiz", "DermLab bağlantıyı doğrulayamadı. Yerel sunucuyu kontrol edin."],
  }[status];
  els.apiKeyDot.className = "dot dot-" + color;
  els.apiKeyDot.title = description;
  byId("connectionLabel").textContent = label;
  const warning = status === "offline" || status === "unknown";
  byId("connectionWarning").hidden = !warning;
  byId("connectionReason").textContent = warning ? description : "";
  byId("useGemini").hidden = status !== "offline";
}

async function monitorColab(reset = false) {
  clearTimeout(colabTimer);
  colabProbe?.abort();
  colabProbe = null;
  if (state.activeProfile !== "medgemma_colab" || !isConfigReady()) {
    renderConnection(isConfigReady() ? "configured" : "missing");
    return;
  }
  if (reset) renderConnection("checking");
  if (document.hidden) return;
  const probe = new AbortController();
  colabProbe = probe;
  byId("retryColab").disabled = true;
  const deadline = setTimeout(() => probe.abort(), 10000);
  let status = "unknown";
  try {
    const res = await fetch("/api/colab-health", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ base_url: state.config.base_url }),
      signal: probe.signal,
    });
    if (res.ok) status = (await res.json()).status;
  } catch {
    // A failed local request cannot establish whether the remote tunnel is down.
  } finally {
    clearTimeout(deadline);
    if (probe === colabProbe) {
      colabProbe = null;
      byId("retryColab").disabled = false;
      if (status === "unsupported") {
        renderConnection("configured");
      } else {
        renderConnection(["online", "offline"].includes(status) ? status : "unknown");
        colabTimer = setTimeout(monitorColab, 60000);
      }
    }
  }
}

function updateTopbarStatus() {
  const labelMap = {
    gemini: "Gemini API",
    medgemma_colab: "Colab",
    openai_compatible: "OpenAI-API",
  };
  const badge = labelMap[state.activeProfile] || "API";
  els.activeModelLabel.textContent = state.config.model.replace(/^gemini-/, "Gemini ").replace(/-flash$/, " Flash");
  els.activeModelLabel.title = badge;
  monitorColab(true);

  document.querySelectorAll("[data-switch-profile]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.switchProfile === state.activeProfile);
  });

  document.title = "DermLab";
}

// ---------------- Metadata & Legend ----------------

async function loadMeta() {
  try {
    const res = await fetch("/api/meta", { cache: "no-store" });
    if (!res.ok) return;
    state.meta = await res.json();
    renderHamLegend(state.meta.classes);
    populatePresets(state.activeProfile, state.config.model);
  } catch (err) {
    console.error("Meta yüklenemedi:", err);
  }
}

function renderHamLegend(classes) {
  if (!classes) return;
  els.hamLegendGrid.innerHTML = "";
  Object.values(classes).forEach((cls) => {
    const div = document.createElement("div");
    div.className = "legend-item";
    div.innerHTML = `
      <div class="legend-top">
        <span class="legend-code">${escapeHtml(cls.code)}</span>
        <span class="badge badge-${escapeHtml(cls.category)}">${escapeHtml(cls.category_tr)}</span>
      </div>
      <div class="legend-name">${escapeHtml(cls.name_tr)}</div>
      <div class="legend-desc">${escapeHtml(cls.description_tr)}</div>
    `;
    els.hamLegendGrid.appendChild(div);
  });
}

// ---------------- Image Upload & Paste ----------------

function handleImageFile(file) {
  if (busy()) return;
  const version = ++imageVersion;
  if (!file || !file.type.startsWith("image/")) {
    showAnalyzeError("Lütfen geçerli bir görsel dosyası (PNG, JPG, WEBP) seçin.");
    return;
  }
  if (file.size > 15 * 1024 * 1024) {
    showAnalyzeError("Görsel 15 MB'dan büyük. Lütfen daha küçük bir dosya seçin.");
    return;
  }

  hideAnalyzeError();
  const reader = new FileReader();
  readingImage = true;
  els.sendChatBtn.disabled = true;
  function finishReading() {
    readingImage = false;
    els.sendChatBtn.disabled = false;
    els.fileInput.value = "";
  }
  reader.onerror = () => {
    finishReading();
    showAnalyzeError("Görsel okunamadı. Dosyayı tekrar seçin.");
  };
  reader.onload = (e) => {
    finishReading();
    if (version !== imageVersion || busy()) return;
    const dataUrl = e.target.result;
    els.clinicalNoteInput.value = "";
    byId("analysisOptions").open = false;
    state.imageBase64 = dataUrl;
    state.imageMime = file.type || "image/jpeg";
    state.imageFileName = file.name || "pasted-image.png";
    state.analysis = null;

    els.imagePreview.src = dataUrl;
    els.dropzoneEmpty.classList.add("hidden");
    els.previewWrapper.classList.remove("hidden");
    els.clearImageBtn.classList.remove("hidden");
    els.analyzeBtn.disabled = false;

    const imgObj = new Image();
    imgObj.onload = () => {
      if (version !== imageVersion) return;
      const kb = Math.round(file.size / 1024);
      els.imageMeta.textContent = `${state.imageFileName} • ${imgObj.width}×${imgObj.height} px • ${kb} KB`;
    };
    imgObj.src = dataUrl;

    els.resultsContainer.classList.add("hidden");
    updateChatContextUI();
    renderQuickPrompts();
    els.chatInput.focus();
    saveThread();
  };
  reader.readAsDataURL(file);
}

function clearImage() {
  imageVersion++;
  state.imageBase64 = null;
  state.imageFileName = "";
  state.analysis = null;
  els.fileInput.value = "";
  els.imagePreview.src = "";
  els.previewWrapper.classList.add("hidden");
  els.dropzoneEmpty.classList.remove("hidden");
  els.clearImageBtn.classList.add("hidden");
  els.analyzeBtn.disabled = true;
  els.resultsContainer.classList.add("hidden");
  hideAnalyzeError();
  updateChatContextUI();
  renderQuickPrompts();
}

function showAnalyzeError(msg) {
  els.analyzeError.textContent = msg;
  els.analyzeError.classList.remove("hidden");
}

function hideAnalyzeError() {
  els.analyzeError.classList.add("hidden");
  els.analyzeError.textContent = "";
}

// ---------------- Image Analysis ----------------

async function runAnalysis() {
  if (!state.imageBase64 || busy()) return;
  if (!isConfigReady()) {
    showAnalyzeError("Analiz için önce 'Ayarlar' bölümünden API Key girin.");
    openSettingsModal();
    return;
  }

  hideAnalyzeError();
  state.busyAnalyze = true;
  const requestConfig = state.config;
  byId("welcome").hidden = true;
  const indicator = appendTypingIndicator("Görsel inceleniyor…");
  els.analyzeBtn.disabled = true;
  els.analyzeSpinner.classList.remove("hidden");
  els.analyzeBtnText.textContent = "Analiz ediliyor...";

  try {
    const res = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        image_base64: state.imageBase64,
        mime_type: state.imageMime,
        clinical_note: els.clinicalNoteInput.value.trim(),
        config: state.config,
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.detail || "Analiz başarısız oldu.");
    }

    state.analysis = data;
    renderAnalysisResults(data);
    updateChatContextUI();
    renderQuickPrompts();

    // Add a short assistant summary card into chat so the user can immediately converse about it
    const cancerTag = data.is_cancer_suspected ? "Kanser / Şüpheli bulgu mevcut" : "İyi huylu (Benign) görünümlü";
    const autoSummary = `**Görsel Analizi Tamamlandı (${data.model_used})**\n\n- **Durum:** ${data.cancer_status_label_tr} (${cancerTag})\n- **En Olası HAM10000 Sınıfı:** \`${data.primary_class}\` — ${data.primary_class_name_tr} (**%${data.confidence_percent}**)\n- **Özet:** ${data.summary_tr}\n\nBu sonuç veya görsel bulgular hakkında istediğin soruyu sorabilirsin.`;
    appendMessage("assistant", autoSummary, `${data.model_used} • Analiz Özeti`);
    // Note: analysis_context is already sent separately; don't push a leading assistant turn into chatHistory.
  } catch (err) {
    showAnalyzeError(err.message || "Bilinmeyen bir hata oluştu.");
    if (requestConfig === state.config && state.activeProfile === "medgemma_colab") monitorColab();
  } finally {
    indicator.remove();
    byId("welcome").hidden = transcript.length > 0;
    state.busyAnalyze = false;
    els.analyzeBtn.disabled = !state.imageBase64;
    els.analyzeSpinner.classList.add("hidden");
    els.analyzeBtnText.textContent = "Analizi başlat";
  }
}

function renderAnalysisResults(data) {
  els.resultsContainer.classList.remove("hidden");

  // Verdict card styling
  els.verdictCard.className = `card verdict-card risk-${data.risk_level}`;
  els.verdictTitle.textContent = data.cancer_status_label_tr;

  const riskTextMap = {
    high: "Yüksek Risk (Malign Şüpheli)",
    moderate: "Orta Risk (Premalign Şüpheli)",
    low: "Düşük Risk (Benign Görünümlü)",
    unknown: "Belirsiz",
  };
  els.riskBadge.className = `badge badge-${data.risk_level}`;
  els.riskBadge.textContent = riskTextMap[data.risk_level] || data.risk_level;

  els.primaryClassCode.textContent = data.primary_class;
  els.primaryClassName.textContent = data.primary_class_name_tr;
  els.primaryClassSub.textContent = `HAM10000 Birincil Tahmin • Model: ${data.model_used}`;
  els.confidenceValue.textContent = `%${data.confidence_percent}`;
  els.summaryText.textContent = data.summary_tr;

  if (data.image_quality_note_tr) {
    els.qualityNote.textContent = `📷 Görüntü Kalitesi Notu: ${data.image_quality_note_tr}`;
    els.qualityNote.classList.remove("hidden");
  } else {
    els.qualityNote.classList.add("hidden");
  }

  // 7-class probability bars
  els.probList.innerHTML = "";
  (data.class_probabilities || []).forEach((item) => {
    const el = document.createElement("div");
    el.className = "prob-item";
    el.innerHTML = `
      <div class="prob-row-top">
        <div class="prob-label">
          <span>${escapeHtml(item.code)}</span>
          <span>— ${escapeHtml(item.name_tr)}</span>
          <span class="badge badge-${escapeHtml(item.category)}">${escapeHtml(item.category_tr)}</span>
        </div>
        <span class="prob-pct">%${Number(item.probability).toFixed(1)}</span>
      </div>
      <div class="prob-track">
        <div class="prob-fill ${escapeHtml(item.category)}" style="width: ${Math.min(100, Math.max(0, item.probability))}%"></div>
      </div>
      <div class="prob-reason">${escapeHtml(item.reason_tr || "")}</div>
    `;
    els.probList.appendChild(el);
  });

  // ABCDE findings
  const abcde = data.abcde_findings || {};
  const abcdeRows = [
    { key: "A • Asimetri", val: abcde.asymmetry },
    { key: "B • Sınır (Border)", val: abcde.border },
    { key: "C • Renk (Color)", val: abcde.color },
    { key: "D • Yapı / Çap", val: abcde.diameter_or_structure },
    { key: "Genel Morfoloji", val: abcde.overall_morphology },
  ];
  els.abcdeGrid.innerHTML = "";
  abcdeRows.forEach((row) => {
    const card = document.createElement("div");
    card.className = "abcde-card";
    card.innerHTML = `
      <div class="abcde-key">${escapeHtml(row.key)}</div>
      <div class="abcde-val">${escapeHtml(row.val || "Belirtilmedi")}</div>
    `;
    els.abcdeGrid.appendChild(card);
  });

  // Recommendations
  els.recsList.innerHTML = "";
  (data.recommendations_tr || []).forEach((rec) => {
    const li = document.createElement("li");
    li.textContent = rec;
    els.recsList.appendChild(li);
  });
}

function exportAnalysisJson() {
  if (!state.analysis) return;
  const blob = new Blob([JSON.stringify(state.analysis, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `dermai_ham10000_${state.analysis.primary_class}_${Date.now()}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

// ---------------- Multi-Turn Chat ----------------

function updateChatContextUI() {
  const attached = Boolean(state.imageBase64);
  byId("analysisOptions").hidden = !attached;
  els.chatInput.placeholder = attached ? "Bu görsel hakkında bir soru sor…" : "Bir soru sor…";
  els.sendBtnText.hidden = !attached;
  els.sendBtnText.textContent = attached ? "Görselle sor" : "Gönder";
  els.sendChatBtn.setAttribute("aria-label", els.sendBtnText.textContent);
  els.sendChatBtn.title = els.sendBtnText.textContent + " (Enter)";
  byId("report").hidden = !state.analysis;
  if (state.imageBase64 && state.analysis) {
    els.chatContextChip.textContent = `${state.analysis.primary_class} analizi`;
    els.chatContextChip.classList.add("active");
  } else if (state.imageBase64) {
    els.chatContextChip.textContent = "Görsel bağlı";
    els.chatContextChip.classList.add("active");
  } else {
    els.chatContextChip.textContent = "Genel sohbet";
    els.chatContextChip.classList.remove("active");
  }
}

function renderQuickPrompts() {
  const prompts = state.analysis
    ? [
        `Neden ${state.analysis.primary_class} (${state.analysis.primary_class_name_tr}) sınıfını öne çıkardın?`,
        "ABCDE kriterlerini bu görsel için detaylandır",
        "İkinci en olası sınıfla görsel farkları neler?",
        "CNN/ViT modelimin tahminiyle bunu nasıl karşılaştırmalıyım?",
      ]
    : state.imageBase64
    ? [
        "Bu görselde neler görüyorsun?",
        "Renk ve sınır özelliklerini açıklar mısın?",
        "Görüntü kalitesi yeterli mi?",
      ]
    : [
        "ABCDE kriterleri nelerdir?",
        "Melanom ve nevüs nasıl ayırt edilir?",
        "HAM10000 hangi sınıfları içerir?",
      ];

  els.quickPrompts.innerHTML = "";
  prompts.forEach((text) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "quick-chip";
    btn.textContent = text;
    btn.addEventListener("click", () => {
      els.chatInput.value = text;
      autoResizeTextarea();
      els.chatInput.focus();
    });
    els.quickPrompts.appendChild(btn);
  });
}

async function sendChatMessage() {
  const text = els.chatInput.value.trim();
  if (!text && state.imageBase64) {
    els.chatInput.focus();
    return;
  }
  if (!text || busy()) return;

  if (!isConfigReady()) {
    openSettingsModal();
    return;
  }

  els.chatInput.value = "";
  autoResizeTextarea();
  appendMessage("user", text, state.imageBase64 ? `${state.imageFileName} • ${timeNow()}` : timeNow());
  saveThread();
  state.chatHistory.push({ role: "user", content: text });

  state.busyChat = true;
  const requestConfig = state.config;
  els.sendChatBtn.disabled = true;
  els.chatSpinner.classList.remove("hidden");
  els.sendBtnText.textContent = "...";

  const typingEl = appendTypingIndicator(state.imageBase64 ? "Görsel inceleniyor…" : "Düşünüyor…");

  try {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        messages: state.chatHistory.slice(-16), // keep recent context compact
        image_base64: state.imageBase64,
        mime_type: state.imageMime,
        analysis_context: state.analysis,
        config: state.config,
      }),
    });

    const data = await res.json();
    typingEl.remove();

    if (!res.ok) {
      throw new Error(data.detail || "Sohbet yanıtı alınamadı.");
    }

    state.chatHistory.push({ role: "assistant", content: data.reply });
    appendMessage("assistant", data.reply, `${data.model_used} • ${timeNow()}`);
  } catch (err) {
    typingEl.remove();
    if (!els.chatInput.value) {
      els.chatInput.value = text;
      autoResizeTextarea();
    }
    // Remove the failed user turn so consecutive user messages don't break strict chat templates (MedGemma/Gemma)
    if (requestConfig === state.config && state.activeProfile === "medgemma_colab") monitorColab();
    if (state.chatHistory.length > 0 && state.chatHistory[state.chatHistory.length - 1].role === "user") {
      state.chatHistory.pop();
    }
    appendMessage("assistant", `⚠️ **Hata:** ${err.message || "Sunucu hatası."}`, "Hata");
  } finally {
    state.busyChat = false;
    els.sendChatBtn.disabled = false;
    els.chatSpinner.classList.add("hidden");
    els.sendBtnText.textContent = state.imageBase64 ? "Görselle sor" : "Gönder";
    els.chatInput.focus();
  }
}

function appendMessage(role, markdownText, metaText, replay = false) {
  if (!replay && metaText !== "Hata") transcript.push({role, text:markdownText, meta:metaText});
  const wrapper = document.createElement("div");
  wrapper.className = `msg msg-${role}`;
  wrapper.innerHTML = `
    <div class="msg-avatar">${role === "user" ? "" : bot}</div>
    <div class="msg-body">
      <div class="msg-content">${renderSafeMarkdown(markdownText)}</div>
      <div class="msg-meta">${escapeHtml(metaText || "")}</div>
    </div>
  `;
  document.getElementById("welcome").hidden = true;
  els.chatMessages.appendChild(wrapper);
  els.chatMessages.scrollTop = els.chatMessages.scrollHeight;
  if (!replay && role === "assistant" && metaText !== "Hata") saveThread();
  return wrapper;
}

function appendTypingIndicator(label = "Düşünüyor…") {
  const wrapper = document.createElement("div");
  wrapper.className = "msg msg-assistant thinking";
  wrapper.innerHTML = `
    <div class="msg-avatar">${bot}</div>
    <div class="msg-body">
      <div class="msg-content"><span class="muted">${label}</span></div>
    </div>
  `;
  els.chatMessages.appendChild(wrapper);
  els.chatMessages.scrollTop = els.chatMessages.scrollHeight;
  return wrapper;
}

function clearChat() {
  state.chatHistory = [];
  els.chatMessages.querySelectorAll(".msg").forEach(message => message.remove());
  document.getElementById("welcome").hidden = false;
}

// ---------------- Settings Modal ----------------

let modalTab = state.activeProfile;
let modalDrafts = cloneProfiles(state.profiles);

function providerForTab(tabKey) {
  return tabKey === "gemini" ? "gemini" : "openai_compatible";
}

function saveCurrentInputsToDraft() {
  const prev = modalDrafts[modalTab] || DEFAULT_PROFILES[modalTab];
  modalDrafts[modalTab] = {
    provider: providerForTab(modalTab),
    api_key: els.apiKeyInput.value.trim(),
    model: els.modelInput.value.trim() || prev.model,
    base_url: modalTab === "gemini" ? "" : els.baseUrlInput.value.trim(),
    temperature: parseFloat(els.tempRange.value) || 0.2,
  };
}

function loadDraftIntoInputs(tabKey) {
  const draft = modalDrafts[tabKey] || DEFAULT_PROFILES[tabKey];
  syncModalProviderTabs();
  populatePresets(tabKey, draft.model);
  els.modelInput.value = draft.model || "";
  els.baseUrlInput.value = draft.base_url || "";
  els.apiKeyInput.value = draft.api_key || "";
  els.tempRange.value = String(draft.temperature ?? 0.2);
  els.tempValue.textContent = els.tempRange.value;

  if (tabKey === "gemini") {
    els.apiKeyInput.placeholder = "Google AI Studio Key (AIza... veya AQ....)";
  } else if (tabKey === "medgemma_colab") {
    els.apiKeyInput.placeholder = "Colab Oturum Key (dermai-colab-...)";
    els.baseUrlInput.placeholder = "https://xxxx.trycloudflare.com/v1";
  } else {
    els.apiKeyInput.placeholder = "HF Token (hf_...) / OpenRouter Key (yerel Ollama için boş)";
    els.baseUrlInput.placeholder = "https://router.huggingface.co/v1 veya http://localhost:11434/v1";
  }
}

function openSettingsModal(targetTab) {
  activeAvatar.checked = true;
  modalDrafts = cloneProfiles(state.profiles);
  modalTab = targetTab && DEFAULT_PROFILES[targetTab] ? targetTab : state.activeProfile;
  loadDraftIntoInputs(modalTab);
  els.testResultBox.classList.add("hidden");
  els.settingsModal.classList.remove("hidden");
}

function closeSettingsModal() {
  els.settingsModal.classList.add("hidden");
}

function syncModalProviderTabs() {
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tab === modalTab);
  });
  const isOpenAI = providerForTab(modalTab) === "openai_compatible";
  const isMedgemmaColab = modalTab === "medgemma_colab";
  els.baseUrlGroup.classList.toggle("hidden", !isOpenAI);
  els.apiKeyHelpLink.classList.toggle("hidden", isOpenAI);
  if (els.medgemmaColabBanner) {
    els.medgemmaColabBanner.classList.toggle("hidden", !isMedgemmaColab);
  }
}

function getPresetsForTab(tabKey) {
  const provider = providerForTab(tabKey);
  const all = (state.meta && state.meta.presets && state.meta.presets[provider]) || [];
  if (tabKey === "medgemma_colab") {
    const med = all.filter((p) => (p.id || "").includes("medgemma"));
    return med.length > 0 ? med : [{
      id: "google/medgemma-1.5-4b-it",
      label: "Google Colab (L4/T4) — MedGemma 1.5 4B",
      base_url: "",
      note: "Colab notebook çıktısındaki Base URL ve API Key'i girin.",
    }];
  }
  if (tabKey === "openai_compatible") {
    return all.filter((p) => p.id !== "google/medgemma-1.5-4b-it");
  }
  return all;
}

function populatePresets(tabKey, selectedModel) {
  const presets = getPresetsForTab(tabKey);
  els.presetSelect.innerHTML = "";
  presets.forEach((p, idx) => {
    const opt = document.createElement("option");
    opt.value = String(idx);
    opt.textContent = p.label;
    els.presetSelect.appendChild(opt);
  });
  const modelToMatch = selectedModel || (state.profiles[tabKey] && state.profiles[tabKey].model) || "";
  const matchedIdx = presets.findIndex((p) => p.id === modelToMatch);
  if (matchedIdx >= 0) {
    els.presetSelect.value = String(matchedIdx);
    els.presetNote.textContent = presets[matchedIdx].note || "";
  } else if (presets.length > 0) {
    els.presetNote.textContent = presets[0].note || "";
  } else {
    els.presetNote.textContent = "";
  }
}

function getModalConfig() {
  saveCurrentInputsToDraft();
  return { ...modalDrafts[modalTab] };
}

async function fetchLiveModels() {
  const cfg = getModalConfig();
  els.refreshModelsBtn.disabled = true;
  els.refreshModelsBtn.textContent = "Yükleniyor...";
  els.testResultBox.classList.add("hidden");

  try {
    const res = await fetch("/api/list-models", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ config: cfg }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.detail || "Canlı model listesi alınamadı.");
    }
    const list = data.models || [];
    if (list.length === 0) {
      throw new Error("Uygun model bulunamadı.");
    }
    if (!state.meta) state.meta = { presets: {} };
    if (!state.meta.presets) state.meta.presets = {};
    const prov = providerForTab(modalTab);
    if (modalTab === "gemini") {
      state.meta.presets.gemini = list;
    } else if (modalTab === "openai_compatible") {
      const medPresets = (state.meta.presets.openai_compatible || []).filter((p) => p.id === "google/medgemma-1.5-4b-it");
      state.meta.presets.openai_compatible = [...medPresets, ...list];
    } else {
      const others = (state.meta.presets.openai_compatible || []).filter((p) => p.id !== "google/medgemma-1.5-4b-it");
      state.meta.presets.openai_compatible = [...list, ...others];
    }
    populatePresets(modalTab, els.modelInput.value.trim());

    const visiblePresets = getPresetsForTab(modalTab);
    const hasCurrent = visiblePresets.some((m) => m.id === els.modelInput.value.trim());
    if (!hasCurrent && visiblePresets.length > 0) {
      els.presetSelect.value = "0";
      els.modelInput.value = visiblePresets[0].id;
      els.presetNote.textContent = visiblePresets[0].note || "";
      saveCurrentInputsToDraft();
    }

    els.testResultBox.className = "alert alert-success";
    els.testResultBox.textContent = `✅ ${list.length} adet güncel model çekildi. Listeden seçip 'Bağlantıyı Test Et' diyebilirsin.`;
    els.testResultBox.classList.remove("hidden");
  } catch (err) {
    els.testResultBox.className = "alert alert-error";
    els.testResultBox.textContent = `❌ ${err.message}`;
    els.testResultBox.classList.remove("hidden");
  } finally {
    els.refreshModelsBtn.disabled = false;
    els.refreshModelsBtn.textContent = "🔄 Canlı Modelleri Getir";
  }
}

async function testConnection() {
  const cfg = getModalConfig();
  els.testConnBtn.disabled = true;
  els.testSpinner.classList.remove("hidden");
  els.testResultBox.classList.add("hidden");

  try {
    const res = await fetch("/api/test-connection", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ config: cfg }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.detail || "Bağlantı testi başarısız.");
    }
    els.testResultBox.className = "alert alert-success";
    els.testResultBox.textContent = `✅ ${data.message}`;
  } catch (err) {
    els.testResultBox.className = "alert alert-error";
    els.testResultBox.textContent = `❌ ${err.message}`;
  } finally {
    els.testResultBox.classList.remove("hidden");
    els.testConnBtn.disabled = false;
    els.testSpinner.classList.add("hidden");
  }
}

// ---------------- Helpers ----------------

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderSafeMarkdown(raw) {
  let html = escapeHtml(raw);
  // Inline code
  html = html.replace(/`([^`]+)`/g, "<code>$1</code>");
  // Bold
  html = html.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  // Italic
  html = html.replace(/(?<!\*)\*([^*]+)\*(?!\*)/g, "<em>$1</em>");

  // Paragraphs & simple bullet lists
  const lines = html.split("\n");
  const out = [];
  let inList = false;

  for (const line of lines) {
    const bulletMatch = line.match(/^\s*[-*•]\s+(.*)$/);
    if (bulletMatch) {
      if (!inList) {
        out.push("<ul>");
        inList = true;
      }
      out.push(`<li>${bulletMatch[1]}</li>`);
    } else {
      if (inList) {
        out.push("</ul>");
        inList = false;
      }
      if (line.trim() === "") {
        continue;
      }
      out.push(`<p>${line}</p>`);
    }
  }
  if (inList) out.push("</ul>");
  return out.join("");
}

function timeNow() {
  return new Date().toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
}

function autoResizeTextarea() {
  els.chatInput.style.height = "auto";
  els.chatInput.style.height = `${Math.min(130, els.chatInput.scrollHeight)}px`;
}

// ---------------- Event Bindings ----------------

function bindEvents() {
  document.addEventListener("visibilitychange", () => monitorColab());
  window.addEventListener("online", () => monitorColab());
  byId("retryColab").onclick = () => monitorColab();
  byId("fixColab").onclick = () => openSettingsModal("medgemma_colab");
  byId("useGemini").onclick = () => {
    if (!isProfileReady(state.profiles.gemini)) {
      openSettingsModal("gemini");
      return;
    }
    setActiveProfileForTab("gemini");
    hideAnalyzeError();
  };
  els.openSettingsBtn.addEventListener("click", () => openSettingsModal());
  els.closeSettingsBtn.addEventListener("click", closeSettingsModal);
  els.settingsModal.addEventListener("click", (e) => {
    if (e.target === els.settingsModal) closeSettingsModal();
  });

  // Topbar per-tab quick profile switcher (Tab 1 can run Gemini while Tab 2 runs MedGemma!)
  document.querySelectorAll("[data-switch-profile]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetProfile = btn.dataset.switchProfile;
      setActiveProfileForTab(targetProfile);
      if (!isProfileReady(state.profiles[targetProfile])) {
        openSettingsModal(targetProfile);
      }
    });
  });

  // Keep saved credentials in sync across browser tabs without changing this tab's active profile
  window.addEventListener("storage", (e) => {
    if (e.key === PROFILES_STORAGE_KEY && e.newValue) {
      try {
        state.profiles = cloneProfiles(JSON.parse(e.newValue));
        state.config = { ...state.profiles[state.activeProfile] };
        updateTopbarStatus();
      } catch {
        // ignore
      }
    }
  });

  // Provider tabs in settings (each tab preserves its own API key, Base URL, and Model!)
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      saveCurrentInputsToDraft();
      modalTab = btn.dataset.tab;
      els.testResultBox.classList.add("hidden");
      loadDraftIntoInputs(modalTab);
    });
  });

  els.presetSelect.addEventListener("change", () => {
    const presets = getPresetsForTab(modalTab);
    const chosen = presets[Number(els.presetSelect.value)];
    if (chosen) {
      els.modelInput.value = chosen.id;
      if (chosen.base_url && !chosen.base_url.includes("BURAYA-COLAB-URL")) {
        els.baseUrlInput.value = chosen.base_url;
      }
      els.presetNote.textContent = chosen.note || "";
      saveCurrentInputsToDraft();
    }
  });

  els.tempRange.addEventListener("input", () => {
    els.tempValue.textContent = els.tempRange.value;
  });

  els.toggleKeyVisBtn.addEventListener("click", () => {
    const isHidden = els.apiKeyInput.type === "password";
    els.apiKeyInput.type = isHidden ? "text" : "password";
    els.toggleKeyVisBtn.textContent = isHidden ? "Gizle" : "Göster";
  });

  els.testConnBtn.addEventListener("click", testConnection);
  els.refreshModelsBtn.addEventListener("click", fetchLiveModels);

  els.saveSettingsBtn.addEventListener("click", () => {
    applyAvatar(document.querySelector('input[name="avatar"]:checked'));
    localStorage.setItem(AVATAR_KEY, activeAvatar.value);
    saveCurrentInputsToDraft();
    persistProfiles(modalDrafts);
    setActiveProfileForTab(modalTab);
    closeSettingsModal();
  });

  els.wipeKeyBtn.addEventListener("click", () => {
    els.apiKeyInput.value = "";
    saveCurrentInputsToDraft();
    modalDrafts[modalTab].api_key = "";
    persistProfiles(modalDrafts);
    els.testResultBox.className = "alert alert-success";
    els.testResultBox.textContent = `Sadece seçili sekmenin (${modalTab}) API anahtarı temizlendi; diğer sekmelerin anahtarları korundu.`;
    els.testResultBox.classList.remove("hidden");
  });

  // Upload events
  els.pickFileBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    els.fileInput.click();
  });
  els.dropzone.addEventListener("click", e => {
    if (e.target !== els.fileInput) els.fileInput.click();
  });
  els.dropzone.addEventListener("keydown", e => {
    if (e.target === els.dropzone && ["Enter", " "].includes(e.key)) {
      e.preventDefault();
      els.fileInput.click();
    }
  });
  els.fileInput.addEventListener("change", (e) => {
    if (e.target.files && e.target.files[0]) handleImageFile(e.target.files[0]);
  });

  els.dropzone.addEventListener("dragover", (e) => {
    e.preventDefault();
    els.dropzone.classList.add("dragover");
  });
  els.dropzone.addEventListener("dragleave", () => {
    els.dropzone.classList.remove("dragover");
  });
  els.dropzone.addEventListener("drop", (e) => {
    e.preventDefault();
    els.dropzone.classList.remove("dragover");
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleImageFile(e.dataTransfer.files[0]);
    }
  });

  // Paste image from clipboard anywhere on the page
  window.addEventListener("paste", (e) => {
    const items = e.clipboardData && e.clipboardData.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) {
          handleImageFile(file);
          break;
        }
      }
    }
  });

  els.clearImageBtn.addEventListener("click", () => {
    if (busy()) return;
    clearImage();
    els.clinicalNoteInput.value = "";
    saveThread();
  });
  els.analyzeBtn.addEventListener("click", runAnalysis);
  els.exportJsonBtn.addEventListener("click", exportAnalysisJson);

  // Chat events
  els.sendChatBtn.addEventListener("click", sendChatMessage);
  els.clearChatBtn.addEventListener("click", () => openThread());
  els.chatInput.addEventListener("input", autoResizeTextarea);
  els.chatInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      sendChatMessage();
    }
  });
}

// Store only conversation data. Provider credentials stay in the settings store.
const byId = id => document.getElementById(id);
const mobile = matchMedia("(max-width:800px)");
const AVATAR_KEY = "dermlab_avatar";
const avatarOptions = [...document.querySelectorAll('input[name="avatar"]')];
let activeAvatar;
let bot;

function applyAvatar(option) {
  activeAvatar = option;
  option.checked = true;
  const src = option.nextElementSibling.getAttribute("src");
  document.querySelectorAll("img.bot").forEach(img => img.src = src);
  bot = `<img class="bot" src="${src}" alt="">`;
}
let threadId = crypto.randomUUID();
let transcript = [];
let summaries = [];
let loading = false;
let imageVersion = 0;
let readingImage = false;
const busy = () => readingImage || loading || state.busyChat || state.busyAnalyze;
const database = new Promise((resolve, reject) => {
  const request = indexedDB.open("DermLabAI", 1);
  request.onupgradeneeded = () => {
    for (const table of ["threads", "titles"]) request.result.createObjectStore(table, {keyPath:"id"});
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

async function accessHistory(action, value) {
  const db = await database;
  return new Promise((resolve, reject) => {
    const tx = db.transaction(["threads","titles"], ["list","get"].includes(action) ? "readonly" : "readwrite");
    const threads = tx.objectStore("threads");
    const titles = tx.objectStore("titles");
    let read;
    if (action === "list") read = titles.getAll();
    if (action === "get") read = threads.get(value);
    if (action === "save") {
      threads.put(value);
      titles.put({id:value.id, title:value.title, updated:value.updated});
    }
    if (action === "delete") {
      threads.delete(value);
      titles.delete(value);
    }
    tx.oncomplete = () => resolve(read?.result);
    tx.onabort = () => reject(tx.error);
  });
}

function storageError() {
  byId("storageInfo").textContent = "Yerel geçmiş güncellenemedi. Tarayıcı depolamasını kontrol edin.";
}
async function refreshHistory() {
  try {
    summaries = (await accessHistory("list")).sort((a,b) => b.updated-a.updated);
    drawHistory();
  } catch { storageError(); }
}
async function saveThread() {
  const {imageBase64, imageMime, imageFileName, analysis, chatHistory} = state;

  const title = transcript.find(m=>m.role==="user")?.text.slice(0,80) || imageFileName || "Görsel analizi";
  const turns = chatHistory.slice();
  if (turns.at(-1)?.role === "user") turns.pop();
  const record = {id:threadId, title, updated:Date.now(), transcript:transcript.slice(),
    note:els.clinicalNoteInput.value, context:{imageBase64,imageMime,imageFileName,analysis,chatHistory:turns}};
  try {
    if (!transcript.length && !imageBase64) await accessHistory("delete", threadId);
    else await accessHistory("save", record);
    await refreshHistory();
  } catch { storageError(); }
}

function drawHistory() {
  const list = byId("historyList");
  list.replaceChildren();
  const query = byId("search").value.toLocaleLowerCase("tr");
  for (const item of summaries) {
    if (!item.title.toLocaleLowerCase("tr").includes(query)) continue;
    const row = document.createElement("div");
    row.className = "entry" + (item.id===threadId ? " current" : "");
    const open = document.createElement("button");
    open.textContent = item.title;
    open.title = item.title;
    open.onclick = () => openThread(item.id);
    const remove = document.createElement("button");
    remove.innerHTML = '<svg viewBox="0 0 24 24"><path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/></svg>';
    remove.title = "Sohbeti sil";
    remove.setAttribute("aria-label", item.title + " sohbetini sil");
    remove.onclick = async () => {
      if (busy() || !confirm("Bu sohbet ve kayıtlı görseli silinsin mi?")) return;
      loading = true;
      try {
        await accessHistory("delete", item.id);
        if (threadId===item.id) restoreThread();
        await refreshHistory();
      } catch { storageError(); }
      finally { loading = false; }
    };
    row.append(open,remove);
    list.append(row);
  }
  if (!list.childElementCount) list.innerHTML = query ? "<p>Sohbet bulunamadı.</p>" : "<p>Henüz sohbet yok.</p>";
}

async function openThread(id) {
  if (busy()) return;
  loading = true;
  try {
    const record = id && await accessHistory("get",id);
    restoreThread(record);
    if (mobile.matches) document.body.classList.add("collapsed");
    els.chatInput.focus();
  } catch { storageError(); }
  finally { loading = false; }
}

function restoreThread(record) {
  clearChat();
  clearImage();
  threadId = record?.id || crypto.randomUUID();
  transcript = record?.transcript || [];
  els.chatInput.value = "";
  autoResizeTextarea();
  els.clinicalNoteInput.value = record?.note || "";
  byId("analysisOptions").open = Boolean(record?.note);
  if (record) {
    Object.assign(state,record.context);
    if (state.imageBase64) {
      els.imagePreview.src = state.imageBase64;
      els.imageMeta.textContent = state.imageFileName;
      els.dropzoneEmpty.classList.add("hidden");
      els.previewWrapper.classList.remove("hidden");
      els.clearImageBtn.classList.remove("hidden");
      els.analyzeBtn.disabled = false;
    }
    if (state.analysis) renderAnalysisResults(state.analysis);
    for (const message of transcript) appendMessage(message.role,message.text,message.meta,true);
  }
  updateChatContextUI();
  renderQuickPrompts();
  drawHistory();
}

function setupWorkspace() {
  document.body.classList.toggle("collapsed", mobile.matches);
  mobile.onchange = () => document.body.classList.toggle("collapsed", mobile.matches);
  byId("expand").onclick = () => document.body.classList.remove("collapsed");
  byId("shade").onclick = byId("collapse").onclick = () => document.body.classList.add("collapsed");
  byId("search").oninput = drawHistory;
  byId("attach").onclick = () => els.fileInput.click();
  byId("report").onclick = () => byId("analysisDialog").showModal();
  els.clinicalNoteInput.onchange = saveThread;
  document.addEventListener("click", e => {
    if (!e.target.closest("summary")) byId("models").open = false;
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape") {
      closeSettingsModal();
      byId("models").open = false;
      if (mobile.matches) document.body.classList.add("collapsed");
    }
  });
  window.addEventListener("focus",refreshHistory);
  refreshHistory();
}

// Init
const savedAvatar = localStorage.getItem(AVATAR_KEY);
applyAvatar(avatarOptions.find(option => option.value === savedAvatar) || avatarOptions[0]);
setupWorkspace();
initTheme();
updateChatContextUI();
updateTopbarStatus();
bindEvents();
loadMeta();
renderQuickPrompts();
