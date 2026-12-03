import { useState, useEffect, useMemo, useCallback } from "react";
import {
  LEAD_STATUSES,
  type Business,
  type ContactFilter,
  type DerivedAnalytics,
  type LeadStatus,
  type OutreachCampaign,
  type TabData,
} from "../types/outflow";
import {
  extractBusinesses,
  hasExternalWebsite,
  isGoogleOrMapsUrl,
} from "../utils/parser";

const STORAGE_KEY = "business-tabs";
const CAMPAIGNS_STORAGE_KEY = "outflow-campaigns";

export interface IncomingExtensionLead {
  name?: string;
  number?: string;
  email?: string;
  sourceLink?: string;
  website?: string;
}

export interface ExtensionOutreachUpdate {
  leadId?: string;
  name?: string;
  number?: string;
  status: LeadStatus | string;
  campaignId?: string;
  outreachStep?: number;
  lastOutreachAt?: string;
  lastReplySnippet?: string;
  outreachError?: string;
}

function loadInitialTabs(): TabData[] {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed: TabData[] = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((tab) => ({
          ...tab,
          businesses: (tab.businesses || []).map((b) => ({
            ...b,
            website: isGoogleOrMapsUrl(b.website) ? "" : b.website,
          })),
        }));
      }
    }
  } catch (err) {
    console.error("Failed to read stored tabs", err);
  }
  return [{ id: crypto.randomUUID(), name: "General", businesses: [] }];
}

