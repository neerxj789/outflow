const MAX_LEADS = 200;
const DEFAULT_OUTFLOW_URL = "https://outfloww.netlify.app";

const state = {
  isRunning: false,
  shouldStop: false,
  isEnriching: false,
  tabId: null,
  pageCount: 1,
  scrapeTabs: [{ id: "tab-1", name: "Tab 1", leads: [] }],
  activeScrapeTabId: "tab-1", // "all" | tab.id
  customLists: [], // { id, name, contacts: [] }
  appSyncedTabs: [], // synced tabs from Outflow webapp
  enrichedKeys: new Set(),
  skippedBlocked: 0,
  scanLinkedPages: true,
  outflowUrl: DEFAULT_OUTFLOW_URL,
  statusText: "Ready to extract leads from the open page.",
  errorText: "",
};

const outreach = {
  status: "idle", // idle | running | paused | stopped | completed | error
  platform: "whatsapp", // whatsapp | email
  subject: "Creative design & video production support for {{name}}",
  message:
    "Hi {{name}}, love your brand work. I'm a creative designer running a small team that helps businesses & agencies behind the scenes with graphic design, video editing, and motion content. Would you be open to collaborating if you ever have overflow client projects?",
  selectedListId: "all",
  contacts: [],
  logs: [], // { id, leadId, text, status: "queued"|"sending"|"sent"|"error", timestamp }
  stats: {
    sent: 0,
    errors: 0,
    total: 0,
  },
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

function makeLeadKey(lead) {
  const name = (lead.name || "").toLowerCase().trim();
  const link = (lead.sourceLink || lead.website || "").toLowerCase().trim();
  const num = (lead.number || "").replace(/\D/g, "");
  const email = (lead.email || "").toLowerCase().trim();
  return `${name}|${num}|${email}|${link}`;
}

function getTargetScrapeTab() {
  if (state.activeScrapeTabId !== "all") {
    const found = state.scrapeTabs.find((t) => t.id === state.activeScrapeTabId);
    if (found) return found;
  }
  if (state.scrapeTabs.length === 0) {
    state.scrapeTabs.push({ id: "tab-1", name: "Tab 1", leads: [] });
  }
  return state.scrapeTabs[0];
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
  return getTargetScrapeTab().leads || [];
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
    // Avoid duplicates if same id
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
  // Direct fallback check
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
    chrome.storage.local.get(
      [
        "outflowUrl",
        "scanLinkedPages",
        "scrapeTabs",
        "activeScrapeTabId",
        "customLists",
        "appSyncedTabs",
        "selectedListId",
        "outreachLogs",
        "outreachPlatform",
        "outreachSubject",
        "outreachMessage",
      ],
      (data) => {
        if (data.outflowUrl) state.outflowUrl = data.outflowUrl;
        if (typeof data.scanLinkedPages === "boolean") {
          state.scanLinkedPages = data.scanLinkedPages;
        }
        if (Array.isArray(data.scrapeTabs) && data.scrapeTabs.length > 0) {
          state.scrapeTabs = data.scrapeTabs;
        }
        if (data.activeScrapeTabId) {
          state.activeScrapeTabId = data.activeScrapeTabId;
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
        if (data.outreachSubject) outreach.subject = data.outreachSubject;
        if (data.outreachMessage) outreach.message = data.outreachMessage;
        resolve();
      }
    );
  });
  return storageLoadedPromise;
}
ensureStorageLoaded();

function saveScrapeStorage() {
  chrome.storage.local.set({
    scrapeTabs: state.scrapeTabs,
    activeScrapeTabId: state.activeScrapeTabId,
    customLists: state.customLists,
    appSyncedTabs: state.appSyncedTabs,
  });
}

// Open Side Panel when clicking toolbar icon
if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
  chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch(() => {});
}

