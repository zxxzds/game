/* phaser/src/game.js - Xeno Tactic Phaser 4 port.
   Reuses Data global from ../src/js/data.js and the same asset files.
   All rendering goes through Phaser Graphics / Image / Text objects. */
(function (global) {
  'use strict';

  const { STAGE, FIELD, GRID, MAP_OFFSET, TOWERS, MISSIONS, ALIEN_SHEET, PATHS, ROUTES, SELL_RATIO, buildWave, ECONOMY, MOVE_PXPS, rateLabel } = global.Data;

  // ── palette (same as ui.js) ──────────────────────────────────────────────
  const C = {
    frame:      '#5b6672',
    frameDark:  '#2b323b',
    frameLite:  '#8d9aa8',
    panel:      '#171b21',
    panelIn:    '#0e1116',
    panelLine:  '#3d4855',
    cyan:       '#4fe3ff',
    cyanDim:    '#2a8fa8',
    text:       '#c8d8e8',
    textDim:    '#7d8fa2',
    gold:       '#ffd23f',
    health:     '#7dff6a',
    healthDark: '#2f7a2a',
    damage:     '#ff5a4a',
    range:      '#ff4d3d',
    sel:        '#ffd23f',
    disabled:   '#4a5560'
  };

  // ── layout rectangles (pixel-measured against the original 334.png chrome) ──
  const L = {
    hudHealthLabel: { x: 14,  y: 13,  w: 48,  h: 12 },
    hudHealthBar:   { x: 68,  y: 12,  w: 122, h: 14 },
    hudGold:        { x: 205, y: 13,  w: 100, h: 14 },
    hudScore:       { x: 337, y: 13,  w: 78,  h: 14 },
    quit:           { x: 618, y: 4,   w: 50,  h: 16 },
    palette:        { x: 487, y: 44,  w: 168, h: 126 },
    stats:          { x: 487, y: 182, w: 168, h: 138 },
    upgrade:        { x: 487, y: 322, w: 168, h: 138 },
    time:           { x: 22,  y: 438, w: 118, h: 18 },
    level:          { x: 400, y: 440, w: 58,  h: 18 },
    start:          { x: 18,  y: 470, w: 50,  h: 24 },
    nextWave:       { x: 90,  y: 470, w: 130, h: 24 },
    banner:         { x: 226, y: 464, w: 240, h: 40 },
    mute:           { x: 610, y: 468, w: 50,  h: 24 },
  };

  const TILE = { w: 54, h: 52, gx: 3, gy: 3 };
  function tileRect(i) {
    const col = i % 3, row = Math.floor(i / 3);
    return {
      x: 488 + col * 57,
      y: 58 + row * 55,
      w: TILE.w, h: TILE.h
    };
  }

  const SAVE_KEY = 'xenotactic';
  // 2x2 tower footprint offsets (anchor = top-left cell), per p-code
  // aso#57425:2067-2156 (size x size validity scan).
  const FOOT = [[0, 0], [1, 0], [0, 1], [1, 1]];
  function loadSave() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return { unlocked: 1, best: {} };
      const s = JSON.parse(raw);
      return { unlocked: s.unlocked || 1, best: s.best || {} };
    } catch { return { unlocked: 1, best: {} }; }
  }
  function writeSave(s) {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(s)); } catch {}
  }

  // ── Phaser font helper ───────────────────────────────────────────────────
  function mkText(scene, str, x, y, opts = {}) {
    const {
      size = 10, color = C.text, align = 'left', baseline = 'top',
      weight = '', spacing = 0, shadow = null
    } = opts;
    const style = {
      fontFamily: '"Visitor TT1 BRK", "Consolas", "DejaVu Sans Mono", monospace',
      fontSize: size + 'px',
      color: color,
      fontStyle: weight || 'normal',
      align: align,
    };
    const t = scene.add.text(x, y, str, style);
    t.setDepth(8);
    if (align === 'center') t.setOrigin(0.5, baseline === 'middle' ? 0.5 : 0);
    else if (align === 'right') t.setOrigin(1, baseline === 'middle' ? 0.5 : 0);
    else t.setOrigin(0, baseline === 'middle' ? 0.5 : 0);
    if (spacing) t.setLetterSpacing(spacing);
    if (shadow) t.setShadow(1, 1, shadow, 0);
    return t;
  }

  // ── Panel drawing helper (Phaser Graphics) ───────────────────────────────
  function hexToNum(hex) {
    return Phaser.Display.Color.HexStringToColor(hex).color;
  }

  function drawPanel(gfx, x, y, w, h, opts = {}) {
    const { fill = C.panel, line = C.panelLine, inset = true } = opts;
    const fillColor = typeof fill === 'string' && fill.startsWith('rgba')
      ? Phaser.Display.Color.HexStringToColor('rgba(0,0,0,0)').color
      : hexToNum(fill);
    gfx.fillStyle(fillColor, 1);
    gfx.fillRect(x, y, w, h);
    if (inset) {
      gfx.lineStyle(1, 0x000000, 0.55);
      gfx.beginPath();
      gfx.moveTo(x + 0.5, y + h - 0.5);
      gfx.lineTo(x + 0.5, y + 0.5);
      gfx.lineTo(x + w - 0.5, y + 0.5);
      gfx.strokePath();
      gfx.lineStyle(1, 0xffffff, 0.10);
      gfx.beginPath();
      gfx.moveTo(x + w - 0.5, y + 0.5);
      gfx.lineTo(x + w - 0.5, y + h - 0.5);
      gfx.lineTo(x + 0.5, y + h - 0.5);
      gfx.strokePath();
    }
    if (line) {
      gfx.lineStyle(1, hexToNum(line), 1);
      gfx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    }
  }

  function drawButton(gfx, b, hovered, pressed) {
    const { x, y, w, h } = b;
    const dy = pressed ? 1 : 0;
    const baseColor = b.disabled ? 0x2a3038 : (hovered ? 0x3c4855 : 0x333c47);
    const topColor = b.disabled ? 0x20262d : (hovered ? 0x2a333d : 0x242b34);
    gfx.fillStyle(baseColor, 1);
    gfx.fillRect(x, y + dy, w, h);
    gfx.fillStyle(topColor, 1);
    gfx.fillRect(x, y + dy, w, h / 2);
    const borderColor = b.disabled ? 0x39424c : (hovered ? hexToNum(C.cyan) : 0x4b5765);
    gfx.lineStyle(1, borderColor, 1);
    gfx.strokeRect(x + 0.5, y + 0.5 + dy, w - 1, h - 1);
  }

  function hit(b, mx, my) {
    return mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h;
  }

  function drawHealthBar(gfx, x, y, w, h, ratio) {
    const segs = 20;
    gfx.fillStyle(0x0a0d10, 1);
    gfx.fillRect(x, y, w, h);
    gfx.lineStyle(1, 0x4b5765, 1);
    gfx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    const filled = Math.ceil(ratio * segs);
    const sw = (w - 4) / segs;
    for (let i = 0; i < filled; i++) {
      const sx = x + 2 + i * sw;
      gfx.fillStyle(hexToNum(C.health), 1);
      gfx.fillRect(sx, y + 2, sw - 1, h - 4);
    }
  }

  function drawReadout(gfx, x, y, w, h) {
    drawPanel(gfx, x, y, w, h, { fill: C.panelIn });
  }

  // ── Main Scene ───────────────────────────────────────────────────────────
  class MainScene extends Phaser.Scene {
    constructor() {
      super({ key: 'MainScene' });
      this.save = loadSave();
      this.screen = 'title';
      this.muted = false;
      this.mouse = { x: -1, y: -1, down: false };
      this.hover = null;
      this.t = 0;
      this.paused = false;
      this.result = null;
      this._titleButtons = [];
      this._missionCards = [];
      this._backBtn = null;
      this._helpBack = null;
      this._resBtns = [];
      this._upgBtn = null;
      this._sellBtn = null;
    }

    preload() {
      // Assets are loaded by main.js hook on this.load
    }

    create() {
      // Layered graphics: back (backdrops) < images < mid (grid/entities)
      // < chrome images < gfx (chrome panels/buttons) < text.
      this.gfxBack = this.add.graphics().setDepth(0);
      this.gfxMid = this.add.graphics().setDepth(2);
      this.gfxTop = this.add.graphics().setDepth(4);
      this.gfx = this.add.graphics().setDepth(6);
      this.textObjs = [];
      this.imgObjs = [];

      // Input
      this.input.on('pointermove', (p) => {
        this.mouse.x = p.x; this.mouse.y = p.y;
      });
      this.input.on('pointerdown', () => { this.mouse.down = true; });
      this.input.on('pointerup', () => { this.mouse.down = false; });

      // Click routing
      this.input.on('pointerup', (pointer) => {
        this.onClick(pointer.x, pointer.y);
      });

      // Keyboard
      this.input.keyboard.on('keydown', (e) => {
        if (this.screen !== 'play') return;
        if (e.key === ' ' || e.key === 'p' || e.key === 'P') {
          this.pressStart();
        } else if (e.key === 'n' || e.key === 'N') {
          if (!this.waveActive) this.pressStart();
        } else if (e.key === 'm' || e.key === 'M') {
          this.setMuted(!this.muted);
        } else if (e.key === 'Escape') {
          this.screen = 'missions';
        } else if (e.key >= '1' && e.key <= '6') {
          const def = TOWERS[+e.key - 1];
          if (def) { this.paletteSel = def; this.selected = null; }
        }
      });

      // Audio
      this._initAudio();
    }

    _initAudio() {
      this.music = null;
      this.sfxPool = {};
    }

    play(name, vol = 0.5) {
      if (this.muted) return;
      const key = 'sfx_' + name;
      try { this.sound.play(key, { volume: vol }); } catch(e) { /* sound not loaded */ }
    }

    startMusic() {
      if (this.muted || !this.music || this._musicOn) return;
      this._musicOn = true;
      this.music.play();
    }

    setMuted(m) {
      this.muted = m;
      this.sound.mute = m;
    }

    // ── mission lifecycle ──────────────────────────────────────────────────
    startMission(m) {
      this.mission = m;
      this.gold = m.startGold;
      this.score = 0;
      this.health = m.health;
      this.maxHealth = m.health;
      this.waveIndex = -1;
      this.waveActive = false;
      this.waveStarted = false;
      this.confirmQuit = false;
      this.spawnQueue = [];
      this.enemies = [];
      this.towers = [];
      this.shots = [];
      this.fx = [];
      this.selected = null;
      this.paletteSel = null;
      this.waveTimer = 0;
      this.elapsed = 0;
      this.paused = false;
      this.result = null;
      this.screen = 'play';
      this.routes = ROUTES[m.paths] || ROUTES[1];
      this.road = this._roadSet(m.paths);
      this.corners = this._cornerSet(m.paths);
      this.corridor = this._corridorSet();
      this.paths = this._buildRoutes();
      this._prepWave(0);
    }

    // ── grid routing (original aso#69111 behaviour) ────────────────────────
    // BFS over the 13x10 buildable grid between the spawn/exit rows, blocked
    // by tower cells; recomputed on every build/sell so aliens detour around
    // placed turrets, exactly like the original's grid path builder.
    _cellCenter(gx, gy) {
      return { x: GRID.ox + gx * GRID.cell + GRID.cell / 2,
               y: GRID.oy + gy * GRID.cell + GRID.cell / 2 };
    }

    _blockedSet() {
      const s = new Set();
      // A tower blocks all four cells of its 2x2 SMALL-tile footprint.
      for (const t of this.towers)
        for (const [dx, dy] of FOOT) s.add((t.gy + dy) * GRID.cols + (t.gx + dx));
      return s;
    }

    _bfsCells(sx, sy, gx, gy, blocked, allowBlockedStart) {
      const { cols, rows } = GRID;
      const prev = new Int32Array(cols * rows).fill(-1);
      const seen = new Uint8Array(cols * rows);
      const start = sy * cols + sx;
      const goal = gy * cols + gx;
      seen[start] = 1;
      const q = [start];
      let head = 0;
      while (head < q.length) {
        const cur = q[head++];
        if (cur === goal) break;
        const cx = cur % cols, cy = (cur / cols) | 0;
        for (let d = 0; d < 4; d++) {
          const nx = cx + (d === 0 ? 1 : d === 1 ? -1 : 0);
          const ny = cy + (d === 2 ? 1 : d === 3 ? -1 : 0);
          if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
          const ni = ny * cols + nx;
          if (seen[ni]) continue;
          if (blocked.has(ni) && !(allowBlockedStart && ni === start)) continue;
          seen[ni] = 1;
          prev[ni] = cur;
          q.push(ni);
        }
      }
      if (!seen[goal]) return null;
      const chain = [];
      for (let cur = goal; cur >= 0; cur = prev[cur]) chain.push(cur);
      chain.reverse();
      return chain.map(i => [i % cols, (i / cols) | 0]);
    }

    _mergePts(pts) {
      const out = [pts[0]];
      for (let i = 1; i < pts.length - 1; i++) {
        const a = out[out.length - 1], b = pts[i], c = pts[i + 1];
        const coll = (a.x === b.x && b.x === c.x) || (a.y === b.y && b.y === c.y);
        if (!coll) out.push(b);
      }
      out.push(pts[pts.length - 1]);
      return out;
    }

    _routeFor(spec, blocked, ri) {
      // Road first: while every cell of the original's route polyline is
      // free, aliens walk exactly that road (its shape is the original's).
      // A tower sitting on a road cell forces the BFS detour below - one
      // free cell anywhere keeps the route open, like the original.
      const road = (PATHS[this.mission.paths] || PATHS[1])[ri] || null;
      if (road) {
        let clear = true;
        for (let i = 0; i < road.length - 1 && clear; i++) {
          const a = road[i], b = road[i + 1];
          const steps = Math.max(1, Math.ceil(Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) / 8));
          for (let t = 0; t <= steps; t++) {
            const x = a.x + (b.x - a.x) * t / steps, y = a.y + (b.y - a.y) * t / steps;
            const gx = Math.floor((x - GRID.ox) / GRID.cell), gy = Math.floor((y - GRID.oy) / GRID.cell);
            if (gx >= 0 && gy >= 0 && gx < GRID.cols && gy < GRID.rows && blocked.has(gy * GRID.cols + gx)) { clear = false; break; }
          }
        }
        if (clear) return this._mergePts(road.map(p => ({ x: p.x, y: p.y })));
      }
      const spawn = { x: -24, y: this._cellCenter(0, spec.sr).y };
      const exit = { x: 460, y: this._cellCenter(GRID.cols - 1, spec.er).y };
      const chain = this._bfsCells(0, spec.sr, GRID.cols - 1, spec.er, blocked, false);
      if (!chain) return [spawn, exit];
      const pts = [spawn];
      for (const [cx, cy] of chain) pts.push(this._cellCenter(cx, cy));
      pts.push(exit);
      return this._mergePts(pts);
    }

    _buildRoutes() {
      const blocked = this._blockedSet();
      return this.routes.map((spec, ri) => this._routeFor(spec, blocked, ri));
    }

    _repath() {
      const blocked = this._blockedSet();
      this.paths = this._buildRoutes();
      for (const e of this.enemies) {
        if (e.dead) continue;
        const spec = this.routes[Math.min(e.line, this.routes.length - 1)];
        if (e.flying) {
          e.path = [{ x: e.x, y: e.y }, { x: 460, y: this._cellCenter(GRID.cols - 1, spec.er).y }];
          e.seg = 1;
          continue;
        }
        let gx = Math.floor((e.x - GRID.ox) / GRID.cell);
        let gy = Math.floor((e.y - GRID.oy) / GRID.cell);
        gx = Math.max(0, Math.min(GRID.cols - 1, gx));
        gy = Math.max(0, Math.min(GRID.rows - 1, gy));
        const chain = this._bfsCells(gx, gy, GRID.cols - 1, spec.er, blocked, true);
        const pts = [{ x: e.x, y: e.y }];
        if (chain) for (const [cx, cy] of chain) pts.push(this._cellCenter(cx, cy));
        pts.push({ x: 460, y: this._cellCenter(GRID.cols - 1, spec.er).y });
        e.path = this._mergePts(pts);
        e.seg = 1;
      }
    }

    _prepWave(i) {
      this.waveIndex = i;
      this.pendingWave = buildWave(this.mission, i);
      this.spawnQueue = [];
      let delay = 0;
      for (const g of this.pendingWave.groups) {
        let t = delay;
        for (const sp of g.species) {
          this.spawnQueue.push({ at: t, species: sp, line: g.line, boss: !!g.boss, hpMult: g.hpMult, flying: !!g.flying });
          t += g.gap;
        }
        delay = t + 1.0;
      }
      this.spawnClock = 0;
    }

    // ── wave gating (original: START button, LEVEL 0 until first wave) ─────
    // _prepWave only builds the queue; a wave runs after START / SEND NEXT
    // WAVE presses, so the player gets prep time at mission start and between
    // waves, exactly like the original (orig_gameplay: START + LEVEL 0).
    pressStart() {
      if (!this.waveActive) {
        this.waveStarted = true;
        this.waveActive = true;
        this.paused = false;
        this.spawnClock = 0;
        return;
      }
      this.paused = !this.paused;
    }

    // ── update ─────────────────────────────────────────────────────────────
    // The engine clock runs at the display rate (~60 fps), but the original
    // SWF advances its simulation once per frame at 32 fps and the enemy
    // easing (dx/5) is per-step. Accumulate real time into fixed 1/32 s steps
    // so the Phaser port moves aliens at exactly the original speed.
    update(time, delta) {
      const dt = delta / 1000;
      this.t += dt;
      this._renderAll();
      if (this.screen !== 'play' || this.paused) return;
      const STEP = 1 / 32;
      this._acc = (this._acc || 0) + dt;
      let guard = 0;
      while (this._acc >= STEP && guard++ < 8) {
        this._acc -= STEP;
        this._step(STEP);
      }
    }

    _step(dt) {
      this.elapsed += dt;

      // spawning
      if (this.waveActive) {
        this.spawnClock += dt;
        while (this.spawnQueue.length && this.spawnQueue[0].at <= this.spawnClock) {
          const s = this.spawnQueue.shift();
          this._spawn(s);
        }
        if (!this.spawnQueue.length && !this.enemies.length) {
          this.waveActive = false;
          this._endWave();
        }
      } else {
        this.waveTimer += dt;
      }

      this._updateEnemies(dt);
      this._updateTowers(dt);
      this._updateShots(dt);
      this._updateFx(dt);
    }

    _spawn(s) {
      const path = this.paths[Math.min(s.line, this.paths.length - 1)];
      // Original jitter: ToInteger(random * A/2 - A/4) = [-8, +8) px (Creep).
      const jx = Math.floor(Math.random() * 16 - 8);
      const jy = Math.floor(Math.random() * 16 - 8);
      const e = {
        species: s.species,
        hp: s.species.hp * (s.hpMult || 1),
        maxHp: s.species.hp * (s.hpMult || 1),
        speed: s.species.speed,
        gold: s.species.gold,
        score: s.species.score,
        flying: !!(s.flying || s.species.flying),
        boss: !!s.boss,
        line: s.line,
        path,
        seg: 0,
        x: path[0].x, y: path[0].y,
        jx, jy,
        angle: 0,
        frame: 0, anim: Math.random() * 10,
        slow: 0, slowT: 0, paralT: 0, shakeT: 0,
        dead: false,
        scale: s.boss ? 1.5 : 1
      };
      this.enemies.push(e);
    }

    _updateEnemies(dt) {
      for (const e of this.enemies) {
        if (e.dead) continue;
        const wp = e.path[e.seg];
        const tx = wp.x + (e.jx || 0);
        const ty = wp.y + (e.jy || 0);
        const dx = tx - e.x;
        const dy = ty - e.y;
        const adx = Math.abs(dx), ady = Math.abs(dy);

        let rate = 1;
        if (e.slowT > 0) { e.slowT -= dt; rate = (1 - e.slow); }
        if (e.slowT <= 0) e.slow = 0;
        // Paralyzed (Sonic hit): stands still until the stun wears off.
        if (e.paralT > 0) { e.paralT -= dt; rate = 0; }
        // Hit shake (Creep aso#17023): +-1px jitter while the timer runs.
        if (e.shakeT > 0) e.shakeT -= dt;

        if (adx > 1 || ady > 1) {
          const dist = Math.max(0.001, Math.hypot(dx, dy));
          const step = Math.min(dist, (e.species.speed * MOVE_PXPS / 32) * rate);
          e.x += (dx / dist) * step;
          e.y += (dy / dist) * step;
          // Rotation: the original turns toward the travel angle at 15 deg/frame.
          const ang = Math.round(Math.atan2(dx, dy) * 180 / Math.PI);
          let diff = ang - e.angle;
          while (diff > 180) diff -= 360;
          while (diff < -180) diff += 360;
          const turn = Math.min(15, Math.abs(diff));
          e.angle += (diff < 0 ? -turn : turn);
        } else {
          e.x = Math.round(tx);
          e.y = Math.round(ty);
          e.seg++;
          e.segT = 0;
          if (e.seg >= e.path.length) {
            e.dead = true;
            this.health -= 1;
            this.play('thunk', 0.5);
            if (this.health <= 0) { this.health = 0; this._finish(false); }
            continue;
          }
          const nwp = e.path[e.seg];
          const ndx = nwp.x + (e.jx || 0) - e.x;
          const ndy = nwp.y + (e.jy || 0) - e.y;
          const nAng = Math.round(Math.atan2(ndx, ndy) * 180 / Math.PI);
          e.angle = nAng > 180 ? nAng - 360 : (nAng < -180 ? nAng + 360 : nAng);
        }

        e.anim += dt * 6;
        e.frame = Math.floor(e.anim) % ALIEN_SHEET.rows;
      }
      this.enemies = this.enemies.filter(e => !e.dead);
    }

    _updateTowers(dt) {
      for (const tw of this.towers) {
        tw.cool -= dt;
        tw.anim += dt;
        const tier = tw.def.tiers[tw.level];
        // Original targeting (aso#57425:1137-1311): first candidate in list
        // order within Euclidean range is kept - no nearest/first/strongest
        // comparison. Creeps that already carry a target are skipped (sticky
        // per-creep assignment; release site not in p-code -> release on death
        // or on leaving the holder's range). DCA only hits flying aliens.
        // Rotation is set straight at the target (no lerp).
        if (tw.hold && (tw.hold.dead ||
            (tw.def.antiAir && !tw.hold.flying) ||
            Math.hypot(tw.hold.x - tw.x, tw.hold.y - tw.y) > tier.range)) {
          tw.hold.holdT = null;
          tw.hold = null;
        }
        let best = tw.hold;
        if (!best) {
          for (const e of this.enemies) {
            if (e.dead || e.holdT) continue;
            if (tw.def.antiAir && !e.flying) continue;
            if (Math.hypot(e.x - tw.x, e.y - tw.y) > tier.range) continue;
            best = e;
            break;
          }
          if (best) { best.holdT = tw; tw.hold = best; }
        }
        tw.target = best;
        if (best) {
          tw.angle = Math.atan2(best.y - tw.y, best.x - tw.x);
          if (tw.cool <= 0) {
            tw.cool = tier.interval / STAGE.FPS; // reload counted in FRAMES
            this._fire(tw, best, tier);
          }
        }
      }
    }

    _fire(tw, target, tier) {
      // Original: non-DCA turrets fire a 4-point volley from +-7px muzzles;
      // DCA fires single shots. Bullets: constant 10 px/frame = 320 px/s.
      const offs = tw.def.antiAir ? [[0, 0]] : [[-7, 0], [7, 0], [0, -7], [0, 7]];
      for (const [ox, oy] of offs) {
        this.shots.push({
          x: tw.x + ox, y: tw.y + oy, target,
          speed: 320,
          damage: tier.damage,
          kind: tw.def.kind,
          splash: tier.splash || 0,
          slow: (tier.slow || 0) / 100,
          paral: tier.paral || 0,
          sprite: tw.def.projectile,
          frame: 0, anim: 0,
          tower: tw,
          dead: false
        });
      }
      this.fx.push({ kind: 'muzzle', x: tw.x, y: tw.y, ang: tw.angle, t: 0, life: 0.09 });
      this.play('beep', 0.14);
    }

    _updateShots(dt) {
      for (const s of this.shots) {
        if (s.dead) continue;
        const tx = s.target && !s.target.dead ? s.target.x : s.lx;
        const ty = s.target && !s.target.dead ? s.target.y : s.ly;
        if (s.lx === undefined) { s.lx = tx; s.ly = ty; }
        const dx = tx - s.x, dy = ty - s.y;
        const d = Math.hypot(dx, dy) || 1;
        const step = s.speed * dt;
        s.anim += dt;
        if (d <= step) {
          s.x = tx; s.y = ty; s.dead = true;
          this._hit(s);
        } else {
          s.x += dx / d * step;
          s.y += dy / d * step;
          s.lx = tx; s.ly = ty;
        }
      }
      this.shots = this.shots.filter(s => !s.dead);
    }

    _hit(s) {
      if (s.splash > 0) {
        this.fx.push({ kind: s.kind === 'splash' ? 'sun' : 'glow', x: s.x, y: s.y, t: 0, life: 0.34 });
        for (const e of this.enemies) {
          if (Math.hypot(e.x - s.x, e.y - s.y) <= s.splash) {
            this._damage(e, s.damage, s.tower);
            if (s.slow) { e.slow = s.slow; e.slowT = 1.4; }
            // Sonic's paral%: chance to paralyze on hit (1 s stun, inferred).
            if (s.paral && Math.random() * 100 < s.paral) e.paralT = 1.0;
          }
        }
      } else {
        if (s.target && !s.target.dead) {
          this._damage(s.target, s.damage, s.tower);
          if (s.slow) { s.target.slow = s.slow; s.target.slowT = 1.4; }
          if (s.paral && Math.random() * 100 < s.paral) s.target.paralT = 1.0;
        }
        this.fx.push({ kind: 'glow', x: s.x, y: s.y, t: 0, life: 0.2, scale: 0.5 });
      }
      this.play('pop', 0.18);
    }

    _damage(e, dmg, tw) {
      e.hp -= dmg;
      // Hit shake: +-1px jitter for a few frames (Creep aso#17023).
      e.shakeT = 0.15;
      if (e.hp <= 0 && !e.dead) {
        e.dead = true;
        this.gold += e.gold;
        this.score += e.score;
        this.fx.push({ kind: 'splat', x: e.x, y: e.y, t: 0, life: 0.4, scale: e.boss ? 1.3 : 0.8 });
        // Gold popup "+N $" above the corpse (FX clip aso#99056).
        if (e.gold > 0) this.fx.push({ kind: 'gold', x: e.x, y: e.y - 10, text: '+' + e.gold, t: 0, life: 0.7 });
        this.play('splat', 0.3);
      }
    }

    _updateFx(dt) {
      for (const f of this.fx) f.t += dt;
      this.fx = this.fx.filter(f => f.t < f.life);
    }

    _endWave() {
      this.gold += 5 + this.waveIndex;
      // Original wave-end routine: score += lives x 25 (+ accumulator).
      this.score += this.health * 25;
      if (this.waveIndex + 1 >= this.mission.waves) { this._finish(true); return; }
      this._prepWave(this.waveIndex + 1);
    }

    _finish(won) {
      this.result = won ? 'win' : 'lose';
      this.screen = 'result';
      if (won) {
        const next = this.mission.id + 1;
        if (next > this.save.unlocked && next <= MISSIONS.length) this.save.unlocked = next;
        const b = this.save.best[this.mission.id] || 0;
        if (this.score > b) this.save.best[this.mission.id] = this.score;
        writeSave(this.save);
        this.play('ui', 0.6);
      } else {
        this.play('ui2', 0.6);
      }
    }

    // ── building ───────────────────────────────────────────────────────────
    towerAt(gx, gy) {
      // Towers occupy a 2x2 footprint; the stored gx/gy is the TOP-LEFT cell.
      return this.towers.find(t =>
        gx >= t.gx && gx <= t.gx + 1 && gy >= t.gy && gy <= t.gy + 1) || null;
    }
    // Original hover snap (aso#91967:1667-1698): the anchor is the top-left
    // cell of the 2x2 footprint; a click in the top/left half of a cell moves
    // the anchor up/left by one, clamped into the grid.
    snapCell(cx, cy, mx, my) {
      const cellTop = GRID.oy + cy * GRID.cell;
      const cellLeft = GRID.ox + cx * GRID.cell;
      let gx = (mx < cellLeft + GRID.cell / 2) ? cx - 1 : cx;
      let gy = (my < cellTop + GRID.cell / 2) ? cy - 1 : cy;
      gx = Math.max(0, Math.min(GRID.cols - 2, gx));
      gy = Math.max(0, Math.min(GRID.rows - 2, gy));
      return { gx, gy };
    }
    cellOf(x, y) {
      const gx = Math.floor((x - GRID.ox) / GRID.cell);
      const gy = Math.floor((y - GRID.oy) / GRID.cell);
      if (gx < 0 || gy < 0 || gx >= GRID.cols || gy >= GRID.rows) return null;
      return { gx, gy };
    }
    buildable(gx, gy) {
      // 2x2 footprint: fully inside the grid, all four cells free of towers,
      // and every line's spawn->exit route still connected over free cells
      // (the original's validity scan, aso#88891 in aso#57425:2067-2156, is a
      // per-cell flag check; the road itself stays walkable - a tower may sit
      // beside or on the road as long as one free cell keeps the route open,
      // and the entrance/exit cells can never be covered).
      if (gx < 0 || gy < 0 || gx + 1 >= GRID.cols || gy + 1 >= GRID.rows) return false;
      for (const [dx, dy] of FOOT) if (this.towerAt(gx + dx, gy + dy)) return false;
      for (const [dx, dy] of FOOT) if (this.corners.has((gy + dy) * GRID.cols + (gx + dx))) return false;
      const blocked = this._blockedSet();
      for (const [dx, dy] of FOOT) blocked.add((gy + dy) * GRID.cols + (gx + dx));
      for (const spec of this.routes) {
        // entrance/exit cells stay open: no footprint may cover them
        if (blocked.has(spec.sr * GRID.cols) || blocked.has(spec.er * GRID.cols + GRID.cols - 1)) return false;
        // corridor cut: the alien pass area is 2 cells wide; a footprint may
        // overlap it (one row of the corridor stays open) but may not sit
        // ENTIRELY inside it - that is the full-width cut that blocks the
        // road (user: red box overlaps one corridor row = fine, wall of two
        // corridor rows = rejected)
        if (FOOT.every(([dx, dy]) => this.corridor.has((gy + dy) * GRID.cols + (gx + dx)))) return false;
        if (!this._bfsCells(0, spec.sr, GRID.cols - 1, spec.er, blocked, false)) return false;
      }
      return true;
    }
    // Alien pass area (user: "外星人经过区域保留一个小方框的区域就可以通过"):
    // the 1-cell road widened to a 2-cell corridor - each road cell plus one
    // neighbour cell on the inside of its bend (horizontal road -> row below,
    // vertical road -> column right, corners -> both). Towers may occupy one
    // corridor cell; the corridor graph must stay connected spawn->exit.
    _corridorSet() {
      const s = new Set(this.road);
      const add = (x, y) => { if (x >= 0 && y >= 0 && x < GRID.cols && y < GRID.rows) s.add(y * GRID.cols + x); };
      const has = (x, y) => this.road.has(y * GRID.cols + x);
      for (const i of Array.from(this.road)) {
        const x = i % GRID.cols, y = (i / GRID.cols) | 0;
        if (has(x - 1, y) || has(x + 1, y)) add(x, y + 1);   // horizontal road: corridor below
        if (has(x, y - 1) || has(x, y + 1)) add(x + 1, y);   // vertical road: corridor right
      }
      return s;
    }
    _roadConnected(spec, blocked) {
      const R = this.corridor;
      const start = spec.sr * GRID.cols;
      const goal = spec.er * GRID.cols + GRID.cols - 1;
      if (blocked.has(start) || blocked.has(goal)) return false;
      const seen = new Set([start]);
      const q = [start];
      while (q.length) {
        const i = q.pop();
        if (i === goal) return true;
        const x = i % GRID.cols, y = (i / GRID.cols) | 0;
        for (const d of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + d[0], ny = y + d[1];
          if (nx < 0 || ny < 0 || nx >= GRID.cols || ny >= GRID.rows) continue;
          const j = ny * GRID.cols + nx;
          if (seen.has(j) || blocked.has(j) || !R.has(j)) continue;
          seen.add(j); q.push(j);
        }
      }
      return false;
    }
    // Road cells: rasterise the original's fixed route polylines (PATHS,
    // stage coords) onto the small grid at 8px steps. These cells reject
    // towers, so the road (and the entrance on it) can never be sealed.
    _roadSet(paths) {
      const s = new Set();
      const add = (x, y) => {
        const gx = Math.floor((x - GRID.ox) / GRID.cell);
        const gy = Math.floor((y - GRID.oy) / GRID.cell);
        if (gx >= 0 && gy >= 0 && gx < GRID.cols && gy < GRID.rows) s.add(gy * GRID.cols + gx);
      };
      for (const line of PATHS[paths] || PATHS[1]) {
        for (let i = 0; i < line.length - 1; i++) {
          const a = line[i], b = line[i + 1];
          const steps = Math.max(1, Math.ceil(Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) / 8));
          for (let t = 0; t <= steps; t++) add(a.x + (b.x - a.x) * t / steps, a.y + (b.y - a.y) * t / steps);
        }
      }
      return s;
    }
    // Road corner cells (路口): the interior vertices of the original's
    // route polylines. They reject towers so every intersection the aliens
    // turn at stays open - a wall of towers can seal road stretches but
    // never all the corners (user: "把所有路口都封死了").
    _cornerSet(paths) {
      const s = new Set();
      for (const line of PATHS[paths] || PATHS[1]) {
        for (let i = 1; i < line.length - 1; i++) {
          const gx = Math.floor((line[i].x - GRID.ox) / GRID.cell);
          const gy = Math.floor((line[i].y - GRID.oy) / GRID.cell);
          if (gx >= 0 && gy >= 0 && gx < GRID.cols && gy < GRID.rows) s.add(gy * GRID.cols + gx);
        }
      }
      return s;
    }
    place(def, gx, gy) {
      const cost = def.tiers[0].cost;
      if (this.gold < cost) return false;
      this.gold -= cost;
      this.towers.push({
        def, gx, gy, level: 0,
        // 2x2 footprint center = anchor + one full cell.
        x: GRID.ox + (gx + 1) * GRID.cell,
        y: GRID.oy + (gy + 1) * GRID.cell,
        angle: 0, cool: 0, anim: 0, target: null, hold: null,
        invested: cost
      });
      this.selected = this.towers[this.towers.length - 1];
      this.play('thunk', 0.45);
      this._repath();
      return true;
    }
    upgradeSelected() {
      const tw = this.selected;
      if (!tw) return;
      const next = tw.level + 1;
      if (next >= tw.def.tiers.length) return;
      const cost = tw.def.tiers[next].cost;
      if (this.gold < cost) return;
      this.gold -= cost;
      tw.invested += cost;
      tw.level = next;
      this.play('ui', 0.5);
    }
    sellSelected() {
      const tw = this.selected;
      if (!tw) return;
      this.gold += Math.floor(tw.invested * SELL_RATIO);
      for (const e of this.enemies) if (e.holdT === tw) e.holdT = null;
      this.towers = this.towers.filter(t => t !== tw);
      this.selected = null;
      this.play('click', 0.4);
      this._repath();
    }

    // ── click routing ──────────────────────────────────────────────────────
    onClick(mx, my) {
      if (this.screen === 'title') return this._clickTitle(mx, my);
      if (this.screen === 'missions') return this._clickMissions(mx, my);
      if (this.screen === 'help') return this._clickHelp(mx, my);
      if (this.screen === 'result') return this._clickResult(mx, my);
      return this._clickPlay(mx, my);
    }

    _clickTitle(mx, my) {
      for (const b of this._titleButtons) {
        if (hit(b, mx, my)) {
          this.play('click', 0.5);
          if (b.id === 'start') { this.screen = 'missions'; this.startMusic(); }
          else if (b.id === 'help') this.screen = 'help';
          else if (b.id === 'more') window.open('https://www.onlinegamesquad.com/', '_blank');
          return;
        }
      }
    }
    _clickMissions(mx, my) {
      if (this._backBtn && hit(this._backBtn, mx, my)) {
        this.play('click', 0.4); this.screen = 'title'; return;
      }
      for (const m of this._missionCards) {
        if (hit(m, mx, my)) {
          if (m.locked) { this.play('ui2', 0.4); continue; }
          this.play('click', 0.5);
          this.startMission(m.mission);
          return;
        }
      }
    }
    _clickHelp(mx, my) {
      if (this._helpBack && hit(this._helpBack, mx, my)) {
        this.play('click', 0.4); this.screen = 'title';
      }
    }
    _clickResult(mx, my) {
      if (this._resBtns) {
        for (const b of this._resBtns) {
          if (hit(b, mx, my)) {
            this.play('click', 0.5);
            if (b.id === 'menu') this.screen = 'missions';
            else this.startMission(this.mission);
            return;
          }
        }
      }
    }

    _clickPlay(mx, my) {
      // QUIT confirm dialog ("ARE YOU SURE ? YES / NO", cid464)
      if (this.confirmQuit) {
        if (hit(this._yesBtn, mx, my)) { this.play('click', 0.5); this.confirmQuit = false; this.screen = 'missions'; return; }
        if (hit(this._noBtn, mx, my)) { this.play('click', 0.35); this.confirmQuit = false; return; }
        return; // swallow everything else while the dialog is up
      }
      if (hit(L.quit, mx, my)) { this.play('click', 0.4); this.confirmQuit = true; return; }
      if (hit(L.mute, mx, my)) { this.setMuted(!this.muted); return; }
      if (hit(L.start, mx, my)) {
        this.pressStart();
        this.play('click', 0.4);
        return;
      }
      if (hit(L.nextWave, mx, my) && !this.waveActive) {
        this.pressStart();
        this.play('beep', 0.5);
        return;
      }
      for (let i = 0; i < TOWERS.length; i++) {
        if (hit(tileRect(i), mx, my)) {
          this.paletteSel = (this.paletteSel === TOWERS[i]) ? null : TOWERS[i];
          this.selected = null;
          this.play('click', 0.35);
          return;
        }
      }
      if (this._upgBtn && hit(this._upgBtn, mx, my)) { this.upgradeSelected(); return; }
      if (this._sellBtn && hit(this._sellBtn, mx, my)) { this.sellSelected(); return; }
      const c = this.cellOf(mx, my);
      if (c) {
        const existing = this.towerAt(c.gx, c.gy);
        if (existing) { this.selected = existing; this.paletteSel = null; this.play('click', 0.3); return; }
        if (this.paletteSel) {
          // 2x2 footprint: snap the anchor like the original hover
          // (aso#91967:1667-1698), then validate and place.
          const a = this.snapCell(c.gx, c.gy, mx, my);
          if (this.buildable(a.gx, a.gy)) this.place(this.paletteSel, a.gx, a.gy);
          else this.play('ui2', 0.35);
          return;
        }
        this.selected = null;
      }
    }

    // ── render ─────────────────────────────────────────────────────────────
    _renderAll() {
      this.gfxBack.clear();
      this.gfxMid.clear();
      this.gfxTop.clear();
      this.gfx.clear();
      for (const t of this.textObjs) t.destroy();
      this.textObjs = [];
      for (const im of this.imgObjs) im.destroy();
      this.imgObjs = [];

      switch (this.screen) {
        case 'title':    this._drawTitle(); break;
        case 'missions': this._drawMissions(); break;
        case 'help':     this._drawHelp(); break;
        case 'play':     this._drawPlay(); if (this.confirmQuit) this._drawQuit(); break;
        case 'result':   this._drawPlay(); this._drawResult(); break;
      }
    }

    render() {
      this._renderAll();
    }

    _txt(str, x, y, opts) {
      const t = mkText(this, str, x, y, opts);
      this.textObjs.push(t);
      return t;
    }

    _drawTitle() {
      const g = this.gfx;
      const gb = this.gfxBack;
      // Real SWF title screen (XENO TACTIC logo + blue ship).
      if (this.textures.exists('bg_title')) {
        const im = this.add.image(0, 0, 'bg_title').setOrigin(0, 0).setDepth(1);
        im.setDisplaySize(STAGE.W, STAGE.H);
        this.imgObjs.push(im);
      } else {
        gb.fillStyle(0x05080a, 1);
        gb.fillRect(0, 0, STAGE.W, STAGE.H);
        gb.fillStyle(0x3cbecc, 0.12);
        gb.fillCircle(336, 170, 200);
        gb.fillStyle(0x145a69, 0.08);
        gb.fillCircle(336, 170, 300);
        this._txt('X E N O', 336, 96, { size: 46, align: 'center', color: '#eaf6ff', spacing: 3, weight: '700', shadow: 'rgba(80,220,235,.55)' });
        this._txt('T A C T I C', 336, 148, { size: 46, align: 'center', color: '#eaf6ff', spacing: 3, weight: '700', shadow: 'rgba(80,220,235,.55)' });
      }

      this._titleButtons = [
        { id: 'start', label: 'START',       x: 336 - 70, y: 262, w: 140, h: 20 },
        { id: 'help',  label: 'HELP',        x: 336 - 70, y: 292, w: 140, h: 20 },
        { id: 'more',  label: 'MORE GAMES',  x: 336 - 90, y: 322, w: 180, h: 20 }
      ];
      for (const b of this._titleButtons) {
        const h = hit(b, this.mouse.x, this.mouse.y);
        if (h) this.hover = b;
        if (h) { g.fillStyle(0x4fe3ff, 0.10); g.fillRect(b.x, b.y, b.w, b.h); }
        this._txt(b.label, 336, b.y + b.h / 2, {
          size: 14, align: 'center', baseline: 'middle',
          color: h ? '#eafcff' : C.cyan, spacing: 2, weight: '600'
        });
      }

      if (!this.textures.exists('bg_title')) {
        this._txt('THIS GAME IS TOTALLY FREE', 336, 404, { size: 8, align: 'center', color: '#c9b26a', spacing: .8 });
        this._txt('ANY DISTRIBUTION/DUPLICATION IS STRICTLY NOT ALLOWED', 336, 416, { size: 8, align: 'center', color: '#c9b26a', spacing: .8 });
        this._txt('ALL RIGHT RESERVED | ONLINEGAMESQUAD.COM | NOWE REGINALD', 336, 428, { size: 8, align: 'center', color: '#c9b26a', spacing: .8 });
      }
      this._txt('BETA V 1.0 GAME IN DEVELOPMENT', 8, 428, { size: 8, color: '#6fdc4a', spacing: .6 });
    }

    _drawMissions() {
      const g = this.gfx;
      // Original layout: textured teal/blue background, 2 columns x 3 rows.
      this._drawMissionBg();

      this._missionCards = [];
      const cw = 120, ch = 105;
      const tw = 190;
      const colX = [8, 342];
      const rowY = [56, 196, 336];

      MISSIONS.forEach((m, i) => {
        const col = i % 2, row = Math.floor(i / 2);
        const x = colX[col], y = rowY[row];
        const locked = m.unlockAfter !== null && m.unlockAfter >= this.save.unlocked;
        const r = { x, y, w: cw + tw, h: ch, locked, mission: m };
        this._missionCards.push(r);
        const h = hit(r, this.mouse.x, this.mouse.y) && !locked;
        if (h) this.hover = r;

        if (this.textures.exists(m.thumb)) {
          const img = this.add.image(x + cw/2, y + ch/2, m.thumb).setDepth(2);
          img.setDisplaySize(cw, ch);
          if (locked) img.setAlpha(0.5);
          this.imgObjs.push(img);
        }

        drawPanel(this.gfxMid, x, y, cw, ch, { fill: C.panel, line: h ? C.cyan : '#3d4855' });

        const tx = x + cw + 8;
        // Description text to the right of thumbnail. The original shows it
        // for locked missions too (frame_6 render). M1's blurb is one
        // sentence: "1 LINE OF ALIENS, LOTS OF MONEY."
        this._txt('MISSION ' + m.id + ' : ' + m.diff.toUpperCase(), tx, y + 4, { size: 8, color: C.cyan, spacing: .6, weight: '600' });
        const lineText = m.lines === 1
          ? (m.money ? '1 LINE OF ALIENS, ' + m.money.toUpperCase() + '.' : '1 LINE OF ALIENS.')
          : m.lines + ' LINES OF ALIENS.';
        this._txt(lineText, tx, y + 18, { size: 7, color: '#9fb4c8', spacing: .5 });
        this._txt(m.waves + ' WAVES TO BEAT.', tx, y + 30, { size: 7, color: '#9fb4c8', spacing: .5 });
        const best = this.save.best[m.id];
        if (best) this._txt('BEST ' + best, tx, y + ch - 14, { size: 7, color: C.gold, spacing: .5 });

        if (locked) {
          g.fillStyle(0x06090c, 0.55);
          g.fillRect(x, y, cw, ch);
          this._txt('YOU MUST FINISH', x + cw / 2, y + ch / 2 - 18, { size: 7, align: 'center', color: '#9fb4c8', spacing: .5 });
          this._txt('MISSION ' + m.unlockAfter, x + cw / 2, y + ch / 2 - 6, { size: 9, align: 'center', color: C.cyan, spacing: .7, weight: '600' });
          this._txt('TO UNLOCK', x + cw / 2, y + ch / 2 + 8, { size: 7, align: 'center', color: '#9fb4c8', spacing: .5 });
          this._drawPadlock(x + cw - 16, y + ch - 20);
        }
      });

      // Cyan separator lines
      g.lineStyle(1, 0x4fe3ff, 0.35);
      for (let row = 0; row < 2; row++) {
        const sy = rowY[row] + ch + 12;
        g.lineBetween(20, sy, 652, sy);
      }

      this._backBtn = { x: 8, y: 470, w: 130, h: 20 };
      const bh = hit(this._backBtn, this.mouse.x, this.mouse.y);
      if (bh) this.hover = this._backBtn;
      drawButton(g, { ...this._backBtn, label: '<< BACK TO MAIN' }, bh, this.mouse.down && bh);
      this._txt('<< BACK TO MAIN', this._backBtn.x + this._backBtn.w / 2, this._backBtn.y + this._backBtn.h / 2,
        { size: 9, align: 'center', baseline: 'middle', color: bh ? '#eaf7ff' : C.cyan, spacing: 0.6 });
    }

    _drawMissionBg() {
      const g = this.gfx;
      // Real SWF mission-select background (dark teal wall + hatch panels).
      if (this.textures.exists('bg_menu')) {
        const im = this.add.image(0, 0, 'bg_menu').setOrigin(0, 0).setDepth(1);
        im.setDisplaySize(STAGE.W, STAGE.H);
        this.imgObjs.push(im);
      } else {
        g.fillGradientStyle(0x0d1a24, 0x0d1a24, 0x0a1520, 0x0a1520, 1);
        g.fillRect(0, 0, STAGE.W, STAGE.H);
        g.fillStyle(0x4fe3ff, 0.04);
        for (let i = 0; i < 200; i++) {
          const nx = (i * 137 + 43) % STAGE.W;
          const ny = (i * 211 + 71) % STAGE.H;
          g.fillRect(nx, ny, 2, 2);
        }
      }
      this._txt('PLEASE SELECT YOUR MISSION.', 336, 16, { size: 13, align: 'center', color: '#e8f4ff', spacing: 1.4, weight: '600' });
    }

    _drawPadlock(x, y) {
      const g = this.gfx;
      g.fillStyle(0xffd23f, 1);
      g.fillRect(x, y + 6, 14, 10);
      g.lineStyle(2.5, 0xffd23f, 1);
      g.beginPath();
      g.arc(x + 7, y + 6, 5, Math.PI, 0, false);
      g.strokePath();
      g.fillStyle(0x1a1a2e, 1);
      g.fillRect(x + 6, y + 9, 2, 4);
    }

    _drawHelp() {
      const g = this.gfx;
      // Real SWF help screen (fully illustrated).
      if (this.textures.exists('bg_help')) {
        const im = this.add.image(0, 0, 'bg_help').setOrigin(0, 0).setDepth(1);
        im.setDisplaySize(STAGE.W, STAGE.H);
        this.imgObjs.push(im);
        this._helpBack = { x: 256, y: 470, w: 160, h: 22 };
        const bh = hit(this._helpBack, this.mouse.x, this.mouse.y);
        if (bh) this.hover = this._helpBack;
        drawButton(g, { ...this._helpBack, label: '<< BACK' }, bh, this.mouse.down && bh);
        this._txt('<< BACK', this._helpBack.x + this._helpBack.w / 2, this._helpBack.y + this._helpBack.h / 2,
          { size: 9, align: 'center', baseline: 'middle', color: bh ? '#eaf7ff' : C.cyan, spacing: 0.6 });
        return;
      }

      g.fillStyle(0x0a0d11, 1);
      g.fillRect(0, 0, STAGE.W, STAGE.H);
      this._txt('HELP', 336, 22, { size: 16, align: 'center', color: C.cyan, spacing: 2, weight: '700' });

      const lines = [
        ['OBJECTIVE', 'Stop the alien waves from crossing the floor.'],
        ['', 'Each alien that reaches the exit costs health.'],
        ['', 'Survive every wave of the mission to win.'],
        ['', ''],
        ['BUILDING', 'Click a turret in the right-hand palette,'],
        ['', 'then click a free tile on the floor to build it.'],
        ['', 'Click a built turret to select it.'],
        ['', ''],
        ['UPGRADING', 'With a turret selected, press UPGRADE to buy'],
        ['', 'the next tier. Each tier raises damage, range'],
        ['', 'and adds splash, slow or paralyse effects.'],
        ['', 'SELL returns 75% of everything invested.'],
        ['', ''],
        ['TURRETS', 'VULCAN  - basic gun turret.'],
        ['PLASMA  - quick firing.'],
        ['SRM     - slow firing, damages an area.'],
        ['DCA     - only for flying aliens.'],
        ['FREEZE  - damages and slows aliens.'],
        ['SONIC   - area damage, chance to paralyse.'],
        ['', ''],
        ['CONTROLS', 'START / PAUSE toggles the wave clock.'],
        ['', 'SEND NEXT WAVE calls the next wave early.'],
        ['', 'MUTE toggles sound. QUIT returns to missions.'],
        ['', ''],
        ['CREDIT', 'This game is based on desktop tower defense'],
        ['', 'by Paul Preece. A special thank to him.']
      ];
      let y = 56;
      for (const [k, v] of lines) {
        if (k) this._txt(k, 60, y, { size: 9, color: C.gold, spacing: .8, weight: '600' });
        if (v) this._txt(v, 150, y, { size: 9, color: C.text, spacing: .5 });
        y += 15;
      }

      this._helpBack = { x: 336 - 80, y: 452, w: 160, h: 22 };
      const bh = hit(this._helpBack, this.mouse.x, this.mouse.y);
      if (bh) this.hover = this._helpBack;
      drawButton(g, { ...this._helpBack, label: '<< BACK TO MAIN' }, bh, this.mouse.down && bh);
      this._txt('<< BACK TO MAIN', this._helpBack.x + this._helpBack.w / 2, this._helpBack.y + this._helpBack.h / 2,
        { size: 9, align: 'center', baseline: 'middle', color: bh ? '#eaf7ff' : C.cyan, spacing: 0.6 });
    }

    // QUIT confirm overlay ("ARE YOU SURE ? YES / NO", original cid464).
    _drawQuit() {
      const g = this.gfxTop;
      g.fillStyle(0x04070a, 0.72);
      g.fillRect(0, 0, STAGE.W, STAGE.H);
      const pw = 240, ph = 108;
      const px = (STAGE.W - pw) / 2, py = (STAGE.H - ph) / 2;
      g.fillStyle(hexToNum(C.panelIn), 0.97);
      g.fillRect(px, py, pw, ph);
      g.lineStyle(1, hexToNum(C.panelLine), 1);
      g.strokeRect(px + .5, py + .5, pw - 1, ph - 1);
      this._txt('ARE YOU SURE ?', STAGE.W / 2, py + 26,
        { size: 12, align: 'center', color: C.cyan, spacing: 1.2, weight: '700' });
      this._yesBtn = { x: px + 40, y: py + 58, w: 70, h: 24 };
      this._noBtn = { x: px + pw - 110, y: py + 58, w: 70, h: 24 };
      const yh = hit(this._yesBtn, this.mouse.x, this.mouse.y);
      const nh = hit(this._noBtn, this.mouse.x, this.mouse.y);
      if (yh) this.hover = this._yesBtn;
      if (nh) this.hover = this._noBtn;
      drawButton(g, { ...this._yesBtn, label: 'YES' }, yh, this.mouse.down && yh);
      drawButton(g, { ...this._noBtn, label: 'NO' }, nh, this.mouse.down && nh);
      this._txt('YES', this._yesBtn.x + this._yesBtn.w / 2, this._yesBtn.y + this._yesBtn.h / 2,
        { size: 9, align: 'center', baseline: 'middle', color: yh ? '#eaf7ff' : C.cyan, spacing: .6 });
      this._txt('NO', this._noBtn.x + this._noBtn.w / 2, this._noBtn.y + this._noBtn.h / 2,
        { size: 9, align: 'center', baseline: 'middle', color: nh ? '#eaf7ff' : C.cyan, spacing: .6 });
    }

    _drawResult() {
      const g = this.gfx;
      g.fillStyle(0x04070a, 0.82);
      g.fillRect(0, 0, STAGE.W, STAGE.H);

      const won = this.result === 'win';
      this._txt(won ? 'CONGRATULATION' : 'MISSION FAILED', 336, 150, {
        size: 26, align: 'center',
        color: won ? '#7dff6a' : C.damage, spacing: 2, weight: '700'
      });
      this._txt(this.mission.title.toUpperCase(), 336, 196, { size: 11, align: 'center', color: C.textDim, spacing: 1.2 });
      this._txt('SCORE', 336, 228, { size: 9, align: 'center', color: C.textDim, spacing: 1 });
      this._txt(String(this.score), 336, 244, { size: 22, align: 'center', color: C.gold, spacing: 1.5, weight: '700' });

      this._resBtns = [
        { id: 'retry', label: 'RETRY',  x: 336 - 130, y: 300, w: 120, h: 24 },
        { id: 'menu',  label: '-MAIN MENU-', x: 336 + 10, y: 300, w: 120, h: 24 }
      ];
      for (const b of this._resBtns) {
        const h = hit(b, this.mouse.x, this.mouse.y);
        if (h) this.hover = b;
        drawButton(g, b, h, this.mouse.down && h);
        this._txt(b.label, b.x + b.w / 2, b.y + b.h / 2,
          { size: 9, align: 'center', baseline: 'middle', color: h ? '#eaf7ff' : C.cyan, spacing: 0.6 });
      }
    }

    _drawPlay() {
      const g = this.gfx;
      const gb = this.gfxBack;
      gb.fillStyle(0x0a0d11, 1);
      gb.fillRect(0, 0, STAGE.W, STAGE.H);

      // map art: the bitmap content sits at x28..671, y24..348 inside its
      // 672x504 PNG; MAP_OFFSET positions it so the floor lands on FIELD.
      if (this.textures.exists(this.mission.map)) {
        const im = this.add.image(MAP_OFFSET.dx, MAP_OFFSET.dy, this.mission.map).setOrigin(0, 0).setDepth(1);
        im.setDisplaySize(STAGE.W, STAGE.H);
        this.imgObjs.push(im);
      }

      this._drawGrid();
      for (const tw of this.towers) this._drawTower(tw);
      for (const e of this.enemies) this._drawEnemy(e);
      for (const s of this.shots) this._drawShot(s);
      for (const f of this.fx) this._drawFx(f);

      if (this.selected) {
        const tier = this.selected.def.tiers[this.selected.level];
        const gt = this.gfxTop;
        gt.lineStyle(1.5, hexToNum(C.range), 1);
        gt.strokeCircle(this.selected.x, this.selected.y, tier.range);
      }

      this._drawChrome();
    }

    _drawGrid() {
      const g = this.gfxMid;
      // Placement preview (original HELP): green box = placeable, red = not.
      if (!this.paletteSel) return;
      const c = this.cellOf(this.mouse.x, this.mouse.y);
      if (!c) return;
      const a = this.snapCell(c.gx, c.gy, this.mouse.x, this.mouse.y);
      const ok = this.buildable(a.gx, a.gy);
      const x = GRID.ox + a.gx * GRID.cell, y = GRID.oy + a.gy * GRID.cell;
      const s = GRID.cell * 2;
      g.fillStyle(ok ? 0x7dff6a : 0xff1010, ok ? 0.22 : 0.31);
      g.fillRect(x + 1, y + 1, s - 2, s - 2);
      g.lineStyle(2, ok ? hexToNum('#7dff6a') : hexToNum('#ff1010'), 1);
      g.strokeRect(x + 1, y + 1, s - 2, s - 2);
    }

    _drawTower(tw) {
      const g = this.gfxMid;
      const sel = tw === this.selected;
      // 2x2 SMALL tiles = 32px. The original (HELP frame crop) draws the
      // turret photo sprite itself on the floor, rotated so the muzzle faces
      // the target; the sprites default to muzzle-up, hence +90deg.
      const s = GRID.cell * 2;
      if (this.textures.exists(tw.def.icon)) {
        const im = this.add.image(tw.x, tw.y, tw.def.icon).setDepth(3);
        im.setDisplaySize(s, s);
        im.setRotation(tw.angle + Math.PI / 2);
        this.imgObjs.push(im);
      }
      if (sel) {
        g.lineStyle(1.5, hexToNum(C.sel), 1);
        g.strokeRect(tw.x - s / 2 + .5, tw.y - s / 2 + .5, s - 1, s - 1);
      }
    }

    _drawEnemy(e) {
      const g = this.gfxTop;
      const s = e.scale;
      const w = ALIEN_SHEET.cw * s, h = ALIEN_SHEET.ch * s;
      // Hit shake: +-1px per frame while the shake timer runs.
      const sx = e.shakeT > 0 ? ((Math.random() * 3) | 0) - 1 : 0;
      const sy = e.shakeT > 0 ? ((Math.random() * 3) | 0) - 1 : 0;
      const ex = e.x + sx, ey = e.y + sy;

      if (this.textures.exists('aliens')) {
        const im = this.add.image(ex, ey, 'aliens').setDepth(3);
        im.setDisplaySize(ALIEN_SHEET.cw * 16, ALIEN_SHEET.ch * 3);
        im.setCrop(e.species.col * ALIEN_SHEET.cw, e.frame * ALIEN_SHEET.ch, ALIEN_SHEET.cw, ALIEN_SHEET.ch);
        im.setScale(s);
        im.setRotation((e.angle - 90) * Math.PI / 180);
        this.imgObjs.push(im);
      }

      if (e.slowT > 0) {
        g.fillStyle(0x78dcff, 0.30);
        g.fillRect(ex - w / 2, ey - h / 2, w, h);
      }

      // hp bar: original _width = hp/maxHp * 15 px (Creep.pcode:2560-2578).
      if (e.hp < e.maxHp) {
        const bw = 15;
        const ratio = Math.max(0, e.hp / e.maxHp);
        g.fillStyle(0x000000, 0.7);
        g.fillRect(ex - bw / 2, ey - h / 2 - 5, bw, 3);
        const col = ratio > .5 ? C.health : (ratio > .25 ? C.gold : C.damage);
        g.fillStyle(hexToNum(col), 1);
        g.fillRect(ex - bw / 2, ey - h / 2 - 5, bw * ratio, 3);
      }
    }

    _drawShot(s) {
      const g = this.gfxTop;
      const size = s.kind === 'splash' ? 22 : 14;
      g.fillStyle(0x4fe3ff, 0.8);
      g.fillCircle(s.x, s.y, size / 2);
    }

    _drawFx(f) {
      const g = this.gfxTop;
      const k = f.t / f.life;
      // Gold popup "+N $" rising off a kill (FX clip aso#99056).
      if (f.kind === 'gold') {
        const a = Math.max(0, 1 - k);
        // Per-frame text, recycled by the textObjs destroy pool (line ~830).
        const t = this.add.text(f.x, f.y - (1 - a) * 10, f.text,
          { fontFamily: 'monospace', fontSize: '8px', color: '#ffd23f' }).setOrigin(0.5).setDepth(7);
        t.setAlpha(a);
        this.textObjs.push(t);
        return;
      }
      if (f.kind === 'beam') {
        g.lineStyle(2.5, 0x8ef0ff, 1 - k);
        g.beginPath(); g.moveTo(f.x1, f.y1); g.lineTo(f.x2, f.y2); g.strokePath();
        g.lineStyle(1, 0xffffff, (1 - k) * 0.9);
        g.beginPath(); g.moveTo(f.x1, f.y1); g.lineTo(f.x2, f.y2); g.strokePath();
        return;
      }
      const base = f.kind === 'splat' ? 46 : (f.kind === 'sun' ? 40 : 30);
      const size = base * (f.scale || 1) * (0.5 + k * 0.9);
      g.fillStyle(f.kind === 'splat' ? 0xff5a4a : (f.kind === 'sun' ? 0xffd23f : 0x7dff6a), (1 - k * 0.85));
      g.fillCircle(f.x, f.y, size / 2);
    }

    _drawChrome() {
      const g = this.gfx;
      const chrome = this.textures.exists('hud_chrome');

      // ---- metal frame over the map art ----
      // Prefer the real SWF HUD chrome (334.png): exact panel bezels, palette
      // frames, stats panels, TIME/LEVEL boxes, button recesses, rivets.
      if (chrome) {
        const im = this.add.image(0, 0, 'hud_chrome').setOrigin(0, 0).setDepth(5);
        im.setDisplaySize(STAGE.W, STAGE.H);
        this.imgObjs.push(im);
      } else {
        g.fillStyle(0x0c1014, 0.94);
        g.fillRect(0, 0, STAGE.W, 40);
        g.fillRect(396, 40, STAGE.W - 396, STAGE.H - 40);
        g.fillRect(0, 388, 396, STAGE.H - 388);
        g.lineStyle(1, 0x4b5765, 1);
        g.beginPath();
        g.moveTo(0, 40.5); g.lineTo(STAGE.W, 40.5);
        g.moveTo(396.5, 40); g.lineTo(396.5, STAGE.H);
        g.moveTo(0, 388.5); g.lineTo(396, 388.5);
        g.strokePath();
      }

      // ---- top HUD ----
      drawPanel(g, L.hudHealthLabel.x, L.hudHealthLabel.y, L.hudHealthLabel.w, L.hudHealthLabel.h);
      this._txt('HEALTH:', L.hudHealthLabel.x + 7, L.hudHealthLabel.y + L.hudHealthLabel.h / 2,
        { size: 8, baseline: 'middle', color: C.cyan, spacing: .6 });
      drawHealthBar(g, L.hudHealthBar.x, L.hudHealthBar.y, L.hudHealthBar.w, L.hudHealthBar.h,
        this.maxHealth ? this.health / this.maxHealth : 1);

      drawReadout(g, L.hudGold.x, L.hudGold.y, L.hudGold.w, L.hudGold.h);
      this._txt('GOLD:', L.hudGold.x + 6, L.hudGold.y + L.hudGold.h / 2, { size: 8, color: C.textDim, baseline: 'middle', spacing: .5 });
      this._txt(String(this.gold), L.hudGold.x + L.hudGold.w - 8, L.hudGold.y + L.hudGold.h / 2, { size: 10, color: C.gold, align: 'right', baseline: 'middle', spacing: .4 });

      drawReadout(g, L.hudScore.x, L.hudScore.y, L.hudScore.w, L.hudScore.h);
      this._txt('SCORE:', L.hudScore.x + 6, L.hudScore.y + L.hudScore.h / 2, { size: 8, color: C.textDim, baseline: 'middle', spacing: .5 });
      this._txt(String(this.score), L.hudScore.x + L.hudScore.w - 8, L.hudScore.y + L.hudScore.h / 2, { size: 10, color: C.cyan, align: 'right', baseline: 'middle', spacing: .4 });

      const qh = hit(L.quit, this.mouse.x, this.mouse.y);
      if (qh) this.hover = L.quit;
      drawButton(g, { ...L.quit, label: 'QUIT' }, qh, this.mouse.down && qh);
      this._txt('QUIT', L.quit.x + L.quit.w / 2, L.quit.y + L.quit.h / 2,
        { size: 9, align: 'center', baseline: 'middle', color: qh ? '#eaf7ff' : C.cyan, spacing: 0.6 });

      // palette
      // The chrome image already draws the 6 tile frames + turret photos +
      // labels. Only draw selection/hover highlight and the cost line.
      if (!chrome) drawPanel(g, L.palette.x, L.palette.y, L.palette.w, L.palette.h);
      TOWERS.forEach((def, i) => {
        const r = tileRect(i);
        const h = hit(r, this.mouse.x, this.mouse.y);
        if (h) this.hover = r;
        const sel = this.paletteSel === def;
        const afford = this.gold >= def.tiers[0].cost;

        if (chrome) {
          // Affordable = bright derived tile; unaffordable = the dark tur_*
          // photo tile (user-confirmed bright/dim affordability states).
          const tkey = 'tur_' + def.icon.split('_')[1];
          const lightKey = this._lightTile(def);
          if (lightKey && this.textures.exists(tkey)) {
            const im = this.add.image(r.x + r.w / 2, r.y + r.h / 2, afford ? lightKey : tkey).setDepth(5);
            im.setDisplaySize(r.w, r.h);
            this.imgObjs.push(im);
          } else if (!afford) {
            g.fillStyle(0x06090c, 0.5); g.fillRect(r.x, r.y, r.w, r.h);
          }
          if (sel) { g.lineStyle(2, hexToNum(C.cyan), 1); g.strokeRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2); }
          else if (h) { g.lineStyle(1, 0x7d8b9a, 1); g.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1); }
        } else {
          drawPanel(g, r.x, r.y, r.w, r.h, {
            fill: sel ? C.panelIn : C.panelIn,
            line: sel ? C.cyan : (h ? '#5d6b7a' : '#39424c')
          });
          if (this.textures.exists(def.icon)) {
            const im = this.add.image(r.x + 4 + 16, r.y + r.h / 2, def.icon).setDepth(5);
            im.setDisplaySize(32, 32);
            if (!afford) im.setAlpha(0.42);
            this.imgObjs.push(im);
          }
          const [w1, w2] = def.label.split(' ');
          const lx = r.x + 40;
          this._txt(w1, lx, r.y + 10, { size: 7, color: afford ? C.text : C.disabled, spacing: .2 });
          this._txt(w2, lx, r.y + 19, { size: 7, color: afford ? C.text : C.disabled, spacing: .2 });
        }
        // cost line (drawn in both modes, below the tile)
        // The original palette shows NO cost numbers under the tiles - the
      // cost lives in the stats/upgrade panel when a tower is selected.
      });

      // stats panel
      // The chrome image already draws both panel bezels + the cyan X.
      const showDef = this.selected ? this.selected.def : (this.paletteSel || null);
      const showTier = this.selected ? this.selected.level : 0;
      if (!chrome) {
        drawPanel(g, L.stats.x, L.stats.y, L.stats.w, L.stats.h);
        const cx = L.stats.x + L.stats.w - 18, cy = L.stats.y + 4;
        g.lineStyle(1.4, hexToNum(C.cyan), 1);
        g.beginPath();
        g.moveTo(cx, cy); g.lineTo(cx + 9, cy + 9);
        g.moveTo(cx + 9, cy); g.lineTo(cx, cy + 9);
        g.strokePath();
      }

      if (showDef) {
        const t = showDef.tiers[showTier];
        this._txt(t.name, L.stats.x + L.stats.w / 2, L.stats.y + 14,
          { size: 9, align: 'center', color: C.cyan, spacing: .8, weight: '600' });
        this._txt(t.desc, L.stats.x + 8, L.stats.y + 30, { size: 8, color: C.text, spacing: .3 });

        // Baked label rows in 334.png: COST y260, RANGE y280, SPEED y290,
        // DAMAGE y302.
        const rows = [
          ['COST:',   t.cost + ' S', C.gold, 78],
          ['RANGE:',  String(t.range), C.cyan, 98],
          ['SPEED:',  rateLabel(t.interval), C.cyan, 108],
          ['DAMAGE:', String(t.damage), C.damage, 120]
        ];
        for (const [k, v, col, dy] of rows) {
          const y = L.stats.y + dy;
          if (chrome) {
            this._txt(v, L.stats.x + L.stats.w - 10, y, { size: 8, align: 'right', color: col, spacing: .5 });
          } else {
            this._txt(k, L.stats.x + 10, y, { size: 8, color: C.textDim, spacing: .5 });
            this._txt(v, L.stats.x + L.stats.w - 10, y, { size: 8, align: 'right', color: col, spacing: .5 });
            g.lineStyle(1, 0x5a6978, 0.30);
            g.beginPath();
            g.moveTo(L.stats.x + 8, y + 12.5); g.lineTo(L.stats.x + L.stats.w - 8, y + 12.5);
            g.strokePath();
          }
        }

        // SELL sits on the baked recess y311-328.
        if (this.selected) {
          const val = Math.floor(this.selected.invested * SELL_RATIO);
          this._sellBtn = { x: 495, y: 311, w: 158, h: 18 };
          const sh = hit(this._sellBtn, this.mouse.x, this.mouse.y);
          if (sh) this.hover = this._sellBtn;
          if (chrome) {
            if (sh) { g.fillStyle(0x4fe3ff, 0.12); g.fillRect(495, 311, 158, 18); }
            this._txt('SELL  ' + val + ' S', 495 + 79, 311 + 9,
              { size: 9, align: 'center', baseline: 'middle', color: sh ? '#eafcff' : C.cyan, spacing: 0.6 });
          } else {
            drawButton(g, { ...this._sellBtn, label: 'SELL  ' + val + ' S' }, sh, this.mouse.down && sh);
            this._txt('SELL  ' + val + ' S', this._sellBtn.x + this._sellBtn.w / 2, this._sellBtn.y + this._sellBtn.h / 2,
              { size: 9, align: 'center', baseline: 'middle', color: sh ? '#eaf7ff' : C.cyan, spacing: 0.6 });
          }
        }
      }

      // upgrade panel
      if (!chrome) drawPanel(g, L.upgrade.x, L.upgrade.y, L.upgrade.w, L.upgrade.h);
      if (this.selected) {
        const next = this.selected.level + 1;
        if (next < this.selected.def.tiers.length) {
          const nt = this.selected.def.tiers[next];
          this._txt(nt.name, L.upgrade.x + L.upgrade.w / 2, L.upgrade.y + 12,
            { size: 9, align: 'center', color: C.cyan, spacing: .8, weight: '600' });
          this._txt(nt.desc, L.upgrade.x + 8, L.upgrade.y + 26, { size: 8, color: C.text, spacing: .3 });
          // Baked label rows in 334.png: COST y396, RANGE y416, SPEED y428,
          // DAMAGE y439.
          const rows = [
            ['COST:',   nt.cost + ' S', C.gold, 74],
            ['RANGE:',  String(nt.range), C.cyan, 94],
            ['SPEED:',  rateLabel(nt.interval), C.cyan, 106],
            ['DAMAGE:', String(nt.damage), C.damage, 117]
          ];
          for (const [k, v, col, dy] of rows) {
            const y = L.upgrade.y + dy;
            if (chrome) {
              this._txt(v, L.upgrade.x + L.upgrade.w - 10, y, { size: 8, align: 'right', color: col, spacing: .5 });
            } else {
              this._txt(k, L.upgrade.x + 10, y, { size: 8, color: C.textDim, spacing: .5 });
              this._txt(v, L.upgrade.x + L.upgrade.w - 10, y, { size: 8, align: 'right', color: col, spacing: .5 });
            }
          }
          // UPGRADE sits on the baked recess y448-465.
          this._upgBtn = { x: 495, y: 448, w: 158, h: 18 };
          const afford = this.gold >= nt.cost;
          const uh = hit(this._upgBtn, this.mouse.x, this.mouse.y) && afford;
          if (uh) this.hover = this._upgBtn;
          if (chrome) {
            if (uh) { g.fillStyle(0x4fe3ff, 0.12); g.fillRect(495, 448, 158, 18); }
            this._txt('UPGRADE', 495 + 79, 448 + 9,
              { size: 9, align: 'center', baseline: 'middle', color: afford ? (uh ? '#eafcff' : C.cyan) : C.disabled, spacing: 0.6 });
          } else {
            drawButton(g, { ...this._upgBtn, label: 'UPGRADE', disabled: !afford }, uh, this.mouse.down && uh);
            this._txt('UPGRADE', this._upgBtn.x + this._upgBtn.w / 2, this._upgBtn.y + this._upgBtn.h / 2,
              { size: 9, align: 'center', baseline: 'middle', color: afford ? (uh ? '#eaf7ff' : C.cyan) : C.disabled, spacing: 0.6 });
          }
        } else {
          this._txt('MAX LEVEL', L.upgrade.x + L.upgrade.w / 2, L.upgrade.y + L.upgrade.h / 2,
            { size: 10, align: 'center', baseline: 'middle', color: C.gold, spacing: 1.2, weight: '600' });
          this._upgBtn = null;
        }
      } else {
        this._upgBtn = null;
        if (!chrome) {
          this._txt('SELECT A TURRET', L.upgrade.x + L.upgrade.w / 2, L.upgrade.y + L.upgrade.h / 2,
            { size: 9, align: 'center', baseline: 'middle', color: C.disabled, spacing: 1 });
        }
      }

      // bottom HUD
      drawReadout(g, L.time.x, L.time.y, L.time.w, L.time.h);
      this._txt('TIME:', L.time.x + 6, L.time.y + L.time.h / 2, { size: 8, color: C.textDim, baseline: 'middle', spacing: .5 });
      this._txt(String(Math.floor(this.elapsed)), L.time.x + L.time.w - 8, L.time.y + L.time.h / 2, { size: 10, color: C.text, align: 'right', baseline: 'middle', spacing: .4 });

      drawReadout(g, L.level.x, L.level.y, L.level.w, L.level.h);
      this._txt('LEVEL:', L.level.x + 6, L.level.y + L.level.h / 2, { size: 8, color: C.textDim, baseline: 'middle', spacing: .5 });
      this._txt(String(this.waveStarted ? this.waveIndex + 1 : 0), L.level.x + L.level.w - 8, L.level.y + L.level.h / 2, { size: 10, color: C.cyan, align: 'right', baseline: 'middle', spacing: .4 });

      const startLabel = !this.waveActive ? 'START'
        : (this.paused ? 'RESUME' : 'PAUSE');
      const sh = hit(L.start, this.mouse.x, this.mouse.y);
      if (sh) this.hover = L.start;
      drawButton(g, { ...L.start, label: startLabel }, sh, this.mouse.down && sh);
      this._txt(startLabel, L.start.x + L.start.w / 2, L.start.y + L.start.h / 2,
        { size: 9, align: 'center', baseline: 'middle', color: sh ? '#eaf7ff' : C.cyan, spacing: 0.6 });

      const nwActive = !this.waveActive;
      const nh = hit(L.nextWave, this.mouse.x, this.mouse.y) && nwActive;
      if (nh) this.hover = L.nextWave;
      drawButton(g, { ...L.nextWave, label: 'SEND NEXT WAVE', disabled: !nwActive }, nh, this.mouse.down && nh);
      this._txt('SEND NEXT WAVE', L.nextWave.x + L.nextWave.w / 2, L.nextWave.y + L.nextWave.h / 2,
        { size: 9, align: 'center', baseline: 'middle', color: nwActive ? (nh ? '#eaf7ff' : C.cyan) : C.disabled, spacing: 0.6 });

      const mh = hit(L.mute, this.mouse.x, this.mouse.y);
      if (mh) this.hover = L.mute;
      drawButton(g, { ...L.mute, label: this.muted ? 'UNMUTE' : 'MUTE' }, mh, this.mouse.down && mh);
      this._txt(this.muted ? 'UNMUTE' : 'MUTE', L.mute.x + L.mute.w / 2, L.mute.y + L.mute.h / 2,
        { size: 9, align: 'center', baseline: 'middle', color: mh ? '#eaf7ff' : C.cyan, spacing: 0.6 });

      // Banner slot. Idle = the original's squad ad band; during an active
      // wave the slot shows the wave/boss indicator instead (our addition).
      if (this.pendingWave && this.waveActive) {
        drawPanel(g, L.banner.x, L.banner.y, L.banner.w - 44, 26, { fill: C.panelIn });
        const label = 'WAVE ' + (this.waveIndex + 1) + '/' + this.mission.waves;
        this._txt(label, L.banner.x + (L.banner.w - 44) / 2, L.banner.y + 13,
          { size: 9, align: 'center', baseline: 'middle',
            color: this.pendingWave.boss ? C.damage : C.cyan, spacing: .8, weight: '600' });
      } else {
        g.fillStyle(0x040609, 0.96); g.fillRect(L.banner.x, L.banner.y, L.banner.w - 44, 26);
        const bcx = L.banner.x + (L.banner.w - 44) / 2;
        this._txt('ONLINE GAME SQUAD', bcx, L.banner.y + 9,
          { size: 10, align: 'center', baseline: 'middle', color: '#e84830', spacing: 1, weight: '700' });
        this._txt('Explore the free online game galaxy', bcx, L.banner.y + 20,
          { size: 7, align: 'center', baseline: 'middle', color: '#d8c22a', spacing: .4 });
      }
    }

    // Light palette-tile composite (original: #a9a9a9 photo bg + black turret
    // silhouette + black label), derived from the dark tur_* crop: silhouette
    // = luminance < 70, label = luminance > 120 below y34. Cached as texture.
    _lightTile(def) {
      const key = 'tur_' + def.icon.split('_')[1];
      const tex = 'light_' + key;
      if (this.textures.exists(tex)) return tex;
      if (!this.textures.exists(key)) return null;
      const srcImg = this.textures.get(key).getSourceImage();
      const sw = srcImg.width, sh = srcImg.height;
      const c = document.createElement('canvas');
      c.width = sw; c.height = sh;
      const x = c.getContext('2d', { willReadFrequently: true });
      x.drawImage(srcImg, 0, 0);
      const d = x.getImageData(0, 0, sw, sh);
      for (let i = 0; i < d.data.length; i += 4) {
        const L = (d.data[i] + d.data[i + 1] + d.data[i + 2]) / 3;
        const py = ((i / 4) / sw) | 0;
        const ink = L < 70 || (L > 120 && py >= 34);
        const v = ink ? 20 : 169;
        d.data[i] = v; d.data[i + 1] = v; d.data[i + 2] = v; d.data[i + 3] = 255;
      }
      x.putImageData(d, 0, 0);
      this.textures.addCanvas(tex, c);
      return tex;
    }
  }

  global.PhaserGame = MainScene;
})(window);