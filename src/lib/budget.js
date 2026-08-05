import { categoryMeta } from "../data/demoTrip.js";

const districtCentroids = {
  中西區: [22.9948, 120.1965],
  安平區: [23.0003, 120.1668],
  北區: [23.0119, 120.2067],
  東區: [22.9888, 120.2245],
  南區: [22.9619, 120.1884],
  安南區: [23.0472, 120.1848],
  仁德區: [22.9487, 120.2516],
  學甲區: [23.2327, 120.1814],
};

export function rankProposals(proposals, votes, category) {
  return proposals
    .filter((proposal) => proposal.category === category)
    .map((proposal) => ({ ...proposal, voteCount: votes[proposal.id]?.length ?? 0 }))
    .sort((a, b) => b.voteCount - a.voteCount || a.title.localeCompare(b.title, "zh-Hant"));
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

function basicItinerary(mode, proposals, votes) {
  const first = (category) => rankProposals(proposals, votes, category)[0] ?? null;
  const second = (category) => rankProposals(proposals, votes, category)[1] ?? null;
  const dayOneCategories = ["morning", "lunch", "afternoon", "dinner", "nightlife"];
  let dayOne = dayOneCategories.map((category) => ({
    day: 1,
    category,
    proposal: first(category),
    rank: 1,
    time: categoryMeta[category].slot,
  }));
  const nightChoice = dayOne.find((item) => item.category === "nightlife")?.proposal;
  if (nightChoice?.replacesMeal) {
    dayOne = dayOne.filter((item) => item.category !== "dinner").map((item) => item.category === "nightlife" ? { ...item, time: categoryMeta.dinner.slot, coversMeal: true } : item);
  }
  if (mode === "single") return addTransferDetails(dayOne);

  const stay = { day: 1, category: "stay", proposal: first("stay"), rank: 1, time: categoryMeta.stay.slot };
  const dayTwoCategories = ["breakfast", "morning", "lunch", "afternoon"];
  const dayTwo = dayTwoCategories.map((category) => ({
    day: 2,
    category,
    proposal: second(category) ?? first(category),
    rank: second(category) ? 2 : 1,
    time: categoryMeta[category].slot,
  }));
  return addTransferDetails([...dayOne, stay, ...dayTwo]);
}

function candidateLists(categories, proposals, votes, excludedIds = new Set()) {
  return categories.map((category) => {
    const ranked = rankProposals(proposals, votes, category).map((proposal, index) => ({ ...proposal, rank: index + 1 }));
    const unused = ranked.filter((proposal) => !excludedIds.has(proposal.id));
    return { category, candidates: (unused.length ? unused : ranked).slice(0, 4) };
  });
}

function routeScore(route, startProposal = null) {
  const effective = route.some((item) => item.category === "nightlife" && item.proposal?.replacesMeal)
    ? route.filter((item) => item.category !== "dinner")
    : route;
  let score = 0;
  let previous = startProposal;
  effective.forEach((item) => {
    if (!item.proposal) return;
    score += item.proposal.voteCount * 55;
    score -= (item.proposal.rank - 1) * 9;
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
      walk(index + 1, [...route, { day, category, proposal: null, rank: 0, time: categoryMeta[category].slot }]);
      return;
    }
    candidates.forEach((proposal) => {
      const time = category === "nightlife" && proposal.replacesMeal ? categoryMeta.dinner.slot : categoryMeta[category].slot;
      walk(index + 1, [...route, { day, category, proposal, rank: proposal.rank, time, coversMeal: Boolean(proposal.replacesMeal) }]);
    });
  }

  walk(0, []);
  return best.effective;
}

function addTransferDetails(items) {
  let previousByDay = null;
  let previousDay = null;
  return items.map((item) => {
    const sameDay = previousDay === item.day;
    const transfer = sameDay && previousByDay && item.proposal ? estimateTransfer(previousByDay, item.proposal) : null;
    if (item.proposal) previousByDay = item.proposal;
    previousDay = item.day;
    return {
      ...item,
      transfer,
      reason: item.coversMeal
        ? "夜市同時取代晚餐與夜間行程"
        : item.rank === 1 ? "最高票" : `第 ${item.rank} 名中較順路`,
    };
  });
}

export function buildSmartItinerary(mode, proposals, votes) {
  const dayOneCategories = ["morning", "lunch", "afternoon", "dinner", "nightlife", ...(mode === "overnight" ? ["stay"] : [])];
  const dayOne = optimizeDay(1, dayOneCategories, proposals, votes);
  if (mode === "single") return addTransferDetails(dayOne);

  const usedIds = new Set(dayOne.map((item) => item.proposal?.id).filter(Boolean));
  const stay = dayOne.find((item) => item.category === "stay")?.proposal ?? null;
  const dayTwo = optimizeDay(2, ["breakfast", "morning", "lunch", "afternoon"], proposals, votes, usedIds, stay);
  return addTransferDetails([...dayOne, ...dayTwo]);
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
    const groupTotal = priceForGroup(item.proposal, memberCount);
    return {
      id: `${item.day}-${item.proposal.id}`,
      day: item.day,
      category: item.coversMeal ? "晚餐＋夜間" : categoryMeta[item.category].label,
      title: item.proposal.title,
      sourceUrl: item.proposal.sourceUrl,
      sourceLabel: item.proposal.sourceLabel,
      priceUnit: item.proposal.priceUnit,
      groupTotal,
      perPerson: groupTotal == null ? null : Math.round(groupTotal / memberCount),
      pending: groupTotal == null,
    };
  });

  const transport = {
    id: "transport-buffer",
    day: "共用",
    category: "交通預留",
    title: "市區交通與移動緩衝",
    sourceLabel: "小隊估算",
    sourceUrl: null,
    priceUnit: "person",
    groupTotal: transportPerPerson * memberCount,
    perPerson: transportPerPerson,
    pending: false,
  };
  const lines = [...itineraryLines, transport];
  const groupTotal = lines.reduce((sum, line) => sum + (line.groupTotal ?? 0), 0);
  return { lines, groupTotal, perPerson: Math.round(groupTotal / memberCount), pendingCount: lines.filter((line) => line.pending).length };
}

export function formatTwd(value) {
  if (value == null) return "待查價";
  return `NT$${new Intl.NumberFormat("zh-TW").format(value)}`;
}
