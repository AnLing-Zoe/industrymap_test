/* GET /api/geocode?lat=..&lng=..
   後端反查代理：Nominatim → ArcGIS → BigDataCloud 依序查，取最詳細的結果。
   三個都失敗就誠實回 { ok:false }，絕不編一個假地址。前端在靜態環境
   （GitHub Pages）打不到 /api 時會自動退回直連邏輯，見 assets/app.js。 */

function joinAddr(parts) {
  const out = [];
  for (const x of parts) {
    if (x && !out.join("").includes(x)) out.push(x);
  }
  return out.join("");
}
const normNum = (n) => String(n || "").replace(/號$/, "");

function parseNominatim(d) {
  const a = d?.address || {};
  const city = a.city || a.county || a.state || "";
  /* 台灣的「區」在 OSM 是 city_district / town；suburb 是「里」，不能拿里當區 */
  const district = a.city_district || a.town || a.borough || a.suburb || a.village || "";
  const road = a.road || a.pedestrian || a.footway || "";
  const num = normNum(a.house_number);
  let full = joinAddr([city, district, road]) + (num ? num + "號" : "");
  if (!full && d?.display_name) full = d.display_name.split(",").slice(0, 3).join("").replace(/\s+/g, "");
  if (!full) return null;
  const level = num ? 3 : road ? 2 : 1;
  return { full, short: district && road ? district + road + (num ? num + "號" : "") : full, level };
}

function parseArcGIS(d) {
  const a = d?.address;
  if (!a) return null;
  const full = joinAddr([a.Region || "", a.City || "", a.Address || ""]) + (normNum(a.AddNum) ? normNum(a.AddNum) + "號" : "");
  if (!full && a.Match_addr) return { full: String(a.Match_addr).split(",")[0].trim(), short: "", level: 1 };
  if (!full) return null;
  const level = a.AddNum ? 3 : a.Address ? 2 : 1;
  return { full, short: full, level };
}

function parseBDC(d) {
  if (!d) return null;
  const segs = [];
  for (const x of [d.principalSubdivision, d.city, d.locality]) {
    if (x && !segs.join("").includes(x)) segs.push(x);
  }
  let street = "";
  const adm = d.localityInfo?.administrative || [];
  for (let i = adm.length - 1; i >= 0; i--) {
    if (adm[i].adminLevel >= 7 && adm[i].name && !segs.join("").includes(adm[i].name)) {
      street = adm[i].name;
      break;
    }
  }
  if (!segs.length) return null;
  return { full: segs.join("") + street, short: segs.join("") + (street ? "・" + street : ""), level: street ? 2 : 1 };
}

async function tryFetch(url, ms, headers) {
  try {
    const r = await fetch(url, { headers, signal: AbortSignal.timeout(ms) });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  }
}

export default async function handler(req, res) {
  const lat = parseFloat(req.query.lat);
  const lng = parseFloat(req.query.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    res.status(400).json({ ok: false, error: "缺少 lat/lng" });
    return;
  }
  let best = null;
  const consider = (r, source) => {
    if (r && (!best || r.level > best.level)) best = { ...r, source };
  };

  const nom = await tryFetch(
    `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1&accept-language=zh-Hant`,
    7000,
    { "User-Agent": "IndustryMap/1.0 (reverse-geocode proxy)" }
  );
  consider(parseNominatim(nom), "nominatim");

  if (!best || best.level < 2) {
    const arc = await tryFetch(
      `https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/reverseGeocode?f=pjson&location=${lng},${lat}&langCode=zh&outFields=*`,
      7000
    );
    consider(parseArcGIS(arc), "arcgis");
  }
  if (!best || best.level < 2) {
    const bdc = await tryFetch(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lng}&localityLanguage=zh-Hant`,
      7000
    );
    consider(parseBDC(bdc), "bigdatacloud");
  }

  if (!best) {
    res.status(200).json({ ok: false, error: "地址查詢失敗" });
    return;
  }
  res.status(200).json({ ok: true, address: best.full, short: best.short, level: best.level, source: best.source });
}
