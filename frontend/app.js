/* DermAI Lab Frontend Logic */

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
  themeToggleBtn: document.getElementById("themeToggleBtn"),
  themeIcon: document.getElementById("themeIcon"),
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

  hamGuideCard: document.getElementById("hamGuideCard"),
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

function initTheme() {
  const saved = localStorage.getItem(THEME_KEY) || "dark";
  document.documentElement.setAttribute("data-theme", saved);
  els.themeIcon.textContent = saved === "dark" ? "☀️" : "🌙";
}

function toggleTheme() {
  const current = document.documentElement.getAttribute("data-theme") || "dark";
  const next = current === "dark" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", next);
  localStorage.setItem(THEME_KEY, next);
  els.themeIcon.textContent = next === "dark" ? "☀️" : "🌙";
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

function updateTopbarStatus() {
  const labelMap = {
    gemini: "Gemini API",
    medgemma_colab: "Colab",
    openai_compatible: "OpenAI-API",
  };
  const badge = labelMap[state.activeProfile] || "API";
  els.activeModelLabel.textContent = `${state.config.model} (${badge})`;
  els.apiKeyDot.className = isConfigReady() ? "dot dot-green" : "dot dot-amber";

  document.querySelectorAll("[data-switch-profile]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.switchProfile === state.activeProfile);
  });

  // Update browser tab title so users can easily distinguish Gemini vs MedGemma tabs
  const shortTab = state.activeProfile === "medgemma_colab"
    ? "MedGemma 1.5"
    : state.activeProfile === "gemini"
      ? "Gemini"
      : "Açık Model";
  document.title = `DermAI Lab (${shortTab})`;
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
  reader.onload = (e) => {
    const dataUrl = e.target.result;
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
      const kb = Math.round(file.size / 1024);
      els.imageMeta.textContent = `${state.imageFileName} • ${imgObj.width}×${imgObj.height} px • ${kb} KB`;
    };
    imgObj.src = dataUrl;

    els.resultsContainer.classList.add("hidden");
    els.hamGuideCard.classList.remove("hidden");
    updateChatContextUI();
  };
  reader.readAsDataURL(file);
}

function clearImage() {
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
  els.hamGuideCard.classList.remove("hidden");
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
  if (!state.imageBase64 || state.busyAnalyze) return;
  if (!isConfigReady()) {
    showAnalyzeError("Analiz için önce sağ üstteki 'API & Model Ayarları' bölümünden API Key girin.");
    openSettingsModal();
    return;
  }

  hideAnalyzeError();
  state.busyAnalyze = true;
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
  } finally {
    state.busyAnalyze = false;
    els.analyzeBtn.disabled = !state.imageBase64;
    els.analyzeSpinner.classList.add("hidden");
    els.analyzeBtnText.textContent = "Görseli Analiz Et";
  }
}

function renderAnalysisResults(data) {
  els.hamGuideCard.classList.add("hidden");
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
  if (state.imageBase64 && state.analysis) {
    els.chatContextChip.textContent = `🔬 Görsel + ${state.analysis.primary_class} Analizi Bağlı`;
    els.chatContextChip.classList.add("active");
  } else if (state.imageBase64) {
    els.chatContextChip.textContent = "🖼️ Yüklenen Görsel Bağlı (Henüz analiz edilmedi)";
    els.chatContextChip.classList.add("active");
  } else {
    els.chatContextChip.textContent = "💬 Genel Dermatoloji Modu";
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
    : [
        "HAM10000 veri setindeki 7 sınıfın hangileri kanserlidir?",
        "Melanom (MEL) ile Nevüs (NV) dermoskopik olarak nasıl ayrılır?",
        "HAM10000 sınıf dengesizliği için CNN/ViT eğitiminde ne önerirsin?",
      ];

  els.quickPrompts.innerHTML = "";
  prompts.forEach((text) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "quick-chip";
    btn.textContent = text;
    btn.addEventListener("click", () => {
      els.chatInput.value = text;
      sendChatMessage();
    });
    els.quickPrompts.appendChild(btn);
  });
}

async function sendChatMessage() {
  const text = els.chatInput.value.trim();
  if (!text || state.busyChat) return;

  if (!isConfigReady()) {
    appendMessage(
      "assistant",
      "Sohbet edebilmem için önce sağ üstteki **API & Model Ayarları** butonundan API Key girmelisin.",
      "Sistem"
    );
    openSettingsModal();
    return;
  }

  els.chatInput.value = "";
  autoResizeTextarea();
  appendMessage("user", text, timeNow());
  state.chatHistory.push({ role: "user", content: text });

  state.busyChat = true;
  els.sendChatBtn.disabled = true;
  els.chatSpinner.classList.remove("hidden");
  els.sendBtnText.textContent = "...";

  const typingEl = appendTypingIndicator();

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
    // Remove the failed user turn so consecutive user messages don't break strict chat templates (MedGemma/Gemma)
    if (state.chatHistory.length > 0 && state.chatHistory[state.chatHistory.length - 1].role === "user") {
      state.chatHistory.pop();
    }
    appendMessage("assistant", `⚠️ **Hata:** ${err.message || "Sunucu hatası."}`, "Hata");
  } finally {
    state.busyChat = false;
    els.sendChatBtn.disabled = false;
    els.chatSpinner.classList.add("hidden");
    els.sendBtnText.textContent = "Gönder";
    els.chatInput.focus();
  }
}

function appendMessage(role, markdownText, metaText) {
  const wrapper = document.createElement("div");
  wrapper.className = `msg msg-${role}`;
  wrapper.innerHTML = `
    <div class="msg-avatar">${role === "user" ? "Sen" : "AI"}</div>
    <div class="msg-body">
      <div class="msg-content">${renderSafeMarkdown(markdownText)}</div>
      <div class="msg-meta">${escapeHtml(metaText || "")}</div>
    </div>
  `;
  els.chatMessages.appendChild(wrapper);
  els.chatMessages.scrollTop = els.chatMessages.scrollHeight;
  return wrapper;
}

function appendTypingIndicator() {
  const wrapper = document.createElement("div");
  wrapper.className = "msg msg-assistant";
  wrapper.innerHTML = `
    <div class="msg-avatar">AI</div>
    <div class="msg-body">
      <div class="msg-content"><span class="muted">Yanıt hazırlanıyor...</span></div>
    </div>
  `;
  els.chatMessages.appendChild(wrapper);
  els.chatMessages.scrollTop = els.chatMessages.scrollHeight;
  return wrapper;
}

function clearChat() {
  state.chatHistory = [];
  els.chatMessages.innerHTML = "";
  appendMessage(
    "assistant",
    "Sohbet geçmişi temizlendi. Yüklenen görselin varsa hala bağlıdır; yeni bir soru sorabilirsin.",
    "Sistem"
  );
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
  els.themeToggleBtn.addEventListener("click", toggleTheme);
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
  els.dropzone.addEventListener("click", () => els.fileInput.click());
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

  els.clearImageBtn.addEventListener("click", clearImage);
  els.analyzeBtn.addEventListener("click", runAnalysis);
  els.exportJsonBtn.addEventListener("click", exportAnalysisJson);

  // Chat events
  els.sendChatBtn.addEventListener("click", sendChatMessage);
  els.clearChatBtn.addEventListener("click", clearChat);
  els.chatInput.addEventListener("input", autoResizeTextarea);
  els.chatInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendChatMessage();
    }
  });
}

// Init
initTheme();
updateTopbarStatus();
bindEvents();
loadMeta();
renderQuickPrompts();
