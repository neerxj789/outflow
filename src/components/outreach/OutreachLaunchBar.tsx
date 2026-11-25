import React, { useState, useEffect } from "react";
import { SentIcon, WorkflowSquare10Icon } from "@hugeicons/core-free-icons";
import type { Business, OutreachCampaign } from "../../types/outflow";
import { Card } from "../ui/Card";
import { Dropdown } from "../ui/Dropdown";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { Message } from "../ui/Message";

interface OutreachLaunchBarProps {
  campaigns: OutreachCampaign[];
  filteredLeads: Business[];
  onLaunchOutreach: (
    campaign: OutreachCampaign,
    leads: Business[]
  ) => { ok: boolean; message: string };
  onOpenCampaigns: () => void;
}

export function OutreachLaunchBar({
  campaigns,
  filteredLeads,
  onLaunchOutreach,
  onOpenCampaigns,
}: OutreachLaunchBarProps) {
  const [selectedCampaignId, setSelectedCampaignId] = useState<string>(
    campaigns[0]?.id || ""
  );
  const [feedback, setFeedback] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    if (
      campaigns.length > 0 &&
      !campaigns.some((c) => c.id === selectedCampaignId)
    ) {
      setSelectedCampaignId(campaigns[0].id);
    }
  }, [campaigns, selectedCampaignId]);

  const phoneReadyCount = filteredLeads.filter(
    (b) => b.number && b.number.trim() !== ""
  ).length;

  const selectedCampaign = campaigns.find((c) => c.id === selectedCampaignId);

  const isEmpty = campaigns.length === 0 || phoneReadyCount === 0;

  const handleLaunch = () => {
    if (!selectedCampaign) return;
    const res = onLaunchOutreach(selectedCampaign, filteredLeads);
    setFeedback({
      tone: res.ok ? "success" : "error",
      text: res.message,
    });
  };

  return (
    <Card
      state={isEmpty ? "empty" : feedback?.tone === "error" ? "error" : "default"}
      padding="md"
      className="flex flex-col lg:flex-row lg:items-center justify-between gap-4"
    >
      <div className="flex items-center gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <Icon
            icon={WorkflowSquare10Icon}
            size={18}
            className="text-[var(--accent-ink)]"
          />
          <span className="text-sm font-semibold text-[var(--text-primary)] whitespace-nowrap">
            WhatsApp Outreach
          </span>
        </div>

        <span className="text-xs font-mono text-[var(--text-muted)] tabular-nums">
          {phoneReadyCount} phone leads ready
        </span>

        {feedback && <Message tone={feedback.tone} text={feedback.text} />}
      </div>

      <div className="flex items-center gap-2.5 flex-wrap">
        {campaigns.length === 0 ? (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={onOpenCampaigns}
          >
            Create Campaign First
          </Button>
        ) : (
          <>
            <Dropdown
              ariaLabel="Select outreach campaign"
              value={selectedCampaignId}
              onChange={setSelectedCampaignId}
              options={campaigns.map((c) => ({
                value: c.id,
                label: c.name,
              }))}
              className="min-w-[200px]"
            />
            <Button
              type="button"
              variant="primary"
              size="sm"
              icon={SentIcon}
              disabled={!selectedCampaign || phoneReadyCount === 0}
              onClick={handleLaunch}
            >
              Start WhatsApp Outreach
            </Button>
          </>
        )}
      </div>
    </Card>
  );
}
