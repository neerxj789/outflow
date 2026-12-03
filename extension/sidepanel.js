// --- Theme Management (Single Active SVG Icon Only) ---
const themeToggleBtn = document.getElementById("theme-toggle");

const SUN_SVG = `<svg class="svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>`;
const MOON_SVG = `<svg class="svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`;

function applyTheme(theme) {
  const isLight = theme === "light";
  document.body.classList.toggle("light", isLight);
  if (themeToggleBtn) {
    themeToggleBtn.innerHTML = isLight ? MOON_SVG : SUN_SVG;
    themeToggleBtn.title = isLight ? "Switch to Dark Theme" : "Switch to Light Theme";
  }
}

chrome.storage.local.get(["sidebarTheme"], (data) => {
  if (chrome.runtime.lastError || !data) {
    applyTheme("dark");
    return;
  }
  applyTheme(data.sidebarTheme || "dark");
});

themeToggleBtn?.addEventListener("click", () => {
  const isLight = document.body.classList.contains("light");
  const nextTheme = isLight ? "dark" : "light";
  applyTheme(nextTheme);
  chrome.storage.local.set({ sidebarTheme: nextTheme }, () => {
    void chrome.runtime.lastError;
  });
});

// --- Collapsible Settings Drawer ---
const toggleSettingsBtn = document.getElementById("toggle-settings-btn");
const settingsDrawer = document.getElementById("settings-drawer");

toggleSettingsBtn?.addEventListener("click", () => {
  const isOpen = settingsDrawer?.classList.toggle("open");
  toggleSettingsBtn.classList.toggle("active", Boolean(isOpen));
  toggleSettingsBtn.setAttribute("aria-expanded", String(Boolean(isOpen)));
});

// --- Global Click Feedback on Every Button ---
document.addEventListener("click", (e) => {
  const btn = e.target?.closest?.("button");
  if (!btn || btn.disabled) return;
  btn.classList.remove("is-clicked");
  void btn.offsetWidth;
  btn.classList.add("is-clicked");
  setTimeout(() => btn.classList.remove("is-clicked"), 240);
});

function flashButtonLabel(btn, tempLabel, durationMs = 1300) {
  if (!btn) return;
  const labelSpan = btn.querySelector("span") || btn;
  if (!btn.dataset.origLabel) {
    btn.dataset.origLabel = labelSpan.textContent;
  }
  labelSpan.textContent = tempLabel;
  clearTimeout(btn._flashTimer);
  btn._flashTimer = setTimeout(() => {
    labelSpan.textContent = btn.dataset.origLabel;
  }, durationMs);
}

// --- Custom Dropdown Component ---
const activeDropdowns = new Set();

function closeAllDropdowns(exceptWrap = null) {
  for (const wrap of activeDropdowns) {
    if (wrap !== exceptWrap) {
      wrap.classList.remove("open");
    }
  }
}

document.addEventListener("click", (e) => {
  const insideWrap = e.target?.closest?.(".custom-select-wrap");
  if (!insideWrap) closeAllDropdowns();
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeAllDropdowns();
});

function createCustomDropdown(container, { dropUp = false, onChange } = {}) {
  if (!container) return null;
  if (dropUp) container.classList.add("drop-up");
  activeDropdowns.add(container);

  let currentValue = "";
  let currentOptions = [];

  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = "custom-select-trigger";

  const valueSpan = document.createElement("span");
  valueSpan.className = "custom-select-value";
  valueSpan.textContent = "Select...";

  const chevron = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  chevron.setAttribute("viewBox", "0 0 24 24");
  chevron.setAttribute("fill", "none");
  chevron.setAttribute("stroke", "currentColor");
  chevron.setAttribute("stroke-width", "2");
  chevron.classList.add("custom-select-chevron");
  chevron.innerHTML = `<polyline points="6 9 12 15 18 9"/>`;

  trigger.append(valueSpan, chevron);

  const menu = document.createElement("div");
  menu.className = "custom-select-menu";

  container.innerHTML = "";
  container.append(trigger, menu);

  trigger.addEventListener("click", (e) => {
    e.stopPropagation();
    const willOpen = !container.classList.contains("open");
    closeAllDropdowns(container);
    container.classList.toggle("open", willOpen);
  });

  function renderOptions() {
    menu.innerHTML = "";
    const selectedOpt =
      currentOptions.find((o) => o.value === currentValue) || currentOptions[0];
    if (selectedOpt) {
      currentValue = selectedOpt.value;
      valueSpan.textContent = selectedOpt.label;
    } else {
      valueSpan.textContent = "No options";
    }

    for (const opt of currentOptions) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `custom-select-option${
        opt.value === currentValue ? " is-selected" : ""
      }`;

      const lbl = document.createElement("span");
      lbl.textContent = opt.label;
      btn.appendChild(lbl);

      if (opt.badge !== undefined && opt.badge !== "") {
        const badge = document.createElement("span");
        badge.className = "custom-select-badge";
        badge.textContent = String(opt.badge);
        btn.appendChild(badge);
      }

      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        currentValue = opt.value;
        valueSpan.textContent = opt.label;
        container.classList.remove("open");
        renderOptions();
        if (onChange) onChange(currentValue);
      });

      menu.appendChild(btn);
    }
  }

  return {
    setOptions(opts, nextValue) {
      currentOptions = Array.isArray(opts) ? opts : [];
      if (nextValue !== undefined && currentOptions.some((o) => o.value === nextValue)) {
        currentValue = nextValue;
      } else if (!currentOptions.some((o) => o.value === currentValue)) {
        currentValue = currentOptions[0]?.value || "";
      }
      renderOptions();
    },
    setValue(val) {
      if (currentOptions.some((o) => o.value === val)) {
        currentValue = val;
        renderOptions();
      }
    },
    getValue() {
      return currentValue;
    },
  };
}

// --- Tab Navigation (Strictly Two Sections: Scrape & Outreach) ---
const navTabs = Array.from(document.querySelectorAll(".nav-btn"));
const viewScrape = document.getElementById("view-scrape");
const viewOutreach = document.getElementById("view-outreach");
let activeMainSection = "scrape";

const counterEl = document.getElementById("counter");

function updateTopCounter() {
  if (!counterEl) return;
  if (activeMainSection === "outreach") {
    counterEl.textContent = `${lastOutreachListCount} leads`;
    return;
  }
  counterEl.textContent =
    currentScrapeTabId === "all"
      ? `${currentLeads.length} total`
      : `${lastActiveTabCount} / ${lastMaxLeads}`;
}

function switchSideTab(tabName) {
  activeMainSection = tabName;
  closeAllDropdowns();
  navTabs.forEach((btn) => {
    const active = btn.dataset.tab === tabName;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", String(active));
  });
  if (viewScrape) viewScrape.hidden = tabName !== "scrape";
  if (viewOutreach) viewOutreach.hidden = tabName !== "outreach";
  updateTopCounter();
}

navTabs.forEach((btn) => {
  btn.addEventListener("click", () => switchSideTab(btn.dataset.tab));
});

// --- Advanced Settings Elements ---
const outflowUrlInput = document.getElementById("outflow-url");
const scanLinksCheckbox = document.getElementById("scan-links");
const orderRoundRobinBtn = document.getElementById("order-round-robin-btn");
const orderSequentialBtn = document.getElementById("order-sequential-btn");
const querySafeBtn = document.getElementById("query-safe-btn");
const queryDeepBtn = document.getElementById("query-deep-btn");
const scrapeDelayMinInput = document.getElementById("scrape-delay-min");
const scrapeDelayMaxInput = document.getElementById("scrape-delay-max");
const cooldownEveryInput = document.getElementById("cooldown-every");
const cooldownDurationInput = document.getElementById("cooldown-duration");
const maxPagesQueryInput = document.getElementById("max-pages-query");
const autoDismissPopupsCheckbox = document.getElementById("auto-dismiss-popups");
const outreachDelayMinInput = document.getElementById("outreach-delay-min");
const outreachDelayMaxInput = document.getElementById("outreach-delay-max");
const outreachDailyCapInput = document.getElementById("outreach-daily-cap");
const defaultCountryCodeInput = document.getElementById("default-country-code");
const skipAlreadyContactedCheckbox = document.getElementById("skip-already-contacted");
const dailySentBadge = document.getElementById("daily-sent-badge");
const clearSentHistoryBtn = document.getElementById("clear-sent-history-btn");
const multiPageToggle = document.getElementById("multi-page-toggle");
const multiPageLimitWrap = document.getElementById("multi-page-limit-wrap");
const scrapeMaxPagesInline = document.getElementById("scrape-max-pages-inline");
const singlePageHint = document.getElementById("single-page-hint");

