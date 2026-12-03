const MAX_LEADS = 200;
const DEFAULT_OUTFLOW_URL = "https://outfloww.netlify.app";

const DEFAULT_SETTINGS = {
  scrapeOrder: "round-robin", // round-robin | sequential
  querySafetyMode: "safe-natural", // safe-natural | deep-operators
  scrapeDelayMinSec: 4,
  scrapeDelayMaxSec: 8,
  cooldownEveryPages: 8,
  cooldownDurationSec: 12,
  maxPagesPerQuery: 3,
  multiPage: true,
  autoDismissPopups: true,
  outreachDelayMinSec: 5,
  outreachDelayMaxSec: 10,
  outreachDailyCap: 80,
  defaultCountryCode: "+91",
  skipAlreadyContacted: true,
};

const state = {
  isRunning: false,
  isPaused: false,
  shouldStop: false,
  batchActive: false,
  isEnriching: false,
  verificationRequired: false,
  verificationTabId: null,
  pinnedWindowId: null,
  tabId: null,
  pageCount: 1,
  scrapeRunToken: 0,
  scrapeTabs: [{ id: "tab-1", name: "Tab 1", leads: [] }],
  activeScrapeTabId: "tab-1", // "all" | tab.id
  customLists: [], // { id, name, contacts: [] }
  appSyncedTabs: [], // synced tabs from Outflow webapp
  enrichedKeys: new Set(),
  skippedBlocked: 0,
  scanLinkedPages: true,
  outflowUrl: DEFAULT_OUTFLOW_URL,
  settings: { ...DEFAULT_SETTINGS },
  statusText: "Ready to extract leads from the open page.",
  errorText: "",
};

const outreach = {
  status: "idle", // idle | running | paused | stopped | completed | error
  isPaused: false,
  platform: "whatsapp", // whatsapp | email
  subject: "",
  message: "",
  selectedListId: "all",
  contacts: [],
  logs: [], // { id, leadId, target, platform, status, text, timestamp }
  stats: {
    sent: 0,
    errors: 0,
    skipped: 0,
    total: 0,
  },
  sentHistory: [], // { channel, contactKey, msgHash, date }
  dailySentDate: "",
  dailySentCount: 0,
  pinnedWindowId: null,
  waTabId: null,
  gmailTabId: null,
  activeLeadName: "",
  countdownSec: 0,
  statusText: "Ready to send outreach.",
  errorText: "",
  loopActive: false,
  stopRequested: false,
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function randomDelayMs(minSec, maxSec) {
  const min = Math.max(1, Number(minSec) || 1);
  const max = Math.max(min, Number(maxSec) || min);
  const sec = min + Math.random() * (max - min);
  return Math.round(sec * 1000);
}

function getTodayStr() {
  return new Date().toISOString().slice(0, 10);
}

function simpleHash(str) {
  let h = 2166136261;
  const s = String(str || "");
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

function normalizeEmailKey(email) {
  return (email || "").trim().toLowerCase();
}

function normalizePhoneTailKey(rawPhone) {
  const digits = (rawPhone || "").replace(/\D/g, "");
  if (digits.length < 7) return "";
  return digits.length > 10 ? digits.slice(-10) : digits;
}

function makeLeadKey(lead) {
  const email = normalizeEmailKey(lead.email);
  const phoneTail = normalizePhoneTailKey(lead.number);
  const name = (lead.name || "").toLowerCase().trim();
  const link = (lead.sourceLink || lead.website || "").toLowerCase().trim();
  if (email && phoneTail) return `ep:${email}|${phoneTail}`;
  if (phoneTail) return `p:${phoneTail}`;
  if (email) return `e:${email}`;
  return `nl:${name}|${link}`;
}

function peekTargetScrapeTab() {
  if (state.activeScrapeTabId !== "all") {
    const found = state.scrapeTabs.find((t) => t.id === state.activeScrapeTabId);
    if (found) return found;
  }
  return state.scrapeTabs[0] || null;
}

function getTargetScrapeTab() {
  const existing = peekTargetScrapeTab();
  if (existing) return existing;
  const created = { id: `tab-${crypto.randomUUID().slice(0, 8)}`, name: "Tab 1", leads: [] };
  state.scrapeTabs.push(created);
  state.activeScrapeTabId = created.id;
  return created;
}

function getAllContactsCombined() {
  const seen = new Set();
  const combined = [];
  const pushUnique = (item) => {
    const key = makeLeadKey(item);
    if (!seen.has(key)) {
      seen.add(key);
      combined.push(item);
    }
  };
  for (const tab of state.scrapeTabs) {
    for (const l of tab.leads || []) pushUnique(l);
  }
  for (const list of state.customLists) {
    for (const c of list.contacts || []) pushUnique(c);
  }
  return combined;
}

function getVisibleScrapeLeads() {
  if (state.activeScrapeTabId === "all") {
    return getAllContactsCombined();
  }
  return peekTargetScrapeTab()?.leads || [];
}

function buildAllOutreachLists() {
  const allContacts = getAllContactsCombined();
  const lists = [
    {
      id: "all",
      name: "All Contacts",
      kind: "default",
      count: allContacts.length,
    },
  ];

  for (const tab of state.scrapeTabs) {
    lists.push({
      id: `tab:${tab.id}`,
      name: `${tab.name} (Tab)`,
      kind: "tab",
      count: (tab.leads || []).length,
    });
  }

  for (const list of state.customLists) {
    lists.push({
      id: `list:${list.id}`,
      name: list.name,
      kind: "custom",
      count: (list.contacts || []).length,
    });
  }

  for (const appTab of state.appSyncedTabs) {
    lists.push({
      id: `app:${appTab.id}`,
      name: `${appTab.name} (App)`,
      kind: "app",
      count: (appTab.businesses || []).length,
    });
  }

  return lists;
}

function resolveContactsForListId(listId) {
  if (!listId || listId === "all" || listId === "scraped") {
    return getAllContactsCombined();
  }
  if (listId.startsWith("tab:")) {
    const tabId = listId.slice(4);
    const tab = state.scrapeTabs.find((t) => t.id === tabId);
    return tab?.leads || [];
  }
  if (listId.startsWith("list:")) {
    const cid = listId.slice(5);
    const custom = state.customLists.find((l) => l.id === cid);
    return custom?.contacts || [];
  }
  if (listId.startsWith("app:")) {
    const aid = listId.slice(4);
    const appTab = state.appSyncedTabs.find((t) => t.id === aid);
    return appTab?.businesses || [];
  }
  const directCustom = state.customLists.find((l) => l.id === listId);
  if (directCustom) return directCustom.contacts || [];
  const directTab = state.scrapeTabs.find((t) => t.id === listId);
  if (directTab) return directTab.leads || [];
  const directApp = state.appSyncedTabs.find((t) => t.id === listId);
  if (directApp) return directApp.businesses || [];
  return [];
}

let storageLoadedPromise = null;
function ensureStorageLoaded() {
  if (storageLoadedPromise) return storageLoadedPromise;
  storageLoadedPromise = new Promise((resolve) => {
    try {
      chrome.storage.local.get(
        [
          "outflowUrl",
          "scanLinkedPages",
          "outflowSettings",
          "scrapeTabs",
          "activeScrapeTabId",
          "customLists",
          "appSyncedTabs",
          "selectedListId",
          "outreachLogs",
          "outreachPlatform",
          "outreachSubject",
          "outreachMessage",
          "outreachSentHistory",
          "outreachDailySentDate",
          "outreachDailySentCount",
        ],
        (raw) => {
          try {
            if (chrome.runtime.lastError || !raw || typeof raw !== "object") {
              storageLoadedPromise = null;
              return;
            }
            const data = raw;
            if (data.outflowUrl) state.outflowUrl = data.outflowUrl;
            if (typeof data.scanLinkedPages === "boolean") {
              state.scanLinkedPages = data.scanLinkedPages;
            }
            if (data.outflowSettings && typeof data.outflowSettings === "object") {
              state.settings = { ...DEFAULT_SETTINGS, ...data.outflowSettings };
            }
            if (Array.isArray(data.scrapeTabs)) {
              state.scrapeTabs = data.scrapeTabs;
            }
            if (data.activeScrapeTabId) {
              state.activeScrapeTabId = data.activeScrapeTabId;
            }
            if (state.scrapeTabs.length === 0) {
              state.activeScrapeTabId = "all";
            }
            if (Array.isArray(data.customLists)) {
              state.customLists = data.customLists;
            }
            if (Array.isArray(data.appSyncedTabs)) {
              state.appSyncedTabs = data.appSyncedTabs;
            }
            if (data.selectedListId) {
              outreach.selectedListId = data.selectedListId;
            }
            if (Array.isArray(data.outreachLogs)) outreach.logs = data.outreachLogs;
            if (data.outreachPlatform) outreach.platform = data.outreachPlatform;
            if (typeof data.outreachSubject === "string") outreach.subject = data.outreachSubject;
            if (typeof data.outreachMessage === "string") outreach.message = data.outreachMessage;
            if (Array.isArray(data.outreachSentHistory)) {
              outreach.sentHistory = data.outreachSentHistory.slice(-3000);
            }
            const today = getTodayStr();
            if (data.outreachDailySentDate === today) {
              outreach.dailySentDate = today;
              outreach.dailySentCount = Number(data.outreachDailySentCount) || 0;
            } else {
              outreach.dailySentDate = today;
              outreach.dailySentCount = 0;
            }
          } finally {
            resolve();
          }
        }
      );
    } catch {
      storageLoadedPromise = null;
      resolve();
    }
  });
  return storageLoadedPromise;
}
ensureStorageLoaded();

function saveScrapeStorage() {
  try {
    chrome.storage.local.set(
      {
        scrapeTabs: state.scrapeTabs,
        activeScrapeTabId: state.activeScrapeTabId,
        customLists: state.customLists,
        appSyncedTabs: state.appSyncedTabs,
        outflowSettings: state.settings,
      },
      () => {
        void chrome.runtime.lastError;
      }
    );
  } catch {
    // ignore storage write failures
  }
}

function saveOutreachStorage() {
  try {
    chrome.storage.local.set(
      {
        selectedListId: outreach.selectedListId,
        outreachLogs: outreach.logs.slice(0, 120),
        outreachPlatform: outreach.platform,
        outreachSubject: outreach.subject,
        outreachMessage: outreach.message,
        outreachSentHistory: outreach.sentHistory.slice(-3000),
        outreachDailySentDate: outreach.dailySentDate,
        outreachDailySentCount: outreach.dailySentCount,
      },
      () => {
        void chrome.runtime.lastError;
      }
    );
  } catch {
    // ignore storage write failures
  }
}

if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
  chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch(() => {});
}

async function resolveCurrentWindowId(preferredWindowId = null) {
  if (preferredWindowId) {
    try {
      const win = await chrome.windows.get(preferredWindowId);
      if (win?.id) return win.id;
    } catch {
      // window no longer exists
    }
  }
  try {
    const activeTabs = await chrome.tabs.query({
      active: true,
      lastFocusedWindow: true,
    });
    if (activeTabs[0]?.windowId) return activeTabs[0].windowId;
  } catch {
    // fallback below
  }
  try {
    const lastWin = await chrome.windows.getLastFocused({
      windowTypes: ["normal"],
    });
    if (lastWin?.id) return lastWin.id;
  } catch {
    // ignore
  }
  return undefined;
}

function buildOverlayPayload() {
  if (
    state.isRunning ||
    state.isEnriching ||
    state.isPaused ||
    state.verificationRequired
  ) {
    const targetTab = peekTargetScrapeTab();
    const tabName = targetTab?.name || "All";
    const tabLen = targetTab?.leads?.length || getAllContactsCombined().length;
    return {
      active: true,
      mode: "scrape",
      paused: state.isPaused,
      verificationRequired: state.verificationRequired,
      title: state.verificationRequired
        ? "Outflow · Verification Needed"
        : state.isPaused
        ? `Outflow · Paused (${tabName})`
        : `Outflow · Scraping (${tabLen}/${MAX_LEADS})`,
      detail: state.statusText,
    };
  }

  if (
    outreach.loopActive ||
    outreach.status === "running" ||
    outreach.status === "paused"
  ) {
    return {
      active: true,
      mode: "outreach",
      paused: outreach.isPaused,
      verificationRequired: false,
      title: outreach.isPaused
        ? "Outflow · Outreach Paused"
        : `Outflow · Sending (${outreach.stats.sent} sent)`,
      detail: outreach.statusText,
    };
  }

  return { active: false };
}

async function broadcastOverlayState() {
  const payload = buildOverlayPayload();
  try {
    const tabs = await chrome.tabs.query({});
    for (const t of tabs) {
      if (!t.id || !t.url || t.url.startsWith("chrome://")) continue;
      chrome.tabs
        .sendMessage(t.id, { type: "OVERLAY_STATE", payload })
        .catch(() => {});
    }
  } catch {
    // ignore
  }
}

function sendVerificationNotification(tabName) {
  if (!chrome.notifications?.create) return;
  try {
    chrome.notifications.create(`outflow-verify-${Date.now()}`, {
      type: "basic",
      iconUrl: "icons/icon128.png",
      title: "Outflow: Human Verification Needed",
      message: `Complete the security check in the active Chrome tab (${tabName}). Outflow will detect resolution and automatically continue.`,
      priority: 2,
    });
  } catch {
    // ignore notification errors
  }
}

function getScrapePayload() {
  const targetTab = peekTargetScrapeTab();
  const visibleLeads = getVisibleScrapeLeads();
  const effectiveActiveTabId =
    state.activeScrapeTabId === "all" ||
    state.scrapeTabs.some((t) => t.id === state.activeScrapeTabId)
      ? state.activeScrapeTabId
      : state.scrapeTabs[0]?.id || "all";

  return {
    isRunning: state.isRunning || state.isEnriching,
    isPaused: state.isPaused,
    verificationRequired: state.verificationRequired,
    pageCount: state.pageCount,
    leads: visibleLeads,
    allLeadsCount: getAllContactsCombined().length,
    scrapeTabs: state.scrapeTabs.map((t) => ({
      id: t.id,
      name: t.name,
      count: (t.leads || []).length,
    })),
    activeScrapeTabId: effectiveActiveTabId,
    activeTabLeadCount:
      effectiveActiveTabId === "all"
        ? getAllContactsCombined().length
        : targetTab?.leads?.length || 0,
    customLists: state.customLists.map((l) => ({
      id: l.id,
      name: l.name,
      count: (l.contacts || []).length,
    })),
    skippedBlocked: state.skippedBlocked,
    scanLinkedPages: state.scanLinkedPages,
    outflowUrl: state.outflowUrl,
    settings: state.settings,
    statusText: state.statusText,
    errorText: state.errorText,
    maxLeads: MAX_LEADS,
  };
}

function broadcastState() {
  saveScrapeStorage();
  chrome.runtime
    .sendMessage({
      type: "SCRAPE_STATE",
      payload: getScrapePayload(),
    })
    .catch(() => {});
  broadcastOutreachState();
  broadcastOverlayState();
}

function getOutreachPayload() {
  return {
    status: outreach.status,
    isPaused: outreach.isPaused,
    platform: outreach.platform,
    subject: outreach.subject,
    message: outreach.message,
    selectedListId: outreach.selectedListId,
    lists: buildAllOutreachLists(),
    contacts: outreach.contacts,
    logs: outreach.logs,
    stats: outreach.stats,
    dailySentCount: outreach.dailySentCount,
    dailyCap: state.settings.outreachDailyCap,
    activeLeadName: outreach.activeLeadName,
    countdownSec: outreach.countdownSec,
    statusText: outreach.statusText,
    errorText: outreach.errorText,
  };
}

function broadcastOutreachState() {
  saveOutreachStorage();
  const payload = getOutreachPayload();
  chrome.runtime
    .sendMessage({
      type: "OUTREACH_STATE",
      payload,
    })
    .catch(() => {});
  syncOutreachLogsToOutflowTabs(payload);
  broadcastOverlayState();
}

async function syncOutreachLogsToOutflowTabs(payload) {
  try {
    const allTabs = await chrome.tabs.query({});
    for (const t of allTabs) {
      if (!t.id || !t.url) continue;
      if (
        t.url.includes("outfloww.netlify.app") ||
        t.url.includes("localhost") ||
        t.url.includes("127.0.0.1") ||
        t.url.includes(".run.app")
      ) {
        chrome.tabs
          .sendMessage(t.id, {
            type: "APP_OUTREACH_LOGS",
            payload,
          })
          .catch(() => {});
      }
    }
  } catch {
    // ignore
  }
}

async function syncOutreachUpdatesToOutflowTabs(updates, notice = "") {
  if (!Array.isArray(updates) || updates.length === 0) return;
  try {
    const allTabs = await chrome.tabs.query({});
    for (const t of allTabs) {
      if (!t.id || !t.url) continue;
      if (
        t.url.includes("outfloww.netlify.app") ||
        t.url.includes("localhost") ||
        t.url.includes("127.0.0.1") ||
        t.url.includes(".run.app")
      ) {
        chrome.tabs
          .sendMessage(t.id, {
            type: "APP_OUTREACH_UPDATES",
            updates,
            notice,
          })
          .catch(() => {});
      }
    }
  } catch {
    // ignore
  }
}

/* ===========================
   PAUSE / VERIFICATION WATCHER
   =========================== */

async function waitWhilePausedOrVerifying(tabId = null, label = "Tab") {
  while (!state.shouldStop) {
    if (state.isPaused) {
      await sleep(350);
      continue;
    }

    if (state.verificationRequired && tabId) {
      try {
        await ensureContentScript(tabId);
        const check = await chrome.tabs.sendMessage(tabId, {
          type: "CHECK_VERIFICATION",
        });
        if (!check?.blocked) {
          state.verificationRequired = false;
          state.verificationTabId = null;
          state.statusText = `Verification resolved on ${label} — resuming scraping...`;
          broadcastState();
          await sleep(1200);
          return true;
        }
      } catch {
        // Tab might be reloading after CAPTCHA submit
      }
      await sleep(1200);
      continue;
    }

    return true;
  }
  return false;
}

async function triggerVerificationWait(tabId, label) {
  state.verificationRequired = true;
  state.verificationTabId = tabId;
  state.statusText = `Verification needed on ${label} — solve check in Chrome tab to auto-resume.`;
  sendVerificationNotification(label);
  try {
    await chrome.tabs.update(tabId, { active: true });
  } catch {
    // ignore
  }
  broadcastState();
  return waitWhilePausedOrVerifying(tabId, label);
}

async function cancellableSleep(ms, allowPausedWait = true, isOutreach = false) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (isOutreach ? outreach.stopRequested : state.shouldStop) return false;
    if (allowPausedWait && (isOutreach ? outreach.isPaused : state.isPaused)) {
      await sleep(300);
      continue;
    }
    await sleep(Math.min(250, Math.max(40, end - Date.now())));
  }
  return !(isOutreach ? outreach.stopRequested : state.shouldStop);
}

