import React from "react";
import { Delete02Icon, Add01Icon } from "@hugeicons/core-free-icons";
import type { CampaignStep } from "../../types/outflow";
import { formatKeywordList, parseKeywordInput } from "../../utils/outreach";
import { Card } from "../ui/Card";
import { Input } from "../ui/Input";
import { Toggle } from "../ui/Toggle";
import { Icon } from "../ui/Icon";

interface CampaignStepCardProps {
  step: CampaignStep;
  index: number;
  canDelete: boolean;
  onChange: (updated: CampaignStep) => void;
  onDelete: () => void;
}

export function CampaignStepCard({
  step,
  index,
  canDelete,
  onChange,
  onDelete,
}: CampaignStepCardProps) {
  const hasMessage = step.messageTemplate.trim().length > 0;
  const hasHoldingError = step.isHandoffStep && !step.holdingReply.trim();

  const cardState = hasHoldingError
    ? "error"
    : hasMessage
    ? "active"
    : "empty";

  const appendVariable = (variable: string) => {
    const spacer =
      step.messageTemplate && !step.messageTemplate.endsWith(" ") ? " " : "";
    onChange({
      ...step,
      messageTemplate: `${step.messageTemplate}${spacer}${variable}`,
    });
  };

  return (
    <Card state={cardState} padding="md" className="space-y-4">
      <div className="flex items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-3">
        <div className="flex items-center gap-2.5 flex-1 min-w-0">
          <span className="text-xs font-mono font-semibold text-[var(--accent-ink)] tabular-nums shrink-0">
            {String(index + 1).padStart(2, "0")}.
          </span>
          <input
            type="text"
            value={step.title}
            onChange={(e) => onChange({ ...step, title: e.target.value })}
            placeholder={`Step ${index + 1}`}
            aria-label={`Step ${index + 1} title`}
            className="flex-1 min-w-0 bg-transparent text-sm font-semibold text-[var(--text-primary)] placeholder:text-[var(--text-faint)] outline-none border-b border-transparent focus:border-[var(--accent-ink)] py-0.5"
          />
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <Toggle
            label="Final Handoff"
            checked={step.isHandoffStep}
            onChange={(checked) =>
              onChange({ ...step, isHandoffStep: checked })
            }
          />
          {canDelete && (
            <button
              type="button"
              onClick={onDelete}
              aria-label={`Delete step ${index + 1}`}
              className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--status-error)] hover:bg-[var(--bg-surface-alt)] transition-colors cursor-pointer"
            >
              <Icon icon={Delete02Icon} size={15} />
            </button>
          )}
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <label className="text-xs font-medium text-[var(--text-secondary)]">
            Outbound Message Template
          </label>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => appendVariable("{{name}}")}
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[var(--bg-surface-alt)] border border-[var(--border-hairline)] hover:border-[var(--accent-ink)] text-[11px] font-mono text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
            >
              <Icon icon={Add01Icon} size={11} />
              <span>{"{{name}}"}</span>
            </button>
            <button
              type="button"
              onClick={() => appendVariable("{{website}}")}
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[var(--bg-surface-alt)] border border-[var(--border-hairline)] hover:border-[var(--accent-ink)] text-[11px] font-mono text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
            >
              <Icon icon={Add01Icon} size={11} />
              <span>{"{{website}}"}</span>
            </button>
          </div>
        </div>

        <textarea
          value={step.messageTemplate}
          onChange={(e) =>
            onChange({ ...step, messageTemplate: e.target.value })
          }
          placeholder="Hi {{name}}, ..."
          rows={3}
          aria-label={`Step ${index + 1} message`}
          className="w-full p-3 rounded-lg bg-[var(--bg-input)] border border-[var(--border-hairline)] focus:border-[var(--accent-ink)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-faint)] outline-none resize-y"
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <Input
          label="Positive Keywords (Next / Handoff)"
          value={formatKeywordList(step.positiveKeywords)}
          onChange={(e) =>
            onChange({
              ...step,
              positiveKeywords: parseKeywordInput(e.target.value),
            })
          }
          placeholder="yes, yeah, sure, interested, send"
        />

        <Input
          label="Negative Keywords (Ignore)"
          value={formatKeywordList(step.negativeKeywords)}
          onChange={(e) =>
            onChange({
              ...step,
              negativeKeywords: parseKeywordInput(e.target.value),
            })
          }
          placeholder="no, nope, not interested, stop"
        />
      </div>

      {step.isHandoffStep && (
        <div className="space-y-1.5 pt-2 border-t border-[var(--border-hairline)]">
          <label className="text-xs font-medium text-[var(--accent-ink)]">
            Handoff Holding Reply
          </label>
          <textarea
            value={step.holdingReply}
            onChange={(e) =>
              onChange({ ...step, holdingReply: e.target.value })
            }
            placeholder="Sure! Sending my portfolio link in a minute."
            rows={2}
            aria-label={`Step ${index + 1} holding reply`}
            className={`w-full p-3 rounded-lg bg-[var(--bg-input)] border text-sm text-[var(--text-primary)] placeholder:text-[var(--text-faint)] outline-none resize-y ${
              hasHoldingError
                ? "border-[var(--status-error)]"
                : "border-[var(--border-hairline)] focus:border-[var(--accent-ink)]"
            }`}
          />
        </div>
      )}
    </Card>
  );
}
