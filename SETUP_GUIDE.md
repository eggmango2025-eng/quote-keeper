# 「拾句」隨身佳句集 — 部署與 Google 雲端同步設定指南

這是一個免後端、免編譯的純靜態 **PWA 網頁應用程式**，支援離線使用、安裝到手機桌面，以及直接與你自己的 **Google 雲端硬碟** 進行雙向同步。

---

## 一、快速上線（取得手機可開的 HTTPS 網址）

PWA 安裝到手機桌面與 Google 登入都需要透過 **HTTPS 網址**（或電腦本機 `localhost`）開啟。以下任選一種免費託管方式：

### 方法 1：Netlify Drop（最簡單，30 秒完成，免用 Git）
1. 前往 [https://app.netlify.com/drop](https://app.netlify.com/drop)（可免費以 Google 帳號註冊登入）。
2. 把整個 `quote-keeper` 資料夾直接拖曳到網頁上傳區。
3. 上傳完成後就會得到一個 `https://xxxx.netlify.app` 網址（可在 Site configuration → Change site name 改成好記的名稱）。

### 方法 2：GitHub Pages（完全免費、永久穩定）
1. 在 GitHub 建立一個新的 Repository（例如 `quote-keeper`）。
2. 把本資料夾內所有檔案（含 `icons/` 資料夾）上傳到該 Repository。
3. 到 Repository 的 **Settings → Pages**，在 **Source** 選擇 `Deploy from a branch`、分支選 `main`、資料夾選 `/ (root)` 後按 Save。
4. 稍等 1 分鐘即可透過 `https://<你的帳號>.github.io/quote-keeper/` 開啟。

---

## 二、設定 Google 雲端硬碟同步（完全免費，約 5 分鐘）

App 使用 Google 官方的 `drive.file` 最小權限，**只會存取它自己在你雲端硬碟建立的 `拾句集_備份.json`**，不會碰觸你雲端硬碟裡的其他檔案。

### 步驟 1：建立專案並啟用 Google Drive API
1. 前往 [Google Cloud Console](https://console.cloud.google.com/) 並登入你的 Google 帳號。
2. 點擊左上角專案選單 → **新增專案（New Project）**，名稱填 `拾句`（或任意名稱）後建立。
3. 確認上方已切換到剛建立的專案，到左側選單 **API 和服務 → 程式庫（Library）**。
4. 搜尋 **`Google Drive API`**，點進去後按 **啟用（Enable）**。

### 步驟 2：設定 OAuth 同意畫面
1. 到左側選單 **API 和服務 → OAuth 同意畫面（OAuth consent screen）**（或新版「Google Auth Platform → 對象 / 品牌」）。
2. 應用程式名稱填 `拾句`，填寫你的聯絡信箱。
3. 使用者類型選擇 **外部（External）**，狀態保持「測試（Testing）」即可（**不需要送審**）。
4. 在 **測試使用者（Test users）** 中，點擊「新增使用者」並加入**你自己的 Gmail 信箱**。

### 步驟 3：建立 OAuth 用戶端 ID
1. 到 **API 和服務 → 憑證（Credentials）** → 點選上方 **建立憑證 → OAuth 用戶端 ID**。
2. 應用程式類型選擇 **網頁應用程式（Web application）**。
3. 在 **已授權的 JavaScript 來源（Authorized JavaScript origins）** 新增你的網站網域（**注意：不要有結尾斜線 `/` 和子路徑**）：
   - 例如：`https://你的名稱.netlify.app`
   - 或 GitHub Pages：`https://你的帳號.github.io`
   - 如要在本機測試也可順便加：`http://localhost:8080`
   - *小提示：打開 App 內的「設定與雲端備份」→ 展開設定教學，可以直接一鍵複製正確的來源網址！*
4. 按下 **建立** 後，會看到一組 **`用戶端 ID`**（結尾為 `.apps.googleusercontent.com`），把它複製下來。

### 步驟 4：開始同步！
- **方式 A（在手機 App 裡貼上）**：點右上角雲端圖示 → 貼上 Client ID → 按「儲存」→ 按「連接並立即同步 Google 雲端硬碟」→ 登入授權即可。
- **方式 B（寫進設定檔，免每台手機重貼）**：把 Client ID 貼進 `config.js` 的 `DEFAULT_GOOGLE_CLIENT_ID = '你的ClientID';` 再重新上傳，之後用任何手機或電腦打開網址，只要點「連接並立即同步」就能直接登入同步。

---

## 三、把「拾句」放到手機桌面

打開你的 HTTPS 網址後：

- **iPhone（請使用 Safari 開啟）**
  1. 點擊螢幕底部的 **「分享」** 圖示（方框加上箭頭）。
  2. 往下滑選擇 **「加入主畫面」**。
  3. 確認名稱為「拾句」後按「新增」，手機桌面就會出現藍底「拾句」圖示，點開即為全螢幕獨立 App！
- **Android（請使用 Chrome 開啟）**
  1. 點擊右上角 **「⋮」** 選單（或在 App 內「設定」頁直接點安裝按鈕）。
  2. 選擇 **「安裝應用程式」** 或 **「加到主畫面」** 即可。

---

## 四、在 Windows 電腦本機試用（免安裝任何環境）

如果你想先在電腦瀏覽器預覽看看，在 `quote-keeper` 資料夾開啟 PowerShell 執行內附的 `preview.ps1`：

```powershell
powershell -ExecutionPolicy Bypass -File .\preview.ps1
```

啟動後用瀏覽器打開 `http://localhost:8080` 就能立即試用！
