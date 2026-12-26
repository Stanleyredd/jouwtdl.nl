export async function checkTrades({ requestA, requestB, anonymous, userIdB, ok }) {
  console.log("\n== Trading: private trades, formulas and numbering ==");
  const path = "/api/trades";
  const draft = {
    tradeDate: "2026-12-02", tradeTime: "14:32", pair: "btcusdt", entryOrderType: "limit",
    averageEntry: "100", stopLoss: "90", averageExit: "120", risk: "1.60",
    expectedLoss: "1.48", realisedLoss: null, size: "0.002",
    rules: { h1: true, meanReversion: true, correctEntry: true, correctStop: true, correctTarget: true },
  };
  const write = (request, url, method, data) => request(url, { method, body: JSON.stringify(data) });
  const create = (request, fields = {}) => write(request, path, "POST", { ...draft, ...fields });
  ok((await anonymous(path)).status === 401, "Anonymous trade list denied");
  ok((await create(anonymous)).status === 401, "Anonymous trade creation denied");
  const first = await create(requestA, { userId: userIdB, tradeNumber: 999, direction: "short", r: "-7" });
  const other = await create(requestB, { pair: "ETHUSDT", stopLoss: "110", averageExit: null });
  const a = first.body?.trade, b = other.body?.trade;
  ok(first.status === 201 && a?.tradeNumber === 1 && a.direction === "long" && a.r === "2" &&
    a.tradeTime === "14:32" && a.tradeDate === "2026-12-02" && a.pair === "BTCUSDT",
  "A creates trade at exact date/time; server ignores spoofed result and number");
  ok(other.status === 201 && b?.tradeNumber === 1 && b.direction === "short" && b.r === null,
    "B has independent numbering and can save an open trade");
  if (!a?.id || !b?.id) return;
  for (const [own, ownId, foreignId] of [[requestA, a.id, b.id], [requestB, b.id, a.id]]) {
    const list = await own(path + "?userId=" + userIdB);
    ok(list.body?.trades?.length === 1 && list.body.trades[0].id === ownId, "List only returns the signed-in user's trades");
    for (const method of ["GET", "PATCH", "DELETE"]) {
      const init = method === "PATCH" ? { method, body: JSON.stringify({ pair: "OTHER" }) } : { method };
      ok((await own(path + "/" + foreignId, init)).status === 404, `Cross-user trade ${method} denied`);
      ok((await anonymous(path + "/" + foreignId, init)).status === 401, `Anonymous trade ${method} denied`);
    }
  }
  const ownPath = path + "/" + a.id;
  ok((await requestA(ownPath)).body?.trade?.rulesFollowed === true, "A can read own checklist");
  ok((await write(requestA, ownPath, "PATCH", { stopLoss: "100.0" })).body?.error === "equalStop",
    "Partial update rejects an equal stop and entry");
  const edited = await write(requestA, ownPath, "PATCH", {
    stopLoss: "110", averageExit: "110", realisedLoss: "1.90", rules: { correctTarget: false }, userId: userIdB,
  });
  ok(edited.status === 200 && edited.body?.trade?.direction === "short" && edited.body.trade.r === "-1" &&
    edited.body.trade.deviation === "18.75" && edited.body.trade.rulesFollowed === false,
  "Edit recalculates direction, R, deviation and adherence");
  const bStats = (await requestB(path)).body?.stats;
  ok(bStats?.closed === 0 && bStats?.open === 1 && bStats.expectancy === null, "Open trade does not count in stats");
  const concurrent = await Promise.all([create(requestA), create(requestA), create(requestA)]);
  ok(concurrent.every((result) => result.status === 201) &&
    concurrent.map((result) => result.body.trade.tradeNumber).sort().join(",") === "2,3,4",
  "Concurrent writes allocate unique sequential numbers per user");
  ok((await requestA(ownPath, { method: "DELETE" })).status === 204 &&
    (await requestA(ownPath)).status === 404, "A can delete own trade and cannot reload it");
  ok((await create(requestA)).body?.trade?.tradeNumber === 5, "Deleting a trade does not reuse its number");
  ok((await requestA(path)).body?.stats?.cumulative === "8.0000", "Totals recalculate after deletion");

  const legacy = concurrent[0].body.trade;
  const legacyPath = path + "/" + legacy.id;
  ok(legacy.realisedPnlUsdt === null && (await requestA(legacyPath)).body?.trade?.realisedPnlUsdt === null,
    "Legacy-style creation omitting P&L preserves NULL");
  const profit = await write(requestA, legacyPath, "PATCH", { realisedPnlUsdt: "+6,50" });
  ok(profit.body?.trade?.realisedPnlUsdt === "6.5" && profit.body.trade.r === legacy.r &&
    profit.body.trade.realisedLoss === legacy.realisedLoss, "Manual P&L updates independently of R and realised loss");
  const negative = await create(requestA, { realisedPnlUsdt: "-2.15" });
  const zero = await create(requestA, { averageExit: "100", realisedPnlUsdt: "0" });
  const openPnl = await create(requestA, { averageExit: null, realisedPnlUsdt: "999" });
  ok(negative.body?.trade?.realisedPnlUsdt === "-2.15" && zero.body?.trade?.realisedPnlUsdt === "0" &&
    openPnl.body?.trade?.realisedPnlUsdt === "999", "Signed/zero/open P&L round trips");
  const pnl = (await requestA(path)).body?.pnlStats;
  ok(pnl?.net === "4.35" && pnl.profit === "6.5" && pnl.loss === "-2.15" &&
    pnl.average === "1.45" && pnl.recorded === 3 && pnl.missing === 3,
    "Financial stats exclude open and missing, but include explicit zero");
  const bPnl = await write(requestB, path + "/" + b.id, "PATCH", { averageExit: "90", realisedPnlUsdt: "0.000000000000000001" });
  ok(bPnl.body?.trade?.realisedPnlUsdt === "0.000000000000000001" &&
    (await requestB(path)).body?.pnlStats?.net === "0.000000000000000001", "B's high-precision P&L stays exact");
  ok((await requestA(path)).body?.pnlStats?.net === "4.35", "B's P&L cannot influence A's financial totals");
  ok((await write(requestB, legacyPath, "PATCH", { realisedPnlUsdt: "100" })).status === 404 &&
    (await requestB(legacyPath)).status === 404 &&
    (await anonymous(legacyPath)).status === 401 &&
    (await write(anonymous, legacyPath, "PATCH", { realisedPnlUsdt: "100" })).status === 401 &&
    (await requestA(legacyPath)).body?.trade?.realisedPnlUsdt === "6.5", "Cross-user and anonymous P&L reads/writes denied");
  ok((await write(requestA, legacyPath, "PATCH", { realisedPnlUsdt: "NaN" })).status === 400 &&
    (await requestA(legacyPath)).body?.trade?.realisedPnlUsdt === "6.5", "Invalid P&L cannot overwrite stored value");
  ok((await write(requestA, legacyPath, "PATCH", { pair: "SOLUSDT" })).body?.trade?.realisedPnlUsdt === "6.5",
    "Unrelated partial updates preserve P&L");
  ok((await write(requestA, legacyPath, "PATCH", { realisedPnlUsdt: null })).body?.trade?.realisedPnlUsdt === null &&
    (await requestA(path)).body?.pnlStats?.net === "-2.15", "Clear P&L returns to NULL and updates totals");
  ok((await requestA(path + "/" + negative.body.trade.id, { method: "DELETE" })).status === 204 &&
    (await requestA(path)).body?.pnlStats?.net === "0", "Deleting a trade removes its financial result");

}
