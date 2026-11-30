export async function checkRevenueOptions({ requestA, requestB, anonymous, userIdB, ok }) {
  console.log("\n== Revenue options: defaults, custom names, associations and ownership ==");
  const list = (request, kind) => request("/api/revenue/" + kind);
  const create = (request, kind, name, extra = {}) => request("/api/revenue/" + kind, {
    method: "POST", body: JSON.stringify({ name, ...extra }),
  });
  const aCategories = await list(requestA, "categories");
  const aChannels = await list(requestA, "channels");
  const bCategories = await list(requestB, "categories");
  const bChannels = await list(requestB, "channels");
  const find = (result, kind, key) => result.body[kind].find((option) => option.defaultKey === key);
  ok(aCategories.body?.categories?.length === 7 && aChannels.body?.channels?.length === 7,
    "Each user receives seven private default categories and channels");
  ok(["shoes", "clothing", "electronics", "accessories", "business", "trading", "other"]
    .every((key) => find(aCategories, "categories", key)), "Required category defaults exist");
  ok(["vinted", "ebay", "snapchat", "word_of_mouth", "marktplaats", "instagram", "other"]
    .every((key) => find(aChannels, "channels", key)), "Required channel defaults exist");
  ok(aCategories.body.categories.every((option) => !bCategories.body.categories.some((other) => other.id === option.id)) &&
    aChannels.body.channels.every((option) => !bChannels.body.channels.some((other) => other.id === option.id)),
  "Defaults are separate records per user, not shared globally");
  for (const kind of ["categories", "channels"]) {
    ok((await list(anonymous, kind)).status === 401 && (await create(anonymous, kind, "Private")).status === 401,
      `Anonymous list/create ${kind} denied`);
    for (const name of [" ", "x".repeat(81), 123]) {
      ok((await create(requestA, kind, name)).status === 400, `Invalid ${kind} name rejected`);
    }
  }
  const kleding = await create(requestA, "categories", "  KLEDING ");
  const vinted = await create(requestA, "channels", "vinted");
  ok(kleding.body?.option?.id === find(aCategories, "categories", "clothing").id &&
    vinted.body?.option?.id === find(aChannels, "channels", "vinted").id,
  "Adding Kleding/Vinted returns the existing normalized option without duplication");
  const parfum = await create(requestA, "categories", "Parfum", { userId: userIdB });
  const market = await create(requestA, "channels", "Facebook   Marketplace", { userId: userIdB });
  ok(parfum.status === 201 && market.status === 201 && market.body.option.name === "Facebook Marketplace",
    "User can add custom categories and channels; body userId is ignored");
  const duplicates = await Promise.all([
    create(requestA, "channels", " FACEBOOK MARKETPLACE "),
    create(requestA, "channels", "facebook marketplace"),
  ]);
  ok(duplicates.every((result) => result.body?.option?.id === market.body.option.id),
    "Concurrent normalized duplicate names keep the same record");
  ok(!(await list(requestB, "categories")).body.categories.some((option) => option.id === parfum.body.option.id) &&
    !(await list(requestB, "channels")).body.channels.some((option) => option.id === market.body.option.id),
  "B cannot list A's custom options");
  const sameNameB = await create(requestB, "categories", "Parfum");
  ok(sameNameB.body?.option?.id !== parfum.body.option.id, "Different users can use the same name with separate IDs");

  const aCategoryId = kleding.body.option.id;
  const aChannelId = vinted.body.option.id;
  const bCategoryId = find(bCategories, "categories", "clothing").id;
  const bChannelId = find(bChannels, "channels", "vinted").id;
  const add = (request, categoryId, channelId, amount = "75") => request("/api/revenue", {
    method: "POST", body: JSON.stringify({
      amount, description: "Nike hoodie\nmaat M", entryDate: "2040-11-29", categoryId, channelId,
    }),
  });
  const sale = await add(requestA, aCategoryId, aChannelId);
  const refund = await add(requestA, aCategoryId, aChannelId, "-50");
  const bSale = await add(requestB, bCategoryId, bChannelId, "10");
  ok(sale.status === 201 && sale.body.entry.categoryId === aCategoryId &&
    sale.body.entry.channelId === aChannelId, "Save a sale with owned category and channel");
  ok(refund.status === 201 && refund.body.entry.amount === "-50.00" &&
    refund.body.entry.categoryId === aCategoryId && refund.body.entry.channelId === aChannelId,
  "Refund keeps both associations and its negative amount");
  for (const [actor, request, ownCategory, ownChannel, foreignCategory, foreignChannel] of [
    ["A", requestA, aCategoryId, aChannelId, bCategoryId, bChannelId],
    ["B", requestB, bCategoryId, bChannelId, aCategoryId, aChannelId],
  ]) {
    ok((await add(request, foreignCategory, ownChannel)).status === 404, `${actor} cannot use the other user's category`);
    ok((await add(request, ownCategory, foreignChannel)).status === 404, `${actor} cannot use the other user's channel`);
  }
  if (!sale.body?.entry?.id || !bSale.body?.entry?.id) return;
  const path = "/api/revenue/" + sale.body.entry.id;
  const patch = (request, id, fields) => request("/api/revenue/" + id, { method: "PATCH", body: JSON.stringify(fields) });
  ok((await patch(requestA, sale.body.entry.id, { categoryId: bCategoryId })).status === 404 &&
    (await patch(requestA, sale.body.entry.id, { channelId: bChannelId })).status === 404,
  "A cannot attach B's options through PATCH");
  ok((await patch(requestB, bSale.body.entry.id, { categoryId: aCategoryId })).status === 404 &&
    (await patch(requestB, bSale.body.entry.id, { channelId: aChannelId })).status === 404,
  "B cannot attach A's options through PATCH");
  const monthBefore = await requestA("/api/revenue?year=2040&month=11");
  const yearBefore = await requestA("/api/revenue/year-target?year=2040");
  await patch(requestA, sale.body.entry.id, { categoryId: parfum.body.option.id, channelId: market.body.option.id });
  const reloaded = await requestA(path);
  ok(reloaded.body?.entry?.category.name === "Parfum" && reloaded.body.entry.channel.name === "Facebook Marketplace" &&
    reloaded.body.entry.description === "Nike hoodie\nmaat M", "Changed options and multiline description survive API reload");
  const monthAfter = await requestA("/api/revenue?year=2040&month=11");
  const yearAfter = await requestA("/api/revenue/year-target?year=2040");
  ok(monthBefore.body.total === "25.00" && monthAfter.body.total === monthBefore.body.total &&
    yearAfter.body.total === yearBefore.body.total, "Changing associations leaves exact monthly/yearly totals unchanged");
  ok((await requestB(path)).status === 404, "Options cannot be used to read another user's entry");
}