function getScrapePayload() {
  const targetTab = getTargetScrapeTab();
  const visibleLeads = getVisibleScrapeLeads();
  return {
    isRunning: state.isRunning || state.isEnriching,
    pageCount: state.pageCount,
    leads: visibleLeads,
    allLeadsCount: getAllContactsCombined().length,
    scrapeTabs: state.scrapeTabs.map((t) => ({
      id: t.id,
      name: t.name,
      count: (t.leads || []).length,
    })),
    activeScrapeTabId: state.activeScrapeTabId,
    activeTabLeadCount: (targetTab.leads || []).length,
    customLists: state.customLists.map((l) => ({
      id: l.id,
      name: l.name,
      count: (l.contacts || []).length,
    })),
    skippedBlocked: state.skippedBlocked,
    scanLinkedPages: state.scanLinkedPages,
    outflowUrl: state.outflowUrl,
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
  // Keep outreach lists counts updated too
  broadcastOutreachState();
}

function getOutreachPayload() {
  return {
    status: outreach.status,
    platform: outreach.platform,
    subject: outreach.subject,
    message: outreach.message,
    selectedListId: outreach.selectedListId,
    lists: buildAllOutreachLists(),
    contacts: outreach.contacts,
    logs: outreach.logs,
    stats: outreach.stats,
    activeLeadName: outreach.activeLeadName,
    countdownSec: outreach.countdownSec,
    statusText: outreach.statusText,
    errorText: outreach.errorText,
  };
}

function saveOutreachStorage() {
  chrome.storage.local.set({
    selectedListId: outreach.selectedListId,
    outreachLogs: outreach.logs.slice(0, 100),
    outreachPlatform: outreach.platform,
    outreachSubject: outreach.subject,
    outreachMessage: outreach.message,
  });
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

  if (lead.contactPageUrl && (!lead.email || !lead.number)) {
    const sub = await fetchPageHtmlSafe(lead.contactPageUrl);
    if (!sub.blocked && sub.html) {
      const subFound = extractContactFromHtml(sub.html);
      if (!lead.email && subFound.email) lead.email = subFound.email;
      if (!lead.number && subFound.number) lead.number = subFound.number;
      broadcastState();
      return;
    }
  }

  if (!lead.sourceLink || !/^https?:\/\//i.test(lead.sourceLink)) return;

  const mainRes = await fetchPageHtmlSafe(lead.sourceLink);
  if (mainRes.blocked) {
    state.skippedBlocked += 1;
    return;
  }
  if (!mainRes.html) return;

  const found = extractContactFromHtml(mainRes.html);
  let updated = false;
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

async function enrichLinkedPages() {
  if (!state.scanLinkedPages || state.isEnriching || state.shouldStop) return;
  state.isEnriching = true;
  broadcastState();

  const targetTab = getTargetScrapeTab();

  try {
    while (!state.shouldStop) {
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
    if (!state.isRunning && !state.shouldStop) {
      state.statusText = `Finished. Collected ${targetTab.leads.length} leads in ${targetTab.name} across ${state.pageCount} page(s).`;
    }
    broadcastState();
  }
}

async function ensureContentScript(tabId) {
  try {
    await chrome.tabs.sendMessage(tabId, { type: "PING_CONTENT" });
  } catch {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ["content.js"],
    });
  }
}

async function runScrapeStep(idleRounds = 0) {
  if (!state.isRunning || state.shouldStop || !state.tabId) return;

  const targetTab = getTargetScrapeTab();

  if (targetTab.leads.length >= MAX_LEADS) {
    state.isRunning = false;
    state.statusText = `Reached ${MAX_LEADS} lead limit for ${targetTab.name}.`;
    broadcastState();
    enrichLinkedPages();
    return;
  }

  try {
    await ensureContentScript(state.tabId);
    const extractRes = await chrome.tabs.sendMessage(state.tabId, {
      type: "EXTRACT_PAGE",
    });

    const added = mergeLeadsIntoTab(extractRes?.leads || [], targetTab);
    if (added > 0) {
      state.statusText = `Collected ${targetTab.leads.length} / ${MAX_LEADS} leads in ${targetTab.name} (Page ${state.pageCount}).`;
      broadcastState();
      enrichLinkedPages();
    }

    if (targetTab.leads.length >= MAX_LEADS || !state.isRunning || state.shouldStop) {
      state.isRunning = false;
      state.statusText = `Stopped at ${targetTab.leads.length} leads in ${targetTab.name}.`;
      broadcastState();
      return;
    }

    const navRes = await chrome.tabs.sendMessage(state.tabId, {
      type: "SCROLL_OR_NEXT",
    });

    if (!state.isRunning || state.shouldStop) return;

    if (navRes?.action === "scrolled") {
      const extraAdded = mergeLeadsIntoTab(navRes.leads || [], targetTab);
      if (extraAdded > 0) {
        state.statusText = `Collected ${targetTab.leads.length} / ${MAX_LEADS} leads in ${targetTab.name} (Page ${state.pageCount}).`;
        broadcastState();
        enrichLinkedPages();
        setTimeout(() => runScrapeStep(0), 600);
      } else if (idleRounds < 2) {
        setTimeout(() => runScrapeStep(idleRounds + 1), 800);
      } else {
        setTimeout(() => runScrapeStep(idleRounds + 1), 500);
      }
      return;
    }

    if (navRes?.action === "clicked_next") {
      state.pageCount += 1;
      state.statusText = `Loading page ${state.pageCount}...`;
      broadcastState();
      setTimeout(() => runScrapeStep(0), 1600);
      return;
    }

    if (navRes?.action === "navigating") {
      state.pageCount += 1;
      state.statusText = `Switching to page ${state.pageCount}...`;
      broadcastState();
      return;
    }

    state.isRunning = false;
    state.statusText = state.isEnriching
      ? `Scanning linked sites for contacts (${targetTab.leads.length} leads)...`
      : `Finished. Collected ${targetTab.leads.length} leads in ${targetTab.name} across ${state.pageCount} page(s).`;
    broadcastState();
    enrichLinkedPages();
  } catch {
    state.isRunning = false;
    state.errorText =
      "Cannot read this page. Try a standard webpage, search page, or map listing.";
    state.statusText = "Scraping stopped.";
    broadcastState();
  }
}

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (
    state.isRunning &&
    !state.shouldStop &&
    tabId === state.tabId &&
    changeInfo.status === "complete"
  ) {
    setTimeout(() => {
      if (state.isRunning && !state.shouldStop && state.tabId === tabId) {
        runScrapeStep(0);
      }
    }, 1200);
  }
});