let currentSettings = {
  scrapeOrder: "round-robin",
  querySafetyMode: "safe-natural",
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

function sendSettingsPatch(patch) {
  currentSettings = { ...currentSettings, ...patch };
  chrome.runtime.sendMessage({
    type: "SET_PREFS",
    settings: currentSettings,
  });
}

function applySettingsToUi(settings) {
  if (!settings || typeof settings !== "object") return;
  currentSettings = { ...currentSettings, ...settings };

  orderRoundRobinBtn?.classList.toggle("active", currentSettings.scrapeOrder !== "sequential");
  orderSequentialBtn?.classList.toggle("active", currentSettings.scrapeOrder === "sequential");

  const isDeep = currentSettings.querySafetyMode === "deep-operators";
  querySafeBtn?.classList.toggle("active", !isDeep);
  queryDeepBtn?.classList.toggle("active", isDeep);

  if (finderExcludeGroup) {
    finderExcludeGroup.hidden = !isDeep || currentFinderPreset === "maps-local";
  }

  const syncInput = (el, val) => {
    if (el && document.activeElement !== el && val !== undefined) {
      el.value = String(val);
    }
  };
  syncInput(scrapeDelayMinInput, currentSettings.scrapeDelayMinSec);
  syncInput(scrapeDelayMaxInput, currentSettings.scrapeDelayMaxSec);
  syncInput(cooldownEveryInput, currentSettings.cooldownEveryPages);
  syncInput(cooldownDurationInput, currentSettings.cooldownDurationSec);
  syncInput(maxPagesQueryInput, currentSettings.maxPagesPerQuery);
  syncInput(scrapeMaxPagesInline, Math.max(2, Number(currentSettings.maxPagesPerQuery) || 3));
  syncInput(outreachDelayMinInput, currentSettings.outreachDelayMinSec);
  syncInput(outreachDelayMaxInput, currentSettings.outreachDelayMaxSec);
  syncInput(outreachDailyCapInput, currentSettings.outreachDailyCap);
  syncInput(defaultCountryCodeInput, currentSettings.defaultCountryCode);

  const isMulti = currentSettings.multiPage !== false;
  if (multiPageToggle) {
    multiPageToggle.checked = isMulti;
  }
  if (multiPageLimitWrap) {
    multiPageLimitWrap.hidden = !isMulti;
  }
  if (singlePageHint) {
    singlePageHint.hidden = isMulti;
  }

  if (autoDismissPopupsCheckbox) {
    autoDismissPopupsCheckbox.checked = Boolean(currentSettings.autoDismissPopups);
  }
  if (skipAlreadyContactedCheckbox) {
    skipAlreadyContactedCheckbox.checked = Boolean(currentSettings.skipAlreadyContacted);
  }
}

orderRoundRobinBtn?.addEventListener("click", () => {
  sendSettingsPatch({ scrapeOrder: "round-robin" });
  applySettingsToUi(currentSettings);
});

orderSequentialBtn?.addEventListener("click", () => {
  sendSettingsPatch({ scrapeOrder: "sequential" });
  applySettingsToUi(currentSettings);
});

querySafeBtn?.addEventListener("click", () => {
  sendSettingsPatch({ querySafetyMode: "safe-natural" });
  applySettingsToUi(currentSettings);
  renderFinderQueue();
});

queryDeepBtn?.addEventListener("click", () => {
  sendSettingsPatch({ querySafetyMode: "deep-operators" });
  applySettingsToUi(currentSettings);
  renderFinderQueue();
});

[
  [scrapeDelayMinInput, "scrapeDelayMinSec", 1],
  [scrapeDelayMaxInput, "scrapeDelayMaxSec", 1],
  [cooldownEveryInput, "cooldownEveryPages", 2],
  [cooldownDurationInput, "cooldownDurationSec", 3],
  [maxPagesQueryInput, "maxPagesPerQuery", 1],
  [outreachDelayMinInput, "outreachDelayMinSec", 2],
  [outreachDelayMaxInput, "outreachDelayMaxSec", 2],
  [outreachDailyCapInput, "outreachDailyCap", 1],
].forEach(([el, key, minVal]) => {
  el?.addEventListener("change", () => {
    const parsed = Math.max(minVal, Number(el.value) || minVal);
    el.value = String(parsed);
    const patch = { [key]: parsed };
    if (key === "maxPagesPerQuery") {
      patch.multiPage = parsed > 1;
      if (parsed > 1 && scrapeMaxPagesInline) {
        scrapeMaxPagesInline.value = String(Math.min(50, parsed));
      }
    }
    sendSettingsPatch(patch);
    applySettingsToUi(currentSettings);
  });
});

multiPageToggle?.addEventListener("change", () => {
  const checked = Boolean(multiPageToggle.checked);
  const inlinePages = Math.min(
    50,
    Math.max(2, Number(scrapeMaxPagesInline?.value) || Number(currentSettings.maxPagesPerQuery) || 3)
  );
  const patch = {
    multiPage: checked,
    maxPagesPerQuery: checked ? inlinePages : currentSettings.maxPagesPerQuery,
  };
  sendSettingsPatch(patch);
  applySettingsToUi(currentSettings);
});

scrapeMaxPagesInline?.addEventListener("change", () => {
  const parsed = Math.min(50, Math.max(2, Number(scrapeMaxPagesInline.value) || 2));
  scrapeMaxPagesInline.value = String(parsed);
  sendSettingsPatch({ multiPage: true, maxPagesPerQuery: parsed });
  applySettingsToUi(currentSettings);
});

defaultCountryCodeInput?.addEventListener("change", () => {
  const clean = defaultCountryCodeInput.value.trim() || "+91";
  defaultCountryCodeInput.value = clean;
  sendSettingsPatch({ defaultCountryCode: clean });
});

autoDismissPopupsCheckbox?.addEventListener("change", () => {
  sendSettingsPatch({ autoDismissPopups: autoDismissPopupsCheckbox.checked });
});

skipAlreadyContactedCheckbox?.addEventListener("change", () => {
  sendSettingsPatch({ skipAlreadyContacted: skipAlreadyContactedCheckbox.checked });
});

clearSentHistoryBtn?.addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "CLEAR_SENT_HISTORY" }, (res) => {
    if (res?.ok) flashButtonLabel(clearSentHistoryBtn, "Cleared");
  });
});

// --- Scraper UI Elements ---
const startBtn = document.getElementById("start-btn");
const pauseScrapeBtn = document.getElementById("pause-scrape-btn");
const resumeScrapeBtn = document.getElementById("resume-scrape-btn");
const stopBtn = document.getElementById("stop-btn");
const clearBtn = document.getElementById("clear-btn");
const statusBar = document.getElementById("status-bar");
const scrapeStatusDot = document.getElementById("scrape-status-dot");
const errorBar = document.getElementById("error-bar");
const pageIndicator = document.getElementById("page-indicator");
const emptyState = document.getElementById("empty-state");
const emptyTitleEl = document.getElementById("empty-title");
const emptyDescEl = document.getElementById("empty-desc");
const contactsTableCard = document.getElementById("contacts-table-card");
const leadsTableBody = document.getElementById("leads-table-body");
const selectAllCheckbox = document.getElementById("select-all-leads");
const scrapeFooter = document.getElementById("scrape-footer");

// Scrape Tabs
const scrapeTabsStrip = document.getElementById("scrape-tabs-strip");
const createScrapeTabBtn = document.getElementById("create-scrape-tab-btn");
const newScrapeTabBox = document.getElementById("new-scrape-tab-box");
const newScrapeTabNameInput = document.getElementById("new-scrape-tab-name");
const saveScrapeTabBtn = document.getElementById("save-scrape-tab-btn");
const cancelScrapeTabBtn = document.getElementById("cancel-scrape-tab-btn");

