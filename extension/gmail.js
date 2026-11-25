(() => {
  if (window.__OUTFLOW_GMAIL_LOADED__) return;
  window.__OUTFLOW_GMAIL_LOADED__ = true;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function cleanText(str) {
    return (str || "").replace(/\s+/g, " ").trim();
  }

  function isVisible(el) {
    if (!el) return false;
    const rect = el.getBoundingClientRect();
    const style = window.getComputedStyle(el);
    return (
      rect.width > 0 &&
      rect.height > 0 &&
      style.display !== "none" &&
      style.visibility !== "hidden"
    );
  }

  function findComposeButton() {
    const selectors = [
      'div[role="button"][gh="cm"]',
      '.aic div[role="button"]',
      'div[role="navigation"] div[role="button"]',
    ];

    for (const sel of selectors) {
      const matches = Array.from(document.querySelectorAll(sel));
      for (const el of matches) {
        if (!isVisible(el)) continue;
        if (/^compose$/i.test(cleanText(el.innerText)) || el.getAttribute("gh") === "cm") {
          return el;
        }
      }
    }

    // Fallback: any visible role=button in the top-left sidebar labeled Compose
    const allButtons = Array.from(document.querySelectorAll('div[role="button"], button'));
    for (const btn of allButtons) {
      if (!isVisible(btn)) continue;
      const rect = btn.getBoundingClientRect();
      if (rect.left < 320 && rect.top < 280 && /^compose$/i.test(cleanText(btn.innerText))) {
        return btn;
      }
    }

    return null;
  }

  function checkGmailReady() {
    const url = window.location.href;
    const bodyText = (document.body?.innerText || "").toLowerCase();

    if (
      url.includes("accounts.google.com") ||
      bodyText.includes("sign in to continue to gmail")
    ) {
      return { ready: false, needsLogin: true };
    }

    const composeBtn = findComposeButton();
    if (composeBtn) {
      return { ready: true, needsLogin: false };
    }

    return { ready: false, needsLogin: false };
  }

  function findActiveComposeDialog() {
    const subjectInputs = Array.from(
      document.querySelectorAll(
        'input[name="subjectbox"], input[aria-label="Subject"], input[placeholder="Subject"]'
      )
    ).filter(isVisible);

    if (subjectInputs.length === 0) return null;

    // Pick the most recently opened visible compose dialog
    const subjectInput = subjectInputs[subjectInputs.length - 1];
    let container = subjectInput.parentElement;

    while (container && container !== document.body) {
      const rect = container.getBoundingClientRect();
      const hasBody = Boolean(
        container.querySelector(
          'div[role="textbox"][aria-label*="Message Body" i], div[contenteditable="true"][g_editable="true"], div[role="textbox"][contenteditable="true"]'
        )
      );
      const hasSend = Boolean(findSendButtonInside(container));
      if (hasBody && hasSend && rect.width > 240 && rect.height > 180) {
        return container;
      }
      container = container.parentElement;
    }

    return (
      subjectInput.closest('div[role="dialog"], .nH.Hd, .AD') ||
      subjectInput.parentElement
    );
  }

  function findToInputInside(root) {
    if (!root) return null;
    const selectors = [
      'input[aria-label*="To recipients" i]',
      'input[aria-label="To"]',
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
        // Choose the tallest textbox in the compose window
        candidates.sort(
          (a, b) => b.getBoundingClientRect().height - a.getBoundingClientRect().height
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

      // Avoid clicking the small "More send options" dropdown arrow next to Send
      if (/more send options|schedule send/i.test(aria) || /more send options/i.test(tooltip)) {
        continue;
      }

      if (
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
    // Sometimes Gmail hides the input inside a collapsed To wrapper until clicked
    const toRow = Array.from(root.querySelectorAll("div, tr, span")).find(
      (el) => isVisible(el) && /^to$/i.test(cleanText(el.textContent))
    );
    if (toRow) {
      toRow.click();
      await sleep(120);
    }

    const toInput = findToInputInside(root);
    if (!toInput) {
      return false;
    }

    toInput.click();
    toInput.focus();
    await sleep(100);

    setNativeInputValue(toInput, emailAddr);
    await sleep(150);

    // Commit recipient chip with Enter & Tab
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
    bodyBox.click();
    bodyBox.focus();
    await sleep(100);

    // Place caret at the beginning of the body box (preserving any signature below)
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
      // Ignore the compose window itself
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
        if (okBtn) okBtn.click();
        return cleanText(dlg.innerText);
      }
    }
    return "";
  }

  async function composeAndSendEmail({ to, subject, body }) {
    const composeBtn = findComposeButton();
    if (!composeBtn) {
      return { ok: false, error: "Compose button not found in Gmail" };
    }

    // Step 1: Click Compose on the left sidebar
    composeBtn.click();

    // Step 2: Wait for New Message dialog to open anywhere in the tab
    let composeRoot = null;
    for (let i = 0; i < 20; i++) {
      await sleep(250);
      composeRoot = findActiveComposeDialog();
      if (composeRoot) break;
    }

    if (!composeRoot) {
      return { ok: false, error: "New Message window did not open" };
    }

    await sleep(250);

    // Step 3: Enter recipient email in To field
    const toFilled = await fillToRecipient(composeRoot, to);
    if (!toFilled) {
      return { ok: false, error: "To field not found in compose window" };
    }

    // Step 4: Enter Subject
    const subjectInput = findSubjectInputInside(composeRoot);
    if (!subjectInput) {
      return { ok: false, error: "Subject field not found" };
    }
    subjectInput.click();
    setNativeInputValue(subjectInput, subject || "");
    await sleep(180);

    // Step 5: Enter Body Message
    const bodyBox = findBodyBoxInside(composeRoot);
    if (!bodyBox) {
      return { ok: false, error: "Message body box not found" };
    }
    await fillBodyText(bodyBox, body || "");
    await sleep(300);

    // Step 6: Click Send button on bottom-left of compose dialog
    const sendBtn = findSendButtonInside(composeRoot);
    if (!sendBtn) {
      return { ok: false, error: "Send button not found" };
    }

    sendBtn.click();

    // Step 7: Wait briefly to confirm send or catch recipient error popup
    for (let i = 0; i < 16; i++) {
      await sleep(300);
      const errMsg = checkGmailErrorDialog();
      if (errMsg) {
        const discardBtn = findDiscardButtonInside(composeRoot);
        if (discardBtn) discardBtn.click();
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

    // If compose window closed or transitioned, consider sent
    if (!document.contains(composeRoot) || !isVisible(composeRoot)) {
      return { ok: true };
    }

    return { ok: true };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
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
          sendResponse({ ok: false, error: err?.message || "Gmail automation error" })
        );
      return true;
    }
  });
})();
