import assert from "node:assert/strict";
import test from "node:test";
import { buildItinerary, buildSmartItinerary, calculateBudget, preferenceKey, priceForGroup, summarizeItinerary } from "../src/lib/budget.js";

const proposals = [
  { id: "m1", category: "morning", title: "上午第一", priceTwd: 100, priceUnit: "person", capacity: 1 },
  { id: "m2", category: "morning", title: "上午第二", priceTwd: 80, priceUnit: "person", capacity: 1 },
  { id: "l1", category: "lunch", title: "午餐第一", priceTwd: 250, priceUnit: "person", capacity: 1 },
  { id: "a1", category: "afternoon", title: "下午第一", priceTwd: 120, priceUnit: "person", capacity: 1 },
  { id: "d1", category: "dinner", title: "晚餐第一", priceTwd: 1000, priceUnit: "group", capacity: 5 },
  { id: "n1", category: "nightlife", title: "夜間第一", priceTwd: null, priceUnit: "person", capacity: 1 },
  { id: "b1", category: "breakfast", title: "早餐第一", priceTwd: 150, priceUnit: "person", capacity: 1 },
  { id: "s1", category: "stay", title: "住宿第一", priceTwd: 2000, priceUnit: "room", capacity: 2 },
  { id: "p1", category: "pass", title: "套票", priceTwd: 500, priceUnit: "person", capacity: 1 },
];

const votes = {
  m1: ["a", "b", "c"], m2: ["d", "e"], l1: ["a"], a1: ["a"], d1: ["a"], n1: ["a"], b1: ["a"], s1: ["a"], p1: ["a", "b"],
};

test("單日來回只使用第一天，不含住宿或套票", () => {
  const itinerary = buildItinerary("single", proposals, votes);
  assert.equal(itinerary.length, 5);
  assert.equal(itinerary.some((item) => item.category === "stay"), false);
  assert.equal(itinerary.some((item) => item.category === "pass"), false);
});

test("兩天一夜加入住宿，第二天上午使用次高票", () => {
  const itinerary = buildItinerary("overnight", proposals, votes);
  const secondMorning = itinerary.find((item) => item.day === 2 && item.category === "morning");
  assert.equal(secondMorning.proposal.id, "m2");
  assert.equal(secondMorning.rank, 2);
  assert.equal(itinerary.some((item) => item.category === "stay"), true);
});

test("房價依房數向上取整", () => {
  assert.equal(priceForGroup(proposals.find((item) => item.id === "s1"), 5), 6000);
});

test("預算列出待查價，但不把套票重複加總", () => {
  const budget = calculateBudget("single", proposals, votes, 5, 350);
  assert.equal(budget.pendingCount, 1);
  assert.equal(budget.lines.some((line) => line.title === "套票"), false);
  assert.equal(budget.lines.some((line) => line.title === "市區交通與移動緩衝"), true);
});

test("智慧排程選到夜市時省略晚餐", () => {
  const smartProposals = [
    { id: "morning", category: "morning", title: "安平上午", location: "安平區", priceTwd: 0, priceUnit: "person" },
    { id: "lunch", category: "lunch", title: "安平午餐", location: "安平區", priceTwd: 100, priceUnit: "person" },
    { id: "afternoon", category: "afternoon", title: "安平下午", location: "安平區", priceTwd: 0, priceUnit: "person" },
    { id: "dinner", category: "dinner", title: "一般晚餐", location: "中西區", priceTwd: 300, priceUnit: "person" },
    { id: "market", category: "nightlife", title: "花園夜市", location: "北區", priceTwd: 400, priceUnit: "person", replacesMeal: true },
  ];
  const smartVotes = { morning: ["a"], lunch: ["a"], afternoon: ["a"], dinner: ["a", "b"], market: ["a", "b", "c"] };
  const itinerary = buildSmartItinerary("single", smartProposals, smartVotes);
  assert.equal(itinerary.some((item) => item.category === "dinner"), false);
  assert.equal(itinerary.find((item) => item.proposal.id === "market").coversMeal, true);
  assert.equal(summarizeItinerary(itinerary).mealReplaced, true);
});

test("智慧排程可用小幅票差換取明顯較短移動", () => {
  const routeProposals = [
    { id: "m", category: "morning", title: "安平起點", location: "安平區" },
    { id: "l-far", category: "lunch", title: "仁德高票", location: "仁德區" },
    { id: "l-near", category: "lunch", title: "安平順路", location: "安平區" },
  ];
  const routeVotes = { m: ["a", "b", "c"], "l-far": ["a", "b", "c"], "l-near": ["a", "b"] };
  const itinerary = buildSmartItinerary("single", routeProposals, routeVotes);
  assert.equal(itinerary.find((item) => item.category === "lunch").proposal.id, "l-near");
});

test("不安排此類票數最高時略過該分類，無意見不影響名次", () => {
  const choiceProposals = [{ id: "d1", category: "dinner", title: "晚餐", location: "中西區", priceTwd: 200, priceUnit: "person" }];
  const choiceVotes = {
    d1: ["a"],
    [preferenceKey("dinner", "no_opinion")]: ["b", "c", "d"],
    [preferenceKey("dinner", "opt_out")]: ["e"],
  };
  const itinerary = buildSmartItinerary("single", choiceProposals, choiceVotes);
  assert.equal(itinerary.some((item) => item.category === "dinner"), false);
});

test("最高票套票會強制帶入綁定景點並取代單買門票價格", () => {
  const bundleProposals = [
    { id: "m", category: "morning", title: "市區上午", location: "中西區", priceTwd: 0, priceUnit: "person" },
    { id: "a", category: "afternoon", title: "一般下午", location: "中西區", priceTwd: 100, priceUnit: "person" },
    { id: "wanpi", category: "afternoon", title: "頑皮世界", location: "學甲區", priceTwd: 0, priceUnit: "person" },
    { id: "ticket", category: "pass", title: "頑皮世界門票", location: "學甲區", priceTwd: 210, priceUnit: "person", linkedProposalIds: ["wanpi"], linkMode: "includes", linkedSlot: "afternoon", coversAdmission: true },
  ];
  const bundleVotes = { m: ["a"], a: ["a", "b"], wanpi: [], ticket: ["a", "b", "c"] };
  const itinerary = buildSmartItinerary("single", bundleProposals, bundleVotes);
  const afternoon = itinerary.find((item) => item.category === "afternoon");
  assert.equal(afternoon.proposal.id, "wanpi");
  assert.equal(afternoon.bundle.id, "ticket");
  const budget = calculateBudget("single", bundleProposals, bundleVotes, 5, 0, "smart");
  assert.equal(budget.lines.find((line) => line.title.includes("頑皮世界")).groupTotal, 1050);
});
