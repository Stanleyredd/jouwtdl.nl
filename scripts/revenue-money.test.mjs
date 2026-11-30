import assert from "node:assert/strict";
import { test } from "node:test";
import {
  currentRevenueDate, formatRevenueMoney, normalizeRevenueAmount,
  parseRevenueDate, parseRevenueFields, parseRevenuePeriod, parseRevenueYear, formatRevenuePercentage,
  normalizeRevenueOptionName, filterRevenueEntries,
} from "../lib/revenue.ts";

test("money accepts euro strings and preserves cents without floats", () => {
  for (const [input, expected] of [
    ["50", "50.00"], ["10.50", "10.50"], ["0.01", "0.01"], ["-50", "-50.00"],
    ["129,95", "129.95"], ["0", "0.00"], ["-0.00", "0.00"],
    ["+50", "50.00"], ["999999999999.99", "999999999999.99"],
  ]) assert.equal(normalizeRevenueAmount(input), expected);
});

test("rejects ambiguous, invalid, overprecision and out-of-range amounts", () => {
  for (const input of [
    "1.001", "1,234", "text", "", "NaN", "Infinity", "1e3", "1.000,00",
    "1000000000000", 50, null, {}, "0x10", "12.34.56",
  ]) assert.throws(() => normalizeRevenueAmount(input));
});

test("targets are positive; entries can be negative", () => {
  for (const input of ["0", "-0", "-50"]) assert.throws(() => normalizeRevenueAmount(input, true));
  assert.equal(normalizeRevenueAmount("0,01", true), "0.01");
});

test("formatting remains exact even beyond safe floating point integers", () => {
  assert.equal(formatRevenueMoney("1250.50"), "€ 1.250,50");
  assert.equal(formatRevenueMoney("-50.00", "nl", true), "-€ 50,00");
  assert.equal(formatRevenueMoney("50.00", "nl", true), "+€ 50,00");
  assert.equal(formatRevenueMoney("9007199254740993.01"), "€ 9.007.199.254.740.993,01");
});

test("date-only validation, leap years and Amsterdam boundaries", () => {
  for (const date of ["2026-11-16", "2028-02-29", "2026-12-31", "2026-01-01"]) {
    assert.equal(parseRevenueDate(date).toISOString().slice(0, 10), date);
  }
  for (const date of ["2026-02-29", "2026-04-31", "2026-13-01", "2026-11-00", "2026-11-16T00:00:00Z"]) {
    assert.throws(() => parseRevenueDate(date));
  }
  assert.equal(currentRevenueDate(new Date("2026-10-31T23:30:00Z")), "2026-11-01");
  assert.equal(currentRevenueDate(new Date("2026-08-31T22:30:00Z")), "2026-09-01");
  assert.deepEqual(parseRevenuePeriod("2026", "11"), { year: 2026, month: 11 });
  for (const month of ["13", "0", "", null, 1.5]) assert.throws(() => parseRevenuePeriod(2026, month));
});

test("payload uses an allowlist and validates partial updates", () => {
  assert.deepEqual(parseRevenueFields({
    amount: "10,50", description: "  Sale  ", entryDate: "2026-11-16",
    userId: "someone-else", id: "injected",
  }, true), { amount: "10.50", description: "Sale", entryDate: "2026-11-16" });
  assert.deepEqual(parseRevenueFields({ amount: "-50", userId: "other" }, false), { amount: "-50.00" });
  for (const payload of [[], {}, { userId: "other" }, { description: " " }, { category: "unknown" }]) {
    assert.throws(() => parseRevenueFields(payload, false));
  }
});

test("year selection validates independently of months; percentages keep one decimal", () => {
  assert.equal(parseRevenueYear("2026"), 2026);
  assert.equal(parseRevenueYear(2027), 2027);
  for (const year of [null, "", "2026.5", 2026.5, 1899, 9999, {}, "NaN"]) {
    assert.throws(() => parseRevenueYear(year));
  }
  assert.equal(formatRevenuePercentage("73.8", "nl"), "73,8%");
  assert.equal(formatRevenuePercentage("109.2", "en"), "109.2%");
  assert.equal(formatRevenuePercentage("62", "nl"), "62%");
});

test("option names normalize case, Unicode and repeated whitespace", () => {
  assert.deepEqual(normalizeRevenueOptionName("  Facebook   Marketplace  "), {
    name: "Facebook Marketplace", normalizedName: "facebook marketplace",
  });
  assert.equal(normalizeRevenueOptionName("KLEDING").normalizedName, normalizeRevenueOptionName("kleding").normalizedName);
  assert.equal(normalizeRevenueOptionName("\uFF45\uFF42\uFF41\uFF59").normalizedName, "ebay");
  for (const name of ["", " ", "x".repeat(81), "\u0130".repeat(41), "test\0", null, 123]) {
    assert.throws(() => normalizeRevenueOptionName(name));
  }
});

test("option IDs are validated and legacy category payloads remain supported", () => {
  const id = "00000000-0000-4000-8000-000000000001";
  assert.deepEqual(parseRevenueFields({ categoryId: id, channelId: id }, false), { categoryId: id, channelId: id });
  assert.deepEqual(parseRevenueFields({ category: "shoes" }, false), { legacyCategory: "shoes" });
  for (const fields of [{ categoryId: "" }, { channelId: null }, { category: "shoes", categoryId: id }]) {
    assert.throws(() => parseRevenueFields(fields, false));
  }
});

test("category and channel filters combine without changing source entries or amounts", () => {
  const entries = [
    { id: "sale", amount: "75.00", categoryId: "clothing", channelId: "vinted" },
    { id: "refund", amount: "-50.00", categoryId: "shoes", channelId: "vinted" },
    { id: "other", amount: "0.01", categoryId: "clothing", channelId: "ebay" },
  ];
  const before = JSON.stringify(entries);
  assert.deepEqual(filterRevenueEntries(entries, "clothing", "").map((entry) => entry.id), ["sale", "other"]);
  assert.deepEqual(filterRevenueEntries(entries, "", "vinted").map((entry) => entry.id), ["sale", "refund"]);
  assert.deepEqual(filterRevenueEntries(entries, "clothing", "vinted").map((entry) => entry.id), ["sale"]);
  assert.equal(JSON.stringify(entries), before);
});
