import assert from "node:assert/strict";
import { test } from "node:test";
import {
  currentRevenueDate, formatRevenueMoney, normalizeRevenueAmount,
  parseRevenueDate, parseRevenueFields, parseRevenuePeriod, parseRevenueYear, formatRevenuePercentage,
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
