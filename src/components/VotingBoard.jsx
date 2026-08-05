import { useMemo, useState } from "react";
import { categoryMeta } from "../data/demoTrip.js";
import { formatTwd, preferenceCount, preferenceKey, rankProposals } from "../lib/budget.js";

const votingCategories = ["breakfast", "morning", "lunch", "afternoon", "dinner", "nightlife", "stay", "pass"];
const specialOptions = {
  no_opinion: { label: "無意見", description: "這一票不影響名次，交給其他旅伴決定。" },
  opt_out: { label: "不安排此類", description: "它會和其他候選比票；若票數最高，最終行程會略過此分類。" },
};

function unitLabel(proposal) {
  if (proposal.priceUnit === "room") return `／房（${proposal.capacity || 1} 人）`;
  if (proposal.priceUnit === "group") return "／整組";
  return "／人";
}

export function VotingBoard({ proposals, votes, currentMemberId, onVote, onAddProposal }) {
  const firstByCategory = useMemo(() => Object.fromEntries(votingCategories.map((category) => [category, rankProposals(proposals, votes, category)[0]?.id || "no_opinion"])), [proposals, votes]);
  const [selected, setSelected] = useState(firstByCategory);
  const [showForm, setShowForm] = useState(false);

  return (
    <section className="paper-panel section-panel" aria-labelledby="voting-title">
      <div className="section-heading">
        <div><p className="eyebrow">STEP 03 · 每一餐、每一站都能投</p><h2 id="voting-title">想去哪裡？也可以無意見或不安排</h2></div>
        <button className="text-button" onClick={() => setShowForm((value) => !value)} type="button">＋ 新增候選</button>
      </div>
      {showForm && <ProposalForm onSubmit={(proposal) => { onAddProposal(proposal); setShowForm(false); }} onCancel={() => setShowForm(false)} />}
      <div className="vote-grid">
        {votingCategories.map((category, index) => {
          const ranked = rankProposals(proposals, votes, category);
          const selectedValue = ranked.some((item) => item.id === selected[category]) || specialOptions[selected[category]] ? selected[category] : ranked[0]?.id || "no_opinion";
          const stance = specialOptions[selectedValue] ? selectedValue : "proposal";
          const proposal = stance === "proposal" ? ranked.find((item) => item.id === selectedValue) : null;
          const noOpinionCount = preferenceCount(votes, category, "no_opinion");
          const optOutCount = preferenceCount(votes, category, "opt_out");
          const selectedKey = stance === "proposal" ? proposal?.id : preferenceKey(category, stance);
          const userVoted = votes[selectedKey]?.includes(currentMemberId);
          const maxVotes = Math.max(1, noOpinionCount, optOutCount, ...ranked.map((item) => item.voteCount));
          const totalVotes = ranked.reduce((sum, item) => sum + item.voteCount, 0) + noOpinionCount + optOutCount;
          const references = proposal?.references || (proposal ? [{ label: proposal.sourceLabel, url: proposal.sourceUrl }] : []);
          const linkedActivities = proposal?.linkedProposalIds?.map((id) => proposals.find((item) => item.id === id)?.title).filter(Boolean) || [];
          return (
            <article className="vote-card" key={category}>
              <div className="vote-card-number">{String(index + 1).padStart(2, "0")}</div>
              <div className="vote-card-head"><span>{categoryMeta[category].label}</span><b>{totalVotes} 票</b></div>
              <label className="select-label">
                候選選項
                <select value={selectedValue} onChange={(event) => setSelected((state) => ({ ...state, [category]: event.target.value }))}>
                  {ranked.map((item) => <option value={item.id} key={item.id}>{item.title} · {item.voteCount} 票</option>)}
                  <option value="no_opinion">— 無意見 · {noOpinionCount} 票</option>
                  <option value="opt_out">— 不安排此類 · {optOutCount} 票</option>
                </select>
              </label>
              {proposal ? (
                <>
                  <h3>{proposal.title}</h3>
                  <p className="proposal-location">{proposal.location} · {formatTwd(proposal.priceTwd)}{unitLabel(proposal)}</p>
                  <p className="proposal-copy">{proposal.description}</p>
                  {linkedActivities.length > 0 && <div className="dependency-note"><strong>會綁定行程</strong><span>{linkedActivities.join("、")}</span></div>}
                  <div className="reference-links">{references.map((reference) => <a href={reference.url} target="_blank" rel="noreferrer noopener" key={`${proposal.id}-${reference.url}`}>{reference.label} ↗</a>)}</div>
                </>
              ) : (
                <div className={`stance-card ${stance}`}><span>{stance === "no_opinion" ? "○" : "×"}</span><div><h3>{specialOptions[stance].label}</h3><p>{specialOptions[stance].description}</p></div></div>
              )}
              <div className="vote-actions">
                <button className={userVoted ? "voted" : ""} onClick={() => onVote(category, proposal?.id ?? null, stance)} type="button">{userVoted ? "✓ 已送出" : stance === "proposal" ? "投給這個" : `選擇${specialOptions[stance].label}`}</button>
                <small>{proposal ? `價格查核 ${proposal.verifiedAt}` : "可以隨時改票"}</small>
              </div>
              <div className="mini-results" aria-label={`${categoryMeta[category].label}票數`}>
                {ranked.map((item, rank) => <ResultRow label={`${rank + 1}. ${item.title}`} count={item.voteCount} max={maxVotes} key={item.id} />)}
                <ResultRow label="○ 無意見" count={noOpinionCount} max={maxVotes} muted />
                <ResultRow label="× 不安排此類" count={optOutCount} max={maxVotes} danger />
              </div>
            </article>
          );
        })}
      </div>
      <p className="source-policy">「無意見」不影響名次；「不安排此類」若票數不低於任何候選，智慧行程會略過該分類。套票只會與它綁定的景點一起排入，價格不重複計算。</p>
    </section>
  );
}

