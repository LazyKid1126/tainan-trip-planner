import { useState } from "react";

export function JoinGate({ inviteCode, onJoin }) {
  const [nickname, setNickname] = useState("");
  const [code, setCode] = useState(inviteCode);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    const cleanName = nickname.trim();
    if (!cleanName || code.trim().toUpperCase() !== inviteCode) return;
    setPending(true);
    setError("");
    try { await onJoin(cleanName, code.trim().toUpperCase()); }
    catch (joinError) { setError(joinError.message || "暫時無法加入旅行"); }
    finally { setPending(false); }
  }

  return (
    <div className="join-screen">
      <div className="join-card paper-panel">
        <span className="seal">南</span>
        <p className="eyebrow">TAINAN TOGETHER</p>
        <h1>加入台南小隊旅行</h1>
        <p className="join-copy">不用註冊帳號。輸入邀請碼和暱稱，就能開始圈日期、投行程與看預算；再次使用同一暱稱會接回原本的投票。</p>
        <form onSubmit={submit}>
          <label>
            旅行邀請碼
            <input value={code} onChange={(event) => setCode(event.target.value.toUpperCase())} autoComplete="off" />
          </label>
          <label>
            你的暱稱
            <input value={nickname} onChange={(event) => setNickname(event.target.value)} placeholder="輸入你想顯示的暱稱" maxLength={20} autoFocus />
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="primary-button full-button" type="submit" disabled={pending || !nickname.trim() || code.trim().toUpperCase() !== inviteCode}>
            {pending ? "正在加入…" : "進入旅行投票"}
          </button>
        </form>
        <p className="privacy-note">正式上線後會用 Supabase 匿名登入保存身分；不收 Email 或密碼。</p>
      </div>
    </div>
  );
}
