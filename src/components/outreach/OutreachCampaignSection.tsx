import React, { useEffect, useRef, useState } from "react";
import {
  SentIcon,
  Mail01Icon,
  Call02Icon,
  StopIcon,
  Tick02Icon,
  Cancel01Icon,
} from "@hugeicons/core-free-icons";
import type {
  OutreachLogEntry,
  OutreachPlatform,
  TabData,
} from "../../types/outflow";
import {
  OUTREACH_PRESETS,
  buildWhatsAppChatUrl,
  normalizePhoneForWhatsApp,
  renderTemplateMessage,
} from "../../utils/outreach";
import { Card } from "../ui/Card";
import { Dropdown } from "../ui/Dropdown";
import { Input } from "../ui/Input";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { Alert } from "../ui/Alert";

interface OutreachCampaignSectionProps {
  tabs: TabData[];
  activeTabId: string;
  onUpdateLeadStatus: (leadId: string, status: string) => void;
  extensionConnected: boolean;
}

export function OutreachCampaignSection({
  tabs,
  activeTabId,
  onUpdateLeadStatus,
  extensionConnected,
}: OutreachCampaignSectionProps) {
  const [selectedListId, setSelectedListId] = useState<string>(
    activeTabId || tabs[0]?.id || ""
  );
  const [platform, setPlatform] = useState<OutreachPlatform>("whatsapp");
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    OUTREACH_PRESETS[0].id
  );
  const [subject, setSubject] = useState(OUTREACH_PRESETS[0].subject);
  const [message, setMessage] = useState(OUTREACH_PRESETS[0].message);

  const [isRunning, setIsRunning] = useState(false);
  const stopRef = useRef(false);
  const [logs, setLogs] = useState<OutreachLogEntry[]>([]);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const leadsInList =
    selectedListId === "__all__"
      ? tabs.flatMap((t) => t.businesses || [])
      : (tabs.find((t) => t.id === selectedListId) || tabs[0])?.businesses || [];

  const eligibleLeads = leadsInList.filter((b) => {
    if (platform === "whatsapp") {
      return Boolean(b.number && b.number.trim());
    }
    return Boolean(b.email && b.email.trim());
  });

  // Listen for live execution logs streamed from the Chrome Extension
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (
        event.data?.type === "OUTFLOW_EXT_OUTREACH_LOGS" &&
        event.data.payload
      ) {
        const p = event.data.payload;
        if (Array.isArray(p.logs)) {
          setLogs(p.logs);
        }
        setIsRunning(p.status === "running");
        if (p.statusText) {
          setStatusMessage(p.statusText);
        }
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  const handleTemplateSelect = (templateId: string) => {
    setSelectedTemplateId(templateId);
    const preset = OUTREACH_PRESETS.find((p) => p.id === templateId);
    if (preset) {
      setSubject(preset.subject);
      setMessage(preset.message);
    }
  };

  const appendVariable = (varTag: string) => {
    const spacer = message && !message.endsWith(" ") ? " " : "";
    setMessage(`${message}${spacer}${varTag}`);
  };

  const handleStop = () => {
    stopRef.current = true;
    setIsRunning(false);
    setStatusMessage("Outreach stopped.");
    if (extensionConnected) {
      window.postMessage({ type: "OUTFLOW_STOP_OUTREACH" }, "*");
    }
  };

  const handleStartOutreach = async () => {
    if (eligibleLeads.length === 0) {
      setStatusMessage(
        platform === "whatsapp"
          ? "No contacts with phone numbers found in this list."
          : "No contacts with email addresses found in this list."
      );
      return;
    }

    if (platform === "email" && !subject.trim()) {
      setStatusMessage("Please enter an email subject line.");
      return;
    }

    if (!message.trim()) {
      setStatusMessage("Please enter a message.");
      return;
    }

    setIsRunning(true);
    stopRef.current = false;

    // When Chrome extension is connected, run real single-tab WhatsApp / Gmail automation via extension
    if (extensionConnected) {
      setStatusMessage(
        platform === "whatsapp"
          ? "Opening visible WhatsApp Web tab..."
          : "Opening visible Gmail tab..."
      );
      window.postMessage(
        {
          type: "OUTFLOW_START_WHATSAPP_OUTREACH",
          campaign: {
            id: selectedTemplateId,
            name:
              OUTREACH_PRESETS.find((p) => p.id === selectedTemplateId)?.name ||
              "Direct Outreach",
            defaultCountryCode: "+91",
            delayMinSec: 5,
            delayMaxSec: 10,
            dailyCap: 100,
            steps: [{ id: "1", messageTemplate: message, isHandoffStep: false }],
          },
          platform,
          subject,
          message,
          leads: eligibleLeads,
        },
        "*"
      );
      return;
    }

    // Fallback when extension is not installed: open one visible tab per lead safely
    setStatusMessage(
      "Outflow Chrome Extension not detected — install/open the extension sidebar for automated single-tab sending."
    );
    const initialLogs: OutreachLogEntry[] = eligibleLeads.map((lead) => ({
      id: crypto.randomUUID(),
      leadId: lead.id,
      target: platform === "whatsapp" ? lead.number : lead.email,
      platform,
      status: "queued",
      text: `queued: ${lead.name || (platform === "whatsapp" ? lead.number : lead.email)}`,
      timestamp: new Date().toLocaleTimeString(),
    }));
    setLogs(initialLogs);

    for (let i = 0; i < eligibleLeads.length; i++) {
      if (stopRef.current) break;

      const lead = eligibleLeads[i];
      const targetIdentifier =
        platform === "whatsapp" ? lead.number : lead.email;
      const displayContact = lead.name || targetIdentifier;

      setLogs((prev) =>
        prev.map((item, idx) =>
          idx === i
            ? {
                ...item,
                status: "sending",
                text:
                  platform === "whatsapp"
                    ? `opening chat for ${displayContact}...`
                    : `opening compose for ${displayContact}...`,
              }
            : item
        )
      );

      await new Promise((r) => setTimeout(r, 600));
      if (stopRef.current) break;

      if (platform === "whatsapp") {
        const normalized = normalizePhoneForWhatsApp(lead.number, "+91");
        if (!normalized || normalized.length < 8) {
          setLogs((prev) =>
            prev.map((item, idx) =>
              idx === i
                ? {
                    ...item,
                    status: "error",
                    text: `send error: ${displayContact} invalid phone`,
                  }
                : item
            )
          );
          onUpdateLeadStatus(lead.id, "Not on WhatsApp");
          continue;
        }

        const chatUrl = buildWhatsAppChatUrl(lead.number, "+91");
        const renderedMsg = renderTemplateMessage(message, lead);
        window.open(
          `${chatUrl}?text=${encodeURIComponent(renderedMsg)}`,
          "_blank"
        );

        setLogs((prev) =>
          prev.map((item, idx) =>
            idx === i
              ? {
                  ...item,
                  status: "sent",
                  text: `opened WhatsApp for ${lead.number}`,
                }
              : item
          )
        );
        onUpdateLeadStatus(lead.id, "Contacted");
      } else {
        const emailAddr = (lead.email || "").trim();
        if (!emailAddr || !emailAddr.includes("@")) {
          setLogs((prev) =>
            prev.map((item, idx) =>
              idx === i
                ? {
                    ...item,
                    status: "error",
                    text: `send error: ${displayContact} email not available`,
                  }
                : item
            )
          );
          continue;
        }

        const renderedSub = renderTemplateMessage(subject, lead);
        const renderedMsg = renderTemplateMessage(message, lead);
        window.open(
          `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(
            emailAddr
          )}&su=${encodeURIComponent(renderedSub)}&body=${encodeURIComponent(
            renderedMsg
          )}`,
          "_blank"
        );

        setLogs((prev) =>
          prev.map((item, idx) =>
            idx === i
              ? {
                  ...item,
                  status: "sent",
                  text: `opened Gmail draft for ${emailAddr}`,
                }
              : item
          )
        );
      }

      await new Promise((r) => setTimeout(r, 1200));
    }

    setIsRunning(false);
  };

  const totalAllLeads = tabs.reduce((acc, t) => acc + t.businesses.length, 0);
  const listOptions = [
    { value: "__all__", label: `All Contacts (${totalAllLeads} leads)` },
    ...tabs.map((t) => ({
      value: t.id,
      label: `${t.name} (${t.businesses.length} leads)`,
    })),
  ];

  const templateOptions = OUTREACH_PRESETS.map((p) => ({
    value: p.id,
    label: p.name,
  }));

  return (
    <section aria-label="Outreach campaigns" className="space-y-6">
      <Card padding="lg" className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--border-hairline)] pb-4">
          <div>
            <h2 className="font-serif text-2xl text-[var(--text-primary)]">
              Outreach Campaigns
            </h2>
            <div className="text-xs text-[var(--text-muted)] mt-1">
              Select your list, choose WhatsApp or Email, personalize your message, and send outreach.
            </div>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-surface-alt)] border border-[var(--border-hairline)] shrink-0">
            <button
              type="button"
              onClick={() => setPlatform("whatsapp")}
              className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                platform === "whatsapp"
                  ? "bg-[var(--accent-lime)] text-[#000000]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Icon icon={Call02Icon} size={14} />
              <span>WhatsApp</span>
            </button>
            <button
              type="button"
              onClick={() => setPlatform("email")}
              className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                platform === "email"
                  ? "bg-[var(--accent-lime)] text-[#000000]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Icon icon={Mail01Icon} size={14} />
              <span>Email</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[var(--text-secondary)]">
              Target Lead List
            </label>
            <Dropdown
              ariaLabel="Select Target List"
              value={selectedListId}
              onChange={setSelectedListId}
              options={listOptions}
            />
            <div className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
              {eligibleLeads.length} of {leadsInList.length} contacts have a valid{" "}
              {platform === "whatsapp" ? "phone number" : "email address"}.
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[var(--text-secondary)]">
              Message Template Preset (4-5 options)
            </label>
            <Dropdown
              ariaLabel="Select Template Preset"
              value={selectedTemplateId}
              onChange={handleTemplateSelect}
              options={templateOptions}
            />
          </div>
        </div>

        {platform === "email" && (
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[var(--text-secondary)]">
              Email Subject Line
            </label>
            <Input
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Creative design & video production support for {{name}}"
            />
          </div>
        )}

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <label className="text-xs font-semibold text-[var(--text-secondary)]">
              {platform === "whatsapp" ? "WhatsApp Message" : "Email Body Message"}
            </label>
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[11px] text-[var(--text-muted)]">Insert:</span>
              <button
                type="button"
                onClick={() => appendVariable("{{name}}")}
                className="px-2 py-0.5 rounded bg-[var(--bg-surface-alt)] border border-[var(--border-hairline)] hover:border-[var(--accent-ink)] text-[11px] font-mono text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {"{{name}}"}
              </button>
              <button
                type="button"
                onClick={() => appendVariable("{{website}}")}
                className="px-2 py-0.5 rounded bg-[var(--bg-surface-alt)] border border-[var(--border-hairline)] hover:border-[var(--accent-ink)] text-[11px] font-mono text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {"{{website}}"}
              </button>
              <button
                type="button"
                onClick={() => appendVariable("{{number}}")}
                className="px-2 py-0.5 rounded bg-[var(--bg-surface-alt)] border border-[var(--border-hairline)] hover:border-[var(--accent-ink)] text-[11px] font-mono text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {"{{number}}"}
              </button>
              <button
                type="button"
                onClick={() => appendVariable("{{email}}")}
                className="px-2 py-0.5 rounded bg-[var(--bg-surface-alt)] border border-[var(--border-hairline)] hover:border-[var(--accent-ink)] text-[11px] font-mono text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {"{{email}}"}
              </button>
            </div>
          </div>

          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            rows={4}
            className="w-full p-3.5 rounded-lg bg-[var(--bg-input)] border border-[var(--border-hairline)] focus:border-[var(--accent-ink)] text-sm text-[var(--text-primary)] outline-none resize-y font-sans leading-relaxed"
            placeholder="Type your message here..."
          />
        </div>

        {statusMessage && (
          <Alert
            variant="info"
            message={statusMessage}
            onDismiss={() => setStatusMessage(null)}
          />
        )}

        <div className="flex items-center justify-between gap-3 pt-2 border-t border-[var(--border-hairline)] flex-wrap">
          <div className="text-xs text-[var(--text-muted)] font-mono">
            {isRunning ? (
              <span className="text-[var(--accent-ink)] animate-pulse">
                Outreach running...
              </span>
            ) : (
              <span>Ready to send to {eligibleLeads.length} contacts</span>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            {logs.length > 0 && !isRunning && (
              <Button
                type="button"
                variant="ghost"
                size="md"
                onClick={() => setLogs([])}
              >
                Clear Log
              </Button>
            )}

            {isRunning ? (
              <Button
                type="button"
                variant="danger"
                size="md"
                icon={StopIcon}
                onClick={handleStop}
              >
                Stop Outreach
              </Button>
            ) : (
              <Button
                type="button"
                variant="primary"
                size="md"
                icon={SentIcon}
                disabled={eligibleLeads.length === 0}
                onClick={handleStartOutreach}
              >
                Send Outreach
              </Button>
            )}
          </div>
        </div>
      </Card>

      {/* Execution Progress & Status Log List */}
      <Card padding="md" className="space-y-3">
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-2.5">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-[var(--text-primary)]">
              Execution Log
            </span>
            <span className="text-xs font-mono text-[var(--text-muted)] tabular-nums">
              ({logs.length} entries)
            </span>
          </div>

          {logs.some((l) => l.status === "sending") && (
            <span className="text-xs font-mono text-[var(--accent-ink)] animate-pulse">
              Sending in progress...
            </span>
          )}
        </div>

        {logs.length === 0 ? (
          <div className="py-8 text-center text-xs text-[var(--text-faint)]">
            Click "Send Outreach" above to start sending. Real-time delivery logs will appear here.
          </div>
        ) : (
          <div className="space-y-1.5 max-h-72 overflow-y-auto font-mono text-xs">
            {logs.map((log) => {
              if (log.status === "sending") {
                return (
                  <div
                    key={log.id}
                    className="flex items-center justify-between p-2 rounded-lg bg-[var(--accent-surface)] border border-[var(--accent-ink)]/40 text-[var(--accent-ink)] animate-pulse"
                  >
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-[var(--accent-ink)] animate-ping" />
                      <span>{log.text}</span>
                    </div>
                    <span className="text-[10px] opacity-75">{log.timestamp}</span>
                  </div>
                );
              }

              if (log.status === "error") {
                return (
                  <div
                    key={log.id}
                    className="flex items-center justify-between p-2 rounded-lg bg-[var(--status-error-bg)] border border-[var(--status-error)]/40 text-[var(--status-error)]"
                  >
                    <div className="flex items-center gap-2">
                      <Icon icon={Cancel01Icon} size={14} />
                      <span>{log.text}</span>
                    </div>
                    <span className="text-[10px] opacity-75">{log.timestamp}</span>
                  </div>
                );
              }

              if (log.status === "sent") {
                return (
                  <div
                    key={log.id}
                    className="flex items-center justify-between p-2 rounded-lg bg-[var(--bg-surface-alt)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
                  >
                    <div className="flex items-center gap-2">
                      <Icon icon={Tick02Icon} size={14} className="text-[var(--accent-ink)]" />
                      <span>{log.text}</span>
                    </div>
                    <span className="text-[10px] text-[var(--text-faint)]">{log.timestamp}</span>
                  </div>
                );
              }

              return (
                <div
                  key={log.id}
                  className="flex items-center justify-between p-2 rounded-lg bg-[var(--bg-surface-alt)] text-[var(--text-faint)]"
                >
                  <div className="flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--text-faint)]" />
                    <span>{log.text}</span>
                  </div>
                  <span className="text-[10px]">{log.timestamp}</span>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </section>
  );
}
