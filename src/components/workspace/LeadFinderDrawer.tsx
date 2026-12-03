import React, { useMemo, useState } from "react";
import {
  Cancel01Icon,
  Copy01Icon,
  Link01Icon,
  Search01Icon,
  SparklesIcon,
  Tick02Icon,
} from "@hugeicons/core-free-icons";
import {
  DEFAULT_EXCLUDED_DOMAINS,
  TARGET_FINDER_PRESETS,
  generateSearchQueries,
  type QuerySafetyMode,
  type TargetFinderPreset,
} from "../../utils/searchOperators";
import { Card } from "../ui/Card";
import { Dropdown } from "../ui/Dropdown";
import { Input } from "../ui/Input";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";

interface LeadFinderDrawerProps {
  extensionConnected: boolean;
  onBatchSearchAndScrape: (
    jobs: Array<{
      url: string;
      tabName: string;
      filterHint?: "no-website" | "all";
    }>
  ) => void;
  onClose: () => void;
}

export function LeadFinderDrawer({
  extensionConnected,
  onBatchSearchAndScrape,
  onClose,
}: LeadFinderDrawerProps) {
  const [preset, setPreset] = useState<TargetFinderPreset>("general-b2b");
  const [querySafetyMode, setQuerySafetyMode] =
    useState<QuerySafetyMode>("safe-natural");
  const [niche, setNiche] = useState("");
  const [location, setLocation] = useState("");
  const [excludeDomains, setExcludeDomains] = useState(
    DEFAULT_EXCLUDED_DOMAINS
  );
  const [deselectedUrls, setDeselectedUrls] = useState<Set<string>>(new Set());
  const [copiedAll, setCopiedAll] = useState(false);

  const queries = useMemo(
    () =>
      generateSearchQueries({
        preset,
        niche,
        location,
        excludeDomains,
        querySafetyMode,
      }),
    [preset, niche, location, excludeDomains, querySafetyMode]
  );

  const selectedQueries = useMemo(
    () => queries.filter((q) => !deselectedUrls.has(q.url)),
    [queries, deselectedUrls]
  );

  const allSelected =
    queries.length > 0 && selectedQueries.length === queries.length;

  const toggleAll = () => {
    if (allSelected) {
      setDeselectedUrls(new Set(queries.map((q) => q.url)));
    } else {
      setDeselectedUrls(new Set());
    }
  };

  const toggleOne = (url: string) => {
    setDeselectedUrls((prev) => {
      const next = new Set(prev);
      if (next.has(url)) next.delete(url);
      else next.add(url);
      return next;
    });
  };

  const handleCopyAll = async () => {
    if (selectedQueries.length === 0) return;
    try {
      await navigator.clipboard.writeText(
        selectedQueries.map((q) => q.queryText).join("\n")
      );
      setCopiedAll(true);
      setTimeout(() => setCopiedAll(false), 1500);
    } catch {
      // ignore
    }
  };

  return (
    <Card padding="lg" className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Icon
            icon={Search01Icon}
            size={18}
            className="text-[var(--accent-ink)]"
          />
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Universal Multi-Keyword Lead Finder
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Search any industry or niche across tabs in round-robin order with spam-safe natural queries or deep operators.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Lead Finder"
          className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)] transition-colors cursor-pointer"
        >
          <Icon icon={Cancel01Icon} size={16} />
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
        <Dropdown
          label="Lead Category"
          value={preset}
          onChange={(val) => setPreset(val as TargetFinderPreset)}
          options={TARGET_FINDER_PRESETS}
        />
        <Dropdown
          label="Query Style"
          value={querySafetyMode}
          onChange={(val) => setQuerySafetyMode(val as QuerySafetyMode)}
          options={[
            { value: "safe-natural", label: "Safe Natural" },
            { value: "deep-operators", label: "Deep Operators" },
          ]}
        />
        <Input
          label="Keywords (comma separated)"
          value={niche}
          onChange={(e) => setNiche(e.target.value)}
          placeholder="dentists, real estate, plumbers"
        />
        <Input
          label="Locations (comma separated)"
          value={location}
          onChange={(e) => setLocation(e.target.value)}
          placeholder="Mumbai, Austin"
        />
      </div>

      {querySafetyMode === "deep-operators" &&
        preset !== "maps-local" &&
        preset !== "custom-raw" && (
          <Input
            label="Exclude Domains (-site:)"
            value={excludeDomains}
            onChange={(e) => setExcludeDomains(e.target.value)}
            placeholder="zillow.com, realtor.com, yelp.com"
          />
        )}

      {queries.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[var(--border-hairline)] bg-[var(--bg-surface-alt)] px-4 py-6 text-center text-xs text-[var(--text-muted)]">
          Enter any niche, profession, or keyword above to build your deduplicated search queue.
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--text-secondary)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={allSelected}
                onChange={toggleAll}
                className="accent-[var(--accent-lime)] rounded cursor-pointer"
              />
              <span>
                {selectedQueries.length} of {queries.length} queries selected
              </span>
            </label>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                icon={copiedAll ? Tick02Icon : Copy01Icon}
                disabled={selectedQueries.length === 0}
                onClick={handleCopyAll}
              >
                {copiedAll ? "Copied Queries" : "Copy Selected"}
              </Button>
              {extensionConnected && (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  icon={SparklesIcon}
                  disabled={selectedQueries.length === 0}
                  onClick={() =>
                    onBatchSearchAndScrape(
                      selectedQueries.map((q) => ({
                        url: q.url,
                        tabName: q.tabName,
                        filterHint: q.filterHint,
                      }))
                    )
                  }
                >
                  Scrape All Selected ({selectedQueries.length})
                </Button>
              )}
            </div>
          </div>

          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface-alt)] divide-y divide-[var(--border-hairline)] max-h-64 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {queries.map((q) => {
              const checked = !deselectedUrls.has(q.url);
              return (
                <div
                  key={q.id}
                  className="flex items-center gap-3 px-3.5 py-2.5 hover:bg-[var(--bg-surface-hover)] transition-colors"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleOne(q.url)}
                    className="accent-[var(--accent-lime)] rounded cursor-pointer shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                      {q.label}
                    </div>
                    <div
                      className="text-xs text-[var(--text-muted)] truncate"
                      title={q.queryText}
                    >
                      {q.queryText}
                    </div>
                  </div>
                  <a
                    href={q.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Open search in browser tab"
                    className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] transition-colors shrink-0"
                  >
                    <Icon icon={Link01Icon} size={14} />
                  </a>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </Card>
  );
}
