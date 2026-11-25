import React, { useState } from "react";
import {
  Call02Icon,
  Copy01Icon,
  Link01Icon,
  Message01Icon,
  Notification01Icon,
  Tick02Icon,
  Cancel01Icon,
} from "@hugeicons/core-free-icons";
import type { Business, OutreachCampaign } from "../../types/outflow";
import { buildWhatsAppChatUrl } from "../../utils/outreach";
import { Card } from "../ui/Card";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { Message } from "../ui/Message";

interface HandoffQueueProps {
  leads: Business[];
  campaigns: OutreachCampaign[];
  onUpdateLead: (id: string, patch: Partial<Business>) => void;
}

export function HandoffQueue({
  leads,
  campaigns,
  onUpdateLead,
}: HandoffQueueProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleCopy = async (text: string, id: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setFeedback(`Copied ${text}`);
      setTimeout(() => {
        setCopiedId(null);
        setFeedback(null);
      }, 2000);
    } catch {
      setFeedback("Clipboard access blocked.");
    }
  };

  const hasInvalidPhone = leads.some(
    (l) => !buildWhatsAppChatUrl(l.number || "")
  );

  return (
    <section aria-label="Needs handoff queue" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Icon
            icon={Notification01Icon}
            size={20}
            className="text-[var(--accent-ink)]"
          />
          <h2 className="font-serif text-2xl text-[var(--text-primary)]">
            Handoff Queue
          </h2>
        </div>

        {feedback && <Message tone="success" text={feedback} />}
      </div>

      {leads.length === 0 ? (
        <Card
          state="empty"
          padding="lg"
          className="py-16 flex flex-col items-center justify-center text-center gap-3"
        >
          <div className="w-12 h-12 rounded-xl bg-[var(--bg-surface-alt)] border border-[var(--border-hairline)] flex items-center justify-center text-[var(--text-faint)]">
            <Icon icon={Message01Icon} size={22} />
          </div>
          <h3 className="text-lg font-medium text-[var(--text-primary)]">
            No leads awaiting manual handoff
          </h3>
        </Card>
      ) : (
        <Card
          state={hasInvalidPhone ? "error" : "active"}
          padding="none"
          className="overflow-hidden"
        >
          <div className="divide-y divide-[var(--border-hairline)]">
            {leads.map((lead) => {
              const campaign = campaigns.find((c) => c.id === lead.campaignId);
              const chatUrl = buildWhatsAppChatUrl(
                lead.number,
                campaign?.defaultCountryCode || ""
              );

              return (
                <div
                  key={lead.id}
                  className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[var(--bg-surface-hover)] transition-colors"
                >
                  <div className="space-y-2 min-w-0 flex-1">
                    <div className="flex items-center gap-3 flex-wrap">
                      <span className="text-base font-semibold text-[var(--text-primary)]">
                        {lead.name}
                      </span>
                      {campaign && (
                        <span className="text-xs font-mono text-[var(--accent-ink)]">
                          {campaign.name}
                        </span>
                      )}
                      {typeof lead.outreachStep === "number" && (
                        <span className="text-xs font-mono text-[var(--text-muted)] tabular-nums">
                          Step {lead.outreachStep + 1}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-4 flex-wrap text-sm">
                      {lead.number ? (
                        <span className="inline-flex items-center gap-1.5 font-mono text-[var(--text-primary)] tabular-nums">
                          <Icon icon={Call02Icon} size={14} />
                          <span>{lead.number}</span>
                          <button
                            type="button"
                            onClick={() => handleCopy(lead.number, lead.id)}
                            aria-label={`Copy ${lead.number}`}
                            className="p-1 text-[var(--text-muted)] hover:text-[var(--accent-ink)] cursor-pointer"
                          >
                            <Icon
                              icon={
                                copiedId === lead.id ? Tick02Icon : Copy01Icon
                              }
                              size={13}
                            />
                          </button>
                        </span>
                      ) : (
                        <span className="text-xs text-[var(--status-error)]">
                          Missing phone number
                        </span>
                      )}

                      {lead.lastReplySnippet && (
                        <span className="text-xs text-[var(--text-secondary)] truncate max-w-md">
                          “{lead.lastReplySnippet}”
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap shrink-0">
                    {chatUrl && (
                      <a
                        href={chatUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-2 h-9 px-3.5 rounded-lg text-xs font-semibold bg-[var(--accent-lime)] text-[#000000] hover:bg-[var(--accent-lime-hover)] transition-colors whitespace-nowrap shrink-0"
                      >
                        <Icon icon={Link01Icon} size={14} />
                        <span>Open WhatsApp Chat</span>
                      </a>
                    )}

                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      icon={Tick02Icon}
                      onClick={() =>
                        onUpdateLead(lead.id, { status: "Interested" })
                      }
                    >
                      Mark Interested
                    </Button>

                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      icon={Cancel01Icon}
                      onClick={() =>
                        onUpdateLead(lead.id, { status: "Not Interested" })
                      }
                    >
                      Ignore
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}
    </section>
  );
}
