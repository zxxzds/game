/* phaser/src/main.js - Phaser 4 boot for Xeno Tactic port.
   Uses the scene lifecycle: preload() loads assets, create() sets up the scene. */
(function () {
  'use strict';

  const { IMG, SND, FX } = window.Assets;

  // Asset paths in assets.js are relative to the site root (index.html).
  // The Phaser page lives at /phaser/index.html, so prepend '../'.
  const PREFIX = '../';
  function fixPath(p) { return p.startsWith('src/') ? PREFIX + p : p; }


  const config = {
    type: Phaser.CANVAS,
    width: 672,
    height: 504,
    parent: 'wrap',
    backgroundColor: '#000000',
    pixelArt: true,
    preserveDrawingBuffer: true,
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH
    },
    scene: [window.PhaserGame]
  };

  const game = new Phaser.Game(config);

  const loadEl = document.getElementById('load');
  const btnMute = document.getElementById('btnMute');
  const btnReset = document.getElementById('btnReset');

  // Hook into the scene's preload to load assets
  const origPreload = window.PhaserGame.prototype.preload;
  window.PhaserGame.prototype.preload = function () {
    const total = Object.keys(IMG).length + Object.keys(SND).length +
      Object.values(FX).reduce((a, ids) => a + ids.length, 0);
    let n = 0;
    const tick = (label) => {
      n++;
      loadEl.textContent = 'LOADING… ' + n + '/' + total;
    };

    // Load images
    for (const [key, src] of Object.entries(IMG)) {
      this.load.image(key, fixPath(src));
    }

    // Load audio
    for (const [key, src] of Object.entries(SND)) {
      this.load.audio('sfx_' + key, fixPath(src));
    }

    // Load FX frames
    for (const [name, ids] of Object.entries(FX)) {
      for (const id of ids) {
        this.load.image('fx_' + name + '_' + id, PREFIX + 'src/assets/' + id + '.png');
      }
    }

    // Track progress
    this.load.on('progress', (p) => {
      loadEl.textContent = 'LOADING… ' + Math.round(p * 100) + '%';
    });

    this.load.on('complete', () => {
      loadEl.style.display = 'none';
      window.__phaserGame = game;
      window.__phaserScene = this;
    });

    if (origPreload) origPreload.call(this);
  };

  btnMute.addEventListener('click', () => {
    const scene = game.scene.getScene('MainScene');
    if (scene) {
      scene.setMuted(!scene.muted);
      btnMute.textContent = scene.muted ? 'UNMUTE' : 'MUTE';
    }
  });

  btnReset.addEventListener('click', () => {
    localStorage.removeItem('xenoTactic.save.v2');
    const scene = game.scene.getScene('MainScene');
    if (scene) {
      scene.save = { unlocked: 1, best: {} };
      scene.screen = 'title';
    }
  });
})();
