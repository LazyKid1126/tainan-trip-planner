import { categoryMeta } from "../data/demoTrip.js";
import { buildItinerary, formatTwd, summarizeItinerary } from "../lib/budget.js";

export function ItineraryPreview({ mode, proposals, votes, strategy, onStrategyChange }) {
  const itinerary = buildItinerary(mode, proposals, votes, strategy);
  const summary = summarizeItinerary(itinerary);
  const days = mode === "overnight" ? [1, 2] : [1];

  return (
    <section className="paper-panel section-panel" aria-labelledby="itinerary-title">
      <div className="section-heading">
        <div><p className="eyebrow">即時排程</p><h2 id="itinerary-title">依目前票數生成的行程草案</h2></div>
        <span className="draft-tag">會隨投票更新</span>
      </div>
      <div className="strategy-switch" role="group" aria-label="排程方式">
        <button className={strategy === "smart" ? "active" : ""} onClick={() => onStrategyChange("smart")} type="button"><strong>智慧順路</strong><small>票數＋地區＋移動時間</small></button>
        <button className={strategy === "votes" ? "active" : ""} onClick={() => onStrategyChange("votes")} type="button"><strong>純票數</strong><small>完全照名次排入</small></button>
      </div>
      {strategy === "smart" && (
        <div className="route-summary">
          <div><span>預估移動</span><strong>{summary.transferMinutes} 分鐘</strong></div>
          <div><span>已知區間</span><strong>{summary.knownDistanceKm} km</strong></div>
          <div><span>跨點移動</span><strong>{summary.transferCount} 次</strong></div>
          {(summary.mealReplaced || summary.bundleCount > 0) && <p>{[summary.mealReplaced && "夜市已合併晚餐＋晚上", summary.bundleCount > 0 && `${summary.bundleCount} 個行程已與套票綁定`].filter(Boolean).join("；")}。</p>}
        </div>
      )}
      <div className="itinerary-days">
        {days.map((day) => (
          <article className="day-plan" key={day}>
            <div className="day-heading"><span>DAY {day}</span><strong>{day === 1 ? "第一天早上抵達" : "住一晚後繼續玩"}</strong></div>
            <ol>
              {itinerary.filter((item) => item.day === day).map((item) => (
                <li key={`${item.day}-${item.category}`}>
                  <time>{item.time}</time>
                  <span className="timeline-dot" />
                  <div>
                    {item.transfer && <span className="transfer-note">前一站 → {item.transfer.label}</span>}
                    <p>{item.coversMeal ? "晚餐＋夜市" : categoryMeta[item.category].shortLabel}<em className={item.rank === 1 ? "winner" : ""}>{item.reason}</em></p>
                    {item.proposal ? <><a href={item.proposal.sourceUrl} target="_blank" rel="noreferrer noopener">{item.proposal.title} ↗</a><small>{item.proposal.location} · {formatTwd(item.proposal.priceTwd)}</small>{item.bundle && <a className="bundle-link" href={item.bundle.sourceUrl} target="_blank" rel="noreferrer noopener">套票：{item.bundle.title} · {formatTwd(item.bundle.priceTwd)} ↗</a>}</> : <strong>尚待提案</strong>}
                  </div>
                </li>
              ))}
            </ol>
          </article>
        ))}
      </div>
      <p className="logic-note">{strategy === "smart" ? "智慧順路會優先保留高票候選，再以行政區中心距離估算移動；若相近票數的候選明顯更順路，會選較近的一個。實際路況仍以出發當日地圖為準。" : mode === "overnight" ? "純票數模式：第二天早餐、上午、午餐與下午採各分類的次高票；若只有一個候選才沿用第一名。" : "純票數模式：各分類直接採最高票。"}</p>
    </section>
  );
}
