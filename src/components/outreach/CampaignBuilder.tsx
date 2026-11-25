import React, { useState, useEffect, useRef } from "react";
import {
  Add01Icon,
  Delete02Icon,
  Download01Icon,
  RefreshIcon,
  Tick02Icon,
  Upload01Icon,
  WorkflowSquare10Icon,
} from "@hugeicons/core-free-icons";
import type { CampaignStep, OutreachCampaign } from "../../types/outflow";
import {
  createBlankCampaign,
  createBlankStep,
  validateCampaign,
} from "../../utils/outreach";
import { Card } from "../ui/Card";
import { Input } from "../ui/Input";
import { Button } from "../ui/Button";
import { Toggle } from "../ui/Toggle";
import { Alert } from "../ui/Alert";
import { Icon } from "../ui/Icon";
import { CampaignStepCard } from "./CampaignStepCard";

interface SeedCampaignButtonProps {
  onSeedCampaign: (campaign: OutreachCampaign) => void;
}

const devSeedModules = import.meta.glob<{
  SeedCampaignButton?: React.ComponentType<SeedCampaignButtonProps>;
}>("../../dev/SeedDataButton.tsx", { eager: true });

const DevSeedCampaignButton = Object.values(devSeedModules)[0]?.SeedCampaignButton;

interface CampaignBuilderProps {
  campaigns: OutreachCampaign[];
  extensionConnected: boolean;
  onSaveCampaign: (campaign: OutreachCampaign) => void;
  onDeleteCampaign: (id: string) => void;
  onSyncToExtension: () => void;
}

