import { Decimal } from "@prisma/client/runtime/index-browser";

// Each stored operand has at most 38 digits. Keep ample guard digits for
// division, including trades with a one-tick stop distance.
const D = Decimal.clone({ precision: 90 });
export const tradeRuleKeys = ["h1", "meanReversion", "correctEntry", "correctStop", "correctTarget"] as const;
export const tradeOrderTypes = ["market", "limit"] as const;
export type TradeRule = typeof tradeRuleKeys[number];
export type TradeOrderType = typeof tradeOrderTypes[number];
export type TradeRules = Record<TradeRule, boolean>;

const requiredDecimals = ["averageEntry", "stopLoss", "risk", "expectedLoss", "size"] as const;
const optionalDecimals = ["averageExit", "realisedLoss", "realisedPnlUsdt"] as const;
export const tradeDecimalKeys = [...requiredDecimals, ...optionalDecimals] as const;

export type TradeInput = Record<typeof requiredDecimals[number], string> &
  Record<typeof optionalDecimals[number], string | null> & {
    tradeDate: string;
    tradeTime: string;
    pair: string;
    entryOrderType: TradeOrderType;
    rules: TradeRules;
  };

export class TradeValidationError extends Error {
  readonly field: string;
  readonly code: string;

  constructor(field: string, code = "invalid") {
    super(code);
    this.field = field;
    this.code = code;
  }
}

export function newTradeInput(now = new Date()): TradeInput {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Amsterdam", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(now).map(({ type, value }) => [type, value]));
  return {
    tradeDate: `${parts.year}-${parts.month}-${parts.day}`, tradeTime: `${parts.hour}:${parts.minute}`,
    pair: "", entryOrderType: "limit", averageEntry: "", stopLoss: "", averageExit: null,
    risk: "", expectedLoss: "", realisedLoss: null, realisedPnlUsdt: null, size: "",
    rules: { h1: false, meanReversion: false, correctEntry: false, correctStop: false, correctTarget: false },
  };
}

export function tradeDecimal(value: unknown, field: string, zeroAllowed = false) {
  if (typeof value !== "string" || !/^\d{1,20}(?:[.,]\d{1,18})?$/.test(value.trim())) {
    throw new TradeValidationError(field);
  }
  const decimal = new D(value.trim().replace(",", "."));
  if (!zeroAllowed && decimal.isZero()) throw new TradeValidationError(field);
  return decimal;
}

// Only manual P&L accepts signed values; all existing risk/price validation stays unchanged.
export function parseRealisedPnlUsdt(value: unknown): string | null {
  if (value == null || (typeof value === "string" && value.trim() === "")) return null;
  if (typeof value !== "string" || !/^[+-]?\d{1,20}(?:[.,]\d{1,18})?$/.test(value.trim())) {
    throw new TradeValidationError("realisedPnlUsdt");
  }
  const decimal = new D(value.trim().replace(",", "."));
  return decimal.isZero() ? "0" : decimal.toFixed();
}

function tradeDate(value: unknown): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
      value < "1900-01-01" || value > "9998-12-31") throw new TradeValidationError("tradeDate");
  const parsed = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new TradeValidationError("tradeDate");
  }
  return value;
}

