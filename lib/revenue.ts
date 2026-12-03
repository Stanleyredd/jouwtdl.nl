export const legacyRevenueCategories = ["shoes", "business", "trading", "other"] as const;

export interface RevenueOption {
  id: string;
  name: string;
  defaultKey: string | null;
}

export interface RevenueOptions {
  categories: RevenueOption[];
  channels: RevenueOption[];
}

export type RevenueOptionKind = "categories" | "channels";

export const defaultRevenueCategories = [
  { defaultKey: "shoes", name: "Schoenen" },
  { defaultKey: "clothing", name: "Kleding" },
  { defaultKey: "electronics", name: "Elektronica" },
  { defaultKey: "accessories", name: "Accessoires" },
  { defaultKey: "business", name: "Business" },
  { defaultKey: "trading", name: "Trading" },
  { defaultKey: "other", name: "Overig" },
];
export const defaultRevenueChannels = [
  { defaultKey: "vinted", name: "Vinted" },
  { defaultKey: "marktplaats", name: "Marktplaats" },
  { defaultKey: "ebay", name: "eBay" },
  { defaultKey: "facebook", name: "Facebook" },
  { defaultKey: "instagram", name: "Instagram" },
  { defaultKey: "snapchat", name: "Snapchat" },
  { defaultKey: "word_of_mouth", name: "Mond-op-mond" },
  { defaultKey: "other", name: "Overig" },
];

export interface RevenueFields {
  amount: string;
  description: string;
  categoryId: string;
  channelId: string;
  entryDate: string;
}

export interface RevenueEntry extends RevenueFields {
  id: string;
  category: RevenueOption;
  channel: RevenueOption;
  createdAt: string;
  updatedAt: string;
}

export interface RevenuePeriod {
  year: number;
  month: number;
}

export interface RevenueTarget extends RevenuePeriod {
  id: string;
  targetAmount: string;
  createdAt: string;
  updatedAt: string;
}

export interface RevenueMonth extends RevenuePeriod {
  entries: RevenueEntry[];
  target: RevenueTarget | null;
  total: string;
  remaining: string | null;
  percentage: string | null;
}

export type YearlyRevenueTarget = Omit<RevenueTarget, "month">;

export interface RevenueYear {
  year: number;
  target: YearlyRevenueTarget | null;
  total: string;
  remaining: string | null;
  percentage: string | null;
}

export class RevenueValidationError extends Error {}
export class RevenueOptionNotFoundError extends Error {}

export type RevenueEntryInput = Partial<RevenueFields> & {
  legacyCategory?: (typeof legacyRevenueCategories)[number];
  otherChannelName?: string;
};

export function normalizeOtherRevenueChannel(value: unknown) {
  return typeof value === "string" && !value.trim() ? undefined : normalizeRevenueOptionName(value).name;
}

export function normalizeRevenueOptionName(value: unknown) {
  if (typeof value !== "string") throw new RevenueValidationError("Invalid option name");
  const name = value.normalize("NFKC").trim().replace(/\s+/gu, " ");
  const normalizedName = name.toLowerCase();
  if (!name || name.length > 80 || normalizedName.length > 80 || /[\u0000-\u001f\u007f]/u.test(name)) {
    throw new RevenueValidationError("Invalid option name");
  }
  return { name, normalizedName };
}

export function filterRevenueEntries(entries: RevenueEntry[], categoryId: string, channelId: string) {
  return entries.filter((entry) =>
    (!categoryId || entry.categoryId === categoryId) && (!channelId || entry.channelId === channelId),
  );
}

export function revenueOptionLabel(option: RevenueOption, kind: RevenueOptionKind, t: (key: string) => string) {
  return option.defaultKey ? t(`revenue.${kind === "categories" ? "category" : "channel"}.${option.defaultKey}`) : option.name;
}

export function currentRevenueDate(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Amsterdam", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(now);
}

