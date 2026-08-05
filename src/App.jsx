import { useEffect, useMemo, useState } from "react";
import { AvailabilityBoard } from "./components/AvailabilityBoard.jsx";
import { BudgetBreakdown } from "./components/BudgetBreakdown.jsx";
import { DurationPlanner } from "./components/DurationPlanner.jsx";
import { ItineraryPreview } from "./components/ItineraryPreview.jsx";
import { JoinGate } from "./components/JoinGate.jsx";
import { VotingBoard } from "./components/VotingBoard.jsx";
import {
  demoAvailability,
  demoDates,
  demoDurationVotes,
  demoMembers,
  demoProposalVotes,
  demoProposals,
  demoTrip,
} from "./data/demoTrip.js";
import { isSupabaseConfigured } from "./lib/supabase.js";
import { preferenceKey } from "./lib/budget.js";
import {
  createTripAndSeed,
  ensureAnonymousSession,
  insertProposal,
  joinTrip,
  leaveAnonymousSession,
  loadTrip,
  removeInactiveMember,
  saveAvailability,
  saveDurationVote,
  saveProposalVote,
  subscribeToTrip,
} from "./lib/tripRepository.js";

const tabs = [
  { id: "dates", label: "日期" },
  { id: "itinerary", label: "行程" },
  { id: "votes", label: "投票" },
  { id: "budget", label: "預算" },
];
const demoStorageKey = "tainan-together-demo-v3";
const joinedStorageKey = "tainan-together-joined-v3";
const nicknameStorageKey = "tainan-together-nickname-v3";

function clone(value) { return JSON.parse(JSON.stringify(value)); }

function readDemoState() {
  try {
    const stored = localStorage.getItem(demoStorageKey);
    return stored ? JSON.parse(stored) : null;
  } catch { return null; }
}

