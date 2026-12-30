import assert from "node:assert/strict";
import { test } from "node:test";
import {
  newTradeInput, parseTrade, tradeCurve, tradeDeviation, tradeMetrics,
  tradePriceMetrics, tradeRuleKeys, trackRecordStats, tradePnlStats, tradePnlCurve,
  formatTradePnl, tradePnlColor,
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


test("manual USDT P&L accepts signed decimal strings and keeps missing distinct from zero", () => {
  for (const [input, expected] of [
    ["+6,50", "6.5"], ["-2.15", "-2.15"], ["0", "0"], ["-0.00", "0"],
    ["  ", null], ["", null], [null, null], [undefined, null],
    ["-99999999999999999999.999999999999999999", "-99999999999999999999.999999999999999999"],
  ]) {
    const value = parseTrade({ ...draft, realisedPnlUsdt: input });
    assert.equal(value.realisedPnlUsdt, expected);
  }
  for (const input of ["NaN", "Infinity", "-Infinity", "+", "1e2", "1.2.3", "100000000000000000000",
    "0.0000000000000000001", "1,000.50", 5, {}, false]) {
    assert.throws(() => parseTrade({ ...draft, realisedPnlUsdt: input }), { field: "realisedPnlUsdt" });
  }
  const old = parseTrade({ ...draft, averageExit: "120", realisedLoss: "1.9" });
  const withPnl = parseTrade({ realisedPnlUsdt: "-2.15" }, old);
  assert.deepEqual(tradeMetrics(withPnl), tradeMetrics(old));
  assert.equal(parseTrade({ pair: "ETHUSDT" }, withPnl).realisedPnlUsdt, "-2.15");
  assert.equal(parseTrade({ realisedPnlUsdt: null }, withPnl).realisedPnlUsdt, null);
  assert.equal(parseTrade({ realisedPnlUsdt: "" }, withPnl).realisedPnlUsdt, null);
});

test("USDT stats only include closed trades with manual P&L (zero counts)", () => {
  const values = [
    { r: "2", realisedPnlUsdt: "6.5" }, { r: "-1", realisedPnlUsdt: "-2.15" },
    { r: "0", realisedPnlUsdt: "0" }, { r: "2", realisedPnlUsdt: null },
    { r: null, realisedPnlUsdt: "99" },
  ];
  assert.deepEqual(tradePnlStats(values), {
    recorded: 3, missing: 1, net: "4.35", profit: "6.5", loss: "-2.15", average: "1.45",
  });
  assert.deepEqual(tradePnlStats(values.slice(3)), {
    recorded: 0, missing: 1, net: null, profit: null, loss: null, average: null,
  });
  assert.equal(tradePnlStats([values[2]]).net, "0");
  assert.equal(tradePnlStats([{ r: "1", realisedPnlUsdt: "0.1" }, { r: "1", realisedPnlUsdt: "0.2" }]).net, "0.3");
  assert.equal(tradePnlStats([{ r: "1", realisedPnlUsdt: "0.000000000000000001" }]).net, "0.000000000000000001");
});

test("USDT curve starts at zero and orders by date/time/number, skipping missing and open", () => {
  const record = (tradeNumber, tradeDate, tradeTime, r, realisedPnlUsdt) =>
    ({ tradeNumber, tradeDate, tradeTime, r, realisedPnlUsdt });
  const trades = [
    record(5, "2026-12-03", "09:00", "2", "6.5"),
    record(3, "2026-12-02", "09:00", "0", "0"),
    record(2, "2026-12-02", "09:00", "-1", "-2.15"),
    record(1, "2026-12-01", "09:00", "2", null),
    record(4, "2026-12-03", "08:00", null, "99"),
  ];
  const curve = tradePnlCurve(trades);
  assert.equal(curve.low, "-2.15");
  assert.equal(curve.high, "4.35");
  assert.equal(curve.points, tradeCurve([{ r: "-2.15" }, { r: "0" }, { r: "6.5" }]).points);
  assert.equal(curve.points.split(" ").length, 4);
  assert.equal(tradePnlCurve(trades.slice(3)), null);
});

test("USDT display preserves precision, distinguishes NULL and zero, supports NL/EN and sign colours", () => {
  assert.equal(formatTradePnl("6.5", "nl"), "+6,50 USDT");
  assert.equal(formatTradePnl("-2.15", "en"), "-2.15 USDT");
  assert.equal(formatTradePnl("0", "nl"), "0,00 USDT");
  assert.equal(formatTradePnl(null, "nl"), "-");
  assert.equal(formatTradePnl("0.000000000000000001", "en"), "+0.000000000000000001 USDT");
  assert.equal(tradePnlColor("1"), "app-text-positive");
  assert.equal(tradePnlColor("-1"), "app-text-danger");
  assert.equal(tradePnlColor("0"), "");
  assert.equal(tradePnlColor(null), "");
});

test("average USDT P&L can display exactly two decimals without losing stored precision", () => {
  const stats = tradePnlStats([
    { r: "1", realisedPnlUsdt: "27.47" },
    ...Array.from({ length: 10 }, () => ({ r: "0", realisedPnlUsdt: "0" })),
  ]);
  assert.equal(stats.average, "2.497272727272727273");
  assert.equal(formatTradePnl(stats.average, "nl", 2), "+2,50 USDT");
  assert.equal(formatTradePnl(stats.average, "en", 2), "+2.50 USDT");
  assert.equal(formatTradePnl("-2.497272727272727273", "nl", 2), "-2,50 USDT");
  assert.equal(formatTradePnl("-2.497272727272727273", "en", 2), "-2.50 USDT");
  assert.equal(formatTradePnl("2", "nl", 2), "+2,00 USDT");
  assert.equal(formatTradePnl("0", "nl", 2), "0,00 USDT");
  assert.equal(formatTradePnl("0.004", "nl", 2), "0,00 USDT");
  assert.equal(formatTradePnl("-0.004", "en", 2), "0.00 USDT");
  assert.equal(formatTradePnl(null, "nl", 2), "-");
  assert.equal(tradePnlColor(stats.average, 2), "app-text-positive");
  assert.equal(tradePnlColor("-2.497", 2), "app-text-danger");
  assert.equal(tradePnlColor("0", 2), "");
  assert.equal(tradePnlColor("-0.004", 2), "");
  assert.equal(tradePnlColor("0.004", 2), "");
  assert.equal(tradePnlColor(null, 2), "");
  assert.equal(formatTradePnl(stats.average, "nl"), "+2,497272727272727273 USDT");
  assert.equal(formatTradePnl("0.000000000000000001", "en"), "+0.000000000000000001 USDT");
});