async function deliverLeadsToOutflow(leads, targetUrl) {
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

  const allTabs = await chrome.tabs.query({});
  const existingTab =
    allTabs.find((t) => t.url && t.url.startsWith(originPrefix)) ||
    allTabs.find((t) => t.url && t.url.includes("outfloww.netlify.app"));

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
    if (existingTab.windowId) {
      await chrome.windows.update(existingTab.windowId, { focused: true });
    }
    await injectLeads(existingTab.id, leads);
    return;
  }

  const created = await chrome.tabs.create({ url: cleanTarget });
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
   OUTREACH ENGINE (WHATSAPP & EMAIL)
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

async function focusTabAndWindow(tab) {
  if (!tab?.id) return;
  try {
    await chrome.tabs.update(tab.id, { active: true });
    if (tab.windowId) {
      await chrome.windows.update(tab.windowId, { focused: true });
    }
  } catch {
    // ignore focus errors
  }
}

async function findOrCreateWhatsAppTab() {
  // 1. Prefer previously used WhatsApp tab if still open
  if (outreach.waTabId) {
    try {
      const existing = await chrome.tabs.get(outreach.waTabId);
      if (existing?.id && existing.url?.includes("web.whatsapp.com")) {
        await focusTabAndWindow(existing);
        return existing;
      }
    } catch {
      outreach.waTabId = null;
    }
  }

  // 2. Otherwise reuse any open web.whatsapp.com tab (never close or replace other tabs)
  const tabs = await chrome.tabs.query({ url: "https://web.whatsapp.com/*" });
  if (tabs.length > 0 && tabs[0].id) {
    outreach.waTabId = tabs[0].id;
    await focusTabAndWindow(tabs[0]);
    return tabs[0];
  }

  // 3. Otherwise open ONE new foreground WhatsApp Web tab
  const created = await chrome.tabs.create({
    url: "https://web.whatsapp.com",
    active: true,
  });
  outreach.waTabId = created.id || null;
  if (created?.id) {
    if (created.windowId) {
      await chrome.windows.update(created.windowId, { focused: true }).catch(() => {});
    }
    await waitForTabLoadComplete(created.id, 25000);
  }
  return created;
}

