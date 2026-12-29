(() => {
  "use strict";

  // -------------------------------------------------------------------------
  // Palette & Constants
  // -------------------------------------------------------------------------
  const COLORS = {
    bg: "#f3ede2",
    grassA: "#efe9dd",
    grassB: "#eae2d4",
    fertileA: "#e1e8d2",
    fertileB: "#dae3c8",
    tileLine: "rgba(128, 112, 90, 0.085)",
    forestBase: "#618553",
    forestTop: "#799e68",
    forestDark: "#49693d",
    stoneBase: "#8e8981",
    stoneTop: "#aba69e",
    stoneDark: "#6a6660",
    ironBase: "#657688",
    ironTop: "#899aad",
    ironGlint: "#b8c7d6",
    shadow: "rgba(58, 46, 32, 0.14)",
    shadowStrong: "rgba(58, 46, 32, 0.22)",
    p1: { main: "#c96a4b", light: "#e5967b", soft: "rgba(201, 106, 75, 0.22)", dark: "#964930" },
    p2: { main: "#4e7a74", light: "#79a8a1", soft: "rgba(78, 122, 116, 0.22)", dark: "#345550" },
    hpBg: "rgba(47, 42, 36, 0.25)",
  };

  const RES_LABELS = {
    wood: { short: "д", name: "Дерево", cls: "dot-wood" },
    stone: { short: "к", name: "Камень", cls: "dot-stone" },
    iron: { short: "ж", name: "Железо", cls: "dot-iron" },
    gold: { short: "з", name: "Золото", cls: "dot-gold" },
    food: { short: "е", name: "Еда", cls: "dot-food" },
  };

  const CAT_BUILDINGS = {
    econ: ["farm", "lumber", "quarry", "iron_mine"],
    base: ["house", "warehouse", "market"],
    army: ["barracks", "armory", "blacksmith", "workshop", "tower", "wall", "gate"],
  };

  // -------------------------------------------------------------------------
  // Audio Synth
  // -------------------------------------------------------------------------
  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.muted = false;
    }
    _ensure() {
      if (this.muted) return null;
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) this.ctx = new AC();
      }
      if (this.ctx && this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
      return this.ctx;
    }
    tone(freq, dur = 0.08, type = "sine", gain = 0.04, endFreq = null) {
      const ctx = this._ensure();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + dur);
      g.gain.setValueAtTime(gain, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }
    click() { this.tone(360, 0.045, "triangle", 0.04, 240); }
    build() { this.tone(240, 0.09, "triangle", 0.055, 380); }
    spawn() { this.tone(520, 0.1, "sine", 0.035, 660); }
    order() { this.tone(420, 0.055, "sine", 0.03, 330); }
    upgrade() { this.tone(440, 0.11, "sine", 0.045, 660); }
    hit() { this.tone(150, 0.05, "square", 0.015, 80); }
    boom() { this.tone(120, 0.25, "sawtooth", 0.045, 38); }
    alert() {
      this.tone(420, 0.11, "triangle", 0.045, 360);
      setTimeout(() => this.tone(520, 0.13, "triangle", 0.04, 440), 120);
    }
    win() {
      this.tone(392, 0.2, "sine", 0.05);
      setTimeout(() => this.tone(493.88, 0.2, "sine", 0.05), 110);
      setTimeout(() => this.tone(587.33, 0.35, "sine", 0.055), 220);
    }
    lose() {
      this.tone(311, 0.22, "sine", 0.05);
      setTimeout(() => this.tone(261.63, 0.35, "sine", 0.05), 140);
    }
  }
  const sfx = new SoundEngine();

  // -------------------------------------------------------------------------
  // DOM
  // -------------------------------------------------------------------------
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");
  const miniCanvas = document.getElementById("minimapCanvas");
  const miniCtx = miniCanvas.getContext("2d");

  const topHud = document.getElementById("topHud");
  const bottomHud = document.getElementById("bottomHud");
  const minimapWrap = document.getElementById("minimapWrap");
  const controlsHint = document.getElementById("controlsHint");
  const groupsBar = document.getElementById("groupsBar");
  const waitingBanner = document.getElementById("waitingBanner");
  const waitCode = document.getElementById("waitCode");
  const waitCopyBtn = document.getElementById("waitCopyBtn");
  const copyRoomBtn = document.getElementById("copyRoomBtn");
  const muteBtn = document.getElementById("muteBtn");
  const toastEl = document.getElementById("toast");
  const attackAlertEl = document.getElementById("attackAlert");
  const attackAlertText = document.getElementById("attackAlertText");
  const hoverTooltip = document.getElementById("hoverTooltip");

  const resWood = document.getElementById("resWood");
  const resStone = document.getElementById("resStone");
  const resIron = document.getElementById("resIron");
  const resGold = document.getElementById("resGold");
  const resFood = document.getElementById("resFood");
  const resCap = document.getElementById("resCap");
  const bonusAtk = document.getElementById("bonusAtk");
  const bonusDef = document.getElementById("bonusDef");
  const resPop = document.getElementById("resPop");
  const resArmy = document.getElementById("resArmy");
  const playerSwatch = document.getElementById("playerSwatch");
  const roomBadge = document.getElementById("roomBadge");
  const timerText = document.getElementById("timerText");

  const buildButtons = document.getElementById("buildButtons");
  const contextBar = document.getElementById("contextBar");
  const sidePanels = document.getElementById("sidePanels");
  const marketPanel = document.getElementById("marketPanel");
  const marketRows = document.getElementById("marketRows");
  const toggleMarketBtn = document.getElementById("toggleMarketBtn");
  const recruitPanel = document.getElementById("recruitPanel");
  const toggleRecruitBtn = document.getElementById("toggleRecruitBtn");
  const recruitQtyRow = document.getElementById("recruitQtyRow");
  const recruitRows = document.getElementById("recruitRows");
  const tacticalDial = document.getElementById("tacticalDial");
  const dialCount = document.getElementById("dialCount");
  const dialResetBtn = document.getElementById("dialResetBtn");

  const lobbyOverlay = document.getElementById("lobbyOverlay");
  const createRoomBtn = document.getElementById("createRoomBtn");
  const playBotBtn = document.getElementById("playBotBtn");
  const joinRoomBtn = document.getElementById("joinRoomBtn");
  const roomCodeInput = document.getElementById("roomCodeInput");
  const lobbyError = document.getElementById("lobbyError");

  const endOverlay = document.getElementById("endOverlay");
  const endBadge = document.getElementById("endBadge");
  const endTitle = document.getElementById("endTitle");
  const endReason = document.getElementById("endReason");
  const rematchBtn = document.getElementById("rematchBtn");
  const backLobbyBtn = document.getElementById("backLobbyBtn");

  // -------------------------------------------------------------------------
  // State
  // -------------------------------------------------------------------------
  let ws = null;
  let playerId = 1;
  let roomCode = "";
  let vsBot = false;
  let mapW = 48;
  let mapH = 32;
  let grid = [];
  let buildingsMeta = {};
  let unitsMeta = {};
  let buildRadius = 6.2;
  let marketSpread = 0.18;
  let marketLot = 10;
  let visionMeta = { castle: 8.5, tower: 8.0, building: 5.5, infantry: 6.2, archer: 7.0, healer: 5.5, engineer: 5.8, catapult: 7.6 };
  let explored = null;
  let visibleNow = null;
  let lastRecruitKey = "";
  let lastClickInfo = { id: null, time: 0 };
  let attackMoveArmed = false;
  let hoveredGroupKey = null;
  let buildRot = 0; // 0 = horizontal, 1 = vertical (for wall/gate)
  let wallDragStart = null;
  let wallDragEnd = null;
  let minimapPings = []; // { x, y, life, maxLife }
  let lastAlertSound = 0;
  let lastAlertPos = null;
  let alertHideTimer = null;

  const GROUP_COLORS = {
    "1": "#c96a4b",
    "2": "#4e7a74",
    "3": "#c9963b",
    "4": "#6d7f91",
    "5": "#8b6f8f",
    "6": "#6b8e5e",
    "7": "#b56a5c",
    "8": "#558296",
    "9": "#997b52",
  };

  let gameState = null;
  let prevSquads = new Map();
  let dispSquads = new Map();
  let lastSnapshotTime = performance.now();
  let lastStatus = "lobby";

  // Camera
  let viewW = window.innerWidth;
  let viewH = window.innerHeight;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  let camX = 10; // world tiles center
  let camY = 22;
  let tileSize = 44; // zoomed tile size in px
  const MIN_TILE = 20;
  const MAX_TILE = 72;

  // Input
  let activeCat = "econ";
  let buildMode = null;
  let selectedSquadIds = new Set();
  let selectedBuildingId = null;
  let selectedBuildingIds = new Set();
  let lastBldClickInfo = { id: null, time: 0 };
  let controlGroups = {}; // "1".."9" -> array of squad ids
  let recruitQty = 3;
  let hoverTile = null;
  let mouseScreen = { x: viewW / 2, y: viewH / 2 };
  let keysDown = new Set();
  let isPanning = false;
  let panLast = null;
  let dragStart = null;
  let dragCurrent = null;
  let isDragging = false;
  let isMiniDrag = false;
  let mouseInside = false;

  // Effects
  let projectiles = [];
  let particles = [];
  let ripples = [];
  let paperPattern = null;
  let toastTimer = null;
  let lastContextKey = "";
  let lastBuildKey = "";
  let lastMarketKey = "";
  let lastGroupsKey = "";

  // -------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------
  function buildPaperPattern() {
    const p = document.createElement("canvas");
    p.width = 160;
    p.height = 160;
    const c = p.getContext("2d");
    c.fillStyle = COLORS.bg;
    c.fillRect(0, 0, 160, 160);
    for (let i = 0; i < 650; i++) {
      c.fillStyle = Math.random() > 0.5 ? `rgba(110,92,68,${Math.random() * 0.03})` : `rgba(255,252,246,${Math.random() * 0.045})`;
      c.fillRect(Math.random() * 160, Math.random() * 160, 1.4, 1.4);
    }
    paperPattern = ctx.createPattern(p, "repeat");
  }

  function resize() {
    viewW = window.innerWidth;
    viewH = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(viewW * dpr);
    canvas.height = Math.floor(viewH * dpr);
    canvas.style.width = `${viewW}px`;
    canvas.style.height = `${viewH}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    clampCamera();
  }
  window.addEventListener("resize", resize);
  buildPaperPattern();
  resize();

  function clampCamera() {
    camX = Math.max(2, Math.min(mapW - 2, camX));
    camY = Math.max(2, Math.min(mapH - 2, camY));
  }

  function screenToWorld(sx, sy) {
    return {
      x: camX + (sx - viewW / 2) / tileSize,
      y: camY + (sy - viewH / 2) / tileSize,
    };
  }

  function worldToScreen(wx, wy) {
    return {
      x: viewW / 2 + (wx - camX) * tileSize,
      y: viewH / 2 + (wy - camY) * tileSize,
    };
  }

  function teamColors(owner) {
    if (owner === 0) {
      return {
        main: "#6a6054",
        light: "#8e8273",
        dark: "#3b342c",
        soft: "rgba(106, 96, 84, 0.28)",
      };
    }
    return owner === 1 ? COLORS.p1 : COLORS.p2;
  }

  function formatCost(cost) {
    if (!cost) return "";
    return Object.entries(cost)
      .filter(([, v]) => v > 0)
      .map(([k, v]) => `${v}${RES_LABELS[k]?.short || k}`)
      .join(" ");
  }

  function formatCostFull(cost) {
    if (!cost) return "";
    return Object.entries(cost)
      .filter(([, v]) => v > 0)
      .map(([k, v]) => `${RES_LABELS[k]?.name || k}: ${v}`)
      .join(" · ");
  }

  function formatCostBadges(cost, showMissing = true) {
    if (!cost) return "";
    const myR = gameState?.resources?.[String(playerId)] || {};
    return `<span class="cost-badges">` + Object.entries(cost)
      .filter(([, v]) => v > 0)
      .map(([k, v]) => {
        const miss = showMissing && gameState && (myR[k] || 0) < v;
        return `<span class="c-badge ${miss ? "missing" : ""}"><span class="c-dot ${RES_LABELS[k]?.cls || ""}"></span>${v}</span>`;
      })
      .join("") + `</span>`;
  }

  function canAffordCost(cost) {
    if (!gameState || !cost) return false;
    const r = gameState.resources[String(playerId)];
    if (!r) return false;
    return Object.entries(cost).every(([k, v]) => (r[k] || 0) >= v);
  }

  function showToast(text) {
    toastEl.textContent = text;
    toastEl.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.add("hidden"), 2200);
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  }

  function copyShareLink() {
    if (!roomCode) return;
    const url = `${window.location.origin}${window.location.pathname}?room=${roomCode}`;
    navigator.clipboard?.writeText(url).then(
      () => showToast(`Ссылка скопирована (${roomCode})`),
      () => showToast(`Код комнаты: ${roomCode}`)
    );
  }

  function canBuildLocal(kind, tx, ty) {
    if (!gameState || !grid.length) return false;
    if (tx < 0 || ty < 0 || tx >= mapW || ty >= mapH) return false;
    if (gameState.buildings.some((b) => b.tx === tx && b.ty === ty)) return false;
    if (gameState.outpost && tx === gameState.outpost.tx && ty === gameState.outpost.ty) return false;
    const spec = buildingsMeta[kind];
    if (!spec) return false;
    const allowed = spec.allow_terrain || ["grass", "fertile"];
    if (!allowed.includes(grid[ty][tx])) return false;
    if (kind === "tower") {
      if (!gameState.buildings.some((b) => b.o === playerId && b.ok && b.t === "workshop")) return false;
      const tw = gameState.towers[String(playerId)];
      if (tw && tw[0] >= tw[1]) return false;
    }
    const near = gameState.buildings.some(
      (b) => b.o === playerId && b.t !== "wall" && b.t !== "gate" && Math.hypot(b.tx + 0.5 - (tx + 0.5), b.ty + 0.5 - (ty + 0.5)) <= buildRadius
    );
    const nearOp = gameState.outpost && gameState.outpost.o === playerId &&
      Math.hypot(gameState.outpost.x - (tx + 0.5), gameState.outpost.y - (ty + 0.5)) <= 4.5;
    if (!near && !nearOp) return false;
    return canAffordCost(spec.cost);
  }

  function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.roundRect(x, y, w, h, r);
  }

  // -------------------------------------------------------------------------
  // Networking
  // -------------------------------------------------------------------------
  function send(payload) {
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));
  }

  function ensureSocket(onReady) {
    if (window.location.protocol === "file:") {
      lobbyError.textContent = "Запустите игру через start.bat и откройте http://localhost:8080";
      lobbyError.classList.remove("hidden");
      return;
    }
    if (ws && ws.readyState === WebSocket.OPEN) {
      onReady();
      return;
    }
    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    ws = new WebSocket(`${proto}//${window.location.host}/ws`);
    ws.addEventListener("open", () => {
      lobbyError.classList.add("hidden");
      onReady();
    });
    ws.addEventListener("message", (evt) => {
      try {
        handleServerMessage(JSON.parse(evt.data));
      } catch {}
    });
    ws.addEventListener("error", () => {
      lobbyError.textContent = "Не удалось подключиться к серверу (проверьте, что start.bat / server.py запущен)";
      lobbyError.classList.remove("hidden");
    });
  }

  function handleServerMessage(msg) {
    if (msg.type === "error") {
      lobbyError.textContent = msg.text;
      lobbyError.classList.remove("hidden");
      showToast(msg.text);
      return;
    }
    if (msg.type === "toast") {
      showToast(msg.text);
      return;
    }
    if (msg.type === "joined") {
      playerId = msg.player_id;
      roomCode = msg.room;
      vsBot = msg.vs_bot;
      mapW = msg.map_w;
      mapH = msg.map_h;
      grid = msg.grid;
      buildingsMeta = msg.buildings_meta;
      unitsMeta = msg.units_meta;
      buildRadius = msg.build_radius;
      marketSpread = msg.market_spread || 0.18;
      marketLot = msg.market_lot || 10;
      if (msg.vision) visionMeta = msg.vision;
      explored = new Uint8Array(mapW * mapH);
      visibleNow = new Uint8Array(mapW * mapH);
      if (msg.token && msg.room && !msg.vs_bot) {
        try {
          sessionStorage.setItem(`anabasis_tok_${msg.room}`, msg.token);
        } catch {}
      }

      // Focus camera on player's Castle
      camX = playerId === 1 ? 8 : mapW - 8;
      camY = playerId === 1 ? mapH - 8 : 8;
      tileSize = 42;
      clampCamera();

      selectedSquadIds.clear();
      selectedBuildingId = null;
      controlGroups = {};
      buildMode = null;
      projectiles = [];
      particles = [];
      ripples = [];
      prevSquads.clear();
      dispSquads.clear();

      lobbyOverlay.classList.add("hidden");
      endOverlay.classList.add("hidden");
      topHud.classList.remove("hidden");
      bottomHud.classList.remove("hidden");
      minimapWrap.classList.remove("hidden");
      controlsHint.classList.remove("hidden");
      groupsBar.classList.remove("hidden");
      sidePanels?.classList.remove("hidden");

      playerSwatch.style.background = teamColors(playerId).main;
      roomBadge.textContent = vsBot ? "Бот" : roomCode;
      waitCode.textContent = roomCode;
      renderBuildButtons(true);
      return;
    }
    if (msg.type === "rematch_ok") {
      selectedSquadIds.clear();
      selectedBuildingId = null;
      controlGroups = {};
      buildMode = null;
      if (mapW && mapH) {
        explored = new Uint8Array(mapW * mapH);
        visibleNow = new Uint8Array(mapW * mapH);
      }
      marketPanel.classList.remove("collapsed");
      if (toggleMarketBtn) toggleMarketBtn.textContent = "−";
      endOverlay.classList.add("hidden");
      return;
    }
    if (msg.type === "state") {
      prevSquads = new Map();
      if (gameState) {
        for (const s of gameState.squads) {
          const d = dispSquads.get(s.id);
          prevSquads.set(s.id, d ? { x: d.x, y: d.y, a: d.a } : { x: s.x, y: s.y, a: s.a });
        }
      }
      lastSnapshotTime = performance.now();
      gameState = msg;

      const alive = new Set(msg.squads.filter((s) => s.o === playerId).map((s) => s.id));
      for (const id of Array.from(selectedSquadIds)) {
        if (!alive.has(id)) selectedSquadIds.delete(id);
      }
      for (const gk of Object.keys(controlGroups)) {
        controlGroups[gk] = controlGroups[gk].filter((id) => alive.has(id));
        if (!controlGroups[gk].length) delete controlGroups[gk];
      }
      if (selectedBuildingId && !msg.buildings.some((b) => b.id === selectedBuildingId && b.o === playerId)) {
        selectedBuildingId = null;
      }
      const aliveB = new Set(msg.buildings.filter((b) => b.o === playerId).map((b) => b.id));
      for (const bid of Array.from(selectedBuildingIds)) {
        if (!aliveB.has(bid)) selectedBuildingIds.delete(bid);
      }

      if (msg.reconnect_wait) {
        waitingBanner.querySelector("span:nth-child(2)").innerHTML = `Соперник отключился · ожидание переподключения (код <strong>${roomCode}</strong>)`;
        waitingBanner.classList.remove("hidden");
      } else if (msg.status === "waiting") {
        waitingBanner.querySelector("span:nth-child(2)").innerHTML = `Ждём соперника · код <strong id="waitCode">${roomCode}</strong>`;
        waitingBanner.classList.remove("hidden");
      } else {
        waitingBanner.classList.add("hidden");
      }

      if (msg.status === "finished" && lastStatus !== "finished") {
        const won = msg.winner === playerId;
        endBadge.textContent = won ? "Победа" : "Поражение";
        endBadge.classList.toggle("win", won);
        endTitle.textContent = won ? "Замок противника пал" : "Ваш Замок разрушен";
        endReason.textContent = msg.reason || "";
        const endStatsEl = document.getElementById("endStats");
        if (endStatsEl) {
          const stAll = msg.stats;
          const myId = String(playerId);
          const opId = String(playerId === 1 ? 2 : 1);
          const ms = stAll && stAll[myId];
          const os = stAll && stAll[opId];
          if (ms && os) {
            const rows = [
              ["Нанято юнитов", ms.recruited, os.recruited],
              ["Уничтожено юнитов", ms.units_killed, os.units_killed],
              ["Потери юнитов", ms.units_lost, os.units_lost],
              ["Построено зданий", ms.built, os.built],
              ["Улучшено зданий", ms.upgraded, os.upgraded],
              ["Разрушено зданий", ms.buildings_destroyed, os.buildings_destroyed],
              ["Добыто ресурсов", ms.res_gathered, os.res_gathered],
              ["Макс. золота", ms.peak_gold, os.peak_gold],
            ];
            endStatsEl.innerHTML =
              `<div class="end-stats-dur">Длительность: ${formatTime(msg.elapsed || 0)}</div>` +
              `<div class="end-stats-head"><span>Показатель</span><span>Вы</span><span>${vsBot ? "Бот" : "Враг"}</span></div>` +
              rows.map(([lbl, a, b]) =>
                `<div class="end-stats-row"><span class="es-label">${lbl}</span><span class="es-me">${a}</span><span class="es-op">${b}</span></div>`
              ).join("");
            endStatsEl.classList.remove("hidden");
          } else {
            endStatsEl.classList.add("hidden");
          }
        }
        endOverlay.classList.remove("hidden");
        if (won) sfx.win();
        else sfx.lose();
      } else if (msg.status === "playing") {
        endOverlay.classList.add("hidden");
      }
      lastStatus = msg.status;
      updateVision();
      detectAttacks(msg);

      for (const p of msg.proj || []) {
        const dur = p.kind === "boulder" ? 0.52 : ((p.kind === "heal" || p.kind === "repair") ? 0.36 : (p.kind === "bolt" ? 0.16 : 0.24));
        projectiles.push({ ...p, t: 0, dur });
      }
      for (const ev of msg.ev || []) {
        if (ev.t === "build" && ev.owner === playerId) sfx.build();
        if (ev.t === "built") {
          spawnBurst(ev.x, ev.y, 10, "#e5d7c1", 1.2);
          ripples.push({ x: ev.x, y: ev.y, life: 0, maxLife: 0.45, color: "rgba(220, 200, 168, 0.85)" });
        }
        if (ev.t === "upgrade" && ev.owner === playerId) {
          sfx.upgrade();
          spawnBurst(ev.x, ev.y, 10, "#f2cf7e", 1.4);
          ripples.push({ x: ev.x, y: ev.y, life: 0, maxLife: 0.52, color: "rgba(240, 198, 96, 0.9)" });
        }
        if (ev.t === "repair" && ev.owner === playerId) { sfx.build(); spawnBurst(ev.x, ev.y, 8, "#8fb87c", 1.0); }
        if (ev.t === "spawn") { if (ev.owner === playerId) sfx.spawn(); spawnBurst(ev.x, ev.y, 6, teamColors(ev.owner).light, 0.9); }
        if (ev.t === "hit") { sfx.hit(); spawnBurst(ev.x, ev.y, 3, "#fff6ea", 0.8); }
        if (ev.t === "death") spawnBurst(ev.x, ev.y, 10, teamColors(ev.owner).main, 1.5);
        if (ev.t === "boom") { sfx.boom(); spawnBurst(ev.x, ev.y, 20, "#c89f78", 2.2); }
        if (ev.t === "outpost_clear") {
          spawnBurst(ev.x, ev.y, 16, "#f2cf7e", 1.8);
          ripples.push({ x: ev.x, y: ev.y, life: 0, maxLife: 0.7, color: "rgba(240, 198, 96, 0.9)" });
          if (ev.owner === playerId) { sfx.upgrade(); showToast("Стража Аванпоста повержена! +60 золота"); }
          else showToast("Враг зачистил стражу Аванпоста");
        }
        if (ev.t === "outpost_cap") {
          spawnBurst(ev.x, ev.y, 18, teamColors(ev.owner).light, 1.9);
          ripples.push({ x: ev.x, y: ev.y, life: 0, maxLife: 0.75, color: teamColors(ev.owner).main });
          if (ev.owner === playerId) { sfx.win(); showToast("Аванпост захвачен! (+0.5 з/с и зона постройки)"); }
          else { sfx.hit(); showToast("Противник захватил Аванпост!"); }
        }
      }

      updateHud();
    }
  }

  function isWorldOnScreen(wx, wy) {
    const p = worldToScreen(wx, wy);
    return p.x >= 0 && p.x <= viewW && p.y >= 0 && p.y <= viewH;
  }

  function triggerAttackAlert(x, y, label, withSound = true) {
    // Add minimap ping (avoid flooding identical coordinates)
    const now = performance.now();
    const dup = minimapPings.some((p) => Math.hypot(p.x - x, p.y - y) < 2.0 && p.life < 0.8);
    if (!dup) {
      minimapPings.push({ x, y, life: 0, maxLife: 4.0 });
    }
    if (withSound && label) {
      lastAlertPos = { x, y };
      if (attackAlertText) attackAlertText.textContent = `Атакуют: ${label}`;
      attackAlertEl?.classList.remove("hidden");
      clearTimeout(alertHideTimer);
      alertHideTimer = setTimeout(() => attackAlertEl?.classList.add("hidden"), 5000);
      if (now - lastAlertSound > 6000) {
        lastAlertSound = now;
        sfx.alert();
      }
    }
  }

  function detectAttacks(msg) {
    if (!msg || msg.status !== "playing") return;
    // Priority: own buildings taking damage
    for (const b of msg.buildings || []) {
      if (b.o === playerId && b.f) {
        const name = buildingsMeta[b.t]?.name || "здание";
        triggerAttackAlert(b.tx + 0.5, b.ty + 0.5, name, true);
        return;
      }
    }
    // Secondary: own units taking damage off-screen (quiet minimap ping + sound)
    for (const s of msg.squads || []) {
      if (s.o === playerId && s.f && !isWorldOnScreen(s.x, s.y)) {
        triggerAttackAlert(s.x, s.y, "отряд", true);
        return;
      }
    }
  }

  attackAlertEl?.addEventListener("click", () => {
    if (!lastAlertPos) return;
    camX = lastAlertPos.x;
    camY = lastAlertPos.y;
    clampCamera();
    attackAlertEl.classList.add("hidden");
    sfx.click();
  });

  function spawnBurst(x, y, count, color, scale = 1) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (0.4 + Math.random() * 1.4) * scale;
      particles.push({ x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, life: 0, maxLife: 0.28 + Math.random() * 0.24, size: 2 + Math.random() * 2.8, color });
    }
  }

  // -------------------------------------------------------------------------
  // HUD Rendering
  // -------------------------------------------------------------------------
  function getWarehouseBonusAt(owner, tx, ty) {
    if (!gameState || !buildingsMeta.warehouse) return 0;
    const spec = buildingsMeta.warehouse;
    const rad = spec.aura_radius || 4.0;
    const bonuses = spec.aura_bonus || [0.15, 0.25, 0.35];
    let best = 0;
    for (const b of gameState.buildings) {
      if (b.o === owner && b.ok && b.t === "warehouse") {
        if (Math.hypot(b.tx - tx, b.ty - ty) <= rad) {
          best = Math.max(best, bonuses[b.lv - 1] || 0);
        }
      }
    }
    return best;
  }

  function prodLabelFor(spec, lv, tile, bld = null) {
    if (!spec || !spec.prod_res || !Array.isArray(spec.prod_rate)) return "";
    let rate = spec.prod_rate[Math.max(0, Math.min(2, lv - 1))];
    const isFertile = spec.prod_res === "food" && tile === "fertile";
    if (isFertile) rate *= 1.5;
    let yieldMult = 1.0;
    if (bld && ["lumber", "quarry", "iron_mine"].includes(bld.t)) {
      yieldMult = [1.0, 1.25, 1.60][Math.max(0, Math.min(2, lv - 1))];
      rate *= yieldMult;
    }
    let whBonus = 0;
    if (bld && ["farm", "lumber", "quarry", "iron_mine"].includes(bld.t)) {
      whBonus = getWarehouseBonusAt(bld.o, bld.tx, bld.ty);
      if (whBonus > 0) rate *= (1 + whBonus);
    }
    const isDepleted = !!(bld && bld.dep);
    if (isDepleted) rate *= 0.25;
    const names = { food: "еды/с", wood: "дерева/с", stone: "камня/с", iron: "железа/с", weapons: "оружия/с", armor: "брони/с" };
    let tags = [];
    if (isFertile) tags.push("+50% плод.");
    if (yieldMult > 1.0) tags.push(`КПД ×${yieldMult.toFixed(2)}`);
    if (whBonus > 0) tags.push(`+${Math.round(whBonus * 100)}% склад`);
    if (isDepleted) tags.push("истощено 25%");
    else if (bld && typeof bld.dl === "number") tags.push(`запас ${bld.dl}`);
    let text = `+${rate.toFixed(1)} ${names[spec.prod_res] || "/с"}${tags.length ? ` (${tags.join(", ")})` : ""}`;
    if (spec.iron_per_unit) {
      const needIron = rate * spec.iron_per_unit;
      const myIron = gameState?.resources?.[String(playerId)]?.iron ?? 0;
      text += ` · −${needIron.toFixed(1)} ж/с`;
      if (myIron < needIron) text += " (нет железа!)";
    }
    return text;
  }

  function updateVision() {
    if (!gameState || !explored || !visibleNow) return;
    visibleNow.fill(0);
    const mark = (cx, cy, r) => {
      const r2 = r * r;
      const x0 = Math.max(0, Math.floor(cx - r));
      const x1 = Math.min(mapW - 1, Math.ceil(cx + r));
      const y0 = Math.max(0, Math.floor(cy - r));
      const y1 = Math.min(mapH - 1, Math.ceil(cy + r));
      for (let y = y0; y <= y1; y++) {
        const dy = y + 0.5 - cy;
        for (let x = x0; x <= x1; x++) {
          const dx = x + 0.5 - cx;
          if (dx * dx + dy * dy <= r2) {
            const idx = y * mapW + x;
            visibleNow[idx] = 1;
            explored[idx] = 1;
          }
        }
      }
    };
    if (gameState.outpost && gameState.outpost.o === playerId) {
      mark(gameState.outpost.x, gameState.outpost.y, 6.5);
    }
    for (const b of gameState.buildings) {
      if (b.o !== playerId) continue;
      const r = b.t === "castle" ? visionMeta.castle : (b.t === "tower" ? visionMeta.tower : visionMeta.building);
      mark(b.tx + 0.5, b.ty + 0.5, r);
    }
    for (const s of gameState.squads) {
      if (s.o !== playerId) continue;
      const r = s.t === "catapult" ? (visionMeta.catapult || 7.6)
        : s.t === "archer" ? visionMeta.archer
        : s.t === "healer" ? (visionMeta.healer || 5.5)
        : s.t === "engineer" ? (visionMeta.engineer || 5.8)
        : visionMeta.infantry;
      mark(s.x, s.y, r);
    }
  }

  function drawFogOfWar(startX, startY, endX, endY) {
    if (!explored || !visibleNow) return;
    const s = tileSize;
    for (let y = startY; y <= endY; y++) {
      for (let x = startX; x <= endX; x++) {
        const idx = y * mapW + x;
        if (visibleNow[idx]) continue;
        const sp = worldToScreen(x, y);
        ctx.fillStyle = explored[idx] ? "rgba(218, 210, 196, 0.44)" : "rgba(216, 207, 192, 0.90)";
        ctx.fillRect(sp.x, sp.y, s + 0.8, s + 0.8);
      }
    }
  }

  function buildingIconSvg(kind) {
    const tc = teamColors(playerId);
    const roof = tc.main;
    const ink = "#4a3f33";
    const wall = "#f4ecde";
    const stone = "#c7c0b4";
    const stoneDark = "#9c9589";
    const wood = "#a97e54";
    const woodDark = "#775637";
    const parts = {
      farm: `<rect x="3" y="10" width="26" height="16" rx="2.5" fill="#d8ad5a" stroke="${ink}" stroke-width="1.2"/>
        <path d="M5 14h22M5 18h22M5 22h22" stroke="#9e742b" stroke-width="1.1"/>
        <rect x="4.5" y="10" width="10" height="7" fill="${wall}" stroke="${ink}" stroke-width="1.1"/>
        <path d="M3 10.5L9.5 4.5L16 10.5Z" fill="${roof}" stroke="${ink}" stroke-width="1.1" stroke-linejoin="round"/>
        <circle cx="23" cy="21" r="2.7" fill="#e8c46a" stroke="${ink}" stroke-width="1"/>`,
      lumber: `<rect x="5" y="13" width="16" height="11" rx="1.5" fill="${wood}" stroke="${ink}" stroke-width="1.2"/>
        <path d="M3 14L13 5L23 14Z" fill="#6c8c57" stroke="${ink}" stroke-width="1.2" stroke-linejoin="round"/>
        <circle cx="22.5" cy="18" r="4" fill="#c8ced4" stroke="${ink}" stroke-width="1.1"/>
        <circle cx="22.5" cy="18" r="1.2" fill="${woodDark}"/>
        <circle cx="9" cy="24" r="2.4" fill="#c9a072" stroke="${ink}" stroke-width="1"/>
        <circle cx="14" cy="24" r="2.4" fill="#c9a072" stroke="${ink}" stroke-width="1"/>`,
      quarry: `<rect x="4" y="9" width="24" height="17" rx="4" fill="${stoneDark}" stroke="${ink}" stroke-width="1.2"/>
        <rect x="8" y="13" width="16" height="10" rx="2.5" fill="#7c776e"/>
        <path d="M8 15L15 5L20 13" fill="none" stroke="${woodDark}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        <rect x="18" y="19" width="6.5" height="4.5" fill="#e2ddd3" stroke="${ink}" stroke-width="1"/>
        <rect x="20" y="15" width="5" height="4" fill="#e2ddd3" stroke="${ink}" stroke-width="1"/>`,
      iron_mine: `<path d="M3 25Q7 5 16 5Q25 5 29 25Z" fill="#657688" stroke="${ink}" stroke-width="1.2" stroke-linejoin="round"/>
        <path d="M11 25V16a5 5 0 0 1 10 0v9Z" fill="#2d343d"/>
        <path d="M11 25V16h10v9" fill="none" stroke="${wood}" stroke-width="2"/>
        <circle cx="22" cy="13" r="1.8" fill="#c8d8e8"/>`,
      house: `<rect x="6" y="14" width="20" height="12" rx="1.5" fill="${wall}" stroke="${ink}" stroke-width="1.2"/>
        <rect x="20" y="6" width="3.5" height="7" fill="${stoneDark}" stroke="${ink}" stroke-width="1.1"/>
        <path d="M3.5 15L16 5L28.5 15Z" fill="${roof}" stroke="${ink}" stroke-width="1.2" stroke-linejoin="round"/>
        <rect x="10" y="19" width="4.5" height="7" rx="1" fill="${woodDark}"/>
        <rect x="17" y="17.5" width="4.5" height="4.5" fill="#f2d68a" stroke="${ink}" stroke-width="1"/>`,
      warehouse: `<rect x="4" y="21" width="24" height="4.5" fill="${stone}"/>
        <rect x="5" y="12" width="22" height="11" rx="1.2" fill="${wall}" stroke="${ink}" stroke-width="1.2"/>
        <path d="M2.5 13.5L8 6H24L29.5 13.5Z" fill="#9d7651" stroke="${ink}" stroke-width="1.2" stroke-linejoin="round"/>
        <rect x="11" y="16" width="10" height="9" rx="1" fill="${woodDark}" stroke="${ink}" stroke-width="1"/>
        <path d="M16 16v9" stroke="${ink}" stroke-width="1"/>
        <rect x="22.5" y="20" width="4" height="4" fill="#d4ad73" stroke="${ink}" stroke-width="0.9"/>`,
      market: `<rect x="3" y="13" width="26" height="12" rx="2" fill="#dccbb0" stroke="${ink}" stroke-width="1.2"/>
        <rect x="6" y="18" width="20" height="4.5" fill="${wood}" stroke="${ink}" stroke-width="1"/>
        <circle cx="10.5" cy="17.5" r="2" fill="#e0b34f"/>
        <circle cx="16" cy="17.5" r="2" fill="#7a9e60"/>
        <circle cx="21.5" cy="17.5" r="2" fill="#c96a4b"/>
        <rect x="3" y="7" width="26" height="6.5" fill="#fdf6e8" stroke="${ink}" stroke-width="1.2"/>
        <rect x="3" y="7" width="5.2" height="6.5" fill="#d99b38"/>
        <rect x="13.4" y="7" width="5.2" height="6.5" fill="#d99b38"/>
        <rect x="23.8" y="7" width="5.2" height="6.5" fill="#d99b38"/>`,
      barracks: `<rect x="4" y="10" width="24" height="16" rx="2" fill="${stone}" stroke="${ink}" stroke-width="1.2"/>
        <rect x="3" y="7.5" width="26" height="6" rx="1.2" fill="${roof}" stroke="${ink}" stroke-width="1.2"/>
        <path d="M11.5 26V19a4.5 4.5 0 0 1 9 0v7Z" fill="${woodDark}" stroke="${ink}" stroke-width="1.1"/>
        <rect x="6.5" y="15" width="2.8" height="6" fill="${roof}"/>
        <rect x="22.7" y="15" width="2.8" height="6" fill="${roof}"/>`,
      armory: `<rect x="5" y="13" width="22" height="13" rx="1.5" fill="${wall}" stroke="${ink}" stroke-width="1.2"/>
        <path d="M3.5 14L16 5L28.5 14Z" fill="${roof}" stroke="${ink}" stroke-width="1.2" stroke-linejoin="round"/>
        <path d="M11.5 23L20.5 15.5M20.5 23L11.5 15.5" stroke="#4b5563" stroke-width="2" stroke-linecap="round"/>`,
      blacksmith: `<circle cx="16" cy="16" r="10.5" fill="${stone}" stroke="${ink}" stroke-width="1.2"/>
        <circle cx="11.5" cy="12" r="5" fill="#5c5750" stroke="${ink}" stroke-width="1.1"/>
        <circle cx="11.5" cy="12" r="2.7" fill="#e67e3c"/>
        <circle cx="11.5" cy="12" r="1.2" fill="#f9d678"/>
        <rect x="16.5" y="17" width="8" height="4.5" rx="1.5" fill="#4a5562" stroke="${ink}" stroke-width="1.1"/>
        <rect x="18" y="21.5" width="5" height="3" fill="${woodDark}"/>`,
      workshop: `<rect x="4" y="12" width="24" height="14" rx="1.8" fill="${stone}" stroke="${ink}" stroke-width="1.2"/>
        <path d="M2.5 13L16 5L29.5 13Z" fill="#7d6448" stroke="${ink}" stroke-width="1.2" stroke-linejoin="round"/>
        <circle cx="11.5" cy="19.5" r="4.5" fill="${wood}" stroke="${ink}" stroke-width="1.1"/>
        <circle cx="11.5" cy="19.5" r="1.4" fill="${ink}"/>
        <path d="M18 22L25 14M20.5 14h4.5v4.5" fill="none" stroke="${woodDark}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
      tower: `<path d="M9 26L11 11H21L23 26Z" fill="${stoneDark}" stroke="${ink}" stroke-width="1.2" stroke-linejoin="round"/>
        <rect x="15" y="15" width="2" height="5" fill="#2d261f"/>
        <rect x="7.5" y="8.5" width="17" height="4.5" rx="1.2" fill="${stone}" stroke="${ink}" stroke-width="1.2"/>
        <path d="M6.5 9L16 2L25.5 9Z" fill="${roof}" stroke="${ink}" stroke-width="1.2" stroke-linejoin="round"/>`,
      wall: `<rect x="3" y="10" width="26" height="16" rx="2" fill="${stone}" stroke="${ink}" stroke-width="1.2"/>
        <rect x="3" y="19" width="26" height="7" rx="1" fill="${stoneDark}"/>
        <rect x="4" y="7" width="5.5" height="4" rx="0.8" fill="${stone}" stroke="${ink}" stroke-width="1.1"/>
        <rect x="13.2" y="7" width="5.5" height="4" rx="0.8" fill="${stone}" stroke="${ink}" stroke-width="1.1"/>
        <rect x="22.5" y="7" width="5.5" height="4" rx="0.8" fill="${stone}" stroke="${ink}" stroke-width="1.1"/>`,
      gate: `<rect x="3" y="8" width="26" height="18" rx="2" fill="${stone}" stroke="${ink}" stroke-width="1.2"/>
        <path d="M10 26V16a6 6 0 0 1 12 0v10Z" fill="${woodDark}" stroke="${ink}" stroke-width="1.2"/>
        <path d="M16 10v16" stroke="${ink}" stroke-width="1.1"/>
        <rect x="4" y="5.5" width="6" height="3.5" rx="0.8" fill="${stone}" stroke="${ink}" stroke-width="1"/>
        <rect x="22" y="5.5" width="6" height="3.5" rx="0.8" fill="${stone}" stroke="${ink}" stroke-width="1"/>`,
    };
    const inner = parts[kind] || `<rect x="6" y="6" width="20" height="20" rx="4" fill="${roof}" stroke="${ink}" stroke-width="1.2"/>`;
    return `<svg viewBox="0 0 32 30" class="cmd-icon" aria-hidden="true">${inner}</svg>`;
  }

  function getMyMarketSpread() {
    if (!gameState || !buildingsMeta.market) return marketSpread;
    const spreads = buildingsMeta.market.spread || [0.18, 0.12, 0.07];
    let best = marketSpread;
    let found = false;
    for (const b of gameState.buildings) {
      if (b.o === playerId && b.ok && b.t === "market") {
        const sp = spreads[b.lv - 1] ?? marketSpread;
        best = found ? Math.min(best, sp) : sp;
        found = true;
      }
    }
    return best;
  }

  function renderBuildButtons(force = false) {
    const r = gameState?.resources[String(playerId)] || {};
    const tw = gameState?.towers[String(playerId)] || [0, 3];
    const hasWorkshop = !!gameState?.buildings?.some((b) => b.o === playerId && b.ok && b.t === "workshop");
    const key = `${activeCat}:${buildMode}:${hasWorkshop}:${r.wood},${r.stone},${r.iron},${r.gold}:${tw[0]}/${tw[1]}`;
    if (!force && key === lastBuildKey) return;
    lastBuildKey = key;

    const list = CAT_BUILDINGS[activeCat] || [];
    buildButtons.innerHTML = list
      .map((kind) => {
        const spec = buildingsMeta[kind];
        if (!spec) return "";
        const lockedTower = kind === "tower" && !hasWorkshop;
        const afford = !lockedTower && canAffordCost(spec.cost);
        const label = kind === "tower" ? `Башня ${tw[0]}/${tw[1]}` : spec.name;
        const rateHint = spec.prod_res
          ? (kind === "farm"
            ? `${spec.prod_rate[0].toFixed(1)}–${(spec.prod_rate[0] * 1.5).toFixed(1)}/с`
            : `${spec.prod_rate[0].toFixed(1)}/с`)
          : "";
        const costFull = formatCostFull(spec.cost);
        const tip = lockedTower
          ? `Башня: сначала постройте Инженерный цех (${costFull})`
          : kind === "workshop"
            ? `Инженерный цех: открывает Башни, Катапульты и Инженеров (${costFull})`
            : kind === "farm"
              ? `Ферма: +${spec.prod_rate[0].toFixed(1)} еды/с (+${(spec.prod_rate[0] * 1.5).toFixed(1)} на плодородной земле) · ${costFull}`
              : kind === "warehouse"
                ? `Склад: +${spec.storage[0]} к хранилищу и +${Math.round((spec.aura_bonus?.[0] || 0.15) * 100)}% к добыче рядом (${spec.aura_radius || 4} кл.) · ${costFull}`
                : kind === "market"
                  ? `Рынок: торговля (спред 18% / 12% / 7%) и +0.3 / +0.65 / +1.1 золота/с · ${costFull}`
                  : kind === "armory"
                    ? `Оружейная: +10% / +16% / +22% к атаке армии (тратит 0.35–0.80 ж/с) · ${costFull}`
                    : kind === "blacksmith"
                      ? `Бронник: +8% / +13% / +18% к защите армии (тратит 0.35–0.80 ж/с) · ${costFull}`
                      : spec.prod_res
                        ? `${spec.name}: +${spec.prod_rate[0].toFixed(1)}/с · ${costFull}`
                        : `${spec.name} · ${costFull}`;
        return `
          <button class="cmd-btn ${buildMode === kind ? "active" : ""} ${afford ? "" : "cant-afford"}" data-build="${kind}" title="${tip}">
            ${buildingIconSvg(kind)}
            <span class="cmd-label">${label}</span>
            <span class="cmd-cost">${lockedTower ? "нужен Цех" : `${formatCostBadges(spec.cost)}${rateHint ? ` <span style="opacity:.8">· ${rateHint}</span>` : ""}`}</span>
          </button>
        `;
      })
      .join("");

    buildButtons.querySelectorAll("[data-build]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const k = btn.getAttribute("data-build");
        sfx.click();
        buildMode = buildMode === k ? null : k;
        renderBuildButtons(true);
      });
    });
  }

  function renderMarket() {
    if (!gameState || marketPanel.classList.contains("collapsed")) return;
    const hasMkt = gameState.buildings.some((b) => b.o === playerId && b.ok && b.t === "market");
    const m = gameState.market;
    const mh = gameState.market_heat || {};
    const r = gameState.resources[String(playerId)];
    const spread = getMyMarketSpread();
    const key = `${hasMkt}:${JSON.stringify(m)}:${JSON.stringify(mh)}:${marketLot}:${spread}:${r.wood},${r.stone},${r.iron},${r.food},${r.gold}`;
    if (key === lastMarketKey) return;
    lastMarketKey = key;

    marketPanel.querySelectorAll(".lot-btn").forEach((b) => {
      b.classList.toggle("active", Number(b.getAttribute("data-lot")) === marketLot);
    });

    if (!hasMkt) {
      marketRows.innerHTML = `<div class="market-hint">Постройте Рынок для торговли</div>`;
      return;
    }

    marketRows.innerHTML = ["wood", "stone", "iron", "food"]
      .map((rk) => {
        const info = RES_LABELS[rk];
        const mid = m[rk] || 2;
        const heat = mh[rk] || 0;
        const glut = Math.max(0.55, Math.min(1.0, 1.0 - heat * 0.45));
        const buyPrice = Math.ceil(mid * (1 + spread) * marketLot);
        const sellPrice = Math.floor(mid * (1 - spread) * glut * marketLot);
        return `
          <div class="market-row">
            <span class="market-name"><span class="dot ${info.cls}"></span>${info.name}</span>
            <button class="m-btn" data-trade="buy" data-res="${rk}">−${buyPrice}з</button>
            <button class="m-btn" data-trade="sell" data-res="${rk}">+${sellPrice}з</button>
          </div>
        `;
      })
      .join("");

    marketRows.querySelectorAll("[data-trade]").forEach((btn) => {
      btn.addEventListener("click", () => {
        sfx.click();
        send({ type: "trade", action: btn.getAttribute("data-trade"), res: btn.getAttribute("data-res"), lot: marketLot });
      });
    });
  }

  function findFreeGroupSlot() {
    for (let i = 1; i <= 9; i++) {
      const k = String(i);
      if (!controlGroups[k] || !controlGroups[k].length) return k;
    }
    return null;
  }

  function unitGroupNumber(unitId) {
    for (const k of Object.keys(controlGroups).sort()) {
      if (controlGroups[k].includes(unitId)) return k;
    }
    return null;
  }

  function centerCameraOnGroup(key) {
    if (!gameState || !controlGroups[key]) return;
    const members = gameState.squads.filter((s) => controlGroups[key].includes(s.id));
    if (!members.length) return;
    camX = members.reduce((acc, s) => acc + s.x, 0) / members.length;
    camY = members.reduce((acc, s) => acc + s.y, 0) / members.length;
    clampCamera();
  }

  function formatComp(list) {
    const inf = list.filter((s) => s.t === "infantry").length;
    const arc = list.filter((s) => s.t === "archer").length;
    const hl = list.filter((s) => s.t === "healer").length;
    const cat = list.filter((s) => s.t === "catapult").length;
    const eng = list.filter((s) => s.t === "engineer").length;
    return [inf ? `■${inf}` : "", arc ? `▲${arc}` : "", hl ? `+${hl}` : "", cat ? `◆${cat}` : "", eng ? `⚒${eng}` : ""].filter(Boolean).join(" ");
  }

  function renderRecruitPanel() {
    if (!gameState || recruitPanel.classList.contains("hidden")) return;
    const bks = gameState.buildings.filter((b) => b.o === playerId && b.ok && b.t === "barracks");
    const wks = gameState.buildings.filter((b) => b.o === playerId && b.ok && b.t === "workshop");
    const bkQ = bks.reduce((a, b) => a + (b.q?.length || 0), 0);
    const wkQ = wks.reduce((a, b) => a + (b.q?.length || 0), 0);
    const r = gameState.resources[String(playerId)] || {};
    const key = `${recruitQty}:${bks.length}:${bkQ}:${wks.length}:${wkQ}:${r.wood},${r.stone},${r.iron},${r.food},${r.gold}`;
    if (key === lastRecruitKey) return;
    lastRecruitKey = key;

    recruitQtyRow.innerHTML = [1, 2, 3, 5, 10]
      .map((q) => `<button class="r-qty-btn ${recruitQty === q ? "active" : ""}" data-rqty="${q}">${q}</button>`)
      .join("");
    recruitQtyRow.querySelectorAll("[data-rqty]").forEach((btn) => {
      btn.addEventListener("click", () => {
        recruitQty = Number(btn.getAttribute("data-rqty")) || 1;
        lastRecruitKey = "";
        sfx.click();
        renderRecruitPanel();
      });
    });

    const unitRow = (ut, label, enabled, hint) => {
      const spec = unitsMeta[ut];
      if (!spec) return "";
      const totCost = {};
      for (const [k, v] of Object.entries(spec.cost)) totCost[k] = v * recruitQty;
      const ok = enabled && canAffordCost(totCost);
      const pop = (spec.pop_cost || 1) * recruitQty;
      return `
        <button class="rec-btn ${ok ? "" : "cant-afford"}" data-rbatch="${ut}" ${enabled ? "" : "disabled"} title="${hint} · ${formatCostFull(totCost)} (${pop} мест)">
          <span>${label} ×${recruitQty}</span>
          <span class="rec-cost">${formatCostBadges(totCost)}</span>
        </button>
      `;
    };

    recruitRows.innerHTML = `
      <div class="rec-group-lbl"><span>Казармы: ${bks.length}</span><span>очередь ${bkQ}</span></div>
      ${unitRow("infantry", "■ Пехота", bks.length > 0, "Ближний бой")}
      ${unitRow("archer", "▲ Лучник", bks.length > 0, "Дальний бой")}
      ${unitRow("healer", "+ Лекарь", bks.length > 0, "Лечит пехоту и лучников (+3.5 HP/с)")}
      <div class="rec-group-lbl"><span>Цехи: ${wks.length}</span><span>очередь ${wkQ}</span></div>
      ${unitRow("catapult", "◆ Катапульта", wks.length > 0, "Осадная машина (2 места)")}
      ${unitRow("engineer", "⚒ Инженер", wks.length > 0, "Чинит катапульты и здания")}
    `;

    recruitRows.querySelectorAll("[data-rbatch]").forEach((btn) => {
      btn.addEventListener("click", () => {
        sfx.click();
        send({ type: "recruit_batch", unit_type: btn.getAttribute("data-rbatch"), count: recruitQty });
      });
    });
  }

  function renderGroups() {
    if (!gameState) return;
    const keys = Object.keys(controlGroups).sort();
    const selSig = Array.from(selectedSquadIds).sort().join(",");
    const gkey = keys.map((k) => {
      const mem = gameState.squads.filter((s) => controlGroups[k].includes(s.id));
      return `${k}:${formatComp(mem)}`;
    }).join("|") + "::" + selSig;
    if (gkey === lastGroupsKey) return;
    lastGroupsKey = gkey;

    groupsBar.innerHTML = keys
      .map((k) => {
        const ids = controlGroups[k];
        const mem = gameState.squads.filter((s) => ids.includes(s.id));
        const comp = formatComp(mem);
        const isActive = ids.length > 0 && selectedSquadIds.size > 0 && ids.every((id) => selectedSquadIds.has(id));
        const gCol = GROUP_COLORS[k] || COLORS.p1.main;
        return `
          <button class="grp-chip ${isActive ? "active" : ""}" data-grp="${k}" style="background:${gCol}" title="Группа #${k} (${comp}) · клик — выбрать, двойной клик — камера">
            <span>${k}</span>
            <span class="grp-del" data-del-grp="${k}" title="Расформировать группу">×</span>
          </button>
        `;
      })
      .join("");

    groupsBar.querySelectorAll("[data-del-grp]").forEach((del) => {
      del.addEventListener("click", (e) => {
        e.stopPropagation();
        const k = del.getAttribute("data-del-grp");
        delete controlGroups[k];
        sfx.click();
        lastGroupsKey = "";
        renderGroups();
        showToast(`Группа #${k} расформирована`);
      });
    });

    groupsBar.querySelectorAll("[data-grp]").forEach((btn) => {
      const k = btn.getAttribute("data-grp");
      btn.addEventListener("mouseenter", () => { hoveredGroupKey = k; });
      btn.addEventListener("mouseleave", () => { if (hoveredGroupKey === k) hoveredGroupKey = null; });
      btn.addEventListener("click", () => {
        selectedBuildingId = null;
        selectedSquadIds = new Set(controlGroups[k] || []);
        sfx.click();
        lastGroupsKey = "";
        updateHud();
      });
      btn.addEventListener("dblclick", () => {
        selectedBuildingId = null;
        selectedSquadIds = new Set(controlGroups[k] || []);
        centerCameraOnGroup(k);
        updateHud();
      });
    });
  }

  function updateHud() {
    if (!gameState) return;
    const pid = String(playerId);
    const r = gameState.resources[pid];
    resWood.textContent = r.wood;
    resStone.textContent = r.stone;
    resIron.textContent = r.iron;
    resGold.textContent = r.gold;
    resFood.textContent = r.food;
    const storedTotal = gameState.storage[pid];
    const storedUsed = (r.wood || 0) + (r.stone || 0) + (r.iron || 0) + (r.food || 0);
    resCap.textContent = `${storedUsed}/${storedTotal}`;
    if (resCap.parentElement) {
      const ratio = storedTotal > 0 ? storedUsed / storedTotal : 0;
      resCap.parentElement.title = `Общий склад: ${storedUsed} из ${storedTotal} (дерево, камень, железо, еда; золото без лимита)`;
      resCap.style.color = storedUsed >= storedTotal - 0.5 ? "#b54534" : (ratio >= 0.85 ? "#c07d2b" : "");
    }
    const bn = gameState.bonuses[pid];
    const lowIron = !!gameState.low_iron?.[pid];
    const lowGoldB = !!gameState.low_gold?.[pid];
    bonusAtk.textContent = `+${bn[0]}%`;
    bonusDef.textContent = `+${bn[1]}%`;
    bonusAtk.style.color = (lowIron || lowGoldB) ? "#b54534" : "";
    bonusDef.style.color = (lowIron || lowGoldB) ? "#b54534" : "";
    const pop = gameState.pop[pid];
    resPop.textContent = `${pop[0]}/${pop[1]}`;
    const arm = gameState.army[pid];
    resArmy.textContent = `${arm[0]}/${arm[1]}`;
    const upk = gameState.upkeep?.[pid] || 0;
    const lowGold = !!gameState.low_gold?.[pid];
    if (resGold.parentElement) {
      resGold.parentElement.title = `Золото · содержание армии: −${upk.toFixed(2)} з/с${lowGold ? " (не хватает золота — бонусы армии снижены вдвое!)" : ""}`;
      resGold.style.color = lowGold ? "#b54534" : "";
    }
    timerText.textContent = formatTime(gameState.elapsed);

    renderBuildButtons(false);
    renderMarket();
    renderGroups();
    renderRecruitPanel();
    updateTacticalDial();

    // Context bar (multi-building selection takes priority over single building)
    if (selectedBuildingIds.size > 1) {
      const selList = gameState.buildings.filter((b) => selectedBuildingIds.has(b.id) && b.o === playerId);
      if (selList.length > 1) {
        const spec = buildingsMeta[selList[0].t];
        const maxLv = Array.isArray(spec?.hp) ? spec.hp.length : 3;
        const upgradable = selList
          .filter((b) => b.ok && b.lv < maxLv && spec?.upgrade_cost?.[b.lv - 1])
          .sort((a, b) => a.lv - b.lv);
        // Simulate how many can be upgraded with current resources
        const simR = { ...(gameState.resources[pid] || {}) };
        let canCount = 0;
        for (const b of upgradable) {
          const c = spec.upgrade_cost[b.lv - 1];
          if (Object.entries(c).every(([k, v]) => (simR[k] || 0) >= v)) {
            for (const [k, v] of Object.entries(c)) simR[k] = (simR[k] || 0) - v;
            canCount++;
          }
        }
        const nextCost = upgradable.length ? spec.upgrade_cost[upgradable[0].lv - 1] : null;
        const missMask = nextCost ? Object.entries(nextCost).filter(([, v]) => v > 0).map(([k, v]) => ((r[k] || 0) < v ? "1" : "0")).join("") : "";
        const key = `mb:${selList[0].t}:${selList.length}:${upgradable.length}:${canCount}:${missMask}`;
        if (key !== lastContextKey) {
          lastContextKey = key;
          let html = `<span class="ctx-title">${spec?.name || selList[0].t}: ${selList.length} шт.</span>`;
          if (upgradable.length > 0 && nextCost) {
            html += `<button class="ctx-btn ${canCount > 0 ? "" : "cant-afford"}" id="upBatchBtn" title="Сначала улучшаются здания меньшего уровня · ${formatCostFull(nextCost)}">Улучшить (${canCount}/${upgradable.length}) ${formatCostBadges(nextCost)}</button>`;
          } else if (maxLv <= 1) {
            html += `<span class="ctx-sub">Без улучшений</span>`;
          } else {
            html += `<span class="ctx-sub">Все макс. ур.</span>`;
          }
          contextBar.innerHTML = html;
          contextBar.classList.remove("hidden");
          document.getElementById("upBatchBtn")?.addEventListener("click", () => {
            sfx.click();
            send({ type: "upgrade_batch", building_ids: Array.from(selectedBuildingIds) });
          });
        }
        return;
      }
    }

    const selB = selectedBuildingId
      ? gameState.buildings.find((b) => b.id === selectedBuildingId && b.o === playerId)
      : null;

    if (selB) {
      const spec = buildingsMeta[selB.t];
      const maxLv = Array.isArray(spec.hp) ? spec.hp.length : 3;
      const upCost = selB.ok && selB.lv < maxLv && spec.upgrade_cost?.[selB.lv - 1] ? spec.upgrade_cost[selB.lv - 1] : null;
      const rcKeys = Object.keys(selB.rc || {});
      const rcKey = rcKeys.length > 0 ? formatCost(selB.rc) : "";
      const dlKey = selB.dep ? "dep" : (typeof selB.dl === "number" ? Math.floor(selB.dl / 10) : "");
      const key = `b:${selB.id}:${selB.lv}:${selB.ok}:${selB.op || 0}:${selB.rot || 0}:${rcKey}:${dlKey}:${selB.q.length}:${recruitQty}:${r.wood},${r.stone},${r.iron},${r.gold}`;
      if (key !== lastContextKey) {
        lastContextKey = key;
        let html = `<span class="ctx-title">${spec.name} · ур.${selB.lv}</span>`;
        if (!selB.ok) {
          html += `<span class="ctx-sub" id="buildProgTxt">Строится ${Math.round(selB.bp * 100)}%</span>`;
          if (selB.t !== "castle") {
            html += `<button class="ctx-btn ctx-btn-danger" id="demolishBtn">Отменить (80%)</button>`;
          }
        } else {
          if (selB.t === "armory") {
            const ab = Math.round((spec.atk_bonus?.[selB.lv - 1] || 0.1) * 100);
            const iu = (spec.iron_upkeep?.[selB.lv - 1] || 0.35).toFixed(2);
            html += `<span class="ctx-sub">+${ab}% атаке · −${iu} ж/с${gameState.low_iron?.[pid] ? " (нет железа!)" : ""}</span>`;
          } else if (selB.t === "blacksmith") {
            const db = Math.round((spec.def_bonus?.[selB.lv - 1] || 0.08) * 100);
            const iu = (spec.iron_upkeep?.[selB.lv - 1] || 0.35).toFixed(2);
            html += `<span class="ctx-sub">+${db}% защите · −${iu} ж/с${gameState.low_iron?.[pid] ? " (нет железа!)" : ""}</span>`;
          } else if (spec.prod_res && grid[selB.ty]) {
            html += `<span class="ctx-sub">${prodLabelFor(spec, selB.lv, grid[selB.ty][selB.tx], selB)}</span>`;
          } else if (selB.t === "warehouse") {
            html += `<span class="ctx-sub">+${spec.storage[selB.lv - 1]} скл. · +${Math.round((spec.aura_bonus?.[selB.lv - 1] || 0.15) * 100)}% добыче рядом</span>`;
          }
          if (selB.t === "market") {
            const spPct = Math.round((spec.spread?.[selB.lv - 1] ?? marketSpread) * 100);
            const gRate = (spec.gold_rate?.[selB.lv - 1] ?? 0.5).toFixed(1);
            html += `<span class="ctx-sub">+${gRate} з/с · спред ${spPct}%</span>`;
          }
          if (selB.t === "barracks" || selB.t === "workshop") {
            html += `<span class="ctx-sub" title="Нажмите ПКМ по карте, чтобы задать точку сбора">Точка сбора: ПКМ</span>`;
          }
          if (selB.t === "gate") {
            html += `<button class="ctx-btn" id="toggleGateBtn">${selB.op ? "Закрыть ворота" : "Открыть ворота"}</button>`;
            html += `<button class="ctx-btn" id="rotateBldBtn" title="Повернуть (или нажмите R при стройке)">Повернуть ↻</button>`;
          }
          if (selB.t === "barracks") {
            const recBtn = (ut, label, qty, hint = "") => {
              const us = unitsMeta[ut];
              const tot = {};
              if (us && us.cost) for (const [k, v] of Object.entries(us.cost)) tot[k] = v * qty;
              const ok = us ? canAffordCost(tot) : true;
              const title = [hint, us ? formatCostFull(tot) : ""].filter(Boolean).join(" · ");
              return `<button class="ctx-btn ${ok ? "" : "cant-afford"}" data-rec="${ut}" title="${title}">${label} ×${qty} ${us ? formatCostBadges(tot) : ""}</button>`;
            };
            html += `<div class="qty-picker">` + [1, 2, 3, 5, 10].map((q) =>
              `<button class="qty-btn ${recruitQty === q ? "active" : ""}" data-qty="${q}">${q}</button>`
            ).join("") + `</div>`;
            html += recBtn("infantry", "Пехота", recruitQty);
            html += recBtn("archer", "Лучник", recruitQty);
            html += recBtn("healer", "Лекарь", recruitQty, "Лечит пехоту и лучников");
            if (selB.q.length > 0) {
              html += `<button class="ctx-btn" id="cancelQBtn" title="Отменить последнего">Очередь: ${selB.q.length} ✕</button>`;
            }
          }
          if (selB.t === "workshop") {
            const recFixedBtn = (ut, label, hint = "") => {
              const us = unitsMeta[ut];
              const tot = us?.cost || {};
              const ok = us ? canAffordCost(tot) : true;
              const title = [hint, us ? formatCostFull(tot) : ""].filter(Boolean).join(" · ");
              return `<button class="ctx-btn ${ok ? "" : "cant-afford"}" data-rec="${ut}" data-fixed-qty="1" title="${title}">${label} ×1 ${us ? formatCostBadges(tot) : ""}</button>`;
            };
            html += recFixedBtn("catapult", "Катапульта", "2 места в армии");
            html += recFixedBtn("engineer", "Инженер", "Чинит катапульты и здания");
            if (selB.q.length > 0) {
              html += `<button class="ctx-btn" id="cancelQBtn" title="Отменить последнего">Очередь: ${selB.q.length} ✕</button>`;
            }
          }
          if (upCost) {
            const ok = canAffordCost(upCost);
            html += `<button class="ctx-btn ${ok ? "" : "cant-afford"}" id="upBtn" title="${formatCostFull(upCost)}">Ур.${selB.lv + 1} ${formatCostBadges(upCost)}</button>`;
          }
          if (rcKeys.length > 0) {
            const okR = canAffordCost(selB.rc);
            html += `<button class="ctx-btn ${okR ? "" : "cant-afford"}" id="repBtn" title="${formatCostFull(selB.rc)}">Ремонт ${formatCostBadges(selB.rc)}</button>`;
          }
          if (selB.t !== "castle") {
            html += `<button class="ctx-btn ctx-btn-danger" id="demolishBtn" title="Снести и вернуть 50% ресурсов">Снести</button>`;
          }
        }
        contextBar.innerHTML = html;
        contextBar.classList.remove("hidden");

        document.getElementById("demolishBtn")?.addEventListener("click", () => {
          sfx.click();
          send({ type: "demolish", building_id: selB.id });
          selectedBuildingId = null;
          lastContextKey = "";
          updateHud();
        });

        document.getElementById("toggleGateBtn")?.addEventListener("click", () => {
          sfx.click();
          send({ type: "toggle_gate", building_id: selB.id });
        });

        document.getElementById("rotateBldBtn")?.addEventListener("click", () => {
          sfx.click();
          send({ type: "rotate_bld", building_id: selB.id });
        });

        document.getElementById("openMarketBtn")?.addEventListener("click", () => {
          marketPanel.classList.toggle("hidden");
          lastMarketKey = "";
          renderMarket();
        });
        contextBar.querySelectorAll("[data-qty]").forEach((btn) => {
          btn.addEventListener("click", () => {
            recruitQty = Number(btn.getAttribute("data-qty"));
            lastContextKey = "";
            updateHud();
          });
        });
        contextBar.querySelectorAll("[data-rec]").forEach((btn) => {
          btn.addEventListener("click", () => {
            sfx.click();
            const q = Number(btn.getAttribute("data-fixed-qty")) || recruitQty;
            send({ type: "recruit", building_id: selB.id, unit_type: btn.getAttribute("data-rec"), count: q });
          });
        });
        document.getElementById("cancelQBtn")?.addEventListener("click", () => {
          sfx.click();
          send({ type: "cancel_queue", building_id: selB.id });
        });
        document.getElementById("upBtn")?.addEventListener("click", () => {
          sfx.click();
          send({ type: "upgrade", building_id: selB.id });
        });
        document.getElementById("repBtn")?.addEventListener("click", () => {
          sfx.click();
          send({ type: "repair", building_id: selB.id });
        });
      } else if (!selB.ok) {
        const bpEl = document.getElementById("buildProgTxt");
        if (bpEl) bpEl.textContent = `Строится ${Math.round(selB.bp * 100)}%`;
      }
    } else if (selectedSquadIds.size > 0) {
      const sel = gameState.squads.filter((s) => selectedSquadIds.has(s.id));
      const comp = formatComp(sel);
      const key = `s:${sel.length}:${comp}`;
      if (key !== lastContextKey) {
        lastContextKey = key;
        let html = `<span class="ctx-title">Выбрано: ${sel.length} ${comp ? `<span class="ctx-sub">(${comp})</span>` : ""}</span>`;
        if (sel.length >= 2) {
          html += `<button class="ctx-btn" id="makeGroupBtn" title="Объединить в группу управления (как Ctrl+1..9)">В группу</button>`;
        }
        contextBar.innerHTML = html;
        contextBar.classList.remove("hidden");
        document.getElementById("makeGroupBtn")?.addEventListener("click", () => {
          const slot = findFreeGroupSlot();
          if (!slot) {
            showToast("Все 9 групп заняты — расформируйте одну");
            return;
          }
          controlGroups[slot] = Array.from(selectedSquadIds);
          sfx.click();
          lastGroupsKey = "";
          renderGroups();
          showToast(`Создана группа #${slot} (${selectedSquadIds.size} юн.)`);
        });
      }
    } else if (lastContextKey !== "") {
      lastContextKey = "";
      contextBar.classList.add("hidden");
    }
  }

  // -------------------------------------------------------------------------
  // UI Event Listeners
  // -------------------------------------------------------------------------
  document.querySelectorAll(".cat-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll(".cat-tab").forEach((t) => t.classList.remove("active"));
      tab.classList.add("active");
      activeCat = tab.getAttribute("data-cat");
      buildMode = null;
      sfx.click();
      renderBuildButtons(true);
    });
  });

  function updateTacticalDial() {
    if (!tacticalDial) return;
    if (!gameState || selectedSquadIds.size === 0) {
      tacticalDial.classList.add("hidden");
      attackMoveArmed = false;
      return;
    }
    tacticalDial.classList.remove("hidden");
    const sel = gameState.squads.filter((s) => selectedSquadIds.has(s.id));
    if (dialCount) dialCount.textContent = String(sel.length);
    const allTight = sel.length > 0 && sel.every((s) => s.fm === "tight");
    const allLoose = sel.length > 0 && sel.every((s) => s.fm === "loose");
    const allHold = sel.length > 0 && sel.every((s) => s.st === "hold");
    const allAM = attackMoveArmed || (sel.length > 0 && sel.every((s) => s.st === "attack_move"));
    tacticalDial.querySelector('[data-tactic="tight"]')?.classList.toggle("active", allTight);
    tacticalDial.querySelector('[data-tactic="loose"]')?.classList.toggle("active", allLoose);
    tacticalDial.querySelector('[data-tactic="hold"]')?.classList.toggle("active", allHold);
    tacticalDial.querySelector('[data-tactic="attack_move"]')?.classList.toggle("active", allAM);
  }

  toggleMarketBtn?.addEventListener("click", () => {
    const collapsed = marketPanel.classList.toggle("collapsed");
    toggleMarketBtn.textContent = collapsed ? "+" : "−";
    if (!collapsed) {
      lastMarketKey = "";
      renderMarket();
    }
    sfx.click();
  });
  tacticalDial?.querySelectorAll("[data-tactic]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (selectedSquadIds.size === 0) return;
      const mode = btn.getAttribute("data-tactic");
      sfx.click();
      if (mode === "attack_move") {
        attackMoveArmed = !attackMoveArmed;
        send({ type: "tactic", squad_ids: Array.from(selectedSquadIds), mode: attackMoveArmed ? "attack_move" : "stance_normal" });
        if (attackMoveArmed) showToast("Атака в движении: нажмите ПКМ по точке");
      } else {
        attackMoveArmed = false;
        send({ type: "tactic", squad_ids: Array.from(selectedSquadIds), mode });
      }
      updateTacticalDial();
    });
  });
  dialResetBtn?.addEventListener("click", () => {
    if (selectedSquadIds.size === 0) return;
    attackMoveArmed = false;
    sfx.click();
    send({ type: "tactic", squad_ids: Array.from(selectedSquadIds), mode: "normal" });
    send({ type: "tactic", squad_ids: Array.from(selectedSquadIds), mode: "stance_normal" });
    showToast("Режим сброшен на обычный");
    updateTacticalDial();
  });
  toggleRecruitBtn.addEventListener("click", () => {
    const collapsed = recruitPanel.classList.toggle("collapsed");
    toggleRecruitBtn.textContent = collapsed ? "+" : "−";
    sfx.click();
  });
  marketPanel.querySelectorAll(".lot-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      marketLot = Number(btn.getAttribute("data-lot")) || 10;
      lastMarketKey = "";
      sfx.click();
      renderMarket();
    });
  });
  createRoomBtn.addEventListener("click", () => { sfx.click(); ensureSocket(() => send({ type: "create_room", vs_bot: false })); });
  playBotBtn.addEventListener("click", () => { sfx.click(); ensureSocket(() => send({ type: "create_room", vs_bot: true })); });
  joinRoomBtn.addEventListener("click", () => {
    const code = roomCodeInput.value.trim().toUpperCase();
    if (code.length < 4) {
      lobbyError.textContent = "Введите 4-значный код";
      lobbyError.classList.remove("hidden");
      return;
    }
    sfx.click();
    let tok = "";
    try { tok = sessionStorage.getItem(`anabasis_tok_${code}`) || ""; } catch {}
    ensureSocket(() => send({ type: "join_room", room: code, token: tok }));
  });
  if (window.location.protocol === "file:") {
    lobbyError.textContent = "Запустите игру через start.bat и откройте http://localhost:8080";
    lobbyError.classList.remove("hidden");
  }
  roomCodeInput.addEventListener("keydown", (e) => { if (e.key === "Enter") joinRoomBtn.click(); });
  copyRoomBtn.addEventListener("click", copyShareLink);
  waitCopyBtn.addEventListener("click", copyShareLink);
  muteBtn.addEventListener("click", () => {
    sfx.muted = !sfx.muted;
    muteBtn.style.opacity = sfx.muted ? "0.4" : "1";
    showToast(sfx.muted ? "Звук выключен" : "Звук включён");
  });
  rematchBtn.addEventListener("click", () => { sfx.click(); send({ type: "rematch" }); });
  backLobbyBtn.addEventListener("click", () => { window.location.href = window.location.pathname; });

  const params = new URLSearchParams(window.location.search);
  const urlRoom = params.get("room");
  if (urlRoom) {
    roomCodeInput.value = urlRoom.toUpperCase().slice(0, 4);
    setTimeout(() => joinRoomBtn.click(), 220);
  }

  // -------------------------------------------------------------------------
  // Minimap Input
  // -------------------------------------------------------------------------
  function jumpFromMinimap(e) {
    const rect = miniCanvas.getBoundingClientRect();
    const mx = (e.clientX - rect.left) / rect.width;
    const my = (e.clientY - rect.top) / rect.height;
    camX = mx * mapW;
    camY = my * mapH;
    clampCamera();
  }
  miniCanvas.addEventListener("mousedown", (e) => { isMiniDrag = true; jumpFromMinimap(e); });
  window.addEventListener("mousemove", (e) => { if (isMiniDrag) jumpFromMinimap(e); });
  window.addEventListener("mouseup", () => { isMiniDrag = false; });

  // -------------------------------------------------------------------------
  // Canvas Input (Camera, Selection, Build, Combat)
  // -------------------------------------------------------------------------
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  canvas.addEventListener("mouseenter", () => { mouseInside = true; });
  canvas.addEventListener("mouseleave", () => { mouseInside = false; });

  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 0.91;
    tileSize = Math.max(MIN_TILE, Math.min(MAX_TILE, tileSize * factor));
  }, { passive: false });

  canvas.addEventListener("mousemove", (e) => {
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    mouseScreen = { x: sx, y: sy };
    if (isPanning && panLast) {
      camX -= (sx - panLast.x) / tileSize;
      camY -= (sy - panLast.y) / tileSize;
      panLast = { x: sx, y: sy };
      clampCamera();
      return;
    }
    const w = screenToWorld(sx, sy);
    hoverTile = { tx: Math.floor(w.x), ty: Math.floor(w.y) };
    if (dragStart) {
      dragCurrent = { x: sx, y: sy };
      if (Math.hypot(sx - dragStart.x, sy - dragStart.y) > 6) isDragging = true;
    }
    if (wallDragStart) {
      wallDragEnd = { tx: Math.floor(w.x), ty: Math.floor(w.y) };
    }
  });

  canvas.addEventListener("mousedown", (e) => {
    if (!gameState || gameState.status !== "playing") return;
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    // Middle mouse or Shift+Right drag = pan camera
    if (e.button === 1 || (e.button === 2 && e.shiftKey)) {
      isPanning = true;
      panLast = { x: sx, y: sy };
      return;
    }

    const w = screenToWorld(sx, sy);

    if (e.button === 2) {
      if (buildMode) {
        buildMode = null;
        renderBuildButtons(true);
        return;
      }
      // If a Barracks or Workshop is selected, right-click sets its Rally Point
      if (selectedBuildingId && selectedSquadIds.size === 0) {
        const sb = gameState.buildings.find((b) => b.id === selectedBuildingId && b.o === playerId);
        if (sb && (sb.t === "barracks" || sb.t === "workshop")) {
          send({ type: "set_rally", building_id: sb.id, x: w.x, y: w.y });
          ripples.push({ x: w.x, y: w.y, life: 0, maxLife: 0.45, color: teamColors(playerId).main });
          showToast("Точка сбора установлена");
          sfx.order();
          return;
        }
      }
      if (selectedSquadIds.size === 0) return;

      // Enemy squad?
      let hitS = null;
      let bestD = 0.75;
      for (const s of gameState.squads) {
        if (s.o !== playerId) {
          const d = Math.hypot(s.x - w.x, s.y - w.y);
          if (d < bestD) { bestD = d; hitS = s; }
        }
      }
      if (hitS) {
        send({ type: "attack", squad_ids: Array.from(selectedSquadIds), target_id: hitS.id, target_kind: "squad" });
        ripples.push({ x: hitS.x, y: hitS.y, life: 0, maxLife: 0.45, color: "#c94b4b" });
        sfx.order();
        return;
      }

      // Enemy building?
      const tx = Math.floor(w.x);
      const ty = Math.floor(w.y);
      const hitB = gameState.buildings.find((b) => b.o !== playerId && b.tx === tx && b.ty === ty);
      if (hitB) {
        send({ type: "attack", squad_ids: Array.from(selectedSquadIds), target_id: hitB.id, target_kind: "building" });
        ripples.push({ x: hitB.tx + 0.5, y: hitB.ty + 0.5, life: 0, maxLife: 0.5, color: "#c94b4b" });
        sfx.order();
        return;
      }

      send({ type: "move", squad_ids: Array.from(selectedSquadIds), x: w.x, y: w.y, attack_move: attackMoveArmed });
      ripples.push({ x: w.x, y: w.y, life: 0, maxLife: 0.45, color: attackMoveArmed ? "#c96a2b" : teamColors(playerId).main });
      attackMoveArmed = false;
      sfx.order();
      return;
    }

    if (e.button === 0) {
      if (buildMode === "wall") {
        const tx = Math.floor(w.x);
        const ty = Math.floor(w.y);
        wallDragStart = { tx, ty };
        wallDragEnd = { tx, ty };
        return;
      }
      if (buildMode) {
        const tx = Math.floor(w.x);
        const ty = Math.floor(w.y);
        send({ type: "build", kind: buildMode, tx, ty, rot: buildRot });
        if (!e.shiftKey) buildMode = null;
        renderBuildButtons(true);
        return;
      }
      dragStart = { x: sx, y: sy };
      dragCurrent = { x: sx, y: sy };
      isDragging = false;
    }
  });

  function getWallDragLine() {
    if (!wallDragStart || !wallDragEnd) return [];
    const dx = wallDragEnd.tx - wallDragStart.tx;
    const dy = wallDragEnd.ty - wallDragStart.ty;
    const tiles = [];
    if (Math.abs(dx) >= Math.abs(dy)) {
      const step = dx >= 0 ? 1 : -1;
      for (let x = wallDragStart.tx; x !== wallDragEnd.tx + step; x += step) {
        tiles.push({ tx: x, ty: wallDragStart.ty, rot: 0 });
      }
    } else {
      const step = dy >= 0 ? 1 : -1;
      for (let y = wallDragStart.ty; y !== wallDragEnd.ty + step; y += step) {
        tiles.push({ tx: wallDragStart.tx, ty: y, rot: 1 });
      }
    }
    return tiles;
  }

  window.addEventListener("mouseup", (e) => {
    if (wallDragStart) {
      const line = getWallDragLine();
      for (const cell of line) {
        if (canBuildLocal("wall", cell.tx, cell.ty)) {
          send({ type: "build", kind: "wall", tx: cell.tx, ty: cell.ty, rot: line.length > 1 ? cell.rot : buildRot });
        }
      }
      wallDragStart = null;
      wallDragEnd = null;
      if (!e.shiftKey && line.length <= 1) buildMode = null;
      renderBuildButtons(true);
      return;
    }
    if (isPanning) {
      isPanning = false;
      panLast = null;
      return;
    }
    if (!dragStart || !gameState) {
      dragStart = null;
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    if (isDragging) {
      const minX = Math.min(dragStart.x, sx);
      const maxX = Math.max(dragStart.x, sx);
      const minY = Math.min(dragStart.y, sy);
      const maxY = Math.max(dragStart.y, sy);
      if (!e.shiftKey) selectedSquadIds.clear();
      selectedBuildingId = null;
      for (const s of gameState.squads) {
        if (s.o !== playerId) continue;
        const p = worldToScreen(s.x, s.y);
        if (p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY) {
          selectedSquadIds.add(s.id);
        }
      }
      if (selectedSquadIds.size > 0) sfx.click();
    } else {
      const w = screenToWorld(sx, sy);
      let pickedS = null;
      let bestD = 0.65;
      for (const s of gameState.squads) {
        if (s.o !== playerId) continue;
        const d = Math.hypot(s.x - w.x, s.y - w.y);
        if (d < bestD) { bestD = d; pickedS = s; }
      }
      if (pickedS) {
        const now = performance.now();
        const isDouble = lastClickInfo.id === pickedS.id && (now - lastClickInfo.time) < 380;
        lastClickInfo = { id: pickedS.id, time: now };
        selectedBuildingId = null;
        if (isDouble) {
          const gk = unitGroupNumber(pickedS.id);
          if (gk && controlGroups[gk]) {
            selectedSquadIds = new Set(controlGroups[gk]);
          } else {
            selectedSquadIds = new Set(
              gameState.squads.filter((s) => s.o === playerId && s.t === pickedS.t).map((s) => s.id)
            );
          }
          lastGroupsKey = "";
          showToast(gk ? `Выбрана группа #${gk}` : `Выбраны все юниты этого типа`);
        } else {
          if (!e.shiftKey) selectedSquadIds.clear();
          selectedSquadIds.add(pickedS.id);
        }
        sfx.click();
      } else {
        const tx = Math.floor(w.x);
        const ty = Math.floor(w.y);
        const pickedB = gameState.buildings.find((b) => b.o === playerId && b.tx === tx && b.ty === ty);
        selectedSquadIds.clear();
        if (pickedB) {
          const now = performance.now();
          const isDouble = lastBldClickInfo.id === pickedB.id && (now - lastBldClickInfo.time) < 380;
          lastBldClickInfo = { id: pickedB.id, time: now };
          if (isDouble) {
            selectedBuildingIds = new Set(
              gameState.buildings.filter((b) => b.o === playerId && b.t === pickedB.t).map((b) => b.id)
            );
            selectedBuildingId = pickedB.id;
            const bname = buildingsMeta[pickedB.t]?.name || pickedB.t;
            showToast(`Выбраны все: ${bname} (${selectedBuildingIds.size} шт.)`);
          } else {
            selectedBuildingIds = new Set([pickedB.id]);
            selectedBuildingId = pickedB.id;
          }
          sfx.click();
        } else {
          selectedBuildingId = null;
          selectedBuildingIds.clear();
        }
      }
    }

    dragStart = null;
    dragCurrent = null;
    isDragging = false;
    updateHud();
  });

  window.addEventListener("keydown", (e) => {
    if (document.activeElement === roomCodeInput) return;
    keysDown.add(e.key.toLowerCase());

    if (!gameState || gameState.status !== "playing") return;
    const k = e.key.toLowerCase();

    if (k === "r") {
      if (buildMode === "wall" || buildMode === "gate") {
        buildRot = buildRot ? 0 : 1;
        sfx.click();
        showToast(buildRot ? "Ориентация: вертикально" : "Ориентация: горизонтально");
      } else if (selectedBuildingId) {
        const sb = gameState.buildings.find((b) => b.id === selectedBuildingId && b.o === playerId);
        if (sb && (sb.t === "wall" || sb.t === "gate")) {
          sfx.click();
          send({ type: "rotate_bld", building_id: sb.id });
        }
      }
      return;
    }

    if (k === "escape") {
      buildMode = null;
      selectedSquadIds.clear();
      selectedBuildingId = null;
      selectedBuildingIds.clear();
      renderBuildButtons(true);
      updateHud();
      return;
    }

    if (k >= "1" && k <= "9") {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        if (selectedSquadIds.size > 0) {
          controlGroups[k] = Array.from(selectedSquadIds);
          showToast(`Группа #${k} сохранена`);
          renderGroups();
        }
      } else if (controlGroups[k]) {
        selectedBuildingId = null;
        selectedSquadIds = new Set(controlGroups[k]);
        sfx.click();
        updateHud();
      }
    }
  });

  window.addEventListener("keyup", (e) => keysDown.delete(e.key.toLowerCase()));

  // -------------------------------------------------------------------------
  // Rendering
  // -------------------------------------------------------------------------
  function updateCamera(dt) {
    if (!grid.length || lobbyOverlay && !lobbyOverlay.classList.contains("hidden")) return;
    const spd = (14.0 * dt) * (40 / tileSize);
    if (keysDown.has("w") || keysDown.has("arrowup")) camY -= spd;
    if (keysDown.has("s") || keysDown.has("arrowdown")) camY += spd;
    if (keysDown.has("a") || keysDown.has("arrowleft")) camX -= spd;
    if (keysDown.has("d") || keysDown.has("arrowright")) camX += spd;

    // Gentle edge scrolling
    if (mouseInside && !isDragging && !isPanning && !isMiniDrag) {
      const m = 18;
      if (mouseScreen.x < m) camX -= spd * 0.7;
      else if (mouseScreen.x > viewW - m) camX += spd * 0.7;
      if (mouseScreen.y < m) camY -= spd * 0.7;
      else if (mouseScreen.y > viewH - m) camY += spd * 0.7;
    }
    clampCamera();
  }

  function tileHash(x, y) {
    const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
    return v - Math.floor(v);
  }

  function drawOrganicBlob(cx, cy, r, seed) {
    ctx.beginPath();
    const steps = 12;
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const wob = 0.86 + Math.sin(a * 3 + seed * 6.28) * 0.08 + Math.cos(a * 2 - seed * 4.1) * 0.07;
      const px = cx + Math.cos(a) * r * wob;
      const py = cy + Math.sin(a) * r * wob * 0.92;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }

  function drawPuddleLayer(startX, startY, endX, endY, kind, fillColor, edgeColor, radiusScale) {
    const s = tileSize;
    const drawPass = (color, extraR) => {
      ctx.fillStyle = color;
      for (let y = startY; y <= endY; y++) {
        for (let x = startX; x <= endX; x++) {
          if (grid[y][x] !== kind) continue;
          const sp = worldToScreen(x + 0.5, y + 0.5);
          const h = tileHash(x, y);
          drawOrganicBlob(sp.x, sp.y, s * radiusScale + extraR, h);
          // Smooth organic bridges connecting adjacent tiles of the same resource into one "puddle"
          if (x + 1 < mapW && grid[y][x + 1] === kind) {
            ctx.beginPath();
            ctx.ellipse(sp.x + s * 0.5, sp.y, s * 0.54 + extraR, s * 0.44 + extraR * 0.8, 0, 0, Math.PI * 2);
            ctx.fill();
          }
          if (y + 1 < mapH && grid[y + 1][x] === kind) {
            ctx.beginPath();
            ctx.ellipse(sp.x, sp.y + s * 0.5, s * 0.44 + extraR * 0.8, s * 0.54 + extraR, 0, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    };
    if (edgeColor) drawPass(edgeColor, s * 0.055);
    drawPass(fillColor, 0);
  }

  function drawTerrain(startX, startY, endX, endY, nowSec) {
    const s = tileSize;

    // 1. Base flat grass (subtle warm checkerboard)
    for (let y = startY; y <= endY; y++) {
      for (let x = startX; x <= endX; x++) {
        const sp = worldToScreen(x, y);
        const alt = (x + y) % 2 === 0;
        ctx.fillStyle = alt ? COLORS.grassA : COLORS.grassB;
        ctx.fillRect(sp.x, sp.y, s + 0.6, s + 0.6);
      }
    }

    // 2. Very subtle grid underneath organic puddles
    ctx.strokeStyle = "rgba(128, 112, 90, 0.045)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = startX; x <= endX + 1; x++) {
      const px = worldToScreen(x, 0).x;
      ctx.moveTo(px, worldToScreen(0, startY).y);
      ctx.lineTo(px, worldToScreen(0, endY + 1).y);
    }
    for (let y = startY; y <= endY + 1; y++) {
      const py = worldToScreen(0, y).y;
      ctx.moveTo(worldToScreen(startX, 0).x, py);
      ctx.lineTo(worldToScreen(endX + 1, 0).x, py);
    }
    ctx.stroke();

    // 3. Organic connected resource "puddles" (лужи)
    drawPuddleLayer(startX, startY, endX, endY, "fertile", "#dce6c7", "rgba(155, 178, 120, 0.32)", 0.56);
    drawPuddleLayer(startX, startY, endX, endY, "forest", "rgba(116, 148, 96, 0.34)", "rgba(82, 112, 66, 0.18)", 0.52);
    drawPuddleLayer(startX, startY, endX, endY, "stone", "rgba(155, 150, 140, 0.30)", "rgba(112, 108, 100, 0.18)", 0.50);
    drawPuddleLayer(startX, startY, endX, endY, "iron", "rgba(115, 134, 152, 0.30)", "rgba(78, 94, 110, 0.20)", 0.50);

    // 4. Props seated naturally inside each puddle
    for (let y = startY; y <= endY; y++) {
      for (let x = startX; x <= endX; x++) {
        const tile = grid[y][x];
        if (tile === "grass") continue;
        const sp = worldToScreen(x, y);
        const px = sp.x;
        const py = sp.y;
        const h = tileHash(x, y);

        if (tile === "fertile" && s >= 22) {
          ctx.fillStyle = "rgba(104, 140, 72, 0.28)";
          const ox = (h - 0.5) * s * 0.18;
          ctx.beginPath();
          ctx.arc(px + s * 0.32 + ox, py + s * 0.38, s * 0.045, 0, Math.PI * 2);
          ctx.arc(px + s * 0.68 - ox, py + s * 0.64, s * 0.045, 0, Math.PI * 2);
          ctx.fill();
        } else if (tile === "forest") {
          const ox = (h - 0.5) * s * 0.14;
          const oy = (tileHash(y, x) - 0.5) * s * 0.1;
          const swayX = Math.sin(nowSec * 1.15 + x * 0.9 + y * 0.7) * s * 0.022;
          const swayY = Math.cos(nowSec * 0.85 + x * 0.5 + y * 0.6) * s * 0.008;
          ctx.fillStyle = COLORS.shadow;
          ctx.beginPath();
          ctx.ellipse(px + s * 0.5 + ox, py + s * 0.66 + oy, s * 0.31, s * 0.16, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = COLORS.forestDark;
          ctx.beginPath();
          ctx.arc(px + s * 0.37 + ox + swayX * 0.6, py + s * 0.48 + oy + swayY * 0.6, s * 0.22, 0, Math.PI * 2);
          ctx.arc(px + s * 0.64 + ox + swayX * 0.7, py + s * 0.52 + oy + swayY * 0.5, s * 0.19, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = COLORS.forestTop;
          ctx.beginPath();
          ctx.arc(px + s * 0.5 + ox + swayX, py + s * 0.38 + oy + swayY, s * 0.23, 0, Math.PI * 2);
          ctx.fill();
        } else if (tile === "stone") {
          const ox = (h - 0.5) * s * 0.12;
          ctx.fillStyle = COLORS.shadow;
          ctx.beginPath();
          ctx.ellipse(px + s * 0.5 + ox, py + s * 0.68, s * 0.32, s * 0.14, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = COLORS.stoneDark;
          ctx.beginPath();
          ctx.ellipse(px + s * 0.46 + ox, py + s * 0.54, s * 0.28, s * 0.2, -0.15, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = COLORS.stoneTop;
          ctx.beginPath();
          ctx.ellipse(px + s * 0.43 + ox, py + s * 0.44, s * 0.2, s * 0.14, -0.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = COLORS.stoneBase;
          ctx.beginPath();
          ctx.ellipse(px + s * 0.68 + ox * 0.5, py + s * 0.6, s * 0.13, s * 0.1, 0.3, 0, Math.PI * 2);
          ctx.fill();
        } else if (tile === "iron") {
          const ox = (h - 0.5) * s * 0.1;
          ctx.fillStyle = COLORS.shadow;
          ctx.beginPath();
          ctx.ellipse(px + s * 0.5 + ox, py + s * 0.68, s * 0.32, s * 0.14, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = COLORS.ironBase;
          ctx.beginPath();
          ctx.moveTo(px + s * 0.2 + ox, py + s * 0.7);
          ctx.lineTo(px + s * 0.37 + ox, py + s * 0.24);
          ctx.lineTo(px + s * 0.68 + ox, py + s * 0.28);
          ctx.lineTo(px + s * 0.82 + ox, py + s * 0.68);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = COLORS.ironTop;
          ctx.beginPath();
          ctx.moveTo(px + s * 0.37 + ox, py + s * 0.24);
          ctx.lineTo(px + s * 0.58 + ox, py + s * 0.38);
          ctx.lineTo(px + s * 0.32 + ox, py + s * 0.56);
          ctx.closePath();
          ctx.fill();
          const pulse = 0.6 + Math.sin(nowSec * 2 + x + y) * 0.4;
          ctx.fillStyle = `rgba(210, 224, 240, ${0.5 * pulse})`;
          ctx.beginPath();
          ctx.arc(px + s * 0.52 + ox, py + s * 0.48, s * 0.08, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  function drawBuilding(b) {
    const sp = worldToScreen(b.tx, b.ty);
    const px = sp.x;
    const py = sp.y;
    const s = tileSize;
    const cx = px + s / 2;
    const cy = py + s / 2;
    const tc = teamColors(b.o);
    const sel = b.id === selectedBuildingId || selectedBuildingIds.has(b.id);

    if (sel) {
      ctx.strokeStyle = tc.main;
      ctx.lineWidth = 2.2;
      roundRect(ctx, px + 1.5, py + 1.5, s - 3, s - 3, 8);
      ctx.stroke();
      if (b.t === "tower" || b.t === "castle") {
        const meta = buildingsMeta[b.t];
        const r = (Array.isArray(meta.range) ? meta.range[b.lv - 1] : meta.range) * s;
        ctx.save();
        ctx.strokeStyle = tc.soft;
        ctx.setLineDash([6, 5]);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (b.t === "warehouse") {
        const meta = buildingsMeta.warehouse;
        const r = (meta?.aura_radius || 4.0) * s;
        ctx.save();
        ctx.fillStyle = "rgba(176, 142, 104, 0.10)";
        ctx.strokeStyle = "rgba(155, 118, 72, 0.55)";
        ctx.setLineDash([5, 5]);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else if ((b.t === "barracks" || b.t === "workshop") && b.rp) {
        const rp = worldToScreen(b.rp[0], b.rp[1]);
        ctx.save();
        ctx.strokeStyle = tc.main;
        ctx.globalAlpha = 0.72;
        ctx.setLineDash([5, 4]);
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(rp.x, rp.y);
        ctx.stroke();
        ctx.setLineDash([]);
        // Rally flag pin with subtle pulse ring & pennant wave
        const tNow = performance.now() / 1000;
        const pulse = (tNow * 1.1) % 1;
        const wave = Math.sin(tNow * 5.2 + b.id) * 1.4;
        ctx.strokeStyle = tc.main;
        ctx.globalAlpha = (1 - pulse) * 0.58;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(rp.x, rp.y, 4 + pulse * 10, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 0.92;
        ctx.strokeStyle = "#4a3f33";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(rp.x, rp.y + 4);
        ctx.lineTo(rp.x, rp.y - 11);
        ctx.stroke();
        ctx.fillStyle = tc.main;
        ctx.beginPath();
        ctx.moveTo(rp.x, rp.y - 11);
        ctx.lineTo(rp.x + 10, rp.y - 7 + wave);
        ctx.lineTo(rp.x, rp.y - 3);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    const ink = b.f ? "#fff8ee" : "#4a3f33";
    const wall = b.f ? "#ffffff" : "#f4ecde";
    const wallShade = b.f ? "#fff8ee" : "#dfd3be";
    const stone = b.f ? "#ffffff" : "#c7c0b4";
    const stoneDark = b.f ? "#f5efe3" : "#9c9589";
    const roof = b.f ? "#fff4e6" : tc.main;
    const roofLight = b.f ? "#fffaf3" : tc.light;
    const roofDark = b.f ? "#f5e6d8" : tc.dark;
    const wood = b.f ? "#fff" : "#a97e54";
    const woodDark = b.f ? "#f0e4d2" : "#775637";
    const lw = Math.max(0.8, Math.min(1.5, s * 0.03));

    ctx.save();
    if (!b.ok) ctx.globalAlpha = 0.48 + b.bp * 0.52;
    else if (b.dep) ctx.globalAlpha = 0.78;

    // Soft cast ground shadow (to bottom-right)
    ctx.fillStyle = "rgba(58, 46, 32, 0.20)";
    ctx.beginPath();
    ctx.ellipse(cx + s * 0.05, py + s * 0.78, s * 0.39, s * 0.16, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.strokeStyle = ink;
    ctx.lineWidth = lw;

    const gold = b.f ? "#fff5d6" : "#d9a441";
    const goldLight = b.f ? "#fffaf0" : "#f5d78a";

    if (b.t === "castle") {
      // Courtyard base wall
      ctx.fillStyle = stone;
      roundRect(ctx, px + s * 0.11, py + s * 0.26, s * 0.78, s * 0.56, s * 0.07);
      ctx.fill();
      ctx.stroke();
      // Shaded lower front face
      ctx.fillStyle = stoneDark;
      ctx.fillRect(px + s * 0.12, py + s * 0.64, s * 0.76, s * 0.17);
      // Central keep
      ctx.fillStyle = wall;
      roundRect(ctx, px + s * 0.27, py + s * 0.14, s * 0.46, s * 0.52, s * 0.05);
      ctx.fill();
      ctx.stroke();
      // Keep roof
      ctx.fillStyle = roof;
      ctx.beginPath();
      ctx.moveTo(cx, py + s * 0.05);
      ctx.lineTo(px + s * 0.77, py + s * 0.25);
      ctx.lineTo(px + s * 0.23, py + s * 0.25);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Level 2+: two tall side bastions
      if (b.lv >= 2) {
        for (const bx of [px + s * 0.16, px + s * 0.70]) {
          ctx.fillStyle = wall;
          ctx.fillRect(bx, py + s * 0.18, s * 0.14, s * 0.44);
          ctx.strokeRect(bx, py + s * 0.18, s * 0.14, s * 0.44);
          ctx.fillStyle = b.lv === 3 ? gold : roof;
          ctx.beginPath();
          ctx.moveTo(bx + s * 0.07, py + s * 0.08);
          ctx.lineTo(bx + s * 0.16, py + s * 0.20);
          ctx.lineTo(bx - s * 0.02, py + s * 0.20);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      }
      // 4 corner round turrets
      const turrets = [
        [px + s * 0.14, py + s * 0.32],
        [px + s * 0.86, py + s * 0.32],
        [px + s * 0.14, py + s * 0.68],
        [px + s * 0.86, py + s * 0.68],
      ];
      for (const [tx, ty] of turrets) {
        ctx.fillStyle = stone;
        ctx.beginPath(); ctx.arc(tx, ty, s * 0.11, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = b.lv === 3 ? gold : roof;
        ctx.beginPath(); ctx.arc(tx, ty - s * 0.02, s * 0.07, 0, Math.PI * 2); ctx.fill();
      }
      // Arched oak gatehouse
      ctx.fillStyle = woodDark;
      ctx.beginPath();
      ctx.arc(cx, py + s * 0.68, s * 0.09, Math.PI, 0);
      ctx.lineTo(cx + s * 0.09, py + s * 0.81);
      ctx.lineTo(cx - s * 0.09, py + s * 0.81);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Level 3: golden central medallion dome
      if (b.lv === 3) {
        ctx.fillStyle = gold;
        ctx.beginPath(); ctx.arc(cx, py + s * 0.28, s * 0.085, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
      // Team flag on keep apex (gentle wind flutter)
      const cWave = Math.sin(performance.now() / 220 + b.id) * s * 0.024;
      ctx.beginPath(); ctx.moveTo(cx, py + s * 0.06); ctx.lineTo(cx, py - s * 0.07); ctx.stroke();
      ctx.fillStyle = roof;
      ctx.beginPath();
      ctx.moveTo(cx, py - s * 0.07);
      ctx.lineTo(cx + s * 0.16, py - s * 0.02 + cWave);
      ctx.lineTo(cx, py + s * 0.02);
      ctx.closePath();
      ctx.fill();
    } else if (b.t === "house") {
      if (b.lv >= 2) {
        // Level 2+: taller 2-story house
        ctx.fillStyle = wall;
        roundRect(ctx, px + s * 0.15, py + s * 0.30, s * 0.70, s * 0.50, s * 0.04);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = wallShade;
        ctx.fillRect(px + s * 0.58, py + s * 0.31, s * 0.26, s * 0.48);
        if (b.lv === 3) {
          // Level 3: manor side wing with gold cornice
          ctx.fillStyle = wall;
          ctx.fillRect(px + s * 0.06, py + s * 0.50, s * 0.16, s * 0.30);
          ctx.strokeRect(px + s * 0.06, py + s * 0.50, s * 0.16, s * 0.30);
          ctx.fillStyle = gold;
          ctx.fillRect(px + s * 0.05, py + s * 0.47, s * 0.18, s * 0.06);
          ctx.strokeRect(px + s * 0.05, py + s * 0.47, s * 0.18, s * 0.06);
        }
        ctx.fillStyle = stoneDark;
        ctx.fillRect(px + s * 0.66, py + s * 0.10, s * 0.10, s * 0.20);
        ctx.strokeRect(px + s * 0.66, py + s * 0.10, s * 0.10, s * 0.20);
        ctx.fillStyle = roof;
        ctx.beginPath();
        ctx.moveTo(px + s * 0.08, py + s * 0.34);
        ctx.lineTo(cx, py + s * 0.09);
        ctx.lineTo(px + s * 0.92, py + s * 0.34);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#f2d68a";
        for (const wy of [0.39, 0.55]) {
          ctx.fillRect(px + s * 0.26, py + s * wy, s * 0.12, s * 0.10); ctx.strokeRect(px + s * 0.26, py + s * wy, s * 0.12, s * 0.10);
          ctx.fillRect(px + s * 0.56, py + s * wy, s * 0.12, s * 0.10); ctx.strokeRect(px + s * 0.56, py + s * wy, s * 0.12, s * 0.10);
        }
        ctx.fillStyle = woodDark;
        roundRect(ctx, px + s * 0.42, py + s * 0.62, s * 0.13, s * 0.18, s * 0.02);
        ctx.fill();
      } else {
        // Level 1: cozy cottage
        ctx.fillStyle = wall;
        roundRect(ctx, px + s * 0.18, py + s * 0.42, s * 0.64, s * 0.38, s * 0.04);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = wallShade;
        ctx.fillRect(px + s * 0.60, py + s * 0.43, s * 0.21, s * 0.36);
        ctx.fillStyle = stoneDark;
        ctx.fillRect(px + s * 0.64, py + s * 0.17, s * 0.1, s * 0.2);
        ctx.strokeRect(px + s * 0.64, py + s * 0.17, s * 0.1, s * 0.2);
        ctx.fillStyle = roof;
        ctx.beginPath();
        ctx.moveTo(px + s * 0.10, py + s * 0.46);
        ctx.lineTo(cx, py + s * 0.14);
        ctx.lineTo(px + s * 0.90, py + s * 0.46);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = roofLight;
        ctx.beginPath();
        ctx.moveTo(px + s * 0.14, py + s * 0.44);
        ctx.lineTo(cx, py + s * 0.17);
        ctx.lineTo(cx, py + s * 0.44);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = woodDark;
        roundRect(ctx, px + s * 0.30, py + s * 0.59, s * 0.14, s * 0.21, s * 0.03);
        ctx.fill();
        ctx.fillStyle = "#f2d68a";
        ctx.fillRect(px + s * 0.52, py + s * 0.54, s * 0.14, s * 0.13);
        ctx.strokeRect(px + s * 0.52, py + s * 0.54, s * 0.14, s * 0.13);
      }
    } else if (b.t === "farm") {
      // Plowed golden field patch
      ctx.fillStyle = b.f ? "#fff5df" : "#d8ad5a";
      roundRect(ctx, px + s * 0.08, py + s * 0.22, s * 0.84, s * 0.6, s * 0.08);
      ctx.fill();
      ctx.strokeStyle = "#9e742b";
      ctx.lineWidth = Math.max(0.9, lw * 0.85);
      for (let i = 0; i < 4; i++) {
        const fy = py + s * (0.34 + i * 0.12);
        ctx.beginPath();
        ctx.moveTo(px + s * 0.16, fy);
        ctx.lineTo(px + s * 0.84, fy);
        ctx.stroke();
      }
      ctx.strokeStyle = ink;
      ctx.lineWidth = lw;
      // Small timber barn in top-left corner
      ctx.fillStyle = wall;
      ctx.fillRect(px + s * 0.14, py + s * 0.26, s * 0.34, s * 0.24);
      ctx.strokeRect(px + s * 0.14, py + s * 0.26, s * 0.34, s * 0.24);
      ctx.fillStyle = roof;
      ctx.beginPath();
      ctx.moveTo(px + s * 0.10, py + s * 0.28);
      ctx.lineTo(px + s * 0.31, py + s * 0.11);
      ctx.lineTo(px + s * 0.52, py + s * 0.28);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Level 2+: grain silo
      if (b.lv >= 2) {
        ctx.fillStyle = stone;
        ctx.fillRect(px + s * 0.56, py + s * 0.20, s * 0.16, s * 0.26);
        ctx.strokeRect(px + s * 0.56, py + s * 0.20, s * 0.16, s * 0.26);
        ctx.fillStyle = b.lv === 3 ? gold : roof;
        ctx.beginPath(); ctx.arc(px + s * 0.64, py + s * 0.20, s * 0.09, Math.PI, 0); ctx.fill(); ctx.stroke();
      }
      // Level 3: windmill blades
      if (b.lv === 3) {
        ctx.strokeStyle = woodDark;
        ctx.lineWidth = Math.max(1.6, lw * 1.5);
        ctx.beginPath();
        ctx.moveTo(px + s * 0.54, py + s * 0.12);
        ctx.lineTo(px + s * 0.88, py + s * 0.44);
        ctx.moveTo(px + s * 0.88, py + s * 0.12);
        ctx.lineTo(px + s * 0.54, py + s * 0.44);
        ctx.stroke();
        ctx.strokeStyle = ink;
        ctx.lineWidth = lw;
      }
      // Hay bale in bottom-right
      ctx.fillStyle = "#e8c46a";
      ctx.beginPath(); ctx.arc(px + s * 0.74, py + s * 0.68, s * 0.085, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(px + s * 0.60, py + s * 0.72, s * 0.07, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else if (b.t === "lumber") {
      // Timber shed base
      ctx.fillStyle = wood;
      roundRect(ctx, px + s * 0.16, py + s * 0.38, s * 0.54, s * 0.38, s * 0.04);
      ctx.fill();
      ctx.stroke();
      // Level 2+: stone mill extension; Level 3: tall chimney
      if (b.lv >= 2) {
        ctx.fillStyle = stone;
        ctx.fillRect(px + s * 0.60, py + s * 0.32, s * 0.24, s * 0.44);
        ctx.strokeRect(px + s * 0.60, py + s * 0.32, s * 0.24, s * 0.44);
        if (b.lv === 3) {
          ctx.fillStyle = stoneDark;
          ctx.fillRect(px + s * 0.70, py + s * 0.12, s * 0.10, s * 0.22);
          ctx.strokeRect(px + s * 0.70, py + s * 0.12, s * 0.10, s * 0.22);
        }
      }
      // Slanted plank roof
      ctx.fillStyle = b.lv === 3 ? "#5a7c48" : "#6c8c57";
      ctx.beginPath();
      ctx.moveTo(px + s * 0.10, py + s * 0.42);
      ctx.lineTo(px + s * 0.43, py + s * 0.16);
      ctx.lineTo(px + s * 0.76, py + s * 0.42);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Saw blade disc on side
      ctx.fillStyle = b.lv === 3 ? goldLight : "#c8ced4";
      ctx.beginPath(); ctx.arc(px + s * 0.68, py + s * 0.55, s * 0.11, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = woodDark;
      ctx.beginPath(); ctx.arc(px + s * 0.68, py + s * 0.55, s * 0.03, 0, Math.PI * 2); ctx.fill();
      // Stacked cut logs in front
      const logs = [
        [px + s * 0.24, py + s * 0.76],
        [px + s * 0.38, py + s * 0.76],
        [px + s * 0.31, py + s * 0.67],
      ];
      for (const [lx, ly] of logs) {
        ctx.fillStyle = "#c9a072";
        ctx.beginPath(); ctx.arc(lx, ly, s * 0.075, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = woodDark;
        ctx.beginPath(); ctx.arc(lx, ly, s * 0.025, 0, Math.PI * 2); ctx.fill();
      }
    } else if (b.t === "quarry") {
      // Terraced stone pit
      ctx.fillStyle = stoneDark;
      roundRect(ctx, px + s * 0.12, py + s * 0.24, s * 0.76, s * 0.58, s * 0.14);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#7c776e";
      roundRect(ctx, px + s * 0.24, py + s * 0.36, s * 0.52, s * 0.36, s * 0.10);
      ctx.fill();
      // Level 2+: reinforced stone winch tower on left
      if (b.lv >= 2) {
        ctx.fillStyle = stone;
        ctx.fillRect(px + s * 0.14, py + s * 0.26, s * 0.18, s * 0.36);
        ctx.strokeRect(px + s * 0.14, py + s * 0.26, s * 0.18, s * 0.36);
      }
      // Wooden crane A-frame
      ctx.strokeStyle = b.lv === 3 ? gold : woodDark;
      ctx.lineWidth = Math.max(1.2, lw * 1.3);
      ctx.beginPath();
      ctx.moveTo(px + s * 0.24, py + s * 0.44);
      ctx.lineTo(px + s * 0.46, py + s * 0.14);
      ctx.lineTo(px + s * 0.62, py + s * 0.40);
      ctx.stroke();
      ctx.strokeStyle = ink;
      ctx.lineWidth = lw;
      ctx.beginPath(); ctx.moveTo(px + s * 0.46, py + s * 0.14); ctx.lineTo(px + s * 0.46, py + s * 0.48); ctx.stroke();
      // Neat cut blocks
      ctx.fillStyle = "#e2ddd3";
      ctx.fillRect(px + s * 0.56, py + s * 0.62, s * 0.2, s * 0.14);
      ctx.strokeRect(px + s * 0.56, py + s * 0.62, s * 0.2, s * 0.14);
      ctx.fillRect(px + s * 0.62, py + s * 0.50, s * 0.16, s * 0.12);
      ctx.strokeRect(px + s * 0.62, py + s * 0.50, s * 0.16, s * 0.12);
      if (b.lv === 3) {
        ctx.fillStyle = goldLight;
        ctx.fillRect(px + s * 0.65, py + s * 0.38, s * 0.14, s * 0.11);
        ctx.strokeRect(px + s * 0.65, py + s * 0.38, s * 0.14, s * 0.11);
      }
    } else if (b.t === "iron_mine") {
      // Rocky ore hill
      ctx.fillStyle = COLORS.ironBase;
      ctx.beginPath();
      ctx.moveTo(px + s * 0.10, py + s * 0.78);
      ctx.quadraticCurveTo(px + s * 0.22, py + s * 0.16, cx, py + s * 0.14);
      ctx.quadraticCurveTo(px + s * 0.78, py + s * 0.16, px + s * 0.90, py + s * 0.78);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = COLORS.ironTop;
      ctx.beginPath();
      ctx.moveTo(cx, py + s * 0.16);
      ctx.quadraticCurveTo(px + s * 0.26, py + s * 0.22, px + s * 0.18, py + s * 0.62);
      ctx.lineTo(cx, py + s * 0.42);
      ctx.closePath();
      ctx.fill();
      // Dark arched mine entrance
      ctx.fillStyle = "#2d343d";
      ctx.beginPath();
      ctx.arc(cx, py + s * 0.62, s * 0.16, Math.PI, 0);
      ctx.lineTo(cx + s * 0.16, py + s * 0.78);
      ctx.lineTo(cx - s * 0.16, py + s * 0.78);
      ctx.closePath();
      ctx.fill();
      // Frame (timber -> stone arch -> gold lantern arch)
      ctx.strokeStyle = b.lv === 1 ? wood : (b.lv === 2 ? stone : gold);
      ctx.lineWidth = Math.max(1.4, lw * 1.45);
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.16, py + s * 0.78);
      ctx.lineTo(cx - s * 0.16, py + s * 0.50);
      ctx.lineTo(cx + s * 0.16, py + s * 0.50);
      ctx.lineTo(cx + s * 0.16, py + s * 0.78);
      ctx.stroke();
      if (b.lv >= 2) {
        // Mine cart rail track
        ctx.strokeStyle = "#4d5560";
        ctx.lineWidth = Math.max(1.0, lw);
        ctx.beginPath();
        ctx.moveTo(cx - s * 0.08, py + s * 0.78); ctx.lineTo(cx - s * 0.08, py + s * 0.86);
        ctx.moveTo(cx + s * 0.08, py + s * 0.78); ctx.lineTo(cx + s * 0.08, py + s * 0.86);
        ctx.stroke();
      }
      // Ore glint(s)
      ctx.fillStyle = b.lv === 3 ? goldLight : "#c8d8e8";
      ctx.beginPath(); ctx.arc(px + s * 0.72, py + s * 0.42, s * 0.055, 0, Math.PI * 2); ctx.fill();
      if (b.lv === 3) {
        ctx.beginPath(); ctx.arc(px + s * 0.28, py + s * 0.36, s * 0.05, 0, Math.PI * 2); ctx.fill();
      }
    } else if (b.t === "warehouse") {
      // Level 2+: side annex wing
      if (b.lv >= 2) {
        ctx.fillStyle = wallShade;
        ctx.fillRect(px + s * 0.06, py + s * 0.44, s * 0.16, s * 0.34);
        ctx.strokeRect(px + s * 0.06, py + s * 0.44, s * 0.16, s * 0.34);
      }
      ctx.fillStyle = stone;
      ctx.fillRect(px + s * 0.12, py + s * 0.68, s * 0.76, s * 0.12);
      ctx.fillStyle = wall;
      roundRect(ctx, px + s * 0.14, py + s * 0.36, s * 0.72, s * 0.36, s * 0.04);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#9d7651";
      ctx.beginPath();
      ctx.moveTo(px + s * 0.08, py + s * 0.40);
      ctx.lineTo(px + s * 0.24, py + s * 0.18);
      ctx.lineTo(px + s * 0.76, py + s * 0.18);
      ctx.lineTo(px + s * 0.92, py + s * 0.40);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = b.lv === 3 ? gold : "#ba926a";
      ctx.fillRect(px + s * 0.24, py + s * 0.19, s * 0.52, s * 0.07);
      ctx.fillStyle = woodDark;
      roundRect(ctx, cx - s * 0.17, py + s * 0.50, s * 0.34, s * 0.28, s * 0.03);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx, py + s * 0.50); ctx.lineTo(cx, py + s * 0.78); ctx.stroke();
      ctx.fillStyle = "#d4ad73";
      ctx.fillRect(px + s * 0.70, py + s * 0.64, s * 0.12, s * 0.12);
      ctx.strokeRect(px + s * 0.70, py + s * 0.64, s * 0.12, s * 0.12);
    } else if (b.t === "market") {
      ctx.fillStyle = "#dccbb0";
      roundRect(ctx, px + s * 0.10, py + s * 0.38, s * 0.80, s * 0.44, s * 0.06);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = wood;
      ctx.fillRect(px + s * 0.18, py + s * 0.56, s * 0.64, s * 0.16);
      ctx.strokeRect(px + s * 0.18, py + s * 0.56, s * 0.64, s * 0.16);
      ctx.fillStyle = "#e0b34f"; ctx.beginPath(); ctx.arc(px + s * 0.32, py + s * 0.55, s * 0.06, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#7a9e60"; ctx.beginPath(); ctx.arc(px + s * 0.50, py + s * 0.55, s * 0.06, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#c96a4b"; ctx.beginPath(); ctx.arc(px + s * 0.68, py + s * 0.55, s * 0.06, 0, Math.PI * 2); ctx.fill();
      const stripes = 5;
      const aw = s * 0.80 / stripes;
      for (let i = 0; i < stripes; i++) {
        ctx.fillStyle = i % 2 === 0 ? (b.lv === 3 ? gold : "#d99b38") : "#fdf6e8";
        ctx.fillRect(px + s * 0.10 + i * aw, py + s * 0.22, aw + 0.3, s * 0.20);
      }
      ctx.strokeRect(px + s * 0.10, py + s * 0.22, s * 0.80, s * 0.20);
      if (b.lv >= 2) {
        // Upper merchant canopy peak
        ctx.fillStyle = b.lv === 3 ? roof : "#b87c24";
        ctx.beginPath();
        ctx.moveTo(px + s * 0.24, py + s * 0.22);
        ctx.lineTo(cx, py + s * 0.09);
        ctx.lineTo(px + s * 0.76, py + s * 0.22);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    } else if (b.t === "armory") {
      if (b.lv >= 2) {
        ctx.fillStyle = stoneDark;
        ctx.fillRect(px + s * 0.68, py + s * 0.14, s * 0.11, s * 0.26);
        ctx.strokeRect(px + s * 0.68, py + s * 0.14, s * 0.11, s * 0.26);
      }
      ctx.fillStyle = wall;
      roundRect(ctx, px + s * 0.16, py + s * 0.38, s * 0.68, s * 0.42, s * 0.05);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = roof;
      ctx.beginPath();
      ctx.moveTo(px + s * 0.11, py + s * 0.42);
      ctx.lineTo(cx, py + s * 0.14);
      ctx.lineTo(px + s * 0.89, py + s * 0.42);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = b.lv === 3 ? gold : "#4b5563";
      ctx.lineWidth = Math.max(1.2, lw * 1.25);
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.14, py + s * 0.70); ctx.lineTo(cx + s * 0.14, py + s * 0.48);
      ctx.moveTo(cx + s * 0.14, py + s * 0.70); ctx.lineTo(cx - s * 0.14, py + s * 0.48);
      ctx.stroke();
      ctx.strokeStyle = ink;
      ctx.lineWidth = lw;
    } else if (b.t === "blacksmith") {
      ctx.fillStyle = stone;
      ctx.beginPath(); ctx.arc(cx, py + s * 0.50, s * (b.lv >= 2 ? 0.37 : 0.34), 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      if (b.lv === 3) {
        ctx.strokeStyle = gold;
        ctx.lineWidth = 2.0;
        ctx.beginPath(); ctx.arc(cx, py + s * 0.50, s * 0.37, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = ink;
        ctx.lineWidth = lw;
      }
      ctx.fillStyle = "#5c5750";
      ctx.beginPath(); ctx.arc(px + s * 0.36, py + s * 0.36, s * 0.16, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = b.lv === 3 ? "#f59e0b" : "#e67e3c";
      ctx.beginPath(); ctx.arc(px + s * 0.36, py + s * 0.36, s * 0.085, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#f9d678";
      ctx.beginPath(); ctx.arc(px + s * 0.36, py + s * 0.36, s * 0.04, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#4a5562";
      roundRect(ctx, px + s * 0.52, py + s * 0.54, s * 0.24, s * 0.14, s * 0.04);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = woodDark;
      ctx.fillRect(px + s * 0.56, py + s * 0.67, s * 0.16, s * 0.10);
    } else if (b.t === "barracks") {
      ctx.fillStyle = stone;
      roundRect(ctx, px + s * 0.12, py + s * 0.30, s * 0.76, s * 0.50, s * 0.06);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = stoneDark;
      ctx.fillRect(px + s * 0.13, py + s * 0.64, s * 0.74, s * 0.15);
      ctx.fillStyle = roof;
      roundRect(ctx, px + s * 0.10, py + s * 0.22, s * 0.80, s * 0.18, s * 0.04);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = roofDark;
      for (let i = 0; i < 4; i++) {
        ctx.fillRect(px + s * (0.16 + i * 0.18), py + s * 0.16, s * 0.10, s * 0.08);
      }
      // Level 2+: side corner turrets
      if (b.lv >= 2) {
        for (const bx of [px + s * 0.06, px + s * 0.80]) {
          ctx.fillStyle = stone;
          ctx.fillRect(bx, py + s * 0.20, s * 0.14, s * 0.58);
          ctx.strokeRect(bx, py + s * 0.20, s * 0.14, s * 0.58);
          ctx.fillStyle = b.lv === 3 ? gold : roof;
          ctx.fillRect(bx - 1, py + s * 0.16, s * 0.16, s * 0.08);
          ctx.strokeRect(bx - 1, py + s * 0.16, s * 0.16, s * 0.08);
        }
      }
      ctx.fillStyle = woodDark;
      ctx.beginPath();
      ctx.arc(cx, py + s * 0.63, s * 0.13, Math.PI, 0);
      ctx.lineTo(cx + s * 0.13, py + s * 0.80);
      ctx.lineTo(cx - s * 0.13, py + s * 0.80);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = b.lv === 3 ? gold : roof;
      ctx.fillRect(px + s * 0.20, py + s * 0.45, s * 0.08, s * 0.18);
      ctx.fillRect(px + s * 0.72, py + s * 0.45, s * 0.08, s * 0.18);
    } else if (b.t === "workshop") {
      ctx.fillStyle = stone;
      roundRect(ctx, px + s * 0.12, py + s * 0.36, s * 0.76, s * 0.44, s * 0.05);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = b.lv === 3 ? "#6b543a" : "#7d6448";
      ctx.beginPath();
      ctx.moveTo(px + s * 0.08, py + s * 0.40);
      ctx.lineTo(cx, py + s * 0.14);
      ctx.lineTo(px + s * 0.92, py + s * 0.40);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = b.lv === 3 ? gold : wood;
      ctx.beginPath(); ctx.arc(px + s * 0.34, py + s * 0.59, s * 0.14, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = ink;
      ctx.beginPath(); ctx.arc(px + s * 0.34, py + s * 0.59, s * 0.045, 0, Math.PI * 2); ctx.fill();
      if (b.lv >= 2) {
        ctx.fillStyle = stoneDark;
        ctx.beginPath(); ctx.arc(px + s * 0.52, py + s * 0.66, s * 0.09, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
      ctx.strokeStyle = b.lv === 3 ? gold : woodDark;
      ctx.lineWidth = Math.max(1.4, lw * 1.4);
      ctx.beginPath();
      ctx.moveTo(px + s * 0.54, py + s * 0.68);
      ctx.lineTo(px + s * 0.74, py + s * 0.44);
      ctx.moveTo(px + s * 0.62, py + s * 0.44);
      ctx.lineTo(px + s * 0.74, py + s * 0.44);
      ctx.lineTo(px + s * 0.74, py + s * 0.56);
      ctx.stroke();
      ctx.strokeStyle = ink;
      ctx.lineWidth = lw;
    } else if (b.t === "wall") {
      // Seamless 2-pass 2.5D auto-tiling stone wall with corner/junction bastions
      const isConn = (tx, ty) => gameState?.buildings?.some(
        (nb) => nb.tx === tx && nb.ty === ty && ["wall", "gate", "tower", "castle"].includes(nb.t)
      );
      const nL = isConn(b.tx - 1, b.ty);
      const nR = isConn(b.tx + 1, b.ty);
      const nU = isConn(b.tx, b.ty - 1);
      const nD = isConn(b.tx, b.ty + 1);
      const count = (nL ? 1 : 0) + (nR ? 1 : 0) + (nU ? 1 : 0) + (nD ? 1 : 0);
      const isStraightH = (nL && nR && !nU && !nD) || (count === 0 && !b.rot);
      const isStraightV = (nU && nD && !nL && !nR) || (count === 0 && !!b.rot);
      const isBastion = !isStraightH && !isStraightV;

      const thick = s * 0.42;
      const half = thick / 2;
      const topY = cy - half - s * 0.04;
      const faceH = s * 0.19;
      const pad = Math.max(1.2, lw * 1.15);

      const segs = [];
      if (nL || (count === 0 && !b.rot)) segs.push([px, topY, (nL ? s * 0.5 : s * 0.36) + (count === 0 ? s * 0.28 : 0), thick]);
      if (nR) segs.push([cx, topY, s * 0.5 + 0.5, thick]);
      if (nU || (count === 0 && b.rot)) segs.push([cx - half, nU ? py : cy - half - s * 0.18, thick, (nU ? s * 0.5 : s * 0.36) + (count === 0 ? s * 0.22 : 0)]);
      if (nD) segs.push([cx - half, cy - s * 0.04, thick, s * 0.54 + 0.5]);
      // Always include central core
      segs.push([cx - half, topY, thick, thick]);

      // Pass 1: outer dark stone border ONLY along outer edges (no black seam between connected tiles!)
      ctx.fillStyle = ink;
      const bTop = nU ? 0 : pad;
      const bBot = nD ? 0 : pad;
      const bLeft = nL ? 0 : pad;
      const bRight = nR ? 0 : pad;
      for (const [sx, sy, sw, sh] of segs) {
        ctx.fillRect(sx - bLeft, sy - bTop, sw + bLeft + bRight, sh + faceH + bTop + bBot);
      }
      ctx.fillStyle = stoneDark;
      for (const [sx, sy, sw, sh] of segs) {
        ctx.fillRect(sx, sy + sh * 0.55, sw, sh * 0.45 + faceH);
      }
      // Subtle masonry line on horizontal walls only
      if (s >= 26 && isStraightH) {
        ctx.fillStyle = "rgba(74, 63, 51, 0.22)";
        ctx.fillRect(px + s * 0.04, topY + thick + faceH * 0.4, s * 0.92, 1);
      }

      // Pass 2: seamless light stone top deck (no internal gridlines!)
      ctx.fillStyle = stone;
      for (const [sx, sy, sw, sh] of segs) {
        ctx.fillRect(sx, sy, sw, sh);
      }
      ctx.fillStyle = "#dad3c6";
      for (const [sx, sy, sw, sh] of segs) {
        ctx.fillRect(sx + 1, sy + 1, Math.max(0, sw - 2), Math.max(0, Math.min(sh - 2, s * 0.10)));
      }

      // Corner / junction / end bastion pillar
      if (isBastion) {
        const bp = s * 0.56;
        const bx = cx - bp / 2;
        const by = cy - bp / 2 - s * 0.05;
        ctx.fillStyle = stoneDark;
        roundRect(ctx, bx, by + bp * 0.22, bp, bp * 0.92, 3);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#d1cabd";
        roundRect(ctx, bx, by, bp, bp * 0.82, 3);
        ctx.fill();
        ctx.stroke();
        // Tiny corner merlons
        const ms = Math.max(2, s * 0.10);
        ctx.fillStyle = stone;
        ctx.fillRect(bx + 1.5, by + 1.5, ms, ms);
        ctx.fillRect(bx + bp - ms - 1.5, by + 1.5, ms, ms);
        ctx.fillRect(bx + 1.5, by + bp * 0.82 - ms - 1.5, ms, ms);
        ctx.fillRect(bx + bp - ms - 1.5, by + bp * 0.82 - ms - 1.5, ms, ms);
      } else if (isStraightH && s >= 24) {
        // Clean crenellations along top edge of horizontal span
        ctx.fillStyle = "#d8d1c4";
        for (let i = 0; i < 3; i++) {
          const mx = px + s * (0.14 + i * 0.29);
          ctx.fillRect(mx, topY + 1, s * 0.16, s * 0.08);
          ctx.strokeRect(mx, topY + 1, s * 0.16, s * 0.08);
        }
      } else if (isStraightV && s >= 24) {
        ctx.fillStyle = "#d8d1c4";
        for (let i = 0; i < 3; i++) {
          const my = py + s * (0.12 + i * 0.29);
          ctx.fillRect(cx - half + 1, my, s * 0.08, s * 0.16);
          ctx.strokeRect(cx - half + 1, my, s * 0.08, s * 0.16);
        }
      }
    } else if (b.t === "gate") {
      // Clean architectural gate matched to exact wall thickness, unmistakably open vs closed
      const isConnG = (tx, ty) => gameState?.buildings?.some(
        (nb) => nb.tx === tx && nb.ty === ty && ["wall", "gate", "tower", "castle"].includes(nb.t)
      );
      const vert = b.rot ? true : ((isConnG(b.tx, b.ty - 1) || isConnG(b.tx, b.ty + 1)) && !(isConnG(b.tx - 1, b.ty) || isConnG(b.tx + 1, b.ty)));
      const wt = s * 0.46; // matches wall width
      const half = wt / 2;

      if (vert) {
        // Vertical gate: stone pillars at top & bottom, passage runs left <-> right
        const x0 = cx - half;
        const pH = s * 0.28;
        // Passable threshold / shadow between pillars
        ctx.fillStyle = b.op ? "#e3dccb" : "rgba(58, 46, 32, 0.16)";
        ctx.fillRect(x0 + 1, py + pH * 0.8, wt - 2, s - pH * 1.6);

        if (b.op) {
          // OPEN: clear road arrows + wooden leaves swung aside to left edge
          ctx.fillStyle = woodDark;
          ctx.fillRect(x0 - s * 0.18, py + pH - s * 0.02, s * 0.20, s * 0.09);
          ctx.fillRect(x0 - s * 0.18, py + s - pH - s * 0.07, s * 0.20, s * 0.09);
          ctx.strokeStyle = "rgba(92, 140, 80, 0.72)";
          ctx.lineWidth = 1.6;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.moveTo(px + s * 0.16, cy);
          ctx.lineTo(px + s * 0.84, cy);
          ctx.stroke();
          ctx.setLineDash([]);
        } else {
          // CLOSED: solid vertical double wooden gate + iron lock bars
          ctx.fillStyle = woodDark;
          ctx.strokeStyle = ink;
          ctx.lineWidth = lw;
          ctx.fillRect(cx - s * 0.11, py + pH * 0.85, s * 0.22, s - pH * 1.7);
          ctx.strokeRect(cx - s * 0.11, py + pH * 0.85, s * 0.22, s - pH * 1.7);
          ctx.fillStyle = "#5c4a38";
          ctx.fillRect(cx - s * 0.13, cy - s * 0.06, s * 0.26, s * 0.12);
        }

        // Top & bottom stone gateposts (matching wall thickness)
        ctx.strokeStyle = ink;
        ctx.lineWidth = lw;
        for (const postY of [py, py + s - pH]) {
          ctx.fillStyle = stoneDark;
          ctx.fillRect(x0 - 2, postY + pH * 0.35, wt + 4, pH * 0.65);
          ctx.fillStyle = "#d1cabd";
          ctx.fillRect(x0 - 2, postY, wt + 4, pH * 0.78);
          ctx.strokeRect(x0 - 2, postY, wt + 4, pH);
        }
      } else {
        // Horizontal gate: stone pillars at left & right, passage runs top <-> bottom
        const y0 = cy - half - s * 0.04;
        const pW = s * 0.28;
        ctx.fillStyle = b.op ? "#e3dccb" : "rgba(58, 46, 32, 0.16)";
        ctx.fillRect(px + pW * 0.8, y0 + 1, s - pW * 1.6, wt + s * 0.16);

        if (b.op) {
          // OPEN: wooden leaves swung upward + clear green dashed passage line
          ctx.fillStyle = woodDark;
          ctx.fillRect(px + pW - s * 0.02, y0 - s * 0.16, s * 0.09, s * 0.20);
          ctx.fillRect(px + s - pW - s * 0.07, y0 - s * 0.16, s * 0.09, s * 0.20);
          ctx.strokeStyle = "rgba(92, 140, 80, 0.72)";
          ctx.lineWidth = 1.6;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.moveTo(cx, py + s * 0.14);
          ctx.lineTo(cx, py + s * 0.88);
          ctx.stroke();
          ctx.setLineDash([]);
        } else {
          // CLOSED: solid oak gate doors + heavy crossbar
          ctx.fillStyle = woodDark;
          ctx.strokeStyle = ink;
          ctx.lineWidth = lw;
          ctx.fillRect(px + pW * 0.85, y0 + s * 0.10, s - pW * 1.7, wt * 0.90);
          ctx.strokeRect(px + pW * 0.85, y0 + s * 0.10, s - pW * 1.7, wt * 0.90);
          ctx.beginPath();
          ctx.moveTo(cx, y0 + s * 0.10);
          ctx.lineTo(cx, y0 + s * 0.10 + wt * 0.90);
          ctx.stroke();
          ctx.fillStyle = "#4d3e2e";
          ctx.fillRect(px + pW * 0.9, cy - s * 0.02, s - pW * 1.8, s * 0.10);
        }

        // Left & right stone gateposts
        ctx.strokeStyle = ink;
        ctx.lineWidth = lw;
        for (const postX of [px, px + s - pW]) {
          ctx.fillStyle = stoneDark;
          ctx.fillRect(postX, y0 + wt * 0.55, pW, wt * 0.45 + s * 0.19);
          ctx.fillStyle = "#d1cabd";
          ctx.fillRect(postX, y0, pW, wt);
          ctx.strokeRect(postX, y0, pW, wt + s * 0.19);
        }
      }

      // Small unmistakable status dot (green = open, red/amber = closed)
      ctx.fillStyle = b.op ? "#5c9e49" : "#b84a39";
      ctx.strokeStyle = "#fdfaf5";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(cx, py + s * 0.16, Math.max(3, s * 0.075), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (b.t === "tower") {
      // Tapered cylindrical stone base
      ctx.fillStyle = stoneDark;
      ctx.beginPath();
      ctx.moveTo(px + s * 0.26, py + s * 0.80);
      ctx.lineTo(px + s * 0.32, py + s * 0.32);
      ctx.lineTo(px + s * 0.68, py + s * 0.32);
      ctx.lineTo(px + s * 0.74, py + s * 0.80);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Sunlit left side
      ctx.fillStyle = stone;
      ctx.beginPath();
      ctx.moveTo(px + s * 0.28, py + s * 0.78);
      ctx.lineTo(px + s * 0.33, py + s * 0.34);
      ctx.lineTo(cx, py + s * 0.34);
      ctx.lineTo(cx, py + s * 0.78);
      ctx.closePath();
      ctx.fill();
      // Level 2+: second projecting parapet gallery
      if (b.lv >= 2) {
        ctx.fillStyle = stone;
        roundRect(ctx, px + s * 0.20, py + s * 0.46, s * 0.60, s * 0.10, s * 0.03);
        ctx.fill();
        ctx.stroke();
      }
      // Arrow slit
      ctx.fillStyle = "#2d261f";
      ctx.fillRect(cx - s * 0.025, py + s * 0.58, s * 0.05, s * 0.12);
      // Crown battlements
      ctx.fillStyle = stone;
      roundRect(ctx, px + s * 0.23, py + s * 0.24, s * 0.54, s * 0.14, s * 0.04);
      ctx.fill();
      ctx.stroke();
      // Conical roof (team color -> tall golden spire at lvl 3)
      ctx.fillStyle = b.lv === 3 ? gold : roof;
      ctx.beginPath();
      ctx.moveTo(px + s * 0.20, py + s * 0.26);
      ctx.lineTo(cx, py + s * (b.lv === 3 ? -0.02 : 0.02));
      ctx.lineTo(px + s * 0.80, py + s * 0.26);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Roof highlight
      ctx.fillStyle = b.lv === 3 ? goldLight : roofLight;
      ctx.beginPath();
      ctx.moveTo(px + s * 0.24, py + s * 0.24);
      ctx.lineTo(cx, py + s * (b.lv === 3 ? 0.01 : 0.05));
      ctx.lineTo(cx, py + s * 0.24);
      ctx.closePath();
      ctx.fill();
    }

    // Construction scaffolding lines when still being built
    if (!b.ok) {
      ctx.strokeStyle = "rgba(120, 88, 52, 0.7)";
      ctx.lineWidth = Math.max(0.8, lw * 0.85);
      ctx.strokeRect(px + s * 0.14, py + s * 0.22, s * 0.72, s * 0.58);
      ctx.beginPath();
      ctx.moveTo(px + s * 0.14, py + s * 0.52); ctx.lineTo(px + s * 0.86, py + s * 0.52);
      ctx.moveTo(px + s * 0.34, py + s * 0.22); ctx.lineTo(px + s * 0.34, py + s * 0.80);
      ctx.moveTo(px + s * 0.66, py + s * 0.22); ctx.lineTo(px + s * 0.66, py + s * 0.80);
      ctx.stroke();
    }
    ctx.restore();

    // Level dots (1 / 2 / 3) — skip on single-level walls and gates for clean masonry
    if (b.t !== "wall" && b.t !== "gate") {
      const dotR = Math.max(2, s * 0.052);
      const startDX = cx - ((b.lv - 1) * dotR * 2.7) / 2;
      for (let i = 0; i < b.lv; i++) {
        ctx.fillStyle = "#2f2a24";
        ctx.beginPath();
        ctx.arc(startDX + i * dotR * 2.7, py + s - 4, dotR, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#f9e39e";
        ctx.beginPath();
        ctx.arc(startDX + i * dotR * 2.7, py + s - 4, dotR * 0.62, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Build / HP bar
    if (!b.ok) {
      const bw = s * 0.72;
      ctx.fillStyle = COLORS.hpBg;
      roundRect(ctx, cx - bw / 2, py + 1.5, bw, 4, 2); ctx.fill();
      ctx.fillStyle = "#d99b38";
      roundRect(ctx, cx - bw / 2, py + 1.5, bw * b.bp, 4, 2); ctx.fill();
    } else if (b.hp < b.mhp || sel) {
      const bw = s * 0.72;
      ctx.fillStyle = COLORS.hpBg;
      roundRect(ctx, cx - bw / 2, py + 1.5, bw, 4, 2); ctx.fill();
      ctx.fillStyle = b.o === playerId ? "#5c8c50" : "#c85242";
      roundRect(ctx, cx - bw / 2, py + 1.5, bw * Math.max(0, b.hp / b.mhp), 4, 2); ctx.fill();
    }

    // Barracks / Workshop train arc
    if ((b.t === "barracks" || b.t === "workshop") && b.q && b.q.length > 0) {
      ctx.strokeStyle = tc.main;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, s * 0.44, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * b.tp);
      ctx.stroke();
    }
  }

  function drawSquad(s, alpha) {
    const prev = prevSquads.get(s.id);
    const ix = prev ? prev.x + (s.x - prev.x) * alpha : s.x;
    const iy = prev ? prev.y + (s.y - prev.y) * alpha : s.y;
    dispSquads.set(s.id, { x: ix, y: iy, a: s.a });

    const p = worldToScreen(ix, iy);
    if (p.x < -80 || p.x > viewW + 80 || p.y < -80 || p.y > viewH + 80) return;

    const tc = teamColors(s.o);
    const sel = selectedSquadIds.has(s.id);
    // Stylized miniature soldier sizing
    const r = s.t === "golem" ? tileSize * 0.25 : (s.t === "catapult" ? tileSize * 0.21 : (s.t === "watcher" ? tileSize * 0.16 : tileSize * 0.11));

    if (sel) {
      ctx.strokeStyle = tc.main;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r + 2.8, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = COLORS.shadow;
    ctx.beginPath();
    ctx.ellipse(p.x + 0.6, p.y + r * 0.72, r * 0.92, r * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();

    // Subtle high-contrast base disk for instant friend/foe readability in dense fights
    ctx.save();
    ctx.fillStyle = s.o === playerId ? "rgba(255, 250, 240, 0.55)" : "rgba(32, 42, 46, 0.36)";
    ctx.strokeStyle = tc.dark;
    ctx.lineWidth = s.o === playerId ? 0.9 : 1.05;
    ctx.beginPath();
    ctx.arc(p.x, p.y + r * 0.14, r * 1.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = s.f ? "#fff8ee" : tc.main;
    ctx.strokeStyle = tc.dark;
    ctx.lineWidth = 0.9;

    if (s.t === "infantry") {
      // Stylized miniature infantryman: helmet + team shield + short spear
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(s.a);
      // Spear / blade pointing forward
      ctx.strokeStyle = "#4a3f33";
      ctx.lineWidth = Math.max(1.0, r * 0.24);
      ctx.beginPath();
      ctx.moveTo(-r * 0.2, r * 0.52);
      ctx.lineTo(r * 1.25, r * 0.45);
      ctx.stroke();
      // Shoulders / tunic
      ctx.fillStyle = s.f ? "#fff8ee" : tc.main;
      ctx.strokeStyle = "#4a3f33";
      ctx.lineWidth = Math.max(0.8, r * 0.18);
      ctx.beginPath();
      ctx.ellipse(-r * 0.08, 0, r * 0.68, r * 0.78, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Round shield on front-left
      ctx.fillStyle = s.f ? "#fff" : tc.dark;
      ctx.beginPath();
      ctx.arc(r * 0.46, -r * 0.46, r * 0.46, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Steel helmet / head
      ctx.fillStyle = s.f ? "#fff" : "#d5dbe0";
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.46, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (s.t === "catapult") {
      // Miniature wooden siege catapult
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(s.a);
      // Chassis
      ctx.fillStyle = s.f ? "#fff8ee" : "#a97e54";
      ctx.strokeStyle = "#4a3f33";
      ctx.lineWidth = Math.max(0.8, r * 0.16);
      roundRect(ctx, -r * 1.15, -r * 0.85, r * 2.3, r * 1.7, 2);
      ctx.fill();
      ctx.stroke();
      // 4 wheels
      ctx.fillStyle = "#4a3f33";
      ctx.fillRect(-r * 0.9, -r * 1.15, r * 0.55, r * 0.35);
      ctx.fillRect(r * 0.35, -r * 1.15, r * 0.55, r * 0.35);
      ctx.fillRect(-r * 0.9, r * 0.80, r * 0.55, r * 0.35);
      ctx.fillRect(r * 0.35, r * 0.80, r * 0.55, r * 0.35);
      // Throwing arm + team banner accent
      ctx.strokeStyle = tc.main;
      ctx.lineWidth = Math.max(1.5, r * 0.34);
      ctx.beginPath();
      ctx.moveTo(-r * 0.9, 0);
      ctx.lineTo(r * 0.85, 0);
      ctx.stroke();
      // Stone in spoon
      ctx.fillStyle = "#8e8981";
      ctx.strokeStyle = "#4a3f33";
      ctx.lineWidth = Math.max(0.7, r * 0.12);
      ctx.beginPath();
      ctx.arc(-r * 0.72, 0, r * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (s.t === "healer") {
      // Stylized healer: light cream cloak + green cross
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.fillStyle = s.f ? "#fff" : "#f7f3ea";
      ctx.strokeStyle = "#4a6e3e";
      ctx.lineWidth = Math.max(0.9, r * 0.18);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.85, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#5c9448";
      ctx.fillRect(-r * 0.45, -r * 0.16, r * 0.9, r * 0.32);
      ctx.fillRect(-r * 0.16, -r * 0.45, r * 0.32, r * 0.9);
      ctx.restore();
    } else if (s.t === "golem") {
      // Ancient Stone Golem guardian (mini-boss)
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(s.a);
      // Heavy granite shoulders & torso
      ctx.fillStyle = s.f ? "#fff8ee" : "#5e574e";
      ctx.strokeStyle = "#2b2620";
      ctx.lineWidth = Math.max(1.2, r * 0.14);
      roundRect(ctx, -r * 0.72, -r * 0.95, r * 1.44, r * 1.9, r * 0.32);
      ctx.fill();
      ctx.stroke();
      // Stone fists
      ctx.fillStyle = s.f ? "#fff" : "#7b7266";
      ctx.beginPath(); ctx.arc(r * 0.65, -r * 0.72, r * 0.38, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(r * 0.65, r * 0.72, r * 0.38, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      // Head & glowing amber rune core/eyes
      ctx.fillStyle = s.f ? "#fff" : "#4a433b";
      roundRect(ctx, -r * 0.38, -r * 0.42, r * 0.76, r * 0.84, r * 0.18);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#f2b84b";
      ctx.beginPath(); ctx.arc(r * 0.20, -r * 0.17, r * 0.13, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(r * 0.20, r * 0.17, r * 0.13, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    } else if (s.t === "watcher") {
      // Minor Stone Guardian (fast angular beast)
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(s.a);
      ctx.fillStyle = s.f ? "#fff8ee" : "#6c6358";
      ctx.strokeStyle = "#2d2721";
      ctx.lineWidth = Math.max(1.0, r * 0.16);
      ctx.beginPath();
      ctx.moveTo(r * 1.05, 0);
      ctx.lineTo(-r * 0.45, -r * 0.82);
      ctx.lineTo(-r * 0.85, 0);
      ctx.lineTo(-r * 0.45, r * 0.82);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#e8a840";
      ctx.beginPath(); ctx.arc(r * 0.32, -r * 0.22, r * 0.16, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(r * 0.32, r * 0.22, r * 0.16, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    } else if (s.t === "engineer") {
      // Stylized engineer: leather apron + amber wrench accent
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.fillStyle = s.f ? "#fff" : "#b88a56";
      ctx.strokeStyle = "#4a3f33";
      ctx.lineWidth = Math.max(0.9, r * 0.18);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.85, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = "#f9e39e";
      ctx.lineWidth = Math.max(1.1, r * 0.28);
      ctx.beginPath();
      ctx.moveTo(-r * 0.38, r * 0.38);
      ctx.lineTo(r * 0.38, -r * 0.38);
      ctx.stroke();
      ctx.fillStyle = "#4a3f33";
      ctx.beginPath();
      ctx.arc(r * 0.32, -r * 0.32, r * 0.22, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else {
      // Stylized miniature archer: hooded cloak + curved wooden bow
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(s.a);
      // Wooden bow arc pointing forward
      ctx.strokeStyle = "#6e4d2e";
      ctx.lineWidth = Math.max(1.1, r * 0.24);
      ctx.beginPath();
      ctx.arc(r * 0.45, 0, r * 0.62, -Math.PI * 0.45, Math.PI * 0.45);
      ctx.stroke();
      // Cloak / shoulders
      ctx.fillStyle = s.f ? "#fff8ee" : tc.main;
      ctx.strokeStyle = "#4a3f33";
      ctx.lineWidth = Math.max(0.8, r * 0.18);
      ctx.beginPath();
      ctx.ellipse(-r * 0.12, 0, r * 0.62, r * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Hood (pointed slightly backward)
      ctx.fillStyle = s.f ? "#fff" : tc.dark;
      ctx.beginPath();
      ctx.moveTo(r * 0.38, 0);
      ctx.quadraticCurveTo(0, -r * 0.56, -r * 0.66, 0);
      ctx.quadraticCurveTo(0, r * 0.56, r * 0.38, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Per-unit group digit removed in favor of a single clean group marker pin at centroid

    // Show count badge only if somehow > 1
    if (tileSize >= 28 && s.n > 1) {
      ctx.fillStyle = "#fffaf3";
      ctx.font = `700 ${Math.max(9, Math.round(r * 0.95))}px Inter, Segoe UI, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(s.n), p.x, p.y + 0.5);
    }

    if (s.hp < s.mhp) {
      const bw = Math.max(10, r * 3.0);
      ctx.fillStyle = COLORS.hpBg;
      roundRect(ctx, p.x - bw / 2, p.y - r - 4.5, bw, 2.2, 1); ctx.fill();
      ctx.fillStyle = s.o === playerId ? "#5c8c50" : "#c85242";
      roundRect(ctx, p.x - bw / 2, p.y - r - 4.5, bw * Math.max(0, s.hp / s.mhp), 2.2, 1); ctx.fill();
    }
  }

  function drawGroupMarkers() {
    if (!gameState) return;
    const keys = Object.keys(controlGroups).sort();
    for (const k of keys) {
      const ids = controlGroups[k];
      if (!ids || !ids.length) continue;
      const members = gameState.squads.filter((s) => ids.includes(s.id));
      if (!members.length) continue;
      let cx = 0;
      let cy = 0;
      for (const m of members) {
        const d = dispSquads.get(m.id);
        cx += d ? d.x : m.x;
        cy += d ? d.y : m.y;
      }
      cx /= members.length;
      cy /= members.length;
      const col = GROUP_COLORS[k] || COLORS.p1.main;
      const isHovered = hoveredGroupKey === k;
      const isSelected = ids.every((id) => selectedSquadIds.has(id));
      const pc = worldToScreen(cx, cy);

      // Soft area outline only when hovered or selected
      if (isHovered || isSelected) {
        let maxR = 0.55;
        for (const m of members) {
          const d = dispSquads.get(m.id);
          const mx = d ? d.x : m.x;
          const my = d ? d.y : m.y;
          maxR = Math.max(maxR, Math.hypot(mx - cx, my - cy) + 0.35);
        }
        ctx.save();
        ctx.strokeStyle = col;
        ctx.fillStyle = col;
        ctx.globalAlpha = isHovered ? 0.12 : 0.06;
        ctx.beginPath();
        ctx.arc(pc.x, pc.y, maxR * tileSize, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = isHovered ? 0.72 : 0.45;
        ctx.setLineDash([5, 4]);
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
      }

      // Single compact pin badge above centroid (smaller)
      const pinY = pc.y - Math.max(9, tileSize * 0.30);
      const pinR = isHovered || isSelected ? 7.2 : 6;
      ctx.save();
      ctx.globalAlpha = isHovered || isSelected ? 0.96 : 0.82;
      ctx.fillStyle = col;
      ctx.strokeStyle = "#fdfaf5";
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(pc.x, pinY, pinR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#fffaf3";
      ctx.font = `700 ${isHovered || isSelected ? 8 : 7}px Inter, Segoe UI, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(k, pc.x, pinY + 0.5);
      ctx.restore();
    }
  }

  function drawMinimap() {
    if (!grid.length || minimapWrap.classList.contains("hidden")) return;
    const mw = miniCanvas.width;
    const mh = miniCanvas.height;
    const tw = mw / mapW;
    const th = mh / mapH;

    miniCtx.fillStyle = COLORS.grassA;
    miniCtx.fillRect(0, 0, mw, mh);

    for (let y = 0; y < mapH; y++) {
      for (let x = 0; x < mapW; x++) {
        const idx = y * mapW + x;
        if (explored && !explored[idx]) {
          miniCtx.fillStyle = "#d8cfc0";
          miniCtx.fillRect(x * tw, y * th, tw + 0.5, th + 0.5);
          continue;
        }
        const t = grid[y][x];
        if (t !== "grass") {
          miniCtx.fillStyle =
            t === "fertile" ? "#cddab8" :
            t === "forest" ? COLORS.forestBase :
            t === "stone" ? COLORS.stoneBase : COLORS.ironBase;
          miniCtx.fillRect(x * tw, y * th, tw + 0.5, th + 0.5);
        }
        if (visibleNow && !visibleNow[idx]) {
          miniCtx.fillStyle = "rgba(216, 207, 192, 0.45)";
          miniCtx.fillRect(x * tw, y * th, tw + 0.5, th + 0.5);
        }
      }
    }

    if (gameState) {
      if (gameState.outpost) {
        const op = gameState.outpost;
        const opc = op.o === 0 ? "#8a7e6e" : teamColors(op.o).main;
        miniCtx.save();
        miniCtx.translate(op.x * tw, op.y * th);
        miniCtx.rotate(Math.PI / 4);
        miniCtx.fillStyle = opc;
        miniCtx.strokeStyle = "#fffaf0";
        miniCtx.lineWidth = 1.1;
        miniCtx.fillRect(-3.6, -3.6, 7.2, 7.2);
        miniCtx.strokeRect(-3.6, -3.6, 7.2, 7.2);
        miniCtx.restore();
      }
      for (const b of gameState.buildings) {
        miniCtx.fillStyle = teamColors(b.o).main;
        const sz = b.t === "castle" ? 5 : 3.2;
        miniCtx.fillRect(b.tx * tw - sz * 0.25, b.ty * th - sz * 0.25, sz, sz);
      }
      for (const s of gameState.squads) {
        const isMe = s.o === playerId;
        miniCtx.fillStyle = teamColors(s.o).main;
        miniCtx.strokeStyle = isMe ? "#fffaf0" : "#1f2629";
        miniCtx.lineWidth = 0.9;
        miniCtx.beginPath();
        miniCtx.arc(s.x * tw, s.y * th, s.t === "catapult" ? 2.6 : 2.0, 0, Math.PI * 2);
        miniCtx.fill();
        miniCtx.stroke();
      }
      // Crisp colored markers for player's control groups on minimap
      for (const k of Object.keys(controlGroups)) {
        const ids = controlGroups[k];
        const members = gameState.squads.filter((s) => ids.includes(s.id));
        if (!members.length) continue;
        const cx = members.reduce((a, m) => a + m.x, 0) / members.length;
        const cy = members.reduce((a, m) => a + m.y, 0) / members.length;
        miniCtx.fillStyle = GROUP_COLORS[k] || COLORS.p1.main;
        miniCtx.strokeStyle = "#fdfaf5";
        miniCtx.lineWidth = 1;
        miniCtx.beginPath();
        miniCtx.arc(cx * tw, cy * th, hoveredGroupKey === k ? 4.2 : 3.2, 0, Math.PI * 2);
        miniCtx.fill();
        miniCtx.stroke();
      }
    }

    // Pulsing red attack pings on minimap
    minimapPings = minimapPings.filter((pg) => {
      if (pg.life >= pg.maxLife) return false;
      const wave = (pg.life * 2.2) % 1;
      miniCtx.save();
      miniCtx.strokeStyle = "#c94332";
      miniCtx.globalAlpha = (1 - wave) * (1 - pg.life / pg.maxLife * 0.4);
      miniCtx.lineWidth = 1.8;
      miniCtx.beginPath();
      miniCtx.arc(pg.x * tw, pg.y * th, 3 + wave * 12, 0, Math.PI * 2);
      miniCtx.stroke();
      miniCtx.restore();
      return true;
    });

    // Viewport frame
    const tl = screenToWorld(0, 0);
    const br = screenToWorld(viewW, viewH);
    miniCtx.strokeStyle = "#2f2a24";
    miniCtx.lineWidth = 1.4;
    miniCtx.strokeRect(tl.x * tw, tl.y * th, (br.x - tl.x) * tw, (br.y - tl.y) * th);
  }

  let lastFrame = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - lastFrame) / 1000);
    lastFrame = now;
    const nowSec = now / 1000;

    updateCamera(dt);

    ctx.fillStyle = paperPattern || COLORS.bg;
    ctx.fillRect(0, 0, viewW, viewH);

    if (grid.length > 0) {
      const tl = screenToWorld(0, 0);
      const br = screenToWorld(viewW, viewH);
      const sx = Math.max(0, Math.floor(tl.x) - 1);
      const sy = Math.max(0, Math.floor(tl.y) - 1);
      const ex = Math.min(mapW - 1, Math.ceil(br.x) + 1);
      const ey = Math.min(mapH - 1, Math.ceil(br.y) + 1);

      drawTerrain(sx, sy, ex, ey, nowSec);

      // Build preview
      if (buildMode && gameState) {
        ctx.save();
        ctx.strokeStyle = "rgba(201,106,75,0.2)";
        ctx.setLineDash([5, 5]);
        ctx.lineWidth = 1.3;
        for (const b of gameState.buildings) {
          if (b.o !== playerId || b.t === "wall" || b.t === "gate") continue;
          const p = worldToScreen(b.tx + 0.5, b.ty + 0.5);
          ctx.beginPath();
          ctx.arc(p.x, p.y, buildRadius * tileSize, 0, Math.PI * 2);
          ctx.stroke();
        }
        if (gameState.outpost && gameState.outpost.o === playerId) {
          const opp = worldToScreen(gameState.outpost.x, gameState.outpost.y);
          ctx.strokeStyle = "rgba(196, 152, 74, 0.35)";
          ctx.beginPath();
          ctx.arc(opp.x, opp.y, 4.5 * tileSize, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
        if (wallDragStart && buildMode === "wall") {
          const line = getWallDragLine();
          for (const cell of line) {
            const ok = canBuildLocal("wall", cell.tx, cell.ty);
            const cp = worldToScreen(cell.tx, cell.ty);
            ctx.fillStyle = ok ? "rgba(107,142,94,0.34)" : "rgba(190,75,60,0.30)";
            ctx.strokeStyle = ok ? "#557948" : "#b54534";
            ctx.lineWidth = 2;
            roundRect(ctx, cp.x + 2, cp.y + 2, tileSize - 4, tileSize - 4, 6);
            ctx.fill();
            ctx.stroke();
          }
        } else if (hoverTile && hoverTile.tx >= 0 && hoverTile.ty >= 0 && hoverTile.tx < mapW && hoverTile.ty < mapH) {
          const ok = canBuildLocal(buildMode, hoverTile.tx, hoverTile.ty);
          const tileKind = grid[hoverTile.ty][hoverTile.tx];
          const isFertileFarm = buildMode === "farm" && tileKind === "fertile";
          const hp = worldToScreen(hoverTile.tx, hoverTile.ty);
          ctx.fillStyle = ok ? (isFertileFarm ? "rgba(118,166,76,0.40)" : "rgba(107,142,94,0.32)") : "rgba(190,75,60,0.28)";
          ctx.strokeStyle = ok ? (isFertileFarm ? "#4f7d32" : "#557948") : "#b54534";
          ctx.lineWidth = 2;
          roundRect(ctx, hp.x + 2, hp.y + 2, tileSize - 4, tileSize - 4, 7);
          ctx.fill();
          ctx.stroke();
          if (buildMode === "warehouse" && ok && buildingsMeta.warehouse) {
            const rad = (buildingsMeta.warehouse.aura_radius || 4.0) * tileSize;
            ctx.save();
            ctx.fillStyle = "rgba(176, 142, 104, 0.12)";
            ctx.strokeStyle = "rgba(155, 118, 72, 0.65)";
            ctx.setLineDash([5, 5]);
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.arc(hp.x + tileSize / 2, hp.y + tileSize / 2, rad, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.restore();
          } else if (buildMode === "tower" && ok && buildingsMeta.tower) {
            const tRng = Array.isArray(buildingsMeta.tower.range) ? buildingsMeta.tower.range[0] : (buildingsMeta.tower.range || 5.0);
            ctx.save();
            ctx.fillStyle = "rgba(196, 98, 68, 0.08)";
            ctx.strokeStyle = "rgba(196, 98, 68, 0.58)";
            ctx.setLineDash([6, 4]);
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.arc(hp.x + tileSize / 2, hp.y + tileSize / 2, tRng * tileSize, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.restore();
          }
          if ((buildMode === "wall" || buildMode === "gate") && ok) {
            ctx.fillStyle = "#3a322a";
            if (buildRot) {
              ctx.fillRect(hp.x + tileSize * 0.40, hp.y + tileSize * 0.16, tileSize * 0.20, tileSize * 0.68);
            } else {
              ctx.fillRect(hp.x + tileSize * 0.16, hp.y + tileSize * 0.40, tileSize * 0.68, tileSize * 0.20);
            }
            ctx.fillStyle = "#fdfaf5";
            ctx.font = `700 ${Math.max(8, Math.round(tileSize * 0.20))}px Inter, Segoe UI, sans-serif`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText("R", hp.x + tileSize / 2, hp.y + tileSize / 2);
          }
          if (buildMode === "farm" && ok && buildingsMeta.farm) {
            const rate = buildingsMeta.farm.prod_rate[0] * (isFertileFarm ? 1.5 : 1);
            ctx.fillStyle = isFertileFarm ? "#2f5719" : "#4a4028";
            ctx.font = `700 ${Math.max(9, Math.round(tileSize * 0.24))}px Inter, Segoe UI, sans-serif`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(`+${rate.toFixed(1)}/с`, hp.x + tileSize / 2, hp.y + tileSize / 2);
          }
        }
      }

      ripples = ripples.filter((r) => {
        r.life += dt;
        const p = r.life / r.maxLife;
        if (p >= 1) return false;
        const sp = worldToScreen(r.x, r.y);
        ctx.save();
        ctx.strokeStyle = r.color;
        ctx.globalAlpha = 1 - p;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 4 + p * tileSize * 0.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        return true;
      });

      if (gameState) {
        // Central Guarded Outpost (Platsdarm)
        if (gameState.outpost) {
          const op = gameState.outpost;
          const opp = worldToScreen(op.x, op.y);
          const opCol = op.o === 0 ? teamColors(0) : teamColors(op.o);
          const capR = 2.4 * tileSize;
          ctx.save();
          // Ground capture circle
          ctx.fillStyle = op.o === 0 ? "rgba(106, 96, 84, 0.09)" : opCol.soft;
          ctx.strokeStyle = op.ct ? "#d97a2b" : (op.g ? "rgba(106, 96, 84, 0.5)" : opCol.main);
          ctx.setLineDash(op.g ? [4, 4] : [7, 5]);
          ctx.lineWidth = op.ct ? 2.2 : 1.5;
          ctx.beginPath();
          ctx.arc(opp.x, opp.y, capR, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.setLineDash([]);
          // Capture progress arc
          if (op.cp > 0 && op.co) {
            ctx.strokeStyle = teamColors(op.co).main;
            ctx.lineWidth = 4.0;
            ctx.beginPath();
            ctx.arc(opp.x, opp.y, capR - 2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * op.cp);
            ctx.stroke();
          }
          // Stone pedestal monolith
          const s = tileSize;
          ctx.fillStyle = "rgba(58, 46, 32, 0.22)";
          ctx.beginPath();
          ctx.ellipse(opp.x, opp.y + s * 0.26, s * 0.44, s * 0.18, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#b8afa2";
          ctx.strokeStyle = "#4a3f33";
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(opp.x, opp.y + s * 0.04, s * 0.34, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = op.o === 0 ? "#8a7e6e" : opCol.main;
          ctx.beginPath();
          ctx.arc(opp.x, opp.y + s * 0.04, s * 0.18, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          // Tall waving banner flag
          const ow = Math.sin(nowSec * 4.4) * s * 0.032;
          ctx.strokeStyle = "#3f362c";
          ctx.lineWidth = 2.0;
          ctx.beginPath();
          ctx.moveTo(opp.x, opp.y + s * 0.02);
          ctx.lineTo(opp.x, opp.y - s * 0.62);
          ctx.stroke();
          ctx.fillStyle = op.o === 0 ? "#9c9182" : opCol.main;
          ctx.beginPath();
          ctx.moveTo(opp.x, opp.y - s * 0.62);
          ctx.lineTo(opp.x + s * 0.38, opp.y - s * 0.50 + ow);
          ctx.lineTo(opp.x, opp.y - s * 0.38);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          // Guard lock hint
          if (op.g) {
            ctx.fillStyle = "#3d362e";
            ctx.font = `700 ${Math.max(9, Math.round(s * 0.22))}px Inter, Segoe UI, sans-serif`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText("⚔", opp.x, opp.y + s * 0.05);
          }
          ctx.restore();
        }

        // Range / aura rings for selected buildings and small unit selections
        const drawRangeRing = (wx, wy, radTiles, fillCol, strokeCol) => {
          const sp = worldToScreen(wx, wy);
          ctx.save();
          ctx.fillStyle = fillCol;
          ctx.strokeStyle = strokeCol;
          ctx.setLineDash([6, 4]);
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, radTiles * tileSize, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        };
        if (selectedBuildingIds.size > 0 || selectedBuildingId) {
          for (const b of gameState.buildings) {
            if (b.o !== playerId) continue;
            if (!selectedBuildingIds.has(b.id) && b.id !== selectedBuildingId) continue;
            const spec = buildingsMeta[b.t];
            if (!spec) continue;
            if (b.t === "warehouse") {
              drawRangeRing(b.tx + 0.5, b.ty + 0.5, spec.aura_radius || 4.0, "rgba(196, 152, 74, 0.08)", "rgba(176, 128, 48, 0.6)");
            } else if (b.t === "tower" || b.t === "castle") {
              const r = Array.isArray(spec.range) ? (spec.range[b.lv - 1] || spec.range[0]) : (spec.range || 0);
              if (r > 0) drawRangeRing(b.tx + 0.5, b.ty + 0.5, r, "rgba(196, 98, 68, 0.06)", "rgba(196, 98, 68, 0.5)");
            }
          }
        }
        if (selectedSquadIds.size > 0 && selectedSquadIds.size <= 5) {
          for (const s of gameState.squads) {
            if (s.o !== playerId || !selectedSquadIds.has(s.id)) continue;
            const us = unitsMeta[s.t];
            if (!us || !us.range) continue;
            if (s.t === "catapult") {
              drawRangeRing(s.x, s.y, us.range, "rgba(196, 98, 68, 0.05)", "rgba(196, 98, 68, 0.5)");
            } else if (s.t === "archer") {
              drawRangeRing(s.x, s.y, us.range, "rgba(196, 98, 68, 0.04)", "rgba(180, 96, 68, 0.38)");
            } else if (s.t === "healer") {
              drawRangeRing(s.x, s.y, us.range, "rgba(92, 158, 73, 0.07)", "rgba(92, 158, 73, 0.52)");
            } else if (s.t === "engineer") {
              drawRangeRing(s.x, s.y, us.range, "rgba(74, 126, 168, 0.07)", "rgba(74, 126, 168, 0.52)");
            }
          }
        }

        // Draw low buildings first (farm, wall, gate), normal next, tall structures (tower, castle) ALWAYS on top
        const layerOf = (t) => (t === "farm" || t === "wall" || t === "gate") ? 0 : ((t === "tower" || t === "castle") ? 2 : 1);
        const visB = gameState.buildings
          .filter((b) => b.tx >= sx - 1 && b.tx <= ex + 1 && b.ty >= sy - 1 && b.ty <= ey + 1)
          .sort((a, b) => layerOf(a.t) - layerOf(b.t) || a.ty - b.ty);
        for (const b of visB) {
          drawBuilding(b);
          // Subtle smoke & embers on heavily damaged buildings
          if (b.ok && b.mhp > 0) {
            // Ambient chimney smoke for Blacksmith, Armory & Houses
            if ((b.t === "blacksmith" || b.t === "armory" || b.t === "house") && Math.random() < (b.t === "house" ? 0.022 : 0.035)) {
              const ox = b.t === "blacksmith" ? 0.68 : (b.t === "armory" ? 0.62 : (b.lv >= 2 ? 0.71 : 0.69));
              const oy = b.t === "house" ? (b.lv >= 2 ? 0.10 : 0.17) : 0.16;
              particles.push({
                x: b.tx + ox + (Math.random() - 0.5) * 0.025,
                y: b.ty + oy,
                vx: 0.12 + Math.random() * 0.08,
                vy: -0.38 - Math.random() * 0.20,
                life: 0,
                maxLife: 1.0 + Math.random() * 0.45,
                size: (b.t === "house" ? 1.9 : 2.3) + Math.random() * 1.7,
                color: b.t === "house" ? "rgba(210, 204, 194, 0.44)" : "rgba(182, 174, 162, 0.44)",
              });
            }
            const hpPct = b.hp / b.mhp;
            if (hpPct < 0.45 && Math.random() < (hpPct < 0.20 ? 0.14 : 0.06)) {
              const isEmber = hpPct < 0.20 && Math.random() < 0.28;
              particles.push({
                x: b.tx + 0.32 + Math.random() * 0.36,
                y: b.ty + 0.22 + Math.random() * 0.22,
                vx: (Math.random() - 0.5) * 0.22,
                vy: -0.55 - Math.random() * 0.45,
                life: 0,
                maxLife: isEmber ? 0.45 + Math.random() * 0.25 : 0.85 + Math.random() * 0.45,
                size: isEmber ? 2.1 : 3.2 + Math.random() * 2.8,
                color: isEmber ? "#e07a38" : (hpPct < 0.20 ? "rgba(68, 60, 52, 0.72)" : "rgba(115, 108, 98, 0.55)"),
              });
            }
          }
        }
        const alpha = Math.min(1, (now - lastSnapshotTime) / 98);
        for (const s of gameState.squads) drawSquad(s, alpha);
        drawGroupMarkers();
      }

      drawFogOfWar(sx, sy, ex, ey);

      projectiles = projectiles.filter((pr) => {
        pr.t += dt;
        const f = Math.min(1, pr.t / pr.dur);
        const p1 = worldToScreen(pr.x1, pr.y1);
        const p2 = worldToScreen(pr.x2, pr.y2);
        if (pr.kind === "heal" || pr.kind === "repair") {
          ctx.save();
          ctx.strokeStyle = pr.kind === "heal" ? "#5c9e49" : "#d99b38";
          ctx.globalAlpha = (1 - f) * 0.85;
          ctx.lineWidth = 2.2;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.stroke();
          ctx.restore();
          return pr.t < pr.dur;
        }
        const x = p1.x + (p2.x - p1.x) * f;
        const arcH = pr.kind === "boulder" ? 30 : (pr.kind === "arrow" ? 12 : 6);
        const y = p1.y + (p2.y - p1.y) * f - Math.sin(f * Math.PI) * arcH;
        ctx.fillStyle = pr.kind === "boulder" ? "#77726a" : (pr.kind === "bolt" ? teamColors(pr.owner).main : "#5a4d3f");
        ctx.beginPath();
        ctx.arc(x, y, pr.kind === "boulder" ? 5.2 : (pr.kind === "bolt" ? 4 : 2.6), 0, Math.PI * 2);
        ctx.fill();
        if (pr.kind === "boulder") {
          ctx.strokeStyle = "#3f3b35";
          ctx.lineWidth = 1;
          ctx.stroke();
        }
        if (pr.t >= pr.dur && pr.kind === "boulder") {
          spawnBurst(pr.x2, pr.y2, 7, "#b7a58d", 1.15);
          ripples.push({ x: pr.x2, y: pr.y2, life: 0, maxLife: 0.36, color: "rgba(164, 142, 114, 0.75)" });
        }
        return pr.t < pr.dur;
      });

      particles = particles.filter((pt) => {
        pt.life += dt;
        if (pt.life >= pt.maxLife) return false;
        pt.x += pt.vx * dt; pt.y += pt.vy * dt;
        pt.vx *= 0.92; pt.vy *= 0.92;
        const sp = worldToScreen(pt.x, pt.y);
        ctx.save();
        ctx.globalAlpha = 1 - pt.life / pt.maxLife;
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        return true;
      });

      if (isDragging && dragStart && dragCurrent) {
        const x = Math.min(dragStart.x, dragCurrent.x);
        const y = Math.min(dragStart.y, dragCurrent.y);
        const w = Math.abs(dragCurrent.x - dragStart.x);
        const h = Math.abs(dragCurrent.y - dragStart.y);
        ctx.fillStyle = "rgba(201,106,75,0.12)";
        ctx.strokeStyle = teamColors(playerId).main;
        ctx.lineWidth = 1.5;
        roundRect(ctx, x, y, w, h, 4);
        ctx.fill();
        ctx.stroke();
      }

      for (const pg of minimapPings) pg.life += dt;
      drawMinimap();
      updateHoverTooltip();
    } else if (hoverTooltip) {
      hoverTooltip.classList.add("hidden");
    }

    requestAnimationFrame(frame);
  }

  function updateHoverTooltip() {
    if (!hoverTooltip) return;
    if (
      !gameState ||
      !mouseInside ||
      isDragging ||
      isPanning ||
      isMiniDrag ||
      !hoverTile ||
      hoverTile.tx < 0 ||
      hoverTile.ty < 0 ||
      hoverTile.tx >= mapW ||
      hoverTile.ty >= mapH ||
      (lobbyOverlay && !lobbyOverlay.classList.contains("hidden"))
    ) {
      hoverTooltip.classList.add("hidden");
      return;
    }

    const tx = hoverTile.tx;
    const ty = hoverTile.ty;
    if (explored && !explored[ty * mapW + tx]) {
      hoverTooltip.classList.add("hidden");
      return;
    }
    const b = gameState.buildings.find((x) => x.tx === tx && x.ty === ty);
    const tile = grid[ty][tx];
    let html = "";

    if (b) {
      const spec = buildingsMeta[b.t];
      if (spec) {
        const ownerTag = b.o === playerId ? "своё" : "враг";
        html = `<div class="tt-title">${spec.name} · ур.${b.lv} <span class="tt-sub">(${ownerTag})</span></div>`;
        html += `<div class="tt-sub">HP: ${b.hp}/${b.mhp}${!b.ok ? ` · стройка ${Math.round(b.bp * 100)}%` : ""}</div>`;
        if (b.ok && b.t === "armory") {
          const ab = Math.round((spec.atk_bonus?.[b.lv - 1] || 0.1) * 100);
          const iu = (spec.iron_upkeep?.[b.lv - 1] || 0.35).toFixed(2);
          html += `<div class="tt-accent">+${ab}% к атаке армии · −${iu} ж/с</div>`;
        } else if (b.ok && b.t === "blacksmith") {
          const db = Math.round((spec.def_bonus?.[b.lv - 1] || 0.08) * 100);
          const iu = (spec.iron_upkeep?.[b.lv - 1] || 0.35).toFixed(2);
          html += `<div class="tt-accent">+${db}% к защите армии · −${iu} ж/с</div>`;
        } else if (b.ok && spec.prod_res) {
          html += `<div class="tt-accent">${prodLabelFor(spec, b.lv, tile, b)}</div>`;
        } else if (b.ok && b.t === "warehouse") {
          html += `<div class="tt-accent">+${spec.storage[b.lv - 1]} к складу · +${Math.round((spec.aura_bonus?.[b.lv - 1] || 0.15) * 100)}% без расхода жилы (${spec.aura_radius || 4} кл.)</div>`;
        } else if (b.ok && b.t === "workshop") {
          html += `<div class="tt-accent">Открывает Башни · сборка Катапульт (2 места)</div>`;
        } else if (b.ok && b.t === "gate") {
          html += `<div class="tt-accent">${b.op ? "Открыты (проходят все)" : "Закрыты (проход закрыт)"}</div>`;
        } else if (b.ok && b.t === "wall") {
          html += `<div class="tt-sub">Крепостная стена</div>`;
        } else if (b.ok && b.t === "market") {
          const spPct = Math.round((spec.spread?.[b.lv - 1] ?? marketSpread) * 100);
          const gRate = (spec.gold_rate?.[b.lv - 1] ?? 0.5).toFixed(1);
          html += `<div class="tt-accent">+${gRate} золота/с · спред ${spPct}%</div>`;
        } else if (b.ok && (b.t === "house" || b.t === "castle")) {
          html += `<div class="tt-accent">+${spec.pop[b.lv - 1]} населения</div>`;
        } else if (b.ok && (b.t === "tower" || b.t === "castle")) {
          html += `<div class="tt-accent">Урон: ${spec.dps[b.lv - 1]}/с</div>`;
        }
      }
    } else if (tile && tile !== "grass") {
      if (tile === "fertile") {
        const farmBase = buildingsMeta.farm ? buildingsMeta.farm.prod_rate[0] : 1.8;
        html = `<div class="tt-title">Плодородная земля</div><div class="tt-accent">Ферма: +${(farmBase * 1.5).toFixed(1)} еды/с (+50%)</div>`;
      } else if (tile === "forest") {
        const r = buildingsMeta.lumber ? buildingsMeta.lumber.prod_rate[0].toFixed(1) : "2.4";
        html = `<div class="tt-title">Лес</div><div class="tt-accent">Лесопилка: +${r} дерева/с</div>`;
      } else if (tile === "stone") {
        const r = buildingsMeta.quarry ? buildingsMeta.quarry.prod_rate[0].toFixed(1) : "1.8";
        html = `<div class="tt-title">Каменные выходы</div><div class="tt-accent">Каменоломня: +${r} камня/с</div>`;
      } else if (tile === "iron") {
        const r = buildingsMeta.iron_mine ? buildingsMeta.iron_mine.prod_rate[0].toFixed(1) : "1.1";
        html = `<div class="tt-title">Железная руда</div><div class="tt-accent">Рудник: +${r} железа/с</div>`;
      }
    }

    if (!html) {
      hoverTooltip.classList.add("hidden");
      return;
    }

    hoverTooltip.innerHTML = html;
    hoverTooltip.classList.remove("hidden");
    const pad = 16;
    const x = Math.min(viewW - 220, mouseScreen.x + pad);
    const y = Math.max(12, mouseScreen.y - 48);
    hoverTooltip.style.left = `${x}px`;
    hoverTooltip.style.top = `${y}px`;
  }
  requestAnimationFrame(frame);
})();
