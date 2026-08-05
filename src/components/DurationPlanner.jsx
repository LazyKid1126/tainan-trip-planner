const choices = [
  { id: "single", label: "單日來回", note: "最高票排成一天，不含住宿" },
  { id: "overnight", label: "兩天一夜", note: "第二天自動補入各分類次高票" },
];

export function DurationPlanner({ mode, votes, currentMemberId, onModeChange, onVote }) {
  return (
    <section className="paper-panel duration-panel" aria-labelledby="duration-title">
      <div className="section-heading">
        <div><p className="eyebrow">STEP 02 · 決定旅行長度</p><h2 id="duration-title">一天，還是住一晚？</h2></div>
        <span className="helper-chip">分頁直接顯示票數</span>
      </div>
      <div className="duration-tabs" role="tablist" aria-label="旅行長度">
        {choices.map((choice) => {
          const selected = mode === choice.id;
          const voted = votes[choice.id].includes(currentMemberId);
          return (
            <button className={selected ? "active" : ""} onClick={() => onModeChange(choice.id)} role="tab" aria-selected={selected} type="button" key={choice.id}>
              <span><strong>{choice.label}</strong><small>{choice.note}</small></span>
              <b>{votes[choice.id].length} 票</b>
              {voted && <em>你的選擇</em>}
            </button>
          );
        })}
      </div>
      <button className="primary-button" onClick={() => onVote(mode)} type="button">
        投給「{choices.find((choice) => choice.id === mode).label}」
      </button>
    </section>
  );
}
