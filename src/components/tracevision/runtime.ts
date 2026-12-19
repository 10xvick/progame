// @ts-nocheck
/* =====================================================================
   TRACEVISION v3.1 — two connected worlds, camera = the viewer's eye.

     WORLD A  (the "code" world)  : problem card · flowchart · table · answer
     WORLD B  (the "data" world)  : INSIDE-BLOCK panel · STRING · SET
              B is mounted on the active flowchart block (scaled to its size),
              so zooming into a block = diving from world A into world B.

   Camera rules
     · zoom IN  → first slide x/y onto the target, THEN zoom smoothly.
     · zoom OUT → first zoom out, THEN slide x/y to the new target.
     · world A fades out while we dive in, and fades back in as we climb out.
     · every panel fades with zoom: visible when zoomed in on it, gone when
       zoomed out.
     · inside world B the camera simply pans between the INSIDE panel and
       the STRING / SET panel — no need to leave the block to see the data.
     · the active flowchart block is highlighted with its OWN border (no
       overlay outline box).
   ===================================================================== */
import * as THREE from "three";

export function initTraceVision() {
  const $ = (id) => document.getElementById(id);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeIO = (t) =>
    t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const smooth = (t) => t * t * (3 - 2 * t);
  const REF = 1440,
    MIN_APP = 32,
    CAP_FRAC = 0,
    GAP = 340,
    GAPB = 170;
  const FF = "Inter,system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif";
  const F = (w, s) => `${w} ${s}px ${FF}`;
  const mctx = document.createElement("canvas").getContext("2d");
  function measure(t, font) {
    mctx.font = font;
    return mctx.measureText(t).width;
  }
  function toast(msg) {
    const t = $("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(t._h);
    t._h = setTimeout(() => t.classList.remove("show"), 2600);
  }
  const q = (c) => `“${c === " " ? "␣" : c}”`;
  const qs = (w) => `“${w}”`;
  const setTxt = (a) => (a.length ? `{${a.join(", ")}}` : "{ }");
  const setSpoken = (a) =>
    a.length ? `the set ${a.join(", ")}` : "the empty set";
  let destroyed = false;

  /* ================= FLOW GRAPH (comes from the trace — different for every problem) ================= */
  let FLOW_NODES = [],
    FLOW_EDGES = [],
    NODE_COLOR = {},
    flowSig = "";
  const PALETTE = [
    "#22d3ee",
    "#fbbf24",
    "#fb7185",
    "#34d399",
    "#f59e0b",
    "#f472b6",
    "#60a5fa",
    "#4ade80",
    "#fb923c",
    "#2dd4bf",
    "#e879f9",
    "#facc15",
  ];
  function setFlow(tr) {
    FLOW_NODES = tr.flow.nodes.map((n) => ({
      id: n.id,
      type: n.type,
      label: n.label,
    }));
    FLOW_EDGES = tr.flow.edges.map((e) => ({
      from: e.from,
      to: e.to,
      label: e.label || "",
      back: !!e.back,
    }));
    NODE_COLOR = {};
    FLOW_NODES.forEach(
      (n, i) =>
        (NODE_COLOR[n.id] =
          n.type === "start"
            ? "#a78bfa"
            : n.type === "end"
              ? "#c084fc"
              : PALETTE[i % PALETTE.length]),
    );
  }
  let trace = null;

  /* ================= THREE SETUP (Square 1: Flow, Square 2: Data) ================= */
  const stageEl = $("stage"),
    wrap = $("three");
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(
    -REF / 2,
    REF / 2,
    REF / 2,
    -REF / 2,
    1,
    4000,
  );
  camera.position.set(0, 0, 1000);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setClearColor(0x070b18, 1);
  renderer.setPixelRatio(
    Math.min(3, Math.max(2, window.devicePixelRatio || 1)),
  );
  wrap.appendChild(renderer.domElement);
  const MAXTEX = Math.min(renderer.capabilities.maxTextureSize || 4096, 8192);
  const MAXANI = renderer.capabilities.getMaxAnisotropy();

  const dataStageEl = $("dataStage"),
    wrap2 = $("threeData");
  const scene2 = new THREE.Scene();
  const camera2 = new THREE.OrthographicCamera(
    -REF / 2,
    REF / 2,
    REF / 2,
    -REF / 2,
    1,
    4000,
  );
  camera2.position.set(0, 0, 1000);
  const renderer2 = new THREE.WebGLRenderer({ antialias: true });
  renderer2.setClearColor(0x070b18, 1);
  renderer2.setPixelRatio(
    Math.min(3, Math.max(2, window.devicePixelRatio || 1)),
  );
  wrap2.appendChild(renderer2.domElement);

  /* world B lives in its own group, mounted on the active flowchart block */
  const worldB = new THREE.Group();
  scene.add(worldB);

  function rr(x, cx, cy, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    const x1 = cx - w / 2,
      x2 = cx + w / 2,
      y1 = cy - h / 2,
      y2 = cy + h / 2;
    x.beginPath();
    x.moveTo(x1 + r, y1);
    x.lineTo(x2 - r, y1);
    x.arcTo(x2, y1, x2, y2, r);
    x.lineTo(x2, y2 - r);
    x.arcTo(x2, y2, x1, y2, r);
    x.lineTo(x1 + r, y2);
    x.arcTo(x1, y2, x1, y1, r);
    x.lineTo(x1, y1 + r);
    x.arcTo(x1, y1, x2, y1, r);
    x.closePath();
  }
  function panelBG(x, w, h, fill, border) {
    rr(x, 0, 0, w - 8, h - 8, 56);
    x.fillStyle = fill;
    x.fill();
    if (border) {
      x.lineWidth = 6;
      x.strokeStyle = border;
      x.stroke();
    }
  }
  function chip(x, text, cx, cy, size, fg, bg, border, lw) {
    x.save();
    x.font = F(850, size);
    const w = x.measureText(text).width + size * 1.1,
      h = size * 1.62;
    rr(x, cx, cy, w, h, h / 2);
    x.fillStyle = bg;
    x.fill();
    if (border) {
      x.lineWidth = lw || 4;
      x.strokeStyle = border;
      x.stroke();
    }
    x.fillStyle = fg;
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillText(text, cx, cy + size * 0.04);
    x.restore();
    return w;
  }
  function chipW(text, size) {
    return measure(text, F(850, size)) + size * 1.1;
  }
  function wrapWords(text, font, maxW, sep) {
    const parts = text.split(sep || " ");
    const lines = [];
    let curL = "";
    parts.forEach((p) => {
      const t = curL ? curL + (sep || " ") + p : p;
      if (measure(t, font) > maxW && curL) {
        lines.push(curL + (sep && sep !== " " ? sep.trim() : ""));
        curL = p;
      } else curL = t;
    });
    if (curL) lines.push(curL);
    return lines;
  }
  function makePanel(w, h, x, y, order, parent) {
    const ss = Math.min(
      2,
      (MAXTEX - 8) / Math.max(w, h),
      Math.sqrt(14e6 / (w * h)),
    );
    const c = document.createElement("canvas");
    c.width = Math.round(w * ss);
    c.height = Math.round(h * ss);
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = MAXANI;
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.renderOrder = order || 0;
    mesh.position.set(x, y, 0);
    (parent || scene).add(mesh);
    return {
      canvas: c,
      ctx: c.getContext("2d"),
      tex,
      mesh,
      w,
      h,
      ss,
      x,
      y,
      redraw(fn) {
        const g = this.ctx;
        g.setTransform(
          this.ss,
          0,
          0,
          this.ss,
          (this.w * this.ss) / 2,
          (this.h * this.ss) / 2,
        );
        g.clearRect(-this.w / 2, -this.h / 2, this.w, this.h);
        fn(g);
        this.tex.needsUpdate = true;
      },
      setPos(nx, ny) {
        this.x = nx;
        this.y = ny;
        this.mesh.position.set(nx, ny, 0);
      },
      dispose() {
        if (this.mesh.parent) this.mesh.parent.remove(this.mesh);
        this.mesh.geometry.dispose();
        this.tex.dispose();
        this.mesh.material.dispose();
      },
    };
  }
  /* dotted board backgrounds (one per world): give motion cues while the camera travels */
  function makeDots(opaque, order, dotColor) {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d");
    if (opaque) {
      g.fillStyle = "#070b18";
      g.fillRect(0, 0, 64, 64);
    }
    g.fillStyle = dotColor;
    g.beginPath();
    g.arc(32, 32, 3.2, 0, 7);
    g.fill();
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(600, 600);
    t.anisotropy = MAXANI;
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(60000, 60000),
      new THREE.MeshBasicMaterial({
        map: t,
        transparent: true,
        depthTest: false,
        depthWrite: false,
      }),
    );
    m.renderOrder = order;
    m.position.set(0, 0, -20);
    return m;
  }
  const dotsA = makeDots(true, -10, "#1b2647");
  scene.add(dotsA);
  const dotsB = makeDots(false, -9, "#26356a");
  worldB.add(dotsB);
  const dots2 = makeDots(true, -10, "#1b2647");
  scene2.add(dots2);

  /* ================= BUILDER 1: FLOWCHART (world A) ================= */
  const FLOW_FONT = 48,
    FLOW_GX = 380,
    FLOW_GY = 104,
    FLOW_TITLE = 150;
  const flowState = {
    active: null,
    visited: new Set(),
    counts: {},
    lit: new Set(),
    travelKey: null,
    finale: false,
  };
  let FL = null,
    flowP = null;
  function layoutFlow() {
    const nodes = FLOW_NODES.map((n, i) =>
      Object.assign({}, n, { num: i + 1 }),
    );
    const byId = {};
    nodes.forEach((n) => (byId[n.id] = n));
    nodes.forEach((n) => {
      const tw = measure(n.label, F(850, FLOW_FONT));
      n.tw = tw;
      if (n.type === "decision") {
        n.w = tw + 330;
        n.h = 170;
      } else if (n.type === "process") {
        n.w = tw + 210;
        n.h = 124;
      } else {
        n.w = tw + 200;
        n.h = 112;
      }
    });
    const fwd = FLOW_EDGES.filter((e) => !e.back);
    const layer = {};
    nodes.forEach((n) => (layer[n.id] = 0));
    for (let k = 0; k < nodes.length + 2; k++)
      fwd.forEach((e) => {
        layer[e.to] = Math.max(layer[e.to], layer[e.from] + 1);
      });
    FLOW_EDGES.forEach((e) => {
      e._skip = !e.back && layer[e.to] - layer[e.from] > 1;
    });
    const layers = [];
    nodes.forEach((n) => {
      n.layer = layer[n.id];
      (layers[n.layer] = layers[n.layer] || []).push(n);
    });
    let gx = FLOW_GX,
      gy = FLOW_GY,
      bottom = 0,
      minX = 0,
      maxX = 0,
      left = 0,
      right = 0;
    const place = () => {
      let y = FLOW_TITLE;
      layers.forEach((Ls) => {
        Ls.forEach((n) => {
          const ie =
            fwd.find((e) => e.to === n.id && !e._skip) ||
            fwd.find((e) => e.to === n.id);
          const p = ie ? byId[ie.from] : null;
          n._o =
            (p && p.cx != null ? p.cx : 0) +
            (ie && ie.label === "YES" ? -1 : ie && ie.label === "NO" ? 1 : 0);
        });
        Ls.sort((a, b) => a._o - b._o);
        const lh = Math.max(...Ls.map((n) => n.h)),
          tw = Ls.reduce((a, n) => a + n.w, 0) + gx * (Ls.length - 1);
        let x = -tw / 2;
        Ls.forEach((n) => {
          n.cx = x + n.w / 2;
          n.cy = y + lh / 2;
          x += n.w + gx;
        });
        y += lh + gy;
      });
      bottom = y - gy + 70;
      minX = Math.min(...nodes.map((n) => n.cx - n.w / 2));
      maxX = Math.max(...nodes.map((n) => n.cx + n.w / 2));
      const sideIdx = { l: 0, r: 0 };
      FLOW_EDGES.forEach((e) => {
        if (!e.back && !e._skip) return;
        const a = byId[e.from];
        e._side =
          e._skip && Math.abs(a.cx) <= 1
            ? sideIdx.l < sideIdx.r
              ? -1
              : 1
            : a.cx < -1
              ? -1
              : 1;
        const k = e._side < 0 ? sideIdx.l++ : sideIdx.r++;
        e._chan = e._side < 0 ? minX - 100 - k * 80 : maxX + 100 + k * 80;
      });
      left =
        Math.min(
          minX,
          ...FLOW_EDGES.filter((e) => e.back || e._skip).map((e) => e._chan),
        ) - 90;
      right =
        Math.max(
          maxX,
          ...FLOW_EDGES.filter((e) => e.back || e._skip).map((e) => e._chan),
        ) + 90;
    };
    place();
    const rawW = right - left,
      rawH = bottom;
    if (rawW > rawH) {
      gx = Math.max(160, Math.round(FLOW_GX * (rawH / rawW)));
      gy = Math.min(
        260,
        Math.round(FLOW_GY + (rawW - rawH) / Math.max(1, layers.length)),
      );
      place();
    }
    const W = Math.max(right - left, bottom, REF),
      H = W,
      offX = (left + right) / 2,
      offY = bottom / 2;
    nodes.forEach((n) => {
      n.cx -= offX;
      n.cy -= offY;
      n.top = n.cy - n.h / 2;
      n.bot = n.cy + n.h / 2;
    });
    const edges = FLOW_EDGES.map((e) => {
      const a = byId[e.from],
        b = byId[e.to];
      let pts,
        drawN,
        junction = null;
      if (e.back || e._skip) {
        const ch = e._chan - offX,
          sx = a.cx + (e._side * a.w) / 2,
          my = b.top - gy / 2;
        pts = [
          [sx, a.cy],
          [ch, a.cy],
          [ch, my],
          [b.cx, my],
          [b.cx, b.top],
        ];
        drawN = 4;
        junction = [b.cx, my];
      } else if (a.type === "decision" && Math.abs(b.cx - a.cx) > 5) {
        const sd = Math.sign(b.cx - a.cx);
        pts = [
          [a.cx + (sd * a.w) / 2, a.cy],
          [b.cx, a.cy],
          [b.cx, b.top],
        ];
        drawN = 3;
      } else if (Math.abs(b.cx - a.cx) < 5) {
        pts = [
          [a.cx, a.bot],
          [b.cx, b.top],
        ];
        drawN = 2;
      } else {
        const my = (a.bot + b.top) / 2;
        pts = [
          [a.cx, a.bot],
          [a.cx, my],
          [b.cx, my],
          [b.cx, b.top],
        ];
        drawN = 4;
      }
      let lab = null;
      if (e.label) {
        const p0 = pts[0],
          p1 = pts[1];
        if (Math.abs(p1[1] - p0[1]) < 1) {
          const d = Math.sign(p1[0] - p0[0]);
          lab = [p0[0] + d * 92, p0[1] - 50];
        } else {
          lab = [p0[0] + 80, p0[1] + 52];
        }
      }
      let len = 0;
      for (let i = 1; i < pts.length; i++)
        len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      return Object.assign({}, e, {
        key: e.from + ">" + e.to,
        pts,
        drawN,
        junction,
        lab,
        len,
      });
    });
    const eById = {};
    edges.forEach((e) => (eById[e.key] = e));
    return { nodes, byId, edges, eById, W, H };
  }
  function shapePath(x, n) {
    if (n.type === "decision") {
      x.beginPath();
      x.moveTo(0, -n.h / 2);
      x.lineTo(n.w / 2, 0);
      x.lineTo(0, n.h / 2);
      x.lineTo(-n.w / 2, 0);
      x.closePath();
    } else rr(x, 0, 0, n.w, n.h, n.type === "process" ? 24 : n.h / 2);
  }
  function drawFlow() {
    if (!flowP) return;
    flowP.redraw((x) => {
      const W = flowP.w,
        H = flowP.h;
      panelBG(x, W, H, "#0a1023", "#26345c");
      x.textAlign = "left";
      x.textBaseline = "middle";
      x.font = F(900, 62);
      x.fillStyle = "#ede9fe";
      x.fillText("ALGORITHM", -W / 2 + 64, -H / 2 + 78);
      x.font = F(750, 44);
      x.fillStyle = "#7f8db3";
      x.textAlign = "right";
      x.fillText("follow the arrows ↓", W / 2 - 64, -H / 2 + 80);
      const edges = [...FL.edges].sort(
        (a, b) =>
          (flowState.lit.has(a.key) ? 1 : 0) -
          (flowState.lit.has(b.key) ? 1 : 0),
      );
      edges.forEach((e) => {
        const lit = flowState.lit.has(e.key),
          col = lit ? "#8b5cf6" : "#46557f";
        x.strokeStyle = col;
        x.lineWidth = lit ? 11 : 7;
        x.lineJoin = "round";
        x.lineCap = "round";
        x.beginPath();
        for (let i = 0; i < e.drawN; i++) {
          const p = e.pts[i];
          i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1]);
        }
        x.stroke();
        const p2 = e.pts[e.drawN - 1],
          p1 = e.pts[e.drawN - 2],
          ang = Math.atan2(p2[1] - p1[1], p2[0] - p1[0]);
        x.save();
        x.translate(p2[0], p2[1]);
        x.rotate(ang);
        x.beginPath();
        x.moveTo(2, 0);
        x.lineTo(-26, -17);
        x.lineTo(-26, 17);
        x.closePath();
        x.fillStyle = col;
        x.fill();
        x.restore();
        if (e.junction) {
          x.beginPath();
          x.arc(e.junction[0], e.junction[1], 11, 0, 7);
          x.fillStyle = col;
          x.fill();
        }
      });
      FL.edges.forEach((e) => {
        if (!e.lab) return;
        const lit = flowState.lit.has(e.key),
          trav = flowState.travelKey === e.key;
        x.font = F(900, 46);
        const tw = x.measureText(e.label).width;
        rr(x, e.lab[0], e.lab[1], tw + 48, 68, 22);
        x.fillStyle = trav ? "#facc15" : lit ? "#4c1d95" : "#141b33";
        x.fill();
        x.lineWidth = 4;
        x.strokeStyle = trav ? "#fff" : lit ? "#a78bfa" : "#3a4870";
        x.stroke();
        x.fillStyle = trav ? "#111" : lit ? "#fff" : "#9fb0d8";
        x.textAlign = "center";
        x.textBaseline = "middle";
        x.fillText(e.label, e.lab[0], e.lab[1] + 2);
      });
      FL.nodes.forEach((n) => {
        const act = flowState.active === n.id,
          vis =
            flowState.visited.has(n.id) ||
            (flowState.finale && flowState.counts[n.id]),
          col = NODE_COLOR[n.id];
        x.save();
        x.translate(n.cx, n.cy);
        shapePath(x, n);
        x.fillStyle = act ? "#231a45" : vis ? "#121f3b" : "#0d1429";
        x.fill();
        /* the active block lights up its OWN border: thick, in its colour, glowing */
        if (act) {
          x.shadowColor = col;
          x.shadowBlur = 64;
          x.lineWidth = 20;
          x.strokeStyle = col;
          x.stroke();
          x.stroke();
          x.shadowBlur = 0;
          x.lineWidth = 5;
          x.strokeStyle = "#ffffff";
          x.stroke();
        } else {
          x.lineWidth = vis ? 8 : 6;
          x.strokeStyle = vis ? col : "#3a4870";
          x.stroke();
        }
        const nx = n.type === "decision" ? -n.w / 2 + 145 : -n.w / 2 + 64;
        x.beginPath();
        x.arc(nx, 0, 35, 0, 7);
        x.fillStyle = act || vis ? col : "#26314f";
        x.fill();
        x.fillStyle = act || vis ? "#0b1020" : "#8fa0bf";
        x.font = F(900, 46);
        x.textAlign = "center";
        x.textBaseline = "middle";
        x.fillText(String(n.num), nx, 3);
        x.font = F(850, FLOW_FONT);
        x.fillStyle = act ? "#ffffff" : vis ? "#e2e8f0" : "#8796b8";
        x.fillText(n.label, n.type === "decision" ? 45 : 32, 3);
        x.restore();
        const dec = n.type === "decision";
        if (vis && !act) {
          const bx = dec ? n.cx + n.w * 0.27 : n.cx + n.w / 2 - 8,
            by = dec ? n.cy - n.h * 0.4 : n.cy - n.h / 2 + 4;
          x.beginPath();
          x.arc(bx, by, 31, 0, 7);
          x.fillStyle = "#047857";
          x.fill();
          x.lineWidth = 5;
          x.strokeStyle = "#a7f3d0";
          x.stroke();
          x.fillStyle = "#fff";
          x.font = F(900, 44);
          x.textAlign = "center";
          x.textBaseline = "middle";
          x.fillText("✓", bx, by + 2);
        }
        const cnt = flowState.counts[n.id] || 0;
        if (cnt > 1) {
          const bx = dec ? n.cx - n.w * 0.27 : n.cx - n.w / 2 + 18,
            by = dec ? n.cy - n.h * 0.4 : n.cy - n.h / 2 + 4;
          x.font = F(900, 44);
          const tw = x.measureText("×" + cnt).width;
          rr(x, bx, by, tw + 40, 62, 22);
          x.fillStyle = "#312e81";
          x.fill();
          x.lineWidth = 4;
          x.strokeStyle = "#a5b4fc";
          x.stroke();
          x.fillStyle = "#e0e7ff";
          x.textAlign = "center";
          x.textBaseline = "middle";
          x.fillText("×" + cnt, bx, by + 2);
        }
      });
    });
  }
  function barMesh(x1, y1, x2, y2, th, color, order) {
    const len = Math.hypot(x2 - x1, y2 - y1);
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(len + th, th),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        depthTest: false,
        depthWrite: false,
      }),
    );
    m.position.set((x1 + x2) / 2, (y1 + y2) / 2, 1);
    m.rotation.z = Math.atan2(y2 - y1, x2 - x1);
    m.renderOrder = order;
    return m;
  }
  /* execution token + trail */
  const token = new THREE.Group();
  (function () {
    const mk = (geo, color, op) => {
      const m = new THREE.Mesh(
        geo,
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: op,
          depthTest: false,
          depthWrite: false,
        }),
      );
      m.renderOrder = 6;
      return m;
    };
    token.add(mk(new THREE.CircleGeometry(78, 48), 0xfde047, 0.22));
    token.add(mk(new THREE.RingGeometry(30, 42, 48), 0xffffff, 1));
    token.add(mk(new THREE.CircleGeometry(30, 48), 0xfacc15, 1));
    token.visible = false;
    token.position.z = 5;
    scene.add(token);
  })();
  let trail = [],
    travel = null;
  function clearTrail() {
    trail.forEach((m) => {
      scene.remove(m);
      m.geometry.dispose();
    });
    trail = [];
  }
  function startTravel(st, done) {
    clearTrail();
    if (!st.prev) {
      const n = FL.byId[st.node];
      token.position.set(flowP.x + n.cx, flowP.y - n.cy + n.h / 2 + 70, 5);
      token.visible = true;
      token.scale.set(0.01, 0.01, 1);
      travel = {
        pop: true,
        t0: performance.now(),
        dur: 450 / speed,
        done: () => {
          arriveStep(st);
          done && done();
        },
      };
      return;
    }
    const e = FL.eById[st.prev + ">" + st.node];
    flowState.active = null;
    flowState.travelKey = e.key;
    drawFlow();
    const pts = e.pts.map((p) => [flowP.x + p[0], flowP.y - p[1]]);
    const cum = [0];
    for (let i = 1; i < pts.length; i++)
      cum.push(
        cum[i - 1] +
          Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]),
      );
    pts.slice(1).forEach((p, i) => {
      const m = barMesh(pts[i][0], pts[i][1], p[0], p[1], 16, 0xfde047, 4);
      m.visible = false;
      m.userData.seg = i;
      scene.add(m);
      trail.push(m);
    });
    token.visible = true;
    token.scale.set(1, 1, 1);
    token.position.set(pts[0][0], pts[0][1], 5);
    travel = {
      pts,
      cum,
      total: cum[cum.length - 1],
      t0: performance.now(),
      dur: clamp(e.len / 3, 500, 1150) / speed,
      done: () => {
        arriveStep(st);
        done && done();
      },
    };
  }
  function tickTravel(now) {
    if (!travel) return;
    const p = clamp((now - travel.t0) / travel.dur, 0, 1);
    if (travel.pop) {
      const s = easeIO(p) * 1.0 + Math.sin(p * Math.PI) * 0.35;
      token.scale.set(s, s, 1);
    } else {
      const d = easeIO(p) * travel.total;
      const { pts, cum } = travel;
      let i = 0;
      while (i < cum.length - 2 && d > cum[i + 1]) i++;
      const segL = cum[i + 1] - cum[i] || 1,
        f = clamp((d - cum[i]) / segL, 0, 1);
      const px = lerp(pts[i][0], pts[i + 1][0], f),
        py = lerp(pts[i][1], pts[i + 1][1], f);
      token.position.set(px, py, 5);
      trail.forEach((m) => {
        const k = m.userData.seg;
        if (k < i) {
          setBar(m, pts[k], pts[k + 1]);
          m.visible = true;
        } else if (k === i) {
          setBar(m, pts[k], [px, py]);
          m.visible = f > 0.001;
        } else m.visible = false;
      });
      if (!flowFits && !tween) {
        cam.x +=
          (clamp(
            px,
            flowP.x - flowP.w / 2 + cam.vw / 2,
            flowP.x + flowP.w / 2 - cam.vw / 2,
          ) -
            cam.x) *
          0.08;
        cam.y += (py - (cam.vw * CAP_FRAC) / 2 - cam.y) * 0.08;
      }
    }
    if (p >= 1) {
      const cb = travel.done;
      const wasPop = travel.pop;
      travel = null;
      if (!wasPop) {
        trail.forEach((m) => (m.visible = true));
      }
      later(
        () => {
          token.visible = false;
        },
        wasPop ? 500 : 260,
      );
      cb && cb();
    }
  }
  function setBar(m, a, b) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]),
      th = 16;
    m.geometry.dispose();
    m.geometry = new THREE.PlaneGeometry(len + th, th);
    m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 4);
    m.rotation.z = Math.atan2(b[1] - a[1], b[0] - a[0]);
  }
  let flowFits = true;
  function flowReturnFrame() {
    const vw = Math.max(FL.W * 1.03, FL.H * 1.03, REF);
    flowFits = true;
    return { x: flowP.x, y: flowP.y, vw };
  }

  /* ================= WORLD B placement (mounted on the active block) ================= */
  const evalState = {
    step: null,
    reveal: 0,
    t: [0, 0, 0],
    animUntil: 0,
    k: 0.07,
    wx: 0,
    wy: 0,
  };
  let evalP = null;
  function placeWorldB(id) {
    const n = FL.byId[id];
    let side;
    if (n.type === "decision") {
      const a = n.w / 2,
        b = n.h / 2;
      side = (0.84 * 2 * a * b) / (a + b);
    } else side = n.h * 0.78;
    evalState.k = side / REF;
    evalState.wx = flowP.x + n.cx;
    evalState.wy = flowP.y - n.cy;
    worldB.scale.set(evalState.k, evalState.k, 1);
    worldB.position.set(evalState.wx, evalState.wy, 0);
  }
  /* world-B local frame -> global camera frame */
  function toGlobal(f) {
    return {
      x: evalState.wx + f.x * evalState.k,
      y: evalState.wy + f.y * evalState.k,
      vw: f.vw * evalState.k,
    };
  }
  const insideFrame = () => ({ x: evalP.x, y: evalP.y, vw: REF });

  /* ================= BUILDER 2: INSIDE-BLOCK PANEL (world B) ================= */
  function stripChips(st) {
    return st.strip;
  }
  function drawEval(now) {
    if (!evalP || !evalState.step) return;
    const st = evalState.step,
      ev = st.evaluate,
      col = NODE_COLOR[st.node];
    evalP.redraw((x) => {
      const W = evalP.w,
        H = evalP.h;
      rr(x, 0, 0, W, H, 30);
      x.fillStyle = "#1d1640";
      x.fill();
      x.lineWidth = 14;
      x.strokeStyle = col;
      x.stroke();
      x.textBaseline = "middle";
      x.textAlign = "left";
      const chips = stripChips(st),
        CS = 44,
        maxW = W - 140;
      let rowsC = [[]],
        rw = 0;
      chips.forEach((c) => {
        const w = chipW(c.t, CS);
        if (rw + w > maxW && rowsC[rowsC.length - 1].length) {
          rowsC.push([]);
          rw = 0;
        }
        rowsC[rowsC.length - 1].push(Object.assign({ w }, c));
        rw += w + 18;
      });
      let yy = -H / 2 + 100;
      rowsC.forEach((r) => {
        let cx = -W / 2 + 70;
        r.forEach((c) => {
          const hot = evalState.reveal >= 2 && st.highlightCells.includes(c.k);
          chip(
            x,
            c.t,
            cx + c.w / 2,
            yy,
            CS,
            hot ? "#111" : "#dbe4ff",
            hot ? "#facc15" : "#161f3d",
            hot ? "#fff" : "#3d4c74",
            hot ? 5 : 3,
          );
          cx += c.w + 18;
        });
        yy += 88;
      });
      const divY = yy - 20;
      x.strokeStyle = "#3b3170";
      x.lineWidth = 4;
      x.beginPath();
      x.moveTo(-W / 2 + 70, divY);
      x.lineTo(W / 2 - 70, divY);
      x.stroke();
      const norm = (s) => String(s || "").replace(/\s+/g, " ").trim();
      const specs = [{ t: ev.symbolic, f: 80, c: "#ffffff", tag: "ask" }];
      if (norm(ev.substituted) && norm(ev.substituted) !== norm(ev.symbolic))
        specs.push({ t: ev.substituted, f: 76, c: "#67e8f9", tag: "values" });
      if (norm(ev.result) && norm(ev.result) !== norm(ev.substituted) && norm(ev.result) !== norm(ev.symbolic))
        specs.push({ t: ev.result, f: 96, c: "#fde68a", tag: "answer", pill: true });
      const areaTop = divY + 50,
        areaBot = H / 2 - 230,
        maxLW = W - 160;
      let scale = 1,
        lay;
      for (let it = 0; it < 8; it++) {
        lay = specs.map((s) => {
          const f = Math.max(52, Math.round(s.f * scale));
          const lines = wrapWords(s.t, F(850, f), maxLW - (s.pill ? 90 : 0));
          return {
            s,
            f,
            lines,
            h: lines.length * f * 1.18 + (s.pill ? 70 : 0),
          };
        });
        const tot = lay.reduce((a, l) => a + l.h, 0) + 2 * 44;
        if (tot <= areaBot - areaTop || scale < 0.66) break;
        scale *= 0.92;
      }
      const tot = lay.reduce((a, l) => a + l.h, 0) + 2 * 44;
      let y0 = areaTop + Math.max(0, (areaBot - areaTop - tot) / 2);
      lay.forEach((l, li) => {
        const cyL = y0 + l.h / 2;
        y0 += l.h + 44;
        if (evalState.reveal <= li) return;
        const t = clamp((now - evalState.t[li]) / 360, 0, 1);
        x.save();
        x.globalAlpha = t;
        x.translate(0, (1 - t) * 26);
        const cxT = 0;
        x.font = F(850, l.f);
        if (l.s.pill) {
          const tw = Math.max(...l.lines.map((s) => x.measureText(s).width));
          const good = /YES|★|ready|answer/.test(l.s.t);
          rr(x, cxT, cyL, tw + 110, l.h - 10, 36);
          x.fillStyle = good ? "#713f12" : "#3b1d3a";
          x.fill();
          x.lineWidth = 6;
          x.strokeStyle = "#fbbf24";
          x.stroke();
        }
        x.fillStyle = l.s.c;
        x.textAlign = "center";
        l.lines.forEach((s, i) =>
          x.fillText(
            s,
            cxT,
            cyL - (l.lines.length - 1) * l.f * 0.59 + i * l.f * 1.18 + 3,
          ),
        );
        x.restore();
      });
    });
  }
  function revealLine(i) {
    evalState.reveal = i + 1;
    evalState.t[i] = performance.now();
    evalState.animUntil = performance.now() + 600;
    drawEval(performance.now());
  }

  /* ================= BUILDERS 3+4: DATA STRUCTURES (world B) — generic: array · grid · set/map/stack/queue ================= */
  const TILE = 140,
    TSTEP = 162,
    SET_COLS = 5,
    PILL_W = 200,
    PILL_H = 150,
    PSX = 244,
    PSY = 190;
  const SET_HUES = [
    "#0e7490",
    "#6d28d9",
    "#be185d",
    "#047857",
    "#b45309",
    "#1d4ed8",
    "#9d174d",
    "#15803d",
  ];
  const TONE = {
    cyan: { fill: "#155e75", line: "#22d3ee", tint: "rgba(34,211,238,.12)" },
    gold: { fill: "#713f12", line: "#fbbf24", tint: "rgba(251,191,36,.12)" },
    pink: { fill: "#831843", line: "#f472b6", tint: "rgba(244,114,182,.12)" },
    green: { fill: "#064e3b", line: "#34d399", tint: "rgba(52,211,153,.12)" },
  };
  const MARKC = {
    focus: "#e2e8f0",
    good: "#34d399",
    bad: "#fb7185",
    add: "#4ade80",
    remove: "#fb7185",
    look: "#facc15",
    best: "#fbbf24",
  };
  const PTR_COL = [
    "#7c3aed",
    "#ea580c",
    "#0891b2",
    "#be185d",
    "#15803d",
    "#1d4ed8",
  ];
  const dataState = {
    step: null,
    before: {},
    after: {},
    anim: false,
    t0: 0,
    prog: 1,
    dest: null,
  };
  let structP = {},
    structOrder = [];
  const hash = (s) => {
    let h = 0;
    for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return h;
  };
  function fitFont(text, maxW, base, weight) {
    let f = base;
    while (f > 26 && measure(text, F(weight || 900, f)) > maxW) f -= 4;
    return f;
  }
  const viewsBefore = (st) =>
    st.id > 0 ? steps[st.id - 1].views : trace.initialViews;
  function fromTag(x, st, lx, y) {
    const nNum = FLOW_NODES.findIndex((n) => n.id === st.node) + 1;
    const ev = st.evaluate;
    const label =
      ev && ev.substituted && ev.result && ev.substituted !== ev.result
        ? `${ev.substituted}  →  ${ev.result}`
        : `block ${nNum} · ${st.title}`;
    x.font = F(750, 42);
    x.fillStyle = "#93c5fd";
    x.textAlign = "left";
    x.textBaseline = "middle";
    x.fillText(label, lx, y);
  }
  /* centred rows of chips that wrap; returns the y below the last row */
  function chipRow(x, items, cx, y, maxW, size) {
    const rowsA = [[]];
    let rw = 0;
    items.forEach((it) => {
      const w = chipW(it.t, size);
      if (rw + w > maxW && rowsA[rowsA.length - 1].length) {
        rowsA.push([]);
        rw = 0;
      }
      rowsA[rowsA.length - 1].push(Object.assign({ w }, it));
      rw += w + 20;
    });
    rowsA.forEach((r, ri) => {
      const tot = r.reduce((a, c) => a + c.w, 0) + 20 * (r.length - 1);
      let px = cx - tot / 2;
      r.forEach((c) => {
        chip(
          x,
          c.t,
          px + c.w / 2,
          y + ri * size * 1.9,
          size,
          c.fg,
          c.bg,
          c.bd,
          4,
        );
        px += c.w + 20;
      });
    });
    return y + rowsA.length * size * 1.9;
  }
  const MARK_CHIP = {
    look: ["#fff", "#1f2a4a", "#93c5fd"],
    add: ["#052e16", "#4ade80", "#bbf7d0"],
    remove: ["#fff", "#7f1d1d", "#fca5a5"],
    best: ["#fde68a", "#3a2606", "#f59e0b"],
    bad: ["#fff", "#7f1d1d", "#fca5a5"],
    good: ["#052e16", "#4ade80", "#bbf7d0"],
    focus: ["#e2e8f0", "#1e293b", "#94a3b8"],
  };
  const noteChips = (st, id, p) =>
    st.marks
      .filter((m) => m.on === id && m.note)
      .map((m) => {
        const c = MARK_CHIP[m.tone] || MARK_CHIP.focus;
        return { t: m.note, fg: c[0], bg: c[1], bd: c[2] };
      })
      .concat(
        p >= 0.5
          ? st.marks
              .filter(
                (m) =>
                  m.on === id && m.found !== undefined && m.tone === "look",
              )
              .map((m) =>
                m.found
                  ? { t: "found ✓", fg: "#111", bg: "#facc15", bd: "#fff" }
                  : {
                      t: "not there ✗",
                      fg: "#fff",
                      bg: "#7f1d1d",
                      bd: "#fca5a5",
                    },
              )
          : [],
      );
  const railChip = (t) => ({ t, fg: "#fde68a", bg: "#3a2606", bd: "#f59e0b" });

  /* ---------- per-trace panel sizing ---------- */
  function buildStructPanels() {
    Object.values(structP).forEach((P) => P.p.dispose());
    structP = {};
    structOrder = trace.structures.map((s) => s.id);
    trace.structures.forEach((s) => {
      const all = [trace.initialViews[s.id]].concat(
        steps.map((st) => st.views[s.id]),
      );
      let w = REF,
        h = REF,
        nmax = 1,
        rows = 1,
        cols = 1;
      if (s.kind === "array") {
        nmax = Math.max(1, ...all.map((v) => v.cells.length));
        w = REF;
      } else if (s.kind === "grid") {
        rows = Math.max(1, ...all.map((v) => v.cells.length));
        cols = Math.max(
          1,
          ...all.map((v) => Math.max(0, ...v.cells.map((r) => r.length))),
        );
        w = Math.max(REF, cols * TSTEP + 420);
        h = Math.max(REF, rows * TSTEP + 760);
      } else {
        nmax = Math.max(1, ...all.map((v) => v.items.length));
        h = Math.max(
          REF,
          310 + Math.ceil(nmax / SET_COLS) * PSY + 60 + 260 + 110,
        );
      }
      const p = makePanel(w, h, 0, 0, 20, scene2);
      structP[s.id] = {
        id: s.id,
        kind: s.kind,
        title: s.title,
        p,
        nmax,
        rows,
        cols,
        viewX: 0,
        viewVW: REF,
      };
    });
  }
  const arrLayout = (P) => {
    const step = Math.min(TSTEP, (P.p.w - 220) / Math.max(1, P.nmax));
    const tile = Math.min(TILE, step * 0.84);
    return { step, tile };
  };
  const tileXOf = (P, i) => (i - (P.nmax - 1) / 2) * arrLayout(P).step;
  const gridX = (P, c) => (c - (P.cols - 1) / 2) * TSTEP;
  const gridY = (P, r) => -P.p.h / 2 + 540 + r * TSTEP;
  const slotOf = (P, i) => ({
    x: ((i % SET_COLS) - (SET_COLS - 1) / 2) * PSX,
    y: -P.p.h / 2 + 420 + Math.floor(i / SET_COLS) * PSY,
  });

  /* ---------- ARRAY (strings, lists, windows, pointers, ranges) ---------- */
  function drawArray(P, id, now) {
    const st = dataState.step,
      vb = dataState.before[id],
      va = dataState.after[id],
      p = dataState.prog,
      e = easeIO(clamp(p, 0, 1));
    const state = p >= 0.5 ? va : vb,
      n = state.cells.length,
      W = P.p.w,
      H = P.p.h,
      vx = P.viewX,
      half = Math.min(P.viewVW, W) / 2;
    const marks = st.marks.filter((m) => m.on === id && m.idx != null);
    P.p.redraw((x) => {
      panelBG(x, W, H, "#0a1023", "#1e4f64");
      x.textBaseline = "middle";
      x.textAlign = "left";
      x.font = F(900, fitFont(P.title, half * 2 - 128, 62));
      x.fillStyle = "#cffafe";
      x.fillText(P.title, vx - half + 64, -H / 2 + 78);
      fromTag(x, st, vx - half + 64, -H / 2 + 150);
      const { tile } = arrLayout(P);
      const ty = -70;
      const TX = (i) => tileXOf(P, i);
      if (!n) {
        x.font = F(800, 56);
        x.fillStyle = "#5b6a8f";
        x.textAlign = "center";
        x.fillText("[ ]  empty", vx, ty);
      }
      /* ranges: interpolate between before and after */
      const rng = [];
      va.ranges.forEach((ra, k) => {
        const rb = vb.ranges[k] || ra;
        const okB = rb.to >= rb.from,
          okA = ra.to >= ra.from;
        let f, t;
        if (okB && okA) {
          f = lerp(rb.from, ra.from, e);
          t = lerp(rb.to, ra.to, e);
        } else if (okA && p >= 0.35) {
          f = ra.from;
          t = ra.to;
        } else if (okB && p < 0.35) {
          f = rb.from;
          t = rb.to;
        } else return;
        f = clamp(f, 0, Math.max(0, n - 1));
        t = clamp(t, 0, Math.max(0, n - 1));
        if (!n) return;
        rng.push({
          f,
          t,
          tone: TONE[ra.tone] ? ra.tone : "cyan",
          style: ra.style,
          caption: okA ? ra.caption : "",
        });
      });
      rng
        .filter((r) => r.style === "box")
        .forEach((r) => {
          const x1 = TX(r.f) - tile / 2 - 18,
            x2 = TX(r.t) + tile / 2 + 18;
          rr(x, (x1 + x2) / 2, ty, x2 - x1, tile + 60, 26);
          x.fillStyle = TONE[r.tone].tint;
          x.fill();
          x.lineWidth = 8;
          x.strokeStyle = TONE[r.tone].line;
          x.stroke();
        });
      for (let i = 0; i < n; i++) {
        const boxR = rng.find(
          (r) => r.style === "box" && i >= r.f - 0.45 && i <= r.t + 0.45,
        );
        const tileR = rng
          .filter(
            (r) => r.style === "tiles" && i >= r.f - 0.45 && i <= r.t + 0.45,
          )
          .pop();
        const mk = marks.filter((m) => m.idx === i).pop();
        const changed = dataState.anim && p < 1 && vb.cells[i] !== va.cells[i];
        const bounce =
          (changed || (mk && mk.tone === "focus")) && dataState.anim && p < 1;
        const oy = bounce ? -Math.sin(clamp(p, 0, 1) * Math.PI) * 36 : 0;
        const removed = mk && mk.tone === "remove" && p > 0.3;
        const txt = state.cells[i];
        x.save();
        x.translate(TX(i), ty + oy);
        rr(x, 0, 0, tile, tile, Math.min(28, tile * 0.22));
        x.fillStyle = removed
          ? "#141826"
          : boxR
            ? TONE[boxR.tone].fill
            : tileR
              ? "#1d2548"
              : "#18213d";
        x.fill();
        let lw = 4,
          sc = "#3d4a78";
        if (boxR) {
          lw = 6;
          sc = TONE[boxR.tone].line;
        }
        if (tileR) {
          lw = 10;
          sc = TONE[tileR.tone].line;
        }
        if (mk) {
          lw = 9;
          sc = MARKC[mk.tone] || "#fff";
        }
        x.lineWidth = changed ? 10 : lw;
        x.strokeStyle = changed ? "#fbbf24" : sc;
        x.stroke();
        x.font = F(900, fitFont(txt, tile - 20, Math.round(tile * 0.68)));
        x.textAlign = "center";
        x.fillStyle = removed ? "#5b6680" : txt === "·" ? "#4b587c" : "#fff";
        x.fillText(txt, 0, 5);
        if (removed) {
          x.strokeStyle = "#fb7185";
          x.lineWidth = 10;
          x.beginPath();
          x.moveTo(-38, -38);
          x.lineTo(38, 38);
          x.moveTo(38, -38);
          x.lineTo(-38, 38);
          x.stroke();
        }
        x.restore();
        x.font = F(800, Math.min(44, Math.max(26, Math.round(tile * 0.42))));
        x.fillStyle = "#8a9bc2";
        x.textAlign = "center";
        x.fillText(String(i), TX(i), ty + tile / 2 + 56);
      }
      /* pointers (grouped when they sit on the same tile) */
      const pt = va.pointers.map((pa, k) => {
        const pb = vb.pointers[k];
        let v = pa.v;
        if (pb && pb.v != null && pa.v != null) v = lerp(pb.v, pa.v, e);
        else if (p < 0.5 && pb) v = pb.v;
        return { label: pa.label, v, col: PTR_COL[k % PTR_COL.length] };
      });
      const onB = (q) => q.v != null && q.v >= -0.01 && q.v <= n - 1 + 0.01;
      const groups = new Map();
      pt.filter(onB).forEach((q) => {
        const key = Math.round(q.v);
        if (!groups.has(key))
          groups.set(key, { labels: [], v: q.v, col: q.col, idx: key });
        groups.get(key).labels.push(q.label);
      });
      let lastX = -1e9,
        lvl = 0;
      [...groups.values()]
        .sort((a, b) => a.v - b.v)
        .forEach((g) => {
          const cx = TX(clamp(g.v, 0, n - 1));
          lvl = cx - lastX < 330 ? lvl + 1 : 0;
          lastX = cx;
          const py = ty - tile / 2 - 50 - (lvl % 2) * 86;
          x.beginPath();
          x.moveTo(cx - 24, py - 18);
          x.lineTo(cx + 24, py - 18);
          x.lineTo(cx, py + 18);
          x.closePath();
          x.fillStyle = g.col;
          x.fill();
          const ptText =
            g.labels.length > 1
              ? `${g.labels.join(" = ")} = ${g.idx}`
              : `${g.labels[0]} = ${g.idx}`;
          const ptX = clamp(
            cx,
            -W / 2 + chipW(ptText, 46) / 2 + 24,
            W / 2 - chipW(ptText, 46) / 2 - 24,
          );
          chip(x, ptText, ptX, py - 72, 46, "#fff", g.col, "#fff", 4);
        });
      const off = pt
        .filter((q) => !onB(q) && q.v != null)
        .map((q) =>
          railChip(`${q.label} = ${Math.round(q.v)} (off the board)`),
        );
      const offNull = pt
        .filter((q) => q.v == null)
        .map((q) => railChip(`${q.label} = –`));
      /* rails */
      const caps = rng
        .filter((r) => r.caption)
        .map((r) => ({
          t: r.caption,
          fg: "#cffafe",
          bg: "#083344",
          bd: TONE[r.tone].line,
        }));
      let yy = ty + tile / 2 + 170;
      const rowsMax = Math.min(P.viewVW, W) - 160;
      if (caps.length) yy = chipRow(x, caps, vx, yy, rowsMax, 46) + 8;
      const rest = noteChips(st, id, p).concat(
        state.chips.map(railChip),
        off,
        offNull,
      );
      if (rest.length)
        chipRow(
          x,
          rest,
          vx,
          caps.length ? yy : ty + tile / 2 + 290,
          rowsMax,
          44,
        );
    });
  }
  function arrayFrameLocal() {
    return { x: 0, y: 0, vw: REF };
  }

  /* ---------- GRID (DP tables, boards) ---------- */
  function drawGrid(P, id, now) {
    const st = dataState.step,
      vb = dataState.before[id],
      va = dataState.after[id],
      p = dataState.prog;
    const state = p >= 0.5 ? va : vb,
      W = P.p.w,
      H = P.p.h,
      vx = P.viewX,
      half = Math.min(P.viewVW, W) / 2;
    const marks = st.marks.filter((m) => m.on === id && m.cell);
    P.p.redraw((x) => {
      panelBG(x, W, H, "#0a1023", "#2f4f2f");
      x.textBaseline = "middle";
      x.textAlign = "left";
      x.font = F(900, fitFont(P.title, half * 2 - 128, 62));
      x.fillStyle = "#d1fae5";
      x.fillText(P.title, vx - half + 64, -H / 2 + 78);
      fromTag(x, st, vx - half + 64, -H / 2 + 150);
      const rest = noteChips(st, id, p).concat(state.chips.map(railChip));
      if (rest.length)
        chipRow(x, rest, vx, -H / 2 + 250, Math.min(P.viewVW, W) - 160, 44);
      const nr = state.cells.length;
      for (let c = 0; c < P.cols; c++) {
        x.font = F(800, 40);
        x.fillStyle = "#8a9bc2";
        x.textAlign = "center";
        x.fillText(String(c), gridX(P, c), gridY(P, 0) - TILE / 2 - 40);
      }
      for (let r = 0; r < nr; r++) {
        x.font = F(800, 40);
        x.fillStyle = "#8a9bc2";
        x.textAlign = "right";
        x.fillText(String(r), gridX(P, 0) - TILE / 2 - 30, gridY(P, r));
      }
      va.colPointers.forEach(
        (q) =>
          q.v != null &&
          q.v >= 0 &&
          q.v < P.cols &&
          chip(
            x,
            q.label,
            gridX(P, q.v),
            gridY(P, 0) - TILE / 2 - 120,
            40,
            "#fff",
            "#7c3aed",
            "#fff",
            3,
          ),
      );
      va.rowPointers.forEach(
        (q) =>
          q.v != null &&
          q.v >= 0 &&
          q.v < nr &&
          chip(
            x,
            q.label,
            gridX(P, 0) - TILE / 2 - 150,
            gridY(P, q.v),
            40,
            "#fff",
            "#7c3aed",
            "#fff",
            3,
          ),
      );
      for (let r = 0; r < nr; r++)
        for (let c = 0; c < state.cells[r].length; c++) {
          const txt = state.cells[r][c];
          const changed =
            dataState.anim &&
            p < 1 &&
            (vb.cells[r] || [])[c] !== (va.cells[r] || [])[c];
          const mk = marks
            .filter((m) => m.cell[0] === r && m.cell[1] === c)
            .pop();
          const cur = va.cursors.find((q) => q.r === r && q.c === c);
          const oy = changed ? -Math.sin(clamp(p, 0, 1) * Math.PI) * 30 : 0;
          x.save();
          x.translate(gridX(P, c), gridY(P, r) + oy);
          rr(x, 0, 0, TILE, TILE, 24);
          x.fillStyle =
            txt === "T"
              ? "#14532d"
              : txt === "F"
                ? "#3b1d1d"
                : txt === "Q"
                  ? "#713f12"
                  : txt === "·"
                    ? "#10162d"
                    : "#18213d";
          x.fill();
          let lw = 4,
            sc = "#3d4a78";
          if (cur) {
            lw = 12;
            sc = "#22d3ee";
          }
          if (mk) {
            lw = 9;
            sc = MARKC[mk.tone] || "#fff";
          }
          x.lineWidth = changed ? 10 : lw;
          x.strokeStyle = changed ? "#fbbf24" : sc;
          x.stroke();
          x.font = F(900, fitFont(txt, TILE - 24, 74));
          x.textAlign = "center";
          x.fillStyle = txt === "·" ? "#4b587c" : "#fff";
          x.fillText(txt, 0, 4);
          x.restore();
        }
      va.cursors.forEach((q) => {
        if (
          q.r == null ||
          q.c == null ||
          q.r < 0 ||
          q.r >= nr ||
          q.c < 0 ||
          q.c >= P.cols
        )
          return;
        chip(
          x,
          q.label,
          gridX(P, q.c),
          gridY(P, q.r) - TILE / 2 - 26,
          36,
          "#06121f",
          "#22d3ee",
          "#fff",
          3,
        );
      });
    });
  }
  function gridFrameLocal(P, id, st) {
    const va = st.views[id];
    const pts = [];
    va.cursors.forEach(
      (q) => q.r != null && q.c != null && pts.push([q.r, q.c]),
    );
    st.marks.forEach((m) => m.on === id && m.cell && pts.push(m.cell));
    const vb = viewsBefore(st)[id];
    va.cells.forEach((row, r) =>
      row.forEach((t, c) => (vb.cells[r] || [])[c] !== t && pts.push([r, c])),
    );
    if (!pts.length) pts.push([0, 0]);
    const rs = pts.map((q) => clamp(q[0], 0, Math.max(0, va.cells.length - 1))),
      cs = pts.map((q) => clamp(q[1], 0, P.cols - 1));
    const x1 = gridX(P, Math.min(...cs)) - TILE / 2,
      x2 = gridX(P, Math.max(...cs)) + TILE / 2,
      y1 = gridY(P, Math.min(...rs)) - TILE / 2,
      y2 = gridY(P, Math.max(...rs)) + TILE / 2;
    const vw = clamp(
      Math.max(x2 - x1, y2 - y1) + 560,
      REF,
      (40 * REF) / MIN_APP,
    );
    let cx = (x1 + x2) / 2,
      cy = (y1 + y2) / 2;
    const lx = Math.max(0, P.p.w / 2 - vw / 2),
      ly = Math.max(0, P.p.h / 2 - vw / 2);
    cx = clamp(cx, -lx, lx);
    cy = clamp(cy, -ly, ly);
    return { x: cx, y: -cy, vw };
  }

  /* ---------- COLLECTIONS: set · map · stack · queue ---------- */
  function drawColl(P, id, now) {
    const st = dataState.step,
      vb = dataState.before[id],
      va = dataState.after[id],
      p = dataState.prog;
    const list = (p >= 0.4 ? va : vb).items,
      W = P.p.w,
      H = P.p.h;
    const beforeMap = new Map(vb.items.map((i) => [i.id, i.t])),
      afterMap = new Map(va.items.map((i) => [i.id, i.t]));
    const marks = st.marks.filter((m) => m.on === id);
    const isAddedId = (i) =>
      !beforeMap.has(i.id) || beforeMap.get(i.id) !== i.t;
    const kindWord =
      { set: "SET", map: "MAP", stack: "STACK", queue: "QUEUE" }[P.kind] || "";
    P.p.redraw((x) => {
      panelBG(x, W, H, "#0a1023", "#3b2f73");
      x.textBaseline = "middle";
      x.textAlign = "left";
      x.font = F(900, fitFont(P.title, W - 128, 62));
      x.fillStyle = "#ede9fe";
      x.fillText(P.title, -W / 2 + 64, -H / 2 + 78);
      fromTag(x, st, -W / 2 + 64, -H / 2 + 150);
      const items = [
        {
          t: `size ${list.length}`,
          fg: "#e0e7ff",
          bg: "#1e1b4b",
          bd: "#6366f1",
        },
      ].concat(noteChips(st, id, p));
      if (p >= 0.4) {
        va.items
          .filter((i) => isAddedId(i) && dataState.anim)
          .slice(0, 3)
          .forEach((i) =>
            items.push({
              t: `added ${i.k != null ? i.k + " → " : ""}${i.t}`,
              fg: "#052e16",
              bg: "#4ade80",
              bd: "#bbf7d0",
            }),
          );
        vb.items
          .filter((i) => !afterMap.has(i.id) && dataState.anim)
          .slice(0, 3)
          .forEach((i) =>
            items.push({
              t: `removed ${i.k != null ? i.k + " → " : ""}${i.t}`,
              fg: "#fff",
              bg: "#7f1d1d",
              bd: "#fca5a5",
            }),
          );
      }
      va.chips.forEach((c) => items.push(railChip(c)));
      chipRow(x, items, 0, -H / 2 + 240, W - 140, 44);
      const rowsN = Math.max(
        1,
        Math.ceil(
          Math.max(list.length, vb.items.length, va.items.length, 1) / SET_COLS,
        ),
      );
      const tTop = -H / 2 + 330,
        tBot = Math.max(tTop + rowsN * PSY + 60, H / 2 - 120);
      rr(x, 0, (tTop + tBot) / 2, W - 110, tBot - tTop, 40);
      x.fillStyle = "#070c1c";
      x.fill();
      x.lineWidth = 5;
      x.strokeStyle = "#2b3a63";
      x.stroke();
      if (!list.length) {
        x.font = F(800, 56);
        x.fillStyle = "#5b6a8f";
        x.textAlign = "center";
        x.fillText(
          P.kind === "map" || P.kind === "set" ? "{ }  empty" : "[ ]  empty",
          0,
          (tTop + tBot) / 2,
        );
      }
      list.forEach((it, i) => {
        const s = slotOf(P, i);
        const added =
          isAddedId(it) && afterMap.has(it.id) && p < 1 && dataState.anim;
        const look =
          marks.some(
            (m) =>
              (m.item === it.id ||
                (m.idx != null && String(m.idx) === it.id)) &&
              m.tone === "look",
          ) && p >= 0.5;
        const mark = marks.find(
          (m) =>
            (m.item === it.id || (m.idx != null && String(m.idx) === it.id)) &&
            m.tone !== "look",
        );
        const sc = added ? 0.4 + 0.6 * easeIO(clamp((p - 0.4) / 0.6, 0, 1)) : 1;
        x.save();
        x.translate(s.x, s.y);
        x.scale(sc, sc);
        if (look) {
          x.shadowColor = "#facc15";
          x.shadowBlur = 50;
        }
        rr(x, 0, 0, PILL_W, PILL_H, 34);
        x.fillStyle =
          SET_HUES[hash(it.k != null ? it.k : it.t) % SET_HUES.length];
        x.fill();
        x.shadowBlur = 0;
        x.lineWidth = look || mark || isAddedId(it) ? 10 : 4;
        x.strokeStyle = look
          ? "#facc15"
          : mark
            ? MARKC[mark.tone] || "#fff"
            : isAddedId(it) && dataState.anim
              ? "#fff"
              : "rgba(255,255,255,.35)";
        x.stroke();
        x.textAlign = "center";
        x.fillStyle = "#fff";
        if (it.k != null) {
          x.font = F(850, fitFont(it.k, PILL_W - 40, 46, 850));
          x.fillStyle = "#cbd5e1";
          x.fillText(it.k, 0, -34);
          x.font = F(900, fitFont(it.t, PILL_W - 40, 76));
          x.fillStyle = "#fff";
          x.fillText(it.t, 0, 28);
        } else {
          x.font = F(900, fitFont(it.t, PILL_W - 36, 90));
          x.fillText(it.t, 0, 5);
        }
        x.restore();
        const tag =
          P.kind === "stack"
            ? i === 0
              ? "bottom"
              : i === list.length - 1
                ? "top"
                : ""
            : P.kind === "queue"
              ? i === 0
                ? "front"
                : i === list.length - 1
                  ? "back"
                  : ""
              : "";
        if (tag) {
          x.font = F(800, 34);
          x.fillStyle = "#a5b4fc";
          x.textAlign = "center";
          x.fillText(tag, s.x, s.y - PILL_H / 2 - 22);
        }
      });
      void kindWord;
    });
  }
  function collFrameLocal(P, id, st) {
    const va = st.views[id],
      vb = viewsBefore(st)[id];
    let i = -1;
    const m = st.marks.find((q) => q.on === id);
    if (m)
      i =
        m.item != null
          ? va.items.findIndex((q) => q.id === m.item)
          : m.idx != null
            ? m.idx
            : -1;
    if (i < 0 && m && m.item != null)
      i = vb.items.findIndex((q) => q.id === m.item);
    if (i < 0)
      i = va.items.findIndex((q) =>
        vb.items.every((b) => b.id !== q.id || b.t !== q.t),
      );
    let y = 0;
    if (P.p.h > REF && i >= 0)
      y = -clamp(slotOf(P, i).y, -P.p.h / 2 + REF / 2, P.p.h / 2 - REF / 2);
    else if (P.p.h > REF) y = P.p.h / 2 - REF / 2;
    return { x: 0, y, vw: REF };
  }

  const drawStruct = (id, now) => {
    const P = structP[id];
    if (!P || !dataState.step) return;
    if (P.kind === "array") drawArray(P, id, now);
    else if (P.kind === "grid") drawGrid(P, id, now);
    else drawColl(P, id, now);
  };
  const drawAllStructs = (now) =>
    structOrder.forEach((id) => drawStruct(id, now));
  function structFrame(st, id) {
    const P = structP[id];
    const f =
      P.kind === "array"
        ? arrayFrameLocal(P, id, st)
        : P.kind === "grid"
          ? gridFrameLocal(P, id, st)
          : collFrameLocal(P, id, st);
    return { x: P.p.x + f.x, y: P.p.y + f.y, vw: f.vw };
  }

  /* ================= BUILDER 5: ITERATION TABLE (world A) — columns come from the trace ================= */
  const tabState = {
    shown: 0,
    hl: -1,
    t0: 0,
    prog: 1,
    anim: false,
    scroll: 0,
    scrollTarget: 0,
    tour: null,
  };
  let tabP = null,
    TCOLS = [],
    rowLayCache = new Map();
  function setTableCols() {
    rowLayCache = new Map();
    const tb = trace.table;
    if (!tb) {
      TCOLS = [];
      return;
    }
    const font = F(800, 42),
      hf = F(900, 40);
    let cols = tb.columns.map((c, ci) => {
      let w = measure(c.h, hf) + 56;
      tb.rows
        .slice(0, 400)
        .forEach(
          (r) =>
            (w = Math.max(
              w,
              Math.min(measure(r.cells[ci] || "", font) + 56, 600),
            )),
        );
      return { h: c.h, w: Math.max(100, w) };
    });
    const tot = cols.reduce((a, c) => a + c.w, 0),
      lim = REF - 170;
    if (tot > lim) cols = cols.map((c) => ({ h: c.h, w: (c.w * lim) / tot }));
    TCOLS = cols;
  }
  function wrapCell(text, w) {
    const font = F(800, 42);
    if (measure(text, font) <= w) return [text];
    let ls = wrapWords(text, font, w, text.includes(", ") ? ", " : " ");
    const out = [];
    ls.forEach((l) => {
      if (measure(l, font) <= w) return out.push(l);
      let t = "";
      [...l].forEach((ch) => {
        if (measure(t + ch, font) > w) {
          out.push(t);
          t = ch;
        } else t += ch;
      });
      out.push(t);
    });
    return out.length > 4 ? out.slice(0, 3).concat([out[3] + "…"]) : out;
  }
  function rowLayout(ri) {
    let l = rowLayCache.get(ri);
    if (l) return l;
    const row = trace.table.rows[ri],
      cells = {};
    let lines = 1;
    TCOLS.forEach((col, ci) => {
      const t =
        (row.star && ci === TCOLS.length - 1
          ? row.cells[ci] + " ★"
          : row.cells[ci]) || "";
      cells[ci] = wrapCell(t, col.w - 24);
      lines = Math.max(lines, cells[ci].length);
    });
    l = { cells, h: lines * 54 + 44 };
    rowLayCache.set(ri, l);
    return l;
  }
  function drawTable(now) {
    if (!tabP || !trace || !trace.table) return;
    tabP.redraw((x) => {
      const W = tabP.w,
        H = tabP.h,
        rows = trace.table.rows.slice(0, tabState.shown);
      panelBG(x, W, H, "#0a1023", "#5b4512");
      x.textBaseline = "middle";
      x.textAlign = "left";
      x.font = F(900, 62);
      x.fillStyle = "#fef3c7";
      x.fillText("ITERATION TABLE", -W / 2 + 64, -H / 2 + 78);
      x.font = F(750, 42);
      x.fillStyle = "#8fa0c6";
      x.fillText(
        `${tabState.shown} of ${trace.table.rows.length} rows recorded`,
        -W / 2 + 64,
        -H / 2 + 150,
      );
      const tw = TCOLS.reduce((a, c) => a + c.w, 0),
        x0 = -tw / 2,
        hy = -H / 2 + 240;
      rr(x, 0, hy, tw + 40, 76, 20);
      x.fillStyle = "#1c1708";
      x.fill();
      let cx = x0;
      x.font = F(900, 40);
      x.fillStyle = "#fbbf24";
      TCOLS.forEach((c) => {
        x.textAlign = "center";
        x.fillText(c.h, cx + c.w / 2, hy + 2);
        cx += c.w;
      });
      const top = hy + 56,
        bot = H / 2 - 250;
      const lays = rows.map((_, i) => rowLayout(i));
      const offs = [0];
      lays.forEach((l, i) => offs.push(offs[i] + l.h + 12));
      x.save();
      x.beginPath();
      x.rect(-W / 2, top, W, bot - top);
      x.clip();
      lays.forEach((l, i) => {
        let y = top + 12 + offs[i] - tabState.scroll;
        if (y + l.h < top - 4 || y > bot + 4) return;
        const isHL = i === tabState.hl,
          isNew = isHL && tabState.anim;
        const a = isNew ? tabState.prog : 1;
        x.save();
        x.globalAlpha = a;
        x.translate(isNew ? (1 - easeIO(a)) * 160 : 0, 0);
        rr(x, 0, y + l.h / 2, tw + 40, l.h, 22);
        x.fillStyle = isHL ? "#2a2109" : "#10172e";
        x.fill();
        x.lineWidth = isHL ? 7 : 3;
        x.strokeStyle = isHL ? "#fbbf24" : "#26345c";
        x.stroke();
        let cx = x0;
        TCOLS.forEach((c, ci) => {
          const ls = l.cells[ci],
            star = rows[i].star && ci === TCOLS.length - 1;
          x.font = F(star ? 900 : 800, 42);
          x.fillStyle = star ? "#fde68a" : isHL ? "#fff" : "#c3cee8";
          x.textAlign = "center";
          ls.forEach((s, j) =>
            x.fillText(
              s,
              cx + c.w / 2,
              y + l.h / 2 - (ls.length - 1) * 27 + j * 54 + 2,
            ),
          );
          cx += c.w;
        });
        x.restore();
      });
      x.restore();
      if (!rows.length) {
        x.font = F(800, 50);
        x.fillStyle = "#5b6a8f";
        x.textAlign = "center";
        x.fillText("nothing recorded yet", 0, 0);
      }
      tabState._offs = offs;
      tabState._lays = lays;
      tabState._view = bot - top - 24;
    });
  }
  function tableScrollFor(i) {
    const offs = tabState._offs,
      lays = tabState._lays,
      view = tabState._view;
    if (!offs || i < 0 || !lays[i]) return 0;
    const rowBot = offs[i] + lays[i].h;
    return Math.max(0, rowBot - view);
  }

  /* ================= INTRO + ANSWER CARDS (world A) ================= */
  const introState = { hl: null };
  let introP = null,
    ansP = null;
  function tilesRow(x, cells, cy, maxW, goldA, goldB, cap) {
    x.save();
    const n = cells.length;
    if (!n) {
      x.font = F(800, 46);
      x.fillStyle = "#5b6a8f";
      x.textAlign = "center";
      x.fillText("[ ]  empty", 0, cy);
      x.restore();
      return;
    }
    const step = Math.min(cap || 150, maxW / n),
      ts = step * 0.86,
      fs = Math.round(ts * 0.62);
    for (let i = 0; i < n; i++) {
      const cx = (i - (n - 1) / 2) * step,
        gold = i >= goldA && i <= goldB;
      rr(x, cx, cy, ts, ts, ts * 0.2);
      x.fillStyle = gold ? "#713f12" : "#155e75";
      x.fill();
      x.lineWidth = gold ? 8 : 4;
      x.strokeStyle = gold ? "#fbbf24" : "#67e8f9";
      x.stroke();
      x.font = F(900, fitFont(cells[i], ts - 14, fs));
      x.fillStyle = "#fff";
      x.textAlign = "center";
      x.textBaseline = "middle";
      x.fillText(cells[i], cx, cy + 3);
      if (fs >= 40) {
        x.font = F(800, Math.max(34, Math.round(fs * 0.45)));
        x.fillStyle = "#8a9bc2";
        x.fillText(String(i), cx, cy + ts / 2 + 36);
      }
    }
    x.restore();
  }
  function drawIntro() {
    if (!introP || !trace) return;
    introP.redraw((x) => {
      const W = introP.w,
        H = introP.h,
        pr = trace.problem;
      panelBG(x, W, H, "#0d0f2a", "#4338ca");
      x.textBaseline = "middle";
      const tag = `LEETCODE ${pr.id}  ·  ${String(pr.difficulty).toUpperCase()}`;
      chip(
        x,
        tag,
        -W / 2 + 64 + chipW(tag, 42) / 2,
        -H / 2 + 90,
        42,
        "#111",
        "#fbbf24",
        null,
      );
      x.textAlign = "left";
      let y = -H / 2 + 210;
      const tf = F(900, 72);
      wrapWords(pr.title, tf, W - 128)
        .slice(0, 3)
        .forEach((l) => {
          x.font = tf;
          x.fillStyle = "#fff";
          x.fillText(l, -W / 2 + 64, y);
          y += 86;
        });
      const hi = introState.hl;
      y += 14;
      x.font = F(800, 44);
      x.fillStyle = hi === "input" ? "#fff" : "#c7d2fe";
      wrapWords("Goal: " + pr.goal, F(800, 44), W - 128)
        .slice(0, 3)
        .forEach((l) => {
          x.fillText(l, -W / 2 + 64, y);
          y += 56;
        });
      y += 36;
      const ins = trace.intro,
        avail = H / 2 - 290 - y;
      const per = Math.min(250, avail / Math.max(1, ins.length));
      ins.forEach((inp) => {
        x.textAlign = "left";
        x.font = F(850, 42);
        x.fillStyle = hi === "input" ? "#67e8f9" : "#93a3c8";
        x.fillText(`INPUT  ${inp.label}`, -W / 2 + 64, y);
        if (inp.kind === "tiles")
          tilesRow(
            x,
            inp.cells,
            y + per * 0.5,
            W - 200,
            -1,
            -2,
            Math.min(130, per * 0.62),
          );
        else if (inp.kind === "scalar") {
          chip(
            x,
            inp.text,
            -W / 2 + 64 + chipW(inp.text, 54) / 2,
            y + 74,
            54,
            "#fff",
            "#155e75",
            "#67e8f9",
            4,
          );
        } else {
          const g = inp.grid.slice(0, 6),
            cs = Math.min(70, (per - 50) / Math.max(1, g.length));
          g.forEach((row, r) =>
            row.slice(0, 14).forEach((c, ci) => {
              const cx = (ci - (Math.min(row.length, 14) - 1) / 2) * (cs + 8);
              rr(x, cx, y + 50 + r * (cs + 6) + cs / 2, cs, cs, 10);
              x.fillStyle = "#155e75";
              x.fill();
              x.font = F(850, fitFont(c, cs - 8, Math.round(cs * 0.55)));
              x.fillStyle = "#fff";
              x.textAlign = "center";
              x.fillText(c, cx, y + 52 + r * (cs + 6) + cs / 2);
            }),
          );
        }
        y += per;
      });
      const how = [
        ["1", "follow the arrows of the flowchart"],
        ["2", "zoom inside each block to evaluate it"],
        ["3", "see the data change right beside it"],
      ];
      how.forEach((h, i) => {
        const yy = H / 2 - 250 + i * 76,
          on = hi === "how";
        x.beginPath();
        x.arc(-W / 2 + 100, yy, 31, 0, 7);
        x.fillStyle = on ? "#facc15" : "#312e81";
        x.fill();
        x.fillStyle = on ? "#111" : "#e0e7ff";
        x.font = F(900, 40);
        x.textAlign = "center";
        x.fillText(h[0], -W / 2 + 100, yy + 2);
        x.textAlign = "left";
        x.font = F(800, 44);
        x.fillStyle = on ? "#fff" : "#93a3c8";
        x.fillText(h[1], -W / 2 + 156, yy + 2);
      });
    });
  }
  function drawAnswer() {
    if (!ansP || !trace) return;
    const A = trace.answer,
      last = steps[steps.length - 1];
    ansP.redraw((x) => {
      const W = ansP.w,
        H = ansP.h;
      panelBG(x, W, H, "#150f22", "#b45309");
      x.textBaseline = "middle";
      x.textAlign = "left";
      x.font = F(900, 62);
      x.fillStyle = "#fde68a";
      x.fillText("ANSWER", -W / 2 + 64, -H / 2 + 78);
      x.font = F(750, 42);
      x.fillStyle = "#8fa0c6";
      x.fillText(
        `← from block ${FLOW_NODES.findIndex((n) => n.id === last.node) + 1} · ${last.title}`,
        -W / 2 + 64,
        -H / 2 + 150,
      );
      x.textAlign = "center";
      const lines = wrapWords(A.value, F(900, 120), W - 160);
      const fs = lines.length > 1 ? 120 : fitFont(A.value, W - 160, 340);
      x.font = F(900, fs);
      x.fillStyle = "#fff";
      lines
        .slice(0, 3)
        .forEach((l, i) =>
          x.fillText(
            lines.length > 1 ? l : A.value,
            0,
            -H / 2 + 430 + (i - (Math.min(lines.length, 3) - 1) / 2) * fs * 1.1,
          ),
        );
      if (A.caption) {
        x.font = F(800, 54);
        x.fillStyle = "#fcd34d";
        wrapWords(A.caption, F(800, 54), W - 160)
          .slice(0, 2)
          .forEach((l, i) => x.fillText(l, 0, -H / 2 + 650 + i * 64));
      }
      if (A.tiles)
        tilesRow(
          x,
          A.tiles.cells,
          -H / 2 + 840,
          W - 200,
          A.tiles.from,
          A.tiles.to,
        );
    });
  }

  /* ================= VARIABLES / REGISTERS PANEL (Square 2 top) ================= */
  const varsState = {
    step: null,
    prog: 1,
    anim: false,
    t0: 0,
    target: null,
    opLabel: "",
    chipPos: {},
    onDone: null,
  };
  let varsP = null;
  function buildStripChips(step, useAfter) {
    if (!step) return [];
    const sc = useAfter ? step.varsAfter : step.varsBefore;
    if (!sc) return step.strip || [];
    const byK = new Map((step.strip || []).map((c) => [c.k, c.t]));
    return (step.strip || []).map((c) => {
      if (!(c.k in sc)) return c;
      const v = sc[c.k];
      const txt = Array.isArray(v)
        ? `${c.k} = [${v.slice(0, 8).join(", ")}${v.length > 8 ? ", …" : ""}]`
        : `${c.k} = ${typeof v === "string" ? qs(v) : v}`;
      return { k: c.k, t: txt || byK.get(c.k) };
    });
  }
  function detectScalarDelta(st) {
    if (!st || !st.varsBefore || !st.varsAfter) return null;
    for (const c of st.strip || []) {
      const k = c.k;
      const vb = st.varsBefore[k],
        va = st.varsAfter[k];
      if (vb === undefined || va === undefined) continue;
      if (typeof vb === "number" && typeof va === "number" && vb !== va) {
        const diff = va - vb;
        return { k, op: diff > 0 ? `+ ${diff}` : `${diff}` };
      }
      if (JSON.stringify(vb) !== JSON.stringify(va) && !Array.isArray(va)) {
        return { k, op: `→ ${va}` };
      }
    }
    return null;
  }
  function drawVars() {
    if (!varsP || !varsState.step) return;
    const st = varsState.step;
    const showAfter = !varsState.anim || varsState.prog >= 0.55;
    const chips = buildStripChips(st, showAfter);
    varsState.chipPos = {};
    varsP.redraw((x) => {
      const W = varsP.w,
        H = varsP.h;
      panelBG(x, W, H, "#0a1023", "#312e81");
      x.textBaseline = "middle";
      x.textAlign = "left";
      x.font = F(900, 52);
      x.fillStyle = "#c7d2fe";
      x.fillText("VARIABLES", -W / 2 + 64, -H / 2 + 66);
      const CS = 46,
        maxW = W - 128;
      const rowsC = [[]];
      let rw = 0;
      chips.forEach((c) => {
        const w = chipW(c.t, CS);
        if (rw + w > maxW && rowsC[rowsC.length - 1].length) {
          rowsC.push([]);
          rw = 0;
        }
        rowsC[rowsC.length - 1].push({ ...c, w });
        rw += w + 20;
      });
      let yy = -H / 2 + 166;
      rowsC.forEach((r) => {
        let cx = -W / 2 + 64;
        r.forEach((c) => {
          const isTgt = varsState.target === c.k;
          const hot = isTgt || (st.highlightCells && st.highlightCells.includes(c.k));
          const xPos = cx + c.w / 2;
          varsState.chipPos[c.k] = { x: xPos, y: yy, w: c.w };
          const sc = isTgt && varsState.anim ? 1 + Math.sin(clamp(varsState.prog, 0, 1) * Math.PI) * 0.16 : 1;
          x.save();
          x.translate(xPos, yy);
          x.scale(sc, sc);
          chip(
            x,
            c.t,
            0,
            0,
            CS,
            hot ? "#111" : "#dbe4ff",
            isTgt ? "#fde047" : hot ? "#facc15" : "#161f3d",
            isTgt ? "#fff" : hot ? "#fff" : "#3d4c74",
            hot ? 5 : 3,
          );
          if (isTgt && varsState.opLabel && varsState.anim) {
            const p = varsState.prog;
            const popA = p < 0.85 ? Math.min(1, p * 4) : (1 - p) / 0.15;
            x.globalAlpha = clamp(popA, 0, 1);
            chip(x, varsState.opLabel, 0, -72 - Math.sin(p * Math.PI) * 18, 40, "#052e16", "#4ade80", "#bbf7d0", 4);
          }
          x.restore();
          cx += c.w + 20;
        });
        yy += 94;
      });
    });
  }

  /* ================= CAMERA & TWEENING (Square 1 & Square 2) ================= */
  const cam = { x: 0, y: 0, vw: REF };
  const cam2 = { x: 0, y: 0, vw: REF };
  let tween = null,
    tween2 = null;
  function applyCam() {
    camera.position.x = cam.x;
    camera.position.y = cam.y;
    camera.zoom = REF / cam.vw;
    camera.updateProjectionMatrix();
  }
  function applyCam2() {
    camera2.position.x = cam2.x;
    camera2.position.y = cam2.y;
    camera2.zoom = REF / cam2.vw;
    camera2.updateProjectionMatrix();
  }
  function cutTo(f) {
    tween = null;
    cam.x = f.x;
    cam.y = f.y;
    cam.vw = f.vw;
  }
  function cutTo2(f) {
    tween2 = null;
    cam2.x = f.x;
    cam2.y = f.y;
    cam2.vw = f.vw;
  }
  function mkTween(c, f, dur, done) {
    dur = Math.max(1, (dur * 0.5) / speed);
    const fx = c.x,
      fy = c.y,
      fw = c.vw;
    const d = Math.hypot(f.x - fx, f.y - fy),
      big = Math.max(fw, f.vw);
    const zr = Math.log(f.vw / fw);
    const zooming = Math.abs(zr) > 0.35;
    const needPan = d > 0.04 * big;
    let mode;
    if (!zooming) mode = "direct";
    else if (!needPan) mode = "zoom";
    else mode = zr < 0 ? "panZoom" : "zoomPan";
    return {
      fx,
      fy,
      fw,
      tx: f.x,
      ty: f.y,
      tw: f.vw,
      t0: performance.now(),
      dur,
      mode,
      done,
    };
  }
  function flyTo(f, dur, done) {
    tween = mkTween(cam, f, dur, done);
  }
  function flyTo2(f, dur, done) {
    tween2 = mkTween(cam2, f, dur, done);
  }
  function stepCam(c, T, now) {
    if (!T) return null;
    const p = clamp((now - T.t0) / T.dur, 0, 1);
    const logVw = (e) => Math.exp(lerp(Math.log(T.fw), Math.log(T.tw), e));
    if (T.mode === "direct") {
      const e = easeIO(p);
      c.vw = lerp(T.fw, T.tw, e);
      c.x = lerp(T.fx, T.tx, e);
      c.y = lerp(T.fy, T.ty, e);
    } else if (T.mode === "zoom") {
      const e = easeIO(p);
      c.vw = logVw(e);
      c.x = lerp(T.fx, T.tx, e);
      c.y = lerp(T.fy, T.ty, e);
    } else if (T.mode === "panZoom") {
      const ep = easeIO(clamp(p / 0.65, 0, 1));
      const ez = easeIO(clamp((p - 0.1) / 0.9, 0, 1));
      c.x = lerp(T.fx, T.tx, ep);
      c.y = lerp(T.fy, T.ty, ep);
      c.vw = logVw(ez);
    } else {
      const ez = easeIO(clamp(p / 0.72, 0, 1));
      const ep = easeIO(clamp((p - 0.18) / 0.82, 0, 1));
      c.vw = logVw(ez);
      c.x = lerp(T.fx, T.tx, ep);
      c.y = lerp(T.fy, T.ty, ep);
    }
    if (p >= 1) {
      c.x = T.tx;
      c.y = T.ty;
      c.vw = T.tw;
      const cb = T.done;
      T = null;
      cb && cb();
    }
    return T;
  }
  function tickCam(now) {
    tween = stepCam(cam, tween, now);
    tween2 = stepCam(cam2, tween2, now);
  }
  /* cross-fade of Square 1 (Flow world vs Eval block) */
  function updateWorldAlpha() {
    const ratio = cam.vw / (REF * evalState.k),
      lr = Math.log(ratio);
    const aB =
      1 -
      smooth(
        clamp((lr - Math.log(1.5)) / (Math.log(3.6) - Math.log(1.5)), 0, 1),
      );
    const aA = smooth(
      clamp((lr - Math.log(1.8)) / (Math.log(6) - Math.log(1.8)), 0, 1),
    );
    const setA = (m, a) => {
      if (!m) return;
      m.material.opacity = a;
      m.visible = a > 0.002;
    };
    setA(dotsA, aA);
    setA(flowP && flowP.mesh, aA);
    setA(introP && introP.mesh, aA);
    setA(ansP && ansP.mesh, aA);
    worldB.visible = aB > 0.002;
    setA(dotsB, aB);
    setA(evalP && evalP.mesh, aB);
  }

  /* ================= NARRATION (TTS + karaoke) ================= */
  let voiceOn = true,
    speed = 1,
    kTimer = null,
    capWords = [];
  function renderCaption(text) {
    const el = $("captionText");
    el.innerHTML = "";
    capWords = [];
    let pos = 0;
    text.split(/(\s+)/).forEach((t) => {
      if (!t) return;
      if (/^\s+$/.test(t)) {
        el.appendChild(document.createTextNode(" "));
        pos += t.length;
        return;
      }
      const sp = document.createElement("span");
      sp.className = "w";
      sp.textContent = t;
      el.appendChild(sp);
      capWords.push({ el: sp, s: pos, e: pos + t.length });
      pos += t.length;
    });
    $("caption").style.visibility = text ? "visible" : "hidden";
  }
  function hlWord(i) {
    capWords.forEach((w, k) => {
      w.el.classList.toggle("active", k === i);
      w.el.classList.toggle("done", k < i);
    });
  }
  function estDur(text) {
    return clamp((text.split(/\s+/).length * 260) / speed + 150, 500, 6000);
  }
  function pickVoice() {
    const vs = speechSynthesis.getVoices(),
      sel = $("voiceSel").value;
    if (sel) {
      const v = vs.find((v) => v.name === sel);
      if (v) return v;
    }
    return (
      vs.find((v) =>
        /Google US English|Samantha|Aria|Jenny|Guy/i.test(v.name),
      ) ||
      vs.find((v) => /^en[-_]US/i.test(v.lang)) ||
      vs.find((v) => /^en/i.test(v.lang)) ||
      null
    );
  }
  function populateVoices() {
    if (!("speechSynthesis" in window)) return;
    const vs = speechSynthesis.getVoices().filter((v) => /^en/i.test(v.lang));
    const sel = $("voiceSel"),
      cur = sel.value;
    sel.innerHTML =
      '<option value="">Voice: auto</option>' +
      vs
        .map((v) => `<option value="${v.name}">${v.name.slice(0, 26)}</option>`)
        .join("");
    sel.value = cur;
  }
  if ("speechSynthesis" in window) {
    populateVoices();
    speechSynthesis.onvoiceschanged = populateVoices;
  }
  function speak(text, tok, onEnd) {
    renderCaption(text);
    hlWord(-1);
    const dur = estDur(text);
    let fin = false;
    const finish = () => {
      if (fin || tok !== playToken) return;
      fin = true;
      clearInterval(kTimer);
      hlWord(capWords.length);
      onEnd && onEnd();
    };
    const wts = capWords.map((w) => w.e - w.s + 2),
      tot = wts.reduce((a, b) => a + b, 0) || 1;
    const timerK = () => {
      const t0 = performance.now();
      clearInterval(kTimer);
      kTimer = setInterval(() => {
        if (tok !== playToken) {
          clearInterval(kTimer);
          return;
        }
        const f = ((performance.now() - t0) / dur) * tot;
        let acc = 0,
          i = 0;
        while (i < wts.length && acc + wts[i] < f) {
          acc += wts[i];
          i++;
        }
        hlWord(Math.min(i, capWords.length - 1));
      }, 60);
    };
    const synth = window.speechSynthesis;
    if (voiceOn && synth && synth.getVoices().length) {
      const u = new SpeechSynthesisUtterance(text);
      u.rate = clamp(1 + (speed - 1) * 0.25, 0.75, 1.5);
      const v = pickVoice();
      if (v) u.voice = v;
      let bnd = false;
      u.onboundary = (e) => {
        if (tok !== playToken || (e.name && e.name !== "word")) return;
        if (!bnd) {
          bnd = true;
          clearInterval(kTimer);
        }
        let i = capWords.findIndex((w) => e.charIndex < w.e);
        if (i < 0) i = capWords.length - 1;
        hlWord(i);
      };
      u.onend = finish;
      u.onerror = finish;
      synth.speak(u);
      timerK();
      later(finish, dur * 2.6 + 2500);
    } else {
      timerK();
      later(finish, dur);
    }
  }

  /* ================= PLAYER (beat sequencer) ================= */
  let steps = [],
    curIdx = -1,
    playing = false,
    completed = false,
    playToken = 0,
    timers = [];
  function later(fn, ms) {
    const tok = playToken;
    const id = setTimeout(() => {
      if (tok === playToken) fn();
    }, ms);
    timers.push(id);
    return id;
  }
  function cancelPlayer() {
    playToken++;
    timers.forEach(clearTimeout);
    timers = [];
    clearInterval(kTimer);
    travel = null;
    varsState.onDone = null;
    varsState.anim = false;
    dataState.onDone = null;
    tabState.onDone = null;
    if ("speechSynthesis" in window) speechSynthesis.cancel();
  }
  function runBeats(beats, tok, done) {
    let i = 0;
    const next = () => {
      if (tok !== playToken) return;
      if (i >= beats.length) {
        done && done();
        return;
      }
      const b = beats[i++];
      const hasTrigger = !!(b.enter && b.enter.length > 0);
      let needSay = !!b.say,
        needTrigger = hasTrigger,
        needMin = !hasTrigger && !b.say,
        fired = false;
      const chk = () => {
        if (fired || needSay || needTrigger || needMin) return;
        fired = true;
        next();
      };
      if (b.enter) {
        if (hasTrigger)
          b.enter(() => {
            if (tok !== playToken) return;
            const finishTrigger = () => {
              needTrigger = false;
              chk();
            };
            if (!b.say && b.dwell) later(finishTrigger, b.dwell / speed);
            else finishTrigger();
          });
        else b.enter();
      }
      if (needMin) {
        const minMs = typeof b.min === "function" ? b.min() : b.min || 550;
        later(() => {
          needMin = false;
          chk();
        }, minMs / speed);
      }
      if (b.say)
        speak(b.say, tok, () => {
          needSay = false;
          chk();
        });
    };
    next();
  }
  function setDest(t) {
    $("destPill").textContent = t;
  }
  function setStepPill() {
    const st = steps[curIdx];
    $("stepPill").textContent =
      curIdx < 0
        ? "INTRO"
        : `STEP ${curIdx + 1} / ${steps.length}` +
          (st && st.iteration != null ? `  ·  ITER ${st.iteration + 1}` : "");
  }
  function updateTimeline() {
    document.querySelectorAll(".tmark").forEach((m) => {
      const a = +m.dataset.a,
        b = +m.dataset.b;
      m.classList.toggle("seen", a <= curIdx);
      m.classList.toggle("cur", curIdx >= a && curIdx <= b);
    });
    $("timeMeta").textContent = `${Math.max(0, curIdx + 1)} / ${steps.length}`;
    setStepPill();
  }
  function buildTimeline() {
    const tl = $("timeline");
    tl.innerHTML = "";
    const bucket = Math.max(1, Math.ceil(steps.length / 140));
    for (let a = 0; a < steps.length; a += bucket) {
      const b = Math.min(steps.length - 1, a + bucket - 1),
        st = steps[a];
      const m = document.createElement("button");
      m.className = "tmark";
      m.dataset.a = a;
      m.dataset.b = b;
      m.style.setProperty("--c", NODE_COLOR[st.node]);
      m.title =
        bucket > 1
          ? `steps ${a + 1}–${b + 1}`
          : `${a + 1}. ${st.title}` +
            (st.iteration != null ? ` (iteration ${st.iteration + 1})` : "");
      m.onclick = () => previewMicro(a);
      tl.appendChild(m);
    }
  }
  function prepareStep(idx) {
    const st = steps[idx];
    flowState.visited = new Set();
    flowState.counts = {};
    flowState.lit = new Set();
    flowState.finale = false;
    for (let k = 0; k < idx; k++) {
      const nd = steps[k].node;
      flowState.visited.add(nd);
      flowState.counts[nd] = (flowState.counts[nd] || 0) + 1;
      if (k > 0) flowState.lit.add(steps[k - 1].node + ">" + nd);
    }
    flowState.active = st.prev;
    flowState.travelKey = null;
    drawFlow();
    clearTrail();
    token.visible = false;
    dataState.step = st;
    dataState.before = viewsBefore(st);
    dataState.after = st.views;
    dataState.prog = 0;
    dataState.anim = false;
    dataState.dest = null;
    structOrder.forEach((id) => {
      const P = structP[id];
      if (P.kind === "array") {
        const f = arrayFrameLocal(P, id, st);
        P.viewX = f.x;
        P.viewVW = f.vw;
      } else {
        P.viewX = 0;
        P.viewVW = REF;
      }
    });
    drawAllStructs(performance.now());
    if (trace.table) {
      tabState.shown = steps.slice(0, idx).filter((s) => s.iterationEnd).length;
      tabState.hl = tabState.shown - 1;
      tabState.anim = false;
      tabState.tour = null;
      drawTable(performance.now());
      tabState.scroll = tabState.scrollTarget = tableScrollFor(tabState.hl);
      drawTable(performance.now());
    }
    evalState.step = st;
    evalState.reveal = 0;
    drawEval(performance.now());
    varsState.step = st;
    varsState.prog = 0;
    varsState.anim = false;
    varsState.target = null;
    varsState.opLabel = "";
    drawVars();
  }
  function arriveStep(st) {
    if (st.prev) flowState.lit.add(st.prev + ">" + st.node);
    flowState.visited.add(st.node);
    flowState.counts[st.node] = (flowState.counts[st.node] || 0) + 1;
    flowState.active = st.node;
    flowState.travelKey = null;
    drawFlow();
  }
  const destLabel = (d) =>
    structP[d]
      ? structP[d].title
          .split(/\s{2,}|\(/)[0]
          .trim()
          .toUpperCase()
      : d.toUpperCase();
  function setDataPill(t) {
    const el = $("dataPill");
    if (el) el.textContent = t;
  }
  function dataOverviewFrame() {
    const panels = [varsP, ...structOrder.map((id) => structP[id].p), trace && trace.table ? tabP : null].filter(Boolean);
    if (!panels.length) return { x: 0, y: 0, vw: REF };
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity;
    panels.forEach((p) => {
      minX = Math.min(minX, p.x - p.w / 2);
      maxX = Math.max(maxX, p.x + p.w / 2);
      minY = Math.min(minY, p.y - p.h / 2);
      maxY = Math.max(maxY, p.y + p.h / 2);
    });
    const vw = Math.max((maxX - minX) * 1.04, (maxY - minY) * 1.04, REF);
    return { x: (minX + maxX) / 2, y: (minY + maxY) / 2, vw };
  }
  function syncDataAction(st, done) {
    const d = st.destination;
    const isS = !!structP[d];
    const structChanged = isS && ((st.marks && st.marks.length > 0) || JSON.stringify(viewsBefore(st)[d]) !== JSON.stringify(st.views[d]));
    const scalar = detectScalarDelta(st);
    const shownRow = steps.slice(0, st.id + 1).filter((s) => s.iterationEnd).length;

    if (d === "table" && trace.table) {
      setDataPill(`TABLE · ROW ${shownRow}`);
      flyTo2({ x: tabP.x, y: tabP.y, vw: Math.max(tabP.w, tabP.h) * 1.04 }, 900, () => {
        const now = performance.now();
        tabState.shown = shownRow;
        tabState.hl = shownRow - 1;
        tabState.t0 = now;
        tabState.prog = 0;
        tabState.anim = true;
        tabState.onDone = done || null;
        drawTable(now);
        tabState.scrollTarget = tableScrollFor(shownRow - 1);
      });
      return;
    }

    if (structChanged) {
      const P = structP[d];
      setDataPill(destLabel(d));
      flyTo2({ x: P.p.x, y: P.p.y, vw: Math.max(P.p.w * 1.04, P.p.h * 1.04, REF) }, 850, () => {
        dataState.dest = d;
        dataState.anim = true;
        dataState.t0 = performance.now();
        dataState.onDone = done || null;
      });
      return;
    }

    if (scalar && varsState.chipPos[scalar.k]) {
      const pos = varsState.chipPos[scalar.k];
      setDataPill(`${scalar.k} ${scalar.op}`);
      flyTo2({ x: varsP.x + pos.x, y: varsP.y - pos.y, vw: 760 }, 750, () => {
        varsState.target = scalar.k;
        varsState.opLabel = scalar.op;
        varsState.prog = 0;
        varsState.anim = true;
        varsState.t0 = performance.now();
        varsState.onDone = done || null;
        drawVars();
      });
      return;
    }

    setDataPill("DATA");
    done && done();
  }

  function microBeats(idx) {
    const st = steps[idx];
    const norm = (s) => String(s || "").replace(/\s+/g, " ").trim();
    const ev = st.evaluate;
    const hasValues = !!norm(ev.substituted) && norm(ev.substituted) !== norm(ev.symbolic);
    const hasResult = !!norm(ev.result) && norm(ev.result) !== norm(ev.substituted) && norm(ev.result) !== norm(ev.symbolic);
    const beats = [
      {
        enter: (done) => {
          setDest("ALGORITHM");
          setDataPill("DATA OVERVIEW");
          flyTo2(dataOverviewFrame(), 900);
          const f = flowReturnFrame();
          const wasFar =
            Math.hypot(cam.x - f.x, cam.y - f.y) > 40 ||
            Math.abs(cam.vw - f.vw) > 40;
          if (wasFar) flyTo(f, 1600, done);
          else done();
        },
      },
      { enter: (done) => startTravel(st, done), say: "" },
      {
        enter: (done) => {
          setDest(`INSIDE · ${st.title}`);
          placeWorldB(st.node);
          drawEval(performance.now());
          flyTo(toGlobal(insideFrame()), 1800, () => {
            revealLine(0);
            done();
          });
        },
        say: !hasValues && st.say.values ? st.say.values : "",
        dwell: 320,
      },
    ];
    let li = 1;
    if (hasValues) {
      const idxL = li++;
      beats.push({
        enter: (done) => {
          revealLine(idxL);
          syncDataAction(st, done);
        },
        say: st.say.values,
        dwell: 550,
      });
    } else {
      beats.push({
        enter: (done) => syncDataAction(st, done),
        say: "",
        dwell: 550,
      });
    }
    if (hasResult) {
      const idxL = li++;
      beats.push({ enter: () => revealLine(idxL), say: st.say.verdict, min: 550 });
    }
    return beats;
  }
  const speakVal = (v) => {
    if (typeof v === "string") return `“${v}”`;
    if (Array.isArray(v))
      return `the list ${v
        .slice(0, 12)
        .map((x) => (Array.isArray(x) ? "a row" : x))
        .join(", ")}${v.length > 12 ? " and more" : ""}`;
    return String(v);
  };
  function introBeats() {
    const pr = trace.problem;
    const inputs = trace.intro
      .map((i) => `${i.label} is ${speakVal(trace.input[i.name])}`)
      .join(", and ");
    return [
      {
        enter: () => {
          setDest("INTRO");
          introState.hl = null;
          drawIntro();
          cutTo({ x: introP.x, y: introP.y, vw: REF });
        },
        say: `LeetCode ${pr.id}: ${pr.title}.`,
      },
      {
        enter: () => {
          introState.hl = "input";
          drawIntro();
        },
        say: `Our input: ${inputs}. ${pr.goal}`,
      },
      {
        enter: () => {
          introState.hl = "how";
          drawIntro();
        },
        say: "We will follow the flowchart arrow by arrow, zoom inside each block, and watch the data change right beside it.",
      },
      {
        enter: (done) => {
          setDest("ALGORITHM");
          flyTo(flowReturnFrame(), 1700, done);
        },
        say: trace.table
          ? "Below is the flowchart. It is our code. The table lives next to it, and the data lives inside each block."
          : "Below is the flowchart. It is our code, and the data lives inside each block.",
      },
    ];
  }
  function finaleBeats() {
    const beats = [
      {
        enter: (done) => {
          setDest("FINALE · FLOW");
          flowState.active = null;
          flowState.finale = true;
          drawFlow();
          clearTrail();
          flyTo(flowReturnFrame(), 1500, done);
        },
        say: "Here is every arrow we followed through the flowchart.",
      },
    ];
    if (trace.table && trace.table.rows.length)
      beats.push({
        enter: (done) => {
          setDest("FINALE · TABLE");
          tabState.shown = trace.table.rows.length;
          tabState.hl = 0;
          tabState.anim = false;
          drawTable(performance.now());
          tabState.scroll = tabState.scrollTarget = 0;
          flyTo2({ x: tabP.x, y: tabP.y, vw: Math.max(tabP.w, tabP.h) * 1.04 }, 1000, () => {
            tabState.tour = {
              t0: performance.now(),
              dur:
                Math.min(15000, Math.max(1100, trace.table.rows.length * 350)) /
                speed,
              onDone: done,
            };
          });
          setDataPill("FINALE · TABLE");
        },
        say: "And here is every row, recorded in the table.",
      });
    beats.push({
      enter: (done) => {
        setDest("ANSWER");
        setDataPill("FINAL DATA");
        flyTo2(dataOverviewFrame(), 1000);
        flyTo({ x: ansP.x, y: ansP.y, vw: REF }, 1400, done);
      },
      say: `So the answer is ${trace.answer.value === "“”" ? "the empty string" : trace.answer.value}.`,
    });
    return beats;
  }

  function presentMicro(idx, autoplay, withIntro) {
    if (idx < 0 || idx >= steps.length) return;
    cancelPlayer();
    const tok = playToken;
    playing = autoplay;
    completed = false;
    $("playBtn").textContent = autoplay ? "⏸" : "▶";
    curIdx = idx;
    prepareStep(idx);
    updateTimeline();
    const beats = (withIntro ? introBeats() : []).concat(microBeats(idx));
    runBeats(beats, tok, () => {
      if (steps[idx].node === "end") {
        runBeats(finaleBeats(), tok, () => {
          completed = true;
          playing = false;
          $("playBtn").textContent = "▶";
          toast(`Done — answer ${trace.outputText}`);
        });
        return;
      }
      completed = true;
      if (autoplay && playing) later(() => presentMicro(idx + 1, true), 250);
      else $("playBtn").textContent = "▶";
    });
  }
  function previewMicro(idx) {
    cancelPlayer();
    playing = false;
    completed = false;
    $("playBtn").textContent = "▶";
    curIdx = idx;
    prepareStep(idx);
    arriveStep(steps[idx]);
    updateTimeline();
    setDest("ALGORITHM");
    cutTo(flowReturnFrame());
    cutTo2(dataOverviewFrame());
    renderCaption(steps[idx].say.travel + "  (press ▶)");
  }
  function showIntroIdle() {
    cancelPlayer();
    playing = false;
    completed = false;
    $("playBtn").textContent = "▶";
    curIdx = -1;
    prepareStep(0);
    flowState.active = null;
    drawFlow();
    introState.hl = null;
    drawIntro();
    cutTo({ x: introP.x, y: introP.y, vw: REF });
    cutTo2(dataOverviewFrame());
    setDataPill("DATA OVERVIEW");
    setDest("INTRO");
    updateTimeline();
    renderCaption("Press ▶ to start the walkthrough.");
  }
  function togglePlay() {
    if (playing) {
      playing = false;
      $("playBtn").textContent = "▶";
      cancelPlayer();
      return;
    }
    if (curIdx < 0) {
      presentMicro(0, true, true);
      return;
    }
    if (completed && curIdx < steps.length - 1) presentMicro(curIdx + 1, true);
    else presentMicro(curIdx, true);
  }
  $("playBtn").onclick = togglePlay;
  $("nextBtn").onclick = () => {
    if (curIdx < steps.length - 1) presentMicro(curIdx + 1, false);
  };
  $("prevBtn").onclick = () => {
    if (curIdx > 0) presentMicro(curIdx - 1, false);
  };
  $("restartBtn").onclick = showIntroIdle;
  $("speedSel").onchange = (e) => {
    speed = +e.target.value;
  };
  const onKey = (e) => {
    if (e.target.tagName === "INPUT") return;
    if (e.code === "Space") {
      e.preventDefault();
      togglePlay();
    }
    if (e.key === "ArrowRight") $("nextBtn").click();
    if (e.key === "ArrowLeft") $("prevBtn").click();
  };
  addEventListener("keydown", onKey);
  $("voiceBtn").onclick = () => {
    voiceOn = !voiceOn;
    $("voiceBtn").textContent = voiceOn ? "🔊 Voice" : "🔇 Voice";
    $("voiceBtn").classList.toggle("on", voiceOn);
    if (!voiceOn && "speechSynthesis" in window) speechSynthesis.cancel();
    toast(
      voiceOn
        ? "Narration on (applies from the next sentence)"
        : "Voice off — timed captions continue",
    );
  };
  $("jsonBtn").onclick = () => $("jsonModal").classList.add("open");
  $("closeModal").onclick = $("closeModal2").onclick = () =>
    $("jsonModal").classList.remove("open");
  $("jsonModal").addEventListener("click", (e) => {
    if (e.target.id === "jsonModal") e.target.classList.remove("open");
  });
  $("copyJson").onclick = () => {
    const t = JSON.stringify(trace, null, 2);
    (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject())
      .then(() => toast("trace.json copied ✓"))
      .catch(() => toast("Copy blocked — select the JSON manually"));
  };
  $("downloadJson").onclick = () => {
    const b = new Blob([JSON.stringify(trace, null, 2)], {
      type: "application/json",
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(b);
    a.download = `trace-lc${trace.problem.id}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  /* ================= BOARD LAYOUT / LOAD ================= */
  function layoutBoard() {
    /* Square 1 (world A): problem card above · flowchart centre · answer below */
    flowP.setPos(0, 0);
    introP.setPos(0, FL.H / 2 + GAP + REF / 2);
    ansP.setPos(0, -(FL.H / 2 + GAP + REF / 2));
    evalP.setPos(0, 0);
    /* Square 2 (Data world): VARIABLES top · STRUCTURES middle · TABLE bottom, all tiled cleanly */
    const gapD = 120;
    let yCur = 0;
    varsP.setPos(0, yCur - varsP.h / 2);
    yCur -= varsP.h + gapD;
    structOrder.forEach((id) => {
      const P = structP[id];
      P.p.setPos(0, yCur - P.p.h / 2);
      yCur -= P.p.h + gapD;
    });
    if (trace && trace.table) {
      tabP.setPos(0, yCur - tabP.h / 2);
      tabP.mesh.visible = true;
    } else if (tabP) {
      tabP.mesh.visible = false;
    }
  }
  function ensureFlow(tr) {
    const sig = JSON.stringify([tr.flow.nodes, tr.flow.edges]);
    if (sig === flowSig && flowP) return;
    flowSig = sig;
    setFlow(tr);
    FL = layoutFlow();
    if (flowP) flowP.dispose();
    flowP = makePanel(FL.W, FL.H, 0, 0, 0);
  }
  const JSON_PREVIEW_MAX = 300000;
  function loadTrace(tr, autostart) {
    cancelPlayer();
    playing = false;
    completed = false;
    trace = tr;
    steps = tr.steps;
    ensureFlow(tr);
    buildStructPanels();
    setTableCols();
    layoutBoard();
    const full = JSON.stringify(tr, null, 1);
    $("jsonPre").textContent =
      full.length > JSON_PREVIEW_MAX
        ? full.slice(0, JSON_PREVIEW_MAX) +
          `\n… (${(full.length / 1024).toFixed(0)} KB total — use Download for the full file)`
        : full;
    drawIntro();
    drawAnswer();
    buildTimeline();
    showIntroIdle();
    if (autostart) later(() => presentMicro(0, true, true), 400);
  }
  function resize() {
    const w = stageEl.clientWidth,
      h = stageEl.clientHeight;
    if (w && h) {
      renderer.setSize(w, h, false);
      const asp = w / h;
      camera.left = (-REF * asp) / 2;
      camera.right = (REF * asp) / 2;
      camera.top = REF / 2;
      camera.bottom = -REF / 2;
      camera.updateProjectionMatrix();
    }
    const w2 = dataStageEl.clientWidth,
      h2 = dataStageEl.clientHeight;
    if (w2 && h2) {
      renderer2.setSize(w2, h2, false);
      const asp2 = w2 / h2;
      camera2.left = (-REF * asp2) / 2;
      camera2.right = (REF * asp2) / 2;
      camera2.top = REF / 2;
      camera2.bottom = -REF / 2;
      camera2.updateProjectionMatrix();
    }
  }
  const ro = new ResizeObserver(resize);
  ro.observe(stageEl);
  ro.observe(dataStageEl);
  let raf = 0;
  function animate() {
    if (destroyed) return;
    raf = requestAnimationFrame(animate);
    const now = performance.now();
    tickCam(now);
    tickTravel(now);
    applyCam();
    applyCam2();
    updateWorldAlpha();
    if (now < evalState.animUntil) drawEval(now);
    if (varsState.anim) {
      const p = clamp((now - varsState.t0) / (450 / speed), 0, 1);
      varsState.prog = p;
      if (p >= 1) {
        varsState.anim = false;
        varsState.target = null;
        varsState.opLabel = "";
      }
      drawVars();
      if (p >= 1) {
        const cb = varsState.onDone;
        varsState.onDone = null;
        cb && cb();
      }
    }
    if (dataState.anim) {
      const p = clamp((now - dataState.t0) / (450 / speed), 0, 1);
      dataState.prog = p;
      drawStruct(dataState.dest, now);
      if (p >= 1) {
        dataState.anim = false;
        const cb = dataState.onDone;
        dataState.onDone = null;
        cb && cb();
      }
    }
    if (tabState.tour && trace.table) {
      const p = clamp((now - tabState.tour.t0) / tabState.tour.dur, 0, 1);
      const i = Math.min(
        trace.table.rows.length - 1,
        Math.floor(p * trace.table.rows.length),
      );
      if (i !== tabState.hl) {
        tabState.hl = i;
        tabState.scrollTarget = tableScrollFor(i);
        drawTable(now);
      }
      if (p >= 1) {
        const cb = tabState.tour.onDone;
        tabState.tour = null;
        cb && cb();
      }
    }
    if (tabState.anim) {
      const p = clamp((now - tabState.t0) / (300 / speed), 0, 1);
      tabState.prog = p;
      if (p >= 1) tabState.anim = false;
      drawTable(now);
      if (p >= 1) {
        const cb = tabState.onDone;
        tabState.onDone = null;
        cb && cb();
      }
    }
    if (Math.abs(tabState.scroll - tabState.scrollTarget) > 0.5) {
      tabState.scroll += (tabState.scrollTarget - tabState.scroll) * 0.12;
      drawTable(now);
    }
    renderer.render(scene, camera);
    renderer2.render(scene2, camera2);
  }
  /* static panels are built once; flow + data panels are (re)built per problem / input */
  introP = makePanel(REF, REF, 0, 0, 0);
  ansP = makePanel(REF, REF, 0, 0, 0);
  tabP = makePanel(REF, REF, 0, 0, 10, scene2);
  varsP = makePanel(REF, 360, 0, 0, 10, scene2);
  evalP = makePanel(REF, REF, 0, 0, 21, worldB);
  resize();
  animate();

  return {
    load: loadTrace,
    toast,
    destroy() {
      destroyed = true;
      cancelAnimationFrame(raf);
      cancelPlayer();
      ro.disconnect();
      removeEventListener("keydown", onKey);
      if ("speechSynthesis" in window) speechSynthesis.onvoiceschanged = null;
      try {
        renderer.dispose();
        renderer.forceContextLoss();
        renderer2.dispose();
        renderer2.forceContextLoss();
      } catch (e) {}
      if (renderer.domElement.parentNode)
        renderer.domElement.parentNode.removeChild(renderer.domElement);
      if (renderer2.domElement.parentNode)
        renderer2.domElement.parentNode.removeChild(renderer2.domElement);
    },
  };
}