// Manual Add & CSV
const toggleAddContactBtn = document.getElementById("toggle-add-contact-btn");
const addContactBox = document.getElementById("add-contact-box");
const manualNameInput = document.getElementById("manual-name");
const manualPhoneInput = document.getElementById("manual-phone");
const manualEmailInput = document.getElementById("manual-email");
const manualLinkInput = document.getElementById("manual-link");
const saveManualContactBtn = document.getElementById("save-manual-contact-btn");
const cancelManualContactBtn = document.getElementById("cancel-manual-contact-btn");
const uploadCsvTriggerBtn = document.getElementById("upload-csv-trigger-btn");
const csvFileInput = document.getElementById("csv-file-input");

// Qualification Filter & Selection Bulk Bar
const leadFilterBar = document.getElementById("lead-filter-bar");
const selectionBar = document.getElementById("selection-bar");
const selectionCountLabel = document.getElementById("selection-count-label");
const assignNewListInput = document.getElementById("assign-new-list-input");
const assignListBtn = document.getElementById("assign-list-btn");

// Batch Lead Finder Elements
const toggleFinderBtn = document.getElementById("toggle-finder-btn");
const leadFinderDrawer = document.getElementById("lead-finder-drawer");
const finderNicheInput = document.getElementById("finder-niche");
const finderLocationInput = document.getElementById("finder-location");
const finderExcludeGroup = document.getElementById("finder-exclude-group");
const finderExcludeInput = document.getElementById("finder-exclude");
const finderQueueWrap = document.getElementById("finder-queue-wrap");
const finderQueueCount = document.getElementById("finder-queue-count");
const finderSelectAllCb = document.getElementById("finder-select-all");
const finderCopyAllBtn = document.getElementById("finder-copy-all-btn");
const finderQueriesList = document.getElementById("finder-queries-list");
const finderScrapeBatchBtn = document.getElementById("finder-scrape-batch-btn");
const finderEmptyHint = document.getElementById("finder-empty-hint");

const assignListDropdown = createCustomDropdown(
  document.getElementById("assign-list-dropdown"),
  {
    dropUp: true,
    onChange: (val) => {
      if (assignNewListInput) {
        assignNewListInput.hidden = val !== "__new__";
        if (!assignNewListInput.hidden) assignNewListInput.focus();
      }
    },
  }
);

// Footer Actions
const sendOutflowBtn = document.getElementById("send-outflow-btn");
const moveOutreachBtn = document.getElementById("move-outreach-btn");
const downloadCsvBtn = document.getElementById("download-csv-btn");
const copyCsvBtn = document.getElementById("copy-csv-btn");

let currentLeads = [];
let currentScrapeTabId = "tab-1";
let currentCustomLists = [];
let activeLeadFilter = "all";
let lastActiveTabCount = 0;
let lastMaxLeads = 200;
let lastOutreachListCount = 0;
const selectedLeadIds = new Set();

