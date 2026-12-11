# 北部產業園區通勤地圖（前後端分離版 v2）

打開網頁就定位你的位置，列出附近最近的科技業公司；點公司地圖會聚焦到該公司，
並顯示開車／機車／大眾運輸／步行的通勤時間估算。範圍是新竹科學園區（逐棟細部
據點，含立體建築模型）＋北部 9 個園區（竹北台元、湖口、林口、龜山、中壢、觀音、
大園、平鎮、幼獅）的代表企業。

這是從原本單一 2.6MB HTML 重構而來的版本：資料抽成 JSON、前端變薄、地圖改走
公開 CDN、反查地址與通勤估算改由後端 API 提供。原本的 Muse artifact 沒有動，
這個 repo 是獨立的下一版。

## 目錄結構

```
index.html            前端入口（只載 CSS/JS，不再內嵌地圖函式庫與資料）
assets/
  style.css           原頁面的自訂 CSS（不含 MapLibre 的 CSS，CDN 提供）
  app.js              前端主程式：定位、搜尋、篩選、列表、詳情卡、通勤估算
  map.js              地圖層：MapLibre GL（CDN）＋ OpenFreeMap 圖磚＋ 3D 建築
                      另外提供 window.MapHelpers（Google 地圖導航／搜尋連結）
  iso.js              立體園區：Canvas 等角建築模型（僅竹科本區）
data/
  companies.json      80 個據點（見「資料」）
  parks.json          10 個園區：家數、面積、上市櫃家數、來源連結
  categories.json     10 個產業分類與顏色
  presets.json        出發點預設（竹科園區中心、高鐵新竹站…等 10 個）
api/                  Vercel Serverless Functions（Node ESM）
  _data.js            共用：讀 data/*.json、距離／通勤公式
  companies.js        GET /api/companies?q=&park=&cat=&lat=&lng=&limit=
  geocode.js          GET /api/geocode?lat=&lng=（反查地址代理）
  route.js            GET /api/route?site=&fromLat=&fromLng=&toLat=&toLng=
vercel.json           framework: none；api 會把 data/** 一起包進 function
package.json          {"type": "module"}（api 用 ESM 的 export default）
```

## 本地測試

```bash
cd industrymap_v2
python3 -m http.server 8000
# 開 http://localhost:8000/
```

注意：一定要用 http server 開，直接用檔案總管雙擊 index.html 的話，
`fetch("data/companies.json")` 會被瀏覽器擋住，列表會顯示載入失敗。

檢查 JS 語法：`node --check assets/app.js assets/map.js assets/iso.js api/*.js`

## 部署

### Vercel（建議，含後端 API）

1. 把這個目錄推到 GitHub repo。
2. Vercel → Add New → Project → Import 該 repo（需先在 GitHub 裝 Vercel 的
   GitHub App 並授權這個 repo，否則 Vercel 搜不到它）。
3. Framework Preset 選 **Other**（vercel.json 已設 framework: none），
   不用填 build command，直接 Deploy。
4. 部署完成後 `/api/companies`、`/api/geocode`、`/api/route` 都可以用。

### GitHub Pages（只有前端，API 會自動 fallback）

Settings → Pages → Source 選 Deploy from a branch → main、/(root)。
前端打不到 `/api/geocode`（會拿到 404）時，會自動退回原本的三來源直連
反查（Nominatim → ArcGIS → BigDataCloud）；通勤估算本來就是前端自己算的，
不受影響。地圖、搜尋、篩選、聚焦在 Pages 上都正常。

## 資料

- 公司據點：從原版 HTML 用程式抽出（`data/companies.json`，80 筆，id 唯一）。
  每筆含 id、公司名、英文名、廠區名、地址、縣市、lat、lng、產業類別、
  所屬園區、建築高度 h（僅立體模型用）、佔地 fp、備註。
- 園區資料：竹科來自新竹科學園區管理局園區廠商名錄；其他 9 園區來自
  商仲賈維斯《產業地圖》逐園區專文（資料源頭是各園區服務中心公開廠商名錄，
  查詢時間 2026 年 10～11 月），每園區卡片都附原文連結，完整逐家名錄請看原文。
- 準確性原則：**查不到就不寫。** 只有查證到各自不同門牌的公司才拆成
  一廠／二廠獨立據點（例如台達電中壢一／三／五／六廠、欣興山鶯一／二廠、
  健鼎平鎮廠／三廠／鼎群廠，來源為公司年報與經濟部園區名錄）；其餘多廠址
  公司因尚無各自門牌可查證，合併為單一據點並標示 `roadLevel: true`、
  備註「路段級・多廠址門牌待查」，不編造門牌、不以偏移座標假拆分。
  目前 12 家是路段級據點。
- 通勤時間是估算：預估道路距離 = 直線距離 × 1.32 繞路係數；開車約 30km/h、
  機車 36km/h、大眾運輸 17km/h＋13 分鐘等候轉乘、步行 4.8km/h。精確路線與
  里程請點詳情卡的 Google 地圖導航。

## 已知缺口（相對原版）

- 原本內嵌的 643KB 靜態地圖 PNG 已移除：太大、不適合放進 repo；地圖載入
  失敗時改顯示文字備援（列表與通勤估算仍可用）。
- 原本 HatchMaps 的圖磚走 Meta 內部服務（fbcdn），在外部 hosting 載不到；
  改走 OpenFreeMap（liberty 樣式）＋ MapLibre CDN，3D 建築改由向量圖磚的
  building 圖層現場擠出，樣式與原版不完全相同。
- `/api/*` 只在 Vercel（或同類 Node hosting）上有；GitHub Pages 上以後端
  fallback 運作，功能相同、只是反查走前端直連。
- 資料仍是原版的 80 個代表據點，沒有為了補齊 2,500 多家而擴張；各園區
  完整名錄請看園區卡片的原文連結。
