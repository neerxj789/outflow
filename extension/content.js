(() => {
  if (window.__OUTFLOW_CONTENT_LOADED__) return;
  window.__OUTFLOW_CONTENT_LOADED__ = true;

  function cleanText(str) {
    return (str || "").replace(/\s+/g, " ").trim();
  }

  function decodeCfEmail(hex) {
    try {
      const r = parseInt(hex.substr(0, 2), 16);
      let email = "";
      for (let n = 2; n < hex.length; n += 2) {
        const charCode = parseInt(hex.substr(n, 2), 16) ^ r;
        email += String.fromCharCode(charCode);
      }
      return email.includes("@") ? email : "";
    } catch {
      return "";
    }
  }

  function unwrapRedirectUrl(rawHref) {
    if (!rawHref || typeof rawHref !== "string") return "";
    const trimmed = rawHref.trim();
    if (
      !trimmed ||
      trimmed.startsWith("javascript:") ||
      trimmed.startsWith("mailto:") ||
      trimmed.startsWith("tel:") ||
      trimmed.startsWith("#")
    ) {
      return "";
    }

    try {
      const parsed = new URL(trimmed, window.location.href);
      if (
        (parsed.hostname.includes("google.") && parsed.pathname === "/url") ||
        parsed.searchParams.has("q") ||
        parsed.searchParams.has("url")
      ) {
        const target =
          parsed.searchParams.get("q") || parsed.searchParams.get("url");
        if (target && /^https?:\/\//i.test(target)) {
          return target;
        }
      }
      return parsed.href;
    } catch {
      return "";
    }
  }

  function isIgnoredLink(url) {
    if (!url) return true;
    const u = url.toLowerCase();
    return (
      u.includes("google.com/maps/dir") ||
      u.includes("/maps/dir/") ||
      u.includes("gstatic.com") ||
      u.includes("googleusercontent.com") ||
      u.includes("accounts.google.") ||
      u.includes("support.google.") ||
      u.includes("policies.google.") ||
      u.includes("translate.google.") ||
      u.includes("adservice.google.") ||
      u.includes("google.com/preferences") ||
      u.includes("google.com/advanced_search") ||
      u.includes("google.com/setprefs") ||
      u.includes("google.com/intl/") ||
      u.includes("schema.org") ||
      u.includes("w3.org") ||
      u.includes("/sharer") ||
      u.includes("/intent/tweet") ||
      u.startsWith("chrome-extension://") ||
      /\.(png|jpg|jpeg|gif|webp|svg|css|js|pdf|zip)(\?|$)/i.test(u)
    );
  }

  function isSocialShareOrNavNoise(url) {
    const u = url.toLowerCase();
    return (
      u.includes("facebook.com/sharer") ||
      u.includes("twitter.com/intent") ||
      u.includes("x.com/intent") ||
      u.includes("linkedin.com/share") ||
      u.includes("wa.me/?text=") ||
      u.includes("api.whatsapp.com/send")
    );
  }

  function extractEmailFromText(text) {
    if (!text) return "";
    const decoded = text
      .replace(/&#64;/g, "@")
      .replace(/&#46;/g, ".")
      .replace(/\s*\[at\]\s*/gi, "@")
      .replace(/\s*\(at\)\s*/gi, "@")
      .replace(/\s*\[dot\]\s*/gi, ".")
      .replace(/\s*\(dot\)\s*/gi, ".");
    const matches = decoded.match(
      /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g
    );
    if (!matches) return "";
    for (const candidate of matches) {
      const lower = candidate.toLowerCase();
      if (
        !lower.endsWith(".png") &&
        !lower.endsWith(".jpg") &&
        !lower.endsWith(".jpeg") &&
        !lower.endsWith(".webp") &&
        !lower.endsWith(".svg") &&
        !lower.includes("sentry.io") &&
        !lower.includes("example.com") &&
        !lower.includes("wixpress.com")
      ) {
        return candidate;
      }
    }
    return "";
  }

  function extractPhoneFromText(text) {
    if (!text) return "";
    const trimmed = text.trim();
    if (/^https?:\/\//i.test(trimmed)) return "";

    const segments = trimmed
      .split(/[\u00b7\u2022|\n\r]/)
      .map((s) => s.trim())
      .filter(Boolean);

    for (const seg of segments) {
      if (!/[a-zA-Z]{5,}/.test(seg)) {
        const phoneOnlyMatch = seg.match(/\+?\d[\d\s().-]{6,18}\d/);
        if (phoneOnlyMatch) {
          const candidate = phoneOnlyMatch[0].trim();
          const digits = candidate.replace(/\D/g, "");
          if (
            digits.length >= 8 &&
            digits.length <= 15 &&
            !/^\d{4}$/.test(digits) &&
            !/^\d{4}-\d{2}-\d{2}$/.test(candidate)
          ) {
            return candidate;
          }
        }
      }
    }

    const indianMobile = trimmed.match(
      /(?:(?:\+91|91|0)[-.\s]?)?[6-9]\d{4}[-.\s]?\d{5}\b/
    );
    if (indianMobile) {
      const digits = indianMobile[0].replace(/\D/g, "");
      if (digits.length >= 10 && digits.length <= 12) return indianMobile[0].trim();
    }

    const landline = trimmed.match(/\b0\d{2,4}[-.\s]?\d{6,8}\b/);
    if (landline) {
      const digits = landline[0].replace(/\D/g, "");
      if (digits.length >= 8 && digits.length <= 12) return landline[0].trim();
    }

    const intlPlus = trimmed.match(
      /\+\d{1,4}[-.\s]?\(?\d{1,5}\)?[-.\s]?\d{2,5}[-.\s]?\d{2,5}\b/
    );
    if (intlPlus) {
      const digits = intlPlus[0].replace(/\D/g, "");
      if (digits.length >= 8 && digits.length <= 15) return intlPlus[0].trim();
    }

    const usPhone = trimmed.match(/(?:\(?\d{3}\)?[-.\s]?)\d{3}[-.\s]?\d{4}\b/);
    if (usPhone) {
      const digits = usPhone[0].replace(/\D/g, "");
      if (digits.length === 10) return usPhone[0].trim();
    }

    return "";
  }

  function extractJsonLdContacts() {
    const scripts = Array.from(
      document.querySelectorAll('script[type="application/ld+json"]')
    );
    let name = "";
    let email = "";
    let number = "";

    const inspect = (node) => {
      if (!node) return;
      if (Array.isArray(node)) {
        node.forEach(inspect);
        return;
      }
      if (typeof node === "object") {
        if (!name && typeof node.name === "string" && node.name.trim()) {
          name = cleanText(node.name);
        }
        if (!email && typeof node.email === "string" && node.email.includes("@")) {
          email = node.email.replace(/^mailto:/i, "").trim();
        }
        if (!number && typeof node.telephone === "string" && node.telephone.trim()) {
          number = node.telephone.trim();
        }
        for (const val of Object.values(node)) {
          if (typeof val === "object") inspect(val);
        }
      }
    };

    for (const s of scripts) {
      try {
        inspect(JSON.parse(s.textContent || "{}"));
      } catch {
        // Ignore malformed JSON-LD
      }
    }

    return { name, email, number };
  }

  function extractEmailFromElement(el) {
    if (!el) return "";
    const mailto = el.querySelector('a[href^="mailto:"]');
    if (mailto) {
      const addr = mailto
        .getAttribute("href")
        .replace(/^mailto:/i, "")
        .split("?")[0]
        .trim();
      if (addr.includes("@")) return addr;
    }

    const cfEl = el.querySelector("[data-cfemail]");
    if (cfEl) {
      const decoded = decodeCfEmail(cfEl.getAttribute("data-cfemail") || "");
      if (decoded) return decoded;
    }

    return extractEmailFromText(el.innerText || el.textContent || "");
  }

  function extractPhoneFromElement(el) {
    if (!el) return "";
    const tel = el.querySelector('a[href^="tel:"]');
    if (tel) {
      const num = tel.getAttribute("href").replace(/^tel:/i, "").trim();
      if (num.replace(/\D/g, "").length >= 7) return num;
    }
    return extractPhoneFromText(el.innerText || el.textContent || "");
  }

  function isGoogleInternalHost(url) {
    try {
      const h = new URL(url).hostname.toLowerCase();
      return (
        h === "google.com" ||
        h.endsWith(".google.com") ||
        /^google\.[a-z.]+$/i.test(h) ||
        /\.google\.[a-z.]+$/i.test(h) ||
        h === "goo.gl" ||
        h.endsWith(".goo.gl") ||
        h === "g.page"
      );
    } catch {
      return false;
    }
  }

  function extractSourceLinkFromElement(el) {
    // 1. On Google Maps cards, prefer explicit Website CTA button first
    const mapsWebsiteBtn = el.querySelector(
      'a[data-value="Website"][href], a[aria-label*="Website" i][href], a[data-tooltip*="website" i][href]'
    );
    if (mapsWebsiteBtn) {
      const websiteUrl = unwrapRedirectUrl(mapsWebsiteBtn.getAttribute("href") || "");
      if (websiteUrl && !isIgnoredLink(websiteUrl) && !isGoogleInternalHost(websiteUrl)) {
        return websiteUrl;
      }
    }

    // 2. On Google Search results, prefer the primary heading link (a wrapping h3 or jsname="UWckNb")
    const primaryHeadingAnchor =
      el.querySelector('a[jsname="UWckNb"][href]') ||
      el.querySelector("h3")?.closest("a[href]") ||
      el.querySelector("a:has(h3)[href]");
    if (primaryHeadingAnchor) {
      const primaryUrl = unwrapRedirectUrl(primaryHeadingAnchor.getAttribute("href") || "");
      if (
        primaryUrl &&
        !isIgnoredLink(primaryUrl) &&
        !isSocialShareOrNavNoise(primaryUrl) &&
        !isGoogleInternalHost(primaryUrl)
      ) {
        return primaryUrl;
      }
    }

    const anchors = Array.from(el.querySelectorAll("a[href]"));
    let fallbackListingUrl = "";

    for (const a of anchors) {
      const raw = a.getAttribute("href") || "";
      const url = unwrapRedirectUrl(raw);
      if (!url || isIgnoredLink(url) || isSocialShareOrNavNoise(url)) continue;

      const lower = url.toLowerCase();
      if (
        !isGoogleInternalHost(url) &&
        !lower.includes("bing.com/search")
      ) {
        return url;
      }

      if (!fallbackListingUrl && lower.includes("/maps/place/")) {
        fallbackListingUrl = url;
      }
    }

    if (fallbackListingUrl) return fallbackListingUrl;

    if (el.tagName === "A" && el.getAttribute("href")) {
      const direct = unwrapRedirectUrl(el.getAttribute("href"));
      if (direct && !isIgnoredLink(direct) && !isGoogleInternalHost(direct)) {
        return direct;
      }
    }

    return "";
  }

  function extractNameFromElement(el) {
    const mapAnchor = el.querySelector("a.hfpxzc[aria-label]");
    if (mapAnchor) {
      const label = cleanText(mapAnchor.getAttribute("aria-label"));
      if (label.length >= 2) return label;
    }

    const heading = el.querySelector("h1, h2, h3, h4, [role='heading']");
    if (heading) {
      const text = cleanText(heading.innerText || heading.textContent);
      if (text.length >= 2 && text.length <= 140) return text;
    }

    const primaryLink = el.querySelector("a[href]");
    if (primaryLink) {
      const linkText = cleanText(
        primaryLink.innerText || primaryLink.textContent
      );
      if (
        linkText.length >= 2 &&
        linkText.length <= 120 &&
        !/^https?:\/\//i.test(linkText) &&
        linkText.toLowerCase() !== "website" &&
        linkText.toLowerCase() !== "directions"
      ) {
        return linkText;
      }
      const imgAlt = primaryLink.querySelector("img[alt]");
      if (imgAlt) {
        const alt = cleanText(imgAlt.getAttribute("alt"));
        if (alt.length >= 2 && alt.length <= 100) return alt;
      }
    }

    const lines = (el.innerText || el.textContent || "")
      .split("\n")
      .map((l) => cleanText(l))
      .filter(Boolean);

    for (const line of lines) {
      if (
        line.length >= 2 &&
        line.length <= 120 &&
        !/^[\d.]+(\s*\(\d+\))?$/.test(line) &&
        !line.startsWith("http") &&
        !line.includes("@") &&
        /[a-zA-Z]/.test(line)
      ) {
        return line;
      }
    }

    return "";
  }

  function isChromeNoise(el) {
    return Boolean(
      el.closest(
        'nav, header, footer, aside, [role="navigation"], [role="banner"], [role="contentinfo"]'
      )
    );
  }

  function findCandidateContainers() {
    const candidates = new Set();

    // 1. Google Maps feed items
    document.querySelectorAll('[role="feed"] > div').forEach((node) => {
      if (node.querySelector("a[href]")) candidates.add(node);
    });

    // 2. Google Search result blocks (skip People Also Ask & multi-result wrappers)
    document
      .querySelectorAll("div.g, div[data-sokoban-container], div.tF2Cxc, div.N54PNb, div.MjjYud > div")
      .forEach((node) => {
        if (node.closest('[data-initq], [jsname="Cpkphb"], .related-question-pair')) {
          return;
        }
        if (node.matches("div.MjjYud > div") && node.querySelector("div.g, div.tF2Cxc, div.N54PNb")) {
          return;
        }
        if (node.querySelectorAll("h3").length !== 1) return;
        if (node.querySelector("a[href]") && node.querySelector("h3")) {
          candidates.add(node);
        }
      });

    // 3. Semantic tables (outside nav/footer)
    if (candidates.size < 2) {
      document.querySelectorAll("table tbody tr").forEach((tr) => {
        if (!isChromeNoise(tr) && cleanText(tr.innerText).length > 3) {
          candidates.add(tr);
        }
      });
    }

    // 4. Generic repeating sibling detector (excluding nav/header/footer chrome)
    if (candidates.size < 2) {
      const allParents = document.querySelectorAll("main, section, ul, ol, div");
      let bestGroup = [];
      let bestScore = 0;

      for (const parent of allParents) {
        if (isChromeNoise(parent)) continue;

        const children = Array.from(parent.children).filter(
          (ch) =>
            !["SCRIPT", "STYLE", "NAV", "HEADER", "FOOTER"].includes(ch.tagName) &&
            !isChromeNoise(ch)
        );
        if (children.length < 3 || children.length > 250) continue;

        const withExternalOrRichLinks = children.filter((ch) => {
          const text = cleanText(ch.innerText);
          if (text.length < 4 || text.length > 1500) return false;
          const anchor = ch.querySelector("a[href]") || (ch.tagName === "A" ? ch : null);
          if (!anchor) return false;
          const href = unwrapRedirectUrl(anchor.getAttribute("href") || "");
          return Boolean(href && !isIgnoredLink(href));
        });

        // Score higher if items contain external links, emails, or phones
        let externalHits = 0;
        for (const item of withExternalOrRichLinks) {
          const link = extractSourceLinkFromElement(item);
          if (link) {
            try {
              if (new URL(link).hostname !== window.location.hostname) {
                externalHits += 2;
              } else {
                externalHits += 1;
              }
            } catch {
              externalHits += 1;
            }
          }
          if (extractEmailFromElement(item) || extractPhoneFromElement(item)) {
            externalHits += 3;
          }
        }

        if (withExternalOrRichLinks.length >= 3 && externalHits > bestScore) {
          bestScore = externalHits;
          bestGroup = withExternalOrRichLinks;
        }
      }

      bestGroup.forEach((n) => candidates.add(n));
    }

    return Array.from(candidates);
  }

  function isSocialProfileHost(hostname) {
    const h = hostname.toLowerCase().replace(/^www\./, "");
    return [
      "facebook.com",
      "fb.com",
      "instagram.com",
      "linkedin.com",
      "twitter.com",
      "x.com",
      "youtube.com",
      "youtu.be",
      "tiktok.com",
      "pinterest.com",
      "threads.net",
      "github.com",
      "dribbble.com",
      "behance.net",
      "wa.me",
      "t.me",
    ].some((domain) => h === domain || h.endsWith("." + domain));
  }

  function isGenericCtaText(text) {
    const lower = (text || "").toLowerCase().trim();
    return [
      "visit",
      "visit website",
      "visit site",
      "website",
      "view website",
      "open",
      "open site",
      "learn more",
      "read more",
      "more info",
      "details",
      "link",
      "click here",
      "here",
      "apply",
      "contact",
      "directions",
    ].includes(lower);
  }

  function extractStaticExternalLinks() {
    const scope = document.querySelector("main, article") || document.body;
    const anchors = Array.from(scope.querySelectorAll("a[href]"));
    const currentHost = window.location.hostname;
    const items = [];
    const seenUrls = new Set();

    for (const a of anchors) {
      if (isChromeNoise(a)) continue;
      const url = unwrapRedirectUrl(a.getAttribute("href") || "");
      if (!url || isIgnoredLink(url) || isSocialShareOrNavNoise(url)) continue;

      let parsed;
      try {
        parsed = new URL(url);
      } catch {
        continue;
      }

      // Only collect external destination links on static link pages
      if (parsed.hostname === currentHost) continue;
      if (seenUrls.has(url)) continue;

      const row = a.closest("li, tr, p, article, section, div") || a;
      const rawAnchorText = cleanText(
        a.innerText || a.textContent || a.getAttribute("aria-label") || ""
      );

      // Skip icon-only social links that have no readable business label
      if (isSocialProfileHost(parsed.hostname) && rawAnchorText.length < 3) {
        continue;
      }

      let name = "";
      if (
        rawAnchorText.length >= 2 &&
        !/^https?:\/\//i.test(rawAnchorText) &&
        !isGenericCtaText(rawAnchorText)
      ) {
        name = rawAnchorText.slice(0, 120);
      } else {
        const rowHeading = row.querySelector("h1, h2, h3, h4, strong, b");
        const headingText = cleanText(
          rowHeading?.innerText || rowHeading?.textContent || ""
        );
        if (headingText.length >= 2 && !isGenericCtaText(headingText)) {
          name = headingText.slice(0, 120);
        } else {
          const rowText = cleanText(row.innerText || row.textContent || "");
          const cleanedRowText = rowText
            .replace(rawAnchorText, "")
            .replace(/https?:\/\/\S+/gi, "")
            .trim();
          if (cleanedRowText.length >= 2 && cleanedRowText.length <= 100) {
            name = cleanedRowText;
          } else {
            name = parsed.hostname.replace(/^www\./, "");
          }
        }
      }

      const email = extractEmailFromElement(row);
      const number = extractPhoneFromElement(row);

      seenUrls.add(url);
      items.push({
        name,
        email,
        number,
        sourceLink: url,
        isSocial: isSocialProfileHost(parsed.hostname),
      });
    }

    const nonSocial = items.filter((i) => !i.isSocial);
    const chosen = nonSocial.length >= 2 ? nonSocial : items;
    return chosen.map(({ isSocial: _ignored, ...rest }) => rest);
  }

  function extractCurrentSiteContact() {
    const jsonLd = extractJsonLdContacts();
    const ogSite = document
      .querySelector('meta[property="og:site_name"]')
      ?.getAttribute("content");
    const h1Text = cleanText(document.querySelector("h1")?.innerText);
    const titleText = cleanText(document.title.split(/[|\-–—:]/)[0]);
    const name =
      jsonLd.name ||
      cleanText(ogSite) ||
      (h1Text.length >= 2 && h1Text.length <= 80 ? h1Text : "") ||
      titleText ||
      window.location.hostname.replace(/^www\./, "");

    const footerEl = document.querySelector("footer");
    const contactSection = document.querySelector(
      '[id*="contact" i], [class*="contact" i]'
    );

    const email =
      jsonLd.email ||
      extractEmailFromElement(contactSection) ||
      extractEmailFromElement(footerEl) ||
      extractEmailFromElement(document.body);

    const number =
      jsonLd.number ||
      extractPhoneFromElement(contactSection) ||
      extractPhoneFromElement(footerEl) ||
      extractPhoneFromElement(document.body);

    // Prioritize /contact pages before /about pages for background enrichment
    let contactPageUrl = "";
    let aboutPageUrl = "";
    if (!email || !number) {
      const anchors = Array.from(document.querySelectorAll("a[href]"));
      for (const a of anchors) {
        const href = unwrapRedirectUrl(a.getAttribute("href") || "");
        if (!href) continue;
        try {
          const u = new URL(href);
          if (u.hostname !== window.location.hostname) continue;
          if (/\/(contact|contact-us|reach-us|get-in-touch)\b/i.test(u.pathname)) {
            contactPageUrl = u.href;
            break;
          }
          if (!aboutPageUrl && /\/(about|about-us|support)\b/i.test(u.pathname)) {
            aboutPageUrl = u.href;
          }
        } catch {
          // ignore
        }
      }
    }

    return {
      name,
      email,
      number,
      sourceLink: window.location.href,
      contactPageUrl: contactPageUrl || aboutPageUrl,
    };
  }

  function extractVisibleLeads() {
    const containers = findCandidateContainers();
    const extracted = [];

    for (const el of containers) {
      const name = extractNameFromElement(el);
      const email = extractEmailFromElement(el);
      const number = extractPhoneFromElement(el);
      const sourceLink = extractSourceLinkFromElement(el);

      if (!name && !email && !number) continue;
      if (!sourceLink && !email && !number) continue;

      // Filter out pure internal navigation fragments if there is no email/number and same-origin
      if (!email && !number && sourceLink) {
        try {
          const u = new URL(sourceLink);
          const isSameHost = u.hostname === window.location.hostname;
          const isDirectoryEntry =
            u.pathname.includes("/maps/place/") ||
            containers.length >= 5;
          if (isSameHost && !isDirectoryEntry) {
            continue;
          }
        } catch {
          // keep
        }
      }

      extracted.push({
        name: name || sourceLink || email || number,
        email: email || "",
        number: number || "",
        sourceLink: sourceLink || window.location.href,
      });
    }

    if (extracted.length >= 2) {
      return extracted;
    }

    // Check static external links (e.g. directories, link lists, search snippets)
    const staticLinks = extractStaticExternalLinks();
    const siteLead = extractCurrentSiteContact();
    const hasSiteContact = Boolean(
      siteLead.email || siteLead.number || siteLead.contactPageUrl
    );

    // If page looks like a directory / link list (3+ external non-social links), prefer those links
    if (staticLinks.length >= 3) {
      return staticLinks;
    }

    // Otherwise if this is a single business/personal site with contact info or /contact page, extract it
    if (hasSiteContact) {
      return extracted.length === 1 ? [...extracted, siteLead] : [siteLead];
    }

    if (staticLinks.length >= 1) {
      return staticLinks;
    }

    return extracted;
  }

  function scrollResultsContainer() {
    const feed = document.querySelector('[role="feed"]');
    if (feed && feed.scrollHeight > feed.clientHeight + 20) {
      const prevTop = feed.scrollTop;
      feed.scrollTop = Math.min(
        feed.scrollTop + feed.clientHeight * 1.4,
        feed.scrollHeight
      );
      return feed.scrollTop > prevTop + 5;
    }

    const prevY = window.scrollY;
    const docHeight = document.documentElement.scrollHeight;
    if (prevY + window.innerHeight < docHeight - 20) {
      window.scrollTo({
        top: Math.min(prevY + window.innerHeight * 0.9, docHeight),
        behavior: "smooth",
      });
      return true;
    }
    return false;
  }

  function findNextPageButton() {
    const selectors = [
      "a#pnnext",
      'a[rel="next"]',
      'a[aria-label*="Next" i]',
      'button[aria-label*="Next" i]',
      '[data-testid*="next" i]',
    ];

    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (
        el &&
        el.offsetParent !== null &&
        !el.hasAttribute("disabled") &&
        el.getAttribute("aria-disabled") !== "true"
      ) {
        return el;
      }
    }

    const clickables = Array.from(document.querySelectorAll("a, button"));
    for (const el of clickables) {
      if (
        el.offsetParent === null ||
        el.hasAttribute("disabled") ||
        el.getAttribute("aria-disabled") === "true"
      ) {
        continue;
      }
      const text = cleanText(el.innerText).toLowerCase();
      if (
        text === "next" ||
        text === "next page" ||
        text === "next ›" ||
        text === "›" ||
        text === "»"
      ) {
        return el;
      }
    }

    return null;
  }

  function detectVerificationChallenge() {
    const url = (window.location.href || "").toLowerCase();
    const bodyText = (document.body?.innerText || "").toLowerCase();

    if (
      url.includes("/sorry/index") ||
      url.includes("google.com/sorry") ||
      bodyText.includes("our systems have detected unusual traffic") ||
      bodyText.includes("unusual traffic from your computer network") ||
      bodyText.includes("about this page") && bodyText.includes("unusual traffic") ||
      bodyText.includes("verify you are human") ||
      bodyText.includes("complete the security check")
    ) {
      return { blocked: true, reason: "verification_required" };
    }

    const recaptchaFrame = document.querySelector(
      'iframe[src*="recaptcha"], iframe[title*="reCAPTCHA" i], #recaptcha, .g-recaptcha, iframe[src*="hcaptcha"]'
    );
    if (recaptchaFrame) {
      const rect = recaptchaFrame.getBoundingClientRect();
      if (rect.width > 40 && rect.height > 40) {
        return { blocked: true, reason: "captcha_widget" };
      }
    }

    if (
      bodyText.includes("just a moment...") &&
      document.querySelector("#challenge-form, #cf-challenge-running")
    ) {
      return { blocked: true, reason: "cloudflare_check" };
    }

    return { blocked: false, reason: "" };
  }

  function dismissPagePopups() {
    let dismissed = 0;

    // Never touch page DOM if a CAPTCHA challenge is active
    if (detectVerificationChallenge().blocked) {
      return { dismissed: 0 };
    }

    const isVisibleEl = (el) => {
      if (!el) return false;
      const rect = el.getBoundingClientRect();
      const style = window.getComputedStyle(el);
      return (
        rect.width > 12 &&
        rect.height > 12 &&
        style.display !== "none" &&
        style.visibility !== "hidden" &&
        style.opacity !== "0"
      );
    };

    // 1. Google "Before you continue" / Consent dialogs
    const consentSelectors = [
      'button#L2AGLb',
      'button#W0wltc',
      'form[action*="consent.google"] button',
      '[aria-modal="true"] button',
      '[role="dialog"] button',
      '[role="alertdialog"] button',
      '[id*="cookie" i] button',
      '[class*="cookie" i] button',
      '[id*="consent" i] button',
      '[class*="consent" i] button',
      '[class*="modal" i] button',
      '[class*="popup" i] button',
    ];

    const safeDismissPattern =
      /^(reject all|accept all|accept|agree|i agree|got it|not now|no thanks|no, thanks|maybe later|dismiss|close|skip|continue without|continue|stay on web|x|×)$/i;

    for (const sel of consentSelectors) {
      const buttons = Array.from(document.querySelectorAll(sel));
      for (const btn of buttons) {
        if (!isVisibleEl(btn)) continue;
        // Skip search controls, pagination, or our own HUD
        if (btn.closest("#__outflow_floating_hud__")) continue;
        if (btn.closest("#search, [role='feed'], form[action='/search']")) continue;

        const txt = cleanText(btn.innerText || btn.textContent || "");
        const aria = cleanText(btn.getAttribute("aria-label") || "");
        if (
          safeDismissPattern.test(txt) ||
          /^(close|dismiss|reject all|accept all|not now)$/i.test(aria)
        ) {
          try {
            btn.click();
            dismissed += 1;
            break;
          } catch {
            // ignore
          }
        }
      }
    }

    // 2. Fallback ESC on large visible modal backdrops (non-Google-Maps side panels)
    if (dismissed === 0) {
      const dialogs = Array.from(
        document.querySelectorAll('[role="dialog"][aria-modal="true"]')
      ).filter((d) => {
        if (!isVisibleEl(d)) return false;
        const r = d.getBoundingClientRect();
        return r.width > 260 && r.height > 160 && !d.closest('[role="feed"]');
      });
      if (dialogs.length > 0) {
        document.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "Escape",
            code: "Escape",
            keyCode: 27,
            which: 27,
            bubbles: true,
          })
        );
      }
    }

    return { dismissed };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || typeof msg !== "object") return;

    if (msg.type === "PING_CONTENT") {
      sendResponse({ ok: true });
      return;
    }

    if (msg.type === "CHECK_VERIFICATION") {
      sendResponse(detectVerificationChallenge());
      return;
    }

    if (msg.type === "DISMISS_POPUPS") {
      sendResponse(dismissPagePopups());
      return;
    }

    if (msg.type === "EXTRACT_PAGE") {
      const verification = detectVerificationChallenge();
      if (verification.blocked) {
        sendResponse({ leads: [], url: window.location.href, blocked: true, reason: verification.reason });
        return;
      }
      if (msg.autoDismissPopups !== false) {
        dismissPagePopups();
      }
      const leads = extractVisibleLeads();
      sendResponse({ leads, url: window.location.href, blocked: false });
      return;
    }

    if (msg.type === "SCROLL_OR_NEXT") {
      const verification = detectVerificationChallenge();
      if (verification.blocked) {
        sendResponse({ action: "blocked", reason: verification.reason });
        return;
      }

      if (msg.autoDismissPopups !== false) {
        dismissPagePopups();
      }

      const didScroll = scrollResultsContainer();
      if (didScroll) {
        setTimeout(() => {
          const checkAfter = detectVerificationChallenge();
          if (checkAfter.blocked) {
            sendResponse({ action: "blocked", reason: checkAfter.reason });
            return;
          }
          const leads = extractVisibleLeads();
          sendResponse({ action: "scrolled", leads });
        }, 900);
        return true;
      }

      const nextBtn = findNextPageButton();
      if (nextBtn) {
        const href =
          nextBtn.tagName === "A" ? nextBtn.getAttribute("href") : null;
        nextBtn.scrollIntoView({ block: "center" });
        nextBtn.click();
        sendResponse({
          action: href && !href.startsWith("#") ? "navigating" : "clicked_next",
        });
        return;
      }

      sendResponse({ action: "done" });
    }
  });
})();