function hasRealWebsite(lead) {
  const raw = (lead?.website || lead?.sourceLink || "").trim().toLowerCase();
  if (!raw || !/^https?:\/\//i.test(raw)) return false;
  if (
    raw.includes("google.com/maps") ||
    raw.includes("/maps/place/") ||
    raw.includes("google.com/search") ||
    raw.includes("maps.app.goo.gl") ||
    raw.includes("goo.gl/maps")
  ) {
    return false;
  }
  return true;
}

function getFilteredLeads() {
  if (activeLeadFilter === "no-website") {
    return currentLeads.filter((l) => !hasRealWebsite(l));
  }
  if (activeLeadFilter === "website") {
    return currentLeads.filter((l) => hasRealWebsite(l));
  }
  if (activeLeadFilter === "email") {
    return currentLeads.filter((l) => Boolean((l.email || "").trim()));
  }
  if (activeLeadFilter === "phone") {
    return currentLeads.filter((l) => Boolean((l.number || "").trim()));
  }
  return currentLeads;
}

function parseCsvLine(line) {
  const result = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  result.push(cur.trim());
  return result;
}

function parseCsvTextToContacts(text) {
  const lines = String(text || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const firstCols = parseCsvLine(lines[0]).map((c) => c.toLowerCase());
  const hasHeader = firstCols.some((c) =>
    /^(name|business|company|phone|mobile|number|tel|email|mail|link|url|website|source)/i.test(
      c
    )
  );

  let nameIdx = -1;
  let phoneIdx = -1;
  let emailIdx = -1;
  let linkIdx = -1;
  let startRow = 0;

  if (hasHeader) {
    startRow = 1;
    firstCols.forEach((col, idx) => {
      if (nameIdx === -1 && /name|business|company|title/i.test(col)) nameIdx = idx;
      else if (phoneIdx === -1 && /phone|mobile|number|tel|whatsapp/i.test(col))
        phoneIdx = idx;
      else if (emailIdx === -1 && /email|mail/i.test(col)) emailIdx = idx;
      else if (linkIdx === -1 && /link|url|website|source/i.test(col))
        linkIdx = idx;
    });
  }

  const contacts = [];
  for (let i = startRow; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    if (cols.length === 0) continue;

    if (hasHeader) {
      const name = nameIdx >= 0 ? cols[nameIdx] || "" : "";
      const number = phoneIdx >= 0 ? cols[phoneIdx] || "" : "";
      const email = emailIdx >= 0 ? cols[emailIdx] || "" : "";
      const sourceLink = linkIdx >= 0 ? cols[linkIdx] || "" : "";
      if (name || number || email || sourceLink) {
        contacts.push({ name, number, email, sourceLink });
      }
    } else {
      let name = "";
      let number = "";
      let email = "";
      let sourceLink = "";
      for (const cell of cols) {
        if (!email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cell)) {
          email = cell;
        } else if (!sourceLink && /^https?:\/\//i.test(cell)) {
          sourceLink = cell;
        } else if (
          !number &&
          cell.replace(/\D/g, "").length >= 7 &&
          /^[+\d()\-\s.]+$/.test(cell)
        ) {
          number = cell;
        } else if (!name && cell) {
          name = cell;
        }
      }
      if (name || number || email || sourceLink) {
        contacts.push({ name, number, email, sourceLink });
      }
    }
  }
  return contacts;
}

function toCsv(leads) {
  const headers = ["Name", "Mobile Number", "Email", "Source Link"];
  const rows = leads.map((l) =>
    [
      `"${(l.name || "").replace(/"/g, '""')}"`,
      `"${(l.number || "").replace(/"/g, '""')}"`,
      `"${(l.email || "").replace(/"/g, '""')}"`,
      `"${(l.sourceLink || "").replace(/"/g, '""')}"`,
    ].join(",")
  );
  return [headers.join(","), ...rows].join("\n");
}

function updateSelectionBar() {
  const visibleLeads = getFilteredLeads();
  const visibleIds = new Set(visibleLeads.map((l) => l.id));
  for (const id of Array.from(selectedLeadIds)) {
    if (!visibleIds.has(id)) selectedLeadIds.delete(id);
  }

  const count = selectedLeadIds.size;
  if (selectionBar) selectionBar.hidden = count === 0;
  if (selectionCountLabel) {
    selectionCountLabel.textContent = `${count} selected`;
  }
  if (selectAllCheckbox) {
    selectAllCheckbox.checked =
      visibleLeads.length > 0 && count === visibleLeads.length;
    selectAllCheckbox.indeterminate =
      count > 0 && count < visibleLeads.length;
  }

  const opts = [
    ...currentCustomLists.map((l) => ({
      value: l.id,
      label: l.name,
      badge: l.count || 0,
    })),
    { value: "__new__", label: "+ New List" },
  ];
  const preferred =
    currentCustomLists.length > 0
      ? assignListDropdown?.getValue() || currentCustomLists[0].id
      : "__new__";
  assignListDropdown?.setOptions(opts, preferred);
  if (assignNewListInput) {
    assignNewListInput.hidden = assignListDropdown?.getValue() !== "__new__";
  }
}

function renderScrapeTabsStrip(scrapeTabs, activeTabId, allLeadsCount) {
  if (!scrapeTabsStrip) return;
  scrapeTabsStrip.innerHTML = "";

  const allBtn = document.createElement("button");
  allBtn.type = "button";
  allBtn.className = `tab-pill${activeTabId === "all" ? " active" : ""}`;
  allBtn.innerHTML = `<span>All</span><span class="tab-count">${allLeadsCount || 0}</span>`;
  allBtn.addEventListener("click", () => {
    chrome.runtime.sendMessage({ type: "SELECT_SCRAPE_TAB", tabId: "all" });
  });
  scrapeTabsStrip.appendChild(allBtn);

  for (const t of scrapeTabs || []) {
    const pill = document.createElement("div");
    pill.className = `tab-pill${activeTabId === t.id ? " active" : ""}`;
    pill.setAttribute("role", "button");
    pill.tabIndex = 0;

    const labelSpan = document.createElement("span");
    labelSpan.textContent = t.name;

    const countSpan = document.createElement("span");
    countSpan.className = "tab-count";
    countSpan.textContent = `${t.count || 0}`;

    pill.append(labelSpan, countSpan);

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "tab-pill-close";
    closeBtn.title = `Delete ${t.name}`;
    closeBtn.setAttribute("aria-label", `Delete ${t.name}`);
    closeBtn.innerHTML = `<svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;
    closeBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      chrome.runtime.sendMessage({ type: "DELETE_SCRAPE_TAB", tabId: t.id });
    });
    pill.appendChild(closeBtn);

    pill.addEventListener("click", () => {
      chrome.runtime.sendMessage({ type: "SELECT_SCRAPE_TAB", tabId: t.id });
    });

    scrapeTabsStrip.appendChild(pill);
  }
}

function renderScrapeState(data) {
  if (!data) return;
  currentLeads = data.leads || [];
  currentScrapeTabId = data.activeScrapeTabId || "tab-1";
  currentCustomLists = data.customLists || [];
  lastMaxLeads = data.maxLeads || 200;
  lastActiveTabCount = data.activeTabLeadCount ?? currentLeads.length;

  if (data.settings) {
    applySettingsToUi(data.settings);
  }

  renderScrapeTabsStrip(
    data.scrapeTabs || [],
    currentScrapeTabId,
    data.allLeadsCount ?? currentLeads.length
  );

  updateTopCounter();

  if (pageIndicator) {
    pageIndicator.textContent = `Page ${data.pageCount || 1}`;
  }

  if (document.activeElement !== outflowUrlInput && data.outflowUrl && outflowUrlInput) {
    outflowUrlInput.value = data.outflowUrl;
  }
  if (scanLinksCheckbox) {
    scanLinksCheckbox.checked = Boolean(data.scanLinkedPages);
  }

  const running = Boolean(data.isRunning);
  const paused = Boolean(data.isPaused);
  const needsVerify = Boolean(data.verificationRequired);

  if (startBtn) startBtn.hidden = running;
  if (pauseScrapeBtn) pauseScrapeBtn.hidden = !running || paused || needsVerify;
  if (resumeScrapeBtn) resumeScrapeBtn.hidden = !running || (!paused && !needsVerify);
  if (stopBtn) stopBtn.hidden = !running;

  if (scrapeStatusDot) {
    scrapeStatusDot.className = `status-dot ${
      data.errorText
        ? "error"
        : needsVerify || paused
        ? "warning"
        : running
        ? "running"
        : "ready"
    }`;
  }

  const extraSkip =
    data.skippedBlocked > 0
      ? ` · Skipped ${data.skippedBlocked} protected site(s)`
      : "";
  if (statusBar) {
    statusBar.textContent = (data.statusText || "") + extraSkip;
  }

  if (errorBar) {
    if (data.errorText) {
      errorBar.hidden = false;
      errorBar.textContent = data.errorText;
    } else {
      errorBar.hidden = true;
      errorBar.textContent = "";
    }
  }

  const hasLeads = currentLeads.length > 0;
  if (leadFilterBar) {
    leadFilterBar.hidden = !hasLeads;
    if (hasLeads) {
      const noWebCount = currentLeads.filter((l) => !hasRealWebsite(l)).length;
      const webCount = currentLeads.filter((l) => hasRealWebsite(l)).length;
      const emailCount = currentLeads.filter((l) => Boolean((l.email || "").trim())).length;
      const phoneCount = currentLeads.filter((l) => Boolean((l.number || "").trim())).length;
      const filterDefs = [
        { id: "all", label: "All", count: currentLeads.length },
        { id: "no-website", label: "No Site", count: noWebCount },
        { id: "website", label: "Has Site", count: webCount },
        { id: "email", label: "Email", count: emailCount },
        { id: "phone", label: "Phone", count: phoneCount },
      ];
      leadFilterBar.innerHTML = "";
      for (const f of filterDefs) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `filter-pill${activeLeadFilter === f.id ? " active" : ""}`;
        btn.innerHTML = `<span>${f.label}</span><span class="filter-pill-count">${f.count}</span>`;
        btn.addEventListener("click", () => {
          activeLeadFilter = f.id;
          renderLeadsListOnly();
        });
        leadFilterBar.appendChild(btn);
      }
    }
  }

  renderLeadsListOnly();

  if (scrapeFooter) scrapeFooter.hidden = !hasLeads;
  if (moveOutreachBtn) moveOutreachBtn.disabled = !hasLeads;
}

function renderLeadsListOnly() {
  const hasLeads = currentLeads.length > 0;
  const visibleLeads = getFilteredLeads();
  const hasVisibleLeads = visibleLeads.length > 0;

  if (leadFilterBar && hasLeads) {
    const pills = leadFilterBar.querySelectorAll(".filter-pill");
    const ids = ["all", "no-website", "website", "email", "phone"];
    pills.forEach((pill, idx) => {
      pill.classList.toggle("active", ids[idx] === activeLeadFilter);
    });
  }

  if (emptyState) emptyState.hidden = hasVisibleLeads;
  if (emptyTitleEl && emptyDescEl) {
    if (hasLeads && !hasVisibleLeads) {
      emptyTitleEl.textContent = "No contacts match this filter";
      emptyDescEl.textContent = "Switch filter tabs above or scrape more leads.";
    } else {
      emptyTitleEl.textContent = "No contacts in this tab yet";
      emptyDescEl.textContent =
        "Open any listing or click Finder above to batch-scrape targeted leads.";
    }
  }

  if (contactsTableCard) contactsTableCard.hidden = !hasVisibleLeads;
  if (copyCsvBtn) copyCsvBtn.disabled = !hasVisibleLeads;
  if (downloadCsvBtn) downloadCsvBtn.disabled = !hasVisibleLeads;
  if (sendOutflowBtn) sendOutflowBtn.disabled = !hasVisibleLeads;

  if (leadsTableBody) {
    leadsTableBody.innerHTML = "";
    for (const lead of visibleLeads) {
      const tr = document.createElement("tr");
      const isSelected = selectedLeadIds.has(lead.id);
      if (isSelected) tr.className = "is-selected";

      // Col 1: Checkbox
      const tdCheck = document.createElement("td");
      tdCheck.className = "table-col-check";
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.className = "custom-checkbox";
      cb.checked = isSelected;
      cb.addEventListener("change", () => {
        if (cb.checked) selectedLeadIds.add(lead.id);
        else selectedLeadIds.delete(lead.id);
        tr.classList.toggle("is-selected", cb.checked);
        updateSelectionBar();
      });
      tdCheck.appendChild(cb);

      // Col 2: Name
      const tdName = document.createElement("td");
      tdName.className = "table-col-name";
      const nameSpan = document.createElement("span");
      nameSpan.className = "cell-ellipsis cell-name";
      nameSpan.textContent = lead.name || lead.number || lead.email || "Unnamed Contact";
      nameSpan.title = nameSpan.textContent;
      tdName.appendChild(nameSpan);

      // Col 3: Phone
      const tdPhone = document.createElement("td");
      tdPhone.className = "table-col-phone";
      const phoneSpan = document.createElement("span");
      phoneSpan.className = "cell-ellipsis";
      phoneSpan.textContent = lead.number || "—";
      phoneSpan.title = lead.number || "";
      tdPhone.appendChild(phoneSpan);

      // Col 4: Email
      const tdEmail = document.createElement("td");
      tdEmail.className = "table-col-email";
      const emailSpan = document.createElement("span");
      emailSpan.className = "cell-ellipsis";
      emailSpan.textContent = lead.email || "—";
      emailSpan.title = lead.email || "";
      tdEmail.appendChild(emailSpan);

      // Col 5: Website / Source
      const tdSite = document.createElement("td");
      tdSite.className = "table-col-site";
      const realSite = hasRealWebsite(lead);
      if (lead.sourceLink && realSite) {
        const a = document.createElement("a");
        a.className = "site-link";
        a.href = lead.sourceLink;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.textContent = lead.sourceLink.replace(/^https?:\/\/(www\.)?/, "").split("/")[0];
        a.title = lead.sourceLink;
        tdSite.appendChild(a);
      } else if (lead.sourceLink && !realSite) {
        const a = document.createElement("a");
        a.className = "tag-muted";
        a.href = lead.sourceLink;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.textContent = "Maps / No site";
        a.title = "Listing without external website";
        tdSite.appendChild(a);
      } else {
        const badge = document.createElement("span");
        badge.className = "tag-muted";
        badge.textContent = "No site";
        tdSite.appendChild(badge);
      }

      // Col 6: Remove Action
      const tdAction = document.createElement("td");
      tdAction.className = "table-col-action";
      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "remove-btn";
      delBtn.title = "Remove contact";
      delBtn.innerHTML = `<svg class="svg-icon-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;
      delBtn.addEventListener("click", () => {
        selectedLeadIds.delete(lead.id);
        chrome.runtime.sendMessage({ type: "REMOVE_LEAD", id: lead.id });
      });
      tdAction.appendChild(delBtn);

      tr.append(tdCheck, tdName, tdPhone, tdEmail, tdSite, tdAction);
      leadsTableBody.appendChild(tr);
    }
  }

  updateSelectionBar();
}

