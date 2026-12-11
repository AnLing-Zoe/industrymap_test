import { loadJson, commute, json } from "./_data.js";

/* GET /api/companies?q=聯發科&park=jhongli&cat=IC設計&lat=..&lng=..&limit=20
   沒有 lat/lng 時照檔案順序回傳；有 lat/lng 時依距離排序並附通勤估算。 */
export default async function handler(req, res) {
  const companies = await loadJson("companies.json", req);
  if (!companies) return json(res, 500, { ok: false, error: "companies.json 讀取失敗" });

  const q = (req.query.q || "").trim().toLowerCase();
  const park = req.query.park || "";
  const cat = req.query.cat || "";
  const lat = parseFloat(req.query.lat);
  const lng = parseFloat(req.query.lng);
  const limit = Math.min(Math.max(parseInt(req.query.limit || "50", 10) || 50, 1), 200);
  const hasOrigin = Number.isFinite(lat) && Number.isFinite(lng);

  let list = companies.filter((s) => {
    if (park && park !== "全部" && s.park !== park) return false;
    if (cat && cat !== "全部" && s.cat !== cat) return false;
    if (!q) return true;
    const hay = [s.company, s.en, s.site, s.addr, s.city, s.cat].join(" ").toLowerCase();
    return q.split(/\s+/).every((t) => hay.includes(t));
  });

  list = list.map((s) => {
    if (!hasOrigin) return s;
    return { ...s, ...commute(lat, lng, s.lat, s.lng) };
  });
  if (hasOrigin) list.sort((a, b) => a.straightKm - b.straightKm);

  return json(res, 200, {
    ok: true,
    total: list.length,
    count: Math.min(list.length, limit),
    companies: list.slice(0, limit),
  });
}
