// Animation Creator — a small stop-motion studio that runs entirely in the browser.
// Capture frames from a webcam, draw them (draw.js), or import images; arrange
// them on a timeline, preview with onion skinning, play back and export a video.
(() => {
  "use strict";

  const MAX_WIDTH = 1280;
  const UNDO_LIMIT = 30;
  const FRAME_TYPE = "image/jpeg";
  const FRAME_QUALITY = 0.92;

  const $ = (id) => document.getElementById(id);
  const el = {
    video: $("video"),
    stage: $("stage"),
    onion: $("onionCanvas"),
    player: $("playerCanvas"),
    grid: $("grid"),
    countdown: $("countdown"),
    flash: $("flash"),
    stageMessage: $("stageMessage"),
    stageMessageText: $("stageMessageText"),
    retryCameraBtn: $("retryCameraBtn"),
    modeBadge: $("modeBadge"),
    playBtn: $("playBtn"),
    captureBtn: $("captureBtn"),
    frameCount: $("frameCount"),
    duration: $("duration"),
    cameraSelect: $("cameraSelect"),
    mirrorToggle: $("mirrorToggle"),
    gridToggle: $("gridToggle"),
    onionRange: $("onionRange"),
    onionOut: $("onionOut"),
    layersRange: $("layersRange"),
    layersOut: $("layersOut"),
    fpsRange: $("fpsRange"),
    fpsOut: $("fpsOut"),
    loopToggle: $("loopToggle"),
    timerSelect: $("timerSelect"),
    clearBtn: $("clearBtn"),
    importInput: $("importInput"),
    exportBtn: $("exportBtn"),
    projectName: $("projectName"),
    saveBtn: $("saveBtn"),
    openInput: $("openInput"),
    timeline: $("timeline"),
    dupBtn: $("dupBtn"),
    deleteBtn: $("deleteBtn"),
    undoBtn: $("undoBtn"),
    toast: $("toast"),
    sceneCanvas: $("sceneCanvas"),
    sourceButtons: [...document.querySelectorAll(".source-switch [data-source]")],
    drawPanel: $("drawPanel"),
    cameraPanel: $("cameraPanel"),
  };

  const state = {
    frames: [],          // [{ id, blob, url, img }]
    selected: -1,        // index of the selected frame, -1 = none
    mode: "live",        // "live" | "review" | "playing"
    size: null,          // { w, h } of the project, fixed by the first frame
    stream: null,
    undo: [],
    playTimer: null,
    playIndex: 0,
    busy: false,         // true while a countdown or export is running
    settings: {
      mirror: true,
      grid: false,
      onion: 35,
      layers: 1,
      fps: 8,
      loop: true,
      timer: 0,
      deviceId: "",
      name: "Untitled project",
      source: "camera",  // "camera" | "draw"
    },
  };

  const work = document.createElement("canvas");
  const workCtx = work.getContext("2d");
  const onionCtx = el.onion.getContext("2d");
  const playerCtx = el.player.getContext("2d");

  const isDrawing = () => state.settings.source === "draw";

  const scene = window.DrawScene.create({
    canvas: el.sceneCanvas,
    onHistory: (entry) => {
      state.undo.push({ scene: entry });
      if (state.undo.length > UNDO_LIMIT) {
        state.undo.shift();
        releaseUnusedUrls();
      }
      updateUI();
    },
    onChange: () => {
      updateUI();
      scheduleSave();
    },
    onInactivePointer: () => {
      if (isDrawing() && state.mode !== "live") goLive();
    },
    toast,
  });

  // ---------- Helpers ----------

  let toastTimer;
  function toast(message) {
    el.toast.textContent = message;
    el.toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove("show"), 2400);
  }

  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function loadImage(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Could not load image"));
      img.src = url;
    });
  }

  async function makeFrame(blob, id = uid()) {
    const url = URL.createObjectURL(blob);
    const img = await loadImage(url);
    return { id, blob, url, img };
  }

  // Draw a source into a w×h context using "cover" fit, like object-fit: cover.
  function drawCover(ctx, src, srcW, srcH, w, h, mirror = false) {
    const scale = Math.max(w / srcW, h / srcH);
    const dw = srcW * scale;
    const dh = srcH * scale;
    ctx.save();
    if (mirror) {
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(src, (w - dw) / 2, (h - dh) / 2, dw, dh);
    ctx.restore();
  }

  function fitSize(w, h) {
    const scale = Math.min(1, MAX_WIDTH / w);
    return { w: Math.round(w * scale), h: Math.round(h * scale) };
  }

  function setProjectSize(size) {
    state.size = size;
    for (const c of [el.onion, el.player, work]) {
      c.width = size.w;
      c.height = size.h;
    }
    el.stage.style.setProperty("--ar", (size.w / size.h).toFixed(4));
    scene.setSize(size.w, size.h);
  }

  function ensureSize(fallbackW, fallbackH) {
    if (state.size) return;
    const v = el.video;
    if (v.videoWidth) setProjectSize(fitSize(v.videoWidth, v.videoHeight));
    else setProjectSize(fitSize(fallbackW || 1280, fallbackH || 720));
  }

  const canvasToBlob = (canvas) =>
    new Promise((resolve) => canvas.toBlob(resolve, FRAME_TYPE, FRAME_QUALITY));

  // ---------- Camera ----------

  function stopStream() {
    if (state.stream) state.stream.getTracks().forEach((t) => t.stop());
    state.stream = null;
  }

  function showStageMessage(text) {
    el.stageMessageText.textContent = text;
    el.stageMessage.hidden = !text;
  }

  async function startCamera(deviceId = state.settings.deviceId) {
    if (!navigator.mediaDevices?.getUserMedia) {
      showStageMessage("Camera access isn't available in this browser. You can still import images.");
      el.retryCameraBtn.hidden = true;
      return;
    }
    stopStream();
    const video = deviceId
      ? { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }
      : { width: { ideal: 1280 }, height: { ideal: 720 } };
    try {
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video, audio: false });
      } catch (err) {
        // A remembered camera may have been unplugged; fall back to any camera.
        if (!deviceId || err.name !== "OverconstrainedError") throw err;
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }
      state.stream = stream;
      el.video.srcObject = stream;
      await el.video.play().catch(() => {});
      showStageMessage("");
      const track = stream.getVideoTracks()[0];
      state.settings.deviceId = track.getSettings().deviceId || "";
      await populateCameras();
    } catch (err) {
      const reason =
        err.name === "NotAllowedError"
          ? "Camera permission was denied."
          : err.name === "NotFoundError"
          ? "No camera was found."
          : `The camera couldn't start (${err.name || err.message}).`;
      showStageMessage(`${reason} You can still import images as frames.`);
      el.cameraSelect.replaceChildren(new Option("No camera available", ""));
      el.cameraSelect.disabled = true;
    }
    updateUI();
  }

  async function populateCameras() {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const cams = devices.filter((d) => d.kind === "videoinput");
    el.cameraSelect.replaceChildren(
      ...cams.map((d, i) => {
        const opt = new Option(d.label || `Camera ${i + 1}`, d.deviceId);
        opt.selected = d.deviceId === state.settings.deviceId;
        return opt;
      })
    );
    el.cameraSelect.disabled = cams.length < 2;
  }

  el.video.addEventListener("loadedmetadata", () => {
    // Match the camera's shape, unless frames or a drawing already fix the size.
    if (!state.frames.length && scene.isEmpty()) {
      state.size = null;
      ensureSize();
    }
  });

  // ---------- Capture & import ----------

  async function capture() {
    if (state.busy) return;
    if (isDrawing()) return captureDrawing();
    if (!state.stream || !el.video.videoWidth) {
      toast("Camera isn't ready — try importing images instead.");
      return;
    }
    if (state.mode !== "live") goLive();

    const seconds = Number(state.settings.timer);
    if (seconds > 0) {
      state.busy = true;
      updateUI();
      el.countdown.hidden = false;
      for (let s = seconds; s > 0; s--) {
        el.countdown.textContent = s;
        el.countdown.classList.remove("tick");
        void el.countdown.offsetWidth; // restart the animation
        el.countdown.classList.add("tick");
        await sleep(1000);
      }
      el.countdown.hidden = true;
      state.busy = false;
    }

    ensureSize();
    const { w, h } = state.size;
    drawCover(workCtx, el.video, el.video.videoWidth, el.video.videoHeight, w, h, state.settings.mirror);
    const blob = await canvasToBlob(work);
    const frame = await makeFrame(blob);

    pushUndo();
    state.frames.push(frame);
    state.selected = -1;
    flash();
    afterChange({ scrollToEnd: true });
  }

  // The drawing becomes a frame; the scene stays as it is so you can move the
  // pieces a little and capture the next one.
  async function captureDrawing() {
    if (state.mode !== "live") goLive();
    ensureSize();
    scene.renderTo(workCtx);
    const frame = await makeFrame(await canvasToBlob(work));
    pushUndo();
    state.frames.push(frame);
    state.selected = -1;
    flash();
    afterChange({ scrollToEnd: true });
  }

  async function importFiles(files) {
    const images = [...files].filter((f) => f.type.startsWith("image/"));
    if (!images.length) return;
    const added = [];
    for (const file of images) {
      try {
        const url = URL.createObjectURL(file);
        const img = await loadImage(url);
        URL.revokeObjectURL(url);
        ensureSize(img.naturalWidth, img.naturalHeight);
        const { w, h } = state.size;
        workCtx.clearRect(0, 0, w, h);
        drawCover(workCtx, img, img.naturalWidth, img.naturalHeight, w, h);
        added.push(await makeFrame(await canvasToBlob(work)));
      } catch {
        toast(`Skipped ${file.name}: not a readable image.`);
      }
    }
    if (!added.length) return;
    pushUndo();
    const at = state.selected >= 0 ? state.selected + 1 : state.frames.length;
    state.frames.splice(at, 0, ...added);
    toast(`Imported ${added.length} frame${added.length > 1 ? "s" : ""}.`);
    afterChange({ scrollToEnd: at === state.frames.length - added.length });
  }

  function flash() {
    el.flash.classList.remove("go");
    void el.flash.offsetWidth;
    el.flash.classList.add("go");
  }

  // ---------- Editing & undo ----------

  function pushUndo() {
    state.undo.push({ frames: state.frames.slice(), selected: state.selected, size: state.size });
    if (state.undo.length > UNDO_LIMIT) {
      state.undo.shift();
      releaseUnusedUrls();
    }
  }

  // Revoke object URLs for frames that are neither on the timeline nor in undo history.
  const allFrames = new Map();
  function releaseUnusedUrls() {
    const live = new Set(state.frames.map((f) => f.id));
    state.undo.forEach((s) => s.frames?.forEach((f) => live.add(f.id)));
    for (const [id, f] of allFrames) {
      if (!live.has(id)) {
        URL.revokeObjectURL(f.url);
        allFrames.delete(id);
      }
    }
  }

  function undo() {
    const snap = state.undo.pop();
    if (!snap) return;
    if (snap.scene) {
      scene.undo(snap.scene);
      updateUI();
      return;
    }
    stop();
    state.frames = snap.frames;
    if (snap.size && (snap.size.w !== state.size?.w || snap.size.h !== state.size?.h)) setProjectSize(snap.size);
    state.selected = Math.min(snap.selected, state.frames.length - 1);
    if (state.selected < 0 && state.mode === "review") state.mode = "live";
    afterChange();
    if (state.mode === "review") showFrame(state.selected);
  }

  function deleteSelected() {
    if (state.selected < 0) return;
    pushUndo();
    state.frames.splice(state.selected, 1);
    if (!state.frames.length) {
      state.selected = -1;
      goLive();
    } else {
      state.selected = Math.min(state.selected, state.frames.length - 1);
      showFrame(state.selected);
    }
    afterChange();
  }

  async function duplicateSelected() {
    if (state.selected < 0) return;
    const src = state.frames[state.selected];
    const copy = await makeFrame(src.blob);
    pushUndo();
    state.frames.splice(state.selected + 1, 0, copy);
    state.selected += 1;
    showFrame(state.selected);
    afterChange();
  }

  function clearAll() {
    if (!state.frames.length) return;
    if (!confirm(`Remove all ${state.frames.length} frames? You can undo this.`)) return;
    stop();
    pushUndo();
    state.frames = [];
    state.selected = -1;
    goLive();
    afterChange();
    toast("Timeline cleared — press Undo to restore.");
  }

  function moveFrame(from, to) {
    if (from === to || from < 0 || to < 0) return;
    pushUndo();
    const [frame] = state.frames.splice(from, 1);
    state.frames.splice(to, 0, frame);
    state.selected = to;
    showFrame(to);
    afterChange();
  }

  function afterChange({ scrollToEnd = false } = {}) {
    state.frames.forEach((f) => allFrames.set(f.id, f));
    renderTimeline();
    drawOnion();
    updateUI();
    scheduleSave();
    if (scrollToEnd) el.timeline.scrollTo({ left: el.timeline.scrollWidth, behavior: "smooth" });
  }

  // ---------- Stage modes ----------

  function setMode(mode) {
    state.mode = mode;
    el.stage.dataset.mode = mode;
    el.player.hidden = mode === "live";
    el.modeBadge.textContent =
      mode === "live" ? (isDrawing() ? "Drawing" : "Live") : mode === "playing" ? "Playing" : `Frame ${state.selected + 1}`;
    scene.setActive(mode === "live" && isDrawing());
    el.playBtn.classList.toggle("is-playing", mode === "playing");
  }

  function goLive() {
    stop();
    state.selected = -1;
    setMode("live");
    renderSelection();
    updateUI();
  }

  function select(index) {
    stop();
    state.selected = index;
    showFrame(index);
    renderSelection();
    updateUI();
  }

  function showFrame(index) {
    const frame = state.frames[index];
    if (!frame) return;
    const { w, h } = state.size;
    playerCtx.fillStyle = "#000";
    playerCtx.fillRect(0, 0, w, h);
    playerCtx.drawImage(frame.img, 0, 0, w, h);
    if (state.mode !== "playing") setMode("review");
  }

  function drawOnion() {
    if (!state.size) return;
    const { w, h } = state.size;
    onionCtx.clearRect(0, 0, w, h);
    const opacity = state.settings.onion / 100;
    if (!opacity || !state.frames.length) return;
    const layers = Math.min(state.settings.layers, state.frames.length);
    // Draw oldest first so the most recent frame is on top and strongest.
    for (let i = layers; i >= 1; i--) {
      const frame = state.frames[state.frames.length - i];
      onionCtx.globalAlpha = opacity / i;
      onionCtx.drawImage(frame.img, 0, 0, w, h);
    }
    onionCtx.globalAlpha = 1;
  }

  function setSource(source) {
    state.settings.source = source === "draw" ? "draw" : "camera";
    const drawing = isDrawing();
    el.stage.dataset.source = state.settings.source;
    el.sourceButtons.forEach((b) => b.setAttribute("aria-checked", b.dataset.source === state.settings.source));
    el.drawPanel.hidden = !drawing;
    el.cameraPanel.hidden = drawing;
    el.captureBtn.title = drawing ? "Capture the drawing as a frame (Enter)" : "Capture frame (Enter)";
    if (drawing) ensureSize();
    setMode(state.mode);
    updateUI();
  }

  el.sourceButtons.forEach((b) =>
    b.addEventListener("click", () => {
      if (b.dataset.source === state.settings.source) return;
      setSource(b.dataset.source);
      if (state.mode !== "live") goLive();
      scheduleSave();
    })
  );

  // ---------- Playback ----------

  function play() {
    if (state.frames.length < 1) return;
    stop();
    state.playIndex = state.selected >= 0 && state.selected < state.frames.length - 1 ? state.selected : 0;
    setMode("playing");
    const step = () => {
      showFrame(state.playIndex);
      highlightPlaying(state.playIndex);
      state.playIndex += 1;
      if (state.playIndex >= state.frames.length) {
        if (!state.settings.loop) {
          state.playTimer = setTimeout(() => {
            stop();
            select(state.frames.length - 1);
          }, 1000 / state.settings.fps);
          return;
        }
        state.playIndex = 0;
      }
      state.playTimer = setTimeout(step, 1000 / state.settings.fps);
    };
    step();
  }

  function stop() {
    if (state.playTimer === null && state.mode !== "playing") return;
    clearTimeout(state.playTimer);
    state.playTimer = null;
    highlightPlaying(-1);
    if (state.mode === "playing") setMode(state.selected >= 0 ? "review" : "live");
    if (state.mode === "review") showFrame(state.selected);
  }

  function togglePlay() {
    if (state.mode === "playing") stop();
    else play();
    updateUI();
  }

  function highlightPlaying(index) {
    el.timeline.querySelectorAll(".frame.playing").forEach((n) => n.classList.remove("playing"));
    if (index < 0) return;
    const node = el.timeline.children[index];
    if (node) {
      node.classList.add("playing");
      revealInTimeline(node);
    }
  }

  // ---------- Export ----------

  function pickMimeType() {
    const types = [
      "video/mp4;codecs=avc1",
      "video/mp4",
      "video/webm;codecs=vp9",
      "video/webm;codecs=vp8",
      "video/webm",
    ];
    return types.find((t) => window.MediaRecorder?.isTypeSupported?.(t));
  }

  async function exportVideo() {
    if (!state.frames.length || state.busy) return;
    const mimeType = pickMimeType();
    if (!mimeType || !el.player.captureStream) {
      toast("Video export isn't supported in this browser.");
      return;
    }
    stop();
    state.busy = true;
    updateUI();
    const label = el.exportBtn.textContent;
    el.exportBtn.textContent = "Exporting…";

    const canvas = document.createElement("canvas");
    canvas.width = state.size.w;
    canvas.height = state.size.h;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(state.frames[0].img, 0, 0);

    const stream = canvas.captureStream(state.settings.fps);
    const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 8_000_000 });
    const chunks = [];
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const done = new Promise((r) => (recorder.onstop = r));

    try {
      recorder.start();
      const frameMs = 1000 / state.settings.fps;
      const t0 = performance.now();
      for (let i = 0; i < state.frames.length; i++) {
        ctx.drawImage(state.frames[i].img, 0, 0, canvas.width, canvas.height);
        el.exportBtn.textContent = `Exporting ${Math.round(((i + 1) / state.frames.length) * 100)}%`;
        // Schedule against the start time so delays don't accumulate.
        await sleep(Math.max(0, t0 + (i + 1) * frameMs - performance.now()));
      }
      recorder.stop();
      await done;
      stream.getTracks().forEach((t) => t.stop());

      const ext = mimeType.startsWith("video/mp4") ? "mp4" : "webm";
      const blob = new Blob(chunks, { type: mimeType.split(";")[0] });
      download(blob, `${fileBase()}.${ext}`);
      const kb = blob.size / 1024;
      const size = kb < 1024 ? `${Math.max(1, Math.round(kb))} KB` : `${(kb / 1024).toFixed(1)} MB`;
      toast(`Exported ${ext.toUpperCase()} (${size}).`);
    } catch (err) {
      toast(`Export failed: ${err.message}`);
    } finally {
      state.busy = false;
      el.exportBtn.textContent = label;
      updateUI();
    }
  }

  function download(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement("a"), { href: url, download: filename });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  // ---------- Project files ----------

  // Safe file name from the project name.
  function fileBase() {
    const name = state.settings.name.trim().replace(/[\\/:*?"<>|]+/g, "-").slice(0, 80);
    return name || "animation";
  }

  const blobToDataUrl = (blob) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });

  // Format: { name, fps, settings, size, frames: [{ id, data }], scene }, where
  // data is an image data URL and scene holds the drawing (background and pieces,
  // also as data URLs). Files saved by the earlier version of this app use the
  // same name/fps/frames[].data fields, so they open here too.
  async function saveProject() {
    if ((!state.frames.length && scene.isEmpty()) || state.busy) return;
    state.busy = true;
    updateUI();
    try {
      const frames = await Promise.all(
        state.frames.map(async (f) => ({ id: f.id, data: await blobToDataUrl(f.blob) }))
      );
      const { deviceId, ...settings } = state.settings;
      let drawing = null;
      if (!scene.isEmpty()) {
        const d = await scene.serialize();
        drawing = {
          ...d,
          bg: await blobToDataUrl(d.bg),
          pieces: await Promise.all(d.pieces.map(async ({ blob, ...p }) => ({ ...p, data: await blobToDataUrl(blob) }))),
        };
      }
      const project = {
        app: "animation-creator",
        version: 2,
        name: state.settings.name,
        fps: state.settings.fps,
        settings,
        size: state.size,
        savedAt: new Date().toISOString(),
        frames,
        scene: drawing,
      };
      const blob = new Blob([JSON.stringify(project)], { type: "application/json" });
      download(blob, `${fileBase()}.json`);
      toast(`Saved “${state.settings.name}” (${frames.length} frame${frames.length === 1 ? "" : "s"}${drawing ? " and the drawing" : ""}).`);
    } catch (err) {
      toast(`Save failed: ${err.message}`);
    } finally {
      state.busy = false;
      updateUI();
    }
  }

  async function openProject(file) {
    if (!file || state.busy) return;
    state.busy = true;
    updateUI();
    try {
      const project = JSON.parse(await file.text());
      const list = Array.isArray(project.frames) ? project.frames : [];
      const frames = [];
      for (const f of list) {
        if (typeof f?.data !== "string" || !f.data.startsWith("data:image/")) continue;
        const blob = await (await fetch(f.data)).blob();
        frames.push(await makeFrame(blob, String(f.id ?? uid())));
      }
      const dataUrlBlob = async (url) =>
        typeof url === "string" && url.startsWith("data:image/") ? (await fetch(url)).blob() : null;
      let drawing = null;
      if (project.scene && typeof project.scene === "object") {
        drawing = {
          ...project.scene,
          bg: await dataUrlBlob(project.scene.bg),
          pieces: await Promise.all(
            (Array.isArray(project.scene.pieces) ? project.scene.pieces : []).map(async ({ data, ...p }) => ({
              ...p,
              blob: await dataUrlBlob(data),
            }))
          ),
        };
      }
      if (!frames.length && !drawing) throw new Error("no frames found in it");

      stop();
      pushUndo();
      const { deviceId, ...settings } = project.settings || {};
      Object.assign(state.settings, settings);
      if (project.fps) state.settings.fps = Math.min(30, Math.max(1, Number(project.fps) || 8));
      state.settings.name = String(project.name || file.name.replace(/\.json$/i, "") || "Untitled project");
      state.frames = frames;
      state.selected = -1;
      const first = frames[0]?.img;
      setProjectSize(
        project.size?.w && project.size?.h
          ? project.size
          : first
          ? fitSize(first.naturalWidth, first.naturalHeight)
          : state.size || { w: 1280, h: 720 }
      );
      if (drawing) {
        // Drawing undo steps refer to the old layers, so they can't apply any more.
        state.undo = state.undo.filter((entry) => !entry.scene);
        await scene.load(drawing);
      }
      applySettings();
      setSource(state.settings.source);
      goLive();
      afterChange();
      toast(`Opened “${state.settings.name}” (${frames.length} frames).`);
    } catch (err) {
      const reason = err instanceof SyntaxError ? "it isn't a project file" : err.message;
      toast(`Couldn't open that file: ${reason}.`);
    } finally {
      state.busy = false;
      updateUI();
    }
  }

  // ---------- Timeline ----------

  let dragFrom = -1;

  function renderTimeline() {
    if (!state.frames.length) {
      el.timeline.innerHTML =
        '<li class="timeline-empty">Capture, draw or import frames to start your animation. Drag frames to reorder.</li>';
      return;
    }
    const items = state.frames.map((frame, i) => {
      const li = document.createElement("li");
      li.className = "frame";
      li.draggable = true;
      li.tabIndex = 0;
      li.dataset.index = i;
      li.setAttribute("aria-label", `Frame ${i + 1}`);
      const img = document.createElement("img");
      img.src = frame.url;
      img.alt = "";
      img.draggable = false;
      const num = document.createElement("span");
      num.className = "frame-num";
      num.textContent = i + 1;
      li.append(img, num);
      return li;
    });
    el.timeline.replaceChildren(...items);
    renderSelection();
  }

  function renderSelection() {
    [...el.timeline.children].forEach((node, i) => {
      node.classList?.toggle("selected", i === state.selected);
      if (node.classList?.contains("frame")) node.setAttribute("aria-selected", i === state.selected);
    });
    const node = el.timeline.children[state.selected];
    if (node) revealInTimeline(node);
  }

  // Scroll only the timeline strip (scrollIntoView would also scroll the page).
  function revealInTimeline(node) {
    const strip = el.timeline;
    const left = node.offsetLeft; // the strip is the offsetParent
    const right = left + node.offsetWidth;
    if (left < strip.scrollLeft) strip.scrollLeft = left - 8;
    else if (right > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = right - strip.clientWidth + 8;
  }

  const frameNode = (target) => target.closest?.(".frame");

  el.timeline.addEventListener("click", (e) => {
    const node = frameNode(e.target);
    if (!node) return;
    const i = Number(node.dataset.index);
    if (i === state.selected && state.mode === "review") goLive();
    else select(i);
  });

  el.timeline.addEventListener("dragstart", (e) => {
    const node = frameNode(e.target);
    if (!node) return;
    dragFrom = Number(node.dataset.index);
    node.classList.add("dragging");
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", String(dragFrom));
  });

  el.timeline.addEventListener("dragover", (e) => {
    const node = frameNode(e.target);
    if (dragFrom < 0 || !node) return;
    e.preventDefault();
    const rect = node.getBoundingClientRect();
    const after = e.clientX > rect.left + rect.width / 2;
    el.timeline.querySelectorAll(".drop-before, .drop-after").forEach((n) =>
      n.classList.remove("drop-before", "drop-after")
    );
    node.classList.add(after ? "drop-after" : "drop-before");
  });

  el.timeline.addEventListener("drop", (e) => {
    const node = frameNode(e.target);
    if (dragFrom < 0 || !node) return;
    e.preventDefault();
    let to = Number(node.dataset.index);
    if (node.classList.contains("drop-after")) to += 1;
    if (to > dragFrom) to -= 1;
    moveFrame(dragFrom, to);
  });

  el.timeline.addEventListener("dragend", () => {
    dragFrom = -1;
    el.timeline.querySelectorAll(".dragging, .drop-before, .drop-after").forEach((n) =>
      n.classList.remove("dragging", "drop-before", "drop-after")
    );
  });

  // Allow dropping image files from the desktop anywhere on the page.
  document.addEventListener("dragover", (e) => {
    if (dragFrom < 0 && e.dataTransfer.types.includes("Files")) e.preventDefault();
  });
  document.addEventListener("drop", (e) => {
    if (dragFrom < 0 && e.dataTransfer.files.length) {
      e.preventDefault();
      importFiles(e.dataTransfer.files);
    }
  });

  // ---------- UI state ----------

  function updateUI() {
    const n = state.frames.length;
    const hasSel = state.selected >= 0;
    el.frameCount.textContent = n;
    el.duration.textContent = `${(n / state.settings.fps).toFixed(1)}s`;
    el.playBtn.disabled = n < 1 || state.busy;
    el.captureBtn.disabled = state.busy || (!isDrawing() && !state.stream);
    el.exportBtn.disabled = n < 1 || state.busy;
    el.saveBtn.disabled = (n < 1 && scene.isEmpty()) || state.busy;
    el.clearBtn.disabled = n < 1 || state.busy;
    el.dupBtn.disabled = !hasSel || state.busy;
    el.deleteBtn.disabled = !hasSel || state.busy;
    el.undoBtn.disabled = !state.undo.length || state.busy;
  }

  function applySettings() {
    const s = state.settings;
    el.mirrorToggle.checked = s.mirror;
    el.gridToggle.checked = s.grid;
    el.onionRange.value = s.onion;
    el.layersRange.value = s.layers;
    el.fpsRange.value = s.fps;
    el.loopToggle.checked = s.loop;
    el.timerSelect.value = String(s.timer);
    if (document.activeElement !== el.projectName) el.projectName.value = s.name;
    el.video.classList.toggle("mirrored", s.mirror);
    el.grid.hidden = !s.grid;
    el.onionOut.textContent = `${s.onion}%`;
    el.layersOut.textContent = s.layers;
    el.fpsOut.textContent = `${s.fps} fps`;
  }

  function bindSetting(input, key, parse, after) {
    const event = input.type === "range" ? "input" : "change";
    input.addEventListener(event, () => {
      state.settings[key] = parse(input);
      applySettings();
      after?.();
      updateUI();
      scheduleSave();
    });
  }

  const checked = (i) => i.checked;
  const num = (i) => Number(i.value);
  bindSetting(el.mirrorToggle, "mirror", checked);
  bindSetting(el.gridToggle, "grid", checked);
  bindSetting(el.onionRange, "onion", num, drawOnion);
  bindSetting(el.layersRange, "layers", num, drawOnion);
  bindSetting(el.fpsRange, "fps", num);
  bindSetting(el.loopToggle, "loop", checked);
  bindSetting(el.timerSelect, "timer", num);

  el.cameraSelect.addEventListener("change", () => startCamera(el.cameraSelect.value));
  el.retryCameraBtn.addEventListener("click", () => startCamera());
  el.captureBtn.addEventListener("click", capture);
  el.playBtn.addEventListener("click", togglePlay);
  el.exportBtn.addEventListener("click", exportVideo);
  el.clearBtn.addEventListener("click", clearAll);
  el.dupBtn.addEventListener("click", duplicateSelected);
  el.deleteBtn.addEventListener("click", deleteSelected);
  el.undoBtn.addEventListener("click", undo);
  el.saveBtn.addEventListener("click", saveProject);
  el.openInput.addEventListener("change", () => {
    openProject(el.openInput.files[0]);
    el.openInput.value = "";
  });
  el.projectName.addEventListener("input", () => {
    state.settings.name = el.projectName.value;
    scheduleSave();
  });
  el.projectName.addEventListener("change", () => {
    state.settings.name = el.projectName.value.trim() || "Untitled project";
    el.projectName.value = state.settings.name;
    scheduleSave();
  });
  el.projectName.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === "Escape") el.projectName.blur();
  });
  el.importInput.addEventListener("change", () => {
    importFiles(el.importInput.files);
    el.importInput.value = "";
  });

  document.addEventListener("keydown", (e) => {
    const tag = e.target.tagName;
    if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA" || state.busy) return;
    const n = state.frames.length;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      saveProject();
    } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      undo();
    } else if (e.metaKey || e.ctrlKey || e.altKey) {
      return;
    } else if (isDrawing() && state.mode === "live" && tag !== "BUTTON" && scene.handleKey(e)) {
      e.preventDefault();
    } else if (e.key === "Enter" && tag !== "BUTTON") {
      e.preventDefault();
      capture();
    } else if (e.key === " ") {
      e.preventDefault();
      togglePlay();
    } else if (e.key === "ArrowLeft" && n) {
      e.preventDefault();
      select(state.selected <= 0 ? (state.selected === 0 ? 0 : n - 1) : state.selected - 1);
    } else if (e.key === "ArrowRight" && n) {
      e.preventDefault();
      select(Math.min(n - 1, state.selected + 1));
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      deleteSelected();
    } else if (e.key.toLowerCase() === "d") {
      duplicateSelected();
    } else if (e.key === "Escape") {
      goLive();
    }
  });

  // ---------- Persistence (IndexedDB) ----------

  const DB_NAME = "animation-creator";
  const STORE = "project";
  let dbPromise;

  function db() {
    dbPromise ??= new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }

  async function idb(mode, fn) {
    const conn = await db();
    return new Promise((resolve, reject) => {
      const tx = conn.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req?.result);
      tx.onerror = () => reject(tx.error);
    });
  }

  let saveTimer;
  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 400);
  }

  async function save() {
    try {
      const drawing = state.size ? await scene.serialize() : null;
      await idb("readwrite", (store) =>
        store.put(
          {
            settings: state.settings,
            size: state.size,
            frames: state.frames.map((f) => ({ id: f.id, blob: f.blob })),
            scene: drawing,
          },
          "current"
        )
      );
    } catch (err) {
      console.warn("Could not save project", err);
    }
  }

  async function restore() {
    try {
      const data = await idb("readonly", (store) => store.get("current"));
      if (!data) return;
      Object.assign(state.settings, data.settings);
      const hasScene = !!(data.scene && (data.scene.pieces?.length || data.scene.bg));
      if (data.size && (data.frames?.length || hasScene)) setProjectSize(data.size);
      if (data.frames?.length) {
        state.frames = await Promise.all(data.frames.map((f) => makeFrame(f.blob, f.id)));
        toast(`Restored ${state.frames.length} frames from your last session.`);
      }
      if (hasScene && state.size) await scene.load(data.scene);
    } catch (err) {
      console.warn("Could not restore project", err);
    }
  }

  // ---------- Startup ----------

  async function init() {
    await restore();
    applySettings();
    setSource(state.settings.source);
    setMode("live");
    afterChange();
    await startCamera();
    // Without a camera, the first imported image decides the project size.
    if (!state.size && state.stream) ensureSize();
    drawOnion();
  }

  window.addEventListener("beforeunload", () => {
    clearTimeout(saveTimer);
    save();
  });

  init();
})();
