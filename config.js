// 拾句 — 應用程式設定
// 如果你要部署到自己的網址（例如 GitHub Pages / Vercel / Netlify），
// 可以直接把申請好的 Google OAuth Client ID 填在這裡，這樣每台手機打開就不用再手動貼上。
// 留空也沒關係，App 內的「雲端同步設定」頁一樣可以隨時貼上並儲存在本機。
export const DEFAULT_GOOGLE_CLIENT_ID = '1067050972269-hap3pkc48jejkpabb05o06hrhl2mn0gc.apps.googleusercontent.com';

// 存在你 Google 雲端硬碟根目錄的備份檔名
export const DRIVE_BACKUP_FILENAME = '拾句集_備份.json';

// 預設分類色彩（傳統文人印泥／礦物色系）
export const CATEGORY_PALETTE = [
  { name: '印泥紅', hex: '#B84A39' },
  { name: '琥珀棕', hex: '#9B6B3B' },
  { name: '青黛藍', hex: '#3B627A' },
  { name: '竹葉青', hex: '#47735B' },
  { name: '黛綠', hex: '#3A6B6B' },
  { name: '紫藤灰', hex: '#6E5A7A' },
  { name: '銀杏金', hex: '#A6822E' },
  { name: '松煙墨', hex: '#4B4A48' }
];