export function parseTrade(raw: Record<string, unknown>, previous?: TradeInput): TradeInput {
  const value = { ...previous, ...raw };
  const date = tradeDate(value.tradeDate);
  if (typeof value.tradeTime !== "string" || value.tradeTime.length !== 5 || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value.tradeTime)) {
    throw new TradeValidationError("tradeTime");
  }
  const pair = typeof value.pair === "string" ? value.pair.trim().toUpperCase() : "";
  if (!/^[A-Z0-9][A-Z0-9./:_-]{0,31}$/.test(pair)) throw new TradeValidationError("pair");
  if (value.entryOrderType !== "market" && value.entryOrderType !== "limit") throw new TradeValidationError("entryOrderType");
  const decimals = Object.fromEntries(requiredDecimals.map((field) => [
    field, tradeDecimal(value[field], field, field === "expectedLoss").toFixed(),
  ])) as Record<typeof requiredDecimals[number], string>;
  if (decimals.averageEntry === decimals.stopLoss) throw new TradeValidationError("stopLoss", "equalStop");
  const optional = (field: typeof optionalDecimals[number]) =>
    value[field] == null || value[field] === "" ? null : tradeDecimal(value[field], field, field === "realisedLoss").toFixed();
  const ruleInput = value.rules === undefined ? {} : value.rules;
  if (!ruleInput || typeof ruleInput !== "object" || Array.isArray(ruleInput)) throw new TradeValidationError("rules");
  const supplied = ruleInput as Record<string, unknown>;
  const rules = Object.fromEntries(tradeRuleKeys.map((key) => {
    const checked = Object.hasOwn(supplied, key) ? supplied[key] : previous?.rules[key] ?? false;
    if (typeof checked !== "boolean") throw new TradeValidationError("rules");
    return [key, checked];
  })) as TradeRules;
  return {
    ...decimals, tradeDate: date, tradeTime: value.tradeTime, pair, entryOrderType: value.entryOrderType, rules,
    averageExit: optional("averageExit"), realisedLoss: optional("realisedLoss"),
    realisedPnlUsdt: parseRealisedPnlUsdt(value.realisedPnlUsdt),
  };
}

export function tradePriceMetrics(entryValue: string, stopValue: string, exitValue: string | null) {
  const entry = tradeDecimal(entryValue, "averageEntry");
  const distance = entry.minus(tradeDecimal(stopValue, "stopLoss"));
  if (distance.isZero()) throw new TradeValidationError("stopLoss", "equalStop");
  const r = exitValue ? tradeDecimal(exitValue, "averageExit").minus(entry).div(distance) : null;
  const direction = distance.isPositive() ? "long" as const : "short" as const;
  const result = r === null ? "open" as const : r.isZero() ? "even" as const : r.isPositive() ? "win" as const : "loss" as const;
  return { direction, result, r: r?.toFixed() ?? null };
}

export function tradeDeviation(riskValue: string, lossValue: string | null) {
  const risk = tradeDecimal(riskValue, "risk");
  return lossValue === null || lossValue === "" ? null :
    tradeDecimal(lossValue, "realisedLoss", true).minus(risk).abs().div(risk).times(100).toFixed();
}

export function tradeMetrics(trade: TradeInput) {
  return {
    ...tradePriceMetrics(trade.averageEntry, trade.stopLoss, trade.averageExit),
    deviation: tradeDeviation(trade.risk, trade.realisedLoss),
    rulesFollowed: tradeRuleKeys.every((key) => trade.rules[key]),
  };
}

export type TradeRecord = TradeInput & ReturnType<typeof tradeMetrics> & { id: string; tradeNumber: number };

export function trackRecordStats(trades: Pick<TradeRecord, "r" | "result" | "rulesFollowed">[]) {
  let closed = 0, wins = 0, losses = 0, even = 0, followed = 0;
  let winningR = new D(0), losingR = new D(0);
  for (const trade of trades) {
    if (trade.r === null) continue;
    closed++;
    if (trade.rulesFollowed) followed++;
    if (trade.result === "win") { wins++; winningR = winningR.plus(trade.r); }
    else if (trade.result === "loss") { losses++; losingR = losingR.plus(new D(trade.r).abs()); }
    else even++;
  }
  const cumulative = winningR.minus(losingR);
  return {
    closed, wins, losses, even, open: trades.length - closed,
    winRate: closed ? new D(wins).times(100).div(closed).toFixed(2) : null,
    lossRate: closed ? new D(losses).times(100).div(closed).toFixed(2) : null,
    averageWin: wins ? winningR.div(wins).toFixed(4) : null,
    averageLoss: losses ? losingR.div(losses).toFixed(4) : null,
    // Algebraically identical to win rate * average win - loss rate * average loss.
    expectancy: closed ? cumulative.div(closed).toFixed(4) : null,
    cumulative: cumulative.toFixed(4),
    adherence: closed ? new D(followed).times(100).div(closed).toFixed(2) : null,
    challenge: Math.min(closed, 100),
  };
}