export function App() {
  const inviteCodeFromUrl = useMemo(() => new URLSearchParams(window.location.search).get("trip")?.trim().toUpperCase() || demoTrip.inviteCode, []);
  const saved = useMemo(() => isSupabaseConfigured ? null : readDemoState(), []);
  const [joined, setJoined] = useState(() => !isSupabaseConfigured && sessionStorage.getItem(joinedStorageKey) === "1");
  const [remoteTripId, setRemoteTripId] = useState(null);
  const [activeTrip, setActiveTrip] = useState({ ...demoTrip, inviteCode: inviteCodeFromUrl });
  const [dates, setDates] = useState(clone(demoDates));
  const [currentMemberId, setCurrentMemberId] = useState(demoTrip.currentMemberId);
  const [members, setMembers] = useState(() => saved?.members || clone(demoMembers));
  const [availability, setAvailability] = useState(() => saved?.availability || clone(demoAvailability));
  const [durationVotes, setDurationVotes] = useState(() => saved?.durationVotes || clone(demoDurationVotes));
  const [proposals, setProposals] = useState(() => saved?.proposals || clone(demoProposals));
  const [proposalVotes, setProposalVotes] = useState(() => saved?.proposalVotes || clone(demoProposalVotes));
  const [activeTab, setActiveTab] = useState("dates");
  const [mode, setMode] = useState("overnight");
  const [planStrategy, setPlanStrategy] = useState("smart");
  const [density, setDensity] = useState("journal");
  const [tweaksOpen, setTweaksOpen] = useState(false);
  const [toast, setToast] = useState("");
  const [removingMemberId, setRemovingMemberId] = useState(null);

  useEffect(() => {
    if (isSupabaseConfigured) return;
    localStorage.setItem(demoStorageKey, JSON.stringify({ members, availability, durationVotes, proposals, proposalVotes }));
  }, [members, availability, durationVotes, proposals, proposalVotes]);

  useEffect(() => {
    if (!remoteTripId) return undefined;
    let refreshTimer;
    const refresh = () => {
      window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(async () => {
        try { applySnapshot(await loadTrip(remoteTripId)); }
        catch { setToast("同步更新失敗，稍後會再試"); }
      }, 180);
    };
    const unsubscribe = subscribeToTrip(remoteTripId, refresh);
    return () => { window.clearTimeout(refreshTimer); unsubscribe(); };
  }, [remoteTripId]);

  useEffect(() => {
    if (!toast) return undefined;
    const timeout = window.setTimeout(() => setToast(""), 2400);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const rememberedName = sessionStorage.getItem(nicknameStorageKey);
    if (rememberedName) join(rememberedName, inviteCodeFromUrl).catch(() => {
      sessionStorage.removeItem(nicknameStorageKey);
    });
  }, []);

  function applySnapshot(snapshot) {
    setActiveTrip((trip) => ({ ...trip, ...snapshot.trip }));
    setDates(snapshot.dates);
    setMembers(snapshot.members);
    setAvailability(snapshot.availability);
    setDurationVotes(snapshot.durationVotes);
    setProposals(snapshot.proposals);
    setProposalVotes(snapshot.proposalVotes);
  }

  async function join(nickname, inviteCode) {
    if (isSupabaseConfigured) {
      const session = await ensureAnonymousSession();
      let tripId;
      try { tripId = await joinTrip(inviteCode, nickname); }
      catch (error) {
        if (error.message !== "找不到這組邀請碼") throw error;
        tripId = await createTripAndSeed({ ...demoTrip, inviteCode }, nickname, demoProposals);
      }
      applySnapshot(await loadTrip(tripId));
      setCurrentMemberId(session.user.id);
      setRemoteTripId(tripId);
      setActiveTrip((trip) => ({ ...trip, inviteCode }));
    } else {
      setMembers((items) => items.map((member) => member.id === demoTrip.currentMemberId ? { ...member, displayName: nickname, initial: nickname.slice(0, 1) } : member));
    }
    sessionStorage.setItem(joinedStorageKey, "1");
    sessionStorage.setItem(nicknameStorageKey, nickname);
    setJoined(true);
  }

  function toggleAvailability(index) {
    const nextValue = !availability[currentMemberId]?.[index];
    setAvailability((state) => ({ ...state, [currentMemberId]: state[currentMemberId].map((value, itemIndex) => itemIndex === index ? Number(nextValue) : value) }));
    if (remoteTripId) saveAvailability(remoteTripId, dates[index].iso, nextValue).catch(() => setToast("日期同步失敗，請再點一次"));
  }

  function voteDuration(selectedMode) {
    setDurationVotes((state) => ({
      single: state.single.filter((id) => id !== currentMemberId),
      overnight: state.overnight.filter((id) => id !== currentMemberId),
      [selectedMode]: [...state[selectedMode].filter((id) => id !== currentMemberId), currentMemberId],
    }));
    if (remoteTripId) saveDurationVote(remoteTripId, selectedMode).catch(() => setToast("旅行長度同步失敗"));
    setToast("旅行長度投票已更新");
  }

  function voteProposal(category, proposalId, stance = "proposal") {
    const idsInCategory = proposals.filter((proposal) => proposal.category === category).map((proposal) => proposal.id);
    setProposalVotes((state) => {
      const next = { ...state };
      idsInCategory.forEach((id) => { next[id] = (next[id] || []).filter((memberId) => memberId !== currentMemberId); });
      ["no_opinion", "opt_out"].forEach((value) => {
        const key = preferenceKey(category, value);
        next[key] = (next[key] || []).filter((memberId) => memberId !== currentMemberId);
      });
      const targetKey = stance === "proposal" ? proposalId : preferenceKey(category, stance);
      next[targetKey] = [...(next[targetKey] || []), currentMemberId];
      return next;
    });
    if (remoteTripId) saveProposalVote(remoteTripId, category, proposalId, stance).catch(() => setToast("投票同步失敗，請再試一次"));
    setToast("這一票已記下來");
  }

  async function addProposal(proposal) {
    if (remoteTripId) {
      try {
        await insertProposal(remoteTripId, proposal);
        applySnapshot(await loadTrip(remoteTripId));
        setToast("新候選已加入");
      } catch { setToast("新增候選失敗，請檢查來源網址"); }
      return;
    }
    setProposals((items) => [...items, proposal]);
    setProposalVotes((state) => ({ ...state, [proposal.id]: [] }));
    setToast("新候選已加入");
  }

  async function shareTrip() {
    const url = new URL(window.location.href);
    url.searchParams.set("trip", activeTrip.inviteCode);
    const payload = { title: activeTrip.name, text: `一起排台南行！邀請碼 ${activeTrip.inviteCode}`, url: url.toString() };
    try {
      if (navigator.share) await navigator.share(payload);
      else await navigator.clipboard.writeText(`${payload.text}\n${payload.url}`);
      setToast(navigator.share ? "分享視窗已開啟" : "邀請連結已複製");
    } catch (error) {
      if (error?.name !== "AbortError") setToast("暫時無法分享，請手動複製網址");
    }
  }

  async function removeMember(member) {
    if (!remoteTripId || !window.confirm(`確定要移除「${member.displayName}」嗎？只有尚未勾選任何可行日期的成員可以移除。`)) return;
    setRemovingMemberId(member.id);
    try {
      await removeInactiveMember(remoteTripId, member.id);
      applySnapshot(await loadTrip(remoteTripId));
      setToast(`${member.displayName} 已從這趟旅行移除`);
    } catch {
      setToast("無法移除：只有建立者能移除尚未選日期的成員");
    } finally {
      setRemovingMemberId(null);
    }
  }

  async function leaveTrip() {
    try {
      if (isSupabaseConfigured) await leaveAnonymousSession();
    } finally {
      sessionStorage.removeItem(joinedStorageKey);
      sessionStorage.removeItem(nicknameStorageKey);
      setRemoteTripId(null);
      setJoined(false);
    }
  }

  function resetDemo() {
    setMembers(clone(demoMembers));
    setAvailability(clone(demoAvailability));
    setDurationVotes(clone(demoDurationVotes));
    setProposals(clone(demoProposals));
    setProposalVotes(clone(demoProposalVotes));
    localStorage.removeItem(demoStorageKey);
    setToast("展示資料已重設");
  }

  if (!joined) return <JoinGate inviteCode={inviteCodeFromUrl} onJoin={join} />;

  return (
    <div className={`app-shell density-${density}`}>
      <header className="topbar">
        <button className="wordmark" onClick={() => setActiveTab("dates")} type="button" aria-label="台南小隊旅行首頁">
          <span className="wordmark-seal">南</span>
          <span><strong>台南出行</strong><small>TAINAN TOGETHER</small></span>
        </button>
        <nav className="tab-nav" aria-label="旅行規劃分頁">
          {tabs.map((tab) => <button className={activeTab === tab.id ? "active" : ""} onClick={() => setActiveTab(tab.id)} type="button" key={tab.id}>{tab.label}</button>)}
        </nav>
        <div className="topbar-actions">
          <div className="trip-code"><span>旅行邀請碼</span><strong>{activeTrip.inviteCode}</strong></div>
          {isSupabaseConfigured && <button className="leave-button" onClick={leaveTrip} type="button">切換暱稱</button>}
          <button className="share-button" onClick={shareTrip} type="button">分享邀請</button>
        </div>
      </header>

      <div className={`demo-banner ${isSupabaseConfigured ? "live" : ""}`}><span>{isSupabaseConfigured ? "即時同步" : "展示模式"}</span> {isSupabaseConfigured ? "匿名身分已連接 Supabase；朋友的投票會自動更新。" : "目前操作保存在這台裝置；填入 Supabase 環境變數後即可同步朋友的投票。"}</div>

      <main>
        <section className="trip-intro">
          <div><p className="eyebrow">朋友旅行 · {activeTrip.destination} · {activeTrip.startDate.replaceAll("-", ".")}–{activeTrip.endDate.slice(5).replace("-", ".")}</p><h1>找到大家都有空的日子</h1></div>
          <div className="intro-note"><span className="note-index">01</span><p>單日來回看最高票；兩天一夜會加入住宿，並把早餐、上午、午餐、下午的次高票補進第二天。</p></div>
        </section>

        {activeTab === "dates" && <div className="page-stack"><AvailabilityBoard dates={dates} members={members} availability={availability} currentMemberId={currentMemberId} onToggle={toggleAvailability} canRemoveMembers={activeTrip.createdBy === currentMemberId} removingMemberId={removingMemberId} onRemoveMember={removeMember} /><DurationPlanner mode={mode} votes={durationVotes} currentMemberId={currentMemberId} onModeChange={setMode} onVote={voteDuration} /></div>}
        {activeTab === "itinerary" && <div className="page-stack"><DurationPlanner mode={mode} votes={durationVotes} currentMemberId={currentMemberId} onModeChange={setMode} onVote={voteDuration} /><ItineraryPreview mode={mode} proposals={proposals} votes={proposalVotes} strategy={planStrategy} onStrategyChange={setPlanStrategy} /></div>}
        {activeTab === "votes" && <VotingBoard proposals={proposals} votes={proposalVotes} currentMemberId={currentMemberId} onVote={voteProposal} onAddProposal={addProposal} />}
        {activeTab === "budget" && <BudgetBreakdown mode={mode} proposals={proposals} votes={proposalVotes} memberCount={members.length} transportPerPerson={activeTrip.transportPerPerson} budgetCap={activeTrip.budgetCap} strategy={planStrategy} />}
      </main>

      <footer><p>價格皆為規劃用快照，結帳前請回來源網站確認。要去台南市政府、Klook、KKday、Trip.com 或 Booking.com自己確認一下</p>{!isSupabaseConfigured && <button onClick={resetDemo} type="button">重設展示資料</button>}</footer>

      <div className={`tweaks ${tweaksOpen ? "open" : ""}`}>
        {tweaksOpen && <div className="tweaks-panel"><p>Tweaks</p><span>閱讀密度</span><div className="segmented">{[["journal", "手帳"], ["airy", "寬鬆"], ["compact", "緊湊"]].map(([value, label]) => <button className={density === value ? "selected" : ""} onClick={() => setDensity(value)} type="button" key={value}>{label}</button>)}</div></div>}
        <button className="tweaks-toggle" onClick={() => setTweaksOpen((open) => !open)} aria-expanded={tweaksOpen} type="button">{tweaksOpen ? "收起" : "調整"}</button>
      </div>
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}
