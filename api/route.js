import { loadJson, commute, json } from "./_data.js";

/* GET /api/route?fromLat=..&fromLng=..&toLat=..&toLng=..
   或 /api/route?site=<公司 id>&fromLat=..&fromLng=..
   預估道路距離 = 直線 × 1.32（跟前端同一套公式），不是即時路況；
   精確路線請點頁面上的 Google 地圖導航。 */
export default async function handler(req, res) {
  const fromLat = parseFloat(req.query.fromLat);
  const fromLng = parseFloat(req.query.fromLng);
  let toLat = parseFloat(req.query.toLat);
  let toLng = parseFloat(req.query.toLng);
  let site = null;

  if ((!Number.isFinite(toLat) || !Number.isFinite(toLng)) && req.query.site) {
    const companies = await loadJson("companies.json", req);
    site = companies?.find((s) => s.id === req.query.site) || null;
    if (!site) return json(res, 404, { ok: false, error: "找不到該公司 id" });
    toLat = site.lat;
    toLng = site.lng;
  }
  if (![fromLat, fromLng, toLat, toLng].every(Number.isFinite)) {
    return json(res, 400, { ok: false, error: "缺少 fromLat/fromLng/toLat/toLng（或 site）" });
  }
  const c = commute(fromLat, fromLng, toLat, toLng);
  return json(res, 200, {
    ok: true,
    site: site ? { id: site.id, name: site.company, site: site.site, address: site.address } : null,
    ...c,
    note: "預估道路距離（直線 × 1.32 繞路係數）；精確里程與路況以 Google 地圖導航為準。",
  });
}
