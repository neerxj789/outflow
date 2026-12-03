(() => {
  if (window.__OUTFLOW_WA_HANDLER__) {
    try {
      chrome.runtime.onMessage.removeListener(window.__OUTFLOW_WA_HANDLER__);
    } catch {
      // ignore stale listener cleanup errors
    }
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function cleanText(str) {
    return (str || "").replace(/\s+/g, " ").trim();
  }

  function digitsOnly(str) {
    return (str || "").replace(/\D/g, "");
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
    const rect = el.getBoundingClientRect();
    const clientX = Math.round(rect.left + Math.min(rect.width / 2, 48));
    const clientY = Math.round(rect.top + rect.height / 2);
    const opts = {
      bubbles: true,
      cancelable: true,
      view: window,
      clientX,
      clientY,
    };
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

  function findComposeBox() {
    const candidates = [
      '#main footer div[contenteditable="true"][role="textbox"]',
      '#main div[data-testid="conversation-compose-box-input"]',
      'footer div[contenteditable="true"][data-tab="10"]',
      '#main footer div[contenteditable="true"]',
    ];
    for (const sel of candidates) {
      const el = document.querySelector(sel);
      if (el && isVisible(el)) return el;
    }
    return null;
  }

  function findSendButton() {
    const candidates = [
      '#main footer button[aria-label*="Send" i]',
      '#main footer button[data-testid="compose-btn-send"]',
      '#main footer span[data-icon="send"]',
      '#main footer span[data-icon="wds-ic-send-filled"]',
    ];
    for (const sel of candidates) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const btn = el.closest("button") || el;
      if (isVisible(btn)) return btn;
    }
    return null;
  }

  function getActiveChatHeaderSignature() {
    const header = document.querySelector("#main header");
    if (!header || !isVisible(header)) return "";
    return cleanText(header.innerText || header.textContent || "");
  }

  function dismissWhatsAppPopups() {
    const dialogs = Array.from(
      document.querySelectorAll(
        'div[role="dialog"], [data-animate-modal-popup="true"]'
      )
    );
    for (const dlg of dialogs) {
      if (!isVisible(dlg)) continue;
      const text = cleanText(dlg.innerText).toLowerCase();
      if (
        text.includes("phone number shared via url is invalid") ||
        text.includes("isn't on whatsapp") ||
        text.includes("not on whatsapp") ||
        text.includes("invalid phone number") ||
        text.includes("cannot start a chat") ||
        text.includes("enter passcode") ||
        text.includes("app lock")
      ) {
        continue;
      }

      const buttons = Array.from(
        dlg.querySelectorAll('button, div[role="button"]')
      ).filter(isVisible);

      const useHereBtn = buttons.find((b) =>
        /use here/i.test(cleanText(b.innerText))
      );
      if (useHereBtn) {
        triggerRealClick(useHereBtn);
        return true;
      }

      const dismissBtn = buttons.find((b) =>
        /^(continue|got it|not now|dismiss|close|ok|skip|later)$/i.test(
          cleanText(b.innerText)
        )
      );
      if (dismissBtn) {
        triggerRealClick(dismissBtn);
        return true;
      }
    }
    return false;
  }

  function hasRateLimitBanner() {
    const text = (document.body?.innerText || "").toLowerCase();
    return (
      text.includes("unusual activity") ||
      text.includes("temporarily banned") ||
      text.includes("your account is restricted") ||
      text.includes("you can no longer use whatsapp")
    );
  }

  function hasAppLockScreen() {
    const bodyText = (document.body?.innerText || "").toLowerCase();
    if (
      bodyText.includes("enter passcode") ||
      bodyText.includes("whatsapp is locked") ||
      bodyText.includes("unlock whatsapp")
    ) {
      return true;
    }
    const pwd = document.querySelector('#app input[type="password"]');
    return Boolean(pwd && isVisible(pwd) && !pwd.closest("#main"));
  }

  function checkInvalidNumberDialog() {
    const dialogs = Array.from(
      document.querySelectorAll(
        'div[role="dialog"], [data-animate-modal-popup="true"]'
      )
    );
    for (const dlg of dialogs) {
      if (!isVisible(dlg)) continue;
      const text = cleanText(dlg.innerText).toLowerCase();
      if (
        text.includes("phone number shared via url is invalid") ||
        text.includes("isn't on whatsapp") ||
        text.includes("not on whatsapp") ||
        text.includes("invalid phone number") ||
        text.includes("cannot start a chat")
      ) {
        const okBtn = Array.from(
          dlg.querySelectorAll('button, div[role="button"]')
        ).find((b) => /^(ok|close|dismiss)$/i.test(cleanText(b.innerText)));
        if (okBtn) triggerRealClick(okBtn);
        return true;
      }
    }
    return false;
  }

  function checkWhatsAppReady() {
    dismissWhatsAppPopups();

    if (hasRateLimitBanner()) {
      return {
        ready: false,
        needsLogin: false,
        locked: false,
        rateLimited: true,
        detail: "WhatsApp rate limit notice visible",
      };
    }

    if (hasAppLockScreen()) {
      return {
        ready: false,
        needsLogin: false,
        locked: true,
        rateLimited: false,
        detail: "WhatsApp App Lock passcode screen visible",
      };
    }

    const qrCanvas = document.querySelector(
      'canvas[aria-label*="Scan" i], [data-testid="qrcode"]'
    );
    if (qrCanvas && isVisible(qrCanvas)) {
      return {
        ready: false,
        needsLogin: true,
        locked: false,
        rateLimited: false,
        detail: "QR code login screen visible",
      };
    }

    const bodyText = (document.body?.innerText || "").toLowerCase();
    if (
      bodyText.includes("steps to log in") ||
      bodyText.includes("scan the qr code") ||
      bodyText.includes("use whatsapp on your computer") ||
      bodyText.includes("link with phone number")
    ) {
      return {
        ready: false,
        needsLogin: true,
        locked: false,
        rateLimited: false,
        detail: "WhatsApp Web login page visible",
      };
    }

    const readySelectors = [
      "#pane-side",
      "#side",
      "#main",
      '[data-testid="chat-list"]',
      '[data-testid="chatlist-header"]',
      '[data-testid="chat-list-search"]',
      'div[aria-label*="Chat list" i]',
      'div[role="grid"][aria-label*="Chat" i]',
      'div[role="grid"]',
      'button[aria-label*="New chat" i]',
      'button[aria-label*="Chats" i]',
      'span[data-icon="new-chat-outline"]',
      'span[data-icon="new-chat"]',
      'span[data-icon="chats-filled"]',
      'span[data-icon="chats-outline"]',
      '#app div[contenteditable="true"][role="textbox"]',
      "#app header button",
    ];
    for (const sel of readySelectors) {
      const el = document.querySelector(sel);
      if (el && isVisible(el)) {
        return {
          ready: true,
          needsLogin: false,
          locked: false,
          rateLimited: false,
          detail: `Workspace visible (${sel})`,
        };
      }
    }

    const isSyncSplash =
      bodyText.includes("loading your chats") ||
      bodyText.includes("organizing messages") ||
      bodyText.includes("downloading recent messages") ||
      bodyText.includes("connecting to whatsapp") ||
      Boolean(document.querySelector('#app [role="progressbar"]'));

    if (!isSyncSplash) {
      const interactiveCount = document.querySelectorAll(
        '#app button, #app [role="button"], #app [role="listitem"], #app [role="row"], #app [role="textbox"]'
      ).length;
      if (interactiveCount >= 3) {
        return {
          ready: true,
          needsLogin: false,
          locked: false,
          rateLimited: false,
          detail: "WhatsApp interactive shell mounted",
        };
      }
    }

    return {
      ready: false,
      needsLogin: false,
      locked: false,
      rateLimited: false,
      loading: isSyncSplash,
      detail: isSyncSplash
        ? "WhatsApp initial chat sync in progress"
        : "Waiting for WhatsApp workspace elements",
    };
  }

  async function insertEditableText(el, text) {
    el.focus();
    await sleep(60);
    try {
      document.execCommand("selectAll", false, null);
      document.execCommand("delete", false, null);
    } catch {
      // ignore
    }

    const lines = String(text || "").split("\n");
    for (let i = 0; i < lines.length; i++) {
      if (lines[i]) {
        document.execCommand("insertText", false, lines[i]);
      }
      if (i < lines.length - 1) {
        el.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "Enter",
            code: "Enter",
            keyCode: 13,
            which: 13,
            shiftKey: true,
            bubbles: true,
          })
        );
      }
    }
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function ensureChatsTabActive() {
    const chatsBtn = document.querySelector(
      'button[aria-label="Chats" i], [role="tab"][aria-label*="Chats" i]'
    );
    if (chatsBtn && isVisible(chatsBtn)) {
      const pressed = chatsBtn.getAttribute("aria-pressed");
      const selected = chatsBtn.getAttribute("aria-selected");
      if (pressed === "false" || selected === "false") {
        triggerRealClick(chatsBtn);
      }
    }
  }

  function findNewChatButton() {
    const selectors = [
      'button[aria-label*="New chat" i]',
      'button[title*="New chat" i]',
      '[role="button"][aria-label*="New chat" i]',
      '[data-testid="new-chat-button"]',
      '[data-testid="chatlist-header"] button[aria-label*="New" i]',
      'span[data-icon*="new-chat" i]',
      'span[data-icon="chat"]',
      'span[data-icon="plus-rounded"]',
      'span[data-icon="plus-large-refreshed"]',
    ];
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const btn = el.closest("button, [role='button']") || el;
      if (isVisible(btn)) return btn;
    }
    return null;
  }

  function closeNewChatDrawerIfOpen() {
    const backSelectors = [
      'header button[aria-label="Back" i]',
      'header span[data-icon="back"]',
      'button[aria-label="Back" i]',
      '[data-testid="back"]',
    ];
    for (const sel of backSelectors) {
      const backBtn = document.querySelector(sel);
      if (backBtn && isVisible(backBtn) && !backBtn.closest("#main")) {
        triggerRealClick(backBtn.closest("button, [role='button']") || backBtn);
        return;
      }
    }
  }

  function clearSidebarSearchIfActive() {
    const cancelBtn = document.querySelector(
      '#side button[aria-label*="Cancel" i], #side button[aria-label*="Clear" i], #side span[data-icon="x-alt"], #side span[data-icon="x"]'
    );
    if (cancelBtn && isVisible(cancelBtn) && !cancelBtn.closest("#main")) {
      triggerRealClick(cancelBtn.closest("button, [role='button']") || cancelBtn);
    }
  }

  function isTargetAlreadyOpen(targetDigits) {
    const compose = findComposeBox();
    if (!compose) return false;
    const currentSig = getActiveChatHeaderSignature();
    const tail = digitsOnly(targetDigits).slice(-7);
    const sigDigits = digitsOnly(currentSig);
    return tail.length >= 7 && sigDigits.includes(tail);
  }

  function didChatSwitchToTarget(prevSignature, targetDigits, contactName = "") {
    const compose = findComposeBox();
    if (!compose) return false;
    const currentSig = getActiveChatHeaderSignature();
    const tail = digitsOnly(targetDigits).slice(-7);
    const sigDigits = digitsOnly(currentSig);

    if (tail.length >= 7 && sigDigits.includes(tail)) {
      return true;
    }
    if (
      contactName &&
      contactName.trim().length >= 3 &&
      currentSig.toLowerCase().includes(contactName.trim().toLowerCase())
    ) {
      return true;
    }
    if (prevSignature && currentSig && currentSig !== prevSignature) {
      return true;
    }
    if (!prevSignature && currentSig) {
      return true;
    }
    return false;
  }

  function isPureSectionHeaderOrActionText(rawText) {
    const norm = cleanText(rawText).toLowerCase();
    if (!norm) return true;
    return /^(not in your contacts|contacts on whatsapp|frequently contacted|recent chats|chats|messages|contacts|looking outside your contacts\.{0,3}|search results|new group|new contact|new community|new broadcast|add contact|invite a friend|all|unread(\s+\d+)?|favourites|favorites|groups)$/.test(
      norm
    );
  }

  function collectContactRows(container) {
    const rowSelectors = [
      '[role="listitem"]',
      '[role="row"]',
      '[data-testid="cell-frame-container"]',
    ];
    const seen = new Set();
    const rows = [];

    for (const sel of rowSelectors) {
      for (const el of container.querySelectorAll(sel)) {
        if (!isVisible(el) || el.closest("#main")) continue;
        if (el.querySelector('[role="textbox"], input')) continue;
        // Skip outer wrapper rows that enclose multiple contact cards
        if (el.querySelectorAll('[data-testid="cell-frame-container"]').length > 1) {
          continue;
        }
        // Avoid adding both outer row and inner cell-frame-container for the same card
        const innerCell = el.querySelector('[data-testid="cell-frame-container"]');
        const canonical = innerCell && isVisible(innerCell) ? innerCell : el;
        if (seen.has(canonical)) continue;
        seen.add(canonical);
        rows.push(canonical);
      }
    }

    rows.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
    return rows;
  }

  function resolveClickableInsideRow(row) {
    if (!row) return null;
    const titleNode = row.querySelector(
      '[data-testid="cell-frame-title"], span[title][dir="auto"], span[title]'
    );
    if (titleNode && isVisible(titleNode)) return titleNode;
    const innerCard = row.querySelector('[data-testid="cell-frame-container"], [tabindex="-1"]');
    if (innerCard && isVisible(innerCard)) return innerCard;
    return row;
  }

  function pickDrawerContactTarget(container, tailDigits, contactName = "") {
    const rows = collectContactRows(container);
    const cleanName = cleanText(contactName).toLowerCase();
    let best = null;
    let bestScore = -1;

    for (const el of rows) {
      const text = cleanText(el.innerText);
      const lower = text.toLowerCase();

      if (isPureSectionHeaderOrActionText(text)) continue;

      const rowDigits = digitsOnly(text);
      const hasTailMatch = tailDigits.length >= 7 && rowDigits.includes(tailDigits);
      const hasChatActionLabel = /\bchat with\b|^chat$/i.test(lower);
      const hasNameMatch = cleanName.length >= 3 && lower.includes(cleanName);
      const hasContactVisuals = Boolean(
        el.querySelector(
          'img, span[data-icon*="default-user" i], span[data-icon*="default-contact" i], span[title]'
        )
      );

      let score = 0;
      if (hasTailMatch) score += 60;
      if (hasChatActionLabel) score += 30;
      if (hasNameMatch) score += 25;
      // In New Chat phone search, WhatsApp may show saved contact name + "(You)" or bio without phone digits
      if (hasContactVisuals) score += 15;

      if (score <= 0) continue;

      if (lower.includes("not in your contacts")) {
        score -= 10;
      }

      if (score > bestScore) {
        bestScore = score;
        best = el;
      }
    }

    return resolveClickableInsideRow(best);
  }

  function pickSidebarChatsSectionTarget(sidePane, tailDigits, contactName = "") {
    const rows = collectContactRows(sidePane);
    const cleanName = cleanText(contactName).toLowerCase();

    // Locate Y-coordinate of the "Messages" section header so we NEVER click random message hits
    let messagesSectionTop = Infinity;
    const allSectionHeaders = Array.from(
      sidePane.querySelectorAll('div, span')
    ).filter((el) => {
      if (!isVisible(el)) return false;
      const t = cleanText(el.textContent).toLowerCase();
      return t === "messages" && el.getBoundingClientRect().height < 48;
    });
    if (allSectionHeaders.length > 0) {
      messagesSectionTop = Math.min(
        ...allSectionHeaders.map((el) => el.getBoundingClientRect().top)
      );
    }

    let best = null;
    let bestScore = -1;

    for (const el of rows) {
      const rect = el.getBoundingClientRect();
      // Ignore anything below the "Messages" header!
      if (rect.top >= messagesSectionTop - 4) continue;

      const text = cleanText(el.innerText);
      const lower = text.toLowerCase();
      if (isPureSectionHeaderOrActionText(text)) continue;

      const rowDigits = digitsOnly(text);
      const hasTailMatch = tailDigits.length >= 7 && rowDigits.includes(tailDigits);
      const hasNameMatch = cleanName.length >= 3 && lower.includes(cleanName);
      const hasTitleNode = Boolean(el.querySelector('span[title]'));

      if (!hasTitleNode && !hasTailMatch && !hasNameMatch) continue;

      let score = 10;
      if (hasTailMatch) score += 60;
      if (hasNameMatch) score += 30;
      if (hasTitleNode) score += 20;

      if (score > bestScore) {
        bestScore = score;
        best = el;
      }
    }

    return resolveClickableInsideRow(best);
  }

  function findVisibleSearchBoxOutsideMain(preferredContainer = null) {
    const scope = preferredContainer || document;
    const selectors = [
      'div[contenteditable="true"][role="textbox"]',
      'div[contenteditable="true"][data-tab="3"]',
      'input[aria-label*="Search" i]',
      '[data-testid="chat-list-search"] div[contenteditable="true"]',
    ];
    for (const sel of selectors) {
      const matches = Array.from(scope.querySelectorAll(sel)).filter(
        (el) => isVisible(el) && !el.closest("#main")
      );
      if (matches.length > 0) return matches[0];
    }
    return null;
  }

  async function tryActivateRowAndVerify(targetEl, searchBox, prevSignature, digits, contactName) {
    triggerRealClick(targetEl);

    for (let w = 0; w < 10; w++) {
      await sleep(300);
      if (checkInvalidNumberDialog()) {
        return { outcome: "not_on_whatsapp" };
      }
      if (didChatSwitchToTarget(prevSignature, digits, contactName)) {
        return { outcome: "opened" };
      }
      if (w === 4 && searchBox) {
        searchBox.focus();
        searchBox.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "Enter",
            code: "Enter",
            keyCode: 13,
            which: 13,
            bubbles: true,
          })
        );
      }
    }
    return { outcome: "no_switch" };
  }

  async function openChatViaSidebarSearch(digits, contactName = "") {
    closeNewChatDrawerIfOpen();
    ensureChatsTabActive();
    clickChatFilterTab("All");
    await sleep(200);

    const searchBox = findVisibleSearchBoxOutsideMain(
      document.querySelector("#side") || document
    );
    if (!searchBox) {
      return { status: "unable_to_open", error: "WhatsApp sidebar search not found" };
    }

    const prevSignature = getActiveChatHeaderSignature();
    const cleanDigits = digitsOnly(digits);
    const tailDigits = cleanDigits.slice(-8);
    const queries = [cleanDigits.slice(-10)];
    if (
      contactName &&
      contactName.trim().length >= 3 &&
      contactName.trim().length <= 40
    ) {
      queries.push(contactName.trim());
    }

    for (const q of queries) {
      if (!q) continue;
      if (searchBox.tagName === "INPUT") {
        searchBox.focus();
        searchBox.value = q;
        searchBox.dispatchEvent(new Event("input", { bubbles: true }));
      } else {
        await insertEditableText(searchBox, q);
      }

      for (let attempt = 0; attempt < 6; attempt++) {
        await sleep(350);
        const sidePane = document.querySelector("#pane-side, #side") || document;
        const target = pickSidebarChatsSectionTarget(
          sidePane,
          tailDigits,
          contactName
        );
        if (target) {
          const res = await tryActivateRowAndVerify(
            target,
            searchBox,
            prevSignature,
            cleanDigits,
            contactName
          );
          if (res.outcome === "opened") {
            clearSidebarSearchIfActive();
            return { status: "opened" };
          }
          if (res.outcome === "not_on_whatsapp") {
            clearSidebarSearchIfActive();
            return { status: "not_on_whatsapp" };
          }
          // Break out of attempt loop cleanly instead of clicking the same target 6 times
          break;
        }
      }
    }

    clearSidebarSearchIfActive();
    return { status: "unable_to_open", error: "Could not open matching chat via search" };
  }

  async function openChatViaNewChatUi(digits, contactName = "") {
    dismissWhatsAppPopups();

    if (isTargetAlreadyOpen(digits)) {
      return { status: "opened" };
    }

    ensureChatsTabActive();
    await sleep(120);

    const prevSignature = getActiveChatHeaderSignature();
    const cleanDigits = digitsOnly(digits);
    const formattedQuery = cleanDigits.startsWith("+")
      ? cleanDigits
      : `+${cleanDigits}`;
    const tailDigits = cleanDigits.slice(-8);

    const newChatBtn = findNewChatButton();
    if (!newChatBtn) {
      return openChatViaSidebarSearch(cleanDigits, contactName);
    }

    triggerRealClick(newChatBtn);
    await sleep(550);

    const searchBox = findVisibleSearchBoxOutsideMain(document);
    if (!searchBox) {
      closeNewChatDrawerIfOpen();
      return openChatViaSidebarSearch(cleanDigits, contactName);
    }

    if (searchBox.tagName === "INPUT") {
      searchBox.focus();
      searchBox.value = formattedQuery;
      searchBox.dispatchEvent(new Event("input", { bubbles: true }));
    } else {
      await insertEditableText(searchBox, formattedQuery);
    }

    for (let attempts = 0; attempts < 10; attempts++) {
      await sleep(350);
      dismissWhatsAppPopups();

      if (hasRateLimitBanner()) {
        return { status: "rate_limited" };
      }

      const drawer =
        searchBox.closest(
          '[data-animate-drawer="true"], div[tabindex="-1"], section'
        ) || document.querySelector("#app");
      const drawerText = (drawer?.innerText || "").toLowerCase();

      const stillSearchingOutside =
        drawerText.includes("looking outside your contacts") ||
        drawerText.includes("searching");

      if (
        !stillSearchingOutside &&
        (drawerText.includes("isn't on whatsapp") ||
          drawerText.includes("not on whatsapp") ||
          (attempts >= 5 &&
            (drawerText.includes("no results found") ||
              drawerText.includes("no chats, contacts"))))
      ) {
        closeNewChatDrawerIfOpen();
        if (
          contactName &&
          contactName.trim().length >= 3 &&
          contactName.trim().length <= 40
        ) {
          return openChatViaSidebarSearch(cleanDigits, contactName);
        }
        return { status: "not_on_whatsapp" };
      }

      const clickable = pickDrawerContactTarget(
        drawer || document,
        tailDigits,
        contactName
      );
      if (clickable) {
        const res = await tryActivateRowAndVerify(
          clickable,
          searchBox,
          prevSignature,
          cleanDigits,
          contactName
        );
        if (res.outcome === "opened") {
          return { status: "opened" };
        }
        if (res.outcome === "not_on_whatsapp") {
          closeNewChatDrawerIfOpen();
          return { status: "not_on_whatsapp" };
        }
        // Break immediately to fall back to sidebar search cleanly instead of looping 10x
        break;
      }
    }

    closeNewChatDrawerIfOpen();
    return openChatViaSidebarSearch(cleanDigits, contactName);
  }

  async function waitForNavigatedChatReady(targetDigits = "") {
    for (let i = 0; i < 16; i++) {
      dismissWhatsAppPopups();
      if (hasRateLimitBanner()) {
        return { status: "rate_limited" };
      }
      if (checkInvalidNumberDialog()) {
        return { status: "not_on_whatsapp" };
      }
      if (findComposeBox()) {
        const sig = getActiveChatHeaderSignature();
        const tail = digitsOnly(targetDigits).slice(-7);
        if (!tail || !sig || digitsOnly(sig).includes(tail) || i >= 4) {
          return { status: "opened" };
        }
      }
      await sleep(400);
    }
    if (checkInvalidNumberDialog()) {
      return { status: "not_on_whatsapp" };
    }
    return { status: "timeout" };
  }

  function hasDuplicateOutgoingMessageInChat(targetText) {
    const main = document.querySelector("#main");
    if (!main) return false;
    const normTarget = cleanText(targetText).toLowerCase();
    if (!normTarget) return false;

    const outgoingNodes = Array.from(
      main.querySelectorAll(
        '.message-out [data-testid="msg-text"], .message-out span.selectable-text, .message-out .copyable-text'
      )
    );
    for (const node of outgoingNodes) {
      const normOut = cleanText(
        node.innerText || node.textContent || ""
      ).toLowerCase();
      if (!normOut) continue;
      if (normOut === normTarget) return true;
      if (
        normTarget.length >= 20 &&
        (normOut.includes(normTarget) || normTarget.includes(normOut))
      ) {
        return true;
      }
    }
    return false;
  }

  async function sendMessageInActiveChat(text, targetDigits = "") {
    dismissWhatsAppPopups();
    const compose = findComposeBox();
    if (!compose) {
      return { ok: false, error: "Compose box not visible." };
    }

    const tail = digitsOnly(targetDigits).slice(-7);
    const sigDigits = digitsOnly(getActiveChatHeaderSignature());
    if (tail.length >= 7 && sigDigits.length >= 7 && !sigDigits.includes(tail)) {
      return {
        ok: false,
        error: "Active chat header does not match recipient number.",
      };
    }

    if (hasDuplicateOutgoingMessageInChat(text)) {
      return {
        ok: false,
        duplicate: true,
        error: "duplicate message already in chat",
      };
    }

    await insertEditableText(compose, text);
    await sleep(350);

    const sendBtn = findSendButton();
    if (sendBtn) {
      triggerRealClick(sendBtn);
    } else {
      compose.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          code: "Enter",
          keyCode: 13,
          which: 13,
          bubbles: true,
        })
      );
    }

    await sleep(850);
    return { ok: true };
  }

  function clickChatFilterTab(label) {
    const buttons = Array.from(
      document.querySelectorAll("button, [role='tab']")
    ).filter(isVisible);
    for (const btn of buttons) {
      const txt = cleanText(btn.innerText).toLowerCase();
      if (txt === label.toLowerCase()) {
        triggerRealClick(btn);
        return true;
      }
    }
    return false;
  }

  function extractLatestIncomingTextFromMain() {
    const main = document.querySelector("#main");
    if (!main) return "";

    const msgNodes = Array.from(
      main.querySelectorAll(".message-in, .message-out")
    );
    if (msgNodes.length === 0) return "";

    const trailingInbound = [];
    for (let i = msgNodes.length - 1; i >= 0; i--) {
      const node = msgNodes[i];
      if (node.classList.contains("message-out")) break;
      if (node.classList.contains("message-in")) {
        const selectable =
          node.querySelector('[data-testid="msg-text"], span.selectable-text') ||
          node;
        const txt = cleanText(selectable.innerText);
        if (txt) trailingInbound.unshift(txt);
      }
    }

    return trailingInbound.join(" ").trim();
  }

  async function checkUnreadCampaignChats(activeLeads) {
    if (!Array.isArray(activeLeads) || activeLeads.length === 0) {
      return { replies: [] };
    }

    const usedUnreadFilter = clickChatFilterTab("Unread");
    if (usedUnreadFilter) {
      await sleep(600);
    }

    const rows = Array.from(
      document.querySelectorAll(
        '#pane-side [role="listitem"], #pane-side [role="row"]'
      )
    ).filter(isVisible);

    const matchedReplies = [];

    for (const row of rows) {
      if (matchedReplies.length >= 3) break;

      const hasUnreadBadge =
        usedUnreadFilter ||
        Boolean(row.querySelector('span[aria-label*="unread" i]'));
      if (!hasUnreadBadge) continue;

      const titleEl = row.querySelector('span[title][dir="auto"], span[title]');
      const title = cleanText(titleEl?.getAttribute("title") || row.innerText);
      const titleDigits = digitsOnly(title);

      const lead = activeLeads.find((l) => {
        const lDigits = digitsOnly(l.normalizedNumber || l.rawNumber);
        if (
          lDigits.length >= 7 &&
          titleDigits.length >= 7 &&
          (titleDigits.includes(lDigits.slice(-8)) ||
            lDigits.includes(titleDigits.slice(-8)))
        ) {
          return true;
        }
        if (
          l.name &&
          l.name.length >= 3 &&
          title.toLowerCase().includes(l.name.toLowerCase())
        ) {
          return true;
        }
        return false;
      });

      if (!lead) continue;

      const clickable =
        row.querySelector('[tabindex="0"], [role="gridcell"]') || row;
      triggerRealClick(clickable);
      await sleep(900);

      const incomingText = extractLatestIncomingTextFromMain();
      if (incomingText && incomingText !== lead.lastProcessedReply) {
        matchedReplies.push({
          leadId: lead.id,
          chatTitle: title,
          text: incomingText,
        });
      }
    }

    if (usedUnreadFilter) {
      clickChatFilterTab("All");
      await sleep(300);
    }

    return { replies: matchedReplies };
  }

  const messageHandler = (msg, _sender, sendResponse) => {
    if (!msg || typeof msg !== "object") return;

    if (msg.type === "PING_WA") {
      sendResponse({ ok: true });
      return;
    }

    if (msg.type === "CHECK_WA_READY") {
      sendResponse(checkWhatsAppReady());
      return;
    }

    if (msg.type === "OPEN_WA_CHAT_NEW_UI") {
      openChatViaNewChatUi(msg.digits || "", msg.name || "")
        .then(sendResponse)
        .catch((err) =>
          sendResponse({
            status: "unable_to_open",
            error: err?.message || "Chat switch error",
          })
        );
      return true;
    }

    if (msg.type === "WAIT_WA_NAV_READY") {
      waitForNavigatedChatReady(msg.digits || "").then(sendResponse);
      return true;
    }

    if (msg.type === "SEND_WA_MESSAGE") {
      sendMessageInActiveChat(msg.text || "", msg.digits || "")
        .then(sendResponse)
        .catch((err) =>
          sendResponse({ ok: false, error: err?.message || "Send failed" })
        );
      return true;
    }

    if (msg.type === "CHECK_UNREAD_REPLIES") {
      checkUnreadCampaignChats(msg.activeLeads || []).then(sendResponse);
      return true;
    }
  };

  window.__OUTFLOW_WA_HANDLER__ = messageHandler;
  window.__OUTFLOW_WA_LOADED__ = true;
  chrome.runtime.onMessage.addListener(messageHandler);
})();
