import { writeFileSync } from "node:fs";
import { resolve } from "node:path";

const SOURCES = [
  { company: "Massalin", url: "https://infokioscos.com.ar/precios-massalin" },
  { company: "BAT", url: "https://infokioscos.com.ar/precios-bat" },
];

const slugify = (text) =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const parsePrice = (raw) => {
  const digits = raw.replace(/[^\d]/g, "");
  return digits ? Number(digits) : 0;
};

const toTitleCase = (text) =>
  text === text.toUpperCase()
    ? text.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())
    : text;

function parseCompanyHtml(html, company) {
  const items = [];
  const sectionRegex =
    /<section[^>]*class="ik-prices__group"[^>]*>([\s\S]*?)<\/section>/gi;
  const brandRegex = /<h2[^>]*class="ik-prices__brand"[^>]*>([\s\S]*?)<\/h2>/i;
  const rowRegex =
    /<tr[^>]*data-ik-search="[^"]*"[^>]*>\s*<td>([\s\S]*?)<\/td>\s*<td[^>]*class="ik-table__price"[^>]*>([\s\S]*?)<\/td>\s*<\/tr>/gi;

  for (const sectionMatch of html.matchAll(sectionRegex)) {
    const sectionHtml = sectionMatch[1];
    const brandMatch = sectionHtml.match(brandRegex);
    if (!brandMatch) continue;

    const brand = toTitleCase(brandMatch[1].replace(/<[^<>]+>/g, "").trim());

    for (const rowMatch of sectionHtml.matchAll(rowRegex)) {
      const name = toTitleCase(rowMatch[1].replace(/<[^<>]+>/g, "").trim());
      const price = parsePrice(rowMatch[2]);
      if (!name || price <= 0) continue;

      items.push({
        id: slugify(`${company}-${brand}-${name}`),
        company,
        brand,
        name,
        price,
        imageUrl: null,
        isActive: true,
      });
    }
  }

  return items;
}

async function main() {
  const items = [];
  const sources = {};

  const results = await Promise.all(
    SOURCES.map(async (src) => {
      const res = await fetch(src.url);
      if (!res.ok) throw new Error(`Failed to fetch ${src.url}: ${res.status}`);
      const html = await res.text();
      const companyItems = parseCompanyHtml(html, src.company);
      if (companyItems.length === 0) {
        throw new Error(
          `No items parsed for ${src.company} — HTML structure changed?`,
        );
      }
      return { src, companyItems };
    }),
  );

  for (const { src, companyItems } of results) {
    items.push(...companyItems);
    sources[src.company.toLowerCase()] = {
      url: src.url,
      count: companyItems.length,
    };
  }

  const now = new Date().toISOString();
  const payload = {
    version: now.slice(0, 10),
    updatedAt: now,
    sources,
    items,
  };

  const outPath = resolve("data-pipeline/prices.json");
  writeFileSync(outPath, JSON.stringify(payload, null, 2), "utf8");
  console.log(`OK: ${items.length} productos guardados en ${outPath}`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
