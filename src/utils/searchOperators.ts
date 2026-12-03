export type TargetFinderPreset =
  | "general-b2b"
  | "maps-local"
  | "direct-contact"
  | "directories"
  | "hiring-signals"
  | "wp-old"
  | "ecom-stores"
  | "custom-raw";

export type QuerySafetyMode = "safe-natural" | "deep-operators";

export interface TargetPresetOption {
  value: TargetFinderPreset;
  label: string;
}

export const TARGET_FINDER_PRESETS: TargetPresetOption[] = [
  { value: "general-b2b", label: "Universal Business Search" },
  { value: "maps-local", label: "Google Maps (Local)" },
  { value: "direct-contact", label: "Public Emails & Contacts" },
  { value: "directories", label: "Directories & Listings" },
  { value: "hiring-signals", label: "Hiring / Career Pages" },
  { value: "wp-old", label: "WordPress / CMS Sites" },
  { value: "ecom-stores", label: "E-Commerce Stores" },
  { value: "custom-raw", label: "Custom Raw Queries" },
];

export const DEFAULT_EXCLUDED_DOMAINS =
  "zillow.com, realtor.com, yelp.com, facebook.com, linkedin.com";

export interface GeneratedSearchQuery {
  id: string;
  label: string;
  queryText: string;
  url: string;
  tabName: string;
  filterHint: "no-website" | "all";
}

function splitUniqueList(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of String(raw || "").split(/[,\n]+/)) {
    const clean = part.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  }
  return out;
}

function buildExclusionsString(raw: string): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of String(raw || "").split(/[,\s]+/)) {
    const clean = part
      .trim()
      .replace(/^https?:\/\//i, "")
      .replace(/\/.*$/, "")
      .toLowerCase();
    if (!clean) continue;
    const token = clean.startsWith("-site:") ? clean : `-site:${clean}`;
    if (!seen.has(token)) {
      seen.add(token);
      out.push(token);
    }
  }
  return out.join(" ");
}

export function generateSearchQueries(params: {
  preset: TargetFinderPreset;
  niche: string;
  location: string;
  excludeDomains: string;
  querySafetyMode?: QuerySafetyMode;
}): GeneratedSearchQuery[] {
  const keywords = splitUniqueList(params.niche);
  const locations = splitUniqueList(params.location);
  if (keywords.length === 0 && locations.length === 0) return [];

  const effectiveKeywords = keywords.length > 0 ? keywords : [""];
  const effectiveLocations = locations.length > 0 ? locations : [""];
  const isDeep = params.querySafetyMode === "deep-operators";
  const exclusions = isDeep ? buildExclusionsString(params.excludeDomains) : "";
  const suffix = exclusions ? ` ${exclusions}` : "";

  const raw: GeneratedSearchQuery[] = [];
  let idx = 0;

  for (const kw of effectiveKeywords) {
    for (const loc of effectiveLocations) {
      const qNiche = kw ? (isDeep ? `"${kw}"` : kw) : "";
      const qLoc = loc ? (isDeep ? `"${loc}"` : loc) : "";
      const baseTerms = [qNiche, qLoc].filter(Boolean).join(" ");
      const comboPlain = [kw, loc].filter(Boolean).join(" ").trim();
      const tabLabel = [kw || "Targeted", loc || "Leads"]
        .filter(Boolean)
        .join(" · ")
        .slice(0, 32);

      if (params.preset === "maps-local") {
        raw.push({
          id: `q-${idx++}`,
          label: `${comboPlain} · Google Maps`,
          queryText: comboPlain,
          url: `https://www.google.com/maps/search/${encodeURIComponent(comboPlain)}`,
          tabName: `${tabLabel} (Maps)`,
          filterHint: "all",
        });
      } else if (params.preset === "custom-raw") {
        raw.push({
          id: `q-${idx++}`,
          label: `${comboPlain} · Custom Search`,
          queryText: comboPlain,
          url: `https://www.google.com/search?q=${encodeURIComponent(comboPlain)}`,
          tabName: tabLabel,
          filterHint: "all",
        });
      } else if (params.preset === "general-b2b") {
        const queries = isDeep
          ? [`${baseTerms} contact OR about${suffix}`]
          : [comboPlain, `${comboPlain} contact`].slice(
              0,
              effectiveKeywords.length * effectiveLocations.length > 1 ? 1 : 2
            );
        for (const q of queries) {
          raw.push({
            id: `q-${idx++}`,
            label: `${comboPlain} · Business Search`,
            queryText: q,
            url: `https://www.google.com/search?q=${encodeURIComponent(q)}`,
            tabName: tabLabel,
            filterHint: "all",
          });
        }
      } else if (params.preset === "direct-contact") {
        const q = isDeep
          ? `${baseTerms} ("@gmail.com" OR "email us" OR inurl:contact)${suffix}`
          : `${comboPlain} email phone contact`;
        raw.push({
          id: `q-${idx++}`,
          label: `${comboPlain} · Public Contacts`,
          queryText: q,
          url: `https://www.google.com/search?q=${encodeURIComponent(q)}`,
          tabName: `${tabLabel} (Contacts)`,
          filterHint: "all",
        });
      } else if (params.preset === "directories") {
        const q = isDeep
          ? `${baseTerms} (directory OR listings OR yellowpages OR justdial)${suffix}`
          : `${comboPlain} business directory listings`;
        raw.push({
          id: `q-${idx++}`,
          label: `${comboPlain} · Directories`,
          queryText: q,
          url: `https://www.google.com/search?q=${encodeURIComponent(q)}`,
          tabName: `${tabLabel} (Dir)`,
          filterHint: "all",
        });
      } else if (params.preset === "hiring-signals") {
        const q = isDeep
          ? `${baseTerms} (inurl:careers OR "we are hiring" OR "join our team")${suffix}`
          : `${comboPlain} careers hiring contact`;
        raw.push({
          id: `q-${idx++}`,
          label: `${comboPlain} · Hiring`,
          queryText: q,
          url: `https://www.google.com/search?q=${encodeURIComponent(q)}`,
          tabName: `${tabLabel} (Hiring)`,
          filterHint: "all",
        });
      } else if (params.preset === "wp-old") {
        const q = isDeep
          ? `${baseTerms} (inurl:wp-content OR "powered by WordPress")${suffix}`
          : `${comboPlain} WordPress website`;
        raw.push({
          id: `q-${idx++}`,
          label: `${comboPlain} · WordPress`,
          queryText: q,
          url: `https://www.google.com/search?q=${encodeURIComponent(q)}`,
          tabName: `${tabLabel} (WP)`,
          filterHint: "all",
        });
      } else {
        const q = isDeep
          ? `${baseTerms} (inurl:myshopify.com OR "powered by Shopify" OR "powered by WooCommerce")${suffix}`
          : `${comboPlain} online store shopify`;
        raw.push({
          id: `q-${idx++}`,
          label: `${comboPlain} · Stores`,
          queryText: q,
          url: `https://www.google.com/search?q=${encodeURIComponent(q)}`,
          tabName: `${tabLabel} (Shop)`,
          filterHint: "all",
        });
      }
    }
  }

  const seenUrls = new Set<string>();
  return raw.filter((item) => {
    if (seenUrls.has(item.url)) return false;
    seenUrls.add(item.url);
    return true;
  });
}
