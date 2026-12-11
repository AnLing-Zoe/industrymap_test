
      "use strict";
      /* ============ 園區資料（北部・來源：商仲賈維斯產業地圖逐園區盤點） ============ */
      var PARK_BY_ID = {};
      function rebuildParkIndex(){ PARK_BY_ID = {}; PARKS.forEach(function(p){ PARK_BY_ID[p.id] = p; }); }

      /* ============ 分類 ============ */
      var CATS = {};
      var PARKS = [];
      var PRESETS = [];
      /* h = 建築高度(公尺，立體模型用・僅竹科), fp = 佔地大小 1~3, park = 所屬園區 */
      var SITES = [];
      /* ============ 狀態 ============ */
      var origin = { lat:24.77373, lng:121.00677, label:"竹科園區中心", isGPS:false, address:null, shortAddr:null, accuracy:null };
      var geoToken = 0;
      var activeCat = "全部";
      var activePark = "全部";
      var PAGE_SIZE = 10;
      var currentPage = 1;
      var selectedId = null;
      var mapHandle = null;
      var mapIndexById = {};
      function rebuildSiteIndex(){ mapIndexById = {}; SITES.forEach(function(s, i){ mapIndexById[s.id] = i; }); }
      /* 目前實際掛在地圖上的據點子集（跟著園區＋分類篩選走）與其索引對照 */
      var curMapSites = SITES.slice();
      var curIndexById = {};
      curMapSites.forEach(function(s, i){ curIndexById[s.id] = i; });

      /* ============ 工具 ============ */
      function $(id){ return document.getElementById(id); }
      function haversineKm(aLat, aLng, bLat, bLng){
        var R = 6371, dLat = (bLat - aLat) * Math.PI / 180, dLng = (bLng - aLng) * Math.PI / 180;
        var s = Math.sin(dLat/2) * Math.sin(dLat/2) +
                Math.cos(aLat * Math.PI/180) * Math.cos(bLat * Math.PI/180) *
                Math.sin(dLng/2) * Math.sin(dLng/2);
        return 2 * R * Math.asin(Math.sqrt(s));
      }
      function commute(site){
        var straight = haversineKm(origin.lat, origin.lng, site.lat, site.lng);
        var road = straight * 1.32;
        var drive = Math.max(3, Math.round(road / 30 * 60) + 2);
        var scooter = Math.max(3, Math.round(road / 36 * 60) + 1);
        var walk = Math.round(road / 4.8 * 60);
        var transit;
        if (road <= 1.1) transit = walk;
        else transit = Math.round(road / 17 * 60) + 13;
        /* km = 直線距離；roadKm = 預估道路距離（直線 × 繞路係數 1.32），
           畫面主要顯示 roadKm，才能跟 Google 導航的實際里程對照（導航里程是道路距離，不是直線）。 */
        return { km: straight, roadKm: road, drive: drive, scooter: scooter, transit: transit, walk: walk };
      }
      function fmtMin(m){
        if (m < 60) return m + " 分";
        var h = Math.floor(m / 60), r = m % 60;
        return r ? h + " 時 " + r + " 分" : h + " 小時";
      }
      function fmtKm(km){
        return km < 10 ? km.toFixed(1) + " km" : Math.round(km) + " km";
      }
      function placeRef(site){
        return { label: site.company + " " + site.site, venue: site.company,
                 address: site.addr, locality: site.city, region: "台灣",
                 lat: site.lat, lng: site.lng };
      }
      function dirUrl(site, mode){
        if (window.MapHelpers && MapHelpers.mapsDirectionsUrl){
          var u = MapHelpers.mapsDirectionsUrl(placeRef(site),
            { origin: { lat: origin.lat, lng: origin.lng }, travelmode: mode });
          if (u) return u;
        }
        return "https://www.google.com/maps/dir/?api=1&destination=" +
          encodeURIComponent(site.lat + "," + site.lng) + "&travelmode=" + mode +
          "&origin=" + origin.lat + "," + origin.lng;
      }
      function searchUrl(site){
        if (window.MapHelpers && MapHelpers.mapsSearchUrl){
          var u = MapHelpers.mapsSearchUrl(placeRef(site));
          if (u) return u;
        }
        return "https://www.google.com/maps/search/?api=1&query=" + site.lat + "," + site.lng;
      }
      function sortedSites(){
        return SITES.map(function(s){
          return { site: s, c: commute(s) };
        }).sort(function(a, b){ return a.c.km - b.c.km; });
      }
      function inPark(s){ return activePark === "全部" || s.park === activePark; }

      /* ============ 園區 chips + 總覽卡 ============ */
      function renderParkChips(){
        var wrap = $("parkChips"); wrap.innerHTML = "";
        var defs = [{ id:"全部", name:"全部園區" }].concat(PARKS.map(function(p){ return { id:p.id, name:p.short + "・" + p.name.replace("產業園區","").replace("科技園區","") }; }));
        defs.forEach(function(d){
          var b = document.createElement("button");
          b.type = "button"; b.className = "chip-btn" + (activePark === d.id ? " on" : "");
          b.textContent = d.id === "全部" ? "全部園區" : PARK_BY_ID[d.id].short;
          b.title = d.id === "全部" ? "全部園區" : PARK_BY_ID[d.id].name;
          b.addEventListener("click", function(){ setPark(d.id, true); });
          wrap.appendChild(b);
        });
        renderParkNote();
        renderParkGrid();
      }
      function renderParkNote(){
        var el = $("parkNote");
        if (activePark === "全部"){
          el.textContent = "竹科為逐棟據點；其他園區為代表企業。";
          return;
        }
        var p = PARK_BY_ID[activePark];
        el.textContent = p.name + "・" + p.city + "・" + p.area + "・名錄 " + p.firms + "・" + p.listed + "。";
      }
      /* 園區總覽卡只做外部連結：點了開原文（新分頁），不再當篩選用；篩選只留上方園區按鈕。 */
      function renderParkGrid(){
        var grid = $("parkGrid"); grid.innerHTML = "";
        PARKS.forEach(function(p){
          var card = document.createElement("a");
          card.className = "park-card";
          card.href = p.url;
          card.target = "_blank";
          card.rel = "noopener";
          card.innerHTML =
            '<span class="pc-top"><span class="pc-name">' + p.name + '</span><span class="pc-city">' + p.city + "</span></span>" +
            (p.detail ? '<span class="pc-badge">本頁細部據點・含立體模型</span>' : '<span class="pc-badge">代表企業據點</span>') +
            '<span class="pc-stats"><span>名錄 <b>' + p.firms + '</b></span><span>' + p.listed + '</span><span>' + p.area + "</span></span>" +
            '<span class="pc-comp">' + p.desc + "</span>" +
            '<span class="pc-link">原文（外部連結，新分頁）：' + p.urlLabel + "</span>";
          grid.appendChild(card);
        });
      }
      function setPark(id, rerender){
        activePark = id;
        currentPage = 1;
        renderParkChips();
        renderList();
        /* 地圖跟著篩選走：只留這個園區的圖標，畫面收斂到該園區上方。
           在立體檢視時選了竹科以外的園區，先切回地圖（立體模型只有竹科）。 */
        if (currentView === "3d" && id !== "全部" && id !== "hsinchu") switchView("map");
        syncMap();
      }

      /* ============ 出發點 ============ */
      function renderOriginChips(){
        var wrap = $("originChips"); wrap.innerHTML = "";
        PRESETS.forEach(function(p){
          var b = document.createElement("button");
          b.type = "button"; b.className = "chip-btn" + (origin.label === p.name ? " on" : "");
          b.textContent = p.name; b.style.minHeight = "36px";
          b.addEventListener("click", function(){
            if (p.id === "gps"){ requestLocation(true); return; }
            origin = { lat: p.lat, lng: p.lng, label: p.name, isGPS: false };
            currentPage = 1;
            setLocUI(false, "出發點：" + p.name);
            refresh();
          });
          wrap.appendChild(b);
        });
        var esc = function(t){ return String(t).replace(/[&<>"']/g, function(ch){
          return { "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[ch]; }); };
        var html = "目前出發點：<b>" + esc(origin.label) + "</b>" + (origin.isGPS ? "（裝置定位）" : "");
        if (origin.isGPS){
          if (origin.addrState === "failed"){
            html += '<span style="display:block;margin-top:4px;font-size:14px">你目前的位置：<b>已定位，但地址服務暫時查不到</b></span>' +
              '<span style="display:block;margin-top:2px;font-size:12px">距離仍是依你的實際位置計算，不受影響；網路恢復後可以再查一次地址。</span>' +
              '<button type="button" class="btn" id="addrRetryBtn" style="margin-top:7px;min-height:34px;padding:5px 12px;font-size:12.5px">重新查詢地址</button>';
          } else {
            html += '<span style="display:block;margin-top:4px;font-size:14px">你目前的位置：<b>' +
              (origin.address ? esc(origin.address) : "正在查詢最近的地址…") + "</b></span>" +
              '<span style="display:block;margin-top:2px;font-size:12px">以上是你所在位置最近可定位到的地址，距離就是從這個地址算起' +
              (origin.accuracy ? "・定位誤差約 ±" + Math.round(origin.accuracy) + " 公尺，誤差大時距離會跟著差一點" : "") +
              "</span>";
          }
        }
        $("originName").innerHTML = html;
        var retryBtn = $("addrRetryBtn");
        if (retryBtn) retryBtn.addEventListener("click", function(){
          if (!origin.isGPS) return;
          addrRetries = 0;
          var t = ++geoToken;
          origin.addrState = "loading"; origin.address = null;
          setLocUI(true, "已定位：重新查詢地址中…");
          renderOriginChips();
          resolveAddress(origin.lat, origin.lng, t);
        });
      }
      function setLocUI(ok, text){
        $("locDot").className = "loc-dot" + (ok ? " ok" : "");
        $("locText").textContent = text;
      }
      function requestLocation(manual){
        if (!("geolocation" in navigator)){
          setLocUI(false, "此裝置不支援定位");
          if (manual) origin = { lat:24.77373, lng:121.00677, label:"竹科園區中心", isGPS:false };
          refresh(); return;
        }
        setLocUI(false, "定位中…");
        navigator.geolocation.getCurrentPosition(function(pos){
          var token = ++geoToken;
          addrRetries = 0;
          origin = { lat: pos.coords.latitude, lng: pos.coords.longitude, label:"我的目前位置", isGPS:true,
                     address:null, shortAddr:null, addrState:"loading", accuracy: pos.coords.accuracy || null };
          setLocUI(true, "已定位：解析地址中…");
          currentPage = 1;
          refresh();
          resolveAddress(pos.coords.latitude, pos.coords.longitude, token);
        }, function(){
          setLocUI(false, "未取得定位，暫以竹科園區中心排序");
          if (!origin.isGPS) origin = { lat:24.77373, lng:121.00677, label:"竹科園區中心", isGPS:false };
          refresh();
        }, { enableHighAccuracy: true, timeout: 9000, maximumAge: 60000 });
      }
      /* 把 GPS 座標反查成「最近可定位到的地址」顯示出來，讓使用者一眼就知道距離是從哪個地址算起，
         而不是看不懂的經緯度座標。依序用三個免金鑰來源查，取最詳細（有門牌優先、其次路段）的結果：
         1) OpenStreetMap Nominatim（縣市＋區＋路＋門牌）2) ArcGIS World Geocoder（路段級）
         3) BigDataCloud（行政區級）。每個來源都有逾時，全部失敗會自動重試一次；
         還是查不到就誠實顯示「地址查詢失敗＋重試按鈕」，不再拿一句空泛的「目前位置附近」冒充地址。 */
      var addrRetries = 0;
      function fetchJsonT(url, ms){
        var ctrl = ("AbortController" in window) ? new AbortController() : null;
        var timer = ctrl ? setTimeout(function(){ ctrl.abort(); }, ms) : null;
        return fetch(url, ctrl ? { signal: ctrl.signal } : {}).then(function(r){
          if (timer) clearTimeout(timer);
          if (!r.ok) throw new Error("http " + r.status);
          return r.json();
        });
      }
      function joinAddr(parts){
        var out = [];
        parts.forEach(function(x){
          if (x && out.join("").indexOf(x) === -1) out.push(x);
        });
        return out.join("");
      }
      function normNum(n){ return String(n || "").replace(/號$/, ""); }
      function parseNominatim(d){
        var a = (d && d.address) || {};
        var city = a.city || a.county || a.state || "";
        /* 台灣地址的「區／鄉鎮市」在 OSM 是 town 或 city_district；suburb 是「里」，不能拿里當區 */
        var district = a.city_district || a.town || a.borough || a.suburb || a.village || "";
        var road = a.road || a.pedestrian || a.footway || "";
        var num = normNum(a.house_number);
        var full = joinAddr([city, district, road]) + (num ? num + "號" : "");
        if (!full && d && d.display_name)
          full = d.display_name.split(",").slice(0, 3).join("").replace(/\s+/g, "");
        if (!full) return null;
        var level = num ? 3 : (road ? 2 : 1);
        var short = (district && road) ? district + road + (num ? num + "號" : "") : full;
        return { full: full, short: short, level: level };
      }
      function parseArcGIS(d){
        var a = (d && d.address) || null;
        if (!a) return null;
        var city = a.Region || "";
        var district = a.City || "";
        var road = a.Address || "";
        var num = normNum(a.AddNum);
        var full = joinAddr([city, district, road]) + (num ? num + "號" : "");
        if (!full && a.Match_addr) full = String(a.Match_addr).split(",")[0].trim();
        if (!full) return null;
        var level = num ? 3 : (road ? 2 : 1);
        var short = (district && road) ? district + road + (num ? num + "號" : "") : full;
        return { full: full, short: short, level: level };
      }
      function parseBDC(d){
        if (!d) return null;
        var segs = [];
        [d.principalSubdivision, d.city, d.locality].forEach(function(x){
          if (x && segs.join("").indexOf(x) === -1) segs.push(x);
        });
        var street = "";
        if (d.localityInfo && d.localityInfo.administrative){
          var adm = d.localityInfo.administrative;
          for (var i = adm.length - 1; i >= 0; i--){
            if (adm[i].adminLevel >= 7 && adm[i].name && segs.join("").indexOf(adm[i].name) === -1){ street = adm[i].name; break; }
          }
        }
        var base = segs.join("");
        if (!base) return null;
        return { full: base + street, short: base + (street ? "・" + street : ""), level: street ? 2 : 1 };
      }
      function applyAddress(token, full, short){
        if (token !== geoToken || !origin.isGPS) return;
        origin.address = full; origin.shortAddr = short; origin.addrState = "ok";
        setLocUI(true, "已定位：" + (short || full));
        renderOriginChips();
        if (selectedId){ var keep = selectedId; selectSite(keep, false); }
      }
      function applyAddressFailed(token){
        if (token !== geoToken || !origin.isGPS) return;
        origin.address = null; origin.shortAddr = null; origin.addrState = "failed";
        setLocUI(true, "已定位・地址查詢失敗");
        renderOriginChips();
      }
      function resolveAddressDirect(lat, lng, token){
        var best = null;
        function consider(res){ if (res && (!best || res.level > best.level)) best = res; }
        function done(){
          if (token !== geoToken || !origin.isGPS) return;
          if (best){ applyAddress(token, best.full + "附近", best.short + "附近"); return; }
          if (addrRetries < 1){
            addrRetries++;
            setLocUI(true, "已定位：地址查詢重試中…");
            setTimeout(function(){ if (token === geoToken && origin.isGPS) resolveAddress(lat, lng, token); }, 2500);
            return;
          }
          applyAddressFailed(token);
        }
        fetchJsonT("https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=" + lat +
              "&lon=" + lng + "&zoom=18&addressdetails=1&accept-language=zh-Hant", 7000)
          .then(function(d){ consider(parseNominatim(d)); })
          .catch(function(){})
          .then(function(){
            if (best && best.level >= 2) return null;
            return fetchJsonT("https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/reverseGeocode?f=pjson&location=" +
                  lng + "," + lat + "&langCode=zh&outFields=*", 7000)
              .then(function(d){ consider(parseArcGIS(d)); })
              .catch(function(){});
          })
          .then(function(){
            if (best && best.level >= 2) return null;
            return fetchJsonT("https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=" + lat +
                  "&longitude=" + lng + "&localityLanguage=zh-Hant", 7000)
              .then(function(d){ consider(parseBDC(d)); })
              .catch(function(){});
          })
          .then(done, done);
      }


      /* 前端反查改走後端 /api/geocode（Vercel 上才有）；GitHub Pages 等靜態環境
         沒有 /api 時自動退回原本的三來源直連邏輯，兩邊都查不到就誠實回報失敗。 */
      function resolveAddress(lat, lng, token){
        fetchJsonT("/api/geocode?lat=" + lat + "&lng=" + lng, 7000)
          .then(function(d){
            if (d && d.ok && d.address){ applyAddress(token, d.address + "附近", (d.short || d.address) + "附近"); return true; }
            return false;
          })
          .catch(function(){ return false; })
          .then(function(usedApi){
            if (usedApi) return;
            if (token !== geoToken || !origin.isGPS) return;
            resolveAddressDirect(lat, lng, token);
          });
      }

      /* ============ 分類 chips ============ */
      function renderCatChips(){
        var wrap = $("catChips"); wrap.innerHTML = "";
        var names = ["全部"].concat(Object.keys(CATS));
        names.forEach(function(name){
          var b = document.createElement("button");
          b.type = "button"; b.className = "chip-btn" + (activeCat === name ? " on" : "");
          if (name !== "全部"){
            var d = document.createElement("span");
            d.className = "cdot"; d.style.background = CATS[name].color;
            b.appendChild(d);
          }
          b.appendChild(document.createTextNode(name === "全部" ? "全部公司" : name));
          b.addEventListener("click", function(){ activeCat = name; currentPage = 1; renderCatChips(); renderList(); syncMap(); });
          wrap.appendChild(b);
        });
      }

      /* ============ 最近公司列表（每頁 10 筆＋分頁） ============ */
      var rowById = {};
      function renderPager(total, totalPages){
        var pager = $("pager");
        if (!pager) return;
        pager.innerHTML = "";
        if (totalPages <= 1){ pager.hidden = true; return; }
        pager.hidden = false;
        function pageBtn(label, page, disabled, on){
          var b = document.createElement("button");
          b.type = "button"; b.className = "pager-btn" + (on ? " on" : "");
          b.textContent = label; b.disabled = !!disabled;
          b.addEventListener("click", function(){ currentPage = page; renderList(); });
          pager.appendChild(b);
        }
        pageBtn("上一頁", currentPage - 1, currentPage <= 1, false);
        var start = Math.max(1, Math.min(currentPage - 2, totalPages - 4));
        var end = Math.min(totalPages, start + 4);
        for (var p = start; p <= end; p++) pageBtn(String(p), p, false, p === currentPage);
        pageBtn("下一頁", currentPage + 1, currentPage >= totalPages, false);
        var info = document.createElement("span");
        info.className = "pager-info";
        info.textContent = "第 " + currentPage + " / " + totalPages + " 頁・共 " + total + " 個據點";
        pager.appendChild(info);
      }
      function renderList(){
        var list = $("placeList"); list.innerHTML = ""; rowById = {};
        var all = sortedSites();
        var rankById = {};
        all.forEach(function(r, i){ rankById[r.site.id] = i + 1; });
        var rows = all.filter(function(r){
          return inPark(r.site) && (activeCat === "全部" || r.site.cat === activeCat);
        });
        var totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
        if (currentPage > totalPages) currentPage = totalPages;
        if (currentPage < 1) currentPage = 1;
        var pageRows = rows.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
        $("listCount").textContent = "共 " + rows.length + " 個據點";
        var parkLabel = activePark === "全部" ? "" : "・" + PARK_BY_ID[activePark].short;
        $("listTitle").textContent = (activeCat === "全部" ? "離你最近的公司" : "離你最近的" + activeCat + "公司") + parkLabel;
        renderPager(rows.length, totalPages);
        pageRows.forEach(function(r){
          var s = r.site, c = r.c;
          var li = document.createElement("li");
          var btn = document.createElement("button");
          btn.type = "button";
          btn.className = "place-row" + (s.id === selectedId ? " map-selected" : "");
          btn.setAttribute("aria-label", s.company + " " + s.site);
          var pin = document.createElement("span");
          pin.className = "pin"; pin.style.setProperty("--pc", CATS[s.cat].color);
          pin.innerHTML = "<span>" + rankById[s.id] + "</span>";
          pin.title = "距離第 " + rankById[s.id] + " 近";
          var main = document.createElement("span"); main.className = "row-main";
          main.innerHTML =
            '<span class="row-name">' + s.company + ' <span class="site">' + s.site + "</span></span>" +
            '<span class="row-addr" style="display:block">' + s.city + s.addr + "</span>" +
            '<span class="row-tags"><span class="tag park">' + PARK_BY_ID[s.park].short + '</span><span class="tag" style="--pc:' + CATS[s.cat].color + '">' + s.cat + "</span>" +
            (s.note ? '<span class="tag soft">' + s.note + "</span>" : "") + "</span>";
          var meta = document.createElement("span"); meta.className = "row-meta";
          meta.innerHTML = '<span class="row-dist">' + fmtKm(c.roadKm) + "</span>" +
            '<span class="row-times" style="display:block">預估道路距離<br>開車 ' + fmtMin(c.drive) + "<br>公車 " + fmtMin(c.transit) + "</span>";
          btn.appendChild(pin); btn.appendChild(main); btn.appendChild(meta);
          btn.addEventListener("click", function(){ selectSite(s.id, true); });
          li.appendChild(btn); list.appendChild(li);
          rowById[s.id] = btn;
        });
        if (!rows.length){
          var li2 = document.createElement("li");
          li2.innerHTML = '<div style="font-size:13.5px;color:var(--muted);padding:10px 4px">這個園區目前沒有收錄此分類的代表企業，換個分類或園區試試。</div>';
          list.appendChild(li2);
        }
      }

      /* ============ 詳情卡 ============ */
      function selectSite(id, focusMap){
        selectedId = id;
        var s = SITES[mapIndexById[id]];
        var c = commute(s);
        Object.keys(rowById).forEach(function(k){
          rowById[k].classList.toggle("map-selected", k === id);
        });
        /* 點到特定企業時，地圖鏡頭要真的移動到該企業位置：函式庫的
           selectPlace 只換標記的選取狀態、不移動鏡頭，所以改走
           focusMapOnSelection 以 flyTo 移動鏡頭，不重建地圖。 */
        if (focusMap) focusMapOnSelection(s);
        $("dCat").textContent = s.cat;
        $("dCat").style.background = CATS[s.cat].color;
        $("dPark").textContent = PARK_BY_ID[s.park].name;
        $("dName").textContent = s.company;
        $("dSite").innerHTML = s.site + (s.note ? '<span class="badge-build">' + s.note + "</span>" : "");
        $("dAddr").textContent = s.city + s.addr;
        $("dDist").textContent = fmtKm(c.roadKm);
        $("dFrom").textContent = "預估道路距離（直線 " + fmtKm(c.km) + "）";
        var modes = [
          { lb:"開車", tm: c.drive },
          { lb:"機車", tm: c.scooter },
          { lb:"大眾運輸", tm: c.transit },
          { lb:"步行", tm: c.walk }
        ];
        $("modeGrid").innerHTML = modes.map(function(m){
          return '<div class="mode-cell"><div class="lb">' + m.lb + '</div><div class="tm">' + fmtMin(m.tm) + "</div></div>";
        }).join("");
        $("dDrive").href = dirUrl(s, "driving");
        $("dTransit").href = dirUrl(s, "transit");
        $("dView").href = searchUrl(s);
        $("dNote").textContent = "預估道路距離（直線 × 1.32）。導航以 Google 地圖即時路況為準。";
        $("detailCard").hidden = false;
        if (window.__isoSelect) window.__isoSelect(id);
      }
      $("detailClose").addEventListener("click", function(){
        $("detailCard").hidden = true; selectedId = null;
        Object.keys(rowById).forEach(function(k){ rowById[k].classList.remove("map-selected"); });
        if (window.__isoSelect) window.__isoSelect(null);
      });

      function refresh(){
        renderOriginChips(); renderList();
        if (selectedId){
          var keep = selectedId; selectSite(keep, false);
        }
        if (window.__isoDraw) window.__isoDraw();
      }

      /* ============ 搜尋：下拉最近 5 筆 ============ */
      var searchInput = $("searchInput"), dropdown = $("dropdown"), ddItems = [], ddActive = -1;
      function siteMatches(s, q){
        var hay = (s.company + " " + s.en + " " + s.site + " " + s.addr + " " + s.cat + " " + s.city + " " + PARK_BY_ID[s.park].name).toLowerCase();
        return q.split(/\s+/).every(function(t){ return hay.indexOf(t) !== -1; });
      }
      function renderDropdown(){
        var q = searchInput.value.trim().toLowerCase();
        $("searchClear").style.display = q ? "block" : "none";
        if (!q){ dropdown.hidden = true; ddItems = []; return; }
        var hits = sortedSites().filter(function(r){ return siteMatches(r.site, q); }).slice(0, 5);
        ddItems = hits; ddActive = hits.length ? 0 : -1;
        if (!hits.length){
          dropdown.innerHTML = '<div class="dd-empty">找不到符合「' + searchInput.value.trim() + '」的公司，試試：聯發科、台積電、台達電、欣興、研華、健鼎。</div>';
          dropdown.hidden = false; return;
        }
        var total = sortedSites().filter(function(r){ return siteMatches(r.site, q); }).length;
        var html = '<div class="dd-head">離你最近的 ' + hits.length + ' 筆結果（共 ' + total + ' 筆）</div>';
        hits.forEach(function(r, i){
          var s = r.site;
          html += '<button type="button" class="dd-item' + (i === ddActive ? " active" : "") + '" data-id="' + s.id + '">' +
            '<span class="dd-rank" style="background:' + CATS[s.cat].color + '">' + (i + 1) + "</span>" +
            '<span class="dd-main"><span class="dd-name">' + s.company + " " + s.site + "・" + PARK_BY_ID[s.park].short + "</span>" +
            '<span class="dd-addr" style="display:block">' + s.city + s.addr + "</span></span>" +
            '<span class="dd-meta"><b>' + fmtKm(r.c.roadKm) + "</b>開車 " + fmtMin(r.c.drive) + "</span></button>";
        });
        dropdown.innerHTML = html;
        dropdown.hidden = false;
        Array.prototype.forEach.call(dropdown.querySelectorAll(".dd-item"), function(el){
          el.addEventListener("click", function(){
            pickSearch(el.getAttribute("data-id"));
          });
        });
      }
      function pickSearch(id){
        dropdown.hidden = true;
        switchView("map");
        /* 搜到的公司若被目前篩選擋在地圖外，先把篩選切到它所屬園區，地圖才帶得到它 */
        if (curIndexById[id] === undefined){
          var s0 = SITES[mapIndexById[id]];
          if (s0){
            activePark = s0.park;
            if (activeCat !== "全部" && s0.cat !== activeCat) activeCat = "全部";
            currentPage = 1;
            renderParkChips(); renderCatChips(); renderList(); syncMap();
          }
        }
        selectSite(id, true);
        /* 不把列表捲回該列：鏡頭聚焦到該企業才是重點，該列在列表中仍會保持標示 */
        searchInput.blur();
      }
      searchInput.addEventListener("input", renderDropdown);
      searchInput.addEventListener("focus", renderDropdown);
      searchInput.addEventListener("keydown", function(e){
        if (dropdown.hidden) return;
        if (e.key === "ArrowDown" || e.key === "ArrowUp"){
          e.preventDefault();
          if (!ddItems.length) return;
          ddActive = (ddActive + (e.key === "ArrowDown" ? 1 : -1) + ddItems.length) % ddItems.length;
          Array.prototype.forEach.call(dropdown.querySelectorAll(".dd-item"), function(el, i){
            el.classList.toggle("active", i === ddActive);
          });
        } else if (e.key === "Enter"){
          if (ddItems.length && ddActive >= 0) pickSearch(ddItems[ddActive].site.id);
        } else if (e.key === "Escape"){
          dropdown.hidden = true;
        }
      });
      document.addEventListener("click", function(e){
        if (!e.target.closest(".search-wrap")) dropdown.hidden = true;
      });
      $("searchClear").addEventListener("click", function(){
        searchInput.value = ""; renderDropdown(); searchInput.focus();
      });
      $("relocateBtn").addEventListener("click", function(){ requestLocation(true); });

      /* ============ 檢視切換與圖層 ============ */
      var currentView = "map", mapFailed = false, mapDismissed = false;
      function applyLayers(){
        var is3d = currentView === "3d";
        var cv = $("isoCanvas"), hint = document.querySelector(".iso-hint");
        if (cv) cv.style.display = is3d ? "block" : "none";
        if (hint) hint.style.display = is3d ? "block" : "none";
        if (is3d){
          $("map").style.display = "none";
          $("mapFallback").style.display = "none";
          $("fallbackNote").hidden = true;
          return;
        }
        if (mapFailed){
          $("map").style.display = "none";
          $("mapFallback").style.display = "block";
          $("fallbackNote").hidden = false;
        } else if (mapDismissed){
          $("map").style.display = "block";
          $("mapFallback").style.display = "none";
          $("fallbackNote").hidden = true;
        } else {
          $("map").style.display = "block";
          $("mapFallback").style.display = "block";
          $("fallbackNote").hidden = true;
        }
      }
      function switchView(v){
        currentView = v;
        var is3d = v === "3d";
        $("stage").classList.toggle("view-3d", is3d);
        $("tabMap").classList.toggle("on", !is3d);
        $("tab3d").classList.toggle("on", is3d);
        applyLayers();
        updateMapBadge();
        if (is3d && window.__isoDraw){
          window.__isoDraw();
          requestAnimationFrame(function(){ window.__isoDraw(); });
        }
      }
      $("tabMap").addEventListener("click", function(){ switchView("map"); });
      $("tab3d").addEventListener("click", function(){ switchView("3d"); });

      /* ============ 互動地圖（跟著篩選動態重掛） ============ */
      function showFallback(){
        mapFailed = true;
        applyLayers();
        var b = $("mapBadge"); if (b) b.hidden = true;
      }
      var mapEmptyCombo = false;
      function filteredMapSites(){
        var rows = SITES.filter(function(s){
          return inPark(s) && (activeCat === "全部" || s.cat === activeCat);
        });
        mapEmptyCombo = false;
        if (!rows.length){
          /* 園區＋分類交集是空的：地圖退回只看園區（避免變成全世界視角），
             但徽章必須明說這個分類在該園區沒有據點，不能假裝還在篩選。 */
          mapEmptyCombo = activeCat !== "全部";
          rows = SITES.filter(function(s){ return inPark(s); });
        }
        return rows;
      }
      function updateMapBadge(){
        var badge = $("mapBadge");
        if (!badge) return;
        if (currentView === "3d" || mapFailed){ badge.hidden = true; return; }
        var parkName = activePark === "全部" ? "全部園區" : PARK_BY_ID[activePark].name;
        if (mapEmptyCombo){
          badge.innerHTML = "地圖顯示：" + parkName + " <span>（" + activeCat + " 在此範圍無收錄據點，顯示全部 " + curMapSites.length + " 個據點）</span>";
        } else {
          var scope = parkName;
          if (activeCat !== "全部") scope += "・" + activeCat;
          badge.innerHTML = "地圖顯示：" + scope + " <span>・" + curMapSites.length + " 個據點</span>";
        }
        badge.hidden = false;
      }
      function mountDynamicMap(focusSite){
        if (!window.MapHelpers){ showFallback(); return; }  /* MapLibre 載入由 assets/map.js 內部等候，見 mountMap */
        if (mapHandle){ try { mapHandle.destroy(); } catch(e){} mapHandle = null; }
        curMapSites = filteredMapSites();
        curIndexById = {};
        curMapSites.forEach(function(s, i){ curIndexById[s.id] = i; });
        var places = curMapSites.map(function(s){ return placeRef(s); });
        var mapOpts = {
            places: places,
            baseStyle: "light",
            marker: function(place, index, selected){
              var s = curMapSites[index];
              if (!s) return '<div class="pin"><span></span></div>';
              return '<div class="pin' + (selected ? " pin--on" : "") + '" style="--pc:' +
                CATS[s.cat].color + '"><span></span></div>';
            },
            onSelectPlace: function(index){
              if (index === null || index === undefined){
                $("detailCard").hidden = true; selectedId = null;
                Object.keys(rowById).forEach(function(k){ rowById[k].classList.remove("map-selected"); });
                return;
              }
              var s = curMapSites[index];
              if (!s) return;
              /* 點地圖上的標記也要把鏡頭聚焦到該企業，而不是只有詳情卡跳出來 */
              selectSite(s.id, true);
            }
          };
          /* 有指定 focusSite 時改用 center＋zoom 掛載：函式庫收到 center 就不會
             fitBounds 全部據點，鏡頭會停在該企業位置並放大到街道層級（zoom 15），
             其他篩選內的標記仍保留在地圖上。 */
          if (focusSite && curIndexById[focusSite.id] !== undefined){
            mapOpts.center = { lat: focusSite.lat, lng: focusSite.lng };
            mapOpts.zoom = 15;
          }
        try {
          mapHandle = MapHelpers.mountMap($("map"), mapOpts, showFallback);
          if (!mapHandle){ showFallback(); return; }
          /* 未指定 focusSite 時，掛載時函式庫會自動 fitBounds 到這批據點 → 畫面收斂到篩選的園區上方；有 focusSite 時則置中在該企業（見上方 center 設定） */
          if (selectedId && curIndexById[selectedId] !== undefined){
            var idx = curIndexById[selectedId];
            setTimeout(function(){ if (mapHandle) try { mapHandle.selectPlace(idx); } catch(e){} }, 700);
          }
          if (!mapDismissed){
            setTimeout(function(){
              mapDismissed = true;
              applyLayers();
            }, 1800);
          }
          updateMapBadge();
        } catch(e){ showFallback(); }
      }
      var syncMapTimer = null;
      var focusTimer = null;
      /* 把地圖鏡頭聚焦到被點選的企業：地圖已經掛好時只移動鏡頭、絕對不重建。
         舊寫法每次聚焦都 destroy 後重新掛載（重新載 style、重掛標記），
         標記常在重建後出不來，放大後畫面內一顆標記都沒有。
         只有地圖還沒掛好、或該企業不在目前篩選的地圖據點內時，
         才退回 mountDynamicMap 重掛。 */
      function focusMapOnSelection(site){
        if (mapFailed || !site) return;
        if (currentView === "3d") switchView("map");
        if (syncMapTimer){ clearTimeout(syncMapTimer); syncMapTimer = null; }
        if (focusTimer) clearTimeout(focusTimer);
        focusTimer = setTimeout(function(){
          focusTimer = null;
          var idx = curIndexById[site.id];
          if (mapHandle && typeof mapHandle.focusPlace === "function" && idx !== undefined){
            try { mapHandle.focusPlace(idx, 15); }
            catch (e){ mountDynamicMap(site); }
          } else {
            mountDynamicMap(site);
          }
          ensureStageVisible();
        }, 80);
      }
      /* 手機版地圖在頁面最上方：從下方列表點公司時，先把地圖捲回畫面內，
         聚焦了才看得到。桌機地圖本來就一直在畫面內，不會觸發捲動。 */
      function ensureStageVisible(){
        var st = $("stage");
        if (!st || !st.getBoundingClientRect) return;
        var r = st.getBoundingClientRect();
        if (r.bottom < 0 || r.top > window.innerHeight){
          st.scrollIntoView({ block: "start", behavior: "smooth" });
        }
      }
      function syncMap(){
        if (mapFailed) return;
        if (focusTimer){ clearTimeout(focusTimer); focusTimer = null; }
        if (syncMapTimer) clearTimeout(syncMapTimer);
        syncMapTimer = setTimeout(function(){ mountDynamicMap(); }, 60);
      }
      function initMap(){
        mountDynamicMap();
      }

      /* ============ 啟動 ============
         資料優先走 <script src="./data/data.js"> 注入的 window.APP_DATA
         （script 標籤載入正常；fetch 在部分瀏覽器環境會被擋，導致整個
         列表掛掉）。只有 APP_DATA 不存在時，才退回 fetch data/*.json。 */
      async function boot(){
        try {
          if (window.APP_DATA && window.APP_DATA.companies && window.APP_DATA.parks){
            SITES = window.APP_DATA.companies; PARKS = window.APP_DATA.parks;
            CATS = window.APP_DATA.categories; PRESETS = window.APP_DATA.presets;
          } else {
            var files = ["data/companies.json", "data/parks.json",
                         "data/categories.json", "data/presets.json"];
            var res = await Promise.all(files.map(function(f){
              return fetch(f).then(function(r){
                if (!r.ok) throw new Error(f + " 回應 " + r.status);
                return r.json().catch(function(err){
                  throw new Error(f + " 解析失敗：" + err.message);
                });
              }).catch(function(err){
                throw new Error(f + " 載入失敗：" + err.message);
              });
            }));
            SITES = res[0]; PARKS = res[1]; CATS = res[2]; PRESETS = res[3];
          }
          rebuildParkIndex(); rebuildSiteIndex();
          curMapSites = SITES.slice();
          curIndexById = {}; curMapSites.forEach(function(s, i){ curIndexById[s.id] = i; });
        } catch (e) {
          var msg = (e && e.message) ? e.message : String(e);
          document.getElementById("placeList").innerHTML =
            '<li><div style="font-size:13.5px;color:var(--muted);padding:10px 4px">公司資料載入失敗：' +
            msg.replace(/</g, "&lt;") +
            '。請截圖回報此訊息。</div></li>';
          console.error(e);
          return;
        }
        renderParkChips();
        renderCatChips();
        renderOriginChips();
        renderList();
        initMap();
        requestLocation(false);
      }
      boot();