type PnlTrade = Pick<TradeRecord, "r" | "realisedPnlUsdt">;

function hasRecordedPnl(trade: PnlTrade): trade is PnlTrade & { realisedPnlUsdt: string } {
  return trade.r !== null && trade.realisedPnlUsdt !== null;
}

export function tradePnlStats(trades: PnlTrade[]) {
  let profit = new D(0), loss = new D(0), recorded = 0, closed = 0;
  for (const trade of trades) {
    if (trade.r !== null) closed++;
    if (!hasRecordedPnl(trade)) continue;
    recorded++;
    const amount = new D(trade.realisedPnlUsdt);
    if (amount.gt(0)) profit = profit.plus(amount);
    else if (amount.lt(0)) loss = loss.plus(amount);
  }
  const net = profit.plus(loss);
  return {
    recorded, missing: closed - recorded,
    net: recorded ? net.toFixed() : null,
    profit: recorded ? profit.toFixed() : null,
    loss: recorded ? loss.toFixed() : null,
    average: recorded ? net.div(recorded).toDecimalPlaces(18).toFixed() : null,
  };
}

export function tradePnlCurve(trades: Pick<TradeRecord, "r" | "realisedPnlUsdt" | "tradeDate" | "tradeTime" | "tradeNumber">[]) {
  const ordered = [...trades].sort((a, b) => a.tradeDate.localeCompare(b.tradeDate) ||
    a.tradeTime.localeCompare(b.tradeTime) || a.tradeNumber - b.tradeNumber);
  return cumulativeCurve(ordered.flatMap(trade => hasRecordedPnl(trade) ? [trade.realisedPnlUsdt] : []));
}

export function tradeCurve(trades: Pick<TradeRecord, "r">[]) {
  return cumulativeCurve(trades.flatMap(trade => trade.r === null ? [] : [trade.r]));
}

function cumulativeCurve(amounts: string[]) {
  const totals = [new D(0)];
  for (const amount of amounts) totals.push(totals[totals.length - 1].plus(amount));
  if (totals.length < 2) return null;
  let low = new D(0), high = new D(0);
  for (const total of totals) {
    if (total.lt(low)) low = total;
    if (total.gt(high)) high = total;
  }
  const range = high.minus(low);
  const y = (value: Decimal) => range.isZero() ? "60" : high.minus(value).div(range).times(104).plus(8).toFixed(2);
  return {
    zero: y(new D(0)), low: low.toFixed(), high: high.toFixed(),
    points: totals.map((value, i) => `${8 + i / (totals.length - 1) * 584},${y(value)}`).join(" "),
  };
}

export function formatTradeDecimal(value: string | null, language: string, places?: number, signed = false) {
  if (value === null) return "-";
  const decimal = new D(value);
  const rounded = places === undefined ? decimal : decimal.toDecimalPlaces(places);
  const text = (rounded.isZero() ? "0" : rounded.toFixed()).replace(".", language === "nl" ? "," : ".");
  return signed && rounded.gt(0) ? `+${text}` : text;
}


// Keep the stored precision visible by default; summaries may request fixed places.
function tradePnlDisplayAmount(value: string, places?: number) {
  const amount = new D(value);
  return places === undefined ? amount : amount.toDecimalPlaces(places);
}

export function formatTradePnl(value: string | null, language: string, places?: number) {
  if (value === null) return "-";
  const amount = tradePnlDisplayAmount(value, places);
  const decimal = amount.isZero() ? new D(0) : amount;
  const formatted = decimal.toFixed(places ?? Math.max(2, decimal.decimalPlaces()));
  return `${decimal.gt(0) ? "+" : ""}${formatted.replace(".", language === "nl" ? "," : ".")} USDT`;
}

export function tradePnlColor(value: string | null, places?: number) {
  if (value === null) return "";
  const amount = tradePnlDisplayAmount(value, places);
  return amount.gt(0) ? "app-text-positive" : amount.lt(0) ? "app-text-danger" : "";
}