/* ===========================
   UNIVERSAL LEAD SCRAPER
   =========================== */

function mergeLeadsIntoTab(incoming, targetTab = getTargetScrapeTab()) {
  let added = 0;
  if (!Array.isArray(targetTab.leads)) targetTab.leads = [];
  const existingKeys = new Set(targetTab.leads.map(makeLeadKey));

  for (const item of incoming || []) {
    if (targetTab.leads.length >= MAX_LEADS) break;
    const key = makeLeadKey(item);
    if (!existingKeys.has(key)) {
      existingKeys.add(key);
      targetTab.leads.push({
        id: crypto.randomUUID(),
        name: (item.name || "").trim(),
        email: (item.email || "").trim(),
        number: (item.number || "").trim(),
        sourceLink: (item.sourceLink || item.website || "").trim(),
        contactPageUrl: item.contactPageUrl || "",
      });
      added += 1;
    }
  }
  return added;
}

function isBotBlockedHtml(html) {
  const lower = html.toLowerCase();
  return (
    lower.includes("cf-browser-verification") ||
    lower.includes("attention required! | cloudflare") ||
    lower.includes("just a moment...") ||
    lower.includes("g-recaptcha") ||
    lower.includes("hcaptcha") ||
    lower.includes("access denied")
  );
}

function decodeCfEmail(hex) {
  try {
    const r = parseInt(hex.substr(0, 2), 16);
    let email = "";
    for (let n = 2; n < hex.length; n += 2) {
      email += String.fromCharCode(parseInt(hex.substr(n, 2), 16) ^ r);
    }
    return email.includes("@") ? email : "";
  } catch {
    return "";
  }
}

function extractJsonLdFromHtml(html) {
  let email = "";
  let number = "";
  const matches = html.matchAll(
    /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  );

  const inspect = (node) => {
    if (!node) return;
    if (Array.isArray(node)) {
      node.forEach(inspect);
      return;
    }
    if (typeof node === "object") {
      if (!email && typeof node.email === "string" && node.email.includes("@")) {
        email = node.email.replace(/^mailto:/i, "").trim();
      }
      if (!number && typeof node.telephone === "string" && node.telephone.trim()) {
        number = node.telephone.trim();
      }
      for (const val of Object.values(node)) {
        if (typeof val === "object") inspect(val);
      }
    }
  };

  for (const m of matches) {
    try {
      inspect(JSON.parse(m[1]));
    } catch {
      // ignore invalid JSON-LD
    }
  }
  return { email, number };
}

function findContactSubpageUrl(html, baseUrl) {
  const hrefMatches = html.matchAll(/<a[^>]+href=["']([^"']+)["'][^>]*>/gi);
  let aboutFallback = "";
  const baseHost = new URL(baseUrl).hostname;

  for (const m of hrefMatches) {
    try {
      const resolved = new URL(m[1], baseUrl);
      if (resolved.hostname !== baseHost) continue;
      if (
        /\/(contact|contact-us|reach-us|get-in-touch)\b/i.test(resolved.pathname)
      ) {
        return resolved.href;
      }
      if (
        !aboutFallback &&
        /\/(about|about-us|support)\b/i.test(resolved.pathname)
      ) {
        aboutFallback = resolved.href;
      }
    } catch {
      // ignore
    }
  }
  return aboutFallback;
}