// --- Scrape Tabs Creation ---
createScrapeTabBtn?.addEventListener("click", () => {
  if (newScrapeTabBox) {
    newScrapeTabBox.hidden = !newScrapeTabBox.hidden;
    if (!newScrapeTabBox.hidden) newScrapeTabNameInput?.focus();
  }
});

cancelScrapeTabBtn?.addEventListener("click", () => {
  if (newScrapeTabBox) newScrapeTabBox.hidden = true;
  if (newScrapeTabNameInput) newScrapeTabNameInput.value = "";
});

saveScrapeTabBtn?.addEventListener("click", () => {
  const name = (newScrapeTabNameInput?.value || "").trim();
  chrome.runtime.sendMessage({ type: "CREATE_SCRAPE_TAB", name }, (res) => {
    if (res?.ok) {
      if (newScrapeTabBox) newScrapeTabBox.hidden = true;
      if (newScrapeTabNameInput) newScrapeTabNameInput.value = "";
      flashButtonLabel(saveScrapeTabBtn, "Created");
    }
  });
});

// --- Manual Add Contact & CSV Upload ---
toggleAddContactBtn?.addEventListener("click", () => {
  if (addContactBox) {
    addContactBox.hidden = !addContactBox.hidden;
    if (!addContactBox.hidden) manualNameInput?.focus();
  }
});

cancelManualContactBtn?.addEventListener("click", () => {
  if (addContactBox) addContactBox.hidden = true;
});

saveManualContactBtn?.addEventListener("click", () => {
  const name = (manualNameInput?.value || "").trim();
  const number = (manualPhoneInput?.value || "").trim();
  const email = (manualEmailInput?.value || "").trim();
  const sourceLink = (manualLinkInput?.value || "").trim();

  if (!name && !number && !email) {
    if (errorBar) {
      errorBar.hidden = false;
      errorBar.textContent = "Enter at least a name, mobile number, or email.";
    }
    return;
  }
  if (errorBar) errorBar.hidden = true;

  chrome.runtime.sendMessage(
    {
      type: "ADD_CONTACTS_MANUAL_OR_CSV",
      targetTabId: currentScrapeTabId,
      contacts: [{ name, number, email, sourceLink }],
    },
    (res) => {
      if (res?.ok) {
        if (manualNameInput) manualNameInput.value = "";
        if (manualPhoneInput) manualPhoneInput.value = "";
        if (manualEmailInput) manualEmailInput.value = "";
        if (manualLinkInput) manualLinkInput.value = "";
        if (addContactBox) addContactBox.hidden = true;
        flashButtonLabel(toggleAddContactBtn, "Added");
      }
    }
  );
});

uploadCsvTriggerBtn?.addEventListener("click", () => {
  csvFileInput?.click();
});

csvFileInput?.addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const text = await file.text();
  const parsed = parseCsvTextToContacts(text);
  e.target.value = "";

  if (parsed.length === 0) {
    if (errorBar) {
      errorBar.hidden = false;
      errorBar.textContent = "No contacts found in uploaded CSV.";
    }
    return;
  }
  if (errorBar) errorBar.hidden = true;

  chrome.runtime.sendMessage(
    {
      type: "ADD_CONTACTS_MANUAL_OR_CSV",
      targetTabId: currentScrapeTabId,
      contacts: parsed,
    },
    (res) => {
      if (res?.ok) {
        flashButtonLabel(uploadCsvTriggerBtn, `+${res.added}`);
      }
    }
  );
});

// --- Select All & Add Selected to List ---
selectAllCheckbox?.addEventListener("change", () => {
  const visibleLeads = getFilteredLeads();
  if (selectAllCheckbox.checked) {
    visibleLeads.forEach((l) => selectedLeadIds.add(l.id));
  } else {
    selectedLeadIds.clear();
  }
  const boxes = leadsTableBody?.querySelectorAll('input[type="checkbox"]') || [];
  boxes.forEach((b) => {
    b.checked = selectAllCheckbox.checked;
    b.closest("tr")?.classList.toggle("is-selected", b.checked);
  });
  updateSelectionBar();
});

assignListBtn?.addEventListener("click", () => {
  const ids = Array.from(selectedLeadIds);
  if (ids.length === 0) return;

  const chosenVal = assignListDropdown?.getValue() || "__new__";
  const isNew = chosenVal === "__new__";
  const newListName = (assignNewListInput?.value || "").trim();

  if (isNew && !newListName) {
    assignNewListInput?.focus();
    return;
  }

  chrome.runtime.sendMessage(
    {
      type: "ADD_SELECTED_TO_LIST",
      leadIds: ids,
      listId: isNew ? "" : chosenVal,
      newListName: isNew ? newListName : "",
    },
    (res) => {
      if (res?.ok) {
        if (assignNewListInput) assignNewListInput.value = "";
        selectedLeadIds.clear();
        updateSelectionBar();
        flashButtonLabel(assignListBtn, `Saved ${res.added}`);
      }
    }
  );
});

// --- Universal Multi-Keyword Batch Lead Finder (Any Industry + Spam-Safe Toggle) ---
const FINDER_PRESETS = [
  { value: "general-b2b", label: "Universal Business Search" },
  { value: "maps-local", label: "Google Maps (Local)" },
  { value: "direct-contact", label: "Public Emails & Contacts" },
  { value: "directories", label: "Directories & Listings" },
  { value: "hiring-signals", label: "Hiring / Career Pages" },
  { value: "wp-old", label: "WordPress / CMS Sites" },
  { value: "ecom-stores", label: "E-Commerce Stores" },
  { value: "custom-raw", label: "Custom Raw Queries" },
];

let currentFinderPreset = "general-b2b";
let generatedFinderJobs = [];
const deselectedJobUrls = new Set();

const finderPresetDropdown = createCustomDropdown(
  document.getElementById("finder-preset-dropdown"),
  {
    onChange: (val) => {
      currentFinderPreset = val;
      const isDeep = currentSettings.querySafetyMode === "deep-operators";
      if (finderExcludeGroup) {
        finderExcludeGroup.hidden = !isDeep || val === "maps-local" || val === "custom-raw";
      }
      renderFinderQueue();
    },
  }
);

finderPresetDropdown?.setOptions(FINDER_PRESETS, "general-b2b");

function splitUniqueList(raw, fallbackSingle = "") {
  const seen = new Set();
  const out = [];
  for (const part of String(raw || "").split(/[,\n]+/)) {
    const clean = part.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  }
  if (out.length === 0 && fallbackSingle) return [fallbackSingle];
  return out;
}

