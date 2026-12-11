/* main.js — boot, asset loading, fixed-timestep loop. */
(function () {
  'use strict';

  const canvas = document.getElementById('game');
  const loadEl = document.getElementById('load');
  const btnMute = document.getElementById('btnMute');
  const btnReset = document.getElementById('btnReset');

  Assets.loadAll((n, total, label) => {
    loadEl.textContent = `LOADING… ${n}/${total}`;
  }).then((assets) => {
    loadEl.style.display = 'none';
    const game = new Game(canvas, assets);
    window.__game = game;

    // fixed timestep at the original's 32 fps
    const STEP = 1 / 32;
    let prev = performance.now();
    let acc = 0;

    function frame(now) {
      const dt = Math.min(0.25, (now - prev) / 1000);
      prev = now;
      acc += dt;
      let guard = 0;
      while (acc >= STEP && guard++ < 8) {
        game.update(STEP);
        acc -= STEP;
      }
      game.hover = null;
      game.render();
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);

    btnMute.addEventListener('click', () => {
      game.setMuted(!game.muted);
      btnMute.textContent = game.muted ? 'UNMUTE' : 'MUTE';
    });

    btnReset.addEventListener('click', () => {
      localStorage.removeItem('xenoTactic.save.v2');
      game.save = { unlocked: 1, best: {} };
      game.screen = 'title';
    });

    // keyboard shortcuts matching the original's feel
    window.addEventListener('keydown', (e) => {
      if (game.screen !== 'play') return;
      if (e.key === ' ' || e.key === 'p' || e.key === 'P') {
        e.preventDefault();
        game.pressStart();
      } else if (e.key === 'n' || e.key === 'N') {
        if (!game.waveActive) game.pressStart();
      } else if (e.key === 'm' || e.key === 'M') {
        game.setMuted(!game.muted);
        btnMute.textContent = game.muted ? 'UNMUTE' : 'MUTE';
      } else if (e.key === 'Escape') {
        game.screen = 'missions';
      } else if (e.key >= '1' && e.key <= '6') {
        const def = Data.TOWERS[+e.key - 1];
        if (def) { game.paletteSel = def; game.selected = null; }
      }
    });
  }).catch((err) => {
    loadEl.textContent = 'LOAD ERROR: ' + err.message;
    console.error(err);
  });
})();