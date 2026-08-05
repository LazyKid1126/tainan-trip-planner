# 揪台南 Tainan Together

給朋友小旅行用的多人規劃網站：匿名加入、圈共同日期、投單日／兩天一夜、選景點與三餐、比較住宿和套票，最後拆出每人與全團預算。

目前預設候選日期為 **2026/8/14–8/19**，邀請碼為 `TN-0814`。

## 已完成

- 邀請碼＋暱稱加入，不收 Email 或密碼
- 類 When2Meet 的日期可行性表
- 單日來回／兩天一夜投票分頁與票數
- 兩天一夜自動加入住宿，第二天使用早餐、上午、午餐、下午的次高票
- 每個分類使用下拉選單切換候選，顯示票數與可追溯來源
- 候選可由朋友貼來源網址並手動輸入參考價
- 預算快照、房數換算、待查價提醒與完整細項
- 智慧順路排程：票數優先，再以行政區距離與預估移動時間減少折返
- 夜市候選可同時取代晚餐與夜間行程，避免重複計費
- 每個分類都可投「無意見」或「不安排此類」；後者最高票時會略過該分類
- 套票與實際景點建立依賴關係，例如頑皮世界票必須排入頑皮世界、奇美票必須排入奇美博物館
- Supabase Anonymous Auth、Postgres、RLS、Realtime
- GitHub Actions 自動部署到 GitHub Pages

未設定 Supabase 時，網站會使用 `localStorage` 展示模式；設定後會切換成真正的多人即時同步。

## 本機執行

需求：Node.js 22 或更新版本。

```bash
npm install
npm run dev
```

測試與正式建置：

```bash
npm run test
npm run build
```

## Supabase 設定

1. 建立 Supabase 專案。
2. 到 Authentication → Providers → Anonymous Sign-Ins 開啟匿名登入。
3. 在 SQL Editor 執行 [`supabase/schema.sql`](./supabase/schema.sql)。
4. 複製 `.env.example` 為 `.env.local`，填入 Project URL 與 publishable key：

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_YOUR_KEY
```

前端只能使用 publishable／anon key。不要把 `service_role` 或 secret key 放進 GitHub、瀏覽器環境變數或任何 `VITE_` 變數。資料安全由 schema 內的 Row Level Security 控制。

第一次有人用某組邀請碼加入時，網站會建立旅行並載入種子候選；之後朋友用同一網址與邀請碼加入同一趟旅行。

## GitHub Pages

專案已包含 [`.github/workflows/deploy-pages.yml`](./.github/workflows/deploy-pages.yml)。在 GitHub repository：

1. Settings → Pages → Source 選擇 **GitHub Actions**。
2. Settings → Secrets and variables → Actions → Variables 新增：
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_PUBLISHABLE_KEY`
3. Push 到 `main` 後會執行測試、建置與部署。

若 repository 名稱是 `tainan-trip-planner`，固定網址會是：

`https://LazyKid1126.github.io/tainan-trip-planner/`

## 推薦資料與使用原則

內建候選以可追溯頁面為主：

- [台南旅遊網景點與美食](https://www.twtainan.net/zh-tw/shop/cuisines/)
- [台南旅遊網合法旅宿](https://www.twtainan.net/zh-tw/accommodation/recommend/)
- [Klook 台南玩樂通票](https://www.klook.com/zh-TW/activity/92939-klook-pass-taiwan-tainan/)
- [KKday 台南體驗](https://www.kkday.com/zh-tw/category/tw-tainan/experiences/list)

Trip.com 與 Booking.com 可作為朋友貼入的參考連結，但不自動抓取、重製評論或圖片。價格一律保留查核日期，訂購前仍須回原平台確認。