function buildExclusionsString(raw) {
  const seen = new Set();
  const out = [];
  for (const part of String(raw || "").split(/[,\s]+/)) {
    const clean = part
      .trim()
      .replace(/^https?:\/\//i, "")
      .replace(/\/.*$/, "")
      .toLowerCase();
    if (!clean) continue;
    const token = clean.startsWith("-site:") ? clean : `-site:${clean}`;
    if (!seen.has(token)) {
      seen.add(token);
      out.push(token);
    }
  }
  return out.join(" ");
}

function generateBatchQueries() {
  const keywords = splitUniqueList(finderNicheInput?.value || "");
  const locations = splitUniqueList(finderLocationInput?.value || "", "");

  if (keywords.length === 0 && locations.length === 0) return [];

  const effectiveKeywords = keywords.length > 0 ? keywords : [""];
  const effectiveLocations = locations.length > 0 ? locations : [""];
  const isDeep = currentSettings.querySafetyMode === "deep-operators";
  const exclusions = isDeep ? buildExclusionsString(finderExcludeInput?.value || "") : "";
  const suffix = exclusions ? ` ${exclusions}` : "";

  const rawJobs = [];

  for (const kw of effectiveKeywords) {
    for (const loc of effectiveLocations) {
      const qNiche = kw ? (isDeep ? `"${kw}"` : kw) : "";
      const qLoc = loc ? (isDeep ? `"${loc}"` : loc) : "";
      const baseTerms = [qNiche, qLoc].filter(Boolean).join(" ");
      const comboPlain = [kw, loc].filter(Boolean).join(" ").trim();
      const tabName = [kw || "Targeted", loc || "Leads"]
        .filter(Boolean)
        .join(" · ")
        .slice(0, 32);

      if (currentFinderPreset === "maps-local") {
        rawJobs.push({
          title: `${comboPlain} · Google Maps`,
          queryText: comboPlain,
          url: `https://www.google.com/maps/search/${encodeURIComponent(comboPlain)}`,
          tabName: `${tabName} (Maps)`,
          filterHint: "all",
        });
      } else if (currentFinderPreset === "custom-raw") {
        const q = comboPlain;
        rawJobs.push({
          title: `${comboPlain} · Custom Search`,
          queryText: q,
          url: `https://www.google.com/search?q=${encodeURIComponent(q)}`,
          tabName,
          filterHint: "all",
        });
      } else if (currentFinderPreset === "general-b2b") {
        const queries = isDeep
          ? [`${baseTerms} contact OR about${suffix}`]
          : [comboPlain, `${comboPlain} contact`].slice(
              0,
              effectiveKeywords.length * effectiveLocations.length > 1 ? 1 : 2
            );
        queries.forEach((q) => {
          rawJobs.push({
            title: `${comboPlain} · Business Search`,
            queryText: q,
            url: `https://www.google.com/search?q=${encodeURIComponent(q)}`,
            tabName,
            filterHint: "all",
          });
        });
      } else if (currentFinderPreset === "direct-contact") {
        const q = isDeep
          ? `${baseTerms} ("@gmail.com" OR "email us" OR inurl:contact)${suffix}`
          : `${comboPlain} email phone contact`;
        rawJobs.push({
          title: `${comboPlain} · Public Contacts`,
          queryText: q,
          url: `https://www.google.com/search?q=${encodeURIComponent(q)}`,
          tabName: `${tabName} (Contacts)`,
          filterHint: "all",
        });
      } else if (currentFinderPreset === "directories") {
        const q = isDeep
          ? `${baseTerms} (directory OR listings OR yellowpages OR justdial)${suffix}`
          : `${comboPlain} business directory listings`;
        rawJobs.push({
          title: `${comboPlain} · Directories`,
          queryText: q,
          url: `https://www.google.com/search?q=${encodeURIComponent(q)}`,
          tabName: `${tabName} (Dir)`,
          filterHint: "all",
        });
      } else if (currentFinderPreset === "hiring-signals") {
        const q = isDeep
          ? `${baseTerms} (inurl:careers OR "we are hiring" OR "join our team")${suffix}`
          : `${comboPlain} careers hiring contact`;
        rawJobs.push({
          title: `${comboPlain} · Hiring`,
          queryText: q,
          url: `https://www.google.com/search?q=${encodeURIComponent(q)}`,
          tabName: `${tabName} (Hiring)`,
          filterHint: "all",
        });
      } else if (currentFinderPreset === "wp-old") {
        const q = isDeep
          ? `${baseTerms} (inurl:wp-content OR "powered by WordPress")${suffix}`
          : `${comboPlain} WordPress website`;
        rawJobs.push({
          title: `${comboPlain} · WordPress`,
          queryText: q,
          url: `https://www.google.com/search?q=${encodeURIComponent(q)}`,
          tabName: `${tabName} (WP)`,
          filterHint: "all",
        });
      } else {
        // ecom-stores
        const q = isDeep
          ? `${baseTerms} (inurl:myshopify.com OR "powered by Shopify" OR "powered by WooCommerce")${suffix}`
          : `${comboPlain} online store shopify`;
        rawJobs.push({
          title: `${comboPlain} · Stores`,
          queryText: q,
          url: `https://www.google.com/search?q=${encodeURIComponent(q)}`,
          tabName: `${tabName} (Shop)`,
          filterHint: "all",
        });
      }
    }
  }

  const seen = new Set();
  return rawJobs.filter((j) => {
    if (seen.has(j.url)) return false;
    seen.add(j.url);
    return true;
  });
}

function updateBatchButtonLabel() {
  const activeCount = generatedFinderJobs.filter(
    (j) => !deselectedJobUrls.has(j.url)
  ).length;
  if (finderQueueCount) {
    finderQueueCount.textContent = `${activeCount} of ${generatedFinderJobs.length} selected`;
  }
  if (finderSelectAllCb) {
    finderSelectAllCb.checked =
      generatedFinderJobs.length > 0 &&
      activeCount === generatedFinderJobs.length;
    finderSelectAllCb.indeterminate =
      activeCount > 0 && activeCount < generatedFinderJobs.length;
  }
  if (finderScrapeBatchBtn) {
    finderScrapeBatchBtn.disabled = activeCount === 0;
    const span = finderScrapeBatchBtn.querySelector("span");
    if (span) {
      span.textContent =
        activeCount === 1
          ? "Scrape Selected (1)"
          : `Scrape All Selected (${activeCount})`;
    }
  }
}

function renderFinderQueue() {
  generatedFinderJobs = generateBatchQueries();
  if (!finderQueueWrap || !finderEmptyHint || !finderQueriesList) return;

  if (generatedFinderJobs.length === 0) {
    finderQueueWrap.hidden = true;
    finderEmptyHint.hidden = false;
    return;
  }

  finderQueueWrap.hidden = false;
  finderEmptyHint.hidden = true;
  finderQueriesList.innerHTML = "";

  for (const job of generatedFinderJobs) {
    const row = document.createElement("div");
    row.className = "finder-query-row";

    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.className = "custom-checkbox";
    cb.checked = !deselectedJobUrls.has(job.url);
    cb.addEventListener("change", () => {
      if (cb.checked) deselectedJobUrls.delete(job.url);
      else deselectedJobUrls.add(job.url);
      updateBatchButtonLabel();
    });

    const info = document.createElement("div");
    info.className = "finder-query-info";

    const title = document.createElement("div");
    title.className = "finder-query-title";
    title.textContent = job.title;

    const sub = document.createElement("div");
    sub.className = "finder-query-sub";
    sub.textContent = job.queryText;
    sub.title = job.queryText;

    info.append(title, sub);

    const openLink = document.createElement("a");
    openLink.className = "finder-row-open";
    openLink.href = job.url;
    openLink.target = "_blank";
    openLink.rel = "noopener noreferrer";
    openLink.title = "Open in new tab";
    openLink.innerHTML = `<svg class="svg-icon-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>`;

    row.append(cb, info, openLink);
    finderQueriesList.appendChild(row);
  }

  updateBatchButtonLabel();
}

finderSelectAllCb?.addEventListener("change", () => {
  if (finderSelectAllCb.checked) {
    deselectedJobUrls.clear();
  } else {
    generatedFinderJobs.forEach((j) => deselectedJobUrls.add(j.url));
  }
  const boxes = finderQueriesList?.querySelectorAll('input[type="checkbox"]') || [];
  boxes.forEach((b) => {
    b.checked = finderSelectAllCb.checked;
  });
  updateBatchButtonLabel();
});

finderCopyAllBtn?.addEventListener("click", async () => {
  const selected = generatedFinderJobs.filter((j) => !deselectedJobUrls.has(j.url));
  if (selected.length === 0) return;
  try {
    await navigator.clipboard.writeText(selected.map((j) => j.queryText).join("\n"));
    flashButtonLabel(finderCopyAllBtn, "Copied!");
  } catch {
    // ignore
  }
});

finderScrapeBatchBtn?.addEventListener("click", async () => {
  const selected = generatedFinderJobs.filter((j) => !deselectedJobUrls.has(j.url));
  if (selected.length === 0) return;

  activeLeadFilter = "all";
  let windowId = null;
  try {
    const win = await chrome.windows.getCurrent();
    windowId = win?.id || null;
  } catch {
    // ignore
  }

  chrome.runtime.sendMessage(
    {
      type: "BATCH_SEARCH_AND_SCRAPE",
      windowId,
      multiPage: Boolean(multiPageToggle ? multiPageToggle.checked : currentSettings.multiPage),
      maxPagesPerQuery: Math.min(
        50,
        Math.max(
          1,
          Number(scrapeMaxPagesInline?.value) || Number(currentSettings.maxPagesPerQuery) || 3
        )
      ),
      jobs: selected.map((j) => ({
        url: j.url,
        tabName: j.tabName,
      })),
    },
    (res) => {
      if (res?.ok && leadFinderDrawer && toggleFinderBtn) {
        leadFinderDrawer.hidden = true;
        toggleFinderBtn.classList.remove("active");
        toggleFinderBtn.setAttribute("aria-expanded", "false");
      }
    }
  );
});

toggleFinderBtn?.addEventListener("click", () => {
  if (!leadFinderDrawer) return;
  const willOpen = leadFinderDrawer.hidden;
  leadFinderDrawer.hidden = !willOpen;
  toggleFinderBtn.classList.toggle("active", willOpen);
  toggleFinderBtn.setAttribute("aria-expanded", String(willOpen));
  if (willOpen) {
    renderFinderQueue();
    finderNicheInput?.focus();
  }
});

finderNicheInput?.addEventListener("input", renderFinderQueue);
finderLocationInput?.addEventListener("input", renderFinderQueue);
finderExcludeInput?.addEventListener("input", renderFinderQueue);

// --- Scraper Actions Listeners ---
outflowUrlInput?.addEventListener("change", () => {
  chrome.runtime.sendMessage({
    type: "SET_PREFS",
    outflowUrl: outflowUrlInput.value,
  });
});

scanLinksCheckbox?.addEventListener("change", () => {
  chrome.runtime.sendMessage({
    type: "SET_PREFS",
    scanLinkedPages: scanLinksCheckbox.checked,
  });
});

startBtn?.addEventListener("click", async () => {
  let tabId = null;
  let windowId = null;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    tabId = tab?.id || null;
    windowId = tab?.windowId || null;
  } catch {
    // fallback in background
  }
  chrome.runtime.sendMessage({
    type: "START_SCRAPE",
    tabId,
    windowId,
    multiPage: Boolean(multiPageToggle ? multiPageToggle.checked : currentSettings.multiPage),
    maxPagesPerQuery: Math.min(
      50,
      Math.max(
        1,
        Number(scrapeMaxPagesInline?.value) || Number(currentSettings.maxPagesPerQuery) || 3
      )
    ),
  });
});