export function CampaignBuilder({
  campaigns,
  extensionConnected,
  onSaveCampaign,
  onDeleteCampaign,
  onSyncToExtension,
}: CampaignBuilderProps) {
  const [selectedId, setSelectedId] = useState<string>(
    campaigns[0]?.id || ""
  );
  const [draft, setDraft] = useState<OutreachCampaign | null>(
    campaigns[0] || null
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (campaigns.length === 0) {
      setSelectedId("");
      setDraft(null);
      return;
    }
    const found = campaigns.find((c) => c.id === selectedId);
    if (found) {
      setDraft(found);
    } else {
      setSelectedId(campaigns[0].id);
      setDraft(campaigns[0]);
    }
  }, [campaigns, selectedId]);

  const handleCreateNew = () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    const created = createBlankCampaign(campaigns.length);
    onSaveCampaign(created);
    setSelectedId(created.id);
    setDraft(created);
  };

  const handleSave = () => {
    if (!draft) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    const validationError = validateCampaign(draft);
    if (validationError) {
      setErrorMsg(validationError);
      return;
    }
    onSaveCampaign(draft);
    setSuccessMsg(`Saved "${draft.name}".`);
  };

  const handleDelete = (id: string) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    onDeleteCampaign(id);
  };

  const handleAddStep = () => {
    if (!draft) return;
    setDraft({
      ...draft,
      steps: [...draft.steps, createBlankStep(draft.steps.length + 1)],
    });
  };

  const handleUpdateStep = (stepIndex: number, updated: CampaignStep) => {
    if (!draft) return;
    setDraft({
      ...draft,
      steps: draft.steps.map((s, idx) => (idx === stepIndex ? updated : s)),
    });
  };

  const handleDeleteStep = (stepIndex: number) => {
    if (!draft || draft.steps.length <= 1) return;
    setDraft({
      ...draft,
      steps: draft.steps.filter((_, idx) => idx !== stepIndex),
    });
  };

  const handleExportJson = () => {
    if (campaigns.length === 0) return;
    const blob = new Blob([JSON.stringify(campaigns, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "outflow-campaigns.json";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const parsed = JSON.parse(String(ev.target?.result || "[]"));
        const list = Array.isArray(parsed) ? parsed : [parsed];
        let importedCount = 0;
        for (const item of list) {
          if (item && typeof item.name === "string" && Array.isArray(item.steps)) {
            onSaveCampaign({
              ...item,
              id: item.id || crypto.randomUUID(),
            });
            importedCount += 1;
          }
        }
        if (importedCount === 0) {
          setErrorMsg("No valid campaigns found in the JSON file.");
        } else {
          setErrorMsg(null);
          setSuccessMsg(`Imported ${importedCount} campaign(s).`);
        }
      } catch {
        setErrorMsg("Invalid campaign JSON file.");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const isEmpty = campaigns.length === 0 || !draft;

  return (
    <section aria-label="Campaign builder" className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Icon
            icon={WorkflowSquare10Icon}
            size={20}
            className="text-[var(--accent-ink)]"
          />
          <h2 className="font-serif text-2xl text-[var(--text-primary)]">
            Outreach Campaigns
          </h2>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {DevSeedCampaignButton && (
            <DevSeedCampaignButton
              onSeedCampaign={(campaign) => {
                onSaveCampaign(campaign);
                setSelectedId(campaign.id);
                setDraft(campaign);
                setSuccessMsg(`Seeded "${campaign.name}".`);
              }}
            />
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept=".json"
            onChange={handleImportJson}
            className="hidden"
          />

          <Button
            type="button"
            variant="secondary"
            size="sm"
            icon={Upload01Icon}
            onClick={() => fileInputRef.current?.click()}
          >
            Import JSON
          </Button>

          <Button
            type="button"
            variant="secondary"
            size="sm"
            icon={Download01Icon}
            disabled={campaigns.length === 0}
            onClick={handleExportJson}
          >
            Export JSON
          </Button>

          <Button
            type="button"
            variant="secondary"
            size="sm"
            icon={RefreshIcon}
            disabled={campaigns.length === 0}
            onClick={onSyncToExtension}
          >
            {extensionConnected ? "Sync Extension" : "Push to Extension"}
          </Button>

          <Button
            type="button"
            variant="primary"
            size="sm"
            icon={Add01Icon}
            onClick={handleCreateNew}
          >
            Create Campaign
          </Button>
        </div>
      </div>

      {errorMsg && (
        <Alert
          variant="error"
          message={errorMsg}
          onDismiss={() => setErrorMsg(null)}
        />
      )}

      {successMsg && (
        <Alert
          variant="success"
          message={successMsg}
          onDismiss={() => setSuccessMsg(null)}
        />
      )}

      {isEmpty ? (
        <Card
          state="empty"
          padding="lg"
          className="py-16 flex flex-col items-center justify-center text-center gap-4"
        >
          <div className="w-12 h-12 rounded-xl bg-[var(--bg-surface-alt)] border border-[var(--border-hairline)] flex items-center justify-center text-[var(--text-faint)]">
            <Icon icon={WorkflowSquare10Icon} size={22} />
          </div>
          <h3 className="text-lg font-medium text-[var(--text-primary)]">
            No outreach campaigns yet
          </h3>
          <Button
            type="button"
            variant="primary"
            size="md"
            icon={Add01Icon}
            onClick={handleCreateNew}
          >
            Create First Campaign
          </Button>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <Card padding="sm" className="lg:col-span-4 space-y-2">
            {campaigns.map((c) => {
              const active = c.id === draft.id;
              return (
                <div
                  key={c.id}
                  onClick={() => {
                    setSelectedId(c.id);
                    setErrorMsg(null);
                    setSuccessMsg(null);
                  }}
                  className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg border transition-colors cursor-pointer ${
                    active
                      ? "bg-[var(--bg-surface-alt)] border-[var(--accent-ink)] text-[var(--text-primary)]"
                      : "bg-transparent border-transparent hover:bg-[var(--bg-surface-hover)] text-[var(--text-secondary)]"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium truncate">{c.name}</div>
                    <div className="text-xs font-mono text-[var(--text-muted)] tabular-nums">
                      {c.steps.length} steps · {c.dailyCap}/day
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label={`Delete ${c.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDelete(c.id);
                    }}
                    className="p-1.5 rounded text-[var(--text-faint)] hover:text-[var(--status-error)] transition-colors cursor-pointer"
                  >
                    <Icon icon={Delete02Icon} size={14} />
                  </button>
                </div>
              );
            })}
          </Card>

          <Card
            state={errorMsg ? "error" : "active"}
            padding="lg"
            className="lg:col-span-8 space-y-6"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <Input
                label="Campaign Name"
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                placeholder="Digital Agency Outreach"
                className="sm:col-span-2"
              />

              <Input
                label="Default Country Code"
                value={draft.defaultCountryCode}
                onChange={(e) =>
                  setDraft({ ...draft, defaultCountryCode: e.target.value })
                }
                placeholder="+91"
              />

              <Input
                label="Daily Send Cap"
                type="number"
                min={1}
                max={500}
                value={String(draft.dailyCap)}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    dailyCap: Math.max(1, Number(e.target.value) || 1),
                  })
                }
              />

              <Input
                label="Min Delay (sec)"
                type="number"
                min={5}
                max={300}
                value={String(draft.delayMinSec)}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    delayMinSec: Math.max(5, Number(e.target.value) || 5),
                  })
                }
              />

              <Input
                label="Max Delay (sec)"
                type="number"
                min={5}
                max={600}
                value={String(draft.delayMaxSec)}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    delayMaxSec: Math.max(5, Number(e.target.value) || 5),
                  })
                }
              />

              <div className="sm:col-span-2 flex items-end pb-2">
                <Toggle
                  label="Desktop alert on Handoff"
                  checked={draft.handoffNotification}
                  onChange={(checked) =>
                    setDraft({ ...draft, handoffNotification: checked })
                  }
                />
              </div>
            </div>

            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Sequence Steps ({draft.steps.length})
                </h3>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  icon={Add01Icon}
                  onClick={handleAddStep}
                >
                  Add Step
                </Button>
              </div>

              <div className="space-y-4">
                {draft.steps.map((step, idx) => (
                  <CampaignStepCard
                    key={step.id}
                    step={step}
                    index={idx}
                    canDelete={draft.steps.length > 1}
                    onChange={(updated) => handleUpdateStep(idx, updated)}
                    onDelete={() => handleDeleteStep(idx)}
                  />
                ))}
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-[var(--border-hairline)]">
              <Button
                type="button"
                variant="primary"
                size="md"
                icon={Tick02Icon}
                onClick={handleSave}
              >
                Save Campaign
              </Button>
            </div>
          </Card>
        </div>
      )}
    </section>
  );
}
