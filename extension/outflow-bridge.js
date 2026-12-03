(() => {
  if (window.__OUTFLOW_BRIDGE_LOADED__) return;
  window.__OUTFLOW_BRIDGE_LOADED__ = true;

  function notifyAppReady() {
    window.postMessage({ type: "OUTFLOW_EXTENSION_READY" }, "*");
    chrome.runtime.sendMessage({ type: "GET_OUTREACH_STATE" }, (res) => {
      if (chrome.runtime.lastError || !res) return;
      if (Array.isArray(res.campaigns) && res.campaigns.length > 0) {
        window.postMessage(
          {
            type: "OUTFLOW_EXT_CAMPAIGNS_SYNC",
            campaigns: res.campaigns,
          },
          "*"
        );
      }
      if (Array.isArray(res.queue) && res.queue.length > 0) {
        const updates = res.queue.map((item) => ({
          leadId: item.leadId,
          name: item.name,
          number: item.rawNumber,
          status: item.crmStatus,
          campaignId: item.campaignId,
          outreachStep: item.stepIndex,
          lastOutreachAt: item.lastOutreachAt,
          lastReplySnippet: item.lastReplySnippet,
          outreachError: item.error,
        }));
        window.postMessage(
          {
            type: "OUTFLOW_EXT_OUTREACH_UPDATES",
            updates,
          },
          "*"
        );
      }
    });
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window || !event.data || typeof event.data !== "object") {
      return;
    }

    if (event.data.type === "OUTFLOW_PING_EXTENSION") {
      notifyAppReady();
      return;
    }

    if (
      event.data.type === "OUTFLOW_SYNC_TABS_TO_EXT" &&
      Array.isArray(event.data.tabs)
    ) {
      chrome.runtime.sendMessage({
        type: "SYNC_TABS_FROM_APP",
        tabs: event.data.tabs,
      });
      return;
    }

    if (
      event.data.type === "OUTFLOW_SYNC_CAMPAIGNS_TO_EXT" &&
      Array.isArray(event.data.campaigns)
    ) {
      chrome.runtime.sendMessage({
        type: "SYNC_CAMPAIGNS_FROM_APP",
        campaigns: event.data.campaigns,
      });
      return;
    }

    if (
      event.data.type === "OUTFLOW_START_WHATSAPP_OUTREACH" &&
      Array.isArray(event.data.leads)
    ) {
      chrome.runtime.sendMessage({
        type: "QUEUE_OUTREACH_FROM_APP",
        campaign: event.data.campaign,
        platform: event.data.platform || "whatsapp",
        subject: event.data.subject || "",
        message: event.data.message || "",
        leads: event.data.leads,
      });
      return;
    }

    if (event.data.type === "OUTFLOW_STOP_OUTREACH") {
      chrome.runtime.sendMessage({ type: "STOP_OUTREACH" });
      return;
    }

    if (
      event.data.type === "OUTFLOW_SEARCH_AND_SCRAPE" &&
      event.data.url
    ) {
      chrome.runtime.sendMessage({
        type: "OPEN_SEARCH_AND_SCRAPE",
        url: event.data.url,
        tabName: event.data.tabName || "",
        autoScrape: event.data.autoScrape !== false,
      });
      return;
    }

    if (
      event.data.type === "OUTFLOW_BATCH_SEARCH_AND_SCRAPE" &&
      Array.isArray(event.data.jobs)
    ) {
      chrome.runtime.sendMessage({
        type: "BATCH_SEARCH_AND_SCRAPE",
        jobs: event.data.jobs,
      });
    }
  });

  chrome.runtime.onMessage.addListener((msg) => {
    if (!msg || typeof msg !== "object") return;

    if (msg.type === "APP_SYNC_CAMPAIGNS" && Array.isArray(msg.campaigns)) {
      window.postMessage(
        {
          type: "OUTFLOW_EXT_CAMPAIGNS_SYNC",
          campaigns: msg.campaigns,
        },
        "*"
      );
    }

    if (msg.type === "APP_OUTREACH_UPDATES" && Array.isArray(msg.updates)) {
      window.postMessage(
        {
          type: "OUTFLOW_EXT_OUTREACH_UPDATES",
          updates: msg.updates,
          notice: msg.notice || "",
        },
        "*"
      );
    }

    if (msg.type === "APP_OUTREACH_LOGS" && msg.payload) {
      window.postMessage(
        {
          type: "OUTFLOW_EXT_OUTREACH_LOGS",
          payload: msg.payload,
        },
        "*"
      );
    }
  });

  notifyAppReady();
})();