function extractContactFromHtml(html) {
  const jsonLd = extractJsonLdFromHtml(html);

  let cfEmail = "";
  const cfMatch = html.match(/data-cfemail=["']([a-f0-9]+)["']/i);
  if (cfMatch) {
    cfEmail = decodeCfEmail(cfMatch[1]);
  }

  const stripped = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/&#64;/g, "@")
    .replace(/&#46;/g, ".")
    .replace(/&amp;/g, "&");

  let email = jsonLd.email || cfEmail || "";
  if (!email) {
    const mailtoMatch = stripped.match(
      /mailto:([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/i
    );
    if (mailtoMatch) {
      email = mailtoMatch[1];
    } else {
      const emailMatches =
        stripped.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || [];
      for (const candidate of emailMatches) {
        const lower = candidate.toLowerCase();
        if (
          !lower.endsWith(".png") &&
          !lower.endsWith(".jpg") &&
          !lower.endsWith(".jpeg") &&
          !lower.endsWith(".gif") &&
          !lower.endsWith(".webp") &&
          !lower.endsWith(".svg") &&
          !lower.endsWith(".woff") &&
          !lower.endsWith(".woff2") &&
          !lower.includes("sentry.io") &&
          !lower.includes("example.com") &&
          !lower.includes("domain.com") &&
          !lower.includes("wixpress.com")
        ) {
          email = candidate;
          break;
        }
      }
    }
  }

  let number = jsonLd.number || "";
  if (!number) {
    const telMatch = stripped.match(/tel:([+\d().\-\s]{7,20})/i);
    if (telMatch) {
      const digits = telMatch[1].replace(/\D/g, "");
      if (digits.length >= 8 && digits.length <= 15) {
        number = telMatch[1].trim();
      }
    } else {
      const textOnly = stripped.replace(/<[^>]+>/g, " ");
      const phoneMatch =
        textOnly.match(/(?:(?:\+91|91|0)[-.\s]?)?[6-9]\d{4}[-.\s]?\d{5}\b/) ||
        textOnly.match(
          /\+\d{1,4}[-.\s]?\(?\d{1,5}\)?[-.\s]?\d{2,5}[-.\s]?\d{2,5}\b/
        ) ||
        textOnly.match(/(?:\(?\d{3}\)?[-.\s]?)\d{3}[-.\s]?\d{4}\b/);
      if (phoneMatch) {
        const digits = phoneMatch[0].replace(/\D/g, "");
        if (digits.length >= 8 && digits.length <= 15) {
          number = phoneMatch[0].trim();
        }
      }
    }
  }

  return { email, number };
}

async function fetchPageHtmlSafe(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      redirect: "follow",
    });
    clearTimeout(timer);

    if (!res.ok) {
      if ([403, 429, 503].includes(res.status)) {
        return { blocked: true, html: "" };
      }
      return { blocked: false, html: "" };
    }

    const contentType = res.headers.get("content-type") || "";
    if (!contentType.includes("text/html")) {
      return { blocked: false, html: "" };
    }

    const html = await res.text();
    if (isBotBlockedHtml(html)) {
      return { blocked: true, html: "" };
    }

    return { blocked: false, html };
  } catch {
    clearTimeout(timer);
    return { blocked: true, html: "" };
  }
}

async function enrichSingleLead(lead) {
  if (state.shouldStop) return;

  let updated = false;
  if (lead.contactPageUrl && (!lead.email || !lead.number)) {
    const sub = await fetchPageHtmlSafe(lead.contactPageUrl);
    if (!sub.blocked && sub.html) {
      const subFound = extractContactFromHtml(sub.html);
      if (!lead.email && subFound.email) {
        lead.email = subFound.email;
        updated = true;
      }
      if (!lead.number && subFound.number) {
        lead.number = subFound.number;
        updated = true;
      }
      if (lead.email && lead.number) {
        if (updated) broadcastState();
        return;
      }
    }
  }

  if (!lead.sourceLink || !/^https?:\/\//i.test(lead.sourceLink)) {
    if (updated) broadcastState();
    return;
  }

  const mainRes = await fetchPageHtmlSafe(lead.sourceLink);
  if (mainRes.blocked) {
    state.skippedBlocked += 1;
    if (updated) broadcastState();
    return;
  }
  if (!mainRes.html) {
    if (updated) broadcastState();
    return;
  }

  const found = extractContactFromHtml(mainRes.html);
  if (!lead.email && found.email) {
    lead.email = found.email;
    updated = true;
  }
  if (!lead.number && found.number) {
    lead.number = found.number;
    updated = true;
  }

  if ((!lead.email || !lead.number) && !state.shouldStop) {
    const contactUrl = findContactSubpageUrl(mainRes.html, lead.sourceLink);
    if (contactUrl && contactUrl !== lead.sourceLink) {
      const contactRes = await fetchPageHtmlSafe(contactUrl);
      if (!contactRes.blocked && contactRes.html) {
        const subFound = extractContactFromHtml(contactRes.html);
        if (!lead.email && subFound.email) {
          lead.email = subFound.email;
          updated = true;
        }
        if (!lead.number && subFound.number) {
          lead.number = subFound.number;
          updated = true;
        }
      }
    }
  }

  if (updated) {
    broadcastState();
  }
}

async function enrichLinkedPages(targetTab = getTargetScrapeTab()) {
  if (!state.scanLinkedPages || state.isEnriching || state.shouldStop) return;
  state.isEnriching = true;
  broadcastState();

  try {
    while (!state.shouldStop) {
      await waitWhilePausedOrVerifying(null, targetTab.name);
      if (state.shouldStop) break;

      const pending = (targetTab.leads || []).filter(
        (l) =>
          !state.enrichedKeys.has(l.id) &&
          (!l.email || !l.number) &&
          ((l.sourceLink &&
            /^https?:\/\//i.test(l.sourceLink) &&
            !l.sourceLink.includes("google.com/")) ||
            Boolean(l.contactPageUrl))
      );

      if (pending.length === 0) break;

      const batch = pending.slice(0, 4);
      batch.forEach((l) => state.enrichedKeys.add(l.id));

      if (!state.isRunning) {
        state.statusText = `Scanning linked sites for contacts (${targetTab.leads.length} leads)...`;
        broadcastState();
      }

      await Promise.all(batch.map((lead) => enrichSingleLead(lead)));
    }
  } finally {
    state.isEnriching = false;
    if (!state.isRunning && !state.shouldStop && !state.batchActive) {
      state.statusText = `Finished. Collected ${targetTab.leads.length} leads in ${targetTab.name} across ${state.pageCount} page(s).`;
    }
    broadcastState();
  }
}

async function ensureContentScript(tabId) {
  try {
    const res = await chrome.tabs.sendMessage(tabId, { type: "PING_CONTENT" });
    if (res?.ok) return { ok: true };
  } catch {
    // Inject below
  }
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ["content.js"],
    });
    await sleep(120);
    const ping2 = await chrome.tabs.sendMessage(tabId, { type: "PING_CONTENT" });
    return ping2?.ok
      ? { ok: true }
      : { ok: false, error: "Page scraper did not respond after injection." };
  } catch (err) {
    return {
      ok: false,
      error: err?.message || "Cannot inject scraper into this tab.",
    };
  }
}

function isRestrictedTabUrl(url = "") {
  const lower = url.toLowerCase();
  return (
    !lower ||
    lower.startsWith("chrome://") ||
    lower.startsWith("edge://") ||
    lower.startsWith("about:") ||
    lower.startsWith("devtools://") ||
    lower.startsWith("chrome-extension://") ||
    lower.startsWith("edge-extension://")
  );
}

async function sendMessageWithNavRetry(tabId, message, retries = 2) {
  let lastErr = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const attached = await ensureContentScript(tabId);
    if (!attached.ok) {
      lastErr = new Error(attached.error || "Page scraper not ready.");
      if (attempt < retries) {
        await sleep(650);
        await waitForTabLoadComplete(tabId, 10000);
        continue;
      }
      throw lastErr;
    }
    try {
      return await chrome.tabs.sendMessage(tabId, message);
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        await sleep(650);
        await waitForTabLoadComplete(tabId, 10000);
        continue;
      }
      throw err;
    }
  }
  throw lastErr || new Error("Page communication failed.");
}

async function waitForNextPageTransition(tabId, navRes, prevLeadCount = 0) {
  const prevUrl = navRes?.prevUrl || "";
  const nextHref = navRes?.nextHref || "";
  const isLoadMore = Boolean(navRes?.isLoadMore);

  await cancellableSleep(550, true, false);
  if (state.shouldStop) return false;

  const getTab = () =>
    chrome.tabs.get(tabId).catch(() => null);

  let tab = await getTab();
  if (!tab) return false;

  if (tab.status === "loading") {
    await waitForTabLoadComplete(tabId, 16000);
    await cancellableSleep(1000, true, false);
    return true;
  }

  if (prevUrl && tab.url && tab.url !== prevUrl) {
    await waitForTabLoadComplete(tabId, 12000);
    await cancellableSleep(900, true, false);
    return true;
  }

  // Wait briefly for SPA pushState, delayed navigation, or XHR Load More append
  await cancellableSleep(1100, true, false);
  if (state.shouldStop) return false;

  tab = await getTab();
  if (!tab) return false;

  if (tab.status === "loading") {
    await waitForTabLoadComplete(tabId, 16000);
    await cancellableSleep(1000, true, false);
    return true;
  }

  if (prevUrl && tab.url && tab.url !== prevUrl) {
    await cancellableSleep(900, true, false);
    return true;
  }

  // If still on same URL, check if XHR "More results" / inline pagination added new leads
  if (isLoadMore || !nextHref) {
    try {
      const checkRes = await sendMessageWithNavRetry(
        tabId,
        {
          type: "EXTRACT_PAGE",
          autoDismissPopups: state.settings.autoDismissPopups,
        },
        1
      );
      if ((checkRes?.leads?.length || 0) > prevLeadCount) {
        return true;
      }
    } catch {
      // ignore and fall back below if nextHref exists
    }
  }

  // Click was swallowed on an <a href="..."> pagination link -> navigate directly
  if (nextHref && /^https?:\/\//i.test(nextHref) && nextHref !== prevUrl) {
    try {
      await chrome.tabs.update(tabId, { url: nextHref });
      await cancellableSleep(400, true, false);
      await waitForTabLoadComplete(tabId, 16000);
      await cancellableSleep(1100, true, false);
      return true;
    } catch {
      return false;
    }
  }

  return false;
}

async function runScrapeStep(
  idleRounds = 0,
  runToken = state.scrapeRunToken,
  scrollRounds = 0
) {
  if (
    !state.isRunning ||
    state.shouldStop ||
    !state.tabId ||
    runToken !== state.scrapeRunToken
  ) {
    return;
  }

  const targetTab = getTargetScrapeTab();
  await waitWhilePausedOrVerifying(state.tabId, targetTab.name);
  if (!state.isRunning || state.shouldStop || runToken !== state.scrapeRunToken) {
    return;
  }

  if (targetTab.leads.length >= MAX_LEADS) {
    state.isRunning = false;
    state.statusText = `Reached ${MAX_LEADS} lead limit for ${targetTab.name}.`;
    broadcastState();
    enrichLinkedPages(targetTab);
    return;
  }

  try {
    let extractRes = await sendMessageWithNavRetry(state.tabId, {
      type: "EXTRACT_PAGE",
      autoDismissPopups: state.settings.autoDismissPopups,
    });

    if (runToken !== state.scrapeRunToken) return;

    if (extractRes?.blocked) {
      const ok = await triggerVerificationWait(state.tabId, targetTab.name);
      if (ok && state.isRunning && !state.shouldStop && runToken === state.scrapeRunToken) {
        setTimeout(() => runScrapeStep(idleRounds, runToken, scrollRounds), 400);
      }
      return;
    }

    // Google Maps & dynamic SPAs sometimes mount feed cards right after tab navigation finishes
    if (
      (!extractRes?.leads || extractRes.leads.length === 0) &&
      (extractRes?.isMaps || extractRes?.isSearch) &&
      idleRounds === 0
    ) {
      for (let retry = 0; retry < 3; retry++) {
        await cancellableSleep(1200, true, false);
        if (!state.isRunning || state.shouldStop || runToken !== state.scrapeRunToken) {
          return;
        }
        extractRes = await sendMessageWithNavRetry(state.tabId, {
          type: "EXTRACT_PAGE",
          autoDismissPopups: state.settings.autoDismissPopups,
        });
        if (extractRes?.blocked || (extractRes?.leads && extractRes.leads.length > 0)) {
          break;
        }
      }
      if (extractRes?.blocked) {
        const ok = await triggerVerificationWait(state.tabId, targetTab.name);
        if (ok && state.isRunning && !state.shouldStop && runToken === state.scrapeRunToken) {
          setTimeout(() => runScrapeStep(idleRounds, runToken, scrollRounds), 400);
        }
        return;
      }
    }

    const beforePageLeadCount = extractRes?.leads?.length || 0;
    const added = mergeLeadsIntoTab(extractRes?.leads || [], targetTab);
    if (added > 0) {
      state.statusText = `Collected ${targetTab.leads.length} / ${MAX_LEADS} leads in ${targetTab.name} (Page ${state.pageCount}).`;
      broadcastState();
      enrichLinkedPages(targetTab);
    }

    if (
      targetTab.leads.length >= MAX_LEADS ||
      !state.isRunning ||
      state.shouldStop ||
      runToken !== state.scrapeRunToken
    ) {
      state.isRunning = false;
      state.statusText = `Stopped at ${targetTab.leads.length} leads in ${targetTab.name}.`;
      broadcastState();
      return;
    }

    // Single-page mode: stop right after extracting Page 1
    if (state.settings.multiPage === false) {
      state.isRunning = false;
      state.statusText = state.isEnriching
        ? `Scanning linked sites for contacts (${targetTab.leads.length} leads, 1 page)...`
        : `Finished. Collected ${targetTab.leads.length} leads in ${targetTab.name} (1 page).`;
      broadcastState();
      enrichLinkedPages(targetTab);
      return;
    }

    if (state.pageCount > 1 && beforePageLeadCount === 0 && !extractRes?.isMaps) {
      state.isRunning = false;
      state.statusText = `Finished. Collected ${targetTab.leads.length} leads in ${targetTab.name} across ${Math.max(1, state.pageCount - 1)} page(s).`;
      broadcastState();
      enrichLinkedPages(targetTab);
      return;
    }

    const maxPages = Math.max(2, Number(state.settings.maxPagesPerQuery) || 3);
    if (!extractRes?.isMaps && state.pageCount >= maxPages) {
      state.isRunning = false;
      state.statusText = state.isEnriching
        ? `Scanning linked sites for contacts (${targetTab.leads.length} leads)...`
        : `Finished. Collected ${targetTab.leads.length} leads in ${targetTab.name} across ${state.pageCount} page(s).`;
      broadcastState();
      enrichLinkedPages(targetTab);
      return;
    }
    if (extractRes?.isMaps && scrollRounds >= maxPages * 5) {
      state.isRunning = false;
      state.statusText = state.isEnriching
        ? `Scanning linked sites for contacts (${targetTab.leads.length} leads)...`
        : `Finished. Collected ${targetTab.leads.length} leads in ${targetTab.name}.`;
      broadcastState();
      enrichLinkedPages(targetTab);
      return;
    }

    const navRes = await sendMessageWithNavRetry(state.tabId, {
      type: "SCROLL_OR_NEXT",
      autoDismissPopups: state.settings.autoDismissPopups,
    });

    if (!state.isRunning || state.shouldStop || runToken !== state.scrapeRunToken) {
      return;
    }

    if (navRes?.action === "blocked") {
      const ok = await triggerVerificationWait(state.tabId, targetTab.name);
      if (ok && state.isRunning && !state.shouldStop && runToken === state.scrapeRunToken) {
        setTimeout(() => runScrapeStep(idleRounds, runToken, scrollRounds), 400);
      }
      return;
    }

    if (navRes?.action === "scrolled") {
      const extraAdded = mergeLeadsIntoTab(navRes.leads || [], targetTab);
      if (navRes.isFeed && extraAdded > 0) {
        state.pageCount += 1;
      }
      if (extraAdded > 0) {
        state.statusText = `Collected ${targetTab.leads.length} / ${MAX_LEADS} leads in ${targetTab.name} (Page ${state.pageCount}).`;
        broadcastState();
        enrichLinkedPages(targetTab);
      }

      let nextIdle = idleRounds;
      if (navRes.isFeed) {
        if (navRes.reachedEnd && extraAdded === 0) {
          state.isRunning = false;
          state.statusText = `Finished. Collected ${targetTab.leads.length} leads in ${targetTab.name} across ${state.pageCount} page(s).`;
          broadcastState();
          enrichLinkedPages(targetTab);
          return;
        }
        nextIdle = extraAdded > 0 || navRes.grew ? 0 : idleRounds + 1;
        if (nextIdle >= 3) {
          state.isRunning = false;
          state.statusText = `Finished. Collected ${targetTab.leads.length} leads in ${targetTab.name} across ${state.pageCount} page(s).`;
          broadcastState();
          enrichLinkedPages(targetTab);
          return;
        }
      } else if (navRes.canScrollMore && scrollRounds < 10) {
        // Keep scrolling down to reach pagination / bottom before counting idle rounds
        nextIdle = 0;
      } else {
        nextIdle = extraAdded > 0 ? 0 : idleRounds + 1;
        if (nextIdle >= 2) {
          state.isRunning = false;
          state.statusText = `Finished. Collected ${targetTab.leads.length} leads in ${targetTab.name} across ${state.pageCount} page(s).`;
          broadcastState();
          enrichLinkedPages(targetTab);
          return;
        }
      }

      const stepDelayMs = randomDelayMs(
        state.settings.scrapeDelayMinSec,
        state.settings.scrapeDelayMaxSec
      );
      const stillActive = await cancellableSleep(
        navRes.isFeed ? Math.min(stepDelayMs, 2600) : 900,
        true,
        false
      );
      if (stillActive && state.isRunning && !state.shouldStop && runToken === state.scrapeRunToken) {
        runScrapeStep(nextIdle, runToken, scrollRounds + 1);
      }
      return;
    }

    if (navRes?.action === "navigating" || navRes?.action === "clicked_next") {
      state.pageCount += 1;
      state.statusText = `Switching to page ${state.pageCount}...`;
      broadcastState();

      await waitForNextPageTransition(state.tabId, navRes, beforePageLeadCount);
      if (!state.isRunning || state.shouldStop || runToken !== state.scrapeRunToken) {
        return;
      }

      const stepDelayMs = randomDelayMs(
        state.settings.scrapeDelayMinSec,
        state.settings.scrapeDelayMaxSec
      );
      const stillActive = await cancellableSleep(stepDelayMs, true, false);
      if (stillActive && state.isRunning && !state.shouldStop && runToken === state.scrapeRunToken) {
        runScrapeStep(0, runToken, 0);
      }
      return;
    }

    state.isRunning = false;
    state.statusText = state.isEnriching
      ? `Scanning linked sites for contacts (${targetTab.leads.length} leads)...`
      : `Finished. Collected ${targetTab.leads.length} leads in ${targetTab.name} across ${state.pageCount} page(s).`;
    broadcastState();
    enrichLinkedPages(targetTab);
  } catch (err) {
    if (runToken !== state.scrapeRunToken) return;
    state.isRunning = false;
    state.errorText =
      err?.message ||
      "Cannot read this page. Try a standard webpage, search page, or map listing.";
    state.statusText = "Scraping stopped.";
    broadcastState();
  }
}

