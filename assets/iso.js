
      "use strict";
      /* ============ 立體園區：等角投影建築模型（Canvas・僅竹科本區） ============ */
      (function(){
        var canvas = document.getElementById("isoCanvas");
        var ctx = canvas.getContext("2d");
        var CENTER = { lat: 24.7748, lng: 121.0095 };
        var az = -0.62;
        var dragging = false, dragMoved = 0, lastX = 0;
        var hoverId = null;
        var projected = [];

        function toXY(lat, lng){
          var x = (lng - CENTER.lng) * 111320 * Math.cos(CENTER.lat * Math.PI / 180);
          var y = (lat - CENTER.lat) * 110540;
          return { x: x, y: y };
        }
        function project(x, y, z, W, H, scale){
          var rx = x * Math.cos(az) - y * Math.sin(az);
          var ry = x * Math.sin(az) + y * Math.cos(az);
          return { x: W / 2 + rx * scale, y: H * 0.60 + ry * scale * 0.5 - z * scale, depth: ry };
        }
        function siteById(id){
          for (var i = 0; i < SITES.length; i++) if (SITES[i].id === id) return SITES[i];
          return null;
        }
        function draw(){
          var stage = document.getElementById("stage");
          if (!stage.classList.contains("view-3d")) return;
          var dpr = Math.min(window.devicePixelRatio || 1, 2);
          var W = canvas.clientWidth, H = canvas.clientHeight;
          if (!W || !H) return;
          if (canvas.width !== W * dpr){ canvas.width = W * dpr; canvas.height = H * dpr; }
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          var dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
          ctx.clearRect(0, 0, W, H);
          ctx.fillStyle = dark ? "#101c26" : "#dbe5ec";
          ctx.fillRect(0, 0, W, H);

          var parkSites = SITES.filter(function(s){ return s.park === "hsinchu" && s.lat < 24.79 && s.lng < 121.03; });
          var scale = Math.min(W, H) / 4600;

          var gx = 2600, gy = 2100;
          var corners = [
            project(-gx, -gy, 0, W, H, scale), project(gx, -gy, 0, W, H, scale),
            project(gx, gy, 0, W, H, scale), project(-gx, gy, 0, W, H, scale)
          ];
          ctx.beginPath();
          corners.forEach(function(p, i){ i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); });
          ctx.closePath();
          ctx.fillStyle = dark ? "#182833" : "#c3d5c2";
          ctx.fill();
          ctx.strokeStyle = dark ? "#2b4256" : "#9db8a4";
          ctx.lineWidth = 1; ctx.stroke();
          ctx.strokeStyle = dark ? "rgba(120,160,190,.14)" : "rgba(90,120,95,.20)";
          for (var g = -2400; g <= 2400; g += 400){
            var a = project(g, -gy, 0, W, H, scale), b = project(g, gy, 0, W, H, scale);
            ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
            var c2 = project(-gx, g * gy / 2600, 0, W, H, scale), d2 = project(gx, g * gy / 2600, 0, W, H, scale);
            ctx.beginPath(); ctx.moveTo(c2.x, c2.y); ctx.lineTo(d2.x, d2.y); ctx.stroke();
          }
          var lp = project(-gx + 120, -gy + 60, 0, W, H, scale);
          ctx.fillStyle = dark ? "#7e97a9" : "#5d7180";
          ctx.font = "700 12px 'Noto Sans TC', sans-serif";
          ctx.fillText("新竹科學園區・本區", lp.x, lp.y);

          var items = parkSites.map(function(s){
            var p = toXY(s.lat, s.lng);
            var base = project(p.x, p.y, 0, W, H, scale);
            return { site: s, p: p, depth: base.depth };
          }).sort(function(a, b){ return a.depth - b.depth; });

          projected = [];
          items.forEach(function(it){
            var s = it.site, p = it.p;
            var half = (s.fp === 3 ? 95 : s.fp === 2 ? 62 : 42);
            var hPx = s.h * 3.4;
            var c = [[-half,-half],[half,-half],[half,half],[-half,half]];
            var basePts = c.map(function(o){ return project(p.x + o[0], p.y + o[1], 0, W, H, scale); });
            var topPts = c.map(function(o){ return project(p.x + o[0], p.y + o[1], hPx, W, H, scale); });
            var col = CATS[s.cat].color;
            var isSel = s.id === selectedId, isHov = s.id === hoverId;
            var dim = (activeCat !== "全部" && s.cat !== activeCat) ? 0.25 : 1;
            ctx.globalAlpha = dim;
            function face(idxArr, shade){
              ctx.beginPath();
              idxArr.forEach(function(pt, i){ i ? ctx.lineTo(pt.x, pt.y) : ctx.moveTo(pt.x, pt.y); });
              ctx.closePath();
              ctx.fillStyle = shade; ctx.fill();
            }
            var left = shadeColor(col, -28), right = shadeColor(col, -48), top = shadeColor(col, 16);
            face([basePts[1], basePts[2], topPts[2], topPts[1]], right);
            face([basePts[2], basePts[3], topPts[3], topPts[2]], left);
            face(topPts, top);
            if (isSel || isHov){
              ctx.beginPath();
              topPts.forEach(function(pt, i){ i ? ctx.lineTo(pt.x, pt.y) : ctx.moveTo(pt.x, pt.y); });
              ctx.closePath();
              ctx.strokeStyle = isSel ? "#ffb020" : "#ffffff";
              ctx.lineWidth = isSel ? 3 : 2; ctx.stroke();
            }
            ctx.globalAlpha = 1;
            var tc = project(p.x, p.y, hPx, W, H, scale);
            projected.push({ site: s, x: tc.x, y: tc.y, baseY: basePts[2].y, half: half * scale });
          });

          var op = toXY(origin.lat, origin.lng);
          var oGround = project(op.x, op.y, 0, W, H, scale);
          if (selectedId){
            var sel = siteById(selectedId);
            if (sel && sel.park === "hsinchu" && sel.lat < 24.79 && sel.lng < 121.03){
              var sp = toXY(sel.lat, sel.lng);
              var sGround = project(sp.x, sp.y, 0, W, H, scale);
              ctx.beginPath(); ctx.setLineDash([6, 5]);
              ctx.moveTo(oGround.x, oGround.y); ctx.lineTo(sGround.x, sGround.y);
              ctx.strokeStyle = "#0b5fa5"; ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]);
            }
          }
          ctx.beginPath(); ctx.arc(oGround.x, oGround.y, 8, 0, Math.PI * 2);
          ctx.fillStyle = "#0b5fa5"; ctx.fill();
          ctx.lineWidth = 3; ctx.strokeStyle = "#fff"; ctx.stroke();
          ctx.beginPath(); ctx.arc(oGround.x, oGround.y, 3, 0, Math.PI * 2);
          ctx.fillStyle = "#fff"; ctx.fill();
          ctx.font = "700 11.5px 'Noto Sans TC', sans-serif";
          ctx.fillStyle = dark ? "#cfe2ef" : "#15242f";
          ctx.fillText("你：" + origin.label, oGround.x + 12, oGround.y + 4);

          var near = sortedSites().filter(function(r){ return r.site.park === "hsinchu"; }).slice(0, 6).map(function(r){ return r.site.id; });
          projected.forEach(function(pr){
            if (pr.site.id !== selectedId && pr.site.id !== hoverId && near.indexOf(pr.site.id) === -1) return;
            var label = pr.site.company;
            ctx.font = "700 12px 'Noto Sans TC', sans-serif";
            var w = ctx.measureText(label).width + 12;
            var x = pr.x - w / 2, y = pr.y - 30;
            ctx.fillStyle = pr.site.id === selectedId ? "#ffb020" : (dark ? "rgba(16,28,38,.92)" : "rgba(255,255,255,.94)");
            roundRect(x, y, w, 20, 6); ctx.fill();
            ctx.fillStyle = pr.site.id === selectedId ? "#231a00" : (dark ? "#e9f1f6" : "#15242f");
            ctx.textAlign = "center";
            ctx.fillText(label, pr.x, y + 14);
            ctx.textAlign = "left";
          });
        }
        function roundRect(x, y, w, h, r){
          ctx.beginPath();
          ctx.moveTo(x + r, y);
          ctx.arcTo(x + w, y, x + w, y + h, r);
          ctx.arcTo(x + w, y + h, x, y + h, r);
          ctx.arcTo(x, y + h, x, y, r);
          ctx.arcTo(x, y, x + w, y, r);
          ctx.closePath();
        }
        function shadeColor(hex, amt){
          var n = parseInt(hex.slice(1), 16);
          var r = Math.max(0, Math.min(255, (n >> 16) + amt));
          var g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amt));
          var b = Math.max(0, Math.min(255, (n & 255) + amt));
          return "rgb(" + r + "," + g + "," + b + ")";
        }
        function hitTest(mx, my){
          var best = null, bestD = 1e9;
          projected.forEach(function(pr){
            var dx = mx - pr.x, dy = my - (pr.y + (pr.baseY - pr.y) / 2);
            var d = Math.sqrt(dx * dx + dy * dy * 2.2);
            var r = Math.max(26, pr.half * 1.5);
            if (d < r && d < bestD){ bestD = d; best = pr.site.id; }
          });
          return best;
        }
        function evPos(e){
          var r = canvas.getBoundingClientRect();
          return { x: e.clientX - r.left, y: e.clientY - r.top };
        }
        canvas.addEventListener("pointerdown", function(e){
          dragging = true; dragMoved = 0; lastX = e.clientX;
          canvas.setPointerCapture(e.pointerId);
        });
        canvas.addEventListener("pointermove", function(e){
          var p = evPos(e);
          if (dragging){
            var dx = e.clientX - lastX; lastX = e.clientX;
            dragMoved += Math.abs(dx);
            if (dragMoved > 4){ az += dx * 0.006; draw(); }
          } else {
            var id = hitTest(p.x, p.y);
            if (id !== hoverId){ hoverId = id; canvas.style.cursor = id ? "pointer" : "grab"; draw(); }
          }
        });
        canvas.addEventListener("pointerup", function(e){
          var wasDrag = dragMoved > 6;
          dragging = false;
          if (!wasDrag){
            var p = evPos(e);
            var id = hitTest(p.x, p.y);
            if (id) selectSite(id, false);
          }
        });
        window.addEventListener("resize", draw);
        window.__isoDraw = draw;
        window.__isoSelect = function(){ draw(); };
      })();
    