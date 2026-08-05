export function AvailabilityBoard({ dates, members, availability, currentMemberId, onToggle }) {
  const scores = dates.map((_, index) => members.reduce((sum, member) => sum + (availability[member.id]?.[index] ? 1 : 0), 0));
  const best = Math.max(...scores);

  return (
    <section className="paper-panel section-panel" aria-labelledby="availability-title">
      <div className="section-heading">
        <div>
          <p className="eyebrow">STEP 01 · 喬出發日期</p>
          <h2 id="availability-title">哪幾天大家都可以？</h2>
        </div>
        <span className="helper-chip">點自己的格子切換</span>
      </div>
      <div className="date-board" role="table" aria-label="小隊日期可行性">
        <div className="date-row header-row" role="row">
          <div className="person-cell muted" role="columnheader">旅伴</div>
          {dates.map((date, index) => (
            <div className={`date-cell ${scores[index] === best ? "best" : ""}`} role="columnheader" key={date.iso}>
              <span>週{date.day}</span><strong>{date.label}</strong><small>{scores[index]} 人</small>
            </div>
          ))}
        </div>
        {members.map((member) => (
          <div className={`date-row ${member.id === currentMemberId ? "is-you" : ""}`} role="row" key={member.id}>
            <div className="person-cell" role="rowheader">
              <span className={`avatar ${member.color}`}>{member.initial}</span>
              <span>{member.displayName}{member.id === currentMemberId && <small>（你）</small>}</span>
            </div>
            {dates.map((date, index) => {
              const isAvailable = Boolean(availability[member.id]?.[index]);
              return (
                <button
                  className={`availability-cell ${isAvailable ? "available" : ""}`}
                  disabled={member.id !== currentMemberId}
                  onClick={() => onToggle(index)}
                  aria-label={`${date.label} ${isAvailable ? "可以" : "不行"}`}
                  aria-pressed={isAvailable}
                  role="cell"
                  type="button"
                  key={`${member.id}-${date.iso}`}
                >{isAvailable ? "✓" : "—"}</button>
              );
            })}
          </div>
        ))}
      </div>
      <div className="consensus-strip">
        <span className="status-dot" />
        <span>目前最適合</span>
        <strong>{dates.filter((_, index) => scores[index] === best).map((date) => date.label).join("、")}</strong>
        <span>{best} / {members.length} 人可以</span>
      </div>
    </section>
  );
}