async function executeOneBatchStep(jobState) {
  const { targetTab, browserTabId } = jobState;
  if (!browserTabId || state.shouldStop || targetTab.leads.length >= MAX_LEADS) {
    jobState.done = true;
    return;
  }

  try {
    // Automatically switch focus to this keyword tab inside the pinned window
    await chrome.tabs.update(browserTabId, { active: true }).catch(() => {});
    state.activeScrapeTabId = targetTab.id;
    state.tabId = browserTabId;
    state.pageCount = jobState.pageCount;

    await waitWhilePausedOrVerifying(browserTabId, targetTab.name);
    if (state.shouldStop) return;

    let extractRes = await sendMessageWithNavRetry(browserTabId, {
      type: "EXTRACT_PAGE",
      autoDismissPopups: state.settings.autoDismissPopups,
    });

    if (
      !extractRes?.blocked &&
      (!extractRes?.leads || extractRes.leads.length === 0) &&
      (extractRes?.isMaps || extractRes?.isSearch)
    ) {
      for (let retry = 0; retry < 3; retry++) {
        await cancellableSleep(1200, true, false);
        if (state.shouldStop) return;
        extractRes = await sendMessageWithNavRetry(browserTabId, {
          type: "EXTRACT_PAGE",
          autoDismissPopups: state.settings.autoDismissPopups,
        });
        if (extractRes?.blocked || (extractRes?.leads && extractRes.leads.length > 0)) {
          break;
        }
      }
    }

    let pageLeadCount = extractRes?.leads?.length || 0;
    if (extractRes?.blocked) {
      const resumed = await triggerVerificationWait(browserTabId, targetTab.name);
      if (!resumed || state.shouldStop) return;
      const retryRes = await sendMessageWithNavRetry(browserTabId, {
        type: "EXTRACT_PAGE",
        autoDismissPopups: state.settings.autoDismissPopups,
      });
      pageLeadCount = retryRes?.leads?.length || 0;
      mergeLeadsIntoTab(retryRes?.leads || [], targetTab);
    } else {
      mergeLeadsIntoTab(extractRes?.leads || [], targetTab);
    }

    state.statusText = `${targetTab.name} · Page ${jobState.pageCount} (${targetTab.leads.length} leads)`;
    broadcastState();

    if (
      state.shouldStop ||
      targetTab.leads.length >= MAX_LEADS ||
      jobState.pageCount >= jobState.maxSteps
    ) {
      jobState.done = true;
      return;
    }

    // Advance to next page (scrolling down first if needed on tall non-feed pages)
    let navRes = await sendMessageWithNavRetry(browserTabId, {
      type: "SCROLL_OR_NEXT",
      autoDismissPopups: state.settings.autoDismissPopups,
    });

    for (
      let scrollAttempt = 0;
      scrollAttempt < 3 &&
      navRes?.action === "scrolled" &&
      !navRes.isFeed &&
      navRes.canScrollMore &&
      !state.shouldStop;
      scrollAttempt++
    ) {
      mergeLeadsIntoTab(navRes.leads || [], targetTab);
      await cancellableSleep(700, true, false);
      if (state.shouldStop) return;
      navRes = await sendMessageWithNavRetry(browserTabId, {
        type: "SCROLL_OR_NEXT",
        autoDismissPopups: state.settings.autoDismissPopups,
      });
    }

    if (navRes?.action === "blocked") {
      const resumed = await triggerVerificationWait(browserTabId, targetTab.name);
      if (!resumed || state.shouldStop) return;
    } else if (navRes?.action === "scrolled") {
      const extraAdded = mergeLeadsIntoTab(navRes.leads || [], targetTab);
      if (navRes.isFeed && navRes.reachedEnd && extraAdded === 0) {
        jobState.done = true;
      } else if (extraAdded > 0 || (navRes.isFeed && navRes.grew)) {
        jobState.idleRounds = 0;
        if (navRes.isFeed && extraAdded > 0) jobState.pageCount += 1;
      } else {
        jobState.idleRounds += 1;
        if (jobState.idleRounds >= 2) {
          jobState.done = true;
        }
      }
    } else if (
      navRes?.action === "clicked_next" ||
      navRes?.action === "navigating"
    ) {
      jobState.pageCount += 1;
      state.pageCount = jobState.pageCount;
      state.statusText = `${targetTab.name} · Loading page ${jobState.pageCount}...`;
      broadcastState();
      await waitForNextPageTransition(browserTabId, navRes, pageLeadCount);
    } else {
      jobState.done = true;
    }

    jobState.stepsDone += 1;
    broadcastState();
  } catch (err) {
    jobState.idleRounds += 1;
    if (jobState.idleRounds >= 2) jobState.done = true;
    state.statusText = `${targetTab.name}: ${err?.message || "step failed"}`;
    broadcastState();
  }
}

async function runBatchSearchAndScrape(jobs, preferredWindowId = null) {
  const seenUrls = new Set();
  const uniqueJobs = [];
  for (const job of jobs || []) {
    const cleanUrl = (job?.url || "").trim();
    if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) continue;
    if (seenUrls.has(cleanUrl)) continue;
    seenUrls.add(cleanUrl);
    uniqueJobs.push({
      url: cleanUrl,
      tabName: (job.tabName || "Batch Leads").trim().slice(0, 36),
    });
  }

  if (uniqueJobs.length === 0) return;

  const pinnedWindowId = await resolveCurrentWindowId(preferredWindowId);
  state.pinnedWindowId = pinnedWindowId || null;
  state.batchActive = true;
  state.isRunning = true;
  state.isPaused = false;
  state.shouldStop = false;
  state.verificationRequired = false;
  state.verificationTabId = null;
  state.isEnriching = false;
  state.errorText = "";
  state.skippedBlocked = 0;

  const maxPages =
    state.settings.multiPage === false
      ? 1
      : Math.max(2, Number(state.settings.maxPagesPerQuery) || 3);
  const jobStates = [];
  const touchedTabs = new Map();

  for (const job of uniqueJobs) {
    let targetTab = state.scrapeTabs.find(
      (t) =>
        t.name.toLowerCase() === job.tabName.toLowerCase() &&
        (t.leads || []).length < MAX_LEADS
    );
    if (!targetTab) {
      targetTab = {
        id: crypto.randomUUID(),
        name: job.tabName,
        leads: [],
      };
      state.scrapeTabs.push(targetTab);
    }
    touchedTabs.set(targetTab.id, targetTab);
    jobStates.push({
      ...job,
      targetTab,
      browserTabId: null,
      pageCount: 1,
      stepsDone: 0,
      maxSteps: maxPages,
      idleRounds: 0,
      done: false,
    });
  }

  let totalStepsTaken = 0;
  const cooldownEvery = Math.max(2, Number(state.settings.cooldownEveryPages) || 8);
  const cooldownSec = Math.max(3, Number(state.settings.cooldownDurationSec) || 12);

  try {
    if (state.settings.scrapeOrder === "sequential") {
      for (let i = 0; i < jobStates.length; i++) {
        if (state.shouldStop) break;
        const js = jobStates[i];
        state.activeScrapeTabId = js.targetTab.id;
        state.statusText = `[${i + 1}/${jobStates.length}] Opening ${js.targetTab.name}...`;
        broadcastState();

        const created = await chrome.tabs.create({
          url: js.url,
          active: true,
          windowId: pinnedWindowId,
        });
        if (!created?.id) continue;
        js.browserTabId = created.id;

        await waitForTabLoadComplete(created.id, 22000);
        const ready = await cancellableSleep(1300, true, false);
        if (!ready) break;

        while (!js.done && !state.shouldStop) {
          await executeOneBatchStep(js);
          totalStepsTaken += 1;
          if (!js.done && !state.shouldStop) {
            if (totalStepsTaken % cooldownEvery === 0) {
              state.statusText = `Anti-spam cooldown (${cooldownSec}s)...`;
              broadcastState();
              await cancellableSleep(cooldownSec * 1000, true, false);
            } else {
              const delay = randomDelayMs(
                state.settings.scrapeDelayMinSec,
                state.settings.scrapeDelayMaxSec
              );
              await cancellableSleep(delay, true, false);
            }
          }
        }
      }
    } else {
      // DEFAULT: Round-Robin Interleaved across tabs inside the SAME window
      while (!state.shouldStop && jobStates.some((j) => !j.done)) {
        for (let i = 0; i < jobStates.length; i++) {
          if (state.shouldStop) break;
          const js = jobStates[i];
          if (js.done) continue;

          if (!js.browserTabId) {
            state.activeScrapeTabId = js.targetTab.id;
            state.statusText = `[${i + 1}/${jobStates.length}] Opening ${js.targetTab.name}...`;
            broadcastState();

            const created = await chrome.tabs.create({
              url: js.url,
              active: true,
              windowId: pinnedWindowId,
            });
            if (!created?.id) {
              js.done = true;
              continue;
            }
            js.browserTabId = created.id;
            await waitForTabLoadComplete(created.id, 22000);
            const loadedWait = await cancellableSleep(1300, true, false);
            if (!loadedWait) break;
          }

          await executeOneBatchStep(js);
          totalStepsTaken += 1;

          if (state.shouldStop) break;

          // Anti-spam cooldown / randomized human delay before switching to next keyword tab
          if (jobStates.some((j) => !j.done)) {
            if (totalStepsTaken % cooldownEvery === 0) {
              state.statusText = `Anti-spam cooldown (${cooldownSec}s) before next tab...`;
              broadcastState();
              await cancellableSleep(cooldownSec * 1000, true, false);
            } else {
              const delay = randomDelayMs(
                state.settings.scrapeDelayMinSec,
                state.settings.scrapeDelayMaxSec
              );
              await cancellableSleep(delay, true, false);
            }
          }
        }
      }
    }

    // Enrich collected links across touched tabs if enabled
    if (!state.shouldStop && state.scanLinkedPages) {
      for (const t of touchedTabs.values()) {
        if (state.shouldStop) break;
        state.statusText = `Scanning sites in ${t.name}...`;
        broadcastState();
        await enrichLinkedPages(t);
      }
    }
  } finally {
    state.batchActive = false;
    state.isRunning = false;
    state.isPaused = false;
    state.verificationRequired = false;
    state.verificationTabId = null;
    if (!state.shouldStop) {
      const totalCollected = Array.from(touchedTabs.values()).reduce(
        (sum, t) => sum + (t.leads || []).length,
        0
      );
      state.statusText = `Batch complete. ${totalCollected} leads across ${touchedTabs.size} tab(s).`;
    }
    broadcastState();
  }
}

