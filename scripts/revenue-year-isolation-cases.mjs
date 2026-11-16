export async function checkRevenueYear({ requestA, requestB, anonymous, userIdB, ok }) {
  console.log("\n== Yearly revenue: targets, calendar boundaries and isolation ==");
  const year = 2030;
  const read = (request, value = year, query = "") => request(`/api/revenue/year-target?year=${value}${query}`);
  const target = (request, amount, value = year, extra = {}) => request("/api/revenue/year-target", {
    method: "PUT", body: JSON.stringify({ year: value, targetAmount: amount, ...extra }),
  });
  const add = (request, amount, date) => request("/api/revenue", {
    method: "POST", body: JSON.stringify({ amount, description: "Yearly test", entryDate: date }),
  });
  const initial = await read(requestA);
  ok(initial.status === 200 && initial.body.target === null && initial.body.total === "0.00" &&
    initial.body.percentage === null && initial.body.remaining === null, "New year has no target and exact zero");
  ok((await read(anonymous)).status === 401, "Yearly target read requires a session");
  ok((await target(anonymous, "25000")).status === 401, "Yearly target write requires a session");

  const createdA = await target(requestA, "25000", year, { userId: userIdB });
  const createdB = await target(requestB, "1000");
  ok(createdA.status === 200 && createdA.body?.target?.targetAmount === "25000.00", "A creates a yearly target");
  ok(createdB.status === 200 && createdB.body?.target?.targetAmount === "1000.00" &&
    createdB.body.target.id !== createdA.body.target.id, "B creates an independent target for the same year");
  const jan = await add(requestA, "10000", "2030-01-01");
  await add(requestA, "50.01", "2030-12-31");
  await add(requestA, "-500", "2030-07-10");
  await add(requestA, "0.10", "2030-03-15");
  await add(requestA, "0.20", "2030-03-16");
  await add(requestA, "0.01", "2030-03-17");
  await add(requestA, "999", "2029-12-31");
  await add(requestA, "888", "2031-01-01");
  await add(requestB, "10.01", "2030-02-01");
  const annualA = await read(requestA);
  ok(annualA.body?.total === "9550.32" && annualA.body.remaining === "15449.68" &&
    annualA.body.percentage === "38.2", "Exact sum across months includes refunds and fractional cents without floats");
  ok((await read(requestB)).body.total === "10.01", "B's annual sum excludes all of A's entries");
  ok((await read(requestA, year, "&userId=" + userIdB)).body.total === "9550.32", "Query userId cannot change yearly ownership");
  ok((await read(requestA, 2029)).body.total === "999.00" && (await read(requestA, 2031)).body.total === "888.00",
    "Calendar-year filter includes Jan 1 and Dec 31 but excludes neighboring years");

  const monthPath = "/api/revenue?year=2030&month=1";
  const monthlyBefore = await requestA(monthPath);
  const changed = await target(requestA, "20000", year, { user_id: userIdB });
  ok(changed.status === 200 && changed.body.target.id === createdA.body.target.id &&
    changed.body.target.targetAmount === "20000.00", "A can update the same unique target");
  const monthlyAfter = await requestA(monthPath);
  ok(JSON.stringify(monthlyBefore.body) === JSON.stringify(monthlyAfter.body),
    "Changing yearly target leaves monthly target and entries untouched");
  ok((await read(requestB)).body.target.targetAmount === "1000.00", "A cannot overwrite B's yearly target via body userId");
  const userIdA = (await requestA("/api/auth/session")).body?.user?.id;
  const bSpoof = await target(requestB, "500", year, { userId: userIdA, id: createdA.body.target.id });
  ok(bSpoof.status === 200 && bSpoof.body.target.id === createdB.body.target.id &&
    (await read(requestA)).body.target.targetAmount === "20000.00", "B cannot overwrite A's target via supplied record ID");
  const concurrent = await Promise.all([target(requestA, "20000"), target(requestA, "20000")]);
  ok(concurrent.every((result) => result.status === 200 && result.body.target.id === createdA.body.target.id),
    "Concurrent yearly target writes retain one record per user/year");

  await target(requestA, "100");
  const exceeded = await read(requestA);
  ok(exceeded.body?.percentage === "9550.3" && exceeded.body.remaining === "0.00", "Yearly percentage can exceed 100%");
  await add(requestA, "18450", "2032-06-30");
  await target(requestA, "25000", 2032);
  const example = await read(requestA, 2032);
  ok(example.body?.percentage === "73.8" && example.body.remaining === "6550.00", "Example 18450 / 25000 yields 73.8%");

  for (const invalid of ["0", "-50", "1.001", "NaN", "1000000000000", 50]) {
    ok((await target(requestA, invalid)).status === 400, `Reject invalid yearly target ${invalid}`);
  }
  for (const invalid of ["", "1899", "9999", "NaN", "2030.5"]) {
    ok((await read(requestA, invalid)).status === 400, `Reject invalid year '${invalid}'`);
  }
  if (jan.body?.entry?.id) {
    const changedDate = await requestA("/api/revenue/" + jan.body.entry.id, {
      method: "PATCH", body: JSON.stringify({ entryDate: "2031-01-01" }),
    });
    ok(changedDate.status === 200 && (await read(requestA)).body.total === "-449.68" &&
      (await read(requestA, 2031)).body.total === "10888.00", "Moving an entry across years updates both annual sums");
    await requestA("/api/revenue/" + jan.body.entry.id, { method: "DELETE" });
    ok((await read(requestA, 2031)).body.total === "888.00", "Deleting an entry updates annual revenue");
  }
  const withoutTarget = await read(requestA, 2031);
  ok(withoutTarget.body.target === null && withoutTarget.body.percentage === null &&
    withoutTarget.body.total === "888.00", "Revenue remains visible even without a yearly target");
}
