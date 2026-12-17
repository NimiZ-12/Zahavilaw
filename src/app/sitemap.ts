import type { MetadataRoute } from "next";
import { locales } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import { landingPages } from "@/i18n/lp-registry";
import { articles } from "@/i18n/articles";
import { SITE_URL, localePath, navItems } from "@/lib/routes";
import { isHebrewOnlyPath } from "@/lib/hebrew-only";

/**
 * Real last-modified dates per locale-less path. A sitemap in which every
 * URL "changed today" on every deploy is a signal Google learns to ignore,
 * so dates are maintained by hand here and updated only when a page's
 * CONTENT actually changes. Landing pages and articles carry their own
 * `updated` field in their content modules instead.
 *
 * The 2026-08-30 default is the site relaunch date.
 */
const RELAUNCH = "2026-08-30";
const PAGE_DATES: Record<string, string> = {
  // 2026-12-17: the founders-agreement answer shown in the articles block changed
  // (17.12 strengthening brief; standing rule from the 7.11 brief, section 1.4).
  "/practice-areas/commercial": "2026-12-17",
  // 2026-12-18: the property-transaction video added to the videos group (17.12 brief,
  // merged 18.12).
  "/publications": "2026-12-18",
  // 2026-11-07: all-articles block on the six practice-area pages, and the
  // articles section on /publications (7.11 briefs).
  "/practice-areas/labor-law": "2026-11-07",
  "/practice-areas/real-estate": "2026-11-07",
  "/practice-areas/wills-estates": "2026-11-07",
  "/practice-areas/family-law": "2026-11-07",
  "/practice-areas/litigation": "2026-11-07",
  // 2026-11-03: two new rulings added to the rulings group.
  "/publications/rulings/hedge-fund-arbitration": "2026-11-03",
  "/publications/rulings/shareholders-claim-dismissed": "2026-11-03",
  // 2026-11-01 entries: the real-estate / commercial launch (wording fixes,
  // the rewritten TAMA 38 answer, Ron Zahavi's profile, the new FAQ links).
  "": "2026-11-01",
  "/team/ron-zahavi": "2026-11-01",
  "/team/anat-zahavi": "2026-11-01",
  // 2026-10-19 entries: the legal content review of 19.10 (memo findings).
  "/about": "2026-10-19",
  "/faq": "2026-10-19",
  "/privacy": "2026-10-19",
  "/accessibility": "2026-10-19",
  "/careers": "2026-10-19",
  "/contact": "2026-10-19",
};

function dateFor(path: string): Date {
  return new Date(`${PAGE_DATES[path === "/" ? "" : path] ?? RELAUNCH}T00:00:00Z`);
}

/**
 * Every bilingual entry carries `alternates.languages`, which Next renders as
 * `xhtml:link rel="alternate" hreflang=…` inside the sitemap. Without it the
 * sitemap lists the Hebrew and English URLs as unrelated pages and Google has
 * to infer the pairing from the page markup alone.
 */
function entry(
  path: string,
  locale: (typeof locales)[number],
): MetadataRoute.Sitemap[number] {
  // Crawl budget goes to the Hebrew pages that bring clients: Hebrew home
  // 1.0/weekly, other Hebrew pages 0.8/monthly, English uniformly 0.3/yearly.
  // English stays in the sitemap and indexable - lower priority only.
  const isHome = path === "/" || path === "";
  const priority = locale === "he" ? (isHome ? 1 : 0.8) : 0.3;
  const changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"] =
    locale === "he" ? (isHome ? "weekly" : "monthly") : "yearly";
  return {
    url: `${SITE_URL}${localePath(locale, path)}`,
    lastModified: dateFor(path),
    changeFrequency,
    priority,
    alternates: {
      languages: {
        he: `${SITE_URL}${localePath("he", path)}`,
        en: `${SITE_URL}${localePath("en", path)}`,
        "x-default": `${SITE_URL}${localePath("he", path)}`,
      },
    },
  };
}

/** A Hebrew-only entry (campaign landing page or article): listed once,
 *  without `alternates` - an hreflang pair would point Google at an English
 *  URL that carries no English content. */
function hebrewOnlyEntry(
  path: string,
  updated: string,
  priority: number,
): MetadataRoute.Sitemap[number] {
  // The language switcher sends these pages' English link to /en based on
  // the same patterns; failing the build here keeps the two in step when a
  // new Hebrew-only path family is added.
  if (!isHebrewOnlyPath(path)) {
    throw new Error(
      `hebrewOnlyEntry("${path}") is not covered by HEBREW_ONLY_PATTERNS in src/lib/hebrew-only.ts - add the new path family there first.`,
    );
  }
  return {
    url: `${SITE_URL}${localePath("he", path)}`,
    lastModified: new Date(`${updated}T00:00:00Z`),
    changeFrequency: "monthly",
    priority,
  };
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const entries: MetadataRoute.Sitemap = [];

  for (const locale of locales) {
    const dict = await getDictionary(locale);

    // Top-level pages from the main navigation.
    for (const item of navItems) {
      entries.push(entry(item.path, locale));
    }

    // Secondary pages that are linked from the footer rather than the nav.
    entries.push(entry("/careers", locale));

    for (const area of dict.practiceAreas.items) {
      entries.push(entry(`/practice-areas/${area.slug}`, locale));
    }

    for (const member of dict.team.members) {
      entries.push(entry(`/team/${member.slug}`, locale));
    }

    for (const group of dict.publications.groups) {
      for (const ruling of group.rulings ?? []) {
        entries.push(entry(`/publications/rulings/${ruling.slug}`, locale));
      }
    }

    for (const path of ["/privacy", "/accessibility", "/terms"]) {
      entries.push(entry(path, locale));
    }
  }

  // Campaign landing pages (Hebrew only), from the shared registry.
  for (const { path, content } of landingPages) {
    entries.push(hebrewOnlyEntry(path, content.updated, 0.6));
  }

  // Articles (Hebrew only). Labor-law keeps its original section at
  // /articles; the other departments' articles live under their
  // practice-area path. Each listing page's date is its newest article's.
  const laborArticles = articles.filter((g) => g.area === "labor-law");
  if (laborArticles.length > 0) {
    const newest = laborArticles
      .map((g) => g.updated)
      .sort()
      .at(-1)!;
    entries.push(hebrewOnlyEntry("/articles", newest, 0.7));
    for (const g of laborArticles) {
      entries.push(hebrewOnlyEntry(`/articles/${g.slug}`, g.updated, 0.7));
    }
  }
  for (const dept of [
    "real-estate",
    "commercial",
    "wills-estates",
    "family-law",
    "litigation",
  ] as const) {
    const deptArticles = articles.filter((g) => g.area === dept);
    if (deptArticles.length === 0) continue;
    const base = `/practice-areas/${dept}/articles`;
    const newest = deptArticles
      .map((g) => g.updated)
      .sort()
      .at(-1)!;
    entries.push(hebrewOnlyEntry(base, newest, 0.7));
    for (const g of deptArticles) {
      entries.push(hebrewOnlyEntry(`${base}/${g.slug}`, g.updated, 0.7));
    }
  }

  return entries;
}
