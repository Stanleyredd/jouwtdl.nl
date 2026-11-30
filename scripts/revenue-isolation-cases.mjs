// Used by the real NextAuth/PostgreSQL multi-user integration test.
export async function checkRevenue({ requestA, requestB, anonymous, userIdB, ok }) {
  console.log("\n== Revenue: money, historical months, targets and tenant isolation ==");
  const period = "?year=2026&month=11";
  const previous = "?year=2026&month=10";
  const month = (request) => request("/api/revenue" + period);
  const write = (request, path, body, method = "POST") =>
    request(path, { method, body: JSON.stringify(body) });
  const add = (request, amount, date = "2026-11-16") =>
    write(request, "/api/revenue", { amount, description: "Test sale or return", entryDate: date, category: "shoes", userId: userIdB });
  const target = (request, amount) =>
    write(request, "/api/revenue/target", { year: 2026, month: 11, targetAmount: amount, userId: userIdB }, "PUT");

  ok((await month(anonymous)).status === 401, "Revenue list requires a session");
  ok((await add(anonymous, "50")).status === 401, "Revenue create requires a session");
  ok((await target(anonymous, "2000")).status === 401, "Target update requires a session");
  ok((await anonymous("/api/revenue/target" + period)).status === 401, "Target read requires a session");
  const blank = await month(requestA);
  ok(blank.status === 200 && blank.body.total === "0.00" && blank.body.entries.length === 0 &&
    blank.body.target === null && blank.body.percentage === null, "New user starts with no entries, no target and exact zero");
  ok((await target(requestA, "2000")).status === 200, "User A creates target");
  const bTarget = await target(requestB, "100");
  ok(bTarget.status === 200 && bTarget.body.target.targetAmount === "100.00", "User B creates independent target");
  const saved = [];
  for (const amount of ["50", "10.50", "0.01", "-50", "0,10", "0.20"]) {
    const result = await add(requestA, amount);
    ok(result.status === 201, `Persist exact amount ${amount}`);
    saved.push(result.body?.entry);
  }
  const saleB = await add(requestB, "90.00");
  ok(saleB.status === 201, "User B creates independent revenue");
  const historical = await add(requestA, "125.50", "2026-10-31");
  ok(historical.status === 201, "Historical revenue is saved separately");
  const totalA = await month(requestA);
  ok(totalA.body?.total === "10.81" && totalA.body.entries.length === 6 &&
    totalA.body.remaining === "1989.19", "SQL Decimal sum includes refunds and exact cents (10.81)");
  const totalB = await month(requestB);
  ok(totalB.body?.total === "90.00" && totalB.body.entries.length === 1, "User B sees only B's revenue");
  const oldMonth = await requestA("/api/revenue" + previous);
  ok(oldMonth.body?.total === "125.50" && oldMonth.body.target === null && oldMonth.body.entries.length === 1,
    "Historical month filter retains old entry and has a separate target");
  const future = await requestA("/api/revenue?year=2026&month=12");
  ok(future.body?.total === "0.00" && future.body.target === null, "New month starts at zero with no inherited target");

  if (!saved[0]?.id || !saleB.body?.entry?.id) return;
  for (const [actor, request, id] of [
    ["A", requestA, saleB.body.entry.id], ["B", requestB, saved[0].id],
  ]) {
    for (const init of [
      { method: "GET" },
      { method: "PATCH", body: JSON.stringify({ amount: "999.99" }) },
      { method: "DELETE" },
    ]) {
      ok((await request("/api/revenue/" + id, init)).status === 404, `User ${actor} cannot ${init.method} the other user's revenue`);
    }
  }
  for (const method of ["GET", "PATCH", "DELETE"]) {
    ok((await anonymous("/api/revenue/" + saved[0].id, {
      method, ...(method === "PATCH" ? { body: JSON.stringify({ amount: "1" }) } : {}),
    })).status === 401, `Anonymous revenue ${method} denied`);
  }
  for (const amount of ["1.001", "NaN", "invalid", "1000000000000", 50]) {
    ok((await add(requestA, amount)).status === 400, `Reject invalid amount ${amount}`);
  }
  for (const amount of ["0", "-50", "1.001"]) {
    ok((await target(requestA, amount)).status === 400, `Reject invalid target ${amount}`);
  }
  ok((await requestA("/api/revenue?year=2026&month=13")).status === 400, "Invalid month rejected");
  ok((await add(requestA, "1", "2026-02-29")).status === 400, "Invalid date rejected");
  ok((await add(requestA, "1", "2028-02-29")).status === 201, "Leap-year date accepted");
  ok((await requestA("/api/revenue" + period + "&userId=" + userIdB)).body.total === "10.81",
    "Query userId cannot select another user's revenue");

  const targetBefore = totalA.body.target;
  const changed = await target(requestA, "1000");
  ok(changed.body?.target?.id === targetBefore.id && changed.body.target.targetAmount === "1000.00",
    "Updating a target keeps the same unique target record");
  const afterTarget = await month(requestA);
  ok(afterTarget.body?.total === "10.81" && JSON.stringify(afterTarget.body.entries) === JSON.stringify(totalA.body.entries),
    "Changing target leaves all entries unchanged");
  const bTargetAfter = await requestB("/api/revenue/target" + period);
  ok(bTargetAfter.body?.target?.targetAmount === "100.00", "Target spoofing cannot overwrite B's target");
  const concurrent = await Promise.all([target(requestA, "1000"), target(requestA, "1000")]);
  ok(concurrent.every((result) => result.status === 200 && result.body.target.id === targetBefore.id),
    "Concurrent target writes do not create duplicates");

  const edit = await write(requestA, "/api/revenue/" + saved[1].id, {
    amount: "20,50", description: "Changed sale", category: "business", entryDate: "2026-11-17", userId: userIdB,
  }, "PATCH");
  ok(edit.status === 200 && edit.body?.entry?.amount === "20.50" && edit.body.entry.entryDate === "2026-11-17",
    "Editing preserves selected calendar date and exact amount");
  const read = await requestA("/api/revenue/" + saved[1].id);
  ok(read.body?.entry?.description === "Changed sale" && read.body.entry.category.defaultKey === "business",
    "Edited description and category persist when reloaded");
  ok((await month(requestA)).body.total === "20.81", "Editing updates the monthly aggregate");
  ok((await requestB("/api/revenue/" + saved[1].id)).status === 404, "Editing cannot transfer ownership");
  const deleted = await requestA("/api/revenue/" + saved[0].id, { method: "DELETE" });
  ok(deleted.status === 204 && (await requestA("/api/revenue/" + saved[0].id)).status === 404,
    "Manual deletion removes only the owned entry");
  const negativeMonth = await month(requestA);
  ok(negativeMonth.body?.total === "-29.19" && negativeMonth.body.remaining === "1029.19" &&
    negativeMonth.body.percentage === "-3", "Deleting a sale updates total, negative progress and remaining amount exactly");
  ok((await requestA("/api/revenue" + previous)).body.total === "125.50", "Old month survives all edits and deletes");
  await target(requestB, "10");
  const exceeded = await month(requestB);
  ok(exceeded.body?.percentage === "900" && exceeded.body.remaining === "0.00",
    "Above-target percentage exceeds 100 without negative remaining amount");
  const moved = await write(requestA, "/api/revenue/" + historical.body.entry.id, { entryDate: "2026-12-01" }, "PATCH");
  ok(moved.status === 200 && (await requestA("/api/revenue" + previous)).body.total === "0.00" &&
    (await requestA("/api/revenue?year=2026&month=12")).body.total === "125.50",
    "Editing date moves the amount between months without copying or losing it");
}
