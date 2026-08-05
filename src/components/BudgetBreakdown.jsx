import { calculateBudget, formatTwd } from "../lib/budget.js";

export function BudgetBreakdown({ mode, proposals, votes, memberCount, transportPerPerson, budgetCap, strategy }) {
  const budget = calculateBudget(mode, proposals, votes, memberCount, transportPerPerson, strategy);
  const ratio = Math.min(100, Math.round((budget.perPerson / budgetCap) * 100));
  return (
    <section className="paper-panel section-panel budget-section" aria-labelledby="budget-title">
      <div className="section-heading"><div><p className="eyebrow">預算快照</p><h2 id="budget-title">每一筆怎麼算，都攤開來看</h2></div><span className="draft-tag">{mode === "single" ? "單日來回" : "兩天一夜"} · {strategy === "smart" ? "智慧順路" : "純票數"}</span></div>
      <div className="budget-summary">
        <div><span>每人目前估算</span><strong>{formatTwd(budget.perPerson)}</strong><small>上限 {formatTwd(budgetCap)}</small></div>
        <div><span>{memberCount} 人小隊合計</span><strong>{formatTwd(budget.groupTotal)}</strong><small>{budget.pendingCount ? `另有 ${budget.pendingCount} 項待查價` : "所有項目已有參考價"}</small></div>
        <div className="budget-meter"><span style={{ width: `${ratio}%` }} /><b>{ratio}%</b></div>
      </div>
      <details className="budget-details" open>
        <summary>顯示預算細項與計算依據</summary>
        <div className="table-scroll">
          <table>
            <thead><tr><th>日程</th><th>項目</th><th>計價依據</th><th>小隊合計</th><th>每人</th><th>來源</th></tr></thead>
            <tbody>
              {budget.lines.map((line) => (
                <tr className={line.pending ? "pending" : ""} key={line.id}>
                  <td>{line.day === 1 || line.day === 2 ? `Day ${line.day}` : line.day}</td>
                  <td><strong>{line.title}</strong><small>{line.category}</small></td>
                  <td>{line.priceUnit === "room" ? `每房 × ${Math.ceil(memberCount / (proposals.find((item) => line.id.includes(item.id))?.capacity || 1))} 房` : line.priceUnit === "group" ? "整組價格平均" : `每人 × ${memberCount} 人`}</td>
                  <td>{formatTwd(line.groupTotal)}</td><td>{formatTwd(line.perPerson)}</td>
                  <td>{line.sourceUrl ? <a href={line.sourceUrl} target="_blank" rel="noreferrer noopener">{line.sourceLabel} ↗</a> : line.sourceLabel}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      <p className="logic-note">總額只加上目前行程草案與交通預留；套票先做比較，不與景點門票重複加總。標示「待查價」的項目不計入目前總額。</p>
    </section>
  );
}
