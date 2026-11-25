import React from "react";
import {
  File01Icon,
  SentIcon,
} from "@hugeicons/core-free-icons";
import type { WorkspaceSection } from "../../types/outflow";
import { Icon } from "../ui/Icon";

interface WorkspaceSectionSwitchProps {
  section: WorkspaceSection;
  onChange: (section: WorkspaceSection) => void;
  leadsCount: number;
  outreachCount: number;
}

export function WorkspaceSectionSwitch({
  section,
  onChange,
  leadsCount,
  outreachCount,
}: WorkspaceSectionSwitchProps) {
  const items: {
    id: WorkspaceSection;
    label: string;
    count: number;
    icon: typeof File01Icon;
  }[] = [
    { id: "scrape", label: "Scrape & Leads", count: leadsCount, icon: File01Icon },
    { id: "outreach", label: "Outreach", count: outreachCount, icon: SentIcon },
  ];

  return (
    <div
      role="tablist"
      aria-label="Workspace sections"
      className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] overflow-x-auto max-w-full"
    >
      {items.map((item) => {
        const active = section === item.id;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.id)}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer ${
              active
                ? "bg-[var(--accent-lime)] text-[#000000]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
            }`}
          >
            <Icon icon={item.icon} size={15} />
            <span>{item.label}</span>
            <span
              className={`tabular-nums text-[11px] font-mono px-1.5 py-0.5 rounded ${
                active ? "bg-[#000000]/10 text-[#000000]" : "bg-[var(--bg-surface-alt)] text-[var(--text-muted)]"
              }`}
            >
              {item.count}
            </span>
          </button>
        );
      })}
    </div>
  );
}