async function findOrCreateGmailTab() {
  // 1. Prefer previously used Gmail tab if still open
  if (outreach.gmailTabId) {
    try {
      const existing = await chrome.tabs.get(outreach.gmailTabId);
      if (existing?.id && existing.url?.includes("mail.google.com/mail")) {
        await focusTabAndWindow(existing);
        return existing;
      }
    } catch {
      outreach.gmailTabId = null;
    }
  }

  // 2. Otherwise reuse an already-open standard Gmail inbox/mail tab (avoid draft popup URLs)
  const tabs = await chrome.tabs.query({ url: "https://mail.google.com/mail/*" });
  const inboxTab = tabs.find(
    (t) => t.id && t.url && !t.url.includes("view=cm") && !t.url.includes("tf=cm")
  );
  if (inboxTab?.id) {
    outreach.gmailTabId = inboxTab.id;
    await focusTabAndWindow(inboxTab);
    return inboxTab;
  }

  // 3. Otherwise open ONE new foreground Gmail tab
  const created = await chrome.tabs.create({
    url: "https://mail.google.com/mail/u/0/#inbox",
    active: true,
  });
  outreach.gmailTabId = created.id || null;
  if (created?.id) {
    if (created.windowId) {
      await chrome.windows.update(created.windowId, { focused: true }).catch(() => {});
    }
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
    await chrome.tabs.sendMessage(tabId, { type: "PING_WA" });
  } catch {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ["whatsapp.js"],
    });
  }
}

async function ensureGmailScript(tabId) {
  try {
    await chrome.tabs.sendMessage(tabId, { type: "PING_GMAIL" });
  } catch {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ["gmail.js"],
    });
  }
}

async function waitForWhatsAppReady(waTabId, prepLog) {
  for (let i = 0; i < 60; i++) {
    if (outreach.stopRequested) return false;
    try {
      await ensureWhatsAppScript(waTabId);
      const status = await chrome.tabs.sendMessage(waTabId, {
        type: "CHECK_WA_READY",
      });
      if (status?.ready) return true;
      if (status?.rateLimited) {
        prepLog.status = "error";
        prepLog.text = "WhatsApp rate limit detected — paused";
        broadcastOutreachState();
        return false;
      }
      if (status?.needsLogin) {
        prepLog.text = "waiting for WhatsApp QR login in open tab...";
        outreach.statusText = "Scan QR code in the open WhatsApp tab...";
        broadcastOutreachState();
      }
    } catch {
      // Wait for page script initialization
    }
    await sleep(1000);
  }
  return false;
}

async function waitForGmailReady(gmailTabId, prepLog) {
  for (let i = 0; i < 60; i++) {
    if (outreach.stopRequested) return false;
    try {
      await ensureGmailScript(gmailTabId);
      const status = await chrome.tabs.sendMessage(gmailTabId, {
        type: "CHECK_GMAIL_READY",
      });
      if (status?.ready) return true;
      if (status?.needsLogin) {
        prepLog.text = "waiting for Gmail sign-in in open tab...";
        outreach.statusText = "Please sign in to Gmail in the open tab...";
        broadcastOutreachState();
      }
    } catch {
      // Wait for page script initialization
    }
    await sleep(1000);
  }
  return false;
}

