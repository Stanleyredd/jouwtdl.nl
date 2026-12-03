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
  ok(aCategories.body?.categories?.length === 7 && aChannels.body?.channels?.length === 8,
    "Each user receives seven private default categories and eight private default channels");
  ok(["shoes", "clothing", "electronics", "accessories", "business", "trading", "other"]
    .every((key) => find(aCategories, "categories", key)), "Required category defaults exist");
  ok(["vinted", "ebay", "facebook", "snapchat", "word_of_mouth", "marktplaats", "instagram", "other"]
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
  const facebook = await create(requestA, "channels", "   FACEBOOK  ");
  ok(facebook.body?.option?.id === find(aChannels, "channels", "facebook").id &&
    (await list(requestA, "channels")).body.channels.filter(({ name }) => name.toLowerCase() === "facebook").length === 1,
  "Default Facebook is reused after normalization; repeated loads never duplicate it");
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

  const otherA = find(aChannels, "channels", "other").id;
  const otherB = find(bChannels, "channels", "other").id;
  const saveOther = (extra) => requestA("/api/revenue", {
    method: "POST", body: JSON.stringify({
      amount: "12.34", description: "Test Other", entryDate: "2041-01-05",
      channelId: otherA, userId: userIdB, ...extra,
    }),
  });
  const blank = await saveOther({ otherChannelName: "  " });
  ok(blank.status === 201 && blank.body.entry.channelId === otherA, "Blank name keeps Other");
  const custom = await saveOther({ otherChannelName: "  Live   Marketplace " });
  ok(custom.status === 201 && custom.body?.entry?.channel?.name === "Live Marketplace" &&
    custom.body.entry.channelId !== otherA, "Other with a name creates and immediately links a normal channel");
  const repeated = await saveOther({ otherChannelName: " LIVE MARKETPLACE " });
  ok(repeated.status === 201 && repeated.body?.entry?.channelId === custom.body?.entry?.channelId,
    "Other reuses a normalized name instead of duplicating it");
  ok((await saveOther({ otherChannelName: "x".repeat(81) })).status === 400 &&
    (await saveOther({ otherChannelName: "Hidden text", channelId: aChannelId })).status === 400 &&
    (await saveOther({ otherChannelName: "Foreign Other", channelId: otherB })).status === 404,
  "Invalid names, hidden text and a foreign Other channel are rejected");
  const editedOther = await patch(requestA, blank.body.entry.id, { channelId: otherA, otherChannelName: "TikTok" });
  ok(editedOther.status === 200 && editedOther.body?.entry?.channel?.name === "TikTok" &&
    (await requestA("/api/revenue/" + blank.body.entry.id)).body.entry.channelId === editedOther.body.entry.channelId,
  "Editing Other creates a reusable channel and links it persistently");
  const channelsA = (await list(requestA, "channels")).body.channels;
  const channelsB = (await list(requestB, "channels")).body.channels;
  ok(channelsA.filter(({ name }) => name === "Live Marketplace").length === 1 &&
    channelsA.some(({ name }) => name === "TikTok") &&
    !channelsA.some(({ name }) => ["Hidden text", "Foreign Other"].includes(name)) &&
    !channelsB.some(({ name }) => ["Live Marketplace", "TikTok"].includes(name)),
  "Created channels stay private and rejected inputs leave no channels behind");
  ok((await requestA("/api/revenue?year=2041&month=1")).body.total === "37.02" &&
    (await requestA("/api/revenue/year-target?year=2041")).body.total === "37.02",
  "Auto-creating or reusing channels does not alter exact monthly and yearly sums");
}