async function deliverLeadsToOutflow(leads, targetUrl, preferredWindowId = null) {
  const cleanTarget = (targetUrl || state.outflowUrl || DEFAULT_OUTFLOW_URL).replace(
    /\/$/,
    ""
  );
  if (!cleanTarget) {
    throw new Error("Please set your Outflow App URL first.");
  }

  let originPrefix = cleanTarget;
  try {
    originPrefix = new URL(cleanTarget).origin;
  } catch {
    throw new Error("Invalid Outflow App URL.");
  }

  const windowId = await resolveCurrentWindowId(preferredWindowId);
  const windowTabs = await chrome.tabs.query(windowId ? { windowId } : {});
  const existingTab =
    windowTabs.find((t) => t.url && t.url.startsWith(originPrefix)) ||
    windowTabs.find((t) => t.url && t.url.includes("outfloww.netlify.app"));

  const injectLeads = (tabId, batch) =>
    chrome.scripting.executeScript({
      target: { tabId },
      func: (items) => {
        window.postMessage(
          { type: "OUTFLOW_EXTENSION_IMPORT", leads: items },
          "*"
        );
        window.dispatchEvent(
          new CustomEvent("outflow:extension-leads", { detail: { leads: items } })
        );
      },
      args: [batch],
    });

  if (existingTab?.id) {
    await chrome.tabs.update(existingTab.id, { active: true });
    await injectLeads(existingTab.id, leads);
    return;
  }

  const created = await chrome.tabs.create({
    url: cleanTarget,
    active: true,
    windowId,
  });
  if (!created?.id) return;

  const onLoaded = (tabId, changeInfo) => {
    if (tabId === created.id && changeInfo.status === "complete") {
      chrome.tabs.onUpdated.removeListener(onLoaded);
      setTimeout(() => {
        injectLeads(created.id, leads).catch(() => {});
      }, 800);
    }
  };
  chrome.tabs.onUpdated.addListener(onLoaded);
}

/* ===========================
   OUTREACH ENGINE (STRICT SAME-WINDOW + NEVER DUPLICATE)
   =========================== */

function normalizePhoneForWhatsApp(rawPhone, defaultCountryCode = "+91") {
  const trimmed = (rawPhone || "").trim();
  if (!trimmed) return "";

  const hasPlus = trimmed.startsWith("+");
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length < 7) return "";

  if (hasPlus) return digits;

  const ccDigits = (defaultCountryCode || "").replace(/\D/g, "");
  if (!ccDigits) return digits;

  if (digits.startsWith("0") && digits.length >= 10) {
    return `${ccDigits}${digits.slice(1)}`;
  }

  if (digits.startsWith(ccDigits) && digits.length >= ccDigits.length + 9) {
    return digits;
  }

  if (digits.length <= 10) {
    return `${ccDigits}${digits}`;
  }

  return digits;
}

function renderTemplateMessage(template, lead) {
  const safeName = (lead.name || "there").trim();
  const safeWebsite = (lead.website || lead.sourceLink || "")
    .replace(/^https?:\/\/(www\.)?/, "")
    .replace(/\/$/, "");
  return (template || "")
    .replace(/\{\{\s*name\s*\}\}/gi, safeName)
    .replace(/\{\{\s*website\s*\}\}/gi, safeWebsite)
    .replace(/\{\{\s*email\s*\}\}/gi, (lead.email || "").trim())
    .replace(/\{\{\s*number\s*\}\}/gi, (lead.number || "").trim());
}

async function focusTabInPinnedWindow(tab, pinnedWindowId) {
  if (!tab?.id) return;
  try {
    await chrome.tabs.update(tab.id, { active: true });
    if (pinnedWindowId && tab.windowId === pinnedWindowId) {
      await chrome.windows.update(pinnedWindowId, { focused: true }).catch(() => {});
    }
  } catch {
    // ignore
  }
}

function scoreMatchedTab(tab, preferredTabId, isPreferredUrlFn) {
  let score = 0;
  if (tab.active) score += 100;
  if (preferredTabId && tab.id === preferredTabId) score += 50;
  if (tab.status === "complete") score += 30;
  if (!tab.discarded) score += 20;
  if (isPreferredUrlFn(tab.url || "")) score += 15;
  return score;
}

async function findOrCreateWhatsAppTab(pinnedWindowId) {
  // Strictly stay in pinnedWindowId and prioritize the active loaded tab
  const tabs = await chrome.tabs.query({
    url: "https://web.whatsapp.com/*",
    ...(pinnedWindowId ? { windowId: pinnedWindowId } : {}),
  });

  const validTabs = tabs.filter((t) => t?.id);
  if (validTabs.length > 0) {
    validTabs.sort(
      (a, b) =>
        scoreMatchedTab(
          b,
          outreach.waTabId,
          (url) => !url.includes("/send?")
        ) -
        scoreMatchedTab(
          a,
          outreach.waTabId,
          (url) => !url.includes("/send?")
        )
    );
    const chosen = validTabs[0];
    outreach.waTabId = chosen.id;
    await focusTabInPinnedWindow(chosen, pinnedWindowId);
    return chosen;
  }

  const created = await chrome.tabs.create({
    url: "https://web.whatsapp.com",
    active: true,
    windowId: pinnedWindowId,
  });
  outreach.waTabId = created.id || null;
  if (created?.id) {
    await waitForTabLoadComplete(created.id, 25000);
  }
  return created;
}

async function findOrCreateGmailTab(pinnedWindowId) {
  const tabs = await chrome.tabs.query({
    url: "https://mail.google.com/*",
    ...(pinnedWindowId ? { windowId: pinnedWindowId } : {}),
  });

  const validTabs = tabs.filter(
    (t) =>
      t?.id &&
      t.url &&
      !t.url.includes("accounts.google.com") &&
      !t.url.includes("view=cm") &&
      !t.url.includes("tf=cm")
  );

  if (validTabs.length > 0) {
    validTabs.sort(
      (a, b) =>
        scoreMatchedTab(
          b,
          outreach.gmailTabId,
          (url) => url.includes("/mail/")
        ) -
        scoreMatchedTab(
          a,
          outreach.gmailTabId,
          (url) => url.includes("/mail/")
        )
    );
    const chosen = validTabs[0];
    outreach.gmailTabId = chosen.id;
    await focusTabInPinnedWindow(chosen, pinnedWindowId);
    return chosen;
  }

  const created = await chrome.tabs.create({
    url: "https://mail.google.com/mail/u/0/#inbox",
    active: true,
    windowId: pinnedWindowId,
  });
  outreach.gmailTabId = created.id || null;
  if (created?.id) {
    await waitForTabLoadComplete(created.id, 25000);
  }
  return created;
}

function waitForTabLoadComplete(tabId, timeoutMs = 25000) {
  return new Promise((resolve) => {
    chrome.tabs.get(tabId, (tabInfo) => {
      if (chrome.runtime.lastError) {
        resolve(false);
        return;
      }
      if (tabInfo?.status === "complete") {
        resolve(true);
        return;
      }

      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          chrome.tabs.onUpdated.removeListener(onUpdated);
          resolve(false);
        }
      }, timeoutMs);

      const onUpdated = (id, info) => {
        if (id === tabId && info.status === "complete") {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            chrome.tabs.onUpdated.removeListener(onUpdated);
            resolve(true);
          }
        }
      };

      chrome.tabs.onUpdated.addListener(onUpdated);
    });
  });
}

async function ensureWhatsAppScript(tabId) {
  try {
    const ping = await chrome.tabs.sendMessage(tabId, { type: "PING_WA" });
    if (ping?.ok) return { ok: true };
  } catch {
    // Inject below
  }
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ["whatsapp.js"],
    });
    await sleep(150);
    const ping2 = await chrome.tabs.sendMessage(tabId, { type: "PING_WA" });
    return ping2?.ok
      ? { ok: true }
      : { ok: false, error: "WhatsApp listener did not respond after injection" };
  } catch (err) {
    return {
      ok: false,
      error: err?.message || "Failed to attach script to WhatsApp tab",
    };
  }
}

async function ensureGmailScript(tabId) {
  try {
    const ping = await chrome.tabs.sendMessage(tabId, { type: "PING_GMAIL" });
    if (ping?.ok) return { ok: true };
  } catch {
    // Inject below
  }
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ["gmail.js"],
    });
    await sleep(150);
    const ping2 = await chrome.tabs.sendMessage(tabId, { type: "PING_GMAIL" });
    return ping2?.ok
      ? { ok: true }
      : { ok: false, error: "Gmail listener did not respond after injection" };
  } catch (err) {
    return {
      ok: false,
      error: err?.message || "Failed to attach script to Gmail tab",
    };
  }
}

async function probeWhatsAppDomDirect(tabId) {
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => {
        const bodyText = (document.body?.innerText || "").toLowerCase();
        const hasQr = Boolean(
          document.querySelector(
            'canvas[aria-label*="Scan" i], [data-testid="qrcode"]'
          )
        );
        const hasLock =
          bodyText.includes("enter passcode") ||
          bodyText.includes("whatsapp is locked") ||
          Boolean(document.querySelector('#app input[type="password"]'));
        const hasWorkspace = Boolean(
          document.querySelector(
            '#pane-side, #side, #main, [data-testid="chat-list"], [data-testid="chatlist-header"], button[aria-label*="New chat" i], div[role="grid"]'
          )
        );
        return {
          url: window.location.href,
          hasQr,
          hasLock,
          hasWorkspace,
          rateLimited:
            bodyText.includes("unusual activity") ||
            bodyText.includes("your account is restricted"),
        };
      },
    });
    return results?.[0]?.result || null;
  } catch (err) {
    return { probeError: err?.message || "DOM probe failed" };
  }
}

async function probeGmailDomDirect(tabId) {
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => {
        const bodyText = (document.body?.innerText || "").toLowerCase();
        const url = window.location.href;
        const needsLogin =
          url.includes("accounts.google.com") ||
          bodyText.includes("sign in to continue to gmail") ||
          Boolean(document.querySelector('input[type="password"]'));
        const hasWorkspace = Boolean(
          document.querySelector(
            '[gh="cm"], .T-I.T-I-KE.L3, div[role="main"], input[aria-label*="Search mail" i], div[role="navigation"]'
          )
        );
        return { url, needsLogin, hasWorkspace };
      },
    });
    return results?.[0]?.result || null;
  } catch (err) {
    return { probeError: err?.message || "DOM probe failed" };
  }
}

