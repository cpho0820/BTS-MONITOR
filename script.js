"use strict";

const STORAGE_KEY = "btsTixcraftMonitorState";
const AVAILABLE_PATTERNS = [
  /立即訂購/,
  /購買/,
  /可購買/,
  /剩餘/,
  /available/i,
  /buy/i,
  /order/i
];
const SOLD_OUT_PATTERNS = [
  /已售完/,
  /售完/,
  /暫無票券/,
  /無法購買/,
  /sold\s*out/i,
  /unavailable/i
];

const els = {
  darkModeToggle: document.querySelector("#darkModeToggle"),
  statusBadge: document.querySelector("#statusBadge"),
  alertBox: document.querySelector("#alertBox"),
  alertText: document.querySelector("#alertText"),
  lastUpdate: document.querySelector("#lastUpdate"),
  lastSuccess: document.querySelector("#lastSuccess"),
  nextCheck: document.querySelector("#nextCheck"),
  eventCount: document.querySelector("#eventCount"),
  startBtn: document.querySelector("#startBtn"),
  stopBtn: document.querySelector("#stopBtn"),
  manualCheckBtn: document.querySelector("#manualCheckBtn"),
  exportBtn: document.querySelector("#exportBtn"),
  clearLogsBtn: document.querySelector("#clearLogsBtn"),
  addEventBtn: document.querySelector("#addEventBtn"),
  intervalInput: document.querySelector("#intervalInput"),
  proxyInput: document.querySelector("#proxyInput"),
  telegramTokenInput: document.querySelector("#telegramTokenInput"),
  telegramChatInput: document.querySelector("#telegramChatInput"),
  discordWebhookInput: document.querySelector("#discordWebhookInput"),
  eventList: document.querySelector("#eventList"),
  eventTemplate: document.querySelector("#eventTemplate"),
  settingsForm: document.querySelector("#settingsForm")
};

const state = {
  isRunning: false,
  timerId: null,
  nextRunAt: null,
  logs: [],
  settings: {
    intervalMinutes: 5,
    proxyUrl: "",
    telegramToken: "",
    telegramChatId: "",
    discordWebhookUrl: "",
    darkMode: false
  },
  events: [
    {
      name: "BTS LIVE in Taiwan",
      url: "",
      keywords: "VIP, 5800, 4800, 搖滾區",
      lastResult: "尚未檢查"
    }
  ]
};

function init() {
  loadState();
  bindEvents();
  renderAll();
  addLog("系統已啟動，請確認拓元網址與票價區域。", "info");
}

function bindEvents() {
  els.startBtn.addEventListener("click", startMonitoring);
  els.stopBtn.addEventListener("click", stopMonitoring);
  els.manualCheckBtn.addEventListener("click", () => runCheck("手動更新"));
  els.exportBtn.addEventListener("click", exportLogs);
  els.clearLogsBtn.addEventListener("click", clearLogs);
  els.addEventBtn.addEventListener("click", addEvent);
  els.darkModeToggle.addEventListener("change", () => {
    state.settings.darkMode = els.darkModeToggle.checked;
    saveState();
    renderTheme();
  });
  els.settingsForm.addEventListener("input", syncSettingsFromForm);
}

function loadState() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return;

  try {
    const saved = JSON.parse(raw);
    Object.assign(state.settings, saved.settings || {});
    state.events = Array.isArray(saved.events) && saved.events.length ? saved.events : state.events;
    state.logs = Array.isArray(saved.logs) ? saved.logs.slice(0, 120) : [];
  } catch (error) {
    console.warn("讀取設定失敗", error);
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({
    settings: state.settings,
    events: state.events,
    logs: state.logs.slice(0, 120)
  }));
}

function syncSettingsFromForm() {
  state.settings.intervalMinutes = Math.max(1, Number.parseInt(els.intervalInput.value, 10) || 5);
  state.settings.proxyUrl = els.proxyInput.value.trim();
  state.settings.telegramToken = els.telegramTokenInput.value.trim();
  state.settings.telegramChatId = els.telegramChatInput.value.trim();
  state.settings.discordWebhookUrl = els.discordWebhookInput.value.trim();
  saveState();

  if (state.isRunning) {
    scheduleNextRun();
  }
}

function startMonitoring() {
  syncSettingsFromForm();
  if (!state.events.some((event) => event.url.trim())) {
    addLog("尚未填入任何拓元售票頁網址。", "error");
    return;
  }

  state.isRunning = true;
  requestNotificationPermission();
  renderStatus();
  addLog(`開始監控，間隔 ${state.settings.intervalMinutes} 分鐘。`, "info");
  runCheck("開始監控");
}

function stopMonitoring() {
  state.isRunning = false;
  clearInterval(state.timerId);
  state.timerId = null;
  state.nextRunAt = null;
  renderStatus();
  addLog("已停止監控。", "info");
}

