(() => {
  if (window.__OUTFLOW_WA_LOADED__) return;
  window.__OUTFLOW_WA_LOADED__ = true;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function cleanText(str) {
    return (str || "").replace(/\s+/g, " ").trim();
  }

  function digitsOnly(str) {
    return (str || "").replace(/\D/g, "");
  }

  function isVisible(el) {
    if (!el) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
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

  function hasRateLimitBanner() {
    const text = (document.body?.innerText || "").toLowerCase();
    return (
      text.includes("unusual activity") ||
      text.includes("temporarily banned") ||
      text.includes("your account is restricted") ||
      text.includes("you can no longer use whatsapp")
    );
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
        const okBtn = Array.from(dlg.querySelectorAll("button")).find((b) =>
          /^(ok|close|dismiss)$/i.test(cleanText(b.innerText))
        );
        if (okBtn) okBtn.click();
        return true;
      }
    }
    return false;
  }

  function checkWhatsAppReady() {
    if (hasRateLimitBanner()) {
      return { ready: false, needsLogin: false, rateLimited: true };
    }

    const qrCanvas = document.querySelector(
      'canvas[aria-label*="Scan" i], [data-testid="qrcode"]'
    );
    const bodyText = (document.body?.innerText || "").toLowerCase();
    if (
      (qrCanvas && isVisible(qrCanvas)) ||
      bodyText.includes("steps to log in") ||
      bodyText.includes("log in to whatsapp web")
    ) {
      return { ready: false, needsLogin: true, rateLimited: false };
    }

    const paneSide = document.querySelector('#pane-side, [data-testid="chat-list"]');
    if (paneSide && isVisible(paneSide)) {
      return { ready: true, needsLogin: false, rateLimited: false };
    }

    return { ready: false, needsLogin: false, rateLimited: false };
  }

  async function insertEditableText(el, text) {
    el.focus();
    await sleep(80);
    document.execCommand("selectAll", false, null);
    document.execCommand("delete", false, null);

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

  function findNewChatButton() {
    const selectors = [
      'button[aria-label*="New chat" i]',
      'button[title*="New chat" i]',
      '[role="button"][aria-label*="New chat" i]',
      '[data-testid="chatlist-header"] button[aria-label*="New" i]',
      'span[data-icon="new-chat-outline"]',
      'span[data-icon="new-chat"]',
      'span[data-icon="chat"]',
      'span[data-icon="plus-rounded"]',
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
    const backBtn = document.querySelector(
      'header span[data-icon="back"], button[aria-label="Back"], [data-testid="back"]'
    );
    if (backBtn && isVisible(backBtn)) {
      (backBtn.closest("button, [role='button']") || backBtn).click();
    }
  }

  async function openChatViaNewChatUi(digits) {
    const formattedQuery = digits.startsWith("+") ? digits : `+${digits}`;
    const newChatBtn = findNewChatButton();
    if (!newChatBtn) {
      return { status: "fallback_required" };
    }

    newChatBtn.click();
    await sleep(650);

    // Find the search textbox inside the New Chat drawer
    const searchBoxes = Array.from(
      document.querySelectorAll(
        'div[contenteditable="true"][role="textbox"], input[aria-label*="Search" i]'
      )
    ).filter((el) => isVisible(el) && !el.closest("#main"));

    const searchBox = searchBoxes[0];
    if (!searchBox) {
      closeNewChatDrawerIfOpen();
      return { status: "fallback_required" };
    }

    if (searchBox.tagName === "INPUT") {
      searchBox.focus();
      searchBox.value = formattedQuery;
      searchBox.dispatchEvent(new Event("input", { bubbles: true }));
    } else {
      await insertEditableText(searchBox, formattedQuery);
    }

    const tailDigits = digitsOnly(digits).slice(-8);
    let attempts = 0;

    while (attempts < 10) {
      await sleep(400);
      attempts += 1;

      if (hasRateLimitBanner()) {
        return { status: "rate_limited" };
      }

      // Check drawer text for explicit "No results" / "isn't on WhatsApp"
      const drawer =
        searchBox.closest('[data-animate-drawer="true"], div[tabindex="-1"]') ||
        document.querySelector("#app");
      const drawerText = (drawer?.innerText || "").toLowerCase();

      if (
        drawerText.includes("isn't on whatsapp") ||
        drawerText.includes("not on whatsapp") ||
        (attempts >= 5 && drawerText.includes("no results found"))
      ) {
        closeNewChatDrawerIfOpen();
        return { status: "not_on_whatsapp" };
      }

      // Look for contact result rows inside the drawer
      const rows = Array.from(
        document.querySelectorAll(
          '[role="listitem"], [role="button"], [data-testid="cell-frame-container"]'
        )
      ).filter((row) => isVisible(row) && !row.closest("#main"));

      for (const row of rows) {
        const text = cleanText(row.innerText);
        const rowDigits = digitsOnly(text);
        if (
          text.toLowerCase().includes("not in your contacts") ||
          text.toLowerCase().includes("chat with") ||
          (tailDigits.length >= 7 && rowDigits.includes(tailDigits))
        ) {
          // Click the actual contact item (prefer child button/cell if present)
          const clickable =
            row.querySelector('[role="button"], [tabindex="0"]') || row;
          clickable.click();
          await sleep(900);

          if (checkInvalidNumberDialog()) {
            closeNewChatDrawerIfOpen();
            return { status: "not_on_whatsapp" };
          }

          if (findComposeBox()) {
            return { status: "opened" };
          }
        }
      }
    }

    closeNewChatDrawerIfOpen();
    return { status: "fallback_required" };
  }

  async function waitForNavigatedChatReady() {
    for (let i = 0; i < 24; i++) {
      if (hasRateLimitBanner()) {
        return { status: "rate_limited" };
      }
      if (checkInvalidNumberDialog()) {
        return { status: "not_on_whatsapp" };
      }
      if (findComposeBox()) {
        return { status: "opened" };
      }
      await sleep(500);
    }
    if (checkInvalidNumberDialog()) {
      return { status: "not_on_whatsapp" };
    }
    return { status: "timeout" };
  }

  async function sendMessageInActiveChat(text) {
    const compose = findComposeBox();
    if (!compose) {
      return { ok: false, error: "Compose box not visible." };
    }

    await insertEditableText(compose, text);
    await sleep(350);

    const sendBtn = findSendButton();
    if (sendBtn) {
      sendBtn.click();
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

    await sleep(700);
    return { ok: true };
  }

  function clickChatFilterTab(label) {
    const buttons = Array.from(
      document.querySelectorAll("button, [role='tab']")
    ).filter(isVisible);
    for (const btn of buttons) {
      const txt = cleanText(btn.innerText).toLowerCase();
      if (txt === label.toLowerCase()) {
        btn.click();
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
      document.querySelectorAll('#pane-side [role="listitem"], #pane-side [role="row"]')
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

      const clickable = row.querySelector('[tabindex="0"], [role="gridcell"]') || row;
      clickable.click();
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

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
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
      openChatViaNewChatUi(msg.digits || "").then(sendResponse);
      return true;
    }

    if (msg.type === "WAIT_WA_NAV_READY") {
      waitForNavigatedChatReady().then(sendResponse);
      return true;
    }

    if (msg.type === "SEND_WA_MESSAGE") {
      sendMessageInActiveChat(msg.text || "").then(sendResponse);
      return true;
    }

    if (msg.type === "CHECK_UNREAD_REPLIES") {
      checkUnreadCampaignChats(msg.activeLeads || []).then(sendResponse);
      return true;
    }
  });
})();
