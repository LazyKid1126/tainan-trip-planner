import { categoryMeta } from "../data/demoTrip.js";

const districtCentroids = {
  中西區: [22.9948, 120.1965], 安平區: [23.0003, 120.1668], 北區: [23.0119, 120.2067],
  東區: [22.9888, 120.2245], 南區: [22.9619, 120.1884], 安南區: [23.0472, 120.1848],
  仁德區: [22.9487, 120.2516], 學甲區: [23.2327, 120.1814],
};
const slotOrder = { breakfast: 1, morning: 2, lunch: 3, afternoon: 4, dinner: 5, nightlife: 6, stay: 7 };

export const preferenceKey = (category, stance) => `preference:${category}:${stance}`;
export const preferenceCount = (votes, category, stance) => votes[preferenceKey(category, stance)]?.length ?? 0;

export function rankProposals(proposals, votes, category) {
  return proposals.filter((proposal) => proposal.category === category)
    .map((proposal) => ({ ...proposal, voteCount: votes[proposal.id]?.length ?? 0 }))
    .sort((a, b) => b.voteCount - a.voteCount || a.title.localeCompare(b.title, "zh-Hant"));
}

export function shouldSkipCategory(proposals, votes, category) {
  const topCount = rankProposals(proposals, votes, category)[0]?.voteCount ?? 0;
  const optOutCount = preferenceCount(votes, category, "opt_out");
  return optOutCount > 0 && optOutCount >= topCount;
}

function districtFor(proposal) {
  if (!proposal) return null;
  return Object.keys(districtCentroids).find((district) => proposal.location?.includes(district)) ?? null;
}