async function runCheck(source) {
  syncEventsFromDom();
  syncSettingsFromForm();
  const targets = state.events.filter((event) => event.url.trim());

  if (!targets.length) {
    addLog("沒有可檢查的場次，請先填入拓元網址。", "error");
    renderStatus();
    return;
  }

  els.manualCheckBtn.disabled = true;
  const checkedAt = new Date();
  els.lastUpdate.textContent = formatDateTime(checkedAt);
  addLog(`${source}：開始檢查 ${targets.length} 個場次。`, "info");

  const results = await Promise.all(targets.map(checkEvent));
  const available = results.filter((result) => result.available);
  const success = results.some((result) => result.ok);

  if (success) {
    els.lastSuccess.textContent = formatDateTime(new Date());
  }

  if (available.length) {
    const names = available.map((item) => item.event.name || "未命名場次").join("、");
    showAvailabilityAlert(`偵測到 ${names} 可能有票券釋出。`);
  } else {
    hideAvailabilityAlert();
  }

  renderEvents();
  renderStatus();
  saveState();
  els.manualCheckBtn.disabled = false;

  if (state.isRunning) {
    scheduleNextRun();
  }
}

async function checkEvent(event) {
  const fetchUrl = buildFetchUrl(event.url.trim());

  try {
    const response = await fetch(fetchUrl, {
      cache: "no-store",
      headers: { "Accept": "text/html,application/xhtml+xml" }
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const html = await response.text();
    const result = detectAvailability(html, event.keywords);
    event.lastResult = result.available
      ? `可能可購買：${result.reason}`
      : `未偵測到釋票：${result.reason}`;
    event.lastCheckedAt = new Date().toISOString();
    event.lastStatus = result.available ? "available" : "normal";
    addLog(`${event.name || "未命名場次"}：${event.lastResult}`, result.available ? "success" : "info");

    return { ok: true, available: result.available, event };
  } catch (error) {
    event.lastResult = `連線失敗：${error.message}`;
    event.lastCheckedAt = new Date().toISOString();
    event.lastStatus = "error";
    addLog(`${event.name || "未命名場次"}：連線失敗，${error.message}。若是 CORS 錯誤，請設定代理網址。`, "error");
    return { ok: false, available: false, event, error };
  }
}

function buildFetchUrl(targetUrl) {
  const proxy = state.settings.proxyUrl;
  if (!proxy) return targetUrl;
  return proxy.includes("{url}")
    ? proxy.replace("{url}", encodeURIComponent(targetUrl))
    : `${proxy}${encodeURIComponent(targetUrl)}`;
}

function detectAvailability(html, keywordsText) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, "text/html");
  const text = normalizeText(doc.body?.innerText || html);
  const keywords = keywordsText
    .split(",")
    .map((keyword) => keyword.trim())
    .filter(Boolean);

  const keywordHit = keywords.length
    ? keywords.some((keyword) => text.includes(normalizeText(keyword)))
    : true;
  const hasAvailableText = AVAILABLE_PATTERNS.some((pattern) => pattern.test(text));
  const soldOutOnly = SOLD_OUT_PATTERNS.some((pattern) => pattern.test(text)) && !hasAvailableText;

  if (keywordHit && hasAvailableText && !soldOutOnly) {
    return { available: true, reason: "符合票價／區域關鍵字，且頁面出現可購買文字" };
  }

  if (!keywordHit) {
    return { available: false, reason: "尚未符合指定票價／區域關鍵字" };
  }

  if (soldOutOnly) {
    return { available: false, reason: "頁面仍顯示售完或不可購買" };
  }

  return { available: false, reason: "尚未出現可購買關鍵字" };
}

function normalizeText(value) {
  return value.replace(/\s+/g, " ").trim().toLowerCase();
}

function scheduleNextRun() {
  clearInterval(state.timerId);
  const intervalMs = state.settings.intervalMinutes * 60 * 1000;
  state.nextRunAt = new Date(Date.now() + intervalMs);
  state.timerId = setInterval(() => runCheck("自動更新"), intervalMs);
  renderStatus();
}

function showAvailabilityAlert(message) {
  els.alertText.textContent = message;
  els.alertBox.classList.remove("hidden");
  playAlertSound();
  sendBrowserNotification(message);
  sendExternalNotifications(message);
}

function hideAvailabilityAlert() {
  els.alertBox.classList.add("hidden");
}

function playAlertSound() {
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) return;

  const context = new AudioContext();
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = "sine";
  oscillator.frequency.setValueAtTime(880, context.currentTime);
  oscillator.frequency.setValueAtTime(1174, context.currentTime + 0.16);
  gain.gain.setValueAtTime(0.001, context.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.25, context.currentTime + 0.03);
  gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.55);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start();
  oscillator.stop(context.currentTime + 0.58);
}

function requestNotificationPermission() {
  if ("Notification" in window && Notification.permission === "default") {
    Notification.requestPermission();
  }
}

function sendBrowserNotification(message) {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  new Notification("BTS 拓元釋票提醒", {
    body: message,
    tag: "bts-tixcraft-monitor"
  });
}