// Decimal strings are the wire format; never convert amounts to JS floats.
export function normalizeRevenueAmount(value: unknown, target = false) {
  if (typeof value !== "string") throw new RevenueValidationError("Invalid amount");
  const match = /^([+-]?)(\d{1,12})(?:[.,](\d{1,2}))?$/.exec(value.trim());
  if (!match) throw new RevenueValidationError("Invalid amount");
  const cents = BigInt(match[2]) * BigInt(100) + BigInt((match[3] ?? "").padEnd(2, "0"));
  if (target && (match[1] === "-" || cents === BigInt(0))) {
    throw new RevenueValidationError("Invalid target");
  }
  const sign = match[1] === "-" && cents !== BigInt(0) ? "-" : "";
  return `${sign}${cents / BigInt(100)}.${String(cents % BigInt(100)).padStart(2, "0")}`;
}

export function parseRevenuePeriod(year: unknown, month: unknown): RevenuePeriod {
  const y = typeof year === "string" && /^\d{4}$/.test(year) ? Number(year) : year;
  const m = typeof month === "string" && /^\d{1,2}$/.test(month) ? Number(month) : month;
  if (typeof y !== "number" || !Number.isInteger(y) || y < 1900 || y > 9998 ||
      typeof m !== "number" || !Number.isInteger(m) || m < 1 || m > 12) {
    throw new RevenueValidationError("Invalid period");
  }
  return { year: y, month: m };
}

export function parseRevenueYear(value: unknown) {
  return parseRevenuePeriod(value, 1).year;
}

export function formatRevenuePercentage(value: string, language = "nl") {
  return `${language === "nl" ? value.replace(".", ",") : value}%`;
}

export function parseRevenueDate(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new RevenueValidationError("Invalid date");
  }
  const [year, month, day] = value.split("-").map(Number);
  parseRevenuePeriod(year, month);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.toISOString().slice(0, 10) !== value) throw new RevenueValidationError("Invalid date");
  return date;
}

export function parseRevenueFields(body: unknown, creating: boolean): RevenueEntryInput {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new RevenueValidationError("Invalid payload");
  const candidate = body as Record<string, unknown>;
  const fields: RevenueEntryInput = {};
  if (creating || "amount" in candidate) fields.amount = normalizeRevenueAmount(candidate.amount);
  if (creating || "description" in candidate) {
    if (typeof candidate.description !== "string" || !candidate.description.trim() ||
        candidate.description.trim().length > 500 || candidate.description.includes("\0")) {
      throw new RevenueValidationError("Invalid description");
    }
    fields.description = candidate.description.trim();
  }
  if (creating || "entryDate" in candidate) {
    fields.entryDate = parseRevenueDate(candidate.entryDate).toISOString().slice(0, 10);
  }
  if ("category" in candidate) {
    if ("categoryId" in candidate || !legacyRevenueCategories.some((option) => option === candidate.category)) {
      throw new RevenueValidationError("Invalid category");
    }
    fields.legacyCategory = candidate.category as (typeof legacyRevenueCategories)[number];
  }
  for (const key of ["categoryId", "channelId"] as const) {
    if (key in candidate) {
      const value = candidate[key];
      if (typeof value !== "string" || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value)) {
        throw new RevenueValidationError("Invalid option id");
      }
      fields[key] = value;
    }
  }
  if ("otherChannelName" in candidate) {
    const name = normalizeOtherRevenueChannel(candidate.otherChannelName);
    if (name !== undefined) fields.otherChannelName = name;
  }
  if (!Object.keys(fields).length) throw new RevenueValidationError("Invalid payload");
  return fields;
}

export function formatRevenueMoney(value: string, language = "nl", signed = false) {
  const negative = value.startsWith("-");
  const [whole, fraction = "00"] = value.replace(/^[+-]/, "").split(".");
  const locale = language === "nl" ? "nl-NL" : "en-GB";
  const grouped = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(BigInt(whole));
  const sign = negative ? "-" : signed ? "+" : "";
  return `${sign}€ ${grouped}${language === "nl" ? "," : "."}${fraction.padEnd(2, "0")}`;
}
