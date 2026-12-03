(() => {
  if (window.__OUTFLOW_OVERLAY_HANDLER__) {
    try {
      chrome.runtime.onMessage.removeListener(window.__OUTFLOW_OVERLAY_HANDLER__);
    } catch {
      // ignore stale listener errors
    }
  }

  const HOST_ID = "__outflow_floating_hud__";
  let hostEl = null;
  let shadow = null;
  let dismissedManually = false;
  let lastStateKey = "";

  function ensureShadow() {
    if (hostEl && document.documentElement.contains(hostEl)) {
      return shadow;
    }
    hostEl = document.createElement("div");
    hostEl.id = HOST_ID;
    hostEl.style.cssText =
      "all:initial;position:fixed;bottom:18px;right:18px;z-index:2147483647;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;";
    shadow = hostEl.attachShadow({ mode: "open" });
    document.documentElement.appendChild(hostEl);
    return shadow;
  }

  function removeHud() {
    if (hostEl && hostEl.parentNode) {
      hostEl.parentNode.removeChild(hostEl);
    }
    hostEl = null;
    shadow = null;
  }

  function renderHud(state) {
    if (!state || !state.active) {
      dismissedManually = false;
      removeHud();
      return;
    }

    if (state.verificationRequired) {
      dismissedManually = false;
    }

    if (dismissedManually) {
      removeHud();
      return;
    }

    const key = JSON.stringify({
      active: state.active,
      mode: state.mode,
      paused: state.paused,
      verifying: state.verificationRequired,
      title: state.title,
      detail: state.detail,
    });
    if (key === lastStateKey && hostEl && document.documentElement.contains(hostEl)) {
      return;
    }
    lastStateKey = key;

    const root = ensureShadow();
    const isVerifying = Boolean(state.verificationRequired);
    const isPaused = Boolean(state.paused);
    const dotColor = isVerifying
      ? "#fbbf24"
      : isPaused
      ? "#9ca3af"
      : "#b8f153";

    root.innerHTML = `
      <style>
        * { box-sizing: border-box; font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
        .pill {
          display: flex;
          align-items: center;
          gap: 10px;
          background: #141619;
          color: #f3f4f6;
          border: 1px solid ${isVerifying ? "rgba(251, 191, 36, 0.55)" : "#2a2e36"};
          border-radius: 12px;
          padding: 8px 10px;
          box-shadow: 0 14px 34px rgba(0, 0, 0, 0.48);
          max-width: 380px;
          font-size: 12px;
          line-height: 1.3;
        }
        .dot {
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: ${dotColor};
          flex-shrink: 0;
          box-shadow: 0 0 0 3px ${isVerifying ? "rgba(251,191,36,0.2)" : "rgba(184,241,83,0.18)"};
        }
        .info {
          display: flex;
          flex-direction: column;
          min-width: 0;
          flex: 1;
        }
        .title {
          font-weight: 600;
          color: #f3f4f6;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          font-size: 12px;
        }
        .detail {
          font-size: 11px;
          color: #9ca3af;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .actions {
          display: flex;
          align-items: center;
          gap: 5px;
          flex-shrink: 0;
        }
        button {
          border: 1px solid #2e333c;
          background: #20242b;
          color: #f3f4f6;
          border-radius: 7px;
          height: 26px;
          padding: 0 9px;
          font-size: 11px;
          font-weight: 600;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 4px;
          transition: background-color 0.12s ease, transform 0.08s ease;
        }
        button:hover { background: #2a2f38; }
        button:active { transform: scale(0.96); }
        button.resume {
          background: #b8f153;
          color: #111214;
          border-color: #b8f153;
        }
        button.resume:hover { background: #c7f770; }
        button.stop {
          background: rgba(239, 68, 68, 0.14);
          color: #f87171;
          border-color: rgba(239, 68, 68, 0.35);
        }
        button.stop:hover { background: rgba(239, 68, 68, 0.24); }
        button.close {
          width: 24px;
          padding: 0;
          justify-content: center;
          background: transparent;
          border-color: transparent;
          color: #6b7280;
        }
        button.close:hover {
          color: #f3f4f6;
          background: #20242b;
        }
      </style>
      <div class="pill" role="region" aria-label="Outflow Control Bar">
        <span class="dot"></span>
        <div class="info">
          <div class="title" id="hud-title"></div>
          <div class="detail" id="hud-detail"></div>
        </div>
        <div class="actions">
          ${
            isPaused || isVerifying
              ? `<button type="button" class="resume" id="hud-resume-btn" title="Resume">
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>
                  <span>Resume</span>
                </button>`
              : `<button type="button" id="hud-pause-btn" title="Pause">
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>
                  <span>Pause</span>
                </button>`
          }
          <button type="button" class="stop" id="hud-stop-btn" title="Stop">
            <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="5" width="14" height="14" rx="2"/></svg>
            <span>Stop</span>
          </button>
          <button type="button" class="close" id="hud-hide-btn" title="Hide bar on this tab">
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>
      </div>
    `;

    const titleEl = root.getElementById("hud-title");
    const detailEl = root.getElementById("hud-detail");
    if (titleEl) titleEl.textContent = state.title || "Outflow";
    if (detailEl) detailEl.textContent = state.detail || "";

    root.getElementById("hud-pause-btn")?.addEventListener("click", () => {
      chrome.runtime.sendMessage({ type: "PAUSE_TASK", mode: state.mode });
    });

    root.getElementById("hud-resume-btn")?.addEventListener("click", () => {
      chrome.runtime.sendMessage({ type: "RESUME_TASK", mode: state.mode });
    });

    root.getElementById("hud-stop-btn")?.addEventListener("click", () => {
      chrome.runtime.sendMessage({
        type: state.mode === "outreach" ? "STOP_OUTREACH" : "STOP_SCRAPE",
      });
    });

    root.getElementById("hud-hide-btn")?.addEventListener("click", () => {
      dismissedManually = true;
      removeHud();
    });
  }

  const overlayHandler = (msg) => {
    if (msg?.type === "OVERLAY_STATE") {
      renderHud(msg.payload);
    }
  };
  window.__OUTFLOW_OVERLAY_HANDLER__ = overlayHandler;
  window.__OUTFLOW_OVERLAY_LOADED__ = true;
  chrome.runtime.onMessage.addListener(overlayHandler);

  // Sync current state on tab load/navigation
  try {
    chrome.runtime.sendMessage({ type: "GET_OVERLAY_STATE" }, (res) => {
      if (chrome.runtime.lastError) return;
      if (res) renderHud(res);
    });
  } catch {
    // ignore
  }
})();
