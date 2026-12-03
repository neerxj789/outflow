export type LeadStatus =
  | "New"
  | "Contacted"
  | "Follow Up"
  | "Interested"
  | "Needs Handoff"
  | "Not on WhatsApp"
  | "Not Interested";

export const LEAD_STATUSES: LeadStatus[] = [
  "New",
  "Contacted",
  "Follow Up",
  "Interested",
  "Needs Handoff",
  "Not on WhatsApp",
  "Not Interested",
];

export interface Business {
  id: string;
  name: string;
  status: LeadStatus | string;
  number: string;
  website: string;
  email: string;
  followUpDate?: string;
  campaignId?: string;
  outreachStep?: number;
  lastOutreachAt?: string;
  lastReplySnippet?: string;
  outreachError?: string;
}

export interface TabData {
  id: string;
  name: string;
  businesses: Business[];
}

export interface CampaignStep {
  id: string;
  title: string;
  messageTemplate: string;
  positiveKeywords: string[];
  negativeKeywords: string[];
  isHandoffStep: boolean;
  holdingReply: string;
}

export interface OutreachCampaign {
  id: string;
  name: string;
  defaultCountryCode: string;
  delayMinSec: number;
  delayMaxSec: number;
  dailyCap: number;
  handoffNotification: boolean;
  steps: CampaignStep[];
  updatedAt: string;
}

export type WorkspaceSection = "scrape" | "outreach";

export type OutreachPlatform = "whatsapp" | "email";

export interface OutreachLogEntry {
  id: string;
  leadId?: string;
  target: string;
  platform: OutreachPlatform;
  status: "queued" | "sending" | "sent" | "error";
  text: string;
  timestamp: string;
  error?: string;
}

export interface OutreachTemplatePreset {
  id: string;
  name: string;
  platform: OutreachPlatform | "both";
  subject?: string;
  message: string;
}

export type ContactFilter = "all" | "phone" | "website" | "no-website" | "email";

export type AppView = "landing" | "workspace" | "legal";

export type LegalDocType = "terms" | "privacy" | "cookies";

export interface StageCount {
  status: LeadStatus;
  count: number;
  percentage: number;
}

export interface DerivedAnalytics {
  total: number;
  withPhone: number;
  phoneRate: number;
  withWebsite: number;
  websiteRate: number;
  withEmail: number;
  activePipeline: number;
  needsHandoff: number;
  stages: StageCount[];
}
