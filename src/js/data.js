/* data.js — towers, missions, waves and layout constants,
   transcribed from the original 游戏.swf (Xeno Tactic). */
(function (global) {
  'use strict';

  // ── Stage ────────────────────────────────────────────────────────────────
  const STAGE = { W: 672, H: 504, FPS: 32 };

  // The original draws its 672x504 map art across the whole stage and lays the
  // chrome (HUD, palette, stats) on top of it. Measured from the original
  // gameplay screenshot + the 451/453/455/457 map bitmaps:
  //   - floor runs x16..448 (433px), y42..366 (325px)
  //   - floor tiles are 32x32 px (seams at x=32+32k, y=65+32k in the original)
  //   - below y366 is the decorative machine band + bottom HUD
  const FIELD = { x: 16, y: 42, w: 432, h: 324 };

  // Buildable grid over the floor: the 16px checker squares visible in the
  // map art (each visible 32px tile = 2x2 of them). Measured seam lattice:
  // tile edges at 32*k on both axes, floor x16-448 / y33-464. ox=16, oy=48
  // put every grid boundary on the 16px lattice containing those edges, so a
  // tower's 2x2 footprint covers exactly 4 checker tiles with edges aligned.
  // 27 cols ends at x448 = the exit seam column, buildable like the original.
  const GRID = { cols: 27, rows: 26, cell: 16, ox: 16, oy: 48 };

  // Where the map bitmap content sits inside its 672x504 PNG (content bbox
  // x28..671, y24..348 for the 451-family maps). We draw it offset so the
  // floor art lands on FIELD.
  // map1-4.png art already sits at stage (0,0): domes at (20-90,400-464) and
  // side stripes at x0-12/x450-462 match the original Ruffle render exactly
  // at offset 0 (verified against the user's original screenshot).
  const MAP_OFFSET = { dx: 0, dy: 0 };

  // ── Towers ───────────────────────────────────────────────────────────────
  // Six turret families x six levels, transcribed from the original stat
  // table in aso#57425.pcode:4322-4600 (keys decoded there: cost / fire
  // interval in FRAMES / range px / damage / splash px / slow% / paral%).
  // Palette order is the original's: VULCAN, PLASMA, SRM, DCA, FREEZE,
  // SONIC (proto ids 1,3,2,4,5,6).
  //
  //   interval        reload frames at 32 fps (the original counts frames)
  //   rateLabel()     the original's SPEED field is a WORD, not a number:
  //                   <7 very fast, <13 fast, <37 normal, <61 slow, else very slow
  //   antiAir         DCA only hits flying aliens ("DCA.only for flying aliens.")
  const TOWERS = [
    {
      key: 'vulcan',
      label: 'VULCAN TURRET',
      icon: 'turret_vulcan',
      kind: 'bullet',
      projectile: 'spark',
      tiers: [
        { name: 'VULCAN TURRET',  desc: 'Basic gun turret.',                                cost: 5,   interval: 48, range: 60,  damage: 10,  splash: 0,  slow: 0,  paral: 0 },
        { name: 'VULCAN TURRET 2', desc: 'Adds more damage.',                               cost: 20,  interval: 48, range: 60,  damage: 20,  splash: 0,  slow: 0,  paral: 0 },
        { name: 'VULCAN TURRET 3', desc: 'Adds more damage.',                               cost: 30,  interval: 48, range: 60,  damage: 40,  splash: 0,  slow: 0,  paral: 0 },
        { name: 'VULCAN TURRET 4', desc: 'Adds more damage.',                               cost: 50,  interval: 48, range: 60,  damage: 80,  splash: 0,  slow: 0,  paral: 0 },
        { name: 'VULCAN TURRET 5', desc: 'Adds more damage.',                               cost: 100, interval: 48, range: 60,  damage: 160, splash: 0,  slow: 0,  paral: 0 },
        { name: 'VULCAN TOWER',   desc: 'Turns into a sniper tower. Final upgrade.',        cost: 200, interval: 64, range: 180, damage: 400, splash: 0,  slow: 0,  paral: 0 }
      ]
    },
    {
      key: 'plasma',
      label: 'PLASMA TURRET',
      icon: 'turret_plasma',
      kind: 'bullet',
      projectile: 'spark',
      tiers: [
        { name: 'PLASMA TURRET',  desc: 'Quick firing.',                                    cost: 25,  interval: 12, range: 70, damage: 5,   splash: 0,  slow: 0,  paral: 0 },
        { name: 'PLASMA TURRET 2', desc: 'Increases damage by +90%.',                       cost: 35,  interval: 12, range: 70, damage: 10,  splash: 0,  slow: 0,  paral: 0 },
        { name: 'PLASMA TURRET 3', desc: 'Increases damage by +90%.',                       cost: 55,  interval: 12, range: 70, damage: 18,  splash: 0,  slow: 0,  paral: 0 },
        { name: 'PLASMA TURRET 4', desc: 'Increases damage by +90%.',                       cost: 90,  interval: 12, range: 70, damage: 34,  splash: 0,  slow: 0,  paral: 0 },
        { name: 'PLASMA TURRET 5', desc: 'Increases damage by +90%.',                       cost: 160, interval: 12, range: 70, damage: 65,  splash: 0,  slow: 0,  paral: 0 },
        { name: 'BFG TOWER',      desc: 'Increases range and damage by +400%. Final upgrade.', cost: 450, interval: 8, range: 90, damage: 320, splash: 0, slow: 0, paral: 0 }
      ]
    },
    {
      key: 'srm',
      label: 'SRM TURRET',
      icon: 'turret_gatling',
      kind: 'splash',
      projectile: 'sun',
      tiers: [
        { name: 'MISSILE TURRET',  desc: 'Slow firing. Damages an area on the ground.',     cost: 20,  interval: 72, range: 90,  damage: 8,   splash: 35, slow: 0, paral: 0 },
        { name: 'MISSILE TURRET 2', desc: 'Increases damage, splash and range.',            cost: 35,  interval: 72, range: 100, damage: 16,  splash: 40, slow: 0, paral: 0 },
        { name: 'MISSILE TURRET 3', desc: 'Increases damage, splash and range.',            cost: 70,  interval: 72, range: 110, damage: 32,  splash: 45, slow: 0, paral: 0 },
        { name: 'MISSILE TURRET 4', desc: 'Increases damage, splash and range.',            cost: 130, interval: 72, range: 120, damage: 64,  splash: 55, slow: 0, paral: 0 },
        { name: 'MISSILE TURRET 5', desc: 'Increases damage, splash and range.',            cost: 240, interval: 72, range: 130, damage: 128, splash: 60, slow: 0, paral: 0 },
        { name: 'MISSILE TOWER',   desc: 'Increases damage, splash and range. Final upgrade.', cost: 400, interval: 72, range: 140, damage: 256, splash: 65, slow: 0, paral: 0 }
      ]
    },
    {
      key: 'dca',
      label: 'DCA',
      icon: 'turret_deca',
      kind: 'bullet',
      projectile: 'spark',
      antiAir: true,
      tiers: [
        { name: 'DCA ', desc: 'DCA.only for flying aliens.',                                cost: 50,  interval: 18, range: 60, damage: 20,  splash: 0,  slow: 0, paral: 0 },
        { name: 'DCA 2', desc: 'Increases damage.',                                 cost: 80,  interval: 18, range: 60, damage: 40,  splash: 0,  slow: 0, paral: 0 },
        { name: 'DCA 3', desc: 'Increases damage, range and adds splash.',                                              cost: 130, interval: 18, range: 65, damage: 80,  splash: 5,  slow: 0, paral: 0 },
        { name: 'DCA 4', desc: 'Increases damage and splash.',                                 cost: 205, interval: 18, range: 65, damage: 160, splash: 10, slow: 0, paral: 0 },
        { name: 'DCA 5', desc: 'Increases damage, splash and range.',                                 cost: 330, interval: 18, range: 70, damage: 320, splash: 15, slow: 0, paral: 0 },
        { name: 'ThW TOWER', desc: 'Increases damage, splash and range. Final upgrade.',            cost: 640, interval: 12, range: 75, damage: 480, splash: 20, slow: 0, paral: 0 }
      ]
    },
    {
      key: 'freeze',
      label: 'FREEZE TURRET',
      icon: 'turret_freeze',
      kind: 'splash',
      projectile: 'glow',
      tiers: [
        { name: 'FREEZE TURRET',  desc: 'Damage and freezes aliens to slow them down.',     cost: 50,  interval: 48, range: 50, damage: 10, splash: 35, slow: 15, paral: 0 },
        { name: 'FREEZE TURRET 2', desc: 'Increases splash and slow.',                      cost: 75,  interval: 48, range: 50, damage: 15, splash: 35, slow: 20, paral: 0 },
        { name: 'FREEZE TURRET 3', desc: 'Increases splash and slow.',                      cost: 100, interval: 48, range: 50, damage: 20, splash: 40, slow: 25, paral: 0 },
        { name: 'FREEZE TURRET 4', desc: 'Increases splash and slow.',                      cost: 125, interval: 48, range: 50, damage: 25, splash: 45, slow: 30, paral: 0 },
        { name: 'FREEZE TURRET 5', desc: 'Increases splash and slow.',                      cost: 150, interval: 48, range: 50, damage: 30, splash: 50, slow: 35, paral: 0 },
        { name: 'ZERO TOWER',     desc: 'Increases splash, slow and range. Final upgrade.', cost: 200, interval: 48, range: 75, damage: 40, splash: 50, slow: 40, paral: 0 }
      ]
    },
    {
      key: 'sonic',
      label: 'SONIC TURRET',
      icon: 'turret_sonic',
      kind: 'splash',
      projectile: 'beam',
      tiers: [
        { name: 'SONIC TURRET',  desc: 'Damages the area around it, plus a chance to paralyze.', cost: 30,  interval: 52, range: 40, damage: 10,  splash: 40, slow: 0,  paral: 4 },
        { name: 'SONIC TURRET 2', desc: '6% paralyze, increases damage.',             cost: 55,  interval: 52, range: 40, damage: 20,  splash: 40, slow: 0,  paral: 6 },
        { name: 'SONIC TURRET 3', desc: '10% paralyze, increases damage.',            cost: 105, interval: 52, range: 40, damage: 40,  splash: 40, slow: 0,  paral: 10 },
        { name: 'SONIC TURRET 4', desc: '13% paralyze, increases damage.',            cost: 205, interval: 52, range: 40, damage: 80,  splash: 40, slow: 0,  paral: 13 },
        { name: 'SONIC TURRET 5', desc: '15% paralyze, increases damage.',            cost: 390, interval: 52, range: 40, damage: 160, splash: 40, slow: 0,  paral: 15 },
        { name: 'HYPERSONIC TOWER', desc: '20% paralyze, increases damage. Final upgrade.', cost: 745, interval: 44, range: 40, damage: 320, splash: 40, slow: 0, paral: 20 }
      ]
    }
  ];

  // Sell value = 75% of everything invested, floored (original:
  // ToInteger(invested * 0.75), aso#38066:441-452).
  const SELL_RATIO = 0.75;

  // The original's SPEED field shows a rate WORD derived from the reload
  // interval in frames (aso#38066:36-64 / aso#81381:1626-1653).
  function rateLabel(interval) {
    if (interval < 7) return 'VERY FAST';
    if (interval < 13) return 'FAST';
    if (interval < 37) return 'NORMAL';
    if (interval < 61) return 'SLOW';
    return 'VERY SLOW';
  }

  // ── Original economy / wave constants (mined from aso#57425 p-code) ────────
  // Gold: every mission starts with 80 (member aso#74421 init; HUD "GOLD: 80").
  // Health: 20 for every mission (member aso#83194 init).
  // Lives lost per leaked alien: 25 on mission 1, 35 elsewhere (aso#83323).
  // Enemy speed factor per mission (register18): 2.2 / 2.2 / 2.2 / 2.1.
  // Wave tables (register3 = aliens per line, register4 = hp multiplier):
  //   M1: 1 line  x 20 hp-mult, speed 2.2, 20 waves
  //   M2: 1 line  x 20 hp-mult, speed 2.2, 20 waves
  //   M3: 1 line  x 30 hp-mult, speed 2.2, 30 waves
  //   M4: 1 line  x 30 hp-mult, speed 2.1, 30 waves   (plus 20-wave mode)
  //   M5/M6: 100 waves at hp-mult 1.3 (aso#09513 branch)
  // Per-wave enemy counts by wave number n (0-based):
  //   n < 48: 10 * paths, hp x1.33..2
  //   n == 48: 1 * paths, hp x12, speed x200/2.2
  //   n == 49: 30 * paths / (hpMult/1.3), hp x1.3
  //   n >= 50: 4 * paths, hp x3
  // M1 special-cases waves 9..16 (types 1..7) and overrides wave 9-16 counts.
  const ECONOMY = {
    startGold: 80,
    health: 20,
    leakCost: { 1: 25 },        // default 35
    speedFactor: { 1: 2.2, 2: 2.2, 3: 2.2, 4: 2.1 }
  };

  // ── Original wave model (aso#57425:3792-4306; agent-1 round 12) ──────────
  // Base hp per mission (r4): M1/M2/M5 = 20, M3/M4 = 30, M6 fallback 20.
  // Speed escalation (r18): 2.2 for M1-M3/M5, 2.1 for M4; applied once per
  // completed 7-wave cycle while n < 50 (aso#57425:4149-4167).
  // Normal waves cycle 7 positions; position 6 (n%7===5) is the BOSS wave and
  // position 7 (n%7===6) is a FLYING wave (aso#57425:4011-4081). n48 = flying
  // boss hp x12; n49 = swarm of 30 at hp base/1.3. Counts (aso#57846): 20,
  // except position 3 -> 1. M1 override n>=8: count 25, one line, no flying
  // (aso#57425:4086-4109). Spawn gap scales with the hp number: batch 2,
  // interval = hp/2 frames (aso#57425:4687-4693, Creep:1345) -> /64 seconds.
  const CYCLE_HP = [1, 1.33, 1.5, 1.66, 1.8, 3, 2];

  function waveBase(mission) {
    const id = mission.id;
    return { r4: (id === 3 || id === 4) ? 30 : 20, r18: id === 4 ? 2.1 : 2.2 };
  }

  function waveTable(mission, n) {
    const { r4, r18 } = waveBase(mission);
    const esc = n < 50 ? Math.pow(r18, Math.floor(n / 7)) : 1;
    const hpNum = (m) => {
      let v = r4 * esc * m;
      if (mission.id !== 1 && m < 3) v /= 2;   // ground waves hp /2 (non-M1)
      return Math.round(v);
    };
    const gap = (v) => Math.max(0.25, v / 64);
    const pos = n % 7;
    let out;
    if (n === 48) out = { count: 20, hp: 12, hpNum: hpNum(12), gap: gap(hpNum(12)), lines: 1, flying: true, boss: true };
    else if (n === 49) out = { count: 30, hp: 1 / 1.3, hpNum: hpNum(1 / 1.3), gap: gap(hpNum(1 / 1.3)), lines: 1, flying: false, boss: false };
    else if (pos === 5) out = { count: 20, hp: 3, hpNum: hpNum(3), gap: gap(hpNum(3)), lines: mission.id < 3 ? 3 : 2, flying: false, boss: true };
    else if (pos === 6) out = { count: 20, hp: 2, hpNum: hpNum(2), gap: gap(hpNum(2)), lines: 1, flying: true, boss: false };
    else if (pos === 2) out = { count: 1, hp: 1.5, hpNum: hpNum(1.5), gap: gap(hpNum(1.5)), lines: 1, flying: false, boss: false };
    else out = { count: 20, hp: CYCLE_HP[pos], hpNum: hpNum(CYCLE_HP[pos]), gap: gap(hpNum(CYCLE_HP[pos])), lines: 1, flying: false, boss: false };
    if (mission.id === 1 && n >= 8) {           // M1 special case
      out = Object.assign({}, out, { count: 25, lines: 1, flying: false });
    }
    return out;
  }

  // ── Missions ─────────────────────────────────────────────────────────────
  // Text transcribed verbatim from the original's text records.
  const MISSIONS = [
    {
      id: 1, thumb: 'mission1', map: 'map1',
      title: 'Mission 1',
      diff: 'Beginner.',
      lines: 1,
      money: 'lots of money.',
      waves: 20,
      startGold: 80,
      health: 20,
      hpMult: 2.2,
      unlockAfter: null,
      paths: 1
    },
    {
      id: 2, thumb: 'mission2', map: 'map1',
      title: 'Mission 2',
      diff: 'normal.',
      lines: 2,
      money: '',
      waves: 20,
      startGold: 80,
      health: 20,
      hpMult: 2.2,
      unlockAfter: 1,
      paths: 2
    },
    {
      id: 3, thumb: 'mission3', map: 'map2',
      title: 'Mission 3',
      diff: 'normal.',
      lines: 2,
      money: '',
      waves: 30,
      startGold: 80,
      health: 20,
      hpMult: 2.2,
      unlockAfter: 2,
      paths: 2
    },
    {
      id: 4, thumb: 'mission4', map: 'map3',
      title: 'Mission 4',
      diff: 'normal.',
      lines: 2,
      money: '',
      waves: 40,
      startGold: 80,
      health: 20,
      hpMult: 2.1,
      unlockAfter: 3,
      paths: 2
    },
    {
      id: 5, thumb: 'mission5', map: 'map4',
      title: 'Mission 5',
      diff: 'hard.',
      lines: 2,
      money: '',
      waves: 50,
      startGold: 80,
      health: 20,
      hpMult: 1.3,
      unlockAfter: 4,
      paths: 2
    },
    {
      id: 6, thumb: 'mission6', map: 'map2',
      title: 'Mission 6',
      diff: 'expert.',
      lines: 2,
      money: '',
      waves: 100,
      startGold: 80,
      health: 20,
      hpMult: 1.3,
      unlockAfter: 5,
      paths: 2
    }
  ];

  // ── Aliens ───────────────────────────────────────────────────────────────
  // The original 480x128 sheet holds 16 columns x 3 rows of 30x~40 aliens.
  // Column index picks the species; the three rows are walk frames.
  const ALIEN_SHEET = { cols: 16, rows: 3, cw: 30, ch: 42 };

  // Species table. `tier` gates which waves introduce them.
  const ALIENS = [
    { id: 0,  col: 0,  hp: 30,   speed: 26, gold: 1,  score: 1,  flying: false },
    { id: 1,  col: 1,  hp: 45,   speed: 24, gold: 1,  score: 1,  flying: false },
    { id: 2,  col: 2,  hp: 65,   speed: 22, gold: 2,  score: 2,  flying: false },
    { id: 3,  col: 3,  hp: 90,   speed: 30, gold: 2,  score: 2,  flying: true  },
    { id: 4,  col: 4,  hp: 130,  speed: 20, gold: 3,  score: 3,  flying: false },
    { id: 5,  col: 5,  hp: 175,  speed: 28, gold: 3,  score: 3,  flying: true  },
    { id: 6,  col: 6,  hp: 230,  speed: 18, gold: 4,  score: 4,  flying: false },
    { id: 7,  col: 7,  hp: 300,  speed: 26, gold: 5,  score: 5,  flying: false },
    { id: 8,  col: 8,  hp: 400,  speed: 22, gold: 6,  score: 6,  flying: false },
    { id: 9,  col: 9,  hp: 540,  speed: 30, gold: 7,  score: 8,  flying: true  },
    { id: 10, col: 10, hp: 720,  speed: 20, gold: 9,  score: 10, flying: false },
    { id: 11, col: 11, hp: 960,  speed: 24, gold: 11, score: 13, flying: false },
    { id: 12, col: 12, hp: 1300, speed: 22, gold: 14, score: 17, flying: false },
    { id: 13, col: 13, hp: 1750, speed: 28, gold: 18, score: 22, flying: true  },
    { id: 14, col: 14, hp: 2400, speed: 20, gold: 24, score: 30, flying: false },
    { id: 15, col: 15, hp: 3300, speed: 26, gold: 32, score: 40, flying: false }
  ];

  // ── Wave generation ──────────────────────────────────────────────────────
  // Deterministic: same mission + wave index always yields the same wave.
  // Counts/hp follow the original's wave table (waveTable above); species
  // escalate with wave number so later waves mix in stronger aliens.
  function buildWave(mission, waveIndex) {
    const t = waveTable(mission, waveIndex);
    const lines = mission.lines;
    const perLine = Math.max(1, Math.round(t.count / lines));

    // Species available grow with progress; bias toward strongest.
    const progress = waveIndex / Math.max(1, mission.waves - 1);
    const maxSpecies = Math.min(
      ALIENS.length,
      3 + Math.floor(progress * (ALIENS.length - 3)) + (mission.id >= 4 ? 2 : 0)
    );

    const groups = [];
    for (let l = 0; l < lines; l++) {
      const count = Math.max(1, l === lines - 1 ? t.count - perLine * (lines - 1) : perLine);
      const seed = (waveIndex * 31 + l * 17 + mission.id * 7) % maxSpecies;
      const species = [];
      for (let i = 0; i < count; i++) {
        // strongest-first bias within the available pool
        const idx = Math.min(
          maxSpecies - 1,
          Math.max(0, maxSpecies - 1 - ((seed + i * 3) % maxSpecies))
        );
        species.push(ALIENS[idx]);
      }
      groups.push({ line: l, species, gap: t.gap, hpMult: t.hp, flying: !!t.flying });
    }

    // Boss waves: cycle position 6 (every 7th) plus n48/n49 specials carry
    // t.boss; one very tough alien rides the last group.
    if (t.boss) {
      const b = ALIENS[Math.min(ALIENS.length - 1, maxSpecies + 2)];
      groups.push({ line: 0, species: [b], gap: 1.2, boss: true, hpMult: t.hp, flying: !!t.flying });
    }

    return { index: waveIndex, groups, boss: !!t.boss };
  }

  // ── Paths ────────────────────────────────────────────────────────────────
  // Enemy routes in STAGE coordinates (0..672, 0..504). Legacy reference
  // polylines; the live routes come from the small-grid BFS (ROUTES below).
  // Grid: ox=16, oy=42, cell=16, 26 cols x 20 rows; corridor midlines match.
  const PATHS = {
    1: [
      // Single line: enter mid-left, snake down and up, exit right.
      [{ x: -24, y: 218 }, { x: 96, y: 218 }, { x: 96, y: 122 },
       { x: 256, y: 122 }, { x: 256, y: 314 }, { x: 448, y: 314 }]
    ],
    2: [
      // Line A: top route.
      [{ x: -24, y: 90 }, { x: 192, y: 90 }, { x: 192, y: 314 }, { x: 448, y: 314 }],
      // Line B: bottom route.
      [{ x: -24, y: 314 }, { x: 128, y: 314 }, { x: 128, y: 186 },
       { x: 320, y: 186 }, { x: 320, y: 314 }, { x: 448, y: 314 }]
    ]
  };

  // Spawn/exit grid rows per line count, in SMALL (16px) rows on the
  // aligned grid (oy=48: row r center = 56+16r). These rows are the road
  // rows of PATHS below, so spawn/exit sit on the road and BFS starts/ends
  // there. The engine runs a BFS over the small grid between these rows on
  // every (re)build, so turrets placed beside the road force the aliens to
  // detour around them - exactly like the original's grid path builder
  // (aso#69111 in aso#25117.pcode). Road cells themselves reject towers.
  //   sr = spawn row (left edge), er = exit row (right edge).
  const ROUTES = {
    1: [{ sr: 10, er: 16 }],
    2: [{ sr: 2, er: 16 }, { sr: 16, er: 16 }]
  };

  // Alien walk speed: species.speed * MOVE_PXPS pixels per second (the
  // original's Creep moves at a per-species pace, not an exponential ease).
  const MOVE_PXPS = 3.2;

  global.Data = {
    STAGE, FIELD, GRID, MAP_OFFSET,
    TOWERS, SELL_RATIO, rateLabel,
    MISSIONS,
    ECONOMY, waveTable,
    ALIENS, ALIEN_SHEET,
    PATHS, ROUTES, MOVE_PXPS,
    buildWave
  };
})(window);