pauseScrapeBtn?.addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "PAUSE_TASK", mode: "scrape" });
});

resumeScrapeBtn?.addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "RESUME_TASK", mode: "scrape" });
});

stopBtn?.addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "STOP_SCRAPE" });
});

clearBtn?.addEventListener("click", () => {
  selectedLeadIds.clear();
  chrome.runtime.sendMessage({ type: "CLEAR_LEADS" });
});

copyCsvBtn?.addEventListener("click", async () => {
  const leadsToExport = getFilteredLeads();
  if (leadsToExport.length === 0) return;
  try {
    await navigator.clipboard.writeText(toCsv(leadsToExport));
    if (statusBar) statusBar.textContent = `Copied ${leadsToExport.length} leads as CSV.`;
    flashButtonLabel(copyCsvBtn, "Copied!");
  } catch {
    if (errorBar) {
      errorBar.hidden = false;
      errorBar.textContent = "Clipboard permission denied.";
    }
  }
});

downloadCsvBtn?.addEventListener("click", () => {
  const leadsToExport = getFilteredLeads();
  if (leadsToExport.length === 0) return;
  const blob = new Blob([toCsv(leadsToExport)], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "outflow_scraped_leads.csv";
  a.click();
  URL.revokeObjectURL(url);
  flashButtonLabel(downloadCsvBtn, "Downloaded!");
});

sendOutflowBtn?.addEventListener("click", () => {
  const leadsToSend = getFilteredLeads();
  if (leadsToSend.length === 0) return;
  const targetUrl = (outflowUrlInput?.value || "").trim();
  chrome.runtime.sendMessage(
    { type: "SEND_TO_OUTFLOW", outflowUrl: targetUrl, leads: leadsToSend },
    (res) => {
      if (res?.ok) {
        if (statusBar) statusBar.textContent = `Sent ${res.count || leadsToSend.length} leads to Outflow.`;
        flashButtonLabel(sendOutflowBtn, "Sent!");
      } else if (errorBar) {
        errorBar.hidden = false;
        errorBar.textContent = res?.error || "Could not reach Outflow tab.";
      }
    }
  );
});

moveOutreachBtn?.addEventListener("click", () => {
  switchSideTab("outreach");
  const targetListId =
    currentScrapeTabId === "all" ? "all" : `tab:${currentScrapeTabId}`;

  chrome.runtime.sendMessage({ type: "SET_SELECTED_LIST", listId: targetListId }, () => {
    chrome.runtime.sendMessage({ type: "GET_OUTREACH_STATE" }, (data) => {
      if (data) {
        data.selectedListId = targetListId;
        renderOutreachState(data);
      }
    });
  });

  if (outreachStatusBar) {
    outreachStatusBar.textContent = `Loaded ${currentLeads.length} contacts ready for campaign.`;
  }
});

// --- Outreach UI Elements ---
const outreachUploadBtn = document.getElementById("outreach-upload-btn");
const outreachCsvInput = document.getElementById("outreach-csv-input");
const createListBtn = document.getElementById("create-list-btn");
const newListBox = document.getElementById("new-list-box");
const newListNameInput = document.getElementById("new-list-name");
const saveNewListBtn = document.getElementById("save-new-list-btn");
const cancelNewListBtn = document.getElementById("cancel-new-list-btn");

const platformWhatsappBtn = document.getElementById("platform-whatsapp-btn");
const platformEmailBtn = document.getElementById("platform-email-btn");
const emailSubjectGroup = document.getElementById("email-subject-group");
const outreachSubject = document.getElementById("outreach-subject");
const messageLabel = document.getElementById("message-label");
const outreachMessage = document.getElementById("outreach-message");

const sendOutreachBtn = document.getElementById("send-outreach-btn");
const pauseOutreachBtn = document.getElementById("pause-outreach-btn");
const resumeOutreachBtn = document.getElementById("resume-outreach-btn");
const stopOutreachBtn = document.getElementById("stop-outreach-btn");
const clearLogBtn = document.getElementById("clear-log-btn");
const outreachStatusBar = document.getElementById("outreach-status-bar");
const outreachStatusDot = document.getElementById("outreach-status-dot");
const outreachErrorBar = document.getElementById("outreach-error-bar");

const logCountIndicator = document.getElementById("log-count-indicator");
const logEmptyState = document.getElementById("log-empty-state");
const logCard = document.getElementById("log-card");
const logList = document.getElementById("log-list");

let currentPlatform = "whatsapp";

const outreachListDropdown = createCustomDropdown(
  document.getElementById("outreach-list-dropdown"),
  {
    onChange: (val) => {
      chrome.runtime.sendMessage({ type: "SET_SELECTED_LIST", listId: val });
      chrome.runtime.sendMessage({ type: "GET_OUTREACH_STATE" }, renderOutreachState);
    },
  }
);

function setPlatform(platform) {
  currentPlatform = platform;
  if (platformWhatsappBtn && platformEmailBtn) {
    platformWhatsappBtn.classList.toggle("active", platform === "whatsapp");
    platformWhatsappBtn.setAttribute("aria-checked", String(platform === "whatsapp"));
    platformEmailBtn.classList.toggle("active", platform === "email");
    platformEmailBtn.setAttribute("aria-checked", String(platform === "email"));
  }

  if (emailSubjectGroup) {
    emailSubjectGroup.hidden = platform !== "email";
  }

  if (messageLabel) {
    messageLabel.textContent =
      platform === "whatsapp" ? "WhatsApp Message" : "Email Body Message";
  }
}

platformWhatsappBtn?.addEventListener("click", () => setPlatform("whatsapp"));
platformEmailBtn?.addEventListener("click", () => setPlatform("email"));

document.querySelectorAll(".chip-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const varTag = btn.dataset.var;
    if (varTag && outreachMessage) {
      const spacer =
        outreachMessage.value && !outreachMessage.value.endsWith(" ") ? " " : "";
      outreachMessage.value = `${outreachMessage.value}${spacer}${varTag}`;
      outreachMessage.focus();
    }
  });
});

