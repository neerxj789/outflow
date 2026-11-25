// --- Theme Management (Single Active SVG Icon Only) ---
const themeToggleBtn = document.getElementById("theme-toggle");

const SUN_SVG = `<svg class="svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>`;
const MOON_SVG = `<svg class="svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`;

function applyTheme(theme) {
  const isLight = theme === "light";
  document.body.classList.toggle("light", isLight);
  if (themeToggleBtn) {
    // Show Sun in dark mode (switch to light), Moon in light mode (switch to dark)
    themeToggleBtn.innerHTML = isLight ? MOON_SVG : SUN_SVG;
    themeToggleBtn.title = isLight ? "Switch to Dark Theme" : "Switch to Light Theme";
  }
}

chrome.storage.local.get(["sidebarTheme"], (data) => {
  applyTheme(data.sidebarTheme || "dark");
});

themeToggleBtn?.addEventListener("click", () => {
  const isLight = document.body.classList.contains("light");
  const nextTheme = isLight ? "dark" : "light";
  applyTheme(nextTheme);
  chrome.storage.local.set({ sidebarTheme: nextTheme });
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

// --- Custom Dropdown Component (Replaces Native Select) ---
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
  if (!insideWrap) {
    closeAllDropdowns();
  }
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

// --- Tab Navigation (Scrape & Outreach) ---
const navTabs = Array.from(document.querySelectorAll(".nav-btn"));
const viewScrape = document.getElementById("view-scrape");
const viewOutreach = document.getElementById("view-outreach");

function switchSideTab(tabName) {
  closeAllDropdowns();
  navTabs.forEach((btn) => {
    const active = btn.dataset.tab === tabName;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", String(active));
  });
  if (viewScrape) viewScrape.hidden = tabName !== "scrape";
  if (viewOutreach) viewOutreach.hidden = tabName !== "outreach";
}

navTabs.forEach((btn) => {
  btn.addEventListener("click", () => switchSideTab(btn.dataset.tab));
});

// --- Scraper UI Elements ---
const counterEl = document.getElementById("counter");
const outflowUrlInput = document.getElementById("outflow-url");
const scanLinksCheckbox = document.getElementById("scan-links");
const startBtn = document.getElementById("start-btn");
const stopBtn = document.getElementById("stop-btn");
const clearBtn = document.getElementById("clear-btn");
const statusBar = document.getElementById("status-bar");
const scrapeStatusDot = document.getElementById("scrape-status-dot");
const errorBar = document.getElementById("error-bar");
const pageIndicator = document.getElementById("page-indicator");
const emptyState = document.getElementById("empty-state");
const leadsListEl = document.getElementById("leads-list");
const selectAllWrap = document.getElementById("select-all-wrap");
const selectAllCheckbox = document.getElementById("select-all-leads");
const scrapeFooter = document.getElementById("scrape-footer");

// Scrape Tabs Strip & Creator
const scrapeTabsStrip = document.getElementById("scrape-tabs-strip");
const createScrapeTabBtn = document.getElementById("create-scrape-tab-btn");
const newScrapeTabBox = document.getElementById("new-scrape-tab-box");
const newScrapeTabNameInput = document.getElementById("new-scrape-tab-name");
const saveScrapeTabBtn = document.getElementById("save-scrape-tab-btn");
const cancelScrapeTabBtn = document.getElementById("cancel-scrape-tab-btn");

// Manual Add & CSV Upload in Scrape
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

// Selection Bulk Bar -> Add to List
const selectionBar = document.getElementById("selection-bar");
const selectionCountLabel = document.getElementById("selection-count-label");
const assignNewListInput = document.getElementById("assign-new-list-input");
const assignListBtn = document.getElementById("assign-list-btn");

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
const selectedLeadIds = new Set();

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
  const visibleIds = new Set(currentLeads.map((l) => l.id));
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
      currentLeads.length > 0 && count === currentLeads.length;
    selectAllCheckbox.indeterminate =
      count > 0 && count < currentLeads.length;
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
  allBtn.innerHTML = `<span>All Contacts</span><span class="tab-count">${allLeadsCount || 0}</span>`;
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

    if ((scrapeTabs || []).length > 1) {
      const closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "tab-pill-close";
      closeBtn.title = `Remove ${t.name}`;
      closeBtn.innerHTML = `<svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;
      closeBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        chrome.runtime.sendMessage({ type: "DELETE_SCRAPE_TAB", tabId: t.id });
      });
      pill.appendChild(closeBtn);
    }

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
  const maxLeads = data.maxLeads || 200;

  renderScrapeTabsStrip(
    data.scrapeTabs || [],
    currentScrapeTabId,
    data.allLeadsCount ?? currentLeads.length
  );

  if (counterEl) {
    counterEl.textContent =
      currentScrapeTabId === "all"
        ? `${currentLeads.length} total`
        : `${data.activeTabLeadCount ?? currentLeads.length} / ${maxLeads}`;
  }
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
  if (startBtn) startBtn.hidden = running;
  if (stopBtn) stopBtn.hidden = !running;

  if (scrapeStatusDot) {
    scrapeStatusDot.className = `status-dot ${
      data.errorText ? "error" : running ? "running" : "ready"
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
  if (emptyState) emptyState.hidden = hasLeads;
  if (leadsListEl) leadsListEl.hidden = !hasLeads;
  if (selectAllWrap) selectAllWrap.hidden = !hasLeads;
  if (scrapeFooter) scrapeFooter.hidden = !hasLeads;

  if (copyCsvBtn) copyCsvBtn.disabled = !hasLeads;
  if (downloadCsvBtn) downloadCsvBtn.disabled = !hasLeads;
  if (sendOutflowBtn) sendOutflowBtn.disabled = !hasLeads;
  if (moveOutreachBtn) moveOutreachBtn.disabled = !hasLeads;

  if (leadsListEl) {
    leadsListEl.innerHTML = "";
    for (const lead of currentLeads) {
      const li = document.createElement("li");
      const isSelected = selectedLeadIds.has(lead.id);
      li.className = `contact-item${isSelected ? " is-selected" : ""}`;

      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.className = "custom-checkbox";
      cb.checked = isSelected;
      cb.addEventListener("change", () => {
        if (cb.checked) selectedLeadIds.add(lead.id);
        else selectedLeadIds.delete(lead.id);
        li.classList.toggle("is-selected", cb.checked);
        updateSelectionBar();
      });

      const info = document.createElement("div");
      info.className = "contact-info";

      const nameDiv = document.createElement("div");
      nameDiv.className = "contact-name";
      nameDiv.textContent = lead.name || lead.number || lead.email || "Unnamed Contact";
      nameDiv.title = nameDiv.textContent;

      const subDiv = document.createElement("div");
      subDiv.className = "contact-sub";

      const parts = [];
      if (lead.number) parts.push(lead.number);
      if (lead.email) parts.push(lead.email);

      if (parts.length > 0) {
        subDiv.appendChild(document.createTextNode(parts.join(" · ")));
      }
      if (lead.sourceLink) {
        if (parts.length > 0) {
          subDiv.appendChild(document.createTextNode(" · "));
        }
        const a = document.createElement("a");
        a.href = lead.sourceLink;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.textContent = lead.sourceLink.replace(/^https?:\/\/(www\.)?/, "");
        a.title = lead.sourceLink;
        subDiv.appendChild(a);
      }
      if (!lead.number && !lead.email && !lead.sourceLink) {
        subDiv.textContent = "No contact details";
      }

      info.append(nameDiv, subDiv);

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "remove-btn";
      delBtn.title = "Remove contact";
      delBtn.innerHTML = `<svg class="svg-icon-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;
      delBtn.addEventListener("click", () => {
        selectedLeadIds.delete(lead.id);
        chrome.runtime.sendMessage({ type: "REMOVE_LEAD", id: lead.id });
      });

      li.append(cb, info, delBtn);
      leadsListEl.appendChild(li);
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

// --- Manual Add Contact & CSV Upload (Scrape Section) ---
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
  if (selectAllCheckbox.checked) {
    currentLeads.forEach((l) => selectedLeadIds.add(l.id));
  } else {
    selectedLeadIds.clear();
  }
  const boxes = leadsListEl?.querySelectorAll('input[type="checkbox"]') || [];
  boxes.forEach((b) => {
    b.checked = selectAllCheckbox.checked;
    b.closest(".contact-item")?.classList.toggle("is-selected", b.checked);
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

startBtn?.addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "START_SCRAPE" });
});

stopBtn?.addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "STOP_SCRAPE" });
});

clearBtn?.addEventListener("click", () => {
  selectedLeadIds.clear();
  chrome.runtime.sendMessage({ type: "CLEAR_LEADS" });
});

copyCsvBtn?.addEventListener("click", async () => {
  if (currentLeads.length === 0) return;
  try {
    await navigator.clipboard.writeText(toCsv(currentLeads));
    if (statusBar) statusBar.textContent = `Copied ${currentLeads.length} leads as CSV.`;
    flashButtonLabel(copyCsvBtn, "Copied!");
  } catch {
    if (errorBar) {
      errorBar.hidden = false;
      errorBar.textContent = "Clipboard permission denied.";
    }
  }
});

downloadCsvBtn?.addEventListener("click", () => {
  if (currentLeads.length === 0) return;
  const blob = new Blob([toCsv(currentLeads)], {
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
  if (currentLeads.length === 0) return;
  const targetUrl = (outflowUrlInput?.value || "").trim();
  chrome.runtime.sendMessage(
    { type: "SEND_TO_OUTFLOW", outflowUrl: targetUrl },
    (res) => {
      if (res?.ok) {
        if (statusBar) statusBar.textContent = `Sent ${res.count || currentLeads.length} leads to Outflow.`;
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
const stopOutreachBtn = document.getElementById("stop-outreach-btn");
const clearLogBtn = document.getElementById("clear-log-btn");
const outreachStatusBar = document.getElementById("outreach-status-bar");
const outreachStatusDot = document.getElementById("outreach-status-dot");
const outreachErrorBar = document.getElementById("outreach-error-bar");

const logCountIndicator = document.getElementById("log-count-indicator");
const logEmptyState = document.getElementById("log-empty-state");
const logList = document.getElementById("log-list");

let currentPlatform = "whatsapp";

const PRESETS = {
  "creative-design": {
    name: "Creative Design & Video Pitch",
    subject: "Creative design & video production support for {{name}}",
    message:
      "Hi {{name}}, love your brand work. I'm a creative designer running a small team that helps businesses & agencies behind the scenes with high-end graphic design, video editing, and motion content. Would you be open to collaborating if you ever have overflow client projects?",
  },
  "digital-marketing": {
    name: "Digital Marketing & Growth",
    subject: "Quick growth observation for {{name}}",
    message:
      "Hi {{name}}, noticed your business while looking into top players in your niche. We recently helped a similar company scale their inbound leads through targeted creative content. Would you be open to a quick 2-minute overview of what we found?",
  },
  "agency-overflow": {
    name: "Agency Freelance Overflow",
    subject: "Reliable white-label production for {{name}}",
    message:
      "Hey {{name}}, are you currently taking on new clients or looking for reliable white-label creative support to handle production tasks? We work quietly behind the scenes so agencies can scale without hiring full-time.",
  },
  "b2b-intro": {
    name: "B2B Partnership Intro",
    subject: "Synergy & introduction with {{name}}",
    message:
      "Hello {{name}}, reaching out directly to introduce our services and explore if there's any synergy between our production capabilities and your upcoming quarterly goals. Would love to share a quick preview if you're open to it!",
  },
  "quick-followup": {
    name: "Casual Check-In / Follow Up",
    subject: "Following up on our note to {{name}}",
    message:
      "Hi {{name}}, wanted to quickly check back in on this. Let me know if this is relevant for your team right now, or if there's someone else on your team I should connect with.",
  },
};

const outreachListDropdown = createCustomDropdown(
  document.getElementById("outreach-list-dropdown"),
  {
    onChange: (val) => {
      chrome.runtime.sendMessage({ type: "SET_SELECTED_LIST", listId: val });
    },
  }
);

const outreachTemplateDropdown = createCustomDropdown(
  document.getElementById("outreach-template-dropdown"),
  {
    onChange: (key) => {
      if (PRESETS[key]) {
        if (outreachSubject) outreachSubject.value = PRESETS[key].subject;
        if (outreachMessage) outreachMessage.value = PRESETS[key].message;
      }
    },
  }
);

outreachTemplateDropdown?.setOptions(
  [
    ...Object.entries(PRESETS).map(([id, p]) => ({ value: id, label: p.name })),
    { value: "custom", label: "Custom Template" },
  ],
  "creative-design"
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

// --- Outreach State Renderer ---
function renderOutreachState(data) {
  if (!data) return;

  const lists = data.lists || [{ id: "all", name: "All Contacts", count: 0 }];
  outreachListDropdown?.setOptions(
    lists.map((l) => ({
      value: l.id,
      label: l.name,
      badge: `${l.count || 0}`,
    })),
    data.selectedListId || outreachListDropdown?.getValue() || "all"
  );

  if (data.platform && data.platform !== currentPlatform) {
    setPlatform(data.platform);
  }

  const isRunning = data.status === "running";
  if (sendOutreachBtn) {
    sendOutreachBtn.hidden = isRunning;
    sendOutreachBtn.disabled = isRunning;
  }
  if (stopOutreachBtn) {
    stopOutreachBtn.hidden = !isRunning;
  }

  if (outreachStatusDot) {
    outreachStatusDot.className = `status-dot ${
      data.errorText ? "error" : isRunning ? "running" : "ready"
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

  if (logEmptyState && logList) {
    if (logs.length === 0) {
      logEmptyState.hidden = false;
      logList.hidden = true;
    } else {
      logEmptyState.hidden = true;
      logList.hidden = false;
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

sendOutreachBtn?.addEventListener("click", () => {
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

  chrome.runtime.sendMessage({
    type: "START_OUTREACH",
    platform: currentPlatform,
    listId,
    subject,
    message,
  });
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

if (outreachMessage && !outreachMessage.value) {
  outreachMessage.value = PRESETS["creative-design"].message;
}
if (outreachSubject && !outreachSubject.value) {
  outreachSubject.value = PRESETS["creative-design"].subject;
}