function loadInitialCampaigns(): OutreachCampaign[] {
  try {
    const saved = localStorage.getItem(CAMPAIGNS_STORAGE_KEY);
    if (saved) {
      const parsed: OutreachCampaign[] = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch (err) {
    console.error("Failed to read stored campaigns", err);
  }
  return [];
}

function broadcastTabsToExtension(tabs: TabData[]) {
  try {
    window.postMessage({ type: "OUTFLOW_SYNC_TABS_TO_EXT", tabs }, "*");
  } catch {
    // Ignore window postMessage errors
  }
}

function broadcastCampaignsToExtension(campaigns: OutreachCampaign[]) {
  try {
    window.postMessage(
      { type: "OUTFLOW_SYNC_CAMPAIGNS_TO_EXT", campaigns },
      "*"
    );
  } catch {
    // Ignore window postMessage errors
  }
}

export function useOutflowStore() {
  const [tabs, setTabs] = useState<TabData[]>(loadInitialTabs);
  const [activeTabId, setActiveTabId] = useState<string>(() => tabs[0]?.id || "");
  const [campaigns, setCampaigns] =
    useState<OutreachCampaign[]>(loadInitialCampaigns);

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<LeadStatus | "All">("All");
  const [contactFilter, setContactFilter] = useState<ContactFilter>("all");
  const [onlyWithPhone, setOnlyWithPhone] = useState(false);

  const [storageError, setStorageError] = useState<string | null>(null);
  const [extensionNotice, setExtensionNotice] = useState<string | null>(null);
  const [extensionConnected, setExtensionConnected] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(tabs));
      broadcastTabsToExtension(tabs);
      setStorageError(null);
    } catch {
      setStorageError(
        "Browser storage limit reached. Export your list to keep a backup."
      );
    }
  }, [tabs]);

  useEffect(() => {
    try {
      localStorage.setItem(CAMPAIGNS_STORAGE_KEY, JSON.stringify(campaigns));
      broadcastCampaignsToExtension(campaigns);
      setStorageError(null);
    } catch {
      setStorageError(
        "Browser storage limit reached. Export your campaigns to keep a backup."
      );
    }
  }, [campaigns]);

  useEffect(() => {
    if (!tabs.find((t) => t.id === activeTabId) && tabs.length > 0) {
      setActiveTabId(tabs[0].id);
    }
  }, [tabs, activeTabId]);

  // Ping extension bridge on mount so bidirectional campaign sync starts cleanly
  useEffect(() => {
    const onPong = (event: MessageEvent) => {
      if (event.data?.type === "OUTFLOW_EXTENSION_READY") {
        setExtensionConnected(true);
        broadcastTabsToExtension(tabs);
        broadcastCampaignsToExtension(campaigns);
      }
    };
    window.addEventListener("message", onPong);
    window.postMessage({ type: "OUTFLOW_PING_EXTENSION" }, "*");
    return () => window.removeEventListener("message", onPong);
  }, [tabs, campaigns]);

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) || tabs[0],
    [tabs, activeTabId]
  );

  const analytics: DerivedAnalytics = useMemo(() => {
    const list = activeTab?.businesses || [];
    const total = list.length;
    const withPhone = list.filter((b) => b.number && b.number.trim() !== "").length;
    const withWebsite = list.filter((b) => hasExternalWebsite(b.website)).length;
    const withEmail = list.filter((b) => b.email && b.email.trim() !== "").length;
    const needsHandoff = list.filter((b) => b.status === "Needs Handoff").length;
    const activePipeline = list.filter(
      (b) =>
        b.status === "Contacted" ||
        b.status === "Follow Up" ||
        b.status === "Interested" ||
        b.status === "Needs Handoff"
    ).length;

    const stages = LEAD_STATUSES.map((status) => {
      const count = list.filter((b) => (b.status || "New") === status).length;
      return {
        status,
        count,
        percentage: total > 0 ? Math.round((count / total) * 100) : 0,
      };
    });

    return {
      total,
      withPhone,
      phoneRate: total > 0 ? Math.round((withPhone / total) * 100) : 0,
      withWebsite,
      websiteRate: total > 0 ? Math.round((withWebsite / total) * 100) : 0,
      withEmail,
      activePipeline,
      needsHandoff,
      stages,
    };
  }, [activeTab]);

  const handoffLeads = useMemo(() => {
    const list = activeTab?.businesses || [];
    return list.filter((b) => b.status === "Needs Handoff");
  }, [activeTab]);

  const filteredBusinesses = useMemo(() => {
    const list = activeTab?.businesses || [];
    return list.filter((b) => {
      if (statusFilter !== "All" && (b.status || "New") !== statusFilter) {
        return false;
      }

      if (onlyWithPhone && (!b.number || b.number.trim() === "")) {
        return false;
      }

      if (contactFilter === "phone" && (!b.number || b.number.trim() === "")) {
        return false;
      }
      if (contactFilter === "website" && !hasExternalWebsite(b.website)) {
        return false;
      }
      if (contactFilter === "no-website" && hasExternalWebsite(b.website)) {
        return false;
      }
      if (contactFilter === "email" && (!b.email || b.email.trim() === "")) {
        return false;
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matches =
          b.name.toLowerCase().includes(q) ||
          b.number.toLowerCase().includes(q) ||
          b.website.toLowerCase().includes(q) ||
          b.email.toLowerCase().includes(q) ||
          (b.status || "New").toLowerCase().includes(q);
        if (!matches) return false;
      }

      return true;
    });
  }, [activeTab, statusFilter, contactFilter, onlyWithPhone, searchQuery]);

  const parseAndAdd = useCallback(
    (rawText: string): { added: number; skippedDuplicates: number } => {
      const parsed = extractBusinesses(rawText);
      let addedCount = 0;
      let skippedCount = 0;

      setTabs((prev) =>
        prev.map((tab) => {
          if (tab.id !== activeTabId) return tab;
          const existingKeys = new Set(
            tab.businesses.map(
              (b) => `${b.name.toLowerCase()}-${b.number}-${b.website}`
            )
          );
          const newUnique = parsed.filter((b) => {
            const key = `${b.name.toLowerCase()}-${b.number}-${b.website}`;
            if (existingKeys.has(key)) {
              skippedCount += 1;
              return false;
            }
            existingKeys.add(key);
            return true;
          });
          addedCount = newUnique.length;
          return { ...tab, businesses: [...newUnique, ...tab.businesses] };
        })
      );

      return { added: addedCount, skippedDuplicates: skippedCount };
    },
    [activeTabId]
  );

  const importStructuredLeads = useCallback(
    (incoming: IncomingExtensionLead[]) => {
      if (!Array.isArray(incoming) || incoming.length === 0) return;

      let addedCount = 0;
      let skippedCount = 0;

      setTabs((prev) =>
        prev.map((tab) => {
          if (tab.id !== activeTabId) return tab;

          const existingKeys = new Set(
            tab.businesses.map(
              (b) =>
                `${b.name.toLowerCase()}-${b.number}-${b.email}-${b.website}`
            )
          );

          const mapped: Business[] = [];
          for (const item of incoming) {
            const name = (item.name || "").trim();
            const rawUrl = (item.sourceLink || item.website || "").trim();
            const website = isGoogleOrMapsUrl(rawUrl) ? "" : rawUrl;
            const number = (item.number || "").trim();
            const email = (item.email || "").trim();

            if (!name && !number && !email && !website) continue;

            const finalName = name || website || email || number;
            const key = `${finalName.toLowerCase()}-${number}-${email}-${website}`;
            if (existingKeys.has(key)) {
              skippedCount += 1;
              continue;
            }
            existingKeys.add(key);
            addedCount += 1;
            mapped.push({
              id: crypto.randomUUID(),
              name: finalName,
              status: "New",
              number,
              website,
              email,
            });
          }

          return { ...tab, businesses: [...mapped, ...tab.businesses] };
        })
      );

      if (addedCount > 0) {
        setExtensionNotice(
          skippedCount > 0
            ? `Imported ${addedCount} leads from Outflow Extension (${skippedCount} duplicates skipped).`
            : `Imported ${addedCount} leads from Outflow Extension.`
        );
      } else if (skippedCount > 0) {
        setExtensionNotice(
          `Skipped ${skippedCount} duplicate leads already in this list.`
        );
      }
    },
    [activeTabId]
  );

  const applyExtensionOutreachUpdates = useCallback(
    (updates: ExtensionOutreachUpdate[]) => {
      if (!Array.isArray(updates) || updates.length === 0) return;

      const normalizeDigits = (val?: string) => (val || "").replace(/\D/g, "");

      setTabs((prev) =>
        prev.map((tab) => ({
          ...tab,
          businesses: tab.businesses.map((lead) => {
            const leadDigits = normalizeDigits(lead.number);
            const match = updates.find((u) => {
              if (u.leadId && u.leadId === lead.id) return true;
              const uDigits = normalizeDigits(u.number);
              if (
                leadDigits &&
                uDigits &&
                (leadDigits === uDigits ||
                  leadDigits.endsWith(uDigits.slice(-10)) ||
                  uDigits.endsWith(leadDigits.slice(-10)))
              ) {
                return true;
              }
              return false;
            });

            if (!match) return lead;
            return {
              ...lead,
              status: match.status || lead.status,
              campaignId: match.campaignId ?? lead.campaignId,
              outreachStep: match.outreachStep ?? lead.outreachStep,
              lastOutreachAt: match.lastOutreachAt ?? lead.lastOutreachAt,
              lastReplySnippet: match.lastReplySnippet ?? lead.lastReplySnippet,
              outreachError: match.outreachError ?? lead.outreachError,
            };
          }),
        }))
      );
    },
    []
  );

  const addManualLead = useCallback(
    (leadInput: Omit<Business, "id">) => {
      const cleanWebsite =
        leadInput.website && !isGoogleOrMapsUrl(leadInput.website)
          ? leadInput.website.trim()
          : "";
      const lead: Business = {
        id: crypto.randomUUID(),
        name: leadInput.name.trim(),
        number: leadInput.number.trim(),
        website: cleanWebsite,
        email: leadInput.email.trim(),
        status: leadInput.status || "New",
        followUpDate: leadInput.followUpDate || "",
      };

      setTabs((prev) =>
        prev.map((tab) =>
          tab.id === activeTabId
            ? { ...tab, businesses: [lead, ...tab.businesses] }
            : tab
        )
      );
    },
    [activeTabId]
  );

  const updateLead = useCallback(
    (businessId: string, patch: Partial<Business>) => {
      setTabs((prev) =>
        prev.map((tab) => {
          if (tab.id !== activeTabId) return tab;
          return {
            ...tab,
            businesses: tab.businesses.map((b) =>
              b.id === businessId ? { ...b, ...patch } : b
            ),
          };
        })
      );
    },
    [activeTabId]
  );

  const removeLead = useCallback(
    (businessId: string) => {
      setTabs((prev) =>
        prev.map((tab) =>
          tab.id === activeTabId
            ? {
                ...tab,
                businesses: tab.businesses.filter((b) => b.id !== businessId),
              }
            : tab
        )
      );
    },
    [activeTabId]
  );

  const saveCampaign = useCallback((campaign: OutreachCampaign) => {
    const stamped: OutreachCampaign = {
      ...campaign,
      updatedAt: new Date().toISOString(),
    };
    setCampaigns((prev) => {
      const exists = prev.some((c) => c.id === stamped.id);
      const next = exists
        ? prev.map((c) => (c.id === stamped.id ? stamped : c))
        : [stamped, ...prev];
      broadcastCampaignsToExtension(next);
      return next;
    });
  }, []);

  const deleteCampaign = useCallback((id: string) => {
    setCampaigns((prev) => {
      const next = prev.filter((c) => c.id !== id);
      broadcastCampaignsToExtension(next);
      return next;
    });
  }, []);

  const mergeCampaignsFromExtension = useCallback(
    (incoming: OutreachCampaign[]) => {
      if (!Array.isArray(incoming) || incoming.length === 0) return;
      setCampaigns((prev) => {
        const byId = new Map(prev.map((c) => [c.id, c]));
        for (const inc of incoming) {
          if (!inc?.id || !inc?.name) continue;
          const local = byId.get(inc.id);
          if (
            !local ||
            new Date(inc.updatedAt || 0).getTime() >=
              new Date(local.updatedAt || 0).getTime()
          ) {
            byId.set(inc.id, inc);
          }
        }
        return Array.from(byId.values());
      });
    },
    []
  );

  const syncCampaignsWithExtension = useCallback(() => {
    broadcastCampaignsToExtension(campaigns);
    setExtensionNotice(
      extensionConnected
        ? `Synced ${campaigns.length} campaign(s) to the Outflow Extension.`
        : "Broadcasted campaigns. Open or reload the Outflow Extension in Chrome to complete sync."
    );
  }, [campaigns, extensionConnected]);

  const dispatchOutreachToExtension = useCallback(
    (campaign: OutreachCampaign, leadsToQueue: Business[]) => {
      const withNumbers = leadsToQueue.filter(
        (l) => l.number && l.number.trim() !== ""
      );
      if (withNumbers.length === 0) {
        return { ok: false, message: "No leads with phone numbers to message." };
      }

      broadcastCampaignsToExtension(campaigns);
      window.postMessage(
        {
          type: "OUTFLOW_START_WHATSAPP_OUTREACH",
          campaign,
          leads: withNumbers,
        },
        "*"
      );

      return {
        ok: true,
        message: extensionConnected
          ? `Sent ${withNumbers.length} leads to Outflow Extension for "${campaign.name}".`
          : `Queued ${withNumbers.length} leads. Open the Outflow Extension sidebar if WhatsApp Web does not open automatically.`,
      };
    },
    [campaigns, extensionConnected]
  );

  const searchAndScrapeWithExtension = useCallback(
    (params: {
      url: string;
      tabName: string;
      autoScrape?: boolean;
      filterHint?: "no-website" | "all";
    }) => {
      if (params.filterHint === "no-website") {
        setContactFilter("no-website");
      }
      window.postMessage(
        {
          type: "OUTFLOW_SEARCH_AND_SCRAPE",
          url: params.url,
          tabName: params.tabName,
          autoScrape: params.autoScrape !== false,
        },
        "*"
      );
      setExtensionNotice(
        params.autoScrape === false
          ? "Opened targeted search tab in Chrome."
          : `Opened "${params.tabName}" search tab and started scraping in Chrome Extension.`
      );
    },
    []
  );

  const batchSearchAndScrapeWithExtension = useCallback(
    (
      jobs: Array<{
        url: string;
        tabName: string;
        filterHint?: "no-website" | "all";
      }>
    ) => {
      if (!jobs || jobs.length === 0) return;
      if (jobs.some((j) => j.filterHint === "no-website")) {
        setContactFilter("no-website");
      }
      window.postMessage(
        {
          type: "OUTFLOW_BATCH_SEARCH_AND_SCRAPE",
          jobs: jobs.map((j) => ({ url: j.url, tabName: j.tabName })),
        },
        "*"
      );
      setExtensionNotice(
        `Started batch scraping ${jobs.length} search queries across tabs in Chrome Extension.`
      );
    },
    []
  );

  const addTab = useCallback(() => {
    const newTab: TabData = {
      id: crypto.randomUUID(),
      name: `List ${tabs.length + 1}`,
      businesses: [],
    };
    setTabs((prev) => [...prev, newTab]);
    setActiveTabId(newTab.id);
    setStatusFilter("All");
    setContactFilter("all");
    setSearchQuery("");
  }, [tabs.length]);

  const renameTab = useCallback((id: string, name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setTabs((prev) =>
      prev.map((t) => (t.id === id ? { ...t, name: trimmed } : t))
    );
  }, []);

  const deleteTab = useCallback(
    (id: string) => {
      if (tabs.length <= 1) return;
      const remaining = tabs.filter((t) => t.id !== id);
      setTabs(remaining);
      if (activeTabId === id) {
        setActiveTabId(remaining[0].id);
      }
    },
    [tabs, activeTabId]
  );

  const clearFilters = useCallback(() => {
    setSearchQuery("");
    setStatusFilter("All");
    setContactFilter("all");
    setOnlyWithPhone(false);
  }, []);

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    statusFilter !== "All" ||
    contactFilter !== "all" ||
    onlyWithPhone;

  return {
    tabs,
    activeTab,
    activeTabId,
    setActiveTabId,
    campaigns,
    saveCampaign,
    deleteCampaign,
    mergeCampaignsFromExtension,
    syncCampaignsWithExtension,
    dispatchOutreachToExtension,
    searchAndScrapeWithExtension,
    batchSearchAndScrapeWithExtension,
    extensionConnected,
    analytics,
    handoffLeads,
    filteredBusinesses,
    searchQuery,
    setSearchQuery,
    statusFilter,
    setStatusFilter,
    contactFilter,
    setContactFilter,
    onlyWithPhone,
    setOnlyWithPhone,
    hasActiveFilters,
    clearFilters,
    storageError,
    extensionNotice,
    setExtensionNotice,
    parseAndAdd,
    importStructuredLeads,
    applyExtensionOutreachUpdates,
    addManualLead,
    updateLead,
    removeLead,
    addTab,
    renameTab,
    deleteTab,
  };
}
