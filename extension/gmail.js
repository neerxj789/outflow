(() => {
  if (window.__OUTFLOW_GMAIL_HANDLER__) {
    try {
      chrome.runtime.onMessage.removeListener(window.__OUTFLOW_GMAIL_HANDLER__);
    } catch {
      // ignore stale listener cleanup errors
    }
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function cleanText(str) {
    return (str || "").replace(/\s+/g, " ").trim();
  }

  function isVisible(el) {
    if (!el || !el.isConnected) return false;
    const style = window.getComputedStyle(el);
    if (
      style.display === "none" ||
      style.visibility === "hidden" ||
      Number(style.opacity) === 0
    ) {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function triggerRealClick(el) {
    if (!el) return;
    try {
      el.scrollIntoView({ block: "nearest", inline: "nearest" });
    } catch {
      // ignore
    }
    const opts = { bubbles: true, cancelable: true, view: window };
    try {
      el.dispatchEvent(new PointerEvent("pointerdown", opts));
      el.dispatchEvent(new MouseEvent("mousedown", opts));
      el.dispatchEvent(new PointerEvent("pointerup", opts));
      el.dispatchEvent(new MouseEvent("mouseup", opts));
    } catch {
      // ignore
    }
    el.click();
  }

  function findComposeButton({ allowHidden = false } = {}) {
    const selectors = [
      'div[role="button"][gh="cm"]',
      '[gh="cm"]',
      '.T-I.T-I-KE.L3',
      '.aic div[role="button"]',
      '.aic [role="button"]',
      'div[role="button"][aria-label*="Compose" i]',
      'button[aria-label*="Compose" i]',
      'div[role="button"][data-tooltip*="Compose" i]',
      'div[role="navigation"] div[role="button"]',
    ];

    for (const sel of selectors) {
      const matches = Array.from(document.querySelectorAll(sel));
      for (const el of matches) {
        if (!allowHidden && !isVisible(el)) continue;
        const text = cleanText(el.innerText);
        const aria = cleanText(el.getAttribute("aria-label") || "");
        const tooltip = cleanText(el.getAttribute("data-tooltip") || "");
        if (
          el.getAttribute("gh") === "cm" ||
          el.classList.contains("T-I-KE") ||
          el.closest(".aic") ||
          /\bcompose\b/i.test(text) ||
          /\bcompose\b/i.test(aria) ||
          /\bcompose\b/i.test(tooltip)
        ) {
          return el;
        }
      }
    }

    const allButtons = Array.from(
      document.querySelectorAll('div[role="button"], button')
    );
    for (const btn of allButtons) {
      if (!allowHidden && !isVisible(btn)) continue;
      const text = cleanText(btn.innerText);
      const aria = cleanText(btn.getAttribute("aria-label") || "");
      const tooltip = cleanText(btn.getAttribute("data-tooltip") || "");
      if (
        /^compose$/i.test(text) ||
        /^compose\b/i.test(aria) ||
        /^compose\b/i.test(tooltip)
      ) {
        return btn;
      }
    }

    return null;
  }

  function dismissGmailPopups() {
    const dialogs = Array.from(
      document.querySelectorAll(
        'div[role="dialog"], div[role="alertdialog"], .b8.UC'
      )
    ).filter(isVisible);

    for (const dlg of dialogs) {
      if (
        dlg.querySelector(
          'input[name="subjectbox"], input[aria-label="Subject"], input[placeholder="Subject"]'
        )
      ) {
        continue;
      }
      const buttons = Array.from(
        dlg.querySelectorAll('button, div[role="button"]')
      ).filter(isVisible);
      for (const btn of buttons) {
        const txt = cleanText(btn.innerText).toLowerCase();
        const aria = cleanText(btn.getAttribute("aria-label") || "").toLowerCase();
        if (
          /^(got it|no thanks|dismiss|close|remind me later|skip|not now|ok)$/i.test(
            txt
          ) ||
          /^(close|dismiss)$/i.test(aria)
        ) {
          triggerRealClick(btn);
          return true;
        }
      }
    }
    return false;
  }

  function checkGmailReady() {
    dismissGmailPopups();
    const url = window.location.href;
    const bodyText = (document.body?.innerText || "").toLowerCase();

    if (
      url.includes("accounts.google.com") ||
      bodyText.includes("sign in to continue to gmail") ||
      Boolean(document.querySelector('input[type="password"]'))
    ) {
      return {
        ready: false,
        needsLogin: true,
        detail: "Google sign-in screen visible",
      };
    }

    const visibleCompose = findComposeButton({ allowHidden: false });
    if (visibleCompose) {
      return {
        ready: true,
        needsLogin: false,
        detail: "Gmail Compose trigger visible",
      };
    }

    const mainPane = document.querySelector('div[role="main"], [role="main"]');
    const searchBox = document.querySelector(
      'input[aria-label*="Search mail" i], form[role="search"] input'
    );
    const navInbox = document.querySelector(
      'div[role="navigation"] a[href*="#inbox"], [aria-label*="Inbox" i]'
    );
    const mountedCompose = findComposeButton({ allowHidden: true });

    if (
      (mainPane && isVisible(mainPane)) ||
      (searchBox && isVisible(searchBox)) ||
      (navInbox && isVisible(navInbox)) ||
      mountedCompose
    ) {
      return {
        ready: true,
        needsLogin: false,
        detail: "Gmail inbox workspace mounted",
      };
    }

    const loadingEl = document.querySelector("#loading");
    const isLoadingSplash = Boolean(
      (loadingEl && isVisible(loadingEl)) ||
        (bodyText.includes("loading") && !mainPane)
    );

    return {
      ready: false,
      needsLogin: false,
      loading: isLoadingSplash,
      detail: isLoadingSplash
        ? "Gmail initial load in progress"
        : "Waiting for Gmail workspace elements",
    };
  }

  function getVisibleComposeDialogs() {
    const subjectInputs = Array.from(
      document.querySelectorAll(
        'input[name="subjectbox"], input[aria-label="Subject"], input[placeholder="Subject"]'
      )
    ).filter(isVisible);

    const dialogs = [];
    for (const subjectInput of subjectInputs) {
      let container = subjectInput.parentElement;
      let resolved = null;
      while (container && container !== document.body) {
        const rect = container.getBoundingClientRect();
        const hasBody = Boolean(
          container.querySelector(
            'div[role="textbox"][aria-label*="Message Body" i], div[contenteditable="true"][g_editable="true"], div[role="textbox"][contenteditable="true"]'
          )
        );
        const hasSend = Boolean(findSendButtonInside(container));
        if (hasBody && hasSend && rect.width > 180 && rect.height > 140) {
          resolved = container;
          break;
        }
        container = container.parentElement;
      }
      if (!resolved) {
        resolved =
          subjectInput.closest('div[role="dialog"], .nH.Hd, .AD') ||
          subjectInput.parentElement;
      }
      if (resolved && !dialogs.includes(resolved)) {
        dialogs.push(resolved);
      }
    }
    return dialogs;
  }

  async function waitForNewComposeDialog(beforeCount, polls = 14) {
    for (let i = 0; i < polls; i++) {
      await sleep(220);
      const currentDialogs = getVisibleComposeDialogs();
      if (currentDialogs.length > beforeCount) {
        return currentDialogs[currentDialogs.length - 1];
      }
      if (currentDialogs.length > 0 && i >= 6) {
        return currentDialogs[currentDialogs.length - 1];
      }
    }
    return null;
  }

  async function openNewComposeDialog() {
    const beforeCount = getVisibleComposeDialogs().length;

    // 1. Direct visible Compose button
    let composeBtn = findComposeButton({ allowHidden: false });
    if (composeBtn) {
      triggerRealClick(composeBtn);
      const dlg = await waitForNewComposeDialog(beforeCount, 12);
      if (dlg) return dlg;
    }

    // 2. Side Panel / narrow viewport may collapse the left navigation drawer: expand Main Menu first
    const mainMenuBtn = document.querySelector(
      '[aria-label*="Main menu" i][role="button"], button[aria-label*="Main menu" i]'
    );
    if (mainMenuBtn && isVisible(mainMenuBtn)) {
      const expanded = mainMenuBtn.getAttribute("aria-expanded");
      if (expanded === "false" || !composeBtn) {
        triggerRealClick(mainMenuBtn);
        await sleep(400);
        composeBtn = findComposeButton({ allowHidden: false });
        if (composeBtn) {
          triggerRealClick(composeBtn);
          const dlg = await waitForNewComposeDialog(beforeCount, 12);
          if (dlg) return dlg;
        }
      }
    }

    // 3. Mounted (hidden/compact) Compose button direct click
    const mountedBtn = findComposeButton({ allowHidden: true });
    if (mountedBtn) {
      triggerRealClick(mountedBtn);
      const dlg = await waitForNewComposeDialog(beforeCount, 10);
      if (dlg) return dlg;
    }

    // 4. Gmail shortcut 'c' on active workspace (zero reload)
    const activeEl = document.activeElement;
    if (activeEl && typeof activeEl.blur === "function") {
      activeEl.blur();
    }
    const target =
      document.querySelector('div[role="main"]') || document.body || document;
    for (const evtType of ["keydown", "keypress", "keyup"]) {
      target.dispatchEvent(
        new KeyboardEvent(evtType, {
          key: "c",
          code: "KeyC",
          keyCode: 67,
          which: 67,
          bubbles: true,
        })
      );
    }
    const shortcutDlg = await waitForNewComposeDialog(beforeCount, 10);
    if (shortcutDlg) return shortcutDlg;

    // 5. Pure SPA hash change (?compose=new) — opens floating compose modal without reloading page
    const rawHash = window.location.hash || "#inbox";
    const baseHash = rawHash.split("?")[0] || "#inbox";
    if (!rawHash.includes("compose=new")) {
      window.location.hash = `${baseHash}?compose=new`;
      const hashDlg = await waitForNewComposeDialog(beforeCount, 14);
      if (hashDlg) return hashDlg;
    }

    const fallbackDialogs = getVisibleComposeDialogs();
    return fallbackDialogs.length > 0
      ? fallbackDialogs[fallbackDialogs.length - 1]
      : null;
  }

  function findToInputInside(root) {
    if (!root) return null;
    const selectors = [
      'input[aria-label*="To recipients" i]',
      'input[aria-label="To"]',
      'input[aria-label*="To" i]',
      'input[peoplekit-id]',
      'textarea[name="to"]',
      'input[role="combobox"]',
      'div[name="to"] input',
    ];
    for (const sel of selectors) {
      const candidates = Array.from(root.querySelectorAll(sel)).filter(isVisible);
      if (candidates.length > 0) {
        return candidates[0];
      }
    }
    return null;
  }

  function findSubjectInputInside(root) {
    if (!root) return null;
    const selectors = [
      'input[name="subjectbox"]',
      'input[aria-label="Subject"]',
      'input[placeholder="Subject"]',
    ];
    for (const sel of selectors) {
      const el = root.querySelector(sel);
      if (el && isVisible(el)) return el;
    }
    return null;
  }

  function findBodyBoxInside(root) {
    if (!root) return null;
    const selectors = [
      'div[role="textbox"][aria-label*="Message Body" i]',
      'div[contenteditable="true"][aria-label*="Message Body" i]',
      'div[contenteditable="true"][g_editable="true"]',
      'div[role="textbox"][contenteditable="true"]',
    ];
    for (const sel of selectors) {
      const candidates = Array.from(root.querySelectorAll(sel)).filter(isVisible);
      if (candidates.length > 0) {
        candidates.sort(
          (a, b) =>
            b.getBoundingClientRect().height - a.getBoundingClientRect().height
        );
        return candidates[0];
      }
    }
    return null;
  }

  function findSendButtonInside(root) {
    if (!root) return null;
    const candidates = Array.from(
      root.querySelectorAll('div[role="button"], button')
    ).filter(isVisible);

    for (const btn of candidates) {
      const aria = cleanText(btn.getAttribute("aria-label") || "");
      const tooltip = cleanText(btn.getAttribute("data-tooltip") || "");
      const text = cleanText(btn.innerText);

      if (
        /more send options|schedule send/i.test(aria) ||
        /more send options|schedule send/i.test(tooltip)
      ) {
        continue;
      }

      if (
        btn.classList.contains("aoO") ||
        /^send(\s*\(.*\))?$/i.test(text) ||
        /^send\b/i.test(aria) ||
        /^send\b/i.test(tooltip)
      ) {
        return btn;
      }
    }
    return null;
  }

  function findDiscardButtonInside(root) {
    if (!root) return null;
    const candidates = Array.from(
      root.querySelectorAll('div[role="button"], button')
    ).filter(isVisible);
    for (const btn of candidates) {
      const aria = cleanText(btn.getAttribute("aria-label") || "");
      const tooltip = cleanText(btn.getAttribute("data-tooltip") || "");
      if (/discard draft/i.test(aria) || /discard draft/i.test(tooltip)) {
        return btn;
      }
    }
    return null;
  }

  function setNativeInputValue(inputEl, value) {
    inputEl.focus();
    const proto =
      inputEl.tagName === "TEXTAREA"
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(proto, "value");
    if (descriptor && descriptor.set) {
      descriptor.set.call(inputEl, value);
    } else {
      inputEl.value = value;
    }
    inputEl.dispatchEvent(new Event("input", { bubbles: true }));
    inputEl.dispatchEvent(new Event("change", { bubbles: true }));
  }

  async function fillToRecipient(root, emailAddr) {
    const toArea = Array.from(root.querySelectorAll("div, tr, span")).find(
      (el) => isVisible(el) && /^to$/i.test(cleanText(el.textContent))
    );
    if (toArea) {
      triggerRealClick(toArea);
      await sleep(120);
    }

    const toInput = findToInputInside(root);
    if (!toInput) {
      return false;
    }

    triggerRealClick(toInput);
    toInput.focus();
    await sleep(100);

    setNativeInputValue(toInput, emailAddr);
    await sleep(160);

    for (const key of ["Enter", "Tab"]) {
      toInput.dispatchEvent(
        new KeyboardEvent("keydown", {
          key,
          code: key,
          keyCode: key === "Enter" ? 13 : 9,
          which: key === "Enter" ? 13 : 9,
          bubbles: true,
        })
      );
      toInput.dispatchEvent(
        new KeyboardEvent("keyup", {
          key,
          code: key,
          keyCode: key === "Enter" ? 13 : 9,
          which: key === "Enter" ? 13 : 9,
          bubbles: true,
        })
      );
      await sleep(120);
    }

    return true;
  }

  async function fillBodyText(bodyBox, text) {
    triggerRealClick(bodyBox);
    bodyBox.focus();
    await sleep(100);

    try {
      const sel = window.getSelection();
      const range = document.createRange();
      range.setStart(bodyBox, 0);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    } catch {
      // ignore caret placement errors
    }

    const lines = String(text || "").split("\n");
    for (let i = 0; i < lines.length; i++) {
      if (lines[i]) {
        document.execCommand("insertText", false, lines[i]);
      }
      if (i < lines.length - 1) {
        document.execCommand("insertLineBreak");
      }
    }

    bodyBox.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function checkGmailErrorDialog() {
    const dialogs = Array.from(
      document.querySelectorAll('div[role="alertdialog"], div[role="dialog"]')
    ).filter(isVisible);

    for (const dlg of dialogs) {
      if (dlg.querySelector('input[name="subjectbox"]')) continue;
      const txt = cleanText(dlg.innerText).toLowerCase();
      if (
        txt.includes("not recognized") ||
        txt.includes("invalid") ||
        txt.includes("please specify at least one recipient") ||
        txt.includes("error")
      ) {
        const okBtn = Array.from(
          dlg.querySelectorAll('button, div[role="button"]')
        ).find((b) => /^(ok|close|dismiss)$/i.test(cleanText(b.innerText)));
        if (okBtn) triggerRealClick(okBtn);
        return cleanText(dlg.innerText);
      }
    }
    return "";
  }

  async function composeAndSendEmail({ to, subject, body }) {
    dismissGmailPopups();

    const composeRoot = await openNewComposeDialog();
    if (!composeRoot) {
      return { ok: false, error: "Could not open New Message compose dialog in Gmail" };
    }

    await sleep(250);

    const toFilled = await fillToRecipient(composeRoot, to);
    if (!toFilled) {
      return { ok: false, error: "To field not found in compose window" };
    }

    const subjectInput = findSubjectInputInside(composeRoot);
    if (!subjectInput) {
      return { ok: false, error: "Subject field not found" };
    }
    triggerRealClick(subjectInput);
    setNativeInputValue(subjectInput, subject || "");
    await sleep(180);

    const bodyBox = findBodyBoxInside(composeRoot);
    if (!bodyBox) {
      return { ok: false, error: "Message body box not found" };
    }
    await fillBodyText(bodyBox, body || "");
    await sleep(300);

    const sendBtn = findSendButtonInside(composeRoot);
    if (!sendBtn) {
      return { ok: false, error: "Send button not found" };
    }

    triggerRealClick(sendBtn);

    for (let i = 0; i < 16; i++) {
      await sleep(300);
      const errMsg = checkGmailErrorDialog();
      if (errMsg) {
        const discardBtn = findDiscardButtonInside(composeRoot);
        if (discardBtn) triggerRealClick(discardBtn);
        return { ok: false, error: errMsg.slice(0, 80) };
      }

      if (!document.contains(composeRoot) || !isVisible(composeRoot)) {
        return { ok: true };
      }

      const pageText = (document.body?.innerText || "").toLowerCase();
      if (pageText.includes("message sent")) {
        return { ok: true };
      }
    }

    if (!document.contains(composeRoot) || !isVisible(composeRoot)) {
      return { ok: true };
    }

    return { ok: true };
  }

  const messageHandler = (msg, _sender, sendResponse) => {
    if (!msg || typeof msg !== "object") return;

    if (msg.type === "PING_GMAIL") {
      sendResponse({ ok: true });
      return;
    }

    if (msg.type === "CHECK_GMAIL_READY") {
      sendResponse(checkGmailReady());
      return;
    }

    if (msg.type === "COMPOSE_AND_SEND_EMAIL") {
      composeAndSendEmail({
        to: msg.to || "",
        subject: msg.subject || "",
        body: msg.body || "",
      })
        .then(sendResponse)
        .catch((err) =>
          sendResponse({
            ok: false,
            error: err?.message || "Gmail automation error",
          })
        );
      return true;
    }
  };

  window.__OUTFLOW_GMAIL_HANDLER__ = messageHandler;
  window.__OUTFLOW_GMAIL_LOADED__ = true;
  chrome.runtime.onMessage.addListener(messageHandler);
})();