async function waitForWhatsAppReady(waTabId, prepLog) {
  let lastReason = "WhatsApp Web did not finish loading.";

  for (let i = 0; i < 60; i++) {
    if (outreach.stopRequested) return { ready: false, reason: "Stopped by user." };
    while (outreach.isPaused && !outreach.stopRequested) {
      await sleep(300);
    }
    if (outreach.stopRequested) return { ready: false, reason: "Stopped by user." };

    const tabInfo = await chrome.tabs.get(waTabId).catch(() => null);
    if (!tabInfo) {
      return { ready: false, reason: "WhatsApp tab was closed." };
    }

    // Wake suspended tab gently by focusing without reloading
    if (tabInfo.discarded) {
      await chrome.tabs.update(waTabId, { active: true }).catch(() => {});
      await sleep(900);
    }

    const attached = await ensureWhatsAppScript(waTabId);
    if (attached.ok) {
      try {
        const status = await chrome.tabs.sendMessage(waTabId, {
          type: "CHECK_WA_READY",
        });
        if (status?.ready) return { ready: true };

        if (status?.rateLimited) {
          return {
            ready: false,
            reason: "WhatsApp rate limit notice detected.",
          };
        }
        if (status?.locked) {
          lastReason = "WhatsApp App Lock passcode screen is active.";
          prepLog.text = "unlock WhatsApp App Lock in open tab...";
          outreach.statusText = "Unlock WhatsApp App Lock in the open tab...";
          broadcastOutreachState();
        } else if (status?.needsLogin) {
          lastReason = "WhatsApp QR login scan required.";
          prepLog.text = "waiting for WhatsApp QR login in open tab...";
          outreach.statusText = "Scan QR code in the open WhatsApp tab...";
          broadcastOutreachState();
        } else {
          lastReason = status?.detail || "Waiting for WhatsApp workspace elements.";
          if (i >= 4) {
            prepLog.text = `waiting for WhatsApp (${lastReason.toLowerCase()})...`;
            outreach.statusText = `WhatsApp: ${lastReason}`;
            broadcastOutreachState();
          }
        }
      } catch (err) {
        lastReason = err?.message || "WhatsApp messaging interrupted.";
      }
    } else {
      const direct = await probeWhatsAppDomDirect(waTabId);
      if (direct?.probeError) {
        lastReason = direct.probeError;
      } else if (direct?.hasQr) {
        lastReason = "WhatsApp QR login scan required.";
        prepLog.text = "waiting for WhatsApp QR login in open tab...";
        outreach.statusText = "Scan QR code in the open WhatsApp tab...";
        broadcastOutreachState();
      } else if (direct?.hasLock) {
        lastReason = "WhatsApp App Lock passcode screen is active.";
        prepLog.text = "unlock WhatsApp App Lock in open tab...";
        broadcastOutreachState();
      } else {
        lastReason = attached.error || "Unable to connect to WhatsApp tab.";
      }
    }

    await sleep(900);
  }

  return { ready: false, reason: lastReason };
}

async function waitForGmailReady(gmailTabId, prepLog) {
  let lastReason = "Gmail did not finish loading.";

  for (let i = 0; i < 45; i++) {
    if (outreach.stopRequested) return { ready: false, reason: "Stopped by user." };
    while (outreach.isPaused && !outreach.stopRequested) {
      await sleep(300);
    }
    if (outreach.stopRequested) return { ready: false, reason: "Stopped by user." };

    const tabInfo = await chrome.tabs.get(gmailTabId).catch(() => null);
    if (!tabInfo) {
      return { ready: false, reason: "Gmail tab was closed." };
    }

    if (tabInfo.discarded) {
      await chrome.tabs.update(gmailTabId, { active: true }).catch(() => {});
      await sleep(900);
    }

    const attached = await ensureGmailScript(gmailTabId);
    if (attached.ok) {
      try {
        const status = await chrome.tabs.sendMessage(gmailTabId, {
          type: "CHECK_GMAIL_READY",
        });
        if (status?.ready) return { ready: true };

        if (status?.needsLogin) {
          lastReason = "Google sign-in required in Gmail tab.";
          prepLog.text = "waiting for Gmail sign-in in open tab...";
          outreach.statusText = "Please sign in to Gmail in the open tab...";
          broadcastOutreachState();
        } else {
          lastReason = status?.detail || "Waiting for Gmail inbox elements.";
          if (i >= 4) {
            prepLog.text = `waiting for Gmail (${lastReason.toLowerCase()})...`;
            outreach.statusText = `Gmail: ${lastReason}`;
            broadcastOutreachState();
          }
        }
      } catch (err) {
        lastReason = err?.message || "Gmail messaging interrupted.";
      }
    } else {
      const direct = await probeGmailDomDirect(gmailTabId);
      if (direct?.probeError) {
        lastReason = direct.probeError;
      } else if (direct?.needsLogin) {
        lastReason = "Google sign-in required in Gmail tab.";
        prepLog.text = "waiting for Gmail sign-in in open tab...";
        outreach.statusText = "Please sign in to Gmail in the open tab...";
        broadcastOutreachState();
      } else {
        lastReason = attached.error || "Unable to connect to Gmail tab.";
      }
    }

    await sleep(900);
  }

  return { ready: false, reason: lastReason };
}

async function openAndVerifyLeadChat(waTabId, normalizedPhone, contactName = "") {
  const attached = await ensureWhatsAppScript(waTabId);
  if (!attached.ok) {
    return { status: "unable_to_open", error: attached.error };
  }

  const sendPromise = chrome.tabs.sendMessage(waTabId, {
    type: "OPEN_WA_CHAT_NEW_UI",
    digits: normalizedPhone,
    name: contactName || "",
  });

  const timeoutPromise = sleep(20000).then(() => ({
    status: "unable_to_open",
    error: "Timed out opening WhatsApp chat in search",
  }));

  const newUiRes = await Promise.race([sendPromise, timeoutPromise]);

  // Never force a full-page tab reload between contacts; return structured in-SPA outcome directly
  return newUiRes || { status: "unable_to_open", error: "No response from WhatsApp tab" };
}

function deduplicateOutreachQueue(contacts, platform) {
  const seenKeys = new Set();
  const deduped = [];
  let dupSkipped = 0;

  for (const contact of contacts || []) {
    const key =
      platform === "whatsapp"
        ? normalizePhoneTailKey(contact.number)
        : normalizeEmailKey(contact.email);

    if (key) {
      if (seenKeys.has(key)) {
        dupSkipped += 1;
        continue;
      }
      seenKeys.add(key);
    }
    deduped.push(contact);
  }
  return { deduped, dupSkipped };
}

function wasAlreadySent(platform, contactKey, msgHash) {
  if (!contactKey) return null;
  for (const rec of outreach.sentHistory) {
    if (rec.channel !== platform || rec.contactKey !== contactKey) continue;
    if (rec.msgHash === msgHash) return "exact_duplicate";
    if (state.settings.skipAlreadyContacted) return "already_contacted";
  }
  return null;
}

function recordSentSuccess(platform, contactKey, msgHash) {
  if (!contactKey) return;
  const today = getTodayStr();
  if (outreach.dailySentDate !== today) {
    outreach.dailySentDate = today;
    outreach.dailySentCount = 0;
  }
  outreach.dailySentCount += 1;
  outreach.sentHistory.push({
    channel: platform,
    contactKey,
    msgHash,
    date: today,
  });
  if (outreach.sentHistory.length > 3000) {
    outreach.sentHistory = outreach.sentHistory.slice(-3000);
  }
}

async function runUnifiedOutreachLoop(
  rawContacts,
  platform,
  subject,
  message,
  preferredWindowId = null
) {
  if (outreach.loopActive) return;

  const pinnedWindowId = await resolveCurrentWindowId(preferredWindowId);
  const { deduped, dupSkipped } = deduplicateOutreachQueue(rawContacts, platform);

  outreach.pinnedWindowId = pinnedWindowId || null;
  outreach.loopActive = true;
  outreach.stopRequested = false;
  outreach.isPaused = false;
  outreach.status = "running";
  outreach.platform = platform;
  outreach.subject = subject;
  outreach.message = message;
  outreach.contacts = deduped;
  outreach.errorText = "";

  const today = getTodayStr();
  if (outreach.dailySentDate !== today) {
    outreach.dailySentDate = today;
    outreach.dailySentCount = 0;
  }

  let sentCount = 0;
  let errorCount = 0;
  let skippedCount = dupSkipped;

  if (dupSkipped > 0) {
    outreach.logs.unshift({
      id: crypto.randomUUID(),
      leadId: "",
      target: "dedupe",
      platform,
      status: "queued",
      text: `removed ${dupSkipped} duplicate contact(s) from queue`,
      timestamp: new Date().toLocaleTimeString(),
    });
  }

  try {
    let activeTab = null;

    const prepLog = {
      id: crypto.randomUUID(),
      leadId: "",
      target: platform,
      platform,
      status: "sending",
      text:
        platform === "whatsapp"
          ? "opening WhatsApp tab in current window..."
          : "opening email tab in current window...",
      timestamp: new Date().toLocaleTimeString(),
    };
    outreach.logs.unshift(prepLog);
    outreach.statusText = prepLog.text;
    broadcastOutreachState();

    if (platform === "whatsapp") {
      activeTab = await findOrCreateWhatsAppTab(pinnedWindowId);
      if (!activeTab?.id) {
        prepLog.status = "error";
        prepLog.text = "send error: could not open WhatsApp tab";
        outreach.errorText = "Could not open WhatsApp Web tab.";
        broadcastOutreachState();
        return;
      }

      prepLog.text = "checking WhatsApp tab readiness...";
      outreach.statusText = "Checking WhatsApp Web readiness...";
      broadcastOutreachState();

      const waReady = await waitForWhatsAppReady(activeTab.id, prepLog);
      if (!waReady?.ready) {
        if (!outreach.stopRequested) {
          prepLog.status = "error";
          prepLog.text = `send error: ${waReady?.reason || "WhatsApp Web did not become ready"}`;
          outreach.errorText = waReady?.reason || "WhatsApp Web did not finish loading.";
          broadcastOutreachState();
        }
        return;
      }

      prepLog.status = "sent";
      prepLog.text = "WhatsApp tab ready";
      prepLog.timestamp = new Date().toLocaleTimeString();
      broadcastOutreachState();
    } else {
      activeTab = await findOrCreateGmailTab(pinnedWindowId);
      if (!activeTab?.id) {
        prepLog.status = "error";
        prepLog.text = "send error: could not open email tab";
        outreach.errorText = "Could not open Gmail tab.";
        broadcastOutreachState();
        return;
      }

      prepLog.text = "checking email tab readiness...";
      outreach.statusText = "Checking Gmail readiness...";
      broadcastOutreachState();

      const gmailReady = await waitForGmailReady(activeTab.id, prepLog);
      if (!gmailReady?.ready) {
        if (!outreach.stopRequested) {
          prepLog.status = "error";
          prepLog.text = `send error: ${gmailReady?.reason || "Gmail inbox not ready"}`;
          outreach.errorText = gmailReady?.reason || "Gmail did not finish loading.";
          broadcastOutreachState();
        }
        return;
      }

      prepLog.status = "sent";
      prepLog.text = "email tab ready";
      prepLog.timestamp = new Date().toLocaleTimeString();
      broadcastOutreachState();
    }

    const dailyCap = Math.max(1, Number(state.settings.outreachDailyCap) || 80);
    const countryCode = state.settings.defaultCountryCode || "+91";

    for (let i = 0; i < deduped.length; i++) {
      while (outreach.isPaused && !outreach.stopRequested) {
        await sleep(300);
      }
      if (outreach.stopRequested) break;

      if (outreach.dailySentCount >= dailyCap) {
        outreach.logs.unshift({
          id: crypto.randomUUID(),
          leadId: "",
          target: "cap",
          platform,
          status: "error",
          text: `stopped: reached daily cap (${dailyCap})`,
          timestamp: new Date().toLocaleTimeString(),
        });
        outreach.statusText = `Daily send cap (${dailyCap}) reached.`;
        broadcastOutreachState();
        break;
      }

      const contact = deduped[i];
      const targetIdentifier =
        platform === "whatsapp" ? contact.number : contact.email;
      const displayName = contact.name || targetIdentifier || `Contact ${i + 1}`;
      const renderedSub = renderTemplateMessage(subject, contact);
      const renderedMsg = renderTemplateMessage(message, contact);
      const msgHash = simpleHash(
        platform === "email" ? `${renderedSub}\n${renderedMsg}` : renderedMsg
      );

      // Strict pre-send duplicate & contacted check
      const contactKey =
        platform === "whatsapp"
          ? normalizePhoneTailKey(contact.number)
          : normalizeEmailKey(contact.email);
      const dupReason = wasAlreadySent(platform, contactKey, msgHash);
      if (dupReason) {
        skippedCount += 1;
        outreach.logs.unshift({
          id: crypto.randomUUID(),
          leadId: contact.id || "",
          target: targetIdentifier || displayName,
          platform,
          status: "queued",
          text:
            dupReason === "exact_duplicate"
              ? `skipped duplicate: already sent this message to ${targetIdentifier || displayName}`
              : `skipped: already contacted ${targetIdentifier || displayName}`,
          timestamp: new Date().toLocaleTimeString(),
        });
        broadcastOutreachState();
        continue;
      }

      await focusTabInPinnedWindow(activeTab, pinnedWindowId);

      const logEntry = {
        id: crypto.randomUUID(),
        leadId: contact.id || "",
        target: targetIdentifier || displayName,
        platform,
        status: "sending",
        text:
          platform === "whatsapp"
            ? `opening chat for ${displayName}...`
            : `drafting email for ${displayName}...`,
        timestamp: new Date().toLocaleTimeString(),
      };

      outreach.logs.unshift(logEntry);
      outreach.activeLeadName = displayName;
      outreach.statusText = logEntry.text;
      broadcastOutreachState();

      if (outreach.stopRequested) break;

      if (platform === "whatsapp") {
        const rawPhone = (contact.number || "").trim();
        const normalized = normalizePhoneForWhatsApp(rawPhone, countryCode);

        if (!normalized || normalized.length < 8) {
          logEntry.status = "error";
          logEntry.text = `send error: ${displayName} phone not available`;
          logEntry.timestamp = new Date().toLocaleTimeString();
          errorCount += 1;
          broadcastOutreachState();
          await cancellableSleep(700, true, true);
          continue;
        }

        try {
          const chatRes = await openAndVerifyLeadChat(
            activeTab.id,
            normalized,
            contact.name || ""
          );
          const chatStatus =
            typeof chatRes === "string" ? chatRes : chatRes?.status;

          if (chatStatus === "not_on_whatsapp") {
            logEntry.status = "error";
            logEntry.text = `send error: ${displayName} not on WhatsApp`;
            logEntry.timestamp = new Date().toLocaleTimeString();
            errorCount += 1;
            broadcastOutreachState();
            await cancellableSleep(900, true, true);
            continue;
          }

          if (chatStatus === "rate_limited") {
            logEntry.status = "error";
            logEntry.text = "paused: WhatsApp rate limit warning detected";
            outreach.statusText = logEntry.text;
            broadcastOutreachState();
            break;
          }

          if (chatStatus !== "opened") {
            logEntry.status = "error";
            logEntry.text = `send error: ${displayName} ${chatRes?.error || "could not open chat via search"}`;
            logEntry.timestamp = new Date().toLocaleTimeString();
            errorCount += 1;
            broadcastOutreachState();
            await cancellableSleep(900, true, true);
            continue;
          }

          logEntry.text = `sending to ${contact.number || displayName}...`;
          outreach.statusText = logEntry.text;
          broadcastOutreachState();

          const sendRes = await chrome.tabs.sendMessage(activeTab.id, {
            type: "SEND_WA_MESSAGE",
            text: renderedMsg,
            digits: normalized,
          });

          if (sendRes?.duplicate) {
            logEntry.status = "queued";
            logEntry.text = `skipped duplicate: same message already in ${contact.number || displayName} chat`;
            logEntry.timestamp = new Date().toLocaleTimeString();
            skippedCount += 1;
            recordSentSuccess("whatsapp", contactKey, msgHash);
            broadcastOutreachState();
            await cancellableSleep(1200, true, true);
            continue;
          }

          if (sendRes?.ok) {
            logEntry.status = "sent";
            logEntry.text = `sent to ${contact.number || displayName}`;
            logEntry.timestamp = new Date().toLocaleTimeString();
            sentCount += 1;
            recordSentSuccess("whatsapp", contactKey, msgHash);
            broadcastOutreachState();
            syncOutreachUpdatesToOutflowTabs([
              {
                leadId: contact.id,
                number: contact.number,
                status: "Contacted",
              },
            ]);
          } else {
            logEntry.status = "error";
            logEntry.text = `send error: ${displayName} ${sendRes?.error || "send failed"}`;
            logEntry.timestamp = new Date().toLocaleTimeString();
            errorCount += 1;
            broadcastOutreachState();
          }
        } catch (err) {
          logEntry.status = "error";
          logEntry.text = `send error: ${displayName} ${err?.message || "connection error"}`;
          logEntry.timestamp = new Date().toLocaleTimeString();
          errorCount += 1;
          broadcastOutreachState();
        }
      } else {
        const emailAddr = (contact.email || "").trim();

        if (!emailAddr || !emailAddr.includes("@")) {
          logEntry.status = "error";
          logEntry.text = `send error: ${displayName} email not available`;
          logEntry.timestamp = new Date().toLocaleTimeString();
          errorCount += 1;
          broadcastOutreachState();
          await cancellableSleep(700, true, true);
          continue;
        }

        try {
          logEntry.text = `drafting email for ${emailAddr}...`;
          outreach.statusText = logEntry.text;
          broadcastOutreachState();

          await ensureGmailScript(activeTab.id);

          logEntry.text = `sending email to ${emailAddr}...`;
          outreach.statusText = logEntry.text;
          broadcastOutreachState();

          const gmailRes = await chrome.tabs.sendMessage(activeTab.id, {
            type: "COMPOSE_AND_SEND_EMAIL",
            to: emailAddr,
            subject: renderedSub,
            body: renderedMsg,
          });

          if (gmailRes?.ok) {
            logEntry.status = "sent";
            logEntry.text = `sent to ${emailAddr}`;
            logEntry.timestamp = new Date().toLocaleTimeString();
            sentCount += 1;
            recordSentSuccess("email", contactKey, msgHash);
            broadcastOutreachState();
            syncOutreachUpdatesToOutflowTabs([
              {
                leadId: contact.id,
                number: contact.number,
                email: contact.email,
                status: "Contacted",
              },
            ]);
          } else {
            logEntry.status = "error";
            logEntry.text = `send error: ${displayName} ${gmailRes?.error || "compose/send failed"}`;
            logEntry.timestamp = new Date().toLocaleTimeString();
            errorCount += 1;
            broadcastOutreachState();
          }
        } catch (err) {
          logEntry.status = "error";
          logEntry.text = `send error: ${displayName} ${err?.message || "Gmail connection error"}`;
          logEntry.timestamp = new Date().toLocaleTimeString();
          errorCount += 1;
          broadcastOutreachState();
        }
      }

      if (i < deduped.length - 1 && !outreach.stopRequested) {
        const delayMs = randomDelayMs(
          state.settings.outreachDelayMinSec,
          state.settings.outreachDelayMaxSec
        );
        await cancellableSleep(delayMs, true, true);
      }
    }
  } finally {
    outreach.loopActive = false;
    outreach.isPaused = false;
    outreach.activeLeadName = "";
    outreach.status = outreach.stopRequested ? "stopped" : "completed";
    outreach.statusText = outreach.stopRequested
      ? `Outreach stopped. (${sentCount} sent, ${skippedCount} skipped, ${errorCount} errors)`
      : `Outreach completed. (${sentCount} sent, ${skippedCount} skipped, ${errorCount} errors)`;
    outreach.stats.sent += sentCount;
    outreach.stats.skipped += skippedCount;
    outreach.stats.errors += errorCount;
    broadcastOutreachState();
  }
}

