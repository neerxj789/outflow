import type { CampaignStep, OutreachCampaign } from "../types/outflow";

export function normalizePhoneForWhatsApp(
  rawPhone: string,
  defaultCountryCode: string
): string {
  const trimmed = (rawPhone || "").trim();
  if (!trimmed) return "";

  const hasPlus = trimmed.startsWith("+");
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length < 7) return "";

  if (hasPlus) {
    return digits;
  }

  const ccDigits = (defaultCountryCode || "").replace(/\D/g, "");
  if (!ccDigits) {
    return digits;
  }

  // Strip leading trunk '0' when prepending country code (e.g. 09898588807 -> 919898588807)
  if (digits.startsWith("0") && digits.length >= 10) {
    return `${ccDigits}${digits.slice(1)}`;
  }

  // If already starts with country code and looks full length, keep as-is
  if (digits.startsWith(ccDigits) && digits.length >= ccDigits.length + 9) {
    return digits;
  }

  // Standard 10-digit local number
  if (digits.length <= 10) {
    return `${ccDigits}${digits}`;
  }

  return digits;
}

export function buildWhatsAppChatUrl(
  rawPhone: string,
  defaultCountryCode = ""
): string {
  const normalized = normalizePhoneForWhatsApp(rawPhone, defaultCountryCode);
  return normalized ? `https://wa.me/${normalized}` : "";
}

export function renderTemplateMessage(
  template: string,
  lead: { name?: string; website?: string; email?: string; number?: string }
): string {
  const safeName = (lead.name || "there").trim();
  const safeWebsite = (lead.website || "")
    .replace(/^https?:\/\/(www\.)?/, "")
    .replace(/\/$/, "");
  return (template || "")
    .replace(/\{\{\s*name\s*\}\}/gi, safeName)
    .replace(/\{\{\s*website\s*\}\}/gi, safeWebsite)
    .replace(/\{\{\s*email\s*\}\}/gi, (lead.email || "").trim())
    .replace(/\{\{\s*number\s*\}\}/gi, (lead.number || "").trim());
}

export function createBlankStep(stepNumber: number): CampaignStep {
  return {
    id: crypto.randomUUID(),
    title: `Step ${stepNumber}`,
    messageTemplate: "",
    positiveKeywords: ["yes", "yeah", "yup", "sure", "interested", "send"],
    negativeKeywords: ["no", "nope", "not interested", "stop", "wrong number"],
    isHandoffStep: false,
    holdingReply: "",
  };
}

export function createBlankCampaign(existingCount: number): OutreachCampaign {
  return {
    id: crypto.randomUUID(),
    name: `Campaign ${existingCount + 1}`,
    defaultCountryCode: "+91",
    delayMinSec: 20,
    delayMaxSec: 45,
    dailyCap: 40,
    handoffNotification: true,
    steps: [createBlankStep(1)],
    updatedAt: new Date().toISOString(),
  };
}

export function parseKeywordInput(raw: string): string[] {
  return raw
    .split(",")
    .map((k) => k.trim().toLowerCase())
    .filter(Boolean);
}

export function formatKeywordList(keywords: string[]): string {
  return (keywords || []).join(", ");
}

export function validateCampaign(campaign: OutreachCampaign): string | null {
  if (!campaign.name.trim()) {
    return "Campaign name is required.";
  }
  if (campaign.delayMinSec < 5) {
    return "Minimum delay must be at least 5 seconds for WhatsApp safety.";
  }
  if (campaign.delayMaxSec < campaign.delayMinSec) {
    return "Maximum delay must be greater than or equal to minimum delay.";
  }
  if (campaign.dailyCap < 1 || campaign.dailyCap > 500) {
    return "Daily message cap must be between 1 and 500.";
  }
  if (!campaign.steps || campaign.steps.length === 0) {
    return "Add at least one outreach step.";
  }
  for (let i = 0; i < campaign.steps.length; i++) {
    const step = campaign.steps[i];
    if (!step.messageTemplate.trim()) {
      return `Step ${i + 1} message cannot be empty.`;
    }
    if (step.isHandoffStep && !step.holdingReply.trim()) {
      return `Step ${i + 1} needs a holding reply for handoff.`;
    }
  }
  return null;
}

export const OUTREACH_PRESETS: {
  id: string;
  name: string;
  subject: string;
  message: string;
}[] = [
  {
    id: "creative-design",
    name: "Creative Design & Video Pitch",
    subject: "Creative design & video production support for {{name}}",
    message:
      "Hi {{name}}, love your brand work. I'm a creative designer running a small team that helps businesses & agencies behind the scenes with high-end graphic design, video editing, and motion content. Would you be open to collaborating if you ever have overflow client projects?",
  },
  {
    id: "digital-marketing",
    name: "Digital Marketing & Growth",
    subject: "Quick growth observation for {{name}}",
    message:
      "Hi {{name}}, noticed your business while looking into top players in your niche. We recently helped a similar company scale their inbound leads through targeted creative content. Would you be open to a quick 2-minute overview of what we found?",
  },
  {
    id: "agency-overflow",
    name: "Agency Freelance Overflow",
    subject: "Reliable white-label production for {{name}}",
    message:
      "Hey {{name}}, are you currently taking on new clients or looking for reliable white-label creative support to handle production tasks? We work quietly behind the scenes so agencies can scale without hiring full-time.",
  },
  {
    id: "b2b-intro",
    name: "B2B Partnership Intro",
    subject: "Synergy & introduction with {{name}}",
    message:
      "Hello {{name}}, reaching out directly to introduce our services and explore if there's any synergy between our production capabilities and your upcoming quarterly goals. Would love to share a quick preview if you're open to it!",
  },
  {
    id: "quick-followup",
    name: "Casual Check-In / Follow Up",
    subject: "Following up on our note to {{name}}",
    message:
      "Hi {{name}}, wanted to quickly check back in on this. Let me know if this is relevant for your team right now, or if there's someone else on your team I should connect with.",
  },
];