createListBtn?.addEventListener("click", () => {
  if (newListBox) {
    newListBox.hidden = !newListBox.hidden;
    if (!newListBox.hidden) newListNameInput?.focus();
  }
});

cancelNewListBtn?.addEventListener("click", () => {
  if (newListBox) newListBox.hidden = true;
  if (newListNameInput) newListNameInput.value = "";
});

saveNewListBtn?.addEventListener("click", () => {
  const name = (newListNameInput?.value || "").trim();
  if (!name) return;
  chrome.runtime.sendMessage({ type: "CREATE_NEW_LIST", name }, (res) => {
    if (res?.ok) {
      if (newListBox) newListBox.hidden = true;
      if (newListNameInput) newListNameInput.value = "";
      flashButtonLabel(createListBtn, "Saved");
      chrome.runtime.sendMessage({ type: "GET_OUTREACH_STATE" }, renderOutreachState);
    }
  });
});

outreachUploadBtn?.addEventListener("click", () => {
  outreachCsvInput?.click();
});

outreachCsvInput?.addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const text = await file.text();
  const parsed = parseCsvTextToContacts(text);
  e.target.value = "";

  if (parsed.length === 0) {
    if (outreachErrorBar) {
      outreachErrorBar.hidden = false;
      outreachErrorBar.textContent = "No contacts found in uploaded CSV.";
    }
    return;
  }
  if (outreachErrorBar) outreachErrorBar.hidden = true;

  const listId = outreachListDropdown?.getValue() || "all";
  chrome.runtime.sendMessage(
    {
      type: "ADD_CONTACTS_MANUAL_OR_CSV",
      targetListId: listId.startsWith("list:") ? listId : "",
      targetTabId: listId.startsWith("tab:") ? listId.slice(4) : currentScrapeTabId,
      contacts: parsed,
    },
    (res) => {
      if (res?.ok) {
        flashButtonLabel(outreachUploadBtn, `+${res.added}`);
        chrome.runtime.sendMessage({ type: "GET_OUTREACH_STATE" }, renderOutreachState);
      }
    }
  );
});

function renderOutreachState(data) {
  if (!data) return;

  const lists = data.lists || [{ id: "all", name: "All Contacts", count: 0 }];
  const selectedVal = data.selectedListId || outreachListDropdown?.getValue() || "all";
  outreachListDropdown?.setOptions(
    lists.map((l) => ({
      value: l.id,
      label: l.name,
      badge: `${l.count || 0}`,
    })),
    selectedVal
  );

  const chosenListObj = lists.find((l) => l.id === selectedVal) || lists[0];
  lastOutreachListCount = chosenListObj?.count || 0;
  updateTopCounter();

  if (dailySentBadge) {
    const cap = data.dailyCap || currentSettings.outreachDailyCap || 80;
    dailySentBadge.textContent = `${data.dailySentCount || 0} / ${cap} sent today`;
  }

  if (data.platform && data.platform !== currentPlatform) {
    setPlatform(data.platform);
  }

  const isPaused = Boolean(data.isPaused);
  const isActive = data.status === "running" || data.status === "paused";
  if (sendOutreachBtn) {
    sendOutreachBtn.hidden = isActive;
    sendOutreachBtn.disabled = isActive;
  }
  if (pauseOutreachBtn) {
    pauseOutreachBtn.hidden = !isActive || isPaused;
  }
  if (resumeOutreachBtn) {
    resumeOutreachBtn.hidden = !isActive || !isPaused;
  }
  if (stopOutreachBtn) {
    stopOutreachBtn.hidden = !isActive;
  }

  if (outreachStatusDot) {
    outreachStatusDot.className = `status-dot ${
      data.errorText ? "error" : isPaused ? "warning" : isActive ? "running" : "ready"
    }`;
  }

  if (outreachStatusBar) {
    outreachStatusBar.textContent = data.statusText || "Ready to send outreach.";
  }

  if (outreachErrorBar) {
    if (data.errorText) {
      outreachErrorBar.hidden = false;
      outreachErrorBar.textContent = data.errorText;
    } else {
      outreachErrorBar.hidden = true;
      outreachErrorBar.textContent = "";
    }
  }

  const logs = data.logs || [];
  if (logCountIndicator) {
    logCountIndicator.textContent = `${logs.length} entries`;
  }

  if (logEmptyState && logCard && logList) {
    if (logs.length === 0) {
      logEmptyState.hidden = false;
      logCard.hidden = true;
    } else {
      logEmptyState.hidden = true;
      logCard.hidden = false;
      logList.innerHTML = "";

      for (const log of logs) {
        const item = document.createElement("div");
        item.className = `log-item ${log.status || "queued"}`;

        const left = document.createElement("div");
        left.className = "log-left";

        const dot = document.createElement("span");
        dot.className = "log-dot";

        const text = document.createElement("span");
        text.className = "log-text";
        text.textContent = log.text;

        left.append(dot, text);

        const time = document.createElement("span");
        time.className = "log-time";
        time.textContent = log.timestamp || "";

        item.append(left, time);
        logList.appendChild(item);
      }
    }
  }
}

sendOutreachBtn?.addEventListener("click", async () => {
  const listId = outreachListDropdown?.getValue() || "all";
  const subject = outreachSubject?.value || "";
  const message = outreachMessage?.value || "";

  if (currentPlatform === "email" && !subject.trim()) {
    if (outreachErrorBar) {
      outreachErrorBar.hidden = false;
      outreachErrorBar.textContent = "Please enter an email subject.";
    }
    return;
  }

  if (!message.trim()) {
    if (outreachErrorBar) {
      outreachErrorBar.hidden = false;
      outreachErrorBar.textContent = "Please enter a message.";
    }
    return;
  }

  if (outreachErrorBar) outreachErrorBar.hidden = true;

  let windowId = null;
  try {
    const win = await chrome.windows.getCurrent();
    windowId = win?.id || null;
  } catch {
    // ignore
  }

  chrome.runtime.sendMessage({
    type: "START_OUTREACH",
    platform: currentPlatform,
    listId,
    subject,
    message,
    windowId,
  });
});

pauseOutreachBtn?.addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "PAUSE_TASK", mode: "outreach" });
});

resumeOutreachBtn?.addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "RESUME_TASK", mode: "outreach" });
});

stopOutreachBtn?.addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "STOP_OUTREACH" });
});

clearLogBtn?.addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "CLEAR_OUTREACH_LOG" });
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === "SCRAPE_STATE") {
    renderScrapeState(msg.payload);
  }
  if (msg?.type === "OUTREACH_STATE") {
    renderOutreachState(msg.payload);
  }
});

chrome.runtime.sendMessage({ type: "GET_STATE" }, (res) => {
  if (res) renderScrapeState(res);
});

chrome.runtime.sendMessage({ type: "GET_OUTREACH_STATE" }, (res) => {
  if (res) renderOutreachState(res);
});