/* ===========================
   MESSAGE DISPATCHER
   =========================== */

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg !== "object") return;
  const senderWinId = sender?.tab?.windowId || null;

  if (msg.type === "GET_OVERLAY_STATE") {
    ensureStorageLoaded().then(() => sendResponse(buildOverlayPayload()));
    return true;
  }

  if (msg.type === "PAUSE_TASK") {
    const mode = msg.mode || (outreach.loopActive ? "outreach" : "scrape");
    if (mode === "outreach" || outreach.loopActive) {
      outreach.isPaused = true;
      outreach.status = "paused";
      outreach.statusText = "Outreach paused manually.";
      broadcastOutreachState();
    } else {
      state.isPaused = true;
      state.statusText = "Scraping paused manually.";
      broadcastState();
    }
    sendResponse({ ok: true });
    return;
  }

  if (msg.type === "RESUME_TASK") {
    const mode = msg.mode || (outreach.loopActive ? "outreach" : "scrape");
    if (mode === "outreach" || outreach.loopActive) {
      outreach.isPaused = false;
      outreach.status = "running";
      outreach.statusText = "Resuming outreach...";
      broadcastOutreachState();
    } else {
      state.isPaused = false;
      state.statusText = state.verificationRequired
        ? "Checking verification resolution..."
        : "Resuming scraping...";
      broadcastState();
    }
    sendResponse({ ok: true });
    return;
  }

  if (msg.type === "GET_STATE") {
    ensureStorageLoaded().then(() => sendResponse(getScrapePayload()));
    return true;
  }

  if (msg.type === "SELECT_SCRAPE_TAB") {
    ensureStorageLoaded().then(() => {
      if (
        msg.tabId === "all" ||
        state.scrapeTabs.some((t) => t.id === msg.tabId)
      ) {
        state.activeScrapeTabId = msg.tabId;
        broadcastState();
      }
      sendResponse({ ok: true });
    });
    return true;
  }

  if (msg.type === "CREATE_SCRAPE_TAB") {
    ensureStorageLoaded().then(() => {
      const name = (msg.name || "").trim() || `Tab ${state.scrapeTabs.length + 1}`;
      const newTab = {
        id: `tab-${crypto.randomUUID().slice(0, 8)}`,
        name,
        leads: [],
      };
      state.scrapeTabs.push(newTab);
      state.activeScrapeTabId = newTab.id;
      broadcastState();
      sendResponse({ ok: true, tab: newTab });
    });
    return true;
  }

  if (msg.type === "DELETE_SCRAPE_TAB") {
    ensureStorageLoaded().then(() => {
      if (!msg.tabId || msg.tabId === "all") {
        sendResponse({ ok: false, error: "The All tab cannot be deleted." });
        return;
      }
      state.scrapeTabs = state.scrapeTabs.filter((t) => t.id !== msg.tabId);
      if (state.activeScrapeTabId === msg.tabId || state.scrapeTabs.length === 0) {
        state.activeScrapeTabId =
          state.scrapeTabs.length > 0 ? state.scrapeTabs[0].id : "all";
      }
      broadcastState();
      sendResponse({ ok: true });
    });
    return true;
  }

  if (msg.type === "ADD_CONTACTS_MANUAL_OR_CSV") {
    ensureStorageLoaded().then(() => {
      const incoming = Array.isArray(msg.contacts) ? msg.contacts : [];
      if (incoming.length === 0) {
        sendResponse({ ok: false, error: "No valid contacts found." });
        return;
      }

      if (msg.targetListId && msg.targetListId.startsWith("list:")) {
        const cid = msg.targetListId.slice(5);
        const targetList = state.customLists.find((l) => l.id === cid);
        if (targetList) {
          const existing = new Set((targetList.contacts || []).map(makeLeadKey));
          let added = 0;
          for (const item of incoming) {
            const key = makeLeadKey(item);
            if (!existing.has(key)) {
              existing.add(key);
              targetList.contacts.push({
                id: crypto.randomUUID(),
                name: (item.name || "").trim(),
                email: (item.email || "").trim(),
                number: (item.number || "").trim(),
                sourceLink: (item.sourceLink || "").trim(),
              });
              added += 1;
            }
          }
          broadcastState();
          sendResponse({ ok: true, added });
          return;
        }
      }

      let targetTab = getTargetScrapeTab();
      if (msg.targetTabId && msg.targetTabId !== "all") {
        const found = state.scrapeTabs.find((t) => t.id === msg.targetTabId);
        if (found) targetTab = found;
      }
      const added = mergeLeadsIntoTab(incoming, targetTab);
      state.statusText = `Added ${added} contact(s) to ${targetTab.name}.`;
      broadcastState();
      sendResponse({ ok: true, added });
    });
    return true;
  }

  if (msg.type === "ADD_SELECTED_TO_LIST") {
    ensureStorageLoaded().then(() => {
      const leadIds = new Set(Array.isArray(msg.leadIds) ? msg.leadIds : []);
      if (leadIds.size === 0) {
        sendResponse({ ok: false, error: "Select at least one contact." });
        return;
      }

      const allCombined = getAllContactsCombined();
      const selectedLeads = allCombined.filter((l) => leadIds.has(l.id));

      let targetList = null;
      if (msg.newListName && msg.newListName.trim()) {
        targetList = {
          id: crypto.randomUUID(),
          name: msg.newListName.trim(),
          contacts: [],
        };
        state.customLists.push(targetList);
      } else if (msg.listId) {
        const cleanId = msg.listId.startsWith("list:")
          ? msg.listId.slice(5)
          : msg.listId;
        targetList = state.customLists.find((l) => l.id === cleanId);
      }

      if (!targetList) {
        sendResponse({ ok: false, error: "Target list not found." });
        return;
      }

      const existingKeys = new Set(
        (targetList.contacts || []).map(makeLeadKey)
      );
      let added = 0;
      for (const lead of selectedLeads) {
        const key = makeLeadKey(lead);
        if (!existingKeys.has(key)) {
          existingKeys.add(key);
          targetList.contacts.push({ ...lead });
          added += 1;
        }
      }

      outreach.selectedListId = `list:${targetList.id}`;
      state.statusText = `Added ${added} contact(s) to "${targetList.name}".`;
      broadcastState();
      sendResponse({ ok: true, added, list: targetList });
    });
    return true;
  }

  if (msg.type === "START_SCRAPE") {
    ensureStorageLoaded().then(async () => {
      let active = null;
      if (msg.tabId) {
        active = await chrome.tabs.get(msg.tabId).catch(() => null);
      }
      const targetWindowId = await resolveCurrentWindowId(
        msg.windowId || active?.windowId || senderWinId
      );
      if (!active) {
        const queryOpts = targetWindowId
          ? { active: true, windowId: targetWindowId }
          : { active: true, lastFocusedWindow: true };
        const tabs = await chrome.tabs.query(queryOpts);
        active =
          tabs.find((t) => t?.id && !isRestrictedTabUrl(t.url || "")) || tabs[0];
      }

      if (!active?.id || isRestrictedTabUrl(active.url || "")) {
        state.errorText =
          "Open a website, Google Search, or Maps page before scraping.";
        broadcastState();
        sendResponse({ ok: false });
        return;
      }

      if (state.activeScrapeTabId === "all") {
        state.activeScrapeTabId = getTargetScrapeTab().id;
      }
      const targetTab = getTargetScrapeTab();
      if (targetTab.leads.length >= MAX_LEADS) {
        state.errorText = `${targetTab.name} already reached the ${MAX_LEADS} lead limit. Create a new tab to scrape more.`;
        broadcastState();
        sendResponse({ ok: false });
        return;
      }

      if (typeof msg.multiPage === "boolean") {
        state.settings.multiPage = msg.multiPage;
      }
      if (Number.isFinite(Number(msg.maxPagesPerQuery)) && Number(msg.maxPagesPerQuery) >= 1) {
        state.settings.maxPagesPerQuery = Math.min(50, Number(msg.maxPagesPerQuery));
      }

      state.pinnedWindowId =
        active.windowId || targetWindowId || senderWinId || null;
      state.isRunning = true;
      state.isPaused = false;
      state.shouldStop = false;
      state.verificationRequired = false;
      state.verificationTabId = null;
      state.isEnriching = false;
      state.tabId = active.id;
      state.pageCount = 1;
      state.scrapeRunToken += 1;
      const myRunToken = state.scrapeRunToken;
      state.enrichedKeys = new Set();
      state.skippedBlocked = 0;
      state.errorText = "";
      state.statusText = `Scanning page into ${targetTab.name}...`;
      broadcastState();
      runScrapeStep(0, myRunToken, 0);
      sendResponse({ ok: true });
    });
    return true;
  }

  if (msg.type === "STOP_SCRAPE") {
    state.isRunning = false;
    state.isPaused = false;
    state.batchActive = false;
    state.verificationRequired = false;
    state.verificationTabId = null;
    state.shouldStop = true;
    state.isEnriching = false;
    const targetTab = peekTargetScrapeTab();
    state.statusText = targetTab
      ? `Stopped manually (${targetTab.leads.length} leads in ${targetTab.name}).`
      : "Stopped manually.";
    broadcastState();
    sendResponse({ ok: true });
    return;
  }

  if (msg.type === "BATCH_SEARCH_AND_SCRAPE") {
    ensureStorageLoaded().then(() => {
      const jobs = Array.isArray(msg.jobs) ? msg.jobs : [];
      if (jobs.length === 0) {
        sendResponse({ ok: false, error: "No queries selected." });
        return;
      }
      if (typeof msg.multiPage === "boolean") {
        state.settings.multiPage = msg.multiPage;
      }
      if (Number.isFinite(Number(msg.maxPagesPerQuery)) && Number(msg.maxPagesPerQuery) >= 1) {
        state.settings.maxPagesPerQuery = Math.min(50, Number(msg.maxPagesPerQuery));
      }
      runBatchSearchAndScrape(jobs, msg.windowId || senderWinId);
      sendResponse({ ok: true, count: jobs.length });
    });
    return true;
  }

  if (msg.type === "OPEN_SEARCH_AND_SCRAPE") {
    ensureStorageLoaded().then(async () => {
      const targetUrl = (msg.url || "").trim();
      if (!targetUrl || !/^https?:\/\//i.test(targetUrl)) {
        sendResponse({ ok: false, error: "Invalid search URL." });
        return;
      }

      const pinnedWindowId = await resolveCurrentWindowId(senderWinId);
      const created = await chrome.tabs.create({
        url: targetUrl,
        active: true,
        windowId: pinnedWindowId,
      });

      if (msg.autoScrape === false) {
        sendResponse({ ok: true, tabId: created?.id || null });
        return;
      }

      const desiredName = (msg.tabName || "").trim();
      if (desiredName) {
        let matched = state.scrapeTabs.find(
          (t) =>
            t.name.toLowerCase() === desiredName.toLowerCase() &&
            (t.leads || []).length < MAX_LEADS
        );
        if (!matched) {
          matched = {
            id: crypto.randomUUID(),
            name: desiredName.slice(0, 36),
            leads: [],
          };
          state.scrapeTabs.push(matched);
        }
        state.activeScrapeTabId = matched.id;
      } else if (state.activeScrapeTabId === "all") {
        state.activeScrapeTabId = getTargetScrapeTab().id;
      }

      const targetTab = getTargetScrapeTab();
      state.pinnedWindowId = pinnedWindowId || null;
      state.isRunning = false;
      state.isPaused = false;
      state.shouldStop = false;
      state.verificationRequired = false;
      state.isEnriching = false;
      state.errorText = "";
      state.statusText = `Opening search tab for ${targetTab.name}...`;
      broadcastState();
      sendResponse({ ok: true, tabId: created?.id || null });

      if (created?.id) {
        await waitForTabLoadComplete(created.id, 25000);
        await sleep(1400);
        if (state.shouldStop) return;
        state.tabId = created.id;
        state.isRunning = true;
        state.shouldStop = false;
        state.pageCount = 1;
        state.scrapeRunToken += 1;
        const myRunToken = state.scrapeRunToken;
        state.enrichedKeys = new Set();
        state.skippedBlocked = 0;
        state.errorText = "";
        state.statusText = `Scraping search results into ${targetTab.name}...`;
        broadcastState();
        runScrapeStep(0, myRunToken, 0);
      }
    });
    return true;
  }

  if (msg.type === "CLEAR_LEADS") {
    ensureStorageLoaded().then(() => {
      state.isRunning = false;
      state.isPaused = false;
      state.verificationRequired = false;
      state.shouldStop = true;
      state.isEnriching = false;
      state.enrichedKeys = new Set();
      state.skippedBlocked = 0;
      state.pageCount = 1;
      state.errorText = "";

      if (state.activeScrapeTabId === "all") {
        state.scrapeTabs.forEach((t) => {
          t.leads = [];
        });
        state.statusText = "Cleared all scraped contacts.";
      } else {
        const targetTab = peekTargetScrapeTab();
        if (targetTab) {
          targetTab.leads = [];
          state.statusText = `Cleared leads in ${targetTab.name}.`;
        } else {
          state.statusText = "No active scrape tab to clear.";
        }
      }
      broadcastState();
      sendResponse({ ok: true });
    });
    return true;
  }

  if (msg.type === "REMOVE_LEAD") {
    ensureStorageLoaded().then(() => {
      if (state.activeScrapeTabId === "all") {
        for (const tab of state.scrapeTabs) {
          tab.leads = (tab.leads || []).filter((l) => l.id !== msg.id);
        }
        for (const list of state.customLists) {
          list.contacts = (list.contacts || []).filter((c) => c.id !== msg.id);
        }
      } else {
        const targetTab = peekTargetScrapeTab();
        if (targetTab) {
          targetTab.leads = (targetTab.leads || []).filter((l) => l.id !== msg.id);
        }
      }
      broadcastState();
      sendResponse({ ok: true });
    });
    return true;
  }

  if (msg.type === "SET_PREFS") {
    ensureStorageLoaded().then(() => {
      if (typeof msg.scanLinkedPages === "boolean") {
        state.scanLinkedPages = msg.scanLinkedPages;
        chrome.storage.local.set({ scanLinkedPages: msg.scanLinkedPages }, () => {
          void chrome.runtime.lastError;
        });
      }
      if (typeof msg.outflowUrl === "string") {
        state.outflowUrl = msg.outflowUrl.trim() || DEFAULT_OUTFLOW_URL;
        chrome.storage.local.set({ outflowUrl: state.outflowUrl }, () => {
          void chrome.runtime.lastError;
        });
      }
      if (msg.settings && typeof msg.settings === "object") {
        state.settings = { ...state.settings, ...msg.settings };
      }
      broadcastState();
      sendResponse({ ok: true });
    });
    return true;
  }

  if (msg.type === "CLEAR_SENT_HISTORY") {
    ensureStorageLoaded().then(() => {
      outreach.sentHistory = [];
      outreach.dailySentCount = 0;
      outreach.statusText = "Cleared sent contact registry.";
      broadcastOutreachState();
      sendResponse({ ok: true });
    });
    return true;
  }

  if (msg.type === "SEND_TO_OUTFLOW") {
    ensureStorageLoaded().then(() => {
      const leadsToSend =
        Array.isArray(msg.leads) && msg.leads.length > 0
          ? msg.leads
          : getVisibleScrapeLeads();
      deliverLeadsToOutflow(
        leadsToSend,
        msg.outflowUrl || state.outflowUrl,
        senderWinId
      )
        .then(() => sendResponse({ ok: true, count: leadsToSend.length }))
        .catch((err) =>
          sendResponse({ ok: false, error: err?.message || "Failed to send." })
        );
    });
    return true;
  }

  if (msg.type === "GET_OUTREACH_STATE") {
    ensureStorageLoaded().then(() => sendResponse(getOutreachPayload()));
    return true;
  }

  if (msg.type === "SYNC_TABS_FROM_APP") {
    ensureStorageLoaded().then(() => {
      if (Array.isArray(msg.tabs)) {
        state.appSyncedTabs = msg.tabs.map((t) => ({
          id: t.id,
          name: t.name,
          businesses: t.businesses || [],
        }));
        saveScrapeStorage();
        broadcastOutreachState();
      }
      sendResponse({ ok: true });
    });
    return true;
  }

  if (msg.type === "CREATE_NEW_LIST") {
    ensureStorageLoaded().then(() => {
      const name = (msg.name || "").trim();
      if (name) {
        const newList = {
          id: crypto.randomUUID(),
          name,
          contacts: [],
        };
        state.customLists.push(newList);
        outreach.selectedListId = `list:${newList.id}`;
        broadcastState();
        sendResponse({ ok: true, list: newList });
      } else {
        sendResponse({ ok: false, error: "List name is required." });
      }
    });
    return true;
  }

  if (msg.type === "SET_SELECTED_LIST") {
    outreach.selectedListId = msg.listId || "all";
    saveOutreachStorage();
    sendResponse({ ok: true });
    return;
  }

  if (msg.type === "QUEUE_OUTREACH_FROM_APP") {
    ensureStorageLoaded().then(() => {
      const platform = msg.platform || outreach.platform || "whatsapp";
      const subject = msg.subject ?? outreach.subject;
      const message =
        msg.message ??
        msg.campaign?.steps?.[0]?.messageTemplate ??
        outreach.message;
      const targetContacts = Array.isArray(msg.leads) ? msg.leads : [];

      if (targetContacts.length === 0) {
        outreach.errorText = "No eligible contacts selected.";
        broadcastOutreachState();
        sendResponse({ ok: false, error: "No eligible contacts selected." });
        return;
      }

      runUnifiedOutreachLoop(
        targetContacts,
        platform,
        subject,
        message,
        msg.windowId || senderWinId
      );
      sendResponse({ ok: true });
    });
    return true;
  }

  if (msg.type === "START_OUTREACH") {
    ensureStorageLoaded().then(() => {
      const platform = msg.platform || outreach.platform;
      const subject = typeof msg.subject === "string" ? msg.subject : outreach.subject;
      const message = typeof msg.message === "string" ? msg.message : outreach.message;
      const listId = msg.listId || outreach.selectedListId || "all";
      outreach.selectedListId = listId;

      let targetContacts = resolveContactsForListId(listId);

      if (Array.isArray(msg.contacts) && msg.contacts.length > 0) {
        targetContacts = msg.contacts;
      }

      if (targetContacts.length === 0) {
        outreach.errorText = "No contacts in selected list.";
        broadcastOutreachState();
        sendResponse({ ok: false, error: "No contacts in selected list." });
        return;
      }

      runUnifiedOutreachLoop(targetContacts, platform, subject, message, senderWinId);
      sendResponse({ ok: true });
    });
    return true;
  }

  if (msg.type === "STOP_OUTREACH") {
    outreach.stopRequested = true;
    outreach.isPaused = false;
    outreach.status = "stopped";
    outreach.statusText = "Stopping outreach...";
    broadcastOutreachState();
    sendResponse({ ok: true });
    return;
  }

  if (msg.type === "CLEAR_OUTREACH_LOG") {
    outreach.logs = [];
    outreach.status = "idle";
    outreach.isPaused = false;
    outreach.statusText = "Ready to send outreach.";
    outreach.errorText = "";
    broadcastOutreachState();
    sendResponse({ ok: true });
    return;
  }
});
