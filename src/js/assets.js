/* assets.js — load every sprite/sound used by the remake.
   All paths are relative to the site root (index.html). */
(function (global) {
  'use strict';

  const IMG = {
    // maps & UI
    ui_frame:   'src/assets/ui_frame.png',
    map1:       'src/assets/map1.png',
    map2:       'src/assets/map2.png',
    map3:       'src/assets/map3.png',
    map4:       'src/assets/map4.png',
    // turret icons (32x32)
    turret_vulcan:  'src/assets/turret_vulcan.png',
    turret_plasma:  'src/assets/turret_plasma.png',
    turret_gatling: 'src/assets/turret_gatling.png',
    turret_deca:    'src/assets/turret_deca.png',
    turret_freeze:  'src/assets/turret_freeze.png',
    turret_sonic:   'src/assets/turret_sonic.png',
    icon_gold:      'src/assets/icon_gold.png',
    // bars / strips / sheets
    bar_empty: 'src/assets/bar_health_empty.png',
    bar_full:  'src/assets/bar_health_full.png',
    fan_strip: 'src/assets/fan_strip.png',
    aliens:    'src/assets/aliens_sheet.png',
    // mission thumbnails (140x113)
    mission1: 'src/assets/mission1.png',
    mission2: 'src/assets/mission2.png',
    mission3: 'src/assets/mission3.png',
    mission4: 'src/assets/mission4.png',
    mission5: 'src/assets/mission5.png',
    mission6: 'src/assets/mission6.png',
    // banners
    banner1: 'src/assets/341.png',
    banner2: 'src/assets/344.png',
    // full-stage backgrounds decoded from the SWF vector shapes
    bg_title:   'src/assets/bg_title.png',
    bg_menu:    'src/assets/bg_menu.png',
    bg_help:    'src/assets/bg_help.png',
    // HUD chrome (334.png) and its cropped pieces
    hud_chrome:  'src/assets/hud_chrome.png',
    hud_health:  'src/assets/hud_health.png',
    hud_gold:    'src/assets/hud_gold.png',
    hud_score:   'src/assets/hud_score.png',
    hud_quit:    'src/assets/hud_quit.png',
    hud_time:    'src/assets/hud_time.png',
    hud_level:   'src/assets/hud_level.png',
    hud_start:   'src/assets/hud_start.png',
    hud_nextwave:'src/assets/hud_nextwave.png',
    hud_mute:    'src/assets/hud_mute.png',
    hud_stats1:  'src/assets/hud_stats1.png',
    hud_stats2:  'src/assets/hud_stats2.png',
    // real palette turret tiles (photo + label), 54x52
    tur_vulcan:  'src/assets/tur_vulcan.png',
    tur_plasma:  'src/assets/tur_plasma.png',
    tur_gatling: 'src/assets/tur_gatling.png',
    tur_deca:    'src/assets/tur_deca.png',
    tur_freeze:  'src/assets/tur_freeze.png',
    tur_sonic:   'src/assets/tur_sonic.png'
  };

  // Effect frame ranges, exported by FFDec with their original character ids.
  const FX = {
    // green -> white glow burst (SPLAT) : 132..178 step 2  (24 frames)
    glow: range(132, 178, 2),
    // red blood splat : 193..215 step 2 (12 frames)
    splat: range(193, 215, 2),
    // yellow -> red sun : 218..236 step 2 (10 frames)
    sun: range(218, 236, 2),
    // blue sparkle projectile : 119,121,125,127,129
    spark: [119, 121, 125, 127, 129],
    // small muzzle flash 30x22
    muzzle: [89],
    // laser/beam 18x9
    beam: [117],
    // progress bar 135x13
    progbar: [284]
  };

  function range(a, b, step) {
    const out = [];
    for (let i = a; i <= b; i += step) out.push(i);
    return out;
  }

  const SND = {
    music:  'src/assets/sfx/music.mp3',
    loop:   'src/assets/sfx/sfx_bg_loop.mp3',
    long:   'src/assets/sfx/sfx_long.flv',
    splat:  'src/assets/sfx/sfx_splat.mp3',
    pop:    'src/assets/sfx/sfx_pop.mp3',
    thunk:  'src/assets/sfx/sfx_thunk.flv',
    short:  'src/assets/sfx/sfx_short.flv',
    click:  'src/assets/sfx/sfx_click.mp3',
    beep:   'src/assets/sfx/sfx_beep.mp3',
    tick:   'src/assets/sfx/sfx_tick.mp3',
    ui:     'src/assets/sfx/sfx_ui.mp3',
    ui2:    'src/assets/sfx/sfx_ui2.mp3'
  };

  function loadImage(src) {
    return new Promise((res, rej) => {
      const im = new Image();
      im.onload = () => res(im);
      im.onerror = () => rej(new Error('image failed: ' + src));
      im.src = src;
    });
  }

  function loadAudio(src) {
    return new Promise((res) => {
      const a = new Audio();
      a.preload = 'auto';
      let done = false;
      const finish = () => { if (!done) { done = true; res(a); } };
      a.addEventListener('canplaythrough', finish, { once: true });
      a.addEventListener('error', finish, { once: true });
      a.src = src;
      // Some browsers never fire canplaythrough for tiny clips.
      setTimeout(finish, 4000);
    });
  }

  async function loadAll(onProgress) {
    const images = {};
    const audio = {};
    const imgKeys = Object.keys(IMG);
    const sndKeys = Object.keys(SND);
    const total = imgKeys.length + sndKeys.length;
    let n = 0;
    const tick = (label) => {
      n++;
      if (onProgress) onProgress(n, total, label);
    };

    for (const k of imgKeys) { images[k] = await loadImage(IMG[k]); tick(k); }
    for (const k of sndKeys) { audio[k] = await loadAudio(SND[k]); tick(k); }

    // Numbered effect frames
    const fx = {};
    for (const [name, ids] of Object.entries(FX)) {
      fx[name] = [];
      for (const id of ids) {
        fx[name].push(await loadImage(`${'src/assets'}/${id}.png`));
        tick(name + id);
      }
    }

    return { images, audio, fx };
  }

  global.Assets = { IMG, SND, FX, loadAll };
})(window);