async function sendExternalNotifications(message) {
  const tasks = [];
  const pageList = state.events
    .filter((event) => event.lastStatus === "available")
    .map((event) => `${event.name}: ${event.url}`)
    .join("\n");
  const text = `${message}\n${pageList}`;

  if (state.settings.telegramToken && state.settings.telegramChatId) {
    tasks.push(fetch(`https://api.telegram.org/bot${state.settings.telegramToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: state.settings.telegramChatId,
        text
      })
    }));
  }

  if (state.settings.discordWebhookUrl) {
    tasks.push(fetch(state.settings.discordWebhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        content: `紫海警報：${text}`
      })
    }));
  }

  const settled = await Promise.allSettled(tasks);
  settled.forEach((result) => {
    if (result.status === "rejected") {
      addLog(`外部通知發送失敗：${result.reason.message}`, "error");
    }
  });
}

function addEvent() {
  syncEventsFromDom();
  state.events.push({
    name: `BTS 場次 ${state.events.length + 1}`,
    url: "",
    keywords: "",
    lastResult: "尚未檢查"
  });
  renderEvents();
  saveState();
}

function removeEvent(index) {
  syncEventsFromDom();
  state.events.splice(index, 1);
  if (!state.events.length) addEvent();
  renderEvents();
  saveState();
}

function syncEventsFromDom() {
  const cards = [...els.eventList.querySelectorAll(".event-card")];
  if (!cards.length) return;

  state.events = cards.map((card, index) => ({
    ...state.events[index],
    name: card.querySelector(".event-name").value.trim(),
    url: card.querySelector(".event-url").value.trim(),
    keywords: card.querySelector(".event-keywords").value.trim()
  }));
  els.eventCount.textContent = `${state.events.length} 場`;
  saveState();
}

function renderAll() {
  renderTheme();
  renderSettings();
  renderEvents();
  renderLogs();
  renderStatus();
}

function renderTheme() {
  document.body.classList.toggle("dark", state.settings.darkMode);
  els.darkModeToggle.checked = state.settings.darkMode;
}

function renderSettings() {
  els.intervalInput.value = state.settings.intervalMinutes;
  els.proxyInput.value = state.settings.proxyUrl;
  els.telegramTokenInput.value = state.settings.telegramToken;
  els.telegramChatInput.value = state.settings.telegramChatId;
  els.discordWebhookInput.value = state.settings.discordWebhookUrl;
}

function renderEvents() {
  els.eventList.innerHTML = "";
  state.events.forEach((event, index) => {
    const node = els.eventTemplate.content.firstElementChild.cloneNode(true);
    node.querySelector(".event-name").value = event.name;
    node.querySelector(".event-url").value = event.url;
    node.querySelector(".event-keywords").value = event.keywords;
    const result = node.querySelector(".event-result");
    result.textContent = event.lastResult || "尚未檢查";
    result.classList.toggle("available", event.lastStatus === "available");
    result.classList.toggle("error", event.lastStatus === "error");
    node.querySelector(".remove-event").addEventListener("click", () => removeEvent(index));
    node.addEventListener("input", syncEventsFromDom);
    els.eventList.appendChild(node);
  });
  els.eventCount.textContent = `${state.events.length} 場`;
}

function renderStatus() {
  els.statusBadge.textContent = state.isRunning ? "監控中" : "已停止";
  els.statusBadge.classList.toggle("stopped", !state.isRunning);
  els.nextCheck.textContent = state.nextRunAt ? formatDateTime(state.nextRunAt) : "尚未排程";
  els.startBtn.disabled = state.isRunning;
  els.stopBtn.disabled = !state.isRunning;
}

function addLog(message, type = "info") {
  state.logs.unshift({
    time: new Date().toISOString(),
    message,
    type
  });
  state.logs = state.logs.slice(0, 200);
  renderLogs();
  saveState();
}

function renderLogs() {
  els.logList.innerHTML = "";
  if (!state.logs.length) {
    const empty = document.createElement("li");
    empty.textContent = "尚無監控紀錄。";
    els.logList.appendChild(empty);
    return;
  }

  state.logs.forEach((log) => {
    const item = document.createElement("li");
    item.textContent = `${formatDateTime(new Date(log.time))}｜${log.message}`;
    item.dataset.type = log.type;
    els.logList.appendChild(item);
  });
}

function clearLogs() {
  state.logs = [];
  renderLogs();
  saveState();
}

function exportLogs() {
  const rows = [
    ["time", "type", "message"],
    ...state.logs.map((log) => [log.time, log.type, log.message])
  ];
  const csv = rows.map((row) => row.map(csvCell).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `bts-tixcraft-monitor-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

function csvCell(value) {
  return `"${String(value).replaceAll("\"", "\"\"")}"`;
}

function formatDateTime(date) {
  return new Intl.DateTimeFormat("zh-TW", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  }).format(date);
}

init();
