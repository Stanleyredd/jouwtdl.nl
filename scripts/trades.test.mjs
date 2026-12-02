import assert from "node:assert/strict";
import { test } from "node:test";
import {
  newTradeInput, parseTrade, tradeCurve, tradeDeviation, tradeMetrics,
  tradePriceMetrics, tradeRuleKeys, trackRecordStats,
} from "../lib/trades.ts";

const draft = {
  ...newTradeInput(new Date("2026-12-02T13:32:00Z")), pair: "btcusdt",
  averageEntry: "100", stopLoss: "90", risk: "1,60", expectedLoss: "1.48", size: "0.002",
};

test("spreadsheet R and direction for long/short winners and losers", () => {
  for (const [stop, exit, direction, r, result] of [
    ["90", "120", "long", "2", "win"], ["90", "90", "long", "-1", "loss"],
    ["110", "80", "short", "2", "win"], ["110", "110", "short", "-1", "loss"],
    ["110", "100", "short", "0", "even"], ["90", null, "long", null, "open"],
  ]) assert.deepEqual(tradePriceMetrics("100", stop, exit), { direction, result, r });
  assert.equal(tradePriceMetrics("99999999999999999999.000000000000000001",
    "99999999999999999999", "99999999999999999999.000000000000000003").r, "2");
  assert.equal(tradePriceMetrics("1", "0.5", "1.000000000000000001").result, "win");
});

test("deviation, zero loss and missing values", () => {
  assert.equal(tradeDeviation("1.60", "1.90"), "18.75");
  assert.equal(tradeDeviation("1.60", "1.30"), "18.75");
  assert.equal(tradeDeviation("1.60", "0"), "100");
  assert.equal(tradeDeviation("1.60", null), null);
});

test("decimal, date, time and rule validation; authoritative derivation", () => {
  const parsed = parseTrade({ ...draft, averageExit: "", userId: "ignored", tradeNumber: 900, r: "999" });
  assert.equal(parsed.tradeTime, "14:32");
  assert.equal(parsed.pair, "BTCUSDT");
  assert.equal(parsed.averageExit, null);
  assert.equal(parsed.risk, "1.6");
  assert.equal(parsed.userId, undefined);
  assert.equal(parsed.tradeNumber, undefined);
  assert.equal(tradeMetrics(parsed).r, null);
  for (const input of [
    { stopLoss: "100.0" }, { tradeDate: "2026-02-29" }, { tradeTime: "24:00" }, { tradeTime: "12:00\n" },
    { size: "0" }, { averageExit: "0" }, { risk: "NaN" }, { risk: "Infinity" }, { risk: "1e2" },
    { risk: 1.6 }, { expectedLoss: "-1" }, { realisedLoss: "-1" }, { size: "0.0000000000000000001" },
    { size: "100000000000000000000" }, { rules: { h1: "true" } }, { entryOrderType: "stop" }, { pair: "" },
  ]) assert.throws(() => parseTrade({ ...draft, ...input }));
  assert.equal(newTradeInput(new Date("2026-12-31T23:30:00Z")).tradeDate, "2027-01-01");
  const checked = Object.fromEntries(tradeRuleKeys.map((key) => [key, true]));
  const wins = parseTrade({ ...draft, rules: checked, averageExit: "120" });
  assert.equal(tradeMetrics(wins).rulesFollowed, true);
  assert.equal(tradeMetrics(parseTrade({ rules: { correctEntry: false } }, wins)).rulesFollowed, false);
  assert.equal(tradeMetrics(parseTrade({ rulesFollowed: true }, parsed)).rulesFollowed, false);
});

test("track record counts only closed trades and uses absolute losses in EV", () => {
  const records = [
    { r: "2", result: "win", rulesFollowed: true },
    { r: "1", result: "win", rulesFollowed: false },
    { r: "-1", result: "loss", rulesFollowed: true },
    { r: "0", result: "even", rulesFollowed: true },
    { r: null, result: "open", rulesFollowed: true },
  ];
  assert.deepEqual(trackRecordStats(records), {
    closed: 4, wins: 2, losses: 1, even: 1, open: 1,
    winRate: "50.00", lossRate: "25.00", averageWin: "1.5000", averageLoss: "1.0000",
    expectancy: "0.5000", cumulative: "2.0000", adherence: "75.00", challenge: 4,
  });
  assert.equal(trackRecordStats([records[4]]).expectancy, null);
  assert.equal(trackRecordStats(Array(73).fill(records[0])).challenge, 73);
  assert.equal(trackRecordStats(Array(105).fill(records[0])).challenge, 100);
  assert.equal(trackRecordStats(Array(105).fill(records[0])).closed, 105);
  assert.equal(tradeCurve(records).high, "3");
  assert.equal(tradeCurve([records[2], records[0]]).low, "-1");
  assert.equal(tradeCurve([records[4]]), null);
});
