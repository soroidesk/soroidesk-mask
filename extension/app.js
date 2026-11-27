(() => {
  "use strict";

  const STORAGE_LANG_KEY = "soroidesk_mask_lang";
  const STORAGE_DICT_KEY = "soroidesk_mask_dict";
  const STORAGE_PRESETS_KEY = "soroidesk_mask_presets";
  const STORAGE_LICENSE_KEY = "soroidesk_mask_license";
  const REVALIDATE_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;
  const MAX_CSV_PREVIEW_ROWS = 200;

  const polarCfg = APP_CONFIG.polar[APP_CONFIG.polarMode] || APP_CONFIG.polar.production;

  let currentLang = (navigator.language || "").toLowerCase().startsWith("ja") ? "ja" : "en";
  let licenseState = null;
  let presets = [];

  // Tab 1 (Text / AI Prompt) state
  let textInputName = "input.txt";
  let activeMappings = []; // [{ token, category, original, hits }]
  let lastTextSummary = null; // { mode, totalHits, uniqueCount, byCategory, charCount, fileName }
  let revealOriginals = false;

  // Tab 2 (CSV / TSV) state
  let csvEntry = null; // { name, bytes, encoding, text, rawRows, headers, dataRows }
  let csvColumnRules = {}; // { [header]: "keep"|"full"|"partial"|"token"|"hash"|"auto_pii" }
  let lastCsvResult = null; // { headers, hasHeader, outputRows, totalDataRows, maskedCells, ruleCounts, fileName, encoding }

  const $ = (id) => document.getElementById(id);

  // DOM refs
  const planBadgeBtn = $("planBadgeBtn");
  const langToggleBtn = $("langToggleBtn");
  const tabTextBtn = $("tabTextBtn");
  const tabCsvBtn = $("tabCsvBtn");
  const textWorkspace = $("textWorkspace");
  const csvWorkspace = $("csvWorkspace");

  // Tab 1 refs
  const textMaskModeEl = $("textMaskMode");
  const patEmailEl = $("patEmail");
  const patPhoneEl = $("patPhone");
  const patPostalEl = $("patPostal");
  const patIpEl = $("patIp");
  const patCardEl = $("patCard");
  const patMyNumberEl = $("patMyNumber");
  const patSecretEl = $("patSecret");
  const patUrlEl = $("patUrl");
  const dictCountBadge = $("dictCountBadge");
  const dictImportFile = $("dictImportFile");
  const dictClearBtn = $("dictClearBtn");
  const dictInput = $("dictInput");
  const dictLimitNote = $("dictLimitNote");

  const textLimitBanner = $("textLimitBanner");
  const textLimitText = $("textLimitText");
  const textLimitUpgradeBtn = $("textLimitUpgradeBtn");
  const textInputDrop = $("textInputDrop");
  const textInputMeta = $("textInputMeta");
  const textInputFile = $("textInputFile");
  const textClearBtn = $("textClearBtn");
  const textInputArea = $("textInputArea");
  const textMaskBtn = $("textMaskBtn");

  const sumTextTotal = $("sumTextTotal");
  const sumTextUnique = $("sumTextUnique");
  const textMaskedArea = $("textMaskedArea");
  const textCopyMaskedBtn = $("textCopyMaskedBtn");
  const textExportHtmlBtn = $("textExportHtmlBtn");
  const textActionMsg = $("textActionMsg");

  const toggleRevealBtn = $("toggleRevealBtn");
  const exportMapBtn = $("exportMapBtn");
  const importMapFile = $("importMapFile");
  const restoreInputArea = $("restoreInputArea");
  const restoreRunBtn = $("restoreRunBtn");
  const restoreOutputArea = $("restoreOutputArea");
  const restoreCopyBtn = $("restoreCopyBtn");
  const mappingEmptyNote = $("mappingEmptyNote");
  const mappingTableBody = $("mappingTableBody");

  // Tab 2 refs
  const csvDropZone = $("csvDropZone");
  const csvFileClearBtn = $("csvFileClearBtn");
  const csvFileNameEl = $("csvFileName");
  const csvFileEncEl = $("csvFileEnc");
  const csvFileRowsEl = $("csvFileRows");
  const csvFileInput = $("csvFileInput");
  const csvDelimiterEl = $("csvDelimiter");
  const csvOutEncodingEl = $("csvOutEncoding");
  const csvHashSaltEl = $("csvHashSalt");
  const csvHasHeaderEl = $("csvHasHeader");
  const csvColRulesBox = $("csvColRulesBox");
  const csvColRulesBody = $("csvColRulesBody");

  const presetSelect = $("presetSelect");
  const applyPresetBtn = $("applyPresetBtn");
  const deletePresetBtn = $("deletePresetBtn");
  const presetNameInput = $("presetNameInput");
  const savePresetBtn = $("savePresetBtn");
  const csvRunBtn = $("csvRunBtn");
  const presetMsg = $("presetMsg");

  const csvLimitBanner = $("csvLimitBanner");
  const csvLimitText = $("csvLimitText");
  const csvLimitUpgradeBtn = $("csvLimitUpgradeBtn");
  const csvResultSection = $("csvResultSection");
  const sumCsvRows = $("sumCsvRows");
  const sumCsvMaskedCells = $("sumCsvMaskedCells");
  const csvCopyBtn = $("csvCopyBtn");
  const csvExportBtn = $("csvExportBtn");
  const csvExportHtmlBtn = $("csvExportHtmlBtn");
  const csvPreviewNote = $("csvPreviewNote");
  const csvPreviewHead = $("csvPreviewHead");
  const csvPreviewBody = $("csvPreviewBody");

  // License modal refs
  const licenseModal = $("licenseModal");
  const closeModalBtn = $("closeModalBtn");
  const modalContextNotice = $("modalContextNotice");
  const licenseStatusBox = $("licenseStatusBox");
  const buyProLink = $("buyProLink");
  const licenseKeyInput = $("licenseKeyInput");
  const activateKeyBtn = $("activateKeyBtn");
  const revalidateBtn = $("revalidateBtn");
  const deactivateBtn = $("deactivateBtn");
  const licenseMessage = $("licenseMessage");

  // ==================== HELPERS ====================
  function t(key, ...args) {
    const dict = I18N[currentLang] || I18N.ja;
    const val = dict[key];
    if (typeof val === "function") return val(...args);
    return val !== undefined ? val : key;
  }

  function isPro() {
    return Boolean(licenseState && licenseState.key && licenseState.status === "granted");
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function escapeRegex(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function showTextMsg(msg, isError = false) {
    textActionMsg.textContent = msg;
    textActionMsg.style.color = isError ? "#dc2626" : "#059669";
  }

  function showPresetMsg(msg, isError = false) {
    presetMsg.textContent = msg;
    presetMsg.style.color = isError ? "#dc2626" : "#059669";
  }

  function formatTimestamp() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function fileStamp() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}`;
  }

  function triggerDownload(content, filename, mimeType) {
    const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function copyToClipboard(text, feedbackFn) {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      if (feedbackFn) feedbackFn(t("msgCopied"), false);
    } catch (_) {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
      if (feedbackFn) feedbackFn(t("msgCopied"), false);
    }
  }

  function readFileBytes(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(new Uint8Array(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(file);
    });
  }

  // ==================== ENCODING & CSV PARSING ====================
  function detectAndDecode(bytes) {
    const hasUtf8Bom = bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
    let detected = "UTF8";
    if (!hasUtf8Bom) {
      const sample = bytes.subarray(0, Math.min(bytes.length, 65536));
      detected = Encoding.detect(sample) || "UTF8";
    }
    const label = hasUtf8Bom ? "UTF-8 (BOM)" : detected === "SJIS" ? "Shift-JIS" : detected === "UTF8" ? "UTF-8" : detected;
    const unicodeArray = Encoding.convert(bytes, { to: "UNICODE", from: detected });
    let text = Encoding.codeToString(unicodeArray);
    if (text.startsWith("\uFEFF")) text = text.slice(1);
    return { encoding: label, text };
  }

  function detectDelimiter(text) {
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0).slice(0, 10);
    if (!lines.length) return ",";
    const candidates = [",", "\t", ";"];
    let best = ",";
    let bestScore = -1;
    for (const delim of candidates) {
      const counts = lines.map((line) => {
        let inQuotes = false;
        let c = 0;
        for (let i = 0; i < line.length; i++) {
          const ch = line[i];
          if (ch === '"') inQuotes = !inQuotes;
          else if (ch === delim && !inQuotes) c++;
        }
        return c;
      });
      const avg = counts.reduce((a, b) => a + b, 0) / counts.length;
      if (avg > bestScore) {
        bestScore = avg;
        best = delim;
      }
    }
    return bestScore > 0 ? best : ",";
  }

  function resolveDelimiter(text) {
    const val = csvDelimiterEl.value;
    if (val === "auto") return detectDelimiter(text);
    if (val === "tab") return "\t";
    return val;
  }

  function parseCSV(text, delimiter) {
    const rows = [];
    let row = [];
    let field = "";
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inQuotes) {
        if (ch === '"') {
          if (text[i + 1] === '"') {
            field += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          field += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === delimiter) {
          row.push(field);
          field = "";
        } else if (ch === "\r" || ch === "\n") {
          if (ch === "\r" && text[i + 1] === "\n") i++;
          row.push(field);
          rows.push(row);
          row = [];
          field = "";
        } else {
          field += ch;
        }
      }
    }
    if (field.length > 0 || row.length > 0) {
      row.push(field);
      rows.push(row);
    }
    while (rows.length > 0 && rows[rows.length - 1].length === 1 && rows[rows.length - 1][0] === "") {
      rows.pop();
    }
    return rows;
  }

  function stringifyCSV(rows, delimiter = ",") {
    const needQuoteRe = new RegExp(`["\\r\\n${escapeRegex(delimiter)}]`);
    return rows
      .map((row) =>
        row
          .map((cell) => {
            const s = String(cell ?? "");
            if (needQuoteRe.test(s)) return `"${s.replace(/"/g, '""')}"`;
            return s;
          })
          .join(delimiter)
      )
      .join("\r\n");
  }

  // ==================== PII VALIDATORS & DETECTION ENGINE ====================
  function isValidLuhn(raw) {
    const digits = raw.replace(/\D/g, "");
    if (digits.length < 13 || digits.length > 19) return false;
    if (/^(\d)\1+$/.test(digits)) return false;
    let sum = 0;
    let dbl = false;
    for (let i = digits.length - 1; i >= 0; i--) {
      let d = digits.charCodeAt(i) - 48;
      if (dbl) {
        d *= 2;
        if (d > 9) d -= 9;
      }
      sum += d;
      dbl = !dbl;
    }
    return sum % 10 === 0;
  }

  function isValidMyNumber(raw) {
    const digits = raw.replace(/\D/g, "");
    if (digits.length !== 12) return false;
    if (/^(\d)\1+$/.test(digits)) return false;
    let sum = 0;
    for (let n = 1; n <= 11; n++) {
      const p = digits.charCodeAt(11 - n) - 48;
      const q = n <= 6 ? n + 1 : n - 5;
      sum += p * q;
    }
    const rem = sum % 11;
    const expected = rem <= 1 ? 0 : 11 - rem;
    return digits.charCodeAt(11) - 48 === expected;
  }

  function isValidIpv4(ip) {
    const parts = ip.split(".");
    if (parts.length !== 4) return false;
    return parts.every((p) => {
      if (!/^\d{1,3}$/.test(p)) return false;
      const n = Number(p);
      return n >= 0 && n <= 255;
    });
  }

  function parseCustomDictionary() {
    const lines = dictInput.value.replace(/\r\n?/g, "\n").split("\n");
    const entries = [];
    const seen = new Set();
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      let term = line;
      let label = "SECRET";
      const commaIdx = line.lastIndexOf(",");
      if (commaIdx > 0) {
        const right = line.slice(commaIdx + 1).trim().toUpperCase();
        if (/^[A-Z0-9_]{2,20}$/.test(right)) {
          term = line.slice(0, commaIdx).trim();
          label = right;
        }
      }
      if (!term || seen.has(term)) continue;
      seen.add(term);
      entries.push({ term, label });
    }
    return entries;
  }

  function updateDictUI() {
    const all = parseCustomDictionary();
    dictCountBadge.textContent = String(all.length);
    if (isPro()) {
      dictLimitNote.textContent = t("dictNotePro", all.length);
    } else {
      dictLimitNote.textContent = t("dictNoteFree", all.length, APP_CONFIG.freeMaxDictTerms);
    }
  }

  function getActivePatternFlags() {
    return {
      email: patEmailEl.checked,
      phone: patPhoneEl.checked,
      postal: patPostalEl.checked,
      ip: patIpEl.checked,
      card: patCardEl.checked,
      myNumber: patMyNumberEl.checked,
      secret: patSecretEl.checked,
      url: patUrlEl.checked
    };
  }

  function collectPiiMatches(text, flags, dictEntries) {
    const candidates = [];

    const addRegexMatches = (regex, category, priority, validator = null) => {
      regex.lastIndex = 0;
      let m;
      while ((m = regex.exec(text)) !== null) {
        const matched = m[0];
        if (!matched) {
          regex.lastIndex++;
          continue;
        }
        if (validator && !validator(matched)) continue;
        candidates.push({
          start: m.index,
          end: m.index + matched.length,
          text: matched,
          category,
          priority
        });
      }
    };

    // 1. Custom dictionary terms (longest first)
    const sortedDict = [...dictEntries].sort((a, b) => b.term.length - a.term.length);
    for (const item of sortedDict) {
      const re = new RegExp(escapeRegex(item.term), "g");
      addRegexMatches(re, item.label, 1);
    }

    // 2. API Keys / Bearer Tokens
    if (flags.secret) {
      addRegexMatches(
        /\b(?:sk-[A-Za-z0-9_-]{16,}|AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{20,}|xox[baprs]-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_-]{35}|polar_[a-z]{2,4}_[A-Za-z0-9]{16,})\b/g,
        "API_KEY",
        2
      );
      addRegexMatches(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/g, "TOKEN", 2);
    }

    // 3. URLs (optional)
    if (flags.url) {
      addRegexMatches(/https?:\/\/[^\s"'<>()]+/g, "URL", 3);
    }

    // 4. Email addresses
    if (flags.email) {
      addRegexMatches(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "EMAIL", 4);
    }

    // 5. Credit card numbers (Luhn validated)
    if (flags.card) {
      addRegexMatches(/(?<![0-9A-Za-z])\d(?:[ -]?\d){12,18}(?![0-9A-Za-z])/g, "CARD", 5, isValidLuhn);
    }

    // 6. Japan My Number (12 digits with official check digit)
    if (flags.myNumber) {
      addRegexMatches(/(?<![0-9A-Za-z])(?:\d{4}[ -]?\d{4}[ -]?\d{4})(?![0-9A-Za-z])/g, "MY_NUMBER", 6, isValidMyNumber);
    }

    // 7. IPv4 addresses
    if (flags.ip) {
      addRegexMatches(/(?<![0-9.])\d{1,3}(?:\.\d{1,3}){3}(?![0-9.])/g, "IP", 7, isValidIpv4);
    }

    // 8. Japanese postal codes (with 〒 symbol to avoid false positives on plain 7-digit IDs)
    if (flags.postal) {
      addRegexMatches(/〒\s?\d{3}-?\d{4}/g, "POSTAL", 8);
    }

    // 9. Phone numbers (JP & International)
    if (flags.phone) {
      addRegexMatches(
        /(?<![0-9A-Za-z])(?:\+\d{1,3}[-\s]?(?:\(?\d{1,4}\)?[-\s]?){2,4}\d{2,4}|0(?:[789]0|50|120|800)[-\s]?\d{3,4}[-\s]?\d{3,4}|0\d{1,4}-\d{1,4}-\d{3,4})(?![0-9A-Za-z])/g,
        "PHONE",
        9,
        (s) => {
          const d = s.replace(/\D/g, "");
          return d.length >= 10 && d.length <= 15;
        }
      );
    }

    // Sort by start position, then priority, then longer span first
    candidates.sort((a, b) => {
      if (a.start !== b.start) return a.start - b.start;
      if (a.priority !== b.priority) return a.priority - b.priority;
      return b.end - a.end;
    });

    // Greedily pick non-overlapping matches
    const selected = [];
    let cursor = 0;
    for (const c of candidates) {
      if (c.start >= cursor) {
        selected.push(c);
        cursor = c.end;
      }
    }
    return selected;
  }

  function applyMaskEngine(text, mode, flags, dictEntries) {
    const matches = collectPiiMatches(text, flags, dictEntries);
    const valToEntry = new Map(); // `${category}\u001F${original}` -> entry
    const catCounters = new Map();
    const entries = [];
    const byCategory = {};

    let out = "";
    let lastPos = 0;

    for (const m of matches) {
      out += text.slice(lastPos, m.start);
      const mapKey = `${m.category}\u001F${m.text}`;
      let entry = valToEntry.get(mapKey);
      if (!entry) {
        const nextNum = (catCounters.get(m.category) || 0) + 1;
        catCounters.set(m.category, nextNum);
        const token = mode === "token" ? `[${m.category}_${nextNum}]` : `[REDACTED_${m.category}]`;
        entry = { token, category: m.category, original: m.text, hits: 0 };
        valToEntry.set(mapKey, entry);
        entries.push(entry);
      }
      entry.hits++;
      byCategory[m.category] = (byCategory[m.category] || 0) + 1;
      out += entry.token;
      lastPos = m.end;
    }
    out += text.slice(lastPos);

    return {
      maskedText: out,
      entries,
      totalHits: matches.length,
      byCategory
    };
  }

  // ==================== TAB 1 ACTIONS (TEXT MASK & RESTORE) ====================
  function updateTextMetaUI() {
    const len = textInputArea.value.length;
    textInputMeta.textContent = len ? `${textInputName} (${t("charsCount", len)})` : "";
  }

  function runTextMask() {
    showTextMsg("");
    const raw = textInputArea.value;
    const pro = isPro();
    const maxChars = pro ? Infinity : APP_CONFIG.freeMaxTextChars;
    const hitLimit = !pro && raw.length > maxChars;

    if (hitLimit) {
      textLimitText.textContent = t("textLimitNotice", maxChars, raw.length);
      textLimitBanner.classList.remove("hidden");
    } else {
      textLimitBanner.classList.add("hidden");
    }

    const processText = raw.slice(0, maxChars);
    const allDict = parseCustomDictionary();
    const activeDict = pro ? allDict : allDict.slice(0, APP_CONFIG.freeMaxDictTerms);
    const mode = textMaskModeEl.value;

    const result = applyMaskEngine(processText, mode, getActivePatternFlags(), activeDict);
    textMaskedArea.value = result.maskedText;
    activeMappings = mode === "token" ? result.entries : [];
    sumTextTotal.textContent = String(result.totalHits);
    sumTextUnique.textContent = String(result.entries.length);

    lastTextSummary = {
      mode,
      totalHits: result.totalHits,
      uniqueCount: result.entries.length,
      byCategory: result.byCategory,
      charCount: processText.length,
      fileName: textInputName
    };

    renderMappingTable();
  }

  function obfuscateDisplay(val) {
    const s = String(val || "");
    if (s.length <= 3) return "***";
    if (s.length <= 8) return `${s.slice(0, 1)}***${s.slice(-1)}`;
    return `${s.slice(0, 2)}••••${s.slice(-2)}`;
  }

  function renderMappingTable() {
    mappingTableBody.innerHTML = "";
    toggleRevealBtn.textContent = revealOriginals ? t("hideOriginalsBtn") : t("revealOriginalsBtn");

    if (activeMappings.length === 0) {
      mappingEmptyNote.classList.remove("hidden");
      return;
    }
    mappingEmptyNote.classList.add("hidden");

    const frag = document.createDocumentFragment();
    for (const item of activeMappings) {
      const tr = document.createElement("tr");

      const tdTok = document.createElement("td");
      const sp = document.createElement("span");
      sp.className = "tok-pill";
      sp.textContent = item.token;
      tdTok.appendChild(sp);

      const tdCat = document.createElement("td");
      tdCat.textContent = item.category;

      const tdOrig = document.createElement("td");
      tdOrig.textContent = revealOriginals ? item.original : obfuscateDisplay(item.original);

      const tdHits = document.createElement("td");
      tdHits.textContent = String(item.hits);

      tr.append(tdTok, tdCat, tdOrig, tdHits);
      frag.appendChild(tr);
    }
    mappingTableBody.appendChild(frag);
  }

  function runRestore() {
    showTextMsg("");
    if (activeMappings.length === 0) {
      showTextMsg(t("msgNoMapping"), true);
      return;
    }
    const input = restoreInputArea.value;
    if (!input) {
      restoreOutputArea.value = "";
      return;
    }

    const tokenMap = new Map();
    const sortedTokens = [...activeMappings]
      .sort((a, b) => b.token.length - a.token.length)
      .map((m) => {
        tokenMap.set(m.token, m.original);
        return escapeRegex(m.token);
      });

    const combinedRe = new RegExp(sortedTokens.join("|"), "g");
    let count = 0;
    const restored = input.replace(combinedRe, (tok) => {
      count++;
      return tokenMap.get(tok) ?? tok;
    });
    restoreOutputArea.value = restored;
    showTextMsg(t("msgRestored", count), false);
  }

  function exportMappingJson() {
    if (!isPro()) {
      openLicenseModal(t("proRequiredMap"));
      return;
    }
    if (activeMappings.length === 0) {
      showTextMsg(t("msgNoMapping"), true);
      return;
    }
    const payload = {
      app: APP_CONFIG.productName,
      version: APP_CONFIG.version,
      createdAt: new Date().toISOString(),
      entries: activeMappings
    };
    triggerDownload(JSON.stringify(payload, null, 2), `soroidesk_mask_map_${fileStamp()}.json`, "application/json;charset=utf-8");
  }

  async function importMappingJson(file) {
    if (!file) return;
    if (!isPro()) {
      openLicenseModal(t("proRequiredMap"));
      return;
    }
    try {
      const bytes = await readFileBytes(file);
      const { text } = detectAndDecode(bytes);
      const parsed = JSON.parse(text);
      if (!parsed || !Array.isArray(parsed.entries)) {
        showTextMsg(t("msgMapInvalid"), true);
        return;
      }
      const valid = parsed.entries.filter(
        (e) => e && typeof e.token === "string" && typeof e.original === "string"
      );
      if (valid.length === 0) {
        showTextMsg(t("msgMapInvalid"), true);
        return;
      }
      activeMappings = valid.map((e) => ({
        token: e.token,
        category: String(e.category || "CUSTOM"),
        original: e.original,
        hits: Number(e.hits || 1)
      }));
      renderMappingTable();
      showTextMsg(t("msgMapLoaded", activeMappings.length), false);
    } catch (_) {
      showTextMsg(t("msgMapInvalid"), true);
    }
  }

  async function importDictFile(file) {
    if (!file) return;
    if (!isPro()) {
      openLicenseModal(t("proRequiredDictImport"));
      return;
    }
    const bytes = await readFileBytes(file);
    const { text } = detectAndDecode(bytes);
    const incoming = text.replace(/\r\n?/g, "\n").split("\n").map((l) => l.trim()).filter(Boolean);
    const existing = dictInput.value.replace(/\r\n?/g, "\n").split("\n").map((l) => l.trim()).filter(Boolean);
    const merged = [...new Set([...existing, ...incoming])];
    dictInput.value = merged.join("\n");
    chrome.storage.local.set({ [STORAGE_DICT_KEY]: dictInput.value });
    updateDictUI();
    showTextMsg(t("msgDictImported", incoming.length), false);
  }

  function exportTextAuditReport() {
    if (!isPro()) {
      openLicenseModal(t("proRequiredExport"));
      return;
    }
    if (!lastTextSummary) return;

    const rowsHtml = Object.entries(lastTextSummary.byCategory)
      .sort((a, b) => b[1] - a[1])
      .map(([cat, cnt]) => `<tr><td>${escapeHtml(cat)}</td><td>${cnt}</td></tr>`)
      .join("\n");

    const html = `<!DOCTYPE html>
<html lang="${currentLang}">
<head>
<meta charset="UTF-8">
<title>SoroiDesk Mask Audit Report - ${escapeHtml(lastTextSummary.fileName)}</title>
<style>
body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#0f172a;margin:24px;font-size:13px;line-height:1.6;}
h1{font-size:18px;margin:0 0 8px;}
.meta{color:#475569;margin-bottom:16px;}
.note{background:#f0fdf4;border:1px solid #bbf7d0;color:#166534;padding:10px 12px;border-radius:8px;margin-bottom:16px;}
table{width:100%;max-width:560px;border-collapse:collapse;font-size:13px;}
th,td{border:1px solid #cbd5e1;padding:8px 10px;text-align:left;}
th{background:#f8fafc;}
</style>
</head>
<body>
<h1>SoroiDesk Mask - Text Redaction Audit Report</h1>
<div class="meta">
  Generated: ${escapeHtml(formatTimestamp())} (100% Local Offline Processing)<br>
  Source: <strong>${escapeHtml(lastTextSummary.fileName)}</strong> (${lastTextSummary.charCount.toLocaleString()} chars)<br>
  Mode: <strong>${escapeHtml(lastTextSummary.mode)}</strong> &nbsp;|&nbsp; Total Replacements: <strong>${lastTextSummary.totalHits}</strong> &nbsp;|&nbsp; Unique Items: <strong>${lastTextSummary.uniqueCount}</strong>
</div>
<div class="note">Security Note: This audit report intentionally omits original unmasked PII values so it can be attached safely to review tickets and compliance logs.</div>
<table>
  <thead><tr><th>Category</th><th>Masked Count</th></tr></thead>
  <tbody>${rowsHtml || '<tr><td colspan="2">No PII detected (0 replacements)</td></tr>'}</tbody>
</table>
</body>
</html>`;

    triggerDownload(html, `soroidesk_text_mask_report_${fileStamp()}.html`, "text/html;charset=utf-8");
  }

  // ==================== TAB 2: CSV / TSV COLUMN MASKING ====================
  function suggestRuleForColumn(header, sampleVal) {
    const h = String(header || "").toLowerCase();
    const s = String(sampleVal || "").trim();
    if (/mail|メール|アドレス/.test(h) || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s)) return "partial";
    if (/phone|tel|携帯|電話|fax|郵便|zip|postal/.test(h)) return "partial";
    if (/my.?number|マイナンバー|card|credit|カード|password|secret|token|ssn/.test(h)) return "full";
    if (/name|氏名|名前|顧客|担当|社員|ユーザー|customer|client|user/.test(h)) return "token";
    if (/note|memo|comment|備考|内容|問い合わせ|message|body/.test(h)) return "auto_pii";
    return "keep";
  }

  function finalizeCsvEntry(entry, keepRules = false) {
    if (!entry) return null;
    const delimiter = resolveDelimiter(entry.text);
    const rawRows = parseCSV(entry.text, delimiter);
    const hasHeader = csvHasHeaderEl.checked;
    const maxCols = rawRows.reduce((m, r) => Math.max(m, r.length), 0);

    let rawHeaders = [];
    let dataRows = [];
    if (hasHeader && rawRows.length > 0) {
      rawHeaders = rawRows[0].map((h, i) => (String(h).trim() ? String(h).trim() : `Col ${i + 1}`));
      while (rawHeaders.length < maxCols) rawHeaders.push(`Col ${rawHeaders.length + 1}`);
      dataRows = rawRows.slice(1);
    } else {
      for (let i = 0; i < maxCols; i++) rawHeaders.push(`Col ${i + 1}`);
      dataRows = rawRows;
    }

    const seen = new Map();
    const headers = rawHeaders.map((h) => {
      const cnt = (seen.get(h) || 0) + 1;
      seen.set(h, cnt);
      return cnt === 1 ? h : `${h} (${cnt})`;
    });

    const nextRules = {};
    headers.forEach((h, idx) => {
      if (keepRules && csvColumnRules[h]) {
        nextRules[h] = csvColumnRules[h];
      } else {
        const sample = dataRows[0]?.[idx] ?? "";
        nextRules[h] = suggestRuleForColumn(h, sample);
      }
    });
    csvColumnRules = nextRules;

    return { ...entry, delimiter, rawRows, headers, dataRows };
  }

  function updateCsvMetaUI() {
    if (csvEntry) {
      csvFileNameEl.textContent = csvEntry.name;
      csvFileNameEl.classList.remove("muted");
      csvFileEncEl.textContent = csvEntry.encoding;
      csvFileRowsEl.textContent = t("rowsCount", csvEntry.dataRows.length);
      csvFileEncEl.classList.remove("hidden");
      csvFileRowsEl.classList.remove("hidden");
      csvFileClearBtn.classList.remove("hidden");
    } else {
      csvFileNameEl.textContent = t("noFileSelected");
      csvFileNameEl.classList.add("muted");
      csvFileEncEl.classList.add("hidden");
      csvFileRowsEl.classList.add("hidden");
      csvFileClearBtn.classList.add("hidden");
    }
  }

  function renderCsvColumnRules() {
    if (!csvEntry || csvEntry.headers.length === 0) {
      csvColRulesBox.classList.add("hidden");
      return;
    }
    csvColRulesBox.classList.remove("hidden");
    csvColRulesBody.innerHTML = "";

    const options = [
      ["keep", t("ruleKeep")],
      ["full", t("ruleFull")],
      ["partial", t("rulePartial")],
      ["token", t("ruleToken")],
      ["hash", t("ruleHash")],
      ["auto_pii", t("ruleAutoPii")]
    ];

    const frag = document.createDocumentFragment();
    csvEntry.headers.forEach((h, idx) => {
      const tr = document.createElement("tr");

      const tdName = document.createElement("td");
      tdName.textContent = h;

      const tdSample = document.createElement("td");
      tdSample.className = "muted";
      const sample = String(csvEntry.dataRows[0]?.[idx] ?? "");
      tdSample.textContent = sample.length > 40 ? `${sample.slice(0, 40)}...` : sample;

      const tdRule = document.createElement("td");
      const sel = document.createElement("select");
      sel.className = "rule-select";
      for (const [val, label] of options) {
        const opt = document.createElement("option");
        opt.value = val;
        opt.textContent = label;
        sel.appendChild(opt);
      }
      sel.value = csvColumnRules[h] || "keep";
      sel.addEventListener("change", () => {
        csvColumnRules[h] = sel.value;
      });
      tdRule.appendChild(sel);

      tr.append(tdName, tdSample, tdRule);
      frag.appendChild(tr);
    });
    csvColRulesBody.appendChild(frag);
  }

  function applyPartialMask(value) {
    const s = String(value ?? "");
    if (!s.trim()) return s;

    // Email
    const atIdx = s.indexOf("@");
    if (atIdx > 0 && s.includes(".", atIdx)) {
      const local = s.slice(0, atIdx);
      const domain = s.slice(atIdx);
      const keep = local.length <= 2 ? 1 : 2;
      return `${local.slice(0, keep)}***${domain}`;
    }

    // Phone with hyphens
    if (/^[+\d][\d-\s()]{8,}$/.test(s.trim())) {
      const parts = s.trim().split("-");
      if (parts.length === 3) {
        return `${parts[0]}-${"*".repeat(parts[1].length)}-${parts[2]}`;
      }
      const digits = s.replace(/\D/g, "");
      if (digits.length >= 8) {
        return `${s.trim().slice(0, 3)}${"*".repeat(Math.max(3, s.trim().length - 7))}${s.trim().slice(-4)}`;
      }
    }

    // Japanese postal code
    if (/^〒?\d{3}-?\d{4}$/.test(s.trim())) {
      return s.trim().replace(/\d{4}$/, "****");
    }

    // Generic string
    const trimmed = s.trim();
    if (trimmed.length <= 2) return "***";
    if (trimmed.length <= 4) return `${trimmed.slice(0, 1)}${"*".repeat(trimmed.length - 1)}`;
    return `${trimmed.slice(0, 1)}${"*".repeat(Math.min(6, trimmed.length - 2))}${trimmed.slice(-1)}`;
  }

  async function sha256Short(str, salt, cache) {
    const cacheKey = `${salt}\u001F${str}`;
    if (cache.has(cacheKey)) return cache.get(cacheKey);
    const data = new TextEncoder().encode(salt ? `${salt}:${str}` : str);
    const hashBuf = await crypto.subtle.digest("SHA-256", data);
    const hex = Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("")
      .slice(0, 12);
    const res = `h_${hex}`;
    cache.set(cacheKey, res);
    return res;
  }

  function makeColPrefix(header, idx) {
    const ascii = String(header || "")
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "_")
      .replace(/^_|_$/g, "")
      .slice(0, 10);
    return ascii || `COL${idx + 1}`;
  }

  async function runCsvMask() {
    showPresetMsg("");
    if (!csvEntry) {
      showPresetMsg(t("needCsvFile"), true);
      return;
    }

    const pro = isPro();
    const maxRows = pro ? Infinity : APP_CONFIG.freeMaxCsvRows;
    const totalRows = csvEntry.dataRows.length;
    const hitLimit = !pro && totalRows > maxRows;

    if (hitLimit) {
      csvLimitText.textContent = t("csvLimitNotice", maxRows, totalRows);
      csvLimitBanner.classList.remove("hidden");
    } else {
      csvLimitBanner.classList.add("hidden");
    }

    const targetRows = csvEntry.dataRows.slice(0, maxRows);
    const headers = csvEntry.headers;
    const salt = csvHashSaltEl.value.trim();
    const hashCache = new Map();
    const colTokenMaps = headers.map(() => new Map());
    const flags = getActivePatternFlags();
    const allDict = parseCustomDictionary();
    const activeDict = pro ? allDict : allDict.slice(0, APP_CONFIG.freeMaxDictTerms);

    const outputRows = [];
    const maskedFlags = [];
    let maskedCells = 0;
    const ruleCounts = {};

    for (let rIdx = 0; rIdx < targetRows.length; rIdx++) {
      const srcRow = targetRows[rIdx];
      const outRow = [];
      const rowMaskFlags = [];

      for (let cIdx = 0; cIdx < headers.length; cIdx++) {
        const colName = headers[cIdx];
        const rule = csvColumnRules[colName] || "keep";
        const origVal = srcRow[cIdx] !== undefined ? String(srcRow[cIdx]) : "";

        if (rule === "keep" || origVal.trim() === "") {
          outRow.push(origVal);
          rowMaskFlags.push(false);
          continue;
        }

        let newVal = origVal;
        if (rule === "full") {
          newVal = "***";
        } else if (rule === "partial") {
          newVal = applyPartialMask(origVal);
        } else if (rule === "token") {
          const map = colTokenMaps[cIdx];
          if (!map.has(origVal)) {
            const num = String(map.size + 1).padStart(3, "0");
            map.set(origVal, `${makeColPrefix(colName, cIdx)}_${num}`);
          }
          newVal = map.get(origVal);
        } else if (rule === "hash") {
          newVal = await sha256Short(origVal, salt, hashCache);
        } else if (rule === "auto_pii") {
          const res = applyMaskEngine(origVal, "token", flags, activeDict);
          newVal = res.maskedText;
        }

        const changed = newVal !== origVal;
        if (changed) {
          maskedCells++;
          ruleCounts[colName] = (ruleCounts[colName] || 0) + 1;
        }
        outRow.push(newVal);
        rowMaskFlags.push(changed);
      }

      outputRows.push(outRow);
      maskedFlags.push(rowMaskFlags);
    }

    lastCsvResult = {
      headers: [...headers],
      hasHeader: csvHasHeaderEl.checked,
      delimiter: csvEntry.delimiter,
      outputRows,
      maskedFlags,
      totalDataRows: outputRows.length,
      maskedCells,
      ruleCounts,
      rulesSnapshot: { ...csvColumnRules },
      fileName: csvEntry.name,
      encoding: csvEntry.encoding
    };

    renderCsvPreview();
  }

  function renderCsvPreview() {
    if (!lastCsvResult) return;
    csvResultSection.classList.remove("hidden");

    sumCsvRows.textContent = lastCsvResult.totalDataRows.toLocaleString();
    sumCsvMaskedCells.textContent = lastCsvResult.maskedCells.toLocaleString();

    csvPreviewHead.innerHTML = "";
    csvPreviewBody.innerHTML = "";

    const trHead = document.createElement("tr");
    for (const h of lastCsvResult.headers) {
      const th = document.createElement("th");
      th.textContent = h;
      trHead.appendChild(th);
    }
    csvPreviewHead.appendChild(trHead);

    const shownCount = Math.min(lastCsvResult.outputRows.length, MAX_CSV_PREVIEW_ROWS);
    csvPreviewNote.textContent =
      lastCsvResult.outputRows.length > MAX_CSV_PREVIEW_ROWS
        ? t("previewTruncated", shownCount, lastCsvResult.outputRows.length)
        : "";

    const frag = document.createDocumentFragment();
    for (let i = 0; i < shownCount; i++) {
      const tr = document.createElement("tr");
      const row = lastCsvResult.outputRows[i];
      const flags = lastCsvResult.maskedFlags[i];
      for (let j = 0; j < row.length; j++) {
        const td = document.createElement("td");
        td.textContent = row[j];
        if (flags[j]) td.className = "cell-masked";
        tr.appendChild(td);
      }
      frag.appendChild(tr);
    }
    csvPreviewBody.appendChild(frag);
  }

  function buildCsvStringForOutput() {
    if (!lastCsvResult) return "";
    const rows = lastCsvResult.hasHeader
      ? [lastCsvResult.headers, ...lastCsvResult.outputRows]
      : lastCsvResult.outputRows;
    return stringifyCSV(rows, lastCsvResult.delimiter || ",");
  }

  function exportMaskedCsvFile() {
    if (!lastCsvResult) return;
    if (!isPro()) {
      openLicenseModal(t("proRequiredExport"));
      return;
    }

    const csvText = buildCsvStringForOutput();
    const enc = csvOutEncodingEl.value;
    const ext = lastCsvResult.delimiter === "\t" ? "tsv" : "csv";
    const outName = `soroidesk_masked_${fileStamp()}.${ext}`;

    if (enc === "sjis") {
      const unicodeArray = Encoding.stringToCode(csvText);
      const sjisArray = Encoding.convert(unicodeArray, { to: "SJIS", from: "UNICODE" });
      const blob = new Blob([new Uint8Array(sjisArray)], { type: "text/csv;charset=shift_jis" });
      triggerDownload(blob, outName, "text/csv;charset=shift_jis");
    } else if (enc === "utf8bom") {
      triggerDownload("\uFEFF" + csvText, outName, "text/csv;charset=utf-8");
    } else {
      triggerDownload(csvText, outName, "text/csv;charset=utf-8");
    }
  }

  function exportCsvAuditReport() {
    if (!lastCsvResult) return;
    if (!isPro()) {
      openLicenseModal(t("proRequiredExport"));
      return;
    }

    const rowsHtml = lastCsvResult.headers
      .map((h) => {
        const rule = lastCsvResult.rulesSnapshot[h] || "keep";
        const count = lastCsvResult.ruleCounts[h] || 0;
        return `<tr><td>${escapeHtml(h)}</td><td>${escapeHtml(rule)}</td><td>${count.toLocaleString()}</td></tr>`;
      })
      .join("\n");

    const html = `<!DOCTYPE html>
<html lang="${currentLang}">
<head>
<meta charset="UTF-8">
<title>SoroiDesk Mask CSV Audit Report - ${escapeHtml(lastCsvResult.fileName)}</title>
<style>
body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#0f172a;margin:24px;font-size:13px;line-height:1.6;}
h1{font-size:18px;margin:0 0 8px;}
.meta{color:#475569;margin-bottom:16px;}
.note{background:#f0fdf4;border:1px solid #bbf7d0;color:#166534;padding:10px 12px;border-radius:8px;margin-bottom:16px;}
table{width:100%;max-width:680px;border-collapse:collapse;font-size:13px;}
th,td{border:1px solid #cbd5e1;padding:8px 10px;text-align:left;}
th{background:#f8fafc;}
</style>
</head>
<body>
<h1>SoroiDesk Mask - CSV Anonymization Audit Report</h1>
<div class="meta">
  Generated: ${escapeHtml(formatTimestamp())} (100% Local Offline Processing)<br>
  Source File: <strong>${escapeHtml(lastCsvResult.fileName)}</strong> (${escapeHtml(lastCsvResult.encoding)})<br>
  Processed Data Rows: <strong>${lastCsvResult.totalDataRows.toLocaleString()}</strong> &nbsp;|&nbsp; Total Masked Cells: <strong>${lastCsvResult.maskedCells.toLocaleString()}</strong>
</div>
<div class="note">Security Note: This audit report records applied column rules and counts only. Original unmasked cell values are never included.</div>
<table>
  <thead><tr><th>Column</th><th>Applied Rule</th><th>Masked Cells</th></tr></thead>
  <tbody>${rowsHtml}</tbody>
</table>
</body>
</html>`;

    triggerDownload(html, `soroidesk_csv_mask_report_${fileStamp()}.html`, "text/html;charset=utf-8");
  }

  async function loadCsvFile(file) {
    if (!file) return;
    const bytes = await readFileBytes(file);
    const { encoding, text } = detectAndDecode(bytes);
    csvEntry = finalizeCsvEntry({ name: file.name, bytes, encoding, text }, false);
    lastCsvResult = null;
    csvResultSection.classList.add("hidden");
    csvLimitBanner.classList.add("hidden");
    updateCsvMetaUI();
    renderCsvColumnRules();
    showPresetMsg("");
  }

  // ==================== PRESETS ====================
  function renderPresetDropdown() {
    const prev = presetSelect.value;
    presetSelect.innerHTML = "";
    const defOpt = document.createElement("option");
    defOpt.value = "";
    defOpt.textContent = t("presetEmptyOption");
    presetSelect.appendChild(defOpt);

    for (const p of presets) {
      const opt = document.createElement("option");
      opt.value = p.name;
      opt.textContent = p.name;
      presetSelect.appendChild(opt);
    }
    if (presets.some((p) => p.name === prev)) presetSelect.value = prev;
  }

  function saveCurrentPreset() {
    const name = presetNameInput.value.trim();
    if (!name) {
      showPresetMsg(t("presetEnterName"), true);
      return;
    }
    const existingIdx = presets.findIndex((p) => p.name === name);
    if (existingIdx === -1 && !isPro() && presets.length >= APP_CONFIG.freeMaxPresets) {
      openLicenseModal(t("proRequiredPreset", APP_CONFIG.freeMaxPresets));
      return;
    }

    const entry = {
      name,
      delimiter: csvDelimiterEl.value,
      outEncoding: csvOutEncodingEl.value,
      hasHeader: csvHasHeaderEl.checked,
      columnRules: { ...csvColumnRules }
    };

    if (existingIdx >= 0) presets[existingIdx] = entry;
    else presets.push(entry);

    chrome.storage.local.set({ [STORAGE_PRESETS_KEY]: presets }, () => {
      renderPresetDropdown();
      presetSelect.value = name;
      presetNameInput.value = "";
      showPresetMsg(t("presetSaved", name));
    });
  }

  function applySelectedPreset() {
    const name = presetSelect.value;
    const p = presets.find((item) => item.name === name);
    if (!p) return;

    csvDelimiterEl.value = p.delimiter || "auto";
    csvOutEncodingEl.value = p.outEncoding || "utf8bom";
    csvHasHeaderEl.checked = Boolean(p.hasHeader);
    csvColumnRules = { ...(p.columnRules || {}) };

    if (csvEntry) {
      csvEntry = finalizeCsvEntry(csvEntry, true);
      updateCsvMetaUI();
      renderCsvColumnRules();
    }
    showPresetMsg(t("presetApplied", name));
  }

  function deleteSelectedPreset() {
    const name = presetSelect.value;
    if (!name) return;
    presets = presets.filter((p) => p.name !== name);
    chrome.storage.local.set({ [STORAGE_PRESETS_KEY]: presets }, () => {
      renderPresetDropdown();
      showPresetMsg(t("presetDeleted"));
    });
  }

  // ==================== LANGUAGE & LICENSE UI ====================
  function applyLanguage() {
    document.documentElement.lang = currentLang;
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const key = el.getAttribute("data-i18n");
      el.textContent = t(key);
    });
    langToggleBtn.textContent = currentLang === "ja" ? "EN" : "日本語";
    dictInput.placeholder = t("dictPlaceholder");
    textInputArea.placeholder = t("textInputPh");
    textMaskedArea.placeholder = t("textMaskedPh");
    restoreInputArea.placeholder = t("restoreInPh");
    restoreOutputArea.placeholder = t("restoreOutPh");
    csvHashSaltEl.placeholder = t("saltPh");
    presetNameInput.placeholder = t("presetPlaceholder");

    updateDictUI();
    updateTextMetaUI();
    updateCsvMetaUI();
    renderMappingTable();
    renderCsvColumnRules();
    renderPresetDropdown();
    updateLicenseUI();
    if (lastCsvResult) renderCsvPreview();
  }

  function updateLicenseUI() {
    if (isPro()) {
      planBadgeBtn.textContent = "Pro";
      planBadgeBtn.className = "plan-pill plan-pro";
      const dt = licenseState.verifiedAt ? new Date(licenseState.verifiedAt).toLocaleDateString() : "-";
      licenseStatusBox.textContent = t("statusPro", dt);
      revalidateBtn.classList.remove("hidden");
      deactivateBtn.classList.remove("hidden");
    } else {
      planBadgeBtn.textContent = "Free";
      planBadgeBtn.className = "plan-pill plan-free";
      licenseStatusBox.textContent = t("statusFree");
      revalidateBtn.classList.add("hidden");
      deactivateBtn.classList.add("hidden");
    }

    buyProLink.href = polarCfg.checkoutUrl || "#";
    updateDictUI();
  }

  // ==================== POLAR.SH LICENSE ====================
  function openLicenseModal(contextMsg = "") {
    licenseMessage.textContent = "";
    if (contextMsg) {
      modalContextNotice.textContent = contextMsg;
      modalContextNotice.classList.remove("hidden");
    } else {
      modalContextNotice.classList.add("hidden");
    }
    updateLicenseUI();
    licenseModal.classList.remove("hidden");
  }

  function closeLicenseModal() {
    licenseModal.classList.add("hidden");
  }

  function setLicenseMsg(msg, isError = false) {
    licenseMessage.textContent = msg;
    licenseMessage.style.color = isError ? "#dc2626" : "#059669";
  }

  function extractPolarError(data, fallback) {
    if (!data) return fallback;
    if (typeof data.detail === "string") return data.detail;
    if (Array.isArray(data.detail) && data.detail[0]?.msg) return data.detail[0].msg;
    if (data.error_description) return data.error_description;
    if (data.error) return data.error;
    return fallback;
  }

  async function handleActivateLicense() {
    const key = licenseKeyInput.value.trim();
    if (!key) {
      setLicenseMsg(t("msgEnterKey"), true);
      return;
    }
    activateKeyBtn.disabled = true;
    setLicenseMsg(t("msgActivating"));

    const deviceLabel = `SoroiDesk Mask (${navigator.platform || "Browser"})`;
    try {
      const res = await fetch(`${polarCfg.apiBase}/v1/customer-portal/license-keys/activate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key, organization_id: polarCfg.organizationId, label: deviceLabel })
      });
      const data = await res.json().catch(() => null);

      if (!res.ok) {
        setLicenseMsg(extractPolarError(data, `Activation failed (HTTP ${res.status})`), true);
        return;
      }

      const keyObj = data.license_key || data;
      if (polarCfg.benefitId && keyObj.benefit_id && keyObj.benefit_id !== polarCfg.benefitId) {
        setLicenseMsg(t("msgWrongProduct"), true);
        return;
      }

      licenseState = {
        mode: APP_CONFIG.polarMode,
        key,
        activationId: data.id || null,
        label: deviceLabel,
        verifiedAt: Date.now(),
        status: keyObj.status || "granted"
      };

      chrome.storage.local.set({ [STORAGE_LICENSE_KEY]: licenseState }, () => {
        licenseKeyInput.value = "";
        modalContextNotice.classList.add("hidden");
        updateLicenseUI();
        setLicenseMsg(t("msgActivated"));
        if (textInputArea.value) runTextMask();
        if (csvEntry && lastCsvResult) runCsvMask();
      });
    } catch (_) {
      setLicenseMsg(t("msgNetworkErr"), true);
    } finally {
      activateKeyBtn.disabled = false;
    }
  }

  async function validateCurrentLicense(showFeedback = false) {
    if (!isPro()) return;
    if (showFeedback) {
      revalidateBtn.disabled = true;
      setLicenseMsg(t("msgRevalidating"));
    }

    try {
      const payload = { key: licenseState.key, organization_id: polarCfg.organizationId };
      if (licenseState.activationId) payload.activation_id = licenseState.activationId;

      const res = await fetch(`${polarCfg.apiBase}/v1/customer-portal/license-keys/validate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      if (res.status >= 500) {
        if (showFeedback) setLicenseMsg(t("msgNetworkErr"), true);
        return;
      }

      const data = await res.json().catch(() => null);
      if (!res.ok || !data || data.status !== "granted") {
        licenseState = null;
        chrome.storage.local.remove(STORAGE_LICENSE_KEY, () => {
          updateLicenseUI();
          if (showFeedback) setLicenseMsg(t("msgRevoked"), true);
        });
        return;
      }

      licenseState.verifiedAt = Date.now();
      chrome.storage.local.set({ [STORAGE_LICENSE_KEY]: licenseState }, () => {
        updateLicenseUI();
        if (showFeedback) setLicenseMsg(t("msgRevalidated"));
      });
    } catch (_) {
      if (showFeedback) setLicenseMsg(t("msgNetworkErr"), true);
    } finally {
      if (showFeedback) revalidateBtn.disabled = false;
    }
  }

  function maybeBackgroundRevalidate() {
    if (!isPro()) return;
    if (Date.now() - (licenseState.verifiedAt || 0) > REVALIDATE_INTERVAL_MS) {
      validateCurrentLicense(false);
    }
  }

  async function handleDeactivateLicense() {
    if (!isPro()) return;
    deactivateBtn.disabled = true;
    setLicenseMsg(t("msgDeactivating"));

    try {
      if (licenseState.activationId) {
        await fetch(`${polarCfg.apiBase}/v1/customer-portal/license-keys/deactivate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            key: licenseState.key,
            organization_id: polarCfg.organizationId,
            activation_id: licenseState.activationId
          })
        });
      }
    } catch (_) {
    } finally {
      licenseState = null;
      chrome.storage.local.remove(STORAGE_LICENSE_KEY, () => {
        updateLicenseUI();
        setLicenseMsg(t("msgDeactivated"));
        deactivateBtn.disabled = false;
        if (textInputArea.value) runTextMask();
        if (csvEntry && lastCsvResult) runCsvMask();
      });
    }
  }

  // ==================== EVENTS & INIT ====================
  function bindDropZone(el, onFile) {
    el.addEventListener("dragover", (e) => {
      e.preventDefault();
      el.classList.add("drag-over");
    });
    el.addEventListener("dragleave", () => el.classList.remove("drag-over"));
    el.addEventListener("drop", (e) => {
      e.preventDefault();
      el.classList.remove("drag-over");
      const file = e.dataTransfer?.files?.[0];
      if (file) onFile(file);
    });
  }

  function bindEvents() {
    tabTextBtn.addEventListener("click", () => {
      tabTextBtn.classList.add("active");
      tabCsvBtn.classList.remove("active");
      tabTextBtn.setAttribute("aria-selected", "true");
      tabCsvBtn.setAttribute("aria-selected", "false");
      textWorkspace.classList.remove("hidden");
      csvWorkspace.classList.add("hidden");
    });

    tabCsvBtn.addEventListener("click", () => {
      tabCsvBtn.classList.add("active");
      tabTextBtn.classList.remove("active");
      tabCsvBtn.setAttribute("aria-selected", "true");
      tabTextBtn.setAttribute("aria-selected", "false");
      csvWorkspace.classList.remove("hidden");
      textWorkspace.classList.add("hidden");
    });

    langToggleBtn.addEventListener("click", () => {
      currentLang = currentLang === "ja" ? "en" : "ja";
      chrome.storage.local.set({ [STORAGE_LANG_KEY]: currentLang });
      applyLanguage();
    });

    planBadgeBtn.addEventListener("click", () => openLicenseModal());
    textLimitUpgradeBtn.addEventListener("click", () => openLicenseModal());
    csvLimitUpgradeBtn.addEventListener("click", () => openLicenseModal());
    closeModalBtn.addEventListener("click", closeLicenseModal);
    licenseModal.addEventListener("click", (e) => {
      if (e.target === licenseModal) closeLicenseModal();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !licenseModal.classList.contains("hidden")) closeLicenseModal();
    });

    buyProLink.addEventListener("click", (e) => {
      if (!polarCfg.checkoutUrl) {
        e.preventDefault();
        setLicenseMsg(t("checkoutNotReady"), true);
      }
    });

    activateKeyBtn.addEventListener("click", handleActivateLicense);
    revalidateBtn.addEventListener("click", () => validateCurrentLicense(true));
    deactivateBtn.addEventListener("click", handleDeactivateLicense);

    // Tab 1 events
    dictInput.addEventListener("input", () => {
      chrome.storage.local.set({ [STORAGE_DICT_KEY]: dictInput.value });
      updateDictUI();
    });
    dictClearBtn.addEventListener("click", () => {
      dictInput.value = "";
      chrome.storage.local.set({ [STORAGE_DICT_KEY]: "" });
      updateDictUI();
    });
    dictImportFile.addEventListener("change", (e) => {
      importDictFile(e.target.files?.[0]);
      e.target.value = "";
    });

    const loadTextInputFile = async (file) => {
      if (!file) return;
      const bytes = await readFileBytes(file);
      const { text } = detectAndDecode(bytes);
      textInputName = file.name;
      textInputArea.value = text;
      updateTextMetaUI();
    };
    bindDropZone(textInputDrop, loadTextInputFile);
    textInputFile.addEventListener("change", (e) => {
      loadTextInputFile(e.target.files?.[0]);
      e.target.value = "";
    });
    textInputArea.addEventListener("input", updateTextMetaUI);
    textClearBtn.addEventListener("click", () => {
      textInputArea.value = "";
      textMaskedArea.value = "";
      restoreInputArea.value = "";
      restoreOutputArea.value = "";
      textInputName = "input.txt";
      activeMappings = [];
      lastTextSummary = null;
      sumTextTotal.textContent = "0";
      sumTextUnique.textContent = "0";
      textLimitBanner.classList.add("hidden");
      showTextMsg("");
      updateTextMetaUI();
      renderMappingTable();
    });

    textMaskBtn.addEventListener("click", runTextMask);
    textCopyMaskedBtn.addEventListener("click", () => copyToClipboard(textMaskedArea.value, showTextMsg));
    textExportHtmlBtn.addEventListener("click", exportTextAuditReport);
    toggleRevealBtn.addEventListener("click", () => {
      revealOriginals = !revealOriginals;
      renderMappingTable();
    });
    exportMapBtn.addEventListener("click", exportMappingJson);
    importMapFile.addEventListener("change", (e) => {
      importMappingJson(e.target.files?.[0]);
      e.target.value = "";
    });
    restoreRunBtn.addEventListener("click", runRestore);
    restoreCopyBtn.addEventListener("click", () => copyToClipboard(restoreOutputArea.value, showTextMsg));

    // Tab 2 events
    bindDropZone(csvDropZone, loadCsvFile);
    csvFileInput.addEventListener("change", (e) => {
      loadCsvFile(e.target.files?.[0]);
      e.target.value = "";
    });
    csvFileClearBtn.addEventListener("click", () => {
      csvEntry = null;
      csvColumnRules = {};
      lastCsvResult = null;
      csvResultSection.classList.add("hidden");
      csvLimitBanner.classList.add("hidden");
      updateCsvMetaUI();
      renderCsvColumnRules();
      showPresetMsg("");
    });
    csvDelimiterEl.addEventListener("change", () => {
      if (csvEntry) {
        csvEntry = finalizeCsvEntry(csvEntry, true);
        updateCsvMetaUI();
        renderCsvColumnRules();
      }
    });
    csvHasHeaderEl.addEventListener("change", () => {
      if (csvEntry) {
        csvEntry = finalizeCsvEntry(csvEntry, false);
        updateCsvMetaUI();
        renderCsvColumnRules();
      }
    });

    savePresetBtn.addEventListener("click", saveCurrentPreset);
    applyPresetBtn.addEventListener("click", applySelectedPreset);
    deletePresetBtn.addEventListener("click", deleteSelectedPreset);
    csvRunBtn.addEventListener("click", runCsvMask);
    csvCopyBtn.addEventListener("click", () => copyToClipboard(buildCsvStringForOutput(), showPresetMsg));
    csvExportBtn.addEventListener("click", exportMaskedCsvFile);
    csvExportHtmlBtn.addEventListener("click", exportCsvAuditReport);
  }

  function init() {
    bindEvents();
    chrome.storage.local.get(
      [STORAGE_LANG_KEY, STORAGE_DICT_KEY, STORAGE_PRESETS_KEY, STORAGE_LICENSE_KEY],
      (res) => {
        if (res[STORAGE_LANG_KEY]) currentLang = res[STORAGE_LANG_KEY];
        if (typeof res[STORAGE_DICT_KEY] === "string") dictInput.value = res[STORAGE_DICT_KEY];
        if (Array.isArray(res[STORAGE_PRESETS_KEY])) presets = res[STORAGE_PRESETS_KEY];
        if (res[STORAGE_LICENSE_KEY]) licenseState = res[STORAGE_LICENSE_KEY];
        applyLanguage();
        maybeBackgroundRevalidate();
      }
    );
  }

  init();
})();
