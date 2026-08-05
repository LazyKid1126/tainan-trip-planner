export function AvailabilityBoard({ dates, members, availability, currentMemberId, onToggle, canRemoveMembers = false, removingMemberId, onRemoveMember }) {
  const scores = dates.map((_, index) => members.reduce((sum, member) => sum + (availability[member.id]?.[index] ? 1 : 0), 0));
  const best = Math.max(...scores);
  const inactiveMembers = members.filter((member) => member.id !== currentMemberId && !availability[member.id]?.some(Boolean));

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
              <span>{member.displayName}{member.id === currentMemberId && <small>（你）</small>}{!availability[member.id]?.some(Boolean) && <small>尚未選日期</small>}</span>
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
      {canRemoveMembers && inactiveMembers.length > 0 && (
        <div className="inactive-members-panel">
          <div><strong>尚未填可行日期</strong><span>建立者可以移除沒有勾選任何日期的重複或未參加成員。</span></div>
          <div className="inactive-member-actions">
            {inactiveMembers.map((member) => (
              <button disabled={removingMemberId === member.id} onClick={() => onRemoveMember(member)} type="button" key={member.id}>
                {removingMemberId === member.id ? "移除中…" : `移除 ${member.displayName}`}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="consensus-strip">
        <span className="status-dot" />
        <span>目前最適合</span>
        <strong>{dates.filter((_, index) => scores[index] === best).map((date) => date.label).join("、")}</strong>
        <span>{best} / {members.length} 人可以</span>
      </div>
    </section>
  );
}
