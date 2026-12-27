/**
 * WT Reticle Studio Pro - Interactive Vector & Art Editor for War Thunder .blk Custom Sights
 */
(function () {
  'use strict';

  const MIL_TO_UNIT = 0.0025;
  const BASE_SCALE = 700;
  const MAX_HISTORY = 50;
  const WT_RECOMMENDED_LIMIT = 8000;
  const MAX_RANGE_PREVIEW_DISTANCE = 10000;
  const MAX_TRACE_DIM = 2560;
  const MAX_TRACE_PIXELS = 5000000;
  const MOTION_COLORS = {
    static: '#e5e5e5',
    vertical: '#38bdf8',
    radial: '#f59e0b'
  };
  const LAYER_COLORS = {
    base: '#38bdf8',
    draw: '#34d399'
  };
  const AUTOSAVE_STORAGE_KEY = 'wt_reticle_studio_autosave_v1';
  const POST_SAVE_MODAL_HIDE_KEY = 'wt_reticle_studio_hide_post_save_v1';
  const WT_TEXT_METRICS = (window.ColorDotsEngine && window.ColorDotsEngine.WT_TEXT_METRICS) || {
    DOT_GLYPH: '\u2512',
    HBAR_GLYPH: '\u252A',
    VBAR_GLYPH: '\u2503',
    SIZE_SCALE: 0.018,
    BASELINE_OFFSET: 0.43,
    CAP_HEIGHT_EM: 0.711,
    LETTER_SPACING_EM: -0.04,
    X_OFFSET_EM: 0.018,
    CIRCLE_SCALE: 0.96,
    CIRCLE_RADIUS_EM: (754.0 / 2048) * 0.96,
    CIRCLE_CENTER_Y_RAW_EM: 648.5 / 2048,
    CIRCLE_TOTAL_EM: 2043.0 / 2048,
    CIRCLE_ARC_X_EM: 0.49885,
    CIRCLE_ARC_Y_OFFSET_EM: 0.43 - 0.3555,
    RENDERED_X_SHIFT_EM: 0.018 + 0.5 * (1 - 0.96) - 0.5 * (1 - 0.96) * (2043.0 / 2048),
    RENDERED_Y_SHIFT_EM: 0.43 - (0.3555 - 0.96 * 0.3166) - 0.96 * (648.5 / 2048)
  };

  function syncThemeColorsFromCss() {
    if (typeof window === 'undefined' || !window.getComputedStyle) return;
    const cs = window.getComputedStyle(document.documentElement);
    const getVar = (name, fallback) => (cs.getPropertyValue(name) || '').trim() || fallback;
    MOTION_COLORS.static = getVar('--motion-static-color', '#e5e5e5');
    MOTION_COLORS.vertical = getVar('--motion-vertical-color', '#38bdf8');
    MOTION_COLORS.radial = getVar('--motion-radial-color', '#f59e0b');
    LAYER_COLORS.base = getVar('--base-color', '#38bdf8');
    LAYER_COLORS.draw = getVar('--draw-color', '#34d399');
  }

  // =========================================================================
  // Application State
  // =========================================================================
  const state = {
    fileName: '3.blk',
    fileHandle: null,
    sightsDirHandle: null,
    sightsCatalog: {}, // { [name]: rawBlkString }
    lastPresetsStamp: window.WT_PRESETS_STAMP || 0,

    doc: BlkParser.createBlankDoc(),
    previewMode: 'day', // 'day' | 'light' | 'thermal' | 'nvg' | 'blueprint' | 'motion'
    tool: 'select',
    spacePanning: false,

    cam: {
      x: 0,
      y: 0,
      scale: BASE_SCALE,
      viewRot: 0
    },

    layers: {
      base: { visible: true, locked: false },
      draw: { visible: true, locked: false }
    },

    options: {
      mirrorX: false,
      mirrorY: false,
      snapGrid: false,
      snapVertex: true,
      showGrid: true,
      showTicks: false,
      colorLayers: false,
      colorMotion: false,
      contrastHalo: false,
      showHudOverlay: false,
      exportBase: true,
      overlayMode: 'append', // 'append' | 'replace'
      gridStep: 0.025,
      defaultMove: false,
      defaultThousandth: false,
      defaultMoveRadial: false,
      marqueeMode: 'box', // 'box' | 'lasso'
      selectFilter: 'all', // 'all' | 'line' | 'quad' | 'circle' | 'text'
      brushMode: 'lines', // 'lines' | 'quadRibbon' | 'closedFill'
      simplifyTol: 0.0012,
      brushWidth: 0.004,
      brushStabilizer: 0.35,
      brushTaper: false,
      brushRoundCaps: false,
      splineMode: 'lines', // 'lines' | 'quadRibbon'
      splineSegs: 12,
      shapeMode: 'lines', // 'lines' | 'quads' | 'nativeCircle'
      circleSegs: 36,
      arcStart: 0,
      arcEnd: 360,
      stampType: 'chevron', // 'chevron' | 'star' | 'sparkle' | 'ngon' | 'cross' | 'heart' | 'checkmark'
      stampPoints: 5,
      stampInner: 0.45,
      eraserMode: 'split', // 'split' | 'whole'
      eraserFilter: 'all', // 'all' | 'line' | 'quad' | 'circle' | 'text'
      eraserRadius: 16,
      hatchInput: 'wand', // 'wand' | 'poly'
      hatchOutput: 'lines', // 'lines' | 'cross' | 'quads' | 'solid'
      hatchAngle: 45,
      hatchSpacing: 0.012,
      hatchWidth: 0.004,
      wandGapPx: 2
    },

    refImage: {
      img: null,
      name: '',
      loadId: 0,
      visible: true,
      editOnCanvas: false,
      opacity: 0.45,
      scale: 0.45,
      x: 0,
      y: 0,
      rotation: 0
    },

    toneImage: {
      img: null,
      name: '',
      loadId: 0,
      visible: false,
      opacity: 0.45,
      offsetX: 0,
      offsetY: 0,
      scaleMult: 1.0
    },

    traceCrop: {
      active: false,
      editing: false,
      x0: 0,
      y0: 0,
      x1: 1,
      y1: 1
    },

    tracePreview: {
      lines: [],
      quads: [],
      texts: [],
      maskCanvas: null,
      meta: { outlines: 0, hatch: 0, solid: 0, gridW: 0, gridH: 0, capped: false },
      version: 0,
      dirty: false,
      timer: null
    },
    colorDots: {
      runId: 0,
      running: false,
      worker: null,
      rafId: 0,
      regenTimer: 0,
      session: null,
      activePromise: null,
      resolveRun: null,
      fullElements: [],
      sourceCropSig: '',
      percent: 0,
      stage: ''
    },
    eyedropper: null,
    autosaveTimer: 0,
    lastTraceIds: new Set(),
    lastBallisticGenIds: new Set(),
    nextRefImageId: 0,
    drawnImageIds: new Set(),
    lastTraceSourceIds: new Set(),
    optimizerBaseline: null,
    selOptimizerBaseline: null,

    selection: new Set(),
    clipboard: [],
    history: [],
    historyIndex: -1,

    pointer: {
      screenX: 0,
      screenY: 0,
      worldX: 0,
      worldY: 0,
      snappedX: 0,
      snappedY: 0,
      snapHit: false,
      inside: false
    },
    drag: null,
    polyPoints: [],
    pendingLineStart: null,
    editingTextTarget: null,

    radialTarget: 'main',
    rangePreview: {
      active: false,
      playing: false,
      distance: 0,
      maxDistance: 3200,
      speed: 935,
      dragK: 0.00011,
      zoomMult: 1.0,
      shellKey: 'auto',
      showGuides: false,
      playDir: 1,
      pauseUntil: 0,
      lastTs: 0
    },
    hudEditor: {
      editOnCanvas: false,
      selectedWidget: 'rangefinder',
      colorMode: 'day',
      snapGuides: [],
      widgetScreenBoxes: {}
    },
    hudBackdrop: {
      key: '',
      customName: '',
      customText: '',
      doc: null,
      source: 'builtin'
    },
    hudSim: {
      active: false,
      startTs: 0,
      rfDuration: 2.2,
      reloadDuration: 5.0
    }
  };

  // =========================================================================
  // DOM References
  // =========================================================================
  const $ = (id) => document.getElementById(id);
  const canvas = $('reticleCanvas');
  const mainCtx = canvas.getContext('2d', { alpha: false });
  let ctx = mainCtx;
  const sceneCacheCanvas = document.createElement('canvas');
  const sceneCacheCtx = sceneCacheCanvas.getContext('2d', { alpha: false });
  const vectorCacheCanvas = document.createElement('canvas');
  const vectorCacheCtx = vectorCacheCanvas.getContext('2d', { alpha: true });
  const activeDragCanvas = document.createElement('canvas');
  const activeDragCtx = activeDragCanvas.getContext('2d', { alpha: true });
  const stage = $('canvasStage');

  const elHudCoords = $('hudCoords');
  const elSelTracePreviewStyle = $('selTracePreviewStyle');
  const elChkTraceLivePreview = $('chkTraceLivePreview');
  const elChkTraceTrueWidth = $('chkTraceTrueWidth');
  const elDebugWidget = $('debugPerfWidget');
  const elBtnDebugStats = $('btnDebugStats');
  const elDbgFps = $('dbgFps');
  const elDbgPath = $('dbgPath');
  const elDbgFrame = $('dbgFrame');
  const elDbgVecCache = $('dbgVecCache');
  const elDbgSelCache = $('dbgSelCache');
  const elDbgPrims = $('dbgPrims');
  const elDbgCanvas = $('dbgCanvas');
  const elDbgVram = $('dbgVram');
  const elDbgHeapLabel = $('dbgHeapLabel');
  const elDbgHeap = $('dbgHeap');

  const debugPerf = {
    enabled: false,
    fpsFrames: 0,
    fpsWindowStart: 0,
    fps: 0,
    lastUiFlush: 0,
    lastRenderMs: 0,
    peakRenderMs: 0,
    renderPath: 'Idle',
    vecBakes: 0,
    lastVecBakeMs: 0,
    vecLastHit: true,
    selBakes: 0,
    lastSelBakeMs: 0,
    selLastHit: true
  };

  let canvasW = 800;
  let canvasH = 600;
  let dpr = window.devicePixelRatio || 1;
  let canvasRect = { left: 0, top: 0, width: 800, height: 600 };
  let needsRender = true;
  let sceneCacheDirty = true;
  let geomCacheDirty = true;
  let spatialIndexDirty = true;
  let panInteractive = false;
  let zoomInteractive = false;
  let zoomSettleTimer = 0;
  let rafId = 0;
  let pendingHudCoords = null;
  let lastHudCoordsText = '';
  let pendingHoverCheck = false;

  let selectionCacheDirty = true;
  let selectionSetVersion = 0;
  let selectionHasUnlocked = false;
  let selectedEntriesCache = [];
  let selectionBoundsCache = null;
  let selectionBoundsMilScale = 0;
  let selectionBoundsDrop = NaN;
  let inSelOptimize = false;

  const vectorCache = {
    valid: false,
    dirty: true,
    camX: 0,
    camY: 0,
    camScale: 1,
    dpr: 1,
    width: 0,
    height: 0,
    logicalW: 0,
    logicalH: 0,
    worldMinX: 0,
    worldMinY: 0,
    worldMaxX: 0,
    worldMaxY: 0,
    docFullyCached: false,
    excludeSelection: false,
    selectionSetVersion: -1,
    fastQuality: false,
    themeKey: '',
    milScale: 0,
    dropCanvas: NaN,
    lineWidthPx: 0,
    fontMult: 0,
    traceSig: ''
  };

  const activeDragCache = {
    valid: false,
    dirty: true,
    mode: '',
    camX: 0,
    camY: 0,
    camScale: 1,
    dpr: 1,
    width: 0,
    height: 0,
    logicalW: 0,
    logicalH: 0,
    worldMinX: 0,
    worldMinY: 0,
    worldMaxX: 0,
    worldMaxY: 0,
    selMinX: 0,
    selMinY: 0,
    selMaxX: 0,
    selMaxY: 0,
    selFullyCached: false,
    selectionSetVersion: -1,
    fastQuality: false,
    themeKey: '',
    milScale: 0,
    dropCanvas: NaN,
    lineWidthPx: 0,
    fontMult: 0
  };

  function refreshCanvasRect() {
    canvasRect = canvas.getBoundingClientRect();
  }

  // =========================================================================
  // Utility & Coordinate Math
  // =========================================================================
  let renderingRotatedCtx = false;

  function worldToStage(wx, wy) {
    return {
      x: canvasW / 2 + (wx - state.cam.x) * state.cam.scale,
      y: canvasH / 2 + (wy - state.cam.y) * state.cam.scale
    };
  }

  function withViewRotation(targetCtx, fn) {
    const vr = state.cam.viewRot || 0;
    if (Math.abs(vr) < 1e-7) {
      fn();
      return;
    }
    targetCtx.save();
    targetCtx.translate(canvasW * 0.5, canvasH * 0.5);
    targetCtx.rotate(vr);
    targetCtx.translate(-canvasW * 0.5, -canvasH * 0.5);
    const prevRot = renderingRotatedCtx;
    renderingRotatedCtx = true;
    try {
      fn();
    } finally {
      renderingRotatedCtx = prevRot;
      targetCtx.restore();
    }
  }

  function stageToScreen(stx, sty) {
    const vr = state.cam.viewRot || 0;
    if (Math.abs(vr) < 1e-7) return { x: stx, y: sty };
    const cx = canvasW * 0.5;
    const cy = canvasH * 0.5;
    const dx = stx - cx;
    const dy = sty - cy;
    const cos = Math.cos(vr);
    const sin = Math.sin(vr);
    return {
      x: cx + dx * cos - dy * sin,
      y: cy + dx * sin + dy * cos
    };
  }

  function screenToStage(sx, sy) {
    const vr = state.cam.viewRot || 0;
    if (Math.abs(vr) < 1e-7) return { x: sx, y: sy };
    const cx = canvasW * 0.5;
    const cy = canvasH * 0.5;
    const dx = sx - cx;
    const dy = sy - cy;
    const cos = Math.cos(vr);
    const sin = Math.sin(vr);
    return {
      x: cx + dx * cos + dy * sin,
      y: cy - dx * sin + dy * cos
    };
  }

  function worldToScreen(wx, wy) {
    const st = worldToStage(wx, wy);
    return renderingRotatedCtx ? st : stageToScreen(st.x, st.y);
  }

  function screenToWorld(sx, sy) {
    const st = screenToStage(sx, sy);
    return {
      x: (st.x - canvasW / 2) / state.cam.scale + state.cam.x,
      y: (st.y - canvasH / 2) / state.cam.scale + state.cam.y
    };
  }

  function getViewSpanHalfExtents() {
    const vr = state.cam.viewRot || 0;
    if (Math.abs(vr) < 1e-7) {
      return { halfW: canvasW * 0.5, halfH: canvasH * 0.5 };
    }
    const diag = Math.hypot(canvasW * 0.5, canvasH * 0.5);
    return { halfW: diag, halfH: diag };
  }

  function setVisualRotationDeg(deg) {
    let norm = ((deg % 360) + 360) % 360;
    if (norm > 180) norm -= 360;
    state.cam.viewRot = (norm * Math.PI) / 180;
    const btn = $('btnViewRotReset');
    if (btn) btn.textContent = `${Math.round(norm)}°`;
    requestViewRender();
  }

  function getTextFontMult(header = state.doc.header) {
    const r = header?.reticle;
    if (r && r.included && r.overridden) {
      return Math.max(0.05, r.fontSize || 0.7);
    }
    return Math.max(0.05, header?.fontSizeMult || 1);
  }

  function isSoloWtCircleText(t) {
    return !!(t && t.text === WT_TEXT_METRICS.DOT_GLYPH);
  }

  function isSoloWtHBarText(t) {
    return !!(t && t.text === WT_TEXT_METRICS.HBAR_GLYPH);
  }

  function getWtTextCircleWorld(t, milScale, dropCanvas, effFontMult = getTextFontMult()) {
    const th = !!t.thousandth;
    const xf = getElementRadialTransform('text', t, milScale, dropCanvas);
    let wx = toCanvasUnit(t.x, th, milScale);
    let wy = toCanvasUnit(t.y, th, milScale);
    if (xf.totalRad) {
      const p = rotatePointCCW(wx, wy, xf.rcx, xf.rcy, xf.totalRad);
      wx = p.x;
      wy = p.y;
    }
    wy += xf.shiftY;
    const safeSize = (typeof t.size === 'number' && t.size > 0) ? t.size : 1;
    const fontSizeSight = safeSize * WT_TEXT_METRICS.SIZE_SCALE * effFontMult;
    const align = t.align || 0;
    let shiftX = WT_TEXT_METRICS.RENDERED_X_SHIFT_EM;
    if (align === 1) shiftX = WT_TEXT_METRICS.X_OFFSET_EM + WT_TEXT_METRICS.CIRCLE_ARC_X_EM;
    else if (align === -1) shiftX = WT_TEXT_METRICS.X_OFFSET_EM - WT_TEXT_METRICS.CIRCLE_TOTAL_EM + WT_TEXT_METRICS.CIRCLE_ARC_X_EM;
    return {
      cx: wx + shiftX * fontSizeSight,
      cy: wy + WT_TEXT_METRICS.RENDERED_Y_SHIFT_EM * fontSizeSight,
      r: WT_TEXT_METRICS.CIRCLE_RADIUS_EM * fontSizeSight,
      wx,
      wy,
      fontSizeSight
    };
  }

  const rgbaStringCache = new Map();
  function formatRgbaCache(c) {
    if (!c || !Number.isFinite(c.r)) return null;
    const r = Math.max(0, Math.min(255, Math.round(c.r)));
    const g = Math.max(0, Math.min(255, Math.round(c.g)));
    const b = Math.max(0, Math.min(255, Math.round(c.b)));
    const a = Number.isFinite(c.a) ? Math.max(0, Math.min(255, Math.round(c.a))) : 255;
    const key = (((r & 255) << 24) | ((g & 255) << 16) | ((b & 255) << 8) | (a & 255)) >>> 0;
    let cached = rgbaStringCache.get(key);
    if (cached === undefined) {
      cached = a === 255 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${(a / 255).toFixed(3)})`;
      if (rgbaStringCache.size >= 2048) rgbaStringCache.clear();
      rgbaStringCache.set(key, cached);
    }
    return cached;
  }

  function getMilUnitScale() {
    const mode = state.doc?.header?.thousandthMode || 'ussr';
    if (mode === 'nato') return MIL_TO_UNIT * (6000 / 6400);
    if (mode === 'real') return MIL_TO_UNIT * (6000 / 6283.1853);
    return MIL_TO_UNIT;
  }

  function getActiveMilUnitScale() {
    const base = getMilUnitScale();
    const zoom = state.rangePreview.active ? (state.rangePreview.zoomMult || 1) : 1;
    return base * zoom;
  }

  function inferDragK(bulletType, speed) {
    const bt = String(bulletType || '').toLowerCase();
    if (bt.includes('apds_fs') || bt.includes('apfsds') || speed > 1300) return 0.000045;
    if (bt.includes('he_') || bt.includes('heat') || bt.includes('smoke') || speed < 780) return 0.00016;
    return 0.00011;
  }

  function computeBallisticDropMrad(distMeters, speedMps, dragK = 0.00011) {
    if (!Number.isFinite(distMeters) || distMeters <= 0 || !Number.isFinite(speedMps) || speedMps <= 10) return 0;
    const g = 9.81;
    if (!dragK || dragK < 1e-7) {
      return (1000 * g * distMeters) / (2 * speedMps * speedMps);
    }
    const kd = Math.min(20, dragK * distMeters);
    const ekd = Math.exp(kd) - 1;
    const t = ekd / (dragK * speedMps);
    const dropMeters = 0.5 * g * t * t;
    return (1000 * dropMeters) / distMeters;
  }

  function getActiveRefImage() {
    return state.refImage.img || state.toneImage.img || null;
  }

  /**
   * Construct a CW-wound quad { tl, tr, br, bl } in Y-down world coordinates.
   */
  function makeNormalizedQuad(p0, p1, p2, p3) {
    const a2 =
      (p0.x * p1.y - p1.x * p0.y) +
      (p1.x * p2.y - p2.x * p1.y) +
      (p2.x * p3.y - p3.x * p2.y) +
      (p3.x * p0.y - p0.x * p3.y);
    return a2 < 0
      ? { tl: p0, tr: p3, br: p2, bl: p1 }
      : { tl: p0, tr: p1, br: p2, bl: p3 };
  }

  function getPreviewDropMrad() {
    if (!state.rangePreview.active || state.rangePreview.distance <= 0) return 0;
    return computeBallisticDropMrad(
      state.rangePreview.distance,
      state.rangePreview.speed || 935,
      state.rangePreview.dragK
    );
  }

  function getPreviewDropCanvas() {
    const dropMrad = getPreviewDropMrad();
    return dropMrad === 0 ? 0 : dropMrad * getActiveMilUnitScale();
  }

  function toCanvasUnit(val, isThousandth, milScale = getActiveMilUnitScale()) {
    return isThousandth ? val * milScale : val;
  }

  function fromCanvasUnit(val, isThousandth, milScale = getActiveMilUnitScale()) {
    return isThousandth ? val / milScale : val;
  }

  function rotatePointCCW(px, py, cx, cy, rad) {
    if (!rad) return { x: px, y: py };
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const dx = px - cx;
    const dy = py - cy;
    return {
      x: cx + dx * cos + dy * sin,
      y: cy - dx * sin + dy * cos
    };
  }

  function getElementBaseRefCanvas(kind, item, milScale) {
    const th = !!item.thousandth;
    if (kind === 'line') {
      return {
        x: toCanvasUnit((item.x1 + item.x2) * 0.5, th, milScale),
        y: toCanvasUnit((item.y1 + item.y2) * 0.5, th, milScale)
      };
    }
    if (kind === 'quad') {
      return {
        x: toCanvasUnit((item.tl.x + item.tr.x + item.br.x + item.bl.x) * 0.25, th, milScale),
        y: toCanvasUnit((item.tl.y + item.tr.y + item.br.y + item.bl.y) * 0.25, th, milScale)
      };
    }
    return {
      x: toCanvasUnit(item.x || 0, th, milScale),
      y: toCanvasUnit(item.y || 0, th, milScale)
    };
  }

  function getElementRadialTransform(kind, item, milScale = getActiveMilUnitScale(), dropCanvas = 0) {
    const th = !!item.thousandth;
    const hasAngle = Number.isFinite(item.radialAngle) && Math.abs(item.radialAngle) > 1e-6;
    const hasDynRadial = !!(item.moveRadial && dropCanvas !== 0);

    let shiftY = 0;
    if (!item.moveRadial && item.move && dropCanvas !== 0) {
      shiftY = state.doc?.header?.applyCorrectionToGun === false ? dropCanvas : -dropCanvas;
    }

    if (!hasAngle && !hasDynRadial) {
      return { totalRad: 0, rcx: 0, rcy: 0, shiftY };
    }

    const rc = Array.isArray(item.radialCenter) && item.radialCenter.length >= 2 ? item.radialCenter : [0, 0];
    const rcx = toCanvasUnit(rc[0], th, milScale);
    const rcy = toCanvasUnit(rc[1], th, milScale);
    let totalRad = hasAngle ? (item.radialAngle * Math.PI) / 180 : 0;

    if (hasDynRadial) {
      const ref = getElementBaseRefCanvas(kind, item, milScale);
      const rCanvas = Math.max(0.01, Math.hypot(ref.x - rcx, ref.y - rcy));
      const speed = Number.isFinite(item.radialMoveSpeed) ? item.radialMoveSpeed : 1;
      totalRad += (speed * dropCanvas) / rCanvas;
    }

    return { totalRad, rcx, rcy, shiftY };
  }

  function formatCoord(n) {
    return Number.isFinite(n) ? n.toFixed(4) : '0.0000';
  }

  function showToast(msg, type = 'success') {
    const container = $('toastContainer');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 3400);
  }

  function showTaskProgress(title, detail = '', pct = null) {
    const overlay = $('taskProgressOverlay');
    if (!overlay) return;
    $('taskProgressTitle').textContent = title || 'Processing...';
    updateTaskProgress(detail, pct);
    overlay.hidden = false;
  }

  function updateTaskProgress(detail = '', pct = null) {
    const detailEl = $('taskProgressDetail');
    const barEl = $('taskProgressBar');
    const pctEl = $('taskProgressPct');
    if (detailEl) detailEl.textContent = detail || '';
    if (!barEl || !pctEl) return;
    if (pct === null || pct === undefined || !Number.isFinite(pct)) {
      barEl.classList.add('indeterminate');
      pctEl.textContent = '...';
    } else {
      const clamped = Math.max(0, Math.min(100, Math.round(pct)));
      barEl.classList.remove('indeterminate');
      barEl.style.width = `${clamped}%`;
      pctEl.textContent = `${clamped}%`;
    }
  }

  function hideTaskProgress() {
    const overlay = $('taskProgressOverlay');
    if (overlay) overlay.hidden = true;
  }

  function nextPaintFrame() {
    return new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
  }

  function scheduleFrame() {
    if (!rafId) {
      rafId = requestAnimationFrame(loop);
    }
  }

  function invalidateSelectionCache(membershipChanged = true) {
    selectionBoundsCache = null;
    selectionBoundsMilScale = 0;
    selectionBoundsDrop = NaN;
    if (membershipChanged) {
      selectionCacheDirty = true;
      selectedEntriesCache = [];
      selectionHasUnlocked = false;
      selectionSetVersion++;
      activeDragCache.valid = false;
      activeDragCache.dirty = true;
      if (!inSelOptimize && state.selOptimizerBaseline) {
        state.selOptimizerBaseline = null;
        if ($('btnUndoSelOptimize')) $('btnUndoSelOptimize').disabled = true;
      }
    }
  }

  function invalidateDocCaches() {
    geomCacheDirty = true;
    spatialIndexDirty = true;
    sceneCacheDirty = true;
    vectorCache.valid = false;
    vectorCache.dirty = true;
    activeDragCache.valid = false;
    activeDragCache.dirty = true;
    invalidateSelectionCache(true);
  }

  function requestRender() {
    needsRender = true;
    sceneCacheDirty = true;
    vectorCache.dirty = true;
    activeDragCache.valid = false;
    activeDragCache.dirty = true;
    zoomInteractive = false;
    if (zoomSettleTimer) {
      clearTimeout(zoomSettleTimer);
      zoomSettleTimer = 0;
    }
    geomCacheDirty = true;
    spatialIndexDirty = true;
    invalidateSelectionCache(true);
    scheduleFrame();
  }

  function requestViewRender() {
    needsRender = true;
    sceneCacheDirty = true;
    vectorCache.dirty = true;
    activeDragCache.dirty = true;
    zoomInteractive = false;
    if (zoomSettleTimer) {
      clearTimeout(zoomSettleTimer);
      zoomSettleTimer = 0;
    }
    scheduleFrame();
  }

  function requestPanZoomRender() {
    needsRender = true;
    sceneCacheDirty = true;
    scheduleFrame();
  }

  function requestOverlayRender() {
    needsRender = true;
    scheduleFrame();
  }

  // =========================================================================
  // Shape Helpers & Contiguous Geometry / Spatial Index Caches
  // =========================================================================
  function allShapes() {
    const d = state.doc;
    const out = [];
    for (let i = 0; i < d.quads.length; i++) out.push({ kind: 'quad', item: d.quads[i] });
    for (let i = 0; i < d.lines.length; i++) out.push({ kind: 'line', item: d.lines[i] });
    for (let i = 0; i < d.circles.length; i++) out.push({ kind: 'circle', item: d.circles[i] });
    for (let i = 0; i < d.texts.length; i++) out.push({ kind: 'text', item: d.texts[i] });
    return out;
  }

  const geomCache = {
    milScale: 0,
    dropCanvas: NaN,
    applyCorrGun: true,
    docRef: null,
    linesRef: null,
    quadsRef: null,
    circlesLen: -1,
    textsLen: -1,
    lineCount: 0,
    lineCoords: new Float64Array(0),
    lineBounds: new Float64Array(0),
    lineFlags: new Uint8Array(0),
    quadCount: 0,
    quadCoords: new Float64Array(0),
    quadBounds: new Float64Array(0),
    quadFlags: new Uint8Array(0),
    avgSpan: 0.025,
    docMinX: Infinity,
    docMinY: Infinity,
    docMaxX: -Infinity,
    docMaxY: -Infinity
  };

  function ensureGeomCache(milScale, dropCanvas) {
    const applyCorrGun = state.doc?.header?.applyCorrectionToGun !== false;
    const lines = state.doc.lines;
    const quads = state.doc.quads;
    const lLen = lines.length;
    const qLen = quads.length;
    const cLen = state.doc.circles.length;
    const tLen = state.doc.texts.length;
    if (
      !geomCacheDirty &&
      geomCache.docRef === state.doc &&
      geomCache.linesRef === lines &&
      geomCache.quadsRef === quads &&
      geomCache.lineCount === lLen &&
      geomCache.quadCount === qLen &&
      geomCache.circlesLen === cLen &&
      geomCache.textsLen === tLen &&
      geomCache.milScale === milScale &&
      geomCache.dropCanvas === dropCanvas &&
      geomCache.applyCorrGun === applyCorrGun
    ) {
      return;
    }

    if (geomCache.lineCoords.length < lLen * 4) {
      geomCache.lineCoords = new Float64Array(Math.max(64, lLen * 4));
      geomCache.lineBounds = new Float64Array(Math.max(64, lLen * 4));
      geomCache.lineFlags = new Uint8Array(Math.max(16, lLen));
    }
    if (geomCache.quadCoords.length < qLen * 8) {
      geomCache.quadCoords = new Float64Array(Math.max(128, qLen * 8));
      geomCache.quadBounds = new Float64Array(Math.max(64, qLen * 4));
      geomCache.quadFlags = new Uint8Array(Math.max(16, qLen));
    }

    const lC = geomCache.lineCoords;
    const lB = geomCache.lineBounds;
    const lF = geomCache.lineFlags;
    const vertShift = dropCanvas !== 0 ? (applyCorrGun ? -dropCanvas : dropCanvas) : 0;

    let spanSum = 0;
    let spanCount = 0;
    let docMinX = Infinity;
    let docMinY = Infinity;
    let docMaxX = -Infinity;
    let docMaxY = -Infinity;

    for (let i = 0; i < lLen; i++) {
      const l = lines[i];
      const sc = l.thousandth ? milScale : 1;
      let x1 = l.x1 * sc;
      let y1 = l.y1 * sc;
      let x2 = l.x2 * sc;
      let y2 = l.y2 * sc;

      const hasAng = Number.isFinite(l.radialAngle) && Math.abs(l.radialAngle) > 1e-6;
      const hasDyn = !!(l.moveRadial && dropCanvas !== 0);
      if (hasAng || hasDyn) {
        const rc = Array.isArray(l.radialCenter) && l.radialCenter.length >= 2 ? l.radialCenter : null;
        const rcx = rc ? rc[0] * sc : 0;
        const rcy = rc ? rc[1] * sc : 0;
        let rad = hasAng ? (l.radialAngle * Math.PI) / 180 : 0;
        if (hasDyn) {
          const rx = (x1 + x2) * 0.5 - rcx;
          const ry = (y1 + y2) * 0.5 - rcy;
          const rCanvas = Math.max(0.01, Math.hypot(rx, ry));
          const speed = Number.isFinite(l.radialMoveSpeed) ? l.radialMoveSpeed : 1;
          rad += (speed * dropCanvas) / rCanvas;
        }
        if (rad) {
          const cos = Math.cos(rad);
          const sin = Math.sin(rad);
          const d1x = x1 - rcx, d1y = y1 - rcy;
          x1 = rcx + d1x * cos + d1y * sin;
          y1 = rcy - d1x * sin + d1y * cos;
          const d2x = x2 - rcx, d2y = y2 - rcy;
          x2 = rcx + d2x * cos + d2y * sin;
          y2 = rcy - d2x * sin + d2y * cos;
        }
      }
      if (!l.moveRadial && l.move && vertShift !== 0) {
        y1 += vertShift;
        y2 += vertShift;
      }

      const i4 = i * 4;
      lC[i4] = x1;
      lC[i4 + 1] = y1;
      lC[i4 + 2] = x2;
      lC[i4 + 3] = y2;

      const minX = x1 < x2 ? x1 : x2;
      const maxX = x1 > x2 ? x1 : x2;
      const minY = y1 < y2 ? y1 : y2;
      const maxY = y1 > y2 ? y1 : y2;
      lB[i4] = minX;
      lB[i4 + 1] = minY;
      lB[i4 + 2] = maxX;
      lB[i4 + 3] = maxY;

      const motionCode = l.moveRadial ? 2 : (l.move ? 1 : 0);
      lF[i] = (l.layer === 'base' ? 1 : 0) | (motionCode << 1);

      const sp = (maxX - minX) + (maxY - minY);
      if (sp > 0 && sp < 0.8) {
        spanSum += sp;
        spanCount++;
      }
      if (minX < docMinX) docMinX = minX;
      if (minY < docMinY) docMinY = minY;
      if (maxX > docMaxX) docMaxX = maxX;
      if (maxY > docMaxY) docMaxY = maxY;
    }

    const qC = geomCache.quadCoords;
    const qB = geomCache.quadBounds;
    const qF = geomCache.quadFlags;

    for (let i = 0; i < qLen; i++) {
      const q = quads[i];
      const sc = q.thousandth ? milScale : 1;
      let x0 = q.tl.x * sc, y0 = q.tl.y * sc;
      let x1 = q.tr.x * sc, y1 = q.tr.y * sc;
      let x2 = q.br.x * sc, y2 = q.br.y * sc;
      let x3 = q.bl.x * sc, y3 = q.bl.y * sc;

      const hasAng = Number.isFinite(q.radialAngle) && Math.abs(q.radialAngle) > 1e-6;
      const hasDyn = !!(q.moveRadial && dropCanvas !== 0);
      if (hasAng || hasDyn) {
        const rc = Array.isArray(q.radialCenter) && q.radialCenter.length >= 2 ? q.radialCenter : null;
        const rcx = rc ? rc[0] * sc : 0;
        const rcy = rc ? rc[1] * sc : 0;
        let rad = hasAng ? (q.radialAngle * Math.PI) / 180 : 0;
        if (hasDyn) {
          const rx = (x0 + x1 + x2 + x3) * 0.25 - rcx;
          const ry = (y0 + y1 + y2 + y3) * 0.25 - rcy;
          const rCanvas = Math.max(0.01, Math.hypot(rx, ry));
          const speed = Number.isFinite(q.radialMoveSpeed) ? q.radialMoveSpeed : 1;
          rad += (speed * dropCanvas) / rCanvas;
        }
        if (rad) {
          const cos = Math.cos(rad);
          const sin = Math.sin(rad);
          let dx = x0 - rcx, dy = y0 - rcy;
          x0 = rcx + dx * cos + dy * sin; y0 = rcy - dx * sin + dy * cos;
          dx = x1 - rcx; dy = y1 - rcy;
          x1 = rcx + dx * cos + dy * sin; y1 = rcy - dx * sin + dy * cos;
          dx = x2 - rcx; dy = y2 - rcy;
          x2 = rcx + dx * cos + dy * sin; y2 = rcy - dx * sin + dy * cos;
          dx = x3 - rcx; dy = y3 - rcy;
          x3 = rcx + dx * cos + dy * sin; y3 = rcy - dx * sin + dy * cos;
        }
      }
      if (!q.moveRadial && q.move && vertShift !== 0) {
        y0 += vertShift; y1 += vertShift; y2 += vertShift; y3 += vertShift;
      }

      const i8 = i * 8;
      qC[i8] = x0; qC[i8 + 1] = y0;
      qC[i8 + 2] = x1; qC[i8 + 3] = y1;
      qC[i8 + 4] = x2; qC[i8 + 5] = y2;
      qC[i8 + 6] = x3; qC[i8 + 7] = y3;

      let minX = x0, maxX = x0, minY = y0, maxY = y0;
      if (x1 < minX) minX = x1; else if (x1 > maxX) maxX = x1;
      if (x2 < minX) minX = x2; else if (x2 > maxX) maxX = x2;
      if (x3 < minX) minX = x3; else if (x3 > maxX) maxX = x3;
      if (y1 < minY) minY = y1; else if (y1 > maxY) maxY = y1;
      if (y2 < minY) minY = y2; else if (y2 > maxY) maxY = y2;
      if (y3 < minY) minY = y3; else if (y3 > maxY) maxY = y3;

      const i4 = i * 4;
      qB[i4] = minX;
      qB[i4 + 1] = minY;
      qB[i4 + 2] = maxX;
      qB[i4 + 3] = maxY;

      const motionCode = q.moveRadial ? 2 : (q.move ? 1 : 0);
      qF[i] = (q.layer === 'base' ? 1 : 0) | (motionCode << 1);

      const sp = (maxX - minX) + (maxY - minY);
      if (sp > 0 && sp < 0.8) {
        spanSum += sp;
        spanCount++;
      }
      if (minX < docMinX) docMinX = minX;
      if (minY < docMinY) docMinY = minY;
      if (maxX > docMaxX) docMaxX = maxX;
      if (maxY > docMaxY) docMaxY = maxY;
    }

    const circles = state.doc.circles;
    for (let i = 0; i < circles.length; i++) {
      const c = circles[i];
      const th = !!c.thousandth;
      const xf = getElementRadialTransform('circle', c, milScale, dropCanvas);
      let wx = toCanvasUnit(c.x, th, milScale);
      let wy = toCanvasUnit(c.y, th, milScale);
      if (xf.totalRad) {
        const p = rotatePointCCW(wx, wy, xf.rcx, xf.rcy, xf.totalRad);
        wx = p.x;
        wy = p.y;
      }
      wy += xf.shiftY;
      const rWorld = toCanvasUnit(c.diameter / 2, th, milScale);
      if (wx - rWorld < docMinX) docMinX = wx - rWorld;
      if (wy - rWorld < docMinY) docMinY = wy - rWorld;
      if (wx + rWorld > docMaxX) docMaxX = wx + rWorld;
      if (wy + rWorld > docMaxY) docMaxY = wy + rWorld;
    }

    const texts = state.doc.texts;
    const effFontMult = getTextFontMult();
    for (let i = 0; i < texts.length; i++) {
      const t = texts[i];
      if (isSoloWtCircleText(t)) {
        const dc = getWtTextCircleWorld(t, milScale, dropCanvas, effFontMult);
        if (dc.cx - dc.r < docMinX) docMinX = dc.cx - dc.r;
        if (dc.cy - dc.r < docMinY) docMinY = dc.cy - dc.r;
        if (dc.cx + dc.r > docMaxX) docMaxX = dc.cx + dc.r;
        if (dc.cy + dc.r > docMaxY) docMaxY = dc.cy + dc.r;
        continue;
      }
      const th = !!t.thousandth;
      const xf = getElementRadialTransform('text', t, milScale, dropCanvas);
      let wx = toCanvasUnit(t.x, th, milScale);
      let wy = toCanvasUnit(t.y, th, milScale);
      if (xf.totalRad) {
        const p = rotatePointCCW(wx, wy, xf.rcx, xf.rcy, xf.totalRad);
        wx = p.x;
        wy = p.y;
      }
      wy += xf.shiftY;
      const fs = Math.max(0.05, t.size || 1) * WT_TEXT_METRICS.SIZE_SCALE * effFontMult;
      const halfW = Math.max(fs * 0.45, ((t.text || '').length || 1) * fs * 0.28);
      const halfH = Math.max(fs * 0.45, fs * 0.55);
      if (wx - halfW < docMinX) docMinX = wx - halfW;
      if (wy - halfH < docMinY) docMinY = wy - halfH;
      if (wx + halfW > docMaxX) docMaxX = wx + halfW;
      if (wy + halfH > docMaxY) docMaxY = wy + halfH;
    }

    geomCache.docRef = state.doc;
    geomCache.linesRef = lines;
    geomCache.quadsRef = quads;
    geomCache.circlesLen = cLen;
    geomCache.textsLen = tLen;
    geomCache.lineCount = lLen;
    geomCache.quadCount = qLen;
    geomCache.milScale = milScale;
    geomCache.dropCanvas = dropCanvas;
    geomCache.applyCorrGun = applyCorrGun;
    geomCache.avgSpan = spanCount > 0 ? (spanSum / spanCount) * 0.5 : 0.025;
    geomCache.docMinX = docMinX;
    geomCache.docMinY = docMinY;
    geomCache.docMaxX = docMaxX;
    geomCache.docMaxY = docMaxY;
    geomCacheDirty = false;
  }

  function packCellKey(cx, cy) {
    const ux = cx < -32767 ? 0 : (cx > 32767 ? 65534 : cx + 32768);
    const uy = cy < -32767 ? 0 : (cy > 32767 ? 65534 : cy + 32768);
    return ux * 65536 + uy;
  }

  const spatialIndex = {
    docRef: null,
    linesRef: null,
    quadsRef: null,
    lineCount: -1,
    quadCount: -1,
    circlesLen: -1,
    textsLen: -1,
    milScale: 0,
    dropCanvas: NaN,
    applyCorrGun: true,
    cellSize: 0.025,
    invCell: 40,
    shapeGrid: new Map(),
    largeShapes: [],
    vertexGrid: new Map(),
    vertXY: new Float64Array(0),
    vertLayer: new Uint8Array(0),
    vertOwnerKind: new Uint8Array(0),
    vertOwnerIdx: new Uint32Array(0),
    vertCount: 0,
    seenStamp: new Uint32Array(0),
    queryStamp: 0,
    slotOffsets: [0, 0, 0, 0]
  };

  function ensureSpatialIndex(milScale, dropCanvas) {
    ensureGeomCache(milScale, dropCanvas);
    const applyCorrGun = state.doc?.header?.applyCorrectionToGun !== false;
    if (
      !spatialIndexDirty &&
      spatialIndex.docRef === state.doc &&
      spatialIndex.linesRef === state.doc.lines &&
      spatialIndex.quadsRef === state.doc.quads &&
      spatialIndex.lineCount === geomCache.lineCount &&
      spatialIndex.quadCount === geomCache.quadCount &&
      spatialIndex.circlesLen === geomCache.circlesLen &&
      spatialIndex.textsLen === geomCache.textsLen &&
      spatialIndex.milScale === milScale &&
      spatialIndex.dropCanvas === dropCanvas &&
      spatialIndex.applyCorrGun === applyCorrGun
    ) {
      return;
    }

    const cellSize = Math.max(0.005, Math.min(0.25, geomCache.avgSpan * 2.5));
    const invCell = 1 / cellSize;
    spatialIndex.cellSize = cellSize;
    spatialIndex.invCell = invCell;
    spatialIndex.shapeGrid.clear();
    spatialIndex.vertexGrid.clear();
    spatialIndex.largeShapes.length = 0;

    const qLen = geomCache.quadCount;
    const lLen = geomCache.lineCount;
    const circles = state.doc.circles;
    const texts = state.doc.texts;
    const cLen = circles.length;
    const tLen = texts.length;
    const totalSlots = qLen + lLen + cLen + tLen;

    if (spatialIndex.seenStamp.length < totalSlots) {
      spatialIndex.seenStamp = new Uint32Array(Math.max(64, totalSlots));
    }
    spatialIndex.seenStamp.fill(0, 0, totalSlots);
    spatialIndex.queryStamp = 0;
    spatialIndex.slotOffsets[0] = 0;
    spatialIndex.slotOffsets[1] = qLen;
    spatialIndex.slotOffsets[2] = qLen + lLen;
    spatialIndex.slotOffsets[3] = qLen + lLen + cLen;

    const sGrid = spatialIndex.shapeGrid;
    const large = spatialIndex.largeShapes;

    const insertBounds = (kindCode, idx, minX, minY, maxX, maxY) => {
      const ref = kindCode * 16777216 + idx;
      const cx0 = Math.floor(minX * invCell);
      const cx1 = Math.floor(maxX * invCell);
      const cy0 = Math.floor(minY * invCell);
      const cy1 = Math.floor(maxY * invCell);
      if ((cx1 - cx0 + 1) * (cy1 - cy0 + 1) > 16) {
        large.push(ref);
        return;
      }
      for (let cy = cy0; cy <= cy1; cy++) {
        for (let cx = cx0; cx <= cx1; cx++) {
          const k = packCellKey(cx, cy);
          let bucket = sGrid.get(k);
          if (!bucket) {
            bucket = [];
            sGrid.set(k, bucket);
          }
          bucket.push(ref);
        }
      }
    };

    const qB = geomCache.quadBounds;
    for (let i = 0; i < qLen; i++) {
      const i4 = i * 4;
      insertBounds(0, i, qB[i4], qB[i4 + 1], qB[i4 + 2], qB[i4 + 3]);
    }
    const lB = geomCache.lineBounds;
    for (let i = 0; i < lLen; i++) {
      const i4 = i * 4;
      insertBounds(1, i, lB[i4], lB[i4 + 1], lB[i4 + 2], lB[i4 + 3]);
    }
    for (let i = 0; i < cLen; i++) {
      const b = getShapeBoundsCanvas('circle', circles[i]);
      insertBounds(2, i, b.minX, b.minY, b.maxX, b.maxY);
    }
    for (let i = 0; i < tLen; i++) {
      const b = getShapeBoundsCanvas('text', texts[i]);
      insertBounds(3, i, b.minX, b.minY, b.maxX, b.maxY);
    }

    // Build flat vertex spatial index for O(1) vertex snapping
    const vertCap = lLen * 2 + qLen * 4;
    if (spatialIndex.vertLayer.length < vertCap) {
      spatialIndex.vertXY = new Float64Array(Math.max(128, vertCap * 2));
      spatialIndex.vertLayer = new Uint8Array(Math.max(64, vertCap));
      spatialIndex.vertOwnerKind = new Uint8Array(Math.max(64, vertCap));
      spatialIndex.vertOwnerIdx = new Uint32Array(Math.max(64, vertCap));
    }

    const vXY = spatialIndex.vertXY;
    const vLayer = spatialIndex.vertLayer;
    const vKind = spatialIndex.vertOwnerKind;
    const vIdxArr = spatialIndex.vertOwnerIdx;
    const vGrid = spatialIndex.vertexGrid;
    let vc = 0;

    const pushVert = (vx, vy, isBase, ownerKind, ownerIdx) => {
      const v2 = vc * 2;
      vXY[v2] = vx;
      vXY[v2 + 1] = vy;
      vLayer[vc] = isBase;
      vKind[vc] = ownerKind;
      vIdxArr[vc] = ownerIdx;
      const k = packCellKey(Math.floor(vx * invCell), Math.floor(vy * invCell));
      let bucket = vGrid.get(k);
      if (!bucket) {
        bucket = [];
        vGrid.set(k, bucket);
      }
      bucket.push(vc);
      vc++;
    };

    const lC = geomCache.lineCoords;
    const lF = geomCache.lineFlags;
    for (let i = 0; i < lLen; i++) {
      const i4 = i * 4;
      const isBase = lF[i] & 1;
      pushVert(lC[i4], lC[i4 + 1], isBase, 1, i);
      pushVert(lC[i4 + 2], lC[i4 + 3], isBase, 1, i);
    }

    const qC = geomCache.quadCoords;
    const qF = geomCache.quadFlags;
    for (let i = 0; i < qLen; i++) {
      const i8 = i * 8;
      const isBase = qF[i] & 1;
      pushVert(qC[i8], qC[i8 + 1], isBase, 0, i);
      pushVert(qC[i8 + 2], qC[i8 + 3], isBase, 0, i);
      pushVert(qC[i8 + 4], qC[i8 + 5], isBase, 0, i);
      pushVert(qC[i8 + 6], qC[i8 + 7], isBase, 0, i);
    }

    spatialIndex.docRef = state.doc;
    spatialIndex.linesRef = state.doc.lines;
    spatialIndex.quadsRef = state.doc.quads;
    spatialIndex.lineCount = geomCache.lineCount;
    spatialIndex.quadCount = geomCache.quadCount;
    spatialIndex.circlesLen = geomCache.circlesLen;
    spatialIndex.textsLen = geomCache.textsLen;
    spatialIndex.vertCount = vc;
    spatialIndex.milScale = milScale;
    spatialIndex.dropCanvas = dropCanvas;
    spatialIndex.applyCorrGun = applyCorrGun;
    spatialIndexDirty = false;
  }

  function isLayerVisible(layer) {
    return state.layers[layer]?.visible !== false;
  }

  function isLayerLocked(layer) {
    return state.layers[layer]?.locked === true;
  }

  function getShapePointsCanvas(kind, item, usePreview = true) {
    const milScale = getActiveMilUnitScale();
    const dropCanvas = usePreview ? getPreviewDropCanvas() : 0;
    const th = !!item.thousandth;
    const xf = getElementRadialTransform(kind, item, milScale, dropCanvas);
    const xform = (wx, wy) => {
      const p = xf.totalRad ? rotatePointCCW(wx, wy, xf.rcx, xf.rcy, xf.totalRad) : { x: wx, y: wy };
      if (xf.shiftY) p.y += xf.shiftY;
      return p;
    };

    if (kind === 'line') {
      return [
        xform(toCanvasUnit(item.x1, th, milScale), toCanvasUnit(item.y1, th, milScale)),
        xform(toCanvasUnit(item.x2, th, milScale), toCanvasUnit(item.y2, th, milScale))
      ];
    }
    if (kind === 'quad') {
      return [
        xform(toCanvasUnit(item.tl.x, th, milScale), toCanvasUnit(item.tl.y, th, milScale)),
        xform(toCanvasUnit(item.tr.x, th, milScale), toCanvasUnit(item.tr.y, th, milScale)),
        xform(toCanvasUnit(item.br.x, th, milScale), toCanvasUnit(item.br.y, th, milScale)),
        xform(toCanvasUnit(item.bl.x, th, milScale), toCanvasUnit(item.bl.y, th, milScale))
      ];
    }
    if (kind === 'circle') {
      const c = xform(toCanvasUnit(item.x, th, milScale), toCanvasUnit(item.y, th, milScale));
      const r = toCanvasUnit(item.diameter / 2, th, milScale);
      return [
        { x: c.x - r, y: c.y - r },
        { x: c.x + r, y: c.y + r },
        { x: c.x, y: c.y }
      ];
    }
    if (kind === 'text') {
      return [xform(toCanvasUnit(item.x, th, milScale), toCanvasUnit(item.y, th, milScale))];
    }
    return [];
  }

  function getShapeBoundsCanvas(kind, item) {
    if (kind === 'text') {
      const milScale = getActiveMilUnitScale();
      const dropCanvas = getPreviewDropCanvas();
      const effFontMult = getTextFontMult();
      if (isSoloWtCircleText(item)) {
        const dc = getWtTextCircleWorld(item, milScale, dropCanvas, effFontMult);
        return { minX: dc.cx - dc.r, minY: dc.cy - dc.r, maxX: dc.cx + dc.r, maxY: dc.cy + dc.r };
      }
      const pts = getShapePointsCanvas('text', item);
      const x = pts[0].x;
      const y = pts[0].y;
      const fs = Math.max(0.05, item.size || 1) * WT_TEXT_METRICS.SIZE_SCALE * effFontMult;
      const halfW = Math.max(fs * 0.45, ((item.text || '').length || 1) * fs * 0.28);
      const halfH = Math.max(fs * 0.45, fs * 0.55);
      return { minX: x - halfW, minY: y - halfH, maxX: x + halfW, maxY: y + halfH };
    }
    const pts = getShapePointsCanvas(kind, item);
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of pts) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    return { minX, minY, maxX, maxY };
  }

  function getEntriesBoundsCanvas(entries) {
    if (!entries || entries.length === 0) return null;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const { kind, item } of entries) {
      const b = getShapeBoundsCanvas(kind, item);
      if (b.minX < minX) minX = b.minX;
      if (b.minY < minY) minY = b.minY;
      if (b.maxX > maxX) maxX = b.maxX;
      if (b.maxY > maxY) maxY = b.maxY;
    }
    return { minX, minY, maxX, maxY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
  }

  function getCachedSelectedEntries() {
    if (state.selection.size === 0) {
      selectedEntriesCache = [];
      selectionHasUnlocked = false;
      selectionCacheDirty = false;
      return selectedEntriesCache;
    }
    if (!selectionCacheDirty && selectedEntriesCache.length > 0) {
      return selectedEntriesCache;
    }
    selectedEntriesCache = getSelectedEntries();
    const lockBase = isLayerLocked('base');
    const lockDraw = isLayerLocked('draw');
    let anyUnlocked = false;
    for (let i = 0; i < selectedEntriesCache.length; i++) {
      const ly = selectedEntriesCache[i].item.layer;
      if (!(ly === 'base' ? lockBase : lockDraw)) {
        anyUnlocked = true;
        break;
      }
    }
    selectionHasUnlocked = anyUnlocked;
    selectionBoundsCache = null;
    selectionCacheDirty = false;
    return selectedEntriesCache;
  }

  function hasUnlockedSelection() {
    if (state.selection.size === 0) return false;
    if (selectionCacheDirty) getCachedSelectedEntries();
    return selectionHasUnlocked;
  }

  function getCachedSelectionBounds() {
    if (state.selection.size === 0) return null;
    const milScale = getActiveMilUnitScale();
    const dropCanvas = getPreviewDropCanvas();
    if (
      !selectionCacheDirty &&
      selectionBoundsCache &&
      selectionBoundsMilScale === milScale &&
      selectionBoundsDrop === dropCanvas
    ) {
      return selectionBoundsCache;
    }
    ensureGeomCache(milScale, dropCanvas);
    const selSet = state.selection;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const quads = state.doc.quads;
    const qB = geomCache.quadBounds;
    for (let i = 0, len = geomCache.quadCount; i < len; i++) {
      if (!selSet.has(quads[i].id)) continue;
      const i4 = i * 4;
      if (qB[i4] < minX) minX = qB[i4];
      if (qB[i4 + 1] < minY) minY = qB[i4 + 1];
      if (qB[i4 + 2] > maxX) maxX = qB[i4 + 2];
      if (qB[i4 + 3] > maxY) maxY = qB[i4 + 3];
    }
    const lines = state.doc.lines;
    const lB = geomCache.lineBounds;
    for (let i = 0, len = geomCache.lineCount; i < len; i++) {
      if (!selSet.has(lines[i].id)) continue;
      const i4 = i * 4;
      if (lB[i4] < minX) minX = lB[i4];
      if (lB[i4 + 1] < minY) minY = lB[i4 + 1];
      if (lB[i4 + 2] > maxX) maxX = lB[i4 + 2];
      if (lB[i4 + 3] > maxY) maxY = lB[i4 + 3];
    }
    const circles = state.doc.circles;
    for (let i = 0; i < circles.length; i++) {
      if (!selSet.has(circles[i].id)) continue;
      const b = getShapeBoundsCanvas('circle', circles[i]);
      if (b.minX < minX) minX = b.minX;
      if (b.minY < minY) minY = b.minY;
      if (b.maxX > maxX) maxX = b.maxX;
      if (b.maxY > maxY) maxY = b.maxY;
    }
    const texts = state.doc.texts;
    for (let i = 0; i < texts.length; i++) {
      if (!selSet.has(texts[i].id)) continue;
      const b = getShapeBoundsCanvas('text', texts[i]);
      if (b.minX < minX) minX = b.minX;
      if (b.minY < minY) minY = b.minY;
      if (b.maxX > maxX) maxX = b.maxX;
      if (b.maxY > maxY) maxY = b.maxY;
    }
    selectionBoundsCache = Number.isFinite(minX)
      ? { minX, minY, maxX, maxY, cx: (minX + maxX) * 0.5, cy: (minY + maxY) * 0.5 }
      : null;
    selectionBoundsMilScale = milScale;
    selectionBoundsDrop = dropCanvas;
    return selectionBoundsCache;
  }

  function getSelectionBoundsCanvas() {
    return getCachedSelectionBounds();
  }

  function getSelectedEntries() {
    const sel = state.selection;
    if (sel.size === 0) return [];
    const d = state.doc;
    const out = [];
    for (let i = 0; i < d.quads.length; i++) if (sel.has(d.quads[i].id)) out.push({ kind: 'quad', item: d.quads[i] });
    for (let i = 0; i < d.lines.length; i++) if (sel.has(d.lines[i].id)) out.push({ kind: 'line', item: d.lines[i] });
    for (let i = 0; i < d.circles.length; i++) if (sel.has(d.circles[i].id)) out.push({ kind: 'circle', item: d.circles[i] });
    for (let i = 0; i < d.texts.length; i++) if (sel.has(d.texts[i].id)) out.push({ kind: 'text', item: d.texts[i] });
    return out;
  }

  // =========================================================================
  // History (Undo / Redo)
  // =========================================================================
  function cloneItemArrayProps(item) {
    const out = { ...item };
    if (Array.isArray(item.radialCenter)) out.radialCenter = [...item.radialCenter];
    if (Array.isArray(item.radialRadius)) out.radialRadius = [...item.radialRadius];
    if (Array.isArray(item.centerPos)) out.centerPos = [...item.centerPos];
    if (item.color && typeof item.color === 'object') out.color = { ...item.color };
    return out;
  }

  function cloneBulletItem(b) {
    return {
      ...b,
      radialRadius: [...(b.radialRadius || [70, 1])],
      distancePos: [...(b.distancePos || [0, 0])],
      crosshairDistHorSizeMain: [...(b.crosshairDistHorSizeMain || [0.001, 0.001])],
      crosshairDistHorSizeAdditional: [...(b.crosshairDistHorSizeAdditional || [0.005, 0.003])],
      textPos: [...(b.textPos || [0.015, 0])],
      distanceCorrectionPos: [...(b.distanceCorrectionPos || [-0.2, -0.05])],
      distances: (b.distances || []).map((d) => ({ ...d }))
    };
  }

  function cloneHudWidget(w) {
    if (!w) return null;
    const out = { ...w };
    if (Array.isArray(w.position)) out.position = [...w.position];
    for (const k of ['textColor', 'bgColor', 'nightVisionTextColor', 'nightVisionBgColor', 'lightTextColor', 'lightBgColor', 'thermalTextColor', 'thermalBgColor', 'progressColor', 'progressBackgroundColor', 'color', 'lightColor', 'nvColor', 'thermalColor']) {
      if (w[k] && typeof w[k] === 'object') out[k] = { ...w[k] };
    }
    return out;
  }

  function cloneHudWidgetsMap(hw) {
    const base = BlkParser.createDefaultHudWidgets();
    const out = {};
    for (const key of BlkParser.HUD_WIDGET_ORDER) {
      out[key] = cloneHudWidget((hw && hw[key]) ? hw[key] : base[key]);
    }
    return out;
  }

  function cloneDocDrawState(doc) {
    const h = doc.header || {};
    const srcLines = doc.lines;
    const lines = new Array(srcLines.length);
    for (let i = 0; i < srcLines.length; i++) {
      const l = srcLines[i];
      lines[i] = (l.radialCenter === undefined && l.radialRadius === undefined && l.centerPos === undefined)
        ? { ...l }
        : cloneItemArrayProps(l);
    }

    const srcQuads = doc.quads;
    const quads = new Array(srcQuads.length);
    for (let i = 0; i < srcQuads.length; i++) {
      const q = srcQuads[i];
      const base = (q.radialCenter === undefined && q.radialRadius === undefined && q.centerPos === undefined)
        ? { ...q }
        : cloneItemArrayProps(q);
      base.tl = { x: q.tl.x, y: q.tl.y };
      base.tr = { x: q.tr.x, y: q.tr.y };
      base.br = { x: q.br.x, y: q.br.y };
      base.bl = { x: q.bl.x, y: q.bl.y };
      quads[i] = base;
    }

    const srcCircles = doc.circles;
    const circles = new Array(srcCircles.length);
    for (let i = 0; i < srcCircles.length; i++) {
      const c = srcCircles[i];
      circles[i] = (c.radialCenter === undefined && c.radialRadius === undefined && c.centerPos === undefined)
        ? { ...c }
        : cloneItemArrayProps(c);
    }

    const srcTexts = doc.texts;
    const texts = new Array(srcTexts.length);
    for (let i = 0; i < srcTexts.length; i++) {
      const t = srcTexts[i];
      texts[i] = (t.radialCenter === undefined && t.radialRadius === undefined && t.centerPos === undefined && t.color === undefined)
        ? { ...t }
        : cloneItemArrayProps(t);
    }

    return {
      docType: doc.docType || 'sight',
      lines,
      quads,
      circles,
      texts,
      distances: (doc.distances || []).map((d) => ({ ...d })),
      ballistics: (doc.ballistics || []).map(cloneBulletItem),
      hudWidgets: cloneHudWidgetsMap(doc.hudWidgets),
      header: {
        ...h,
        crosshairColor: { ...h.crosshairColor },
        crosshairLightColor: { ...h.crosshairLightColor },
        crosshairNvColor: { ...(h.crosshairNvColor || { r: 110, g: 255, b: 145, a: 255 }) },
        crosshairThermalColor: { ...(h.crosshairThermalColor || { r: 242, g: 248, b: 255, a: 255 }) },
        reticle: { ...(h.reticle || { included: false, overridden: false, lineWidth: 0, fontSize: 0.7 }) },
        crosshairHorVertSize: [...(h.crosshairHorVertSize || [3, 2])],
        rangefinderProgressBarColor1: { ...(h.rangefinderProgressBarColor1 || { r: 0, g: 255, b: 0, a: 64 }) },
        rangefinderProgressBarColor2: { ...(h.rangefinderProgressBarColor2 || { r: 255, g: 255, b: 255, a: 64 }) },
        detectAllyOffset: [...(h.detectAllyOffset || [4, 0.05])],
        crosshairDistHorSizeMain: [...(h.crosshairDistHorSizeMain || [0.03, 0.02])],
        crosshairDistHorSizeAdditional: [...(h.crosshairDistHorSizeAdditional || [0.005, 0.003])],
        distanceCorrectionPos: [...(h.distanceCorrectionPos || [-0.26, -0.05])],
        radialRadius: [...(h.radialRadius || [70, 1])],
        distancePos: [...(h.distancePos || [0, 0])],
        textPos: [...(h.textPos || [0.015, 0])],
        matchExpClass: { ...(h.matchExpClass || { exp_tank: true, exp_heavy_tank: true, exp_tank_destroyer: true, exp_SPAA: true }) }
      },
      modifiedHeaderKeys: new Set(doc.modifiedHeaderKeys || []),
      hasSynthesizedStatic: !!doc.hasSynthesizedStatic
    };
  }

  function pushHistory(opts = null) {
    const d = state.doc;
    const total = d.lines.length + d.quads.length + d.circles.length + d.texts.length;
    const maxHist = total > 15000 ? 15 : (total > 5000 ? 25 : MAX_HISTORY);
    const snap = cloneDocDrawState(d);
    snap.drawnImageIds = new Set(state.drawnImageIds);
    if (state.historyIndex < state.history.length - 1) {
      state.history = state.history.slice(0, state.historyIndex + 1);
    }
    state.history.push(snap);
    while (state.history.length > maxHist) {
      state.history.shift();
      state.historyIndex--;
    }
    state.historyIndex = state.history.length - 1;
    if (!(opts && opts.keepGlobalOpt) && state.optimizerBaseline) {
      state.optimizerBaseline = null;
      if ($('btnUndoOptimize')) $('btnUndoOptimize').disabled = true;
    }
    if (!(opts && opts.keepSelOpt) && state.selOptimizerBaseline) {
      state.selOptimizerBaseline = null;
      if ($('btnUndoSelOptimize')) $('btnUndoSelOptimize').disabled = true;
    }
    updateUndoRedoUI();
    updateStatsUI();
    scheduleAutosave();
  }

  function resetHistory() {
    invalidateDocCaches();
    const snap = cloneDocDrawState(state.doc);
    snap.drawnImageIds = new Set(state.drawnImageIds);
    state.history = [snap];
    state.historyIndex = 0;
    state.optimizerBaseline = null;
    state.selOptimizerBaseline = null;
    if ($('btnUndoOptimize')) $('btnUndoOptimize').disabled = true;
    if ($('btnUndoSelOptimize')) $('btnUndoSelOptimize').disabled = true;
    if ($('btnUndoTrace')) $('btnUndoTrace').disabled = state.lastTraceIds.size === 0;
    updateUndoRedoUI();
    updateStatsUI();
    scheduleAutosave();
  }

  function restoreSnapshot(snap) {
    const cloned = cloneDocDrawState(snap);
    state.doc.docType = cloned.docType || 'sight';
    state.doc.lines = cloned.lines;
    state.doc.quads = cloned.quads;
    state.doc.circles = cloned.circles;
    state.doc.texts = cloned.texts;
    state.doc.distances = cloned.distances;
    state.doc.ballistics = cloned.ballistics;
    state.doc.hudWidgets = cloned.hudWidgets;
    state.doc.header = cloned.header;
    state.doc.modifiedHeaderKeys = cloned.modifiedHeaderKeys;
    state.doc.hasSynthesizedStatic = !!cloned.hasSynthesizedStatic;
    state.drawnImageIds = new Set(snap.drawnImageIds || []);
    state.optimizerBaseline = null;
    state.selOptimizerBaseline = null;
    if ($('btnUndoOptimize')) $('btnUndoOptimize').disabled = true;
    if ($('btnUndoSelOptimize')) $('btnUndoSelOptimize').disabled = true;
    if (state.selection.size > 0) {
      const validIds = new Set();
      const d = state.doc;
      for (let i = 0; i < d.quads.length; i++) validIds.add(d.quads[i].id);
      for (let i = 0; i < d.lines.length; i++) validIds.add(d.lines[i].id);
      for (let i = 0; i < d.circles.length; i++) validIds.add(d.circles[i].id);
      for (let i = 0; i < d.texts.length; i++) validIds.add(d.texts[i].id);
      for (const id of Array.from(state.selection)) {
        if (!validIds.has(id)) state.selection.delete(id);
      }
    }
    syncHeaderUIFromDoc();
    syncRadialPanelUIFromDoc();
    if (typeof syncHudPresetUIFromDoc === 'function') syncHudPresetUIFromDoc();
    if (typeof refreshHudBackdropDoc === 'function') refreshHudBackdropDoc();
    syncPreviewShellOptions();
    updateSelectionUI();
    updateStatsUI();
    requestRender();
  }

  function undo() {
    if (state.historyIndex <= 0) return;
    state.historyIndex--;
    restoreSnapshot(state.history[state.historyIndex]);
    updateUndoRedoUI();
  }

  function redo() {
    if (state.historyIndex >= state.history.length - 1) return;
    state.historyIndex++;
    restoreSnapshot(state.history[state.historyIndex]);
    updateUndoRedoUI();
  }

  function updateUndoRedoUI() {
    $('btnUndo').disabled = state.historyIndex <= 0;
    $('btnRedo').disabled = state.historyIndex >= state.history.length - 1;
  }

  // =========================================================================
  // Snapping & Geometry Algorithms
  // =========================================================================
  function snapWorldPoint(wx, wy, ignoreSnap = false) {
    if (ignoreSnap) return { x: wx, y: wy, hit: false };

    const shouldSnapVertex =
      state.options.snapVertex &&
      state.tool !== 'freehand' &&
      state.tool !== 'eraser' &&
      state.tool !== 'pan' &&
      (state.tool !== 'select' || (state.drag && state.drag.type === 'vertex'));

    if (shouldSnapVertex) {
      const thresholdWorld = 10 / state.cam.scale;
      let bestDistSq = thresholdWorld * thresholdWorld;
      let bestX = 0;
      let bestY = 0;
      let found = false;

      const originDistSq = wx * wx + wy * wy;
      if (originDistSq < bestDistSq) {
        bestDistSq = originDistSq;
        bestX = 0;
        bestY = 0;
        found = true;
      }

      const excludeId = state.drag && state.drag.type === 'vertex' ? state.drag.item.id : null;
      const milScale = getActiveMilUnitScale();
      const dropCanvas = getPreviewDropCanvas();
      ensureSpatialIndex(milScale, dropCanvas);

      const invCell = spatialIndex.invCell;
      const cx0 = Math.floor((wx - thresholdWorld) * invCell);
      const cx1 = Math.floor((wx + thresholdWorld) * invCell);
      const cy0 = Math.floor((wy - thresholdWorld) * invCell);
      const cy1 = Math.floor((wy + thresholdWorld) * invCell);

      const visBase = isLayerVisible('base');
      const visDraw = isLayerVisible('draw');
      const vGrid = spatialIndex.vertexGrid;
      const vXY = spatialIndex.vertXY;
      const vLayer = spatialIndex.vertLayer;
      const vKind = spatialIndex.vertOwnerKind;
      const vIdxArr = spatialIndex.vertOwnerIdx;
      const lines = state.doc.lines;
      const quads = state.doc.quads;

      for (let cy = cy0; cy <= cy1; cy++) {
        for (let cx = cx0; cx <= cx1; cx++) {
          const bucket = vGrid.get(packCellKey(cx, cy));
          if (!bucket) continue;
          for (let b = 0; b < bucket.length; b++) {
            const vi = bucket[b];
            if (vLayer[vi] ? !visBase : !visDraw) continue;
            if (excludeId) {
              const owner = vKind[vi] === 1 ? lines[vIdxArr[vi]] : quads[vIdxArr[vi]];
              if (owner && owner.id === excludeId) continue;
            }
            const v2 = vi * 2;
            const vx = vXY[v2];
            const vy = vXY[v2 + 1];
            const dx = vx - wx;
            const dy = vy - wy;
            const dSq = dx * dx + dy * dy;
            if (dSq < bestDistSq) {
              bestDistSq = dSq;
              bestX = vx;
              bestY = vy;
              found = true;
            }
          }
        }
      }

      if (found) {
        return { x: bestX, y: bestY, hit: true };
      }
    }

    if (state.options.snapGrid) {
      const step = Math.max(0.0005, state.options.gridStep || 0.025);
      return {
        x: Math.round(wx / step) * step,
        y: Math.round(wy / step) * step,
        hit: true
      };
    }

    return { x: wx, y: wy, hit: false };
  }

  function snapAngle(x1, y1, x2, y2, stepDeg = 15) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 1e-9) return { x: x2, y: y2 };
    const angle = Math.atan2(dy, dx);
    const stepRad = (stepDeg * Math.PI) / 180;
    const snapped = Math.round(angle / stepRad) * stepRad;
    return {
      x: x1 + Math.cos(snapped) * len,
      y: y1 + Math.sin(snapped) * len
    };
  }

  function distToSegment(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return Math.hypot(px - x1, py - y1);
    let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  function pointInPolygon(px, py, pts) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i].x, yi = pts[i].y;
      const xj = pts[j].x, yj = pts[j].y;
      const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi;
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function rdpSimplify(points, epsilon) {
    if (points.length <= 2) return points.slice();
    let maxDist = 0;
    let idx = 0;
    const start = points[0];
    const end = points[points.length - 1];
    for (let i = 1; i < points.length - 1; i++) {
      const d = distToSegment(points[i].x, points[i].y, start.x, start.y, end.x, end.y);
      if (d > maxDist) {
        maxDist = d;
        idx = i;
      }
    }
    if (maxDist > epsilon) {
      const left = rdpSimplify(points.slice(0, idx + 1), epsilon);
      const right = rdpSimplify(points.slice(idx), epsilon);
      return left.slice(0, -1).concat(right);
    }
    return [start, end];
  }

  /**
   * Catmull-Rom Spline interpolation through control points (open or closed loop).
   */
  function evaluateCatmullRomSpline(ctrlPts, segsPerSpan = 12, closed = false) {
    const clean = [];
    for (const p of ctrlPts) {
      if (!clean.length || Math.hypot(p.x - clean[clean.length - 1].x, p.y - clean[clean.length - 1].y) > 1e-7) {
        clean.push(p);
      }
    }
    if (clean.length < 2) return clean;
    if (clean.length === 2) return closed ? [clean[0], clean[1], clean[0]] : clean.slice();
    const out = [];
    const n = clean.length;
    const spanCount = closed ? n : n - 1;

    for (let i = 0; i < spanCount; i++) {
      const p0 = closed ? clean[(i - 1 + n) % n] : clean[Math.max(0, i - 1)];
      const p1 = clean[i];
      const p2 = closed ? clean[(i + 1) % n] : clean[i + 1];
      const p3 = closed ? clean[(i + 2) % n] : clean[Math.min(n - 1, i + 2)];

      for (let s = 0; s < segsPerSpan; s++) {
        const t = s / segsPerSpan;
        const t2 = t * t;
        const t3 = t2 * t;
        const x =
          0.5 *
          (2 * p1.x +
            (-p0.x + p2.x) * t +
            (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
            (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
        const y =
          0.5 *
          (2 * p1.y +
            (-p0.y + p2.y) * t +
            (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
            (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
        out.push({ x, y });
      }
    }
    out.push(closed ? { x: clean[0].x, y: clean[0].y } : { x: clean[n - 1].x, y: clean[n - 1].y });
    return out;
  }

  function polySignedArea(pts) {
    let area = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      area += a.x * b.y - b.x * a.y;
    }
    return area * 0.5;
  }

  function triangulatePolygon(pts) {
    if (pts.length < 3) return [];
    if (pts.length === 3) return [[pts[0], pts[1], pts[2]]];

    const poly = [];
    for (const p of pts) {
      if (!poly.length || Math.hypot(p.x - poly[poly.length - 1].x, p.y - poly[poly.length - 1].y) > 1e-8) {
        poly.push({ x: p.x, y: p.y });
      }
    }
    if (poly.length > 3 && Math.hypot(poly[0].x - poly[poly.length - 1].x, poly[0].y - poly[poly.length - 1].y) <= 1e-8) {
      poly.pop();
    }
    if (poly.length < 3) return [];
    if (poly.length === 3) return [[poly[0], poly[1], poly[2]]];

    if (polySignedArea(poly) < 0) poly.reverse();

    function cross(a, b, c) {
      return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    }

    function ptInTri(p, a, b, c) {
      const c1 = cross(a, b, p);
      const c2 = cross(b, c, p);
      const c3 = cross(c, a, p);
      return c1 >= -1e-9 && c2 >= -1e-9 && c3 >= -1e-9;
    }

    const tris = [];
    let guard = 0;
    const maxGuard = Math.max(800, poly.length * 4);
    while (poly.length > 3 && guard++ < maxGuard) {
      let earFound = false;
      for (let i = 0; i < poly.length; i++) {
        const prev = poly[(i - 1 + poly.length) % poly.length];
        const curr = poly[i];
        const next = poly[(i + 1) % poly.length];
        if (cross(prev, curr, next) <= 1e-10) continue;

        let containsOther = false;
        for (let j = 0; j < poly.length; j++) {
          if (j === i || j === (i - 1 + poly.length) % poly.length || j === (i + 1) % poly.length) continue;
          if (ptInTri(poly[j], prev, curr, next)) {
            containsOther = true;
            break;
          }
        }
        if (!containsOther) {
          tris.push([prev, curr, next]);
          poly.splice(i, 1);
          earFound = true;
          break;
        }
      }
      if (!earFound) {
        // Fallback for self-touching or near-degenerate polygons so remaining triangles are never dropped
        let bestIdx = 0;
        let bestCross = -Infinity;
        for (let i = 0; i < poly.length; i++) {
          const prev = poly[(i - 1 + poly.length) % poly.length];
          const curr = poly[i];
          const next = poly[(i + 1) % poly.length];
          const c = cross(prev, curr, next);
          if (c > bestCross) {
            bestCross = c;
            bestIdx = i;
          }
        }
        const prev = poly[(bestIdx - 1 + poly.length) % poly.length];
        const curr = poly[bestIdx];
        const next = poly[(bestIdx + 1) % poly.length];
        if (Math.abs(bestCross) > 1e-14) {
          tris.push([prev, curr, next]);
        }
        poly.splice(bestIdx, 1);
      }
    }
    if (poly.length === 3) {
      tris.push([poly[0], poly[1], poly[2]]);
    }
    return tris;
  }

  /**
   * Splice CW hole loops into a CCW outer loop using mutually-visible bridge edges.
   */
  function bridgeHolesIntoOuter(outerPts, holeLists) {
    if (!outerPts || outerPts.length < 3) return [];
    let outer = outerPts.map((p) => ({ x: p.x, y: p.y }));
    if (polySignedArea(outer) < 0) outer.reverse();
    if (!holeLists || !holeLists.length) return outer;

    const preparedHoles = holeLists
      .filter((h) => h && h.length >= 3)
      .map((h) => {
        const copy = h.map((p) => ({ x: p.x, y: p.y }));
        if (polySignedArea(copy) > 0) copy.reverse(); // CW hole inside CCW outer
        let maxIdx = 0;
        for (let i = 1; i < copy.length; i++) {
          if (copy[i].x > copy[maxIdx].x) maxIdx = i;
        }
        return { pts: copy, maxIdx, maxX: copy[maxIdx].x };
      })
      .sort((a, b) => b.maxX - a.maxX);

    function ptInTriSigned(p, a, b, c) {
      const c1 = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
      const c2 = (c.x - b.x) * (p.y - b.y) - (c.y - b.y) * (p.x - b.x);
      const c3 = (a.x - c.x) * (p.y - c.y) - (a.y - c.y) * (p.x - c.x);
      return (c1 >= -1e-9 && c2 >= -1e-9 && c3 >= -1e-9) || (c1 <= 1e-9 && c2 <= 1e-9 && c3 <= 1e-9);
    }

    for (const h of preparedHoles) {
      const M = h.pts[h.maxIdx];
      let bestIx = Infinity;
      let bestA = -1;
      let bestB = -1;
      const n = outer.length;

      for (let i = 0; i < n; i++) {
        const a = outer[i];
        const b = outer[(i + 1) % n];
        if ((a.y <= M.y && b.y > M.y) || (b.y <= M.y && a.y > M.y)) {
          const t = (M.y - a.y) / (b.y - a.y);
          const ix = a.x + t * (b.x - a.x);
          if (ix >= M.x - 1e-7 && ix < bestIx) {
            bestIx = ix;
            bestA = i;
            bestB = (i + 1) % n;
          }
        }
      }

      if (bestA < 0) continue;

      let pIdx = outer[bestA].x >= outer[bestB].x ? bestA : bestB;
      const I = { x: bestIx, y: M.y };
      const P = outer[pIdx];
      let bestReflex = -1;
      let bestDot = -Infinity;

      for (let i = 0; i < n; i++) {
        const R = outer[i];
        if (R.x < M.x - 1e-7) continue;
        if (i === bestA || i === bestB) continue;
        const prev = outer[(i - 1 + n) % n];
        const next = outer[(i + 1) % n];
        const turn = (R.x - prev.x) * (next.y - R.y) - (R.y - prev.y) * (next.x - R.x);
        if (turn > 1e-9) continue; // only check reflex vertices inside triangle (M, I, P)
        if (!ptInTriSigned(R, M, I, P)) continue;
        const dx = R.x - M.x, dy = R.y - M.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 1e-8) continue;
        const cosA = dx / dist;
        if (cosA > bestDot + 1e-7) {
          bestDot = cosA;
          bestReflex = i;
        }
      }
      if (bestReflex >= 0) pIdx = bestReflex;

      const rotHole = [];
      for (let k = 0; k < h.pts.length; k++) {
        rotHole.push({ x: h.pts[(h.maxIdx + k) % h.pts.length].x, y: h.pts[(h.maxIdx + k) % h.pts.length].y });
      }
      rotHole.push({ x: M.x, y: M.y });
      rotHole.push({ x: outer[pIdx].x, y: outer[pIdx].y });

      outer.splice(pIdx + 1, 0, ...rotHole);
    }

    return outer;
  }

  /**
   * Ear-clip triangulate a polygon and greedily merge adjacent triangle pairs into strictly convex quads.
   * Returns 4-point quad tuples [v0, v1, v2, v3] (triangles become [a, b, c, c]).
   */
  function triangulatePolygonToQuads(pts) {
    const tris = triangulatePolygon(pts);
    if (!tris.length) return [];

    // Quantize vertices to reliably match shared triangle edges after bridge splicing
    const ptMap = new Map();
    const verts = [];
    function vId(p) {
      const key = `${Math.round(p.x * 1e6)},${Math.round(p.y * 1e6)}`;
      let id = ptMap.get(key);
      if (id === undefined) {
        id = verts.length;
        verts.push({ x: p.x, y: p.y });
        ptMap.set(key, id);
      }
      return id;
    }

    const triIds = tris.map((t) => [vId(t[0]), vId(t[1]), vId(t[2])]);
    const edgeToTris = new Map();
    for (let ti = 0; ti < triIds.length; ti++) {
      const t = triIds[ti];
      for (let e = 0; e < 3; e++) {
        const u = t[e];
        const v = t[(e + 1) % 3];
        if (u === v) continue;
        const eKey = u < v ? `${u}_${v}` : `${v}_${u}`;
        let list = edgeToTris.get(eKey);
        if (!list) {
          list = [];
          edgeToTris.set(eKey, list);
        }
        list.push({ ti, u, v, opp: t[(e + 2) % 3] });
      }
    }

    function isConvexQuadIds(q0, q1, q2, q3) {
      const ps = [verts[q0], verts[q1], verts[q2], verts[q3]];
      let pos = 0, neg = 0;
      for (let i = 0; i < 4; i++) {
        const a = ps[i], b = ps[(i + 1) % 4], c = ps[(i + 2) % 4];
        const cr = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
        if (cr > 1e-10) pos++;
        else if (cr < -1e-10) neg++;
        else return false;
      }
      return pos === 4 || neg === 4;
    }

    const merged = new Uint8Array(triIds.length);
    const outQuads = [];

    const pushNormalizedQuad = (p0, p1, p2, p3) => {
      const a2 = (p0.x * p1.y - p1.x * p0.y) + (p1.x * p2.y - p2.x * p1.y) + (p2.x * p3.y - p3.x * p2.y) + (p3.x * p0.y - p0.x * p3.y);
      if (a2 < 0) outQuads.push([p0, p3, p2, p1]);
      else outQuads.push([p0, p1, p2, p3]);
    };

    for (const pair of edgeToTris.values()) {
      if (pair.length !== 2) continue;
      const e1 = pair[0], e2 = pair[1];
      if (merged[e1.ti] || merged[e2.ti]) continue;
      if (e1.opp === e2.opp) continue;
      // Order around shared diagonal (e1.u, e1.v): [e1.u, e2.opp, e1.v, e1.opp] or [e1.u, e1.opp, e1.v, e2.opp]
      if (isConvexQuadIds(e1.u, e2.opp, e1.v, e1.opp)) {
        pushNormalizedQuad(verts[e1.u], verts[e2.opp], verts[e1.v], verts[e1.opp]);
        merged[e1.ti] = 1;
        merged[e2.ti] = 1;
      } else if (isConvexQuadIds(e1.u, e1.opp, e1.v, e2.opp)) {
        pushNormalizedQuad(verts[e1.u], verts[e1.opp], verts[e1.v], verts[e2.opp]);
        merged[e1.ti] = 1;
        merged[e2.ti] = 1;
      }
    }

    for (let ti = 0; ti < triIds.length; ti++) {
      if (!merged[ti]) {
        const t = triIds[ti];
        const a = verts[t[0]], b = verts[t[1]], c = verts[t[2]];
        const cr = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
        if (cr < 0) outQuads.push([a, c, b, b]);
        else outQuads.push([a, b, c, c]);
      }
    }
    return outQuads;
  }

  /**
   * Exact 2D Euclidean Distance Transform (Felzenszwalb-Huttenlocher O(w*h) squared parabola envelope).
   * Returns Float32Array of Euclidean distance in pixels from each foreground pixel (bin[i]=1) to nearest background (0).
   */
  function computeExactEDT(bin, w, h) {
    const N = w * h;
    const INF = 1e9;
    const sqBuf = new Float32Array(N);
    const maxDim = Math.max(w, h) + 1;
    const f = new Float32Array(maxDim);
    const v = new Int32Array(maxDim);
    const z = new Float32Array(maxDim + 1);
    const dOut = new Float32Array(maxDim);

    function edt1d(len) {
      let k = 0;
      v[0] = 0;
      z[0] = -1e18;
      z[1] = 1e18;
      for (let q = 1; q < len; q++) {
        let vk = v[k];
        let s = ((f[q] + q * q) - (f[vk] + vk * vk)) / (2 * q - 2 * vk);
        while (k > 0 && s <= z[k]) {
          k--;
          vk = v[k];
          s = ((f[q] + q * q) - (f[vk] + vk * vk)) / (2 * q - 2 * vk);
        }
        k++;
        v[k] = q;
        z[k] = s;
        z[k + 1] = 1e18;
      }
      k = 0;
      for (let q = 0; q < len; q++) {
        while (z[k + 1] < q) k++;
        const diff = q - v[k];
        dOut[q] = diff * diff + f[v[k]];
      }
    }

    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) f[y] = bin[y * w + x] ? INF : 0;
      edt1d(h);
      for (let y = 0; y < h; y++) sqBuf[y * w + x] = dOut[y];
    }

    const edt = new Float32Array(N);
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) f[x] = sqBuf[row + x];
      edt1d(w);
      for (let x = 0; x < w; x++) {
        edt[row + x] = bin[row + x] ? Math.sqrt(Math.max(0, dOut[x])) : 0;
      }
    }
    return edt;
  }

  /**
   * Corner-preserving non-shrinking Taubin smoothing (lambda / mu passes).
   * Uses multi-pixel chord angle detection so 45-degree pixel staircases are NOT mistaken for sharp corners.
   */
  function smoothPolylineTaubin(chain, passes = 4, options = {}) {
    const closed = !!options.closed;
    let src = chain;
    if (closed && chain.length >= 4 && Math.hypot(chain[0].x - chain[chain.length - 1].x, chain[0].y - chain[chain.length - 1].y) < 1e-4) {
      src = chain.slice(0, -1);
    }
    const n = src.length;
    if (n < 3) return { pts: src.map((p) => ({ ...p })), corners: new Set([0, Math.max(0, n - 1)]) };

    const cornerCos = options.cornerCos ?? 0.52; // ~58 deg bend over multi-pixel chord
    const look = Math.max(2, Math.min(5, Math.floor(n / 4)));
    const rawCorners = new Set();

    if (!closed) {
      rawCorners.add(0);
      rawCorners.add(n - 1);
    }

    if (n >= 5) {
      const cosArr = new Float64Array(n).fill(1);
      for (let i = 0; i < n; i++) {
        if (!closed && (i < look || i >= n - look)) continue;
        const pPrev = src[(i - look + n) % n];
        const pCurr = src[i];
        const pNext = src[(i + look) % n];
        const v1x = pCurr.x - pPrev.x, v1y = pCurr.y - pPrev.y;
        const v2x = pNext.x - pCurr.x, v2y = pNext.y - pCurr.y;
        const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
        if (l1 > 1e-6 && l2 > 1e-6) {
          cosArr[i] = (v1x * v2x + v1y * v2y) / (l1 * l2);
        }
      }
      // Non-maximum sharpness selection so only true corner apexes pin
      const nmsRad = Math.max(1, Math.floor(look * 0.6));
      for (let i = 0; i < n; i++) {
        if (cosArr[i] >= cornerCos) continue;
        let isBest = true;
        for (let k = -nmsRad; k <= nmsRad; k++) {
          if (k === 0) continue;
          const j = closed ? (i + k + n) % n : i + k;
          if (j >= 0 && j < n && cosArr[j] < cosArr[i]) {
            isBest = false;
            break;
          }
        }
        if (isBest) rawCorners.add(i);
      }
    }

    if (options.pinnedIndices) {
      for (const idx of options.pinnedIndices) {
        if (idx >= 0 && idx < n) rawCorners.add(idx);
      }
    }

    let cur = src.map((p) => ({ ...p }));
    const lambda = 0.5;
    const mu = -0.53;

    function taubinStep(weight) {
      const next = cur.map((p) => ({ ...p }));
      for (let i = 0; i < n; i++) {
        if (rawCorners.has(i)) continue;
        const prevIdx = closed ? (i - 1 + n) % n : i - 1;
        const nextIdx = closed ? (i + 1) % n : i + 1;
        if (prevIdx < 0 || nextIdx >= n) continue;
        const mx = 0.5 * (cur[prevIdx].x + cur[nextIdx].x);
        const my = 0.5 * (cur[prevIdx].y + cur[nextIdx].y);
        next[i].x = cur[i].x + weight * (mx - cur[i].x);
        next[i].y = cur[i].y + weight * (my - cur[i].y);
      }
      cur = next;
    }

    for (let pass = 0; pass < passes; pass++) {
      taubinStep(lambda);
      taubinStep(mu);
    }

    return { pts: cur, corners: rawCorners };
  }

  /**
   * Run Douglas-Peucker simplification piecewise between pinned corner indices so crisp corners are preserved.
   */
  function piecewiseRdpSimplify(pts, cornersSet, epsilon, closed = false) {
    if (pts.length <= 2 || epsilon <= 0) return pts.slice();
    if (closed && pts.length >= 3) {
      const loopPts = pts.concat([pts[0]]);
      const sorted = Array.from(cornersSet || [])
        .filter((idx) => idx >= 0 && idx < pts.length)
        .sort((a, b) => a - b);
      if (sorted.length < 2) {
        const half = Math.max(1, Math.floor(pts.length / 2));
        sorted.length = 0;
        sorted.push(0, half, pts.length);
      } else {
        if (sorted[0] !== 0) sorted.unshift(0);
        sorted.push(pts.length);
      }
      const out = [];
      for (let k = 0; k < sorted.length - 1; k++) {
        const a = sorted[k], b = sorted[k + 1];
        if (b <= a) continue;
        const seg = rdpSimplify(loopPts.slice(a, b + 1), epsilon);
        if (out.length > 0) seg.shift();
        for (const pt of seg) out.push(pt);
      }
      if (out.length > 3 && Math.hypot(out[0].x - out[out.length - 1].x, out[0].y - out[out.length - 1].y) < 1e-6) {
        out.pop();
      }
      return out.length >= 3 ? out : pts.slice();
    }

    const sorted = Array.from(cornersSet || [])
      .filter((idx) => idx >= 0 && idx < pts.length)
      .sort((a, b) => a - b);
    if (!sorted.length || sorted[0] !== 0) sorted.unshift(0);
    if (sorted[sorted.length - 1] !== pts.length - 1) sorted.push(pts.length - 1);

    const out = [];
    for (let k = 0; k < sorted.length - 1; k++) {
      const a = sorted[k];
      const b = sorted[k + 1];
      if (b <= a) continue;
      const seg = rdpSimplify(pts.slice(a, b + 1), epsilon);
      if (out.length > 0) seg.shift();
      for (const pt of seg) out.push(pt);
    }
    return out.length >= 2 ? out : pts.slice();
  }

  /**
   * Snap smoothed interior chain points onto the exact sub-pixel ink darkness ridge using quadratic peak fitting.
   */
  function snapChainToDarkRidge(pts, lumField, w, h, cornersSet, closed = false) {
    const n = pts.length;
    if (n < 3 || !lumField) return pts;
    const step = 0.72;

    function sampleField(fx, fy) {
      const cx = Math.max(0, Math.min(w - 1.001, fx - 0.5));
      const cy = Math.max(0, Math.min(h - 1.001, fy - 0.5));
      const x0 = Math.floor(cx), y0 = Math.floor(cy);
      const x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1);
      const tx = cx - x0, ty = cy - y0;
      const v00 = lumField[y0 * w + x0];
      const v10 = lumField[y0 * w + x1];
      const v01 = lumField[y1 * w + x0];
      const v11 = lumField[y1 * w + x1];
      return (v00 * (1 - tx) + v10 * tx) * (1 - ty) + (v01 * (1 - tx) + v11 * tx) * ty;
    }

    return pts.map((p, i) => {
      if (cornersSet && cornersSet.has(i)) return p;
      if (!closed && (i === 0 || i === n - 1)) return p;
      // Do not shift pixels belonging to wide solid fills
      if (p.halfWidthPx !== undefined && p.halfWidthPx > 2.2) return p;

      const pPrev = pts[(i - 1 + n) % n];
      const pNext = pts[(i + 1) % n];
      const tx = pNext.x - pPrev.x;
      const ty = pNext.y - pPrev.y;
      const tLen = Math.hypot(tx, ty);
      if (tLen < 1e-4) return p;
      const nx = -ty / tLen;
      const ny = tx / tLen;

      const a = sampleField(p.x - nx * step, p.y - ny * step);
      const b = sampleField(p.x, p.y);
      const c = sampleField(p.x + nx * step, p.y + ny * step);
      const denom = a - 2 * b + c;
      if (denom >= -0.02) return p; // not a distinct dark ridge
      const delta = Math.max(-0.85, Math.min(0.85, (a - c) / (2 * denom)));
      return { ...p, x: p.x + nx * delta * step, y: p.y + ny * delta * step };
    });
  }

  /**
   * Snap smoothed interior centerline points onto unblurred higher-resolution ink using
   * bounded local center-of-mass across the contiguous stroke cross-section.
   */
  function snapChainToHighResRidge(pts, hiRawLum, hiW, hiH, scaleX, scaleY, getLocalBgAtWork, cornersSet, closed = false) {
    const n = pts.length;
    if (n < 3 || !hiRawLum || hiW < 2 || hiH < 2) return pts;

    function sampleHiLum(hx, hy) {
      const cx = Math.max(0, Math.min(hiW - 1.001, hx - 0.5));
      const cy = Math.max(0, Math.min(hiH - 1.001, hy - 0.5));
      const x0 = Math.floor(cx), y0 = Math.floor(cy);
      const x1 = Math.min(hiW - 1, x0 + 1), y1 = Math.min(hiH - 1, y0 + 1);
      const tx = cx - x0, ty = cy - y0;
      const r0 = y0 * hiW, r1 = y1 * hiW;
      return (hiRawLum[r0 + x0] * (1 - tx) + hiRawLum[r0 + x1] * tx) * (1 - ty) +
             (hiRawLum[r1 + x0] * (1 - tx) + hiRawLum[r1 + x1] * tx) * ty;
    }

    const avgScale = 0.5 * (scaleX + scaleY);
    const workW = Math.max(1, Math.round(hiW / scaleX));
    const workH = Math.max(1, Math.round(hiH / scaleY));

    return pts.map((p, i) => {
      if (cornersSet && cornersSet.has(i)) return p;
      if (!closed && (i === 0 || i === n - 1)) return p;
      if (p.halfWidthPx !== undefined && p.halfWidthPx > 3.0) return p;

      const pPrev = pts[(i - 1 + n) % n];
      const pNext = pts[(i + 1) % n];
      const tx = (pNext.x - pPrev.x) * scaleX;
      const ty = (pNext.y - pPrev.y) * scaleY;
      const tLen = Math.hypot(tx, ty);
      if (tLen < 1e-4) return p;
      const hnx = -ty / tLen;
      const hny = tx / tLen;

      const wx = Math.max(0, Math.min(workW - 1, Math.round(p.x - 0.5)));
      const wy = Math.max(0, Math.min(workH - 1, Math.round(p.y - 0.5)));
      const bg = getLocalBgAtWork ? getLocalBgAtWork(wx, wy) : 245;

      const hx = p.x * scaleX;
      const hy = p.y * scaleY;
      const darkAt = (s) => Math.max(0, bg - sampleHiLum(hx + hnx * s, hy + hny * s));

      const d0 = darkAt(0);
      const dNeg = darkAt(-0.5);
      const dPos = darkAt(0.5);
      const peak = Math.max(d0, dNeg, dPos);
      if (peak < 6) return p;

      const maxSearchHi = Math.min(6.0, Math.max(2.5, (p.halfWidthPx || 1.4) * avgScale * 1.45));
      let sumSD = 0;
      let sumD = d0;

      // Walk negative and positive sides independently and stop at bright valleys to prevent neighbor pull
      let prevD = d0;
      for (let s = 0.5; s <= maxSearchHi; s += 0.5) {
        const d = darkAt(-s);
        if (d < peak * 0.28 || (s > 0.5 && d > prevD * 1.15 + 2.5)) break;
        sumSD += -s * d;
        sumD += d;
        prevD = d;
      }
      prevD = d0;
      for (let s = 0.5; s <= maxSearchHi; s += 0.5) {
        const d = darkAt(s);
        if (d < peak * 0.28 || (s > 0.5 && d > prevD * 1.15 + 2.5)) break;
        sumSD += s * d;
        sumD += d;
        prevD = d;
      }

      if (sumD < 1e-3) return p;
      const deltaHi = sumSD / sumD;
      const maxShiftWork = Math.min(1.25, Math.max(0.65, (p.halfWidthPx || 1.2) * 0.65));
      const shiftX = (deltaHi * hnx) / scaleX;
      const shiftY = (deltaHi * hny) / scaleY;
      const shiftMag = Math.hypot(shiftX, shiftY);
      if (shiftMag < 1e-4) return p;
      const clampFactor = shiftMag > maxShiftWork ? maxShiftWork / shiftMag : 1;
      return { ...p, x: p.x + shiftX * clampFactor, y: p.y + shiftY * clampFactor };
    });
  }

  /**
   * Snap smoothed edge/contour points onto the steepest unblurred luminance gradient peak.
   */
  function snapChainToHighResEdge(pts, hiRawLum, hiW, hiH, scaleX, scaleY, cornersSet, closed = false) {
    const n = pts.length;
    if (n < 3 || !hiRawLum || hiW < 2 || hiH < 2) return pts;

    function sampleHiLum(hx, hy) {
      const cx = Math.max(0, Math.min(hiW - 1.001, hx - 0.5));
      const cy = Math.max(0, Math.min(hiH - 1.001, hy - 0.5));
      const x0 = Math.floor(cx), y0 = Math.floor(cy);
      const x1 = Math.min(hiW - 1, x0 + 1), y1 = Math.min(hiH - 1, y0 + 1);
      const tx = cx - x0, ty = cy - y0;
      const r0 = y0 * hiW, r1 = y1 * hiW;
      return (hiRawLum[r0 + x0] * (1 - tx) + hiRawLum[r0 + x1] * tx) * (1 - ty) +
             (hiRawLum[r1 + x0] * (1 - tx) + hiRawLum[r1 + x1] * tx) * ty;
    }

    const stepHi = 0.75;
    return pts.map((p, i) => {
      if (cornersSet && cornersSet.has(i)) return p;
      if (!closed && (i === 0 || i === n - 1)) return p;

      const pPrev = pts[(i - 1 + n) % n];
      const pNext = pts[(i + 1) % n];
      const tx = (pNext.x - pPrev.x) * scaleX;
      const ty = (pNext.y - pPrev.y) * scaleY;
      const tLen = Math.hypot(tx, ty);
      if (tLen < 1e-4) return p;
      const hnx = -ty / tLen;
      const hny = tx / tLen;

      const hx = p.x * scaleX;
      const hy = p.y * scaleY;
      const gradAt = (s) => Math.abs(
        sampleHiLum(hx + hnx * (s + 0.5), hy + hny * (s + 0.5)) -
        sampleHiLum(hx + hnx * (s - 0.5), hy + hny * (s - 0.5))
      );

      const a = gradAt(-stepHi);
      const b = gradAt(0);
      const c = gradAt(stepHi);
      const denom = a - 2 * b + c;
      if (denom >= -0.4) return p;
      const delta = Math.max(-0.85, Math.min(0.85, (a - c) / (2 * denom)));
      const deltaHi = delta * stepHi;
      return { ...p, x: p.x + (deltaHi * hnx) / scaleX, y: p.y + (deltaHi * hny) / scaleY };
    });
  }

  /**
   * Build clean CW-wound convex miter-joined quads (with automatic beveling at acute bends,
   * short-segment inner miter clamping, and optional variable half-widths).
   */
  function buildMiterRibbonQuads(worldPts, halfWidths, options = {}) {
    if (!worldPts || worldPts.length < 2) return [];
    const pts = [];
    for (const p of worldPts) {
      if (!pts.length || Math.hypot(p.x - pts[pts.length - 1].x, p.y - pts[pts.length - 1].y) > 1e-7) {
        pts.push(p);
      }
    }
    const closed = !!options.closed && pts.length >= 3;
    if (closed && Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y) <= 1e-7) {
      pts.pop();
    }
    const n = pts.length;
    if (n < 2) return [];

    const miterLimit = options.miterLimit ?? 2.3;
    function getHw(i) {
      return Array.isArray(halfWidths) ? (halfWidths[i] ?? halfWidths[0] ?? 0.002) : (halfWidths || 0.002);
    }

    const segCount = closed ? n : n - 1;
    const segNorms = [];
    for (let i = 0; i < segCount; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      const dx = b.x - a.x, dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      // Left normal in Y-down screen coordinates so (outL -> inL -> inR -> outR) winds clockwise
      segNorms.push({ nx: dy / len, ny: -dx / len, dx: dx / len, dy: dy / len, len });
    }

    const endCaps = [];
    for (let i = 0; i < n; i++) {
      const hw = getHw(i);
      const hasPrev = closed || i > 0;
      const hasNext = closed || i < n - 1;
      const n1 = hasPrev ? segNorms[(i - 1 + segCount) % segCount] : segNorms[0];
      const n2 = hasNext ? segNorms[i % segCount] : segNorms[segCount - 1];

      if (!hasPrev || !hasNext) {
        const refN = hasNext ? n2 : n1;
        const L = { x: pts[i].x + refN.nx * hw, y: pts[i].y + refN.ny * hw };
        const R = { x: pts[i].x - refN.nx * hw, y: pts[i].y - refN.ny * hw };
        endCaps.push({ inL: L, inR: R, outL: L, outR: R, bevel: null });
        continue;
      }

      const bx = n1.nx + n2.nx, by = n1.ny + n2.ny;
      const bl = Math.hypot(bx, by);
      if (bl < 1e-5) {
        const L1 = { x: pts[i].x + n1.nx * hw, y: pts[i].y + n1.ny * hw };
        const R1 = { x: pts[i].x - n1.nx * hw, y: pts[i].y - n1.ny * hw };
        const L2 = { x: pts[i].x + n2.nx * hw, y: pts[i].y + n2.ny * hw };
        const R2 = { x: pts[i].x - n2.nx * hw, y: pts[i].y - n2.ny * hw };
        endCaps.push({ inL: L1, inR: R1, outL: L2, outR: R2, bevel: null });
        continue;
      }

      const bnx = bx / bl, bny = by / bl;
      const dot = bnx * n1.nx + bny * n1.ny;
      const miterRatio = 1 / Math.max(0.08, dot);
      const miterProj = dot > 1e-6 ? hw * Math.sqrt(Math.max(0, miterRatio * miterRatio - 1)) : Infinity;
      const maxInnerOffset = 0.45 * Math.min(n1.len, n2.len);

      if (miterRatio <= miterLimit && miterProj <= maxInnerOffset) {
        const m = hw * miterRatio;
        const L = { x: pts[i].x + bnx * m, y: pts[i].y + bny * m };
        const R = { x: pts[i].x - bnx * m, y: pts[i].y - bny * m };
        endCaps.push({ inL: L, inR: R, outL: L, outR: R, bevel: null });
      } else {
        // Bevel outer corner and clamp inner miter to prevent spikes and short-segment foldover
        const crossTurn = n1.dx * n2.dy - n1.dy * n2.dx;
        const sinHalf = Math.sqrt(Math.max(0, 1 - dot * dot));
        const safeMByLen = sinHalf > 1e-4 ? (maxInnerOffset * Math.max(0.08, dot)) / sinHalf : hw * 1.35;
        const clampM = Math.min(hw * Math.min(1.35, 1 / Math.max(0.45, dot)), Math.max(hw * 0.2, safeMByLen));
        if (crossTurn >= 0) {
          // Turning right in Y-down -> Left side (+n) is outer, Right side (-n) is inner
          const inR = { x: pts[i].x - bnx * clampM, y: pts[i].y - bny * clampM };
          const l1 = { x: pts[i].x + n1.nx * hw, y: pts[i].y + n1.ny * hw };
          const l2 = { x: pts[i].x + n2.nx * hw, y: pts[i].y + n2.ny * hw };
          endCaps.push({ inL: l1, inR, outL: l2, outR: inR, bevel: { tl: l1, tr: l2, br: inR, bl: inR } });
        } else {
          // Turning left in Y-down -> Right side (-n) is outer, Left side (+n) is inner
          const inL = { x: pts[i].x + bnx * clampM, y: pts[i].y + bny * clampM };
          const r1 = { x: pts[i].x - n1.nx * hw, y: pts[i].y - n1.ny * hw };
          const r2 = { x: pts[i].x - n2.nx * hw, y: pts[i].y - n2.ny * hw };
          endCaps.push({ inL, inR: r1, outL: inL, outR: r2, bevel: { tl: r2, tr: r1, br: inL, bl: inL } });
        }
      }
    }

    const isStrictCwConvex = (q) => {
      const ps = [q.tl, q.tr, q.br, q.bl];
      for (let k = 0; k < 4; k++) {
        const prev = ps[(k + 3) % 4];
        const cur = ps[k];
        const next = ps[(k + 1) % 4];
        const cr = (cur.x - prev.x) * (next.y - cur.y) - (cur.y - prev.y) * (next.x - cur.x);
        if (cr <= 1e-11) return false;
      }
      return true;
    };

    const quads = [];
    for (let i = 0; i < segCount; i++) {
      const nextIdx = (i + 1) % n;
      const a = endCaps[i];
      const b = endCaps[nextIdx];
      const segQuad = { tl: a.outL, tr: b.inL, br: b.inR, bl: a.outR };
      if (isStrictCwConvex(segQuad)) {
        quads.push(segQuad);
      } else {
        const sn = segNorms[i];
        const hwA = getHw(i);
        const hwB = getHw(nextIdx);
        const fb = BlkParser.sanitizeQuadVertices(
          { x: pts[i].x + sn.nx * hwA, y: pts[i].y + sn.ny * hwA },
          { x: pts[nextIdx].x + sn.nx * hwB, y: pts[nextIdx].y + sn.ny * hwB },
          { x: pts[nextIdx].x - sn.nx * hwB, y: pts[nextIdx].y - sn.ny * hwB },
          { x: pts[i].x - sn.nx * hwA, y: pts[i].y - sn.ny * hwA }
        );
        for (const sq of fb) quads.push(sq);
      }
      if (b.bevel && (closed || i + 1 < n - 1)) {
        const bev = BlkParser.sanitizeQuadVertices(b.bevel.tl, b.bevel.tr, b.bevel.br, b.bevel.bl);
        for (const sq of bev) quads.push(sq);
      }
    }

    if (options.roundCaps && !closed && n >= 2) {
      const addFanCap = (centerPt, hw, baseAngle) => {
        const steps = 3;
        for (let s = 0; s < steps; s++) {
          const a0 = baseAngle + (Math.PI * s) / steps;
          const a1 = baseAngle + (Math.PI * (s + 1)) / steps;
          const p1 = { x: centerPt.x + Math.cos(a0) * hw, y: centerPt.y + Math.sin(a0) * hw };
          const p2 = { x: centerPt.x + Math.cos(a1) * hw, y: centerPt.y + Math.sin(a1) * hw };
          const fanQ = BlkParser.sanitizeQuadVertices(centerPt, p1, p2, p2);
          for (const sq of fanQ) quads.push(sq);
        }
      };
      const s0 = segNorms[0];
      addFanCap(pts[0], getHw(0), Math.atan2(s0.ny, s0.nx));
      const sLast = segNorms[segCount - 1];
      addFanCap(pts[n - 1], getHw(n - 1), Math.atan2(-sLast.ny, -sLast.nx));
    }

    return quads;
  }

  /**
   * Analytically compute the surviving sub-segments when cutting segment (ax,ay)-(bx,by)
   * with a convex capsule (x0,y0)-(x1,y1) of radius r.
   */
  function splitSegmentByCapsule(ax, ay, bx, by, x0, y0, x1, y1, r) {
    const dx = bx - ax;
    const dy = by - ay;
    const segLen = Math.hypot(dx, dy);
    if (segLen < 1e-7) return null;

    let cutMin = Infinity;
    let cutMax = -Infinity;
    const includeInterval = (t0, t1) => {
      const lo = Math.max(0, t0);
      const hi = Math.min(1, t1);
      if (lo <= hi) {
        if (lo < cutMin) cutMin = lo;
        if (hi > cutMax) cutMax = hi;
      }
    };

    const solveCircle = (cx, cy) => {
      const fx = ax - cx;
      const fy = ay - cy;
      const A = dx * dx + dy * dy;
      const B = 2 * (fx * dx + fy * dy);
      const C = fx * fx + fy * fy - r * r;
      const disc = B * B - 4 * A * C;
      if (disc < 0) return;
      const s = Math.sqrt(disc);
      includeInterval((-B - s) / (2 * A), (-B + s) / (2 * A));
    };

    solveCircle(x0, y0);
    const capDx = x1 - x0;
    const capDy = y1 - y0;
    const capLen = Math.hypot(capDx, capDy);
    if (capLen > 1e-9) {
      solveCircle(x1, y1);
      // Clip [0, 1] against oriented rectangle along (x0,y0)->(x1,y1) of half-width r
      const ux = capDx / capLen;
      const uy = capDy / capLen;
      const nx = -uy;
      const ny = ux;
      let tLo = 0;
      let tHi = 1;
      const clipBound = (p0, dp, loBound, hiBound) => {
        if (Math.abs(dp) < 1e-12) {
          return p0 >= loBound && p0 <= hiBound;
        }
        const a = (loBound - p0) / dp;
        const b = (hiBound - p0) / dp;
        tLo = Math.max(tLo, Math.min(a, b));
        tHi = Math.min(tHi, Math.max(a, b));
        return tLo <= tHi;
      };
      const fx = ax - x0;
      const fy = ay - y0;
      const u0 = fx * ux + fy * uy;
      const du = dx * ux + dy * uy;
      const v0 = fx * nx + fy * ny;
      const dv = dx * nx + dy * ny;
      if (clipBound(u0, du, 0, capLen) && clipBound(v0, dv, -r, r)) {
        includeInterval(tLo, tHi);
      }
    }

    if (cutMin > cutMax) return null; // Not intersected
    const minKeepT = Math.min(0.49, 1e-4 / segLen);
    const out = [];
    if (cutMin > minKeepT) {
      out.push({ x1: ax, y1: ay, x2: ax + dx * cutMin, y2: ay + dy * cutMin });
    }
    if (1 - cutMax > minKeepT) {
      out.push({ x1: ax + dx * cutMax, y1: ay + dy * cutMax, x2: bx, y2: by });
    }
    return out;
  }

  /**
   * Build a convex polygon approximating a circle or swept capsule in CCW Y-down order.
   */
  function buildCapsulePolygon(x0, y0, x1, y1, r, arcSegs = 10) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    const pts = [];
    if (len <= r * 0.08) {
      for (let i = 0; i < arcSegs; i++) {
        const a = (i * 2 * Math.PI) / arcSegs;
        pts.push({ x: x0 + Math.cos(a) * r, y: y0 + Math.sin(a) * r });
      }
      return pts;
    }
    const baseAng = Math.atan2(dy, dx);
    const halfSegs = Math.max(4, Math.round(arcSegs * 0.5));
    for (let i = 0; i <= halfSegs; i++) {
      const a = baseAng - Math.PI * 0.5 + (Math.PI * i) / halfSegs;
      pts.push({ x: x1 + Math.cos(a) * r, y: y1 + Math.sin(a) * r });
    }
    for (let i = 0; i <= halfSegs; i++) {
      const a = baseAng + Math.PI * 0.5 + (Math.PI * i) / halfSegs;
      pts.push({ x: x0 + Math.cos(a) * r, y: y0 + Math.sin(a) * r });
    }
    return pts;
  }

  function clipConvexPolyHalfPlane(poly, ax, ay, bx, by, keepSign) {
    if (!poly || poly.length < 3) return [];
    const ex = bx - ax;
    const ey = by - ay;
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const cur = poly[i];
      const nxt = poly[(i + 1) % poly.length];
      const dCur = (ex * (cur.y - ay) - ey * (cur.x - ax)) * keepSign;
      const dNxt = (ex * (nxt.y - ay) - ey * (nxt.x - ax)) * keepSign;
      const inCur = dCur >= -1e-10;
      const inNxt = dNxt >= -1e-10;
      if (inCur) {
        out.push(cur);
        if (!inNxt) {
          const t = dCur / (dCur - dNxt || 1e-12);
          out.push({ x: cur.x + (nxt.x - cur.x) * t, y: cur.y + (nxt.y - cur.y) * t });
        }
      } else if (inNxt) {
        const t = dCur / (dCur - dNxt || 1e-12);
        out.push({ x: cur.x + (nxt.x - cur.x) * t, y: cur.y + (nxt.y - cur.y) * t });
      }
    }
    const clean = [];
    for (let i = 0; i < out.length; i++) {
      const p = out[i];
      if (!clean.length || Math.hypot(p.x - clean[clean.length - 1].x, p.y - clean[clean.length - 1].y) > 1e-7) {
        clean.push(p);
      }
    }
    if (clean.length >= 2 && Math.hypot(clean[0].x - clean[clean.length - 1].x, clean[0].y - clean[clean.length - 1].y) <= 1e-7) {
      clean.pop();
    }
    return clean.length >= 3 ? clean : [];
  }

  /**
   * Subtract a convex eraser polygon from a quad, returning valid CW-wound War Thunder quads.
   */
  function subtractConvexFromQuad(quadPts, clipPoly) {
    if (!quadPts || quadPts.length < 4 || !clipPoly || clipPoly.length < 3) return [];
    const clipArea = polySignedArea(clipPoly);
    const clipSign = clipArea >= 0 ? 1 : -1;
    let rem = quadPts.map((p) => ({ x: p.x, y: p.y }));
    const pieces = [];

    for (let i = 0; i < clipPoly.length; i++) {
      if (rem.length < 3) break;
      const a = clipPoly[i];
      const b = clipPoly[(i + 1) % clipPoly.length];
      const outside = clipConvexPolyHalfPlane(rem, a.x, a.y, b.x, b.y, -clipSign);
      if (outside.length >= 3 && Math.abs(polySignedArea(outside)) > 1e-10) {
        pieces.push(outside);
      }
      rem = clipConvexPolyHalfPlane(rem, a.x, a.y, b.x, b.y, clipSign);
    }

    const outQuads = [];
    for (const poly of pieces) {
      if (poly.length === 3) {
        const safe = BlkParser.sanitizeQuadVertices(poly[0], poly[1], poly[2], poly[2]);
        for (const sq of safe) outQuads.push(sq);
      } else if (poly.length === 4) {
        const safe = BlkParser.sanitizeQuadVertices(poly[0], poly[1], poly[2], poly[3]);
        for (const sq of safe) outQuads.push(sq);
      } else {
        const qs = triangulatePolygonToQuads(poly);
        for (const q of qs) {
          const safe = BlkParser.sanitizeQuadVertices(q[0], q[1], q[2], q[3]);
          for (const sq of safe) outQuads.push(sq);
        }
      }
    }
    return outQuads;
  }

  // =========================================================================
  // Symmetry & Shape Creation Helpers
  // =========================================================================
  function getMirrorTransforms() {
    const list = [{ sx: 1, sy: 1 }];
    if (state.options.mirrorX) list.push({ sx: -1, sy: 1 });
    if (state.options.mirrorY) {
      const len = list.length;
      for (let i = 0; i < len; i++) {
        list.push({ sx: list[i].sx, sy: -1 });
      }
    }
    return list;
  }

  function makeDefaultRadialFields(refX, refY) {
    if (!state.options.defaultMoveRadial) return {};
    const mult = parseFloat($('numSelRadMult')?.value) || 20.64;
    const r = Math.max(0.01, Math.hypot(refX, refY));
    return {
      moveRadial: true,
      radialCenter: [0, 0],
      radialAngle: 0,
      radialMoveSpeed: Number((mult * r).toFixed(6))
    };
  }

  function isMotionColorActive() {
    return state.previewMode === 'motion' || !!state.options.colorMotion;
  }

  function getElementMotionType(item) {
    if (item.moveRadial) return 'radial';
    if (item.move) return 'vertical';
    return 'static';
  }

  function updateMotionLegend() {
    const legend = $('motionLegend');
    if (!legend) return;
    const active = isMotionColorActive();
    legend.hidden = !active;
    if (!active) return;

    let staticCnt = 0;
    let vertCnt = 0;
    let radialCnt = 0;
    const visBase = isLayerVisible('base');
    const visDraw = isLayerVisible('draw');
    const countArr = (arr) => {
      for (let i = 0, len = arr.length; i < len; i++) {
        const item = arr[i];
        if (item.layer === 'base' ? !visBase : !visDraw) continue;
        if (item.moveRadial) radialCnt++;
        else if (item.move) vertCnt++;
        else staticCnt++;
      }
    };
    countArr(state.doc.quads);
    countArr(state.doc.lines);
    countArr(state.doc.circles);
    countArr(state.doc.texts);

    const h = state.doc?.header;
    if (h?.radial && state.doc.distances?.length) {
      radialCnt += state.doc.distances.length;
    }
    for (const b of (state.doc?.ballistics || [])) {
      const cnt = b.distances?.length || 0;
      if (b.radial) radialCnt += cnt;
      else vertCnt += cnt;
    }

    if ($('cntMotionStatic')) $('cntMotionStatic').textContent = String(staticCnt);
    if ($('cntMotionVert')) $('cntMotionVert').textContent = String(vertCnt);
    if ($('cntMotionRadial')) $('cntMotionRadial').textContent = String(radialCnt);
  }

  function updateLayerLegend() {
    const legend = $('layerLegend');
    if (!legend) return;
    const active = !isMotionColorActive() && !!state.options.colorLayers;
    legend.hidden = !active;
    if (!active) return;

    let baseCnt = 0;
    let drawCnt = 0;
    const visBase = isLayerVisible('base');
    const visDraw = isLayerVisible('draw');
    const countArr = (arr) => {
      for (let i = 0, len = arr.length; i < len; i++) {
        const isBase = arr[i].layer === 'base';
        if (isBase) {
          if (visBase) baseCnt++;
        } else {
          if (visDraw) drawCnt++;
        }
      }
    };
    countArr(state.doc.quads);
    countArr(state.doc.lines);
    countArr(state.doc.circles);
    countArr(state.doc.texts);
    if ($('cntLayerBase')) $('cntLayerBase').textContent = String(baseCnt);
    if ($('cntLayerDraw')) $('cntLayerDraw').textContent = String(drawCnt);
  }

  function addLineSymmetric(x1, y1, x2, y2, layer = 'draw') {
    const th = state.options.defaultThousandth;
    const mv = state.options.defaultMoveRadial ? false : state.options.defaultMove;
    for (const { sx, sy } of getMirrorTransforms()) {
      const rx1 = x1 * sx, ry1 = y1 * sy;
      const rx2 = x2 * sx, ry2 = y2 * sy;
      state.doc.lines.push({
        id: BlkParser.nextId('line'),
        layer,
        x1: fromCanvasUnit(rx1, th),
        y1: fromCanvasUnit(ry1, th),
        x2: fromCanvasUnit(rx2, th),
        y2: fromCanvasUnit(ry2, th),
        move: mv,
        thousandth: th,
        ...makeDefaultRadialFields((rx1 + rx2) * 0.5, (ry1 + ry2) * 0.5)
      });
    }
  }

  function addQuadSymmetric(tl, tr, br, bl, layer = 'draw') {
    const th = state.options.defaultThousandth;
    const mv = state.options.defaultMoveRadial ? false : state.options.defaultMove;
    for (const { sx, sy } of getMirrorTransforms()) {
      const flip = sx * sy < 0;
      const qTr = flip ? bl : tr;
      const qBl = flip ? tr : bl;
      const cx = (tl.x + qTr.x + br.x + qBl.x) * 0.25 * sx;
      const cy = (tl.y + qTr.y + br.y + qBl.y) * 0.25 * sy;
      state.doc.quads.push({
        id: BlkParser.nextId('quad'),
        layer,
        tl: { x: fromCanvasUnit(tl.x * sx, th), y: fromCanvasUnit(tl.y * sy, th) },
        tr: { x: fromCanvasUnit(qTr.x * sx, th), y: fromCanvasUnit(qTr.y * sy, th) },
        br: { x: fromCanvasUnit(br.x * sx, th), y: fromCanvasUnit(br.y * sy, th) },
        bl: { x: fromCanvasUnit(qBl.x * sx, th), y: fromCanvasUnit(qBl.y * sy, th) },
        move: mv,
        thousandth: th,
        ...makeDefaultRadialFields(cx, cy)
      });
    }
  }

  function addPolylineSymmetric(pts, mode = 'lines', width = 0.004, layer = 'draw', options = {}) {
    if (pts.length < 2) return;
    if (mode === 'closedFill') {
      if (pts.length >= 3) addPolygonSymmetric(pts, layer);
      return;
    }
    if (mode === 'lines') {
      for (let i = 0; i < pts.length - 1; i++) {
        if (Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y) < 1e-6) continue;
        addLineSymmetric(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y, layer);
      }
      if (options.closed && pts.length >= 3 && Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y) >= 1e-6) {
        addLineSymmetric(pts[pts.length - 1].x, pts[pts.length - 1].y, pts[0].x, pts[0].y, layer);
      }
      return;
    }

    const baseHalfW = width / 2;
    let halfWidths = baseHalfW;
    if (options.taper && pts.length >= 4 && !options.closed) {
      // Smooth arc-length cosine taper at both ends
      const cumLen = [0];
      let total = 0;
      for (let i = 1; i < pts.length; i++) {
        total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
        cumLen.push(total);
      }
      const taperDist = Math.min(total * 0.28, Math.max(width * 3.5, 0.018));
      halfWidths = pts.map((_, i) => {
        if (total < 1e-6) return baseHalfW;
        const dStart = cumLen[i];
        const dEnd = total - cumLen[i];
        const d = Math.min(dStart, dEnd);
        const factor = d >= taperDist ? 1 : 0.16 + 0.84 * Math.sin((Math.PI * 0.5 * d) / Math.max(1e-6, taperDist));
        return baseHalfW * factor;
      });
    }

    const quads = buildMiterRibbonQuads(pts, halfWidths, {
      closed: !!options.closed,
      roundCaps: !!options.roundCaps
    });
    for (const q of quads) {
      addQuadSymmetric(q.tl, q.tr, q.br, q.bl, layer);
    }
  }

  function addPolygonSymmetric(pts, layer = 'draw') {
    if (pts.length < 3) return;
    if (pts.length === 3) {
      const safe = BlkParser.sanitizeQuadVertices(pts[0], pts[1], pts[2], pts[2]);
      for (const q of safe) addQuadSymmetric(q.tl, q.tr, q.br, q.bl, layer);
      return;
    }
    if (pts.length === 4) {
      const safe = BlkParser.sanitizeQuadVertices(pts[0], pts[1], pts[2], pts[3]);
      for (const q of safe) addQuadSymmetric(q.tl, q.tr, q.br, q.bl, layer);
      return;
    }
    const quads = triangulatePolygonToQuads(pts);
    for (const q of quads) {
      addQuadSymmetric(q[0], q[1], q[2], q[3], layer);
    }
  }

  function addCircleSymmetric(cx, cy, radius) {
    const mode = state.options.shapeMode;
    const segs = Math.max(6, Math.min(180, Math.round(state.options.circleSegs || 36)));
    const aStart = state.options.arcStart || 0;
    const aEnd = state.options.arcEnd ?? 360;
    const th = state.options.defaultThousandth;
    const mv = state.options.defaultMoveRadial ? false : state.options.defaultMove;

    if (mode === 'nativeCircle') {
      const isFull = Math.abs((aEnd - aStart) % 360) < 0.01 && Math.abs(aEnd - aStart) >= 359.9;
      for (const { sx, sy } of getMirrorTransforms()) {
        let sAng = aStart;
        let eAng = aEnd;
        if (!isFull) {
          if (sx < 0) {
            const ns = -eAng;
            const ne = -sAng;
            sAng = ns; eAng = ne;
          }
          if (sy < 0) {
            const ns = 180 - eAng;
            const ne = 180 - sAng;
            sAng = ns; eAng = ne;
          }
        }
        state.doc.circles.push({
          id: BlkParser.nextId('circle'),
          layer: 'draw',
          x: fromCanvasUnit(cx * sx, th),
          y: fromCanvasUnit(cy * sy, th),
          diameter: fromCanvasUnit(radius * 2, th),
          size: 1.5,
          startAngle: sAng,
          endAngle: eAng,
          move: mv,
          thousandth: th,
          ...makeDefaultRadialFields(cx * sx, cy * sy)
        });
      }
      return;
    }

    const rStart = ((aStart - 90) * Math.PI) / 180;
    const rEnd = ((aEnd - 90) * Math.PI) / 180;
    const span = rEnd - rStart;
    const steps = Math.max(3, Math.round((Math.abs(span) / (Math.PI * 2)) * segs));

    if (mode === 'quads') {
      const center = { x: cx, y: cy };
      for (let i = 0; i < steps; i++) {
        const t1 = rStart + (span * i) / steps;
        const t2 = rStart + (span * (i + 1)) / steps;
        const p1 = { x: cx + Math.cos(t1) * radius, y: cy + Math.sin(t1) * radius };
        const p2 = { x: cx + Math.cos(t2) * radius, y: cy + Math.sin(t2) * radius };
        if (span < 0) addQuadSymmetric(center, p2, p1, p1, 'draw');
        else addQuadSymmetric(center, p1, p2, p2, 'draw');
      }
    } else {
      for (let i = 0; i < steps; i++) {
        const t1 = rStart + (span * i) / steps;
        const t2 = rStart + (span * (i + 1)) / steps;
        addLineSymmetric(
          cx + Math.cos(t1) * radius,
          cy + Math.sin(t1) * radius,
          cx + Math.cos(t2) * radius,
          cy + Math.sin(t2) * radius,
          'draw'
        );
      }
    }
  }

  /**
   * Generate vertices for Tactical Shape Stamp tool (Chevron, Star, N-Gon, Tactical Cross).
   */
  function buildStampVertices(cx, cy, radius, rotationRad) {
    const type = state.options.stampType;
    const n = Math.max(3, Math.min(24, state.options.stampPoints || 5));
    const innerRatio = state.options.stampInner || 0.45;
    const pts = [];

    const rot = (lx, ly) => ({
      x: cx + lx * Math.cos(rotationRad) - ly * Math.sin(rotationRad),
      y: cy + lx * Math.sin(rotationRad) + ly * Math.cos(rotationRad)
    });

    if (type === 'chevron') {
      // Tactical aiming chevron (closed 6-vertex chevron polygon)
      const thick = radius * (1 - innerRatio) * 0.65;
      pts.push(
        rot(0, -radius * 0.6),
        rot(radius * 0.85, radius * 0.45),
        rot(radius * 0.85 - thick, radius * 0.45 + thick * 0.5),
        rot(0, -radius * 0.6 + thick * 1.35),
        rot(-radius * 0.85 + thick, radius * 0.45 + thick * 0.5),
        rot(-radius * 0.85, radius * 0.45)
      );
    } else if (type === 'star') {
      const total = n * 2;
      for (let i = 0; i < total; i++) {
        const r = i % 2 === 0 ? radius : radius * innerRatio;
        const a = (i * Math.PI) / n - Math.PI / 2;
        pts.push(rot(Math.cos(a) * r, Math.sin(a) * r));
      }
    } else if (type === 'sparkle') {
      const ir = Math.max(0.1, Math.min(0.65, innerRatio * 0.65));
      for (let i = 0; i < 8; i++) {
        const r = i % 2 === 0 ? radius : radius * ir;
        const a = (i * Math.PI) / 4 - Math.PI / 2;
        pts.push(rot(Math.cos(a) * r, Math.sin(a) * r));
      }
    } else if (type === 'ngon') {
      for (let i = 0; i < n; i++) {
        const a = (i * 2 * Math.PI) / n - Math.PI / 2;
        pts.push(rot(Math.cos(a) * radius, Math.sin(a) * radius));
      }
    } else if (type === 'cross') {
      const arm = radius;
      const w = radius * innerRatio * 0.45;
      pts.push(
        rot(-w, -arm), rot(w, -arm),
        rot(w, -w), rot(arm, -w),
        rot(arm, w), rot(w, w),
        rot(w, arm), rot(-w, arm),
        rot(-w, w), rot(-arm, w),
        rot(-arm, -w), rot(-w, -w)
      );
    } else if (type === 'heart') {
      const segs = 40;
      const s = radius / 16;
      for (let i = 0; i < segs; i++) {
        const t = (i * 2 * Math.PI) / segs;
        const hx = 16 * Math.pow(Math.sin(t), 3) * s;
        const hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * s;
        pts.push(rot(hx, hy));
      }
    } else if (type === 'checkmark') {
      const t = radius * Math.max(0.12, innerRatio * 0.42);
      pts.push(
        rot(-radius * 0.8, radius * 0.05),
        rot(-radius * 0.25, radius * 0.55),
        rot(radius * 0.85, -radius * 0.6),
        rot(radius * 0.85 - t * 0.7, -radius * 0.6 - t * 0.7),
        rot(-radius * 0.25, radius * 0.55 - t * 1.45),
        rot(-radius * 0.8 + t * 0.65, radius * 0.05 - t * 0.75)
      );
    }
    return pts;
  }

  function addStampSymmetric(cx, cy, radius, rotationRad) {
    const pts = buildStampVertices(cx, cy, radius, rotationRad);
    if (pts.length < 3) return;
    if (state.options.shapeMode === 'quads') {
      addPolygonSymmetric(pts, 'draw');
    } else {
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        addLineSymmetric(a.x, a.y, b.x, b.y, 'draw');
      }
    }
  }

  // =========================================================================
  // Hit Testing & Selection CAD Operations
  // =========================================================================
  function hitTestPoint(wx, wy, ignoreLocks = false) {
    const tol = 8 / state.cam.scale;
    const tolSq = tol * tol;
    const edgeTolSq = (tol * 0.7) * (tol * 0.7);
    const milScale = getActiveMilUnitScale();
    const dropCanvas = getPreviewDropCanvas();
    ensureSpatialIndex(milScale, dropCanvas);

    const visBase = isLayerVisible('base');
    const visDraw = isLayerVisible('draw');
    const lockBase = !ignoreLocks && isLayerLocked('base');
    const lockDraw = !ignoreLocks && isLayerLocked('draw');
    const allowBase = visBase && !lockBase;
    const allowDraw = visDraw && !lockDraw;
    if (!allowBase && !allowDraw) return null;

    const invCell = spatialIndex.invCell;
    const cx0 = Math.floor((wx - tol) * invCell);
    const cx1 = Math.floor((wx + tol) * invCell);
    const cy0 = Math.floor((wy - tol) * invCell);
    const cy1 = Math.floor((wy + tol) * invCell);

    spatialIndex.queryStamp = (spatialIndex.queryStamp + 1) >>> 0;
    if (spatialIndex.queryStamp === 0) {
      spatialIndex.seenStamp.fill(0);
      spatialIndex.queryStamp = 1;
    }
    const stamp = spatialIndex.queryStamp;
    const seen = spatialIndex.seenStamp;
    const offsets = spatialIndex.slotOffsets;

    const quads = state.doc.quads;
    const lines = state.doc.lines;
    const circles = state.doc.circles;
    const texts = state.doc.texts;
    const qC = geomCache.quadCoords;
    const qB = geomCache.quadBounds;
    const qF = geomCache.quadFlags;
    const lC = geomCache.lineCoords;
    const lB = geomCache.lineBounds;
    const lF = geomCache.lineFlags;

    let bestKind = -1;
    let bestIdx = -1;
    const filter = state.options.selectFilter || 'all';
    const effFontMult = getTextFontMult();

    const testCandidate = (ref) => {
      const kindCode = (ref / 16777216) | 0;
      if (filter !== 'all') {
        if (filter === 'quad' && kindCode !== 0) return;
        if (filter === 'line' && kindCode !== 1) return;
        if (filter === 'circle' && kindCode !== 2) return;
        if (filter === 'text' && kindCode !== 3) return;
      }
      const idx = ref - kindCode * 16777216;
      if (kindCode < bestKind || (kindCode === bestKind && idx <= bestIdx)) return;

      const slot = offsets[kindCode] + idx;
      if (seen[slot] === stamp) return;
      seen[slot] = stamp;

      if (kindCode === 0) {
        if (qF[idx] & 1 ? !allowBase : !allowDraw) return;
        const b4 = idx * 4;
        if (wx < qB[b4] - tol || wx > qB[b4 + 2] + tol || wy < qB[b4 + 1] - tol || wy > qB[b4 + 3] + tol) return;
        const i8 = idx * 8;
        const x0 = qC[i8], y0 = qC[i8 + 1];
        const x1 = qC[i8 + 2], y1 = qC[i8 + 3];
        const x2 = qC[i8 + 4], y2 = qC[i8 + 5];
        const x3 = qC[i8 + 6], y3 = qC[i8 + 7];
        let inside = false;
        if ((y0 > wy) !== (y3 > wy) && wx < ((x3 - x0) * (wy - y0)) / (y3 - y0 + 1e-12) + x0) inside = !inside;
        if ((y1 > wy) !== (y0 > wy) && wx < ((x0 - x1) * (wy - y1)) / (y0 - y1 + 1e-12) + x1) inside = !inside;
        if ((y2 > wy) !== (y1 > wy) && wx < ((x1 - x2) * (wy - y2)) / (y1 - y2 + 1e-12) + x2) inside = !inside;
        if ((y3 > wy) !== (y2 > wy) && wx < ((x2 - x3) * (wy - y3)) / (y2 - y3 + 1e-12) + x3) inside = !inside;
        if (
          inside ||
          distToSegmentSq(wx, wy, x0, y0, x1, y1) <= edgeTolSq ||
          distToSegmentSq(wx, wy, x1, y1, x2, y2) <= edgeTolSq ||
          distToSegmentSq(wx, wy, x2, y2, x3, y3) <= edgeTolSq ||
          distToSegmentSq(wx, wy, x3, y3, x0, y0) <= edgeTolSq
        ) {
          bestKind = 0;
          bestIdx = idx;
        }
      } else if (kindCode === 1) {
        if (lF[idx] & 1 ? !allowBase : !allowDraw) return;
        const i4 = idx * 4;
        if (wx < lB[i4] - tol || wx > lB[i4 + 2] + tol || wy < lB[i4 + 1] - tol || wy > lB[i4 + 3] + tol) return;
        if (distToSegmentSq(wx, wy, lC[i4], lC[i4 + 1], lC[i4 + 2], lC[i4 + 3]) <= tolSq) {
          bestKind = 1;
          bestIdx = idx;
        }
      } else if (kindCode === 2) {
        const item = circles[idx];
        if (item.layer === 'base' ? !allowBase : !allowDraw) return;
        const pts = getShapePointsCanvas('circle', item);
        const c = pts[2];
        const r = Math.abs(pts[1].x - pts[0].x) * 0.5;
        const dist = Math.hypot(wx - c.x, wy - c.y);
        if (Math.abs(dist - r) <= tol) {
          bestKind = 2;
          bestIdx = idx;
        }
      } else if (kindCode === 3) {
        const item = texts[idx];
        if (item.layer === 'base' ? !allowBase : !allowDraw) return;
        if (isSoloWtCircleText(item)) {
          const dc = getWtTextCircleWorld(item, milScale, dropCanvas, effFontMult);
          if (Math.hypot(wx - dc.cx, wy - dc.cy) <= dc.r + tol * 0.35) {
            bestKind = 3;
            bestIdx = idx;
          }
        } else {
          const b = getShapeBoundsCanvas('text', item);
          if (wx >= b.minX && wx <= b.maxX && wy >= b.minY && wy <= b.maxY) {
            bestKind = 3;
            bestIdx = idx;
          }
        }
      }
    };

    const sGrid = spatialIndex.shapeGrid;
    for (let cy = cy0; cy <= cy1; cy++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const bucket = sGrid.get(packCellKey(cx, cy));
        if (!bucket) continue;
        for (let b = 0; b < bucket.length; b++) {
          testCandidate(bucket[b]);
        }
      }
    }

    const large = spatialIndex.largeShapes;
    for (let i = 0; i < large.length; i++) {
      testCandidate(large[i]);
    }

    if (bestKind === -1) return null;
    if (bestKind === 3) return { kind: 'text', item: texts[bestIdx] };
    if (bestKind === 2) return { kind: 'circle', item: circles[bestIdx] };
    if (bestKind === 1) return { kind: 'line', item: lines[bestIdx] };
    return { kind: 'quad', item: quads[bestIdx] };
  }

  function getRefImageHandleAtScreen(sx, sy) {
    const r = state.refImage;
    const baseImg = getActiveRefImage();
    if (!baseImg || !r.visible || !r.editOnCanvas) return null;
    const st = screenToStage(sx, sy);
    const center = worldToStage(r.x, r.y);
    const aspect = baseImg.width / (baseImg.height || 1);
    const hPx = r.scale * state.cam.scale;
    const wPx = hPx * aspect;
    const rad = (r.rotation * Math.PI) / 180;
    const cos = Math.cos(-rad), sin = Math.sin(-rad);
    const dx = st.x - center.x, dy = st.y - center.y;
    const lx = dx * cos - dy * sin;
    const ly = dx * sin + dy * cos;

    // Rotation stem at (0, -hPx/2 - 22)
    if (Math.hypot(lx, ly - (-hPx / 2 - 22)) <= 10) return { type: 'ref-rotate' };
    // 4 corners
    const corners = [
      { x: -wPx / 2, y: -hPx / 2 },
      { x: wPx / 2, y: -hPx / 2 },
      { x: wPx / 2, y: hPx / 2 },
      { x: -wPx / 2, y: hPx / 2 }
    ];
    for (const c of corners) {
      if (Math.hypot(lx - c.x, ly - c.y) <= 10) return { type: 'ref-scale' };
    }
    if (Math.abs(lx) <= wPx / 2 && Math.abs(ly) <= hPx / 2) return { type: 'ref-move' };
    return null;
  }

  function refNormToWorld(u, v) {
    const r = state.refImage;
    const baseImg = getActiveRefImage();
    if (!baseImg) return { x: 0, y: 0 };
    const aspect = baseImg.width / (baseImg.height || 1);
    const worldH = r.scale;
    const worldW = worldH * aspect;
    const lx = (u - 0.5) * worldW;
    const ly = (v - 0.5) * worldH;
    const rad = (r.rotation * Math.PI) / 180;
    const cos = Math.cos(rad), sin = Math.sin(rad);
    return { x: r.x + lx * cos - ly * sin, y: r.y + lx * sin + ly * cos };
  }

  function worldToRefNorm(wx, wy) {
    const r = state.refImage;
    const baseImg = getActiveRefImage();
    if (!baseImg) return { u: 0.5, v: 0.5 };
    const aspect = baseImg.width / (baseImg.height || 1);
    const worldH = r.scale;
    const worldW = worldH * aspect;
    const dx = wx - r.x, dy = wy - r.y;
    const rad = (-r.rotation * Math.PI) / 180;
    const cos = Math.cos(rad), sin = Math.sin(rad);
    const lx = dx * cos - dy * sin;
    const ly = dx * sin + dy * cos;
    return { u: lx / (worldW || 1) + 0.5, v: ly / (worldH || 1) + 0.5 };
  }

  function getTraceCropHandleAtScreen(sx, sy) {
    const r = state.refImage;
    const baseImg = getActiveRefImage();
    const crop = state.traceCrop;
    if (!baseImg || !r.visible || !crop.editing) return null;

    const st = screenToStage(sx, sy);
    const corners = [
      { key: 'nw', u: crop.x0, v: crop.y0 },
      { key: 'ne', u: crop.x1, v: crop.y0 },
      { key: 'se', u: crop.x1, v: crop.y1 },
      { key: 'sw', u: crop.x0, v: crop.y1 }
    ];
    for (const c of corners) {
      const wPt = refNormToWorld(c.u, c.v);
      const sp = worldToStage(wPt.x, wPt.y);
      if (Math.hypot(st.x - sp.x, st.y - sp.y) <= 11) {
        return { type: 'trace-crop-corner', key: c.key };
      }
    }

    const w = screenToWorld(sx, sy);
    const { u, v } = worldToRefNorm(w.x, w.y);
    if (crop.active && u >= crop.x0 && u <= crop.x1 && v >= crop.y0 && v <= crop.y1) {
      return { type: 'trace-crop-move', startU: u, startV: v };
    }
    if (u >= -0.05 && u <= 1.05 && v >= -0.05 && v <= 1.05) {
      return { type: 'trace-crop-draw', startU: Math.max(0, Math.min(1, u)), startV: Math.max(0, Math.min(1, v)) };
    }
    return null;
  }

  function getHandleAtScreenPos(sx, sy) {
    if (state.selection.size === 0 || !hasUnlockedSelection()) return null;

    const st = screenToStage(sx, sy);
    const selected = getCachedSelectedEntries();
    if (selected.length === 1) {
      const { kind, item } = selected[0];
      if (!isLayerLocked(item.layer)) {
        if (kind === 'line') {
          const pts = getShapePointsCanvas('line', item);
          const p1 = worldToStage(pts[0].x, pts[0].y);
          const p2 = worldToStage(pts[1].x, pts[1].y);
          if (Math.hypot(st.x - p1.x, st.y - p1.y) <= 9) return { type: 'vertex', kind: 'line', item, key: 'p1' };
          if (Math.hypot(st.x - p2.x, st.y - p2.y) <= 9) return { type: 'vertex', kind: 'line', item, key: 'p2' };
        } else if (kind === 'quad') {
          const pts = getShapePointsCanvas('quad', item);
          const keys = ['tl', 'tr', 'br', 'bl'];
          for (let i = 0; i < 4; i++) {
            const p = worldToStage(pts[i].x, pts[i].y);
            if (Math.hypot(st.x - p.x, st.y - p.y) <= 8) return { type: 'vertex', kind: 'quad', item, key: keys[i] };
          }
        }
      }
    }

    const bounds = getCachedSelectionBounds();
    if (!bounds) return null;
    const tl = worldToStage(bounds.minX, bounds.minY);
    const br = worldToStage(bounds.maxX, bounds.maxY);
    const rotPos = { x: (tl.x + br.x) / 2, y: tl.y - 24 };

    if (Math.hypot(st.x - rotPos.x, st.y - rotPos.y) <= 9) {
      return { type: 'rotate', bounds };
    }

    const corners = [
      { id: 'nw', x: tl.x, y: tl.y },
      { id: 'ne', x: br.x, y: tl.y },
      { id: 'se', x: br.x, y: br.y },
      { id: 'sw', x: tl.x, y: br.y }
    ];
    for (const c of corners) {
      if (Math.hypot(st.x - c.x, st.y - c.y) <= 8) {
        return { type: 'scale', corner: c.id, bounds };
      }
    }
    return null;
  }

  function translateEntries(entries, dxCanvas, dyCanvas) {
    const milScale = getActiveMilUnitScale();
    for (const { kind, item } of entries) {
      if (isLayerLocked(item.layer)) continue;
      const th = !!item.thousandth;
      let dcx = dxCanvas;
      let dcy = dyCanvas;
      if (Number.isFinite(item.radialAngle) && Math.abs(item.radialAngle) > 1e-6) {
        const inv = rotatePointCCW(dcx, dcy, 0, 0, (-item.radialAngle * Math.PI) / 180);
        dcx = inv.x;
        dcy = inv.y;
      }
      const dx = fromCanvasUnit(dcx, th, milScale);
      const dy = fromCanvasUnit(dcy, th, milScale);
      if (kind === 'line') {
        item.x1 += dx; item.y1 += dy;
        item.x2 += dx; item.y2 += dy;
      } else if (kind === 'quad') {
        for (const k of ['tl', 'tr', 'br', 'bl']) {
          item[k].x += dx; item[k].y += dy;
        }
      } else if (kind === 'circle' || kind === 'text') {
        item.x += dx; item.y += dy;
      }
    }
  }

  function translateSelected(dxCanvas, dyCanvas) {
    translateEntries(getSelectedEntries(), dxCanvas, dyCanvas);
  }

  function transformShapes(entries, cx, cy, sx, sy, angleRad) {
    const milScale = getActiveMilUnitScale();
    const cos = Math.cos(angleRad);
    const sin = Math.sin(angleRad);

    function xf(px, py, th, item) {
      let wx = toCanvasUnit(px, th, milScale);
      let wy = toCanvasUnit(py, th, milScale);
      const hasAngle = Number.isFinite(item.radialAngle) && Math.abs(item.radialAngle) > 1e-6;
      let rcx = 0, rcy = 0, phi = 0;
      if (hasAngle) {
        const rc = Array.isArray(item.radialCenter) && item.radialCenter.length >= 2 ? item.radialCenter : [0, 0];
        rcx = toCanvasUnit(rc[0], th, milScale);
        rcy = toCanvasUnit(rc[1], th, milScale);
        phi = (item.radialAngle * Math.PI) / 180;
        const rotP = rotatePointCCW(wx, wy, rcx, rcy, phi);
        wx = rotP.x;
        wy = rotP.y;
      }
      const dx = wx - cx;
      const dy = wy - cy;
      const rx = dx * sx;
      const ry = dy * sy;
      let nx = cx + (rx * cos - ry * sin);
      let ny = cy + (rx * sin + ry * cos);
      if (hasAngle) {
        const inv = rotatePointCCW(nx, ny, rcx, rcy, -phi);
        nx = inv.x;
        ny = inv.y;
      }
      return {
        x: fromCanvasUnit(nx, th, milScale),
        y: fromCanvasUnit(ny, th, milScale)
      };
    }

    for (const { kind, item } of entries) {
      const th = !!item.thousandth;
      if (kind === 'line') {
        const a = xf(item.x1, item.y1, th, item);
        const b = xf(item.x2, item.y2, th, item);
        item.x1 = a.x; item.y1 = a.y;
        item.x2 = b.x; item.y2 = b.y;
      } else if (kind === 'quad') {
        for (const k of ['tl', 'tr', 'br', 'bl']) {
          const p = xf(item[k].x, item[k].y, th, item);
          item[k].x = p.x; item[k].y = p.y;
        }
        if (sx * sy < 0) {
          const tmp = item.tr;
          item.tr = item.bl;
          item.bl = tmp;
        }
      } else if (kind === 'circle') {
        const p = xf(item.x, item.y, th, item);
        item.x = p.x; item.y = p.y;
        item.diameter *= (Math.abs(sx) + Math.abs(sy)) / 2;
        const s0 = Number.isFinite(item.startAngle) ? item.startAngle : 0;
        const e0 = Number.isFinite(item.endAngle) ? item.endAngle : 360;
        const isFull = Math.abs((e0 - s0) % 360) < 0.01 && Math.abs(e0 - s0) >= 359.9;
        if (!isFull) {
          let ns = s0;
          let ne = e0;
          if (sx < 0) {
            const tmpS = -ne;
            ne = -ns;
            ns = tmpS;
          }
          if (sy < 0) {
            const tmpS = 180 - ne;
            ne = 180 - ns;
            ns = tmpS;
          }
          if (Math.abs(angleRad) > 1e-9) {
            const deg = (angleRad * 180) / Math.PI;
            ns += deg;
            ne += deg;
          }
          item.startAngle = ns;
          item.endAngle = ne;
        }
      } else if (kind === 'text') {
        const p = xf(item.x, item.y, th, item);
        item.x = p.x; item.y = p.y;
        item.size *= (Math.abs(sx) + Math.abs(sy)) / 2;
      }
    }
  }

  function cloneEntry(kind, item, targetLayer = null) {
    const layer = targetLayer || item.layer || 'draw';
    const base = cloneItemArrayProps(item);
    if (kind === 'line') {
      return { kind, item: { ...base, id: BlkParser.nextId('line'), layer } };
    }
    if (kind === 'quad') {
      return {
        kind,
        item: {
          ...base,
          id: BlkParser.nextId('quad'),
          layer,
          tl: { ...item.tl },
          tr: { ...item.tr },
          br: { ...item.br },
          bl: { ...item.bl }
        }
      };
    }
    if (kind === 'circle') {
      return { kind, item: { ...base, id: BlkParser.nextId('circle'), layer } };
    }
    if (kind === 'text') {
      return { kind, item: { ...base, id: BlkParser.nextId('text'), layer } };
    }
    return null;
  }

  function insertClonedEntry(cloned) {
    if (!cloned) return;
    const { kind, item } = cloned;
    if (kind === 'line') state.doc.lines.push(item);
    else if (kind === 'quad') state.doc.quads.push(item);
    else if (kind === 'circle') state.doc.circles.push(item);
    else if (kind === 'text') state.doc.texts.push(item);
  }

  function deleteSelected() {
    if (state.selection.size === 0) return;
    const delSet = new Set();
    for (const { item } of getSelectedEntries()) {
      if (!isLayerLocked(item.layer)) delSet.add(item.id);
    }
    if (delSet.size === 0) {
      showToast('Selected elements are on a locked layer', 'warn');
      return;
    }
    state.doc.lines = state.doc.lines.filter((s) => !delSet.has(s.id));
    state.doc.quads = state.doc.quads.filter((s) => !delSet.has(s.id));
    state.doc.circles = state.doc.circles.filter((s) => !delSet.has(s.id));
    state.doc.texts = state.doc.texts.filter((s) => !delSet.has(s.id));
    for (const id of delSet) state.selection.delete(id);
    pushHistory();
    updateSelectionUI();
    requestRender();
  }

  function duplicateSelected(offset = 0.015) {
    const selected = getSelectedEntries();
    if (selected.length === 0) return;
    const newEntries = [];
    for (const { kind, item } of selected) {
      const cloned = cloneEntry(kind, item, 'draw');
      insertClonedEntry(cloned);
      newEntries.push(cloned);
    }
    translateEntries(newEntries, offset, offset);
    state.selection = new Set(newEntries.map((e) => e.item.id));
    pushHistory();
    updateSelectionUI();
    requestRender();
    showToast(`Duplicated ${newEntries.size || newEntries.length} item(s)`);
  }

  function mirrorCloneSelected(axis) {
    const selected = getSelectedEntries();
    if (selected.length === 0) return;
    const newEntries = [];
    for (const { kind, item } of selected) {
      const cloned = cloneEntry(kind, item, item.layer);
      insertClonedEntry(cloned);
      newEntries.push(cloned);
    }
    transformShapes(newEntries, 0, 0, axis === 'x' ? -1 : 1, axis === 'y' ? -1 : 1, 0);
    state.selection = new Set(newEntries.map((e) => e.item.id));
    pushHistory();
    updateSelectionUI();
    requestRender();
    showToast(`Mirror-copied ${newEntries.length} item(s) across ${axis.toUpperCase()}=0`);
  }

  function radialCloneSelected() {
    const selected = getSelectedEntries();
    if (selected.length === 0) return;
    const totalCopies = Math.max(2, Math.min(60, parseInt($('numRadialCount').value, 10) || 6));
    const pivotMode = $('selRadialPivot').value;
    const bounds = getSelectionBoundsCanvas();
    const cx = pivotMode === 'center' && bounds ? bounds.cx : 0;
    const cy = pivotMode === 'center' && bounds ? bounds.cy : 0;

    const newIds = new Set(state.selection);
    for (let k = 1; k < totalCopies; k++) {
      const angle = (k * 2 * Math.PI) / totalCopies;
      const batch = [];
      for (const { kind, item } of selected) {
        const cloned = cloneEntry(kind, item, item.layer);
        insertClonedEntry(cloned);
        batch.push(cloned);
        newIds.add(cloned.item.id);
      }
      transformShapes(batch, cx, cy, 1, 1, angle);
    }
    state.selection = newIds;
    pushHistory();
    updateSelectionUI();
    requestRender();
    showToast(`Created ${totalCopies}x radial array`);
  }

  function flipSelected(axis) {
    const entries = getSelectedEntries().filter(({ item }) => !isLayerLocked(item.layer));
    const bounds = getSelectionBoundsCanvas();
    if (!entries.length || !bounds) return;
    transformShapes(entries, bounds.cx, bounds.cy, axis === 'h' ? -1 : 1, axis === 'v' ? -1 : 1, 0);
    pushHistory();
    updateSelectionUI();
    requestRender();
  }

  function centerEntriesAtOrigin(entries) {
    const bounds = getEntriesBoundsCanvas(entries);
    if (!bounds) return;
    translateEntries(entries, -bounds.cx, -bounds.cy);
    pushHistory();
    updateSelectionUI();
    requestRender();
  }

  function transferSelectedAcrossAxis(axis) {
    const entries = getSelectedEntries().filter(({ item }) => !isLayerLocked(item.layer));
    const bounds = getEntriesBoundsCanvas(entries);
    if (!entries.length || !bounds) return;
    const dx = axis === 'x' ? -2 * bounds.cx : 0;
    const dy = axis === 'y' ? -2 * bounds.cy : 0;
    translateEntries(entries, dx, dy);
    pushHistory();
    updateSelectionUI();
    requestRender();
    showToast(`Transferred ${entries.length} item(s) across ${axis.toUpperCase()}=0`);
  }

  function reorderSelectedTexts(direction) {
    const sel = state.selection;
    if (sel.size === 0 || state.doc.texts.length < 2) return;
    const arr = state.doc.texts;
    const isMovableSel = (t) => sel.has(t.id) && !isLayerLocked(t.layer);
    const anyMovable = arr.some(isMovableSel);
    if (!anyMovable) {
      showToast('No unlocked texts selected', 'warn');
      return;
    }

    if (direction === 'front') {
      const rest = arr.filter((t) => !isMovableSel(t));
      const picked = arr.filter(isMovableSel);
      state.doc.texts = rest.concat(picked);
    } else if (direction === 'back') {
      const picked = arr.filter(isMovableSel);
      const rest = arr.filter((t) => !isMovableSel(t));
      state.doc.texts = picked.concat(rest);
    } else if (direction === 'forward') {
      for (let i = arr.length - 2; i >= 0; i--) {
        if (isMovableSel(arr[i]) && !isMovableSel(arr[i + 1])) {
          const tmp = arr[i];
          arr[i] = arr[i + 1];
          arr[i + 1] = tmp;
        }
      }
    } else if (direction === 'backward') {
      for (let i = 1; i < arr.length; i++) {
        if (isMovableSel(arr[i]) && !isMovableSel(arr[i - 1])) {
          const tmp = arr[i];
          arr[i] = arr[i - 1];
          arr[i - 1] = tmp;
        }
      }
    }
    pushHistory();
    requestRender();
  }

  function generateSplitAxis(axis) {
    if (isLayerLocked('base')) {
      showToast('Base layer is locked', 'warn');
      return;
    }
    const visBase = isLayerVisible('base');
    const visDraw = isLayerVisible('draw');
    const band = 0.008;
    const margin = 0.015;
    let gapMin = Infinity;
    let gapMax = -Infinity;

    const considerPoint = (x, y) => {
      const perp = axis === 'h' ? y : x;
      const along = axis === 'h' ? x : y;
      if (Math.abs(perp) <= band) {
        if (along < gapMin) gapMin = along;
        if (along > gapMax) gapMax = along;
      }
    };
    const considerSeg = (x1, y1, x2, y2) => {
      considerPoint(x1, y1);
      considerPoint(x2, y2);
      if (axis === 'h') {
        if ((y1 <= 0 && y2 >= 0) || (y2 <= 0 && y1 >= 0)) {
          const t = Math.abs(y2 - y1) < 1e-9 ? 0.5 : (0 - y1) / (y2 - y1);
          const ix = x1 + (x2 - x1) * t;
          if (ix < gapMin) gapMin = ix;
          if (ix > gapMax) gapMax = ix;
        }
      } else {
        if ((x1 <= 0 && x2 >= 0) || (x2 <= 0 && x1 >= 0)) {
          const t = Math.abs(x2 - x1) < 1e-9 ? 0.5 : (0 - x1) / (x2 - x1);
          const iy = y1 + (y2 - y1) * t;
          if (iy < gapMin) gapMin = iy;
          if (iy > gapMax) gapMax = iy;
        }
      }
    };

    for (const l of state.doc.lines) {
      if (l.layer === 'base' ? !visBase : !visDraw) continue;
      const pts = getShapePointsCanvas('line', l);
      considerSeg(pts[0].x, pts[0].y, pts[1].x, pts[1].y);
    }
    for (const q of state.doc.quads) {
      if (q.layer === 'base' ? !visBase : !visDraw) continue;
      const pts = getShapePointsCanvas('quad', q);
      for (let i = 0; i < 4; i++) {
        const a = pts[i], b = pts[(i + 1) % 4];
        considerSeg(a.x, a.y, b.x, b.y);
      }
    }
    for (const c of state.doc.circles) {
      if (c.layer === 'base' ? !visBase : !visDraw) continue;
      const b = getShapeBoundsCanvas('circle', c);
      if ((axis === 'h' && b.minY <= band && b.maxY >= -band) || (axis === 'v' && b.minX <= band && b.maxX >= -band)) {
        const lo = axis === 'h' ? b.minX : b.minY;
        const hi = axis === 'h' ? b.maxX : b.maxY;
        if (lo < gapMin) gapMin = lo;
        if (hi > gapMax) gapMax = hi;
      }
    }

    const extent = axis === 'h' ? 0.8889 : 0.5;
    const th = state.options.defaultThousandth;
    const addSeg = (a, b) => {
      if (b - a < 1e-4) return;
      state.doc.lines.push({
        id: BlkParser.nextId('line'),
        layer: 'base',
        x1: fromCanvasUnit(axis === 'h' ? a : 0, th),
        y1: fromCanvasUnit(axis === 'h' ? 0 : a, th),
        x2: fromCanvasUnit(axis === 'h' ? b : 0, th),
        y2: fromCanvasUnit(axis === 'h' ? 0 : b, th),
        move: false,
        thousandth: th
      });
    };

    if (!Number.isFinite(gapMin) || !Number.isFinite(gapMax)) {
      addSeg(-extent, extent);
    } else {
      const leftEnd = Math.min(0, gapMin - margin);
      const rightStart = Math.max(0, gapMax + margin);
      addSeg(-extent, leftEnd);
      addSeg(rightStart, extent);
    }
    pushHistory();
    requestRender();
    showToast(`Generated split ${axis === 'h' ? 'horizontal' : 'vertical'} crosshair axis on Base layer`);
  }

  /**
   * Convert a "Detail Kept" percentage (5..99) into geometric tolerances.
   * 99% = nearly lossless collinear merge; 50% = strong simplification; 10% = aggressive decimation.
   */
  function detailPctToTolerances(detailPct, allowWeld = true) {
    const removal = Math.max(0.01, Math.min(0.95, (100 - detailPct) / 100));
    // Exponential curve from 0.00008 (at 99% detail) to 0.018 (at 5% detail)
    const rdpTol = 0.00008 + Math.pow(removal, 2.15) * 0.018;
    const weldTol = allowWeld ? Math.max(0.00015, rdpTol * 0.65) : 0.00005;
    const minSegLen = Math.pow(removal, 2.3) * 0.008;
    return { rdpTol, weldTol, minSegLen };
  }

  /**
   * High-performance Bidirectional Polyline Graph Chainer + Endpoint Welder + RDP Simplifier.
   */
  function optimizeLinesCollection(targetLines, detailPct = 75, allowWeld = true) {
    if (targetLines.length < 2) return targetLines.map((l) => ({ ...l }));
    const { rdpTol, weldTol, minSegLen } = detailPctToTolerances(detailPct, allowWeld);

    // Group lines by layer|move|thousandth|highlight (keep moveRadial/radialAngle/center lines separate)
    const groups = new Map();
    const passthroughRadial = [];
    for (const l of targetLines) {
      if (l.moveRadial || l.center || l.centerPos || (Number.isFinite(l.radialAngle) && Math.abs(l.radialAngle) > 1e-6)) {
        passthroughRadial.push(cloneItemArrayProps(l));
        continue;
      }
      const key = `${l.layer}|${l.move ? 1 : 0}|${l.thousandth ? 1 : 0}|${l.highlight ? 1 : 0}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(l);
    }

    const result = passthroughRadial;

    for (const [, list] of groups) {
      const th = !!list[0].thousandth;
      const scaleToUnit = th ? MIL_TO_UNIT : 1;
      const tol = rdpTol / scaleToUnit;
      const joinEps = weldTol / scaleToUnit;
      const minLen = minSegLen / scaleToUnit;

      // 1. Filter out zero-length and duplicate segments
      const segs = [];
      const seenKeys = new Set();
      for (const l of list) {
        const len = Math.hypot(l.x2 - l.x1, l.y2 - l.y1);
        if (len < 1e-6) continue;
        // Canonical orientation hash to drop exact duplicate overlapping segments
        const q = (v) => Math.round(v * 20000);
        const k1 = `${q(l.x1)},${q(l.y1)}`, k2 = `${q(l.x2)},${q(l.y2)}`;
        const dupKey = k1 < k2 ? `${k1}:${k2}` : `${k2}:${k1}`;
        if (seenKeys.has(dupKey)) continue;
        seenKeys.add(dupKey);
        segs.push({ x1: l.x1, y1: l.y1, x2: l.x2, y2: l.y2, len });
      }

      // 2. Spatial grid bucket index for fast bidirectional endpoint chaining
      const cellSize = Math.max(1e-4, joinEps * 2.5);
      const cellKey = (x, y) => `${Math.floor(x / cellSize)},${Math.floor(y / cellSize)}`;
      const grid = new Map();
      const addEndpointToGrid = (segIdx, endId, x, y) => {
        const ck = cellKey(x, y);
        if (!grid.has(ck)) grid.set(ck, []);
        grid.get(ck).push({ segIdx, endId });
      };

      for (let i = 0; i < segs.length; i++) {
        addEndpointToGrid(i, 1, segs[i].x1, segs[i].y1);
        addEndpointToGrid(i, 2, segs[i].x2, segs[i].y2);
      }

      const used = new Uint8Array(segs.length);

      const findBestNeighbor = (px, py, prevDx, prevDy) => {
        const cx = Math.floor(px / cellSize);
        const cy = Math.floor(py / cellSize);
        let bestIdx = -1;
        let bestEnd = 0;
        let bestScore = Infinity;

        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const bucket = grid.get(`${cx + dx},${cy + dy}`);
            if (!bucket) continue;
            for (let b = 0; b < bucket.length; b++) {
              const { segIdx, endId } = bucket[b];
              if (used[segIdx]) continue;
              const s = segs[segIdx];
              const ex = endId === 1 ? s.x1 : s.x2;
              const ey = endId === 1 ? s.y1 : s.y2;
              const dist = Math.hypot(ex - px, ey - py);
              if (dist > joinEps) continue;

              // Prefer collinear continuation
              const ox = (endId === 1 ? s.x2 : s.x1) - ex;
              const oy = (endId === 1 ? s.y2 : s.y1) - ey;
              const olen = Math.hypot(ox, oy) || 1;
              const dot = (prevDx * ox + prevDy * oy) / olen; // -1..1
              const anglePenalty = (1 - dot) * joinEps * 0.4;
              const score = dist + anglePenalty;
              if (score < bestScore) {
                bestScore = score;
                bestIdx = segIdx;
                bestEnd = endId;
              }
            }
          }
        }
        return bestIdx !== -1 ? { segIdx: bestIdx, endId: bestEnd } : null;
      };

      for (let i = 0; i < segs.length; i++) {
        if (used[i]) continue;
        used[i] = 1;
        const first = segs[i];

        const forward = [{ x: first.x2, y: first.y2 }];
        const backward = [{ x: first.x1, y: first.y1 }];

        // Extend forward from tail
        let curX = first.x2, curY = first.y2;
        let dirX = (first.x2 - first.x1) / (first.len || 1);
        let dirY = (first.y2 - first.y1) / (first.len || 1);
        while (true) {
          const hit = findBestNeighbor(curX, curY, dirX, dirY);
          if (!hit) break;
          used[hit.segIdx] = 1;
          const s = segs[hit.segIdx];
          const nx = hit.endId === 1 ? s.x2 : s.x1;
          const ny = hit.endId === 1 ? s.y2 : s.y1;
          dirX = (nx - curX) / (s.len || 1);
          dirY = (ny - curY) / (s.len || 1);
          curX = nx; curY = ny;
          forward.push({ x: curX, y: curY });
        }

        // Extend backward from head
        curX = first.x1; curY = first.y1;
        dirX = (first.x1 - first.x2) / (first.len || 1);
        dirY = (first.y1 - first.y2) / (first.len || 1);
        while (true) {
          const hit = findBestNeighbor(curX, curY, dirX, dirY);
          if (!hit) break;
          used[hit.segIdx] = 1;
          const s = segs[hit.segIdx];
          const nx = hit.endId === 1 ? s.x2 : s.x1;
          const ny = hit.endId === 1 ? s.y2 : s.y1;
          dirX = (nx - curX) / (s.len || 1);
          dirY = (ny - curY) / (s.len || 1);
          curX = nx; curY = ny;
          backward.push({ x: curX, y: curY });
        }

        backward.reverse();
        const chain = backward.concat(forward);

        // Compute total chain length
        let totalChainLen = 0;
        for (let k = 0; k < chain.length - 1; k++) {
          totalChainLen += Math.hypot(chain[k + 1].x - chain[k].x, chain[k + 1].y - chain[k].y);
        }
        // Prune isolated sub-threshold dust specks when detailPct < 88%
        if (chain.length === 2 && totalChainLen < minLen * 0.65) continue;

        const simp = chain.length > 2 ? rdpSimplify(chain, tol) : chain;
        for (let k = 0; k < simp.length - 1; k++) {
          if (Math.hypot(simp[k + 1].x - simp[k].x, simp[k + 1].y - simp[k].y) < 1e-6) continue;
          result.push({
            id: BlkParser.nextId('line'),
            layer: list[0].layer,
            x1: simp[k].x,
            y1: simp[k].y,
            x2: simp[k + 1].x,
            y2: simp[k + 1].y,
            move: list[0].move,
            thousandth: list[0].thousandth,
            ...(list[0].highlight ? { highlight: true } : {})
          });
        }
      }
    }
    return result;
  }

  /**
   * Optimize Quads by pruning micro-degenerate quads and merging adjacent collinear quad strips.
   */
  function optimizeQuadsCollection(targetQuads, detailPct = 75) {
    if (targetQuads.length < 2) {
      return targetQuads.map((q) => {
        const cloned = cloneItemArrayProps(q);
        cloned.tl = { ...q.tl };
        cloned.tr = { ...q.tr };
        cloned.br = { ...q.br };
        cloned.bl = { ...q.bl };
        return cloned;
      });
    }
    const { rdpTol, minSegLen } = detailPctToTolerances(detailPct, true);
    const minArea = Math.pow(minSegLen * 0.35, 2);

    const hasSpecialQuadMotion = (q) => !!(
      q.moveRadial ||
      q.center ||
      q.centerPos ||
      (Number.isFinite(q.radialAngle) && Math.abs(q.radialAngle) > 1e-6)
    );
    const isConvexCwMerged = (tl, tr, br, bl) => {
      const ps = [tl, tr, br, bl];
      for (let k = 0; k < 4; k++) {
        const prev = ps[(k + 3) % 4];
        const cur = ps[k];
        const next = ps[(k + 1) % 4];
        if ((cur.x - prev.x) * (next.y - cur.y) - (cur.y - prev.y) * (next.x - cur.x) <= 1e-11) return false;
      }
      return true;
    };

    const out = [];
    for (let i = 0; i < targetQuads.length; i++) {
      const q = targetQuads[i];
      const th = !!q.thousandth;
      const scale = th ? MIL_TO_UNIT : 1;
      // Shoelace area check
      const x0 = q.tl.x * scale, y0 = q.tl.y * scale;
      const x1 = q.tr.x * scale, y1 = q.tr.y * scale;
      const x2 = q.br.x * scale, y2 = q.br.y * scale;
      const x3 = q.bl.x * scale, y3 = q.bl.y * scale;
      const area = 0.5 * Math.abs(x0 * y1 - x1 * y0 + x1 * y2 - x2 * y1 + x2 * y3 - x3 * y2 + x3 * y0 - x0 * y3);
      const perim = Math.hypot(x1 - x0, y1 - y0) + Math.hypot(x2 - x1, y2 - y1) + Math.hypot(x3 - x2, y3 - y2) + Math.hypot(x0 - x3, y0 - y3);
      if (area < minArea * 0.25 && perim < minSegLen * 1.2) continue;

      // Try merging with previous quad if they share an edge, are collinear, and produce a convex CW quad
      if (out.length > 0) {
        const prev = out[out.length - 1];
        if (
          !hasSpecialQuadMotion(prev) &&
          !hasSpecialQuadMotion(q) &&
          prev.layer === q.layer &&
          !!prev.move === !!q.move &&
          !!prev.thousandth === !!q.thousandth &&
          !!prev.highlight === !!q.highlight
        ) {
          const joinTol = (rdpTol * 0.7) / scale;
          if (Math.hypot(prev.tr.x - q.tl.x, prev.tr.y - q.tl.y) <= joinTol &&
              Math.hypot(prev.br.x - q.bl.x, prev.br.y - q.bl.y) <= joinTol) {
            const topDist = distToSegment(prev.tr.x, prev.tr.y, prev.tl.x, prev.tl.y, q.tr.x, q.tr.y);
            const botDist = distToSegment(prev.br.x, prev.br.y, prev.bl.x, prev.bl.y, q.br.x, q.br.y);
            if (topDist <= (rdpTol / scale) && botDist <= (rdpTol / scale) && isConvexCwMerged(prev.tl, q.tr, q.br, prev.bl)) {
              prev.tr = { ...q.tr };
              prev.br = { ...q.br };
              continue;
            }
          }
        }
      }

      const cloned = cloneItemArrayProps(q);
      cloned.id = BlkParser.nextId('quad');
      cloned.tl = { ...q.tl };
      cloned.tr = { ...q.tr };
      cloned.br = { ...q.br };
      cloned.bl = { ...q.bl };
      out.push(cloned);
    }
    return out;
  }

  /**
   * Expand current selection to all connected line segments (flood-fill across shared endpoints).
   */
  function selectConnectedChainFromSelection() {
    const startLines = state.doc.lines.filter((l) => state.selection.has(l.id));
    if (startLines.length === 0) {
      showToast('Select at least one line segment first', 'warn');
      return;
    }

    const eps = 0.0015;
    const queue = [...startLines];
    const visited = new Set(startLines.map((l) => l.id));

    while (queue.length > 0) {
      const curr = queue.pop();
      const thC = !!curr.thousandth;
      const cx1 = toCanvasUnit(curr.x1, thC), cy1 = toCanvasUnit(curr.y1, thC);
      const cx2 = toCanvasUnit(curr.x2, thC), cy2 = toCanvasUnit(curr.y2, thC);

      for (const cand of state.doc.lines) {
        if (visited.has(cand.id) || !isLayerVisible(cand.layer) || isLayerLocked(cand.layer)) continue;
        const th = !!cand.thousandth;
        const x1 = toCanvasUnit(cand.x1, th), y1 = toCanvasUnit(cand.y1, th);
        const x2 = toCanvasUnit(cand.x2, th), y2 = toCanvasUnit(cand.y2, th);
        if (
          Math.hypot(x1 - cx1, y1 - cy1) <= eps ||
          Math.hypot(x2 - cx1, y2 - cy1) <= eps ||
          Math.hypot(x1 - cx2, y1 - cy2) <= eps ||
          Math.hypot(x2 - cx2, y2 - cy2) <= eps
        ) {
          visited.add(cand.id);
          state.selection.add(cand.id);
          queue.push(cand);
        }
      }
    }

    updateSelectionUI();
    requestRender();
    showToast(`Selected ${visited.size} connected line segments`);
  }

  function extractConnectedLineChains(linesList) {
    const groups = new Map();
    for (const l of linesList) {
      const rc = Array.isArray(l.radialCenter) ? l.radialCenter.join(',') : '';
      const cp = Array.isArray(l.centerPos) ? l.centerPos.join(',') : '';
      const ra = Number.isFinite(l.radialAngle) ? l.radialAngle : '';
      const rs = Number.isFinite(l.radialMoveSpeed) ? l.radialMoveSpeed : '';
      const gKey = `${l.layer}|${l.move ? 1 : 0}|${l.moveRadial ? 1 : 0}|${l.thousandth ? 1 : 0}|${l.highlight ? 1 : 0}|${ra}|${rc}|${rs}|${l.center ? 1 : 0}|${cp}`;
      if (!groups.has(gKey)) groups.set(gKey, []);
      groups.get(gKey).push(l);
    }

    const results = [];
    for (const groupLines of groups.values()) {
      const eps = 1e-4;
      const ptMap = new Map();
      const verts = [];
      function vIdx(x, y) {
        const key = `${Math.round(x / eps)}_${Math.round(y / eps)}`;
        let idx = ptMap.get(key);
        if (idx === undefined) {
          idx = verts.length;
          verts.push({ x, y, edges: [] });
          ptMap.set(key, idx);
        }
        return idx;
      }

      const edges = groupLines.map((l, ei) => {
        const u = vIdx(l.x1, l.y1);
        const v = vIdx(l.x2, l.y2);
        verts[u].edges.push(ei);
        verts[v].edges.push(ei);
        return { l, u, v, used: false };
      });

      function walkFrom(startV, startEdge) {
        const pts = [{ x: verts[startV].x, y: verts[startV].y }];
        const lineIds = [];
        let curV = startV;
        let curE = startEdge;
        while (curE >= 0 && !edges[curE].used) {
          edges[curE].used = true;
          lineIds.push(edges[curE].l.id);
          const nextV = edges[curE].u === curV ? edges[curE].v : edges[curE].u;
          pts.push({ x: verts[nextV].x, y: verts[nextV].y });
          curV = nextV;
          if (verts[curV].edges.length !== 2) break;
          const nxt = verts[curV].edges.find((ei) => !edges[ei].used);
          if (nxt === undefined) break;
          curE = nxt;
        }
        return { pts, lineIds };
      }

      // First walk from non-degree-2 vertices (endpoints & junctions)
      for (let vi = 0; vi < verts.length; vi++) {
        if (verts[vi].edges.length === 2) continue;
        for (const ei of verts[vi].edges) {
          if (edges[ei].used) continue;
          const walked = walkFrom(vi, ei);
          if (walked.pts.length >= 2) {
            results.push({ pts: walked.pts, lineIds: walked.lineIds, closed: false, template: edges[ei].l });
          }
        }
      }
      // Then closed degree-2 cycles
      for (let ei = 0; ei < edges.length; ei++) {
        if (edges[ei].used) continue;
        const walked = walkFrom(edges[ei].u, ei);
        const pts = walked.pts;
        const closed = pts.length >= 4 && Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y) <= eps * 2;
        if (closed) pts.pop();
        if (pts.length >= 2) results.push({ pts, lineIds: walked.lineIds, closed, template: edges[ei].l });
      }
    }
    return results;
  }

  function convertSelectedLinesToQuads() {
    const selLines = state.doc.lines.filter((l) => state.selection.has(l.id) && !isLayerLocked(l.layer));
    if (selLines.length === 0) {
      showToast('Select one or more lines first', 'warn');
      return;
    }
    const halfW = (state.options.brushWidth || 0.004) / 2;
    const removeIds = new Set(selLines.map((l) => l.id));
    const newIds = new Set();

    const chains = extractConnectedLineChains(selLines);
    for (const ch of chains) {
      const tpl = ch.template;
      const th = !!tpl.thousandth;
      const w = fromCanvasUnit(halfW, th);
      const ribbonQuads = buildMiterRibbonQuads(ch.pts, w, { closed: ch.closed });
      for (const rq of ribbonQuads) {
        const q = {
          ...cloneItemArrayProps(tpl),
          id: BlkParser.nextId('quad'),
          layer: tpl.layer,
          tl: rq.tl,
          tr: rq.tr,
          br: rq.br,
          bl: rq.bl,
          move: tpl.move,
          thousandth: tpl.thousandth
        };
        delete q.x1; delete q.y1; delete q.x2; delete q.y2;
        state.doc.quads.push(q);
        newIds.add(q.id);
      }
    }

    state.doc.lines = state.doc.lines.filter((l) => !removeIds.has(l.id));
    for (const id of removeIds) state.selection.delete(id);
    for (const id of newIds) state.selection.add(id);
    pushHistory();
    updateSelectionUI();
    requestRender();
    showToast(`Converted ${selLines.length} line(s) into ${newIds.size} miter-joined quads`);
  }

  function convertSelectedQuadsToLines() {
    const selQuads = state.doc.quads.filter((q) => state.selection.has(q.id) && !isLayerLocked(q.layer));
    if (selQuads.length === 0) {
      showToast('Select one or more quads first', 'warn');
      return;
    }
    const removeIds = new Set(selQuads.map((q) => q.id));
    const newIds = new Set();

    for (const q of selQuads) {
      const corners = [q.tl, q.tr, q.br, q.bl];
      for (let i = 0; i < 4; i++) {
        const a = corners[i], b = corners[(i + 1) % 4];
        if (Math.hypot(b.x - a.x, b.y - a.y) < 1e-6) continue;
        const baseProps = cloneItemArrayProps(q);
        delete baseProps.tl; delete baseProps.tr; delete baseProps.br; delete baseProps.bl;
        const ln = {
          ...baseProps,
          id: BlkParser.nextId('line'),
          layer: q.layer,
          x1: a.x, y1: a.y, x2: b.x, y2: b.y,
          move: q.move,
          thousandth: q.thousandth
        };
        state.doc.lines.push(ln);
        newIds.add(ln.id);
      }
    }

    state.doc.quads = state.doc.quads.filter((q) => !removeIds.has(q.id));
    for (const id of removeIds) state.selection.delete(id);
    for (const id of newIds) state.selection.add(id);
    pushHistory();
    updateSelectionUI();
    requestRender();
    showToast(`Converted ${selQuads.length} quad(s) to wireframe lines`);
  }

  function smoothSelectedLines() {
    const selLines = state.doc.lines.filter((l) => state.selection.has(l.id) && !isLayerLocked(l.layer));
    if (selLines.length < 2) {
      showToast('Select 2 or more connected lines to smooth curves', 'warn');
      return;
    }

    const chains = extractConnectedLineChains(selLines);
    const removeIds = new Set();
    const newIds = new Set();
    let smoothedCount = 0;

    // Identify chains we can genuinely smooth (len >= 4 pts)
    for (const ch of chains) {
      if (ch.pts.length < 4) continue;
      smoothedCount++;
      for (const lid of ch.lineIds) removeIds.add(lid);
      const tpl = ch.template;
      const th = !!tpl.thousandth;
      const milScale = getActiveMilUnitScale();

      // Work in canvas-uniform units for accurate chord angle corner detection
      const cPts = ch.pts.map((p) => ({ x: toCanvasUnit(p.x, th, milScale), y: toCanvasUnit(p.y, th, milScale) }));
      const { pts: sm, corners } = smoothPolylineTaubin(cPts, 3, { closed: ch.closed, cornerCos: 0.52 });
      const refined = piecewiseRdpSimplify(sm, corners, 0.00018, ch.closed);

      for (let i = 0; i < refined.length - 1; i++) {
        const a = refined[i], b = refined[i + 1];
        if (Math.hypot(b.x - a.x, b.y - a.y) < 1e-6) continue;
        const ln = {
          ...cloneItemArrayProps(tpl),
          id: BlkParser.nextId('line'),
          layer: tpl.layer,
          x1: fromCanvasUnit(a.x, th, milScale),
          y1: fromCanvasUnit(a.y, th, milScale),
          x2: fromCanvasUnit(b.x, th, milScale),
          y2: fromCanvasUnit(b.y, th, milScale),
          move: tpl.move,
          thousandth: tpl.thousandth
        };
        state.doc.lines.push(ln);
        newIds.add(ln.id);
      }
      if (ch.closed && refined.length >= 3) {
        const a = refined[refined.length - 1], b = refined[0];
        if (Math.hypot(b.x - a.x, b.y - a.y) >= 1e-6) {
          const ln = {
            ...cloneItemArrayProps(tpl),
            id: BlkParser.nextId('line'),
            layer: tpl.layer,
            x1: fromCanvasUnit(a.x, th, milScale),
            y1: fromCanvasUnit(a.y, th, milScale),
            x2: fromCanvasUnit(b.x, th, milScale),
            y2: fromCanvasUnit(b.y, th, milScale),
            move: tpl.move,
            thousandth: tpl.thousandth
          };
          state.doc.lines.push(ln);
          newIds.add(ln.id);
        }
      }
    }

    if (smoothedCount === 0) {
      showToast('Select connected chains of 3+ segments to smooth', 'warn');
      return;
    }

    state.doc.lines = state.doc.lines.filter((l) => !removeIds.has(l.id));
    for (const id of removeIds) state.selection.delete(id);
    for (const id of newIds) state.selection.add(id);
    pushHistory();
    updateSelectionUI();
    requestRender();
    showToast(`Smoothed ${smoothedCount} curve chain(s) while preserving sharp corners`);
  }

  function weldSelectedLineGaps() {
    const selLines = state.doc.lines.filter((l) => state.selection.has(l.id) && !isLayerLocked(l.layer));
    if (selLines.length < 2) {
      showToast('Select 2 or more lines to weld gaps', 'warn');
      return;
    }

    const milScale = getActiveMilUnitScale();
    const keyCount = new Map();
    const eps = 1e-4;
    function endKey(l, which) {
      const th = !!l.thousandth;
      const cx = toCanvasUnit(which === 1 ? l.x1 : l.x2, th, milScale);
      const cy = toCanvasUnit(which === 1 ? l.y1 : l.y2, th, milScale);
      return `${l.layer}|${Math.round(cx / eps)}_${Math.round(cy / eps)}`;
    }

    for (const l of selLines) {
      const k1 = endKey(l, 1), k2 = endKey(l, 2);
      keyCount.set(k1, (keyCount.get(k1) || 0) + 1);
      keyCount.set(k2, (keyCount.get(k2) || 0) + 1);
    }

    // Only weld genuine degree-1 loose endpoints
    const loose = [];
    for (const l of selLines) {
      const th = !!l.thousandth;
      if (keyCount.get(endKey(l, 1)) === 1) {
        loose.push({ line: l, end: 1, x: toCanvasUnit(l.x1, th, milScale), y: toCanvasUnit(l.y1, th, milScale), used: false });
      }
      if (keyCount.get(endKey(l, 2)) === 1) {
        loose.push({ line: l, end: 2, x: toCanvasUnit(l.x2, th, milScale), y: toCanvasUnit(l.y2, th, milScale), used: false });
      }
    }

    const maxWeldCanvas = Math.max(0.004, Math.min(0.035, 16 / state.cam.scale));
    let welded = 0;

    for (let i = 0; i < loose.length; i++) {
      if (loose[i].used) continue;
      let bestJ = -1;
      let bestD = maxWeldCanvas;
      for (let j = i + 1; j < loose.length; j++) {
        if (loose[j].used || loose[i].line === loose[j].line) continue;
        if (loose[i].line.layer !== loose[j].line.layer) continue;
        const d = Math.hypot(loose[j].x - loose[i].x, loose[j].y - loose[i].y);
        if (d > 1e-6 && d <= bestD) {
          bestD = d;
          bestJ = j;
        }
      }
      if (bestJ >= 0) {
        const a = loose[i], b = loose[bestJ];
        a.used = true;
        b.used = true;
        const mx = (a.x + b.x) * 0.5;
        const my = (a.y + b.y) * 0.5;
        const thA = !!a.line.thousandth, thB = !!b.line.thousandth;
        const nxA = fromCanvasUnit(mx, thA, milScale), nyA = fromCanvasUnit(my, thA, milScale);
        const nxB = fromCanvasUnit(mx, thB, milScale), nyB = fromCanvasUnit(my, thB, milScale);
        if (a.end === 1) { a.line.x1 = nxA; a.line.y1 = nyA; } else { a.line.x2 = nxA; a.line.y2 = nyA; }
        if (b.end === 1) { b.line.x1 = nxB; b.line.y1 = nyB; } else { b.line.x2 = nxB; b.line.y2 = nyB; }
        welded++;
      }
    }

    if (welded === 0) {
      showToast('No loose endpoint gaps found within weld tolerance', 'warn');
      return;
    }

    pushHistory();
    updateSelectionUI();
    requestRender();
    showToast(`Welded ${welded} endpoint gap(s)`);
  }

  function distToSegmentSq(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) {
      const ex = px - x1, ey = py - y1;
      return ex * ex + ey * ey;
    }
    let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const nx = x1 + t * dx - px;
    const ny = y1 + t * dy - py;
    return nx * nx + ny * ny;
  }

  function eraseAtPoint(wx, wy) {
    eraseAlongSweep(wx, wy, wx, wy);
  }

  function captureDragOriginals(entries) {
    const out = new Array(entries.length);
    for (let i = 0; i < entries.length; i++) {
      const { kind, item } = entries[i];
      if (kind === 'line') {
        out[i] = { kind, item, x1: item.x1, y1: item.y1, x2: item.x2, y2: item.y2 };
      } else if (kind === 'quad') {
        out[i] = {
          kind,
          item,
          tlx: item.tl.x, tly: item.tl.y,
          trx: item.tr.x, try: item.tr.y,
          brx: item.br.x, bry: item.br.y,
          blx: item.bl.x, bly: item.bl.y
        };
      } else if (kind === 'circle') {
        out[i] = { kind, item, x: item.x, y: item.y, diameter: item.diameter };
      } else {
        out[i] = { kind, item, x: item.x, y: item.y, size: item.size };
      }
    }
    return out;
  }

  function restoreDragOriginals(saved) {
    for (let i = 0; i < saved.length; i++) {
      const s = saved[i];
      const it = s.item;
      if (s.kind === 'line') {
        it.x1 = s.x1; it.y1 = s.y1; it.x2 = s.x2; it.y2 = s.y2;
      } else if (s.kind === 'quad') {
        it.tl.x = s.tlx; it.tl.y = s.tly;
        it.tr.x = s.trx; it.tr.y = s.try;
        it.br.x = s.brx; it.br.y = s.bry;
        it.bl.x = s.blx; it.bl.y = s.bly;
      } else if (s.kind === 'circle') {
        it.x = s.x; it.y = s.y; it.diameter = s.diameter;
      } else {
        it.x = s.x; it.y = s.y; it.size = s.size;
      }
    }
  }

  function distSegmentToSegmentSq(ax, ay, bx, by, cx, cy, dx, dy) {
    // Bounding box check for intersection
    const abMinX = ax < bx ? ax : bx, abMaxX = ax > bx ? ax : bx;
    const cdMinX = cx < dx ? cx : dx, cdMaxX = cx > dx ? cx : dx;
    const abMinY = ay < by ? ay : by, abMaxY = ay > by ? ay : by;
    const cdMinY = cy < dy ? cy : dy, cdMaxY = cy > dy ? cy : dy;

    if (abMaxX >= cdMinX && cdMaxX >= abMinX && abMaxY >= cdMinY && cdMaxY >= abMinY) {
      const abx = bx - ax, aby = by - ay;
      const cdx = dx - cx, cdy = dy - cy;
      const o1 = abx * (cy - ay) - aby * (cx - ax);
      const o2 = abx * (dy - ay) - aby * (dx - ax);
      const o3 = cdx * (ay - cy) - cdy * (ax - cx);
      const o4 = cdx * (by - cy) - cdy * (bx - cx);
      if ((o1 > 0 ? 1 : o1 < 0 ? -1 : 0) !== (o2 > 0 ? 1 : o2 < 0 ? -1 : 0) &&
          (o3 > 0 ? 1 : o3 < 0 ? -1 : 0) !== (o4 > 0 ? 1 : o4 < 0 ? -1 : 0)) {
        return 0;
      }
      if (o1 === 0 && o2 === 0 && o3 === 0 && o4 === 0) return 0;
    }

    const d1 = distToSegmentSq(ax, ay, cx, cy, dx, dy);
    const d2 = distToSegmentSq(bx, by, cx, cy, dx, dy);
    const d3 = distToSegmentSq(cx, cy, ax, ay, bx, by);
    const d4 = distToSegmentSq(dx, dy, ax, ay, bx, by);
    return Math.min(d1, d2, d3, d4);
  }

  function segIntersectsBox(x0, y0, x1, y1, minX, minY, maxX, maxY) {
    let t0 = 0, t1 = 1;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const p = [-dx, dx, -dy, dy];
    const q = [x0 - minX, maxX - x0, y0 - minY, maxY - y0];
    for (let i = 0; i < 4; i++) {
      if (p[i] === 0) {
        if (q[i] < 0) return false;
      } else {
        const t = q[i] / p[i];
        if (p[i] < 0) {
          if (t > t1) return false;
          if (t > t0) t0 = t;
        } else {
          if (t < t0) return false;
          if (t < t1) t1 = t;
        }
      }
    }
    return t0 <= t1;
  }

  function eraseAlongSweep(x0, y0, x1, y1) {
    const r = state.options.eraserRadius / state.cam.scale;
    const rSq = r * r;
    const minBoxX = (x0 < x1 ? x0 : x1) - r;
    const maxBoxX = (x0 > x1 ? x0 : x1) + r;
    const minBoxY = (y0 < y1 ? y0 : y1) - r;
    const maxBoxY = (y0 > y1 ? y0 : y1) + r;
    const visBase = state.layers.base.visible !== false && !state.layers.base.locked;
    const visDraw = state.layers.draw.visible !== false && !state.layers.draw.locked;
    if (!visBase && !visDraw) return;

    const splitMode = state.options.eraserMode === 'split';
    const filter = state.options.eraserFilter || 'all';
    const allowLines = filter === 'all' || filter === 'line';
    const allowQuads = filter === 'all' || filter === 'quad';
    const allowCircles = filter === 'all' || filter === 'circle';
    const allowTexts = filter === 'all' || filter === 'text';

    let changed = false;
    const milScale = getActiveMilUnitScale();
    const dropCanvas = getPreviewDropCanvas();
    const effFontMult = getTextFontMult();

    // 1. Single-pass capsule line eraser (with analytical split when eraserMode === 'split')
    if (allowLines) {
      const lines = state.doc.lines;
      const newLines = [];
      let wLine = 0;
      for (let i = 0, len = lines.length; i < len; i++) {
        const l = lines[i];
        if (l.layer === 'base' ? !visBase : !visDraw) {
          lines[wLine++] = l;
          continue;
        }
        const scale = l.thousandth ? milScale : 1;
        let ax = l.x1 * scale, ay = l.y1 * scale;
        let bx = l.x2 * scale, by = l.y2 * scale;
        const isRadial = (Number.isFinite(l.radialAngle) && Math.abs(l.radialAngle) > 1e-6) || (l.moveRadial && dropCanvas !== 0);
        if (isRadial) {
          const xf = getElementRadialTransform('line', l, milScale, dropCanvas);
          const p1 = rotatePointCCW(ax, ay, xf.rcx, xf.rcy, xf.totalRad);
          const p2 = rotatePointCCW(bx, by, xf.rcx, xf.rcy, xf.totalRad);
          ax = p1.x; ay = p1.y; bx = p2.x; by = p2.y;
        }

        if (maxBoxX < (ax < bx ? ax : bx) || minBoxX > (ax > bx ? ax : bx) ||
            maxBoxY < (ay < by ? ay : by) || minBoxY > (ay > by ? ay : by)) {
          lines[wLine++] = l;
          continue;
        }

        if (distSegmentToSegmentSq(x0, y0, x1, y1, ax, ay, bx, by) <= rSq) {
          if (state.selection.size > 0) state.selection.delete(l.id);
          changed = true;
          if (splitMode && !isRadial) {
            const parts = splitSegmentByCapsule(ax, ay, bx, by, x0, y0, x1, y1, r);
            if (parts) {
              for (const part of parts) {
                const cloned = cloneItemArrayProps(l);
                cloned.id = BlkParser.nextId('line');
                cloned.x1 = fromCanvasUnit(part.x1, !!l.thousandth, milScale);
                cloned.y1 = fromCanvasUnit(part.y1, !!l.thousandth, milScale);
                cloned.x2 = fromCanvasUnit(part.x2, !!l.thousandth, milScale);
                cloned.y2 = fromCanvasUnit(part.y2, !!l.thousandth, milScale);
                newLines.push(cloned);
              }
            }
          }
        } else {
          lines[wLine++] = l;
        }
      }
      if (wLine !== lines.length) lines.length = wLine;
      for (let i = 0; i < newLines.length; i++) lines.push(newLines[i]);
    }

    // 2. Single-pass capsule quad eraser (with convex-halfplane carving when eraserMode === 'split')
    if (allowQuads) {
      const quads = state.doc.quads;
      const newQuads = [];
      let clipPoly = null;
      let wQuad = 0;
      for (let i = 0, len = quads.length; i < len; i++) {
        const q = quads[i];
        if (q.layer === 'base' ? !visBase : !visDraw) {
          quads[wQuad++] = q;
          continue;
        }
        const scale = q.thousandth ? milScale : 1;
        let qx0 = q.tl.x * scale, qy0 = q.tl.y * scale;
        let qx1 = q.tr.x * scale, qy1 = q.tr.y * scale;
        let qx2 = q.br.x * scale, qy2 = q.br.y * scale;
        let qx3 = q.bl.x * scale, qy3 = q.bl.y * scale;
        const isRadial = (Number.isFinite(q.radialAngle) && Math.abs(q.radialAngle) > 1e-6) || (q.moveRadial && dropCanvas !== 0);
        if (isRadial) {
          const xf = getElementRadialTransform('quad', q, milScale, dropCanvas);
          const p0 = rotatePointCCW(qx0, qy0, xf.rcx, xf.rcy, xf.totalRad);
          const p1 = rotatePointCCW(qx1, qy1, xf.rcx, xf.rcy, xf.totalRad);
          const p2 = rotatePointCCW(qx2, qy2, xf.rcx, xf.rcy, xf.totalRad);
          const p3 = rotatePointCCW(qx3, qy3, xf.rcx, xf.rcy, xf.totalRad);
          qx0 = p0.x; qy0 = p0.y; qx1 = p1.x; qy1 = p1.y;
          qx2 = p2.x; qy2 = p2.y; qx3 = p3.x; qy3 = p3.y;
        }

        if (maxBoxX < Math.min(qx0, qx1, qx2, qx3) || minBoxX > Math.max(qx0, qx1, qx2, qx3) ||
            maxBoxY < Math.min(qy0, qy1, qy2, qy3) || minBoxY > Math.max(qy0, qy1, qy2, qy3)) {
          quads[wQuad++] = q;
          continue;
        }

        let hit =
          distSegmentToSegmentSq(x0, y0, x1, y1, qx0, qy0, qx1, qy1) <= rSq ||
          distSegmentToSegmentSq(x0, y0, x1, y1, qx1, qy1, qx2, qy2) <= rSq ||
          distSegmentToSegmentSq(x0, y0, x1, y1, qx2, qy2, qx3, qy3) <= rSq ||
          distSegmentToSegmentSq(x0, y0, x1, y1, qx3, qy3, qx0, qy0) <= rSq;

        if (!hit) {
          let inside = false;
          if ((qy0 > y1) !== (qy3 > y1) && x1 < ((qx3 - qx0) * (y1 - qy0)) / (qy3 - qy0 + 1e-12) + qx0) inside = !inside;
          if ((qy1 > y1) !== (qy0 > y1) && x1 < ((qx0 - qx1) * (y1 - qy1)) / (qy0 - qy1 + 1e-12) + qx1) inside = !inside;
          if ((qy2 > y1) !== (qy1 > y1) && x1 < ((qx1 - qx2) * (y1 - qy2)) / (qy1 - qy2 + 1e-12) + qx2) inside = !inside;
          if ((qy3 > y1) !== (qy2 > y1) && x1 < ((qx2 - qx3) * (y1 - qy3)) / (qy2 - qy3 + 1e-12) + qx3) inside = !inside;
          hit = inside;
        }

        if (hit) {
          if (state.selection.size > 0) state.selection.delete(q.id);
          changed = true;
          if (splitMode && !isRadial) {
            if (!clipPoly) clipPoly = buildCapsulePolygon(x0, y0, x1, y1, r, 10);
            const carved = subtractConvexFromQuad(
              [{ x: qx0, y: qy0 }, { x: qx1, y: qy1 }, { x: qx2, y: qy2 }, { x: qx3, y: qy3 }],
              clipPoly
            );
            for (const sq of carved) {
              const cloned = cloneItemArrayProps(q);
              cloned.id = BlkParser.nextId('quad');
              cloned.tl = { x: fromCanvasUnit(sq.tl.x, !!q.thousandth, milScale), y: fromCanvasUnit(sq.tl.y, !!q.thousandth, milScale) };
              cloned.tr = { x: fromCanvasUnit(sq.tr.x, !!q.thousandth, milScale), y: fromCanvasUnit(sq.tr.y, !!q.thousandth, milScale) };
              cloned.br = { x: fromCanvasUnit(sq.br.x, !!q.thousandth, milScale), y: fromCanvasUnit(sq.br.y, !!q.thousandth, milScale) };
              cloned.bl = { x: fromCanvasUnit(sq.bl.x, !!q.thousandth, milScale), y: fromCanvasUnit(sq.bl.y, !!q.thousandth, milScale) };
              newQuads.push(cloned);
            }
          }
        } else {
          quads[wQuad++] = q;
        }
      }
      if (wQuad !== quads.length) quads.length = wQuad;
      for (let i = 0; i < newQuads.length; i++) quads.push(newQuads[i]);
    }

    // 3. Single-pass capsule circle eraser
    if (allowCircles && state.doc.circles.length > 0) {
      const circles = state.doc.circles;
      let wCirc = 0;
      for (let i = 0; i < circles.length; i++) {
        const c = circles[i];
        if (c.layer === 'base' ? !visBase : !visDraw) { circles[wCirc++] = c; continue; }
        const pts = getShapePointsCanvas('circle', c);
        const cc = pts[2];
        const rad = Math.abs(pts[1].x - pts[0].x) * 0.5;
        const dMin = Math.sqrt(distToSegmentSq(cc.x, cc.y, x0, y0, x1, y1));
        const d0 = Math.hypot(x0 - cc.x, y0 - cc.y);
        const d1 = Math.hypot(x1 - cc.x, y1 - cc.y);
        const dMax = d0 > d1 ? d0 : d1;
        if (dMin <= rad + r && dMax >= rad - r) {
          if (state.selection.size > 0) state.selection.delete(c.id);
          changed = true;
        } else {
          circles[wCirc++] = c;
        }
      }
      if (wCirc !== circles.length) circles.length = wCirc;
    }

    // 4. Single-pass capsule text / color-dot eraser
    if (allowTexts && state.doc.texts.length > 0) {
      const texts = state.doc.texts;
      let wTxt = 0;
      for (let i = 0; i < texts.length; i++) {
        const t = texts[i];
        if (t.layer === 'base' ? !visBase : !visDraw) { texts[wTxt++] = t; continue; }
        let hit = false;
        if (isSoloWtCircleText(t)) {
          const dc = getWtTextCircleWorld(t, milScale, dropCanvas, effFontMult);
          hit = distToSegmentSq(dc.cx, dc.cy, x0, y0, x1, y1) <= (r + dc.r) * (r + dc.r);
        } else {
          const b = getShapeBoundsCanvas('text', t);
          hit = segIntersectsBox(x0, y0, x1, y1, b.minX - r, b.minY - r, b.maxX + r, b.maxY + r);
        }
        if (hit) {
          if (state.selection.size > 0) state.selection.delete(t.id);
          changed = true;
        } else {
          texts[wTxt++] = t;
        }
      }
      if (wTxt !== texts.length) texts.length = wTxt;
    }

    if (changed) {
      if (state.drag) state.drag.erasedSomething = true;
      requestRender();
    }
  }

  // =========================================================================
  // Camera & Fit View
  // =========================================================================
  function fitView() {
    const d = state.doc;
    const total = d.lines.length + d.quads.length + d.circles.length + d.texts.length;
    if (total === 0) {
      state.cam.x = 0;
      state.cam.y = 0;
      if (d?.docType === 'hud_preset') {
        state.cam.scale = Math.max(80, Math.min(canvasW / (16 / 9), canvasH) * 0.90);
      } else {
        state.cam.scale = Math.min(canvasW, canvasH) * 0.85;
      }
      updateZoomUI();
      requestViewRender();
      return;
    }

    const milScale = getActiveMilUnitScale();
    const dropCanvas = getPreviewDropCanvas();
    ensureGeomCache(milScale, dropCanvas);

    let minX = geomCache.docMinX;
    let minY = geomCache.docMinY;
    let maxX = geomCache.docMaxX;
    let maxY = geomCache.docMaxY;
    if (!Number.isFinite(minX) || !Number.isFinite(maxX) || !Number.isFinite(minY) || !Number.isFinite(maxY)) {
      minX = -0.04;
      minY = -0.04;
      maxX = 0.04;
      maxY = 0.04;
    }

    if (minX > -0.65 && maxX < 0.65 && minY > -0.65 && maxY < 0.65) {
      minX = Math.min(minX, -0.04);
      minY = Math.min(minY, -0.04);
      maxX = Math.max(maxX, 0.04);
      maxY = Math.max(maxY, 0.04);
    }

    const w = Math.max(0.05, maxX - minX);
    const h = Math.max(0.05, maxY - minY);
    state.cam.x = (minX + maxX) / 2;
    state.cam.y = (minY + maxY) / 2;
    state.cam.scale = Math.min((canvasW * 0.78) / w, (canvasH * 0.78) / h);
    state.cam.scale = Math.max(80, Math.min(25000, state.cam.scale));
    updateZoomUI();
    requestViewRender();
  }

  function centerOrigin() {
    state.cam.x = 0;
    state.cam.y = 0;
    state.cam.scale = Math.min(canvasW, canvasH) * 0.85;
    updateZoomUI();
    requestViewRender();
  }

  function zoomBy(factor, pivotSx = canvasW / 2, pivotSy = canvasH / 2) {
    const before = screenToWorld(pivotSx, pivotSy);
    const nextScale = Math.max(60, Math.min(40000, state.cam.scale * factor));
    state.cam.scale = nextScale;
    const after = screenToWorld(pivotSx, pivotSy);
    state.cam.x += before.x - after.x;
    state.cam.y += before.y - after.y;
    updateZoomUI();
    zoomInteractive = true;
    if (zoomSettleTimer) clearTimeout(zoomSettleTimer);
    zoomSettleTimer = setTimeout(() => {
      zoomSettleTimer = 0;
      zoomInteractive = false;
      requestPanZoomRender();
    }, 120);
    requestPanZoomRender();
  }

  // =========================================================================
  // High-Speed Batched Canvas Renderer
  // =========================================================================
  function getThemeColors() {
    const h = state.doc.header;
    const mode = state.previewMode;
    if (mode === 'blueprint' || mode === 'motion') {
      return {
        bgOuter: '#090d14',
        bgScope: '#0e1520',
        bgScopeEdge: '#0a0f18',
        reticle: '#e2e8f0',
        glow: null,
        grid: 'rgba(56, 189, 248, 0.08)',
        axis: 'rgba(56, 189, 248, 0.28)',
        crosshair: 'rgba(148, 163, 184, 0.35)'
      };
    }
    if (mode === 'light') {
      const c = h.crosshairLightColor;
      const stroke = c.a > 15 ? `rgba(${c.r},${c.g},${c.b},${c.a / 255})` : 'rgba(255, 56, 56, 0.95)';
      return {
        bgOuter: '#06080b',
        bgScope: '#1a201b',
        bgScopeEdge: '#101411',
        reticle: stroke,
        glow: null,
        grid: 'rgba(255, 255, 255, 0.06)',
        axis: 'rgba(255, 110, 110, 0.25)',
        crosshair: stroke
      };
    }
    if (mode === 'thermal') {
      const c = h.crosshairThermalColor;
      const hasC = c && Number.isFinite(c.r) && c.a > 15;
      const stroke = hasC ? `rgba(${c.r},${c.g},${c.b},${c.a / 255})` : 'rgba(242, 248, 255, 0.96)';
      return {
        bgOuter: '#050608',
        bgScope: '#3a414a',
        bgScopeEdge: '#20252b',
        reticle: stroke,
        glow: null,
        grid: 'rgba(255, 255, 255, 0.06)',
        axis: 'rgba(220, 240, 255, 0.25)',
        crosshair: stroke
      };
    }
    if (mode === 'nvg') {
      const c = h.crosshairNvColor;
      const hasC = c && Number.isFinite(c.r) && c.a > 15;
      const stroke = hasC ? `rgba(${c.r},${c.g},${c.b},${c.a / 255})` : 'rgba(110, 255, 145, 0.95)';
      return {
        bgOuter: '#030804',
        bgScope: '#11381b',
        bgScopeEdge: '#071a0c',
        reticle: stroke,
        glow: null,
        grid: 'rgba(74, 222, 128, 0.07)',
        axis: 'rgba(74, 222, 128, 0.25)',
        crosshair: stroke
      };
    }
    // Day mode
    const c = h.crosshairColor;
    const reticleColor = c.a > 20 ? `rgba(${c.r},${c.g},${c.b},${c.a / 255})` : 'rgba(0, 0, 0, 1)';
    const chColor = c.a > 0 ? `rgba(${c.r},${c.g},${c.b},${c.a / 255})` : 'rgba(0, 0, 0, 1)';
    return {
      bgOuter: '#2b333b',
      bgScope: '#6d7c64',
      bgScopeEdge: '#4b5744',
      reticle: reticleColor,
      glow: null,
      grid: 'rgba(255, 255, 255, 0.1)',
      axis: 'rgba(245, 158, 11, 0.3)',
      crosshair: chColor
    };
  }

  function getVectorThemeKey(theme) {
    const vBase = isLayerVisible('base') ? 1 : 0;
    const vDraw = isLayerVisible('draw') ? 1 : 0;
    const lBase = isLayerLocked('base') ? 1 : 0;
    const lDraw = isLayerLocked('draw') ? 1 : 0;
    const halo = state.options.contrastHalo ? 1 : 0;
    return `${state.previewMode}|${state.options.colorLayers ? 1 : 0}|${isMotionColorActive() ? 1 : 0}|${halo}|${vBase}${vDraw}${lBase}${lDraw}|${theme.reticle}|${theme.glow || ''}`;
  }

  function isActiveShapeTransformDrag() {
    const d = state.drag;
    if (!d || !d.moved) return false;
    return d.type === 'move' || d.type === 'rotate' || d.type === 'scale' || d.type === 'vertex';
  }

  function isDirectComposite() {
    return panInteractive || zoomInteractive || isActiveShapeTransformDrag();
  }

  function renderBackdropLayers(theme) {
    ctx.fillStyle = theme.bgOuter;
    ctx.fillRect(-canvasW, -canvasH, canvasW * 3, canvasH * 3);

    const origin = worldToScreen(0, 0);
    const vpHalfX = 0.5 * (16 / 9);
    const vpHalfY = 0.5;
    const vpTL = worldToScreen(-vpHalfX, -vpHalfY);
    const vpW = vpHalfX * 2 * state.cam.scale;
    const vpH = vpHalfY * 2 * state.cam.scale;
    const vpDiagRadius = Math.hypot(vpW * 0.5, vpH * 0.5);

    // 1. In-Game 16:9 Screen Viewport Backdrop (Y: -0.5..0.5, X: -0.8889..0.8889)
    if (state.doc.header.drawSightMask) {
      const grad = ctx.createRadialGradient(origin.x, origin.y, vpDiagRadius * 0.25, origin.x, origin.y, vpDiagRadius);
      grad.addColorStop(0, theme.bgScope);
      grad.addColorStop(1, theme.bgScopeEdge);

      ctx.fillStyle = grad;
      ctx.fillRect(vpTL.x, vpTL.y, vpW, vpH);
    } else {
      ctx.fillStyle = theme.bgScope;
      ctx.fillRect(-canvasW, -canvasH, canvasW * 3, canvasH * 3);
    }

    ctx.lineWidth = state.doc.header.drawSightMask ? 2 : 1.5;
    ctx.strokeStyle = state.doc.header.drawSightMask ? 'rgba(0, 0, 0, 0.6)' : 'rgba(0, 0, 0, 0.45)';
    ctx.strokeRect(vpTL.x, vpTL.y, vpW, vpH);

    const camS = state.cam.scale;

    // 2. Reference Image Overlay + Paired Tone Image + Crop ROI Box
    const baseRefImg = getActiveRefImage();
    if (baseRefImg && (state.refImage.visible || (state.toneImage.img && state.toneImage.visible))) {
      const r = state.refImage;
      const ti = state.toneImage;
      const center = worldToScreen(r.x, r.y);
      const aspect = baseRefImg.width / (baseRefImg.height || 1);
      const targetH = r.scale * camS;
      const targetW = targetH * aspect;

      ctx.save();
      ctx.translate(center.x, center.y);
      ctx.rotate((r.rotation * Math.PI) / 180);

      if (r.img && r.visible) {
        ctx.globalAlpha = r.opacity;
        ctx.drawImage(r.img, -targetW / 2, -targetH / 2, targetW, targetH);
      }

      if (ti.img && (ti.visible || (!r.img && r.visible))) {
        const toneAspect = ti.img.width / (ti.img.height || 1);
        const tScale = ti.scaleMult || 1;
        const toneH = targetH * tScale;
        const toneW = toneH * toneAspect;
        const tOffX = (ti.offsetX || 0) * camS;
        const tOffY = (ti.offsetY || 0) * camS;
        ctx.globalAlpha = ti.visible ? ti.opacity : r.opacity;
        ctx.drawImage(ti.img, -toneW / 2 + tOffX, -toneH / 2 + tOffY, toneW, toneH);
      }

      const previewStyle = elSelTracePreviewStyle ? elSelTracePreviewStyle.value : 'cyan';
      const showTracePreview = elChkTraceLivePreview ? elChkTraceLivePreview.checked : false;
      if (showTracePreview && previewStyle === 'mask' && state.tracePreview.maskCanvas) {
        const crop = state.traceCrop;
        const cx0 = crop.active ? crop.x0 : 0;
        const cy0 = crop.active ? crop.y0 : 0;
        const cx1 = crop.active ? crop.x1 : 1;
        const cy1 = crop.active ? crop.y1 : 1;
        ctx.globalAlpha = 0.88;
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(
          state.tracePreview.maskCanvas,
          -targetW / 2 + cx0 * targetW,
          -targetH / 2 + cy0 * targetH,
          (cx1 - cx0) * targetW,
          (cy1 - cy0) * targetH
        );
        ctx.imageSmoothingEnabled = true;
      }
      ctx.restore();

      if (r.editOnCanvas && r.visible) {
        ctx.save();
        ctx.translate(center.x, center.y);
        ctx.rotate((r.rotation * Math.PI) / 180);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 4]);
        ctx.strokeRect(-targetW / 2, -targetH / 2, targetW, targetH);
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(0, -targetH / 2);
        ctx.lineTo(0, -targetH / 2 - 22);
        ctx.stroke();
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(0, -targetH / 2 - 22, 5, 0, Math.PI * 2);
        ctx.fill();
        for (const [cx, cy] of [[-targetW / 2, -targetH / 2], [targetW / 2, -targetH / 2], [targetW / 2, targetH / 2], [-targetW / 2, targetH / 2]]) {
          ctx.fillRect(cx - 4.5, cy - 4.5, 9, 9);
        }
        ctx.restore();
      }

      if (r.visible && (state.traceCrop.active || state.traceCrop.editing)) {
        const crop = state.traceCrop;
        const corners = [
          worldToScreen(refNormToWorld(crop.x0, crop.y0).x, refNormToWorld(crop.x0, crop.y0).y),
          worldToScreen(refNormToWorld(crop.x1, crop.y0).x, refNormToWorld(crop.x1, crop.y0).y),
          worldToScreen(refNormToWorld(crop.x1, crop.y1).x, refNormToWorld(crop.x1, crop.y1).y),
          worldToScreen(refNormToWorld(crop.x0, crop.y1).x, refNormToWorld(crop.x0, crop.y1).y)
        ];
        ctx.save();
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = state.traceCrop.editing ? 2 : 1.3;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(corners[0].x, corners[0].y);
        ctx.lineTo(corners[1].x, corners[1].y);
        ctx.lineTo(corners[2].x, corners[2].y);
        ctx.lineTo(corners[3].x, corners[3].y);
        ctx.closePath();
        ctx.stroke();
        ctx.setLineDash([]);
        if (state.traceCrop.editing) {
          ctx.fillStyle = '#f59e0b';
          for (const cp of corners) {
            ctx.fillRect(cp.x - 4.5, cp.y - 4.5, 9, 9);
          }
        }
        ctx.restore();
      }
    }

    // 3. Coordinate Grid & Symmetry Axes
    if (state.options.showGrid) {
      drawGrid(theme);
    }
    drawSymmetryGuides();

    // 4. Built-in War Thunder Central Lines, Range Ticks & HUD Preset Backdrop
    const ownPrimitives = state.doc.lines.length + state.doc.quads.length + state.doc.circles.length + state.doc.texts.length;
    if ((state.doc.docType === 'hud_preset' || state.doc.docType === 'both') && ownPrimitives === 0) {
      renderHudBackdrop(theme);
    } else {
      drawCentralSightOverlay(theme);
    }
  }

  function drawVectorElementsToContext(targetCtx, opts) {
    const theme = opts.theme;
    const halfCW = opts.halfCW;
    const halfCH = opts.halfCH;
    const camX = opts.camX;
    const camY = opts.camY;
    const camS = opts.camS;
    const viewMinX = opts.viewMinX;
    const viewMaxX = opts.viewMaxX;
    const viewMinY = opts.viewMinY;
    const viewMaxY = opts.viewMaxY;
    const fastMode = !!opts.fastMode;
    const excludeSelection = !!opts.excludeSelection;
    const onlySelection = !!opts.onlySelection;
    const entriesOverride = opts.entriesOverride || null;
    const includeTracePreview = !!opts.includeTracePreview;

    const effFontMult = getTextFontMult(state.doc.header);
    const baseLineWidth = getEffectiveLineWidth(state.doc.header);
    const totalCount = state.doc.lines.length + state.doc.quads.length;
    const useHalo = !!state.options.contrastHalo && (!fastMode || totalCount < 6000);
    const haloColor = state.previewMode === 'day' ? 'rgba(255, 255, 255, 0.85)' : 'rgba(8, 10, 14, 0.88)';
    const lineScaleFactor = (state.doc.header?.reticle?.included && state.doc.header?.reticle?.overridden)
      ? Math.max(0.75, 0.8 + Math.max(0, state.doc.header.reticle.lineWidth || 0) * 0.9)
      : (state.doc.header.lineSizeMult || 1);

    const colorByMotion = isMotionColorActive();
    const colorByLayer = !colorByMotion && state.options.colorLayers;
    const groupColorStyle = (grp) => {
      if (colorByMotion) return MOTION_COLORS[grp] || theme.reticle;
      if (colorByLayer) return grp === 'base' ? LAYER_COLORS.base : LAYER_COLORS.draw;
      return theme.reticle;
    };
    const itemColorStyle = (item) => {
      if (colorByMotion) return MOTION_COLORS[getElementMotionType(item)];
      if (colorByLayer) return item.layer === 'base' ? LAYER_COLORS.base : LAYER_COLORS.draw;
      return theme.reticle;
    };

    const milScale = getActiveMilUnitScale();
    const dropCanvas = getPreviewDropCanvas();
    ensureGeomCache(milScale, dropCanvas);

    const visBase = isLayerVisible('base');
    const visDraw = isLayerVisible('draw');
    const lockBase = isLayerLocked('base');
    const lockDraw = isLayerLocked('draw');
    const selSet = state.selection;
    const hasSel = selSet.size > 0;
    const dragItem = (excludeSelection && state.drag && state.drag.type === 'vertex') ? state.drag.item : null;

    const isItemMovingSelected = (item) => {
      if (dragItem) return item === dragItem;
      if (!hasSel || !selSet.has(item.id)) return false;
      return item.layer === 'base' ? !lockBase : !lockDraw;
    };

    const drawCircleList = (list, filterBySelectionMode) => {
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if (c.layer === 'base' ? !visBase : !visDraw) continue;
        const movingSel = isItemMovingSelected(c);
        if (filterBySelectionMode) {
          if (excludeSelection && movingSel) continue;
          if (onlySelection && !movingSel) continue;
        }
        const th = !!c.thousandth;
        const xf = getElementRadialTransform('circle', c, milScale, dropCanvas);
        let wx = toCanvasUnit(c.x, th, milScale);
        let wy = toCanvasUnit(c.y, th, milScale);
        if (xf.totalRad) {
          const p = rotatePointCCW(wx, wy, xf.rcx, xf.rcy, xf.totalRad);
          wx = p.x; wy = p.y;
        }
        wy += xf.shiftY;
        const rWorld = toCanvasUnit(c.diameter / 2, th, milScale);
        if (wx + rWorld < viewMinX || wx - rWorld > viewMaxX || wy + rWorld < viewMinY || wy - rWorld > viewMaxY) {
          continue;
        }
        const sx = halfCW + (wx - camX) * camS;
        const sy = halfCH + (wy - camY) * camS;
        const rPx = Math.max(0.5, rWorld * camS);
        const isSel = hasSel && selSet.has(c.id);

        const sRad = ((c.startAngle - 90) * Math.PI) / 180 - xf.totalRad;
        const eRad = ((c.endAngle - 90) * Math.PI) / 180 - xf.totalRad;
        targetCtx.beginPath();
        if (Math.abs((c.endAngle - c.startAngle) % 360) < 0.01 && Math.abs(c.endAngle - c.startAngle) >= 359.9) {
          targetCtx.arc(sx, sy, rPx, 0, Math.PI * 2);
        } else {
          targetCtx.arc(sx, sy, rPx, sRad, eRad);
        }
        const cw = Math.max(1, (c.size || 1.5) * lineScaleFactor);
        if (useHalo) {
          targetCtx.strokeStyle = haloColor;
          targetCtx.lineWidth = cw + 2.4;
          targetCtx.stroke();
        }
        targetCtx.strokeStyle = isSel ? '#f59e0b' : itemColorStyle(c);
        targetCtx.lineWidth = cw;
        targetCtx.stroke();
      }
    };

    const drawTextList = (list, filterBySelectionMode) => {
      if (list.length === 0) return;
      let circleBatchColor = null;
      let circleBatchCount = 0;
      const selectedDotOverlays = [];

      const flushCircleBatch = () => {
        if (circleBatchCount === 0) return;
        targetCtx.fillStyle = circleBatchColor;
        targetCtx.fill();
        circleBatchCount = 0;
        circleBatchColor = null;
      };

      targetCtx.textBaseline = 'middle';
      for (let i = 0; i < list.length; i++) {
        const t = list[i];
        if (t.layer === 'base' ? !visBase : !visDraw) continue;
        const movingSel = isItemMovingSelected(t);
        if (filterBySelectionMode) {
          if (excludeSelection && movingSel) continue;
          if (onlySelection && !movingSel) continue;
        }
        const isSel = hasSel && selSet.has(t.id);

        if (isSoloWtCircleText(t)) {
          const dc = getWtTextCircleWorld(t, milScale, dropCanvas, effFontMult);
          if (dc.cx + dc.r < viewMinX || dc.cx - dc.r > viewMaxX || dc.cy + dc.r < viewMinY || dc.cy - dc.r > viewMaxY) {
            continue;
          }
          const sx = halfCW + (dc.cx - camX) * camS;
          const sy = halfCH + (dc.cy - camY) * camS;
          const rPx = Math.max(0.45, dc.r * camS);
          const customCol = (!colorByMotion && !colorByLayer && t.color) ? formatRgbaCache(t.color) : null;
          const dotCol = customCol || itemColorStyle(t);

          if (circleBatchColor !== dotCol || circleBatchCount >= 4096) {
            flushCircleBatch();
            circleBatchColor = dotCol;
            targetCtx.beginPath();
          }
          targetCtx.moveTo(sx + rPx, sy);
          targetCtx.arc(sx, sy, rPx, 0, Math.PI * 2);
          circleBatchCount++;
          if (isSel) selectedDotOverlays.push({ sx, sy, rPx });
          continue;
        }

        flushCircleBatch();
        const th = !!t.thousandth;
        const xf = getElementRadialTransform('text', t, milScale, dropCanvas);
        let wx = toCanvasUnit(t.x, th, milScale);
        let wy = toCanvasUnit(t.y, th, milScale);
        if (xf.totalRad) {
          const p = rotatePointCCW(wx, wy, xf.rcx, xf.rcy, xf.totalRad);
          wx = p.x; wy = p.y;
        }
        wy += xf.shiftY;
        const safeSize = (typeof t.size === 'number' && t.size > 0) ? t.size : 1;
        const fontSizeSight = safeSize * WT_TEXT_METRICS.SIZE_SCALE * effFontMult;
        const spanCull = Math.max(0.35, fontSizeSight * ((t.text || '').length + 2));
        if (wx + spanCull < viewMinX || wx - spanCull > viewMaxX || wy + spanCull < viewMinY || wy - spanCull > viewMaxY) {
          continue;
        }

        const sx = halfCW + (wx - camX) * camS;
        const sy = halfCH + (wy - camY) * camS;
        const fontPx = Math.max(4, fontSizeSight * camS);
        const customCol = (!isSel && !colorByMotion && !colorByLayer && t.color) ? formatRgbaCache(t.color) : null;
        const fillCol = isSel ? '#f59e0b' : (customCol || itemColorStyle(t));

        if (isSoloWtHBarText(t)) {
          const alignVal = t.align || 0;
          const xAnchor = sx + WT_TEXT_METRICS.X_OFFSET_EM * fontPx;
          const x0 = alignVal === 1 ? xAnchor : (alignVal === -1 ? xAnchor - fontPx : xAnchor - fontPx * 0.5);
          const baselineY = sy + WT_TEXT_METRICS.BASELINE_OFFSET * fontPx;
          const rx = x0 + 0.09033 * fontPx;
          const ry = baselineY - 0.48242 * fontPx;
          const rw = 0.72363 * fontPx;
          const rh = 0.23291 * fontPx;
          if (useHalo) {
            targetCtx.strokeStyle = haloColor;
            targetCtx.lineWidth = 2;
            targetCtx.strokeRect(rx, ry, rw, rh);
          }
          targetCtx.fillStyle = fillCol;
          targetCtx.fillRect(rx, ry, rw, rh);
          continue;
        }

        targetCtx.font = `600 ${fontPx}px "Segoe UI", sans-serif`;
        targetCtx.textAlign = t.align === 1 ? 'left' : t.align === -1 ? 'right' : 'center';
        if (useHalo) {
          targetCtx.strokeStyle = haloColor;
          targetCtx.lineWidth = Math.max(2, fontPx * 0.16);
          targetCtx.lineJoin = 'round';
          targetCtx.strokeText(t.text || '', sx, sy);
        }
        targetCtx.fillStyle = fillCol;
        targetCtx.fillText(t.text || '', sx, sy);
      }
      flushCircleBatch();

      if (selectedDotOverlays.length > 0) {
        targetCtx.save();
        targetCtx.shadowBlur = 0;
        targetCtx.strokeStyle = '#f59e0b';
        targetCtx.lineWidth = 1.4;
        targetCtx.beginPath();
        let ringCount = 0;
        for (let k = 0; k < selectedDotOverlays.length; k++) {
          const d = selectedDotOverlays[k];
          const rr = Math.max(2, d.rPx);
          targetCtx.moveTo(d.sx + rr, d.sy);
          targetCtx.arc(d.sx, d.sy, rr, 0, Math.PI * 2);
          ringCount++;
          if (ringCount >= 4096) {
            targetCtx.stroke();
            targetCtx.beginPath();
            ringCount = 0;
          }
        }
        if (ringCount > 0) targetCtx.stroke();
        targetCtx.restore();
      }
    };

    targetCtx.save();

    // Live Auto-Trace Preview vectors & Color Points (cached in vectorCacheCanvas during pan/zoom)
    if (includeTracePreview && getActiveRefImage()) {
      const showTrace = elChkTraceLivePreview ? elChkTraceLivePreview.checked : false;
      const tpTexts = state.tracePreview.texts || [];
      if (showTrace && (state.tracePreview.lines.length > 0 || state.tracePreview.quads.length > 0 || tpTexts.length > 0)) {
        const previewStyle = elSelTracePreviewStyle ? elSelTracePreviewStyle.value : 'cyan';
        const isInGame = previewStyle === 'ingame';
        const isContrast = previewStyle === 'contrast';
        const isMask = previewStyle === 'mask';
        const trueWidth = isInGame || !!(elChkTraceTrueWidth && elChkTraceTrueWidth.checked);
        const previewLineW = trueWidth ? Math.max(1.0, baseLineWidth * (camS / BASE_SCALE)) : 1.25;
        targetCtx.save();
        targetCtx.shadowBlur = 0;
        if (state.tracePreview.quads.length > 0) {
          if (isInGame) {
            targetCtx.fillStyle = theme.reticle;
          } else {
            const qAlpha = trueWidth ? 0.78 : (isMask ? 0.45 : (isContrast ? 0.42 : 0.35));
            targetCtx.fillStyle = isContrast
              ? `rgba(250, 204, 21, ${qAlpha})`
              : (isMask ? `rgba(34, 211, 238, ${qAlpha})` : `rgba(56, 189, 248, ${qAlpha})`);
          }
          targetCtx.beginPath();
          let qBatch = 0;
          const tpQuads = state.tracePreview.quads;
          for (let i = 0, len = tpQuads.length; i < len; i++) {
            const q = tpQuads[i];
            const qMaxX = Math.max(q.tl.x, q.tr.x, q.br.x, q.bl.x);
            const qMinX = Math.min(q.tl.x, q.tr.x, q.br.x, q.bl.x);
            const qMaxY = Math.max(q.tl.y, q.tr.y, q.br.y, q.bl.y);
            const qMinY = Math.min(q.tl.y, q.tr.y, q.br.y, q.bl.y);
            if (qMaxX < viewMinX || qMinX > viewMaxX || qMaxY < viewMinY || qMinY > viewMaxY) continue;
            targetCtx.moveTo(halfCW + (q.tl.x - camX) * camS, halfCH + (q.tl.y - camY) * camS);
            targetCtx.lineTo(halfCW + (q.tr.x - camX) * camS, halfCH + (q.tr.y - camY) * camS);
            targetCtx.lineTo(halfCW + (q.br.x - camX) * camS, halfCH + (q.br.y - camY) * camS);
            targetCtx.lineTo(halfCW + (q.bl.x - camX) * camS, halfCH + (q.bl.y - camY) * camS);
            targetCtx.closePath();
            qBatch++;
            if (qBatch >= 4096) {
              targetCtx.fill();
              targetCtx.beginPath();
              qBatch = 0;
            }
          }
          if (qBatch > 0) targetCtx.fill();
        }
        if (state.tracePreview.lines.length > 0) {
          const tpLines = state.tracePreview.lines;
          if (trueWidth) {
            const useFast = fastMode && tpLines.length > 4000;
            targetCtx.lineCap = useFast ? 'butt' : 'round';
            targetCtx.lineJoin = useFast ? 'miter' : 'round';
          }
          const strokeChunk = (style, width) => {
            targetCtx.strokeStyle = style;
            targetCtx.lineWidth = width;
            targetCtx.beginPath();
            let lBatch = 0;
            for (let i = 0, len = tpLines.length; i < len; i++) {
              const l = tpLines[i];
              const lMinX = l.x1 < l.x2 ? l.x1 : l.x2;
              const lMaxX = l.x1 > l.x2 ? l.x1 : l.x2;
              const lMinY = l.y1 < l.y2 ? l.y1 : l.y2;
              const lMaxY = l.y1 > l.y2 ? l.y1 : l.y2;
              if (lMaxX < viewMinX || lMinX > viewMaxX || lMaxY < viewMinY || lMinY > viewMaxY) continue;
              targetCtx.moveTo(halfCW + (l.x1 - camX) * camS, halfCH + (l.y1 - camY) * camS);
              targetCtx.lineTo(halfCW + (l.x2 - camX) * camS, halfCH + (l.y2 - camY) * camS);
              lBatch++;
              if (lBatch >= 4096) {
                targetCtx.stroke();
                targetCtx.beginPath();
                lBatch = 0;
              }
            }
            if (lBatch > 0) targetCtx.stroke();
          };
          if (isInGame) {
            strokeChunk(theme.reticle, previewLineW);
          } else if (isContrast) {
            targetCtx.lineCap = fastMode && tpLines.length > 2500 ? 'butt' : 'round';
            strokeChunk('rgba(10, 14, 20, 0.85)', Math.max(3.2, previewLineW + 1.8));
            strokeChunk('#22d3ee', Math.max(1.5, previewLineW));
          } else {
            strokeChunk(isMask ? 'rgba(34, 211, 238, 0.96)' : 'rgba(56, 189, 248, 0.88)', previewLineW);
          }
        }
        if (tpTexts.length > 0) {
          let batchCol = null;
          let batchCount = 0;
          const flushDots = () => {
            if (batchCount === 0) return;
            targetCtx.fillStyle = batchCol;
            targetCtx.fill();
            batchCount = 0;
            batchCol = null;
          };
          for (let i = 0, len = tpTexts.length; i < len; i++) {
            const d = tpTexts[i];
            if (d.cx + d.r < viewMinX || d.cx - d.r > viewMaxX || d.cy + d.r < viewMinY || d.cy - d.r > viewMaxY) continue;
            const col = `rgb(${d.cr},${d.cg},${d.cb})`;
            if (batchCol !== col || batchCount >= 4096) {
              flushDots();
              batchCol = col;
              targetCtx.beginPath();
            }
            const sx = halfCW + (d.cx - camX) * camS;
            const sy = halfCH + (d.cy - camY) * camS;
            const rPx = Math.max(0.45, d.r * camS);
            targetCtx.moveTo(sx + rPx, sy);
            targetCtx.arc(sx, sy, rPx, 0, Math.PI * 2);
            batchCount++;
          }
          flushDots();
        }
        targetCtx.restore();
      }
    }

    targetCtx.shadowBlur = 0;

    if (entriesOverride) {
      const qList = [];
      const lList = [];
      const cList = [];
      const tList = [];
      for (let i = 0; i < entriesOverride.length; i++) {
        const e = entriesOverride[i];
        const it = e.item;
        if (it.layer === 'base' ? !visBase : !visDraw) continue;
        if (e.kind === 'quad') qList.push(it);
        else if (e.kind === 'line') lList.push(it);
        else if (e.kind === 'circle') cList.push(it);
        else if (e.kind === 'text') tList.push(it);
      }

      if (qList.length > 0) {
        const selQuadPts = [];
        const batchGroups = colorByMotion ? ['static', 'vertical', 'radial'] : (colorByLayer ? ['base', 'draw'] : ['all']);
        for (let g = 0; g < batchGroups.length; g++) {
          const grp = batchGroups[g];
          targetCtx.fillStyle = groupColorStyle(grp);
          targetCtx.beginPath();
          let batchCount = 0;
          for (let i = 0; i < qList.length; i++) {
            const q = qList[i];
            if (colorByMotion) {
              if (getElementMotionType(q) !== grp) continue;
            } else if (colorByLayer) {
              if ((q.layer === 'base' ? 'base' : 'draw') !== grp) continue;
            }
            const pts = getShapePointsCanvas('quad', q);
            if (hasSel && selSet.has(q.id)) selQuadPts.push(pts);
            targetCtx.moveTo(halfCW + (pts[0].x - camX) * camS, halfCH + (pts[0].y - camY) * camS);
            targetCtx.lineTo(halfCW + (pts[1].x - camX) * camS, halfCH + (pts[1].y - camY) * camS);
            targetCtx.lineTo(halfCW + (pts[2].x - camX) * camS, halfCH + (pts[2].y - camY) * camS);
            targetCtx.lineTo(halfCW + (pts[3].x - camX) * camS, halfCH + (pts[3].y - camY) * camS);
            targetCtx.closePath();
            batchCount++;
            if (batchCount >= 4096) {
              if (useHalo) {
                targetCtx.save();
                targetCtx.strokeStyle = haloColor;
                targetCtx.lineWidth = 2.4;
                targetCtx.stroke();
                targetCtx.restore();
              }
              targetCtx.fill();
              targetCtx.beginPath();
              batchCount = 0;
            }
          }
          if (batchCount > 0) {
            if (useHalo) {
              targetCtx.save();
              targetCtx.strokeStyle = haloColor;
              targetCtx.lineWidth = 2.4;
              targetCtx.stroke();
              targetCtx.restore();
            }
            targetCtx.fill();
          }
        }
        if (selQuadPts.length > 0) {
          targetCtx.save();
          targetCtx.shadowBlur = 0;
          targetCtx.strokeStyle = '#f59e0b';
          targetCtx.lineWidth = 1.4;
          targetCtx.beginPath();
          let batchCount = 0;
          for (let k = 0; k < selQuadPts.length; k++) {
            const pts = selQuadPts[k];
            targetCtx.moveTo(halfCW + (pts[0].x - camX) * camS, halfCH + (pts[0].y - camY) * camS);
            targetCtx.lineTo(halfCW + (pts[1].x - camX) * camS, halfCH + (pts[1].y - camY) * camS);
            targetCtx.lineTo(halfCW + (pts[2].x - camX) * camS, halfCH + (pts[2].y - camY) * camS);
            targetCtx.lineTo(halfCW + (pts[3].x - camX) * camS, halfCH + (pts[3].y - camY) * camS);
            targetCtx.closePath();
            batchCount++;
            if (batchCount >= 4096) {
              targetCtx.stroke();
              targetCtx.beginPath();
              batchCount = 0;
            }
          }
          if (batchCount > 0) targetCtx.stroke();
          targetCtx.restore();
        }
      }

      if (lList.length > 0) {
        const useFastStroke = fastMode && lList.length > 2500;
        targetCtx.lineCap = useFastStroke ? 'butt' : 'round';
        targetCtx.lineJoin = useFastStroke ? 'miter' : 'round';
        const selLinePts = [];
        const batchGroups = colorByMotion ? ['static', 'vertical', 'radial'] : (colorByLayer ? ['base', 'draw'] : ['all']);
        for (let g = 0; g < batchGroups.length; g++) {
          const grp = batchGroups[g];
          targetCtx.strokeStyle = groupColorStyle(grp);
          targetCtx.lineWidth = baseLineWidth;
          targetCtx.beginPath();
          let batchCount = 0;
          for (let i = 0; i < lList.length; i++) {
            const l = lList[i];
            if (colorByMotion) {
              if (getElementMotionType(l) !== grp) continue;
            } else if (colorByLayer) {
              if ((l.layer === 'base' ? 'base' : 'draw') !== grp) continue;
            }
            const pts = getShapePointsCanvas('line', l);
            if (hasSel && selSet.has(l.id)) {
              selLinePts.push(pts);
              continue;
            }
            targetCtx.moveTo(halfCW + (pts[0].x - camX) * camS, halfCH + (pts[0].y - camY) * camS);
            targetCtx.lineTo(halfCW + (pts[1].x - camX) * camS, halfCH + (pts[1].y - camY) * camS);
            batchCount++;
            if (batchCount >= 4096) {
              if (useHalo) {
                targetCtx.strokeStyle = haloColor;
                targetCtx.lineWidth = baseLineWidth + 2.4;
                targetCtx.stroke();
                targetCtx.strokeStyle = groupColorStyle(grp);
                targetCtx.lineWidth = baseLineWidth;
              }
              targetCtx.stroke();
              targetCtx.beginPath();
              batchCount = 0;
            }
          }
          if (batchCount > 0) {
            if (useHalo) {
              targetCtx.strokeStyle = haloColor;
              targetCtx.lineWidth = baseLineWidth + 2.4;
              targetCtx.stroke();
              targetCtx.strokeStyle = groupColorStyle(grp);
              targetCtx.lineWidth = baseLineWidth;
            }
            targetCtx.stroke();
          }
        }
        if (selLinePts.length > 0) {
          targetCtx.strokeStyle = '#f59e0b';
          targetCtx.lineWidth = baseLineWidth + 1.4;
          targetCtx.beginPath();
          let batchCount = 0;
          for (let k = 0; k < selLinePts.length; k++) {
            const pts = selLinePts[k];
            targetCtx.moveTo(halfCW + (pts[0].x - camX) * camS, halfCH + (pts[0].y - camY) * camS);
            targetCtx.lineTo(halfCW + (pts[1].x - camX) * camS, halfCH + (pts[1].y - camY) * camS);
            batchCount++;
            if (batchCount >= 4096) {
              if (useHalo) {
                targetCtx.strokeStyle = haloColor;
                targetCtx.lineWidth = baseLineWidth + 2.4;
                targetCtx.stroke();
                targetCtx.strokeStyle = groupColorStyle(grp);
                targetCtx.lineWidth = baseLineWidth;
              }
              targetCtx.stroke();
              targetCtx.beginPath();
              batchCount = 0;
            }
          }
          if (batchCount > 0) {
            if (useHalo) {
              targetCtx.strokeStyle = haloColor;
              targetCtx.lineWidth = baseLineWidth + 2.4;
              targetCtx.stroke();
              targetCtx.strokeStyle = groupColorStyle(grp);
              targetCtx.lineWidth = baseLineWidth;
            }
            targetCtx.stroke();
          }
        }
      }

      drawCircleList(cList, false);
      drawTextList(tList, false);
      targetCtx.shadowBlur = 0;
      targetCtx.restore();
      return;
    }

    const batchGroups = colorByMotion ? ['static', 'vertical', 'radial'] : (colorByLayer ? ['base', 'draw'] : ['all']);

    // --- Batch Quads from contiguous geomCache (chunked at 4096 paths) ---
    const selectedQuadIndices = [];
    const quads = state.doc.quads;
    const qLen = geomCache.quadCount;
    const qC = geomCache.quadCoords;
    const qB = geomCache.quadBounds;
    const qF = geomCache.quadFlags;

    for (let g = 0; g < batchGroups.length; g++) {
      const grp = batchGroups[g];
      const targetMotion = grp === 'static' ? 0 : (grp === 'vertical' ? 1 : 2);
      const targetIsBase = grp === 'base' ? 1 : 0;
      targetCtx.fillStyle = groupColorStyle(grp);
      targetCtx.beginPath();
      let batchCount = 0;

      for (let i = 0; i < qLen; i++) {
        const flags = qF[i];
        const isBase = flags & 1;
        if (isBase ? !visBase : !visDraw) continue;
        if (colorByMotion) {
          if (((flags >> 1) & 3) !== targetMotion) continue;
        } else if (colorByLayer) {
          if (isBase !== targetIsBase) continue;
        }

        const b4 = i * 4;
        if (qB[b4 + 2] < viewMinX || qB[b4] > viewMaxX || qB[b4 + 3] < viewMinY || qB[b4 + 1] > viewMaxY) {
          continue;
        }

        const qItem = quads[i];
        if (excludeSelection || onlySelection) {
          const movingSel = isItemMovingSelected(qItem);
          if (excludeSelection && movingSel) continue;
          if (onlySelection && !movingSel) continue;
        }

        if (hasSel && selSet.has(qItem.id)) selectedQuadIndices.push(i);

        const i8 = i * 8;
        targetCtx.moveTo(halfCW + (qC[i8] - camX) * camS, halfCH + (qC[i8 + 1] - camY) * camS);
        targetCtx.lineTo(halfCW + (qC[i8 + 2] - camX) * camS, halfCH + (qC[i8 + 3] - camY) * camS);
        targetCtx.lineTo(halfCW + (qC[i8 + 4] - camX) * camS, halfCH + (qC[i8 + 5] - camY) * camS);
        targetCtx.lineTo(halfCW + (qC[i8 + 6] - camX) * camS, halfCH + (qC[i8 + 7] - camY) * camS);
        targetCtx.closePath();

        batchCount++;
        if (batchCount >= 4096) {
          if (useHalo) {
            targetCtx.save();
            targetCtx.strokeStyle = haloColor;
            targetCtx.lineWidth = 2.4;
            targetCtx.stroke();
            targetCtx.restore();
          }
          targetCtx.fill();
          targetCtx.beginPath();
          batchCount = 0;
        }
      }
      if (batchCount > 0) {
        if (useHalo) {
          targetCtx.save();
          targetCtx.strokeStyle = haloColor;
          targetCtx.lineWidth = 2.4;
          targetCtx.stroke();
          targetCtx.restore();
        }
        targetCtx.fill();
      }
    }

    if (selectedQuadIndices.length > 0) {
      targetCtx.save();
      targetCtx.shadowBlur = 0;
      targetCtx.strokeStyle = '#f59e0b';
      targetCtx.lineWidth = 1.4;
      targetCtx.beginPath();
      let batchCount = 0;
      for (let k = 0; k < selectedQuadIndices.length; k++) {
        const i8 = selectedQuadIndices[k] * 8;
        targetCtx.moveTo(halfCW + (qC[i8] - camX) * camS, halfCH + (qC[i8 + 1] - camY) * camS);
        targetCtx.lineTo(halfCW + (qC[i8 + 2] - camX) * camS, halfCH + (qC[i8 + 3] - camY) * camS);
        targetCtx.lineTo(halfCW + (qC[i8 + 4] - camX) * camS, halfCH + (qC[i8 + 5] - camY) * camS);
        targetCtx.lineTo(halfCW + (qC[i8 + 6] - camX) * camS, halfCH + (qC[i8 + 7] - camY) * camS);
        targetCtx.closePath();
        batchCount++;
        if (batchCount >= 4096) {
          targetCtx.stroke();
          targetCtx.beginPath();
          batchCount = 0;
        }
      }
      if (batchCount > 0) targetCtx.stroke();
      targetCtx.restore();
    }

    // --- Batch Lines from contiguous geomCache (chunked at 4096 paths) ---
    const lines = state.doc.lines;
    const lLen = geomCache.lineCount;
    const useFastStroke = fastMode && lLen > 2500;
    targetCtx.lineCap = useFastStroke ? 'butt' : 'round';
    targetCtx.lineJoin = useFastStroke ? 'miter' : 'round';
    const selectedLineIndices = [];
    const lC = geomCache.lineCoords;
    const lB = geomCache.lineBounds;
    const lF = geomCache.lineFlags;

    for (let g = 0; g < batchGroups.length; g++) {
      const grp = batchGroups[g];
      const targetMotion = grp === 'static' ? 0 : (grp === 'vertical' ? 1 : 2);
      const targetIsBase = grp === 'base' ? 1 : 0;
      targetCtx.strokeStyle = groupColorStyle(grp);
      targetCtx.lineWidth = baseLineWidth;
      targetCtx.beginPath();
      let batchCount = 0;

      const strokeLinesChunk = () => {
        if (batchCount === 0) return;
        if (useHalo) {
          targetCtx.strokeStyle = haloColor;
          targetCtx.lineWidth = baseLineWidth + 2.4;
          targetCtx.stroke();
          targetCtx.strokeStyle = groupColorStyle(grp);
          targetCtx.lineWidth = baseLineWidth;
        }
        targetCtx.stroke();
      };

      for (let i = 0; i < lLen; i++) {
        const flags = lF[i];
        const isBase = flags & 1;
        if (isBase ? !visBase : !visDraw) continue;
        if (colorByMotion) {
          if (((flags >> 1) & 3) !== targetMotion) continue;
        } else if (colorByLayer) {
          if (isBase !== targetIsBase) continue;
        }

        const i4 = i * 4;
        if (lB[i4 + 2] < viewMinX || lB[i4] > viewMaxX || lB[i4 + 3] < viewMinY || lB[i4 + 1] > viewMaxY) {
          continue;
        }

        const lItem = lines[i];
        if (excludeSelection || onlySelection) {
          const movingSel = isItemMovingSelected(lItem);
          if (excludeSelection && movingSel) continue;
          if (onlySelection && !movingSel) continue;
        }

        if (hasSel && selSet.has(lItem.id)) {
          selectedLineIndices.push(i);
          continue;
        }

        targetCtx.moveTo(halfCW + (lC[i4] - camX) * camS, halfCH + (lC[i4 + 1] - camY) * camS);
        targetCtx.lineTo(halfCW + (lC[i4 + 2] - camX) * camS, halfCH + (lC[i4 + 3] - camY) * camS);

        batchCount++;
        if (batchCount >= 4096) {
          strokeLinesChunk();
          targetCtx.beginPath();
          batchCount = 0;
        }
      }
      strokeLinesChunk();
    }

    if (selectedLineIndices.length > 0) {
      targetCtx.strokeStyle = '#f59e0b';
      targetCtx.lineWidth = baseLineWidth + 1.4;
      targetCtx.beginPath();
      let batchCount = 0;
      for (let k = 0; k < selectedLineIndices.length; k++) {
        const i4 = selectedLineIndices[k] * 4;
        targetCtx.moveTo(halfCW + (lC[i4] - camX) * camS, halfCH + (lC[i4 + 1] - camY) * camS);
        targetCtx.lineTo(halfCW + (lC[i4 + 2] - camX) * camS, halfCH + (lC[i4 + 3] - camY) * camS);
        batchCount++;
        if (batchCount >= 4096) {
          targetCtx.stroke();
          targetCtx.beginPath();
          batchCount = 0;
        }
      }
      if (batchCount > 0) targetCtx.stroke();
    }

    drawCircleList(state.doc.circles, excludeSelection || onlySelection);
    drawTextList(state.doc.texts, excludeSelection || onlySelection);

    targetCtx.shadowBlur = 0;
    targetCtx.restore();
  }

  function getTracePreviewSig() {
    if (!getActiveRefImage()) return '';
    if (!elChkTraceLivePreview || !elChkTraceLivePreview.checked) return '';
    const tp = state.tracePreview;
    const tpTextsLen = tp.texts ? tp.texts.length : 0;
    if (tp.lines.length === 0 && tp.quads.length === 0 && tpTextsLen === 0) return '';
    const style = elSelTracePreviewStyle ? elSelTracePreviewStyle.value : 'cyan';
    const trueW = elChkTraceTrueWidth && elChkTraceTrueWidth.checked ? 1 : 0;
    return `${tp.version}:${tp.lines.length}:${tp.quads.length}:${tpTextsLen}:${style}:${trueW}`;
  }

  function ensureVectorCache(theme, excludeSelection, fastMode) {
    const milScale = getActiveMilUnitScale();
    const dropCanvas = getPreviewDropCanvas();
    ensureGeomCache(milScale, dropCanvas);

    const camX = state.cam.x;
    const camY = state.cam.y;
    const camS = state.cam.scale;
    const baseLineWidth = getEffectiveLineWidth(state.doc.header);
    const effFontMult = getTextFontMult(state.doc.header);
    const cullMargin = Math.max(0.02, (baseLineWidth + 6) / camS);
    const { halfW: halfCW, halfH: halfCH } = getViewSpanHalfExtents();
    const viewMinX = camX - halfCW / camS - cullMargin;
    const viewMaxX = camX + halfCW / camS + cullMargin;
    const viewMinY = camY - halfCH / camS - cullMargin;
    const viewMaxY = camY + halfCH / camS + cullMargin;

    const themeKey = getVectorThemeKey(theme);
    const traceSig = getTracePreviewSig();
    const vc = vectorCache;

    let cacheValid =
      vc.valid &&
      !vc.dirty &&
      vc.dpr === dpr &&
      vc.excludeSelection === excludeSelection &&
      vc.selectionSetVersion === selectionSetVersion &&
      vc.themeKey === themeKey &&
      vc.milScale === milScale &&
      vc.dropCanvas === dropCanvas &&
      vc.lineWidthPx === baseLineWidth &&
      vc.fontMult === effFontMult &&
      vc.traceSig === traceSig &&
      (fastMode || !vc.fastQuality);

    if (cacheValid) {
      const scaleRatio = camS / vc.camScale;
      if (zoomInteractive) {
        if (scaleRatio < 0.45 || scaleRatio > 2.2) {
          cacheValid = false;
        }
      } else if (Math.abs(camS - vc.camScale) > 1e-6 * camS) {
        cacheValid = false;
      }
    }

    if (cacheValid && !vc.docFullyCached) {
      if (
        viewMinX < vc.worldMinX ||
        viewMaxX > vc.worldMaxX ||
        viewMinY < vc.worldMinY ||
        viewMaxY > vc.worldMaxY
      ) {
        cacheValid = false;
      }
    }

    if (cacheValid) {
      debugPerf.vecLastHit = true;
      return;
    }

    const perfT0 = debugPerf.enabled ? performance.now() : 0;
    const spanW = halfCW * 2;
    const spanH = halfCH * 2;
    const padX = Math.min(360, Math.round(spanW * 0.35));
    const padY = Math.min(360, Math.round(spanH * 0.35));
    const wantLogW = spanW + padX * 2;
    const wantLogH = spanH + padY * 2;
    const rawPhysW = Math.max(1, Math.round(wantLogW * dpr));
    const rawPhysH = Math.max(1, Math.round(wantLogH * dpr));
    const clampScale = Math.min(1, 3072 / Math.max(rawPhysW, rawPhysH));
    const physW = Math.max(1, Math.round(rawPhysW * clampScale));
    const physH = Math.max(1, Math.round(rawPhysH * clampScale));
    const effScalePx = dpr * clampScale;
    const logW = physW / effScalePx;
    const logH = physH / effScalePx;

    if (vectorCacheCanvas.width !== physW || vectorCacheCanvas.height !== physH) {
      vectorCacheCanvas.width = physW;
      vectorCacheCanvas.height = physH;
    }

    const vcHalfCW = logW * 0.5;
    const vcHalfCH = logH * 0.5;
    const vcWorldMinX = camX - vcHalfCW / camS;
    const vcWorldMaxX = camX + vcHalfCW / camS;
    const vcWorldMinY = camY - vcHalfCH / camS;
    const vcWorldMaxY = camY + vcHalfCH / camS;

    vectorCacheCtx.save();
    vectorCacheCtx.setTransform(1, 0, 0, 1, 0, 0);
    vectorCacheCtx.clearRect(0, 0, physW, physH);
    vectorCacheCtx.setTransform(effScalePx, 0, 0, effScalePx, 0, 0);

    drawVectorElementsToContext(vectorCacheCtx, {
      theme,
      halfCW: vcHalfCW,
      halfCH: vcHalfCH,
      camX,
      camY,
      camS,
      viewMinX: vcWorldMinX - cullMargin,
      viewMaxX: vcWorldMaxX + cullMargin,
      viewMinY: vcWorldMinY - cullMargin,
      viewMaxY: vcWorldMaxY + cullMargin,
      fastMode,
      excludeSelection,
      onlySelection: false,
      entriesOverride: null,
      includeTracePreview: true
    });

    vectorCacheCtx.restore();

    const padWorld = Math.max(0.02, (baseLineWidth + 12) / camS);
    const docBoundsFit =
      geomCache.docMinX === Infinity ||
      (geomCache.docMinX - padWorld >= vcWorldMinX &&
        geomCache.docMaxX + padWorld <= vcWorldMaxX &&
        geomCache.docMinY - padWorld >= vcWorldMinY &&
        geomCache.docMaxY + padWorld <= vcWorldMaxY);

    vc.valid = true;
    vc.dirty = false;
    vc.camX = camX;
    vc.camY = camY;
    vc.camScale = camS;
    vc.dpr = dpr;
    vc.width = physW;
    vc.height = physH;
    vc.logicalW = logW;
    vc.logicalH = logH;
    vc.worldMinX = vcWorldMinX;
    vc.worldMinY = vcWorldMinY;
    vc.worldMaxX = vcWorldMaxX;
    vc.worldMaxY = vcWorldMaxY;
    vc.docFullyCached = docBoundsFit && !traceSig;
    vc.excludeSelection = excludeSelection;
    vc.selectionSetVersion = selectionSetVersion;
    vc.fastQuality = fastMode;
    vc.themeKey = themeKey;
    vc.milScale = milScale;
    vc.dropCanvas = dropCanvas;
    vc.lineWidthPx = baseLineWidth;
    vc.fontMult = effFontMult;
    vc.traceSig = traceSig;
    if (debugPerf.enabled) {
      debugPerf.vecBakes++;
      debugPerf.lastVecBakeMs = performance.now() - perfT0;
      debugPerf.vecLastHit = false;
    }
  }

  function blitVectorCache(targetCtx) {
    if (!vectorCache.valid) return;
    const vc = vectorCache;
    const halfCW = canvasW * 0.5;
    const halfCH = canvasH * 0.5;
    const camX = state.cam.x;
    const camY = state.cam.y;
    const camS = state.cam.scale;
    const dx = halfCW + (vc.worldMinX - camX) * camS;
    const dy = halfCH + (vc.worldMinY - camY) * camS;
    const dw = (vc.worldMaxX - vc.worldMinX) * camS;
    const dh = (vc.worldMaxY - vc.worldMinY) * camS;
    targetCtx.drawImage(vectorCacheCanvas, dx, dy, dw, dh);
  }

  function ensureActiveDragCache(mode, theme, shiftX, shiftY, fastMode = true) {
    const milScale = getActiveMilUnitScale();
    const dropCanvas = getPreviewDropCanvas();
    const themeKey = getVectorThemeKey(theme);
    const camS = state.cam.scale;
    const { halfW: halfCW, halfH: halfCH } = getViewSpanHalfExtents();
    const baseLineWidth = getEffectiveLineWidth(state.doc.header);
    const effFontMult = getTextFontMult(state.doc.header);
    const cullMargin = Math.max(0.02, (baseLineWidth + 6) / camS);
    const viewMinX = state.cam.x - halfCW / camS - cullMargin;
    const viewMaxX = state.cam.x + halfCW / camS + cullMargin;
    const viewMinY = state.cam.y - halfCH / camS - cullMargin;
    const viewMaxY = state.cam.y + halfCH / camS + cullMargin;

    const ad = activeDragCache;
    let valid =
      ad.valid &&
      !ad.dirty &&
      ad.dpr === dpr &&
      ad.themeKey === themeKey &&
      ad.milScale === milScale &&
      ad.dropCanvas === dropCanvas &&
      ad.lineWidthPx === baseLineWidth &&
      ad.fontMult === effFontMult &&
      ad.selectionSetVersion === selectionSetVersion &&
      (fastMode || !ad.fastQuality);

    if (valid) {
      const scaleRatio = camS / ad.camScale;
      if (zoomInteractive) {
        if (scaleRatio < 0.45 || scaleRatio > 2.2) {
          valid = false;
        }
      } else if (Math.abs(camS - ad.camScale) > 1e-6 * camS) {
        valid = false;
      }
    }

    if (valid && !ad.selFullyCached) {
      if (mode === 'move') {
        if (
          (ad.selMinX < ad.worldMinX && viewMinX - shiftX < ad.worldMinX) ||
          (ad.selMaxX > ad.worldMaxX && viewMaxX - shiftX > ad.worldMaxX) ||
          (ad.selMinY < ad.worldMinY && viewMinY - shiftY < ad.worldMinY) ||
          (ad.selMaxY > ad.worldMaxY && viewMaxY - shiftY > ad.worldMaxY)
        ) {
          valid = false;
        }
      } else if (
        (ad.selMinX < ad.worldMinX && viewMinX < ad.worldMinX) ||
        (ad.selMaxX > ad.worldMaxX && viewMaxX > ad.worldMaxX) ||
        (ad.selMinY < ad.worldMinY && viewMinY < ad.worldMinY) ||
        (ad.selMaxY > ad.worldMaxY && viewMaxY > ad.worldMaxY)
      ) {
        valid = false;
      }
    }

    if (valid) {
      debugPerf.selLastHit = true;
      return;
    }

    const perfT0 = debugPerf.enabled ? performance.now() : 0;
    const selBounds = (state.drag && state.drag.origBounds) || getCachedSelectionBounds();
    const centerCamX = mode === 'move' ? state.cam.x - shiftX : state.cam.x;
    const centerCamY = mode === 'move' ? state.cam.y - shiftY : state.cam.y;

    const spanW = halfCW * 2;
    const spanH = halfCH * 2;
    const padX = Math.min(360, Math.round(spanW * 0.35));
    const padY = Math.min(360, Math.round(spanH * 0.35));
    const wantLogW = spanW + padX * 2;
    const wantLogH = spanH + padY * 2;
    const rawPhysW = Math.max(1, Math.round(wantLogW * dpr));
    const rawPhysH = Math.max(1, Math.round(wantLogH * dpr));
    const clampScale = Math.min(1, 3072 / Math.max(rawPhysW, rawPhysH));
    const physW = Math.max(1, Math.round(rawPhysW * clampScale));
    const physH = Math.max(1, Math.round(rawPhysH * clampScale));
    const effScalePx = dpr * clampScale;
    const logW = physW / effScalePx;
    const logH = physH / effScalePx;

    if (activeDragCanvas.width !== physW || activeDragCanvas.height !== physH) {
      activeDragCanvas.width = physW;
      activeDragCanvas.height = physH;
    }

    const adHalfCW = logW * 0.5;
    const adHalfCH = logH * 0.5;
    const adWorldMinX = centerCamX - adHalfCW / camS;
    const adWorldMaxX = centerCamX + adHalfCW / camS;
    const adWorldMinY = centerCamY - adHalfCH / camS;
    const adWorldMaxY = centerCamY + adHalfCH / camS;

    const movingEntries = getCachedSelectedEntries().filter(({ item }) => !isLayerLocked(item.layer));
    const useDirectEntries = movingEntries.length > 0 && movingEntries.length <= 250;

    activeDragCtx.save();
    activeDragCtx.setTransform(1, 0, 0, 1, 0, 0);
    activeDragCtx.clearRect(0, 0, physW, physH);

    if (movingEntries.length > 0) {
      activeDragCtx.setTransform(effScalePx, 0, 0, effScalePx, 0, 0);
      drawVectorElementsToContext(activeDragCtx, {
        theme,
        halfCW: adHalfCW,
        halfCH: adHalfCH,
        camX: centerCamX,
        camY: centerCamY,
        camS,
        viewMinX: adWorldMinX - cullMargin,
        viewMaxX: adWorldMaxX + cullMargin,
        viewMinY: adWorldMinY - cullMargin,
        viewMaxY: adWorldMaxY + cullMargin,
        fastMode,
        excludeSelection: false,
        onlySelection: !useDirectEntries,
        entriesOverride: useDirectEntries ? movingEntries : null,
        includeTracePreview: false
      });
    }

    activeDragCtx.restore();

    const sMinX = selBounds ? selBounds.minX : Infinity;
    const sMinY = selBounds ? selBounds.minY : Infinity;
    const sMaxX = selBounds ? selBounds.maxX : -Infinity;
    const sMaxY = selBounds ? selBounds.maxY : -Infinity;
    const padWorld = Math.max(0.02, (baseLineWidth + 12) / camS);

    ad.valid = true;
    ad.dirty = false;
    ad.mode = mode;
    ad.camX = centerCamX;
    ad.camY = centerCamY;
    ad.camScale = camS;
    ad.dpr = dpr;
    ad.width = physW;
    ad.height = physH;
    ad.logicalW = logW;
    ad.logicalH = logH;
    ad.worldMinX = adWorldMinX;
    ad.worldMinY = adWorldMinY;
    ad.worldMaxX = adWorldMaxX;
    ad.worldMaxY = adWorldMaxY;
    ad.selMinX = sMinX;
    ad.selMinY = sMinY;
    ad.selMaxX = sMaxX;
    ad.selMaxY = sMaxY;
    ad.selFullyCached = !selBounds || (sMinX - padWorld >= adWorldMinX && sMaxX + padWorld <= adWorldMaxX && sMinY - padWorld >= adWorldMinY && sMaxY + padWorld <= adWorldMaxY);
    ad.selectionSetVersion = selectionSetVersion;
    ad.fastQuality = fastMode;
    ad.themeKey = themeKey;
    ad.milScale = milScale;
    ad.dropCanvas = dropCanvas;
    ad.lineWidthPx = baseLineWidth;
    ad.fontMult = effFontMult;
    if (debugPerf.enabled) {
      debugPerf.selBakes++;
      debugPerf.lastSelBakeMs = performance.now() - perfT0;
      debugPerf.selLastHit = false;
    }
  }

  function blitActiveDragCache(targetCtx, dx = 0, dy = 0) {
    if (!activeDragCache.valid) return;
    const ad = activeDragCache;
    const halfCW = canvasW * 0.5;
    const halfCH = canvasH * 0.5;
    const camX = state.cam.x;
    const camY = state.cam.y;
    const camS = state.cam.scale;
    const rx = halfCW + (ad.worldMinX + dx - camX) * camS;
    const ry = halfCH + (ad.worldMinY + dy - camY) * camS;
    const rw = (ad.worldMaxX - ad.worldMinX) * camS;
    const rh = (ad.worldMaxY - ad.worldMinY) * camS;
    targetCtx.drawImage(activeDragCanvas, rx, ry, rw, rh);
  }

  function renderActiveDragLayer(targetCtx, theme) {
    const d = state.drag;
    if (!d) return;

    const halfCW = canvasW * 0.5;
    const halfCH = canvasH * 0.5;
    const camX = state.cam.x;
    const camY = state.cam.y;
    const camS = state.cam.scale;
    const baseLineWidth = getEffectiveLineWidth(state.doc.header);
    const cullMargin = Math.max(0.02, (baseLineWidth + 6) / camS);

    if (d.type === 'vertex') {
      drawVectorElementsToContext(targetCtx, {
        theme,
        halfCW,
        halfCH,
        camX,
        camY,
        camS,
        viewMinX: camX - halfCW / camS - cullMargin,
        viewMaxX: camX + halfCW / camS + cullMargin,
        viewMinY: camY - halfCH / camS - cullMargin,
        viewMaxY: camY + halfCH / camS + cullMargin,
        fastMode: true,
        excludeSelection: false,
        onlySelection: false,
        entriesOverride: [{ kind: d.kind, item: d.item }],
        includeTracePreview: false
      });
      return;
    }

    if (d.type === 'scale' && d.entries.length <= 600) {
      drawVectorElementsToContext(targetCtx, {
        theme,
        halfCW,
        halfCH,
        camX,
        camY,
        camS,
        viewMinX: camX - halfCW / camS - cullMargin,
        viewMaxX: camX + halfCW / camS + cullMargin,
        viewMinY: camY - halfCH / camS - cullMargin,
        viewMaxY: camY + halfCH / camS + cullMargin,
        fastMode: true,
        excludeSelection: false,
        onlySelection: false,
        entriesOverride: d.entries,
        includeTracePreview: false
      });
      return;
    }

    if (d.type === 'move') {
      const dx = d.totalDx || 0;
      const dy = d.totalDy || 0;
      ensureActiveDragCache('move', theme, dx, dy, true);
      blitActiveDragCache(targetCtx, dx, dy);
      return;
    }

    if (d.type === 'rotate') {
      ensureActiveDragCache('rotate', theme, 0, 0, true);
      const ad = activeDragCache;
      const pivX = halfCW + (d.cx - camX) * camS;
      const pivY = halfCH + (d.cy - camY) * camS;
      const rx = halfCW + (ad.worldMinX - camX) * camS;
      const ry = halfCH + (ad.worldMinY - camY) * camS;
      const rw = (ad.worldMaxX - ad.worldMinX) * camS;
      const rh = (ad.worldMaxY - ad.worldMinY) * camS;
      targetCtx.save();
      targetCtx.translate(pivX, pivY);
      targetCtx.rotate(d.currAngle || 0);
      targetCtx.translate(-pivX, -pivY);
      targetCtx.drawImage(activeDragCanvas, rx, ry, rw, rh);
      targetCtx.restore();
      return;
    }

    if (d.type === 'scale') {
      ensureActiveDragCache('scale', theme, 0, 0, true);
      const ad = activeDragCache;
      const ax = halfCW + (d.anchor.x - camX) * camS;
      const ay = halfCH + (d.anchor.y - camY) * camS;
      const rx = halfCW + (ad.worldMinX - camX) * camS;
      const ry = halfCH + (ad.worldMinY - camY) * camS;
      const rw = (ad.worldMaxX - ad.worldMinX) * camS;
      const rh = (ad.worldMaxY - ad.worldMinY) * camS;
      targetCtx.save();
      targetCtx.translate(ax, ay);
      targetCtx.scale(d.currSx ?? 1, d.currSy ?? 1);
      targetCtx.translate(-ax, -ay);
      targetCtx.drawImage(activeDragCanvas, rx, ry, rw, rh);
      targetCtx.restore();
    }
  }

  function renderSceneToCache() {
    ctx = sceneCacheCtx;
    try {
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      withViewRotation(ctx, () => {
        const theme = getThemeColors();
        renderBackdropLayers(theme);

        // 5. Persistent 2-Layer Vector Caches (warm unselected background + persistent selection layer)
        const splitSel = hasUnlockedSelection();
        ensureVectorCache(theme, splitSel, false);
        blitVectorCache(ctx);
        if (splitSel) {
          ensureActiveDragCache('idle', theme, 0, 0, false);
          blitActiveDragCache(ctx, 0, 0);
        }

        // 6. Tank Sight HUD Widgets Overlay (rangefinder, turret, fov, gunReady, bulletType)
        renderHudWidgetsOverlay(theme);

        // 7. Selection Bounding Box & Handles
        renderSelectionOverlay();
      });

      ctx.restore();
    } finally {
      ctx = mainCtx;
    }
  }

  function renderSceneDirect() {
    const theme = getThemeColors();
    const activeDrag = isActiveShapeTransformDrag();
    const splitSel = activeDrag || hasUnlockedSelection();

    ctx = mainCtx;
    mainCtx.save();
    mainCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    withViewRotation(mainCtx, () => {
      renderBackdropLayers(theme);

      ensureVectorCache(theme, splitSel, true);
      blitVectorCache(mainCtx);

      if (activeDrag) {
        renderActiveDragLayer(mainCtx, theme);
      } else if (splitSel) {
        ensureActiveDragCache('idle', theme, 0, 0, true);
        blitActiveDragCache(mainCtx, 0, 0);
      }

      renderHudWidgetsOverlay(theme);
      renderSelectionOverlay();
    });
    renderToolPreview();

    mainCtx.restore();
  }

  function flushDebugPerfUI(ts) {
    if (!debugPerf.enabled || !elDebugWidget) return;

    if (debugPerf.fpsWindowStart === 0) {
      debugPerf.fpsWindowStart = ts;
    } else {
      const winMs = ts - debugPerf.fpsWindowStart;
      if (winMs >= 400) {
        debugPerf.fps = Math.round((debugPerf.fpsFrames * 1000) / winMs);
        debugPerf.fpsFrames = 0;
        debugPerf.fpsWindowStart = ts;
      }
    }

    debugPerf.lastUiFlush = ts;

    if (elDbgFps) {
      const fps = debugPerf.fps;
      elDbgFps.textContent = fps > 0 ? `${fps} FPS` : '-- FPS';
      elDbgFps.classList.toggle('warn', fps > 0 && fps < 55 && fps >= 30);
      elDbgFps.classList.toggle('low', fps > 0 && fps < 30);
    }
    if (elDbgPath) elDbgPath.textContent = debugPerf.renderPath;
    if (elDbgFrame) {
      elDbgFrame.textContent = `${debugPerf.lastRenderMs.toFixed(2)} ms (pk ${debugPerf.peakRenderMs.toFixed(1)})`;
      debugPerf.peakRenderMs = 0;
    }
    if (elDbgVecCache) {
      const tag = debugPerf.vecLastHit ? 'HIT' : `BAKE ${debugPerf.lastVecBakeMs.toFixed(1)}ms`;
      const cov = vectorCache.valid ? (vectorCache.docFullyCached ? 'full' : 'tile') : 'cold';
      elDbgVecCache.textContent = `${tag} · ${cov} (#${debugPerf.vecBakes})`;
    }
    if (elDbgSelCache) {
      if (hasUnlockedSelection()) {
        const tag = debugPerf.selLastHit ? 'HIT' : `BAKE ${debugPerf.lastSelBakeMs.toFixed(1)}ms`;
        elDbgSelCache.textContent = `${tag} (#${debugPerf.selBakes})`;
      } else {
        elDbgSelCache.textContent = 'Idle';
      }
    }
    if (elDbgPrims) {
      const d = state.doc;
      const total = d.lines.length + d.quads.length + d.circles.length + d.texts.length;
      elDbgPrims.textContent = `${total} (${state.selection.size} sel)`;
    }
    if (elDbgCanvas) {
      const dprStr = dpr % 1 ? dpr.toFixed(2) : dpr.toFixed(0);
      elDbgCanvas.textContent = `${canvas.width}×${canvas.height} @${dprStr}x`;
    }
    if (elDbgVram) {
      const pxTotal =
        canvas.width * canvas.height +
        sceneCacheCanvas.width * sceneCacheCanvas.height +
        vectorCacheCanvas.width * vectorCacheCanvas.height +
        activeDragCanvas.width * activeDragCanvas.height;
      elDbgVram.textContent = `${((pxTotal * 4) / 1048576).toFixed(1)} MB`;
    }
    if (elDbgHeapLabel && elDbgHeap) {
      const hasHeap = !!(typeof performance !== 'undefined' && performance.memory && Number.isFinite(performance.memory.usedJSHeapSize));
      elDbgHeapLabel.hidden = !hasHeap;
      elDbgHeap.hidden = !hasHeap;
      if (hasHeap) {
        const m = performance.memory;
        elDbgHeap.textContent = `${(m.usedJSHeapSize / 1048576).toFixed(1)} / ${(m.totalJSHeapSize / 1048576).toFixed(1)} MB`;
      }
    }
  }

  function render() {
    needsRender = false;
    const perfT0 = debugPerf.enabled ? performance.now() : 0;

    if (isDirectComposite()) {
      sceneCacheDirty = true;
      renderSceneDirect();
      if (debugPerf.enabled) {
        const elapsed = performance.now() - perfT0;
        debugPerf.lastRenderMs = elapsed;
        if (elapsed > debugPerf.peakRenderMs) debugPerf.peakRenderMs = elapsed;
        debugPerf.renderPath = 'Direct GPU';
      }
      return;
    }

    const wasSceneDirty = sceneCacheDirty;
    if (sceneCacheDirty) {
      renderSceneToCache();
      sceneCacheDirty = false;
    }

    mainCtx.save();
    mainCtx.setTransform(1, 0, 0, 1, 0, 0);
    mainCtx.drawImage(sceneCacheCanvas, 0, 0);
    mainCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 8. Live Tool Preview & Cursor Guides
    renderToolPreview();

    mainCtx.restore();

    if (debugPerf.enabled) {
      const elapsed = performance.now() - perfT0;
      debugPerf.lastRenderMs = elapsed;
      if (elapsed > debugPerf.peakRenderMs) debugPerf.peakRenderMs = elapsed;
      debugPerf.renderPath = wasSceneDirty ? 'Scene Rebuild' : 'Scene Blit';
    }
  }

  function drawGrid(theme) {
    const step = Math.max(0.001, state.options.gridStep || 0.025);
    let drawStep = step;
    while (drawStep * state.cam.scale < 14) drawStep *= 2;

    const halfCW = canvasW * 0.5;
    const halfCH = canvasH * 0.5;
    const { halfW: spanHalfW, halfH: spanHalfH } = getViewSpanHalfExtents();
    const camX = state.cam.x;
    const camY = state.cam.y;
    const camS = state.cam.scale;
    const tlX = camX - spanHalfW / camS;
    const brX = camX + spanHalfW / camS;
    const tlY = camY - spanHalfH / camS;
    const brY = camY + spanHalfH / camS;
    const startX = Math.floor(tlX / drawStep) * drawStep;
    const startY = Math.floor(tlY / drawStep) * drawStep;
    const minSy = halfCH - spanHalfH;
    const maxSy = halfCH + spanHalfH;
    const minSx = halfCW - spanHalfW;
    const maxSx = halfCW + spanHalfW;

    ctx.save();
    ctx.strokeStyle = theme.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let wx = startX; wx <= brX; wx += drawStep) {
      const sx = halfCW + (wx - camX) * camS;
      ctx.moveTo(sx, minSy);
      ctx.lineTo(sx, maxSy);
    }
    for (let wy = startY; wy <= brY; wy += drawStep) {
      const sy = halfCH + (wy - camY) * camS;
      ctx.moveTo(minSx, sy);
      ctx.lineTo(maxSx, sy);
    }
    ctx.stroke();

    const originX = halfCW + (0 - camX) * camS;
    const originY = halfCH + (0 - camY) * camS;
    ctx.strokeStyle = theme.axis;
    ctx.beginPath();
    ctx.moveTo(originX, minSy);
    ctx.lineTo(originX, maxSy);
    ctx.moveTo(minSx, originY);
    ctx.lineTo(maxSx, originY);
    ctx.stroke();
    ctx.restore();
  }

  function drawSymmetryGuides() {
    if (!state.options.mirrorX && !state.options.mirrorY) return;
    const origin = worldToScreen(0, 0);
    ctx.save();
    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.6)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    if (state.options.mirrorX) {
      ctx.moveTo(origin.x, 0);
      ctx.lineTo(origin.x, canvasH);
    }
    if (state.options.mirrorY) {
      ctx.moveTo(0, origin.y);
      ctx.lineTo(canvasW, origin.y);
    }
    ctx.stroke();
    ctx.restore();
  }

  function getEffectiveLineWidth(header = state.doc.header) {
    const r = header?.reticle;
    if (r && r.included && r.overridden) {
      return Math.max(1.0, 1.15 + Math.max(0, r.lineWidth || 0) * 1.4);
    }
    return Math.max(1.1, (header?.lineSizeMult || 1) * 1.4);
  }

  function getEffectiveFontMult(header = state.doc.header) {
    const r = header?.reticle;
    if (r && r.included && r.overridden) {
      return Math.max(0.1, r.fontSize || 0.7);
    }
    return Math.max(0.1, header?.fontSizeMult || 1);
  }

  function drawSingleBallisticScale(cfg, theme, activeMilScale, previewGunDropMrad, isMainScale = false, docHeader = state.doc.header, explicitDistances = null) {
    const h = docHeader || state.doc.header;
    const distances = Array.isArray(explicitDistances) ? explicitDistances : (cfg.distances || []);
    if (distances.length === 0) return;

    const speed = cfg.speed || state.rangePreview.speed || 935;
    const dragK = inferDragK(cfg.bulletType, speed);
    const stretch = (cfg.radialStretch ?? 1) * (cfg.distanceStretch ?? 1);
    const effFontMult = getEffectiveFontMult(state.doc.header);
    const effLineW = getEffectiveLineWidth(state.doc.header);

    if (cfg.radial) {
      const rr = cfg.radialRadius || [70, 1];
      const R = rr[1] ? rr[0] * activeMilScale : rr[0];
      const center = cfg.distancePos || [0, 0];
      const cx = center[0] || 0;
      const cy = center[1] || 0;
      const baseRad = ((cfg.radialAngle ?? 180) * Math.PI) / 180;
      const upward = cfg.drawUpward !== false;

      const deltaTheta = rr[1]
        ? (previewGunDropMrad * stretch) / Math.max(0.01, rr[0])
        : (previewGunDropMrad * activeMilScale * stretch) / Math.max(0.01, rr[0]);

      if (state.rangePreview.active && state.rangePreview.showGuides) {
        const sc = worldToScreen(cx, cy);
        ctx.save();
        ctx.setLineDash([4, 5]);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.32)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(sc.x, sc.y, Math.max(2, R * state.cam.scale), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      const textOff = cfg.textPos || [0.015, 0];
      const fontMult = cfg.fontSizeMult || effFontMult || 1;
      const fontPx = Math.max(8, 12.5 * fontMult * (state.cam.scale / BASE_SCALE));
      const radialColor = isMotionColorActive() ? MOTION_COLORS.radial : theme.reticle;

      ctx.save();
      ctx.strokeStyle = radialColor;
      ctx.fillStyle = radialColor;
      ctx.lineWidth = effLineW;
      ctx.font = `600 ${fontPx}px "Segoe UI", sans-serif`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = cfg.textAlign === 1 ? 'left' : cfg.textAlign === -1 ? 'right' : 'center';

      const mainW = cfg.crosshairDistHorSizeMain?.[0] ?? 0.014;
      const addW = cfg.crosshairDistHorSizeAdditional?.[0] ?? 0.007;

      for (const d of distances) {
        const dropM = computeBallisticDropMrad(d.dist, speed, dragK);
        const theta = rr[1]
          ? (dropM * stretch) / Math.max(0.01, rr[0])
          : (dropM * activeMilScale * stretch) / Math.max(0.01, rr[0]);
        const phi = upward
          ? baseRad - theta + deltaTheta
          : baseRad + theta - deltaTheta;

        const ux = Math.sin(phi);
        const uy = Math.cos(phi);
        const tx = -uy;
        const ty = ux;

        if (cfg.circleMode) {
          const dotWorldR = d.minor > 0
            ? d.minor * 0.5
            : (d.major > 0 ? 0.0025 : 0.002);
          const sp = worldToScreen(cx + ux * R, cy + uy * R);
          const rPx = Math.max(1.4, dotWorldR * state.cam.scale);
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, rPx, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          const tickLen = d.major > 0 ? Math.max(0.008, mainW) : Math.max(0.004, addW);
          const pA = worldToScreen(cx + ux * R, cy + uy * R);
          const pB = worldToScreen(cx + ux * (R + tickLen), cy + uy * (R + tickLen));
          ctx.beginPath();
          ctx.moveTo(pA.x, pA.y);
          ctx.lineTo(pB.x, pB.y);
          ctx.stroke();
        }

        if (d.major > 0) {
          const lx = cx + ux * (R + textOff[0]) + tx * (textOff[1] || 0);
          const ly = cy + uy * (R + textOff[0]) + ty * (textOff[1] || 0);
          const lp = worldToScreen(lx, ly);
          ctx.fillText(String(d.major), lp.x, lp.y);
        }
      }
      ctx.restore();
      return;
    }

    // Linear scale mode
    if (isMainScale && !state.options.showTicks) return;
    const mainSize = ((cfg.crosshairDistHorSizeMain?.[0] || h.crosshairDistHorSizeMain?.[0] || 0.03)) * state.cam.scale;
    const addSize = ((cfg.crosshairDistHorSizeAdditional?.[0] || h.crosshairDistHorSizeAdditional?.[0] || 0.005)) * state.cam.scale;
    const signY = h.applyCorrectionToGun === false ? 1 : -1;
    const gunShiftCanvas = previewGunDropMrad * activeMilScale * signY;
    const dStretch = cfg.distanceStretch ?? 1;
    const distScaleOffsetX = ((state.doc.header?.shotDistScaleOffset || 0) * 0.002);
    const linearColor = isMotionColorActive() ? MOTION_COLORS.vertical : theme.crosshair;

    ctx.save();
    ctx.strokeStyle = linearColor;
    ctx.fillStyle = linearColor;
    ctx.lineWidth = Math.max(1, effLineW * 0.85);
    const linFontPx = Math.max(8, 10 * effFontMult * (state.cam.scale / BASE_SCALE));
    ctx.font = `600 ${linFontPx}px "Segoe UI", sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';

    for (const d of distances) {
      const dropY = (computeBallisticDropMrad(d.dist, speed, dragK) * activeMilScale * dStretch) + gunShiftCanvas;
      const p = worldToScreen((cfg.distancePos?.[0] || 0) + distScaleOffsetX, dropY + (cfg.distancePos?.[1] || 0));
      const w = d.major > 0 ? mainSize : addSize;
      if (w > 0.5) {
        ctx.beginPath();
        ctx.moveTo(p.x - w, p.y);
        ctx.lineTo(p.x + w, p.y);
        ctx.stroke();
      }
      if (d.major > 0) {
        ctx.fillText(String(d.major), p.x + w + 4, p.y);
      }
    }
    ctx.restore();
  }

  function drawBallisticScales(theme) {
    const h = state.doc.header;
    const activeMilScale = getActiveMilUnitScale();
    const previewGunDropMrad = getPreviewDropMrad();

    if (state.doc.distances && state.doc.distances.length > 0 && (h.radial || state.options.showTicks)) {
      drawSingleBallisticScale(h, theme, activeMilScale, previewGunDropMrad, true, h, state.doc.distances);
    }

    if (state.doc.ballistics && state.doc.ballistics.length > 0) {
      for (const b of state.doc.ballistics) {
        drawSingleBallisticScale(b, theme, activeMilScale, previewGunDropMrad, false);
      }
    }

    if (state.rangePreview.active) {
      const effFontMult = getEffectiveFontMult(h);
      if (h.drawDistanceCorrection) {
        const dcp = h.distanceCorrectionPos || [-0.26, -0.05];
        const pos = worldToScreen(dcp[0], dcp[1]);
        const fontPx = Math.max(10, 13 * effFontMult * (state.cam.scale / BASE_SCALE));
        ctx.save();
        ctx.font = `600 ${fontPx}px "Segoe UI", sans-serif`;
        ctx.fillStyle = theme.reticle;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(`Distance: ${Math.round(state.rangePreview.distance)}`, pos.x, pos.y);
        ctx.restore();
      }

      const modernRfShown = !!(state.options.showHudOverlay && state.doc.hudWidgets?.rangefinder?.included && state.doc.hudWidgets?.rangefinder?.visible);
      if (!modernRfShown) {
        const simActive = state.hudSim.active;
        const simElapsed = simActive ? (performance.now() - state.hudSim.startTs) / 1000 : 0;
        const rfProg = simActive ? Math.min(1, simElapsed / state.hudSim.rfDuration) : 0.65;
        const rfOffX = Number.isFinite(h.rangefinderHorizontalOffset) ? h.rangefinderHorizontalOffset : 5;
        const rfOffY = Number.isFinite(h.rangefinderVerticalOffset) ? h.rangefinderVerticalOffset : 0.1;
        const rfX = rfOffX * activeMilScale;
        const rfY = h.rangefinderUseThousandth ? (-rfOffY * activeMilScale) : -rfOffY;
        const rfPos = worldToScreen(rfX, rfY);
        const rfScale = Number.isFinite(h.rangefinderTextScale) ? Math.max(0.1, h.rangefinderTextScale) : 0.7;
        const rfFontPx = Math.max(9, 15 * rfScale * effFontMult * (state.cam.scale / BASE_SCALE));
        const rfText = (simActive && rfProg < 1)
          ? 'RANGING...'
          : `${Math.round(state.rangePreview.distance)}`;
        const barW = Math.max(54, rfFontPx * 5.2);
        const barH = Math.max(4, Math.round(rfFontPx * 0.34));

        ctx.save();
        ctx.font = `600 ${rfFontPx}px "Segoe UI", sans-serif`;
        ctx.fillStyle = theme.reticle;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
        ctx.fillText(rfText, rfPos.x, rfPos.y - 2);

        ctx.fillStyle = rgbaToCss(h.rangefinderProgressBarColor2, 'rgba(255, 255, 255, 0.25)');
        ctx.fillRect(rfPos.x, rfPos.y, barW, barH);
        ctx.fillStyle = rgbaToCss(h.rangefinderProgressBarColor1, 'rgba(0, 255, 0, 0.25)');
        ctx.fillRect(rfPos.x, rfPos.y, barW * rfProg, barH);
        ctx.restore();
      }

      if (state.rangePreview.showGuides || state.hudSim.active) {
        const daOff = Array.isArray(h.detectAllyOffset) && h.detectAllyOffset.length >= 2 ? h.detectAllyOffset : [4, 0.05];
        const allyPos = worldToScreen((daOff[0] || 0) * activeMilScale, -(daOff[1] || 0));
        const allyScale = Number.isFinite(h.detectAllyTextScale) ? Math.max(0.1, h.detectAllyTextScale) : 0.7;
        const allyFontPx = Math.max(8, 13 * allyScale * effFontMult * (state.cam.scale / BASE_SCALE));
        ctx.save();
        ctx.font = `600 ${allyFontPx}px "Segoe UI", sans-serif`;
        ctx.fillStyle = 'rgba(56, 189, 248, 0.75)';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText('Ally', allyPos.x, allyPos.y);
        ctx.restore();
      }

      if (state.rangePreview.showGuides) {
        drawPreviewRadialGuides(activeMilScale);
      }
    }
  }

  function drawPreviewRadialGuides(activeMilScale) {
    const pivots = new Map();
    const visBase = isLayerVisible('base');
    const visDraw = isLayerVisible('draw');
    const scanArr = (kind, arr) => {
      for (let i = 0, len = arr.length; i < len; i++) {
        const item = arr[i];
        if (!item.moveRadial) continue;
        if (item.layer === 'base' ? !visBase : !visDraw) continue;
        const th = !!item.thousandth;
        const rc = Array.isArray(item.radialCenter) && item.radialCenter.length >= 2 ? item.radialCenter : [0, 0];
        const rcx = toCanvasUnit(rc[0], th, activeMilScale);
        const rcy = toCanvasUnit(rc[1], th, activeMilScale);
        const ref = getElementBaseRefCanvas(kind, item, activeMilScale);
        const rad = Math.hypot(ref.x - rcx, ref.y - rcy);
        const key = `${rcx.toFixed(4)},${rcy.toFixed(4)}`;
        if (!pivots.has(key)) pivots.set(key, { x: rcx, y: rcy, radii: [], minY: ref.y, maxY: ref.y, trackX: ref.x, count: 0 });
        const pv = pivots.get(key);
        if (rad > 0.02) pv.radii.push(rad);
        pv.minY = Math.min(pv.minY, ref.y);
        pv.maxY = Math.max(pv.maxY, ref.y);
        pv.trackX = (pv.trackX * pv.count + ref.x) / (pv.count + 1);
        pv.count++;
      }
    };
    scanArr('quad', state.doc.quads);
    scanArr('line', state.doc.lines);
    scanArr('circle', state.doc.circles);
    scanArr('text', state.doc.texts);

    ctx.save();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 1;
    for (const p of pivots.values()) {
      let medianR = 0;
      if (p.radii.length > 0) {
        p.radii.sort((a, b) => a - b);
        medianR = p.radii[Math.floor(p.radii.length * 0.5)];
      }
      if (medianR > 2.5) {
        // Distant linear-scroll pivot: draw a compact vertical track near the elements instead of an offscreen circle
        const pTop = worldToScreen(p.trackX, p.minY - 0.02);
        const pBot = worldToScreen(p.trackX, p.maxY + 0.02);
        ctx.setLineDash([4, 5]);
        ctx.beginPath();
        ctx.moveTo(pTop.x, pTop.y);
        ctx.lineTo(pBot.x, pBot.y);
        ctx.stroke();
        ctx.setLineDash([]);
        continue;
      }
      const sp = worldToScreen(p.x, p.y);
      ctx.beginPath();
      ctx.moveTo(sp.x - 6, sp.y); ctx.lineTo(sp.x + 6, sp.y);
      ctx.moveTo(sp.x, sp.y - 6); ctx.lineTo(sp.x, sp.y + 6);
      ctx.stroke();
      if (medianR > 0) {
        ctx.setLineDash([4, 5]);
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, medianR * state.cam.scale, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    ctx.restore();
  }

  function drawCentralSightOverlay(theme) {
    const h = state.doc.header;
    const origin = worldToScreen(0, 0);
    const maskR = 0.6 * state.cam.scale;

    if (!(state.doc.hasSynthesizedStatic && isLayerVisible('base'))) {
      const staticColor = isMotionColorActive()
        ? MOTION_COLORS.static
        : (state.options.colorLayers ? LAYER_COLORS.base : theme.crosshair);
      ctx.save();
      ctx.strokeStyle = staticColor;
      ctx.fillStyle = staticColor;
      ctx.lineWidth = Math.max(1, getEffectiveLineWidth(h) * 0.85);

      if (h.drawCentralLineVert) {
        ctx.beginPath();
        ctx.moveTo(origin.x, origin.y - maskR);
        ctx.lineTo(origin.x, origin.y + maskR);
        ctx.stroke();
      }
      if (h.drawCentralLineHorz) {
        ctx.beginPath();
        ctx.moveTo(origin.x - maskR, origin.y);
        ctx.lineTo(origin.x + maskR, origin.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    drawBallisticScales(theme);
  }

  // =========================================================================
  // Tank Sight HUD Preset Backdrop & Live 1920x1080 Widget Overlay
  // =========================================================================
  function hudToWorld(hx, hy) {
    return {
      x: ((hx ?? 960) - 960) / 1080,
      y: ((hy ?? 540) - 540) / 1080
    };
  }

  function worldToHud(wx, wy) {
    return {
      x: 960 + wx * 1080,
      y: 540 + wy * 1080
    };
  }

  function rgbaToCss(c, fallback = 'rgba(0, 255, 60, 1)') {
    if (!c || typeof c !== 'object') return fallback;
    const r = Math.max(0, Math.min(255, Math.round(c.r ?? 0)));
    const g = Math.max(0, Math.min(255, Math.round(c.g ?? 0)));
    const b = Math.max(0, Math.min(255, Math.round(c.b ?? 0)));
    const a = Math.max(0, Math.min(255, Math.round(c.a ?? 255))) / 255;
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  }

  function getHudColorKeyMap(widgetName, colorMode) {
    const mode = (colorMode === 'light' || colorMode === 'nvg' || colorMode === 'thermal') ? colorMode : 'day';
    const isTextBg = widgetName === 'rangefinder' || widgetName === 'bulletType';
    if (isTextBg) {
      if (mode === 'light') return { fg: 'lightTextColor', bg: 'lightBgColor' };
      if (mode === 'nvg') return { fg: 'nightVisionTextColor', bg: 'nightVisionBgColor' };
      if (mode === 'thermal') return { fg: 'thermalTextColor', bg: 'thermalBgColor' };
      return { fg: 'textColor', bg: 'bgColor' };
    }
    if (mode === 'light') return { fg: 'lightColor', bg: null };
    if (mode === 'nvg') return { fg: 'nvColor', bg: null };
    if (mode === 'thermal') return { fg: 'thermalColor', bg: null };
    return { fg: 'color', bg: null };
  }

  function resolveHudWidgetColorsForRender(widgetName, w) {
    const pMode = state.previewMode;
    const mode = (pMode === 'light' || pMode === 'nvg' || pMode === 'thermal') ? pMode : 'day';
    const keys = getHudColorKeyMap(widgetName, mode);
    const fgObj = w[keys.fg] || { r: 0, g: 255, b: 60, a: 255 };
    const bgObj = keys.bg ? (w[keys.bg] || { r: 0, g: 0, b: 0, a: 0 }) : { r: 0, g: 0, b: 0, a: 0 };

    let fgCss = rgbaToCss(fgObj);
    if (isMotionColorActive()) {
      fgCss = MOTION_COLORS.static;
    } else if (pMode === 'blueprint' && (fgObj.r + fgObj.g + fgObj.b) < 75 && fgObj.a > 100) {
      fgCss = '#cbd5e1';
    }
    const bgCss = rgbaToCss(bgObj, 'rgba(0,0,0,0)');
    return { fgCss, bgCss, fgAlpha: fgObj.a ?? 255, bgAlpha: bgObj.a ?? 0 };
  }

  function getShellDisplayLabel(isShort) {
    const key = state.rangePreview.shellKey || 'auto';
    if (key.startsWith('doc_bullet:')) {
      const idx = parseInt(key.split(':')[1], 10);
      const bt = state.doc.ballistics?.[idx]?.bulletType || 'apcbc_tank';
      const lbt = bt.toLowerCase();
      if (lbt.includes('apds_fs')) return isShort ? 'APFSDS' : 'DM53 (APFSDS)';
      if (lbt.includes('apds')) return isShort ? 'APDS' : 'L28A1 (APDS)';
      if (lbt.includes('apcr')) return isShort ? 'APCR' : 'PzGr 40/42 (APCR)';
      if (lbt.includes('apcbc')) return isShort ? 'APCBC' : 'PzGr 39/42 (APCBC)';
      if (lbt.includes('aphe')) return isShort ? 'APHE' : 'PzGr 39 (APHE)';
      if (lbt.includes('heat')) return isShort ? 'HEATFS' : 'M456 (HEATFS)';
      if (lbt.includes('he_')) return isShort ? 'HE' : 'Sprgr. 42 (HE)';
      if (lbt.includes('smoke')) return isShort ? 'SMK' : 'NbGr. (Smoke)';
      return isShort ? 'AP' : bt;
    }
    const map = {
      panther_apcbc: isShort ? 'APCBC' : 'PzGr 39/42 (APCBC)',
      tiger_aphe: isShort ? 'APHEBC' : 'PzGr 39 (APHEBC)',
      he_700: isShort ? 'HE' : 'HE-Frag',
      apcr_1120: isShort ? 'APCR' : 'PzGr 40 (APCR)',
      apfsds_1650: isShort ? 'APFSDS' : 'DM53 (APFSDS)'
    };
    return map[key] || (isShort ? 'APFSDS' : 'M829A2 (APFSDS)');
  }

  function renderHudBackdrop(theme) {
    const h = state.doc.header;
    const bDoc = state.hudBackdrop.doc;
    const effLineW = getEffectiveLineWidth(h);
    const effFontMult = getEffectiveFontMult(h);
    const staticColor = isMotionColorActive() ? MOTION_COLORS.static : theme.crosshair;
    const reticleColor = isMotionColorActive() ? MOTION_COLORS.static : theme.reticle;
    const dropMrad = getPreviewDropMrad();
    const dropCanvas = getPreviewDropCanvas();
    const distOffX = (h.shotDistScaleOffset || 0) * 0.002;
    const signY = h.applyCorrectionToGun === false ? 1 : -1;
    const gunShiftY = dropCanvas * signY;

    ctx.save();
    ctx.shadowBlur = 0;

    if (bDoc) {
      const bh = bDoc.header || {};
      const tMode = bh.thousandthMode || 'ussr';
      const baseMil = tMode === 'nato' ? MIL_TO_UNIT * (6000 / 6400) : tMode === 'real' ? MIL_TO_UNIT * (6000 / 6283.1853) : MIL_TO_UNIT;
      const bMilScale = baseMil * (state.rangePreview.active ? (state.rangePreview.zoomMult || 1) : 1);
      const origin = worldToScreen(0, 0);
      const maskR = 0.6 * state.cam.scale;

      ctx.strokeStyle = staticColor;
      ctx.fillStyle = staticColor;
      ctx.lineWidth = Math.max(1, effLineW * 0.85);
      if (bh.drawCentralLineVert) {
        ctx.beginPath();
        ctx.moveTo(origin.x, origin.y - maskR);
        ctx.lineTo(origin.x, origin.y + maskR);
        ctx.stroke();
      }
      if (bh.drawCentralLineHorz) {
        ctx.beginPath();
        ctx.moveTo(origin.x - maskR, origin.y);
        ctx.lineTo(origin.x + maskR, origin.y);
        ctx.stroke();
      }

      if (bDoc.distances && bDoc.distances.length > 0 && (bh.radial || state.options.showTicks)) {
        drawSingleBallisticScale(bh, theme, bMilScale, dropMrad, true, bh, bDoc.distances);
      }
      if (bDoc.ballistics && bDoc.ballistics.length > 0) {
        for (const b of bDoc.ballistics) {
          drawSingleBallisticScale(b, theme, bMilScale, dropMrad, false, bh);
        }
      }

      const itemStyle = (item) => (isMotionColorActive() ? MOTION_COLORS[getElementMotionType(item)] : reticleColor);

      for (const q of bDoc.quads) {
        const sc = q.thousandth ? bMilScale : 1;
        const xf = getElementRadialTransform('quad', q, bMilScale, dropCanvas);
        const pts = [q.tl, q.tr, q.br, q.bl];
        ctx.fillStyle = itemStyle(q);
        ctx.beginPath();
        for (let k = 0; k < 4; k++) {
          let px = pts[k].x * sc, py = pts[k].y * sc;
          if (xf.totalRad) {
            const r = rotatePointCCW(px, py, xf.rcx, xf.rcy, xf.totalRad);
            px = r.x; py = r.y;
          }
          py += xf.shiftY;
          const sp = worldToScreen(px, py);
          if (k === 0) ctx.moveTo(sp.x, sp.y);
          else ctx.lineTo(sp.x, sp.y);
        }
        ctx.closePath();
        ctx.fill();
      }

      ctx.lineWidth = effLineW;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const l of bDoc.lines) {
        const sc = l.thousandth ? bMilScale : 1;
        const xf = getElementRadialTransform('line', l, bMilScale, dropCanvas);
        let x1 = l.x1 * sc, y1 = l.y1 * sc;
        let x2 = l.x2 * sc, y2 = l.y2 * sc;
        if (xf.totalRad) {
          const p1 = rotatePointCCW(x1, y1, xf.rcx, xf.rcy, xf.totalRad);
          const p2 = rotatePointCCW(x2, y2, xf.rcx, xf.rcy, xf.totalRad);
          x1 = p1.x; y1 = p1.y;
          x2 = p2.x; y2 = p2.y;
        }
        const sp1 = worldToScreen(x1, y1 + xf.shiftY);
        const sp2 = worldToScreen(x2, y2 + xf.shiftY);
        ctx.strokeStyle = itemStyle(l);
        ctx.beginPath();
        ctx.moveTo(sp1.x, sp1.y);
        ctx.lineTo(sp2.x, sp2.y);
        ctx.stroke();
      }

      for (const c of bDoc.circles) {
        const th = !!c.thousandth;
        const xf = getElementRadialTransform('circle', c, bMilScale, dropCanvas);
        let wx = toCanvasUnit(c.x, th, bMilScale);
        let wy = toCanvasUnit(c.y, th, bMilScale);
        if (xf.totalRad) {
          const p = rotatePointCCW(wx, wy, xf.rcx, xf.rcy, xf.totalRad);
          wx = p.x; wy = p.y;
        }
        wy += xf.shiftY;
        const center = worldToScreen(wx, wy);
        const rPx = Math.max(0.5, toCanvasUnit(c.diameter / 2, th, bMilScale) * state.cam.scale);
        const sRad = ((c.startAngle - 90) * Math.PI) / 180 - xf.totalRad;
        const eRad = ((c.endAngle - 90) * Math.PI) / 180 - xf.totalRad;
        ctx.beginPath();
        if (Math.abs((c.endAngle - c.startAngle) % 360) < 0.01 && Math.abs(c.endAngle - c.startAngle) >= 359.9) {
          ctx.arc(center.x, center.y, rPx, 0, Math.PI * 2);
        } else {
          ctx.arc(center.x, center.y, rPx, sRad, eRad);
        }
        ctx.strokeStyle = itemStyle(c);
        ctx.lineWidth = Math.max(1, (c.size || 1.5) * Math.max(0.75, effLineW * 0.7));
        ctx.stroke();
      }

      for (const t of bDoc.texts) {
        if (isSoloWtCircleText(t)) {
          const dc = getWtTextCircleWorld(t, bMilScale, dropCanvas, effFontMult);
          const sp = worldToScreen(dc.cx, dc.cy);
          const rPx = Math.max(0.45, dc.r * state.cam.scale);
          const col = (!isMotionColorActive() && !state.options.colorLayers && t.color)
            ? (formatRgbaCache(t.color) || itemStyle(t))
            : itemStyle(t);
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, rPx, 0, Math.PI * 2);
          ctx.fill();
          continue;
        }
        const th = !!t.thousandth;
        const xf = getElementRadialTransform('text', t, bMilScale, dropCanvas);
        let wx = toCanvasUnit(t.x, th, bMilScale);
        let wy = toCanvasUnit(t.y, th, bMilScale);
        if (xf.totalRad) {
          const p = rotatePointCCW(wx, wy, xf.rcx, xf.rcy, xf.totalRad);
          wx = p.x; wy = p.y;
        }
        wy += xf.shiftY;
        const pos = worldToScreen(wx, wy);
        const fontPx = Math.max(4, (t.size || 1) * WT_TEXT_METRICS.SIZE_SCALE * effFontMult * state.cam.scale);
        ctx.font = `600 ${fontPx}px "Segoe UI", sans-serif`;
        ctx.textBaseline = 'middle';
        ctx.textAlign = t.align === 1 ? 'left' : t.align === -1 ? 'right' : 'center';
        ctx.fillStyle = (!isMotionColorActive() && !state.options.colorLayers && t.color)
          ? (formatRgbaCache(t.color) || itemStyle(t))
          : itemStyle(t);
        ctx.fillText(t.text || '', pos.x, pos.y);
      }

      ctx.restore();
      return;
    }

    // Built-in War Thunder reticle backdrop (Default_Sight / Standard / ariete)
    const preset = (h.crosshairPreset || '').toLowerCase();
    const zoomScale = state.rangePreview.active ? (state.rangePreview.zoomMult || 1) : 1;
    const drawSeg = (x1, y1, x2, y2) => {
      const a = worldToScreen(x1, y1);
      const b = worldToScreen(x2, y2);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    };
    const drawTxt = (txt, x, y, sizeMult = 0.65, align = 'center') => {
      const sp = worldToScreen(x, y);
      const fontPx = Math.max(8, 13 * sizeMult * effFontMult * (state.cam.scale / BASE_SCALE));
      ctx.font = `600 ${fontPx}px "Segoe UI", sans-serif`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = align;
      ctx.fillText(txt, sp.x, sp.y);
    };

    ctx.strokeStyle = reticleColor;
    ctx.fillStyle = reticleColor;
    ctx.lineWidth = Math.max(1, effLineW * 0.85);

    if (preset === 'ariete') {
      drawSeg(-0.011 * zoomScale, 0.013 * zoomScale, 0, 0);
      drawSeg(0, 0, 0.011 * zoomScale, 0.013 * zoomScale);
      drawSeg(-0.007 * zoomScale, 0.022 * zoomScale, 0, 0.012 * zoomScale);
      drawSeg(0, 0.012 * zoomScale, 0.007 * zoomScale, 0.022 * zoomScale);
      const oc = worldToScreen(0, 0);
      ctx.beginPath();
      ctx.arc(oc.x, oc.y, Math.max(2, 0.018 * zoomScale * state.cam.scale), 0, Math.PI * 2);
      ctx.stroke();

      drawSeg(-0.38, 0, -0.024 * zoomScale, 0);
      drawSeg(0.024 * zoomScale, 0, 0.38, 0);
      drawSeg(0, -0.34, 0, -0.024 * zoomScale);
      drawSeg(0, 0.032 * zoomScale, 0, 0.36);

      for (let mil = 4; mil <= 32; mil += 4) {
        const x = mil * 0.0095 * zoomScale;
        const isMaj = mil % 8 === 0;
        const th = (isMaj ? 0.015 : 0.008) * zoomScale;
        drawSeg(-x, 0, -x, th);
        drawSeg(x, 0, x, th);
        if (isMaj) {
          drawTxt(String(mil), -x, th + 0.016 * zoomScale, 0.65);
          drawTxt(String(mil), x, th + 0.016 * zoomScale, 0.65);
        }
      }

      ctx.strokeStyle = isMotionColorActive() ? MOTION_COLORS.vertical : reticleColor;
      ctx.fillStyle = isMotionColorActive() ? MOTION_COLORS.vertical : reticleColor;
      for (let hm = 4; hm <= 28; hm += 4) {
        const y = (hm * 0.0115 + 0.015) * zoomScale + gunShiftY;
        const isMaj = hm % 8 === 0 || hm === 4;
        const w = (isMaj ? 0.018 : 0.01) * zoomScale;
        drawSeg(distOffX - w, y, distOffX + w, y);
        drawTxt(String(hm), distOffX - w - 0.01, y, 0.62, 'right');
      }
    } else {
      // Standard War Thunder Tank Crosshair
      drawSeg(-0.48, 0, -0.008, 0);
      drawSeg(0.008, 0, 0.48, 0);
      drawSeg(-0.004, 0, 0.004, 0);
      drawSeg(0, -0.48, 0, -0.008);
      drawSeg(0, 0.008, 0, 0.48);
      drawSeg(0, -0.004, 0, 0.004);

      for (let mil = 4; mil <= 32; mil += 4) {
        const x = mil * 0.009 * zoomScale;
        const isMaj = mil % 8 === 0;
        const th = (isMaj ? 0.014 : 0.007) * zoomScale;
        drawSeg(-x, -th * 0.3, -x, th);
        drawSeg(x, -th * 0.3, x, th);
        if (isMaj) {
          drawTxt(String(mil), -x, th + 0.015 * zoomScale, 0.65);
          drawTxt(String(mil), x, th + 0.015 * zoomScale, 0.65);
        }
      }

      ctx.strokeStyle = isMotionColorActive() ? MOTION_COLORS.vertical : reticleColor;
      ctx.fillStyle = isMotionColorActive() ? MOTION_COLORS.vertical : reticleColor;
      const stdDists = [
        { dist: 200, major: 0 }, { dist: 400, major: 4 }, { dist: 600, major: 0 }, { dist: 800, major: 8 },
        { dist: 1000, major: 0 }, { dist: 1200, major: 12 }, { dist: 1400, major: 0 }, { dist: 1600, major: 16 },
        { dist: 1800, major: 0 }, { dist: 2000, major: 20 }, { dist: 2400, major: 24 }, { dist: 2800, major: 28 }
      ];
      for (const d of stdDists) {
        const y = ((d.dist / 2000) * 0.25) * zoomScale + gunShiftY;
        const isMaj = d.major > 0;
        const w = (isMaj ? 0.02 : 0.009) * zoomScale;
        drawSeg(distOffX - w, y, distOffX + w, y);
        if (isMaj) {
          drawTxt(String(d.major), distOffX - w - 0.01, y, 0.62, 'right');
        }
      }
    }

    ctx.restore();
  }

  function renderHudWidgetsOverlay(theme) {
    state.hudEditor.widgetScreenBoxes = {};
    if (!state.options.showHudOverlay) return;

    const widgets = state.doc.hudWidgets;
    if (!widgets) return;

    const hudPxScale = state.cam.scale / 1080;
    const now = performance.now();
    const simActive = state.hudSim.active;
    const simElapsed = simActive ? (now - state.hudSim.startTs) / 1000 : 0;
    const rfProg = simActive ? Math.min(1, simElapsed / state.hudSim.rfDuration) : 0;
    const reloadRem = simActive ? Math.max(0, state.hudSim.reloadDuration - simElapsed) : 0;

    ctx.save();
    ctx.shadowBlur = 0;

    // 1. FOV Brackets (zoom-responsive corner markers around center)
    const fovW = widgets.fov;
    if (fovW && fovW.included && fovW.visible) {
      const { fgCss } = resolveHudWidgetColorsForRender('fov', fovW);
      const zoom = state.rangePreview.active ? (state.rangePreview.zoomMult || 1) : 1;
      const bx = 0.28 / Math.sqrt(zoom);
      const by = 0.19 / Math.sqrt(zoom);
      const bl = 0.028;
      ctx.strokeStyle = fgCss;
      ctx.lineWidth = Math.max(1.3, 1.8 * hudPxScale);
      const corners = [
        [-bx, -by, 1, 1],
        [bx, -by, -1, 1],
        [-bx, by, 1, -1],
        [bx, by, -1, -1]
      ];
      ctx.beginPath();
      for (const [cx, cy, sxDir, syDir] of corners) {
        const p = worldToScreen(cx, cy);
        const hEnd = worldToScreen(cx + bl * sxDir, cy);
        const vEnd = worldToScreen(cx, cy + bl * syDir);
        ctx.moveTo(hEnd.x, hEnd.y);
        ctx.lineTo(p.x, p.y);
        ctx.lineTo(vEnd.x, vEnd.y);
      }
      ctx.stroke();
    }

    // 2. Turret Orientation Silhouette Indicator
    const turretW = widgets.turret;
    if (turretW && turretW.included && turretW.visible) {
      const pos = Array.isArray(turretW.position) ? turretW.position : [489.75, 726.75];
      const wp = hudToWorld(pos[0], pos[1]);
      const sp = worldToScreen(wp.x, wp.y);
      const { fgCss } = resolveHudWidgetColorsForRender('turret', turretW);
      const s = Math.max(0.35, hudPxScale);
      const hullW = 28 * s;
      const hullH = 44 * s;
      const trackW = 5 * s;

      ctx.strokeStyle = fgCss;
      ctx.lineWidth = Math.max(1.2, 1.6 * s);
      // Hull & Tracks
      ctx.strokeRect(sp.x - hullW * 0.5, sp.y - hullH * 0.5, hullW, hullH);
      ctx.strokeRect(sp.x - hullW * 0.5 - trackW, sp.y - hullH * 0.5, trackW, hullH);
      ctx.strokeRect(sp.x + hullW * 0.5, sp.y - hullH * 0.5, trackW, hullH);
      // Front hull chevron
      ctx.beginPath();
      ctx.moveTo(sp.x - hullW * 0.35, sp.y - hullH * 0.36);
      ctx.lineTo(sp.x, sp.y - hullH * 0.48);
      ctx.lineTo(sp.x + hullW * 0.35, sp.y - hullH * 0.36);
      // Turret ring & barrel
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(sp.x, sp.y + 3 * s, 10 * s, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(sp.x, sp.y - 7 * s);
      ctx.lineTo(sp.x, sp.y - hullH * 0.5 - 16 * s);
      ctx.stroke();

      state.hudEditor.widgetScreenBoxes.turret = {
        x: sp.x - hullW * 0.5 - trackW - 4,
        y: sp.y - hullH * 0.5 - 18 * s,
        w: hullW + trackW * 2 + 8,
        h: hullH + 22 * s,
        cx: sp.x,
        cy: sp.y
      };
    }

    // 3. Rangefinder Readout + Progress Bar
    const rfW = widgets.rangefinder;
    if (rfW && rfW.included && rfW.visible) {
      const pos = Array.isArray(rfW.position) ? rfW.position : [1024.5, 549.75];
      const wp = hudToWorld(pos[0], pos[1]);
      const sp = worldToScreen(wp.x, wp.y);
      const { fgCss, bgCss, bgAlpha } = resolveHudWidgetColorsForRender('rangefinder', rfW);
      const fontPx = Math.max(9, (rfW.textSize || 20) * hudPxScale);
      const fontFamily = rfW.font && rfW.font !== 'hud' ? rfW.font : '"Segoe UI", sans-serif';
      ctx.font = `700 ${fontPx}px ${fontFamily}`;

      const labelText = (simActive && rfProg < 1)
        ? 'RANGING...'
        : (state.rangePreview.active ? `${Math.round(state.rangePreview.distance)} m` : '1250 m');

      const tm = ctx.measureText(labelText);
      const padX = Math.max(4, fontPx * 0.35);
      const padY = Math.max(2, fontPx * 0.2);
      const barH = Math.max(3, fontPx * 0.22);
      const showBar = simActive || state.rangePreview.active || state.hudEditor.selectedWidget === 'rangefinder';
      const boxW = Math.max(54 * hudPxScale, tm.width + padX * 2);
      const boxH = fontPx + padY * 2 + (showBar ? barH + 3 : 0);
      const boxX = sp.x - boxW * 0.5;
      const boxY = sp.y - boxH * 0.5;

      if (bgAlpha > 0) {
        ctx.fillStyle = bgCss;
        ctx.fillRect(boxX, boxY, boxW, boxH);
      }

      ctx.fillStyle = fgCss;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(labelText, sp.x, boxY + padY + fontPx * 0.52);

      if (showBar) {
        const bx = boxX + padX * 0.5;
        const by = boxY + fontPx + padY + 2;
        const bw = boxW - padX;
        const pct = simActive ? rfProg : 0.68;
        const pbg = rfW.progressBackgroundColor;
        if (pbg && pbg.a > 0) {
          ctx.fillStyle = rgbaToCss(pbg);
          ctx.fillRect(bx, by, bw, barH);
        } else {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
          ctx.fillRect(bx, by, bw, barH);
        }
        ctx.fillStyle = rgbaToCss(rfW.progressColor, 'rgba(255, 255, 0, 1)');
        ctx.fillRect(bx, by, bw * pct, barH);
      }

      state.hudEditor.widgetScreenBoxes.rangefinder = { x: boxX, y: boxY, w: boxW, h: boxH, cx: sp.x, cy: sp.y };
    }

    // 4. GunReady Mark & Reload Countdown
    const readyW = widgets.gunReady;
    if (readyW && readyW.included && readyW.visible) {
      const pos = Array.isArray(readyW.position) ? readyW.position : [831, 549.75];
      const wp = hudToWorld(pos[0], pos[1]);
      const sp = worldToScreen(wp.x, wp.y);
      const { fgCss } = resolveHudWidgetColorsForRender('gunReady', readyW);
      const isReloading = simActive && reloadRem > 0;
      const drawColor = isReloading ? 'rgba(248, 113, 113, 0.96)' : fgCss;
      const fontPx = Math.max(9, (readyW.textSize || 20) * hudPxScale);
      const fontFamily = readyW.font && readyW.font !== 'hud' ? readyW.font : '"Segoe UI", sans-serif';
      ctx.font = `700 ${fontPx}px ${fontFamily}`;

      const showMark = readyW.gunReadyMarkVisible !== false;
      const showCd = readyW.gunReadyReloadCountdownVisible !== false;
      const cdText = showCd ? (isReloading ? `${reloadRem.toFixed(1)}s` : 'READY') : '';
      const tmW = cdText ? ctx.measureText(cdText).width : 0;
      const markSz = showMark ? Math.max(7, fontPx * 0.56) : 0;
      const gap = (showMark && showCd) ? Math.max(4, fontPx * 0.3) : 0;
      const contentW = Math.max(18, markSz + gap + tmW);
      const boxW = contentW + 10;
      const boxH = Math.max(18, fontPx + 6);
      const boxX = sp.x - boxW * 0.5;
      const boxY = sp.y - boxH * 0.5;

      let curX = sp.x - contentW * 0.5;
      if (showMark) {
        ctx.strokeStyle = drawColor;
        ctx.fillStyle = drawColor;
        ctx.lineWidth = Math.max(1.2, fontPx * 0.09);
        const mx = curX;
        const my = sp.y - markSz * 0.5;
        ctx.strokeRect(mx, my, markSz, markSz);
        if (!isReloading) {
          ctx.fillRect(mx + markSz * 0.25, my + markSz * 0.25, markSz * 0.5, markSz * 0.5);
        }
        curX += markSz + gap;
      }
      if (showCd && cdText) {
        ctx.fillStyle = drawColor;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(cdText, curX, sp.y + 0.5);
      }

      state.hudEditor.widgetScreenBoxes.gunReady = { x: boxX, y: boxY, w: boxW, h: boxH, cx: sp.x, cy: sp.y };
    }

    // 5. BulletType Readout
    const btW = widgets.bulletType;
    if (btW && btW.included && btW.visible) {
      const pos = Array.isArray(btW.position) ? btW.position : [483.75, 273.75];
      const wp = hudToWorld(pos[0], pos[1]);
      const sp = worldToScreen(wp.x, wp.y);
      const { fgCss, bgCss, bgAlpha } = resolveHudWidgetColorsForRender('bulletType', btW);
      const fontPx = Math.max(10, (btW.textSize || 30) * hudPxScale);
      const fontFamily = btW.font && btW.font !== 'hud' ? btW.font : '"Segoe UI", sans-serif';
      ctx.font = `700 ${fontPx}px ${fontFamily}`;

      const labelText = getShellDisplayLabel(!!btW.isShortName);
      const tm = ctx.measureText(labelText);
      const padX = Math.max(5, fontPx * 0.32);
      const padY = Math.max(2, fontPx * 0.16);
      const boxW = tm.width + padX * 2;
      const boxH = fontPx + padY * 2;
      const boxX = sp.x - boxW * 0.5;
      const boxY = sp.y - boxH * 0.5;

      if (bgAlpha > 0) {
        ctx.fillStyle = bgCss;
        ctx.fillRect(boxX, boxY, boxW, boxH);
      }
      ctx.fillStyle = fgCss;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(labelText, sp.x, sp.y + 0.5);

      state.hudEditor.widgetScreenBoxes.bulletType = { x: boxX, y: boxY, w: boxW, h: boxH, cx: sp.x, cy: sp.y };
    }

    // 6. Direct-Drag Edit Outlines, Coordinates & Snap Alignment Guides
    if (state.hudEditor.editOnCanvas) {
      const selName = state.hudEditor.selectedWidget;
      for (const [wName, box] of Object.entries(state.hudEditor.widgetScreenBoxes)) {
        const isSel = wName === selName;
        ctx.strokeStyle = isSel ? '#38bdf8' : 'rgba(148, 163, 184, 0.45)';
        ctx.lineWidth = isSel ? 1.4 : 1;
        ctx.setLineDash(isSel ? [4, 3] : [2, 3]);
        ctx.strokeRect(box.x - 3, box.y - 3, box.w + 6, box.h + 6);
        ctx.setLineDash([]);

        if (isSel) {
          const wObj = widgets[wName];
          const p = wObj?.position || [960, 540];
          const tag = `${wName} (${Math.round(p[0] * 100) / 100}, ${Math.round(p[1] * 100) / 100})`;
          ctx.font = '600 10.5px "Segoe UI", sans-serif';
          const tw = ctx.measureText(tag).width + 8;
          ctx.fillStyle = 'rgba(13, 14, 17, 0.88)';
          ctx.fillRect(box.x - 3, box.y - 20, tw, 15);
          ctx.fillStyle = '#38bdf8';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(tag, box.x + 1, box.y - 12.5);
        }
      }

      if (state.hudEditor.snapGuides && state.hudEditor.snapGuides.length > 0) {
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.78)';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        for (const g of state.hudEditor.snapGuides) {
          if (g.axis === 'x') {
            const sx = worldToScreen(hudToWorld(g.val, 540).x, 0).x;
            ctx.moveTo(sx, 0);
            ctx.lineTo(sx, canvasH);
          } else {
            const sy = worldToScreen(0, hudToWorld(960, g.val).y).y;
            ctx.moveTo(0, sy);
            ctx.lineTo(canvasW, sy);
          }
        }
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    ctx.restore();
  }

  function hitTestHudWidgetScreen(sx, sy) {
    if (!state.options.showHudOverlay || !state.hudEditor.editOnCanvas) return null;
    const st = screenToStage(sx, sy);
    const order = ['bulletType', 'gunReady', 'rangefinder', 'turret'];
    for (const name of order) {
      const box = state.hudEditor.widgetScreenBoxes[name];
      if (!box) continue;
      if (st.x >= box.x - 4 && st.x <= box.x + box.w + 4 && st.y >= box.y - 4 && st.y <= box.y + box.h + 4) {
        return name;
      }
    }
    return null;
  }

  function renderSelectionOverlay() {
    if (state.selection.size === 0) return;

    const d = state.drag;
    const activeTransform = isActiveShapeTransformDrag();
    const halfCW = canvasW * 0.5;
    const halfCH = canvasH * 0.5;
    const camX = state.cam.x;
    const camY = state.cam.y;
    const camS = state.cam.scale;

    let bounds = null;
    let selected = null;
    let rotPivotX = 0;
    let rotPivotY = 0;
    let rotAngle = 0;

    if (activeTransform) {
      if (d.type === 'move') {
        const b = d.origBounds || getCachedSelectionBounds();
        if (!b) return;
        const dx = d.totalDx || 0;
        const dy = d.totalDy || 0;
        bounds = {
          minX: b.minX + dx,
          minY: b.minY + dy,
          maxX: b.maxX + dx,
          maxY: b.maxY + dy
        };
      } else if (d.type === 'rotate') {
        bounds = d.origBounds || getCachedSelectionBounds();
        if (!bounds) return;
        rotPivotX = halfCW + (d.cx - camX) * camS;
        rotPivotY = halfCH + (d.cy - camY) * camS;
        rotAngle = d.currAngle || 0;
      } else if (d.type === 'scale') {
        if (d.entries.length <= 600) {
          bounds = getEntriesBoundsCanvas(d.entries);
        } else {
          const b = d.origBounds || getCachedSelectionBounds();
          if (!b) return;
          const sx = d.currSx ?? 1;
          const sy = d.currSy ?? 1;
          const x0 = d.anchor.x + (b.minX - d.anchor.x) * sx;
          const x1 = d.anchor.x + (b.maxX - d.anchor.x) * sx;
          const y0 = d.anchor.y + (b.minY - d.anchor.y) * sy;
          const y1 = d.anchor.y + (b.maxY - d.anchor.y) * sy;
          bounds = {
            minX: Math.min(x0, x1),
            maxX: Math.max(x0, x1),
            minY: Math.min(y0, y1),
            maxY: Math.max(y0, y1)
          };
        }
      } else if (d.type === 'vertex') {
        bounds = getShapeBoundsCanvas(d.kind, d.item);
        selected = [{ kind: d.kind, item: d.item }];
      }
    } else {
      selected = getCachedSelectedEntries();
      if (selected.length === 0) return;
      bounds = getCachedSelectionBounds();
    }

    if (!bounds) return;

    const tlX = halfCW + (bounds.minX - camX) * camS;
    const tlY = halfCH + (bounds.minY - camY) * camS;
    const brX = halfCW + (bounds.maxX - camX) * camS;
    const brY = halfCH + (bounds.maxY - camY) * camS;

    ctx.save();
    if (rotAngle !== 0) {
      ctx.translate(rotPivotX, rotPivotY);
      ctx.rotate(rotAngle);
      ctx.translate(-rotPivotX, -rotPivotY);
    }

    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(tlX, tlY, brX - tlX, brY - tlY);
    ctx.setLineDash([]);

    const topMidX = (tlX + brX) * 0.5;
    ctx.beginPath();
    ctx.moveTo(topMidX, tlY);
    ctx.lineTo(topMidX, tlY - 24);
    ctx.stroke();
    ctx.fillStyle = '#0d1014';
    ctx.beginPath();
    ctx.arc(topMidX, tlY - 24, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(tlX - 4, tlY - 4, 8, 8);
    ctx.fillRect(brX - 4, tlY - 4, 8, 8);
    ctx.fillRect(brX - 4, brY - 4, 8, 8);
    ctx.fillRect(tlX - 4, brY - 4, 8, 8);

    if (!activeTransform || d.type === 'vertex') {
      if (!selected) selected = getCachedSelectedEntries();
      const activeMilScale = getActiveMilUnitScale();

      // Draw pivot crosshair for selected moveRadial items (skip scan on huge >2000 selections)
      if (selected.length <= 2000) {
        for (let i = 0; i < selected.length; i++) {
          const { kind, item } = selected[i];
          if (!item.moveRadial) continue;
          const th = !!item.thousandth;
          const rc = Array.isArray(item.radialCenter) && item.radialCenter.length >= 2 ? item.radialCenter : [0, 0];
          const rcx = toCanvasUnit(rc[0], th, activeMilScale);
          const rcy = toCanvasUnit(rc[1], th, activeMilScale);
          const spx = halfCW + (rcx - camX) * camS;
          const spy = halfCH + (rcy - camY) * camS;
          const pts0 = getShapePointsCanvas(kind, item);
          const ref0 = pts0[0] || { x: rcx, y: rcy };
          const rpx0 = halfCW + (ref0.x - camX) * camS;
          const rpy0 = halfCH + (ref0.y - camY) * camS;
          if (Math.hypot(spx - rpx0, spy - rpy0) > 4000) {
            break;
          }
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(spx - 7, spy); ctx.lineTo(spx + 7, spy);
          ctx.moveTo(spx, spy - 7); ctx.lineTo(spx, spy + 7);
          ctx.stroke();
          if (selected.length === 1) {
            ctx.setLineDash([3, 3]);
            ctx.beginPath();
            ctx.moveTo(spx, spy);
            ctx.lineTo(rpx0, rpy0);
            ctx.stroke();
            ctx.setLineDash([]);
          }
          break;
        }
      }

      if (selected.length === 1) {
        const { kind, item } = selected[0];
        if (kind === 'line') {
          const pts = getShapePointsCanvas('line', item);
          for (let i = 0; i < 2; i++) {
            const px = halfCW + (pts[i].x - camX) * camS;
            const py = halfCH + (pts[i].y - camY) * camS;
            ctx.beginPath();
            ctx.arc(px, py, 5, 0, Math.PI * 2);
            ctx.fillStyle = '#38bdf8';
            ctx.fill();
            ctx.strokeStyle = '#0d1014';
            ctx.stroke();
          }
        } else if (kind === 'quad') {
          const pts = getShapePointsCanvas('quad', item);
          for (let i = 0; i < 4; i++) {
            const px = halfCW + (pts[i].x - camX) * camS;
            const py = halfCH + (pts[i].y - camY) * camS;
            ctx.beginPath();
            ctx.arc(px, py, 4.5, 0, Math.PI * 2);
            ctx.fillStyle = '#38bdf8';
            ctx.fill();
            ctx.strokeStyle = '#0d1014';
            ctx.stroke();
          }
        }
      }
    }

    ctx.restore();
  }

  function renderToolPreview() {
    withViewRotation(ctx, () => {
      ctx.save();

      if (state.pointer.inside && state.pointer.snapHit && state.tool !== 'select' && state.tool !== 'pan' && state.tool !== 'eraser' && state.tool !== 'hatchfill') {
        const sp = worldToScreen(state.pointer.snappedX, state.pointer.snappedY);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 5, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (state.drag && state.drag.type === 'marquee') {
        const a = worldToScreen(state.drag.startX, state.drag.startY);
        const b = worldToScreen(state.drag.currX, state.drag.currY);
        const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
        const w = Math.abs(b.x - a.x), h = Math.abs(b.y - a.y);
        ctx.fillStyle = 'rgba(245, 158, 11, 0.14)';
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 1;
        ctx.fillRect(x, y, w, h);
        ctx.strokeRect(x, y, w, h);
      }

      if (state.drag && state.drag.type === 'lasso' && state.drag.pts.length > 1) {
        ctx.fillStyle = 'rgba(245, 158, 11, 0.14)';
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 1.4;
        ctx.setLineDash([5, 3]);
        ctx.beginPath();
        state.drag.pts.forEach((pt, idx) => {
          const sp = worldToScreen(pt.x, pt.y);
          if (idx === 0) ctx.moveTo(sp.x, sp.y);
          else ctx.lineTo(sp.x, sp.y);
        });
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
      }

    if (state.tool === 'line') {
      const start = state.drag?.type === 'line' ? { x: state.drag.x1, y: state.drag.y1 } : state.pendingLineStart;
      const end = state.drag?.type === 'line' ? { x: state.drag.x2, y: state.drag.y2 } : (state.pendingLineStart ? { x: state.pointer.snappedX, y: state.pointer.snappedY } : null);
      if (start && end) {
        ctx.strokeStyle = '#34d399';
        ctx.lineWidth = 2;
        for (const { sx, sy } of getMirrorTransforms()) {
          const p1 = worldToScreen(start.x * sx, start.y * sy);
          const p2 = worldToScreen(end.x * sx, end.y * sy);
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.stroke();
        }
      }
    }

    if (state.drag && state.drag.type === 'freehand' && state.drag.points.length > 1) {
      ctx.strokeStyle = '#34d399';
      ctx.fillStyle = 'rgba(52, 211, 153, 0.22)';
      ctx.lineWidth = state.options.brushMode === 'quadRibbon'
        ? Math.max(2, state.options.brushWidth * state.cam.scale)
        : 2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const { sx, sy } of getMirrorTransforms()) {
        ctx.beginPath();
        state.drag.points.forEach((pt, idx) => {
          const sp = worldToScreen(pt.x * sx, pt.y * sy);
          if (idx === 0) ctx.moveTo(sp.x, sp.y);
          else ctx.lineTo(sp.x, sp.y);
        });
        if (state.options.brushMode === 'closedFill') {
          ctx.closePath();
          ctx.fill();
        }
        ctx.stroke();
      }
      if (state.options.brushStabilizer > 0.05 && state.drag.stabilizerPt) {
        const sPos = worldToScreen(state.drag.stabilizerPt.x, state.drag.stabilizerPt.y);
        const stPtr = screenToStage(state.pointer.screenX, state.pointer.screenY);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(sPos.x, sPos.y);
        ctx.lineTo(stPtr.x, stPtr.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    if ((state.tool === 'polyline' || state.tool === 'polygon' || state.tool === 'spline' || state.tool === 'hatchfill') && state.polyPoints.length > 0) {
      const firstSp = worldToScreen(state.polyPoints[0].x, state.polyPoints[0].y);
      const stPtr = screenToStage(state.pointer.screenX, state.pointer.screenY);
      const nearStartClose = state.polyPoints.length >= 3 && Math.hypot(stPtr.x - firstSp.x, stPtr.y - firstSp.y) <= 10;
      const rawPts = nearStartClose
        ? state.polyPoints.slice()
        : state.polyPoints.concat([{ x: state.pointer.snappedX, y: state.pointer.snappedY }]);
      const previewPts = state.tool === 'spline'
        ? evaluateCatmullRomSpline(rawPts, state.options.splineSegs, nearStartClose)
        : rawPts;
      ctx.strokeStyle = state.tool === 'hatchfill' ? '#38bdf8' : '#34d399';
      ctx.fillStyle = state.tool === 'hatchfill' ? 'rgba(56, 189, 248, 0.18)' : 'rgba(52, 211, 153, 0.22)';
      ctx.lineWidth = state.tool === 'spline' && state.options.splineMode === 'quadRibbon'
        ? Math.max(2, state.options.brushWidth * state.cam.scale)
        : 2;
      const transforms = state.tool === 'hatchfill' ? [{ sx: 1, sy: 1 }] : getMirrorTransforms();
      for (const { sx, sy } of transforms) {
        ctx.beginPath();
        previewPts.forEach((pt, idx) => {
          const sp = worldToScreen(pt.x * sx, pt.y * sy);
          if (idx === 0) ctx.moveTo(sp.x, sp.y);
          else ctx.lineTo(sp.x, sp.y);
        });
        if ((state.tool === 'polygon' || state.tool === 'hatchfill') && previewPts.length >= 3) {
          ctx.closePath();
          ctx.fill();
        }
        ctx.stroke();
      }
      for (let i = 0; i < state.polyPoints.length; i++) {
        const sp = worldToScreen(state.polyPoints[i].x, state.polyPoints[i].y);
        ctx.beginPath();
        const isStartAnchor = i === 0 && (state.tool === 'polygon' || state.tool === 'spline' || state.tool === 'hatchfill');
        ctx.arc(sp.x, sp.y, isStartAnchor && nearStartClose ? 7 : (i === 0 ? 5 : 3.5), 0, Math.PI * 2);
        ctx.fillStyle = isStartAnchor ? '#f59e0b' : (state.tool === 'hatchfill' ? '#38bdf8' : '#34d399');
        ctx.fill();
      }
    }

    if (state.drag && state.drag.type === 'rect') {
      const { x1, y1, x2, y2 } = state.drag;
      ctx.strokeStyle = '#34d399';
      ctx.fillStyle = 'rgba(52, 211, 153, 0.22)';
      ctx.lineWidth = 2;
      for (const { sx, sy } of getMirrorTransforms()) {
        const a = worldToScreen(x1 * sx, y1 * sy);
        const b = worldToScreen(x2 * sx, y2 * sy);
        const rx = Math.min(a.x, b.x), ry = Math.min(a.y, b.y);
        const rw = Math.abs(b.x - a.x), rh = Math.abs(b.y - a.y);
        if (state.options.shapeMode === 'quads') ctx.fillRect(rx, ry, rw, rh);
        ctx.strokeRect(rx, ry, rw, rh);
      }
    }

    if (state.drag && state.drag.type === 'circle') {
      const { cx, cy, r } = state.drag;
      const rPx = r * state.cam.scale;
      const sRad = ((state.options.arcStart - 90) * Math.PI) / 180;
      const eRad = ((state.options.arcEnd - 90) * Math.PI) / 180;
      const full = Math.abs(state.options.arcEnd - state.options.arcStart) >= 359.9;
      ctx.strokeStyle = '#34d399';
      ctx.fillStyle = 'rgba(52, 211, 153, 0.22)';
      ctx.lineWidth = 2;
      for (const { sx, sy } of getMirrorTransforms()) {
        const sc = worldToScreen(cx * sx, cy * sy);
        ctx.beginPath();
        if (full) {
          ctx.arc(sc.x, sc.y, rPx, 0, Math.PI * 2);
        } else {
          if (state.options.shapeMode === 'quads') ctx.moveTo(sc.x, sc.y);
          ctx.arc(sc.x, sc.y, rPx, sRad, eRad);
          if (state.options.shapeMode === 'quads') ctx.closePath();
        }
        if (state.options.shapeMode === 'quads') ctx.fill();
        ctx.stroke();
      }
    }

    if (state.drag && state.drag.type === 'shape' && state.drag.r > 1e-5) {
      const pts = buildStampVertices(state.drag.cx, state.drag.cy, state.drag.r, state.drag.rot);
      ctx.strokeStyle = '#34d399';
      ctx.fillStyle = 'rgba(52, 211, 153, 0.22)';
      ctx.lineWidth = 2;
      for (const { sx, sy } of getMirrorTransforms()) {
        ctx.beginPath();
        pts.forEach((p, idx) => {
          const sp = worldToScreen(p.x * sx, p.y * sy);
          if (idx === 0) ctx.moveTo(sp.x, sp.y);
          else ctx.lineTo(sp.x, sp.y);
        });
        ctx.closePath();
        if (state.options.shapeMode === 'quads') ctx.fill();
        ctx.stroke();
      }
    }

      ctx.restore();
    });

    if (state.tool === 'eraser' && state.pointer.inside) {
      ctx.save();
      ctx.strokeStyle = '#ef4444';
      ctx.fillStyle = 'rgba(239, 68, 68, 0.14)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(state.pointer.screenX, state.pointer.screenY, state.options.eraserRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  // =========================================================================
  // Pointer Interaction Handling
  // =========================================================================
  function getCanvasMousePos(e) {
    return {
      sx: e.clientX - canvasRect.left,
      sy: e.clientY - canvasRect.top
    };
  }

  function updatePointer(sx, sy, shiftKey) {
    const w = screenToWorld(sx, sy);
    const dragType = state.drag ? state.drag.type : '';
    const needsSnap = dragType
      ? (dragType === 'vertex' || dragType === 'line' || dragType === 'rect' || dragType === 'circle' || dragType === 'shape')
      : (state.tool !== 'select' && state.tool !== 'pan' && state.tool !== 'eraser' && state.tool !== 'freehand');
    const snapped = needsSnap
      ? snapWorldPoint(w.x, w.y, shiftKey && state.tool === 'line')
      : { x: w.x, y: w.y, hit: false };
    state.pointer.screenX = sx;
    state.pointer.screenY = sy;
    state.pointer.worldX = w.x;
    state.pointer.worldY = w.y;
    state.pointer.snappedX = snapped.x;
    state.pointer.snappedY = snapped.y;
    state.pointer.snapHit = snapped.hit;
    state.pointer.inside = true;
    pendingHudCoords = snapped;
    scheduleFrame();
  }

  function generateHatchBandQuadsForMask(mask, w, h, opts) {
    const angleDeg = opts.angleDeg ?? 45;
    const spacingPx = Math.max(2.0, opts.spacingPx || 6.0);
    const bandWidthPx = Math.max(1.0, Math.min(spacingPx * 0.9, opts.bandWidthPx || 2.0));
    const halfBand = bandWidthPx * 0.5;
    const minSpanPx = opts.minSpanPx ?? 2.0;
    const pixelToWorld = opts.pixelToWorld;

    const rad = (angleDeg * Math.PI) / 180;
    const ux = Math.cos(rad);
    const uy = Math.sin(rad);
    const nx = -uy;
    const ny = ux;

    let dMin = Infinity;
    let dMax = -Infinity;
    for (const [cx, cy] of [[0, 0], [w, 0], [w, h], [0, h]]) {
      const d = cx * nx + cy * ny;
      if (d < dMin) dMin = d;
      if (d > dMax) dMax = d;
    }

    const dStart = Math.ceil(dMin / spacingPx) * spacingPx;
    const dt = 0.5;
    const outQuads = [];

    for (let d = dStart; d <= dMax; d += spacingPx) {
      const ox = d * nx;
      const oy = d * ny;
      let tMin = -Infinity;
      let tMax = Infinity;
      if (Math.abs(ux) > 1e-8) {
        const tx0 = (0 - ox) / ux;
        const tx1 = (w - ox) / ux;
        tMin = Math.max(tMin, Math.min(tx0, tx1));
        tMax = Math.min(tMax, Math.max(tx0, tx1));
      } else if (ox < 0 || ox >= w) continue;

      if (Math.abs(uy) > 1e-8) {
        const ty0 = (0 - oy) / uy;
        const ty1 = (h - oy) / uy;
        tMin = Math.max(tMin, Math.min(ty0, ty1));
        tMax = Math.min(tMax, Math.max(ty0, ty1));
      } else if (oy < 0 || oy >= h) continue;

      if (tMax - tMin < minSpanPx) continue;

      let active = false;
      let spanStart = 0;
      let spanLast = 0;
      const emitSpan = (tA, tB) => {
        if (tB - tA < minSpanPx) return;
        const ax = ox + tA * ux, ay = oy + tA * uy;
        const bx = ox + tB * ux, by = oy + tB * uy;
        const p0 = pixelToWorld(ax + nx * halfBand, ay + ny * halfBand);
        const p1 = pixelToWorld(bx + nx * halfBand, by + ny * halfBand);
        const p2 = pixelToWorld(bx - nx * halfBand, by - ny * halfBand);
        const p3 = pixelToWorld(ax - nx * halfBand, ay - ny * halfBand);
        outQuads.push(makeNormalizedQuad(p0, p1, p2, p3));
      };

      for (let t = tMin; t <= tMax + 1e-4; t += dt) {
        const ix = Math.floor(ox + t * ux);
        const iy = Math.floor(oy + t * uy);
        const inside = ix >= 0 && ix < w && iy >= 0 && iy < h && mask[iy * w + ix] === 1;
        if (inside) {
          if (!active) { active = true; spanStart = t; }
          spanLast = t;
        } else if (active && (t - spanLast) > 1.5) {
          emitSpan(spanStart, spanLast);
          active = false;
        }
      }
      if (active) emitSpan(spanStart, spanLast);
    }
    return outQuads;
  }

  function applyMaskFillOrHatch(mask, gw, gh, pixelToWorld, pxPerWorld) {
    const output = state.options.hatchOutput || 'lines';
    const angleDeg = state.options.hatchAngle ?? 45;
    const spacingWorld = Math.max(0.002, state.options.hatchSpacing || 0.012);
    const widthWorld = Math.max(0.001, state.options.hatchWidth || 0.004);
    const spacingPx = Math.max(1.8, spacingWorld * pxPerWorld);
    const widthPx = Math.max(1.0, widthWorld * pxPerWorld);
    const th = state.options.defaultThousandth;
    const mv = state.options.defaultMoveRadial ? false : state.options.defaultMove;

    let addedLines = 0;
    let addedQuads = 0;

    if (output === 'lines' || output === 'cross') {
      const l1 = generateHatchLinesForMask(mask, gw, gh, {
        angleDeg,
        spacingPx,
        maxGapPx: 1.5,
        minSpanPx: 2.0,
        pixelToWorld
      });
      const l2 = output === 'cross'
        ? generateHatchLinesForMask(mask, gw, gh, {
            angleDeg: angleDeg + 90,
            spacingPx,
            maxGapPx: 1.5,
            minSpanPx: 2.0,
            pixelToWorld
          })
        : [];
      const all = l1.concat(l2);
      for (const l of all) {
        state.doc.lines.push({
          id: BlkParser.nextId('line'),
          layer: 'draw',
          x1: fromCanvasUnit(l.x1, th),
          y1: fromCanvasUnit(l.y1, th),
          x2: fromCanvasUnit(l.x2, th),
          y2: fromCanvasUnit(l.y2, th),
          move: mv,
          thousandth: th,
          ...makeDefaultRadialFields((l.x1 + l.x2) * 0.5, (l.y1 + l.y2) * 0.5)
        });
        addedLines++;
      }
    } else if (output === 'quads') {
      const qs = generateHatchBandQuadsForMask(mask, gw, gh, {
        angleDeg,
        spacingPx,
        bandWidthPx: widthPx,
        minSpanPx: 2.0,
        pixelToWorld
      });
      for (const q of qs) {
        const safe = BlkParser.sanitizeQuadVertices(q.tl, q.tr, q.br, q.bl);
        for (const sq of safe) {
          state.doc.quads.push({
            id: BlkParser.nextId('quad'),
            layer: 'draw',
            tl: { x: fromCanvasUnit(sq.tl.x, th), y: fromCanvasUnit(sq.tl.y, th) },
            tr: { x: fromCanvasUnit(sq.tr.x, th), y: fromCanvasUnit(sq.tr.y, th) },
            br: { x: fromCanvasUnit(sq.br.x, th), y: fromCanvasUnit(sq.br.y, th) },
            bl: { x: fromCanvasUnit(sq.bl.x, th), y: fromCanvasUnit(sq.bl.y, th) },
            move: mv,
            thousandth: th,
            ...makeDefaultRadialFields((sq.tl.x + sq.tr.x + sq.br.x + sq.bl.x) * 0.25, (sq.tl.y + sq.tr.y + sq.br.y + sq.bl.y) * 0.25)
          });
          addedQuads++;
        }
      }
    } else if (output === 'solid') {
      const field = new Float32Array(gw * gh);
      for (let i = 0; i < gw * gh; i++) field[i] = mask[i] ? 1 : -1;
      const rawContours = extractMarchingContours(field, gw, gh);
      const closed = rawContours
        .filter((c) => c.closed && c.pts.length >= 4)
        .map((c) => rdpSimplify(c.pts, 0.75))
        .filter((pts) => pts.length >= 3);
      const outers = nestClosedContoursWithHoles(closed);
      for (const grp of outers) {
        if (grp.area < 4) continue;
        const bridged = bridgeHolesIntoOuter(grp.pts, grp.holes);
        const worldPoly = bridged.map((p) => pixelToWorld(p.x, p.y));
        const qs = triangulatePolygonToQuads(worldPoly);
        for (const q of qs) {
          const safe = BlkParser.sanitizeQuadVertices(q[0], q[1], q[2], q[3]);
          for (const sq of safe) {
            state.doc.quads.push({
              id: BlkParser.nextId('quad'),
              layer: 'draw',
              tl: { x: fromCanvasUnit(sq.tl.x, th), y: fromCanvasUnit(sq.tl.y, th) },
              tr: { x: fromCanvasUnit(sq.tr.x, th), y: fromCanvasUnit(sq.tr.y, th) },
              br: { x: fromCanvasUnit(sq.br.x, th), y: fromCanvasUnit(sq.br.y, th) },
              bl: { x: fromCanvasUnit(sq.bl.x, th), y: fromCanvasUnit(sq.bl.y, th) },
              move: mv,
              thousandth: th,
              ...makeDefaultRadialFields((sq.tl.x + sq.tr.x + sq.br.x + sq.bl.x) * 0.25, (sq.tl.y + sq.tr.y + sq.br.y + sq.bl.y) * 0.25)
            });
            addedQuads++;
          }
        }
      }
    }

    if (addedLines > 0 || addedQuads > 0) {
      pushHistory();
      updateSelectionUI();
      requestRender();
      showToast(`Added ${addedLines > 0 ? `${addedLines} shading line(s)` : `${addedQuads} quad(s)`}`);
    } else {
      showToast('No fill/hatch primitives generated inside zone', 'warn');
    }
  }

  function runMagicWandFill(wx, wy) {
    if (isLayerLocked('draw')) {
      showToast('Drawn Art layer is locked', 'warn');
      return;
    }
    const visBase = isLayerVisible('base');
    const visDraw = isLayerVisible('draw');
    if (!visBase && !visDraw) return;

    const spanW = canvasW / state.cam.scale;
    const spanH = canvasH / state.cam.scale;
    const bMinX = state.cam.x - spanW * 0.5;
    const bMaxX = state.cam.x + spanW * 0.5;
    const bMinY = state.cam.y - spanH * 0.5;
    const bMaxY = state.cam.y + spanH * 0.5;

    const maxGrid = 768;
    const aspect = canvasW / Math.max(1, canvasH);
    const gw = aspect >= 1 ? maxGrid : Math.max(128, Math.round(maxGrid * aspect));
    const gh = aspect >= 1 ? Math.max(128, Math.round(maxGrid / aspect)) : maxGrid;
    const pxPerWorld = gw / Math.max(1e-6, bMaxX - bMinX);

    const mc = document.createElement('canvas');
    mc.width = gw;
    mc.height = gh;
    const mctx = mc.getContext('2d');
    mctx.clearRect(0, 0, gw, gh);

    const toPxX = (x) => (x - bMinX) * pxPerWorld;
    const toPxY = (y) => (y - bMinY) * pxPerWorld;
    const pixelToWorld = (px, py) => ({
      x: bMinX + px / pxPerWorld,
      y: bMinY + py / pxPerWorld
    });

    const wallPx = Math.max(1.5, state.options.wandGapPx || 2);
    mctx.strokeStyle = '#ffffff';
    mctx.fillStyle = '#ffffff';
    mctx.lineCap = 'round';
    mctx.lineJoin = 'round';
    mctx.lineWidth = wallPx;

    mctx.beginPath();
    for (const l of state.doc.lines) {
      if (l.layer === 'base' ? !visBase : !visDraw) continue;
      const pts = getShapePointsCanvas('line', l);
      mctx.moveTo(toPxX(pts[0].x), toPxY(pts[0].y));
      mctx.lineTo(toPxX(pts[1].x), toPxY(pts[1].y));
    }
    mctx.stroke();

    mctx.beginPath();
    for (const q of state.doc.quads) {
      if (q.layer === 'base' ? !visBase : !visDraw) continue;
      const pts = getShapePointsCanvas('quad', q);
      mctx.moveTo(toPxX(pts[0].x), toPxY(pts[0].y));
      mctx.lineTo(toPxX(pts[1].x), toPxY(pts[1].y));
      mctx.lineTo(toPxX(pts[2].x), toPxY(pts[2].y));
      mctx.lineTo(toPxX(pts[3].x), toPxY(pts[3].y));
      mctx.closePath();
    }
    mctx.fill();

    for (const c of state.doc.circles) {
      if (c.layer === 'base' ? !visBase : !visDraw) continue;
      const pts = getShapePointsCanvas('circle', c);
      const cc = pts[2];
      const radPx = Math.abs(pts[1].x - pts[0].x) * 0.5 * pxPerWorld;
      const sRad = ((c.startAngle - 90) * Math.PI) / 180;
      const eRad = ((c.endAngle - 90) * Math.PI) / 180;
      mctx.beginPath();
      if (Math.abs((c.endAngle - c.startAngle) % 360) < 0.01 && Math.abs(c.endAngle - c.startAngle) >= 359.9) {
        mctx.arc(toPxX(cc.x), toPxY(cc.y), radPx, 0, Math.PI * 2);
      } else {
        mctx.arc(toPxX(cc.x), toPxY(cc.y), radPx, sRad, eRad);
      }
      mctx.stroke();
    }

    const sx = Math.max(0, Math.min(gw - 1, Math.floor(toPxX(wx))));
    const sy = Math.max(0, Math.min(gh - 1, Math.floor(toPxY(wy))));
    const data = mctx.getImageData(0, 0, gw, gh).data;
    const N = gw * gh;
    const walls = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      if (data[i * 4 + 3] >= 64) walls[i] = 1;
    }

    const startIdx = sy * gw + sx;
    if (walls[startIdx]) {
      showToast('Clicked on an existing line/quad; click inside an open room', 'warn');
      return;
    }

    const visited = new Uint8Array(N);
    const queue = new Int32Array(N);
    let qHead = 0;
    let qTail = 0;
    queue[qTail++] = startIdx;
    visited[startIdx] = 1;
    let hitBorder = 0;

    while (qHead < qTail) {
      const idx = queue[qHead++];
      const x = idx % gw;
      const y = (idx / gw) | 0;
      if (x === 0 || x === gw - 1 || y === 0 || y === gh - 1) {
        hitBorder++;
        if (hitBorder > 8) {
          showToast('Area is not enclosed; close perimeter gaps or raise Gap Bridge', 'warn');
          return;
        }
      }
      if (x > 0 && !walls[idx - 1] && !visited[idx - 1]) { visited[idx - 1] = 1; queue[qTail++] = idx - 1; }
      if (x < gw - 1 && !walls[idx + 1] && !visited[idx + 1]) { visited[idx + 1] = 1; queue[qTail++] = idx + 1; }
      if (y > 0 && !walls[idx - gw] && !visited[idx - gw]) { visited[idx - gw] = 1; queue[qTail++] = idx - gw; }
      if (y < gh - 1 && !walls[idx + gw] && !visited[idx + gw]) { visited[idx + gw] = 1; queue[qTail++] = idx + gw; }
    }

    // Slightly dilate filled region by 1px so hatch/fill meets enclosing stroke centerlines cleanly
    const finalMask = new Uint8Array(visited);
    for (let y = 1; y < gh - 1; y++) {
      const row = y * gw;
      for (let x = 1; x < gw - 1; x++) {
        const i = row + x;
        if (visited[i]) continue;
        if (visited[i - 1] || visited[i + 1] || visited[i - gw] || visited[i + gw]) {
          finalMask[i] = 1;
        }
      }
    }

    applyMaskFillOrHatch(finalMask, gw, gh, pixelToWorld, pxPerWorld);
  }

  function commitPolygonFillOrHatch(worldPts) {
    if (!worldPts || worldPts.length < 3) return;
    if (isLayerLocked('draw')) {
      showToast('Drawn Art layer is locked', 'warn');
      return;
    }
    if (state.options.hatchOutput === 'solid') {
      addPolygonSymmetric(worldPts, 'draw');
      pushHistory();
      requestRender();
      return;
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of worldPts) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    const wSpan = Math.max(1e-4, maxX - minX);
    const hSpan = Math.max(1e-4, maxY - minY);
    const pad = Math.max(wSpan, hSpan) * 0.04;
    minX -= pad; maxX += pad; minY -= pad; maxY += pad;

    const maxDim = 512;
    const asp = (maxX - minX) / (maxY - minY);
    const gw = asp >= 1 ? maxDim : Math.max(64, Math.round(maxDim * asp));
    const gh = asp >= 1 ? Math.max(64, Math.round(maxDim / asp)) : maxDim;
    const pxPerWorld = gw / (maxX - minX);

    const mc = document.createElement('canvas');
    mc.width = gw;
    mc.height = gh;
    const mctx = mc.getContext('2d');
    mctx.fillStyle = '#ffffff';
    mctx.beginPath();
    worldPts.forEach((p, idx) => {
      const px = (p.x - minX) * pxPerWorld;
      const py = (p.y - minY) * pxPerWorld;
      if (idx === 0) mctx.moveTo(px, py);
      else mctx.lineTo(px, py);
    });
    mctx.closePath();
    mctx.fill();

    const data = mctx.getImageData(0, 0, gw, gh).data;
    const mask = new Uint8Array(gw * gh);
    for (let i = 0; i < gw * gh; i++) {
      if (data[i * 4 + 3] >= 128) mask[i] = 1;
    }
    const pixelToWorld = (px, py) => ({
      x: minX + px / pxPerWorld,
      y: minY + py / pxPerWorld
    });
    applyMaskFillOrHatch(mask, gw, gh, pixelToWorld, pxPerWorld);
  }

  function sampleCanvasColorOrLumaAtScreen(sx, sy) {
    // 1. Try sampling directly from the rendered canvas
    try {
      const px = Math.max(0, Math.min(canvas.width - 1, Math.round(sx * dpr)));
      const py = Math.max(0, Math.min(canvas.height - 1, Math.round(sy * dpr)));
      const d = mainCtx.getImageData(px, py, 1, 1).data;
      return { r: d[0], g: d[1], b: d[2] };
    } catch (_) {
      // 2. file:// fallback if map backdrop tainted canvas: sample active reference image directly
      const baseImg = getActiveRefImage();
      if (baseImg) {
        const w = screenToWorld(sx, sy);
        const { u, v } = worldToRefNorm(w.x, w.y);
        if (u >= 0 && u <= 1 && v >= 0 && v <= 1) {
          const tc = document.createElement('canvas');
          tc.width = 1;
          tc.height = 1;
          const tctx = tc.getContext('2d');
          tctx.drawImage(baseImg, u * baseImg.width, v * baseImg.height, 1, 1, 0, 0, 1, 1);
          const d = tctx.getImageData(0, 0, 1, 1).data;
          return { r: d[0], g: d[1], b: d[2] };
        }
      }
    }
    return null;
  }

  function finishPoly(commit, closed = false) {
    if (commit && state.polyPoints.length >= 2) {
      if (state.tool === 'polyline') {
        addPolylineSymmetric(state.polyPoints, 'lines', state.options.brushWidth, 'draw');
        pushHistory();
      } else if (state.tool === 'spline') {
        const curvePts = evaluateCatmullRomSpline(state.polyPoints, state.options.splineSegs, closed && state.polyPoints.length >= 3);
        addPolylineSymmetric(curvePts, state.options.splineMode, state.options.brushWidth, 'draw', { closed: closed && state.polyPoints.length >= 3 });
        pushHistory();
      } else if (state.tool === 'polygon' && state.polyPoints.length >= 3) {
        addPolygonSymmetric(state.polyPoints, 'draw');
        pushHistory();
      } else if (state.tool === 'hatchfill' && state.polyPoints.length >= 3) {
        commitPolygonFillOrHatch(state.polyPoints);
      }
    }
    state.polyPoints = [];
    requestRender();
  }

  canvas.addEventListener('mousedown', (e) => {
    refreshCanvasRect();
    const { sx, sy } = getCanvasMousePos(e);
    updatePointer(sx, sy, e.shiftKey);

    if (e.button === 1 || state.tool === 'pan' || state.spacePanning) {
      panInteractive = true;
      state.drag = {
        type: 'pan',
        startSx: sx,
        startSy: sy,
        origCamX: state.cam.x,
        origCamY: state.cam.y
      };
      canvas.style.cursor = 'grabbing';
      return;
    }

    if (e.button !== 0) return;

    if (state.eyedropper) {
      const rgb = sampleCanvasColorOrLumaAtScreen(sx, sy);
      const edMode = state.eyedropper.mode;
      state.eyedropper = null;
      canvas.classList.remove('eyedropper-active');
      updateCursorForTool();
      if (rgb) {
        if (edMode === 'textColor') {
          if ($('colTextPopover')) $('colTextPopover').value = rgbToHex(rgb.r, rgb.g, rgb.b);
          if ($('chkTextPopoverColor')) $('chkTextPopoverColor').checked = true;
          showToast(`Picked color rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`);
        } else if (edMode === 'hatchDensity') {
          const lum = (0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b) / 255;
          const nextSp = Math.round((0.004 + lum * 0.028) * 1000) / 1000;
          state.options.hatchSpacing = nextSp;
          if ($('rngHatchSpacing')) $('rngHatchSpacing').value = String(nextSp);
          if ($('lblHatchSpacing')) $('lblHatchSpacing').textContent = nextSp.toFixed(3);
          showToast(`Sampled brightness (${Math.round(lum * 100)}%) → spacing ${nextSp.toFixed(3)}`);
        }
      } else {
        showToast('Could not sample pixel color here', 'warn');
      }
      return;
    }

    const wx = state.pointer.worldX;
    const wy = state.pointer.worldY;
    const px = state.pointer.snappedX;
    const py = state.pointer.snappedY;

    // Crop ROI box manipulation takes priority when Crop Trace Area mode is toggled
    const cropH = getTraceCropHandleAtScreen(sx, sy);
    if (cropH) {
      const c = state.traceCrop;
      if (cropH.type === 'trace-crop-draw') {
        c.active = true;
        c.x0 = cropH.startU;
        c.y0 = cropH.startV;
        c.x1 = cropH.startU;
        c.y1 = cropH.startV;
      }
      state.drag = {
        ...cropH,
        orig: { x0: c.x0, y0: c.y0, x1: c.x1, y1: c.y1 }
      };
      return;
    }

    // Direct Reference Image manipulation on canvas when active
    const refHandle = getRefImageHandleAtScreen(sx, sy);
    if (refHandle) {
      const r = state.refImage;
      state.drag = {
        type: refHandle.type,
        startX: wx,
        startY: wy,
        origX: r.x,
        origY: r.y,
        origScale: r.scale,
        origRot: r.rotation,
        origDist: Math.max(0.01, Math.hypot(wx - r.x, wy - r.y)),
        startAngle: Math.atan2(wy - r.y, wx - r.x)
      };
      return;
    }

    // Direct HUD Widget dragging on canvas when Drag HUD is active
    if (state.tool === 'select') {
      const hudHit = hitTestHudWidgetScreen(sx, sy);
      if (hudHit) {
        const wObj = state.doc.hudWidgets?.[hudHit];
        state.hudEditor.selectedWidget = hudHit;
        syncHudPresetUIFromDoc();
        const curPos = Array.isArray(wObj?.position) ? wObj.position : [960, 540];
        state.drag = {
          type: 'hud-widget',
          name: hudHit,
          startWx: wx,
          startWy: wy,
          origPos: [curPos[0] ?? 960, curPos[1] ?? 540],
          moved: false
        };
        canvas.style.cursor = 'grabbing';
        requestRender();
        return;
      }
    }

    // Reset rangefinder simulation back to 0m before committing edits so coordinates remain unskewed
    if (state.rangePreview.active && (state.rangePreview.distance > 0 || state.rangePreview.playing)) {
      state.rangePreview.playing = false;
      setPreviewDistance(0);
      syncRangePreviewUI();
      showToast('Range Preview reset to 0 m for editing', 'warn');
    }

    switch (state.tool) {
      case 'select': {
        const handle = getHandleAtScreenPos(sx, sy);
        if (handle) {
          if (handle.type === 'vertex') {
            state.drag = {
              type: 'vertex',
              kind: handle.kind,
              item: handle.item,
              key: handle.key,
              moved: false
            };
          } else if (handle.type === 'rotate') {
            const b = handle.bounds;
            const unlockedEntries = getCachedSelectedEntries().filter(({ item }) => !isLayerLocked(item.layer));
            state.drag = {
              type: 'rotate',
              cx: b.cx,
              cy: b.cy,
              startAngle: Math.atan2(wy - b.cy, wx - b.cx),
              currAngle: 0,
              origBounds: b,
              entries: unlockedEntries,
              moved: false
            };
          } else if (handle.type === 'scale') {
            const b = handle.bounds;
            const anchor = {
              x: handle.corner.includes('w') ? b.maxX : b.minX,
              y: handle.corner.includes('n') ? b.maxY : b.minY
            };
            const unlockedEntries = getCachedSelectedEntries().filter(({ item }) => !isLayerLocked(item.layer));
            state.drag = {
              type: 'scale',
              anchor,
              origW: Math.max(1e-5, b.maxX - b.minX),
              origH: Math.max(1e-5, b.maxY - b.minY),
              corner: handle.corner,
              origBounds: b,
              currSx: 1,
              currSy: 1,
              entries: unlockedEntries,
              origEntries: unlockedEntries.length <= 600 ? captureDragOriginals(unlockedEntries) : null,
              moved: false
            };
          }
          return;
        }

        const hit = hitTestPoint(wx, wy);
        if (hit) {
          let selChanged = false;
          if (e.shiftKey) {
            if (state.selection.has(hit.item.id)) state.selection.delete(hit.item.id);
            else state.selection.add(hit.item.id);
            selChanged = true;
          } else if (!state.selection.has(hit.item.id)) {
            state.selection.clear();
            state.selection.add(hit.item.id);
            selChanged = true;
          }
          if (selChanged) {
            updateSelectionUI();
            requestViewRender();
          }
          if (hasUnlockedSelection()) {
            state.drag = {
              type: 'move',
              startX: wx,
              startY: wy,
              lastX: wx,
              lastY: wy,
              totalDx: 0,
              totalDy: 0,
              origBounds: getCachedSelectionBounds(),
              moved: false
            };
          }
        } else {
          let selCleared = false;
          if (!e.shiftKey && state.selection.size > 0) {
            state.selection.clear();
            updateSelectionUI();
            selCleared = true;
          }
          if (state.options.marqueeMode === 'lasso') {
            state.drag = {
              type: 'lasso',
              pts: [{ x: wx, y: wy }],
              additive: e.shiftKey
            };
          } else {
            state.drag = {
              type: 'marquee',
              startX: wx,
              startY: wy,
              currX: wx,
              currY: wy,
              additive: e.shiftKey
            };
          }
          if (selCleared) requestViewRender();
          else requestOverlayRender();
        }
        break;
      }

      case 'line': {
        if (state.pendingLineStart) {
          let endPt = { x: px, y: py };
          if (e.shiftKey) {
            endPt = snapAngle(state.pendingLineStart.x, state.pendingLineStart.y, wx, wy, 15);
          }
          if (Math.hypot(endPt.x - state.pendingLineStart.x, endPt.y - state.pendingLineStart.y) > 1e-5) {
            addLineSymmetric(state.pendingLineStart.x, state.pendingLineStart.y, endPt.x, endPt.y, 'draw');
            pushHistory();
          }
          state.pendingLineStart = null;
          requestRender();
        } else {
          state.drag = {
            type: 'line',
            startSx: sx,
            startSy: sy,
            x1: px,
            y1: py,
            x2: px,
            y2: py
          };
        }
        break;
      }

      case 'polyline':
        {
          let pt = { x: px, y: py };
          if (e.shiftKey && state.polyPoints.length > 0) {
            const prev = state.polyPoints[state.polyPoints.length - 1];
            pt = snapAngle(prev.x, prev.y, wx, wy, 15);
          }
          state.polyPoints.push(pt);
          requestRender();
          break;
        }

      case 'spline': {
        if (state.polyPoints.length >= 3) {
          const first = worldToScreen(state.polyPoints[0].x, state.polyPoints[0].y);
          if (Math.hypot(sx - first.x, sy - first.y) <= 10) {
            finishPoly(true, true);
            return;
          }
        }
        let pt = { x: px, y: py };
        if (e.shiftKey && state.polyPoints.length > 0) {
          const prev = state.polyPoints[state.polyPoints.length - 1];
          pt = snapAngle(prev.x, prev.y, wx, wy, 15);
        }
        state.polyPoints.push(pt);
        requestRender();
        break;
      }

      case 'polygon': {
        if (state.polyPoints.length >= 3) {
          const first = worldToScreen(state.polyPoints[0].x, state.polyPoints[0].y);
          if (Math.hypot(sx - first.x, sy - first.y) <= 10) {
            finishPoly(true);
            return;
          }
        }
        state.polyPoints.push({ x: px, y: py });
        requestRender();
        break;
      }

      case 'hatchfill': {
        if (state.options.hatchInput === 'wand') {
          runMagicWandFill(wx, wy);
        } else {
          if (state.polyPoints.length >= 3) {
            const first = worldToScreen(state.polyPoints[0].x, state.polyPoints[0].y);
            if (Math.hypot(sx - first.x, sy - first.y) <= 10) {
              finishPoly(true);
              return;
            }
          }
          state.polyPoints.push({ x: px, y: py });
          requestRender();
        }
        break;
      }

      case 'freehand': {
        state.drag = {
          type: 'freehand',
          points: [{ x: wx, y: wy }],
          stabilizerPt: { x: wx, y: wy }
        };
        requestRender();
        break;
      }

      case 'rect': {
        state.drag = {
          type: 'rect',
          x1: px,
          y1: py,
          x2: px,
          y2: py
        };
        requestRender();
        break;
      }

      case 'circle': {
        state.drag = {
          type: 'circle',
          cx: px,
          cy: py,
          r: 0
        };
        requestRender();
        break;
      }

      case 'shape': {
        state.drag = {
          type: 'shape',
          cx: px,
          cy: py,
          r: 0,
          rot: 0
        };
        requestRender();
        break;
      }

      case 'text': {
        openTextPopover(sx, sy, px, py, null);
        break;
      }

      case 'eraser': {
        state.drag = { type: 'eraser', erasedSomething: false, lastX: wx, lastY: wy };
        eraseAtPoint(wx, wy);
        requestRender();
        break;
      }
    }
  });

  window.addEventListener('mousemove', (e) => {
    const { sx, sy } = getCanvasMousePos(e);
    const inside = sx >= 0 && sy >= 0 && sx <= canvasW && sy <= canvasH;
    state.pointer.inside = inside || !!state.drag;
    updatePointer(sx, sy, e.shiftKey);

    if (!state.drag) {
      if (inside) {
        pendingHoverCheck = true;
        scheduleFrame();
      }
      if (state.pendingLineStart || state.polyPoints.length > 0 || state.tool === 'eraser' || state.pointer.snapHit) {
        requestOverlayRender();
      }
      return;
    }

    const wx = state.pointer.worldX;
    const wy = state.pointer.worldY;
    const px = state.pointer.snappedX;
    const py = state.pointer.snappedY;

    switch (state.drag.type) {
      case 'pan': {
        const dsx = sx - state.drag.startSx;
        const dsy = sy - state.drag.startSy;
        const vr = state.cam.viewRot || 0;
        if (Math.abs(vr) < 1e-7) {
          state.cam.x = state.drag.origCamX - dsx / state.cam.scale;
          state.cam.y = state.drag.origCamY - dsy / state.cam.scale;
        } else {
          const cos = Math.cos(vr);
          const sin = Math.sin(vr);
          const rx = dsx * cos + dsy * sin;
          const ry = -dsx * sin + dsy * cos;
          state.cam.x = state.drag.origCamX - rx / state.cam.scale;
          state.cam.y = state.drag.origCamY - ry / state.cam.scale;
        }
        requestPanZoomRender();
        break;
      }

      case 'trace-crop-corner': {
        const { u, v } = worldToRefNorm(wx, wy);
        const c = state.traceCrop;
        const cu = Math.max(0, Math.min(1, u)), cv = Math.max(0, Math.min(1, v));
        const key = state.drag.key;
        if (key.includes('w')) c.x0 = Math.min(c.x1 - 0.04, cu);
        if (key.includes('e')) c.x1 = Math.max(c.x0 + 0.04, cu);
        if (key.includes('n')) c.y0 = Math.min(c.y1 - 0.04, cv);
        if (key.includes('s')) c.y1 = Math.max(c.y0 + 0.04, cv);
        c.active = true;
        requestRender();
        break;
      }

      case 'trace-crop-move': {
        const { u, v } = worldToRefNorm(wx, wy);
        const c = state.traceCrop;
        const o = state.drag.orig;
        const wSpan = o.x1 - o.x0, hSpan = o.y1 - o.y0;
        const du = Math.max(-o.x0, Math.min(1 - o.x1, u - state.drag.startU));
        const dv = Math.max(-o.y0, Math.min(1 - o.y1, v - state.drag.startV));
        c.x0 = o.x0 + du; c.x1 = c.x0 + wSpan;
        c.y0 = o.y0 + dv; c.y1 = c.y0 + hSpan;
        c.active = true;
        requestRender();
        break;
      }

      case 'trace-crop-draw': {
        const { u, v } = worldToRefNorm(wx, wy);
        const c = state.traceCrop;
        const cu = Math.max(0, Math.min(1, u)), cv = Math.max(0, Math.min(1, v));
        c.x0 = Math.min(state.drag.startU, cu);
        c.x1 = Math.max(state.drag.startU, cu);
        c.y0 = Math.min(state.drag.startV, cv);
        c.y1 = Math.max(state.drag.startV, cv);
        c.active = true;
        requestRender();
        break;
      }

      case 'ref-move': {
        state.refImage.x = Number((state.drag.origX + (wx - state.drag.startX)).toFixed(4));
        state.refImage.y = Number((state.drag.origY + (wy - state.drag.startY)).toFixed(4));
        $('numRefX').value = state.refImage.x;
        $('numRefY').value = state.refImage.y;
        scheduleLiveTracePreview();
        requestRender();
        break;
      }

      case 'ref-scale': {
        const dist = Math.hypot(wx - state.refImage.x, wy - state.refImage.y);
        const factor = dist / state.drag.origDist;
        state.refImage.scale = Number(Math.max(0.02, Math.min(4, state.drag.origScale * factor)).toFixed(3));
        $('numRefScale').value = state.refImage.scale;
        $('rngRefScale').value = Math.min(1.6, state.refImage.scale);
        scheduleLiveTracePreview();
        requestRender();
        break;
      }

      case 'ref-rotate': {
        const ang = Math.atan2(wy - state.refImage.y, wx - state.refImage.x) - state.drag.startAngle;
        let deg = Math.round(state.drag.origRot + (ang * 180) / Math.PI);
        if (e.shiftKey) deg = Math.round(deg / 15) * 15;
        while (deg > 180) deg -= 360;
        while (deg < -180) deg += 360;
        state.refImage.rotation = deg;
        $('rngRefRot').value = deg;
        $('lblRefRot').textContent = `${deg}°`;
        scheduleLiveTracePreview();
        requestRender();
        break;
      }

      case 'move': {
        const d = state.drag;
        const dx = wx - d.startX;
        const dy = wy - d.startY;
        if (d.moved || Math.hypot(dx, dy) > 1e-7) {
          d.totalDx = dx;
          d.totalDy = dy;
          d.lastX = wx;
          d.lastY = wy;
          d.moved = true;
          requestOverlayRender();
        }
        break;
      }

      case 'vertex': {
        const item = state.drag.item;
        const th = !!item.thousandth;
        const milScale = getActiveMilUnitScale();
        let vx = px, vy = py;
        if (Number.isFinite(item.radialAngle) && Math.abs(item.radialAngle) > 1e-6) {
          const rc = Array.isArray(item.radialCenter) && item.radialCenter.length >= 2 ? item.radialCenter : [0, 0];
          const rcx = toCanvasUnit(rc[0], th, milScale);
          const rcy = toCanvasUnit(rc[1], th, milScale);
          const inv = rotatePointCCW(px, py, rcx, rcy, (-item.radialAngle * Math.PI) / 180);
          vx = inv.x;
          vy = inv.y;
        }
        const nx = fromCanvasUnit(vx, th, milScale);
        const ny = fromCanvasUnit(vy, th, milScale);
        if (state.drag.key === 'p1') {
          item.x1 = nx; item.y1 = ny;
        } else if (state.drag.key === 'p2') {
          item.x2 = nx; item.y2 = ny;
        } else {
          item[state.drag.key].x = nx;
          item[state.drag.key].y = ny;
        }
        state.drag.moved = true;
        requestOverlayRender();
        break;
      }

      case 'rotate': {
        let ang = Math.atan2(wy - state.drag.cy, wx - state.drag.cx) - state.drag.startAngle;
        if (e.shiftKey) {
          const step = (15 * Math.PI) / 180;
          ang = Math.round(ang / step) * step;
        }
        state.drag.currAngle = ang;
        state.drag.moved = true;
        requestOverlayRender();
        break;
      }

      case 'scale': {
        const d = state.drag;
        let sxFactor = (wx - d.anchor.x) / (d.corner.includes('w') ? -d.origW : d.origW);
        let syFactor = (wy - d.anchor.y) / (d.corner.includes('n') ? -d.origH : d.origH);
        if (Math.abs(sxFactor) < 0.05) sxFactor = sxFactor < 0 ? -0.05 : 0.05;
        if (Math.abs(syFactor) < 0.05) syFactor = syFactor < 0 ? -0.05 : 0.05;
        if (e.shiftKey) {
          const uni = Math.max(Math.abs(sxFactor), Math.abs(syFactor));
          sxFactor = Math.sign(sxFactor || 1) * uni;
          syFactor = Math.sign(syFactor || 1) * uni;
        }
        d.currSx = sxFactor;
        d.currSy = syFactor;
        if (d.entries.length <= 600 && d.origEntries) {
          restoreDragOriginals(d.origEntries);
          transformShapes(d.entries, d.anchor.x, d.anchor.y, sxFactor, syFactor, 0);
        }
        d.moved = true;
        requestOverlayRender();
        break;
      }

      case 'marquee': {
        state.drag.currX = wx;
        state.drag.currY = wy;
        requestOverlayRender();
        break;
      }

      case 'lasso': {
        const pts = state.drag.pts;
        const tail = pts[pts.length - 1];
        if (Math.hypot(wx - tail.x, wy - tail.y) >= 3 / state.cam.scale) {
          pts.push({ x: wx, y: wy });
        }
        requestOverlayRender();
        break;
      }

      case 'line': {
        if (e.shiftKey) {
          const snapped = snapAngle(state.drag.x1, state.drag.y1, wx, wy, 15);
          state.drag.x2 = snapped.x;
          state.drag.y2 = snapped.y;
        } else {
          state.drag.x2 = px;
          state.drag.y2 = py;
        }
        requestOverlayRender();
        break;
      }

      case 'freehand': {
        const pts = state.drag.points;
        const last = pts[pts.length - 1];
        const minStep = 2.0 / state.cam.scale;
        const stab = state.options.brushStabilizer || 0;
        const alpha = 1 - stab * 0.88;
        const st = state.drag.stabilizerPt || (state.drag.stabilizerPt = { x: wx, y: wy });
        st.x += (wx - st.x) * alpha;
        st.y += (wy - st.y) * alpha;
        if (Math.hypot(st.x - last.x, st.y - last.y) >= minStep) {
          pts.push({ x: st.x, y: st.y });
        }
        requestOverlayRender();
        break;
      }

      case 'rect': {
        let rx = px, ry = py;
        if (e.shiftKey) {
          const dx = rx - state.drag.x1;
          const dy = ry - state.drag.y1;
          const side = Math.max(Math.abs(dx), Math.abs(dy));
          rx = state.drag.x1 + Math.sign(dx || 1) * side;
          ry = state.drag.y1 + Math.sign(dy || 1) * side;
        }
        state.drag.x2 = rx;
        state.drag.y2 = ry;
        requestOverlayRender();
        break;
      }

      case 'circle': {
        state.drag.r = Math.hypot(px - state.drag.cx, py - state.drag.cy);
        requestOverlayRender();
        break;
      }

      case 'shape': {
        state.drag.r = Math.hypot(wx - state.drag.cx, wy - state.drag.cy);
        let rot = e.shiftKey ? Math.atan2(wy - state.drag.cy, wx - state.drag.cx) + Math.PI / 2 : 0;
        state.drag.rot = rot;
        requestOverlayRender();
        break;
      }

      case 'eraser': {
        eraseAlongSweep(state.drag.lastX, state.drag.lastY, wx, wy);
        state.drag.lastX = wx;
        state.drag.lastY = wy;
        requestRender();
        break;
      }

      case 'hud-widget': {
        const wObj = state.doc.hudWidgets?.[state.drag.name];
        if (!wObj) break;
        let dxHud = (wx - state.drag.startWx) * 1080;
        let dyHud = (wy - state.drag.startWy) * 1080;
        if (e.shiftKey) {
          if (Math.abs(dxHud) >= Math.abs(dyHud)) dyHud = 0;
          else dxHud = 0;
        }
        let nx = Math.max(0, Math.min(1920, state.drag.origPos[0] + dxHud));
        let ny = Math.max(0, Math.min(1080, state.drag.origPos[1] + dyHud));

        const guides = [];
        if (!e.altKey) {
          const thresh = Math.max(2, 6 / Math.max(0.25, state.cam.scale / 1080));
          const xCands = [960];
          const yCands = [540];
          for (const k of BlkParser.HUD_WIDGET_ORDER) {
            if (k === state.drag.name) continue;
            const other = state.doc.hudWidgets?.[k];
            if (other && other.included && other.visible && Array.isArray(other.position)) {
              xCands.push(other.position[0]);
              yCands.push(other.position[1]);
            }
          }
          let bestDx = thresh + 1, snapX = null;
          for (const cx of xCands) {
            const d = Math.abs(nx - cx);
            if (d < bestDx) { bestDx = d; snapX = cx; }
          }
          if (snapX !== null) {
            nx = snapX;
            guides.push({ axis: 'x', val: snapX });
          }
          let bestDy = thresh + 1, snapY = null;
          for (const cy of yCands) {
            const d = Math.abs(ny - cy);
            if (d < bestDy) { bestDy = d; snapY = cy; }
          }
          if (snapY !== null) {
            ny = snapY;
            guides.push({ axis: 'y', val: snapY });
          }
        }

        nx = Math.round(nx * 4) / 4;
        ny = Math.round(ny * 4) / 4;
        wObj.position = [nx, ny];
        wObj.wx = (nx - 960) / 1080;
        wObj.wy = (ny - 540) / 1080;
        state.hudEditor.snapGuides = guides;
        if ($('numHudPosX') && state.hudEditor.selectedWidget === state.drag.name) $('numHudPosX').value = String(nx);
        if ($('numHudPosY') && state.hudEditor.selectedWidget === state.drag.name) $('numHudPosY').value = String(ny);
        state.drag.moved = true;
        requestRender();
        break;
      }
    }
  });

  window.addEventListener('mouseup', (e) => {
    if (!state.drag) return;
    const d = state.drag;
    const { sx, sy } = getCanvasMousePos(e);
    state.drag = null;
    panInteractive = false;
    updateCursorForTool();

    if (d.type === 'pan') {
      requestPanZoomRender();
      return;
    }

    if (d.type === 'hud-widget') {
      state.hudEditor.snapGuides = [];
      if (d.moved) {
        pushHistory();
        syncHudPresetUIFromDoc();
      }
    } else if (d.type === 'move') {
      if (!d.moved) return;
      const dx = d.totalDx || 0;
      const dy = d.totalDy || 0;
      if (Math.abs(dx) > 1e-9 || Math.abs(dy) > 1e-9) {
        translateEntries(getCachedSelectedEntries(), dx, dy);
        pushHistory();
        if (
          activeDragCache.valid &&
          !activeDragCache.dirty &&
          activeDragCache.selFullyCached &&
          !activeDragCache.fastQuality &&
          Math.abs(activeDragCache.camScale - state.cam.scale) <= 1e-6 * state.cam.scale
        ) {
          activeDragCache.worldMinX += dx;
          activeDragCache.worldMaxX += dx;
          activeDragCache.selMinX += dx;
          activeDragCache.selMaxX += dx;
          activeDragCache.camX += dx;
          activeDragCache.worldMinY += dy;
          activeDragCache.worldMaxY += dy;
          activeDragCache.selMinY += dy;
          activeDragCache.selMaxY += dy;
          activeDragCache.camY += dy;
        } else {
          activeDragCache.dirty = true;
        }
        if (selectionBoundsCache) {
          selectionBoundsCache.minX += dx;
          selectionBoundsCache.maxX += dx;
          selectionBoundsCache.cx += dx;
          selectionBoundsCache.minY += dy;
          selectionBoundsCache.maxY += dy;
          selectionBoundsCache.cy += dy;
        }
        updateSelectionUI(false);
        geomCacheDirty = true;
        spatialIndexDirty = true;
        if (!(vectorCache.valid && vectorCache.excludeSelection && vectorCache.selectionSetVersion === selectionSetVersion)) {
          vectorCache.dirty = true;
        }
        sceneCacheDirty = true;
        needsRender = true;
        scheduleFrame();
      }
      return;
    } else if (d.type === 'rotate' || d.type === 'scale' || d.type === 'vertex') {
      if (!d.moved) return;
      if (d.type === 'rotate') {
        if (Math.abs(d.currAngle || 0) > 1e-9 && d.entries.length > 0) {
          transformShapes(d.entries, d.cx, d.cy, 1, 1, d.currAngle);
        }
      } else if (d.type === 'scale') {
        if (d.entries.length > 600 && d.entries.length > 0) {
          transformShapes(d.entries, d.anchor.x, d.anchor.y, d.currSx ?? 1, d.currSy ?? 1, 0);
        }
      }
      pushHistory();
      selectionBoundsCache = null;
      updateSelectionUI(false);
      activeDragCache.dirty = true;
      geomCacheDirty = true;
      spatialIndexDirty = true;
      if (!(vectorCache.valid && vectorCache.excludeSelection && vectorCache.selectionSetVersion === selectionSetVersion)) {
        vectorCache.dirty = true;
      }
      sceneCacheDirty = true;
      needsRender = true;
      scheduleFrame();
      return;
    } else if (d.type === 'marquee') {
      const minX = Math.min(d.startX, d.currX);
      const maxX = Math.max(d.startX, d.currX);
      const minY = Math.min(d.startY, d.currY);
      const maxY = Math.max(d.startY, d.currY);
      if (Math.hypot(maxX - minX, maxY - minY) > 4 / state.cam.scale) {
        if (!d.additive) state.selection.clear();
        const milScale = getActiveMilUnitScale();
        const dropCanvas = getPreviewDropCanvas();
        ensureGeomCache(milScale, dropCanvas);
        const allowBase = isLayerVisible('base') && !isLayerLocked('base');
        const allowDraw = isLayerVisible('draw') && !isLayerLocked('draw');
        const filter = state.options.selectFilter || 'all';
        if (allowBase || allowDraw) {
          if (filter === 'all' || filter === 'quad') {
            const quads = state.doc.quads;
            const qB = geomCache.quadBounds;
            const qF = geomCache.quadFlags;
            for (let i = 0, len = geomCache.quadCount; i < len; i++) {
              if (qF[i] & 1 ? !allowBase : !allowDraw) continue;
              const i4 = i * 4;
              if (qB[i4 + 2] >= minX && qB[i4] <= maxX && qB[i4 + 3] >= minY && qB[i4 + 1] <= maxY) {
                state.selection.add(quads[i].id);
              }
            }
          }
          if (filter === 'all' || filter === 'line') {
            const lines = state.doc.lines;
            const lB = geomCache.lineBounds;
            const lF = geomCache.lineFlags;
            for (let i = 0, len = geomCache.lineCount; i < len; i++) {
              if (lF[i] & 1 ? !allowBase : !allowDraw) continue;
              const i4 = i * 4;
              if (lB[i4 + 2] >= minX && lB[i4] <= maxX && lB[i4 + 3] >= minY && lB[i4 + 1] <= maxY) {
                state.selection.add(lines[i].id);
              }
            }
          }
          if (filter === 'all' || filter === 'circle') {
            const circles = state.doc.circles;
            for (let i = 0, len = circles.length; i < len; i++) {
              const c = circles[i];
              if (c.layer === 'base' ? !allowBase : !allowDraw) continue;
              const b = getShapeBoundsCanvas('circle', c);
              if (b.maxX >= minX && b.minX <= maxX && b.maxY >= minY && b.minY <= maxY) {
                state.selection.add(c.id);
              }
            }
          }
          if (filter === 'all' || filter === 'text') {
            const texts = state.doc.texts;
            for (let i = 0, len = texts.length; i < len; i++) {
              const t = texts[i];
              if (t.layer === 'base' ? !allowBase : !allowDraw) continue;
              const b = getShapeBoundsCanvas('text', t);
              if (b.maxX >= minX && b.minX <= maxX && b.maxY >= minY && b.minY <= maxY) {
                state.selection.add(t.id);
              }
            }
          }
        }
        updateSelectionUI();
        requestViewRender();
      } else {
        requestOverlayRender();
      }
    } else if (d.type === 'lasso') {
      const poly = d.pts;
      if (poly.length >= 3) {
        if (!d.additive) state.selection.clear();
        const allowBase = isLayerVisible('base') && !isLayerLocked('base');
        const allowDraw = isLayerVisible('draw') && !isLayerLocked('draw');
        const filter = state.options.selectFilter || 'all';
        const milScale = getActiveMilUnitScale();
        const dropCanvas = getPreviewDropCanvas();
        ensureGeomCache(milScale, dropCanvas);
        const effFontMult = getTextFontMult();
        let lMinX = Infinity, lMinY = Infinity, lMaxX = -Infinity, lMaxY = -Infinity;
        for (const p of poly) {
          if (p.x < lMinX) lMinX = p.x;
          if (p.y < lMinY) lMinY = p.y;
          if (p.x > lMaxX) lMaxX = p.x;
          if (p.y > lMaxY) lMaxY = p.y;
        }
        if (allowBase || allowDraw) {
          if (filter === 'all' || filter === 'quad') {
            const quads = state.doc.quads, qC = geomCache.quadCoords, qB = geomCache.quadBounds, qF = geomCache.quadFlags;
            for (let i = 0, len = geomCache.quadCount; i < len; i++) {
              if (qF[i] & 1 ? !allowBase : !allowDraw) continue;
              const b4 = i * 4;
              if (qB[b4 + 2] < lMinX || qB[b4] > lMaxX || qB[b4 + 3] < lMinY || qB[b4 + 1] > lMaxY) continue;
              const i8 = i * 8;
              const cx = (qC[i8] + qC[i8 + 2] + qC[i8 + 4] + qC[i8 + 6]) * 0.25;
              const cy = (qC[i8 + 1] + qC[i8 + 3] + qC[i8 + 5] + qC[i8 + 7]) * 0.25;
              if (pointInPolygon(cx, cy, poly) || pointInPolygon(qC[i8], qC[i8 + 1], poly)) {
                state.selection.add(quads[i].id);
              }
            }
          }
          if (filter === 'all' || filter === 'line') {
            const lines = state.doc.lines, lC = geomCache.lineCoords, lB = geomCache.lineBounds, lF = geomCache.lineFlags;
            for (let i = 0, len = geomCache.lineCount; i < len; i++) {
              if (lF[i] & 1 ? !allowBase : !allowDraw) continue;
              const i4 = i * 4;
              if (lB[i4 + 2] < lMinX || lB[i4] > lMaxX || lB[i4 + 3] < lMinY || lB[i4 + 1] > lMaxY) continue;
              const mx = (lC[i4] + lC[i4 + 2]) * 0.5;
              const my = (lC[i4 + 1] + lC[i4 + 3]) * 0.5;
              if (pointInPolygon(mx, my, poly) || pointInPolygon(lC[i4], lC[i4 + 1], poly) || pointInPolygon(lC[i4 + 2], lC[i4 + 3], poly)) {
                state.selection.add(lines[i].id);
              }
            }
          }
          if (filter === 'all' || filter === 'circle') {
            for (const c of state.doc.circles) {
              if (c.layer === 'base' ? !allowBase : !allowDraw) continue;
              const pts = getShapePointsCanvas('circle', c);
              if (pointInPolygon(pts[2].x, pts[2].y, poly)) state.selection.add(c.id);
            }
          }
          if (filter === 'all' || filter === 'text') {
            for (const t of state.doc.texts) {
              if (t.layer === 'base' ? !allowBase : !allowDraw) continue;
              if (isSoloWtCircleText(t)) {
                const dc = getWtTextCircleWorld(t, milScale, dropCanvas, effFontMult);
                if (pointInPolygon(dc.cx, dc.cy, poly)) state.selection.add(t.id);
              } else {
                const b = getShapeBoundsCanvas('text', t);
                if (pointInPolygon((b.minX + b.maxX) * 0.5, (b.minY + b.maxY) * 0.5, poly)) state.selection.add(t.id);
              }
            }
          }
        }
        updateSelectionUI();
        requestViewRender();
      } else {
        requestOverlayRender();
      }
    } else if (d.type === 'line') {
      const dragPx = Math.hypot(sx - d.startSx, sy - d.startSy);
      if (dragPx < 5) {
        state.pendingLineStart = { x: d.x1, y: d.y1 };
      } else if (Math.hypot(d.x2 - d.x1, d.y2 - d.y1) > 1e-5) {
        addLineSymmetric(d.x1, d.y1, d.x2, d.y2, 'draw');
        pushHistory();
      }
    } else if (d.type === 'trace-crop-corner' || d.type === 'trace-crop-move' || d.type === 'trace-crop-draw') {
      const c = state.traceCrop;
      if (c.x1 - c.x0 < 0.04 || c.y1 - c.y0 < 0.04) {
        c.active = false;
        c.x0 = 0; c.y0 = 0; c.x1 = 1; c.y1 = 1;
      }
      if ($('btnTraceCropReset')) $('btnTraceCropReset').disabled = !c.active;
      scheduleLiveTracePreview();
    } else if (d.type === 'freehand') {
      if (d.stabilizerPt && d.points.length >= 1) {
        const tail = d.points[d.points.length - 1];
        if (Math.hypot(d.stabilizerPt.x - tail.x, d.stabilizerPt.y - tail.y) > 1e-5) {
          d.points.push({ x: d.stabilizerPt.x, y: d.stabilizerPt.y });
        }
      }
      if (d.points.length >= 2) {
        const simplified = rdpSimplify(d.points, state.options.simplifyTol);
        if (simplified.length >= 2) {
          addPolylineSymmetric(simplified, state.options.brushMode, state.options.brushWidth, 'draw', {
            taper: !!state.options.brushTaper,
            roundCaps: !!state.options.brushRoundCaps
          });
          pushHistory();
        }
      }
    } else if (d.type === 'rect') {
      const minX = Math.min(d.x1, d.x2), maxX = Math.max(d.x1, d.x2);
      const minY = Math.min(d.y1, d.y2), maxY = Math.max(d.y1, d.y2);
      if (maxX - minX > 1e-5 && maxY - minY > 1e-5) {
        if (state.options.shapeMode === 'quads') {
          addQuadSymmetric({ x: minX, y: minY }, { x: maxX, y: minY }, { x: maxX, y: maxY }, { x: minX, y: maxY }, 'draw');
        } else {
          addLineSymmetric(minX, minY, maxX, minY, 'draw');
          addLineSymmetric(maxX, minY, maxX, maxY, 'draw');
          addLineSymmetric(maxX, maxY, minX, maxY, 'draw');
          addLineSymmetric(minX, maxY, minX, minY, 'draw');
        }
        pushHistory();
      }
    } else if (d.type === 'circle') {
      if (d.r > 1e-5) {
        addCircleSymmetric(d.cx, d.cy, d.r);
        pushHistory();
      }
    } else if (d.type === 'shape') {
      if (d.r > 1e-5) {
        addStampSymmetric(d.cx, d.cy, d.r, d.rot);
        pushHistory();
      }
    } else if (d.type === 'eraser') {
      if (d.erasedSomething) {
        pushHistory();
        updateSelectionUI();
      }
    }

    if (d.type !== 'pan' && d.type !== 'marquee' && d.type !== 'lasso') {
      if ((d.type === 'move' || d.type === 'rotate' || d.type === 'scale' || d.type === 'vertex') && !d.moved) {
        return;
      }
      requestRender();
    }
  });

  canvas.addEventListener('dblclick', (e) => {
    if (state.tool === 'polyline' || state.tool === 'polygon' || state.tool === 'spline' || (state.tool === 'hatchfill' && state.options.hatchInput === 'poly')) {
      if (state.polyPoints.length > 2) state.polyPoints.pop();
      finishPoly(true);
    } else if (state.tool === 'select') {
      const { sx, sy } = getCanvasMousePos(e);
      const w = screenToWorld(sx, sy);
      const hit = hitTestPoint(w.x, w.y);
      if (hit && hit.kind === 'text') {
        openTextPopover(sx, sy, hit.item.x, hit.item.y, hit.item);
      } else if (hit && hit.kind === 'line') {
        state.selection.add(hit.item.id);
        selectConnectedChainFromSelection();
      }
    }
  });

  canvas.addEventListener('contextmenu', (e) => {
    if ((state.tool === 'polyline' || state.tool === 'polygon' || state.tool === 'spline' || state.tool === 'hatchfill') && state.polyPoints.length > 0) {
      e.preventDefault();
      state.polyPoints.pop();
      requestRender();
    }
  });

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const { sx, sy } = getCanvasMousePos(e);
    const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    zoomBy(factor, sx, sy);
  }, { passive: false });

  canvas.addEventListener('mouseenter', refreshCanvasRect);
  canvas.addEventListener('mouseleave', () => {
    state.pointer.inside = false;
    pendingHoverCheck = false;
    requestOverlayRender();
  });

  // =========================================================================
  // Text Input Popover
  // =========================================================================
  function syncTextPopoverModeUI() {
    const mode = $('selTextPopoverMode')?.value || 'native';
    const isEditing = !!(state.editingTextTarget && state.editingTextTarget.item);
    if ($('selTextPopoverMode')) $('selTextPopoverMode').disabled = isEditing;
    const isNative = isEditing || mode === 'native';
    if ($('textPopoverSymbolsRow')) $('textPopoverSymbolsRow').hidden = !isNative;
    if ($('textPopoverColorRow')) $('textPopoverColorRow').hidden = !isNative;
    if ($('textPopoverFontRow')) $('textPopoverFontRow').hidden = isNative;
  }

  function openTextPopover(sx, sy, wx, wy, existingTextItem) {
    const pop = $('textInputPopover');
    state.editingTextTarget = existingTextItem ? { item: existingTextItem } : { x: wx, y: wy };
    if (existingTextItem && $('selTextPopoverMode')) $('selTextPopoverMode').value = 'native';
    $('textPopoverInput').value = existingTextItem ? existingTextItem.text : '';
    $('textPopoverSize').value = existingTextItem ? existingTextItem.size : 1;
    $('textPopoverAlign').value = String(existingTextItem ? existingTextItem.align : 0);

    const hasCustomColor = !!(existingTextItem && existingTextItem.color && Number.isFinite(existingTextItem.color.r));
    if ($('chkTextPopoverColor')) $('chkTextPopoverColor').checked = hasCustomColor;
    if ($('colTextPopover')) {
      $('colTextPopover').value = hasCustomColor
        ? rgbToHex(existingTextItem.color.r, existingTextItem.color.g, existingTextItem.color.b)
        : '#34d399';
    }
    const alphaVal = hasCustomColor ? (existingTextItem.color.a ?? 255) : 255;
    if ($('rngTextPopoverAlpha')) $('rngTextPopoverAlpha').value = String(alphaVal);
    if ($('lblTextPopoverAlpha')) $('lblTextPopoverAlpha').textContent = formatAlphaPct(alphaVal);

    $('btnTextConfirm').textContent = existingTextItem ? 'Update Text' : 'Place Text';
    syncTextPopoverModeUI();

    pop.style.left = `${Math.min(canvasW - 304, Math.max(10, sx + 8))}px`;
    pop.style.top = `${Math.min(canvasH - 250, Math.max(10, sy + 8))}px`;
    pop.hidden = false;
    $('textPopoverInput').focus();
  }

  function closeTextPopover() {
    $('textInputPopover').hidden = true;
    state.editingTextTarget = null;
  }

  $('selTextPopoverMode')?.addEventListener('change', syncTextPopoverModeUI);
  $('rngTextPopoverAlpha')?.addEventListener('input', (e) => {
    if ($('lblTextPopoverAlpha')) $('lblTextPopoverAlpha').textContent = formatAlphaPct(e.target.value);
  });
  document.querySelectorAll('[data-insert-sym]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sym = btn.dataset.insertSym || '';
      const inp = $('textPopoverInput');
      if (!inp) return;
      const start = inp.selectionStart ?? inp.value.length;
      const end = inp.selectionEnd ?? inp.value.length;
      inp.value = inp.value.slice(0, start) + sym + inp.value.slice(end);
      inp.focus();
      inp.setSelectionRange(start + sym.length, start + sym.length);
    });
  });
  $('btnTextPopoverPick')?.addEventListener('click', () => {
    state.eyedropper = { mode: 'textColor' };
    canvas.classList.add('eyedropper-active');
    showToast('Click anywhere on the canvas to sample a color');
  });

  function commitVectorizedText(textVal, worldX, worldY, sizeVal, alignVal, outMode) {
    const pxPerLine = 64;
    const pad = 16;
    const fontFamily = $('selTextPopoverFont')?.value || 'sans-serif';
    const weight = $('chkTextPopoverBold')?.checked === false ? '500' : '700';
    const lines = textVal.split(/\r?\n/).filter(Boolean);
    if (!lines.length) return false;

    const estW = Math.max(...lines.map((l) => l.length), 1) * pxPerLine * 0.85 + pad * 4;
    const cw = Math.max(128, Math.min(2048, Math.ceil(estW)));
    const ch = Math.max(96, Math.min(1024, Math.ceil(lines.length * pxPerLine * 1.3 + pad * 2)));

    const tc = document.createElement('canvas');
    tc.width = cw;
    tc.height = ch;
    const tctx = tc.getContext('2d');
    tctx.fillStyle = '#ffffff';
    tctx.fillRect(0, 0, cw, ch);
    tctx.fillStyle = '#000000';
    tctx.font = `${weight} ${pxPerLine}px ${fontFamily}`;
    tctx.textAlign = 'center';
    tctx.textBaseline = 'middle';

    const totalH = lines.length * pxPerLine * 1.2;
    const startY = ch * 0.5 - totalH * 0.5 + pxPerLine * 0.6;
    for (let i = 0; i < lines.length; i++) {
      tctx.fillText(lines[i], cw * 0.5, startY + i * pxPerLine * 1.2);
    }

    const imgD = tctx.getImageData(0, 0, cw, ch).data;
    const bin = new Uint8Array(cw * ch);
    let minX = cw, maxX = 0, minY = ch, maxY = 0, ink = 0;
    for (let y = 0; y < ch; y++) {
      for (let x = 0; x < cw; x++) {
        const i = y * cw + x;
        if (imgD[i * 4] < 150) {
          bin[i] = 1;
          ink++;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (ink < 6 || maxX <= minX || maxY <= minY) return false;

    const targetH = Math.max(0.05, sizeVal) * WT_TEXT_METRICS.SIZE_SCALE * 0.82;
    const inkH = Math.max(1, maxY - minY);
    const inkW = Math.max(1, maxX - minX);
    const scalePxToWorld = targetH / inkH;
    const targetW = inkW * scalePxToWorld;
    const originX = alignVal === 1 ? worldX : (alignVal === -1 ? worldX - targetW : worldX - targetW * 0.5);
    const originY = worldY - targetH * 0.5;
    const pxToWorld = (px, py) => ({
      x: originX + (px - minX) * scalePxToWorld,
      y: originY + (py - minY) * scalePxToWorld
    });

    if (outMode === 'vecQuads') {
      const field = new Float32Array(cw * ch);
      for (let i = 0; i < cw * ch; i++) field[i] = bin[i] ? 1 : -1;
      const raw = extractMarchingContours(field, cw, ch);
      const closed = raw
        .filter((c) => c.closed && c.pts.length >= 4)
        .map((c) => rdpSimplify(c.pts, 0.55))
        .filter((pts) => pts.length >= 3);
      const outers = nestClosedContoursWithHoles(closed);
      for (const grp of outers) {
        if (grp.area < 3) continue;
        const bridged = bridgeHolesIntoOuter(grp.pts, grp.holes);
        const wPoly = bridged.map((p) => pxToWorld(p.x, p.y));
        const qs = triangulatePolygonToQuads(wPoly);
        for (const q of qs) {
          const safe = BlkParser.sanitizeQuadVertices(q[0], q[1], q[2], q[3]);
          for (const sq of safe) addQuadSymmetric(sq.tl, sq.tr, sq.br, sq.bl, 'draw');
        }
      }
    } else {
      const thinned = thinMaskZhangSuen(bin, cw, ch);
      pruneSkeletonSpurs(thinned, cw, ch, 2);
      const chains = extractSkeletonGraphAndMerge(thinned, cw, ch);
      for (const chItem of chains) {
        if (chItem.pts.length < 2) continue;
        const { pts: sm, corners } = smoothPolylineTaubin(chItem.pts, 2, { closed: chItem.closed });
        const simp = piecewiseRdpSimplify(sm, corners, 0.55, chItem.closed);
        const wPts = simp.map((p) => pxToWorld(p.x, p.y));
        addPolylineSymmetric(wPts, 'lines', state.options.brushWidth, 'draw', { closed: chItem.closed });
      }
    }
    return true;
  }

  $('btnTextCancel').addEventListener('click', closeTextPopover);
  $('btnTextConfirm').addEventListener('click', () => {
    const target = state.editingTextTarget;
    if (!target) return;
    const textVal = $('textPopoverInput').value.trim();
    const sizeVal = Math.max(0.01, parseFloat($('textPopoverSize').value) || 1);
    const alignVal = parseInt($('textPopoverAlign').value, 10) || 0;
    const outMode = $('selTextPopoverMode')?.value || 'native';
    const useColor = !!$('chkTextPopoverColor')?.checked;
    const rgb = useColor && $('colTextPopover') ? hexToRgb($('colTextPopover').value) : null;
    const alpha = useColor ? Math.max(10, Math.min(255, parseInt($('rngTextPopoverAlpha')?.value, 10) || 255)) : 255;
    const colorObj = rgb ? { r: rgb.r, g: rgb.g, b: rgb.b, a: alpha } : null;

    if (!textVal) {
      closeTextPopover();
      return;
    }

    if (target.item) {
      target.item.text = textVal;
      target.item.size = sizeVal;
      target.item.align = alignVal;
      target.item.color = colorObj ? { ...colorObj } : null;
    } else if (outMode === 'vecLines' || outMode === 'vecQuads') {
      if (!commitVectorizedText(textVal, target.x, target.y, sizeVal, alignVal, outMode)) {
        showToast('Could not vectorize text; try native WT text', 'warn');
        return;
      }
    } else {
      const th = state.options.defaultThousandth;
      const mv = state.options.defaultMove;
      for (const { sx, sy } of getMirrorTransforms()) {
        state.doc.texts.push({
          id: BlkParser.nextId('text'),
          layer: 'draw',
          text: textVal,
          x: fromCanvasUnit(target.x * sx, th),
          y: fromCanvasUnit(target.y * sy, th),
          size: sizeVal,
          align: alignVal,
          move: mv,
          thousandth: th,
          highlight: false,
          color: colorObj ? { ...colorObj } : null,
          ...makeDefaultRadialFields(target.x * sx, target.y * sy)
        });
      }
    }
    pushHistory();
    closeTextPopover();
    updateSelectionUI();
    requestRender();
  });

  $('textPopoverInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      $('btnTextConfirm').click();
    } else if (e.key === 'Escape') {
      closeTextPopover();
    }
  });

  // =========================================================================
  // Studio-Grade Sub-Pixel & Topology-Aware Auto-Draw Vectorizer + SVG Import
  // =========================================================================

  /**
   * Eight-connected Zhang-Suen thinning on a 1px-padded binary canvas so edges touching crop borders stay intact.
   */
  function thinMaskZhangSuen(srcBin, w, h) {
    const pw = w + 2;
    const ph = h + 2;
    const buf = new Uint8Array(pw * ph);
    const active = new Int32Array(w * h);
    let activeLen = 0;

    for (let y = 0; y < h; y++) {
      const sOff = y * w;
      const dOff = (y + 1) * pw + 1;
      for (let x = 0; x < w; x++) {
        if (srcBin[sOff + x]) {
          const pi = dOff + x;
          buf[pi] = 1;
          active[activeLen++] = pi;
        }
      }
    }

    const toClear = [];
    for (let iter = 0; iter < 96 && activeLen > 0; iter++) {
      let changed = false;
      for (let step = 0; step < 2; step++) {
        toClear.length = 0;
        for (let k = 0; k < activeLen; k++) {
          const i = active[k];
          if (!buf[i]) continue;
          const p2 = buf[i - pw], p3 = buf[i - pw + 1], p4 = buf[i + 1], p5 = buf[i + pw + 1];
          const p6 = buf[i + pw], p7 = buf[i + pw - 1], p8 = buf[i - 1], p9 = buf[i - pw - 1];
          const B = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
          if (B < 2 || B > 6) continue;
          const A =
            (!p2 && p3 ? 1 : 0) + (!p3 && p4 ? 1 : 0) + (!p4 && p5 ? 1 : 0) + (!p5 && p6 ? 1 : 0) +
            (!p6 && p7 ? 1 : 0) + (!p7 && p8 ? 1 : 0) + (!p8 && p9 ? 1 : 0) + (!p9 && p2 ? 1 : 0);
          if (A !== 1) continue;
          if (step === 0) {
            if (p2 * p4 * p6 !== 0 || p4 * p6 * p8 !== 0) continue;
          } else {
            if (p2 * p4 * p8 !== 0 || p2 * p6 * p8 !== 0) continue;
          }
          toClear.push(i);
        }
        if (toClear.length > 0) {
          changed = true;
          for (let k = 0; k < toClear.length; k++) buf[toClear[k]] = 0;
          let writeIdx = 0;
          for (let k = 0; k < activeLen; k++) {
            if (buf[active[k]]) active[writeIdx++] = active[k];
          }
          activeLen = writeIdx;
        }
      }
      if (!changed) break;
    }

    const out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      const sOff = (y + 1) * pw + 1;
      const dOff = y * w;
      for (let x = 0; x < w; x++) out[dOff + x] = buf[sOff + x];
    }
    return out;
  }

  /**
   * Prune short dead-end twig spurs attached to junctions without ever breaking connected junction spans.
   */
  function pruneSkeletonSpurs(edges, w, h, maxSpurLen) {
    if (!maxSpurLen || maxSpurLen <= 0) return;
    const dirs = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]];
    const deg = new Uint8Array(w * h);

    function computeDeg(i) {
      if (!edges[i]) return 0;
      const x = i % w, y = (i / w) | 0;
      let d = 0;
      for (let k = 0; k < 8; k++) {
        const nx = x + dirs[k][0], ny = y + dirs[k][1];
        if (nx >= 0 && nx < w && ny >= 0 && ny < h && edges[ny * w + nx]) d++;
      }
      return d;
    }

    let prunedAny = true;
    let passes = 0;
    while (prunedAny && passes++ < 2) {
      prunedAny = false;
      for (let i = 0; i < w * h; i++) deg[i] = edges[i] ? computeDeg(i) : 0;

      for (let i = 0; i < w * h; i++) {
        if (!edges[i] || deg[i] !== 1) continue;
        const twig = [i];
        let prev = -1;
        let curr = i;
        let junctionPx = -1;

        for (let step = 0; step < maxSpurLen; step++) {
          const x = curr % w, y = (curr / w) | 0;
          let next = -1;
          for (let k = 0; k < 8; k++) {
            const nx = x + dirs[k][0], ny = y + dirs[k][1];
            if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
            const ni = ny * w + nx;
            if (ni !== prev && edges[ni]) {
              next = ni;
              break;
            }
          }
          if (next < 0) break;
          const liveNextDeg = computeDeg(next);
          if (liveNextDeg >= 3) {
            junctionPx = next;
            break;
          }
          if (liveNextDeg !== 2) break;
          twig.push(next);
          prev = curr;
          curr = next;
        }

        if (junctionPx >= 0 && twig.length <= maxSpurLen) {
          // Only prune if the junction retains >= 2 remaining foreground neighbors outside this twig
          const jx = junctionPx % w, jy = (junctionPx / w) | 0;
          let outsideNeighbors = 0;
          for (let k = 0; k < 8; k++) {
            const nx = jx + dirs[k][0], ny = jy + dirs[k][1];
            if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
            const ni = ny * w + nx;
            if (edges[ni] && twig.indexOf(ni) === -1) outsideNeighbors++;
          }
          if (outsideNeighbors >= 2) {
            for (const px of twig) {
              edges[px] = 0;
              deg[px] = 0;
            }
            deg[junctionPx] = computeDeg(junctionPx);
            prunedAny = true;
          }
        }
      }
    }
  }

  /**
   * Extract a topological skeleton graph with clustered Junction Super-Nodes,
   * then merge tangent-aligned crossing branches across X-junctions and T-crossbars.
   */
  function extractSkeletonGraphAndMerge(edges, w, h, opts = {}) {
    const N = w * h;
    const dirs = [
      [1, 0], [0, 1], [-1, 0], [0, -1],
      [1, 1], [-1, 1], [-1, -1], [1, -1]
    ];
    const deg = new Uint8Array(N);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (!edges[i]) continue;
        let d = 0;
        for (let k = 0; k < 8; k++) {
          const nx = x + dirs[k][0], ny = y + dirs[k][1];
          if (nx >= 0 && nx < w && ny >= 0 && ny < h && edges[ny * w + nx]) d++;
        }
        deg[i] = d;
      }
    }

    const nodeOfPixel = new Int32Array(N).fill(-1);
    const nodes = [];

    // 1. Cluster adjacent degree >= 3 junction pixels into single Junction Super-Nodes
    for (let i = 0; i < N; i++) {
      if (!edges[i] || deg[i] < 3 || nodeOfPixel[i] >= 0) continue;
      const nodeId = nodes.length;
      const queue = [i];
      nodeOfPixel[i] = nodeId;
      let sx = 0, sy = 0;
      const pixels = [];
      while (queue.length > 0) {
        const curr = queue.pop();
        pixels.push(curr);
        const cx = curr % w, cy = (curr / w) | 0;
        sx += cx + 0.5;
        sy += cy + 0.5;
        for (let k = 0; k < 8; k++) {
          const nx = cx + dirs[k][0], ny = cy + dirs[k][1];
          if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
          const ni = ny * w + nx;
          if (edges[ni] && deg[ni] >= 3 && nodeOfPixel[ni] < 0) {
            nodeOfPixel[ni] = nodeId;
            queue.push(ni);
          }
        }
      }
      nodes.push({
        id: nodeId,
        isJunction: true,
        centroid: { x: sx / pixels.length, y: sy / pixels.length },
        pixels
      });
    }

    // 2. Register degree-1 pixels as Endpoint Nodes
    for (let i = 0; i < N; i++) {
      if (!edges[i] || deg[i] !== 1 || nodeOfPixel[i] >= 0) continue;
      const nodeId = nodes.length;
      nodeOfPixel[i] = nodeId;
      nodes.push({
        id: nodeId,
        isJunction: false,
        centroid: { x: (i % w) + 0.5, y: ((i / w) | 0) + 0.5 },
        pixels: [i]
      });
    }

    const visitedChain = new Uint8Array(N);
    const seenDirect = new Set();
    const rawEdges = [];

    // 3. Walk all non-junction pixel chains between nodes (guarantees shared exact node centroids!)
    for (const node of nodes) {
      for (const pIdx of node.pixels) {
        const px = pIdx % w, py = (pIdx / w) | 0;
        for (let k = 0; k < 8; k++) {
          const nx = px + dirs[k][0], ny = py + dirs[k][1];
          if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
          const ni = ny * w + nx;
          if (!edges[ni]) continue;

          if (nodeOfPixel[ni] >= 0) {
            const otherNode = nodeOfPixel[ni];
            if (otherNode === node.id) continue;
            const pairKey = `${Math.min(node.id, otherNode)}_${Math.max(node.id, otherNode)}`;
            if (seenDirect.has(pairKey)) continue;
            seenDirect.add(pairKey);
            rawEdges.push({
              pts: [{ ...node.centroid }, { ...nodes[otherNode].centroid }],
              startNode: node.id,
              endNode: otherNode,
              closed: false
            });
            continue;
          }

          if (visitedChain[ni]) continue;
          const pts = [{ ...node.centroid }];
          let prev = pIdx;
          let curr = ni;
          visitedChain[curr] = 1;
          pts.push({ x: (curr % w) + 0.5, y: ((curr / w) | 0) + 0.5 });

          let endNode = -1;
          let guard = 0;
          while (guard++ < N) {
            const cx = curr % w, cy = (curr / w) | 0;
            let nextPx = -1;
            let nextIsNode = false;

            for (let m = 0; m < 8; m++) {
              const mx = cx + dirs[m][0], my = cy + dirs[m][1];
              if (mx < 0 || mx >= w || my < 0 || my >= h) continue;
              const mi = my * w + mx;
              if (!edges[mi] || mi === prev) continue;
              if (nodeOfPixel[mi] >= 0) {
                // Only count junction node if it isn't the starting node within the first step unless it's a valid return loop
                if (nodeOfPixel[mi] === node.id && pts.length <= 2) continue;
                nextPx = mi;
                nextIsNode = true;
                break;
              }
              if (!visitedChain[mi]) {
                nextPx = mi;
                break;
              }
            }

            if (nextPx < 0) break;
            if (nextIsNode) {
              endNode = nodeOfPixel[nextPx];
              pts.push({ ...nodes[endNode].centroid });
              break;
            }
            visitedChain[nextPx] = 1;
            pts.push({ x: (nextPx % w) + 0.5, y: ((nextPx / w) | 0) + 0.5 });
            prev = curr;
            curr = nextPx;
          }

          if (pts.length >= 2) {
            rawEdges.push({
              pts,
              startNode: node.id,
              endNode,
              closed: false
            });
          }
        }
      }
    }

    // 4. Walk isolated closed loops (all pixels deg === 2, no nodes)
    for (let i = 0; i < N; i++) {
      if (!edges[i] || deg[i] < 2 || nodeOfPixel[i] >= 0 || visitedChain[i]) continue;
      const loopPts = [];
      let prev = -1;
      let curr = i;
      let guard = 0;
      while (guard++ < N) {
        visitedChain[curr] = 1;
        loopPts.push({ x: (curr % w) + 0.5, y: ((curr / w) | 0) + 0.5 });
        const cx = curr % w, cy = (curr / w) | 0;
        let nextPx = -1;
        for (let m = 0; m < 8; m++) {
          const mx = cx + dirs[m][0], my = cy + dirs[m][1];
          if (mx < 0 || mx >= w || my < 0 || my >= h) continue;
          const mi = my * w + mx;
          if (mi !== prev && edges[mi] && nodeOfPixel[mi] < 0 && !visitedChain[mi]) {
            nextPx = mi;
            break;
          }
        }
        if (nextPx < 0) break;
        prev = curr;
        curr = nextPx;
      }
      if (loopPts.length >= 3) {
        const first = loopPts[0], last = loopPts[loopPts.length - 1];
        const isClosed = Math.hypot(first.x - last.x, first.y - last.y) <= 2.2;
        if (isClosed) loopPts.push({ x: first.x, y: first.y });
        rawEdges.push({ pts: loopPts, startNode: -1, endNode: -1, closed: isClosed });
      }
    }

    // 5. Merge collinear / smooth X-crossing & T-crossbar branches across Junction Super-Nodes
    const nodeInc = new Map();
    function addInc(nodeId, edgeIdx, atStart) {
      if (nodeId < 0 || !nodes[nodeId].isJunction) return;
      if (!nodeInc.has(nodeId)) nodeInc.set(nodeId, []);
      nodeInc.get(nodeId).push({ edgeIdx, atStart });
    }
    rawEdges.forEach((e, idx) => {
      addInc(e.startNode, idx, true);
      addInc(e.endNode, idx, false);
    });

    function edgeOutwardDir(edgeIdx, atStart) {
      const pts = rawEdges[edgeIdx].pts;
      if (pts.length < 2) return { x: 1, y: 0 };
      const p0 = atStart ? pts[0] : pts[pts.length - 1];
      let target = atStart ? pts[pts.length - 1] : pts[0];
      const maxSteps = Math.min(pts.length - 1, 8);
      for (let k = 1; k <= maxSteps; k++) {
        const pt = atStart ? pts[k] : pts[pts.length - 1 - k];
        target = pt;
        if (Math.hypot(pt.x - p0.x, pt.y - p0.y) >= 4.0) break;
      }
      const dx = target.x - p0.x, dy = target.y - p0.y;
      const len = Math.hypot(dx, dy) || 1;
      return { x: dx / len, y: dy / len };
    }

    // endMatch.get("edgeIdx:0|1") => partner "edgeIdx:0|1"
    const endMatch = new Map();
    const unmergedTStems = []; // { edgeIdx, atStart, junctionNodeId }
    const consumedEdge = new Uint8Array(rawEdges.length);

    // 5a. Collapse short fused bridges between pairs of degree-3 Y-junctions (acute >--< X-crossings only; protect H-rungs)
    const resScale = Math.max(0.5, opts.resScale || 1);
    const maxBridgeSpan = Math.max(7, Math.min(12, 8 * Math.sqrt(resScale)));
    for (let bi = 0; bi < rawEdges.length; bi++) {
      if (consumedEdge[bi]) continue;
      const be = rawEdges[bi];
      const n1 = be.startNode, n2 = be.endNode;
      if (n1 < 0 || n2 < 0 || n1 === n2) continue;
      if (!nodes[n1].isJunction || !nodes[n2].isJunction) continue;
      const list1 = nodeInc.get(n1) || [];
      const list2 = nodeInc.get(n2) || [];
      if (list1.length !== 3 || list2.length !== 3) continue;
      if (be.pts.length > 18) continue;
      const bdxRaw = nodes[n2].centroid.x - nodes[n1].centroid.x;
      const bdyRaw = nodes[n2].centroid.y - nodes[n1].centroid.y;
      const spanDist = Math.hypot(bdxRaw, bdyRaw);
      if (spanDist < 1e-4 || spanDist > maxBridgeSpan) continue;
      const bdx = bdxRaw / spanDist;
      const bdy = bdyRaw / spanDist;

      const arms1 = list1.filter((inc) => inc.edgeIdx !== bi);
      const arms2 = list2.filter((inc) => inc.edgeIdx !== bi);
      if (arms1.length !== 2 || arms2.length !== 2) continue;

      const d10 = edgeOutwardDir(arms1[0].edgeIdx, arms1[0].atStart);
      const d11 = edgeOutwardDir(arms1[1].edgeIdx, arms1[1].atStart);
      const d20 = edgeOutwardDir(arms2[0].edgeIdx, arms2[0].atStart);
      const d21 = edgeOutwardDir(arms2[1].edgeIdx, arms2[1].atStart);

      // Require >--< geometry (arms1 point away from bridge, arms2 point outward past n2)
      if ((d10.x * bdx + d10.y * bdy) > -0.45 || (d11.x * bdx + d11.y * bdy) > -0.45) continue;
      if ((d20.x * bdx + d20.y * bdy) < 0.45 || (d21.x * bdx + d21.y * bdy) < 0.45) continue;

      const sA1 = -(d10.x * d20.x + d10.y * d20.y);
      const sA2 = -(d11.x * d21.x + d11.y * d21.y);
      const sB1 = -(d10.x * d21.x + d10.y * d21.y);
      const sB2 = -(d11.x * d20.x + d11.y * d20.y);

      const validA = sA1 >= 0.72 && sA2 >= 0.72;
      const validB = sB1 >= 0.72 && sB2 >= 0.72;
      if (!validA && !validB) continue;

      const useB = validB && (!validA || (sB1 + sB2 > sA1 + sA2));
      const p1 = { a: arms1[0], b: useB ? arms2[1] : arms2[0] };
      const p2 = { a: arms1[1], b: useB ? arms2[0] : arms2[1] };

      const ka1 = `${p1.a.edgeIdx}:${p1.a.atStart ? 0 : 1}`;
      const kb1 = `${p1.b.edgeIdx}:${p1.b.atStart ? 0 : 1}`;
      const ka2 = `${p2.a.edgeIdx}:${p2.a.atStart ? 0 : 1}`;
      const kb2 = `${p2.b.edgeIdx}:${p2.b.atStart ? 0 : 1}`;
      if (endMatch.has(ka1) || endMatch.has(kb1) || endMatch.has(ka2) || endMatch.has(kb2)) continue;

      const mid = {
        x: (nodes[n1].centroid.x + nodes[n2].centroid.x) * 0.5,
        y: (nodes[n1].centroid.y + nodes[n2].centroid.y) * 0.5
      };
      const snapEnd = (inc) => {
        const pts = rawEdges[inc.edgeIdx].pts;
        if (inc.atStart) pts[0] = { x: mid.x, y: mid.y };
        else pts[pts.length - 1] = { x: mid.x, y: mid.y };
      };
      snapEnd(p1.a); snapEnd(p1.b); snapEnd(p2.a); snapEnd(p2.b);

      endMatch.set(ka1, kb1); endMatch.set(kb1, ka1);
      endMatch.set(ka2, kb2); endMatch.set(kb2, ka2);
      consumedEdge[bi] = 1;
    }

    for (const [nodeId, list] of nodeInc.entries()) {
      const activeList = list.filter((inc) => !consumedEdge[inc.edgeIdx]);
      const dirsList = activeList.map((inc) => ({ ...inc, dir: edgeOutwardDir(inc.edgeIdx, inc.atStart) }));
      const pairs = [];
      for (let a = 0; a < dirsList.length; a++) {
        for (let b = a + 1; b < dirsList.length; b++) {
          const ia = dirsList[a], ib = dirsList[b];
          if (ia.edgeIdx === ib.edgeIdx) continue;
          const align = -(ia.dir.x * ib.dir.x + ia.dir.y * ib.dir.y); // 1.0 = straight 180 deg across junction
          if (align >= 0.72) {
            pairs.push({ a: ia, b: ib, align });
          }
        }
      }
      pairs.sort((u, v) => v.align - u.align);
      const usedEnd = new Set();
      for (const p of pairs) {
        const ka = `${p.a.edgeIdx}:${p.a.atStart ? 0 : 1}`;
        const kb = `${p.b.edgeIdx}:${p.b.atStart ? 0 : 1}`;
        if (endMatch.has(ka) || endMatch.has(kb) || usedEnd.has(ka) || usedEnd.has(kb)) continue;
        usedEnd.add(ka);
        usedEnd.add(kb);
        endMatch.set(ka, kb);
        endMatch.set(kb, ka);
      }
      for (const inc of activeList) {
        const k = `${inc.edgeIdx}:${inc.atStart ? 0 : 1}`;
        if (!usedEnd.has(k) && !endMatch.has(k)) {
          unmergedTStems.push({ edgeIdx: inc.edgeIdx, atStart: inc.atStart, junctionNodeId: nodeId });
        }
      }
    }

    // Stitch paired edges into long unbroken strokes
    const outChains = [];

    function appendEdgePts(targetPts, edgeIdx, forward) {
      const src = rawEdges[edgeIdx].pts;
      if (forward) {
        for (let k = targetPts.length ? 1 : 0; k < src.length; k++) targetPts.push({ ...src[k] });
      } else {
        for (let k = targetPts.length ? src.length - 2 : src.length - 1; k >= 0; k--) targetPts.push({ ...src[k] });
      }
    }

    function walkMatchedChain(startEdge, forwardInit) {
      // Trace backwards to find true open chain start if possible
      let curEdge = startEdge;
      let curEnterSide = forwardInit ? 0 : 1; // 0 = entering at start, going to 1 (end)
      const visitedLocal = new Set([startEdge]);

      while (true) {
        const prevPartner = endMatch.get(`${curEdge}:${curEnterSide}`);
        if (!prevPartner) break;
        const [pEdgeStr, pSideStr] = prevPartner.split(':');
        const pEdge = parseInt(pEdgeStr, 10);
        const pSide = parseInt(pSideStr, 10);
        if (visitedLocal.has(pEdge) || consumedEdge[pEdge]) break;
        visitedLocal.add(pEdge);
        curEdge = pEdge;
        curEnterSide = pSide === 0 ? 1 : 0; // enter other side of partner
      }

      const combinedPts = [];
      const edgeIdsInChain = [];
      let walkEdge = curEdge;
      let walkForward = curEnterSide === 0;
      let closedLoop = false;

      while (true) {
        if (consumedEdge[walkEdge]) {
          if (walkEdge === curEdge && edgeIdsInChain.length >= 2) closedLoop = true;
          break;
        }
        consumedEdge[walkEdge] = 1;
        edgeIdsInChain.push(walkEdge);
        appendEdgePts(combinedPts, walkEdge, walkForward);

        const exitSide = walkForward ? 1 : 0;
        const nextPartner = endMatch.get(`${walkEdge}:${exitSide}`);
        if (!nextPartner) break;
        const [nEdgeStr, nSideStr] = nextPartner.split(':');
        const nEdge = parseInt(nEdgeStr, 10);
        const nSide = parseInt(nSideStr, 10);
        if (nEdge === curEdge && edgeIdsInChain.length >= 1) {
          closedLoop = true;
          break;
        }
        walkEdge = nEdge;
        walkForward = nSide === 0;
      }

      const baseEdge = rawEdges[curEdge];
      const lastEdge = rawEdges[walkEdge];
      const startNodeId = curEnterSide === 0 ? baseEdge.startNode : baseEdge.endNode;
      const exitSideFinal = walkForward ? 1 : 0;
      const endNodeId = exitSideFinal === 1 ? lastEdge.endNode : lastEdge.startNode;
      const isClosedOut = rawEdges.length === 1 ? baseEdge.closed : (baseEdge.closed || closedLoop);
      return {
        pts: combinedPts,
        closed: isClosedOut,
        startJunction: !isClosedOut && startNodeId >= 0 && nodes[startNodeId]?.isJunction ? startNodeId : -1,
        endJunction: !isClosedOut && endNodeId >= 0 && nodes[endNodeId]?.isJunction ? endNodeId : -1,
        mergedCount: edgeIdsInChain.length
      };
    }

    // Walk unmerged-start chains first, then any remaining closed crossing rings
    for (let ei = 0; ei < rawEdges.length; ei++) {
      if (consumedEdge[ei]) continue;
      if (!endMatch.has(`${ei}:0`) || !endMatch.has(`${ei}:1`)) {
        outChains.push(walkMatchedChain(ei, true));
      }
    }
    for (let ei = 0; ei < rawEdges.length; ei++) {
      if (!consumedEdge[ei]) {
        outChains.push(walkMatchedChain(ei, true));
      }
    }

    return outChains;
  }

  /**
   * Extract smooth sub-pixel Marching Squares contours as pixel-space closed or open chains.
   * Field samples sit at pixel centers (x + 0.5, y + 0.5).
   */
  function extractMarchingContours(field, w, h) {
    const table = [
      [], [[3, 2]], [[2, 1]], [[3, 1]],
      [[0, 1]], [[0, 3], [2, 1]], [[0, 2]], [[3, 0]],
      [[3, 0]], [[0, 2]], [[0, 1], [3, 2]], [[0, 1]],
      [[3, 1]], [[2, 1]], [[3, 2]], []
    ];
    const adj = new Map();
    const ptPool = [];
    const keyToId = new Map();

    function getVertexId(px, py) {
      const k = `${Math.round(px * 60)},${Math.round(py * 60)}`;
      let id = keyToId.get(k);
      if (id === undefined) {
        id = ptPool.length;
        ptPool.push({ x: px, y: py });
        keyToId.set(k, id);
        adj.set(id, []);
      }
      return id;
    }

    function interp(x1, y1, v1, x2, y2, v2) {
      const denom = v1 - v2;
      const t = Math.abs(denom) < 1e-5 ? 0.5 : Math.max(0, Math.min(1, v1 / denom));
      return { x: x1 + (x2 - x1) * t + 0.5, y: y1 + (y2 - y1) * t + 0.5 };
    }

    const rawSegs = [];
    for (let y = 0; y < h - 1; y++) {
      for (let x = 0; x < w - 1; x++) {
        const i = y * w + x;
        const v0 = field[i], v1 = field[i + 1], v2 = field[i + w + 1], v3 = field[i + w];
        const idx = (v0 > 0 ? 8 : 0) | (v1 > 0 ? 4 : 0) | (v2 > 0 ? 2 : 0) | (v3 > 0 ? 1 : 0);
        const pairs = table[idx];
        if (!pairs || pairs.length === 0) continue;

        const edgePt = (e) => {
          if (e === 0) return interp(x, y, v0, x + 1, y, v1);
          if (e === 1) return interp(x + 1, y, v1, x + 1, y + 1, v2);
          if (e === 2) return interp(x, y + 1, v3, x + 1, y + 1, v2);
          return interp(x, y, v0, x, y + 1, v3);
        };

        for (const [eA, eB] of pairs) {
          const pA = edgePt(eA);
          const pB = edgePt(eB);
          const u = getVertexId(pA.x, pA.y);
          const v = getVertexId(pB.x, pB.y);
          if (u !== v) {
            const segId = rawSegs.length;
            rawSegs.push({ u, v, used: false });
            adj.get(u).push({ to: v, segId });
            adj.get(v).push({ to: u, segId });
          }
        }
      }
    }

    const chains = [];
    for (let s = 0; s < rawSegs.length; s++) {
      if (rawSegs[s].used) continue;
      rawSegs[s].used = true;
      const forward = [ptPool[rawSegs[s].v]];
      const backward = [ptPool[rawSegs[s].u]];

      let curr = rawSegs[s].v;
      while (true) {
        const list = adj.get(curr) || [];
        const nextEdge = list.find((e) => !rawSegs[e.segId].used);
        if (!nextEdge) break;
        rawSegs[nextEdge.segId].used = true;
        curr = nextEdge.to;
        forward.push(ptPool[curr]);
      }

      curr = rawSegs[s].u;
      while (true) {
        const list = adj.get(curr) || [];
        const nextEdge = list.find((e) => !rawSegs[e.segId].used);
        if (!nextEdge) break;
        rawSegs[nextEdge.segId].used = true;
        curr = nextEdge.to;
        backward.push(ptPool[curr]);
      }

      backward.reverse();
      const chain = backward.concat(forward);
      if (chain.length >= 2) {
        const closed = chain.length >= 4 && Math.hypot(chain[0].x - chain[chain.length - 1].x, chain[0].y - chain[chain.length - 1].y) <= 0.8;
        chains.push({ pts: chain, closed });
      }
    }
    return chains;
  }

  /**
   * Organize closed pixel-space contours into outer shapes and their directly enclosed holes (e.g. eye glints).
   */
  function nestClosedContoursWithHoles(closedLoops) {
    const items = closedLoops.map((loop, idx) => {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const p of loop) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
      return {
        idx,
        pts: loop,
        area: Math.abs(polySignedArea(loop)),
        minX, maxX, minY, maxY,
        testPt: loop[0],
        parent: -1,
        depth: 0,
        holes: []
      };
    });

    items.sort((a, b) => b.area - a.area);
    for (let i = 0; i < items.length; i++) {
      const c = items[i];
      let parentIdx = -1;
      let depth = 0;
      for (let j = i - 1; j >= 0; j--) {
        const p = items[j];
        if (c.minX < p.minX || c.maxX > p.maxX || c.minY < p.minY || c.maxY > p.maxY) continue;
        if (pointInPolygon(c.testPt.x, c.testPt.y, p.pts)) {
          depth++;
          if (parentIdx === -1) parentIdx = j;
        }
      }
      c.parent = parentIdx;
      c.depth = depth;
    }

    const outers = [];
    for (let i = 0; i < items.length; i++) {
      if (items[i].depth % 2 === 0) {
        outers.push(items[i]);
      } else if (items[i].parent >= 0) {
        items[items[i].parent].holes.push(items[i].pts);
      }
    }
    return outers;
  }

  /**
   * Resolve working pixel dimensions for tracing with custom, native 1x, or 2x supersampling
   * while respecting MAX_TRACE_DIM and MAX_TRACE_PIXELS performance guardrails.
   */
  function resolveTraceDimensions(img, cropWFrac, cropHFrac) {
    const resMode = $('selTraceResMode')?.value || 'custom';
    const sliderMaxDim = parseInt($('rngTraceRes')?.value, 10) || 960;
    const sw = Math.max(4, cropWFrac * img.width);
    const sh = Math.max(4, cropHFrac * img.height);
    const cropAspect = sw / sh;
    const rawLong = Math.max(sw, sh);

    let targetLong = sliderMaxDim;
    if (resMode === 'native') targetLong = Math.round(rawLong);
    else if (resMode === 'supersample2x') targetLong = Math.round(rawLong * 2);

    let capped = targetLong > MAX_TRACE_DIM;
    const clampedLong = Math.max(32, Math.min(MAX_TRACE_DIM, targetLong));
    let w, h;
    if (sw >= sh) {
      w = clampedLong;
      h = Math.max(16, Math.round(w / cropAspect));
    } else {
      h = clampedLong;
      w = Math.max(16, Math.round(h * cropAspect));
    }
    if (w * h > MAX_TRACE_PIXELS) {
      const s = Math.sqrt(MAX_TRACE_PIXELS / (w * h));
      w = Math.max(32, Math.floor(w * s));
      h = Math.max(16, Math.floor(h * s));
      capped = true;
    }
    const resScale = Math.max(w / cropWFrac, h / cropHFrac) / 640;
    return { w, h, sw, sh, resScale, resMode, capped };
  }

  /**
   * Sample unblurred luminance at higher resolution when source image exceeds working grid.
   */
  function sampleUnblurredReference(img, sx, sy, sw, sh, w, h, fallbackRawLum, invert) {
    const srcLong = Math.max(sw, sh);
    const workLong = Math.max(w, h);
    if (srcLong <= workLong * 1.15) {
      return { rawLum: fallbackRawLum, w, h, scaleX: 1, scaleY: 1 };
    }
    const factor = Math.min(2, srcLong / workLong);
    let hiW = Math.min(MAX_TRACE_DIM, Math.round(w * factor));
    let hiH = Math.min(MAX_TRACE_DIM, Math.round(h * factor));
    if (hiW * hiH > MAX_TRACE_PIXELS) {
      const s = Math.sqrt(MAX_TRACE_PIXELS / (hiW * hiH));
      hiW = Math.max(w, Math.floor(hiW * s));
      hiH = Math.max(h, Math.floor(hiH * s));
    }
    if (hiW <= w && hiH <= h) {
      return { rawLum: fallbackRawLum, w, h, scaleX: 1, scaleY: 1 };
    }
    const off = document.createElement('canvas');
    off.width = hiW;
    off.height = hiH;
    const octx = off.getContext('2d');
    octx.imageSmoothingEnabled = true;
    octx.imageSmoothingQuality = 'high';
    octx.drawImage(img, sx, sy, sw, sh, 0, 0, hiW, hiH);
    const data = octx.getImageData(0, 0, hiW, hiH).data;
    const n = hiW * hiH;
    const hiRawLum = new Float32Array(n);
    const bg = invert ? 0 : 255;
    for (let i = 0; i < n; i++) {
      const idx = i * 4;
      const a = data[idx + 3] / 255;
      const rC = data[idx] * a + bg * (1 - a);
      const gC = data[idx + 1] * a + bg * (1 - a);
      const bC = data[idx + 2] * a + bg * (1 - a);
      const stdLum = 0.299 * rC + 0.587 * gC + 0.114 * bC;
      const chromaDark = invert ? Math.max(rC, gC, bC) : Math.min(rC, gC, bC);
      let l = 0.5 * stdLum + 0.5 * chromaDark;
      if (invert) l = 255 - l;
      hiRawLum[i] = l;
    }
    return { rawLum: hiRawLum, w: hiW, h: hiH, scaleX: hiW / w, scaleY: hiH / h };
  }

  /**
   * Separable edge-preserving bilateral filter to flatten smooth shading gradients into clean cel-shaded regions.
   */
  function applyEdgePreservingCelFlatten(lum, alpha, w, h, strength) {
    const N = w * h;
    if (!strength || strength <= 0) return new Float32Array(lum);

    const sigmaR = 14 + strength * 7;
    const invTwoSigR2 = 1 / (2 * sigmaR * sigmaR);
    const rangeLut = new Float32Array(256);
    for (let d = 0; d < 256; d++) {
      rangeLut[d] = Math.exp(-(d * d) * invTwoSigR2);
    }

    const rad = Math.min(8, 2 + strength * 2);
    const sigmaS = Math.max(1.5, rad * 0.75);
    const invTwoSigS2 = 1 / (2 * sigmaS * sigmaS);
    const spaceW = new Float32Array(rad * 2 + 1);
    for (let k = -rad; k <= rad; k++) {
      spaceW[k + rad] = Math.exp(-(k * k) * invTwoSigS2);
    }

    let cur = new Float32Array(lum);
    const tmp = new Float32Array(N);
    const passes = strength >= 3 ? 2 : 1;

    for (let pass = 0; pass < passes; pass++) {
      // Horizontal pass
      for (let y = 0; y < h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) {
          const i = row + x;
          if (alpha[i] < 40) { tmp[i] = cur[i]; continue; }
          const center = cur[i];
          let sum = 0, wSum = 0;
          const k0 = Math.max(-rad, -x);
          const k1 = Math.min(rad, w - 1 - x);
          for (let k = k0; k <= k1; k++) {
            const ni = i + k;
            if (alpha[ni] < 40) continue;
            const v = cur[ni];
            const diff = Math.min(255, Math.abs(v - center) | 0);
            const wt = spaceW[k + rad] * rangeLut[diff];
            sum += v * wt;
            wSum += wt;
          }
          tmp[i] = wSum > 1e-6 ? sum / wSum : center;
        }
      }
      // Vertical pass
      for (let y = 0; y < h; y++) {
        const row = y * w;
        const k0 = Math.max(-rad, -y);
        const k1 = Math.min(rad, h - 1 - y);
        for (let x = 0; x < w; x++) {
          const i = row + x;
          if (alpha[i] < 40) { cur[i] = tmp[i]; continue; }
          const center = tmp[i];
          let sum = 0, wSum = 0;
          for (let k = k0; k <= k1; k++) {
            const ni = i + k * w;
            if (alpha[ni] < 40) continue;
            const v = tmp[ni];
            const diff = Math.min(255, Math.abs(v - center) | 0);
            const wt = spaceW[k + rad] * rangeLut[diff];
            sum += v * wt;
            wSum += wt;
          }
          cur[i] = wSum > 1e-6 ? sum / wSum : center;
        }
      }
    }
    return cur;
  }

  /**
   * Quantize luminance into ordered tone bands (0 = empty highlight, 1..N-2 = hatch, N-1 = solid dark)
   * with optional 3x3 majority smoothing to remove noisy boundary pixels.
   */
  function quantizeToneBands(lum, alpha, w, h, thresholds, flattenStrength = 0) {
    const N = w * h;
    const numBands = thresholds.length + 1;
    let bands = new Uint8Array(N);

    for (let i = 0; i < N; i++) {
      if (alpha[i] < 40) {
        bands[i] = 0;
        continue;
      }
      const v = lum[i];
      let b = numBands - 1;
      for (let t = 0; t < thresholds.length; t++) {
        if (v >= thresholds[t]) {
          b = t;
          break;
        }
      }
      bands[i] = b;
    }

    if (flattenStrength > 0 && w >= 3 && h >= 3) {
      const passes = flattenStrength >= 3 ? 2 : 1;
      const counts = new Uint8Array(numBands);
      for (let p = 0; p < passes; p++) {
        const next = new Uint8Array(bands);
        for (let y = 1; y < h - 1; y++) {
          const row = y * w;
          for (let x = 1; x < w - 1; x++) {
            const i = row + x;
            if (alpha[i] < 40) continue;
            counts.fill(0);
            counts[bands[i - w - 1]]++; counts[bands[i - w]]++; counts[bands[i - w + 1]]++;
            counts[bands[i - 1]]++;     counts[bands[i]]++;     counts[bands[i + 1]]++;
            counts[bands[i + w - 1]]++; counts[bands[i + w]]++; counts[bands[i + w + 1]]++;
            let bestB = bands[i], bestC = counts[bestB];
            for (let b = 0; b < numBands; b++) {
              if (counts[b] > bestC) {
                bestC = counts[b];
                bestB = b;
              }
            }
            next[i] = bestB;
          }
        }
        bands = next;
      }
    }
    return bands;
  }

  /**
   * Sweep parallel lines across a binary mask at angleDeg and emit one line segment per continuous span.
   */
  function generateHatchLinesForMask(mask, w, h, opts) {
    const angleDeg = opts.angleDeg ?? 45;
    const spacingPx = Math.max(1.0, opts.spacingPx || 3.5);
    const maxGapPx = opts.maxGapPx ?? 1.5;
    const minSpanPx = opts.minSpanPx ?? 2.0;
    const pixelToWorld = opts.pixelToWorld;
    const phaseOffsetX = opts.phaseOffsetX || 0;
    const phaseOffsetY = opts.phaseOffsetY || 0;

    const rad = (angleDeg * Math.PI) / 180;
    const ux = Math.cos(rad);
    const uy = Math.sin(rad);
    const nx = -uy;
    const ny = ux;

    let dMin = Infinity, dMax = -Infinity;
    for (const [cx, cy] of [[0, 0], [w, 0], [w, h], [0, h]]) {
      const d = cx * nx + cy * ny;
      if (d < dMin) dMin = d;
      if (d > dMax) dMax = d;
    }

    const phaseOffset = phaseOffsetX * nx + phaseOffsetY * ny;
    const dStart = Math.ceil((dMin - phaseOffset) / spacingPx) * spacingPx + phaseOffset;
    const dt = 0.5;
    const outLines = [];

    for (let d = dStart; d <= dMax; d += spacingPx) {
      const ox = d * nx;
      const oy = d * ny;
      let tMin = -Infinity;
      let tMax = Infinity;

      if (Math.abs(ux) > 1e-8) {
        const tx0 = (0 - ox) / ux;
        const tx1 = (w - ox) / ux;
        tMin = Math.max(tMin, Math.min(tx0, tx1));
        tMax = Math.min(tMax, Math.max(tx0, tx1));
      } else if (ox < 0 || ox >= w) {
        continue;
      }

      if (Math.abs(uy) > 1e-8) {
        const ty0 = (0 - oy) / uy;
        const ty1 = (h - oy) / uy;
        tMin = Math.max(tMin, Math.min(ty0, ty1));
        tMax = Math.min(tMax, Math.max(ty0, ty1));
      } else if (oy < 0 || oy >= h) {
        continue;
      }

      if (tMax - tMin < minSpanPx) continue;

      let active = false;
      let spanStart = 0;
      let spanLast = 0;

      for (let t = tMin; t <= tMax + 1e-4; t += dt) {
        const px = ox + t * ux;
        const py = oy + t * uy;
        const ix = Math.floor(px);
        const iy = Math.floor(py);
        const inside = ix >= 0 && ix < w && iy >= 0 && iy < h && mask[iy * w + ix] === 1;

        if (inside) {
          if (!active) {
            active = true;
            spanStart = t;
            spanLast = t;
          } else {
            spanLast = t;
          }
        } else if (active && (t - spanLast) > maxGapPx) {
          if (spanLast - spanStart >= minSpanPx) {
            const pA = pixelToWorld(ox + spanStart * ux, oy + spanStart * uy);
            const pB = pixelToWorld(ox + spanLast * ux, oy + spanLast * uy);
            if (Math.hypot(pB.x - pA.x, pB.y - pA.y) >= 1e-6) {
              outLines.push({ x1: pA.x, y1: pA.y, x2: pB.x, y2: pB.y });
            }
          }
          active = false;
        }
      }

      if (active && spanLast - spanStart >= minSpanPx) {
        const pA = pixelToWorld(ox + spanStart * ux, oy + spanStart * uy);
        const pB = pixelToWorld(ox + spanLast * ux, oy + spanLast * uy);
        if (Math.hypot(pB.x - pA.x, pB.y - pA.y) >= 1e-6) {
          outLines.push({ x1: pA.x, y1: pA.y, x2: pB.x, y2: pB.y });
        }
      }
    }

    return outLines;
  }

  /**
   * Fill a dark solid mask using rotated parallel strips merged into minimal CW quads.
   */
  function generateSolidRotatedQuadsForMask(mask, w, h, opts) {
    const angleDeg = opts.angleDeg ?? 45;
    const stripPx = Math.max(1.2, opts.stripPx || 2.75);
    const mergeTolPx = opts.mergeTolPx ?? 1.4;
    const pixelToWorld = opts.pixelToWorld;
    const phaseOffsetX = opts.phaseOffsetX || 0;
    const phaseOffsetY = opts.phaseOffsetY || 0;

    const rad = (angleDeg * Math.PI) / 180;
    const ux = Math.cos(rad);
    const uy = Math.sin(rad);
    const nx = -uy;
    const ny = ux;

    let dMin = Infinity, dMax = -Infinity;
    for (const [cx, cy] of [[0, 0], [w, 0], [w, h], [0, h]]) {
      const d = cx * nx + cy * ny;
      if (d < dMin) dMin = d;
      if (d > dMax) dMax = d;
    }

    const phaseOffset = phaseOffsetX * nx + phaseOffsetY * ny;
    const dStart = Math.ceil((dMin - phaseOffset) / stripPx) * stripPx + phaseOffset;
    const dt = 0.5;
    const laneOffset = stripPx * 0.28;
    const strips = [];

    const sampleAt = (px, py) => {
      const ix = Math.floor(px);
      const iy = Math.floor(py);
      return ix >= 0 && ix < w && iy >= 0 && iy < h && mask[iy * w + ix] === 1;
    };

    for (let d = dStart; d <= dMax; d += stripPx) {
      const ox = d * nx;
      const oy = d * ny;
      let tMin = -Infinity;
      let tMax = Infinity;

      if (Math.abs(ux) > 1e-8) {
        const tx0 = (0 - ox) / ux;
        const tx1 = (w - ox) / ux;
        tMin = Math.max(tMin, Math.min(tx0, tx1));
        tMax = Math.min(tMax, Math.max(tx0, tx1));
      } else if (ox < -stripPx || ox >= w + stripPx) {
        continue;
      }

      if (Math.abs(uy) > 1e-8) {
        const ty0 = (0 - oy) / uy;
        const ty1 = (h - oy) / uy;
        tMin = Math.max(tMin, Math.min(ty0, ty1));
        tMax = Math.min(tMax, Math.max(ty0, ty1));
      } else if (oy < -stripPx || oy >= h + stripPx) {
        continue;
      }

      if (tMax - tMin < 1.0) continue;

      const spans = [];
      let active = false;
      let spanStart = 0;
      let spanLast = 0;

      for (let t = tMin; t <= tMax + 1e-4; t += dt) {
        const px = ox + t * ux;
        const py = oy + t * uy;
        const c = sampleAt(px, py);
        const l1 = sampleAt(px - nx * laneOffset, py - ny * laneOffset);
        const l2 = sampleAt(px + nx * laneOffset, py + ny * laneOffset);
        const inside = (c && (l1 || l2)) || (l1 && l2) || (stripPx <= 2.0 && c);

        if (inside) {
          if (!active) {
            active = true;
            spanStart = t;
            spanLast = t;
          } else {
            spanLast = t;
          }
        } else if (active && (t - spanLast) > 0.9) {
          if (spanLast - spanStart >= 0.8) {
            spans.push({ t0: spanStart, t1: spanLast, used: false });
          }
          active = false;
        }
      }
      if (active && spanLast - spanStart >= 0.8) {
        spans.push({ t0: spanStart, t1: spanLast, used: false });
      }
      if (spans.length > 0) strips.push({ d, spans });
    }

    const bleed = 0.16;
    const outQuads = [];

    for (let si = 0; si < strips.length; si++) {
      const st = strips[si];
      for (const sp of st.spans) {
        if (sp.used) continue;
        sp.used = true;
        let d0 = st.d;
        let d1 = st.d;
        let curT0 = sp.t0;
        let curT1 = sp.t1;

        for (let sj = si + 1; sj < strips.length; sj++) {
          if (strips[sj].d - d1 > stripPx * 1.15) break;
          let matched = null;
          for (const cand of strips[sj].spans) {
            if (cand.used) continue;
            if (Math.abs(cand.t0 - curT0) <= mergeTolPx && Math.abs(cand.t1 - curT1) <= mergeTolPx &&
                Math.abs(cand.t0 - sp.t0) <= mergeTolPx * 1.4 && Math.abs(cand.t1 - sp.t1) <= mergeTolPx * 1.4) {
              matched = cand;
              break;
            }
          }
          if (!matched) break;
          matched.used = true;
          d1 = strips[sj].d;
          curT0 = (curT0 + matched.t0) * 0.5;
          curT1 = (curT1 + matched.t1) * 0.5;
        }

        const dn0 = d0 - stripPx * 0.5 - bleed;
        const dn1 = d1 + stripPx * 0.5 + bleed;
        const tn0 = curT0 - bleed;
        const tn1 = curT1 + bleed;

        const p0 = pixelToWorld(dn0 * nx + tn0 * ux, dn0 * ny + tn0 * uy);
        const p1 = pixelToWorld(dn0 * nx + tn1 * ux, dn0 * ny + tn1 * uy);
        const p2 = pixelToWorld(dn1 * nx + tn1 * ux, dn1 * ny + tn1 * uy);
        const p3 = pixelToWorld(dn1 * nx + tn0 * ux, dn1 * ny + tn0 * uy);
        outQuads.push(makeNormalizedQuad(p0, p1, p2, p3));
      }
    }

    return outQuads;
  }

  /**
   * Fill a dark solid mask using vertically merged axis-aligned rectangles.
   */
  function generateSolidMergedRectsForMask(mask, w, h, opts) {
    const cellY = Math.max(1, Math.round(opts.stripPx || 2.5));
    const pixelToWorld = opts.pixelToWorld;
    const activeRects = new Map();
    const completed = [];

    for (let y0 = 0; y0 < h; y0 += cellY) {
      const y1 = Math.min(h, y0 + cellY);
      const rowsInBand = y1 - y0;
      const needVotes = Math.ceil(rowsInBand * 0.5);
      const nextActive = new Map();

      let x = 0;
      while (x < w) {
        let votes = 0;
        for (let y = y0; y < y1; y++) {
          if (mask[y * w + x]) votes++;
        }
        if (votes < needVotes) {
          x++;
          continue;
        }
        const runStart = x;
        x++;
        while (x < w) {
          let v2 = 0;
          for (let y = y0; y < y1; y++) {
            if (mask[y * w + x]) v2++;
          }
          if (v2 < needVotes) break;
          x++;
        }
        const runEnd = x;
        const key = `${runStart}_${runEnd}`;
        if (activeRects.has(key)) {
          const prev = activeRects.get(key);
          activeRects.delete(key);
          prev.y1 = y1;
          nextActive.set(key, prev);
        } else {
          nextActive.set(key, { x0: runStart, x1: runEnd, y0, y1 });
        }
      }

      for (const rect of activeRects.values()) completed.push(rect);
      activeRects.clear();
      for (const [k, v] of nextActive.entries()) activeRects.set(k, v);
    }
    for (const rect of activeRects.values()) completed.push(rect);

    const bleed = 0.14;
    const outQuads = [];
    for (const r of completed) {
      const p0 = pixelToWorld(r.x0 - bleed, r.y0 - bleed);
      const p1 = pixelToWorld(r.x1 + bleed, r.y0 - bleed);
      const p2 = pixelToWorld(r.x1 + bleed, r.y1 + bleed);
      const p3 = pixelToWorld(r.x0 - bleed, r.y1 + bleed);
      outQuads.push(makeNormalizedQuad(p0, p1, p2, p3));
    }
    return outQuads;
  }

  /**
   * Fill a dark solid mask using Marching Squares contours + hole bridging + triangulated quads.
   */
  function generateSolidContourQuadsForMask(mask, w, h, opts) {
    const pixelToWorld = opts.pixelToWorld;
    const simplifyPx = Math.max(0.45, opts.simplifyPx || 0.75);
    const N = w * h;
    const solidField = new Float32Array(N);
    let fgCount = 0;
    for (let i = 0; i < N; i++) {
      if (mask[i]) {
        solidField[i] = 1;
        fgCount++;
      } else {
        solidField[i] = -1;
      }
    }
    if (fgCount === 0) return [];

    const contours = extractMarchingContours(solidField, w, h);
    const closedLoops = [];
    for (const ch of contours) {
      if (!ch.closed || ch.pts.length < 4) continue;
      const { pts: sm, corners } = smoothPolylineTaubin(ch.pts, 2, { closed: true });
      const simp = piecewiseRdpSimplify(sm, corners, simplifyPx, true);
      if (simp.length >= 3) closedLoops.push(simp);
    }

    const outQuads = [];
    if (closedLoops.length > 0) {
      const outers = nestClosedContoursWithHoles(closedLoops);
      for (const item of outers) {
        const outerWorld = item.pts.map((p) => pixelToWorld(p.x, p.y));
        const holesWorld = item.holes.map((hPts) => hPts.map((p) => pixelToWorld(p.x, p.y)));
        const bridged = bridgeHolesIntoOuter(outerWorld, holesWorld);
        const mergedQuads = triangulatePolygonToQuads(bridged);
        for (const q of mergedQuads) {
          outQuads.push(makeNormalizedQuad(q[0], q[1], q[2], q[3]));
        }
      }
    }

    if (outQuads.length === 0) {
      return generateSolidRotatedQuadsForMask(mask, w, h, opts);
    }
    return outQuads;
  }

  /**
   * Run the Manga Tone & Hatching pass on a shaded/colored image (single or paired)
   * and emit sparse/dense hatch lines plus solid dark fill quads.
   */
  function computeMangaTonePass(toneImg, outlineMask, outlineW, outlineH, cfg) {
    const cropAspect = cfg.sw / cfg.sh;
    const maxToneDim = Math.min(1280, Math.max(640, Math.max(outlineW, outlineH)));
    let tw, th;
    if (cfg.sw >= cfg.sh) {
      tw = Math.max(32, Math.min(maxToneDim, Math.round(outlineW)));
      th = Math.max(16, Math.round(tw / cropAspect));
    } else {
      th = Math.max(32, Math.min(maxToneDim, Math.round(outlineH)));
      tw = Math.max(16, Math.round(th * cropAspect));
    }

    const off = document.createElement('canvas');
    off.width = tw;
    off.height = th;
    const octx = off.getContext('2d');
    octx.clearRect(0, 0, tw, th);

    if (cfg.isPairedTone) {
      const toneAspect = toneImg.width / (toneImg.height || 1);
      const tScale = cfg.toneScaleMult || 1;
      const toneWorldH = cfg.worldH * tScale;
      const toneWorldW = toneWorldH * toneAspect;
      const toneUWidth = toneWorldW / (cfg.worldW || 1);
      const toneVHeight = toneWorldH / (cfg.worldH || 1);
      const centerU = 0.5 + (cfg.toneOffsetX || 0) / (cfg.worldW || 1);
      const centerV = 0.5 + (cfg.toneOffsetY || 0) / (cfg.worldH || 1);
      const dx = ((centerU - toneUWidth * 0.5) - cfg.cx0) / cfg.cropWFrac * tw;
      const dy = ((centerV - toneVHeight * 0.5) - cfg.cy0) / cfg.cropHFrac * th;
      const dw = (toneUWidth / cfg.cropWFrac) * tw;
      const dh = (toneVHeight / cfg.cropHFrac) * th;
      octx.drawImage(toneImg, dx, dy, dw, dh);
    } else {
      octx.drawImage(toneImg, cfg.cx0 * toneImg.width, cfg.cy0 * toneImg.height, cfg.cropWFrac * toneImg.width, cfg.cropHFrac * toneImg.height, 0, 0, tw, th);
    }

    const imgData = octx.getImageData(0, 0, tw, th).data;
    const tN = tw * th;
    const tLum = new Float32Array(tN);
    const tAlpha = new Float32Array(tN);
    const bg = cfg.invert ? 0 : 255;
    const gamma = cfg.toneCurve || 1.0;

    for (let i = 0; i < tN; i++) {
      const idx = i * 4;
      const a = imgData[idx + 3] / 255;
      tAlpha[i] = imgData[idx + 3];
      const rC = imgData[idx] * a + bg * (1 - a);
      const gC = imgData[idx + 1] * a + bg * (1 - a);
      const bC = imgData[idx + 2] * a + bg * (1 - a);
      let l = 0.299 * rC + 0.587 * gC + 0.114 * bC;
      if (cfg.invert) l = 255 - l;
      if (Math.abs(gamma - 1) > 1e-3) {
        l = 255 * Math.pow(Math.max(0, Math.min(1, l / 255)), gamma);
      }
      tLum[i] = l;
    }

    const flatLum = applyEdgePreservingCelFlatten(tLum, tAlpha, tw, th, cfg.flattenStrength);
    const bands = quantizeToneBands(flatLum, tAlpha, tw, th, cfg.thresholds, cfg.flattenStrength);

    // Project outline mask onto tone grid for optional outline clearance clipping
    const outlineProjMask = new Uint8Array(tN);
    const clipMask = new Uint8Array(tN);
    let hasOutline = false;
    if (outlineMask && outlineW > 0 && outlineH > 0) {
      if (outlineW === tw && outlineH === th) {
        for (let i = 0; i < tN; i++) {
          if (outlineMask[i]) {
            outlineProjMask[i] = 1;
            hasOutline = true;
          }
        }
      } else {
        for (let ty = 0; ty < th; ty++) {
          const oy0 = Math.floor((ty * outlineH) / th);
          const oy1 = Math.max(oy0 + 1, Math.ceil(((ty + 1) * outlineH) / th));
          for (let tx = 0; tx < tw; tx++) {
            const ox0 = Math.floor((tx * outlineW) / tw);
            const ox1 = Math.max(ox0 + 1, Math.ceil(((tx + 1) * outlineW) / tw));
            let hit = 0;
            for (let oy = oy0; oy < oy1 && !hit; oy++) {
              const row = oy * outlineW;
              for (let ox = ox0; ox < ox1; ox++) {
                if (outlineMask[row + ox]) { hit = 1; break; }
              }
            }
            if (hit) {
              outlineProjMask[ty * tw + tx] = 1;
              hasOutline = true;
            }
          }
        }
      }
    }

    const refScale = Math.max(tw / cfg.cropWFrac, th / cfg.cropHFrac) / 640;
    if (cfg.clipOutlines && hasOutline) {
      const invOut = new Uint8Array(tN);
      for (let i = 0; i < tN; i++) invOut[i] = outlineProjMask[i] ? 0 : 1;
      const dist = computeExactEDT(invOut, tw, th);
      const effMargin = Math.max(0.5, (cfg.outlineMarginPx || 1.5) * refScale);
      for (let i = 0; i < tN; i++) {
        if (dist[i] <= effMargin) clipMask[i] = 1;
      }
    }

    const tonePixelToWorld = (px, py) => cfg.pixelToWorld((px / tw) * outlineW, (py / th) * outlineH);
    const phaseOffsetX = cfg.cx0 * (tw / cfg.cropWFrac);
    const phaseOffsetY = cfg.cy0 * (th / cfg.cropHFrac);

    const hatchLines = [];
    const bandMask = new Uint8Array(tN);
    const numBands = cfg.thresholds.length + 1;

    for (let b = 1; b < numBands - 1; b++) {
      let count = 0;
      for (let i = 0; i < tN; i++) {
        const hit = bands[i] === b && !clipMask[i];
        bandMask[i] = hit ? 1 : 0;
        if (hit) count++;
      }
      if (count === 0) continue;
      const spacingPx = Math.max(1.1, (cfg.spacings[b - 1] || 3.5) * refScale);
      const linesA = generateHatchLinesForMask(bandMask, tw, th, {
        angleDeg: cfg.angleDeg,
        spacingPx,
        maxGapPx: Math.max(1.2, 1.5 * refScale),
        minSpanPx: Math.max(1.5, 2.0 * refScale),
        pixelToWorld: tonePixelToWorld,
        phaseOffsetX,
        phaseOffsetY
      });
      for (const l of linesA) hatchLines.push(l);

      if (cfg.crossHatch && b === numBands - 2) {
        const linesB = generateHatchLinesForMask(bandMask, tw, th, {
          angleDeg: cfg.angleDeg + 90,
          spacingPx: spacingPx * 1.15,
          maxGapPx: Math.max(1.2, 1.5 * refScale),
          minSpanPx: Math.max(1.5, 2.0 * refScale),
          pixelToWorld: tonePixelToWorld,
          phaseOffsetX,
          phaseOffsetY
        });
        for (const l of linesB) hatchLines.push(l);
      }
    }

    const solidQuads = [];
    const solidBand = numBands - 1;
    let solidCount = 0;
    for (let i = 0; i < tN; i++) {
      const hit = bands[i] === solidBand;
      bandMask[i] = hit ? 1 : 0;
      if (hit) solidCount++;
    }
    if (solidCount > 0) {
      if (cfg.solidStyle === 'none') {
        const denseSp = Math.max(1.1, (cfg.spacings[cfg.spacings.length - 1] || 2.2) * 0.72 * refScale);
        const solidHatch = generateHatchLinesForMask(bandMask, tw, th, {
          angleDeg: cfg.angleDeg,
          spacingPx: denseSp,
          maxGapPx: Math.max(1.2, 1.4 * refScale),
          minSpanPx: Math.max(1.2, 1.6 * refScale),
          pixelToWorld: tonePixelToWorld,
          phaseOffsetX,
          phaseOffsetY
        });
        for (const l of solidHatch) hatchLines.push(l);
      } else if (cfg.solidStyle === 'mergedRects') {
        const rects = generateSolidMergedRectsForMask(bandMask, tw, th, {
          stripPx: Math.max(1.5, (cfg.solidStripPx || 2.75) * refScale),
          pixelToWorld: tonePixelToWorld
        });
        for (const q of rects) solidQuads.push(q);
      } else if (cfg.solidStyle === 'contourQuads') {
        const cQuads = generateSolidContourQuadsForMask(bandMask, tw, th, {
          angleDeg: cfg.angleDeg,
          stripPx: Math.max(1.5, (cfg.solidStripPx || 2.75) * refScale),
          simplifyPx: Math.max(0.5, (cfg.simplifyPx || 0.65) * (tw / outlineW)),
          pixelToWorld: tonePixelToWorld,
          phaseOffsetX,
          phaseOffsetY
        });
        for (const q of cQuads) solidQuads.push(q);
      } else {
        const rotQuads = generateSolidRotatedQuadsForMask(bandMask, tw, th, {
          angleDeg: cfg.angleDeg,
          stripPx: Math.max(1.5, (cfg.solidStripPx || 2.75) * refScale),
          mergeTolPx: Math.max(1.2, 1.4 * refScale),
          pixelToWorld: tonePixelToWorld,
          phaseOffsetX,
          phaseOffsetY
        });
        for (const q of rotQuads) solidQuads.push(q);
      }
    }

    return { hatchLines, solidQuads, bands, tw, th, outlineProjMask };
  }

  function computeImageVectorTrace(opts = {}) {
    const r = state.refImage;
    const primaryImg = r.img;
    const pairedToneImg = state.toneImage.img;
    const activeOutlineImg = primaryImg || pairedToneImg;
    if (!activeOutlineImg) {
      return {
        lines: [],
        quads: [],
        maskCanvas: null,
        meta: { outlines: 0, hatch: 0, solid: 0, gridW: 0, gridH: 0, capped: false }
      };
    }
    const needMask = !!opts.needMask;

    const mode = $('selTraceMode').value; // 'centerline' | 'hybrid' | 'marching' | 'canny' | 'manga'
    const mangaOutlineOpt = $('selMangaOutline')?.value || 'centerline';
    const effectiveMode = mode === 'manga' ? mangaOutlineOpt : mode;
    const sens = parseFloat($('rngTraceSens').value) || 72; // 5..99
    const contrastBoost = parseFloat($('rngTraceContrast').value) || 1.6; // 1..4
    const simplifyPx = parseFloat($('rngTraceSimplify').value) || 0.65;
    const minChainLen = parseInt($('rngTraceMinLen').value, 10) || 3;
    const spurMaxLen = parseInt($('rngTraceSpur')?.value, 10);
    const spurLimit = Number.isNaN(spurMaxLen) ? 3 : spurMaxLen;
    const solidRadPx = parseFloat($('rngTraceSolidRad')?.value) || 4.5;
    const solidStyle = $('selTraceSolidStyle')?.value || 'fill'; // 'fill' | 'outline'
    const strokeOutput = $('selTraceOutput')?.value || 'lines'; // 'lines' | 'quadRibbon' | 'variableInk'
    const previewStyle = $('selTracePreviewStyle')?.value || 'cyan';
    const invert = $('chkTraceInvert').checked;
    const weldGaps = !!$('chkTraceWeldGaps')?.checked;

    const crop = state.traceCrop;
    const cx0 = crop.active ? Math.max(0, Math.min(0.95, crop.x0)) : 0;
    const cy0 = crop.active ? Math.max(0, Math.min(0.95, crop.y0)) : 0;
    const cx1 = crop.active ? Math.max(cx0 + 0.04, Math.min(1, crop.x1)) : 1;
    const cy1 = crop.active ? Math.max(cy0 + 0.04, Math.min(1, crop.y1)) : 1;
    const cropWFrac = cx1 - cx0;
    const cropHFrac = cy1 - cy0;

    const sx = cx0 * activeOutlineImg.width;
    const sy = cy0 * activeOutlineImg.height;
    const dimInfo = resolveTraceDimensions(activeOutlineImg, cropWFrac, cropHFrac);
    const { w, h, sw, sh, resScale, capped } = dimInfo;

    const imgAspect = activeOutlineImg.width / (activeOutlineImg.height || 1);
    const worldH = r.scale;
    const worldW = worldH * imgAspect;
    const rotRad = (r.rotation * Math.PI) / 180;
    const cosR = Math.cos(rotRad);
    const sinR = Math.sin(rotRad);

    function pixelToWorld(px, py) {
      const u = cx0 + (px / w) * cropWFrac;
      const v = cy0 + (py / h) * cropHFrac;
      const lx = (u - 0.5) * worldW;
      const ly = (v - 0.5) * worldH;
      return {
        x: r.x + lx * cosR - ly * sinR,
        y: r.y + lx * sinR + ly * cosR
      };
    }

    const outLines = [];
    const outQuads = [];
    const N = w * h;
    const solidMask = new Uint8Array(N);
    let outlineMaskForManga = null;
    let skeletonSource = null;

    if (effectiveMode !== 'none') {
      const off = document.createElement('canvas');
      off.width = w;
      off.height = h;
      const octx = off.getContext('2d');
      octx.imageSmoothingEnabled = true;
      octx.imageSmoothingQuality = 'high';
      octx.drawImage(activeOutlineImg, sx, sy, sw, sh, 0, 0, w, h);
      const imgData = octx.getImageData(0, 0, w, h).data;

      const rawLum = new Float32Array(N);
      const alpha = new Float32Array(N);
      const hist = new Uint32Array(256);
      let sumLum = 0;

      for (let i = 0; i < N; i++) {
        const idx = i * 4;
        const a = imgData[idx + 3] / 255;
        alpha[i] = imgData[idx + 3];
        const bg = invert ? 0 : 255;
        const rC = imgData[idx] * a + bg * (1 - a);
        const gC = imgData[idx + 1] * a + bg * (1 - a);
        const bC = imgData[idx + 2] * a + bg * (1 - a);
        const stdLum = 0.299 * rC + 0.587 * gC + 0.114 * bC;
        const chromaDark = invert ? Math.max(rC, gC, bC) : Math.min(rC, gC, bC);
        let l = 0.5 * stdLum + 0.5 * chromaDark;
        if (invert) l = 255 - l;
        rawLum[i] = l;
        sumLum += l;
        hist[Math.max(0, Math.min(255, Math.round(l)))]++;
      }

      const hiRef = sampleUnblurredReference(activeOutlineImg, sx, sy, sw, sh, w, h, rawLum, invert);

      const meanLum = sumLum / (N || 1);
      let sumAll = 0;
      for (let t = 0; t < 256; t++) sumAll += t * hist[t];
      let sumB = 0, wB = 0, maxVar = -1, otsuThresh = 160;
      for (let t = 0; t < 256; t++) {
        wB += hist[t];
        if (wB === 0) continue;
        const wF = N - wB;
        if (wF === 0) break;
        sumB += t * hist[t];
        const mB = sumB / wB;
        const mF = (sumAll - sumB) / wF;
        const between = wB * wF * (mB - mF) * (mB - mF);
        if (between > maxVar) {
          maxVar = between;
          otsuThresh = t;
        }
      }

      const lum = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        lum[i] = Math.max(0, Math.min(255, (rawLum[i] - meanLum) * contrastBoost + meanLum));
      }

      const smooth = new Float32Array(N);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = y * w + x;
          if (x === 0 || x === w - 1 || y === 0 || y === h - 1) {
            smooth[i] = lum[i];
          } else {
            smooth[i] =
              (lum[i - w - 1] + 2 * lum[i - w] + lum[i - w + 1] +
               2 * lum[i - 1] + 4 * lum[i] + 2 * lum[i + 1] +
               lum[i + w - 1] + 2 * lum[i + w] + lum[i + w + 1]) / 16;
          }
        }
      }

      const stride = w + 1;
      const bgSumIntegral = new Float64Array((w + 1) * (h + 1));
      const bgCntIntegral = new Uint32Array((w + 1) * (h + 1));
      let globalBgSum = 0, globalBgCnt = 0;

      for (let y = 1; y <= h; y++) {
        let rSum = 0, rCnt = 0;
        for (let x = 1; x <= w; x++) {
          const v = smooth[(y - 1) * w + (x - 1)];
          if (v >= otsuThresh) {
            rSum += v;
            rCnt++;
            globalBgSum += v;
            globalBgCnt++;
          }
          const idx = y * stride + x;
          bgSumIntegral[idx] = bgSumIntegral[idx - stride] + rSum;
          bgCntIntegral[idx] = bgCntIntegral[idx - stride] + rCnt;
        }
      }
      const globalBgMean = globalBgCnt > 0 ? globalBgSum / globalBgCnt : 240;

      function getLocalBgLevel(cx, cy, rad) {
        const x0 = Math.max(0, cx - rad);
        const y0 = Math.max(0, cy - rad);
        const x1 = Math.min(w, cx + rad + 1);
        const y1 = Math.min(h, cy + rad + 1);
        const cnt =
          bgCntIntegral[y1 * stride + x1] -
          bgCntIntegral[y0 * stride + x1] -
          bgCntIntegral[y1 * stride + x0] +
          bgCntIntegral[y0 * stride + x0];
        if (cnt < 8) return globalBgMean;
        const sum =
          bgSumIntegral[y1 * stride + x1] -
          bgSumIntegral[y0 * stride + x1] -
          bgSumIntegral[y1 * stride + x0] +
          bgSumIntegral[y0 * stride + x0];
        return Math.max(globalBgMean * 0.88, sum / cnt);
      }

      const pxWorldSize = (cropWFrac * worldW) / w;
      const winRad = Math.max(12, Math.round(Math.min(w, h) / 20));
      const localMargin = Math.max(4, 68 * Math.pow(1 - sens / 100, 1.35));

      const bin = new Uint8Array(N);
      const field = new Float32Array(N);

      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = y * w + x;
          if (alpha[i] < 40) {
            field[i] = -50;
            continue;
          }
          const bgLevel = getLocalBgLevel(x, y, winRad);
          const cut = bgLevel - localMargin;
          const diff = cut - smooth[i];
          field[i] = diff;
          if (diff > 0) bin[i] = 1;
        }
      }

      // Bridge single isolated 1px pinholes without bridging genuine parallel strokes
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const i = y * w + x;
          if (!bin[i]) {
            if ((bin[i - 1] && bin[i + 1]) && (bin[i - w] && bin[i + w])) bin[i] = 1;
          }
        }
      }

      function emitWorldPolyline(worldPts, closed = false, pixelPtsForEdt = null, edt = null) {
        if (worldPts.length < 2) return;
        if (strokeOutput === 'variableInk' && edt && pixelPtsForEdt) {
          const rawHw = pixelPtsForEdt.map((p) => {
            const cx = Math.max(0, Math.min(w - 1.001, p.x - 0.5));
            const cy = Math.max(0, Math.min(h - 1.001, p.y - 0.5));
            const x0 = Math.floor(cx), y0 = Math.floor(cy);
            const x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1);
            const tx = cx - x0, ty = cy - y0;
            const eVal = (edt[y0 * w + x0] * (1 - tx) + edt[y0 * w + x1] * tx) * (1 - ty) +
                         (edt[y1 * w + x0] * (1 - tx) + edt[y1 * w + x1] * tx) * ty;
            const rPx = Math.max(0.55, eVal - 0.45);
            return Math.max((state.options.brushWidth || 0.004) * 0.2, rPx * pxWorldSize);
          });
          // Gentle 3-tap width smoothing for clean tapered strokes
          const halfWidths = rawHw.map((val, idx) => {
            if (rawHw.length < 3) return val;
            if (!closed && (idx === 0 || idx === rawHw.length - 1)) return val;
            const prev = rawHw[(idx - 1 + rawHw.length) % rawHw.length];
            const next = rawHw[(idx + 1) % rawHw.length];
            return 0.2 * prev + 0.6 * val + 0.2 * next;
          });
          const quads = buildMiterRibbonQuads(worldPts, halfWidths, { closed });
          for (const q of quads) outQuads.push(q);
        } else if (strokeOutput === 'quadRibbon') {
          const halfW = (state.options.brushWidth || 0.004) / 2;
          const quads = buildMiterRibbonQuads(worldPts, halfW, { closed });
          for (const q of quads) outQuads.push(q);
        } else {
          for (let i = 0; i < worldPts.length - 1; i++) {
            const a = worldPts[i], b = worldPts[i + 1];
            if (Math.hypot(b.x - a.x, b.y - a.y) < 1e-6) continue;
            outLines.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y });
          }
          if (closed && worldPts.length >= 3) {
            const a = worldPts[worldPts.length - 1], b = worldPts[0];
            if (Math.hypot(b.x - a.x, b.y - a.y) >= 1e-6) {
              outLines.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y });
            }
          }
        }
      }

      // ---------------------------------------------------------------------
      // MODE A: Sub-Pixel Marching Squares Contour Vectorizer ('marching')
      // ---------------------------------------------------------------------
      if (effectiveMode === 'marching') {
        const contours = extractMarchingContours(field, w, h);
        const closedLoops = [];
        const openChains = [];

        for (const ch of contours) {
          if (ch.pts.length < Math.max(2, minChainLen)) continue;
          const { pts: sm, corners } = smoothPolylineTaubin(ch.pts, 2, { closed: ch.closed });
          const snapped = snapChainToHighResEdge(sm, hiRef.rawLum, hiRef.w, hiRef.h, hiRef.scaleX, hiRef.scaleY, corners, ch.closed);
          const simp = piecewiseRdpSimplify(snapped, corners, simplifyPx, ch.closed);
          if (ch.closed && simp.length >= 3) {
            closedLoops.push(simp);
          } else if (simp.length >= 2) {
            openChains.push({ pts: simp, closed: false });
          }
        }

        if (solidStyle === 'fill' && closedLoops.length > 0) {
          const outers = nestClosedContoursWithHoles(closedLoops);
          for (const item of outers) {
            const outerWorld = item.pts.map((p) => pixelToWorld(p.x, p.y));
            const holesWorld = item.holes.map((hPts) => hPts.map((p) => pixelToWorld(p.x, p.y)));
            const bridged = bridgeHolesIntoOuter(outerWorld, holesWorld);
            const mergedQuads = triangulatePolygonToQuads(bridged);
            for (const q of mergedQuads) {
              outQuads.push({ tl: q[0], tr: q[1], br: q[2], bl: q[3] });
            }
          }
          for (const oc of openChains) {
            emitWorldPolyline(oc.pts.map((p) => pixelToWorld(p.x, p.y)), false);
          }
        } else {
          for (const cl of closedLoops) {
            emitWorldPolyline(cl.map((p) => pixelToWorld(p.x, p.y)), true);
          }
          for (const oc of openChains) {
            emitWorldPolyline(oc.pts.map((p) => pixelToWorld(p.x, p.y)), false);
          }
        }

        return {
          lines: outLines,
          quads: outQuads,
          maskCanvas: needMask ? buildSimpleMaskCanvas(bin, solidMask, w, h, previewStyle) : null,
          meta: { outlines: outLines.length + outQuads.length, hatch: 0, solid: 0, gridW: w, gridH: h, capped }
        };
      }

      // ---------------------------------------------------------------------
      // MODE B & D: Exact EDT + Topology Graph Centerline ('centerline' & 'hybrid')
      // MODE C: Canny + Skeleton Topology Graph ('canny')
      // ---------------------------------------------------------------------
      const edt = computeExactEDT(bin, w, h);
      skeletonSource = bin;

      if (effectiveMode === 'hybrid') {
        const coreBin = new Uint8Array(N);
        for (let i = 0; i < N; i++) {
          if (bin[i] && edt[i] >= solidRadPx) coreBin[i] = 1;
        }

        const visitedCore = new Uint8Array(N);
        const minCoreArea = Math.max(8, Math.round(solidRadPx * solidRadPx * 0.4));
        const cDirs = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]];
        for (let i = 0; i < N; i++) {
          if (!coreBin[i] || visitedCore[i]) continue;
          const comp = [];
          const q = [i];
          visitedCore[i] = 1;
          while (q.length > 0) {
            const c = q.pop();
            comp.push(c);
            const cx = c % w, cy = (c / w) | 0;
            for (let k = 0; k < 8; k++) {
              const nx = cx + cDirs[k][0], ny = cy + cDirs[k][1];
              if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
              const ni = ny * w + nx;
              if (coreBin[ni] && !visitedCore[ni]) {
                visitedCore[ni] = 1;
                q.push(ni);
              }
            }
          }
          if (comp.length < minCoreArea) {
            for (const px of comp) coreBin[px] = 0;
          }
        }

        const invCore = new Uint8Array(N);
        for (let i = 0; i < N; i++) invCore[i] = coreBin[i] ? 0 : 1;
        const distFromCore = computeExactEDT(invCore, w, h);

        const strokeThinMask = new Uint8Array(N);
        const solidField = new Float32Array(N);

        for (let i = 0; i < N; i++) {
          const isOpened = bin[i] && distFromCore[i] <= solidRadPx + 1.2;
          if (isOpened) {
            solidMask[i] = 1;
          } else if (bin[i]) {
            strokeThinMask[i] = 1;
          }
          solidField[i] = isOpened ? Math.max(0.5, field[i]) : -Math.max(0.5, -field[i]);
        }

        for (let y = 1; y < h - 1; y++) {
          for (let x = 1; x < w - 1; x++) {
            const i = y * w + x;
            if (!solidMask[i]) continue;
            for (let k = 0; k < 8; k++) {
              const nx = x + cDirs[k][0], ny = y + cDirs[k][1];
              const ni = ny * w + nx;
              if (bin[ni] && !solidMask[ni]) {
                strokeThinMask[i] = 1;
                break;
              }
            }
          }
        }

        const solidContours = extractMarchingContours(solidField, w, h);
        const solidClosed = [];
        for (const sc of solidContours) {
          if (sc.pts.length < Math.max(4, minChainLen)) continue;
          const { pts: sm, corners } = smoothPolylineTaubin(sc.pts, 3, { closed: true });
          const simp = piecewiseRdpSimplify(sm, corners, Math.max(0.45, simplifyPx), true);
          if (simp.length >= 3) solidClosed.push(simp);
        }

        if (solidClosed.length > 0) {
          if (solidStyle === 'fill') {
            const outers = nestClosedContoursWithHoles(solidClosed);
            for (const item of outers) {
              const outerWorld = item.pts.map((p) => pixelToWorld(p.x, p.y));
              const holesWorld = item.holes.map((hPts) => hPts.map((p) => pixelToWorld(p.x, p.y)));
              const bridged = bridgeHolesIntoOuter(outerWorld, holesWorld);
              const mergedQuads = triangulatePolygonToQuads(bridged);
              for (const q of mergedQuads) {
                outQuads.push({ tl: q[0], tr: q[1], br: q[2], bl: q[3] });
              }
            }
          } else {
            for (const scPts of solidClosed) {
              emitWorldPolyline(scPts.map((p) => pixelToWorld(p.x, p.y)), true);
            }
          }
        }

        skeletonSource = strokeThinMask;
      }

      let edges;
      if (effectiveMode === 'canny') {
        edges = new Uint8Array(N);
        const mag = new Float32Array(N);
        const dir = new Uint8Array(N);
        for (let y = 1; y < h - 1; y++) {
          for (let x = 1; x < w - 1; x++) {
            const i = y * w + x;
            const gxL = -smooth[i - w - 1] + smooth[i - w + 1] - 2 * smooth[i - 1] + 2 * smooth[i + 1] - smooth[i + w - 1] + smooth[i + w + 1];
            const gyL = -smooth[i - w - 1] - 2 * smooth[i - w] - smooth[i - w + 1] + smooth[i + w - 1] + 2 * smooth[i + w] + smooth[i + w + 1];
            const gxA = -alpha[i - w - 1] + alpha[i - w + 1] - 2 * alpha[i - 1] + 2 * alpha[i + 1] - alpha[i + w - 1] + alpha[i + w + 1];
            const gyA = -alpha[i - w - 1] - 2 * alpha[i - w] - alpha[i - w + 1] + alpha[i + w - 1] + 2 * alpha[i + w] + alpha[i + w + 1];
            const mL = Math.hypot(gxL, gyL) * 0.25;
            const mA = Math.hypot(gxA, gyA) * 0.25;
            mag[i] = Math.max(mL, mA);
            const gx = mL >= mA ? gxL : gxA;
            const gy = mL >= mA ? gyL : gyA;
            let ang = (Math.atan2(gy, gx) * 180) / Math.PI;
            if (ang < 0) ang += 180;
            if (ang < 22.5 || ang >= 157.5) dir[i] = 0;
            else if (ang < 67.5) dir[i] = 1;
            else if (ang < 112.5) dir[i] = 2;
            else dir[i] = 3;
          }
        }

        const highThresh = Math.max(1.5, 140 * Math.pow(1 - sens / 100, 1.8));
        const lowThresh = highThresh * 0.38;
        const nms = new Uint8Array(N);
        const strongQueue = [];
        for (let y = 1; y < h - 1; y++) {
          for (let x = 1; x < w - 1; x++) {
            const i = y * w + x;
            const m = mag[i];
            if (m < lowThresh) continue;
            const d = dir[i];
            const n1 = d === 0 ? mag[i - 1] : d === 1 ? mag[i - w + 1] : d === 2 ? mag[i - w] : mag[i - w - 1];
            const n2 = d === 0 ? mag[i + 1] : d === 1 ? mag[i + w - 1] : d === 2 ? mag[i + w] : mag[i + w + 1];
            if (m >= n1 && m >= n2) {
              if (m >= highThresh) {
                nms[i] = 2;
                strongQueue.push(i);
              } else {
                nms[i] = 1;
              }
            }
          }
        }
        const neighbors = [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1];
        while (strongQueue.length > 0) {
          const curr = strongQueue.pop();
          edges[curr] = 1;
          for (let k = 0; k < 8; k++) {
            const ni = curr + neighbors[k];
            if (nms[ni] === 1) {
              nms[ni] = 2;
              strongQueue.push(ni);
            }
          }
        }
      } else {
        edges = thinMaskZhangSuen(skeletonSource, w, h);
      }

      // Prune short dead-end whisker twigs cleanly while preserving junctions & connected spans
      pruneSkeletonSpurs(edges, w, h, spurLimit);
      if (mode === 'manga') {
        outlineMaskForManga = edges;
      }

      // Extract topology graph with clustered Junction Super-Nodes & tangent X-crossing merges
      const chains = extractSkeletonGraphAndMerge(edges, w, h, { resScale });

      const taubinPasses = Math.max(w, h) >= 1280 ? 2 : 3;
      const preSimpChains = [];
      for (const ch of chains) {
        if (ch.pts.length < 2) continue;

        let arcLen = 0;
        for (let k = 1; k < ch.pts.length; k++) {
          arcLen += Math.hypot(ch.pts[k].x - ch.pts[k - 1].x, ch.pts[k].y - ch.pts[k - 1].y);
        }

        const hasStartJ = ch.startJunction >= 0;
        const hasEndJ = ch.endJunction >= 0;
        if (hasStartJ && hasEndJ) {
          // Always preserve segments connecting two junctions!
        } else if (hasStartJ !== hasEndJ) {
          // Single-junction dead-end branch: prune only tiny sub-1.5px stubs when Spur Trim > 0
          if (spurLimit > 0 && arcLen < 1.5 && ch.pts.length <= 2) continue;
        } else if (ch.closed) {
          if (ch.pts.length < 3 || arcLen < Math.max(2.5, minChainLen)) continue;
        } else {
          // Isolated fragment: apply De-Speckle threshold
          if (ch.pts.length < minChainLen && arcLen < minChainLen) continue;
        }

        const ptsWithEdt = ch.pts.map((p) => {
          const ix = Math.max(0, Math.min(w - 1, Math.round(p.x - 0.5)));
          const iy = Math.max(0, Math.min(h - 1, Math.round(p.y - 0.5)));
          return { x: p.x, y: p.y, halfWidthPx: Math.max(0.5, edt[iy * w + ix] - 0.45) };
        });

        const { pts: taubinPts, corners } = smoothPolylineTaubin(ptsWithEdt, taubinPasses, { closed: ch.closed });
        const ridgePts = effectiveMode === 'canny'
          ? snapChainToHighResEdge(taubinPts, hiRef.rawLum, hiRef.w, hiRef.h, hiRef.scaleX, hiRef.scaleY, corners, ch.closed)
          : snapChainToHighResRidge(
              taubinPts,
              hiRef.rawLum,
              hiRef.w,
              hiRef.h,
              hiRef.scaleX,
              hiRef.scaleY,
              (wx, wy) => getLocalBgLevel(wx, wy, winRad),
              corners,
              ch.closed
            );
        if (ridgePts.length >= 2) {
          preSimpChains.push({
            pts: ridgePts,
            corners,
            closed: ch.closed,
            startJunction: ch.startJunction,
            endJunction: ch.endJunction
          });
        }
      }

      if (preSimpChains.length > 1) {
        const snapMaxPx = Math.max(3.0, 2.5 * Math.sqrt(resScale));
        const snapMaxPxSq = snapMaxPx * snapMaxPx;
        const chainBoxes = new Array(preSimpChains.length);
        for (let i = 0; i < preSimpChains.length; i++) {
          const pts = preSimpChains[i].pts;
          let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
          for (let k = 0; k < pts.length; k++) {
            const p = pts[k];
            if (p.x < minX) minX = p.x;
            if (p.y < minY) minY = p.y;
            if (p.x > maxX) maxX = p.x;
            if (p.y > maxY) maxY = p.y;
          }
          chainBoxes[i] = [minX, minY, maxX, maxY];
        }

        const snapEndToClosestChain = (chainIdx, ptIdx) => {
          const pt = preSimpChains[chainIdx].pts[ptIdx];
          const pMinX = pt.x - snapMaxPx, pMaxX = pt.x + snapMaxPx;
          const pMinY = pt.y - snapMaxPx, pMaxY = pt.y + snapMaxPx;
          let bestDistSq = snapMaxPxSq;
          let bestX = pt.x, bestY = pt.y;
          let found = false;
          for (let oi = 0; oi < preSimpChains.length; oi++) {
            if (oi === chainIdx) continue;
            const cb = chainBoxes[oi];
            if (cb[2] < pMinX || cb[0] > pMaxX || cb[3] < pMinY || cb[1] > pMaxY) continue;
            const opts = preSimpChains[oi].pts;
            const segMax = preSimpChains[oi].closed ? opts.length : opts.length - 1;
            for (let s = 0; s < segMax; s++) {
              const a = opts[s], b = opts[(s + 1) % opts.length];
              const dx = b.x - a.x, dy = b.y - a.y;
              const lenSq = dx * dx + dy * dy;
              if (lenSq < 1e-8) continue;
              const t = Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / lenSq));
              const px = a.x + dx * t, py = a.y + dy * t;
              const ex = pt.x - px, ey = pt.y - py;
              const dSq = ex * ex + ey * ey;
              if (dSq < bestDistSq) {
                bestDistSq = dSq;
                bestX = px;
                bestY = py;
                found = true;
              }
            }
          }
          if (found) {
            pt.x = bestX;
            pt.y = bestY;
          }
        };

        for (let ci = 0; ci < preSimpChains.length; ci++) {
          const item = preSimpChains[ci];
          if (item.closed || item.pts.length < 2) continue;
          if (item.startJunction >= 0) snapEndToClosestChain(ci, 0);
          if (item.endJunction >= 0) snapEndToClosestChain(ci, item.pts.length - 1);
        }
      }

      const processedChains = [];
      for (const item of preSimpChains) {
        const simpPts = piecewiseRdpSimplify(item.pts, item.corners, simplifyPx, item.closed);
        if (simpPts.length >= 2) {
          processedChains.push({ pts: simpPts, closed: item.closed });
        }
      }

      if (weldGaps && processedChains.length > 1) {
        const gapThresh = Math.max(3.5, 3.0 * resScale);
        const gapThreshSq = gapThresh * gapThresh;
        const invGap = 1 / gapThresh;
        const openEnds = [];
        const endGrid = new Map();
        const addEnd = (ci, atStart, pt) => {
          const idx = openEnds.length;
          openEnds.push({ ci, atStart, pt });
          const k = packCellKey(Math.floor(pt.x * invGap), Math.floor(pt.y * invGap));
          let bucket = endGrid.get(k);
          if (!bucket) {
            bucket = [];
            endGrid.set(k, bucket);
          }
          bucket.push(idx);
        };
        for (let ci = 0; ci < processedChains.length; ci++) {
          const c = processedChains[ci];
          if (c.closed || c.pts.length < 2) continue;
          addEnd(ci, true, c.pts[0]);
          addEnd(ci, false, c.pts[c.pts.length - 1]);
        }
        for (let a = 0; a < openEnds.length; a++) {
          const ea = openEnds[a];
          const cx = Math.floor(ea.pt.x * invGap);
          const cy = Math.floor(ea.pt.y * invGap);
          for (let oy = -1; oy <= 1; oy++) {
            for (let ox = -1; ox <= 1; ox++) {
              const bucket = endGrid.get(packCellKey(cx + ox, cy + oy));
              if (!bucket) continue;
              for (let bi = 0; bi < bucket.length; bi++) {
                const b = bucket[bi];
                if (b <= a) continue;
                const eb = openEnds[b];
                if (ea.ci === eb.ci) continue;
                const dx = ea.pt.x - eb.pt.x;
                const dy = ea.pt.y - eb.pt.y;
                const dSq = dx * dx + dy * dy;
                if (dSq > 1e-8 && dSq <= gapThreshSq) {
                  const mx = (ea.pt.x + eb.pt.x) * 0.5;
                  const my = (ea.pt.y + eb.pt.y) * 0.5;
                  const pa = processedChains[ea.ci].pts;
                  const pb = processedChains[eb.ci].pts;
                  if (ea.atStart) { pa[0].x = mx; pa[0].y = my; } else { pa[pa.length - 1].x = mx; pa[pa.length - 1].y = my; }
                  if (eb.atStart) { pb[0].x = mx; pb[0].y = my; } else { pb[pb.length - 1].x = mx; pb[pb.length - 1].y = my; }
                }
              }
            }
          }
        }
      }

      for (const ch of processedChains) {
        const worldPts = ch.pts.map((p) => pixelToWorld(p.x, p.y));
        emitWorldPolyline(worldPts, ch.closed, ch.pts, edt);
      }
    }

    const outlinesCount = outLines.length + outQuads.length;
    if (mode === 'manga') {
      const toneSourceImg = pairedToneImg || activeOutlineImg;
      const isPairedTone = !!(pairedToneImg && primaryImg);
      const numBands = Math.max(3, Math.min(5, parseInt($('selToneBands')?.value, 10) || 4));
      const tLight = parseInt($('rngToneThreshLight')?.value, 10) || 218;
      const tMid = parseInt($('rngToneThreshMid')?.value, 10) || 152;
      const tDark = parseInt($('rngToneThreshDark')?.value, 10) || 108;
      const tSolid = parseInt($('rngToneThreshSolid')?.value, 10) || 58;
      const spLight = parseFloat($('rngToneSpaceLight')?.value) || 5.5;
      const spMid = parseFloat($('rngToneSpaceMid')?.value) || 3.8;
      const spDense = parseFloat($('rngToneSpaceDense')?.value) || 2.6;

      let thresholds, spacings;
      if (numBands === 3) {
        thresholds = [tLight, tSolid];
        spacings = [spLight];
      } else if (numBands === 5) {
        thresholds = [tLight, tMid, tDark, tSolid];
        spacings = [spLight, spMid, spDense];
      } else {
        thresholds = [tLight, tMid, tSolid];
        spacings = [spLight, spDense];
      }

      const toneRes = computeMangaTonePass(toneSourceImg, outlineMaskForManga, w, h, {
        sw,
        sh,
        cx0,
        cy0,
        cropWFrac,
        cropHFrac,
        pixelToWorld,
        invert,
        numBands,
        flattenStrength: parseInt($('rngToneFlatten')?.value, 10) || 0,
        toneCurve: parseFloat($('rngToneCurve')?.value) || 1.0,
        thresholds,
        angleDeg: parseFloat($('rngToneAngle')?.value) || 45,
        spacings,
        crossHatch: !!$('chkToneCrossHatch')?.checked,
        clipOutlines: !!$('chkToneClipOutlines')?.checked,
        outlineMarginPx: parseFloat($('rngToneOutlineMargin')?.value) || 1.5,
        solidStyle: $('selToneSolidStyle')?.value || 'rotatedQuads',
        solidStripPx: parseFloat($('rngToneSolidStrip')?.value) || 2.75,
        simplifyPx,
        toneOffsetX: state.toneImage.offsetX,
        toneOffsetY: state.toneImage.offsetY,
        toneScaleMult: state.toneImage.scaleMult,
        isPairedTone,
        worldW,
        worldH
      });

      for (const l of toneRes.hatchLines) outLines.push(l);
      for (const q of toneRes.solidQuads) outQuads.push(q);

      let maskCanvas = null;
      if (needMask && previewStyle === 'mask') {
        const mc = document.createElement('canvas');
        mc.width = toneRes.tw;
        mc.height = toneRes.th;
        const mctx = mc.getContext('2d');
        const md = mctx.createImageData(toneRes.tw, toneRes.th);
        const d = md.data;
        const tTotal = toneRes.tw * toneRes.th;
        const bandPalette = [
          [0, 0, 0, 0],
          [56, 189, 248, 85],
          [168, 85, 247, 115],
          [245, 158, 11, 145],
          [239, 68, 68, 175]
        ];
        const maxB = numBands - 1;
        for (let i = 0; i < tTotal; i++) {
          const p = i * 4;
          if (toneRes.outlineProjMask[i]) {
            d[p] = 255; d[p + 1] = 60; d[p + 2] = 150; d[p + 3] = 165;
          } else {
            const b = toneRes.bands[i];
            const col = b === maxB ? bandPalette[4] : bandPalette[Math.min(3, b)];
            d[p] = col[0]; d[p + 1] = col[1]; d[p + 2] = col[2]; d[p + 3] = col[3];
          }
        }
        mctx.putImageData(md, 0, 0);
        maskCanvas = mc;
      }

      return {
        lines: outLines,
        quads: outQuads,
        maskCanvas,
        meta: {
          outlines: outlinesCount,
          hatch: toneRes.hatchLines.length,
          solid: toneRes.solidQuads.length,
          gridW: w,
          gridH: h,
          capped
        }
      };
    }

    return {
      lines: outLines,
      quads: outQuads,
      maskCanvas: needMask ? buildSimpleMaskCanvas(skeletonSource, solidMask, w, h, previewStyle) : null,
      meta: { outlines: outlinesCount, hatch: 0, solid: 0, gridW: w, gridH: h, capped }
    };
  }

  function buildSimpleMaskCanvas(thinBin, solidMask, w, h, previewStyle) {
    if (previewStyle !== 'mask' || !thinBin) return null;
    const N = w * h;
    const mc = document.createElement('canvas');
    mc.width = w;
    mc.height = h;
    const mctx = mc.getContext('2d');
    const md = mctx.createImageData(w, h);
    const d = md.data;
    for (let i = 0; i < N; i++) {
      const p = i * 4;
      if (solidMask && solidMask[i]) {
        d[p] = 255; d[p + 1] = 175; d[p + 2] = 40; d[p + 3] = 155;
      } else if (thinBin[i]) {
        d[p] = 255; d[p + 1] = 60; d[p + 2] = 150; d[p + 3] = 135;
      }
    }
    mctx.putImageData(md, 0, 0);
    return mc;
  }

  /**
   * Update the live primitive budget meter and badge inside Auto-Draw Vectorizer.
   */
  function getColorDotsCropRect() {
    const crop = state.traceCrop;
    const cx0 = crop.active ? Math.max(0, Math.min(0.95, crop.x0)) : 0;
    const cy0 = crop.active ? Math.max(0, Math.min(0.95, crop.y0)) : 0;
    const cx1 = crop.active ? Math.max(cx0 + 0.04, Math.min(1, crop.x1)) : 1;
    const cy1 = crop.active ? Math.max(cy0 + 0.04, Math.min(1, crop.y1)) : 1;
    return {
      cx0,
      cy0,
      cx1,
      cy1,
      cropWFrac: cx1 - cx0,
      cropHFrac: cy1 - cy0
    };
  }

  function buildColorDotsSourceSig() {
    const img = getActiveRefImage();
    if (!img) return '';
    const { cx0, cy0, cx1, cy1 } = getColorDotsCropRect();
    const maxDim = parseInt($('selColorDotRes')?.value, 10) || 640;
    const detail = parseFloat($('rngColorDotDetail')?.value) || 3.0;
    const clamp = !!$('chkColorDotClamp')?.checked;
    const alpha = !!$('chkColorDotAlpha')?.checked;
    const activeName = state.refImage.name || state.toneImage.name || 'ref';
    return `${activeName}|${img.width}x${img.height}|${cx0.toFixed(4)},${cy0.toFixed(4)},${cx1.toFixed(4)},${cy1.toFixed(4)}|${maxDim}|${detail.toFixed(2)}|${clamp}|${alpha}`;
  }

  function sampleColorDotsImageData() {
    const img = getActiveRefImage();
    if (!img) return null;
    const { cx0, cy0, cropWFrac, cropHFrac } = getColorDotsCropRect();
    const sx = cx0 * img.width;
    const sy = cy0 * img.height;
    const sw = Math.max(1, cropWFrac * img.width);
    const sh = Math.max(1, cropHFrac * img.height);
    const maxDim = Math.max(64, Math.min(1024, parseInt($('selColorDotRes')?.value, 10) || 640));
    const scale = maxDim / Math.max(sw, sh);
    const w = Math.max(24, Math.round(sw * scale));
    const h = Math.max(24, Math.round(sh * scale));

    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const octx = off.getContext('2d');
    octx.imageSmoothingEnabled = true;
    octx.imageSmoothingQuality = 'high';
    octx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
    return {
      imageData: octx.getImageData(0, 0, w, h),
      width: w,
      height: h,
      cropSig: buildColorDotsSourceSig()
    };
  }

  function mapColorDotsToWorldPreview(normElements) {
    const img = getActiveRefImage();
    if (!img || !Array.isArray(normElements) || normElements.length === 0) return [];
    const { cx0, cy0, cropWFrac, cropHFrac } = getColorDotsCropRect();
    const worldW = state.refImage.scale * (img.width / (img.height || 1));
    const radScale = cropWFrac * worldW;
    const out = new Array(normElements.length);
    for (let i = 0; i < normElements.length; i++) {
      const el = normElements[i];
      const u = cx0 + el.nx * cropWFrac;
      const v = cy0 + el.ny * cropHFrac;
      const pos = refNormToWorld(u, v);
      out[i] = {
        cx: pos.x,
        cy: pos.y,
        r: Math.max(0.0001, el.nr * radScale),
        cr: el.r | 0,
        cg: el.g | 0,
        cb: el.b | 0
      };
    }
    return out;
  }

  function updateColorDotsProgressUI(running, pct, statusText) {
    const btnRun = $('btnColorDotsRun');
    if (btnRun) {
      btnRun.textContent = running
        ? 'Cancel'
        : (state.colorDots.fullElements.length > 0 ? 'Rebuild Mosaic' : 'Build Mosaic');
    }
    if ($('colorDotsProgressRow')) $('colorDotsProgressRow').hidden = !running;
    const clampedPct = Math.max(0, Math.min(100, Math.round(pct || 0)));
    if ($('colorDotsProgressFill')) {
      $('colorDotsProgressFill').style.transform = `scaleX(${(clampedPct / 100).toFixed(3)})`;
    }
    if ($('lblColorDotsPct')) $('lblColorDotsPct').textContent = `${clampedPct}%`;
    if ($('lblColorDotsStatus') && typeof statusText === 'string') {
      $('lblColorDotsStatus').textContent = statusText;
    }
    if (running && $('tracePreviewStats')) {
      $('tracePreviewStats').textContent = `Building ${clampedPct}%...`;
    }
  }

  function applyColorDotsPreviewSlice() {
    const desiredCount = Math.max(1, parseInt($('rngColorDotCount')?.value, 10) || 8000);
    const full = state.colorDots.fullElements || [];
    const sliced = full.length > desiredCount ? full.slice(0, desiredCount) : full;
    state.tracePreview.lines = [];
    state.tracePreview.quads = [];
    state.tracePreview.maskCanvas = null;
    state.tracePreview.texts = mapColorDotsToWorldPreview(sliced);
    state.tracePreview.meta = { outlines: 0, hatch: 0, solid: 0, gridW: 0, gridH: 0, capped: false };
    state.tracePreview.version++;
    if ($('tracePreviewStats')) {
      $('tracePreviewStats').textContent = sliced.length > 0 ? `${sliced.length} dots` : 'Ready';
    }
    if ($('lblColorDotsStatus') && !state.colorDots.running) {
      $('lblColorDotsStatus').textContent = full.length > 0
        ? (desiredCount > full.length ? `${full.length} / ${desiredCount} dots` : `${full.length} dots`)
        : 'Ready';
    }
    updateTraceBudgetUI();
    requestViewRender();
  }

  function settleColorDotsWaiters() {
    state.colorDots.activePromise = null;
    if (typeof state.colorDots.resolveRun === 'function') {
      const resolve = state.colorDots.resolveRun;
      state.colorDots.resolveRun = null;
      resolve(state.colorDots.fullElements || []);
    }
  }

  function stopColorDotsGeneration(keepPartial = false) {
    if (state.colorDots.regenTimer) {
      clearTimeout(state.colorDots.regenTimer);
      state.colorDots.regenTimer = 0;
    }
    state.colorDots.runId++;
    if (state.colorDots.worker) {
      try {
        state.colorDots.worker.postMessage({ type: 'cancel' });
        state.colorDots.worker.terminate();
      } catch (_err) {
        // Ignore worker teardown failures
      }
      state.colorDots.worker = null;
    }
    if (state.colorDots.rafId) {
      cancelAnimationFrame(state.colorDots.rafId);
      state.colorDots.rafId = 0;
    }
    state.colorDots.session = null;
    state.colorDots.running = false;
    state.colorDots.stage = '';
    const ptsCount = state.colorDots.fullElements.length;
    updateColorDotsProgressUI(false, 0, keepPartial && ptsCount > 0 ? `${ptsCount} dots` : 'Ready');
    if (keepPartial && ptsCount > 0) {
      applyColorDotsPreviewSlice();
    }
    settleColorDotsWaiters();
  }

  function resetColorDotsRun() {
    stopColorDotsGeneration(false);
    state.colorDots.fullElements = [];
    state.colorDots.sourceCropSig = '';
    state.colorDots.percent = 0;
    if (state.tracePreview.texts.length > 0) {
      state.tracePreview.texts = [];
      state.tracePreview.version++;
    }
    updateColorDotsProgressUI(false, 0, 'Ready');
    updateTraceBudgetUI();
  }

  function scheduleColorDotsRegen(delayMs = 160) {
    if (state.colorDots.regenTimer) {
      clearTimeout(state.colorDots.regenTimer);
      state.colorDots.regenTimer = 0;
    }
    if ($('selTraceMode')?.value !== 'colorDots' || !getActiveRefImage()) return;
    state.colorDots.regenTimer = setTimeout(() => {
      state.colorDots.regenTimer = 0;
      if ($('selTraceMode')?.value === 'colorDots' && getActiveRefImage()) {
        startColorDotsGeneration();
      }
    }, Math.max(0, delayMs));
  }

  function startColorDotsGeneration() {
    const img = getActiveRefImage();
    if (!img) {
      showToast('Load a Reference Image or Sample Art first', 'warn');
      return Promise.resolve([]);
    }
    if (!window.ColorDotsEngine || typeof window.ColorDotsEngine.createSession !== 'function') {
      showToast('Color Dot Mosaic engine is unavailable', 'error');
      return Promise.resolve([]);
    }

    stopColorDotsGeneration(false);

    const sampled = sampleColorDotsImageData();
    if (!sampled) return Promise.resolve([]);

    const runId = ++state.colorDots.runId;
    const desiredBudget = Math.max(100, Math.min(8000, parseInt($('rngColorDotCount')?.value, 10) || 8000));
    const genBudget = Math.min(8000, Math.max(desiredBudget, 4000));
    const params = {
      budget: genBudget,
      edgeSensitivity: parseFloat($('rngColorDotDetail')?.value) || 3.0,
      clampToRect: !!$('chkColorDotClamp')?.checked,
      preserveAlpha: !!$('chkColorDotAlpha')?.checked
    };

    state.colorDots.running = true;
    state.colorDots.fullElements = [];
    state.colorDots.sourceCropSig = sampled.cropSig;
    state.colorDots.percent = 0;
    state.colorDots.stage = 'starting';
    state.tracePreview.lines = [];
    state.tracePreview.quads = [];
    state.tracePreview.maskCanvas = null;
    state.tracePreview.texts = [];
    state.tracePreview.version++;
    if ($('chkTraceLivePreview')) $('chkTraceLivePreview').checked = true;
    if ($('tracePreviewStats')) $('tracePreviewStats').textContent = 'Generating...';
    updateColorDotsProgressUI(true, 0, 'Sampling...');
    updateTraceBudgetUI();
    requestViewRender();

    const runPromise = new Promise((resolve) => {
      state.colorDots.resolveRun = resolve;

      const runMainThreadFallback = () => {
        if (state.colorDots.runId !== runId) return;
        const session = window.ColorDotsEngine.createSession(sampled.imageData, params);
        state.colorDots.session = session;
        if (session.isEmpty) {
          state.colorDots.running = false;
          state.colorDots.session = null;
          updateColorDotsProgressUI(false, 0, 'Empty');
          showToast('Image has no opaque pixels for Mask Transparency', 'warn');
          settleColorDotsWaiters();
          return;
        }

        const stepFrame = () => {
          if (state.colorDots.runId !== runId) return;
          const res = session.step(60);
          if (state.colorDots.runId !== runId) return;

          state.colorDots.percent = res.percent || 0;
          state.colorDots.stage = res.stage || '';

          if (res.done) {
            state.colorDots.fullElements = res.elements || [];
            state.colorDots.running = false;
            state.colorDots.rafId = 0;
            state.colorDots.session = null;
            applyColorDotsPreviewSlice();
            updateColorDotsProgressUI(false, 100, `${state.colorDots.fullElements.length} dots`);
            settleColorDotsWaiters();
            return;
          }
          updateColorDotsProgressUI(true, res.percent, `${res.percent}% (${res.stage})`);
          state.colorDots.rafId = requestAnimationFrame(stepFrame);
        };

        state.colorDots.rafId = requestAnimationFrame(stepFrame);
      };

      let canUseWorker = typeof Worker !== 'undefined' && window.location.protocol !== 'file:';
      if (canUseWorker) {
        let receivedWorkerMsg = false;
        try {
          const worker = new Worker('color-dots-worker.js');
          state.colorDots.worker = worker;

          worker.onmessage = (e) => {
            if (state.colorDots.runId !== runId) return;
            const msg = e.data;
            if (!msg || (msg.runId && msg.runId !== runId)) return;
            receivedWorkerMsg = true;

            if (msg.type === 'progress') {
              state.colorDots.percent = msg.percent || 0;
              state.colorDots.stage = msg.stage || '';
              updateColorDotsProgressUI(true, msg.percent, `${msg.percent}% (${msg.stage || 'working'})`);
            } else if (msg.type === 'done') {
              state.colorDots.fullElements = msg.elements || [];
              state.colorDots.percent = 100;
              state.colorDots.stage = 'done';
              state.colorDots.running = false;
              state.colorDots.worker = null;
              try {
                worker.terminate();
              } catch (_err) {
                // Ignore
              }
              applyColorDotsPreviewSlice();
              updateColorDotsProgressUI(false, 100, `${state.colorDots.fullElements.length} dots`);
              if (state.colorDots.fullElements.length === 0) {
                showToast('Image has no opaque pixels for Mask Transparency', 'warn');
              }
              settleColorDotsWaiters();
            }
          };

          worker.onerror = () => {
            if (state.colorDots.runId !== runId) return;
            if (state.colorDots.worker === worker) {
              try {
                worker.terminate();
              } catch (_err) {
                // Ignore
              }
              state.colorDots.worker = null;
            }
            if (!receivedWorkerMsg) {
              runMainThreadFallback();
            } else {
              state.colorDots.running = false;
              updateColorDotsProgressUI(false, 0, `${state.colorDots.fullElements.length} dots`);
              settleColorDotsWaiters();
            }
          };

          const bufferCopy = new Uint8ClampedArray(sampled.imageData.data).buffer;
          worker.postMessage(
            {
              type: 'start',
              runId,
              width: sampled.width,
              height: sampled.height,
              buffer: bufferCopy,
              params
            },
            [bufferCopy]
          );
        } catch (_err) {
          canUseWorker = false;
        }
      }

      if (!canUseWorker) {
        runMainThreadFallback();
      }
    });
    state.colorDots.activePromise = runPromise;
    return runPromise;
  }

  function updateTraceBudgetUI() {
    const labelEl = $('traceBudgetLabel');
    const fillEl = $('traceBudgetFill');
    const breakdownEl = $('traceBudgetBreakdown');
    const statsEl = $('tracePreviewStats');
    const activeImg = getActiveRefImage();

    const replacePrev = $('chkTraceReplace')?.checked && state.lastTraceIds.size > 0;
    const baseExisting =
      (replacePrev ? state.doc.lines.filter((l) => !state.lastTraceIds.has(l.id)).length : state.doc.lines.length) +
      (replacePrev ? state.doc.quads.filter((q) => !state.lastTraceIds.has(q.id)).length : state.doc.quads.length) +
      state.doc.circles.length +
      (replacePrev ? state.doc.texts.filter((t) => !state.lastTraceIds.has(t.id)).length : state.doc.texts.length);

    const tp = state.tracePreview;
    const traceTotal = activeImg ? (tp.lines.length + tp.quads.length + tp.texts.length) : 0;
    const projected = baseExisting + traceTotal;
    const pct = Math.min(100, Math.round((projected / WT_RECOMMENDED_LIMIT) * 100));
    const isDanger = projected > WT_RECOMMENDED_LIMIT;
    const isWarn = !isDanger && projected >= Math.round(WT_RECOMMENDED_LIMIT * 0.8);

    if (labelEl) {
      labelEl.textContent = `${projected.toLocaleString()} / ${WT_RECOMMENDED_LIMIT.toLocaleString()}`;
      labelEl.classList.toggle('warn', isWarn);
      labelEl.classList.toggle('danger', isDanger);
    }
    if (fillEl) {
      fillEl.style.width = `${pct}%`;
      fillEl.classList.toggle('warn', isWarn);
      fillEl.classList.toggle('danger', isDanger);
    }
    if (breakdownEl) {
      if (!activeImg) {
        breakdownEl.textContent = `Existing sight: ${baseExisting.toLocaleString()}`;
      } else if ($('selTraceMode')?.value === 'colorDots') {
        breakdownEl.textContent = `Mosaic ${tp.texts.length} dots (+${baseExisting} base)`;
      } else {
        const m = tp.meta || {};
        if (m.hatch > 0 || m.solid > 0) {
          breakdownEl.textContent = `Ink ${m.outlines} + Hatch ${m.hatch} + Solid ${m.solid} (+${baseExisting} base)`;
        } else {
          breakdownEl.textContent = `Trace ${traceTotal} + Sight ${baseExisting}`;
        }
      }
    }
    if (statsEl) {
      statsEl.classList.toggle('warn', isWarn && activeImg && traceTotal > 0);
      statsEl.classList.toggle('danger', isDanger && activeImg && traceTotal > 0);
    }
    if ($('lblTraceAutoRes')) {
      const m = tp.meta || {};
      if (activeImg && m.gridW > 0 && m.gridH > 0) {
        $('lblTraceAutoRes').textContent = `${m.gridW}×${m.gridH}${m.capped ? ' (cap)' : ''}`;
      } else {
        const resMode = $('selTraceResMode')?.value || 'custom';
        $('lblTraceAutoRes').textContent = resMode === 'supersample2x' ? '2× (max 2560px)' : '1× Native';
      }
    }
  }

  function scheduleLiveTracePreview() {
    const activeImg = getActiveRefImage();
    if (!activeImg) {
      updateTraceBudgetUI();
      return;
    }
    if (state.tracePreview.timer) clearTimeout(state.tracePreview.timer);
    if ($('selTraceMode')?.value === 'colorDots') {
      const desiredCount = Math.max(100, parseInt($('rngColorDotCount')?.value, 10) || 8000);
      const curSig = buildColorDotsSourceSig();
      const hasMatchingCache = state.colorDots.fullElements.length > 0 &&
        state.colorDots.sourceCropSig === curSig &&
        state.colorDots.fullElements.length >= desiredCount;
      if (hasMatchingCache) {
        applyColorDotsPreviewSlice();
      } else if (elChkTraceLivePreview ? elChkTraceLivePreview.checked : true) {
        scheduleColorDotsRegen(160);
      } else {
        state.tracePreview.lines = [];
        state.tracePreview.quads = [];
        state.tracePreview.maskCanvas = null;
        state.tracePreview.texts = [];
        state.tracePreview.version++;
        if (!state.colorDots.running && $('tracePreviewStats')) {
          $('tracePreviewStats').textContent = 'Ready';
        }
        updateTraceBudgetUI();
        requestViewRender();
      }
      return;
    }
    if (elChkTraceLivePreview?.checked && $('tracePreviewStats')) {
      $('tracePreviewStats').textContent = 'Tracing...';
    }
    const resMode = $('selTraceResMode')?.value || 'custom';
    const customRes = parseInt($('rngTraceRes')?.value, 10) || 960;
    const delay = (resMode === 'supersample2x' || (resMode === 'custom' && customRes > 1280)) ? 180 : 75;
    state.tracePreview.timer = setTimeout(() => {
      const previewStyle = elSelTracePreviewStyle ? elSelTracePreviewStyle.value : 'cyan';
      const res = computeImageVectorTrace({ needMask: previewStyle === 'mask' });
      state.tracePreview.lines = res.lines;
      state.tracePreview.quads = res.quads;
      state.tracePreview.texts = [];
      state.tracePreview.maskCanvas = res.maskCanvas;
      state.tracePreview.meta = res.meta || { outlines: 0, hatch: 0, solid: 0, gridW: 0, gridH: 0, capped: false };
      state.tracePreview.version++;
      const qTxt = res.quads.length > 0 ? ` + ${res.quads.length}Q` : '';
      if ($('tracePreviewStats')) $('tracePreviewStats').textContent = `${res.lines.length}L${qTxt}`;
      updateTraceBudgetUI();
      requestViewRender();
    }, delay);
  }

  function askImportAdvisory({
    title = 'Drawing Import Advisory',
    subtitle = 'Review before continuing',
    alertText = '',
    bullets = [],
    canAutoFit = false,
    canChop = false
  }) {
    const modal = $('importAdvisoryModal');
    if (!modal) return Promise.resolve('all');

    const progressOverlay = $('taskProgressOverlay');
    const wasProgressVisible = progressOverlay && !progressOverlay.hidden;
    if (wasProgressVisible) progressOverlay.hidden = true;

    $('importAdvisoryTitle').textContent = title;
    $('importAdvisorySubtitle').textContent = subtitle;

    const body = $('importAdvisoryBody');
    body.innerHTML = '';
    if (alertText) {
      const alertDiv = document.createElement('div');
      alertDiv.className = 'advisory-alert';
      alertDiv.textContent = alertText;
      body.appendChild(alertDiv);
    }
    if (bullets.length > 0) {
      const ul = document.createElement('ul');
      ul.className = 'advisory-list';
      for (const b of bullets) {
        const li = document.createElement('li');
        li.textContent = b;
        ul.appendChild(li);
      }
      body.appendChild(ul);
    }
    const promptP = document.createElement('p');
    promptP.style.margin = '4px 0 0';
    promptP.style.fontWeight = '500';
    promptP.textContent = 'Would you like to continue?';
    body.appendChild(promptP);

    const btnCancel = $('btnAdvisoryCancel');
    const btnClose = $('btnCloseAdvisory');
    const btnChop = $('btnAdvisoryChop');
    const btnAll = $('btnAdvisoryImportAll');
    const btnAutoFit = $('btnAdvisoryAutoFit');

    btnAutoFit.hidden = !canAutoFit;
    btnChop.hidden = !canChop;

    modal.hidden = false;

    return new Promise((resolve) => {
      function cleanup(choice) {
        btnCancel.removeEventListener('click', onCancel);
        btnClose.removeEventListener('click', onCancel);
        btnChop.removeEventListener('click', onChop);
        btnAll.removeEventListener('click', onAll);
        btnAutoFit.removeEventListener('click', onAutoFit);
        modal.hidden = true;
        if (wasProgressVisible && choice !== 'cancel') {
          progressOverlay.hidden = false;
        }
        resolve(choice);
      }
      function onCancel() { cleanup('cancel'); }
      function onChop() { cleanup('chop'); }
      function onAll() { cleanup('all'); }
      function onAutoFit() { cleanup('autofit'); }

      btnCancel.addEventListener('click', onCancel);
      btnClose.addEventListener('click', onCancel);
      btnChop.addEventListener('click', onChop);
      btnAll.addEventListener('click', onAll);
      btnAutoFit.addEventListener('click', onAutoFit);
    });
  }

  async function commitAutoTraceToDocument() {
    const activeImg = getActiveRefImage();
    if (!activeImg) return false;
    const activeName = state.refImage.name || state.toneImage.name || 'Reference Image';
    const traceMode = $('selTraceMode')?.value || 'centerline';

    if (traceMode === 'colorDots') {
      const desiredCount = Math.max(1, parseInt($('rngColorDotCount')?.value, 10) || 8000);
      if (state.colorDots.running && state.colorDots.activePromise) {
        showTaskProgress('Finishing Color Dot Mosaic...', activeName, null);
        try {
          await state.colorDots.activePromise;
        } finally {
          hideTaskProgress();
        }
      } else {
        const curSig = buildColorDotsSourceSig();
        if (
          state.colorDots.fullElements.length === 0 ||
          state.colorDots.sourceCropSig !== curSig ||
          state.colorDots.fullElements.length < desiredCount
        ) {
          showTaskProgress('Building Color Dot Mosaic...', activeName, null);
          try {
            await startColorDotsGeneration();
          } finally {
            hideTaskProgress();
          }
        }
      }
      const slicedNorm = state.colorDots.fullElements.length > desiredCount
        ? state.colorDots.fullElements.slice(0, desiredCount)
        : state.colorDots.fullElements;
      let dots = mapColorDotsToWorldPreview(slicedNorm);
      if (dots.length === 0) {
        showToast('No mosaic dots generated. Click Build Mosaic or check Mask Transparency', 'warn');
        return false;
      }

      const replacePrev = $('chkTraceReplace').checked && state.lastTraceIds.size > 0;
      const baseExisting =
        (replacePrev ? state.doc.lines.filter((l) => !state.lastTraceIds.has(l.id)).length : state.doc.lines.length) +
        (replacePrev ? state.doc.quads.filter((q) => !state.lastTraceIds.has(q.id)).length : state.doc.quads.length) +
        state.doc.circles.length +
        (replacePrev ? state.doc.texts.filter((t) => !state.lastTraceIds.has(t.id)).length : state.doc.texts.length);

      if (baseExisting + dots.length > WT_RECOMMENDED_LIMIT) {
        const budget = Math.max(200, WT_RECOMMENDED_LIMIT - baseExisting);
        const choice = await askImportAdvisory({
          title: 'High Complexity Color Dot Mosaic Advisory',
          subtitle: `${activeName} (${dots.length} color dots)`,
          alertText: `Importing ${dots.length} color dots puts total sight complexity at ${baseExisting + dots.length} / ${WT_RECOMMENDED_LIMIT}.`,
          bullets: [
            `Chop to ${WT_RECOMMENDED_LIMIT} Limit: Imports the first ${budget} dots (undercoat + highest-error shapes).`,
            `Continue & Import All: Imports all ${dots.length} color dots.`
          ],
          canAutoFit: false,
          canChop: true
        });
        if (choice === 'cancel') {
          showToast('Color Dot Mosaic import canceled', 'warn');
          return false;
        }
        if (choice === 'chop') {
          dots = dots.slice(0, budget);
        }
      }

      if (replacePrev) {
        state.doc.lines = state.doc.lines.filter((l) => !state.lastTraceIds.has(l.id));
        state.doc.quads = state.doc.quads.filter((q) => !state.lastTraceIds.has(q.id));
        state.doc.texts = state.doc.texts.filter((t) => !state.lastTraceIds.has(t.id));
        for (const id of state.lastTraceIds) state.selection.delete(id);
        state.lastTraceIds.clear();
      }

      const targetLayer = $('selTraceLayer').value || 'draw';
      const th = state.options.defaultThousandth;
      const mv = state.options.defaultMoveRadial ? false : state.options.defaultMove;
      const effFontMult = getTextFontMult();
      const newBatchIds = new Set();

      for (let i = 0; i < dots.length; i++) {
        const d = dots[i];
        const fontSizeSight = d.r / WT_TEXT_METRICS.CIRCLE_RADIUS_EM;
        const wtSize = Math.max(0.01, fontSizeSight / (WT_TEXT_METRICS.SIZE_SCALE * effFontMult));
        const posX = d.cx - WT_TEXT_METRICS.RENDERED_X_SHIFT_EM * fontSizeSight;
        const posY = d.cy - WT_TEXT_METRICS.RENDERED_Y_SHIFT_EM * fontSizeSight;
        const id = BlkParser.nextId('text');
        newBatchIds.add(id);
        state.doc.texts.push({
          id,
          layer: targetLayer,
          text: WT_TEXT_METRICS.DOT_GLYPH,
          x: fromCanvasUnit(posX, th),
          y: fromCanvasUnit(posY, th),
          size: wtSize,
          align: 0,
          move: mv,
          thousandth: th,
          highlight: false,
          color: { r: d.cr, g: d.cg, b: d.cb, a: 255 },
          ...makeDefaultRadialFields(d.cx, d.cy)
        });
      }

      state.lastTraceIds = newBatchIds;
      const sourceIds = new Set();
      if (state.refImage.img && state.refImage.loadId) sourceIds.add(state.refImage.loadId);
      else if (state.toneImage.img && state.toneImage.loadId) sourceIds.add(state.toneImage.loadId);
      if (replacePrev) {
        for (const prevId of state.lastTraceSourceIds) state.drawnImageIds.delete(prevId);
      }
      for (const sid of sourceIds) state.drawnImageIds.add(sid);
      state.lastTraceSourceIds = sourceIds;
      $('btnUndoTrace').disabled = false;
      $('chkTraceLivePreview').checked = false;
      state.tracePreview.texts = [];
      state.tracePreview.version++;
      pushHistory();
      updateSelectionUI();
      requestRender();
      showToast(`Committed ${dots.length} Color Dots into ${targetLayer === 'base' ? 'Base' : 'Drawn'} layer`);
      return true;
    }

    showTaskProgress('Auto-Drawing Image...', activeName, 15);
    try {
      await nextPaintFrame();
      let res = computeImageVectorTrace();
      if (res.lines.length === 0 && res.quads.length === 0) {
        showToast('No strokes detected. Try raising Sensitivity or toggling Invert B/W', 'warn');
        return false;
      }

      const replacePrev = $('chkTraceReplace').checked && state.lastTraceIds.size > 0;
      const baseExisting =
        (replacePrev ? state.doc.lines.filter((l) => !state.lastTraceIds.has(l.id)).length : state.doc.lines.length) +
        (replacePrev ? state.doc.quads.filter((q) => !state.lastTraceIds.has(q.id)).length : state.doc.quads.length) +
        state.doc.circles.length +
        (replacePrev ? state.doc.texts.filter((t) => !state.lastTraceIds.has(t.id)).length : state.doc.texts.length);
      const totalNew = res.lines.length + res.quads.length;

      if (baseExisting + totalNew > WT_RECOMMENDED_LIMIT) {
        const budget = Math.max(200, WT_RECOMMENDED_LIMIT - baseExisting);
        const isManga = $('selTraceMode').value === 'manga';
        const choice = await askImportAdvisory({
          title: 'High Complexity Auto-Draw Advisory',
          subtitle: `${activeName} (${totalNew} primitives)`,
          alertText: `This trace generates ${totalNew} primitives (total sight complexity: ${baseExisting + totalNew} / ${WT_RECOMMENDED_LIMIT}). War Thunder may chop or fail to render sights above ${WT_RECOMMENDED_LIMIT} primitives in-game.`,
          bullets: [
            isManga
              ? `Auto-Simplify to Fit: Widens hatch spacing and increases curve smoothing so the entire drawing fits within ${WT_RECOMMENDED_LIMIT} primitives.`
              : `Auto-Simplify to Fit: Increases curve smoothing so the entire drawing fits within ${WT_RECOMMENDED_LIMIT} primitives without chopping off shapes.`,
            `Chop to ${WT_RECOMMENDED_LIMIT} Limit: Keeps full detail on the first ${budget} primitives and truncates the remaining ${Math.max(0, totalNew - budget)} primitives.`,
            `Continue & Import All: Imports all ${totalNew} primitives without chopping.`
          ],
          canAutoFit: true,
          canChop: true
        });
        if (choice === 'cancel') {
          showToast('Auto-Draw canceled', 'warn');
          return false;
        }
        if (choice === 'autofit') {
          const origSimp = parseFloat($('rngTraceSimplify').value) || 0.65;
          if (isManga) {
            const origSpLight = parseFloat($('rngToneSpaceLight').value) || 5.5;
            const origSpMid = parseFloat($('rngToneSpaceMid').value) || 3.8;
            const origSpDense = parseFloat($('rngToneSpaceDense').value) || 2.6;
            const simpSteps = [Math.max(origSimp, 0.9), Math.max(origSimp, 1.3), Math.max(origSimp, 1.8), Math.max(origSimp, 2.4)];
            const spMults = [1.25, 1.55, 2.0, 2.6];
            for (let k = 0; k < spMults.length; k++) {
              const m = spMults[k];
              const sVal = simpSteps[k];
              $('rngTraceSimplify').value = String(sVal);
              $('lblTraceSimplify').textContent = `${sVal.toFixed(2)}px`;
              const nLight = Math.min(18, Number((origSpLight * m).toFixed(2)));
              const nMid = Math.min(14, Number((origSpMid * m).toFixed(2)));
              const nDense = Math.min(10, Number((origSpDense * m).toFixed(2)));
              $('rngToneSpaceLight').value = String(nLight);
              $('lblToneSpaceLight').textContent = `${nLight.toFixed(2).replace(/\.?0+$/, '')}px`;
              $('rngToneSpaceMid').value = String(nMid);
              $('lblToneSpaceMid').textContent = `${nMid.toFixed(2).replace(/\.?0+$/, '')}px`;
              $('rngToneSpaceDense').value = String(nDense);
              $('lblToneSpaceDense').textContent = `${nDense.toFixed(2).replace(/\.?0+$/, '')}px`;
              res = computeImageVectorTrace();
              if (baseExisting + res.lines.length + res.quads.length <= WT_RECOMMENDED_LIMIT) break;
            }
          } else {
            for (const trySimp of [1.2, 1.8, 2.5, 3.5]) {
              if (trySimp <= origSimp) continue;
              $('rngTraceSimplify').value = String(trySimp);
              $('lblTraceSimplify').textContent = `${trySimp.toFixed(2)}px`;
              res = computeImageVectorTrace();
              if (baseExisting + res.lines.length + res.quads.length <= WT_RECOMMENDED_LIMIT) break;
            }
          }
        } else if (choice === 'chop') {
          let rem = budget;
          if (res.quads.length > rem) {
            res.quads = res.quads.slice(0, rem);
            res.lines = [];
          } else {
            rem -= res.quads.length;
            if (res.lines.length > rem) res.lines = res.lines.slice(0, rem);
          }
        }
      }

      updateTaskProgress(`Adding ${res.lines.length} lines & ${res.quads.length} quads...`, 70);
      await nextPaintFrame();

      if (replacePrev) {
        state.doc.lines = state.doc.lines.filter((l) => !state.lastTraceIds.has(l.id));
        state.doc.quads = state.doc.quads.filter((q) => !state.lastTraceIds.has(q.id));
        state.doc.texts = state.doc.texts.filter((t) => !state.lastTraceIds.has(t.id));
        for (const id of state.lastTraceIds) state.selection.delete(id);
        state.lastTraceIds.clear();
      }

      const targetLayer = $('selTraceLayer').value || 'draw';
      const th = state.options.defaultThousandth;
      const mv = state.options.defaultMoveRadial ? false : state.options.defaultMove;
      const newBatchIds = new Set();

      for (const l of res.lines) {
        const id = BlkParser.nextId('line');
        newBatchIds.add(id);
        state.doc.lines.push({
          id,
          layer: targetLayer,
          x1: fromCanvasUnit(l.x1, th),
          y1: fromCanvasUnit(l.y1, th),
          x2: fromCanvasUnit(l.x2, th),
          y2: fromCanvasUnit(l.y2, th),
          move: mv,
          thousandth: th,
          ...makeDefaultRadialFields((l.x1 + l.x2) * 0.5, (l.y1 + l.y2) * 0.5)
        });
      }

      for (const q of res.quads) {
        const id = BlkParser.nextId('quad');
        newBatchIds.add(id);
        state.doc.quads.push({
          id,
          layer: targetLayer,
          tl: { x: fromCanvasUnit(q.tl.x, th), y: fromCanvasUnit(q.tl.y, th) },
          tr: { x: fromCanvasUnit(q.tr.x, th), y: fromCanvasUnit(q.tr.y, th) },
          br: { x: fromCanvasUnit(q.br.x, th), y: fromCanvasUnit(q.br.y, th) },
          bl: { x: fromCanvasUnit(q.bl.x, th), y: fromCanvasUnit(q.bl.y, th) },
          move: mv,
          thousandth: th,
          ...makeDefaultRadialFields(
            (q.tl.x + q.tr.x + q.br.x + q.bl.x) * 0.25,
            (q.tl.y + q.tr.y + q.br.y + q.bl.y) * 0.25
          )
        });
      }

      updateTaskProgress('Done', 100);
      state.lastTraceIds = newBatchIds;
      const sourceIds = new Set();
      if (traceMode === 'manga') {
        const mangaOutlineOpt = $('selMangaOutline')?.value || 'centerline';
        if (mangaOutlineOpt !== 'none' && state.refImage.img && state.refImage.loadId) {
          sourceIds.add(state.refImage.loadId);
        }
        if (state.toneImage.img && state.toneImage.loadId) {
          sourceIds.add(state.toneImage.loadId);
        } else if (state.refImage.img && state.refImage.loadId) {
          sourceIds.add(state.refImage.loadId);
        }
      } else {
        if (state.refImage.img && state.refImage.loadId) sourceIds.add(state.refImage.loadId);
        else if (state.toneImage.img && state.toneImage.loadId) sourceIds.add(state.toneImage.loadId);
      }
      if (replacePrev) {
        for (const prevId of state.lastTraceSourceIds) state.drawnImageIds.delete(prevId);
      }
      for (const sid of sourceIds) state.drawnImageIds.add(sid);
      state.lastTraceSourceIds = sourceIds;
      $('btnUndoTrace').disabled = false;
      $('chkTraceLivePreview').checked = false;
      pushHistory();
      updateSelectionUI();
      requestRender();
      showToast(`Auto-drew ${res.lines.length} lines${res.quads.length ? ` & ${res.quads.length} quads` : ''} into ${targetLayer === 'base' ? 'Base' : 'Drawn'} layer`);
      return true;
    } finally {
      hideTaskProgress();
    }
  }

  function undoLastAutoTrace() {
    if (state.lastTraceIds.size === 0) return;
    const removedCount = state.lastTraceIds.size;
    state.doc.lines = state.doc.lines.filter((l) => !state.lastTraceIds.has(l.id));
    state.doc.quads = state.doc.quads.filter((q) => !state.lastTraceIds.has(q.id));
    state.doc.texts = state.doc.texts.filter((t) => !state.lastTraceIds.has(t.id));
    for (const id of state.lastTraceIds) state.selection.delete(id);
    state.lastTraceIds.clear();
    for (const sid of state.lastTraceSourceIds) state.drawnImageIds.delete(sid);
    state.lastTraceSourceIds.clear();
    $('btnUndoTrace').disabled = true;
    pushHistory();
    updateSelectionUI();
    requestRender();
    showToast(`Removed ${removedCount} auto-drawn element(s)`);
  }

  /**
   * Vectorize extracted SVG text labels into crisp single-stroke letterform polylines via an offscreen canvas.
   */
  function vectorizeSvgTextLabels(textItems, svgPtToWorld) {
    const outPolylines = [];
    const fallbackNativeTexts = [];

    for (const item of textItems) {
      const textStr = item.text.trim();
      if (!textStr) continue;
      if (item.svgW <= 1e-4 || item.svgH <= 1e-4) {
        fallbackNativeTexts.push(item);
        continue;
      }

      // Render this text label at high resolution (~56px cap height) for clean centerline skeletonization
      const lines = textStr.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      if (!lines.length) continue;

      const pxPerLine = 54;
      const pad = 14;
      const estCharW = pxPerLine * 0.65;
      const maxChars = Math.max(...lines.map((l) => l.length), 1);
      const cw = Math.max(96, Math.min(2048, Math.ceil(maxChars * estCharW + pad * 3)));
      const ch = Math.max(72, Math.min(1024, Math.ceil(lines.length * pxPerLine * 1.28 + pad * 2)));

      const tc = document.createElement('canvas');
      tc.width = cw;
      tc.height = ch;
      const tctx = tc.getContext('2d');
      tctx.fillStyle = '#ffffff';
      tctx.fillRect(0, 0, cw, ch);

      tctx.fillStyle = '#000000';
      const weight = item.fontWeight && item.fontWeight !== 'normal' && item.fontWeight !== '400' ? '600' : '500';
      const style = item.fontStyle === 'italic' ? 'italic' : 'normal';
      const family = item.fontFamily || 'sans-serif';
      tctx.font = `${style} ${weight} ${pxPerLine}px ${family}`;
      tctx.textAlign = 'center';
      tctx.textBaseline = 'middle';

      const totalBlockH = lines.length * pxPerLine * 1.2;
      const startY = ch * 0.5 - totalBlockH * 0.5 + pxPerLine * 0.6;
      for (let li = 0; li < lines.length; li++) {
        tctx.fillText(lines[li], cw * 0.5, startY + li * pxPerLine * 1.2);
      }

      const imgD = tctx.getImageData(0, 0, cw, ch).data;
      const bin = new Uint8Array(cw * ch);
      let minX = cw, maxX = 0, minY = ch, maxY = 0, inkCount = 0;
      for (let y = 0; y < ch; y++) {
        for (let x = 0; x < cw; x++) {
          const i = y * cw + x;
          if (imgD[i * 4] < 150) {
            bin[i] = 1;
            inkCount++;
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }

      if (inkCount < 6 || maxX <= minX || maxY <= minY) {
        fallbackNativeTexts.push(item);
        continue;
      }

      const thinned = thinMaskZhangSuen(bin, cw, ch);
      pruneSkeletonSpurs(thinned, cw, ch, 2);
      const chains = extractSkeletonGraphAndMerge(thinned, cw, ch);
      if (!chains.length) {
        fallbackNativeTexts.push(item);
        continue;
      }

      const inkW = Math.max(1, maxX - minX);
      const inkH = Math.max(1, maxY - minY);
      const inkAspect = inkW / inkH;
      const boxAspect = item.svgW / item.svgH;

      // Fit rendered ink bounds proportionally inside the measured SVG text bounding box
      let fitW = item.svgW;
      let fitH = item.svgH;
      if (inkAspect > boxAspect) {
        fitH = fitW / inkAspect;
      } else {
        fitW = fitH * inkAspect;
      }
      const boxCx = item.svgX + item.svgW * 0.5;
      const boxCy = item.svgY + item.svgH * 0.5;
      const targetX0 = boxCx - fitW * 0.5;
      const targetY0 = boxCy - fitH * 0.5;

      for (const chItem of chains) {
        if (chItem.pts.length < 2) continue;
        const { pts: sm, corners } = smoothPolylineTaubin(chItem.pts, 2, { closed: chItem.closed });
        const simp = piecewiseRdpSimplify(sm, corners, 0.55, chItem.closed);
        const worldPts = simp.map((p) => {
          const sx = targetX0 + ((p.x - minX) / inkW) * fitW;
          const sy = targetY0 + ((p.y - minY) / inkH) * fitH;
          return svgPtToWorld(sx, sy);
        });
        if (worldPts.length >= 2) {
          outPolylines.push({ pts: worldPts, closed: chItem.closed });
        }
      }
    }

    return { textPolylines: outPolylines, fallbackNativeTexts };
  }

  /**
   * Direct SVG vector importer: flattens SVG shapes, compound paths, <use> instances,
   * and <text> / <foreignObject> labels directly using native DOM geometry APIs.
   */
  async function importSvgFile(svgText, fileName = 'artwork.svg') {
    showTaskProgress(`Importing SVG: ${fileName}`, 'Parsing vector DOM...', 5);
    try {
      await nextPaintFrame();
      const parser = new DOMParser();
      let xml = parser.parseFromString(svgText, 'image/svg+xml');
      let svgEl = xml.querySelector('svg');
      if (!svgEl || xml.querySelector('parsererror')) {
        const htmlFallback = parser.parseFromString(svgText, 'text/html');
        const fallbackSvg = htmlFallback.querySelector('svg');
        if (fallbackSvg) svgEl = fallbackSvg;
      }
      if (!svgEl) {
        showToast('Invalid SVG file', 'error');
        return;
      }

      const ns = 'http://www.w3.org/2000/svg';
      const host = document.createElement('div');
      host.style.cssText = 'position:fixed;left:-99999px;top:-99999px;width:1024px;height:1024px;overflow:visible;opacity:0;pointer-events:none;';
      const cloned = document.importNode(svgEl, true);
      host.appendChild(cloned);
      document.body.appendChild(host);

      // Per-element compound fill groups:Array<Array<Array<{x,y}>>> (each element is an array of closed loops for ONE SVG shape)
      const elementFillGroups = [];
      let openPolylines = [];
      let extractedTextItems = [];
      let fallbackNativeTexts = [];
      let skippedRasterCount = 0;
      let skippedUnsupportedCount = 0;
      let embeddedRasterDataUrl = null;
      let vbW = 100, vbH = 100, targetW = 0.45, targetH = 0.45;
      let simpWorldEps = 0.0004;

      try {
        // 1. Expand <use href="#id"> / <use xlink:href="#id"> instances (up to 3 nesting levels)
        for (let pass = 0; pass < 3; pass++) {
          const uses = Array.from(cloned.querySelectorAll('use')).filter(
            (u) => !u.closest('defs, clipPath, mask, marker, pattern, symbol')
          );
          if (!uses.length) break;
          for (const u of uses) {
            const href = (u.getAttribute('href') || u.getAttribute('xlink:href') || '').trim();
            if (!href.startsWith('#')) {
              u.remove();
              continue;
            }
            const refId = href.slice(1);
            const target = cloned.getElementById ? cloned.getElementById(refId) : cloned.querySelector(`[id="${CSS.escape(refId)}"]`);
            if (!target) {
              u.remove();
              continue;
            }
            const g = document.createElementNS(ns, 'g');
            const ux = parseFloat(u.getAttribute('x')) || 0;
            const uy = parseFloat(u.getAttribute('y')) || 0;
            const uTrans = u.getAttribute('transform') || '';
            const translateStr = (ux !== 0 || uy !== 0) ? `translate(${ux}, ${uy})` : '';
            const fullTrans = [uTrans, translateStr].filter(Boolean).join(' ');
            if (fullTrans) g.setAttribute('transform', fullTrans);
            for (const attr of ['fill', 'stroke', 'stroke-width', 'style', 'class', 'opacity']) {
              if (u.hasAttribute(attr)) g.setAttribute(attr, u.getAttribute(attr));
            }
            if (target.tagName.toLowerCase() === 'symbol') {
              for (const child of Array.from(target.childNodes)) {
                g.appendChild(child.cloneNode(true));
              }
            } else {
              const copy = target.cloneNode(true);
              copy.removeAttribute('id');
              g.appendChild(copy);
            }
            u.replaceWith(g);
          }
        }

        // 2. Deduplicate <switch> elements (draw.io / diagrams.net wraps both <foreignObject> and fallback <text>)
        for (const sw of Array.from(cloned.querySelectorAll('switch'))) {
          const children = Array.from(sw.children);
          let keptBranch = null;
          for (const ch of children) {
            const txt = (ch.textContent || '').trim();
            if (/text is not supported|viewer does not support/i.test(txt)) {
              ch.setAttribute('data-wt-skip', '1');
              continue;
            }
            if (!keptBranch && (txt.length > 0 || ch.querySelector('path, rect, circle, ellipse, polygon, polyline, line, text, foreignObject'))) {
              keptBranch = ch;
            } else {
              ch.setAttribute('data-wt-skip', '1');
            }
          }
        }

        const vb = cloned.viewBox && cloned.viewBox.baseVal && cloned.viewBox.baseVal.width > 0
          ? cloned.viewBox.baseVal
          : null;
        let bbox;
        try { bbox = cloned.getBBox(); } catch (_) { bbox = null; }
        const vbX = vb ? vb.x : (bbox && bbox.width > 0 ? bbox.x : 0);
        const vbY = vb ? vb.y : (bbox && bbox.height > 0 ? bbox.y : 0);
        vbW = vb ? vb.width : (parseFloat(cloned.getAttribute('width')) || (bbox && bbox.width > 0 ? bbox.width : 100));
        vbH = vb ? vb.height : (parseFloat(cloned.getAttribute('height')) || (bbox && bbox.height > 0 ? bbox.height : 100));

        // Ensure cloned SVG has explicit pixel width/height matching viewBox so <foreignObject> HTML flex/table layouts measure accurately
        cloned.setAttribute('width', `${vbW}px`);
        cloned.setAttribute('height', `${vbH}px`);
        if (!vb) cloned.setAttribute('viewBox', `${vbX} ${vbY} ${vbW} ${vbH}`);

        const svgAspect = vbW / (vbH || 1);
        targetH = state.refImage.scale || 0.45;
        targetW = targetH * svgAspect;
        const cx = state.refImage.x || 0;
        const cy = state.refImage.y || 0;
        const rotRad = ((state.refImage.rotation || 0) * Math.PI) / 180;
        const cosR = Math.cos(rotRad), sinR = Math.sin(rotRad);
        const svgRootCtm = cloned.getCTM();
        const invRootCtm = svgRootCtm ? svgRootCtm.inverse() : null;
        const svgClientRect = cloned.getBoundingClientRect();

        function svgPtToWorld(sx, sy) {
          const lx = ((sx - vbX) / (vbW || 1) - 0.5) * targetW;
          const ly = ((sy - vbY) / (vbH || 1) - 0.5) * targetH;
          return {
            x: cx + lx * cosR - ly * sinR,
            y: cy + lx * sinR + ly * cosR
          };
        }

        simpWorldEps = Math.max(0.00018, ((parseFloat($('rngTraceSimplify')?.value) || 0.65) / 640) * Math.max(targetW, targetH));

        // 3. Check for embedded <image> elements
        for (const imgEl of Array.from(cloned.querySelectorAll('image'))) {
          if (imgEl.closest('defs, clipPath, mask, marker, pattern, symbol, [data-wt-skip="1"]')) continue;
          const href = (imgEl.getAttribute('href') || imgEl.getAttribute('xlink:href') || '').trim();
          if (href.startsWith('data:image/')) {
            embeddedRasterDataUrl = href;
          }
          skippedRasterCount++;
        }

        // 4. Extract visible text labels from both SVG <text>/<tspan> and HTML <foreignObject>
        const walker = document.createTreeWalker(cloned, NodeFilter.SHOW_TEXT, null);
        let tNode;
        while ((tNode = walker.nextNode())) {
          const rawStr = (tNode.nodeValue || '').replace(/\s+/g, ' ').trim();
          if (!rawStr) continue;
          if (/^text is not supported|viewer does not support/i.test(rawStr)) continue;
          const pEl = tNode.parentElement;
          if (!pEl) continue;
          if (pEl.closest('defs, clipPath, mask, marker, pattern, symbol, style, script, title, desc, metadata, [data-wt-skip="1"]')) continue;
          const cs = window.getComputedStyle(pEl);
          if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) continue;

          const range = document.createRange();
          range.selectNodeContents(tNode);
          const r = range.getBoundingClientRect();
          if (r.width > 0.5 && r.height > 0.5 && svgClientRect.width > 0 && svgClientRect.height > 0) {
            const svgX = vbX + ((r.left - svgClientRect.left) / svgClientRect.width) * vbW;
            const svgY = vbY + ((r.top - svgClientRect.top) / svgClientRect.height) * vbH;
            const svgBoxW = (r.width / svgClientRect.width) * vbW;
            const svgBoxH = (r.height / svgClientRect.height) * vbH;
            extractedTextItems.push({
              text: rawStr,
              svgX,
              svgY,
              svgW: svgBoxW,
              svgH: svgBoxH,
              fontFamily: cs.fontFamily,
              fontWeight: cs.fontWeight,
              fontStyle: cs.fontStyle
            });
          } else {
            // Fallback for SVG <text> where range bounding rect is 0
            const textOwner = pEl.closest('text') || pEl;
            let tb = null;
            try { tb = textOwner.getBBox(); } catch (_) { tb = null; }
            if (tb && tb.width > 0 && tb.height > 0) {
              const tCtm = textOwner.getCTM();
              const relM = tCtm && invRootCtm ? invRootCtm.multiply(tCtm) : tCtm;
              const p0 = relM ? { x: tb.x * relM.a + tb.y * relM.c + relM.e, y: tb.x * relM.b + tb.y * relM.d + relM.f } : { x: tb.x, y: tb.y };
              const p1 = relM
                ? { x: (tb.x + tb.width) * relM.a + (tb.y + tb.height) * relM.c + relM.e, y: (tb.x + tb.width) * relM.b + (tb.y + tb.height) * relM.d + relM.f }
                : { x: tb.x + tb.width, y: tb.y + tb.height };
              extractedTextItems.push({
                text: rawStr,
                svgX: Math.min(p0.x, p1.x),
                svgY: Math.min(p0.y, p1.y),
                svgW: Math.max(1, Math.abs(p1.x - p0.x)),
                svgH: Math.max(1, Math.abs(p1.y - p0.y)),
                fontFamily: cs.fontFamily,
                fontWeight: cs.fontWeight,
                fontStyle: cs.fontStyle
              });
            }
          }
        }

        // Spec-compliant multi-M <path> splitter (handles concatenated 0/1 arc flags and chained decimals like .5.5)
        function splitPathSubpaths(dStr) {
          const subpaths = [];
          let curD = '';
          let x = 0, y = 0, sx0 = 0, sy0 = 0;
          let cmd = '';
          let pos = 0;
          const len = dStr.length;

          function skipWsComma() {
            while (pos < len && /[\s,]/.test(dStr[pos])) pos++;
          }
          function readCmd() {
            skipWsComma();
            if (pos < len && /[a-zA-Z]/.test(dStr[pos])) {
              return dStr[pos++];
            }
            return '';
          }
          function readFlag() {
            skipWsComma();
            if (pos < len && (dStr[pos] === '0' || dStr[pos] === '1')) {
              return parseInt(dStr[pos++], 10);
            }
            return NaN;
          }
          function readNum() {
            skipWsComma();
            if (pos >= len) return NaN;
            const sub = dStr.slice(pos);
            const m = sub.match(/^[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/);
            if (!m) return NaN;
            pos += m[0].length;
            return parseFloat(m[0]);
          }

          while (pos < len) {
            const nextC = readCmd();
            if (nextC) {
              cmd = nextC;
              if (cmd === 'Z' || cmd === 'z') {
                curD += ' Z';
                x = sx0; y = sy0;
                continue;
              }
            }
            if (!cmd) break;

            if (cmd === 'M' || cmd === 'm') {
              const nx = readNum(), ny = readNum();
              if (Number.isNaN(nx) || Number.isNaN(ny)) break;
              x = cmd === 'm' ? x + nx : nx;
              y = cmd === 'm' ? y + ny : ny;
              sx0 = x; sy0 = y;
              if (curD.trim()) subpaths.push(curD.trim());
              curD = `M ${x} ${y}`;
              cmd = cmd === 'm' ? 'l' : 'L';
            } else if (cmd === 'L' || cmd === 'l') {
              const nx = readNum(), ny = readNum();
              if (Number.isNaN(nx) || Number.isNaN(ny)) break;
              x = cmd === 'l' ? x + nx : nx;
              y = cmd === 'l' ? y + ny : ny;
              curD += ` L ${x} ${y}`;
            } else if (cmd === 'H' || cmd === 'h') {
              const nx = readNum();
              if (Number.isNaN(nx)) break;
              x = cmd === 'h' ? x + nx : nx;
              curD += ` L ${x} ${y}`;
            } else if (cmd === 'V' || cmd === 'v') {
              const ny = readNum();
              if (Number.isNaN(ny)) break;
              y = cmd === 'v' ? y + ny : ny;
              curD += ` L ${x} ${y}`;
            } else if (cmd === 'C' || cmd === 'c') {
              const a = readNum(), b = readNum(), c = readNum(), d = readNum(), e = readNum(), f = readNum();
              if ([a, b, c, d, e, f].some(Number.isNaN)) break;
              const rel = cmd === 'c';
              curD += ` C ${rel ? x + a : a} ${rel ? y + b : b} ${rel ? x + c : c} ${rel ? y + d : d} ${rel ? x + e : e} ${rel ? y + f : f}`;
              x = rel ? x + e : e; y = rel ? y + f : f;
            } else if (cmd === 'S' || cmd === 's' || cmd === 'Q' || cmd === 'q') {
              const a = readNum(), b = readNum(), c = readNum(), d = readNum();
              if ([a, b, c, d].some(Number.isNaN)) break;
              const rel = cmd === 's' || cmd === 'q';
              const op = (cmd === 'S' || cmd === 's') ? 'S' : 'Q';
              curD += ` ${op} ${rel ? x + a : a} ${rel ? y + b : b} ${rel ? x + c : c} ${rel ? y + d : d}`;
              x = rel ? x + c : c; y = rel ? y + d : d;
            } else if (cmd === 'T' || cmd === 't') {
              const a = readNum(), b = readNum();
              if ([a, b].some(Number.isNaN)) break;
              x = cmd === 't' ? x + a : a; y = cmd === 't' ? y + b : b;
              curD += ` T ${x} ${y}`;
            } else if (cmd === 'A' || cmd === 'a') {
              const rx = readNum(), ry = readNum(), rot = readNum(), la = readFlag(), swp = readFlag(), a = readNum(), b = readNum();
              if ([rx, ry, rot, la, swp, a, b].some(Number.isNaN)) break;
              const nx = cmd === 'a' ? x + a : a;
              const ny = cmd === 'a' ? y + b : b;
              curD += ` A ${rx} ${ry} ${rot} ${la} ${swp} ${nx} ${ny}`;
              x = nx; y = ny;
            } else {
              break;
            }
          }
          if (curD.trim()) subpaths.push(curD.trim());
          return subpaths;
        }

        function isNearWhiteFill(colorStr) {
          if (!colorStr) return false;
          const s = colorStr.trim().toLowerCase();
          if (s === '#fff' || s === '#ffffff' || s === 'white') return true;
          const m = s.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
          if (m) {
            return parseInt(m[1], 10) > 242 && parseInt(m[2], 10) > 242 && parseInt(m[3], 10) > 242;
          }
          return false;
        }

        function loopEnclosesAnyText(worldLoopPts) {
          if (!extractedTextItems.length || worldLoopPts.length < 3) return false;
          let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
          for (const p of worldLoopPts) {
            if (p.x < minX) minX = p.x;
            if (p.x > maxX) maxX = p.x;
            if (p.y < minY) minY = p.y;
            if (p.y > maxY) maxY = p.y;
          }
          for (const ti of extractedTextItems) {
            const tc = svgPtToWorld(ti.svgX + ti.svgW * 0.5, ti.svgY + ti.svgH * 0.5);
            if (tc.x >= minX && tc.x <= maxX && tc.y >= minY && tc.y <= maxY) {
              if (pointInPolygon(tc.x, tc.y, worldLoopPts)) return true;
            }
          }
          return false;
        }

        const solidStyle = $('selTraceSolidStyle')?.value || 'fill';
        const shapes = cloned.querySelectorAll('path, circle, ellipse, rect, polygon, polyline, line');
        const totalShapes = shapes.length;

        for (let si = 0; si < totalShapes; si++) {
          if (si > 0 && si % 12 === 0) {
            updateTaskProgress(`Flattening vector shape ${si + 1} / ${totalShapes}...`, 10 + (si / totalShapes) * 58);
            await nextPaintFrame();
          }
          const el = shapes[si];
          if (el.closest('defs, clipPath, mask, marker, pattern, symbol, [data-wt-skip="1"]')) continue;
          const cs = window.getComputedStyle(el);
          if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) continue;

          const fillAttr = (el.getAttribute('fill') || '').trim().toLowerCase();
          const strokeAttr = (el.getAttribute('stroke') || '').trim().toLowerCase();
          const fillVal = (fillAttr || cs.fill || '').trim().toLowerCase();
          const strokeVal = (strokeAttr || cs.stroke || '').trim().toLowerCase();
          const fillOp = parseFloat(el.getAttribute('fill-opacity') ?? cs.fillOpacity ?? '1');
          const strokeOp = parseFloat(el.getAttribute('stroke-opacity') ?? cs.strokeOpacity ?? '1');
          const strokeW = parseFloat(el.getAttribute('stroke-width') ?? cs.strokeWidth ?? '1');

          const isCssPaintVisible = (val) => {
            if (!val || val === 'none' || val === 'transparent') return false;
            const am = val.match(/(?:rgba|hsla)\([^)]*[,/]\s*([0-9.]+)\s*\)/);
            if (am && parseFloat(am[1]) <= 0.02) return false;
            return true;
          };

          const tag = el.tagName.toLowerCase();
          const canBeFilled = tag !== 'line' && tag !== 'polyline';
          const hasFill = canBeFilled && isCssPaintVisible(fillVal) && fillOp > 0.02;
          const hasStroke = isCssPaintVisible(strokeVal) && strokeOp > 0.02 && (!Number.isFinite(strokeW) || strokeW > 0);
          if (!hasFill && !hasStroke) continue;
          const nearWhiteUnstroked = hasFill && !hasStroke && isNearWhiteFill(fillVal) && !$('chkTraceInvert')?.checked;

          const ctm = el.getCTM();
          const relMtx = ctm && invRootCtm ? invRootCtm.multiply(ctm) : ctm;
          const transformPt = (p) => relMtx
            ? { x: p.x * relMtx.a + p.y * relMtx.c + relMtx.e, y: p.x * relMtx.b + p.y * relMtx.d + relMtx.f }
            : { x: p.x, y: p.y };

          const fullCanvasArea = targetW * targetH;
          const classifyAndPushLoop = (simp, isClosed, targetFillBucket) => {
            if (simp.length < 2) return;
            // Skip only full-canvas white background sheets (>= 75% of SVG area); keep white foreground text/icons!
            if (nearWhiteUnstroked && isClosed && Math.abs(polySignedArea(simp)) >= fullCanvasArea * 0.75) {
              return;
            }
            if (canBeFilled && hasFill && !hasStroke && isClosed && simp.length >= 3 && solidStyle === 'fill' && !nearWhiteUnstroked) {
              if (loopEnclosesAnyText(simp)) {
                openPolylines.push({ pts: simp, closed: true });
              } else {
                targetFillBucket.push(simp);
              }
            } else {
              openPolylines.push({ pts: simp, closed: isClosed });
            }
          };

          const sampleSingleGeometryEl = (geomEl, forceClosed = false, targetFillBucket = null) => {
            let totalLen = 0;
            try { totalLen = geomEl.getTotalLength(); } catch (_) { return false; }
            if (!(totalLen > 0)) return false;
            const samplesCount = Math.max(8, Math.min(480, Math.ceil((totalLen / Math.max(vbW, vbH, 1)) * 420)));
            const stepLen = totalLen / samplesCount;
            const maxStepJumpSvg = Math.max(vbW, vbH) * 0.04 + stepLen * 3.0;

            let curSvgPts = [];
            let prevSvgPt = null;
            const flushSegment = (closedHint) => {
              if (curSvgPts.length < 2) { curSvgPts = []; return; }
              const worldPts = curSvgPts.map((tp) => svgPtToWorld(tp.x, tp.y));
              const isClosed = closedHint || (canBeFilled && Math.hypot(worldPts[0].x - worldPts[worldPts.length - 1].x, worldPts[0].y - worldPts[worldPts.length - 1].y) < 1e-4);
              const { corners } = smoothPolylineTaubin(worldPts, 0, { closed: isClosed, cornerCos: 0.72 });
              const simp = piecewiseRdpSimplify(worldPts, corners, simpWorldEps, isClosed);
              classifyAndPushLoop(simp, isClosed, targetFillBucket || []);
              curSvgPts = [];
            };

            for (let s = 0; s <= samplesCount; s++) {
              const rawPt = geomEl.getPointAtLength((s / samplesCount) * totalLen);
              if (prevSvgPt && Math.hypot(rawPt.x - prevSvgPt.x, rawPt.y - prevSvgPt.y) > maxStepJumpSvg) {
                flushSegment(false);
              }
              prevSvgPt = rawPt;
              curSvgPts.push(transformPt(rawPt));
            }
            flushSegment(forceClosed);
            return true;
          };

          const shapeFillLoops = [];
          if (tag === 'path') {
            const dStr = (el.getAttribute('d') || '').trim();
            if (!dStr) continue;
            const moveCount = (dStr.match(/[Mm]/g) || []).length;
            let nativeLen = 0;
            try { nativeLen = el.getTotalLength(); } catch (_) { nativeLen = 0; }

            if (moveCount <= 1) {
              const closedHint = /z\s*$/i.test(dStr);
              if (!sampleSingleGeometryEl(el, closedHint, shapeFillLoops)) skippedUnsupportedCount++;
            } else {
              const subs = splitPathSubpaths(dStr);
              let splitTotalLen = 0;
              const tempEls = [];
              for (const sd of subs) {
                const tmp = document.createElementNS(ns, 'path');
                tmp.setAttribute('d', sd);
                el.parentNode.appendChild(tmp);
                let tl = 0;
                try { tl = tmp.getTotalLength(); } catch (_) { tl = 0; }
                splitTotalLen += tl;
                tempEls.push({ tmp, sd, tl });
              }

              // If splitPathSubpaths preserved >= 94% of native path length, sample each subpath cleanly;
              // otherwise fall back to native element sampling with jump detection so nothing is ever lost!
              if (tempEls.length > 0 && (nativeLen <= 0 || Math.abs(splitTotalLen - nativeLen) <= nativeLen * 0.06)) {
                for (const { tmp, sd, tl } of tempEls) {
                  if (tl > 0) {
                    sampleSingleGeometryEl(tmp, /z\s*$/i.test(sd), shapeFillLoops);
                  }
                  tmp.remove();
                }
              } else {
                for (const { tmp } of tempEls) tmp.remove();
                if (!sampleSingleGeometryEl(el, false, shapeFillLoops)) skippedUnsupportedCount++;
              }
            }
          } else {
            const forceClosed = tag === 'rect' || tag === 'circle' || tag === 'ellipse' || tag === 'polygon';
            if (!sampleSingleGeometryEl(el, forceClosed, shapeFillLoops)) skippedUnsupportedCount++;
          }

          if (shapeFillLoops.length > 0) {
            elementFillGroups.push(shapeFillLoops);
          }
        }

        // 5. Vectorize extracted <text> / <foreignObject> labels into crisp letterform strokes
        if (extractedTextItems.length > 0) {
          updateTaskProgress(`Vectorizing ${extractedTextItems.length} text label(s)...`, 72);
          await nextPaintFrame();
          const { textPolylines, fallbackNativeTexts: fbTexts } = vectorizeSvgTextLabels(extractedTextItems, svgPtToWorld);
          for (const tp of textPolylines) openPolylines.push(tp);
          fallbackNativeTexts = fbTexts.map((ti) => ({
            text: ti.text,
            pos: svgPtToWorld(ti.svgX + ti.svgW * 0.5, ti.svgY + ti.svgH * 0.5),
            size: Math.max(0.45, Math.min(2.5, ((ti.svgH / (vbH || 1)) * targetH) / 0.018))
          }));
        }
      } finally {
        host.remove();
      }

      // If this SVG was just a wrapper around an embedded base64 raster image with 0 vectors, load it into Auto-Draw!
      if (openPolylines.length === 0 && elementFillGroups.length === 0 && fallbackNativeTexts.length === 0) {
        if (embeddedRasterDataUrl) {
          const img = new Image();
          img.onload = () => {
            state.refImage.img = img;
            state.refImage.name = fileName;
            state.refImage.loadId = ++state.nextRefImageId;
            state.refImage.visible = true;
            $('chkRefVis').checked = true;
            $('btnRefClear').disabled = false;
            $('btnAutoTrace').disabled = false;
            scheduleLiveTracePreview();
            requestRender();
            showToast(`SVG "${fileName}" contains an embedded raster bitmap; loaded into Auto-Draw Vectorizer`);
          };
          img.src = embeddedRasterDataUrl;
          return;
        }
        showToast(`No drawable vector paths or text found inside ${fileName}`, 'warn');
        return;
      }

      const targetLayer = $('selTraceLayer')?.value || 'draw';
      const strokeOutput = $('selTraceOutput')?.value || 'lines';
      const th = state.options.defaultThousandth;
      const mv = state.options.defaultMoveRadial ? false : state.options.defaultMove;

      // Convert any single-loop filled container that encloses other vector shapes into an outline
      // so opaque single-color War Thunder quads never black out inner details (e.g. stick figure inside a filled circle)
      const finalFillGroups = [];
      for (let gi = 0; gi < elementFillGroups.length; gi++) {
        const groupLoops = elementFillGroups[gi];
        if (groupLoops.length === 1) {
          const loop = groupLoops[0];
          let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
          for (const p of loop) {
            if (p.x < minX) minX = p.x;
            if (p.x > maxX) maxX = p.x;
            if (p.y < minY) minY = p.y;
            if (p.y > maxY) maxY = p.y;
          }
          let enclosesOtherShape = false;
          for (const op of openPolylines) {
            const tp = op.pts[0];
            if (tp && tp.x > minX && tp.x < maxX && tp.y > minY && tp.y < maxY && pointInPolygon(tp.x, tp.y, loop)) {
              enclosesOtherShape = true;
              break;
            }
          }
          if (!enclosesOtherShape) {
            for (let oj = 0; oj < elementFillGroups.length; oj++) {
              if (oj === gi) continue;
              const otp = elementFillGroups[oj][0]?.[0];
              if (otp && otp.x > minX && otp.x < maxX && otp.y > minY && otp.y < maxY && pointInPolygon(otp.x, otp.y, loop)) {
                enclosesOtherShape = true;
                break;
              }
            }
          }
          if (enclosesOtherShape) {
            openPolylines.push({ pts: loop, closed: true });
            continue;
          }
        }
        finalFillGroups.push(groupLoops);
      }

      // Build candidate lines & quads before committing so we can check complexity & advise the user if needed
      let candidateQuads = [];
      if (finalFillGroups.length > 0) {
        updateTaskProgress(`Triangulating ${finalFillGroups.length} filled shape(s)...`, 82);
        await nextPaintFrame();
        for (const groupLoops of finalFillGroups) {
          const nested = nestClosedContoursWithHoles(groupLoops);
          for (const item of nested) {
            const bridged = bridgeHolesIntoOuter(item.pts, item.holes);
            const quads = triangulatePolygonToQuads(bridged);
            for (const q of quads) candidateQuads.push({ tl: q[0], tr: q[1], br: q[2], bl: q[3] });
          }
        }
      }

      function buildStrokePrimitives(polylinesList) {
        const linesOut = [];
        const quadsOut = [];
        for (const poly of polylinesList) {
          if (strokeOutput === 'quadRibbon' || strokeOutput === 'variableInk') {
            const halfW = (state.options.brushWidth || 0.004) * 0.5;
            for (const q of buildMiterRibbonQuads(poly.pts, halfW, { closed: poly.closed })) {
              quadsOut.push(q);
            }
          } else {
            for (let k = 0; k < poly.pts.length - 1; k++) {
              const a = poly.pts[k], b = poly.pts[k + 1];
              if (Math.hypot(b.x - a.x, b.y - a.y) >= 1e-6) linesOut.push({ a, b });
            }
            if (poly.closed && poly.pts.length >= 3) {
              const a = poly.pts[poly.pts.length - 1], b = poly.pts[0];
              if (Math.hypot(b.x - a.x, b.y - a.y) >= 1e-6) linesOut.push({ a, b });
            }
          }
        }
        return { linesOut, quadsOut };
      }

      let { linesOut: candidateLines, quadsOut: strokeRibbonQuads } = buildStrokePrimitives(openPolylines);
      const existingCount = state.doc.lines.length + state.doc.quads.length + state.doc.circles.length + state.doc.texts.length;
      const totalNew = candidateLines.length + candidateQuads.length + strokeRibbonQuads.length + fallbackNativeTexts.length;
      const exceedsLimit = existingCount + totalNew > WT_RECOMMENDED_LIMIT;
      const hasSkipped = skippedRasterCount > 0 || skippedUnsupportedCount > 0;

      if (exceedsLimit || hasSkipped) {
        const bullets = [];
        const budget = Math.max(200, WT_RECOMMENDED_LIMIT - existingCount);
        if (exceedsLimit) {
          bullets.push(
            `Generated ${totalNew} primitives (total sight complexity: ${existingCount + totalNew} / ${WT_RECOMMENDED_LIMIT}). War Thunder may chop or fail to render sights above ${WT_RECOMMENDED_LIMIT} primitives in-game.`
          );
          bullets.push(
            `Auto-Simplify to Fit: Adaptively simplifies curves so all shapes fit within ${WT_RECOMMENDED_LIMIT} primitives without dropping parts of the drawing.`
          );
          bullets.push(
            `Chop to ${WT_RECOMMENDED_LIMIT} Limit: Imports the first ${budget} primitives at full detail and chops off the remaining ${Math.max(0, totalNew - budget)} primitives.`
          );
        }
        if (skippedRasterCount > 0) {
          bullets.push(
            `${skippedRasterCount} embedded raster <image> element(s) inside this SVG cannot be imported directly as vector paths (use "Load Image" to trace raster bitmaps).`
          );
        }
        if (skippedUnsupportedCount > 0) {
          bullets.push(
            `${skippedUnsupportedCount} empty or non-geometric SVG element(s) had no drawable vector length and were skipped.`
          );
        }

        const alertText = exceedsLimit
          ? `Importing "${fileName}" at full detail exceeds War Thunder's ${WT_RECOMMENDED_LIMIT}-primitive ceiling.`
          : `Some elements in "${fileName}" cannot be imported 1:1 as SVG vectors.`;

        const choice = await askImportAdvisory({
          title: exceedsLimit ? 'Complex SVG Import Advisory' : 'Partial SVG Import Advisory',
          subtitle: `${fileName} (${totalNew} vector primitives${extractedTextItems.length ? `, ${extractedTextItems.length} text label(s)` : ''})`,
          alertText,
          bullets,
          canAutoFit: exceedsLimit,
          canChop: exceedsLimit
        });

        if (choice === 'cancel') {
          showToast(`Canceled importing ${fileName}`, 'warn');
          return;
        }
        if (choice === 'autofit' && exceedsLimit) {
          for (const mult of [2.2, 4.0, 7.5, 14.0, 25.0]) {
            const eps = simpWorldEps * mult;
            const resimpPolys = openPolylines.map((p) => {
              const { corners } = smoothPolylineTaubin(p.pts, 0, { closed: p.closed, cornerCos: 0.65 });
              return { pts: piecewiseRdpSimplify(p.pts, corners, eps, p.closed), closed: p.closed };
            });
            const rebuilt = buildStrokePrimitives(resimpPolys);
            candidateLines = rebuilt.linesOut;
            strokeRibbonQuads = rebuilt.quadsOut;
            if (existingCount + candidateLines.length + candidateQuads.length + strokeRibbonQuads.length <= WT_RECOMMENDED_LIMIT) {
              break;
            }
          }
        } else if (choice === 'chop' && exceedsLimit) {
          let rem = budget;
          if (candidateQuads.length > rem) {
            candidateQuads = candidateQuads.slice(0, rem);
            strokeRibbonQuads = [];
            candidateLines = [];
          } else {
            rem -= candidateQuads.length;
            if (strokeRibbonQuads.length > rem) {
              strokeRibbonQuads = strokeRibbonQuads.slice(0, rem);
              candidateLines = [];
            } else {
              rem -= strokeRibbonQuads.length;
              if (candidateLines.length > rem) {
                candidateLines = candidateLines.slice(0, rem);
              }
            }
          }
        }
      }

      updateTaskProgress('Adding vector primitives to reticle...', 92);
      await nextPaintFrame();

      const batchIds = new Set();
      function pushWorldLine(a, b) {
        if (Math.hypot(b.x - a.x, b.y - a.y) < 1e-6) return;
        const id = BlkParser.nextId('line');
        batchIds.add(id);
        state.doc.lines.push({
          id,
          layer: targetLayer,
          x1: fromCanvasUnit(a.x, th),
          y1: fromCanvasUnit(a.y, th),
          x2: fromCanvasUnit(b.x, th),
          y2: fromCanvasUnit(b.y, th),
          move: mv,
          thousandth: th,
          ...makeDefaultRadialFields((a.x + b.x) * 0.5, (a.y + b.y) * 0.5)
        });
      }

      function pushWorldQuad(q) {
        const id = BlkParser.nextId('quad');
        batchIds.add(id);
        state.doc.quads.push({
          id,
          layer: targetLayer,
          tl: { x: fromCanvasUnit(q.tl.x, th), y: fromCanvasUnit(q.tl.y, th) },
          tr: { x: fromCanvasUnit(q.tr.x, th), y: fromCanvasUnit(q.tr.y, th) },
          br: { x: fromCanvasUnit(q.br.x, th), y: fromCanvasUnit(q.br.y, th) },
          bl: { x: fromCanvasUnit(q.bl.x, th), y: fromCanvasUnit(q.bl.y, th) },
          move: mv,
          thousandth: th,
          ...makeDefaultRadialFields(
            (q.tl.x + q.tr.x + q.br.x + q.bl.x) * 0.25,
            (q.tl.y + q.tr.y + q.br.y + q.bl.y) * 0.25
          )
        });
      }

      for (const q of candidateQuads) pushWorldQuad(q);
      for (const q of strokeRibbonQuads) pushWorldQuad(q);
      for (const seg of candidateLines) pushWorldLine(seg.a, seg.b);
      for (const nt of fallbackNativeTexts) {
        const id = BlkParser.nextId('text');
        batchIds.add(id);
        state.doc.texts.push({
          id,
          layer: targetLayer,
          text: nt.text,
          x: fromCanvasUnit(nt.pos.x, th),
          y: fromCanvasUnit(nt.pos.y, th),
          align: 0,
          size: Number(nt.size.toFixed(2)),
          move: mv,
          thousandth: th,
          ...makeDefaultRadialFields(nt.pos.x, nt.pos.y)
        });
      }

      updateTaskProgress('Done', 100);
      state.lastTraceIds = batchIds;
      $('btnUndoTrace').disabled = batchIds.size === 0;
      pushHistory();
      requestRender();
      const textNote = extractedTextItems.length > 0 ? ` (including ${extractedTextItems.length} text label(s))` : '';
      showToast(`Imported SVG "${fileName}": ${batchIds.size} primitives${textNote} into ${targetLayer === 'base' ? 'Base' : 'Drawn'} layer`);
    } finally {
      hideTaskProgress();
    }
  }

  /**
   * Generate a clean procedural lineart test drawing showcasing acute X-crossings, curves,
   * T-junctions, variable weights, and dark filled eyes with white highlights.
   */
  function loadSampleLineart() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const g = c.getContext('2d');
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 512, 512);

    g.strokeStyle = '#111111';
    g.fillStyle = '#111111';
    g.lineCap = 'round';
    g.lineJoin = 'round';

    // Outer double emblem rings
    g.lineWidth = 4;
    g.beginPath();
    g.arc(256, 256, 178, 0, Math.PI * 2);
    g.stroke();

    // Inner diamond star
    g.lineWidth = 3.5;
    g.beginPath();
    g.moveTo(256, 56);
    g.quadraticCurveTo(286, 224, 456, 256);
    g.quadraticCurveTo(286, 286, 256, 456);
    g.quadraticCurveTo(224, 286, 56, 256);
    g.quadraticCurveTo(224, 224, 256, 56);
    g.stroke();

    // Acute ~35-deg X-crossing diagonal hair/blade curves & T-junction feathers (tests crossing fidelity!)
    g.lineWidth = 4.2;
    g.beginPath();
    g.moveTo(118, 128);
    g.quadraticCurveTo(245, 168, 392, 232);
    g.stroke();

    g.lineWidth = 3.8;
    g.beginPath();
    g.moveTo(148, 228);
    g.quadraticCurveTo(255, 165, 378, 118);
    g.stroke();

    // Flowing S-curve wing feathers meeting outer arcs at T-junctions
    for (let k = 0; k < 4; k++) {
      const yOff = 285 + k * 28;
      const span = 185 - k * 24;
      g.lineWidth = Math.max(2.2, 4.4 - k * 0.5);
      g.beginPath();
      g.moveTo(212, yOff);
      g.bezierCurveTo(256 - span * 0.45, yOff - 22, 256 - span * 0.78, yOff + 18, 256 - span, yOff - 4);
      g.moveTo(300, yOff);
      g.bezierCurveTo(256 + span * 0.45, yOff - 22, 256 + span * 0.78, yOff + 18, 256 + span, yOff - 4);
      g.stroke();
    }

    // Two solid dark stylized eyes with white interior glints (tests Smart Hybrid hole-preserving Solid Fill!)
    for (const ex of [205, 307]) {
      g.fillStyle = '#111111';
      g.beginPath();
      g.ellipse(ex, 222, 16, 20, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.ellipse(ex - 5, 214, 5, 6.5, -0.25, 0, Math.PI * 2);
      g.fill();
    }

    // Center aiming reticle cross & circle
    g.strokeStyle = '#111111';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(256, 256, 44, 0, Math.PI * 2);
    g.stroke();

    const img = new Image();
    img.onload = () => {
      state.refImage.img = img;
      state.refImage.name = 'Sample_Lineart.png';
      state.refImage.loadId = ++state.nextRefImageId;
      state.refImage.visible = true;
      state.traceCrop = { active: false, editing: false, x0: 0, y0: 0, x1: 1, y1: 1 };
      if ($('chkTraceCropMode')) $('chkTraceCropMode').checked = false;
      if ($('btnTraceCropReset')) $('btnTraceCropReset').disabled = true;
      $('chkRefVis').checked = true;
      $('btnRefClear').disabled = false;
      $('btnAutoTrace').disabled = false;
      $('chkTraceLivePreview').checked = true;
      if ($('refImagePanel')) $('refImagePanel').open = true;
      resetColorDotsRun();
      syncToneImageUI();
      scheduleLiveTracePreview();
      requestRender();
      showToast('Loaded Sample Art (Color Dot Mosaic building: adjust sliders or click Auto-Draw to Reticle)');
    };
    img.src = c.toDataURL('image/png');
  }

  // =========================================================================
  // Automatic sights/ Folder Discovery & Sync
  // =========================================================================
  function naturalSortNames(names) {
    return names.slice().sort((a, b) => {
      if (a === 'Default Sight') return 1;
      if (b === 'Default Sight') return -1;
      const numA = parseInt(a.replace(/\.blk$/i, ''), 10);
      const numB = parseInt(b.replace(/\.blk$/i, ''), 10);
      const isNumA = !Number.isNaN(numA) && /^\d+(\.blk)?$/i.test(a);
      const isNumB = !Number.isNaN(numB) && /^\d+(\.blk)?$/i.test(b);
      if (isNumA && isNumB) return numA - numB;
      if (isNumA) return -1;
      if (isNumB) return 1;
      return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
    });
  }

  function formatSightOptionLabel(name, rawText) {
    if (name === 'Default Sight') return 'Default Sight (Standard Template)';
    if (!rawText) return name;
    const lCount = (rawText.match(/line\s*\{/g) || []).length;
    const qCount = (rawText.match(/quad\s*\{/g) || []).length;
    if (lCount === 0 && qCount === 0) {
      const m = rawText.match(/crosshair\s*:\s*t\s*=\s*"([^"]*)"/i);
      const presetName = m && m[1] ? m[1] : 'Default_Sight';
      const isHud = /(rangefinder|gunReady|bulletType|turret|fov|reticle)\s*\{|shotDistScaleOffset|crosshairNvColor|crosshairThermalColor/i.test(rawText);
      return isHud ? `${name} (HUD Preset: ${presetName})` : `${name} (Preset: ${presetName.toUpperCase()})`;
    }
    return `${name} (${lCount}L${qCount ? `, ${qCount}Q` : ''})`;
  }

  function rebuildPresetsDropdown(preserveValue = true) {
    const sel = $('presetSelect');
    const prevVal = preserveValue ? sel.value : null;
    const names = naturalSortNames(Object.keys(state.sightsCatalog));

    sel.innerHTML = '';
    for (const name of names) {
      const opt = document.createElement('option');
      opt.value = name;
      opt.textContent = formatSightOptionLabel(name, state.sightsCatalog[name]);
      sel.appendChild(opt);
    }

    if (prevVal && state.sightsCatalog[prevVal]) {
      sel.value = prevVal;
    } else if (names.length > 0) {
      sel.value = names[0];
    }
    if (typeof refreshHudBackdropDoc === 'function') {
      refreshHudBackdropDoc();
    }
  }

  function mergePresetsFromWindow(notifyNew = false) {
    const incoming = window.WT_PRESETS || {};
    const prevNames = new Set(Object.keys(state.sightsCatalog));
    const added = [];

    // Remove stale keys that came from presets.js if deleted in sights/
    for (const k of Object.keys(state.sightsCatalog)) {
      if (!incoming[k] && !state.sightsDirHandle) {
        delete state.sightsCatalog[k];
      }
    }

    for (const [k, v] of Object.entries(incoming)) {
      if (typeof v === 'string') {
        if (!prevNames.has(k)) added.push(k);
        state.sightsCatalog[k] = v;
      }
    }

    rebuildPresetsDropdown(true);
    if (notifyNew && added.length > 0) {
      showToast(`Discovered sight(s) in sights/: ${added.join(', ')}`);
    }
  }

  /**
   * Reload presets.js dynamically via <script> tag (works over file:// without CORS errors).
   */
  function hotReloadPresetsJs(notifyOnChange = false) {
    return new Promise((resolve) => {
      const script = document.createElement('script');
      script.src = `presets.js?t=${Date.now()}`;
      script.onload = () => {
        script.remove();
        const newStamp = window.WT_PRESETS_STAMP || 0;
        if (newStamp !== state.lastPresetsStamp || notifyOnChange) {
          const hadInitial = state.lastPresetsStamp !== 0;
          state.lastPresetsStamp = newStamp;
          mergePresetsFromWindow(hadInitial || notifyOnChange);
        }
        resolve(true);
      };
      script.onerror = () => {
        script.remove();
        resolve(false);
      };
      document.head.appendChild(script);
    });
  }

  async function scanLinkedSightsDirHandle(notifyNew = false) {
    if (!state.sightsDirHandle) return false;
    try {
      const prevNames = new Set(Object.keys(state.sightsCatalog));
      const foundNames = new Set(['Default Sight']);
      const added = [];

      for await (const entry of state.sightsDirHandle.values()) {
        if (entry.kind === 'file' && /\.blk$/i.test(entry.name)) {
          const file = await entry.getFile();
          const txt = await file.text();
          foundNames.add(entry.name);
          if (!prevNames.has(entry.name)) added.push(entry.name);
          state.sightsCatalog[entry.name] = txt;
        }
      }

      for (const k of Object.keys(state.sightsCatalog)) {
        if (!foundNames.has(k)) delete state.sightsCatalog[k];
      }

      rebuildPresetsDropdown(true);
      if (notifyNew && added.length > 0) {
        showToast(`Auto-discovered in sights/: ${added.join(', ')}`);
      }
      return true;
    } catch {
      return false;
    }
  }

  async function linkSightsDirectory() {
    if (typeof window.showDirectoryPicker === 'function') {
      try {
        const dirHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
        state.sightsDirHandle = dirHandle;
        $('btnLinkSightsFolder').textContent = `📁 ${dirHandle.name}/ Linked`;
        await scanLinkedSightsDirHandle(false);
        showToast(`Linked '${dirHandle.name}/' folder. Added .blk sights will appear automatically`);
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    $('dirInputSights').click();
  }

  // =========================================================================
  // File Loading & Saving
  // =========================================================================
  async function loadBlkDocument(blkText, name, asOverlay = false) {
    const isLarge = typeof blkText === 'string' && blkText.length > 80000;
    if (isLarge) {
      showTaskProgress('Parsing .blk Sight...', name, null);
      await nextPaintFrame();
    }
    try {
      const parsed = BlkParser.parse(blkText, {
        defaultLayer: 'base',
        autoSynthesizeStatic: true
      });

      if (asOverlay) {
        if (parsed.docType === 'hud_preset' && parsed.lines.length + parsed.quads.length + parsed.circles.length + parsed.texts.length === 0) {
          BlkParser.synthesizeStaticSightGeometry(parsed, 'base');
        }
        const append = state.options.overlayMode === 'append';
        const baseLines = append ? state.doc.lines : state.doc.lines.filter((s) => s.layer !== 'base');
        const baseQuads = append ? state.doc.quads : state.doc.quads.filter((s) => s.layer !== 'base');
        const baseCircles = append ? state.doc.circles : state.doc.circles.filter((s) => s.layer !== 'base');
        const baseTexts = append ? state.doc.texts : state.doc.texts.filter((s) => s.layer !== 'base');

        state.doc.lines = baseLines.concat(parsed.lines);
        state.doc.quads = baseQuads.concat(parsed.quads);
        state.doc.circles = baseCircles.concat(parsed.circles);
        state.doc.texts = baseTexts.concat(parsed.texts);
        state.selection.clear();
        pushHistory();
        updateSelectionUI();
        requestRender();
        const staticMsg = parsed.hasSynthesizedStatic ? ' (synthesized static sight elements)' : '';
        showToast(`Overlaid ${name} into Base Layer (${parsed.lines.length}L, ${parsed.quads.length}Q)${staticMsg}`);
      } else {
        state.doc = parsed;
        invalidateDocCaches();
        state.fileName = name;
        state.selection.clear();
        state.lastTraceIds.clear();
        state.lastBallisticGenIds.clear();
        if ($('btnBalUndo')) $('btnBalUndo').disabled = true;
        state.drawnImageIds.clear();
        state.lastTraceSourceIds.clear();
        state.hudBackdrop.customName = '';
        state.hudBackdrop.customText = '';
        state.hudBackdrop.doc = null;
        state.hudBackdrop.key = '';
        state.hudSim.active = false;
        if ($('btnRangeSimHud')) $('btnRangeSimHud').classList.remove('active');

        if (parsed.docType === 'hud_preset') {
          state.options.showHudOverlay = true;
          state.hudEditor.editOnCanvas = true;
          const firstIncluded = BlkParser.HUD_WIDGET_ORDER.find((k) => parsed.hudWidgets?.[k]?.included);
          if (firstIncluded) state.hudEditor.selectedWidget = firstIncluded;
          if ($('hudPresetPanel')) $('hudPresetPanel').open = true;
        } else {
          state.hudEditor.editOnCanvas = false;
        }

        syncHeaderUIFromDoc();
        syncRadialPanelUIFromDoc();
        if (typeof refreshHudBackdropDoc === 'function') refreshHudBackdropDoc();
        autoConfigurePreviewForDoc();
        resetHistory();
        updateSelectionUI();
        fitView();
        $('activeFileName').textContent = name;

        if (parsed.docType === 'hud_preset') {
          const cnt = BlkParser.HUD_WIDGET_ORDER.filter((k) => parsed.hudWidgets?.[k]?.included).length;
          showToast(`Loaded ${name} [HUD Preset • ${cnt} widget(s) • Reticle: ${parsed.header.crosshairPreset || 'Default_Sight'}]`);
        } else {
          const hasRad = docHasRadialFeatures();
          const staticMsg = parsed.hasSynthesizedStatic ? ' [Static Crosshair & HUD Synthesized]' : '';
          const radMsg = hasRad ? ' • Circular Rangefinder detected (try ◎ Range Preview!)' : '';
          showToast(`Loaded ${name} (${parsed.lines.length}L, ${parsed.quads.length}Q, ${parsed.circles.length}C, ${parsed.texts.length}T)${staticMsg}${radMsg}`);
        }
      }
    } catch (err) {
      console.error(err);
      showToast(`Failed to parse ${name}: ${err.message}`, 'error');
    } finally {
      if (isLarge) hideTaskProgress();
    }
  }

  function loadReferenceImageFile(file) {
    showTaskProgress('Loading Reference Image...', file.name, null);
    const reader = new FileReader();
    reader.onerror = () => {
      hideTaskProgress();
      showToast(`Failed to read ${file.name}`, 'error');
    };
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => {
        hideTaskProgress();
        showToast(`Failed to decode image: ${file.name}`, 'error');
      };
      img.onload = () => {
        hideTaskProgress();
        state.refImage.img = img;
        state.refImage.name = file.name;
        state.refImage.loadId = ++state.nextRefImageId;
        state.refImage.visible = true;
        state.traceCrop = { active: false, editing: false, x0: 0, y0: 0, x1: 1, y1: 1 };
        if ($('chkTraceCropMode')) $('chkTraceCropMode').checked = false;
        if ($('btnTraceCropReset')) $('btnTraceCropReset').disabled = true;
        $('chkRefVis').checked = true;
        $('btnRefClear').disabled = false;
        $('btnAutoTrace').disabled = false;
        if ($('chkTraceLivePreview')) $('chkTraceLivePreview').checked = true;
        if ($('refImagePanel')) $('refImagePanel').open = true;
        resetColorDotsRun();
        syncToneImageUI();
        scheduleLiveTracePreview();
        requestRender();
        showToast(`Loaded reference image: ${file.name}`);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  function syncToneImageUI() {
    const hasPrimary = !!state.refImage.img;
    const hasTone = !!state.toneImage.img;
    if ($('toneRefControls')) $('toneRefControls').hidden = !hasTone;
    if ($('btnToneSwap')) $('btnToneSwap').disabled = !(hasPrimary || hasTone);
    if ($('btnToneClear')) $('btnToneClear').disabled = !hasTone;
    if ($('btnAutoTrace')) $('btnAutoTrace').disabled = !getActiveRefImage();
    if ($('btnRefClear')) $('btnRefClear').disabled = !hasPrimary;
    if ($('toneImgStatus')) {
      if (hasPrimary && hasTone) {
        $('toneImgStatus').textContent = 'Dual Paired';
        $('toneImgStatus').classList.add('active');
      } else if (hasTone) {
        $('toneImgStatus').textContent = 'Tone Only';
        $('toneImgStatus').classList.add('active');
      } else {
        $('toneImgStatus').textContent = 'Single-Image';
        $('toneImgStatus').classList.remove('active');
      }
    }
    if ($('chkToneVis')) $('chkToneVis').checked = !!state.toneImage.visible;
    if ($('rngToneOpacity')) $('rngToneOpacity').value = String(state.toneImage.opacity);
    if ($('lblToneOpacity')) $('lblToneOpacity').textContent = `${Math.round(state.toneImage.opacity * 100)}%`;
    if ($('numToneOffX')) $('numToneOffX').value = String(state.toneImage.offsetX);
    if ($('numToneOffY')) $('numToneOffY').value = String(state.toneImage.offsetY);
    if ($('rngToneScale')) $('rngToneScale').value = String(state.toneImage.scaleMult);
    if ($('lblToneScale')) $('lblToneScale').textContent = `${(state.toneImage.scaleMult || 1).toFixed(2)}x`;
  }

  function loadToneImageFile(file) {
    showTaskProgress('Loading Tone Image...', file.name, null);
    const reader = new FileReader();
    reader.onerror = () => {
      hideTaskProgress();
      showToast(`Failed to read ${file.name}`, 'error');
    };
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => {
        hideTaskProgress();
        showToast(`Failed to decode image: ${file.name}`, 'error');
      };
      img.onload = () => {
        hideTaskProgress();
        state.toneImage.img = img;
        state.toneImage.name = file.name;
        state.toneImage.loadId = ++state.nextRefImageId;
        state.toneImage.visible = !state.refImage.img;
        if ($('selTraceMode') && $('selTraceMode').value !== 'manga') {
          $('selTraceMode').value = 'manga';
          $('selTraceMode').dispatchEvent(new Event('change'));
        }
        syncToneImageUI();
        scheduleLiveTracePreview();
        requestRender();
        showToast(state.refImage.img
          ? `Paired tone image: ${file.name} (Dual-Image Manga Mode active)`
          : `Loaded tone image: ${file.name}`);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  function swapPrimaryAndToneImages() {
    if (!state.refImage.img && !state.toneImage.img) return;
    const prevImg = state.refImage.img;
    const prevName = state.refImage.name;
    state.refImage.img = state.toneImage.img;
    state.refImage.name = state.toneImage.name;
    state.toneImage.img = prevImg;
    state.toneImage.name = prevName;
    state.refImage.loadId = state.refImage.img ? ++state.nextRefImageId : 0;
    state.toneImage.loadId = state.toneImage.img ? ++state.nextRefImageId : 0;
    if (state.refImage.img) state.refImage.visible = true;
    syncToneImageUI();
    scheduleLiveTracePreview();
    requestRender();
    showToast('Swapped Primary and Paired Tone images');
  }

  function getExportFileNames(rawFileName) {
    const cleanStem = (rawFileName || 'custom_sight')
      .replace(/\.blk$/i, '')
      .replace(/_(reticle|preset)$/i, '')
      .replace(/\s+/g, '_')
      .trim() || 'custom_sight';
    return {
      base: cleanStem,
      reticleStem: `${cleanStem}_reticle`,
      reticleFile: `${cleanStem}_reticle.blk`,
      presetFile: `${cleanStem}_preset.blk`
    };
  }

  function docHasReticleThings(doc = state.doc) {
    if (!doc) return false;
    const primCount = (doc.lines?.length || 0) + (doc.quads?.length || 0) + (doc.circles?.length || 0) + (doc.texts?.length || 0);
    const hasSynth = !!doc.hasSynthesizedStatic;
    const hasBal = Array.isArray(doc.ballistics) && doc.ballistics.length > 0;
    const hasRad = (Array.isArray(doc.radialLines) && doc.radialLines.length > 0) || !!doc.header?.radial;
    return primCount > 0 || hasSynth || hasBal || hasRad;
  }

  function docHasActiveHudSettings(doc = state.doc) {
    if (!doc) return false;
    const widgets = doc.hudWidgets || {};
    const anyWidget = BlkParser.HUD_WIDGET_ORDER.some((k) => !!widgets[k]?.included);
    const hasRetOverride = !!doc.header?.reticle?.included;
    const isExplicitHudDoc = doc.docType === 'hud_preset';
    return anyWidget || hasRetOverride || isExplicitHudDoc;
  }

  function updatePrimarySaveButtonState() {
    const btn = $('btnSaveBlk');
    if (!btn) return;
    const hasReticle = docHasReticleThings(state.doc);
    const hasHud = docHasActiveHudSettings(state.doc);
    const names = getExportFileNames(state.fileName);

    if (hasReticle && hasHud) {
      btn.title = `Save Both .blk (Ctrl+S): Auto-saves ${names.reticleFile} (all_tanks) & ${names.presetFile} (tank_sight_presets)`;
    } else if (hasReticle) {
      btn.title = `Save Reticle .blk (Ctrl+S): Saves ${names.reticleFile} (UserSights/all_tanks)`;
    } else if (hasHud) {
      btn.title = `Save HUD Preset .blk (Ctrl+S): Saves ${names.presetFile} (UserSights/tank_sight_presets)`;
    } else {
      btn.title = 'Save .blk (Ctrl+S)';
    }
  }

  function getUndrawnLoadedImages() {
    const undrawn = [];
    if (state.refImage.img && !state.drawnImageIds.has(state.refImage.loadId)) {
      undrawn.push({
        slot: 'primary',
        role: 'Primary Reference Image',
        name: state.refImage.name || 'Reference Image'
      });
    }
    if (state.toneImage.img && !state.drawnImageIds.has(state.toneImage.loadId)) {
      undrawn.push({
        slot: 'tone',
        role: 'Paired Tone Image',
        name: state.toneImage.name || 'Tone Image'
      });
    }
    return undrawn;
  }

  function askUndrawnImagesWarning(undrawnImages, actionVerb = 'Save') {
    const modal = $('undrawnImageModal');
    if (!modal || !modal.hidden) return Promise.resolve('cancel');

    const progressOverlay = $('taskProgressOverlay');
    const wasProgressVisible = progressOverlay && !progressOverlay.hidden;
    if (wasProgressVisible) progressOverlay.hidden = true;

    const plural = undrawnImages.length > 1;
    $('undrawnImageModalTitle').textContent = plural
      ? 'Loaded Images Not Drawn Yet'
      : 'Reference Image Not Drawn Yet';
    $('undrawnImageModalSubtitle').textContent = 'Preview overlay is not exported in .blk files';
    $('undrawnImageModalDesc').textContent =
      `You have ${plural ? `${undrawnImages.length} loaded images` : 'a loaded image'} that ${plural ? 'have' : 'has'} not been auto-drawn onto the reticle yet. If you ${actionVerb.toLowerCase()} now, the image preview will not appear in the exported .blk file.`;

    const traceMode = $('selTraceMode')?.value || 'centerline';
    const toneOnlyInNonManga =
      undrawnImages.length === 1 &&
      undrawnImages[0].slot === 'tone' &&
      !!state.refImage.img &&
      traceMode !== 'manga';

    const listEl = $('undrawnImageList');
    listEl.innerHTML = '';
    for (const item of undrawnImages) {
      const li = document.createElement('li');
      const suffix = toneOnlyInNonManga
        ? ' (switch Auto-Draw Mode to Manga Tone & Hatching to draw)'
        : '';
      li.textContent = `${item.role}: ${item.name}${suffix}`;
      listEl.appendChild(li);
    }

    const btnCancel = $('btnUndrawnCancel');
    const btnClose = $('btnCloseUndrawnModal');
    const btnContinue = $('btnUndrawnContinue');
    const btnAutoDraw = $('btnUndrawnAutoDraw');

    btnContinue.textContent = `${actionVerb} Anyway`;
    btnAutoDraw.textContent = `Auto-Draw & ${actionVerb}`;
    btnAutoDraw.hidden = toneOnlyInNonManga;

    const prevFocus = document.activeElement;
    modal.hidden = false;
    (btnAutoDraw.hidden ? btnContinue : btnAutoDraw).focus();

    return new Promise((resolve) => {
      function cleanup(choice) {
        btnCancel.removeEventListener('click', onCancel);
        btnClose.removeEventListener('click', onCancel);
        btnContinue.removeEventListener('click', onContinue);
        btnAutoDraw.removeEventListener('click', onAutoDraw);
        modal.removeEventListener('click', onBackdrop);
        modal.removeEventListener('keydown', onKeyDown);
        modal.hidden = true;
        if (wasProgressVisible && choice !== 'cancel') {
          progressOverlay.hidden = false;
        }
        if (prevFocus && typeof prevFocus.focus === 'function' && prevFocus.isConnected) {
          prevFocus.focus();
        }
        resolve(choice);
      }
      function onCancel() { cleanup('cancel'); }
      function onContinue() { cleanup('continue'); }
      function onAutoDraw() { cleanup('autodraw'); }
      function onBackdrop(e) {
        if (e.target === modal) cleanup('cancel');
      }
      function onKeyDown(e) {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          cleanup('cancel');
        }
      }

      btnCancel.addEventListener('click', onCancel);
      btnClose.addEventListener('click', onCancel);
      btnContinue.addEventListener('click', onContinue);
      btnAutoDraw.addEventListener('click', onAutoDraw);
      modal.addEventListener('click', onBackdrop);
      modal.addEventListener('keydown', onKeyDown);
    });
  }

  async function confirmUndrawnImagesBeforeAction(actionVerb = 'Save') {
    const undrawn = getUndrawnLoadedImages();
    if (undrawn.length === 0) return { proceed: true, autoDrew: false };
    const choice = await askUndrawnImagesWarning(undrawn, actionVerb);
    if (choice === 'cancel') return { proceed: false, autoDrew: false };
    if (choice === 'continue') return { proceed: true, autoDrew: false };
    if (choice === 'autodraw') {
      const committed = await commitAutoTraceToDocument();
      if (!committed) return { proceed: false, autoDrew: false };
      return { proceed: true, autoDrew: true };
    }
    return { proceed: false, autoDrew: false };
  }

  function refreshRawCodeModal() {
    const targetFmt = $('selRawModalTarget')?.value || 'sight';
    const names = getExportFileNames(state.fileName);
    const totalPrimitives = state.doc.lines.length + state.doc.quads.length + state.doc.circles.length + state.doc.texts.length;
    const linkedCrosshair = totalPrimitives > 0 ? names.reticleStem : (state.doc.header.crosshairPreset || names.reticleStem);
    const text = BlkParser.serialize(state.doc, {
      forceFormat: targetFmt === 'hud_preset' ? 'hud_preset' : 'sight',
      linkedReticleName: targetFmt === 'hud_preset' ? linkedCrosshair : undefined,
      excludeBaseLayer: !state.options.exportBase
    });
    $('rawBlkTextarea').value = text;
    const lineCount = text.split('\n').length;
    const fileLabel = targetFmt === 'hud_preset'
      ? `${names.presetFile} (tank_sight_presets)`
      : `${names.reticleFile} (all_tanks / <tank-ID>)`;
    $('codeStats').textContent = `${fileLabel}: ${lineCount} lines, ${(text.length / 1024).toFixed(1)} KB`;

    const warnEl = $('rawCodeUndrawnWarn');
    const warnText = $('rawCodeUndrawnWarnText');
    if (warnEl && warnText) {
      const undrawn = getUndrawnLoadedImages();
      const showWarn = targetFmt !== 'hud_preset' && undrawn.length > 0;
      warnEl.hidden = !showWarn;
      if (showWarn) {
        const namesList = undrawn.map((u) => u.name).join(', ');
        warnText.textContent = `Not yet drawn to reticle: ${namesList}. The canvas preview is not included in this .blk file until you press Auto-Draw to Reticle.`;
      }
    }
  }

  function isPostSaveModalHidden() {
    try {
      return window.localStorage.getItem(POST_SAVE_MODAL_HIDE_KEY) === '1';
    } catch (_err) {
      return false;
    }
  }

  function setPostSaveModalHidden(hide) {
    try {
      if (hide) {
        window.localStorage.setItem(POST_SAVE_MODAL_HIDE_KEY, '1');
      } else {
        window.localStorage.removeItem(POST_SAVE_MODAL_HIDE_KEY);
      }
    } catch (_err) {
      // Ignore storage security/quota errors cleanly
    }
  }

  function closePostSaveModal() {
    const modal = $('postSaveModal');
    if (modal) modal.hidden = true;
  }

  function maybeShowPostSaveModal(savedLabel = '') {
    const modal = $('postSaveModal');
    if (!modal || isPostSaveModalHidden()) return;
    if ($('postSaveModalSubtitle')) {
      $('postSaveModalSubtitle').textContent = savedLabel || 'Ready to install in UserSights';
    }
    if ($('chkHidePostSaveModal')) {
      $('chkHidePostSaveModal').checked = false;
    }
    modal.hidden = false;
  }

  async function saveBlkFile(forceMode = null) {
    const explicitMode = typeof forceMode === 'string' ? forceMode : null;
    if (explicitMode !== 'hud_preset') {
      const check = await confirmUndrawnImagesBeforeAction('Save');
      if (!check.proceed) return;
      if (check.autoDrew && $('codeModal') && !$('codeModal').hidden) {
        refreshRawCodeModal();
      }
    }
    const d = state.doc;
    const hasReticle = docHasReticleThings(d);
    const hasHud = docHasActiveHudSettings(d);

    let mode;
    if (explicitMode) {
      mode = explicitMode;
    } else if (hasReticle && hasHud) {
      mode = 'both';
    } else if (hasReticle && !hasHud) {
      mode = 'sight';
    } else if (!hasReticle && hasHud) {
      mode = 'hud_preset';
    } else {
      mode = 'sight';
    }

    state.doc.docType = mode;
    if ($('selDocType')) $('selDocType').value = mode;

    const names = getExportFileNames(state.fileName);

    if (mode === 'both') {
      const reticleContent = BlkParser.serialize(d, {
        forceFormat: 'sight',
        excludeBaseLayer: !state.options.exportBase
      });
      const linkedCrosshair = hasReticle ? names.reticleStem : (d.header.crosshairPreset || names.reticleStem);
      d.header.crosshairPreset = linkedCrosshair;
      if ($('inpCrosshairPreset')) $('inpCrosshairPreset').value = linkedCrosshair;

      const presetContent = BlkParser.serialize(d, {
        forceFormat: 'hud_preset',
        linkedReticleName: linkedCrosshair
      });

      state.sightsCatalog[names.reticleFile] = reticleContent;
      rebuildPresetsDropdown(true);

      downloadTextFile(names.reticleFile, reticleContent);
      downloadTextFile(names.presetFile, presetContent);

      showToast(
        `Saved both: ${names.reticleFile} (→ all_tanks) & ${names.presetFile} (→ tank_sight_presets)`
      );
      updatePrimarySaveButtonState();
      maybeShowPostSaveModal(`Saved ${names.reticleFile} & ${names.presetFile}`);
      return;
    }

    const isPresetOnly = mode === 'hud_preset';
    const outName = isPresetOnly ? names.presetFile : names.reticleFile;
    const content = BlkParser.serialize(d, {
      forceFormat: isPresetOnly ? 'hud_preset' : 'sight',
      excludeBaseLayer: !state.options.exportBase
    });

    if (typeof window.showSaveFilePicker === 'function') {
      try {
        const handle = await window.showSaveFilePicker({
          suggestedName: outName,
          types: [{ description: 'War Thunder Sight (.blk)', accept: { 'text/plain': ['.blk'] } }]
        });
        const writable = await handle.createWritable();
        await writable.write(content);
        await writable.close();
        state.fileHandle = handle;
        state.fileName = handle.name;
        $('activeFileName').textContent = handle.name;
        if (!isPresetOnly) {
          state.sightsCatalog[handle.name] = content;
          rebuildPresetsDropdown(true);
        }
        const folderHint = isPresetOnly ? 'UserSights/tank_sight_presets/' : 'UserSights/all_tanks/ or <tank-ID>/';
        showToast(`Saved ${handle.name} (Place in ${folderHint})`);
        updatePrimarySaveButtonState();
        maybeShowPostSaveModal(`Saved ${handle.name}`);
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }

    downloadTextFile(outName, content);
    const folderHint = isPresetOnly ? 'UserSights/tank_sight_presets/' : 'UserSights/all_tanks/ or <tank-ID>/';
    showToast(`Downloaded ${outName} (Place in ${folderHint})`);
    updatePrimarySaveButtonState();
    maybeShowPostSaveModal(`Saved ${outName}`);
  }

  function downloadBlobFile(filename, blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2500);
  }

  function downloadTextFile(filename, content) {
    downloadBlobFile(filename, new Blob([content], { type: 'text/plain;charset=utf-8' }));
  }

  let _crc32Table = null;
  function computeCrc32(bytes) {
    if (!_crc32Table) {
      _crc32Table = new Uint32Array(256);
      for (let i = 0; i < 256; i++) {
        let c = i;
        for (let k = 0; k < 8; k++) {
          c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        }
        _crc32Table[i] = c >>> 0;
      }
    }
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      crc = _crc32Table[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function buildZipBlob(entries) {
    const encoder = new TextEncoder();
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (let i = 0; i < entries.length; i++) {
      const nameBytes = encoder.encode(entries[i].path);
      const dataBytes = entries[i].data instanceof Uint8Array
        ? entries[i].data
        : encoder.encode(String(entries[i].data ?? ''));
      const crc = computeCrc32(dataBytes);
      const size = dataBytes.length;

      const lh = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(lh.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true);
      lv.setUint16(8, 0, true);
      lv.setUint16(10, 0, true);
      lv.setUint16(12, 0x5421, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, size, true);
      lv.setUint32(22, size, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      lh.set(nameBytes, 30);

      localParts.push(lh, dataBytes);

      const ch = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true);
      cv.setUint16(14, 0x5421, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, size, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      ch.set(nameBytes, 46);

      centralParts.push(ch);
      offset += lh.length + size;
    }

    const centralOffset = offset;
    let centralSize = 0;
    for (let i = 0; i < centralParts.length; i++) centralSize += centralParts[i].length;

    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, centralOffset, true);
    ev.setUint16(20, 0, true);

    return new Blob([...localParts, ...centralParts, eocd], { type: 'application/zip' });
  }

  async function saveZipBundle() {
    const check = await confirmUndrawnImagesBeforeAction('Export');
    if (!check.proceed) return;

    const d = state.doc;
    const hasReticle = docHasReticleThings(d);
    const hasHud = docHasActiveHudSettings(d);
    const names = getExportFileNames(state.fileName);
    const entries = [];

    if (hasReticle || d.docType !== 'hud_preset') {
      const reticleContent = BlkParser.serialize(d, {
        forceFormat: 'sight',
        excludeBaseLayer: !state.options.exportBase
      });
      entries.push({
        path: `UserSights/all_tanks/${names.reticleFile}`,
        data: reticleContent
      });
    }

    if (hasHud || d.docType === 'hud_preset' || d.docType === 'both') {
      const linkedCrosshair = hasReticle ? names.reticleStem : (d.header.crosshairPreset || names.reticleStem);
      d.header.crosshairPreset = linkedCrosshair;
      if ($('inpCrosshairPreset')) $('inpCrosshairPreset').value = linkedCrosshair;
      const presetContent = BlkParser.serialize(d, {
        forceFormat: 'hud_preset',
        linkedReticleName: linkedCrosshair
      });
      entries.push({
        path: `UserSights/tank_sight_presets/${names.presetFile}`,
        data: presetContent
      });
    }

    const zipName = `${names.reticleStem}_UserSights.zip`;
    const blob = buildZipBlob(entries);
    downloadBlobFile(zipName, blob);
    showToast(`Exported ${zipName} (${entries.map((it) => it.path).join(' + ')})`);
    maybeShowPostSaveModal(`Exported ${zipName}`);
  }

  function encodeCompactAutosaveDoc(doc) {
    const cloneVal = (v) => (v && typeof v === 'object') ? JSON.parse(JSON.stringify(v)) : v;
    const compactTexts = (doc.texts || []).map((t) => {
      const out = { ...t };
      if (t.color && Number.isFinite(t.color.r)) {
        const a = Number.isFinite(t.color.a) ? (t.color.a | 0) : 255;
        out.color = a === 255
          ? rgbToHex(t.color.r, t.color.g, t.color.b)
          : [t.color.r | 0, t.color.g | 0, t.color.b | 0, a];
      } else {
        delete out.color;
      }
      return out;
    });
    return {
      docType: doc.docType || 'sight',
      hasSynthesizedStatic: !!doc.hasSynthesizedStatic,
      modifiedHeaderKeys: Array.from(doc.modifiedHeaderKeys || []),
      header: cloneVal(doc.header || {}),
      distances: cloneVal(doc.distances || []),
      ballistics: cloneVal(doc.ballistics || []),
      hudWidgets: cloneVal(doc.hudWidgets || {}),
      rawExtras: cloneVal(doc.rawExtras || {}),
      lines: cloneVal(doc.lines || []),
      quads: cloneVal(doc.quads || []),
      circles: cloneVal(doc.circles || []),
      texts: compactTexts
    };
  }

  function decodeCompactAutosaveDoc(raw) {
    const doc = BlkParser.createEmptyDoc();
    if (!raw || typeof raw !== 'object') return doc;
    doc.docType = raw.docType || 'sight';
    doc.hasSynthesizedStatic = !!raw.hasSynthesizedStatic;
    if (Array.isArray(raw.modifiedHeaderKeys)) {
      doc.modifiedHeaderKeys = new Set(raw.modifiedHeaderKeys);
    }
    if (raw.header && typeof raw.header === 'object') {
      doc.header = { ...doc.header, ...raw.header };
    }
    if (Array.isArray(raw.distances)) doc.distances = raw.distances;
    if (Array.isArray(raw.ballistics)) {
      doc.ballistics = raw.ballistics.map((b) => ({ ...b, id: BlkParser.nextId('bullet') }));
    }
    if (raw.hudWidgets && typeof raw.hudWidgets === 'object') {
      doc.hudWidgets = raw.hudWidgets;
    }
    if (raw.rawExtras && typeof raw.rawExtras === 'object') {
      doc.rawExtras = raw.rawExtras;
    }
    doc.lines = (raw.lines || []).map((l) => ({ ...l, id: BlkParser.nextId('line') }));
    doc.quads = (raw.quads || []).map((q) => ({
      ...q,
      id: BlkParser.nextId('quad'),
      tl: { ...q.tl },
      tr: { ...q.tr },
      br: { ...q.br },
      bl: { ...q.bl }
    }));
    doc.circles = (raw.circles || []).map((c) => ({ ...c, id: BlkParser.nextId('circle') }));
    doc.texts = (raw.texts || []).map((t) => {
      let col = null;
      if (typeof t.color === 'string' && t.color.startsWith('#')) {
        const rgb = hexToRgb(t.color);
        col = { r: rgb.r, g: rgb.g, b: rgb.b, a: 255 };
      } else if (Array.isArray(t.color) && t.color.length >= 3) {
        col = {
          r: t.color[0] | 0,
          g: t.color[1] | 0,
          b: t.color[2] | 0,
          a: t.color.length >= 4 ? (t.color[3] | 0) : 255
        };
      } else if (t.color && typeof t.color === 'object') {
        col = { ...t.color };
      }
      return { ...t, id: BlkParser.nextId('text'), color: col };
    });
    return doc;
  }

  function saveAutosaveNow() {
    if (state.autosaveTimer) {
      clearTimeout(state.autosaveTimer);
      state.autosaveTimer = null;
    }
    try {
      const payload = {
        v: 1,
        ts: Date.now(),
        fileName: state.fileName || 'custom_sight.blk',
        doc: encodeCompactAutosaveDoc(state.doc)
      };
      window.localStorage.setItem(AUTOSAVE_STORAGE_KEY, JSON.stringify(payload));
    } catch (_err) {
      // Ignore storage quota / security errors cleanly
    }
  }

  function scheduleAutosave() {
    if (state.autosaveTimer) clearTimeout(state.autosaveTimer);
    state.autosaveTimer = setTimeout(saveAutosaveNow, 1200);
  }

  function formatAutosaveAge(ts) {
    const mins = Math.max(0, Math.round((Date.now() - (ts || 0)) / 60000));
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.round(mins / 60);
    if (hrs < 48) return `${hrs}h ago`;
    return `${Math.round(hrs / 24)}d ago`;
  }

  function checkPendingAutosave() {
    const banner = $('autosaveBanner');
    if (!banner) return;
    try {
      const rawStr = window.localStorage.getItem(AUTOSAVE_STORAGE_KEY);
      if (!rawStr) {
        banner.hidden = true;
        return;
      }
      const parsed = JSON.parse(rawStr);
      const d = parsed?.doc;
      const total = d ? ((d.lines?.length || 0) + (d.quads?.length || 0) + (d.circles?.length || 0) + (d.texts?.length || 0)) : 0;
      if (!parsed || !d || total === 0) {
        banner.hidden = true;
        return;
      }
      const name = parsed.fileName || 'custom_sight.blk';
      if ($('autosaveBannerText')) {
        $('autosaveBannerText').textContent = `Unsaved session: ${name} (${total.toLocaleString()} items, ${formatAutosaveAge(parsed.ts)})`;
      }
      banner.hidden = false;
    } catch (_err) {
      banner.hidden = true;
    }
  }

  function restoreAutosaveSession() {
    try {
      const rawStr = window.localStorage.getItem(AUTOSAVE_STORAGE_KEY);
      if (!rawStr) return;
      const parsed = JSON.parse(rawStr);
      if (!parsed?.doc) return;
      state.doc = decodeCompactAutosaveDoc(parsed.doc);
      state.fileHandle = null;
      state.fileName = parsed.fileName || 'recovered_sight.blk';
      invalidateDocCaches();
      state.selection.clear();
      state.lastTraceIds.clear();
      state.lastBallisticGenIds.clear();
      if ($('btnBalUndo')) $('btnBalUndo').disabled = true;
      state.drawnImageIds.clear();
      state.lastTraceSourceIds.clear();
      $('activeFileName').textContent = state.fileName;
      syncHeaderUIFromDoc();
      syncRadialPanelUIFromDoc();
      if (typeof syncHudPresetUIFromDoc === 'function') syncHudPresetUIFromDoc();
      if (typeof refreshHudBackdropDoc === 'function') refreshHudBackdropDoc();
      autoConfigurePreviewForDoc();
      resetHistory();
      updateSelectionUI();
      fitView();
      if ($('autosaveBanner')) $('autosaveBanner').hidden = true;
      showToast(`Restored session: ${state.fileName}`);
    } catch (err) {
      showToast(`Failed to restore session: ${err.message}`, 'error');
    }
  }

  function dismissAutosaveBanner() {
    try {
      window.localStorage.removeItem(AUTOSAVE_STORAGE_KEY);
    } catch (_err) {
      // Ignore
    }
    if ($('autosaveBanner')) $('autosaveBanner').hidden = true;
  }

  function exportPngScreenshot(e) {
    const is4k = !!(e && e.shiftKey);
    const base = state.fileName.replace(/\.blk$/i, '');

    if (!is4k) {
      panInteractive = false;
      zoomInteractive = false;
      sceneCacheDirty = true;
      vectorCache.dirty = true;
      activeDragCache.dirty = true;
      render();
      try {
        const url = canvas.toDataURL('image/png');
        const a = document.createElement('a');
        a.href = url;
        a.download = `${base}_preview.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        showToast(`Exported ${base}_preview.png (Tip: Shift+Click PNG for 4K 16:9 export)`);
      } catch (err) {
        showToast(`PNG export failed: ${err.message}`, 'error');
      }
      return;
    }

    const expW = 3840;
    const expH = 2160;
    const tmpCanvas = document.createElement('canvas');
    tmpCanvas.width = expW;
    tmpCanvas.height = expH;
    const tmpCtx = tmpCanvas.getContext('2d', { alpha: false });

    const prevCanvasW = canvasW;
    const prevCanvasH = canvasH;
    const prevDpr = dpr;
    const prevCtx = ctx;
    const prevCam = { ...state.cam };
    const prevSelection = state.selection;

    try {
      canvasW = expW;
      canvasH = expH;
      dpr = 1;
      ctx = tmpCtx;
      state.cam = { x: 0, y: 0, scale: expH, viewRot: 0 };
      state.selection = new Set();

      tmpCtx.save();
      tmpCtx.setTransform(1, 0, 0, 1, 0, 0);
      const theme = getThemeColors();
      renderBackdropLayers(theme);
      drawVectorElementsToContext(tmpCtx, {
        theme,
        halfCW: expW * 0.5,
        halfCH: expH * 0.5,
        camX: 0,
        camY: 0,
        camS: expH,
        fastMode: false,
        includeTracePreview: true
      });
      renderHudWidgetsOverlay(theme);
      tmpCtx.restore();

      const url = tmpCanvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `${base}_4k.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      showToast(`Exported 4K 16:9 ${base}_4k.png (3840×2160)`);
    } catch (err) {
      showToast(`4K PNG export failed: ${err.message}`, 'error');
    } finally {
      canvasW = prevCanvasW;
      canvasH = prevCanvasH;
      dpr = prevDpr;
      ctx = prevCtx;
      state.cam = prevCam;
      state.selection = prevSelection;
      vectorCache.dirty = true;
      sceneCacheDirty = true;
      requestRender();
    }
  }

  // =========================================================================
  // UI Synchronization
  // =========================================================================
  function setTool(toolName) {
    if (state.polyPoints.length > 0) finishPoly(false);
    state.pendingLineStart = null;
    state.tool = toolName;
    document.querySelectorAll('.tool-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tool === toolName);
    });
    updateCursorForTool();
    updateToolHint();
    updateToolOptionsVisibility();
    requestOverlayRender();
  }

  function updateCursorForTool() {
    if (state.spacePanning || state.tool === 'pan') canvas.style.cursor = 'grab';
    else if (state.tool === 'select') canvas.style.cursor = 'default';
    else if (state.tool === 'eraser') canvas.style.cursor = 'none';
    else if (state.tool === 'text') canvas.style.cursor = 'text';
    else canvas.style.cursor = 'crosshair';
  }

  function updateToolHint() {
    const hints = {
      select: 'Click or drag/lasso to select, Shift+Click multi-select, drag handles to scale or rotate, arrow keys nudge, Ctrl+C/V copy/paste',
      line: 'Click-drag or click two points to draw a line. Hold Shift to snap 15° angles',
      polyline: 'Click vertices. Backspace or Right-Click undoes last point, double-click or Enter to finish',
      spline: 'Click control points, click orange start dot to close loop. Backspace or Right-Click undoes, double-click or Enter to finish',
      freehand: 'Click & drag to draw freely. Adjust Stabilizer, Taper Ends, and Round Caps in Tool Options',
      polygon: 'Click 3+ vertices to create filled quads. Backspace or Right-Click undoes, click orange dot, double-click, or Enter to fill',
      hatchfill: 'Click enclosed region (Auto-Flood Region) or click vertices + Enter/dbl-click (Custom Polygon) to shade or fill',
      rect: 'Click & drag to draw a rectangle. Hold Shift for a perfect square',
      circle: 'Click center and drag radius. Supports Native WT Circle, Segmented Lines, or Filled Quads',
      shape: 'Click center and drag radius to stamp Chevron, Star, N-Gon, Cross, Sparkle, Heart, or Check. Hold Shift to rotate',
      text: 'Click anywhere to place a WT text label, sight glyph (┒ ┪ ┃), RGBA dot, or vectorized font strokes',
      eraser: 'Click or drag across lines, quads, circles, or text for Precision Slice or Delete Whole',
      pan: 'Drag to pan viewport. Scroll wheel to zoom, or hold Spacebar from any tool'
    };
    $('toolHint').textContent = hints[state.tool] || '';
  }

  function updateToolOptionsVisibility() {
    const t = state.tool;
    let anyVisible = false;
    document.querySelectorAll('[data-opt]').forEach((el) => {
      const opt = el.dataset.opt;
      let show = false;
      if (opt === 'select') show = t === 'select';
      else if (opt === 'freehand') show = t === 'freehand';
      else if (opt === 'freehand-width') {
        show = (t === 'freehand' && state.options.brushMode === 'quadRibbon') ||
               (t === 'spline' && state.options.splineMode === 'quadRibbon');
      } else if (opt === 'spline') show = t === 'spline';
      else if (opt === 'shape-mode') show = t === 'rect' || t === 'circle' || t === 'shape';
      else if (opt === 'circle') show = t === 'circle' && state.options.shapeMode !== 'nativeCircle';
      else if (opt === 'circle-arc') show = t === 'circle';
      else if (opt === 'stamp') show = t === 'shape';
      else if (opt === 'hatchfill') show = t === 'hatchfill';
      else if (opt === 'eraser') show = t === 'eraser';
      el.hidden = !show;
      if (show) anyVisible = true;
    });

    const box = $('toolOptionsBox');
    if (box) box.hidden = !anyVisible;

    const titleEl = $('toolOptionsTitle');
    if (titleEl) {
      const titles = {
        select: 'Select Options',
        freehand: 'Brush Options',
        spline: 'Spline Options',
        rect: 'Rectangle Options',
        circle: 'Circle / Arc',
        shape: 'Stamp Options',
        hatchfill: 'Shade & Fill',
        eraser: 'Eraser Options'
      };
      titleEl.textContent = titles[t] || 'Active Tool Options';
    }

    if (t === 'hatchfill') {
      const outMode = state.options.hatchOutput;
      const inMode = state.options.hatchInput;
      if ($('hatchWidthRow')) $('hatchWidthRow').hidden = outMode !== 'quads';
      if ($('hatchAngleRow')) $('hatchAngleRow').hidden = outMode === 'solid';
      if ($('hatchSpacingRow')) $('hatchSpacingRow').hidden = outMode === 'solid';
      if ($('wandGapRow')) $('wandGapRow').hidden = inMode !== 'wand';
    }

    const nativeOpt = $('selShapeMode').querySelector('option[value="nativeCircle"]');
    if (nativeOpt) {
      nativeOpt.disabled = t !== 'circle';
      if (t !== 'circle' && state.options.shapeMode === 'nativeCircle') {
        state.options.shapeMode = 'lines';
        $('selShapeMode').value = 'lines';
      }
    }
  }

  function updateZoomUI() {
    const pct = Math.round((state.cam.scale / BASE_SCALE) * 100);
    $('zoomLabel').textContent = `${pct}%`;
  }

  function updateStatsUI() {
    const d = state.doc;
    $('hudStats').textContent = `L: ${d.lines.length} | Q: ${d.quads.length} | C: ${d.circles.length} | T: ${d.texts.length}`;

    let baseCount = 0;
    let drawCount = 0;
    const countLayer = (arr) => {
      for (let i = 0, len = arr.length; i < len; i++) {
        if (arr[i].layer === 'base') baseCount++;
        else drawCount++;
      }
    };
    countLayer(d.quads);
    countLayer(d.lines);
    countLayer(d.circles);
    countLayer(d.texts);
    $('baseCount').textContent = baseCount;
    $('drawCount').textContent = drawCount;

    const totalPrimitives = d.lines.length + d.quads.length + d.circles.length + d.texts.length;
    $('limitMeterLabel').textContent = `${totalPrimitives} / ${WT_RECOMMENDED_LIMIT}`;
    const pct = Math.min(100, Math.round((totalPrimitives / WT_RECOMMENDED_LIMIT) * 100));
    const fill = $('limitMeterFill');
    fill.style.width = `${pct}%`;
    fill.classList.toggle('danger', totalPrimitives > WT_RECOMMENDED_LIMIT);
    const hasRet = docHasReticleThings(d);
    const hasHud = docHasActiveHudSettings(d);
    const hasBoth = hasRet && hasHud;
    if (hasBoth && d.docType !== 'both') {
      d.docType = 'both';
      if ($('selDocType')) $('selDocType').value = 'both';
    } else if (!hasBoth && d.docType === 'both') {
      d.docType = hasRet ? 'sight' : (hasHud ? 'hud_preset' : 'sight');
      if ($('selDocType')) $('selDocType').value = d.docType;
    }
    if ($('hudVectorExportHint')) {
      $('hudVectorExportHint').hidden = !hasBoth;
    }
    updateMotionLegend();
    updateLayerLegend();
    updatePrimarySaveButtonState();
    updateTraceBudgetUI();
  }

  function updateSelectionUI(membershipChanged = true) {
    if (membershipChanged) invalidateSelectionCache(true);
    const entries = getCachedSelectedEntries();
    const count = entries.length;
    $('selCountBadge').textContent = count;

    $('btnDuplicate').disabled = count === 0;
    $('btnFlipH').disabled = count === 0;
    $('btnFlipV').disabled = count === 0;
    $('btnMirrorCloneX').disabled = count === 0;
    $('btnDelete').disabled = count === 0;

    $('selEmptyMsg').hidden = count > 0;
    $('selControls').hidden = count === 0;

    if (count === 0) return;

    const needRadFields = !!$('chkSelMoveRadial');
    const firstIt = entries[0].item;
    let allMove = true;
    let allTh = true;
    let allHl = true;
    let allRad = true;
    let cxSame = true;
    const cxFirst = firstIt.radialCenter?.[0] ?? 0;
    let cySame = true;
    const cyFirst = firstIt.radialCenter?.[1] ?? 0;
    let angSame = true;
    const angFirst = firstIt.radialAngle;
    let spdSame = true;
    const spdFirst = firstIt.radialMoveSpeed;

    for (let i = 0; i < count; i++) {
      const it = entries[i].item;
      if (allMove && (!it.move || it.moveRadial)) allMove = false;
      if (allTh && !it.thousandth) allTh = false;
      if (allHl && !it.highlight) allHl = false;
      if (needRadFields) {
        if (allRad && !it.moveRadial) allRad = false;
        if (cxSame) {
          const cx = it.radialCenter?.[0] ?? 0;
          if (!(Number.isFinite(cx) && Number.isFinite(cxFirst) && Math.abs(cx - cxFirst) < 1e-6)) cxSame = false;
        }
        if (cySame) {
          const cy = it.radialCenter?.[1] ?? 0;
          if (!(Number.isFinite(cy) && Number.isFinite(cyFirst) && Math.abs(cy - cyFirst) < 1e-6)) cySame = false;
        }
        if (angSame) {
          const a = it.radialAngle;
          if (!((a === undefined && angFirst === undefined) || (Number.isFinite(a) && Number.isFinite(angFirst) && Math.abs(a - angFirst) < 1e-6))) {
            angSame = false;
          }
        }
        if (spdSame) {
          const sp = it.radialMoveSpeed;
          if (!((sp === undefined && spdFirst === undefined) || (Number.isFinite(sp) && Number.isFinite(spdFirst) && Math.abs(sp - spdFirst) < 1e-6))) {
            spdSame = false;
          }
        }
        if (!allMove && !allTh && !allHl && !allRad && !cxSame && !cySame && !angSame && !spdSame) break;
      } else if (!allMove && !allTh && !allHl) {
        break;
      }
    }

    $('chkSelMove').checked = allMove;
    $('chkSelThousandth').checked = allTh;
    if ($('chkSelHighlight')) {
      $('chkSelHighlight').checked = allHl;
    }

    if (needRadFields) {
      $('chkSelMoveRadial').checked = allRad;
      const setNumField = (id, same, val, ph) => {
        const el = $(id);
        if (!el) return;
        if (same && Number.isFinite(val)) {
          el.value = String(BlkParser.formatNum(val));
          el.placeholder = ph;
        } else {
          el.value = '';
          el.placeholder = same ? ph : 'Mixed';
        }
      };
      setNumField('numSelRadCx', cxSame, cxFirst, '0');
      setNumField('numSelRadCy', cySame, cyFirst, '0');
      setNumField('numSelRadAngle', angSame, angFirst, 'deg');
      setNumField('numSelRadSpeed', spdSame, spdFirst, 'speed');
    }

    const selTexts = entries.filter((e) => e.kind === 'text');
    if ($('selTextStyleBox')) {
      $('selTextStyleBox').hidden = selTexts.length === 0;
      if (selTexts.length > 0) {
        const refColored = selTexts.find((e) => e.item.color)?.item.color || { r: 52, g: 211, b: 153, a: 255 };
        if ($('colSelTextColor')) $('colSelTextColor').value = rgbToHex(refColored.r, refColored.g, refColored.b);
        if ($('rngSelTextAlpha')) $('rngSelTextAlpha').value = String(refColored.a ?? 255);
        if ($('lblSelTextAlpha')) $('lblSelTextAlpha').textContent = formatAlphaPct(refColored.a ?? 255);
      }
    }

    const editor = $('singleItemEditor');
    editor.innerHTML = '';

    if (count === 1) {
      const { kind, item } = entries[0];
      const locked = isLayerLocked(item.layer);
      const title = document.createElement('div');
      title.className = 'sub-title';
      title.textContent = `Edit ${kind.charAt(0).toUpperCase() + kind.slice(1)} (${item.layer}${locked ? ' · Locked' : ''})`;
      editor.appendChild(title);

      const addNumRow = (label, val, step, onChange) => {
        const row = document.createElement('div');
        row.className = 'field-row';
        const lbl = document.createElement('label');
        lbl.textContent = label;
        const inp = document.createElement('input');
        inp.type = 'number';
        inp.step = String(step);
        inp.value = String(BlkParser.formatNum(val));
        inp.disabled = locked;
        inp.addEventListener('change', () => {
          if (isLayerLocked(item.layer)) return;
          const n = parseFloat(inp.value);
          if (Number.isFinite(n)) {
            onChange(n);
            pushHistory();
            requestRender();
          }
        });
        row.appendChild(lbl);
        row.appendChild(inp);
        editor.appendChild(row);
      };

      if (kind === 'line') {
        addNumRow('X1', item.x1, 0.005, (v) => (item.x1 = v));
        addNumRow('Y1', item.y1, 0.005, (v) => (item.y1 = v));
        addNumRow('X2', item.x2, 0.005, (v) => (item.x2 = v));
        addNumRow('Y2', item.y2, 0.005, (v) => (item.y2 = v));
      } else if (kind === 'quad') {
        for (const k of ['tl', 'tr', 'br', 'bl']) {
          addNumRow(`${k.toUpperCase()} X`, item[k].x, 0.005, (v) => (item[k].x = v));
          addNumRow(`${k.toUpperCase()} Y`, item[k].y, 0.005, (v) => (item[k].y = v));
        }
      } else if (kind === 'circle') {
        addNumRow('Center X', item.x, 0.005, (v) => (item.x = v));
        addNumRow('Center Y', item.y, 0.005, (v) => (item.y = v));
        addNumRow('Diameter', item.diameter, 0.005, (v) => (item.diameter = Math.max(0.0001, v)));
        addNumRow('Thickness', item.size, 0.2, (v) => (item.size = Math.max(0.1, v)));
        addNumRow('Start Deg', item.startAngle, 15, (v) => (item.startAngle = v));
        addNumRow('End Deg', item.endAngle, 15, (v) => (item.endAngle = v));
      } else if (kind === 'text') {
        const row = document.createElement('div');
        row.className = 'field-row';
        const lbl = document.createElement('label');
        lbl.textContent = 'Text';
        const inp = document.createElement('input');
        inp.type = 'text';
        inp.value = item.text;
        inp.disabled = locked;
        inp.addEventListener('change', () => {
          if (isLayerLocked(item.layer)) return;
          item.text = inp.value;
          pushHistory();
          requestRender();
        });
        row.appendChild(lbl);
        row.appendChild(inp);
        editor.appendChild(row);

        const alignRow = document.createElement('div');
        alignRow.className = 'field-row';
        const alignLbl = document.createElement('label');
        alignLbl.textContent = 'Align';
        const alignSel = document.createElement('select');
        for (const [val, text] of [['-1', 'Left (-1)'], ['0', 'Center (0)'], ['1', 'Right (+1)']]) {
          const opt = document.createElement('option');
          opt.value = val;
          opt.textContent = text;
          alignSel.appendChild(opt);
        }
        alignSel.value = String(item.align ?? 0);
        alignSel.disabled = locked;
        alignSel.addEventListener('change', () => {
          if (isLayerLocked(item.layer)) return;
          item.align = parseInt(alignSel.value, 10) || 0;
          pushHistory();
          requestRender();
        });
        alignRow.appendChild(alignLbl);
        alignRow.appendChild(alignSel);
        editor.appendChild(alignRow);

        addNumRow('X', item.x, 0.005, (v) => (item.x = v));
        addNumRow('Y', item.y, 0.005, (v) => (item.y = v));
        addNumRow('Size', item.size, 0.05, (v) => (item.size = Math.max(0.01, v)));
      }
    }
  }

  function rgbToHex(r, g, b) {
    const toHex = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  }

  function hexToRgb(hex) {
    const clean = hex.replace('#', '');
    return {
      r: parseInt(clean.slice(0, 2), 16) || 0,
      g: parseInt(clean.slice(2, 4), 16) || 0,
      b: parseInt(clean.slice(4, 6), 16) || 0
    };
  }

  function formatAlphaPct(a) {
    return `${Math.round((Math.max(0, Math.min(255, Number(a) ?? 255)) / 255) * 100)}%`;
  }

  function syncAllColorIndicatorsUI() {
    const h = state.doc.header;
    const dayC = h.crosshairColor || { r: 0, g: 0, b: 0, a: 255 };
    const lightC = h.crosshairLightColor || { r: 255, g: 64, b: 64, a: 255 };
    const nvC = h.crosshairNvColor || { r: 110, g: 255, b: 145, a: 255 };
    const thC = h.crosshairThermalColor || { r: 242, g: 248, b: 255, a: 255 };

    const dayHex = rgbToHex(dayC.r, dayC.g, dayC.b);
    const lightHex = rgbToHex(lightC.r, lightC.g, lightC.b);
    const nvHex = rgbToHex(nvC.r, nvC.g, nvC.b);
    const thHex = rgbToHex(thC.r, thC.g, thC.b);

    // Panel 5: Sight Global Settings (CDK)
    if ($('colCrosshair')) $('colCrosshair').value = dayHex;
    if ($('rngCrosshairAlpha')) $('rngCrosshairAlpha').value = String(dayC.a ?? 255);
    if ($('lblCrosshairAlpha')) $('lblCrosshairAlpha').textContent = formatAlphaPct(dayC.a);

    if ($('colLight')) $('colLight').value = lightHex;
    if ($('rngLightAlpha')) $('rngLightAlpha').value = String(lightC.a ?? 255);
    if ($('lblLightAlpha')) $('lblLightAlpha').textContent = formatAlphaPct(lightC.a);

    if ($('colNv')) $('colNv').value = nvHex;
    if ($('rngNvAlpha')) $('rngNvAlpha').value = String(nvC.a ?? 255);
    if ($('lblNvAlpha')) $('lblNvAlpha').textContent = formatAlphaPct(nvC.a);

    if ($('colThermal')) $('colThermal').value = thHex;
    if ($('rngThermalAlpha')) $('rngThermalAlpha').value = String(thC.a ?? 255);
    if ($('lblThermalAlpha')) $('lblThermalAlpha').textContent = formatAlphaPct(thC.a);

    const rfBar1 = h.rangefinderProgressBarColor1 || { r: 0, g: 255, b: 0, a: 64 };
    const rfBar2 = h.rangefinderProgressBarColor2 || { r: 255, g: 255, b: 255, a: 64 };
    if ($('colRfBar1')) $('colRfBar1').value = rgbToHex(rfBar1.r, rfBar1.g, rfBar1.b);
    if ($('rngRfBar1Alpha')) $('rngRfBar1Alpha').value = String(rfBar1.a ?? 64);
    if ($('lblRfBar1Alpha')) $('lblRfBar1Alpha').textContent = formatAlphaPct(rfBar1.a ?? 64);

    if ($('colRfBar2')) $('colRfBar2').value = rgbToHex(rfBar2.r, rfBar2.g, rfBar2.b);
    if ($('rngRfBar2Alpha')) $('rngRfBar2Alpha').value = String(rfBar2.a ?? 64);
    if ($('lblRfBar2Alpha')) $('lblRfBar2Alpha').textContent = formatAlphaPct(rfBar2.a ?? 64);

    // Panel 3: Tank Sight Preset (HUD) mirrored Reticle Optic Colors
    if ($('colHudRetDay')) $('colHudRetDay').value = dayHex;
    if ($('rngHudRetDayAlpha')) $('rngHudRetDayAlpha').value = String(dayC.a ?? 255);
    if ($('lblHudRetDayAlpha')) $('lblHudRetDayAlpha').textContent = formatAlphaPct(dayC.a);

    if ($('colHudRetLight')) $('colHudRetLight').value = lightHex;
    if ($('rngHudRetLightAlpha')) $('rngHudRetLightAlpha').value = String(lightC.a ?? 255);
    if ($('lblHudRetLightAlpha')) $('lblHudRetLightAlpha').textContent = formatAlphaPct(lightC.a);

    if ($('colHudRetNv')) $('colHudRetNv').value = nvHex;
    if ($('rngHudRetNvAlpha')) $('rngHudRetNvAlpha').value = String(nvC.a ?? 255);
    if ($('lblHudRetNvAlpha')) $('lblHudRetNvAlpha').textContent = formatAlphaPct(nvC.a);

    if ($('colHudRetThermal')) $('colHudRetThermal').value = thHex;
    if ($('rngHudRetThermalAlpha')) $('rngHudRetThermalAlpha').value = String(thC.a ?? 255);
    if ($('lblHudRetThermalAlpha')) $('lblHudRetThermalAlpha').textContent = formatAlphaPct(thC.a);

    // Topbar Mode Switcher swatches (reflect configured Reticle optic colors)
    const setSwatch = (id, c, fallbackCss) => {
      const el = $(id);
      if (!el) return;
      el.style.backgroundColor = (c && c.a > 15) ? rgbToHex(c.r, c.g, c.b) : fallbackCss;
    };
    setSwatch('swatchModeDay', dayC, '#000000');
    setSwatch('swatchModeLight', lightC, '#ff4040');
    setSwatch('swatchModeNvg', nvC, '#6eff91');
    setSwatch('swatchModeThermal', thC, '#f2f8ff');

    // HUD Widget Mode Tab swatches (reflect active HUD widget's 4-mode colors)
    const widgets = state.doc.hudWidgets;
    const selName = state.hudEditor?.selectedWidget || 'rangefinder';
    const w = widgets?.[selName];
    if (w) {
      for (const [m, swId, fb] of [
        ['day', 'swatchHudModeDay', '#00ff3c'],
        ['light', 'swatchHudModeLight', '#ff4040'],
        ['nvg', 'swatchHudModeNvg', '#6eff91'],
        ['thermal', 'swatchHudModeThermal', '#f2f8ff']
      ]) {
        const keys = getHudColorKeyMap(selName, m);
        const fc = w[keys.fg];
        setSwatch(swId, fc, fb);
      }
    }

    // Active mode sync between Topbar previewMode and Color Motion checkbox
    const motionActive = isMotionColorActive();
    if ($('chkColorMotion')) $('chkColorMotion').checked = motionActive;
    if ($('chkColorLayers')) $('chkColorLayers').checked = !motionActive && !!state.options.colorLayers;
    document.querySelectorAll('.mode-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.mode === state.previewMode);
    });
  }

  function syncHeaderUIFromDoc() {
    const h = state.doc.header;
    $('chkCentralVert').checked = !!h.drawCentralLineVert;
    $('chkCentralHorz').checked = !!h.drawCentralLineHorz;
    $('chkSightMask').checked = !!h.drawSightMask;
    $('chkSmoothEdge').checked = !!h.useSmoothEdge;
    if ($('chkDistCorr')) $('chkDistCorr').checked = h.drawDistanceCorrection !== false;
    if ($('chkApplyCorrGun')) $('chkApplyCorrGun').checked = h.applyCorrectionToGun !== false;
    if ($('selThousandthMode')) $('selThousandthMode').value = h.thousandthMode || 'ussr';
    $('numLineMult').value = h.lineSizeMult;
    $('numFontMult').value = h.fontSizeMult;
    if ($('numGlobalDistOffset')) $('numGlobalDistOffset').value = String(Math.round(h.shotDistScaleOffset || 0));
    if ($('chkRfUseThousandth')) $('chkRfUseThousandth').checked = !!h.rangefinderUseThousandth;
    if ($('chkDrawAddLines')) $('chkDrawAddLines').checked = h.drawAdditionalLines !== false;
    if ($('numRfOffsetX')) $('numRfOffsetX').value = String(h.rangefinderHorizontalOffset ?? 5);
    if ($('numRfOffsetY')) $('numRfOffsetY').value = String(h.rangefinderVerticalOffset ?? 0.1);
    if ($('numRfTextScale')) $('numRfTextScale').value = String(h.rangefinderTextScale ?? 0.7);
    const da = Array.isArray(h.detectAllyOffset) && h.detectAllyOffset.length >= 2 ? h.detectAllyOffset : [4, 0.05];
    if ($('numDetectAllyX')) $('numDetectAllyX').value = String(da[0] ?? 4);
    if ($('numDetectAllyY')) $('numDetectAllyY').value = String(da[1] ?? 0.05);
    if ($('numDetectAllyScale')) $('numDetectAllyScale').value = String(h.detectAllyTextScale ?? 0.7);
    const dcp = Array.isArray(h.distanceCorrectionPos) && h.distanceCorrectionPos.length >= 2 ? h.distanceCorrectionPos : [-0.26, -0.05];
    if ($('numDistCorrX')) $('numDistCorrX').value = String(dcp[0] ?? -0.26);
    if ($('numDistCorrY')) $('numDistCorrY').value = String(dcp[1] ?? -0.05);
    const hv = Array.isArray(h.crosshairHorVertSize) && h.crosshairHorVertSize.length >= 2 ? h.crosshairHorVertSize : [3, 2];
    if ($('numHorVertMaj')) $('numHorVertMaj').value = String(hv[0] ?? 3);
    if ($('numHorVertMin')) $('numHorVertMin').value = String(hv[1] ?? 2);
    const dm = Array.isArray(h.crosshairDistHorSizeMain) && h.crosshairDistHorSizeMain.length >= 2 ? h.crosshairDistHorSizeMain : [0.03, 0.02];
    if ($('numDistMainA')) $('numDistMainA').value = String(dm[0] ?? 0.03);
    if ($('numDistMainB')) $('numDistMainB').value = String(dm[1] ?? 0.02);
    const daSz = Array.isArray(h.crosshairDistHorSizeAdditional) && h.crosshairDistHorSizeAdditional.length >= 2 ? h.crosshairDistHorSizeAdditional : [0.005, 0.003];
    if ($('numDistAddA')) $('numDistAddA').value = String(daSz[0] ?? 0.005);
    if ($('numDistAddB')) $('numDistAddB').value = String(daSz[1] ?? 0.003);
    const mc = h.matchExpClass || { exp_tank: true, exp_heavy_tank: true, exp_tank_destroyer: true, exp_SPAA: true };
    if ($('chkExpTank')) $('chkExpTank').checked = !!mc.exp_tank;
    if ($('chkExpHeavy')) $('chkExpHeavy').checked = !!mc.exp_heavy_tank;
    if ($('chkExpTD')) $('chkExpTD').checked = !!mc.exp_tank_destroyer;
    if ($('chkExpSPAA')) $('chkExpSPAA').checked = !!mc.exp_SPAA;
    syncAllColorIndicatorsUI();
    if (typeof syncHudPresetUIFromDoc === 'function') syncHudPresetUIFromDoc();
  }

  // =========================================================================
  // Wire UI Event Listeners
  // =========================================================================
  function initUI() {
    // Load initial catalog from presets.js
    mergePresetsFromWindow(false);

    const presetSel = $('presetSelect');
    presetSel.addEventListener('change', () => {
      const key = presetSel.value;
      if (state.sightsCatalog[key]) {
        state.fileHandle = null;
        loadBlkDocument(state.sightsCatalog[key], key.endsWith('.blk') ? key : `${key}.blk`, false);
      }
    });

    $('btnRefreshSights').addEventListener('click', async () => {
      if (state.sightsDirHandle) {
        await scanLinkedSightsDirHandle(true);
      }
      await hotReloadPresetsJs(true);
      showToast(`Sights catalog refreshed (${Object.keys(state.sightsCatalog).length} available)`);
    });

    $('btnLinkSightsFolder').addEventListener('click', linkSightsDirectory);
    $('dirInputSights').addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []).filter((f) => /\.blk$/i.test(f.name));
      if (files.length === 0) return;
      for (const f of files) {
        state.sightsCatalog[f.name] = await f.text();
      }
      rebuildPresetsDropdown(true);
      showToast(`Imported ${files.length} sight(s) from folder into dropdown`);
      e.target.value = '';
    });

    $('btnNewBlank').addEventListener('click', () => {
      state.fileHandle = null;
      state.fileName = 'custom_sight.blk';
      state.doc = BlkParser.createBlankDoc();
      invalidateDocCaches();
      state.selection.clear();
      state.lastTraceIds.clear();
      state.lastBallisticGenIds.clear();
      if ($('btnBalUndo')) $('btnBalUndo').disabled = true;
      state.drawnImageIds.clear();
      state.lastTraceSourceIds.clear();

      state.options.showTicks = false;
      state.options.showHudOverlay = false;
      if ($('chkShowTicks')) $('chkShowTicks').checked = false;
      if ($('chkShowHudOverlay')) $('chkShowHudOverlay').checked = false;

      state.hudEditor.editOnCanvas = false;
      if ($('chkHudEditOnCanvas')) $('chkHudEditOnCanvas').checked = false;
      state.hudBackdrop.customName = '';
      state.hudBackdrop.customText = '';
      state.hudBackdrop.doc = null;
      state.hudBackdrop.key = '';
      state.hudSim.active = false;
      if ($('btnRangeSimHud')) $('btnRangeSimHud').classList.remove('active');
      state.rangePreview.showGuides = false;
      if ($('chkPreviewGuides')) $('chkPreviewGuides').checked = false;
      setRangePreviewOpen(false);

      $('activeFileName').textContent = state.fileName;
      syncHeaderUIFromDoc();
      syncRadialPanelUIFromDoc();
      if (typeof refreshHudBackdropDoc === 'function') refreshHudBackdropDoc();
      autoConfigurePreviewForDoc();
      resetHistory();
      updateSelectionUI();
      updateTraceBudgetUI();
      centerOrigin();
      requestRender();
      showToast('Created blank custom sight (HUD, ticks & range off)');
    });

    $('btnOpenBlk').addEventListener('click', () => $('fileOpenBlk').click());
    $('fileOpenBlk').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      file.text().then((txt) => {
        state.fileHandle = null;
        state.sightsCatalog[file.name] = txt;
        rebuildPresetsDropdown(false);
        $('presetSelect').value = file.name;
        loadBlkDocument(txt, file.name, false);
      });
      e.target.value = '';
    });

    $('btnImportOverlay').addEventListener('click', () => $('fileImportOverlay').click());
    $('fileImportOverlay').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      file.text().then((txt) => loadBlkDocument(txt, file.name, true));
      e.target.value = '';
    });

    $('btnUploadRefImg').addEventListener('click', () => $('fileRefImg').click());
    $('btnRefUpload2').addEventListener('click', () => $('fileRefImg').click());
    $('fileRefImg').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (file) loadReferenceImageFile(file);
      e.target.value = '';
    });
    $('btnImportSvg').addEventListener('click', () => $('fileImportSvg').click());
    $('fileImportSvg').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (file) {
        file.text().then((txt) => importSvgFile(txt, file.name));
      }
      e.target.value = '';
    });

    // Drag & drop files on window
    let dragCounter = 0;
    window.addEventListener('dragenter', (e) => {
      e.preventDefault();
      dragCounter++;
      $('dropOverlay').hidden = false;
    });
    window.addEventListener('dragleave', (e) => {
      e.preventDefault();
      dragCounter--;
      if (dragCounter <= 0) {
        dragCounter = 0;
        $('dropOverlay').hidden = true;
      }
    });
    window.addEventListener('dragover', (e) => e.preventDefault());
    window.addEventListener('drop', (e) => {
      e.preventDefault();
      dragCounter = 0;
      $('dropOverlay').hidden = true;
      const files = Array.from(e.dataTransfer?.files || []);
      if (files.length === 0) return;

      const blkFiles = files.filter((f) => /\.blk$/i.test(f.name));
      if (blkFiles.length > 1) {
        Promise.all(blkFiles.map(async (f) => { state.sightsCatalog[f.name] = await f.text(); })).then(() => {
          rebuildPresetsDropdown(false);
          $('presetSelect').value = blkFiles[0].name;
          loadBlkDocument(state.sightsCatalog[blkFiles[0].name], blkFiles[0].name, false);
          showToast(`Loaded ${blkFiles.length} sights into catalog`);
        });
        return;
      }

      const file = files[0];
      if (file.type.startsWith('image/') || /\.(png|jpe?g|webp|svg|bmp)$/i.test(file.name)) {
        loadReferenceImageFile(file);
      } else {
        file.text().then((txt) => {
          state.sightsCatalog[file.name] = txt;
          rebuildPresetsDropdown(false);
          $('presetSelect').value = file.name;
          loadBlkDocument(txt, file.name, false);
        });
      }
    });

    // Topbar actions
    $('btnUndo').addEventListener('click', undo);
    $('btnRedo').addEventListener('click', redo);
    $('btnExportPng').addEventListener('click', (e) => exportPngScreenshot(e));
    $('btnSaveBlk').addEventListener('click', () => saveBlkFile());
    $('btnRestoreAutosave')?.addEventListener('click', restoreAutosaveSession);
    $('btnDismissAutosave')?.addEventListener('click', dismissAutosaveBanner);

    // Preview mode buttons
    let lastNonMotionMode = 'day';
    document.querySelectorAll('.mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextMode = btn.dataset.mode.trim();
        state.previewMode = nextMode;
        if (nextMode === 'motion') {
          state.options.colorMotion = true;
          state.options.colorLayers = false;
        } else {
          lastNonMotionMode = nextMode;
          state.options.colorMotion = false;
        }
        if (['day', 'light', 'nvg', 'thermal'].includes(state.previewMode)) {
          state.hudEditor.colorMode = state.previewMode;
          if (typeof syncHudPresetUIFromDoc === 'function') syncHudPresetUIFromDoc();
        }
        syncAllColorIndicatorsUI();
        updateMotionLegend();
        updateLayerLegend();
        requestViewRender();
      });
    });

    // Left toolbar tools
    document.querySelectorAll('.tool-btn').forEach((btn) => {
      btn.addEventListener('click', () => setTool(btn.dataset.tool));
    });
    const btnToggleToolOpts = $('btnToggleToolOptions');
    if (btnToggleToolOpts) {
      btnToggleToolOpts.addEventListener('click', () => {
        const box = $('toolOptionsBox');
        if (!box) return;
        const collapsed = box.classList.toggle('collapsed');
        btnToggleToolOpts.setAttribute('aria-expanded', String(!collapsed));
      });
    }
    $('btnDuplicate').addEventListener('click', () => duplicateSelected(0.015));
    $('btnFlipH').addEventListener('click', () => flipSelected('h'));
    $('btnFlipV').addEventListener('click', () => flipSelected('v'));
    $('btnMirrorCloneX').addEventListener('click', () => mirrorCloneSelected('x'));
    $('btnDelete').addEventListener('click', deleteSelected);

    // Viewport HUD zoom & visual rotation
    $('btnZoomIn').addEventListener('click', () => zoomBy(1.25));
    $('btnZoomOut').addEventListener('click', () => zoomBy(1 / 1.25));
    $('btnFitView').addEventListener('click', fitView);
    $('btnCenterOrigin').addEventListener('click', centerOrigin);
    $('btnViewRotCCW')?.addEventListener('click', () => setVisualRotationDeg((state.cam.viewRot || 0) - 15));
    $('btnViewRotReset')?.addEventListener('click', () => setVisualRotationDeg(0));
    $('btnViewRotCW')?.addEventListener('click', () => setVisualRotationDeg((state.cam.viewRot || 0) + 15));
    if (elBtnDebugStats) {
      elBtnDebugStats.addEventListener('click', () => {
        debugPerf.enabled = !debugPerf.enabled;
        if (elDebugWidget) elDebugWidget.hidden = !debugPerf.enabled;
        elBtnDebugStats.classList.toggle('active', debugPerf.enabled);
        elBtnDebugStats.setAttribute('aria-pressed', String(debugPerf.enabled));
        if (debugPerf.enabled) {
          debugPerf.fpsFrames = 0;
          debugPerf.fpsWindowStart = 0;
          debugPerf.fps = 0;
          debugPerf.lastUiFlush = 0;
          debugPerf.peakRenderMs = 0;
          flushDebugPerfUI(performance.now());
          scheduleFrame();
        }
      });
    }

    // Drawing & symmetry controls
    $('chkMirrorX').addEventListener('change', (e) => { state.options.mirrorX = e.target.checked; requestRender(); });
    $('chkMirrorY').addEventListener('change', (e) => { state.options.mirrorY = e.target.checked; requestRender(); });
    $('chkSnapGrid').addEventListener('change', (e) => { state.options.snapGrid = e.target.checked; });
    $('chkSnapVertex').addEventListener('change', (e) => { state.options.snapVertex = e.target.checked; });
    $('chkShowGrid').addEventListener('change', (e) => { state.options.showGrid = e.target.checked; requestViewRender(); });
    $('chkColorLayers').addEventListener('change', (e) => {
      state.options.colorLayers = e.target.checked;
      if (e.target.checked) {
        state.options.colorMotion = false;
        if (state.previewMode === 'motion') {
          state.previewMode = lastNonMotionMode || 'blueprint';
        }
      }
      syncAllColorIndicatorsUI();
      updateMotionLegend();
      updateLayerLegend();
      requestRender();
    });
    if ($('chkColorMotion')) {
      $('chkColorMotion').addEventListener('change', (e) => {
        state.options.colorMotion = e.target.checked;
        if (e.target.checked) {
          state.options.colorLayers = false;
          if (state.previewMode !== 'motion') {
            lastNonMotionMode = state.previewMode;
            state.previewMode = 'motion';
          }
        } else if (state.previewMode === 'motion') {
          state.previewMode = lastNonMotionMode || 'day';
        }
        syncAllColorIndicatorsUI();
        updateMotionLegend();
        updateLayerLegend();
        requestRender();
      });
    }
    $('chkShowTicks').addEventListener('change', (e) => { state.options.showTicks = e.target.checked; requestRender(); });
    $('chkContrastHalo')?.addEventListener('change', (e) => {
      state.options.contrastHalo = e.target.checked;
      vectorCache.dirty = true;
      activeDragCache.dirty = true;
      requestViewRender();
    });
    $('numGridStep').addEventListener('change', (e) => {
      state.options.gridStep = Math.max(0.0005, parseFloat(e.target.value) || 0.025);
      requestRender();
    });
    $('chkDefaultMove').addEventListener('change', (e) => {
      state.options.defaultMove = e.target.checked;
      if (e.target.checked && state.options.defaultMoveRadial) {
        state.options.defaultMoveRadial = false;
        if ($('chkDefaultMoveRadial')) $('chkDefaultMoveRadial').checked = false;
      }
    });
    $('chkDefaultThousandth').addEventListener('change', (e) => { state.options.defaultThousandth = e.target.checked; });
    if ($('chkDefaultMoveRadial')) {
      $('chkDefaultMoveRadial').addEventListener('change', (e) => {
        state.options.defaultMoveRadial = e.target.checked;
        if (e.target.checked && state.options.defaultMove) {
          state.options.defaultMove = false;
          if ($('chkDefaultMove')) $('chkDefaultMove').checked = false;
        }
      });
    }

    // Tool options
    $('selMarqueeMode')?.addEventListener('change', (e) => {
      state.options.marqueeMode = e.target.value === 'lasso' ? 'lasso' : 'rect';
    });
    $('selSelectFilter')?.addEventListener('change', (e) => {
      state.options.selectFilter = e.target.value || 'all';
    });
    $('selBrushMode').addEventListener('change', (e) => {
      state.options.brushMode = e.target.value;
      updateToolOptionsVisibility();
    });
    $('rngSimplify').addEventListener('input', (e) => {
      state.options.simplifyTol = parseFloat(e.target.value);
      $('lblSimplify').textContent = state.options.simplifyTol.toFixed(4);
    });
    $('rngBrushStabilizer').addEventListener('input', (e) => {
      const pct = parseFloat(e.target.value) || 0;
      state.options.brushStabilizer = pct / 100;
      $('lblBrushStabilizer').textContent = `${Math.round(pct)}%`;
    });
    $('rngBrushWidth').addEventListener('input', (e) => {
      state.options.brushWidth = parseFloat(e.target.value);
      $('lblBrushWidth').textContent = state.options.brushWidth.toFixed(4);
    });
    $('chkBrushTaper').addEventListener('change', (e) => {
      state.options.brushTaper = e.target.checked;
    });
    $('chkBrushRoundCaps')?.addEventListener('change', (e) => {
      state.options.brushRoundCaps = e.target.checked;
    });
    $('selSplineMode').addEventListener('change', (e) => {
      state.options.splineMode = e.target.value;
      updateToolOptionsVisibility();
    });
    $('numSplineSegs').addEventListener('change', (e) => {
      state.options.splineSegs = Math.max(4, Math.min(40, parseInt(e.target.value, 10) || 12));
    });
    $('selShapeMode').addEventListener('change', (e) => {
      state.options.shapeMode = e.target.value;
      updateToolOptionsVisibility();
    });
    $('numCircleSegs').addEventListener('change', (e) => {
      state.options.circleSegs = Math.max(6, Math.min(180, parseInt(e.target.value, 10) || 36));
    });
    $('numArcStart').addEventListener('change', (e) => {
      const v = parseFloat(e.target.value);
      state.options.arcStart = Number.isFinite(v) ? v : 0;
    });
    $('numArcEnd').addEventListener('change', (e) => {
      const v = parseFloat(e.target.value);
      state.options.arcEnd = Number.isFinite(v) ? v : 360;
    });

    $('selStampType').addEventListener('change', (e) => { state.options.stampType = e.target.value; });
    $('numStampPoints').addEventListener('change', (e) => {
      state.options.stampPoints = Math.max(3, Math.min(24, parseInt(e.target.value, 10) || 5));
    });
    $('rngStampInner').addEventListener('input', (e) => {
      state.options.stampInner = parseFloat(e.target.value) || 0.45;
      $('lblStampInner').textContent = state.options.stampInner.toFixed(2);
    });

    $('selHatchInput')?.addEventListener('change', (e) => {
      state.options.hatchInput = e.target.value === 'poly' ? 'poly' : 'wand';
      state.polyPoints = [];
      updateToolOptionsVisibility();
      requestOverlayRender();
    });
    $('selHatchOutput')?.addEventListener('change', (e) => {
      state.options.hatchOutput = e.target.value || 'lines';
      updateToolOptionsVisibility();
    });
    $('rngHatchAngle')?.addEventListener('input', (e) => {
      state.options.hatchAngle = parseInt(e.target.value, 10) || 0;
      if ($('lblHatchAngle')) $('lblHatchAngle').textContent = `${state.options.hatchAngle}°`;
    });
    $('rngHatchSpacing')?.addEventListener('input', (e) => {
      state.options.hatchSpacing = parseFloat(e.target.value) || 0.012;
      if ($('lblHatchSpacing')) $('lblHatchSpacing').textContent = state.options.hatchSpacing.toFixed(3);
    });
    $('rngHatchWidth')?.addEventListener('input', (e) => {
      state.options.hatchWidth = parseFloat(e.target.value) || 0.004;
      if ($('lblHatchWidth')) $('lblHatchWidth').textContent = state.options.hatchWidth.toFixed(4);
    });
    $('rngWandGap')?.addEventListener('input', (e) => {
      state.options.wandGapPx = parseInt(e.target.value, 10) || 2;
      if ($('lblWandGap')) $('lblWandGap').textContent = `${state.options.wandGapPx}px`;
    });
    $('btnHatchEyedropper')?.addEventListener('click', () => {
      state.eyedropper = { target: 'hatch' };
      canvas.classList.add('eyedropper-active');
      showToast('Click canvas or reference image to map brightness → hatch spacing');
    });

    $('selEraserMode')?.addEventListener('change', (e) => {
      state.options.eraserMode = e.target.value === 'whole' ? 'whole' : 'split';
    });
    $('selEraserFilter')?.addEventListener('change', (e) => {
      state.options.eraserFilter = e.target.value || 'all';
    });
    $('rngEraserRadius').addEventListener('input', (e) => {
      state.options.eraserRadius = parseInt(e.target.value, 10);
      $('lblEraserRadius').textContent = `${state.options.eraserRadius}px`;
      requestRender();
    });

    // Reference Image & Auto-Draw controls
    $('btnRefSample').addEventListener('click', loadSampleLineart);
    $('btnRefClear').addEventListener('click', () => {
      state.refImage.img = null;
      state.refImage.name = '';
      state.refImage.loadId = 0;
      resetColorDotsRun();
      if (!getActiveRefImage()) {
        state.traceCrop = { active: false, editing: false, x0: 0, y0: 0, x1: 1, y1: 1 };
        state.tracePreview.lines = [];
        state.tracePreview.quads = [];
        state.tracePreview.texts = [];
        state.tracePreview.maskCanvas = null;
        state.tracePreview.meta = { outlines: 0, hatch: 0, solid: 0, gridW: 0, gridH: 0, capped: false };
        $('chkTraceCropMode').checked = false;
        $('btnTraceCropReset').disabled = true;
        $('tracePreviewStats').textContent = 'Ready';
      } else {
        scheduleLiveTracePreview();
      }
      syncToneImageUI();
      updateTraceBudgetUI();
      requestRender();
    });

    // Optional Paired Tone / Shading Image controls
    $('btnToneUpload')?.addEventListener('click', () => $('fileToneImg')?.click());
    $('fileToneImg')?.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (file) loadToneImageFile(file);
      e.target.value = '';
    });
    $('btnToneSwap')?.addEventListener('click', swapPrimaryAndToneImages);
    $('btnToneClear')?.addEventListener('click', () => {
      state.toneImage.img = null;
      state.toneImage.name = '';
      state.toneImage.loadId = 0;
      state.toneImage.visible = false;
      state.toneImage.offsetX = 0;
      state.toneImage.offsetY = 0;
      state.toneImage.scaleMult = 1.0;
      if ($('selTraceMode')?.value === 'colorDots') {
        resetColorDotsRun();
      }
      if (!getActiveRefImage()) {
        state.tracePreview.lines = [];
        state.tracePreview.quads = [];
        state.tracePreview.texts = [];
        state.tracePreview.maskCanvas = null;
        state.tracePreview.meta = { outlines: 0, hatch: 0, solid: 0, gridW: 0, gridH: 0, capped: false };
        $('tracePreviewStats').textContent = 'Ready';
      } else {
        scheduleLiveTracePreview();
      }
      syncToneImageUI();
      updateTraceBudgetUI();
      requestRender();
    });
    $('chkToneVis')?.addEventListener('change', (e) => { state.toneImage.visible = e.target.checked; requestRender(); });
    $('rngToneOpacity')?.addEventListener('input', (e) => {
      state.toneImage.opacity = parseFloat(e.target.value) || 0.45;
      $('lblToneOpacity').textContent = `${Math.round(state.toneImage.opacity * 100)}%`;
      requestRender();
    });
    $('numToneOffX')?.addEventListener('change', (e) => {
      state.toneImage.offsetX = parseFloat(e.target.value) || 0;
      scheduleLiveTracePreview();
      requestRender();
    });
    $('numToneOffY')?.addEventListener('change', (e) => {
      state.toneImage.offsetY = parseFloat(e.target.value) || 0;
      scheduleLiveTracePreview();
      requestRender();
    });
    $('rngToneScale')?.addEventListener('input', (e) => {
      state.toneImage.scaleMult = parseFloat(e.target.value) || 1;
      $('lblToneScale').textContent = `${state.toneImage.scaleMult.toFixed(2)}x`;
      scheduleLiveTracePreview();
      requestRender();
    });
    syncToneImageUI();
    $('chkRefVis').addEventListener('change', (e) => { state.refImage.visible = e.target.checked; requestRender(); });
    $('chkRefEditOnCanvas').addEventListener('change', (e) => { state.refImage.editOnCanvas = e.target.checked; requestRender(); });
    $('rngRefOpacity').addEventListener('input', (e) => {
      state.refImage.opacity = parseFloat(e.target.value);
      $('lblRefOpacity').textContent = `${Math.round(state.refImage.opacity * 100)}%`;
      requestRender();
    });
    $('rngRefScale').addEventListener('input', (e) => {
      state.refImage.scale = parseFloat(e.target.value);
      $('numRefScale').value = state.refImage.scale;
      scheduleLiveTracePreview();
      requestRender();
    });
    $('numRefScale').addEventListener('change', (e) => {
      state.refImage.scale = Math.max(0.01, parseFloat(e.target.value) || 0.45);
      $('rngRefScale').value = Math.min(1.6, state.refImage.scale);
      scheduleLiveTracePreview();
      requestRender();
    });
    $('numRefX').addEventListener('change', (e) => {
      state.refImage.x = parseFloat(e.target.value) || 0;
      scheduleLiveTracePreview();
      requestRender();
    });
    $('numRefY').addEventListener('change', (e) => {
      state.refImage.y = parseFloat(e.target.value) || 0;
      scheduleLiveTracePreview();
      requestRender();
    });
    $('rngRefRot').addEventListener('input', (e) => {
      state.refImage.rotation = parseFloat(e.target.value) || 0;
      $('lblRefRot').textContent = `${state.refImage.rotation}°`;
      scheduleLiveTracePreview();
      requestRender();
    });
    $('btnRefReset').addEventListener('click', () => {
      state.refImage.x = 0; state.refImage.y = 0; state.refImage.rotation = 0; state.refImage.scale = 0.45;
      $('numRefX').value = '0'; $('numRefY').value = '0'; $('rngRefRot').value = '0'; $('lblRefRot').textContent = '0°';
      $('rngRefScale').value = '0.45'; $('numRefScale').value = '0.45';
      scheduleLiveTracePreview();
      requestRender();
    });
    $('btnRefFit').addEventListener('click', () => {
      state.refImage.x = 0; state.refImage.y = 0; state.refImage.rotation = 0; state.refImage.scale = 0.9;
      $('numRefX').value = '0'; $('numRefY').value = '0'; $('rngRefRot').value = '0'; $('lblRefRot').textContent = '0°';
      $('rngRefScale').value = '0.9'; $('numRefScale').value = '0.9';
      scheduleLiveTracePreview();
      requestRender();
    });

    // Auto-Trace Slider Listeners (with live preview updates)
    const FLATTEN_LABELS = ['Off', 'Soft', 'Medium', 'Strong', 'Heavy Cel'];

    function updateToneRampBar() {
      const bar = $('toneRampBar');
      if (!bar) return;
      const bands = parseInt($('selToneBands')?.value, 10) || 4;
      const pLight = Math.round(((parseInt($('rngToneThreshLight')?.value, 10) || 218) / 255) * 100);
      const pMid = Math.round(((parseInt($('rngToneThreshMid')?.value, 10) || 152) / 255) * 100);
      const pDark = Math.round(((parseInt($('rngToneThreshDark')?.value, 10) || 108) / 255) * 100);
      const pSolid = Math.round(((parseInt($('rngToneThreshSolid')?.value, 10) || 58) / 255) * 100);

      if (bands === 3) {
        bar.style.background = `linear-gradient(90deg, #0b0c0e 0%, #0b0c0e ${pSolid}%, #4a5364 ${pSolid}%, #4a5364 ${pLight}%, #eceff4 ${pLight}%, #eceff4 100%)`;
      } else if (bands === 5) {
        bar.style.background = `linear-gradient(90deg, #0b0c0e 0%, #0b0c0e ${pSolid}%, #2e3440 ${pSolid}%, #2e3440 ${pDark}%, #566073 ${pDark}%, #566073 ${pMid}%, #98a2b3 ${pMid}%, #98a2b3 ${pLight}%, #eceff4 ${pLight}%, #eceff4 100%)`;
      } else {
        bar.style.background = `linear-gradient(90deg, #0b0c0e 0%, #0b0c0e ${pSolid}%, #3c4352 ${pSolid}%, #3c4352 ${pMid}%, #8e97a8 ${pMid}%, #8e97a8 ${pLight}%, #eceff4 ${pLight}%, #eceff4 100%)`;
      }
    }

    function enforceToneThresholdOrder(changedId) {
      const bands = parseInt($('selToneBands')?.value, 10) || 4;
      let vLight = parseInt($('rngToneThreshLight')?.value, 10) || 218;
      let vMid = parseInt($('rngToneThreshMid')?.value, 10) || 152;
      let vDark = parseInt($('rngToneThreshDark')?.value, 10) || 108;
      let vSolid = parseInt($('rngToneThreshSolid')?.value, 10) || 58;
      const gap = 8;

      if (bands === 3) {
        if (changedId === 'rngToneThreshLight') vSolid = Math.min(vSolid, vLight - gap);
        else vLight = Math.max(vLight, vSolid + gap);
      } else if (bands === 4) {
        if (changedId === 'rngToneThreshLight') {
          vMid = Math.min(vMid, vLight - gap);
          vSolid = Math.min(vSolid, vMid - gap);
        } else if (changedId === 'rngToneThreshMid') {
          vLight = Math.max(vLight, vMid + gap);
          vSolid = Math.min(vSolid, vMid - gap);
        } else {
          vMid = Math.max(vMid, vSolid + gap);
          vLight = Math.max(vLight, vMid + gap);
        }
      } else {
        if (changedId === 'rngToneThreshLight') {
          vMid = Math.min(vMid, vLight - gap);
          vDark = Math.min(vDark, vMid - gap);
          vSolid = Math.min(vSolid, vDark - gap);
        } else if (changedId === 'rngToneThreshMid') {
          vLight = Math.max(vLight, vMid + gap);
          vDark = Math.min(vDark, vMid - gap);
          vSolid = Math.min(vSolid, vDark - gap);
        } else if (changedId === 'rngToneThreshDark') {
          vMid = Math.max(vMid, vDark + gap);
          vLight = Math.max(vLight, vMid + gap);
          vSolid = Math.min(vSolid, vDark - gap);
        } else {
          vDark = Math.max(vDark, vSolid + gap);
          vMid = Math.max(vMid, vDark + gap);
          vLight = Math.max(vLight, vMid + gap);
        }
      }

      if ($('rngToneThreshLight')) { $('rngToneThreshLight').value = String(vLight); $('lblToneThreshLight').textContent = String(vLight); }
      if ($('rngToneThreshMid')) { $('rngToneThreshMid').value = String(vMid); $('lblToneThreshMid').textContent = String(vMid); }
      if ($('rngToneThreshDark')) { $('rngToneThreshDark').value = String(vDark); $('lblToneThreshDark').textContent = String(vDark); }
      if ($('rngToneThreshSolid')) { $('rngToneThreshSolid').value = String(vSolid); $('lblToneThreshSolid').textContent = String(vSolid); }
      updateToneRampBar();
    }

    function updateTraceModeVisibility() {
      const m = $('selTraceMode').value;
      const mangaOutline = $('selMangaOutline')?.value || 'centerline';
      const effectiveMode = m === 'manga' ? mangaOutline : m;
      const isManga = m === 'manga';
      const isColorDots = m === 'colorDots';
      const resMode = $('selTraceResMode')?.value || 'custom';
      const bands = parseInt($('selToneBands')?.value, 10) || 4;
      const solidToneStyle = $('selToneSolidStyle')?.value || 'rotatedQuads';
      const clipOutlines = !!$('chkToneClipOutlines')?.checked;

      $('traceSolidRadRow').hidden = isColorDots || effectiveMode !== 'hybrid';
      $('traceSolidStyleRow').hidden = isColorDots || (effectiveMode !== 'hybrid' && effectiveMode !== 'marching');
      if ($('traceMangaControls')) $('traceMangaControls').hidden = !isManga;
      if ($('traceColorDotsControls')) $('traceColorDotsControls').hidden = !isColorDots;
      if ($('traceResSliderRow')) $('traceResSliderRow').hidden = isColorDots || resMode !== 'custom';
      if ($('traceResAutoRow')) $('traceResAutoRow').hidden = isColorDots || resMode === 'custom';

      document.querySelectorAll('.trace-outline-row').forEach((el) => {
        el.hidden = isColorDots || (isManga && mangaOutline === 'none');
      });
      document.querySelectorAll('.trace-mono-row, .trace-mono-chip').forEach((el) => {
        el.hidden = isColorDots;
      });

      if ($('toneThreshMidRow')) $('toneThreshMidRow').hidden = bands < 4;
      if ($('toneThreshDarkRow')) $('toneThreshDarkRow').hidden = bands < 5;
      if ($('toneSpaceMidRow')) $('toneSpaceMidRow').hidden = bands < 5;
      if ($('toneSpaceDenseRow')) $('toneSpaceDenseRow').hidden = bands < 4;
      if ($('toneOutlineMarginRow')) $('toneOutlineMarginRow').hidden = !clipOutlines || mangaOutline === 'none';
      if ($('toneSolidStripRow')) $('toneSolidStripRow').hidden = solidToneStyle !== 'rotatedQuads' && solidToneStyle !== 'mergedRects';

      updateToneRampBar();
      updateTraceBudgetUI();
    }
    updateTraceModeVisibility();

    const triggerTracePreviewUpdate = () => {
      $('chkTraceLivePreview').checked = true;
      scheduleLiveTracePreview();
    };

    $('selTraceMode').addEventListener('change', () => {
      if ($('selTraceMode').value !== 'colorDots') {
        stopColorDotsGeneration(false);
        state.tracePreview.texts = [];
        state.tracePreview.version++;
      }
      updateTraceModeVisibility();
      triggerTracePreviewUpdate();
    });
    $('selMangaOutline')?.addEventListener('change', () => {
      updateTraceModeVisibility();
      triggerTracePreviewUpdate();
    });
    $('selTraceResMode')?.addEventListener('change', () => {
      updateTraceModeVisibility();
      triggerTracePreviewUpdate();
    });
    $('selTraceOutput').addEventListener('change', triggerTracePreviewUpdate);
    $('selTraceSolidStyle').addEventListener('change', triggerTracePreviewUpdate);
    $('selTracePreviewStyle').addEventListener('change', triggerTracePreviewUpdate);
    $('chkTraceTrueWidth')?.addEventListener('change', () => {
      vectorCache.dirty = true;
      requestViewRender();
    });
    $('chkTraceReplace')?.addEventListener('change', updateTraceBudgetUI);
    $('rngTraceSens').addEventListener('input', (e) => {
      $('lblTraceSens').textContent = `${e.target.value}%`;
      triggerTracePreviewUpdate();
    });
    $('rngTraceContrast').addEventListener('input', (e) => {
      $('lblTraceContrast').textContent = `${parseFloat(e.target.value).toFixed(1)}x`;
      triggerTracePreviewUpdate();
    });
    $('rngTraceRes').addEventListener('input', (e) => {
      $('lblTraceRes').textContent = `${e.target.value}px`;
      triggerTracePreviewUpdate();
    });
    $('rngTraceSimplify').addEventListener('input', (e) => {
      $('lblTraceSimplify').textContent = `${parseFloat(e.target.value).toFixed(2)}px`;
      triggerTracePreviewUpdate();
    });
    $('rngTraceMinLen').addEventListener('input', (e) => {
      $('lblTraceMinLen').textContent = `${e.target.value}px`;
      triggerTracePreviewUpdate();
    });
    $('rngTraceSpur').addEventListener('input', (e) => {
      $('lblTraceSpur').textContent = `${e.target.value}px`;
      triggerTracePreviewUpdate();
    });
    $('rngTraceSolidRad').addEventListener('input', (e) => {
      $('lblTraceSolidRad').textContent = `${parseFloat(e.target.value).toFixed(1)}px`;
      triggerTracePreviewUpdate();
    });

    // Manga Tone & Hatching listeners
    $('selToneBands')?.addEventListener('change', () => {
      enforceToneThresholdOrder('rngToneThreshLight');
      updateTraceModeVisibility();
      triggerTracePreviewUpdate();
    });
    $('rngToneFlatten')?.addEventListener('input', (e) => {
      const idx = Math.max(0, Math.min(4, parseInt(e.target.value, 10) || 0));
      $('lblToneFlatten').textContent = FLATTEN_LABELS[idx] || String(idx);
      triggerTracePreviewUpdate();
    });
    $('rngToneCurve')?.addEventListener('input', (e) => {
      $('lblToneCurve').textContent = `${parseFloat(e.target.value).toFixed(2)}γ`;
      triggerTracePreviewUpdate();
    });
    for (const id of ['rngToneThreshLight', 'rngToneThreshMid', 'rngToneThreshDark', 'rngToneThreshSolid']) {
      $(id)?.addEventListener('input', () => {
        enforceToneThresholdOrder(id);
        triggerTracePreviewUpdate();
      });
    }
    $('rngToneAngle')?.addEventListener('input', (e) => {
      $('lblToneAngle').textContent = `${e.target.value}°`;
      triggerTracePreviewUpdate();
    });
    const bindPxSlider = (id, lblId) => {
      $(id)?.addEventListener('input', (e) => {
        $(lblId).textContent = `${parseFloat(e.target.value).toFixed(2).replace(/\.?0+$/, '')}px`;
        triggerTracePreviewUpdate();
      });
    };
    bindPxSlider('rngToneSpaceLight', 'lblToneSpaceLight');
    bindPxSlider('rngToneSpaceMid', 'lblToneSpaceMid');
    bindPxSlider('rngToneSpaceDense', 'lblToneSpaceDense');
    bindPxSlider('rngToneOutlineMargin', 'lblToneOutlineMargin');
    bindPxSlider('rngToneSolidStrip', 'lblToneSolidStrip');

    $('chkToneCrossHatch')?.addEventListener('change', triggerTracePreviewUpdate);
    $('chkToneClipOutlines')?.addEventListener('change', () => {
      updateTraceModeVisibility();
      triggerTracePreviewUpdate();
    });
    $('selToneSolidStyle')?.addEventListener('change', () => {
      updateTraceModeVisibility();
      triggerTracePreviewUpdate();
    });

    $('rngColorDotCount')?.addEventListener('input', (e) => {
      const v = parseInt(e.target.value, 10) || 8000;
      if ($('lblColorDotCount')) $('lblColorDotCount').textContent = `${v} dots`;
      if ($('selTraceMode')?.value === 'colorDots' && state.colorDots.fullElements.length > 0 && !state.colorDots.running) {
        applyColorDotsPreviewSlice();
      }
    });
    $('rngColorDotCount')?.addEventListener('change', (e) => {
      const v = parseInt(e.target.value, 10) || 8000;
      if ($('selTraceMode')?.value === 'colorDots' && getActiveRefImage() && v > state.colorDots.fullElements.length) {
        scheduleColorDotsRegen(80);
      }
    });
    $('rngColorDotDetail')?.addEventListener('input', (e) => {
      const v = parseFloat(e.target.value) || 3.0;
      if ($('lblColorDotDetail')) $('lblColorDotDetail').textContent = `${v.toFixed(1)}x`;
    });
    $('rngColorDotDetail')?.addEventListener('change', () => {
      if ($('selTraceMode')?.value === 'colorDots' && getActiveRefImage()) {
        scheduleColorDotsRegen(150);
      }
    });
    for (const cdOptId of ['selColorDotRes', 'chkColorDotClamp', 'chkColorDotAlpha']) {
      $(cdOptId)?.addEventListener('change', () => {
        if ($('selTraceMode')?.value === 'colorDots' && getActiveRefImage()) {
          scheduleColorDotsRegen(120);
        }
      });
    }
    $('btnColorDotsRun')?.addEventListener('click', () => {
      if (state.colorDots.running) stopColorDotsGeneration(false);
      else startColorDotsGeneration();
    });

    $('chkTraceLivePreview').addEventListener('change', () => {
      if ($('chkTraceLivePreview').checked) scheduleLiveTracePreview();
      requestRender();
    });
    $('chkTraceInvert').addEventListener('change', triggerTracePreviewUpdate);
    $('chkTraceWeldGaps').addEventListener('change', triggerTracePreviewUpdate);
    $('chkTraceCropMode').addEventListener('change', (e) => {
      state.traceCrop.editing = e.target.checked;
      if (state.traceCrop.editing && !getActiveRefImage()) {
        showToast('Load a Reference Image or Sample Art first', 'warn');
      } else if (state.traceCrop.editing) {
        showToast('Drag inside the canvas image to crop trace region');
      }
      requestRender();
    });
    $('btnTraceCropReset').addEventListener('click', () => {
      state.traceCrop.active = false;
      state.traceCrop.x0 = 0; state.traceCrop.y0 = 0; state.traceCrop.x1 = 1; state.traceCrop.y1 = 1;
      $('btnTraceCropReset').disabled = true;
      resetColorDotsRun();
      scheduleLiveTracePreview();
      requestRender();
    });
    $('btnAutoTrace').addEventListener('click', commitAutoTraceToDocument);
    $('btnUndoTrace').addEventListener('click', undoLastAutoTrace);

    // Layers controls
    $('chkExportBase').addEventListener('change', (e) => { state.options.exportBase = e.target.checked; });
    $('selOverlayMode').addEventListener('change', (e) => { state.options.overlayMode = e.target.value; });

    $('btnBakeStatic').addEventListener('click', () => {
      const tmpl = $('selStaticTemplate').value;
      const prevPreset = state.doc.header.crosshairPreset;
      if (tmpl === 'ariete') state.doc.header.crosshairPreset = 'ariete';
      else if (tmpl === 'standard') state.doc.header.crosshairPreset = '';
      BlkParser.synthesizeStaticSightGeometry(state.doc, 'base');
      state.doc.header.crosshairPreset = prevPreset;
      pushHistory();
      requestRender();
      showToast('Baked static crosshair & sight elements into Base Layer');
    });

    $('btnBaseVis').addEventListener('click', () => {
      state.layers.base.visible = !state.layers.base.visible;
      $('btnBaseVis').classList.toggle('active', state.layers.base.visible);
      $('btnBaseVis').setAttribute('aria-pressed', String(state.layers.base.visible));
      updateMotionLegend();
      updateLayerLegend();
      requestRender();
    });
    $('btnBaseLock').addEventListener('click', () => {
      state.layers.base.locked = !state.layers.base.locked;
      $('btnBaseLock').classList.toggle('active', state.layers.base.locked);
      $('btnBaseLock').setAttribute('aria-pressed', String(state.layers.base.locked));
      if (state.layers.base.locked) {
        for (const { item } of getSelectedEntries()) {
          if (item.layer === 'base') state.selection.delete(item.id);
        }
      }
      invalidateSelectionCache(true);
      updateSelectionUI();
      requestViewRender();
    });
    $('btnDrawVis').addEventListener('click', () => {
      state.layers.draw.visible = !state.layers.draw.visible;
      $('btnDrawVis').classList.toggle('active', state.layers.draw.visible);
      $('btnDrawVis').setAttribute('aria-pressed', String(state.layers.draw.visible));
      updateMotionLegend();
      updateLayerLegend();
      requestRender();
    });
    $('btnDrawLock').addEventListener('click', () => {
      state.layers.draw.locked = !state.layers.draw.locked;
      $('btnDrawLock').classList.toggle('active', state.layers.draw.locked);
      $('btnDrawLock').setAttribute('aria-pressed', String(state.layers.draw.locked));
      if (state.layers.draw.locked) {
        for (const { item } of getSelectedEntries()) {
          if (item.layer !== 'base') state.selection.delete(item.id);
        }
      }
      invalidateSelectionCache(true);
      updateSelectionUI();
      requestViewRender();
    });

    $('btnBaseTransform').addEventListener('click', () => {
      if (isLayerLocked('base')) {
        showToast('Base Layer is locked', 'warn');
        return;
      }
      const dx = parseFloat($('numBaseShiftX').value) || 0;
      const dy = parseFloat($('numBaseShiftY').value) || 0;
      const sc = parseFloat($('numBaseScale').value) || 1;
      const baseEntries = allShapes().filter(({ item }) => item.layer === 'base');
      if (baseEntries.length === 0) return;

      const b = getEntriesBoundsCanvas(baseEntries);
      if (sc !== 1 && b) transformShapes(baseEntries, b.cx, b.cy, sc, sc, 0);
      if (dx !== 0 || dy !== 0) translateEntries(baseEntries, dx, dy);
      $('numBaseShiftX').value = '0';
      $('numBaseShiftY').value = '0';
      $('numBaseScale').value = '1';
      pushHistory();
      requestRender();
    });

    const flipLayer = (layerName, axis) => {
      if (isLayerLocked(layerName)) {
        showToast(`${layerName === 'base' ? 'Base' : 'Drawn'} Layer is locked`, 'warn');
        return;
      }
      const entries = allShapes().filter(({ item }) => item.layer === layerName);
      const b = getEntriesBoundsCanvas(entries);
      if (!entries.length || !b) return;
      transformShapes(entries, b.cx, b.cy, axis === 'h' ? -1 : 1, axis === 'v' ? -1 : 1, 0);
      pushHistory();
      requestRender();
    };
    $('btnBaseFlipH').addEventListener('click', () => flipLayer('base', 'h'));
    $('btnBaseFlipV').addEventListener('click', () => flipLayer('base', 'v'));
    $('btnBaseCenter').addEventListener('click', () => centerEntriesAtOrigin(allShapes().filter(({ item }) => item.layer === 'base')));
    $('btnDrawCenter').addEventListener('click', () => centerEntriesAtOrigin(allShapes().filter(({ item }) => item.layer === 'draw')));

    const clearLayer = (layerName) => {
      state.doc.lines = state.doc.lines.filter((s) => s.layer !== layerName);
      state.doc.quads = state.doc.quads.filter((s) => s.layer !== layerName);
      state.doc.circles = state.doc.circles.filter((s) => s.layer !== layerName);
      state.doc.texts = state.doc.texts.filter((s) => s.layer !== layerName);
      state.selection.clear();
      pushHistory();
      updateSelectionUI();
      requestRender();
    };
    $('btnClearBase').addEventListener('click', () => clearLayer('base'));
    $('btnClearDraw').addEventListener('click', () => clearLayer('draw'));

    $('btnMergeToBase').addEventListener('click', () => {
      for (const { item } of allShapes()) item.layer = 'base';
      pushHistory();
      updateSelectionUI();
      requestRender();
      showToast('Merged all Drawn shapes into Base Layer');
    });

    // Sight Complexity & Interactive Optimizer (with Detail Kept slider & Undo Optimize)
    const runGlobalOptimize = (commitHistory, showNotification) => {
      if (!state.optimizerBaseline) {
        if (state.doc.lines.length < 2 && state.doc.quads.length < 2) return;
        state.optimizerBaseline = {
          lines: state.doc.lines.map((l) => ({ ...l })),
          quads: state.doc.quads.map((q) => ({
            ...q,
            tl: { ...q.tl },
            tr: { ...q.tr },
            br: { ...q.br },
            bl: { ...q.bl }
          }))
        };
      }
      const detailPct = parseFloat($('rngOptDetail').value) || 75;
      const allowWeld = $('chkOptWeld').checked;
      const optQuads = $('chkOptQuads').checked;

      const baseLines = state.optimizerBaseline.lines;
      const baseQuads = state.optimizerBaseline.quads;

      state.doc.lines = optimizeLinesCollection(baseLines, detailPct, allowWeld);
      state.doc.quads = optQuads
        ? optimizeQuadsCollection(baseQuads, detailPct)
        : baseQuads.map((q) => ({ ...q, tl: { ...q.tl }, tr: { ...q.tr }, br: { ...q.br }, bl: { ...q.bl } }));

      state.selection.clear();
      $('btnUndoOptimize').disabled = false;
      if (commitHistory) pushHistory({ keepGlobalOpt: true });
      else updateStatsUI();
      updateSelectionUI();
      requestRender();

      if (showNotification) {
        const savedL = baseLines.length - state.doc.lines.length;
        const savedQ = baseQuads.length - state.doc.quads.length;
        showToast(
          `Optimized at ${detailPct}% detail: Lines ${baseLines.length} → ${state.doc.lines.length} (-${savedL})` +
            (optQuads && baseQuads.length ? `, Quads ${baseQuads.length} → ${state.doc.quads.length} (-${savedQ})` : '')
        );
      }
    };

    $('rngOptDetail').addEventListener('input', (e) => {
      $('lblOptDetail').textContent = `${e.target.value}%`;
      if (state.optimizerBaseline) {
        runGlobalOptimize(false, false);
      }
    });
    $('rngOptDetail').addEventListener('change', () => {
      if (state.optimizerBaseline) {
        runGlobalOptimize(true, true);
      }
    });
    $('chkOptWeld').addEventListener('change', () => {
      if (state.optimizerBaseline) runGlobalOptimize(true, true);
    });
    $('chkOptQuads').addEventListener('change', () => {
      if (state.optimizerBaseline) runGlobalOptimize(true, true);
    });
    $('btnOptimizeAll').addEventListener('click', async () => {
      const count = state.doc.lines.length + state.doc.quads.length;
      if (count > 400) {
        showTaskProgress('Optimizing Sight...', `Simplifying ${count} primitives...`, null);
        try {
          await nextPaintFrame();
          runGlobalOptimize(true, true);
        } finally {
          hideTaskProgress();
        }
      } else {
        runGlobalOptimize(true, true);
      }
    });
    $('btnUndoOptimize').addEventListener('click', () => {
      if (!state.optimizerBaseline) return;
      state.doc.lines = state.optimizerBaseline.lines.map((l) => ({ ...l }));
      state.doc.quads = state.optimizerBaseline.quads.map((q) => ({
        ...q,
        tl: { ...q.tl },
        tr: { ...q.tr },
        br: { ...q.br },
        bl: { ...q.bl }
      }));
      state.optimizerBaseline = null;
      $('btnUndoOptimize').disabled = true;
      state.selection.clear();
      pushHistory();
      updateSelectionUI();
      requestRender();
      showToast('Restored original un-optimized sight geometry');
    });

    // Selection Inspector CAD controls
    $('btnSelToDraw').addEventListener('click', () => {
      for (const { item } of getSelectedEntries()) item.layer = 'draw';
      pushHistory();
      updateSelectionUI();
      requestRender();
    });
    $('btnSelToBase').addEventListener('click', () => {
      for (const { item } of getSelectedEntries()) item.layer = 'base';
      pushHistory();
      updateSelectionUI();
      requestRender();
    });
    $('btnSelCenterOrigin').addEventListener('click', () => centerEntriesAtOrigin(getSelectedEntries()));
    $('btnSelMirrorX').addEventListener('click', () => mirrorCloneSelected('x'));
    $('btnSelMirrorY').addEventListener('click', () => mirrorCloneSelected('y'));
    $('btnSelTransferX')?.addEventListener('click', () => transferSelectedAcrossAxis('x'));
    $('btnSelTransferY')?.addEventListener('click', () => transferSelectedAcrossAxis('y'));
    $('btnRadialClone').addEventListener('click', radialCloneSelected);
    $('btnSelectConnected').addEventListener('click', selectConnectedChainFromSelection);

    $('rngSelTextAlpha')?.addEventListener('input', (e) => {
      if ($('lblSelTextAlpha')) $('lblSelTextAlpha').textContent = formatAlphaPct(e.target.value);
    });
    $('btnSelTextColorApply')?.addEventListener('click', () => {
      const rgb = hexToRgb($('colSelTextColor')?.value || '#34d399');
      const a = parseInt($('rngSelTextAlpha')?.value, 10);
      const col = { r: rgb.r, g: rgb.g, b: rgb.b, a: Number.isFinite(a) ? a : 255 };
      let changed = 0;
      for (const { kind, item } of getSelectedEntries()) {
        if (kind !== 'text' || isLayerLocked(item.layer)) continue;
        item.color = { ...col };
        item.highlight = false;
        changed++;
      }
      if (!changed) return;
      pushHistory();
      updateSelectionUI();
      requestRender();
      showToast(`Applied custom RGBA color to ${changed} text element(s)`);
    });
    $('btnSelTextColorClear')?.addEventListener('click', () => {
      let changed = 0;
      for (const { kind, item } of getSelectedEntries()) {
        if (kind !== 'text' || isLayerLocked(item.layer)) continue;
        if (item.color) {
          item.color = null;
          changed++;
        }
      }
      if (!changed) return;
      pushHistory();
      updateSelectionUI();
      requestRender();
      showToast(`Cleared custom color on ${changed} text element(s)`);
    });
    $('btnSelTextFront')?.addEventListener('click', () => reorderSelectedTexts('front'));
    $('btnSelTextForward')?.addEventListener('click', () => reorderSelectedTexts('forward'));
    $('btnSelTextBackward')?.addEventListener('click', () => reorderSelectedTexts('backward'));
    $('btnSelTextBack')?.addEventListener('click', () => reorderSelectedTexts('back'));

    const runSelectionOptimize = (commitHistory, showNotification) => {
      inSelOptimize = true;
      try {
        if (!state.selOptimizerBaseline) {
          const selLines = state.doc.lines.filter((l) => state.selection.has(l.id) && !isLayerLocked(l.layer));
          if (selLines.length < 2) {
            if (showNotification) showToast('Select at least 2 unlocked lines to simplify', 'warn');
            return;
          }
          const otherLines = state.doc.lines.filter((l) => !state.selection.has(l.id) || isLayerLocked(l.layer));
          state.selOptimizerBaseline = {
            selLines: selLines.map((l) => ({ ...l })),
            otherLines: otherLines.map((l) => ({ ...l }))
          };
        }
        const detailPct = parseFloat($('rngSelOptDetail').value) || 75;
        const baseSel = state.selOptimizerBaseline.selLines;
        const other = state.selOptimizerBaseline.otherLines.map((l) => ({ ...l }));
        const optimized = optimizeLinesCollection(baseSel, detailPct, true);
        state.doc.lines = other.concat(optimized);
        state.selection = new Set(optimized.map((l) => l.id));
        $('btnUndoSelOptimize').disabled = false;
        if (commitHistory) pushHistory({ keepSelOpt: true });
        else updateStatsUI();
        updateSelectionUI();
        requestRender();
        if (showNotification) {
          showToast(`Simplified selected lines (${detailPct}% detail): ${baseSel.length} → ${optimized.length}`);
        }
      } finally {
        inSelOptimize = false;
      }
    };

    $('rngSelOptDetail').addEventListener('input', (e) => {
      $('lblSelOptDetail').textContent = `${e.target.value}%`;
      if (state.selOptimizerBaseline) runSelectionOptimize(false, false);
    });
    $('rngSelOptDetail').addEventListener('change', () => {
      if (state.selOptimizerBaseline) runSelectionOptimize(true, true);
    });
    $('btnSimplifySelected').addEventListener('click', () => {
      state.selOptimizerBaseline = null;
      runSelectionOptimize(true, true);
    });
    $('btnUndoSelOptimize').addEventListener('click', () => {
      if (!state.selOptimizerBaseline) return;
      const restored = state.selOptimizerBaseline.selLines.map((l) => ({ ...l }));
      const other = state.selOptimizerBaseline.otherLines.map((l) => ({ ...l }));
      state.doc.lines = other.concat(restored);
      state.selection = new Set(restored.map((l) => l.id));
      state.selOptimizerBaseline = null;
      $('btnUndoSelOptimize').disabled = true;
      pushHistory();
      updateSelectionUI();
      requestRender();
      showToast('Restored un-simplified selection');
    });
    $('btnSmoothSelected').addEventListener('click', smoothSelectedLines);
    $('btnWeldSelected').addEventListener('click', weldSelectedLineGaps);
    $('btnLinesToQuads').addEventListener('click', convertSelectedLinesToQuads);
    $('btnQuadsToLines').addEventListener('click', convertSelectedQuadsToLines);

    const clearItemRadialProps = (item) => {
      item.moveRadial = false;
      delete item.radialMoveSpeed;
      const hasAngle = Number.isFinite(item.radialAngle) && Math.abs(item.radialAngle) > 1e-6;
      if (!hasAngle) {
        delete item.radialAngle;
        delete item.radialCenter;
      }
    };

    $('chkSelMove').addEventListener('change', (e) => {
      const checked = e.target.checked;
      let changed = false;
      for (const { item } of getSelectedEntries()) {
        if (isLayerLocked(item.layer)) continue;
        item.move = checked;
        if (checked) clearItemRadialProps(item);
        changed = true;
      }
      if (!changed) {
        updateSelectionUI();
        return;
      }
      pushHistory();
      syncRadialPanelUIFromDoc();
      updateSelectionUI();
      updateMotionLegend();
      requestRender();
    });
    $('chkSelThousandth').addEventListener('change', (e) => {
      const nextTh = e.target.checked;
      const milScale = getActiveMilUnitScale();
      const convVal = (v, oldTh) => fromCanvasUnit(toCanvasUnit(v, oldTh, milScale), nextTh, milScale);
      let changed = false;
      for (const { kind, item } of getSelectedEntries()) {
        if (isLayerLocked(item.layer)) continue;
        const oldTh = !!item.thousandth;
        if (oldTh !== nextTh) {
          if (kind === 'line') {
            item.x1 = convVal(item.x1, oldTh);
            item.y1 = convVal(item.y1, oldTh);
            item.x2 = convVal(item.x2, oldTh);
            item.y2 = convVal(item.y2, oldTh);
          } else if (kind === 'quad') {
            for (const k of ['tl', 'tr', 'br', 'bl']) {
              item[k].x = convVal(item[k].x, oldTh);
              item[k].y = convVal(item[k].y, oldTh);
            }
          } else if (kind === 'circle') {
            item.x = convVal(item.x, oldTh);
            item.y = convVal(item.y, oldTh);
            item.diameter = convVal(item.diameter, oldTh);
          } else if (kind === 'text') {
            item.x = convVal(item.x, oldTh);
            item.y = convVal(item.y, oldTh);
          }
          if (Array.isArray(item.radialCenter) && item.radialCenter.length >= 2) {
            item.radialCenter = [convVal(item.radialCenter[0], oldTh), convVal(item.radialCenter[1], oldTh)];
          }
          if (Array.isArray(item.centerPos) && item.centerPos.length >= 2) {
            item.centerPos = [convVal(item.centerPos[0], oldTh), convVal(item.centerPos[1], oldTh)];
          }
          item.thousandth = nextTh;
          changed = true;
        }
      }
      if (!changed) {
        updateSelectionUI();
        return;
      }
      pushHistory();
      updateSelectionUI();
      requestRender();
    });
    if ($('chkSelHighlight')) {
      $('chkSelHighlight').addEventListener('change', (e) => {
        const checked = e.target.checked;
        let changed = false;
        for (const { item } of getSelectedEntries()) {
          if (isLayerLocked(item.layer)) continue;
          item.highlight = checked;
          changed = true;
        }
        if (!changed) {
          updateSelectionUI();
          return;
        }
        pushHistory();
        updateSelectionUI();
        requestRender();
      });
    }
    $('btnSelMoveApply').addEventListener('click', () => {
      const dx = parseFloat($('numSelDx').value) || 0;
      const dy = parseFloat($('numSelDy').value) || 0;
      if (dx !== 0 || dy !== 0) {
        translateSelected(dx, dy);
        pushHistory();
        updateSelectionUI();
        requestRender();
      }
    });
    $('btnSelTransformApply').addEventListener('click', () => {
      const sc = parseFloat($('numSelScale').value) || 1;
      const rot = parseFloat($('numSelRot').value) || 0;
      const bounds = getSelectionBoundsCanvas();
      const entries = getSelectedEntries().filter(({ item }) => !isLayerLocked(item.layer));
      if (!bounds || !entries.length) return;
      transformShapes(entries, bounds.cx, bounds.cy, sc, sc, (rot * Math.PI) / 180);
      $('numSelScale').value = '1';
      $('numSelRot').value = '0';
      pushHistory();
      updateSelectionUI();
      requestRender();
    });

    // Global Sight Settings
    const bindHeaderToggle = (elId, key) => {
      $(elId).addEventListener('change', (e) => {
        state.doc.header[key] = e.target.checked;
        state.doc.modifiedHeaderKeys.add(key);
        pushHistory();
        requestRender();
      });
    };
    bindHeaderToggle('chkCentralVert', 'drawCentralLineVert');
    bindHeaderToggle('chkCentralHorz', 'drawCentralLineHorz');
    bindHeaderToggle('chkSightMask', 'drawSightMask');
    bindHeaderToggle('chkSmoothEdge', 'useSmoothEdge');
    if ($('chkDistCorr')) bindHeaderToggle('chkDistCorr', 'drawDistanceCorrection');
    if ($('chkApplyCorrGun')) {
      $('chkApplyCorrGun').addEventListener('change', (e) => {
        state.doc.header.applyCorrectionToGun = e.target.checked;
        state.doc.modifiedHeaderKeys.add('applyCorrectionToGun');
        if ($('chkRadialApplyGun')) $('chkRadialApplyGun').checked = e.target.checked;
        pushHistory();
        requestRender();
      });
    }

    if ($('selThousandthMode')) {
      $('selThousandthMode').addEventListener('change', (e) => {
        state.doc.header.thousandthMode = e.target.value || 'ussr';
        state.doc.modifiedHeaderKeys.add('thousandthMode');
        if (typeof updateBallisticGenPreviewSummary === 'function') updateBallisticGenPreviewSummary();
        pushHistory();
        requestRender();
      });
    }

    const bindMatchExpToggle = (elId, propKey) => {
      const el = $(elId);
      if (!el) return;
      el.addEventListener('change', (e) => {
        if (!state.doc.header.matchExpClass) {
          state.doc.header.matchExpClass = { exp_tank: true, exp_heavy_tank: true, exp_tank_destroyer: true, exp_SPAA: true };
        }
        state.doc.header.matchExpClass[propKey] = e.target.checked;
        state.doc.modifiedHeaderKeys.add('matchExpClass');
        pushHistory();
      });
    };
    bindMatchExpToggle('chkExpTank', 'exp_tank');
    bindMatchExpToggle('chkExpHeavy', 'exp_heavy_tank');
    bindMatchExpToggle('chkExpTD', 'exp_tank_destroyer');
    bindMatchExpToggle('chkExpSPAA', 'exp_SPAA');

    $('numLineMult').addEventListener('change', (e) => {
      state.doc.header.lineSizeMult = Math.max(0.1, parseFloat(e.target.value) || 1);
      state.doc.modifiedHeaderKeys.add('lineSizeMult');
      pushHistory();
      requestRender();
    });
    $('numFontMult').addEventListener('change', (e) => {
      state.doc.header.fontSizeMult = Math.max(0.1, parseFloat(e.target.value) || 1);
      state.doc.modifiedHeaderKeys.add('fontSizeMult');
      pushHistory();
      requestRender();
    });
    const updateColor = (key, hexEl, alphaEl, targetPreviewMode) => {
      const rgb = hexToRgb($(hexEl).value);
      const a = parseInt($(alphaEl).value, 10);
      state.doc.header[key] = { r: rgb.r, g: rgb.g, b: rgb.b, a: Number.isFinite(a) ? a : 255 };
      state.doc.modifiedHeaderKeys.add(key);
      if (targetPreviewMode && state.previewMode !== targetPreviewMode && state.previewMode !== 'motion') {
        state.previewMode = targetPreviewMode;
        state.hudEditor.colorMode = targetPreviewMode;
      }
      syncAllColorIndicatorsUI();
      updateMotionLegend();
      updateLayerLegend();
      requestRender();
    };
    const bindColorPair = (hexId, alphaId, key, targetPreviewMode) => {
      if (!$(hexId) || !$(alphaId)) return;
      $(hexId).addEventListener('input', () => updateColor(key, hexId, alphaId, targetPreviewMode));
      $(alphaId).addEventListener('input', () => updateColor(key, hexId, alphaId, targetPreviewMode));
      $(hexId).addEventListener('change', () => pushHistory());
      $(alphaId).addEventListener('change', () => pushHistory());
    };
    bindColorPair('colCrosshair', 'rngCrosshairAlpha', 'crosshairColor', 'day');
    bindColorPair('colLight', 'rngLightAlpha', 'crosshairLightColor', 'light');
    bindColorPair('colNv', 'rngNvAlpha', 'crosshairNvColor', 'nvg');
    bindColorPair('colThermal', 'rngThermalAlpha', 'crosshairThermalColor', 'thermal');
    bindColorPair('colRfBar1', 'rngRfBar1Alpha', 'rangefinderProgressBarColor1', null);
    bindColorPair('colRfBar2', 'rngRfBar2Alpha', 'rangefinderProgressBarColor2', null);
    bindColorPair('colHudRetDay', 'rngHudRetDayAlpha', 'crosshairColor', 'day');
    bindColorPair('colHudRetLight', 'rngHudRetLightAlpha', 'crosshairLightColor', 'light');
    bindColorPair('colHudRetNv', 'rngHudRetNvAlpha', 'crosshairNvColor', 'nvg');
    bindColorPair('colHudRetThermal', 'rngHudRetThermalAlpha', 'crosshairThermalColor', 'thermal');

    if ($('chkRfUseThousandth')) bindHeaderToggle('chkRfUseThousandth', 'rangefinderUseThousandth');
    if ($('chkDrawAddLines')) bindHeaderToggle('chkDrawAddLines', 'drawAdditionalLines');

    const bindHeaderNum = (elId, key, opts = {}) => {
      const el = $(elId);
      if (!el) return;
      el.addEventListener('change', (e) => {
        let val = parseFloat(e.target.value);
        if (!Number.isFinite(val)) val = opts.fallback ?? 0;
        if (opts.min !== undefined) val = Math.max(opts.min, val);
        if (opts.max !== undefined) val = Math.min(opts.max, val);
        state.doc.header[key] = val;
        state.doc.modifiedHeaderKeys.add(key);
        e.target.value = String(val);
        pushHistory();
        requestRender();
      });
    };
    const bindHeaderVec2 = (elId, key, idx, fallbackPair, opts = {}) => {
      const el = $(elId);
      if (!el) return;
      el.addEventListener('change', (e) => {
        const cur = Array.isArray(state.doc.header[key]) && state.doc.header[key].length >= 2
          ? [...state.doc.header[key]]
          : [...fallbackPair];
        let val = parseFloat(e.target.value);
        if (!Number.isFinite(val)) val = fallbackPair[idx];
        if (opts.min !== undefined) val = Math.max(opts.min, val);
        if (opts.max !== undefined) val = Math.min(opts.max, val);
        cur[idx] = val;
        state.doc.header[key] = cur;
        state.doc.modifiedHeaderKeys.add(key);
        e.target.value = String(val);
        pushHistory();
        requestRender();
      });
    };

    bindHeaderNum('numRfOffsetX', 'rangefinderHorizontalOffset', { fallback: 5 });
    bindHeaderNum('numRfOffsetY', 'rangefinderVerticalOffset', { fallback: 0.1 });
    bindHeaderNum('numRfTextScale', 'rangefinderTextScale', { fallback: 0.7, min: 0.1, max: 5 });
    bindHeaderVec2('numDetectAllyX', 'detectAllyOffset', 0, [4, 0.05]);
    bindHeaderVec2('numDetectAllyY', 'detectAllyOffset', 1, [4, 0.05]);
    bindHeaderNum('numDetectAllyScale', 'detectAllyTextScale', { fallback: 0.7, min: 0.1, max: 5 });
    bindHeaderVec2('numDistCorrX', 'distanceCorrectionPos', 0, [-0.26, -0.05]);
    bindHeaderVec2('numDistCorrY', 'distanceCorrectionPos', 1, [-0.26, -0.05]);
    bindHeaderVec2('numHorVertMaj', 'crosshairHorVertSize', 0, [3, 2], { min: 0 });
    bindHeaderVec2('numHorVertMin', 'crosshairHorVertSize', 1, [3, 2], { min: 0 });
    bindHeaderVec2('numDistMainA', 'crosshairDistHorSizeMain', 0, [0.03, 0.02], { min: 0 });
    bindHeaderVec2('numDistMainB', 'crosshairDistHorSizeMain', 1, [0.03, 0.02], { min: 0 });
    bindHeaderVec2('numDistAddA', 'crosshairDistHorSizeAdditional', 0, [0.005, 0.003], { min: 0 });
    bindHeaderVec2('numDistAddB', 'crosshairDistHorSizeAdditional', 1, [0.005, 0.003], { min: 0 });

    if ($('numGlobalDistOffset')) {
      $('numGlobalDistOffset').addEventListener('change', (e) => {
        const val = parseInt(e.target.value, 10) || 0;
        state.doc.header.shotDistScaleOffset = val;
        state.doc.modifiedHeaderKeys.add('shotDistScaleOffset');
        if ($('numShotDistOffset')) $('numShotDistOffset').value = String(val);
        pushHistory();
        requestRender();
      });
    }
    $('btnGenSplitAxisH')?.addEventListener('click', () => generateSplitAxis('h'));
    $('btnGenSplitAxisV')?.addEventListener('click', () => generateSplitAxis('v'));

    // Raw .blk Modal
    let suppressRawCopyWarn = false;

    $('btnViewCode').addEventListener('click', () => {
      const totalPrimitives = state.doc.lines.length + state.doc.quads.length + state.doc.circles.length + state.doc.texts.length;
      if ($('selRawModalTarget')) {
        $('selRawModalTarget').value =
          (state.doc.docType === 'hud_preset' && totalPrimitives === 0 && getUndrawnLoadedImages().length === 0)
            ? 'hud_preset'
            : 'sight';
      }
      refreshRawCodeModal();
      $('codeModal').hidden = false;
    });
    $('btnRawCodeAutoDraw')?.addEventListener('click', async () => {
      const committed = await commitAutoTraceToDocument();
      if (committed) refreshRawCodeModal();
    });
    $('selRawModalTarget')?.addEventListener('change', refreshRawCodeModal);
    $('btnCloseModal').addEventListener('click', () => { $('codeModal').hidden = true; });
    $('codeModal').addEventListener('click', (e) => {
      if (e.target === $('codeModal')) $('codeModal').hidden = true;
    });
    $('btnCopyBlk').addEventListener('click', async () => {
      const targetFmt = $('selRawModalTarget')?.value || 'sight';
      if (targetFmt !== 'hud_preset') {
        const check = await confirmUndrawnImagesBeforeAction('Copy');
        if (!check.proceed) return;
        if (check.autoDrew) refreshRawCodeModal();
      }
      try {
        await navigator.clipboard.writeText($('rawBlkTextarea').value);
        showToast('Copied .blk source to clipboard');
      } catch {
        $('rawBlkTextarea').focus();
        $('rawBlkTextarea').select();
        let ok = false;
        suppressRawCopyWarn = true;
        try {
          ok = document.execCommand('copy');
        } catch {
          ok = false;
        } finally {
          suppressRawCopyWarn = false;
        }
        if (ok) {
          showToast('Copied .blk source to clipboard');
        } else {
          showToast('Auto-draw complete. Click "Copy to Clipboard" again (or press Ctrl+C) to copy.', 'warn');
        }
      }
    });
    $('rawBlkTextarea')?.addEventListener('copy', () => {
      if (suppressRawCopyWarn) return;
      const targetFmt = $('selRawModalTarget')?.value || 'sight';
      if (targetFmt !== 'hud_preset' && getUndrawnLoadedImages().length > 0) {
        showToast('Heads up: loaded reference image(s) have not been Auto-Drawn to the reticle yet.', 'warn');
      }
    });
    $('btnModalDownload').addEventListener('click', async () => {
      const targetFmt = $('selRawModalTarget')?.value || 'sight';
      if (targetFmt !== 'hud_preset') {
        const check = await confirmUndrawnImagesBeforeAction('Download');
        if (!check.proceed) return;
        if (check.autoDrew) refreshRawCodeModal();
      }
      const names = getExportFileNames(state.fileName);
      const outName = targetFmt === 'hud_preset' ? names.presetFile : names.reticleFile;
      downloadTextFile(outName, $('rawBlkTextarea').value);
      showToast(`Downloaded ${outName}`);
      maybeShowPostSaveModal(`Downloaded ${outName}`);
    });
    $('btnModalDownloadBoth')?.addEventListener('click', () => {
      saveBlkFile('both');
    });
    $('btnApplyRawBlk').addEventListener('click', () => {
      loadBlkDocument($('rawBlkTextarea').value, state.fileName, false);
      $('codeModal').hidden = true;
    });

    // Quick Guide Modal
    if ($('btnOpenGuide') && $('guideModal')) {
      $('btnOpenGuide').addEventListener('click', () => {
        $('guideModal').hidden = false;
      });
      if ($('btnCloseGuide')) {
        $('btnCloseGuide').addEventListener('click', () => { $('guideModal').hidden = true; });
      }
      if ($('btnGuideDone')) {
        $('btnGuideDone').addEventListener('click', () => { $('guideModal').hidden = true; });
      }
      $('guideModal').addEventListener('click', (e) => {
        if (e.target === $('guideModal')) $('guideModal').hidden = true;
      });
    }

    // Post-Save Image Quality Tips & GitHub Star Modal
    if ($('postSaveModal')) {
      $('chkHidePostSaveModal')?.addEventListener('change', (e) => {
        setPostSaveModalHidden(!!e.target.checked);
      });
      $('btnClosePostSaveModal')?.addEventListener('click', closePostSaveModal);
      $('btnPostSaveDone')?.addEventListener('click', closePostSaveModal);
      $('postSaveModal').addEventListener('click', (e) => {
        if (e.target === $('postSaveModal')) closePostSaveModal();
      });
      $('btnPostSaveOpenGuide')?.addEventListener('click', () => {
        closePostSaveModal();
        if ($('codeModal') && !$('codeModal').hidden) {
          $('codeModal').hidden = true;
        }
        if ($('guideModal')) {
          $('guideModal').hidden = false;
          const acc = $('guideImageQualityAccordion');
          if (acc) {
            acc.open = true;
            requestAnimationFrame(() => {
              acc.scrollIntoView({ behavior: 'smooth', block: 'start' });
            });
          }
        }
      });
    }

    // Background polling for sights/ folder changes (every 2.5s and on window focus)
    const isLocalHost =
      window.location.protocol === 'file:' ||
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1';

    setInterval(() => {
      if (isLocalHost) hotReloadPresetsJs(false);
      if (state.sightsDirHandle) scanLinkedSightsDirHandle(true);
    }, 2500);

    window.addEventListener('focus', () => {
      if (isLocalHost) hotReloadPresetsJs(false);
      if (state.sightsDirHandle) scanLinkedSightsDirHandle(true);
    });
  }

  // =========================================================================
  // Circular Rangefinder Builder & Range Simulation Preview Engine
  // =========================================================================
  function docHasRadialFeatures() {
    const h = state.doc?.header;
    if (h?.radial) return true;
    if ((state.doc?.ballistics || []).some((b) => b.radial)) return true;
    const d = state.doc;
    const hasRad = (arr) => {
      for (let i = 0, len = arr.length; i < len; i++) if (arr[i].moveRadial) return true;
      return false;
    };
    return hasRad(d.quads) || hasRad(d.lines) || hasRad(d.circles) || hasRad(d.texts);
  }

  function getActiveRadialConfig() {
    if (state.radialTarget && state.radialTarget.startsWith('bullet:')) {
      const idx = parseInt(state.radialTarget.split(':')[1], 10);
      const b = state.doc.ballistics?.[idx];
      if (b) return { cfg: b, isBullet: true, bulletIdx: idx };
    }
    state.radialTarget = 'main';
    return { cfg: state.doc.header, isBullet: false, bulletIdx: -1 };
  }

  function rebuildRadialTargetDropdown() {
    const sel = $('selRadialScaleTarget');
    if (!sel) return;
    const prev = state.radialTarget || 'main';
    sel.innerHTML = '';
    const mainOpt = document.createElement('option');
    mainOpt.value = 'main';
    mainOpt.textContent = 'Main Scale (crosshair_distances)';
    sel.appendChild(mainOpt);

    const bullets = state.doc.ballistics || [];
    bullets.forEach((b, idx) => {
      const opt = document.createElement('option');
      opt.value = `bullet:${idx}`;
      opt.textContent = `Bullet #${idx + 1}: ${b.bulletType || 'shell'} (${Math.round(b.speed || 900)} m/s)`;
      sel.appendChild(opt);
    });

    if (prev.startsWith('bullet:') && bullets[parseInt(prev.split(':')[1], 10)]) {
      sel.value = prev;
      state.radialTarget = prev;
    } else if (bullets.length > 0 && !state.doc.header.radial && prev === 'main') {
      sel.value = 'bullet:0';
      state.radialTarget = 'bullet:0';
    } else {
      sel.value = 'main';
      state.radialTarget = 'main';
    }
  }

  function syncRadialPanelUIFromDoc() {
    rebuildRadialTargetDropdown();
    const { cfg, isBullet } = getActiveRadialConfig();
    const hasRadial = docHasRadialFeatures();

    const badge = $('radialStatusBadge');
    if (badge) {
      const bulletsCount = (state.doc.ballistics || []).filter((b) => b.radial).length;
      if (bulletsCount > 0) badge.textContent = `${bulletsCount} ${bulletsCount > 1 ? 'rings' : 'ring'}`;
      else if (state.doc.header.radial) badge.textContent = 'Radial';
      else if (hasRadial) badge.textContent = 'Vector';
      else badge.textContent = 'Off';
      badge.classList.toggle('active', hasRadial);
    }

    if ($('btnRangePreview')) {
      $('btnRangePreview').classList.toggle('has-radial', hasRadial);
    }

    if ($('btnRemoveBulletScale')) $('btnRemoveBulletScale').disabled = !isBullet;
    if ($('radialBulletFields')) $('radialBulletFields').hidden = !isBullet;

    if ($('chkRadialEnabled')) $('chkRadialEnabled').checked = !!cfg.radial;
    if ($('chkRadialCircleMode')) $('chkRadialCircleMode').checked = !!cfg.circleMode;
    if ($('chkRadialDrawUpward')) $('chkRadialDrawUpward').checked = cfg.drawUpward !== false;
    if ($('chkRadialApplyGun')) $('chkRadialApplyGun').checked = state.doc.header.applyCorrectionToGun !== false;

    if (isBullet) {
      if ($('selBulletType')) $('selBulletType').value = cfg.bulletType || 'apcbc_tank';
      if ($('numBulletSpeed')) $('numBulletSpeed').value = cfg.speed || 935;
    }

    const rr = cfg.radialRadius || [70, 1];
    if ($('numRadialRadius')) $('numRadialRadius').value = rr[0] ?? 70;
    if ($('chkRadialRadiusMil')) $('chkRadialRadiusMil').checked = rr[1] !== 0;
    if ($('numRadialAngle')) $('numRadialAngle').value = cfg.radialAngle ?? 180;
    if ($('numRadialStretch')) $('numRadialStretch').value = cfg.radialStretch ?? 5;
    const dp = cfg.distancePos || [0, 0];
    if ($('numRadialPosX')) $('numRadialPosX').value = dp[0] ?? 0;
    if ($('numRadialPosY')) $('numRadialPosY').value = dp[1] ?? 0;
    const tp = cfg.textPos || [0.015, 0];
    if ($('numRadialTextOff')) $('numRadialTextOff').value = tp[0] ?? 0.015;
  }

  function markRadialTargetModified(isBullet, key) {
    if (isBullet) {
      state.doc.modifiedHeaderKeys.add('ballistics');
    } else if (key) {
      state.doc.modifiedHeaderKeys.add(key);
    }
  }

  function generateDistanceEntries(stepM, maxM, labelEveryM, circleDot = false) {
    const out = [{ dist: 1, major: 0, minor: circleDot ? 0 : 0 }];
    const step = Math.max(50, stepM || 100);
    const maxD = Math.max(step, maxM || 3000);
    const lblEvery = Math.max(step, labelEveryM || 200);
    for (let d = step; d <= maxD; d += step) {
      const isMajor = (d % lblEvery) === 0;
      out.push({
        dist: d,
        major: isMajor ? Math.round(d / 100) : 0,
        minor: 0
      });
    }
    return out;
  }

  function buildRadialPreset(templateId) {
    const doc = BlkParser.createEmptyDoc();
    doc.hasSynthesizedStatic = true;
    doc.header.thousandthMode = 'real';
    doc.header.drawCentralLineVert = false;
    doc.header.drawCentralLineHorz = false;
    doc.header.drawDistanceCorrection = false;
    doc.header.applyCorrectionToGun = false;
    doc.header.crosshairDistHorSizeMain = [0.03, 0.02];
    doc.header.crosshairDistHorSizeAdditional = [0.005, 0.003];
    doc.distances = [];

    for (const k of [
      'thousandthMode', 'drawCentralLineVert', 'drawCentralLineHorz',
      'drawDistanceCorrection', 'applyCorrectionToGun', 'crosshair_distances', 'ballistics'
    ]) {
      doc.modifiedHeaderKeys.add(k);
    }

    const addL = (x1, y1, x2, y2, move = false, thousandth = false, extra = {}) => {
      doc.lines.push({
        id: BlkParser.nextId('line'),
        layer: 'base',
        x1, y1, x2, y2,
        move, thousandth,
        ...extra
      });
    };
    const addQ = (tl, tr, br, bl, move = false, thousandth = false, extra = {}) => {
      doc.quads.push({
        id: BlkParser.nextId('quad'),
        layer: 'base',
        tl, tr, br, bl,
        move, thousandth,
        ...extra
      });
    };

    // Classic German aiming triangle triad & vertical post (move with range when applyCorrectionToGun=no)
    const addGermanChevrons = () => {
      const ch = [
        [0, 0, 2, 4], [0, 0, -2, 4], [2, 4, -2, 4],
        [4, 0, 3, 2], [4, 0, 5, 2], [3, 2, 5, 2],
        [8, 0, 9, 2], [8, 0, 7, 2], [7, 2, 9, 2],
        [12, 0, 11, 2], [12, 0, 13, 2], [13, 2, 11, 2],
        [-4, 0, -3, 2], [-4, 0, -5, 2], [-3, 2, -5, 2],
        [-8, 0, -9, 2], [-8, 0, -7, 2], [-7, 2, -9, 2],
        [-12, 0, -11, 2], [-12, 0, -13, 2], [-13, 2, -11, 2]
      ];
      for (const [x1, y1, x2, y2] of ch) addL(x1, y1, x2, y2, true, true);
      addL(0, 1, 0, 0.03, true, false);
    };

    // Fixed 12 o'clock dial reference pointer
    const addTopIndexPointer = (tipY = -0.178) => {
      addQ(
        { x: -0.012, y: tipY - 0.024 },
        { x: 0.012, y: tipY - 0.024 },
        { x: 0, y: tipY },
        { x: 0, y: tipY },
        false, false
      );
    };

    if (templateId === 'tzf12a') {
      addGermanChevrons();
      addTopIndexPointer(-0.175);
      // Secondary HE 5 o'clock fixed marker + dynamic HE pointer
      addL(0.2, 0, 0.214, 0, false, false, { moveRadial: true, radialCenter: [0, 0], radialAngle: -66, radialMoveSpeed: 0 });
      addL(0.155, 0, 0.17, 0, false, false, { moveRadial: true, radialCenter: [0, 0], radialAngle: -66, radialMoveSpeed: -0.78 });

      doc.ballistics = [
        BlkParser.createDefaultBullet({
          bulletType: 'apcbc_tank',
          speed: 935,
          radial: true,
          circleMode: true,
          drawUpward: true,
          radialRadius: [70, 1],
          radialAngle: 180,
          radialStretch: 5,
          textPos: [0.015, 0],
          distances: generateDistanceEntries(100, 3000, 200, true)
        }),
        BlkParser.createDefaultBullet({
          bulletType: 'he_frag_tank',
          speed: 700,
          radial: true,
          circleMode: true,
          drawUpward: true,
          radialRadius: [70, 1],
          radialAngle: 24,
          radialStretch: 5,
          textPos: [-0.015, 0],
          distances: generateDistanceEntries(100, 2600, 200, true)
        })
      ];
      state.fileName = 'tzf12a_circular_sight.blk';
    } else if (templateId === 'tzf9b') {
      addGermanChevrons();
      addTopIndexPointer(-0.175);

      doc.ballistics = [
        BlkParser.createDefaultBullet({
          bulletType: 'apcbc_tank',
          speed: 773,
          radial: true,
          circleMode: true,
          drawUpward: true,
          radialRadius: [70, 1],
          radialAngle: 180,
          radialStretch: 4.5,
          textPos: [0.016, 0],
          distances: generateDistanceEntries(100, 3000, 200, true)
        }),
        BlkParser.createDefaultBullet({
          bulletType: 'he_frag_tank',
          speed: 700,
          radial: true,
          circleMode: false,
          drawUpward: true,
          radialRadius: [62, 1],
          radialAngle: 180,
          radialStretch: 4.5,
          textPos: [-0.016, 0],
          distances: generateDistanceEntries(100, 2400, 200, false)
        })
      ];
      state.fileName = 'tzf9b_tiger_circular.blk';
    } else {
      // Modern Radial Tick Dial (All Tanks via top-level radial:b=yes)
      doc.header.applyCorrectionToGun = true;
      doc.header.radial = true;
      doc.header.circleMode = false;
      doc.header.drawUpward = true;
      doc.header.radialRadius = [75, 1];
      doc.header.radialAngle = 180;
      doc.header.radialStretch = 5;
      doc.header.textPos = [0.016, 0];
      doc.header.crosshairDistHorSizeMain = [0.016, 0.01];
      doc.header.crosshairDistHorSizeAdditional = [0.008, 0.005];
      doc.distances = generateDistanceEntries(100, 3200, 200, false);

      for (const k of ['radial', 'circleMode', 'drawUpward', 'radialRadius', 'radialAngle', 'radialStretch', 'textPos']) {
        doc.modifiedHeaderKeys.add(k);
      }

      // Split crisp central crosshair + top dial index
      addL(-0.32, 0, -0.012, 0, false, false);
      addL(0.012, 0, 0.32, 0, false, false);
      addL(0, -0.14, 0, -0.012, false, false);
      addL(0, 0.012, 0, 0.25, false, false);
      addTopIndexPointer(-0.188);
      state.fileName = 'modern_radial_sight.blk';
    }

    state.fileHandle = null;
    state.doc = doc;
    invalidateDocCaches();
    state.selection.clear();
    state.lastTraceIds.clear();
    state.lastBallisticGenIds.clear();
    if ($('btnBalUndo')) $('btnBalUndo').disabled = true;
    $('activeFileName').textContent = state.fileName;
    syncHeaderUIFromDoc();
    syncRadialPanelUIFromDoc();
    autoConfigurePreviewForDoc();
    setRangePreviewOpen(true);
    resetHistory();
    updateSelectionUI();
    fitView();
    showToast(`Built ${templateId.toUpperCase()} circular rangefinder sight; drag the range slider below`);
  }

  function bakeActiveRadialScaleToVectors() {
    const { cfg, isBullet } = getActiveRadialConfig();
    const distances = isBullet ? (cfg.distances || []) : (state.doc.distances || []);
    if (!cfg.radial || distances.length === 0) {
      showToast('Enable Circular (radial:b) and generate distance marks first', 'warn');
      return;
    }

    const milScale = getMilUnitScale();
    const rr = cfg.radialRadius || [70, 1];
    const R = rr[1] ? rr[0] * milScale : rr[0];
    const center = cfg.distancePos || [0, 0];
    const cx = center[0] || 0;
    const cy = center[1] || 0;
    const stretch = (cfg.radialStretch ?? 1) * (cfg.distanceStretch ?? 1);
    const speed = cfg.speed || state.rangePreview.speed || 935;
    const dragK = inferDragK(cfg.bulletType, speed);
    const baseRad = ((cfg.radialAngle ?? 180) * Math.PI) / 180;
    const upward = cfg.drawUpward !== false;
    const textOff = cfg.textPos || [0.015, 0];

    // Exact rotational speed calibration matching native radial scale:
    // deltaTheta = (dropCanvas * stretch) / (milScale * R_units) -> speed = R * stretch / (milScale * rr[0]) = stretch
    const moveSpeedPerCanvas = rr[1]
      ? (R * stretch) / (Math.max(0.01, rr[0]) * milScale)
      : stretch;
    const signSpeed = upward ? moveSpeedPerCanvas : -moveSpeedPerCanvas;

    let added = 0;
    for (const d of distances) {
      const dropM = computeBallisticDropMrad(d.dist, speed, dragK);
      const theta = rr[1]
        ? (dropM * stretch) / Math.max(0.01, rr[0])
        : (dropM * milScale * stretch) / Math.max(0.01, rr[0]);
      const phiDeg = ((upward ? baseRad - theta : baseRad + theta) * 180) / Math.PI;

      if (cfg.circleMode) {
        const diam = d.minor > 0 ? d.minor : (d.major > 0 ? 0.005 : 0.004);
        state.doc.circles.push({
          id: BlkParser.nextId('circle'),
          layer: 'draw',
          x: cx,
          y: cy + R,
          diameter: diam,
          size: 1.6,
          startAngle: 0,
          endAngle: 360,
          move: false,
          thousandth: false,
          moveRadial: true,
          radialCenter: [cx, cy],
          radialAngle: Number((phiDeg).toFixed(3)),
          radialMoveSpeed: Number(signSpeed.toFixed(6))
        });
        added++;
      } else {
        const tickLen = d.major > 0 ? Math.max(0.008, cfg.crosshairDistHorSizeMain?.[0] ?? 0.014) : Math.max(0.004, cfg.crosshairDistHorSizeAdditional?.[0] ?? 0.007);
        state.doc.lines.push({
          id: BlkParser.nextId('line'),
          layer: 'draw',
          x1: cx,
          y1: cy + R,
          x2: cx,
          y2: cy + R + tickLen,
          move: false,
          thousandth: false,
          moveRadial: true,
          radialCenter: [cx, cy],
          radialAngle: Number(phiDeg.toFixed(3)),
          radialMoveSpeed: Number(signSpeed.toFixed(6))
        });
        added++;
      }

      if (d.major > 0) {
        const labelR = R + (textOff[0] || 0.015);
        const labelSpeed = signSpeed * (labelR / Math.max(0.01, R));
        state.doc.texts.push({
          id: BlkParser.nextId('text'),
          layer: 'draw',
          text: String(d.major),
          x: cx + (textOff[1] || 0),
          y: cy + labelR,
          size: 0.72,
          align: cfg.textAlign || 0,
          move: false,
          thousandth: false,
          highlight: false,
          moveRadial: true,
          radialCenter: [cx, cy],
          radialAngle: Number(phiDeg.toFixed(3)),
          radialMoveSpeed: Number(labelSpeed.toFixed(6))
        });
        added++;
      }
    }

    // Turn off the source native radial ring so shapes aren't doubled
    cfg.radial = false;
    if (isBullet) {
      const idx = state.doc.ballistics.indexOf(cfg);
      if (idx !== -1) state.doc.ballistics.splice(idx, 1);
      state.doc.modifiedHeaderKeys.add('ballistics');
      state.radialTarget = 'main';
    } else {
      state.doc.modifiedHeaderKeys.add('radial');
    }

    pushHistory();
    syncRadialPanelUIFromDoc();
    updateSelectionUI();
    requestRender();
    showToast(`Baked ${added} editable moveRadial shapes into Drawn Layer`);
  }

  function syncPreviewShellOptions() {
    const sel = $('selPreviewShell');
    if (!sel) return;
    const prev = sel.value;
    // Keep built-in options and rebuild dynamic bullet options
    Array.from(sel.querySelectorAll('option[data-doc-bullet="1"]')).forEach((o) => o.remove());
    const bullets = state.doc.ballistics || [];
    bullets.forEach((b, idx) => {
      const opt = document.createElement('option');
      opt.value = `doc_bullet:${idx}`;
      opt.dataset.docBullet = '1';
      opt.textContent = `Sight Bullet #${idx + 1}: ${b.bulletType} (${Math.round(b.speed)} m/s)`;
      sel.appendChild(opt);
    });
    if (Array.from(sel.options).some((o) => o.value === prev)) {
      sel.value = prev;
    } else {
      sel.value = 'auto';
    }
  }

  function getAutoPreviewBallistics() {
    if ($('ballisticGenPanel')) {
      const cfg = readBallisticGenConfig();
      return {
        speed: cfg.muzzleVelocityMps,
        dragK: cfg.dragModel === 'vacuum' ? 0 : cfg.dragPerMeter
      };
    }
    const firstB = state.doc.ballistics?.[0];
    const speed = firstB?.speed || 935;
    return {
      speed,
      dragK: inferDragK(firstB?.bulletType, speed)
    };
  }

  function syncAutoPreviewFromBallisticGen() {
    if (state.rangePreview.shellKey !== 'auto') return;
    const autoB = getAutoPreviewBallistics();
    state.rangePreview.speed = autoB.speed;
    state.rangePreview.dragK = autoB.dragK;
    syncRangePreviewUI();
    if (state.rangePreview.active) requestRender();
  }

  function autoConfigurePreviewForDoc() {
    syncPreviewShellOptions();
    const bullets = state.doc.ballistics || [];
    const autoB = getAutoPreviewBallistics();
    let speed = autoB.speed;
    let dragK = autoB.dragK;
    let maxD = 3200;

    if (bullets.length > 0) {
      speed = bullets[0].speed || 935;
      dragK = inferDragK(bullets[0].bulletType, speed);
      const maxFromBullet = Math.max(...bullets.flatMap((b) => (b.distances || []).map((d) => d.dist || 0)), 0);
      if (maxFromBullet >= 600) maxD = Math.min(MAX_RANGE_PREVIEW_DISTANCE, Math.ceil(maxFromBullet / 200) * 200);
    } else if (state.doc.distances && state.doc.distances.length > 0) {
      const maxFromMain = Math.max(...state.doc.distances.map((d) => d.dist || 0), 0);
      if (maxFromMain >= 600) maxD = Math.min(MAX_RANGE_PREVIEW_DISTANCE, Math.ceil(maxFromMain / 200) * 200);
    }

    state.rangePreview.speed = speed;
    state.rangePreview.dragK = dragK;
    state.rangePreview.maxDistance = maxD;
    state.rangePreview.distance = 0;
    state.rangePreview.playing = false;
    state.rangePreview.shellKey = bullets.length > 0 ? 'doc_bullet:0' : 'auto';

    const autoOpt = $('selPreviewShell')?.querySelector('option[value="auto"]');
    if (autoOpt) autoOpt.textContent = 'Auto';
    if ($('selPreviewShell')) $('selPreviewShell').value = bullets.length > 0 ? 'doc_bullet:0' : 'auto';
    if ($('rngPreviewDist')) $('rngPreviewDist').max = String(maxD);
    if ($('numPreviewMaxDist')) $('numPreviewMaxDist').value = String(maxD);
    syncRangePreviewUI();
  }

  function setPreviewMaxDistance(rawMax) {
    const parsed = parseFloat(rawMax);
    if (!Number.isFinite(parsed)) return;
    const clamped = Math.max(100, Math.min(MAX_RANGE_PREVIEW_DISTANCE, Math.round(parsed)));
    state.rangePreview.maxDistance = clamped;
    if (state.rangePreview.distance > clamped) {
      state.rangePreview.distance = clamped;
    }
    if ($('rngPreviewDist')) $('rngPreviewDist').max = String(clamped);
    if ($('numPreviewMaxDist')) $('numPreviewMaxDist').value = String(clamped);
    updatePreviewReadouts();
    requestViewRender();
  }

  function setPreviewDistance(dist) {
    state.rangePreview.distance = Math.max(0, Math.min(state.rangePreview.maxDistance, dist));
    updatePreviewReadouts();
    requestViewRender();
  }

  function updatePreviewReadouts() {
    const d = Math.round(state.rangePreview.distance);
    const dropM = computeBallisticDropMrad(d, state.rangePreview.speed, state.rangePreview.dragK);
    if ($('rngPreviewDist')) $('rngPreviewDist').value = String(d);
    if ($('lblPreviewDist')) $('lblPreviewDist').textContent = `${d} m`;
    if ($('lblPreviewDrop')) $('lblPreviewDrop').textContent = `${dropM.toFixed(1)} mil`;
  }

  function syncRangePreviewUI() {
    const active = state.rangePreview.active;
    if ($('rangePreviewBar')) $('rangePreviewBar').hidden = !active;
    if ($('btnRangePreview')) {
      $('btnRangePreview').classList.toggle('preview-active', active);
      $('btnRangePreview').setAttribute('aria-pressed', String(active));
    }
    if ($('btnRangePlay')) {
      $('btnRangePlay').classList.toggle('playing', state.rangePreview.playing);
      $('btnRangePlay').setAttribute('aria-pressed', String(state.rangePreview.playing));
      $('btnRangePlay').setAttribute('aria-label', state.rangePreview.playing ? 'Pause range sweep' : 'Play range sweep');
    }
    if ($('numPreviewSpeed')) $('numPreviewSpeed').value = String(Math.round(state.rangePreview.speed));
    if ($('rngPreviewDist')) $('rngPreviewDist').max = String(state.rangePreview.maxDistance);
    if ($('numPreviewMaxDist')) $('numPreviewMaxDist').value = String(Math.round(state.rangePreview.maxDistance));
    if ($('rngPreviewZoom')) $('rngPreviewZoom').value = String(state.rangePreview.zoomMult);
    if ($('lblPreviewZoom')) $('lblPreviewZoom').textContent = `${state.rangePreview.zoomMult.toFixed(2)}x`;
    if ($('chkPreviewGuides')) $('chkPreviewGuides').checked = !!state.rangePreview.showGuides;
    updatePreviewReadouts();
  }

  function setRangePreviewOpen(open) {
    state.rangePreview.active = !!open;
    if (!open) {
      state.rangePreview.playing = false;
      state.rangePreview.distance = 0;
      state.rangePreview.zoomMult = 1.0;
    } else {
      syncPreviewShellOptions();
    }
    syncRangePreviewUI();
    requestViewRender();
  }

  function initRadialAndPreviewControls() {
    $('btnRangePreview')?.addEventListener('click', () => {
      setRangePreviewOpen(!state.rangePreview.active);
    });
    $('btnOpenRangePreview')?.addEventListener('click', () => {
      setRangePreviewOpen(true);
      if (state.rangePreview.distance === 0) {
        state.rangePreview.playing = true;
        syncRangePreviewUI();
        scheduleFrame();
      }
    });
    $('btnRangeClose')?.addEventListener('click', () => setRangePreviewOpen(false));
    $('btnRangeReset')?.addEventListener('click', () => {
      state.rangePreview.playing = false;
      setPreviewDistance(0);
      syncRangePreviewUI();
    });
    $('btnRangePlay')?.addEventListener('click', () => {
      if (!state.rangePreview.active) setRangePreviewOpen(true);
      state.rangePreview.playing = !state.rangePreview.playing;
      state.rangePreview.lastTs = 0;
      syncRangePreviewUI();
      if (state.rangePreview.playing) scheduleFrame();
    });
    $('rngPreviewDist')?.addEventListener('input', (e) => {
      state.rangePreview.playing = false;
      setPreviewDistance(parseFloat(e.target.value) || 0);
      syncRangePreviewUI();
    });
    $('selPreviewShell')?.addEventListener('change', (e) => {
      const val = e.target.value;
      state.rangePreview.shellKey = val;
      const presets = {
        panther_apcbc: { speed: 935, dragK: 0.00011 },
        tiger_aphe: { speed: 773, dragK: 0.00011 },
        he_700: { speed: 700, dragK: 0.00016 },
        apcr_1120: { speed: 1120, dragK: 0.00010 },
        apfsds_1650: { speed: 1650, dragK: 0.000045 }
      };
      if (val.startsWith('doc_bullet:')) {
        const b = state.doc.ballistics?.[parseInt(val.split(':')[1], 10)];
        if (b) {
          state.rangePreview.speed = b.speed || 935;
          state.rangePreview.dragK = inferDragK(b.bulletType, state.rangePreview.speed);
        }
      } else if (presets[val]) {
        state.rangePreview.speed = presets[val].speed;
        state.rangePreview.dragK = presets[val].dragK;
      } else {
        const autoB = getAutoPreviewBallistics();
        state.rangePreview.speed = autoB.speed;
        state.rangePreview.dragK = autoB.dragK;
      }
      syncRangePreviewUI();
      requestRender();
    });
    $('numPreviewSpeed')?.addEventListener('change', (e) => {
      state.rangePreview.speed = Math.max(100, Math.min(2500, parseFloat(e.target.value) || 935));
      state.rangePreview.dragK = inferDragK('', state.rangePreview.speed);
      syncRangePreviewUI();
      requestRender();
    });
    $('numPreviewMaxDist')?.addEventListener('change', (e) => {
      setPreviewMaxDistance(e.target.value || 3200);
    });
    $('numPreviewMaxDist')?.addEventListener('input', (e) => {
      const val = parseFloat(e.target.value);
      if (Number.isFinite(val) && val >= 100 && val <= MAX_RANGE_PREVIEW_DISTANCE) {
        setPreviewMaxDistance(val);
      }
    });
    $('rngPreviewZoom')?.addEventListener('input', (e) => {
      state.rangePreview.zoomMult = parseFloat(e.target.value) || 1;
      syncRangePreviewUI();
      requestViewRender();
    });
    $('chkPreviewGuides')?.addEventListener('change', (e) => {
      state.rangePreview.showGuides = e.target.checked;
      requestViewRender();
    });

    // Circular Rangefinder Builder Panel
    $('btnBuildRadialPreset')?.addEventListener('click', () => {
      buildRadialPreset($('selRadialTemplate')?.value || 'tzf12a');
    });

    $('selRadialScaleTarget')?.addEventListener('change', (e) => {
      state.radialTarget = e.target.value;
      syncRadialPanelUIFromDoc();
    });

    $('btnAddBulletScale')?.addEventListener('click', () => {
      const idx = state.doc.ballistics.length;
      const offsetAngle = idx === 0 ? 180 : (24 + (idx - 1) * 90);
      const b = BlkParser.createDefaultBullet({
        bulletType: idx === 0 ? 'apcbc_tank' : 'he_frag_tank',
        speed: idx === 0 ? 935 : 700,
        radialAngle: offsetAngle,
        textPos: [idx % 2 === 0 ? 0.015 : -0.015, 0]
      });
      state.doc.ballistics.push(b);
      state.doc.modifiedHeaderKeys.add('ballistics');
      state.radialTarget = `bullet:${idx}`;
      pushHistory();
      syncRadialPanelUIFromDoc();
      syncPreviewShellOptions();
      requestRender();
      showToast(`Added Ballistic Ring #${idx + 1}`);
    });

    $('btnRemoveBulletScale')?.addEventListener('click', () => {
      if (!state.radialTarget.startsWith('bullet:')) return;
      const idx = parseInt(state.radialTarget.split(':')[1], 10);
      if (Number.isFinite(idx) && state.doc.ballistics[idx]) {
        state.doc.ballistics.splice(idx, 1);
        state.doc.modifiedHeaderKeys.add('ballistics');
        state.radialTarget = state.doc.ballistics.length > 0 ? 'bullet:0' : 'main';
        pushHistory();
        syncRadialPanelUIFromDoc();
        syncPreviewShellOptions();
        requestRender();
      }
    });

    const bindRadialCfg = (elId, handler, headerKey, renderEvent = 'change') => {
      $(elId)?.addEventListener(renderEvent, (e) => {
        const { cfg, isBullet } = getActiveRadialConfig();
        handler(cfg, e.target);
        markRadialTargetModified(isBullet, headerKey);
        if (renderEvent === 'change') pushHistory();
        syncRadialPanelUIFromDoc();
        syncPreviewShellOptions();
        requestRender();
      });
    };

    bindRadialCfg('chkRadialEnabled', (cfg, el) => {
      cfg.radial = el.checked;
      const dists = cfg === state.doc.header ? state.doc.distances : cfg.distances;
      if (el.checked && (!dists || dists.length === 0)) {
        const gen = generateDistanceEntries(100, 3000, 200, !!cfg.circleMode);
        if (cfg === state.doc.header) {
          state.doc.distances = gen;
          state.doc.modifiedHeaderKeys.add('crosshair_distances');
        } else {
          cfg.distances = gen;
        }
      }
    }, 'radial');
    bindRadialCfg('chkRadialCircleMode', (cfg, el) => { cfg.circleMode = el.checked; }, 'circleMode');
    bindRadialCfg('chkRadialDrawUpward', (cfg, el) => { cfg.drawUpward = el.checked; }, 'drawUpward');

    $('chkRadialApplyGun')?.addEventListener('change', (e) => {
      state.doc.header.applyCorrectionToGun = e.target.checked;
      state.doc.modifiedHeaderKeys.add('applyCorrectionToGun');
      if ($('chkApplyCorrGun')) $('chkApplyCorrGun').checked = e.target.checked;
      pushHistory();
      requestRender();
    });

    bindRadialCfg('selBulletType', (cfg, el) => { cfg.bulletType = el.value; }, null);
    bindRadialCfg('numBulletSpeed', (cfg, el) => { cfg.speed = Math.max(100, Math.min(2500, parseFloat(el.value) || 935)); }, null);
    bindRadialCfg('numRadialRadius', (cfg, el) => {
      const rr = cfg.radialRadius || [70, 1];
      cfg.radialRadius = [Math.max(0.01, parseFloat(el.value) || 70), rr[1] ?? 1];
    }, 'radialRadius');
    bindRadialCfg('chkRadialRadiusMil', (cfg, el) => {
      const rr = cfg.radialRadius || [70, 1];
      cfg.radialRadius = [rr[0] ?? 70, el.checked ? 1 : 0];
    }, 'radialRadius');
    bindRadialCfg('numRadialAngle', (cfg, el) => { cfg.radialAngle = parseFloat(el.value) || 0; }, 'radialAngle');
    bindRadialCfg('numRadialStretch', (cfg, el) => { cfg.radialStretch = Math.max(0.05, parseFloat(el.value) || 1); }, 'radialStretch');
    bindRadialCfg('numRadialPosX', (cfg, el) => {
      const dp = cfg.distancePos || [0, 0];
      cfg.distancePos = [parseFloat(el.value) || 0, dp[1] || 0];
    }, 'distancePos');
    bindRadialCfg('numRadialPosY', (cfg, el) => {
      const dp = cfg.distancePos || [0, 0];
      cfg.distancePos = [dp[0] || 0, parseFloat(el.value) || 0];
    }, 'distancePos');
    bindRadialCfg('numRadialTextOff', (cfg, el) => {
      const tp = cfg.textPos || [0.015, 0];
      cfg.textPos = [parseFloat(el.value) || 0, tp[1] || 0];
    }, 'textPos');

    $('btnApplyRadialTicks')?.addEventListener('click', () => {
      const { cfg, isBullet } = getActiveRadialConfig();
      const step = parseFloat($('numRadialStep')?.value) || 100;
      const maxD = parseFloat($('numRadialMax')?.value) || 3000;
      const lblEvery = parseFloat($('numRadialLabelStep')?.value) || 200;
      const generated = generateDistanceEntries(step, maxD, lblEvery, !!cfg.circleMode);
      if (isBullet) cfg.distances = generated;
      else state.doc.distances = generated;
      cfg.radial = true;
      markRadialTargetModified(isBullet, 'radial');
      if (!isBullet) state.doc.modifiedHeaderKeys.add('crosshair_distances');
      pushHistory();
      syncRadialPanelUIFromDoc();
      requestRender();
      showToast(`Generated ${generated.length - 1} circular distance marks (up to ${maxD}m)`);
    });

    $('btnAddRadialPointer')?.addEventListener('click', () => {
      const { cfg } = getActiveRadialConfig();
      const milScale = getMilUnitScale();
      const rr = cfg.radialRadius || [70, 1];
      const R = rr[1] ? rr[0] * milScale : rr[0];
      const cx = cfg.distancePos?.[0] || 0;
      const cy = cfg.distancePos?.[1] || 0;
      const tipY = cy - R;
      state.doc.quads.push({
        id: BlkParser.nextId('quad'),
        layer: 'draw',
        tl: { x: cx - 0.012, y: tipY - 0.024 },
        tr: { x: cx + 0.012, y: tipY - 0.024 },
        br: { x: cx, y: tipY },
        bl: { x: cx, y: tipY },
        move: false,
        thousandth: false
      });
      pushHistory();
      requestRender();
      showToast('Added 12 o\'clock dial index pointer');
    });

    $('btnBakeRadialShapes')?.addEventListener('click', bakeActiveRadialScaleToVectors);

    // Selection & CAD per-element moveRadial controls
    const clearRadialStateOnItem = (item) => {
      item.moveRadial = false;
      delete item.radialMoveSpeed;
      const hasAngle = Number.isFinite(item.radialAngle) && Math.abs(item.radialAngle) > 1e-6;
      if (!hasAngle) {
        delete item.radialAngle;
        delete item.radialCenter;
      }
    };

    $('chkSelMoveRadial')?.addEventListener('change', (e) => {
      const checked = e.target.checked;
      let changed = false;
      for (const { item } of getSelectedEntries()) {
        if (isLayerLocked(item.layer)) continue;
        if (checked) {
          item.moveRadial = true;
          item.move = false;
          if (!Array.isArray(item.radialCenter)) item.radialCenter = [0, 0];
          if (!Number.isFinite(item.radialAngle)) item.radialAngle = 0;
          if (!Number.isFinite(item.radialMoveSpeed)) item.radialMoveSpeed = 1;
        } else {
          clearRadialStateOnItem(item);
        }
        changed = true;
      }
      if (!changed) {
        updateSelectionUI();
        return;
      }
      pushHistory();
      syncRadialPanelUIFromDoc();
      updateSelectionUI();
      updateMotionLegend();
      requestRender();
    });

    $('btnSelRadApply')?.addEventListener('click', () => {
      const entries = getSelectedEntries();
      if (entries.length === 0) return;
      const cxStr = $('numSelRadCx')?.value.trim() ?? '';
      const cyStr = $('numSelRadCy')?.value.trim() ?? '';
      const angStr = $('numSelRadAngle')?.value.trim() ?? '';
      const spdStr = $('numSelRadSpeed')?.value.trim() ?? '';
      const isRad = !!$('chkSelMoveRadial')?.checked;

      let appliedCount = 0;
      for (const { item } of entries) {
        if (isLayerLocked(item.layer)) continue;
        item.moveRadial = isRad;
        if (isRad) {
          item.move = false;
          if (spdStr !== '') item.radialMoveSpeed = parseFloat(spdStr) || 0;
          else if (!Number.isFinite(item.radialMoveSpeed)) item.radialMoveSpeed = 1;
        } else {
          delete item.radialMoveSpeed;
        }
        if (angStr !== '') item.radialAngle = parseFloat(angStr) || 0;
        const hasAngle = Number.isFinite(item.radialAngle) && Math.abs(item.radialAngle) > 1e-6;
        if (isRad || hasAngle || cxStr !== '' || cyStr !== '') {
          const curC = Array.isArray(item.radialCenter) ? item.radialCenter : [0, 0];
          const nx = cxStr !== '' ? (parseFloat(cxStr) || 0) : curC[0];
          const ny = cyStr !== '' ? (parseFloat(cyStr) || 0) : curC[1];
          item.radialCenter = [nx, ny];
        } else {
          delete item.radialAngle;
          delete item.radialCenter;
        }
        appliedCount++;
      }
      if (appliedCount === 0) {
        showToast('Selected elements are on a locked layer', 'warn');
        updateSelectionUI();
        return;
      }
      pushHistory();
      syncRadialPanelUIFromDoc();
      updateSelectionUI();
      updateMotionLegend();
      requestRender();
      showToast(`Applied radial settings to ${appliedCount} element(s)`);
    });

    $('btnSelRadSyncRigid')?.addEventListener('click', () => {
      const entries = getSelectedEntries().filter(({ item }) => !isLayerLocked(item.layer));
      if (entries.length === 0) return;
      const mult = parseFloat($('numSelRadMult')?.value) || 20.64;
      const cxStr = $('numSelRadCx')?.value.trim() ?? '';
      const cyStr = $('numSelRadCy')?.value.trim() ?? '';
      const milScale = getMilUnitScale();

      for (const { kind, item } of entries) {
        item.moveRadial = true;
        item.move = false;
        const curC = Array.isArray(item.radialCenter) ? item.radialCenter : [0, 0];
        const rcx = cxStr !== '' ? (parseFloat(cxStr) || 0) : curC[0];
        const rcy = cyStr !== '' ? (parseFloat(cyStr) || 0) : curC[1];
        item.radialCenter = [rcx, rcy];
        const th = !!item.thousandth;
        const ref = getElementBaseRefCanvas(kind, item, milScale);
        const r = Math.hypot(ref.x - toCanvasUnit(rcx, th, milScale), ref.y - toCanvasUnit(rcy, th, milScale));
        item.radialMoveSpeed = Number((mult * Math.max(0.01, r)).toFixed(6));
      }
      if ($('chkSelMove')) $('chkSelMove').checked = false;
      if ($('chkSelMoveRadial')) $('chkSelMoveRadial').checked = true;
      pushHistory();
      syncRadialPanelUIFromDoc();
      updateSelectionUI();
      updateMotionLegend();
      requestRender();
      showToast(`Synced rigid radialMoveSpeed (${mult}×r) on ${entries.length} element(s)`);
    });
  }

  // =========================================================================
  // Tank Sight Preset (HUD) & Reticle Overrides Controller
  // =========================================================================
  function ensureHudWidgetsOnDoc() {
    const defaults = BlkParser.createDefaultHudWidgets();
    if (!state.doc.hudWidgets) state.doc.hudWidgets = {};
    for (const k of BlkParser.HUD_WIDGET_ORDER) {
      if (!state.doc.hudWidgets[k]) state.doc.hudWidgets[k] = defaults[k];
    }
    return state.doc.hudWidgets;
  }

  function refreshHudBackdropDoc() {
    const dl = $('crosshairPresetList');
    if (dl) {
      dl.innerHTML = '';
      const seen = new Set(['default_sight', 'ariete']);
      const addOpt = (v) => {
        const o = document.createElement('option');
        o.value = v;
        dl.appendChild(o);
      };
      addOpt('Default_Sight');
      addOpt('ariete');
      for (const [k, txt] of Object.entries(state.sightsCatalog)) {
        if (k === 'Default Sight' || typeof txt !== 'string') continue;
        const stripped = k.replace(/\.blk$/i, '');
        if (seen.has(stripped.toLowerCase())) continue;
        const lCount = (txt.match(/line\s*\{/g) || []).length;
        const qCount = (txt.match(/quad\s*\{/g) || []).length;
        if (lCount > 0 || qCount > 0) {
          seen.add(stripped.toLowerCase());
          addOpt(stripped);
        }
      }
    }

    const statusEl = $('hudBackdropStatus');
    const ownPrimitives = state.doc.lines.length + state.doc.quads.length + state.doc.circles.length + state.doc.texts.length;
    if ((state.doc.docType !== 'hud_preset' && state.doc.docType !== 'both') || ownPrimitives > 0) {
      state.hudBackdrop.doc = null;
      state.hudBackdrop.key = '';
      if (statusEl) {
        statusEl.textContent = ownPrimitives > 0
          ? `Canvas Reticle active (${ownPrimitives} primitives → _reticle.blk)`
          : 'Backdrop preview active in HUD Preset mode';
      }
      return;
    }

    const preset = (state.doc.header?.crosshairPreset || 'Default_Sight').trim();
    if (state.hudBackdrop.customText) {
      const cacheKey = `custom:${state.hudBackdrop.customName}:${preset}`;
      if (state.hudBackdrop.key !== cacheKey) {
        const parsed = BlkParser.parse(state.hudBackdrop.customText, {
          defaultLayer: 'base',
          autoSynthesizeStatic: false
        });
        state.hudBackdrop.doc = parsed;
        state.hudBackdrop.key = cacheKey;
      }
      if (statusEl) statusEl.textContent = `Backdrop: ${state.hudBackdrop.customName} (loaded)`;
      return;
    }

    const target = preset.toLowerCase().replace(/\.blk$/i, '');
    let matchedName = '';
    let matchedTxt = '';
    for (const [k, txt] of Object.entries(state.sightsCatalog)) {
      if (k === 'Default Sight' || typeof txt !== 'string') continue;
      const fullNoExt = k.toLowerCase().replace(/\.blk$/i, '');
      const baseNoExt = (k.split('/').pop() || k).toLowerCase().replace(/\.blk$/i, '');
      if (fullNoExt === target || baseNoExt === target) {
        matchedName = k;
        matchedTxt = txt;
        break;
      }
    }

    if (matchedTxt) {
      const cacheKey = `cat:${matchedName}:${matchedTxt.length}`;
      if (state.hudBackdrop.key !== cacheKey) {
        const parsed = BlkParser.parse(matchedTxt, {
          defaultLayer: 'base',
          autoSynthesizeStatic: false
        });
        state.hudBackdrop.doc = parsed.docType === 'sight' ? parsed : null;
        state.hudBackdrop.key = cacheKey;
      }
      if (state.hudBackdrop.doc) {
        if (statusEl) statusEl.textContent = `Backdrop: ${matchedName} (from catalog)`;
        return;
      }
    }

    state.hudBackdrop.doc = null;
    state.hudBackdrop.key = `builtin:${target}`;
    if (!target || target === 'default_sight' || target === 'ariete') {
      if (statusEl) statusEl.textContent = `Backdrop: Built-in ${preset || 'Default_Sight'}`;
    } else {
      if (statusEl) statusEl.textContent = `Backdrop: "${preset}" not in sights/ (showing Standard; Load Backdrop .blk)`;
    }
  }

  function syncHudPresetUIFromDoc() {
    const doc = state.doc;
    const h = doc.header;
    const widgets = ensureHudWidgetsOnDoc();
    const includedCount = BlkParser.HUD_WIDGET_ORDER.filter((k) => widgets[k]?.included).length;
    const hasRet = docHasReticleThings(doc);
    const hasHud = docHasActiveHudSettings(doc);
    const hasBoth = hasRet && hasHud;
    if (hasBoth && doc.docType !== 'both') {
      doc.docType = 'both';
    } else if (!hasBoth && doc.docType === 'both') {
      doc.docType = hasRet ? 'sight' : (hasHud ? 'hud_preset' : 'sight');
    }
    const modeVal = doc.docType === 'both' ? 'both' : (doc.docType === 'hud_preset' ? 'hud_preset' : 'sight');

    if ($('selDocType')) $('selDocType').value = modeVal;
    if ($('hudPresetStatusBadge')) {
      const b = $('hudPresetStatusBadge');
      b.textContent = modeVal === 'both' ? 'Reticle + HUD' : (modeVal === 'hud_preset' ? 'HUD Preset' : (includedCount > 0 ? `${includedCount} HUD` : 'Reticle'));
      b.classList.toggle('active', modeVal !== 'sight' || includedCount > 0);
    }

    if ($('hudVectorExportHint')) {
      $('hudVectorExportHint').hidden = !hasBoth;
    }

    if ($('inpCrosshairPreset')) $('inpCrosshairPreset').value = h.crosshairPreset ?? 'Default_Sight';
    if ($('numShotDistOffset')) $('numShotDistOffset').value = String(Math.round(h.shotDistScaleOffset || 0));

    const ret = h.reticle || { included: false, overridden: false, lineWidth: 0, fontSize: 0.7 };
    if ($('chkReticleInclude')) $('chkReticleInclude').checked = !!ret.included;
    if ($('chkReticleOverridden')) $('chkReticleOverridden').checked = !!ret.overridden;
    if ($('numReticleLineWidth')) $('numReticleLineWidth').value = String(ret.lineWidth ?? 0);
    if ($('numReticleFontSize')) $('numReticleFontSize').value = String(ret.fontSize ?? 0.7);

    if ($('chkShowHudOverlay')) $('chkShowHudOverlay').checked = state.options.showHudOverlay !== false;
    if ($('chkHudEditOnCanvas')) $('chkHudEditOnCanvas').checked = !!state.hudEditor.editOnCanvas;

    const selName = BlkParser.HUD_WIDGET_ORDER.includes(state.hudEditor.selectedWidget)
      ? state.hudEditor.selectedWidget
      : 'rangefinder';
    state.hudEditor.selectedWidget = selName;

    document.querySelectorAll('.hud-widget-tab').forEach((btn) => {
      const k = btn.dataset.hudWidget;
      const wObj = widgets[k];
      btn.classList.toggle('active', k === selName);
      btn.classList.toggle('included', !!wObj?.included);
      btn.classList.toggle('visible', !!(wObj?.included && wObj?.visible));
    });

    const colorMode = state.hudEditor.colorMode || 'day';
    document.querySelectorAll('.hud-mode-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.hudColorMode === colorMode);
    });

    const w = widgets[selName];
    if ($('lblHudWidgetTitle')) $('lblHudWidgetTitle').textContent = selName;
    if ($('chkHudWidgetIncluded')) $('chkHudWidgetIncluded').checked = !!w.included;
    if ($('chkHudWidgetVisible')) $('chkHudWidgetVisible').checked = w.visible !== false;

    const hasPos = selName !== 'fov';
    if ($('hudWidgetPosBox')) $('hudWidgetPosBox').hidden = !hasPos;
    if (hasPos) {
      const pos = Array.isArray(w.position) ? w.position : [960, 540];
      if ($('numHudPosX')) $('numHudPosX').value = String(BlkParser.formatNum(pos[0] ?? 960));
      if ($('numHudPosY')) $('numHudPosY').value = String(BlkParser.formatNum(pos[1] ?? 540));
    }

    const hasFont = selName === 'rangefinder' || selName === 'gunReady' || selName === 'bulletType';
    if ($('hudWidgetFontBox')) $('hudWidgetFontBox').hidden = !hasFont;
    if (hasFont) {
      if ($('numHudTextSize')) $('numHudTextSize').value = String(Math.round(w.textSize ?? 20));
      if ($('inpHudFont')) $('inpHudFont').value = w.font || 'hud';
    }

    if ($('hudGunReadyOpts')) $('hudGunReadyOpts').hidden = selName !== 'gunReady';
    if (selName === 'gunReady') {
      if ($('chkHudGunReadyMark')) $('chkHudGunReadyMark').checked = w.gunReadyMarkVisible !== false;
      if ($('chkHudGunReadyCountdown')) $('chkHudGunReadyCountdown').checked = w.gunReadyReloadCountdownVisible !== false;
    }

    if ($('hudBulletTypeOpts')) $('hudBulletTypeOpts').hidden = selName !== 'bulletType';
    if (selName === 'bulletType') {
      if ($('chkHudBulletShortName')) $('chkHudBulletShortName').checked = !!w.isShortName;
    }

    if ($('hudRangefinderOpts')) $('hudRangefinderOpts').hidden = selName !== 'rangefinder';
    if (selName === 'rangefinder') {
      const pc = w.progressColor || { r: 255, g: 255, b: 0, a: 255 };
      const pbg = w.progressBackgroundColor || { r: 0, g: 0, b: 0, a: 0 };
      if ($('colHudRfProg')) $('colHudRfProg').value = rgbToHex(pc.r, pc.g, pc.b);
      if ($('rngHudRfProgAlpha')) $('rngHudRfProgAlpha').value = String(pc.a ?? 255);
      if ($('lblHudRfProgAlpha')) $('lblHudRfProgAlpha').textContent = formatAlphaPct(pc.a ?? 255);
      if ($('colHudRfProgBg')) $('colHudRfProgBg').value = rgbToHex(pbg.r, pbg.g, pbg.b);
      if ($('rngHudRfProgBgAlpha')) $('rngHudRfProgBgAlpha').value = String(pbg.a ?? 0);
      if ($('lblHudRfProgBgAlpha')) $('lblHudRfProgBgAlpha').textContent = formatAlphaPct(pbg.a ?? 0);
    }

    const keys = getHudColorKeyMap(selName, colorMode);
    const fg = w[keys.fg] || { r: 0, g: 255, b: 60, a: 255 };
    if ($('lblHudFgColor')) $('lblHudFgColor').textContent = keys.bg ? 'Text Color' : 'Color';
    if ($('colHudFg')) $('colHudFg').value = rgbToHex(fg.r, fg.g, fg.b);
    if ($('rngHudFgAlpha')) $('rngHudFgAlpha').value = String(fg.a ?? 255);
    if ($('lblHudFgAlpha')) $('lblHudFgAlpha').textContent = formatAlphaPct(fg.a ?? 255);

    if ($('hudWidgetBgRow')) $('hudWidgetBgRow').hidden = !keys.bg;
    if (keys.bg) {
      const bg = w[keys.bg] || { r: 0, g: 0, b: 0, a: 0 };
      if ($('colHudBg')) $('colHudBg').value = rgbToHex(bg.r, bg.g, bg.b);
      if ($('rngHudBgAlpha')) $('rngHudBgAlpha').value = String(bg.a ?? 0);
      if ($('lblHudBgAlpha')) $('lblHudBgAlpha').textContent = formatAlphaPct(bg.a ?? 0);
    }
    syncAllColorIndicatorsUI();
    updatePrimarySaveButtonState();
  }

  function initHudPresetControls() {
    $('selDocType')?.addEventListener('change', (e) => {
      const v = e.target.value;
      const nextType = v === 'both' ? 'both' : (v === 'hud_preset' ? 'hud_preset' : 'sight');
      state.doc.docType = nextType;
      if (nextType === 'hud_preset' || nextType === 'both') {
        if (!state.doc.header.crosshairPreset) {
          state.doc.header.crosshairPreset = getExportFileNames(state.fileName).reticleStem;
        }
        state.hudEditor.editOnCanvas = true;
        state.options.showHudOverlay = true;
      } else {
        state.hudEditor.editOnCanvas = false;
      }
      pushHistory();
      syncHudPresetUIFromDoc();
      refreshHudBackdropDoc();
      requestRender();
      const msg = nextType === 'both'
        ? 'Export Mode set to Both Files (_reticle.blk + _preset.blk)'
        : (nextType === 'hud_preset' ? 'Export Mode set to HUD Preset Only (_preset.blk)' : 'Export Mode set to Reticle Only (_reticle.blk)');
      showToast(msg);
    });

    $('btnSaveBothBlk')?.addEventListener('click', () => saveBlkFile('both'));
    $('btnSaveReticleOnly')?.addEventListener('click', () => saveBlkFile('sight'));
    $('btnSavePresetOnly')?.addEventListener('click', () => saveBlkFile('hud_preset'));
    $('btnSaveZip')?.addEventListener('click', saveZipBundle);

    $('btnConvertToClassicSight')?.addEventListener('click', () => {
      state.doc.docType = 'both';
      if ($('selDocType')) $('selDocType').value = 'both';
      saveBlkFile('both');
    });

    $('btnBuildHudPreset')?.addEventListener('click', () => {
      const tmpl = $('selHudPresetTemplate')?.value || 'pro';
      state.fileHandle = null;
      state.fileName = tmpl === 'minimal' ? 'custom_hud_preset.blk' : 'pro_hud_preset.blk';
      state.doc = BlkParser.createEmptyHudPresetDoc(tmpl);
      invalidateDocCaches();
      state.selection.clear();
      state.lastTraceIds.clear();
      state.drawnImageIds.clear();
      state.lastTraceSourceIds.clear();
      state.hudBackdrop.customName = '';
      state.hudBackdrop.customText = '';
      state.hudBackdrop.doc = null;
      state.hudBackdrop.key = '';
      state.options.showHudOverlay = true;
      state.hudEditor.editOnCanvas = true;
      state.hudEditor.selectedWidget = tmpl === 'minimal' ? 'bulletType' : 'rangefinder';
      $('activeFileName').textContent = state.fileName;
      if ($('hudPresetPanel')) $('hudPresetPanel').open = true;
      syncHeaderUIFromDoc();
      syncRadialPanelUIFromDoc();
      refreshHudBackdropDoc();
      resetHistory();
      updateSelectionUI();
      fitView();
      showToast(`Applied ${tmpl === 'minimal' ? 'Minimal' : 'Pro Competitive'} Tank Sight HUD Preset`);
    });

    $('inpCrosshairPreset')?.addEventListener('change', (e) => {
      state.doc.header.crosshairPreset = (e.target.value || 'Default_Sight').trim();
      state.doc.modifiedHeaderKeys.add('crosshairPreset');
      state.hudBackdrop.customName = '';
      state.hudBackdrop.customText = '';
      state.hudBackdrop.key = '';
      refreshHudBackdropDoc();
      pushHistory();
      requestRender();
    });

    $('btnLoadHudBackdrop')?.addEventListener('click', () => $('fileHudBackdrop')?.click());
    $('fileHudBackdrop')?.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      file.text().then((txt) => {
        state.hudBackdrop.customName = file.name;
        state.hudBackdrop.customText = txt;
        state.hudBackdrop.key = '';
        const noExt = file.name.replace(/\.blk$/i, '');
        state.doc.header.crosshairPreset = noExt;
        state.doc.modifiedHeaderKeys.add('crosshairPreset');
        if ($('inpCrosshairPreset')) $('inpCrosshairPreset').value = noExt;
        refreshHudBackdropDoc();
        pushHistory();
        requestRender();
        showToast(`Loaded backdrop sight: ${file.name}`);
      });
      e.target.value = '';
    });

    $('btnClearHudBackdrop')?.addEventListener('click', () => {
      state.hudBackdrop.customName = '';
      state.hudBackdrop.customText = '';
      state.hudBackdrop.doc = null;
      state.hudBackdrop.key = '';
      refreshHudBackdropDoc();
      requestRender();
      showToast('Reset HUD backdrop lookup');
    });

    $('numShotDistOffset')?.addEventListener('change', (e) => {
      const val = parseInt(e.target.value, 10) || 0;
      state.doc.header.shotDistScaleOffset = val;
      state.doc.modifiedHeaderKeys.add('shotDistScaleOffset');
      if ($('numGlobalDistOffset')) $('numGlobalDistOffset').value = String(val);
      pushHistory();
      requestRender();
    });

    const getReticle = () => {
      if (!state.doc.header.reticle) {
        state.doc.header.reticle = { included: false, overridden: false, lineWidth: 0, fontSize: 0.7 };
      }
      return state.doc.header.reticle;
    };

    $('chkReticleInclude')?.addEventListener('change', (e) => {
      getReticle().included = e.target.checked;
      pushHistory();
      requestRender();
    });
    $('chkReticleOverridden')?.addEventListener('change', (e) => {
      const r = getReticle();
      r.overridden = e.target.checked;
      if (e.target.checked) r.included = true;
      syncHudPresetUIFromDoc();
      pushHistory();
      requestRender();
    });
    $('numReticleLineWidth')?.addEventListener('change', (e) => {
      const r = getReticle();
      r.lineWidth = Math.max(0, Math.min(10, parseFloat(e.target.value) || 0));
      pushHistory();
      requestRender();
    });
    $('numReticleFontSize')?.addEventListener('change', (e) => {
      const r = getReticle();
      r.fontSize = Math.max(0.1, Math.min(5, parseFloat(e.target.value) || 0.7));
      pushHistory();
      requestRender();
    });

    $('chkShowHudOverlay')?.addEventListener('change', (e) => {
      state.options.showHudOverlay = e.target.checked;
      requestRender();
    });
    $('chkHudEditOnCanvas')?.addEventListener('change', (e) => {
      state.hudEditor.editOnCanvas = e.target.checked;
      requestRender();
    });

    document.querySelectorAll('.hud-widget-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.hudEditor.selectedWidget = btn.dataset.hudWidget;
        syncHudPresetUIFromDoc();
        requestRender();
      });
    });

    document.querySelectorAll('.hud-mode-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.hudColorMode;
        state.hudEditor.colorMode = mode;
        state.previewMode = mode;
        document.querySelectorAll('.mode-btn').forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
        updateMotionLegend();
        syncHudPresetUIFromDoc();
        requestRender();
      });
    });

    const curW = () => ensureHudWidgetsOnDoc()[state.hudEditor.selectedWidget];

    $('chkHudWidgetIncluded')?.addEventListener('change', (e) => {
      curW().included = e.target.checked;
      syncHudPresetUIFromDoc();
      pushHistory();
      requestRender();
    });
    $('chkHudWidgetVisible')?.addEventListener('change', (e) => {
      const w = curW();
      w.visible = e.target.checked;
      if (e.target.checked) w.included = true;
      syncHudPresetUIFromDoc();
      pushHistory();
      requestRender();
    });

    const updateWidgetPos = (axis, raw) => {
      const w = curW();
      if (!Array.isArray(w.position)) w.position = [960, 540];
      const max = axis === 0 ? 1920 : 1080;
      const val = Math.max(0, Math.min(max, parseFloat(raw) || 0));
      w.position[axis] = Math.round(val * 100) / 100;
      w.wx = (w.position[0] - 960) / 1080;
      w.wy = (w.position[1] - 540) / 1080;
      pushHistory();
      requestRender();
    };
    $('numHudPosX')?.addEventListener('change', (e) => updateWidgetPos(0, e.target.value));
    $('numHudPosY')?.addEventListener('change', (e) => updateWidgetPos(1, e.target.value));

    $('btnHudCenterX')?.addEventListener('click', () => {
      updateWidgetPos(0, 960);
      syncHudPresetUIFromDoc();
    });
    $('btnHudCenterY')?.addEventListener('click', () => {
      updateWidgetPos(1, 540);
      syncHudPresetUIFromDoc();
    });
    $('btnHudMirrorX')?.addEventListener('click', () => {
      const w = curW();
      if (!Array.isArray(w.position)) return;
      updateWidgetPos(0, 1920 - w.position[0]);
      syncHudPresetUIFromDoc();
    });
    $('btnHudSyncRfReadyY')?.addEventListener('click', () => {
      const widgets = ensureHudWidgetsOnDoc();
      const selName = state.hudEditor.selectedWidget;
      const refY = (selName === 'gunReady' ? widgets.gunReady.position?.[1] : widgets.rangefinder.position?.[1]) ?? 549.75;
      if (Array.isArray(widgets.rangefinder.position)) {
        widgets.rangefinder.position[1] = refY;
        widgets.rangefinder.wy = (refY - 540) / 1080;
      }
      if (Array.isArray(widgets.gunReady.position)) {
        widgets.gunReady.position[1] = refY;
        widgets.gunReady.wy = (refY - 540) / 1080;
      }
      syncHudPresetUIFromDoc();
      pushHistory();
      requestRender();
      showToast(`Aligned Rangefinder & GunReady Y = ${refY}`);
    });

    $('numHudTextSize')?.addEventListener('change', (e) => {
      curW().textSize = Math.max(8, Math.min(72, Math.round(parseFloat(e.target.value) || 20)));
      pushHistory();
      requestRender();
    });
    $('inpHudFont')?.addEventListener('change', (e) => {
      curW().font = (e.target.value || 'hud').trim();
      pushHistory();
      requestRender();
    });
    $('chkHudGunReadyMark')?.addEventListener('change', (e) => {
      curW().gunReadyMarkVisible = e.target.checked;
      pushHistory();
      requestRender();
    });
    $('chkHudGunReadyCountdown')?.addEventListener('change', (e) => {
      curW().gunReadyReloadCountdownVisible = e.target.checked;
      pushHistory();
      requestRender();
    });
    $('chkHudBulletShortName')?.addEventListener('change', (e) => {
      curW().isShortName = e.target.checked;
      pushHistory();
      requestRender();
    });

    const bindRfProgColor = (hexId, alphaId, propKey) => {
      if (!$(hexId) || !$(alphaId)) return;
      const apply = () => {
        const rgb = hexToRgb($(hexId).value);
        const a = parseInt($(alphaId).value, 10);
        curW()[propKey] = { r: rgb.r, g: rgb.g, b: rgb.b, a: Number.isFinite(a) ? a : 255 };
        syncHudPresetUIFromDoc();
        requestRender();
      };
      $(hexId).addEventListener('input', apply);
      $(alphaId).addEventListener('input', apply);
      $(hexId).addEventListener('change', () => pushHistory());
      $(alphaId).addEventListener('change', () => pushHistory());
    };
    bindRfProgColor('colHudRfProg', 'rngHudRfProgAlpha', 'progressColor');
    bindRfProgColor('colHudRfProgBg', 'rngHudRfProgBgAlpha', 'progressBackgroundColor');

    const applyWidgetColor = (isBg, push) => {
      const name = state.hudEditor.selectedWidget;
      const w = curW();
      const keys = getHudColorKeyMap(name, state.hudEditor.colorMode);
      const targetKey = isBg ? keys.bg : keys.fg;
      if (!targetKey) return;
      const hexEl = $(isBg ? 'colHudBg' : 'colHudFg');
      const alphaEl = $(isBg ? 'rngHudBgAlpha' : 'rngHudFgAlpha');
      if (!hexEl || !alphaEl) return;
      const rgb = hexToRgb(hexEl.value);
      const a = parseInt(alphaEl.value, 10);
      w[targetKey] = { r: rgb.r, g: rgb.g, b: rgb.b, a: Number.isFinite(a) ? a : 255 };
      if (['day', 'light', 'nvg', 'thermal'].includes(state.hudEditor.colorMode) && state.previewMode !== state.hudEditor.colorMode && state.previewMode !== 'motion') {
        state.previewMode = state.hudEditor.colorMode;
      }
      syncHudPresetUIFromDoc();
      if (push) pushHistory();
      requestRender();
    };
    $('colHudFg')?.addEventListener('input', () => applyWidgetColor(false, false));
    $('rngHudFgAlpha')?.addEventListener('input', () => applyWidgetColor(false, false));
    $('colHudFg')?.addEventListener('change', () => applyWidgetColor(false, true));
    $('rngHudFgAlpha')?.addEventListener('change', () => applyWidgetColor(false, true));
    $('colHudBg')?.addEventListener('input', () => applyWidgetColor(true, false));
    $('rngHudBgAlpha')?.addEventListener('input', () => applyWidgetColor(true, false));
    $('colHudBg')?.addEventListener('change', () => applyWidgetColor(true, true));
    $('rngHudBgAlpha')?.addEventListener('change', () => applyWidgetColor(true, true));

    $('btnHudCopyDayToModes')?.addEventListener('click', () => {
      const name = state.hudEditor.selectedWidget;
      const w = curW();
      const dayKeys = getHudColorKeyMap(name, 'day');
      const fgSrc = w[dayKeys.fg];
      const bgSrc = dayKeys.bg ? w[dayKeys.bg] : null;
      for (const m of ['light', 'nvg', 'thermal']) {
        const mk = getHudColorKeyMap(name, m);
        if (fgSrc) w[mk.fg] = { ...fgSrc };
        if (mk.bg && bgSrc) w[mk.bg] = { ...bgSrc };
      }
      syncHudPresetUIFromDoc();
      pushHistory();
      requestRender();
      showToast(`Copied Day colors across all modes on ${name}`);
    });

    $('btnHudApplyColorsAllWidgets')?.addEventListener('click', () => {
      const srcName = state.hudEditor.selectedWidget;
      const widgets = ensureHudWidgetsOnDoc();
      const srcW = widgets[srcName];
      for (const targetName of BlkParser.HUD_WIDGET_ORDER) {
        if (targetName === srcName) continue;
        const dstW = widgets[targetName];
        for (const m of ['day', 'light', 'nvg', 'thermal']) {
          const sk = getHudColorKeyMap(srcName, m);
          const dk = getHudColorKeyMap(targetName, m);
          if (srcW[sk.fg]) dstW[dk.fg] = { ...srcW[sk.fg] };
          if (dk.bg && sk.bg && srcW[sk.bg]) dstW[dk.bg] = { ...srcW[sk.bg] };
        }
      }
      pushHistory();
      requestRender();
      showToast(`Applied ${srcName} color palette to all HUD widgets`);
    });

    $('btnHudMatchReticleColors')?.addEventListener('click', () => {
      const h = state.doc.header;
      const name = state.hudEditor.selectedWidget;
      const w = curW();
      const mapPairs = [
        ['day', h.crosshairColor],
        ['light', h.crosshairLightColor],
        ['nvg', h.crosshairNvColor],
        ['thermal', h.crosshairThermalColor]
      ];
      for (const [m, c] of mapPairs) {
        const mk = getHudColorKeyMap(name, m);
        if (c) w[mk.fg] = { ...c };
      }
      syncHudPresetUIFromDoc();
      pushHistory();
      requestRender();
      showToast(`Matched ${name} colors to Reticle optic colors`);
    });

    $('btnRangeSimHud')?.addEventListener('click', () => {
      if (state.hudSim.active) {
        state.hudSim.active = false;
        $('btnRangeSimHud')?.classList.remove('active');
        requestViewRender();
        return;
      }
      state.hudSim.active = true;
      state.hudSim.startTs = performance.now();
      $('btnRangeSimHud')?.classList.add('active');
      if (!state.options.showHudOverlay) {
        state.options.showHudOverlay = true;
        if ($('chkShowHudOverlay')) $('chkShowHudOverlay').checked = true;
      }
      requestViewRender();
    });
  }

  // =========================================================================
  // Keyboard Shortcuts
  // =========================================================================
  window.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

    if (e.key === ' ' && !isTyping) {
      e.preventDefault();
      state.spacePanning = true;
      updateCursorForTool();
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      saveBlkFile();
      return;
    }

    if (isTyping) return;

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      redo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      duplicateSelected(0.015);
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
      const sel = getSelectedEntries();
      if (sel.length > 0) {
        e.preventDefault();
        state.clipboard = sel.map(({ kind, item }) => cloneEntry(kind, item, 'draw'));
        showToast(`Copied ${state.clipboard.length} shape(s)`);
      }
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
      if (state.clipboard.length > 0) {
        e.preventDefault();
        const pasted = state.clipboard.map(({ kind, item }) => cloneEntry(kind, item, 'draw'));
        for (const p of pasted) insertClonedEntry(p);
        translateEntries(pasted, 0.015, 0.015);
        state.selection = new Set(pasted.map((p) => p.item.id));
        pushHistory();
        updateSelectionUI();
        requestRender();
        showToast(`Pasted ${pasted.length} shape(s)`);
      }
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      state.selection.clear();
      const visBase = isLayerVisible('base') && !isLayerLocked('base');
      const visDraw = isLayerVisible('draw') && !isLayerLocked('draw');
      const filter = state.options.selectFilter || 'all';
      const addSelectable = (arr) => {
        for (let i = 0, len = arr.length; i < len; i++) {
          const item = arr[i];
          if (item.layer === 'base' ? visBase : visDraw) {
            state.selection.add(item.id);
          }
        }
      };
      if (filter === 'all' || filter === 'quad') addSelectable(state.doc.quads);
      if (filter === 'all' || filter === 'line') addSelectable(state.doc.lines);
      if (filter === 'all' || filter === 'circle') addSelectable(state.doc.circles);
      if (filter === 'all' || filter === 'text') addSelectable(state.doc.texts);
      updateSelectionUI();
      requestViewRender();
      return;
    }

    // Arrow key nudging (vector shapes, or selected HUD widget when Drag HUD is active)
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
      if (state.selection.size > 0) {
        e.preventDefault();
        const step = e.shiftKey ? 0.02 : 0.0025;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        translateSelected(dx, dy);
        pushHistory();
        updateSelectionUI();
        requestRender();
        return;
      } else if (state.hudEditor.editOnCanvas && state.options.showHudOverlay) {
        const w = state.doc.hudWidgets?.[state.hudEditor.selectedWidget];
        if (w && w.included && w.visible && Array.isArray(w.position)) {
          e.preventDefault();
          const step = e.shiftKey ? 10 : 1;
          const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
          const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
          w.position[0] = Math.max(0, Math.min(1920, w.position[0] + dx));
          w.position[1] = Math.max(0, Math.min(1080, w.position[1] + dy));
          w.wx = (w.position[0] - 960) / 1080;
          w.wy = (w.position[1] - 540) / 1080;
          syncHudPresetUIFromDoc();
          pushHistory();
          requestRender();
          return;
        }
      }
    }

    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (e.key === 'Backspace' && state.polyPoints.length > 0) {
        e.preventDefault();
        state.polyPoints.pop();
        requestRender();
        return;
      }
      e.preventDefault();
      deleteSelected();
      return;
    }

    if (e.key === 'Enter') {
      if (state.polyPoints.length > 0) finishPoly(true);
      return;
    }

    if (e.key === 'Escape') {
      if (state.eyedropper) {
        state.eyedropper = null;
        canvas.classList.remove('eyedropper-active');
        showToast('Eyedropper canceled');
        return;
      }
      if ($('postSaveModal') && !$('postSaveModal').hidden) {
        closePostSaveModal();
        return;
      }
      if ($('undrawnImageModal') && !$('undrawnImageModal').hidden) {
        $('btnUndrawnCancel')?.click();
        return;
      }
      if ($('importAdvisoryModal') && !$('importAdvisoryModal').hidden) {
        $('btnAdvisoryCancel')?.click();
        return;
      }
      if ($('guideModal') && !$('guideModal').hidden) {
        $('guideModal').hidden = true;
        return;
      }
      if (!$('codeModal').hidden) {
        $('codeModal').hidden = true;
        return;
      }
      if (!$('textInputPopover').hidden) {
        closeTextPopover();
        return;
      }
      if (state.polyPoints.length > 0) {
        finishPoly(false);
        return;
      }
      if (state.pendingLineStart) {
        state.pendingLineStart = null;
        requestRender();
        return;
      }
      state.selection.clear();
      updateSelectionUI();
      requestRender();
      return;
    }

    if (e.key === '[' && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      setVisualRotationDeg((state.cam.viewRot || 0) - 15);
      return;
    }
    if (e.key === ']' && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      setVisualRotationDeg((state.cam.viewRot || 0) + 15);
      return;
    }
    if (e.altKey && e.key === '0') {
      e.preventDefault();
      setVisualRotationDeg(0);
      return;
    }

    const toolKeys = {
      v: 'select',
      l: 'line',
      p: 'polyline',
      s: 'spline',
      b: 'freehand',
      q: 'polygon',
      f: 'hatchfill',
      r: 'rect',
      c: 'circle',
      g: 'shape',
      t: 'text',
      e: 'eraser',
      h: 'pan'
    };
    const k = e.key.toLowerCase();
    if (toolKeys[k]) {
      setTool(toolKeys[k]);
    }
  });

  window.addEventListener('keyup', (e) => {
    if (e.key === ' ') {
      state.spacePanning = false;
      updateCursorForTool();
    }
  });

  // =========================================================================
  // Resize & Animation Loop
  // =========================================================================
  function resizeCanvas() {
    const rect = stage.getBoundingClientRect();
    canvasW = Math.max(100, rect.width);
    canvasH = Math.max(100, rect.height);
    dpr = window.devicePixelRatio || 1;
    const pixelW = Math.round(canvasW * dpr);
    const pixelH = Math.round(canvasH * dpr);
    canvas.width = pixelW;
    canvas.height = pixelH;
    sceneCacheCanvas.width = pixelW;
    sceneCacheCanvas.height = pixelH;
    vectorCache.valid = false;
    vectorCache.dirty = true;
    activeDragCache.valid = false;
    activeDragCache.dirty = true;
    refreshCanvasRect();
    requestViewRender();
  }

  function updateHoverCursor() {
    if (!state.pointer.inside || state.drag) return;
    const sx = state.pointer.screenX;
    const sy = state.pointer.screenY;
    const cropH = getTraceCropHandleAtScreen(sx, sy);
    if (cropH) {
      canvas.style.cursor = cropH.type === 'trace-crop-move' ? 'move' : 'crosshair';
      return;
    }
    const refH = getRefImageHandleAtScreen(sx, sy);
    if (refH) {
      canvas.style.cursor = refH.type === 'ref-move' ? 'move' : 'pointer';
      return;
    }
    if (state.tool === 'select') {
      if (hitTestHudWidgetScreen(sx, sy)) {
        canvas.style.cursor = 'move';
        return;
      }
      const handle = getHandleAtScreenPos(sx, sy);
      if (handle) {
        canvas.style.cursor = handle.type === 'rotate' ? 'grab' : 'pointer';
        return;
      }
      if (hitTestPoint(state.pointer.worldX, state.pointer.worldY)) {
        canvas.style.cursor = 'move';
        return;
      }
      canvas.style.cursor = 'default';
    }
  }

  function loop(ts) {
    rafId = 0;

    if (pendingHudCoords && elHudCoords) {
      const nextCoords = `X: ${formatCoord(pendingHudCoords.x)}  Y: ${formatCoord(pendingHudCoords.y)}`;
      if (nextCoords !== lastHudCoordsText) {
        elHudCoords.textContent = nextCoords;
        lastHudCoordsText = nextCoords;
      }
      pendingHudCoords = null;
    }

    if (pendingHoverCheck) {
      pendingHoverCheck = false;
      updateHoverCursor();
    }

    const playingRange = !!(state.rangePreview.active && state.rangePreview.playing);
    if (playingRange) {
      if (state.rangePreview.lastTs) {
        const dt = Math.min(0.05, (ts - state.rangePreview.lastTs) / 1000);
        if (ts >= state.rangePreview.pauseUntil) {
          const sweepSpeed = Math.max(550, state.rangePreview.maxDistance / 5.5);
          let nextD = state.rangePreview.distance + state.rangePreview.playDir * sweepSpeed * dt;
          if (nextD >= state.rangePreview.maxDistance) {
            nextD = state.rangePreview.maxDistance;
            state.rangePreview.playDir = -1;
            state.rangePreview.pauseUntil = ts + 500;
          } else if (nextD <= 0) {
            nextD = 0;
            state.rangePreview.playDir = 1;
            state.rangePreview.pauseUntil = ts + 500;
          }
          state.rangePreview.distance = nextD;
          updatePreviewReadouts();
          needsRender = true;
          sceneCacheDirty = true;
        }
      }
      state.rangePreview.lastTs = ts;
    } else {
      state.rangePreview.lastTs = 0;
    }

    if (state.hudSim.active) {
      const elapsed = (ts - state.hudSim.startTs) / 1000;
      if (elapsed >= state.hudSim.reloadDuration + 0.6) {
        state.hudSim.active = false;
        $('btnRangeSimHud')?.classList.remove('active');
      }
      needsRender = true;
      sceneCacheDirty = true;
    }

    if (needsRender) render();

    if (debugPerf.enabled) {
      debugPerf.fpsFrames++;
      if (debugPerf.fpsWindowStart === 0) debugPerf.fpsWindowStart = ts;
      if (ts - debugPerf.lastUiFlush >= 250) {
        flushDebugPerfUI(ts);
      }
    }

    if (playingRange || state.hudSim.active || needsRender || debugPerf.enabled) {
      scheduleFrame();
    }
  }

  // =========================================================================
  // Ballistic & Stadiametric Generator Controls
  // =========================================================================
  function readBallisticGenConfig() {
    const parseNumOr = (id, fb) => {
      const v = parseFloat($(id)?.value);
      return Number.isFinite(v) ? v : fb;
    };
    return {
      mode: $('selBalGenMode')?.value || 'stadiametric',
      archetype: $('selBalArchetype')?.value || 'apcbc',
      muzzleVelocityMps: Math.max(50, Math.min(2500, parseNumOr('numBalVelocity', 935))),
      dragModel: $('selBalDragModel')?.value === 'vacuum' ? 'vacuum' : 'quadratic',
      dragPerMeter: Math.max(0, Math.min(0.005, parseNumOr('numBalDragK', 0.00011))),
      minRangeM: Math.max(50, parseNumOr('numBalMinRange', 200)),
      maxRangeM: Math.max(100, parseNumOr('numBalMaxRange', 2400)),
      stepRangeM: Math.max(25, parseNumOr('numBalStepRange', 200)),
      labelStepM: Math.max(50, parseNumOr('numBalLabelStep', 400)),
      targetWidthM: Math.max(0.3, parseNumOr('numBalTargetW', 3.4)),
      targetLengthM: Math.max(0.3, parseNumOr('numBalTargetL', 6.8)),
      targetHeightM: Math.max(0.3, parseNumOr('numBalTargetH', 2.5)),
      stadiaLayout: $('selBalStadiaLayout')?.value || 'drop_funnel',
      showLengthMarks: !!$('chkBalShowLength')?.checked,
      connectCurve: ($('selBalGenMode')?.value === 'lead_ladder')
        ? !!$('chkBalLeadCurve')?.checked
        : !!$('chkBalConnectCurve')?.checked,
      leadLayout: $('selBalLeadLayout')?.value || 'ballistic_tree',
      targetSpeedKmh: Math.max(5, parseNumOr('numBalTargetSpeed', 35)),
      leadRefRangeM: Math.max(100, parseNumOr('numBalLeadRefRange', 1000)),
      showHalfSpeed: $('chkBalHalfSpeed') ? !!$('chkBalHalfSpeed').checked : true,
      dropTickStyle: $('selBalDropStyle')?.value || 'bars',
      showCenterSpine: $('chkBalDropSpine') ? !!$('chkBalDropSpine').checked : true,
      showImpactVelocity: !!$('chkBalDropVel')?.checked,
      scrollBracketStyle: $('selBalScrollStyle')?.value || 'corners',
      scrollTravelGain: Math.max(0.5, Math.min(12, parseNumOr('numBalScrollGain', 2.5))),
      showLabels: $('chkBalShowLabels') ? !!$('chkBalShowLabels').checked : true,
      showFlightTime: !!$('chkBalShowTof')?.checked,
      opticZoom: Math.max(1, Math.min(30, parseNumOr('numBalOpticZoom', 8))),
      offsetX: parseNumOr('numBalOffsetX', 0),
      offsetY: parseNumOr('numBalOffsetY', 0),
      targetLayer: $('selBalLayer')?.value === 'base' ? 'base' : 'draw',
      thousandthMode: state.doc?.header?.thousandthMode || 'ussr'
    };
  }

  function updateBallisticGenModeUI() {
    const mode = $('selBalGenMode')?.value || 'stadiametric';
    if ($('balOptStadia')) $('balOptStadia').hidden = mode !== 'stadiametric';
    if ($('balOptLead')) $('balOptLead').hidden = mode !== 'lead_ladder';
    if ($('balOptDrop')) $('balOptDrop').hidden = mode !== 'drop_ladder';
    if ($('balOptScrollRf')) $('balOptScrollRf').hidden = mode !== 'linear_scroll_rf';
    if ($('balTargetDimsBox')) {
      $('balTargetDimsBox').hidden = mode !== 'stadiametric' && mode !== 'linear_scroll_rf';
    }
    const leadLayout = $('selBalLeadLayout')?.value || 'ballistic_tree';
    if ($('balLeadRefRangeRow')) {
      $('balLeadRefRangeRow').hidden = mode !== 'lead_ladder' || leadLayout !== 'horizontal_axis';
    }
  }

  function updateBallisticGenPreviewSummary() {
    const gen = window.BallisticReticleGenerator;
    const readoutEl = $('balGenReadout');
    const badgeEl = $('balGenCountBadge');
    if (!gen || !readoutEl) return;
    const cfg = readBallisticGenConfig();
    const result = gen.generateReticleGeometry(cfg);
    const s1k = result.summary.sample1000m;
    const prims = result.summary.primitiveCount;
    if (s1k && s1k.reachable) {
      readoutEl.textContent = `1000m: ${s1k.dropMils.toFixed(1)} mil · ${s1k.flightTimeSec.toFixed(2)}s · ${Math.round(s1k.impactSpeedMps)} m/s | ${prims} shapes`;
    } else {
      readoutEl.textContent = `1000m: unreachable | ${prims} shapes`;
    }
    if (badgeEl) {
      badgeEl.textContent = prims > 0 ? `${prims} items` : 'Ready';
    }
  }

  function removeBallisticGenIds(idSet) {
    if (!idSet || idSet.size === 0) return 0;
    let removed = 0;
    for (const key of ['lines', 'quads', 'circles', 'texts']) {
      const arr = state.doc[key];
      if (!Array.isArray(arr) || arr.length === 0) continue;
      const before = arr.length;
      state.doc[key] = arr.filter((item) => !idSet.has(item.id));
      removed += before - state.doc[key].length;
    }
    for (const id of idSet) {
      state.selection.delete(id);
    }
    return removed;
  }

  function initBallisticGeneratorControls() {
    const panel = $('ballisticGenPanel');
    const gen = window.BallisticReticleGenerator;
    if (!panel || !gen) return;

    const applyArchetype = (key) => {
      const arch = gen.SHELL_ARCHETYPES[key];
      if (!arch) return;
      if ($('numBalVelocity')) $('numBalVelocity').value = String(arch.muzzleVelocityMps);
      if ($('numBalDragK')) $('numBalDragK').value = String(arch.dragPerMeter);
      if ($('numBalCaliberMm')) $('numBalCaliberMm').value = String(arch.caliberMm);
      if ($('numBalMassKg')) $('numBalMassKg').value = String(arch.massKg);
      if ($('numBalCd')) $('numBalCd').value = String(arch.dragCoeff);
      updateBallisticGenPreviewSummary();
      syncAutoPreviewFromBallisticGen();
    };

    $('selBalArchetype')?.addEventListener('change', (e) => applyArchetype(e.target.value));

    $('selBalGenMode')?.addEventListener('change', () => {
      const mode = $('selBalGenMode')?.value;
      const stadiaLayout = $('selBalStadiaLayout')?.value;
      if (mode === 'stadiametric' && stadiaLayout === 'pso_curve' && Number($('numBalOffsetX')?.value) === 0 && Number($('numBalOffsetY')?.value) === 0) {
        if ($('numBalOffsetX')) $('numBalOffsetX').value = '-42';
        if ($('numBalOffsetY')) $('numBalOffsetY').value = '24';
      }
      updateBallisticGenModeUI();
      updateBallisticGenPreviewSummary();
    });

    $('selBalStadiaLayout')?.addEventListener('change', () => {
      if ($('selBalStadiaLayout')?.value === 'pso_curve' && Number($('numBalOffsetX')?.value) === 0 && Number($('numBalOffsetY')?.value) === 0) {
        if ($('numBalOffsetX')) $('numBalOffsetX').value = '-42';
        if ($('numBalOffsetY')) $('numBalOffsetY').value = '24';
      }
      updateBallisticGenPreviewSummary();
    });

    $('selBalLeadLayout')?.addEventListener('change', () => {
      updateBallisticGenModeUI();
      updateBallisticGenPreviewSummary();
    });

    $('btnComputeDragK')?.addEventListener('click', () => {
      const k = gen.computeDragPerMeterFromShell({
        caliberMm: parseFloat($('numBalCaliberMm')?.value),
        massKg: parseFloat($('numBalMassKg')?.value),
        dragCoeff: parseFloat($('numBalCd')?.value)
      });
      if ($('numBalDragK')) $('numBalDragK').value = k.toFixed(6).replace(/0+$/, '').replace(/\.$/, '');
      if ($('selBalDragModel')) $('selBalDragModel').value = 'quadratic';
      updateBallisticGenPreviewSummary();
      syncAutoPreviewFromBallisticGen();
      showToast(`Computed drag k = ${k.toFixed(6)} /m`);
    });

    const summaryInputs = [
      'numBalVelocity', 'selBalDragModel', 'numBalDragK',
      'numBalMinRange', 'numBalMaxRange', 'numBalStepRange', 'numBalLabelStep',
      'numBalTargetW', 'numBalTargetL', 'numBalTargetH',
      'chkBalShowLength', 'chkBalConnectCurve',
      'numBalTargetSpeed', 'numBalLeadRefRange', 'chkBalHalfSpeed', 'chkBalLeadCurve',
      'selBalDropStyle', 'chkBalDropSpine', 'chkBalDropVel',
      'selBalScrollStyle', 'numBalScrollGain',
      'chkBalShowLabels', 'chkBalShowTof', 'numBalOpticZoom', 'numBalOffsetX', 'numBalOffsetY', 'selBalLayer'
    ];
    for (const id of summaryInputs) {
      const el = $(id);
      if (!el) continue;
      const isBallisticShellInput = id === 'numBalVelocity' || id === 'selBalDragModel' || id === 'numBalDragK';
      const onUpdate = () => {
        updateBallisticGenPreviewSummary();
        if (isBallisticShellInput) syncAutoPreviewFromBallisticGen();
      };
      el.addEventListener('change', onUpdate);
      if (el.type === 'number') el.addEventListener('input', onUpdate);
    }

    $('btnBalGenerate')?.addEventListener('click', () => {
      const cfg = readBallisticGenConfig();
      const result = gen.generateReticleGeometry({ ...cfg, nextId: BlkParser.nextId });
      if (result.summary.primitiveCount === 0) {
        showToast('No reachable range marks for the current shell parameters', 'warn');
        return;
      }

      if ($('chkBalReplaceLast')?.checked && state.lastBallisticGenIds.size > 0) {
        removeBallisticGenIds(state.lastBallisticGenIds);
      }

      const newIds = new Set();
      for (const l of result.lines) { state.doc.lines.push(l); newIds.add(l.id); }
      for (const q of result.quads) { state.doc.quads.push(q); newIds.add(q.id); }
      for (const c of result.circles) { state.doc.circles.push(c); newIds.add(c.id); }
      for (const t of result.texts) { state.doc.texts.push(t); newIds.add(t.id); }

      state.lastBallisticGenIds = newIds;
      if ($('btnBalUndo')) $('btnBalUndo').disabled = newIds.size === 0;
      if (cfg.targetLayer === 'base' && !state.layers.base.visible) {
        state.layers.base.visible = true;
        if ($('btnBaseVis')) {
          $('btnBaseVis').classList.add('active');
          $('btnBaseVis').setAttribute('aria-pressed', 'true');
        }
        updateMotionLegend();
        updateLayerLegend();
      } else if (cfg.targetLayer === 'draw' && !state.layers.draw.visible) {
        state.layers.draw.visible = true;
        if ($('btnDrawVis')) {
          $('btnDrawVis').classList.add('active');
          $('btnDrawVis').setAttribute('aria-pressed', 'true');
        }
        updateMotionLegend();
        updateLayerLegend();
      }

      pushHistory();
      updateSelectionUI();
      requestRender();
      showToast(`Generated ${result.summary.primitiveCount} ballistic shapes (${result.summary.rowCount} ranges)`);
    });

    $('btnBalUndo')?.addEventListener('click', () => {
      if (state.lastBallisticGenIds.size === 0) return;
      const removed = removeBallisticGenIds(state.lastBallisticGenIds);
      state.lastBallisticGenIds.clear();
      if ($('btnBalUndo')) $('btnBalUndo').disabled = true;
      if (removed > 0) {
        pushHistory();
        updateSelectionUI();
        requestRender();
        showToast(`Removed ${removed} generated ballistic shape(s)`);
      }
    });

    $('btnBalPreviewRange')?.addEventListener('click', () => {
      const cfg = readBallisticGenConfig();
      state.rangePreview.shellKey = 'auto';
      if ($('selPreviewShell')) $('selPreviewShell').value = 'auto';
      state.rangePreview.speed = cfg.muzzleVelocityMps;
      state.rangePreview.dragK = cfg.dragModel === 'vacuum' ? 0 : cfg.dragPerMeter;
      state.rangePreview.maxDistance = Math.max(
        Math.min(MAX_RANGE_PREVIEW_DISTANCE, cfg.maxRangeM),
        state.rangePreview.maxDistance
      );
      setRangePreviewOpen(true);
      if (state.rangePreview.distance === 0) {
        const jumpD = Math.min(state.rangePreview.maxDistance, Math.max(cfg.minRangeM, 800));
        setPreviewDistance(jumpD);
        state.rangePreview.playing = true;
      }
      syncRangePreviewUI();
      if (state.rangePreview.playing) scheduleFrame();
      requestRender();
    });

    updateBallisticGenModeUI();
    updateBallisticGenPreviewSummary();
  }

  // =========================================================================
  // Boot
  // =========================================================================
  syncThemeColorsFromCss();
  initUI();
  initRadialAndPreviewControls();
  initHudPresetControls();
  initBallisticGeneratorControls();
  resizeCanvas();
  window.addEventListener('resize', resizeCanvas);
  window.addEventListener('scroll', refreshCanvasRect, true);
  window.addEventListener('load', resizeCanvas);
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(resizeCanvas).observe(stage);
  }
  setTool('select');

  const initialNames = naturalSortNames(Object.keys(state.sightsCatalog));
  window.addEventListener('beforeunload', () => {
    if (state.autosaveTimer) saveAutosaveNow();
  });

  if (initialNames.length > 0) {
    const firstKey = state.sightsCatalog['3.blk'] ? '3.blk' : initialNames[0];
    $('presetSelect').value = firstKey;
    loadBlkDocument(state.sightsCatalog[firstKey], firstKey, false);
  } else {
    resetHistory();
    fitView();
  }

  checkPendingAutosave();
  scheduleFrame();
})();
