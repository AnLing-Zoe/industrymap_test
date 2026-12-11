"use strict";
/* ============ 地圖層：公開 MapLibre GL（CDN）＋ OpenFreeMap 圖磚 ============
   原本的 HatchMaps 是 Meta 內部地圖函式庫（圖磚走 fbcdn），搬到 GitHub Pages /
   Vercel 這種外部 hosting 會載不到圖磚，所以改走公開的 MapLibre + OpenFreeMap。
   這裡提供跟原本 app.js 預期相同介面的 window.MapHelpers：
   mountMap(container, options, onUnavailable) -> { destroy(), selectPlace(i) }
   options: { places:[{label,venue,address,locality,region,lat,lng}], baseStyle,
              marker(place,index,selected)->HTML, onSelectPlace(index|null),
              center:{lat,lng}, zoom } */
(function () {
  var STYLE_URL = "https://tiles.openfreemap.org/styles/liberty";

  /* ---- Google 地圖連結（原本 MapHelpers 的邏輯，原樣移植） ---- */
  function alreadySaid(haystack, needle) {
    var esc = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp("(^|[^a-z0-9])" + esc + "([^a-z0-9]|$)", "i").test(haystack);
  }
  function placeQuery(place) {
    var parts = [];
    [place.venue || place.label, place.address, place.locality, place.region, place.country]
      .forEach(function (raw) {
        var v = (raw || "").trim();
        if (!v || alreadySaid(parts.join(", "), v)) return;
        parts.push(v);
      });
    return parts.join(", ");
  }
  function placeTarget(place) {
    var name = (place.venue || place.label || "").trim();
    var hasLocator = Boolean((place.address && place.address.trim()) || (place.locality && place.locality.trim()));
    if (name && hasLocator) return placeQuery(place);
    if (typeof place.lat === "number" && typeof place.lng === "number") return place.lat + "," + place.lng;
    return placeQuery(place);
  }
  function isCoordPair(v) { return /^-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?$/.test(v.trim()); }
  function mapsUrl(base, params) {
    var q = Object.keys(params).filter(function (k) { return params[k]; }).map(function (k) {
      var v = String(params[k]).trim();
      return encodeURIComponent(k) + "=" + (isCoordPair(v) ? v : encodeURIComponent(v));
    }).join("&");
    return base + "?" + q;
  }
  function mapsSearchUrl(place) {
    var q = placeTarget(place);
    return q ? mapsUrl("https://www.google.com/maps/search/", { api: "1", query: q }) : null;
  }
  function mapsDirectionsUrl(dest, options) {
    options = options || {};
    return mapsUrl("https://www.google.com/maps/dir/", {
      api: "1",
      destination: placeTarget(dest),
      origin: options.origin ? options.origin.lat + "," + options.origin.lng : undefined,
      travelmode: options.travelmode
    });
  }

  /* ---- 等 MapLibre CDN 載入（unpkg 失敗時 index.html 會改載 jsdelivr） ---- */
  function waitMapLibre(cb, fail) {
    var tries = 0;
    (function tick() {
      if (window.maplibregl && window.maplibregl.Map) return cb();
      if (++tries > 60) return fail();
      setTimeout(tick, 100);
    })();
  }

  function mountMap(container, options, onUnavailable) {
    var failed = false;
    function failOnce() {
      if (failed) return; failed = true;
      try { onUnavailable(); } catch (e) {}
    }
    if (!container) { failOnce(); return null; }
    /* 注意：以下宣告必須放在 waitMapLibre 之前。MapLibre 已載入時，
       waitMapLibre 會同步執行 createMap；若宣告寫在它後面，
       `var map = null` 會在 createMap 之後執行，把剛建好的地圖蓋回 null，
       造成篩選重掛後標記掛不上、focusPlace 永遠排隊（2026-12-11 實測抓到的 bug）。 */
    var map = null, markers = [], selectedIndex = null, markerClickedAt = 0, loaded = false;
    /* 聚焦目標還沒辦法執行時（地圖尚未建立或 style 還沒 load）先記下來，
       等 load 完成後再執行一次，避免聚焦請求在地圖就緒前被丟掉。 */
    var pendingFocus = null;
    waitMapLibre(function () {
      try { createMap(); } catch (e) { failOnce(); }
    }, failOnce);
    function createMap() {
      var places = options.places || [];
      var opts = {
        container: container,
        style: STYLE_URL,
        attributionControl: true,
        cooperativeGestures: false
      };
      if (options.center) {
        opts.center = [options.center.lng, options.center.lat];
        opts.zoom = options.zoom || 15;
      } else if (places.length) {
        var b = new window.maplibregl.LngLatBounds();
        places.forEach(function (p) { b.extend([p.lng, p.lat]); });
        opts.bounds = b; opts.fitBoundsOptions = { padding: 48, maxZoom: 14 };
      } else {
        opts.center = [121.01, 24.78]; opts.zoom = 12;
      }
      map = new window.maplibregl.Map(opts);
      map.addControl(new window.maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
      var loadTimer = setTimeout(function () { if (!loaded) failOnce(); }, 15000);
      map.on("load", function () {
        loaded = true; clearTimeout(loadTimer);
        addBuildings3D();
        buildMarkers();
        /* 地圖就緒後補做先前排隊的聚焦（focusPlace 在未就緒時記下的目標） */
        if (pendingFocus) {
          var pf = pendingFocus; pendingFocus = null;
          focusPlace(pf.index, pf.zoom);
        }
      });
      map.on("error", function (e) {
        if (!loaded && e && e.error && (e.error.status === 404 || e.error.status === 403)) failOnce();
      });
      /* 點地圖空白處 = 取消選取（原本 HatchMaps 的行為）；點標記時不觸發 */
      map.on("click", function () {
        if (Date.now() - markerClickedAt < 300) return;
        if (options.onSelectPlace) options.onSelectPlace(null);
      });
    }
    function addBuildings3D() {
      try {
        var style = map.getStyle();
        if (!style || !style.sources) return;
        var srcId = Object.keys(style.sources).find(function (id) {
          return style.sources[id] && style.sources[id].type === "vector";
        });
        if (!srcId || map.getLayer("buildings-3d")) return;
        var layers = style.layers || [];
        var before = null;
        for (var i = 0; i < layers.length; i++) {
          if (layers[i].type === "symbol") { before = layers[i].id; break; }
        }
        map.addLayer({
          id: "buildings-3d", type: "fill-extrusion", source: srcId, "source-layer": "building",
          minzoom: 14,
          paint: {
            "fill-extrusion-color": "#aebfc9",
            "fill-extrusion-opacity": 0.75,
            "fill-extrusion-height": ["coalesce", ["get", "render_height"], 10],
            "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
            "fill-extrusion-vertical-gradient": true
          }
        }, before || undefined);
      } catch (e) { /* 3D 建築是加分項，失敗不影響地圖 */ }
    }
    function buildMarkers() {
      var places = options.places || [];
      places.forEach(function (place, index) {
        var el = document.createElement("div");
        el.className = "map-marker";
        el.innerHTML = options.marker ? options.marker(place, index, false) : '<div class="pin"><span></span></div>';
        el.addEventListener("click", function (ev) {
          ev.stopPropagation();
          markerClickedAt = Date.now();
          if (options.onSelectPlace) options.onSelectPlace(index);
        });
        var m = new window.maplibregl.Marker({ element: el, anchor: "bottom" })
          .setLngLat([place.lng, place.lat]).addTo(map);
        markers.push({ marker: m, el: el });
      });
      if (selectedIndex !== null) applySelected();
    }
    function applySelected() {
      markers.forEach(function (m, i) {
        var pin = m.el.querySelector(".pin");
        if (pin) pin.classList.toggle("pin--on", i === selectedIndex);
        m.el.classList.toggle("map-marker--on", i === selectedIndex);
      });
    }
    /* 把鏡頭移到指定據點並放大，絕對不 destroy/重建地圖：
       重建會重新載 style、重掛全部標記，標記常在重建後出不來。
       地圖還沒就緒時先把目標排隊，等 load 完成後再執行。 */
    function focusPlace(index, zoom) {
      var places = options.places || [];
      if (index === null || index === undefined || index < 0 || index >= places.length) return false;
      selectedIndex = index;
      applySelected();
      if (!map || !loaded) { pendingFocus = { index: index, zoom: zoom || 15 }; return false; }
      var p = places[index];
      var center = [p.lng, p.lat];
      var z = zoom || 15;
      try {
        if (typeof map.flyTo === "function") map.flyTo({ center: center, zoom: z, essential: true });
        else if (typeof map.easeTo === "function") map.easeTo({ center: center, zoom: z });
        else { map.setCenter(center); map.setZoom(z); }
      } catch (e) {
        try { map.setCenter(center); map.setZoom(z); } catch (e2) {}
      }
      return true;
    }
    return {
      destroy: function () {
        try { if (map) map.remove(); } catch (e) {}
        map = null; markers = []; pendingFocus = null;
        if (container) container.innerHTML = "";
      },
      selectPlace: function (index) {
        selectedIndex = (index === null || index === undefined) ? null : index;
        applySelected();
      },
      focusPlace: focusPlace
    };
  }

  window.MapHelpers = {
    mountMap: mountMap,
    mapsDirectionsUrl: mapsDirectionsUrl,
    mapsSearchUrl: mapsSearchUrl
  };
})();
