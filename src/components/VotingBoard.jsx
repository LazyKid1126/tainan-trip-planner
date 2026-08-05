import { useMemo, useState } from "react";
import { categoryMeta } from "../data/demoTrip.js";
import { formatTwd, rankProposals } from "../lib/budget.js";

const votingCategories = ["breakfast", "morning", "lunch", "afternoon", "dinner", "nightlife", "stay", "pass"];

function unitLabel(proposal) {
  if (proposal.priceUnit === "room") return `／房（${proposal.capacity || 1} 人）`;
  if (proposal.priceUnit === "group") return "／整組";
  return "／人";
}

export function VotingBoard({ proposals, votes, currentMemberId, onVote, onAddProposal }) {
  const firstByCategory = useMemo(() => Object.fromEntries(votingCategories.map((category) => [category, rankProposals(proposals, votes, category)[0]?.id || ""])), [proposals, votes]);
  const [selected, setSelected] = useState(firstByCategory);
  const [showForm, setShowForm] = useState(false);

  return (
    <section className="paper-panel section-panel" aria-labelledby="voting-title">
      <div className="section-heading">
        <div><p className="eyebrow">STEP 03 · 每一餐、每一站都能投</p><h2 id="voting-title">想去哪裡？從下拉選單切換候選</h2></div>
        <button className="text-button" onClick={() => setShowForm((value) => !value)} type="button">＋ 新增候選</button>
      </div>
      {showForm && <ProposalForm onSubmit={(proposal) => { onAddProposal(proposal); setShowForm(false); }} onCancel={() => setShowForm(false)} />}
      <div className="vote-grid">
        {votingCategories.map((category, index) => {
          const ranked = rankProposals(proposals, votes, category);
          const selectedId = ranked.some((item) => item.id === selected[category]) ? selected[category] : ranked[0]?.id;
          const proposal = ranked.find((item) => item.id === selectedId);
          const userVoted = votes[proposal?.id]?.includes(currentMemberId);
          const maxVotes = Math.max(1, ...ranked.map((item) => item.voteCount));
          if (!proposal) return null;
          const references = proposal.references || [{ label: proposal.sourceLabel, url: proposal.sourceUrl }];
          return (
            <article className="vote-card" key={category}>
              <div className="vote-card-number">{String(index + 1).padStart(2, "0")}</div>
              <div className="vote-card-head"><span>{categoryMeta[category].label}</span><b>{ranked.reduce((sum, item) => sum + item.voteCount, 0)} 票</b></div>
              <label className="select-label">
                候選選項
                <select value={selectedId} onChange={(event) => setSelected((state) => ({ ...state, [category]: event.target.value }))}>
                  {ranked.map((item) => <option value={item.id} key={item.id}>{item.title} · {item.voteCount} 票</option>)}
                </select>
              </label>
              <h3>{proposal.title}</h3>
              <p className="proposal-location">{proposal.location} · {formatTwd(proposal.priceTwd)}{unitLabel(proposal)}</p>
              <p className="proposal-copy">{proposal.description}</p>
              <div className="reference-links">
                {references.map((reference) => <a href={reference.url} target="_blank" rel="noreferrer noopener" key={`${proposal.id}-${reference.url}`}>{reference.label} ↗</a>)}
              </div>
              <div className="vote-actions">
                <button className={userVoted ? "voted" : ""} onClick={() => onVote(category, proposal.id)} type="button">{userVoted ? "✓ 已投這個" : "投給這個"}</button>
                <small>價格查核 {proposal.verifiedAt}</small>
              </div>
              <div className="mini-results" aria-label={`${categoryMeta[category].label}票數`}>
                {ranked.map((item, rank) => (
                  <div key={item.id}><span>{rank + 1}. {item.title}</span><i><b style={{ width: `${Math.max(8, item.voteCount / maxVotes * 100)}%` }} /></i><strong>{item.voteCount}</strong></div>
                ))}
              </div>
            </article>
          );
        })}
      </div>
      <p className="source-policy">來源連結只供行程比較；價格是有查核日期的估算。Trip.com／Booking.com 可貼連結並手動記錄當下房價，本站不自動抓取評論、照片或即時價格。</p>
    </section>
  );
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
