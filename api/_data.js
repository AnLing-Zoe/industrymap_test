import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/* 共用：讀 data/*.json。Vercel 上用 vercel.json 的 includeFiles 把 data/** 包進
   function，本地則從專案根目錄讀；兩邊都讀不到時再試著從同站 /data/*.json 抓。 */
const here = path.dirname(fileURLToPath(import.meta.url));
const candidates = (name) => [
  path.join(process.cwd(), "data", name),
  path.join(here, "..", "data", name),
  path.join(here, "data", name),
];

export function readJson(name) {
  for (const p of candidates(name)) {
    try {
      return JSON.parse(fs.readFileSync(p, "utf8"));
    } catch {
      /* try next */
    }
  }
  return null;
}

export async function loadJson(name, req) {
  const local = readJson(name);
  if (local) return local;
  if (req?.headers?.host) {
    const proto = req.headers["x-forwarded-proto"] || "https";
    try {
      const r = await fetch(`${proto}://${req.headers.host}/data/${name}`);
      if (r.ok) return await r.json();
    } catch {
      /* fall through */
    }
  }
  return null;
}

export function haversineKm(aLat, aLng, bLat, bLng) {
  const R = 6371;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLng = ((bLng - aLng) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((aLat * Math.PI) / 180) *
      Math.cos((bLat * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

/* 跟前端 app.js 的 commute() 同一套公式：預估道路距離 = 直線 × 1.32 */
export function commute(aLat, aLng, bLat, bLng) {
  const straight = haversineKm(aLat, aLng, bLat, bLng);
  const roadKm = straight * 1.32;
  return {
    straightKm: +straight.toFixed(2),
    roadKm: +roadKm.toFixed(2),
    driveMin: Math.max(3, Math.round((roadKm / 30) * 60) + 2),
    scooterMin: Math.max(3, Math.round((roadKm / 36) * 60) + 1),
    transitMin:
      roadKm <= 1.1 ? Math.round((roadKm / 4.8) * 60) : Math.round((roadKm / 17) * 60) + 13,
    walkMin: Math.round((roadKm / 4.8) * 60),
  };
}

export function json(res, status, body) {
  res.status(status).setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "s-maxage=300, stale-while-revalidate=600");
  res.end(JSON.stringify(body));
}
