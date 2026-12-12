/* game.js -Xeno Tactic engine: screens, entities, waves, economy. */
(function (global) {
  'use strict';

  const { STAGE, FIELD, GRID, MAP_OFFSET, TOWERS, MISSIONS, ALIEN_SHEET, PATHS, ROUTES, SELL_RATIO, buildWave, ECONOMY, MOVE_PXPS, rateLabel } = global.Data;
  const { C, text, textWidth, panel, button, hit, healthBar, readout } = global.UI;

  // ── layout rectangles (measured against the original screenshots) ────────
  const L = {
    // top HUD (measured from 334.png chrome: HEALTH label 16-58, bar 70-188,
    // GOLD 211+, SCORE 343+, QUIT 621-665)
    hudHealthLabel: { x: 14,  y: 13,  w: 48,  h: 12 },
    hudHealthBar:   { x: 68,  y: 12,  w: 122, h: 14 },
    hudGold:        { x: 205, y: 13,  w: 100, h: 14 },
    hudScore:       { x: 337, y: 13,  w: 78,  h: 14 },
    quit:           { x: 618, y: 4,   w: 50,  h: 16 },
    // right column (measured: palette tiles x488-655 y45-168,
    // stats panel 487-655 y182-320, upgrade panel y322-460)
    palette:        { x: 487, y: 44,  w: 168, h: 126 },
    stats:          { x: 487, y: 182, w: 168, h: 138 },
    upgrade:        { x: 487, y: 322, w: 168, h: 138 },
    // bottom (measured against the original Ruffle render: TIME/LEVEL bezels
    // sit at y436-458, button row y470-494, squad banner y464-504)
    time:           { x: 22,  y: 438, w: 118, h: 18 },
    level:          { x: 400, y: 440, w: 58,  h: 18 },
    start:          { x: 18,  y: 470, w: 50,  h: 24 },
    nextWave:       { x: 90,  y: 470, w: 130, h: 24 },
    banner:         { x: 226, y: 464, w: 240, h: 40 },
    mute:           { x: 610, y: 468, w: 50,  h: 24 },
  };

  // Palette tile geometry: 3 columns x 2 rows.
  // Measured from 334.png: tiles at x 488/545/601 (57px pitch), y 58/113 (55px pitch),
  // each tile ~54x52 including its photo + label.
  const TILE = { w: 54, h: 52, gx: 3, gy: 3 };
  function tileRect(i) {
    const col = i % 3, row = Math.floor(i / 3);
    return {
      x: 488 + col * (TILE.w + TILE.gx),
      y: 58 + row * (TILE.h + TILE.gy),
      w: TILE.w, h: TILE.h
    };
  }

  // ── persistence (SharedObject -> localStorage) ───────────────────────────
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

  // ── Game ─────────────────────────────────────────────────────────────────
  class Game {
    constructor(canvas, assets) {
      this.cv = canvas;
      this.ctx = canvas.getContext('2d');
      this.A = assets;
      this.save = loadSave();

      this.screen = 'title';   // title | missions | help | play | result
      this.muted = false;
      this.mouse = { x: -1, y: -1, down: false };
      this.hover = null;

      this.t = 0;              // seconds
      this.last = 0;
      this.acc = 0;

      this._bindInput();
      this._initAudio();
    }

    // ── audio ──────────────────────────────────────────────────────────────
    // Chrome caps WebMediaPlayer instances, so each sfx keeps a small ring of
    // reusable Audio elements instead of cloning on every shot.
    _initAudio() {
      const A = this.A.audio;
      this.music = A.music;
      if (this.music) { this.music.loop = true; this.music.volume = 0.45; }
      this.sfxPool = {};
      for (const k of ['click', 'beep', 'splat', 'pop', 'thunk', 'short', 'ui', 'ui2', 'tick']) {
        if (!A[k]) continue;
        this.sfxPool[k] = { src: A[k], ring: [], idx: 0 };
      }
    }
    play(name, vol = 0.5) {
      if (this.muted) return;
      const p = this.sfxPool[name];
      if (!p) return;
      // reuse a finished element from the ring, else grow it (capped at 6)
      let el = null;
      for (const cand of p.ring) {
        if (cand.paused || cand.ended) { el = cand; break; }
      }
      if (!el) {
        if (p.ring.length >= 6) return; // all busy -drop this one
        el = p.src.cloneNode();
        p.ring.push(el);
      }
      el.volume = vol;
      el.currentTime = 0;
      el.play().catch(() => {});
    }
    startMusic() {
      if (this.muted || !this.music || this._musicOn) return;
      this._musicOn = true;
      this.music.play().catch(() => {});
    }
    setMuted(m) {
      this.muted = m;
      if (m) { if (this.music) this.music.pause(); }
      else this.startMusic();
    }

    // ── input ──────────────────────────────────────────────────────────────
    _bindInput() {
      const cv = this.cv;
      const pos = (e) => {
        const r = cv.getBoundingClientRect();
        return {
          x: (e.clientX - r.left) * (STAGE.W / r.width),
          y: (e.clientY - r.top) * (STAGE.H / r.height)
        };
      };
      cv.addEventListener('mousemove', (e) => {
        const p = pos(e); this.mouse.x = p.x; this.mouse.y = p.y;
      });
      cv.addEventListener('mouseleave', () => { this.mouse.x = -1; this.mouse.y = -1; });
      cv.addEventListener('mousedown', () => { this.mouse.down = true; });
      cv.addEventListener('mouseup', () => { this.mouse.down = false; });
      cv.addEventListener('click', (e) => {
        const p = pos(e);
        this.onClick(p.x, p.y);
      });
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
      this.selected = null;      // placed tower selected
      this.paletteSel = null;    // tower type chosen for building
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
    // The original builds each alien's route with a grid path finder that
    // checks a per-cell flag, so towers placed on the floor force detours.
    // We replicate that: BFS over the 26x20 small-tile buildable grid between
    // spawn/exit rows, blocked by tower cells, recomputed on every build/sell.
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

    // BFS from (sx,sy) to (gx,gy); returns the cell chain inclusive, or null.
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

    // Drop collinear interior waypoints so enemies walk straight runs.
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
      if (!chain) return [spawn, exit]; // fully walled: walk straight through
      const pts = [spawn];
      for (const [cx, cy] of chain) pts.push(this._cellCenter(cx, cy));
      pts.push(exit);
      return this._mergePts(pts);
    }

    _buildRoutes() {
      const blocked = this._blockedSet();
      return this.routes.map((spec, ri) => this._routeFor(spec, blocked, ri));
    }

    // Re-route after a build/sell: fresh spawn paths + live aliens detour
    // from their current position (flying aliens ignore obstacles).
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
    update(dt) {
      this.t += dt;
      if (this.screen !== 'play' || this.paused) return;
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
      // Per-enemy jitter: the original adds aso#25667/aso#57004 (random ±)
      // to the waypoint target so enemies don't all walk the same line.
      // Original jitter: ToInteger(random * A/2 - A/4) = [-A/4, +A/4) px
      // (A = 32 tile) -> [-8, +8) (Creep.pcode:1427-1458).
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
      // Fixed 32 fps timestep (dt = 1/32 s). The original Creep.pcode moves
      // each alien toward its current waypoint at a per-species pace with
      // atan2 rotation and an integer snap on arrival. We use a constant
      // speed (species.speed * MOVE_PXPS px/s) instead of an exponential
      // ease, which matched the original's crawl; freeze/slow scales it.
      for (const e of this.enemies) {
        if (e.dead) continue;

        // Current waypoint target (with per-enemy jitter offset).
        // e.seg is the index of the NEXT waypoint to reach.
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

          // Rotation: the original turns the body toward the travel angle at
          // 15 degrees per frame (Creep.pcode:2226-2275).
          const ang = Math.round(Math.atan2(dx, dy) * 180 / Math.PI);
          let diff = ang - e.angle;
          while (diff > 180) diff -= 360;
          while (diff < -180) diff += 360;
          const turn = Math.min(15, Math.abs(diff));
          e.angle += (diff < 0 ? -turn : turn);
        } else {
          // Arrived at waypoint: snap to integer, advance to next.
          e.x = Math.round(tx);
          e.y = Math.round(ty);
          e.seg++;
          e.segT = 0;

          if (e.seg >= e.path.length) {
            // Reached the end - enemy escapes. Original: health Decrement by 1
            // per leak (function aso#90283 in aso#57425 p-code).
            e.dead = true;
            this.health -= 1;
            this.play('thunk', 0.5);
            if (this.health <= 0) { this.health = 0; this._finish(false); }
            continue;
          }

          // Set angle for the new segment direction.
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
        // per-creep assignment; the release site is not in the p-code, so we
        // release on death or on leaving the holder's range). DCA only hits
        // flying aliens. Rotation is set straight at the target (no lerp).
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
      // Original (aso#57425:1225-1272): non-DCA turrets fire a 4-point volley
      // from +-7px muzzle offsets; DCA fires single shots. Bullets travel at
      // a constant 10 px/frame = 320 px/s at 32 fps (aso#42663:304-334).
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
            // Sonic's paral%: chance to paralyze on hit (Creep consumes
            // aso#71637; stun length inferred as 1 s).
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
      if (hit(L.back || {}, mx, my) && this._backBtn && hit(this._backBtn, mx, my)) {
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
      // QUIT
      if (hit(L.quit, mx, my)) { this.play('click', 0.4); this.confirmQuit = true; return; }
      // MUTE
      if (hit(L.mute, mx, my)) { this.setMuted(!this.muted); return; }
      // START / PAUSE
      if (hit(L.start, mx, my)) {
        this.pressStart();
        this.play('click', 0.4);
        return;
      }
      // SEND NEXT WAVE (only when idle) - the queue is pre-built by
      // _endWave, so this just releases it.
      if (hit(L.nextWave, mx, my) && !this.waveActive) {
        this.pressStart();
        this.play('beep', 0.5);
        return;
      }
      // palette
      for (let i = 0; i < TOWERS.length; i++) {
        if (hit(tileRect(i), mx, my)) {
          this.paletteSel = (this.paletteSel === TOWERS[i]) ? null : TOWERS[i];
          this.selected = null;
          this.play('click', 0.35);
          return;
        }
      }
      // upgrade
      if (this._upgBtn && hit(this._upgBtn, mx, my)) { this.upgradeSelected(); return; }
      // sell
      if (this._sellBtn && hit(this._sellBtn, mx, my)) { this.sellSelected(); return; }
      // field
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
    render() {
      const ctx = this.ctx;
      ctx.clearRect(0, 0, STAGE.W, STAGE.H);
      ctx.imageSmoothingEnabled = false;

      switch (this.screen) {
        case 'title':    this._drawTitle(ctx); break;
        case 'missions': this._drawMissions(ctx); break;
        case 'help':     this._drawHelp(ctx); break;
        case 'play':     this._drawPlay(ctx); if (this.confirmQuit) this._drawQuit(ctx); break;
        case 'result':   this._drawPlay(ctx); this._drawResult(ctx); break;
      }

      // cursor
      this.cv.style.cursor = this.hover ? 'pointer' : 'default';
    }

    _drawTitle(ctx) {
      const A = this.A.images;
      // Real SWF title background (shape 293: XENO TACTIC logo + blue turret ship)
      const bg = A.bg_title;
      if (bg) {
        ctx.drawImage(bg, 0, 0, STAGE.W, STAGE.H);
      } else {
        ctx.fillStyle = '#05080a';
        ctx.fillRect(0, 0, STAGE.W, STAGE.H);
        const g = ctx.createRadialGradient(336, 150, 20, 336, 170, 300);
        g.addColorStop(0, 'rgba(60,190,200,.30)');
        g.addColorStop(.5, 'rgba(20,90,105,.14)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, STAGE.W, STAGE.H);
        text(ctx, 'X E N O', 336, 96, { size: 46, align: 'center', color: '#eaf6ff', spacing: 3, weight: '700', shadow: 'rgba(80,220,235,.55)' });
        text(ctx, 'T A C T I C', 336, 148, { size: 46, align: 'center', color: '#eaf6ff', spacing: 3, weight: '700', shadow: 'rgba(80,220,235,.55)' });
      }

      // menu (positioned over the ship, matching the original)
      this._titleButtons = [
        { id: 'start', label: 'START',       x: 336 - 70, y: 262, w: 140, h: 20 },
        { id: 'help',  label: 'HELP',        x: 336 - 70, y: 292, w: 140, h: 20 },
        { id: 'more',  label: 'MORE GAMES',  x: 336 - 90, y: 322, w: 180, h: 20 }
      ];
      for (const b of this._titleButtons) {
        const h = hit(b, this.mouse.x, this.mouse.y);
        if (h) this.hover = b;
        ctx.save();
        if (h) { ctx.fillStyle = 'rgba(79,227,255,.10)'; ctx.fillRect(b.x, b.y, b.w, b.h); }
        ctx.restore();
        text(ctx, b.label, 336, b.y + b.h / 2, {
          size: 14, align: 'center', baseline: 'middle',
          color: h ? '#eafcff' : C.cyan, spacing: 2, weight: '600'
        });
      }

      // footer (only when bg is missing; the real bg already has it baked in)
      if (!bg) {
        text(ctx, 'THIS GAME IS TOTALLY FREE', 336, 404, { size: 8, align: 'center', color: '#c9b26a', spacing: .8 });
        text(ctx, 'ANY DISTRIBUTION/DUPLICATION IS STRICTLY NOT ALLOWED', 336, 416, { size: 8, align: 'center', color: '#c9b26a', spacing: .8 });
        text(ctx, 'ALL RIGHT RESERVED | ONLINEGAMESQUAD.COM | NOWE REGINALD', 336, 428, { size: 8, align: 'center', color: '#c9b26a', spacing: .8 });
      }
      text(ctx, 'BETA V 1.0 GAME IN DEVELOPMENT', 8, 428, { size: 8, color: '#6fdc4a', spacing: .6 });
    }

    _drawMissions(ctx) {
      // Original layout: textured teal/blue background, 2 columns x 3 rows.
      // Left column at x~8, right column at x~342. Each card: thumbnail on
      // the left (~120x105), description text to the right. Locked cards get
      // a dark overlay + "YOU MUST FINISH MISSION N TO UNLOCK" + padlock.
      // Cyan separator lines between rows. "<< BACK TO MAIN" bottom-left.
      this._drawMissionBg(ctx);

      this._missionCards = [];
      const cw = 120, ch = 105;          // thumbnail size
      const tw = 190;                     // text area width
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

        // Thumbnail
        ctx.save();
        ctx.globalAlpha = locked ? 0.5 : 1;
        const img = this.A.images[m.thumb];
        if (img) ctx.drawImage(img, x, y, cw, ch);
        ctx.restore();
        panel(ctx, x, y, cw, ch, { fill: 'rgba(0,0,0,0)', line: h ? C.cyan : '#3d4855' });

        // Description text to the right of thumbnail. The original shows it
        // for locked missions too (frame_6 render).
        const tx = x + cw + 8;
        // Description text to the right of thumbnail. The original shows it
        // for locked missions too (frame_6 render). M1's blurb is one
        // sentence: "1 LINE OF ALIENS, LOTS OF MONEY."
        text(ctx, 'MISSION ' + m.id + ' : ' + m.diff.toUpperCase(), tx, y + 4, { size: 8, color: C.cyan, spacing: .6, weight: '600' });
        const lineText = m.lines === 1
          ? (m.money ? '1 LINE OF ALIENS, ' + m.money.toUpperCase() + '.' : '1 LINE OF ALIENS.')
          : m.lines + ' LINES OF ALIENS.';
        text(ctx, lineText, tx, y + 18, { size: 7, color: '#9fb4c8', spacing: .5 });
        text(ctx, m.waves + ' WAVES TO BEAT.', tx, y + 30, { size: 7, color: '#9fb4c8', spacing: .5 });
        const best = this.save.best[m.id];
        if (best) text(ctx, 'BEST ' + best, tx, y + ch - 14, { size: 7, align: 'left', color: C.gold, spacing: .5 });

        if (locked) {
          // Dark overlay on thumbnail + lock text + padlock icon
          ctx.save();
          ctx.fillStyle = 'rgba(6,9,12,.55)';
          ctx.fillRect(x, y, cw, ch);
          ctx.restore();
          text(ctx, 'YOU MUST FINISH', x + cw / 2, y + ch / 2 - 18, { size: 7, align: 'center', color: '#9fb4c8', spacing: .5 });
          text(ctx, 'MISSION ' + m.unlockAfter, x + cw / 2, y + ch / 2 - 6, { size: 9, align: 'center', color: C.cyan, spacing: .7, weight: '600' });
          text(ctx, 'TO UNLOCK', x + cw / 2, y + ch / 2 + 8, { size: 7, align: 'center', color: '#9fb4c8', spacing: .5 });
          this._drawPadlock(ctx, x + cw - 16, y + ch - 20);
        }
      });

      // Cyan separator lines between rows (original has them)
      ctx.save();
      ctx.strokeStyle = 'rgba(79,227,255,0.35)';
      ctx.lineWidth = 1;
      for (let row = 0; row < 2; row++) {
        const sy = rowY[row] + ch + 12;
        ctx.beginPath();
        ctx.moveTo(20, sy);
        ctx.lineTo(652, sy);
        ctx.stroke();
      }
      ctx.restore();

      // Back button bottom-left
      this._backBtn = { x: 8, y: 470, w: 130, h: 20 };
      const bh = hit(this._backBtn, this.mouse.x, this.mouse.y);
      if (bh) this.hover = this._backBtn;
      button(ctx, { ...this._backBtn, label: '<< BACK TO MAIN' }, bh, this.mouse.down && bh);
    }

    _drawMissionBg(ctx) {
      // Real SWF background (shape 375: dark teal wall with two hatch panels)
      const img = this.A.images.bg_menu;
      if (img) {
        ctx.drawImage(img, 0, 0, STAGE.W, STAGE.H);
      } else {
        const grad = ctx.createLinearGradient(0, 0, 0, STAGE.H);
        grad.addColorStop(0, '#0d1a24');
        grad.addColorStop(0.3, '#122535');
        grad.addColorStop(0.7, '#0f1f2d');
        grad.addColorStop(1, '#0a1520');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, STAGE.W, STAGE.H);
      }

      // Title
      text(ctx, 'PLEASE SELECT YOUR MISSION.', 336, 16, { size: 13, align: 'center', color: '#e8f4ff', spacing: 1.4, weight: '600' });
    }

    _drawPadlock(ctx, x, y) {
      // Yellow padlock icon (original style)
      ctx.save();
      ctx.fillStyle = '#ffd23f';
      // Lock body
      ctx.fillRect(x, y + 6, 14, 10);
      // Lock shackle
      ctx.strokeStyle = '#ffd23f';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(x + 7, y + 6, 5, Math.PI, 0);
      ctx.stroke();
      // Keyhole
      ctx.fillStyle = '#1a1a2e';
      ctx.fillRect(x + 6, y + 9, 2, 4);
      ctx.restore();
    }

    _drawHelp(ctx) {
      // Real SWF help screen (shape 488: full illustrated help page)
      const bg = this.A.images.bg_help;
      if (bg) {
        ctx.drawImage(bg, 0, 0, STAGE.W, STAGE.H);
        this._helpBack = { x: 336 - 80, y: 470, w: 160, h: 22 };
        const bh = hit(this._helpBack, this.mouse.x, this.mouse.y);
        if (bh) this.hover = this._helpBack;
        button(ctx, { ...this._helpBack, label: '<< BACK TO MAIN' }, bh, this.mouse.down && bh);
        return;
      }

      ctx.fillStyle = '#0a0d11';
      ctx.fillRect(0, 0, STAGE.W, STAGE.H);
      text(ctx, 'HELP', 336, 22, { size: 16, align: 'center', color: C.cyan, spacing: 2, weight: '700' });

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
        if (k) text(ctx, k, 60, y, { size: 9, color: C.gold, spacing: .8, weight: '600' });
        if (v) text(ctx, v, 150, y, { size: 9, color: C.text, spacing: .5 });
        y += 15;
      }

      this._helpBack = { x: 336 - 80, y: 452, w: 160, h: 22 };
      const bh = hit(this._helpBack, this.mouse.x, this.mouse.y);
      if (bh) this.hover = this._helpBack;
      button(ctx, { ...this._helpBack, label: '<< BACK TO MAIN' }, bh, this.mouse.down && bh);
    }

    // QUIT confirm overlay ("ARE YOU SURE ? YES / NO", original cid464).
    _drawQuit(ctx) {
      ctx.save();
      ctx.fillStyle = 'rgba(4,7,10,.72)';
      ctx.fillRect(0, 0, STAGE.W, STAGE.H);
      const pw = 240, ph = 108;
      const px = (STAGE.W - pw) / 2, py = (STAGE.H - ph) / 2;
      panel(ctx, { x: px, y: py, w: pw, h: ph });
      text(ctx, 'ARE YOU SURE ?', STAGE.W / 2, py + 26,
        { size: 12, align: 'center', color: C.cyan, spacing: 1.2, weight: '700' });
      this._yesBtn = { x: px + 40, y: py + 58, w: 70, h: 24 };
      this._noBtn = { x: px + pw - 110, y: py + 58, w: 70, h: 24 };
      const yh = hit(this._yesBtn, this.mouse.x, this.mouse.y);
      const nh = hit(this._noBtn, this.mouse.x, this.mouse.y);
      if (yh) this.hover = this._yesBtn;
      if (nh) this.hover = this._noBtn;
      button(ctx, { ...this._yesBtn, label: 'YES' }, yh, this.mouse.down && yh);
      button(ctx, { ...this._noBtn, label: 'NO' }, nh, this.mouse.down && nh);
      ctx.restore();
    }

    _drawResult(ctx) {
      ctx.save();
      ctx.fillStyle = 'rgba(4,7,10,.82)';
      ctx.fillRect(0, 0, STAGE.W, STAGE.H);
      ctx.restore();

      const won = this.result === 'win';
      text(ctx, won ? 'CONGRATULATION' : 'MISSION FAILED', 336, 150, {
        size: 26, align: 'center',
        color: won ? '#7dff6a' : C.damage, spacing: 2, weight: '700'
      });
      text(ctx, this.mission.title.toUpperCase(), 336, 196, { size: 11, align: 'center', color: C.textDim, spacing: 1.2 });
      text(ctx, 'SCORE', 336, 228, { size: 9, align: 'center', color: C.textDim, spacing: 1 });
      text(ctx, String(this.score), 336, 244, { size: 22, align: 'center', color: C.gold, spacing: 1.5, weight: '700' });

      this._resBtns = [
        { id: 'retry', label: 'RETRY',  x: 336 - 130, y: 300, w: 120, h: 24 },
        { id: 'menu',  label: '-MAIN MENU-', x: 336 + 10, y: 300, w: 120, h: 24 }
      ];
      for (const b of this._resBtns) {
        const h = hit(b, this.mouse.x, this.mouse.y);
        if (h) this.hover = b;
        button(ctx, b, h, this.mouse.down && h);
      }
    }

    // ── play screen ────────────────────────────────────────────────────────
    _drawPlay(ctx) {
      const A = this.A.images;

      // backdrop
      ctx.fillStyle = '#0a0d11';
      ctx.fillRect(0, 0, STAGE.W, STAGE.H);

      // map art: the original's floor painting. The bitmap content sits at
      // x28..671, y24..348 inside its 672x504 PNG; MAP_OFFSET positions it so
      // the floor lands on FIELD (x16..448, y42..366).
      const mapImg = A[this.mission.map];
      if (mapImg) {
        ctx.save();
        ctx.drawImage(mapImg, MAP_OFFSET.dx, MAP_OFFSET.dy, STAGE.W, STAGE.H);
        ctx.restore();
      } else {
        ctx.fillStyle = '#20262e';
        ctx.fillRect(FIELD.x, FIELD.y, FIELD.w, FIELD.h);
      }

      // build grid + hover highlight
      this._drawGrid(ctx);

      // towers
      for (const tw of this.towers) this._drawTower(ctx, tw);

      // enemies
      for (const e of this.enemies) this._drawEnemy(ctx, e);

      // shots + fx
      for (const s of this.shots) this._drawShot(ctx, s);
      for (const f of this.fx) this._drawFx(ctx, f);

      // selection ring
      if (this.selected) {
        const tier = this.selected.def.tiers[this.selected.level];
        ctx.save();
        ctx.strokeStyle = C.range;
        ctx.setLineDash([5, 4]);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(this.selected.x, this.selected.y, tier.range, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // chrome
      this._drawChrome(ctx);
    }

    _drawGrid(ctx) {
      ctx.save();
      // Placement preview (original HELP screen): "THE GREEN BOX SHOWS WHERE
      // THE TOWER WILL BE PLACED, IF IT GOES RED YOU CANNOT PLACE A TOWER
      // THERE" - a 2x2 box at the snapped anchor, green when valid, red when
      // not. No per-cell tint grid in the original.
      if (this.paletteSel) {
        const c = this.cellOf(this.mouse.x, this.mouse.y);
        if (c) {
          const a = this.snapCell(c.gx, c.gy, this.mouse.x, this.mouse.y);
          const ok = this.buildable(a.gx, a.gy);
          const x = GRID.ox + a.gx * GRID.cell, y = GRID.oy + a.gy * GRID.cell;
          const s = GRID.cell * 2;
          ctx.fillStyle = ok ? 'rgba(125,255,106,.22)' : 'rgba(255,16,16,.31)';
          ctx.fillRect(x + 1, y + 1, s - 2, s - 2);
          ctx.strokeStyle = ok ? '#7dff6a' : '#ff1010';
          ctx.lineWidth = 2;
          ctx.strokeRect(x + 1, y + 1, s - 2, s - 2);
        }
      }
      ctx.restore();
    }

    // Light palette-tile composite (original: #a9a9a9 photo bg + black turret
    // silhouette + black label). Derived from the dark tur_* crop: silhouette
    // = luminance < 70, label = luminance > 120 below y34. Cached per type.
    _lightTile(def, A) {
      const key = 'tur_' + def.icon.split('_')[1];
      const src = A[key];
      if (!src) return null;
      if (!this._tileCache) this._tileCache = {};
      if (this._tileCache[key]) return this._tileCache[key];
      const c = document.createElement('canvas');
      c.width = src.width; c.height = src.height;
      const x = c.getContext('2d', { willReadFrequently: true });
      x.drawImage(src, 0, 0);
      const d = x.getImageData(0, 0, c.width, c.height);
      for (let i = 0; i < d.data.length; i += 4) {
        const L = (d.data[i] + d.data[i + 1] + d.data[i + 2]) / 3;
        const py = ((i / 4) / c.width) | 0;
        const ink = L < 70 || (L > 120 && py >= 34);
        const v = ink ? 20 : 169;
        d.data[i] = v; d.data[i + 1] = v; d.data[i + 2] = v; d.data[i + 3] = 255;
      }
      x.putImageData(d, 0, 0);
      this._tileCache[key] = c;
      return c;
    }

    _drawTower(ctx, tw) {
      const img = this.A.images[tw.def.icon];
      const sel = tw === this.selected;
      // 2x2 SMALL-tile footprint = 32px. The original (HELP frame crop) draws
      // the turret photo sprite itself on the floor - no plate, no ring, no
      // extra barrel - rotated so the muzzle faces the target. The sprites
      // default to muzzle-up, hence the +90deg.
      const s = GRID.cell * 2;

      ctx.save();
      ctx.translate(tw.x, tw.y);
      if (img) {
        ctx.save();
        ctx.rotate(tw.angle + Math.PI / 2);
        ctx.drawImage(img, -s / 2, -s / 2, s, s);
        ctx.restore();
      }
      if (sel) {
        ctx.strokeStyle = C.sel;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(-s / 2 + .5, -s / 2 + .5, s - 1, s - 1);
      }
      ctx.restore();
    }

    _drawEnemy(ctx, e) {
      const sheet = this.A.images.aliens;
      const s = e.scale;
      const w = ALIEN_SHEET.cw * s, h = ALIEN_SHEET.ch * s;
      // Hit shake: +-1px per frame while the shake timer runs.
      const sx = e.shakeT > 0 ? ((Math.random() * 3) | 0) - 1 : 0;
      const sy = e.shakeT > 0 ? ((Math.random() * 3) | 0) - 1 : 0;
      ctx.save();
      ctx.translate(e.x + sx, e.y + sy);

      // Rotate the sprite to face the movement direction.
      // The original stores rotation in degrees via atan2(dx, dy).
      // Canvas rotate() takes radians; the sprite art faces "up" (negative Y)
      // so we offset by -90° to align with the original's coordinate system.
      const rad = (e.angle - 90) * Math.PI / 180;
      ctx.rotate(rad);

      if (sheet) {
        ctx.drawImage(
          sheet,
          e.species.col * ALIEN_SHEET.cw, e.frame * ALIEN_SHEET.ch,
          ALIEN_SHEET.cw, ALIEN_SHEET.ch,
          -w / 2, -h / 2, w, h
        );
      }

      // frozen tint
      if (e.slowT > 0) {
        ctx.fillStyle = 'rgba(120,220,255,.30)';
        ctx.fillRect(-w / 2, -h / 2, w, h);
      }
      ctx.restore();

      // hp bar (drawn unrotated, above the enemy). Original bar:
      // _width = hp/maxHp * 15 px (Creep.pcode:2560-2578).
      ctx.save();
      ctx.translate(e.x + sx, e.y + sy);
      if (e.hp < e.maxHp) {
        const bw = 15;
        const ratio = Math.max(0, e.hp / e.maxHp);
        ctx.fillStyle = 'rgba(0,0,0,.7)';
        ctx.fillRect(-bw / 2, -h / 2 - 5, bw, 3);
        ctx.fillStyle = ratio > .5 ? C.health : (ratio > .25 ? C.gold : C.damage);
        ctx.fillRect(-bw / 2, -h / 2 - 5, bw * ratio, 3);
      }
      ctx.restore();
    }

    _drawShot(ctx, s) {
      const frames = this.A.fx[s.sprite];
      if (!frames || !frames.length) return;
      const f = frames[Math.floor(s.anim * 18) % frames.length];
      const size = s.kind === 'splash' ? 22 : 14;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.drawImage(f, -size / 2, -size / 2, size, size);
      ctx.restore();
    }

    _drawFx(ctx, f) {
      // Gold popup "+N $" rising off a kill (FX clip aso#99056).
      if (f.kind === 'gold') {
        const a = 1 - f.t / f.life;
        ctx.save();
        ctx.globalAlpha = Math.max(0, a);
        text(ctx, f.text, f.x, f.y - (1 - a) * 10, { size: 8, align: 'center', color: C.gold, spacing: .4 });
        ctx.restore();
        return;
      }
      const k = f.t / f.life;
      const frames = this.A.fx[f.kind];
      if (frames && frames.length) {
        const idx = Math.min(frames.length - 1, Math.floor(k * frames.length));
        const img = frames[idx];
        const base = f.kind === 'splat' ? 46 : (f.kind === 'sun' ? 40 : 30);
        const size = base * (f.scale || 1) * (0.5 + k * 0.9);
        ctx.save();
        ctx.globalAlpha = 1 - k * 0.85;
        ctx.translate(f.x, f.y);
        ctx.drawImage(img, -size / 2, -size / 2, size, size);
        ctx.restore();
        return;
      }
      if (f.kind === 'beam') {
        ctx.save();
        ctx.globalAlpha = 1 - k;
        ctx.strokeStyle = '#8ef0ff';
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(f.x1, f.y1); ctx.lineTo(f.x2, f.y2); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,.9)';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(f.x1, f.y1); ctx.lineTo(f.x2, f.y2); ctx.stroke();
        ctx.restore();
        return;
      }
      if (f.kind === 'muzzle') {
        const img = this.A.fx.muzzle[0];
        if (!img) return;
        ctx.save();
        ctx.globalAlpha = 1 - k;
        ctx.translate(f.x, f.y);
        ctx.rotate(f.ang);
        ctx.drawImage(img, 4, -6, 16, 12);
        ctx.restore();
      }
    }

    // ── chrome: HUD, palette, stats, buttons ───────────────────────────────
    _drawChrome(ctx) {
      const A = this.A.images;

      // ---- metal frame over the map art ----
      // Prefer the real SWF HUD chrome (334.png): it carries the exact
      // panel bezels, palette frames, stats panels, TIME/LEVEL boxes,
      // button recesses and corner rivets.
      if (A.hud_chrome) {
        ctx.drawImage(A.hud_chrome, 0, 0, STAGE.W, STAGE.H);
      } else {
        ctx.save();
        ctx.fillStyle = 'rgba(12,16,20,.94)';
        ctx.fillRect(0, 0, STAGE.W, 40);                 // top HUD strip
        ctx.fillRect(396, 40, STAGE.W - 396, STAGE.H - 40); // right column
        ctx.fillRect(0, 388, 396, STAGE.H - 388);        // bottom strip
        ctx.strokeStyle = '#4b5765';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, 40.5); ctx.lineTo(STAGE.W, 40.5);
        ctx.moveTo(396.5, 40); ctx.lineTo(396.5, STAGE.H);
        ctx.moveTo(0, 388.5); ctx.lineTo(396, 388.5);
        ctx.stroke();
        ctx.restore();
      }

      // ---- top HUD ----
      panel(ctx, L.hudHealthLabel.x, L.hudHealthLabel.y, L.hudHealthLabel.w, L.hudHealthLabel.h);
      text(ctx, 'HEALTH:', L.hudHealthLabel.x + 7, L.hudHealthLabel.y + L.hudHealthLabel.h / 2,
        { size: 8, baseline: 'middle', color: C.cyan, spacing: .6 });
      healthBar(ctx, L.hudHealthBar.x, L.hudHealthBar.y, L.hudHealthBar.w, L.hudHealthBar.h,
        this.maxHealth ? this.health / this.maxHealth : 1);

      readout(ctx, L.hudGold.x, L.hudGold.y, L.hudGold.w, L.hudGold.h, 'GOLD:', this.gold, C.gold);
      readout(ctx, L.hudScore.x, L.hudScore.y, L.hudScore.w, L.hudScore.h, 'SCORE:', this.score, C.cyan);

      // QUIT
      const qh = hit(L.quit, this.mouse.x, this.mouse.y);
      if (qh) this.hover = L.quit;
      button(ctx, { ...L.quit, label: 'QUIT' }, qh, this.mouse.down && qh);

      // ---- palette ----
      // The chrome image already draws the 6 tile frames + turret photos +
      // labels. We only draw the selection/hover highlight and the cost line.
      if (!A.hud_chrome) panel(ctx, L.palette.x, L.palette.y, L.palette.w, L.palette.h);
      TOWERS.forEach((def, i) => {
        const r = tileRect(i);
        const h = hit(r, this.mouse.x, this.mouse.y);
        if (h) this.hover = r;
        const sel = this.paletteSel === def;
        const afford = this.gold >= def.tiers[0].cost;

        if (A.hud_chrome) {
          // Original tiles are LIGHT: grey photo bg + black silhouette +
          // black label (Ruffle render). Derive that composite from the dark
          // tur_* crop once and cache it. Affordable = bright tile;
          // unaffordable = the dark tile photo (user-confirmed).
          const tkey = 'tur_' + def.icon.split('_')[1];
          const light = this._lightTile(def, A);
          ctx.save();
          if (light) {
            ctx.drawImage(afford ? light : A[tkey], r.x, r.y, r.w, r.h);
          } else if (!afford) {
            ctx.fillStyle = 'rgba(6,9,12,.5)'; ctx.fillRect(r.x, r.y, r.w, r.h);
          }
          if (sel) { ctx.strokeStyle = C.cyan; ctx.lineWidth = 2; ctx.strokeRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2); }
          else if (h) { ctx.strokeStyle = '#7d8b9a'; ctx.lineWidth = 1; ctx.strokeRect(r.x + .5, r.y + .5, r.w - 1, r.h - 1); }
          ctx.restore();
        } else {
          panel(ctx, r.x, r.y, r.w, r.h, {
            fill: sel ? 'rgba(79,227,255,.14)' : C.panelIn,
            line: sel ? C.cyan : (h ? '#5d6b7a' : '#39424c')
          });
          ctx.save();
          ctx.globalAlpha = afford ? 1 : 0.42;
          const img = A[def.icon];
          if (img) ctx.drawImage(img, r.x + 4, r.y + (r.h - 32) / 2, 32, 32);
          ctx.restore();
          const [w1, w2] = def.label.split(' ');
          const lx = r.x + 40;
          text(ctx, w1, lx, r.y + 10, { size: 7, color: afford ? C.text : C.disabled, spacing: .2 });
          text(ctx, w2, lx, r.y + 19, { size: 7, color: afford ? C.text : C.disabled, spacing: .2 });
        }
        // The original palette shows NO cost numbers under the tiles - the
        // cost lives in the stats/upgrade panel when a tower is selected.
      });

      // ---- stats panel (selected tower or palette preview) ----
      // The chrome image already draws both panel bezels + the cyan X.
      const showDef = this.selected ? this.selected.def : (this.paletteSel || null);
      const showTier = this.selected ? this.selected.level : 0;
      if (!A.hud_chrome) {
        panel(ctx, L.stats.x, L.stats.y, L.stats.w, L.stats.h);
        const cx = L.stats.x + L.stats.w - 18, cy = L.stats.y + 4;
        ctx.save();
        ctx.strokeStyle = C.cyan; ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(cx, cy); ctx.lineTo(cx + 9, cy + 9);
        ctx.moveTo(cx + 9, cy); ctx.lineTo(cx, cy + 9);
        ctx.stroke();
        ctx.restore();
      }

      if (showDef) {
        const t = showDef.tiers[showTier];
        text(ctx, t.name, L.stats.x + L.stats.w / 2, L.stats.y + 14,
          { size: 9, align: 'center', color: C.cyan, spacing: .8, weight: '600' });
        text(ctx, t.desc, L.stats.x + 8, L.stats.y + 30, { size: 8, color: C.text, spacing: .3 });

        // Baked label rows in 334.png: COST y260, RANGE y280, SPEED y290,
        // DAMAGE y302. Values go right-aligned on those rows.
        const rows = [
          ['COST:',   t.cost + ' §', C.gold, 78],
          ['RANGE:',  String(t.range), C.cyan, 98],
          ['SPEED:',  rateLabel(t.interval), C.cyan, 108],
          ['DAMAGE:', String(t.damage), C.damage, 120]
        ];
        for (const [k, v, col, dy] of rows) {
          const y = L.stats.y + dy;
          if (A.hud_chrome) {
            // labels are baked in; only draw the values
            text(ctx, v, L.stats.x + L.stats.w - 10, y, { size: 8, align: 'right', color: col, spacing: .5 });
          } else {
            text(ctx, k, L.stats.x + 10, y, { size: 8, color: C.textDim, spacing: .5 });
            text(ctx, v, L.stats.x + L.stats.w - 10, y, { size: 8, align: 'right', color: col, spacing: .5 });
            ctx.save();
            ctx.strokeStyle = 'rgba(90,105,120,.30)';
            ctx.beginPath();
            ctx.moveTo(L.stats.x + 8, y + 12.5); ctx.lineTo(L.stats.x + L.stats.w - 8, y + 12.5);
            ctx.stroke();
            ctx.restore();
          }
        }

        // SELL (only for a placed tower) - sits on the baked recess y311-328.
        if (this.selected) {
          const val = Math.floor(this.selected.invested * SELL_RATIO);
          this._sellBtn = { x: 495, y: 311, w: 158, h: 18 };
          const sh = hit(this._sellBtn, this.mouse.x, this.mouse.y);
          if (sh) this.hover = this._sellBtn;
          if (A.hud_chrome) {
            ctx.save();
            if (sh) { ctx.fillStyle = 'rgba(79,227,255,.12)'; ctx.fillRect(495, 311, 158, 18); }
            text(ctx, 'SELL  ' + val + ' §', 495 + 79, 311 + 9,
              { size: 9, align: 'center', baseline: 'middle', color: sh ? '#eafcff' : C.cyan, spacing: .6 });
            ctx.restore();
          } else {
            button(ctx, { ...this._sellBtn, label: 'SELL  ' + val + ' §' }, sh, this.mouse.down && sh);
          }
        }
      }

      // ---- upgrade panel ----
      if (!A.hud_chrome) panel(ctx, L.upgrade.x, L.upgrade.y, L.upgrade.w, L.upgrade.h);
      if (this.selected) {
        const next = this.selected.level + 1;
        if (next < this.selected.def.tiers.length) {
          const nt = this.selected.def.tiers[next];
          text(ctx, nt.name, L.upgrade.x + L.upgrade.w / 2, L.upgrade.y + 12,
            { size: 9, align: 'center', color: C.cyan, spacing: .8, weight: '600' });
          text(ctx, nt.desc, L.upgrade.x + 8, L.upgrade.y + 26, { size: 8, color: C.text, spacing: .3 });
          // Baked label rows in 334.png: COST y396, RANGE y416, SPEED y428,
          // DAMAGE y439.
          const rows = [
            ['COST:',   nt.cost + ' §', C.gold, 74],
            ['RANGE:',  String(nt.range), C.cyan, 94],
            ['SPEED:',  rateLabel(nt.interval), C.cyan, 106],
            ['DAMAGE:', String(nt.damage), C.damage, 117]
          ];
          for (const [k, v, col, dy] of rows) {
            const y = L.upgrade.y + dy;
            if (A.hud_chrome) {
              text(ctx, v, L.upgrade.x + L.upgrade.w - 10, y, { size: 8, align: 'right', color: col, spacing: .5 });
            } else {
              text(ctx, k, L.upgrade.x + 10, y, { size: 8, color: C.textDim, spacing: .5 });
              text(ctx, v, L.upgrade.x + L.upgrade.w - 10, y, { size: 8, align: 'right', color: col, spacing: .5 });
            }
          }
          // UPGRADE sits on the baked recess y448-465.
          this._upgBtn = { x: 495, y: 448, w: 158, h: 18 };
          const afford = this.gold >= nt.cost;
          const uh = hit(this._upgBtn, this.mouse.x, this.mouse.y) && afford;
          if (uh) this.hover = this._upgBtn;
          if (A.hud_chrome) {
            ctx.save();
            if (uh) { ctx.fillStyle = 'rgba(79,227,255,.12)'; ctx.fillRect(495, 448, 158, 18); }
            text(ctx, 'UPGRADE', 495 + 79, 448 + 9,
              { size: 9, align: 'center', baseline: 'middle', color: afford ? (uh ? '#eafcff' : C.cyan) : C.disabled, spacing: .6 });
            ctx.restore();
          } else {
            button(ctx, { ...this._upgBtn, label: 'UPGRADE', disabled: !afford }, uh, this.mouse.down && uh);
          }
        } else {
          text(ctx, 'MAX LEVEL', L.upgrade.x + L.upgrade.w / 2, L.upgrade.y + L.upgrade.h / 2,
            { size: 10, align: 'center', baseline: 'middle', color: C.gold, spacing: 1.2, weight: '600' });
          this._upgBtn = null;
        }
      } else {
        this._upgBtn = null;
        if (!A.hud_chrome) {
          text(ctx, 'SELECT A TURRET', L.upgrade.x + L.upgrade.w / 2, L.upgrade.y + L.upgrade.h / 2,
            { size: 9, align: 'center', baseline: 'middle', color: C.disabled, spacing: 1 });
        }
      }

      // ---- bottom HUD ----
      readout(ctx, L.time.x, L.time.y, L.time.w, L.time.h, 'TIME:', Math.floor(this.elapsed), C.text);
      readout(ctx, L.level.x, L.level.y, L.level.w, L.level.h, 'LEVEL:',
        this.waveStarted ? this.waveIndex + 1 : 0, C.cyan);

      const startLabel = !this.waveActive ? 'START'
        : (this.paused ? 'RESUME' : 'PAUSE');
      const sh = hit(L.start, this.mouse.x, this.mouse.y);
      if (sh) this.hover = L.start;
      button(ctx, { ...L.start, label: startLabel }, sh, this.mouse.down && sh);

      const nwActive = !this.waveActive;
      const nh = hit(L.nextWave, this.mouse.x, this.mouse.y) && nwActive;
      if (nh) this.hover = L.nextWave;
      button(ctx, { ...L.nextWave, label: 'SEND NEXT WAVE', disabled: !nwActive }, nh, this.mouse.down && nh);

      const mh = hit(L.mute, this.mouse.x, this.mouse.y);
      if (mh) this.hover = L.mute;
      button(ctx, { ...L.mute, label: this.muted ? 'UNMUTE' : 'MUTE' }, mh, this.mouse.down && mh);

      // Banner slot. Idle = the original's squad ad band (black + two text
      // lines over the chrome sunset). During an active wave the slot shows
      // the wave/boss indicator instead (our addition; the original's idle
      // frame never shows a wave box, and mid-wave is unverified).
      if (this.pendingWave && this.waveActive) {
        panel(ctx, L.banner.x, L.banner.y, L.banner.w - 44, 26, { fill: 'rgba(10,14,18,.9)' });
        const label = 'WAVE ' + (this.waveIndex + 1) + '/' + this.mission.waves;
        text(ctx, label, L.banner.x + (L.banner.w - 44) / 2, L.banner.y + 13,
          { size: 9, align: 'center', baseline: 'middle',
            color: this.pendingWave.boss ? C.damage : C.cyan, spacing: .8, weight: '600' });
      } else {
        ctx.save();
        ctx.fillStyle = 'rgba(4,6,9,.96)';
        ctx.fillRect(L.banner.x, L.banner.y, L.banner.w - 44, 26);
        const bcx = L.banner.x + (L.banner.w - 44) / 2;
        text(ctx, 'ONLINE GAME SQUAD', bcx, L.banner.y + 9,
          { size: 10, align: 'center', baseline: 'middle', color: '#e84830', spacing: 1, weight: '700' });
        text(ctx, 'Explore the free online game galaxy', bcx, L.banner.y + 20,
          { size: 7, align: 'center', baseline: 'middle', color: '#d8c22a', spacing: .4 });
        ctx.restore();
      }
    }
  }

  global.Game = Game;
  global.LAYOUT = L;
})(window);