function ResultRow({ label, count, max, muted = false, danger = false }) {
  return <div className={`${muted ? "muted-result" : ""} ${danger ? "danger-result" : ""}`}><span>{label}</span><i><b style={{ width: `${count ? Math.max(8, count / max * 100) : 0}%` }} /></i><strong>{count}</strong></div>;
}

function ProposalForm({ onSubmit, onCancel }) {
  const [form, setForm] = useState({ category: "morning", title: "", location: "", description: "", sourceLabel: "朋友推薦", sourceUrl: "", priceTwd: "", priceUnit: "person", capacity: 1 });
  function change(field, value) { setForm((state) => ({ ...state, [field]: value })); }
  function submit(event) {
    event.preventDefault();
    try { new URL(form.sourceUrl); } catch { return; }
    onSubmit({ ...form, id: `custom-${Date.now()}`, priceTwd: form.priceTwd === "" ? null : Number(form.priceTwd), capacity: Number(form.capacity) || 1, verifiedAt: new Date().toISOString().slice(0, 10) });
  }
  return (
    <form className="proposal-form" onSubmit={submit}>
      <label>分類<select value={form.category} onChange={(event) => change("category", event.target.value)}>{Object.entries(categoryMeta).map(([id, meta]) => <option value={id} key={id}>{meta.label}</option>)}</select></label>
      <label>名稱<input value={form.title} onChange={(event) => change("title", event.target.value)} required placeholder="例如：安平古堡" /></label>
      <label>區域<input value={form.location} onChange={(event) => change("location", event.target.value)} placeholder="例如：安平區" /></label>
      <label className="wide">簡介<input value={form.description} onChange={(event) => change("description", event.target.value)} placeholder="為什麼想去？" /></label>
      <label>來源名稱<input value={form.sourceLabel} onChange={(event) => change("sourceLabel", event.target.value)} required /></label>
      <label className="wide">來源網址<input type="url" value={form.sourceUrl} onChange={(event) => change("sourceUrl", event.target.value)} required placeholder="https://…" /></label>
      <label>參考價<input type="number" min="0" value={form.priceTwd} onChange={(event) => change("priceTwd", event.target.value)} placeholder="可留白" /></label>
      <label>計價<select value={form.priceUnit} onChange={(event) => change("priceUnit", event.target.value)}><option value="person">每人</option><option value="room">每房</option><option value="group">整組</option></select></label>
      {form.priceUnit === "room" && <label>每房人數<input type="number" min="1" value={form.capacity} onChange={(event) => change("capacity", event.target.value)} /></label>}
      <div className="form-actions"><button className="text-button" onClick={onCancel} type="button">取消</button><button className="primary-button" type="submit">加入候選</button></div>
    </form>
  );
}