async function openAndVerifyLeadChat(waTabId, normalizedPhone) {
  await ensureWhatsAppScript(waTabId);

  const newUiRes = await chrome.tabs.sendMessage(waTabId, {
    type: "OPEN_WA_CHAT_NEW_UI",
    digits: normalizedPhone,
  });

  if (
    newUiRes?.status === "opened" ||
    newUiRes?.status === "not_on_whatsapp" ||
    newUiRes?.status === "rate_limited"
  ) {
    return newUiRes.status;
  }

  // Fallback only if New Chat UI wasn't reachable — stays in the same visible tab
  await chrome.tabs.update(waTabId, {
    url: `https://web.whatsapp.com/send?phone=${encodeURIComponent(
      normalizedPhone
    )}`,
    active: true,
  });
  await waitForTabLoadComplete(waTabId, 25000);
  await sleep(1500);
  await ensureWhatsAppScript(waTabId);

  const navRes = await chrome.tabs.sendMessage(waTabId, {
    type: "WAIT_WA_NAV_READY",
  });
  return navRes?.status || "timeout";
}

// Outreach Execution Loop: Visible Single-Tab WhatsApp & Gmail (Continues on error!)
async function runUnifiedOutreachLoop(contacts, platform, subject, message) {
  if (outreach.loopActive) return;
  outreach.loopActive = true;
  outreach.stopRequested = false;
  outreach.status = "running";
  outreach.platform = platform;
  outreach.subject = subject;
  outreach.message = message;
  outreach.contacts = contacts;
  outreach.errorText = "";

  let sentCount = 0;
  let errorCount = 0;

  try {
    let activeTab = null;

    // 1. Open or focus ONE visible tab for outreach & wait until fully loaded
    const prepLog = {
      id: crypto.randomUUID(),
      leadId: "",
      target: platform,
      platform,
      status: "sending",
      text:
        platform === "whatsapp"
          ? "opening WhatsApp tab..."
          : "opening email tab...",
      timestamp: new Date().toLocaleTimeString(),
    };
    outreach.logs.unshift(prepLog);
    outreach.statusText = prepLog.text;
    broadcastOutreachState();

    if (platform === "whatsapp") {
      activeTab = await findOrCreateWhatsAppTab();
      if (!activeTab?.id) {
        prepLog.status = "error";
        prepLog.text = "send error: could not open WhatsApp tab";
        outreach.errorText = "Could not open WhatsApp Web tab.";
        broadcastOutreachState();
        return;
      }

      prepLog.text = "waiting for WhatsApp tab to load...";
      outreach.statusText = "Waiting for WhatsApp Web to load...";
      broadcastOutreachState();

      const waReady = await waitForWhatsAppReady(activeTab.id, prepLog);
      if (!waReady) {
        if (!outreach.stopRequested) {
          prepLog.status = "error";
          prepLog.text = "send error: WhatsApp Web did not become ready";
          outreach.errorText = "WhatsApp Web did not finish loading.";
          broadcastOutreachState();
        }
        return;
      }

      prepLog.status = "sent";
      prepLog.text = "WhatsApp tab ready";
      prepLog.timestamp = new Date().toLocaleTimeString();
      broadcastOutreachState();
    } else {
      activeTab = await findOrCreateGmailTab();
      if (!activeTab?.id) {
        prepLog.status = "error";
        prepLog.text = "send error: could not open email tab";
        outreach.errorText = "Could not open Gmail tab.";
        broadcastOutreachState();
        return;
      }

      prepLog.text = "waiting for email tab to finish loading...";
      outreach.statusText = "Waiting for Gmail to finish loading...";
      broadcastOutreachState();

      const gmailReady = await waitForGmailReady(activeTab.id, prepLog);
      if (!gmailReady) {
        if (!outreach.stopRequested) {
          prepLog.status = "error";
          prepLog.text = "send error: Gmail Compose button not ready";
          outreach.errorText = "Gmail did not finish loading.";
          broadcastOutreachState();
        }
        return;
      }

      prepLog.status = "sent";
      prepLog.text = "email tab ready";
      prepLog.timestamp = new Date().toLocaleTimeString();
      broadcastOutreachState();
    }

    // 2. Process each contact inside that single visible tab
    for (let i = 0; i < contacts.length; i++) {
      if (outreach.stopRequested) break;

      const contact = contacts[i];
      const targetIdentifier =
        platform === "whatsapp" ? contact.number : contact.email;
      const displayName = contact.name || targetIdentifier || `Contact ${i + 1}`;

      // Keep working tab visible in foreground (never silently hidden in background)
      await focusTabAndWindow(activeTab);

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
        const normalized = normalizePhoneForWhatsApp(rawPhone, "+91");

        // Missing or invalid phone: log error and DO NOT STOP, proceed to next!
        if (!normalized || normalized.length < 8) {
          logEntry.status = "error";
          logEntry.text = `send error: ${displayName} phone not available`;
          logEntry.timestamp = new Date().toLocaleTimeString();
          errorCount += 1;
          broadcastOutreachState();
          await sleep(800);
          continue;
        }

        try {
          const chatStatus = await openAndVerifyLeadChat(activeTab.id, normalized);

          if (chatStatus === "not_on_whatsapp") {
            logEntry.status = "error";
            logEntry.text = `send error: ${displayName} not on WhatsApp`;
            logEntry.timestamp = new Date().toLocaleTimeString();
            errorCount += 1;
            broadcastOutreachState();
            await sleep(1000);
            continue;
          }

          if (chatStatus !== "opened") {
            logEntry.status = "error";
            logEntry.text = `send error: ${displayName} could not open chat`;
            logEntry.timestamp = new Date().toLocaleTimeString();
            errorCount += 1;
            broadcastOutreachState();
            await sleep(1000);
            continue;
          }

          logEntry.text = `sending to ${contact.number || displayName}...`;
          outreach.statusText = logEntry.text;
          broadcastOutreachState();

          const renderedMsg = renderTemplateMessage(message, contact);
          const sendRes = await chrome.tabs.sendMessage(activeTab.id, {
            type: "SEND_WA_MESSAGE",
            text: renderedMsg,
          });

          if (sendRes?.ok) {
            logEntry.status = "sent";
            logEntry.text = `sent to ${contact.number || displayName}`;
            logEntry.timestamp = new Date().toLocaleTimeString();
            sentCount += 1;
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
            logEntry.text = `send error: ${displayName} send failed`;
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

        await sleep(3200);
      } else {
        // --- EMAIL OUTREACH VIA GMAIL COMPOSE UI IN SAME VISIBLE TAB ---
        const emailAddr = (contact.email || "").trim();

        // Missing or invalid email: log error and DO NOT STOP, proceed to next!
        if (!emailAddr || !emailAddr.includes("@")) {
          logEntry.status = "error";
          logEntry.text = `send error: ${displayName} email not available`;
          logEntry.timestamp = new Date().toLocaleTimeString();
          errorCount += 1;
          broadcastOutreachState();
          await sleep(800);
          continue;
        }

        try {
          const renderedSub = renderTemplateMessage(subject, contact);
          const renderedMsg = renderTemplateMessage(message, contact);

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

        await sleep(2500);
      }
    }
  } finally {
    outreach.loopActive = false;
    outreach.activeLeadName = "";
    outreach.status = outreach.stopRequested ? "stopped" : "completed";
    outreach.statusText = outreach.stopRequested
      ? `Outreach stopped. (${sentCount} sent, ${errorCount} errors)`
      : `Outreach completed. (${sentCount} sent, ${errorCount} errors)`;
    outreach.stats.sent += sentCount;
    outreach.stats.errors += errorCount;
    broadcastOutreachState();
  }
}

/* ===========================
   MESSAGE DISPATCHER
   =========================== */

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || typeof msg !== "object") return;

  // --- SCRAPER & TABS & LISTS MESSAGES ---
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
      if (state.scrapeTabs.length <= 1) {
        sendResponse({ ok: false, error: "Keep at least one scrape tab." });
        return;
      }
      state.scrapeTabs = state.scrapeTabs.filter((t) => t.id !== msg.tabId);
      if (state.activeScrapeTabId === msg.tabId) {
        state.activeScrapeTabId = state.scrapeTabs[0].id;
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
    ensureStorageLoaded().then(() => {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const active = tabs[0];
        if (!active?.id || !active.url || active.url.startsWith("chrome://")) {
          state.errorText = "Open a website or search page before scraping.";
          broadcastState();
          sendResponse({ ok: false });
          return;
        }

        // If viewing "All Contacts", scrape into the first/current scrape tab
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

        state.isRunning = true;
        state.shouldStop = false;
        state.isEnriching = false;
        state.tabId = active.id;
        state.pageCount = 1;
        state.enrichedKeys = new Set();
        state.skippedBlocked = 0;
        state.errorText = "";
        state.statusText = `Scanning page into ${targetTab.name}...`;
        broadcastState();
        runScrapeStep(0);
        sendResponse({ ok: true });
      });
    });
    return true;
  }

  if (msg.type === "STOP_SCRAPE") {
    state.isRunning = false;
    state.shouldStop = true;
    state.isEnriching = false;
    const targetTab = getTargetScrapeTab();
    state.statusText = `Stopped manually (${targetTab.leads.length} leads in ${targetTab.name}).`;
    broadcastState();
    sendResponse({ ok: true });
    return;
  }

  if (msg.type === "CLEAR_LEADS") {
    ensureStorageLoaded().then(() => {
      state.isRunning = false;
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
        const targetTab = getTargetScrapeTab();
        targetTab.leads = [];
        state.statusText = `Cleared leads in ${targetTab.name}.`;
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
        const targetTab = getTargetScrapeTab();
        targetTab.leads = (targetTab.leads || []).filter((l) => l.id !== msg.id);
      }
      broadcastState();
      sendResponse({ ok: true });
    });
    return true;
  }

  if (msg.type === "SET_PREFS") {
    if (typeof msg.scanLinkedPages === "boolean") {
      state.scanLinkedPages = msg.scanLinkedPages;
      chrome.storage.local.set({ scanLinkedPages: msg.scanLinkedPages });
    }
    if (typeof msg.outflowUrl === "string") {
      state.outflowUrl = msg.outflowUrl.trim() || DEFAULT_OUTFLOW_URL;
      chrome.storage.local.set({ outflowUrl: state.outflowUrl });
    }
    broadcastState();
    sendResponse({ ok: true });
    return;
  }

  if (msg.type === "SEND_TO_OUTFLOW") {
    ensureStorageLoaded().then(() => {
      const leadsToSend = getVisibleScrapeLeads();
      deliverLeadsToOutflow(leadsToSend, msg.outflowUrl || state.outflowUrl)
        .then(() => sendResponse({ ok: true, count: leadsToSend.length }))
        .catch((err) =>
          sendResponse({ ok: false, error: err?.message || "Failed to send." })
        );
    });
    return true;
  }

  // --- OUTREACH MESSAGES ---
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
    const platform = msg.platform || outreach.platform || "whatsapp";
    const subject = msg.subject || outreach.subject;
    const message =
      msg.message ||
      msg.campaign?.steps?.[0]?.messageTemplate ||
      outreach.message;
    const targetContacts = Array.isArray(msg.leads) ? msg.leads : [];

    if (targetContacts.length === 0) {
      outreach.errorText = "No eligible contacts selected.";
      broadcastOutreachState();
      sendResponse({ ok: false, error: "No eligible contacts selected." });
      return;
    }

    runUnifiedOutreachLoop(targetContacts, platform, subject, message);
    sendResponse({ ok: true });
    return true;
  }

  if (msg.type === "START_OUTREACH") {
    ensureStorageLoaded().then(() => {
      const platform = msg.platform || outreach.platform;
      const subject = msg.subject || outreach.subject;
      const message = msg.message || outreach.message;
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

      runUnifiedOutreachLoop(targetContacts, platform, subject, message);
      sendResponse({ ok: true });
    });
    return true;
  }

  if (msg.type === "STOP_OUTREACH") {
    outreach.stopRequested = true;
    outreach.status = "stopped";
    outreach.statusText = "Stopping outreach...";
    broadcastOutreachState();
    sendResponse({ ok: true });
    return;
  }

  if (msg.type === "CLEAR_OUTREACH_LOG") {
    outreach.logs = [];
    outreach.status = "idle";
    outreach.statusText = "Ready to send outreach.";
    outreach.errorText = "";
    broadcastOutreachState();
    sendResponse({ ok: true });
    return;
  }
});
