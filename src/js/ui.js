/* ui.js — drawing helpers and the screen chrome taken from ui_frame.png. */
(function (global) {
  'use strict';

  const { STAGE, FIELD, GRID } = global.Data;

  // ── palette lifted from the original screenshots ─────────────────────────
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

  // ── text ─────────────────────────────────────────────────────────────────
  // The original uses "Visitor TT1 BRK", a squarish sci-fi face. We approximate
  // with a monospace stack and letter-spacing to keep the same feel.
  function font(size, weight) {
    return `${weight || ''} ${size}px "Visitor TT1 BRK", "Consolas", "DejaVu Sans Mono", monospace`.trim();
  }

  function text(ctx, str, x, y, opts = {}) {
    const {
      size = 10, color = C.text, align = 'left', baseline = 'top',
      weight = '', spacing = 0, shadow = null
    } = opts;
    ctx.save();
    ctx.font = font(size, weight);
    ctx.textAlign = align;
    ctx.textBaseline = baseline;
    if (spacing) {
      // manual letter-spacing
      const chars = [...str];
      const widths = chars.map(ch => ctx.measureText(ch).width + spacing);
      const total = widths.reduce((a, w) => a + w, 0) - spacing;
      let cx = x;
      if (align === 'center') cx = x - total / 2;
      else if (align === 'right') cx = x - total;
      const xs = [];
      chars.forEach((ch, i) => { xs.push(cx); cx += widths[i]; });
      if (shadow) {
        ctx.fillStyle = shadow;
        chars.forEach((ch, i) => ctx.fillText(ch, xs[i] + 1, y + 1));
      }
      ctx.fillStyle = color;
      chars.forEach((ch, i) => ctx.fillText(ch, xs[i], y));
    } else {
      if (shadow) { ctx.fillStyle = shadow; ctx.fillText(str, x + 1, y + 1); }
      ctx.fillStyle = color;
      ctx.fillText(str, x, y);
    }
    ctx.restore();
  }

  function textWidth(ctx, str, size, spacing = 0) {
    ctx.save();
    ctx.font = font(size);
    const w = spacing
      ? [...str].reduce((a, ch) => a + ctx.measureText(ch).width + spacing, 0)
      : ctx.measureText(str).width;
    ctx.restore();
    return w;
  }

  // ── primitives ───────────────────────────────────────────────────────────
  function panel(ctx, x, y, w, h, opts = {}) {
    const { fill = C.panel, line = C.panelLine, inset = true } = opts;
    ctx.save();
    ctx.fillStyle = fill;
    ctx.fillRect(x, y, w, h);
    if (inset) {
      // bevel: dark top/left, light bottom/right — matches the original chrome
      ctx.strokeStyle = 'rgba(0,0,0,.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + .5, y + h - .5); ctx.lineTo(x + .5, y + .5); ctx.lineTo(x + w - .5, y + .5);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.10)';
      ctx.beginPath();
      ctx.moveTo(x + w - .5, y + .5); ctx.lineTo(x + w - .5, y + h - .5); ctx.lineTo(x + .5, y + h - .5);
      ctx.stroke();
    }
    if (line) {
      ctx.strokeStyle = line;
      ctx.strokeRect(x + .5, y + .5, w - 1, h - 1);
    }
    ctx.restore();
  }

  function button(ctx, b, hovered, pressed) {
    const { x, y, w, h, label, size = 9 } = b;
    const dy = pressed ? 1 : 0;
    ctx.save();
    // base
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    if (b.disabled) { g.addColorStop(0, '#2a3038'); g.addColorStop(1, '#20262d'); }
    else if (hovered) { g.addColorStop(0, '#3c4855'); g.addColorStop(1, '#2a333d'); }
    else { g.addColorStop(0, '#333c47'); g.addColorStop(1, '#242b34'); }
    ctx.fillStyle = g;
    ctx.fillRect(x, y + dy, w, h);
    // border
    ctx.strokeStyle = b.disabled ? '#39424c' : (hovered ? C.cyan : '#4b5765');
    ctx.lineWidth = 1;
    ctx.strokeRect(x + .5, y + .5 + dy, w - 1, h - 1);
    // label
    text(ctx, label, x + w / 2, y + h / 2 + dy, {
      size, align: 'center', baseline: 'middle',
      color: b.disabled ? C.disabled : (hovered ? '#eaf7ff' : C.cyan),
      spacing: 0.6
    });
    ctx.restore();
  }

  // ── hit testing ──────────────────────────────────────────────────────────
  function hit(b, mx, my) {
    return mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h;
  }

  // ── HUD widgets ──────────────────────────────────────────────────────────
  // Health bar: the original uses a 20-segment green bar (bar_health_*.png).
  function healthBar(ctx, x, y, w, h, ratio) {
    const segs = 20;
    ctx.save();
    // track
    ctx.fillStyle = '#0a0d10';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#4b5765';
    ctx.strokeRect(x + .5, y + .5, w - 1, h - 1);
    const filled = Math.ceil(ratio * segs);
    const sw = (w - 4) / segs;
    for (let i = 0; i < filled; i++) {
      const sx = x + 2 + i * sw;
      const g = ctx.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, '#b6ff9e');
      g.addColorStop(.5, C.health);
      g.addColorStop(1, C.healthDark);
      ctx.fillStyle = g;
      ctx.fillRect(sx, y + 2, sw - 1, h - 4);
    }
    ctx.restore();
  }

  // Numeric readout box (GOLD / SCORE / TIME / LEVEL)
  function readout(ctx, x, y, w, h, label, value, valueColor) {
    panel(ctx, x, y, w, h, { fill: C.panelIn });
    text(ctx, label, x + 6, y + h / 2, { size: 8, color: C.textDim, baseline: 'middle', spacing: .5 });
    text(ctx, String(value), x + w - 8, y + h / 2, {
      size: 10, color: valueColor || C.cyan, align: 'right', baseline: 'middle', spacing: .4
    });
  }

  global.UI = { C, font, text, textWidth, panel, button, hit, healthBar, readout };
})(window);