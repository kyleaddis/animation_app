// Drawing scene for Animation Creator.
//
// A scene is a paper colour, a background layer and any number of foreground
// "pieces". Each piece is its own drawing with a position, size, rotation and
// flip, so you can draw a character once and then move it a little between
// captures, like cut-out animation. The app captures the rendered scene as a frame.
//
// The app creates one scene with DrawScene.create(options) and talks to it
// through the returned object; this file owns the draw panel's controls.
(() => {
  "use strict";

  const SWATCHES = ["#1f2430", "#ffffff", "#ff5a5f", "#ff9f1c", "#ffd23f", "#3bb273", "#3a86ff", "#8338ec", "#8d5a3b", "#ff8fab"];
  const DEFAULT_PAPER = "#ffffff";
  const INK = "#1f2430";
  const EMOJI_FONT = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';

  // Sticker sets. Emoji are drawn as text; shapes are drawn with paths and
  // take the brush colour, so a bouncing ball or a star can be any colour.
  const STICKER_SETS = [
    { icon: "😀", label: "Faces", items: [..."😀😂😍😎🤔😮😢😡🥳😴🤖👻👽💀🤡👀"] },
    { icon: "🐶", label: "Animals", items: [..."🐶🐱🐰🦊🐻🐼🐸🐵🐧🦄🐕🐈🐢🦖🐟🦋"] },
    { icon: "🌳", label: "Nature", items: ["🌳", "🌲", "🌴", "🌵", "🌷", "🌻", "🍄", "🌈", "☀️", "🌙", "⭐", "☁️", "⛈️", "❄️", "🔥", "💧"] },
    { icon: "🍕", label: "Food", items: [..."🍎🍌🍓🍉🍕🍔🍟🌭🍩🍪🎂🍦🍭🧁🥕🧀"] },
    { icon: "🚀", label: "Things", items: ["⚽", "🏀", "🎈", "🎁", "🚗", "🚀", "✈️", "🚂", "🏠", "🏰", "⏰", "💡", "📦", "🎸", "👑", "💎"] },
    {
      icon: "◆",
      label: "Shapes",
      items: [
        { shape: "ball", name: "Ball" },
        { shape: "star", name: "Star" },
        { shape: "heart", name: "Heart" },
        { shape: "sparkle", name: "Sparkle" },
        { shape: "burst", name: "Burst" },
        { shape: "arrow", name: "Arrow" },
        { shape: "speech", name: "Speech bubble" },
        { shape: "thought", name: "Thought bubble" },
      ],
    },
  ];

  function starPath(g, points, outer, inner, turn = -Math.PI / 2) {
    g.beginPath();
    for (let i = 0; i < points * 2; i++) {
      const r = i % 2 ? inner : outer;
      const a = turn + (i * Math.PI) / points;
      g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.closePath();
  }

  // Each shape is drawn centred on 0,0 to fit an s × s box.
  const SHAPES = {
    ball(g, s, c) {
      g.fillStyle = c;
      g.beginPath();
      g.arc(0, 0, s * 0.45, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "rgba(255,255,255,0.45)";
      g.beginPath();
      g.ellipse(-s * 0.15, -s * 0.17, s * 0.12, s * 0.08, -0.6, 0, Math.PI * 2);
      g.fill();
    },
    star(g, s, c) {
      starPath(g, 5, s * 0.5, s * 0.21);
      g.fillStyle = c;
      g.fill();
    },
    heart(g, s, c) {
      const k = s / 2;
      g.beginPath();
      g.moveTo(0, k * 0.85);
      g.bezierCurveTo(-k * 1.1, k * 0.1, -k * 0.95, -k * 0.85, -k * 0.45, -k * 0.85);
      g.bezierCurveTo(-k * 0.15, -k * 0.85, 0, -k * 0.6, 0, -k * 0.45);
      g.bezierCurveTo(0, -k * 0.6, k * 0.15, -k * 0.85, k * 0.45, -k * 0.85);
      g.bezierCurveTo(k * 0.95, -k * 0.85, k * 1.1, k * 0.1, 0, k * 0.85);
      g.fillStyle = c;
      g.fill();
    },
    sparkle(g, s, c) {
      g.beginPath();
      const r = s * 0.5;
      const q = s * 0.08;
      g.moveTo(0, -r);
      g.quadraticCurveTo(q, -q, r, 0);
      g.quadraticCurveTo(q, q, 0, r);
      g.quadraticCurveTo(-q, q, -r, 0);
      g.quadraticCurveTo(-q, -q, 0, -r);
      g.fillStyle = c;
      g.fill();
    },
    burst(g, s, c) {
      starPath(g, 12, s * 0.5, s * 0.34);
      g.fillStyle = c;
      g.fill();
      g.lineWidth = Math.max(1, s * 0.03);
      g.lineJoin = "round";
      g.strokeStyle = INK;
      g.stroke();
    },
    arrow(g, s, c) {
      const k = s / 2;
      g.beginPath();
      g.moveTo(-k, -k * 0.18);
      g.lineTo(k * 0.2, -k * 0.18);
      g.lineTo(k * 0.2, -k * 0.5);
      g.lineTo(k, 0);
      g.lineTo(k * 0.2, k * 0.5);
      g.lineTo(k * 0.2, k * 0.18);
      g.lineTo(-k, k * 0.18);
      g.closePath();
      g.fillStyle = c;
      g.fill();
    },
    speech(g, s) {
      const k = s / 2;
      const lw = Math.max(1, s * 0.03);
      g.beginPath();
      g.roundRect(-k + lw, -k * 0.7, s - lw * 2, k * 1.1, k * 0.3);
      g.moveTo(-k * 0.35, k * 0.38);
      g.lineTo(-k * 0.55, k * 0.8);
      g.lineTo(-k * 0.05, k * 0.38);
      g.fillStyle = "#fff";
      g.strokeStyle = INK;
      g.lineWidth = lw;
      g.lineJoin = "round";
      g.stroke();
      g.fill();
      // Cover the seam where the tail meets the bubble.
      g.fillRect(-k * 0.33, k * 0.38 - lw * 1.5, k * 0.26, lw * 2);
    },
    thought(g, s) {
      const k = s / 2;
      const lw = Math.max(1, s * 0.03);
      g.fillStyle = "#fff";
      g.strokeStyle = INK;
      g.lineWidth = lw;
      for (const [x, y, rx, ry] of [
        [k * 0.08, -k * 0.2, k * 0.88, k * 0.52],
        [-k * 0.55, k * 0.55, k * 0.13, k * 0.11],
        [-k * 0.78, k * 0.82, k * 0.08, k * 0.07],
      ]) {
        g.beginPath();
        g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      }
    },
  };

  const stickerName = (item) => (typeof item === "string" ? item : item.name);

  // Draw a sticker centred at cx, cy, about s pixels across.
  function drawSticker(g, item, cx, cy, s, color) {
    g.save();
    g.globalCompositeOperation = "source-over";
    g.translate(cx, cy);
    if (typeof item === "string") {
      g.font = `${Math.round(s * 0.82)}px ${EMOJI_FONT}`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(item, 0, s * 0.04);
    } else {
      SHAPES[item.shape](g, s, color);
    }
    g.restore();
  }

  function create({ canvas, onHistory, onChange, onInactivePointer, toast }) {
    const $ = (id) => document.getElementById(id);
    const ui = {
      tools: [...document.querySelectorAll("#drawPanel [data-tool]")],
      color: $("colorInput"),
      swatches: $("swatches"),
      size: $("brushSize"),
      sizeOut: $("brushSizeOut"),
      layerList: $("layerList"),
      newPiece: $("newPieceBtn"),
      dupPiece: $("dupPieceBtn"),
      forward: $("forwardBtn"),
      back: $("backBtn"),
      deletePiece: $("deletePieceBtn"),
      pieceProps: $("pieceProps"),
      scale: $("scaleRange"),
      scaleOut: $("scaleOut"),
      rot: $("rotRange"),
      rotOut: $("rotOut"),
      flip: $("flipBtn"),
      resetTransform: $("resetTransformBtn"),
      paper: $("paperInput"),
      clearLayer: $("clearLayerBtn"),
      pieceImage: $("pieceImageInput"),
      bgImage: $("bgImageInput"),
      stickerTabs: $("stickerTabs"),
      stickerGrid: $("stickerGrid"),
      stickerSize: $("stickerSize"),
      stickerSizeOut: $("stickerSizeOut"),
      stickerHint: $("stickerHint"),
    };

    const ctx = canvas.getContext("2d");
    let w = 0;
    let h = 0;
    let active = false;
    let paper = DEFAULT_PAPER;
    const bg = { id: "bg", name: "Background", canvas: newCanvas(0, 0), blob: null, bounds: null };
    let pieces = []; // back → front
    let selectedId = null; // null = background
    let tool = "brush";
    let color = SWATCHES[0];
    let size = 8;
    let pieceCounter = 0;
    let stickerSet = 0;
    let stamp = STICKER_SETS[0].items[0];
    let stickerSize = Number(ui.stickerSize.value) || 160;

    // ---------- Layers ----------

    function newCanvas(cw, ch) {
      const c = document.createElement("canvas");
      c.width = cw;
      c.height = ch;
      return c;
    }

    const selectedPiece = () => pieces.find((p) => p.id === selectedId) || null;
    const layerById = (id) => (id === "bg" ? bg : pieces.find((p) => p.id === id));
    const currentLayer = () => selectedPiece() || bg;

    function makePiece(props = {}) {
      pieceCounter += 1;
      return {
        id: props.id || `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
        name: props.name || `Piece ${pieceCounter}`,
        canvas: props.canvas || newCanvas(w, h),
        x: props.x || 0,
        y: props.y || 0,
        scale: props.scale || 1,
        rot: props.rot || 0,
        flip: !!props.flip,
        px: props.px ?? w / 2, // pivot for rotation and scaling, in the piece's own pixels
        py: props.py ?? h / 2,
        hidden: !!props.hidden,
        blob: null,
        bounds: null,
      };
    }

    const transformOf = (p) => ({ x: p.x, y: p.y, scale: p.scale, rot: p.rot, flip: p.flip, px: p.px, py: p.py });
    const isIdentity = (p) => p.scale === 1 && p.rot === 0 && !p.flip;

    function matrix(p) {
      return new DOMMatrix()
        .translate(p.x + p.px, p.y + p.py)
        .rotate(p.rot)
        .scale(p.flip ? -p.scale : p.scale, p.scale)
        .translate(-p.px, -p.py);
    }

    function toLocal(p, pt) {
      if (!p) return pt;
      const q = matrix(p).inverse().transformPoint(new DOMPoint(pt.x, pt.y));
      return { x: q.x, y: q.y };
    }

    // Bounding box of the non-transparent pixels in a layer, or null if empty.
    function computeBounds(c) {
      if (!c.width || !c.height) return null;
      const data = c.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data;
      let minX = c.width, minY = c.height, maxX = -1, maxY = -1;
      for (let y = 0; y < c.height; y++) {
        const row = y * c.width * 4;
        for (let x = 0; x < c.width; x++) {
          if (data[row + x * 4 + 3] > 8) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            maxY = y;
          }
        }
      }
      return maxX < 0 ? null : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
    }

    // After a piece's pixels change, refresh its bounds. While the piece has no
    // rotation, scale or flip, move the pivot to the drawing's centre so later
    // rotations spin it in place; moving the pivot then doesn't shift anything.
    function refreshLayer(layer) {
      layer.blob = null;
      layer.bounds = computeBounds(layer.canvas);
      if (layer !== bg && layer.bounds && isIdentity(layer)) {
        layer.px = layer.bounds.x + layer.bounds.w / 2;
        layer.py = layer.bounds.y + layer.bounds.h / 2;
      }
    }

    function setSize(nw, nh) {
      if (nw === w && nh === h) return;
      const sx = w ? nw / w : 1;
      const sy = h ? nh / h : 1;
      const resize = (layer) => {
        const c = newCanvas(nw, nh);
        if (w && h) c.getContext("2d").drawImage(layer.canvas, 0, 0, nw, nh);
        layer.canvas = c;
      };
      resize(bg);
      for (const p of pieces) {
        resize(p);
        p.x *= sx;
        p.y *= sy;
        p.px *= sx;
        p.py *= sy;
      }
      w = nw;
      h = nh;
      canvas.width = nw;
      canvas.height = nh;
      [bg, ...pieces].forEach(refreshLayer);
      render();
      renderPanel();
    }

    // ---------- Rendering ----------

    function renderTo(target, { outline = false } = {}) {
      target.save();
      target.setTransform(1, 0, 0, 1, 0, 0);
      target.globalAlpha = 1;
      target.globalCompositeOperation = "source-over";
      target.fillStyle = paper;
      target.fillRect(0, 0, w, h);
      target.drawImage(bg.canvas, 0, 0);
      for (const p of pieces) {
        if (p.hidden) continue;
        target.setTransform(matrix(p));
        target.drawImage(p.canvas, 0, 0);
      }
      target.setTransform(1, 0, 0, 1, 0, 0);
      if (outline) drawOutline(target);
      target.restore();
    }

    function drawOutline(target) {
      const p = selectedPiece();
      if (!p || p.hidden || !p.bounds) return;
      const m = matrix(p);
      const pad = 6 / p.scale;
      const { x, y, w: bw, h: bh } = p.bounds;
      const corners = [
        [x - pad, y - pad],
        [x + bw + pad, y - pad],
        [x + bw + pad, y + bh + pad],
        [x - pad, y + bh + pad],
      ].map(([cx, cy]) => m.transformPoint(new DOMPoint(cx, cy)));
      const lineScale = w / Math.max(1, canvas.getBoundingClientRect().width);
      target.lineWidth = 1.5 * lineScale;
      target.setLineDash([6 * lineScale, 4 * lineScale]);
      target.strokeStyle = "#ff5a5f";
      target.beginPath();
      corners.forEach((c, i) => (i ? target.lineTo(c.x, c.y) : target.moveTo(c.x, c.y)));
      target.closePath();
      target.stroke();
    }

    let renderQueued = false;
    function render() {
      if (renderQueued) return;
      renderQueued = true;
      requestAnimationFrame(() => {
        renderQueued = false;
        if (w && h) renderTo(ctx, { outline: active });
      });
    }

    // ---------- History ----------

    function record(entry) {
      onHistory?.(entry);
      changed();
    }

    function changed() {
      render();
      renderPanel();
      onChange?.();
    }

    function undo(entry) {
      switch (entry.type) {
        case "pixels": {
          const layer = layerById(entry.layerId);
          if (!layer) break;
          const c = layer.canvas.getContext("2d");
          c.putImageData(entry.data, entry.x, entry.y);
          layer.blob = null;
          layer.bounds = computeBounds(layer.canvas);
          if (entry.pivot) Object.assign(layer, entry.pivot);
          break;
        }
        case "transform": {
          const p = layerById(entry.id);
          if (p) Object.assign(p, entry.before);
          break;
        }
        case "add":
          pieces = pieces.filter((p) => p.id !== entry.id);
          if (selectedId === entry.id) selectedId = null;
          break;
        case "remove":
          pieces.splice(entry.index, 0, entry.piece);
          selectedId = entry.piece.id;
          break;
        case "order":
          pieces = entry.ids.map((id) => pieces.find((p) => p.id === id)).filter(Boolean);
          break;
        case "paper":
          paper = entry.before;
          ui.paper.value = paper;
          break;
        case "visibility": {
          const p = layerById(entry.id);
          if (p) p.hidden = entry.before;
          break;
        }
      }
      changed();
    }

    // Save the pixels a change is about to overwrite, cropped to the region it touched.
    function pixelRecord(layer, before, rect) {
      const x = Math.max(0, Math.floor(rect.x));
      const y = Math.max(0, Math.floor(rect.y));
      const x2 = Math.min(w, Math.ceil(rect.x + rect.w));
      const y2 = Math.min(h, Math.ceil(rect.y + rect.h));
      if (x2 <= x || y2 <= y) return null;
      const tmp = newCanvas(w, h).getContext("2d");
      tmp.putImageData(before, 0, 0);
      return { type: "pixels", layerId: layer.id, x, y, data: tmp.getImageData(x, y, x2 - x, y2 - y) };
    }

    const snapshot = (layer) =>
      layer.canvas.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, w, h);
    const pivotOf = (layer) => (layer === bg ? null : { px: layer.px, py: layer.py });

    // ---------- Pointer input ----------

    function toCanvas(e) {
      const r = canvas.getBoundingClientRect();
      return { x: ((e.clientX - r.left) * w) / r.width, y: ((e.clientY - r.top) * h) / r.height };
    }

    // Topmost piece under a point: first one with paint there, otherwise the
    // first whose outline box contains it, so hollow shapes are easy to grab.
    function hitTest(pt) {
      const visible = pieces.filter((p) => !p.hidden && p.bounds).reverse();
      for (const p of visible) {
        const l = toLocal(p, pt);
        const r = Math.max(4, 6 / p.scale); // a little slack so thin lines are easy to grab
        const n = Math.ceil(r * 2);
        const data = p.canvas
          .getContext("2d", { willReadFrequently: true })
          .getImageData(Math.floor(l.x - r), Math.floor(l.y - r), n, n).data;
        for (let k = 3; k < data.length; k += 4) if (data[k] > 16) return p;
      }
      for (const p of visible) {
        const l = toLocal(p, pt);
        const b = p.bounds;
        if (l.x >= b.x && l.x <= b.x + b.w && l.y >= b.y && l.y <= b.y + b.h) return p;
      }
      return null;
    }

    let stroke = null;
    let drag = null;

    function strokeSegment(a, b) {
      const layer = stroke.layer;
      const scale = layer === bg ? 1 : layer.scale;
      const lw = size / scale;
      const c = layer.canvas.getContext("2d");
      c.save();
      c.globalCompositeOperation = tool === "eraser" ? "destination-out" : "source-over";
      c.strokeStyle = color;
      c.lineWidth = lw;
      c.lineCap = "round";
      c.lineJoin = "round";
      c.beginPath();
      c.moveTo(a.x, a.y);
      c.lineTo(b.x + (a.x === b.x && a.y === b.y ? 0.01 : 0), b.y);
      c.stroke();
      c.restore();
      const pad = lw / 2 + 2;
      growDirty(Math.min(a.x, b.x) - pad, Math.min(a.y, b.y) - pad, Math.max(a.x, b.x) + pad, Math.max(a.y, b.y) + pad);
    }

    function growDirty(minX, minY, maxX, maxY) {
      const d = stroke.dirty;
      stroke.dirty = d
        ? {
            x: Math.min(d.x, minX),
            y: Math.min(d.y, minY),
            w: Math.max(d.x + d.w, maxX) - Math.min(d.x, minX),
            h: Math.max(d.y + d.h, maxY) - Math.min(d.y, minY),
          }
        : { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
    }

    // Stamp sizes are in stage pixels, so a stamp on a scaled piece is drawn
    // at the inverse scale and looks the same size on screen.
    const stampSize = (layer) => stickerSize / (layer === bg ? 1 : layer.scale);

    function stampAt(pt) {
      const s = stampSize(stroke.layer);
      drawSticker(stroke.layer.canvas.getContext("2d"), stamp, pt.x, pt.y, s, color);
      const r = s * 0.75; // emoji glyphs can spill a little past their box
      growDirty(pt.x - r, pt.y - r, pt.x + r, pt.y + r);
    }

    canvas.addEventListener("pointerdown", (e) => {
      if (!active) {
        onInactivePointer?.();
        return;
      }
      if (e.button !== 0 || !w) return;
      e.preventDefault();
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Not an active pointer (e.g. a synthetic event); drawing still works.
      }
      const pt = toCanvas(e);

      if (tool === "move") {
        const hit = hitTest(pt);
        select(hit ? hit.id : null);
        if (hit) drag = { piece: hit, start: pt, before: transformOf(hit), moved: false };
        return;
      }

      const layer = currentLayer();
      if (layer.hidden) {
        toast?.(`${layer.name} is hidden. Show it to draw on it.`);
        return;
      }
      stroke = { layer, before: snapshot(layer), pivot: pivotOf(layer), dirty: null, last: toLocal(selectedPiece(), pt) };
      if (tool === "stamp") stampAt(stroke.last);
      else strokeSegment(stroke.last, stroke.last);
      render();
    });

    canvas.addEventListener("pointermove", (e) => {
      if (drag) {
        const pt = toCanvas(e);
        drag.piece.x = drag.before.x + (pt.x - drag.start.x);
        drag.piece.y = drag.before.y + (pt.y - drag.start.y);
        drag.moved = true;
        render();
        return;
      }
      if (!stroke) {
        if (active && tool === "move") canvas.style.cursor = hitTest(toCanvas(e)) ? "grab" : "default";
        return;
      }
      const p = selectedPiece();
      if (tool === "stamp") {
        // Dragging leaves a trail of stamps spaced about one sticker apart.
        const next = toLocal(stroke.layer === bg ? null : p, toCanvas(e));
        if (Math.hypot(next.x - stroke.last.x, next.y - stroke.last.y) >= stampSize(stroke.layer) * 0.9) {
          stampAt(next);
          stroke.last = next;
          render();
        }
        return;
      }
      const events = e.getCoalescedEvents?.() || [e];
      for (const ev of events.length ? events : [e]) {
        const next = toLocal(stroke.layer === bg ? null : p, toCanvas(ev));
        strokeSegment(stroke.last, next);
        stroke.last = next;
      }
      render();
    });

    function endPointer() {
      if (drag) {
        if (drag.moved) record({ type: "transform", id: drag.piece.id, before: drag.before });
        drag = null;
        return;
      }
      if (!stroke) return;
      const { layer, before, dirty, pivot } = stroke;
      stroke = null;
      refreshLayer(layer);
      const entry = pixelRecord(layer, before, dirty);
      if (entry) {
        entry.pivot = pivot;
        record(entry);
      }
    }
    canvas.addEventListener("pointerup", endPointer);
    canvas.addEventListener("pointercancel", endPointer);

    // ---------- Commands ----------

    function select(id) {
      selectedId = id && pieces.some((p) => p.id === id) ? id : null;
      render();
      renderPanel();
    }

    function setTool(next) {
      tool = next;
      ui.tools.forEach((b) => b.setAttribute("aria-pressed", b.dataset.tool === tool));
      canvas.dataset.activeTool = tool;
      canvas.style.cursor = "";
      ui.stickerHint.textContent =
        tool === "stamp"
          ? "Pick a sticker, then click or drag on the stage to stamp it onto the selected layer."
          : "Click a sticker to add it as a movable piece. With Stamp, click the stage to stamp it onto the selected layer.";
    }

    function setColor(next) {
      color = next;
      ui.color.value = next;
      [...ui.swatches.querySelectorAll(".swatch[data-color]")].forEach((s) =>
        s.classList.toggle("active", s.dataset.color.toLowerCase() === next.toLowerCase())
      );
      if (tool === "eraser") setTool("brush");
      if (STICKER_SETS[stickerSet].label === "Shapes") renderStickers();
    }

    function setBrushSize(next) {
      size = Math.max(1, Math.min(80, Math.round(next)));
      ui.size.value = size;
      ui.sizeOut.textContent = `${size} px`;
    }

    function setStickerSize(next) {
      stickerSize = Math.max(32, Math.min(480, Math.round(next)));
      ui.stickerSize.value = stickerSize;
      ui.stickerSizeOut.textContent = `${stickerSize} px`;
    }

    // A sticker becomes its own piece in the middle of the stage, ready to drag.
    function addSticker(item) {
      if (!w) return;
      const p = makePiece({ name: stickerName(item) });
      drawSticker(p.canvas.getContext("2d"), item, w / 2, h / 2, stickerSize, color);
      refreshLayer(p);
      pieces.push(p);
      selectedId = p.id;
      setTool("move");
      record({ type: "add", id: p.id });
    }

    // Shape previews use the brush colour, lifted when it would vanish on the dark panel.
    function previewColor() {
      const n = parseInt(color.slice(1), 16);
      const lum = (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
      return lum < 0.3 ? "#c9ced9" : color;
    }

    function renderStickers() {
      ui.stickerTabs.replaceChildren(
        ...STICKER_SETS.map((set, i) => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "sticker-tab";
          b.dataset.set = i;
          b.textContent = set.icon;
          b.title = set.label;
          b.setAttribute("role", "tab");
          b.setAttribute("aria-label", set.label);
          b.setAttribute("aria-selected", i === stickerSet);
          return b;
        })
      );
      ui.stickerGrid.setAttribute("aria-label", STICKER_SETS[stickerSet].label);
      ui.stickerGrid.replaceChildren(
        ...STICKER_SETS[stickerSet].items.map((item, i) => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "sticker" + (item === stamp ? " active" : "");
          b.dataset.index = i;
          b.title = stickerName(item);
          b.setAttribute("aria-label", `Sticker ${stickerName(item)}`);
          if (typeof item === "string") {
            b.textContent = item;
          } else {
            const c = newCanvas(44, 44);
            drawSticker(c.getContext("2d"), item, 22, 22, 40, previewColor());
            b.append(c);
            c.style.width = c.style.height = "22px";
          }
          return b;
        })
      );
    }

    function newPiece() {
      const p = makePiece();
      pieces.push(p);
      selectedId = p.id;
      if (tool === "move") setTool("brush");
      record({ type: "add", id: p.id });
      toast?.(`Draw ${p.name}, then use Move to position it.`);
    }

    function duplicatePiece() {
      const src = selectedPiece();
      if (!src) return;
      const c = newCanvas(w, h);
      c.getContext("2d").drawImage(src.canvas, 0, 0);
      const p = makePiece({ ...transformOf(src), canvas: c, name: `${src.name} copy`, x: src.x + 24, y: src.y + 24 });
      p.bounds = src.bounds;
      pieces.splice(pieces.indexOf(src) + 1, 0, p);
      selectedId = p.id;
      record({ type: "add", id: p.id });
    }

    function deletePiece() {
      const p = selectedPiece();
      if (!p) return false;
      const index = pieces.indexOf(p);
      pieces.splice(index, 1);
      selectedId = null;
      record({ type: "remove", piece: p, index });
      return true;
    }

    function reorder(delta) {
      const p = selectedPiece();
      if (!p) return;
      const i = pieces.indexOf(p);
      const j = i + delta;
      if (j < 0 || j >= pieces.length) return;
      const ids = pieces.map((q) => q.id);
      pieces.splice(i, 1);
      pieces.splice(j, 0, p);
      record({ type: "order", ids });
    }

    function nudge(dx, dy) {
      const p = selectedPiece();
      if (!p) return false;
      const before = transformOf(p);
      p.x += dx;
      p.y += dy;
      record({ type: "transform", id: p.id, before });
      return true;
    }

    function clearLayer() {
      const layer = currentLayer();
      if (!layer.bounds) return;
      const before = snapshot(layer);
      const pivot = pivotOf(layer);
      layer.canvas.getContext("2d").clearRect(0, 0, w, h);
      refreshLayer(layer);
      record({ ...pixelRecord(layer, before, { x: 0, y: 0, w, h }), pivot });
    }

    function toggleHidden(id) {
      const p = layerById(id);
      if (!p || p === bg) return;
      const before = p.hidden;
      p.hidden = !p.hidden;
      record({ type: "visibility", id, before });
    }

    // Draw an image file into a layer: a background is covered edge to edge, a
    // new piece is fitted inside half the stage and centred.
    async function addImage(file, asBackground) {
      if (!file || !w) return;
      let bitmap;
      try {
        bitmap = await createImageBitmap(file);
      } catch {
        toast?.(`Couldn't read ${file.name} as an image.`);
        return;
      }
      if (asBackground) {
        const before = snapshot(bg);
        const c = bg.canvas.getContext("2d");
        const s = Math.max(w / bitmap.width, h / bitmap.height);
        c.drawImage(bitmap, (w - bitmap.width * s) / 2, (h - bitmap.height * s) / 2, bitmap.width * s, bitmap.height * s);
        refreshLayer(bg);
        selectedId = null;
        record(pixelRecord(bg, before, { x: 0, y: 0, w, h }));
      } else {
        const p = makePiece({ name: file.name.replace(/\.[^.]+$/, "").slice(0, 24) || undefined });
        const s = Math.min(1, (w * 0.5) / bitmap.width, (h * 0.5) / bitmap.height);
        const dw = bitmap.width * s;
        const dh = bitmap.height * s;
        p.canvas.getContext("2d").drawImage(bitmap, (w - dw) / 2, (h - dh) / 2, dw, dh);
        refreshLayer(p);
        pieces.push(p);
        selectedId = p.id;
        setTool("move");
        record({ type: "add", id: p.id });
      }
      bitmap.close?.();
    }

    // ---------- Panel ----------

    function renderPanel() {
      const sel = selectedPiece();
      const rows = [...pieces].reverse().map((p) => layerRow(p, p.id === selectedId));
      rows.push(layerRow(bg, !sel));
      ui.layerList.replaceChildren(...rows);

      ui.dupPiece.disabled = !sel;
      ui.deletePiece.disabled = !sel;
      ui.forward.disabled = !sel || pieces.indexOf(sel) === pieces.length - 1;
      ui.back.disabled = !sel || pieces.indexOf(sel) === 0;
      ui.clearLayer.disabled = !currentLayer().bounds;
      ui.pieceProps.hidden = !sel;
      if (sel && document.activeElement !== ui.scale) ui.scale.value = Math.round(sel.scale * 100);
      if (sel && document.activeElement !== ui.rot) ui.rot.value = Math.round(sel.rot);
      if (sel) {
        ui.scaleOut.textContent = `${Math.round(sel.scale * 100)}%`;
        ui.rotOut.textContent = `${Math.round(sel.rot)}°`;
        ui.flip.setAttribute("aria-pressed", sel.flip);
      }
    }

    function layerRow(layer, isSelected) {
      const li = document.createElement("li");
      li.className = "layer" + (isSelected ? " selected" : "") + (layer.hidden ? " is-hidden" : "");
      li.dataset.id = layer.id;
      li.tabIndex = 0;
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", isSelected);

      const thumb = newCanvas(48, Math.max(1, Math.round((48 * h) / Math.max(1, w))));
      thumb.className = "layer-thumb";
      const tc = thumb.getContext("2d");
      if (layer === bg) {
        tc.fillStyle = paper;
        tc.fillRect(0, 0, thumb.width, thumb.height);
      }
      if (w) tc.drawImage(layer.canvas, 0, 0, thumb.width, thumb.height);

      const name = document.createElement("span");
      name.className = "layer-name";
      name.textContent = layer.name;
      li.append(thumb, name);

      if (layer !== bg) {
        const eye = document.createElement("button");
        eye.className = "layer-eye";
        eye.type = "button";
        eye.dataset.action = "toggle";
        eye.title = layer.hidden ? "Show piece" : "Hide piece";
        eye.setAttribute("aria-label", `${eye.title}: ${layer.name}`);
        eye.textContent = layer.hidden ? "◌" : "●";
        li.append(eye);
      }
      return li;
    }

    ui.swatches.append(
      ...SWATCHES.map((c) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "swatch";
        b.dataset.color = c;
        b.style.setProperty("--c", c);
        b.title = c;
        b.setAttribute("aria-label", `Colour ${c}`);
        return b;
      })
    );

    renderStickers();
    ui.stickerTabs.addEventListener("click", (e) => {
      const b = e.target.closest("[data-set]");
      if (!b) return;
      stickerSet = Number(b.dataset.set);
      renderStickers();
    });
    ui.stickerGrid.addEventListener("click", (e) => {
      const b = e.target.closest(".sticker");
      if (!b) return;
      stamp = STICKER_SETS[stickerSet].items[Number(b.dataset.index)];
      if (tool === "stamp") renderStickers();
      else {
        addSticker(stamp);
        renderStickers();
      }
    });
    ui.stickerSize.addEventListener("input", () => setStickerSize(Number(ui.stickerSize.value)));

    ui.swatches.addEventListener("click", (e) => {
      const s = e.target.closest(".swatch[data-color]");
      if (s) setColor(s.dataset.color);
    });
    ui.color.addEventListener("input", () => setColor(ui.color.value));
    ui.size.addEventListener("input", () => setBrushSize(Number(ui.size.value)));
    ui.tools.forEach((b) => b.addEventListener("click", () => setTool(b.dataset.tool)));

    ui.layerList.addEventListener("click", (e) => {
      const row = e.target.closest(".layer");
      if (!row) return;
      if (e.target.closest("[data-action=toggle]")) toggleHidden(row.dataset.id);
      else select(row.dataset.id === "bg" ? null : row.dataset.id);
    });
    ui.layerList.addEventListener("keydown", (e) => {
      const row = e.target.closest(".layer");
      if (row && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        select(row.dataset.id === "bg" ? null : row.dataset.id);
      }
    });

    ui.newPiece.addEventListener("click", newPiece);
    ui.dupPiece.addEventListener("click", duplicatePiece);
    ui.deletePiece.addEventListener("click", deletePiece);
    ui.forward.addEventListener("click", () => reorder(1));
    ui.back.addEventListener("click", () => reorder(-1));
    ui.clearLayer.addEventListener("click", clearLayer);

    // Slider edits preview live and become one undo step when released.
    let sliderBefore = null;
    function bindTransformSlider(input, apply) {
      input.addEventListener("input", () => {
        const p = selectedPiece();
        if (!p) return;
        sliderBefore ??= transformOf(p);
        apply(p, Number(input.value));
        render();
        renderPanel();
      });
      input.addEventListener("change", () => {
        const p = selectedPiece();
        if (p && sliderBefore) record({ type: "transform", id: p.id, before: sliderBefore });
        sliderBefore = null;
      });
    }
    bindTransformSlider(ui.scale, (p, v) => (p.scale = v / 100));
    bindTransformSlider(ui.rot, (p, v) => (p.rot = v));

    ui.flip.addEventListener("click", () => {
      const p = selectedPiece();
      if (!p) return;
      const before = transformOf(p);
      p.flip = !p.flip;
      record({ type: "transform", id: p.id, before });
    });
    ui.resetTransform.addEventListener("click", () => {
      const p = selectedPiece();
      if (!p || isIdentity(p)) return;
      const before = transformOf(p);
      Object.assign(p, { scale: 1, rot: 0, flip: false });
      record({ type: "transform", id: p.id, before });
    });

    let paperBefore = null;
    ui.paper.addEventListener("input", () => {
      paperBefore ??= paper;
      paper = ui.paper.value;
      render();
      renderPanel();
    });
    ui.paper.addEventListener("change", () => {
      if (paperBefore !== null && paperBefore !== paper) record({ type: "paper", before: paperBefore });
      paperBefore = null;
    });

    ui.pieceImage.addEventListener("change", () => {
      addImage(ui.pieceImage.files[0], false);
      ui.pieceImage.value = "";
    });
    ui.bgImage.addEventListener("change", () => {
      addImage(ui.bgImage.files[0], true);
      ui.bgImage.value = "";
    });

    // Shortcuts while drawing. Returns true when the key was used.
    function handleKey(e) {
      const key = e.key.toLowerCase();
      const step = e.shiftKey ? 10 : 2;
      if (key === "b") setTool("brush");
      else if (key === "e") setTool("eraser");
      else if (key === "v") setTool("move");
      else if (key === "s" && !e.metaKey && !e.ctrlKey) setTool("stamp");
      else if (key === "n") newPiece();
      else if (key === "[") setBrushSize(size - (size > 10 ? 4 : 1));
      else if (key === "]") setBrushSize(size + (size >= 10 ? 4 : 1));
      else if (e.key === "ArrowLeft") return nudge(-step, 0);
      else if (e.key === "ArrowRight") return nudge(step, 0);
      else if (e.key === "ArrowUp") return nudge(0, -step);
      else if (e.key === "ArrowDown") return nudge(0, step);
      else if (e.key === "Delete" || e.key === "Backspace") return deletePiece();
      else return false;
      return true;
    }

    // ---------- Saving and loading ----------

    const layerBlob = async (layer) =>
      (layer.blob ??= await new Promise((r) => layer.canvas.toBlob(r, "image/png")));

    async function serialize() {
      return {
        size: { w, h },
        paper,
        bg: await layerBlob(bg),
        selectedId,
        pieces: await Promise.all(
          pieces.map(async (p) => ({
            id: p.id,
            name: p.name,
            hidden: p.hidden,
            ...transformOf(p),
            blob: await layerBlob(p),
          }))
        ),
      };
    }

    async function load(data) {
      if (!data || !w) return;
      const fromSize = data.size?.w ? data.size : { w, h };
      const sx = w / fromSize.w;
      const sy = h / fromSize.h;
      const toCanvasLayer = async (blob) => {
        const c = newCanvas(w, h);
        if (blob) {
          const bmp = await createImageBitmap(blob);
          c.getContext("2d").drawImage(bmp, 0, 0, w, h);
          bmp.close?.();
        }
        return c;
      };
      paper = typeof data.paper === "string" ? data.paper : DEFAULT_PAPER;
      ui.paper.value = paper;
      bg.canvas = await toCanvasLayer(data.bg);
      refreshLayer(bg);
      pieceCounter = 0;
      pieces = [];
      for (const d of data.pieces || []) {
        const p = makePiece({
          ...d,
          canvas: await toCanvasLayer(d.blob),
          x: (d.x || 0) * sx,
          y: (d.y || 0) * sy,
          px: (d.px ?? fromSize.w / 2) * sx,
          py: (d.py ?? fromSize.h / 2) * sy,
        });
        p.bounds = computeBounds(p.canvas);
        pieces.push(p);
      }
      pieceCounter = pieces.length;
      selectedId = pieces.some((p) => p.id === data.selectedId) ? data.selectedId : null;
      render();
      renderPanel();
    }

    function reset() {
      paper = DEFAULT_PAPER;
      ui.paper.value = paper;
      bg.canvas = newCanvas(w, h);
      refreshLayer(bg);
      pieces = [];
      pieceCounter = 0;
      selectedId = null;
      render();
      renderPanel();
    }

    const isEmpty = () => !pieces.length && !bg.bounds && paper === DEFAULT_PAPER;

    function setActive(next) {
      if (active === next) return;
      active = next;
      if (!active) endPointer();
      render();
    }

    setTool(tool);
    setColor(color);
    setBrushSize(size);
    ui.paper.value = paper;
    renderPanel();

    return {
      setSize,
      setActive,
      renderTo: (target) => renderTo(target, { outline: false }),
      undo,
      handleKey,
      serialize,
      load,
      reset,
      isEmpty,
      redraw: render,
    };
  }

  window.DrawScene = { create };
})();