function haversineKm([lat1, lon1], [lat2, lon2]) {
  const radius = 6371;
  const toRadians = (degrees) => degrees * Math.PI / 180;
  const deltaLat = toRadians(lat2 - lat1);
  const deltaLon = toRadians(lon2 - lon1);
  const a = Math.sin(deltaLat / 2) ** 2 + Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(deltaLon / 2) ** 2;
  return radius * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function estimateTransfer(fromProposal, toProposal) {
  const fromDistrict = districtFor(fromProposal);
  const toDistrict = districtFor(toProposal);
  if (!fromDistrict || !toDistrict) return { minutes: 15, distanceKm: null, label: "約 15 分" };
  if (fromDistrict === toDistrict) return { minutes: 8, distanceKm: 1.5, label: "同區約 8 分" };
  const distanceKm = Math.round(haversineKm(districtCentroids[fromDistrict], districtCentroids[toDistrict]) * 1.28 * 10) / 10;
  const minutes = Math.max(12, Math.round(8 + distanceKm / 22 * 60));
  return { minutes, distanceKm, label: `約 ${minutes} 分 · ${distanceKm} km` };
}

function winningPackage(itinerary, proposals, votes) {
  if (shouldSkipCategory(proposals, votes, "pass")) return null;
  const ranked = rankProposals(proposals, votes, "pass").filter((proposal) => proposal.voteCount > 0 && proposal.linkedProposalIds?.length);
  return ranked.find((proposal) => {
    if (proposal.linkMode !== "requires_any") return true;
    return itinerary.some((item) => proposal.linkedProposalIds.includes(item.proposal?.id));
  }) ?? null;
}

function applyWinningPackage(items, proposals, votes) {
  const packageProposal = winningPackage(items, proposals, votes);
  if (!packageProposal) return items;
  const linked = packageProposal.linkedProposalIds.map((id) => proposals.find((proposal) => proposal.id === id)).filter(Boolean);
  if (!linked.length) return items;

  if (packageProposal.linkMode === "requires_any") {
    return items.map((item) => packageProposal.linkedProposalIds.includes(item.proposal?.id)
      ? { ...item, bundle: packageProposal }
      : item);
  }

  const activity = linked[0];
  const targetCategory = packageProposal.linkedSlot || activity.category;
  const replacement = {
    day: 1,
    category: targetCategory,
    proposal: activity,
    rank: rankProposals(proposals, votes, activity.category).findIndex((item) => item.id === activity.id) + 1 || 1,
    time: categoryMeta[targetCategory].slot,
    bundle: packageProposal,
    forcedByBundle: true,
  };
  let next = [...items];
  if (packageProposal.replacesCategories?.length) {
    next = next.filter((item) => item.day !== 1 || !packageProposal.replacesCategories.includes(item.category));
    next.push(replacement);
  } else {
    const targetIndex = next.findIndex((item) => item.day === 1 && item.category === targetCategory);
    if (targetIndex >= 0) next[targetIndex] = replacement;
    else next.push(replacement);
  }
  return next.sort((a, b) => a.day - b.day || (slotOrder[a.category] ?? 99) - (slotOrder[b.category] ?? 99));
}

function addTransferDetails(items) {
  let previous = null;
  let previousDay = null;
  return items.map((item) => {
    const transfer = previousDay === item.day && previous && item.proposal ? estimateTransfer(previous, item.proposal) : null;
    if (item.proposal) previous = item.proposal;
    previousDay = item.day;
    return {
      ...item,
      transfer,
      reason: item.forcedByBundle ? "套票綁定行程" : item.coversMeal ? "夜市取代晚餐與夜間行程" : item.rank === 1 ? "最高票" : `第 ${item.rank} 名中較順路`,
    };
  });
}

function basicItinerary(mode, proposals, votes) {
  const pick = (category, rank = 0) => shouldSkipCategory(proposals, votes, category) ? null : rankProposals(proposals, votes, category)[rank] ?? null;
  let dayOne = ["morning", "lunch", "afternoon", "dinner", "nightlife"].map((category) => ({
    day: 1, category, proposal: pick(category), rank: 1, time: categoryMeta[category].slot,
  }));
  const nightChoice = dayOne.find((item) => item.category === "nightlife")?.proposal;
  if (nightChoice?.replacesMeal) {
    dayOne = dayOne.filter((item) => item.category !== "dinner").map((item) => item.category === "nightlife" ? { ...item, time: categoryMeta.dinner.slot, coversMeal: true } : item);
  }
  if (mode === "overnight") {
    dayOne.push({ day: 1, category: "stay", proposal: pick("stay"), rank: 1, time: categoryMeta.stay.slot });
    ["breakfast", "morning", "lunch", "afternoon"].forEach((category) => {
      const second = pick(category, 1);
      dayOne.push({ day: 2, category, proposal: second ?? pick(category), rank: second ? 2 : 1, time: categoryMeta[category].slot });
    });
  }
  return addTransferDetails(applyWinningPackage(dayOne, proposals, votes));
}

function candidateLists(categories, proposals, votes, excludedIds = new Set()) {
  return categories.map((category) => {
    if (shouldSkipCategory(proposals, votes, category)) return { category, candidates: [] };
    const ranked = rankProposals(proposals, votes, category).map((proposal, index) => ({ ...proposal, rank: index + 1 }));
    const unused = ranked.filter((proposal) => !excludedIds.has(proposal.id));
    return { category, candidates: (unused.length ? unused : ranked).slice(0, 4) };
  });
}

function routeScore(route, startProposal = null) {
  const effective = route.some((item) => item.category === "nightlife" && item.proposal?.replacesMeal)
    ? route.filter((item) => item.category !== "dinner") : route;
  let score = 0;
  let previous = startProposal;
  effective.forEach((item) => {
    if (!item.proposal) return;
    score += item.proposal.voteCount * 55 - (item.proposal.rank - 1) * 9;
    if (previous) score -= estimateTransfer(previous, item.proposal).minutes * 1.8;
    previous = item.proposal;
  });
  return { score, effective };
}

function optimizeDay(day, categories, proposals, votes, excludedIds = new Set(), startProposal = null) {
  const lists = candidateLists(categories, proposals, votes, excludedIds);
  let best = { score: Number.NEGATIVE_INFINITY, effective: [] };
  function walk(index, route) {
    if (index === lists.length) {
      const result = routeScore(route, startProposal);
      if (result.score > best.score) best = result;
      return;
    }
    const { category, candidates } = lists[index];
    if (!candidates.length) {
      walk(index + 1, route);
      return;
    }
    candidates.forEach((proposal) => {
      const coversMeal = category === "nightlife" && proposal.replacesMeal;
      walk(index + 1, [...route, { day, category, proposal, rank: proposal.rank, time: coversMeal ? categoryMeta.dinner.slot : categoryMeta[category].slot, coversMeal }]);
    });
  }
  walk(0, []);
  return best.effective;
}

export function buildSmartItinerary(mode, proposals, votes) {
  const categories = ["morning", "lunch", "afternoon", "dinner", "nightlife", ...(mode === "overnight" && !shouldSkipCategory(proposals, votes, "stay") ? ["stay"] : [])];
  const dayOne = optimizeDay(1, categories, proposals, votes);
  let items = dayOne;
  if (mode === "overnight") {
    const usedIds = new Set(dayOne.map((item) => item.proposal?.id).filter(Boolean));
    const stay = dayOne.find((item) => item.category === "stay")?.proposal ?? null;
    items = [...dayOne, ...optimizeDay(2, ["breakfast", "morning", "lunch", "afternoon"], proposals, votes, usedIds, stay)];
  }
  return addTransferDetails(applyWinningPackage(items, proposals, votes));
}

export function buildItinerary(mode, proposals, votes, strategy = "votes") {
  return strategy === "smart" ? buildSmartItinerary(mode, proposals, votes) : basicItinerary(mode, proposals, votes);
}

export function summarizeItinerary(itinerary) {
  const transfers = itinerary.map((item) => item.transfer).filter(Boolean);
  return {
    transferMinutes: transfers.reduce((sum, transfer) => sum + transfer.minutes, 0),
    knownDistanceKm: Math.round(transfers.reduce((sum, transfer) => sum + (transfer.distanceKm ?? 0), 0) * 10) / 10,
    transferCount: transfers.length,
    mealReplaced: itinerary.some((item) => item.coversMeal),
    bundleCount: itinerary.filter((item) => item.bundle).length,
  };
}

export function priceForGroup(proposal, memberCount) {
  if (!proposal || proposal.priceTwd == null) return null;
  if (proposal.priceUnit === "group") return proposal.priceTwd;
  if (proposal.priceUnit === "room") return proposal.priceTwd * Math.ceil(memberCount / Math.max(proposal.capacity || 1, 1));
  return proposal.priceTwd * memberCount;
}

export function calculateBudget(mode, proposals, votes, memberCount, transportPerPerson, strategy = "votes") {
  const itinerary = buildItinerary(mode, proposals, votes, strategy);
  const itineraryLines = itinerary.filter((item) => item.proposal).map((item) => {
    const pricedItem = item.bundle?.coversAdmission ? item.bundle : item.proposal;
    const groupTotal = priceForGroup(pricedItem, memberCount);
    return {
      id: `${item.day}-${item.proposal.id}`,
      day: item.day,
      category: item.coversMeal ? "晚餐＋夜間" : item.bundle ? `${categoryMeta[item.category].label}＋套票` : categoryMeta[item.category].label,
      title: item.bundle ? `${item.proposal.title}（${item.bundle.title}）` : item.proposal.title,
      sourceUrl: pricedItem.sourceUrl,
      sourceLabel: pricedItem.sourceLabel,
      priceUnit: pricedItem.priceUnit,
      groupTotal,
      perPerson: groupTotal == null ? null : Math.round(groupTotal / memberCount),
      pending: groupTotal == null,
    };
  });
  const transport = {
    id: "transport-buffer", day: "共用", category: "交通預留", title: "市區交通與移動緩衝",
    sourceLabel: "小隊估算", sourceUrl: null, priceUnit: "person",
    groupTotal: transportPerPerson * memberCount, perPerson: transportPerPerson, pending: false,
  };
  const lines = [...itineraryLines, transport];
  const groupTotal = lines.reduce((sum, line) => sum + (line.groupTotal ?? 0), 0);
  return { lines, groupTotal, perPerson: Math.round(groupTotal / memberCount), pendingCount: lines.filter((line) => line.pending).length };
}

export function formatTwd(value) {
  if (value == null) return "待查價";
  return `NT$${new Intl.NumberFormat("zh-TW").format(value)}`;
}
