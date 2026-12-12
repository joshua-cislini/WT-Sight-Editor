(function (global) {
  'use strict';

  /**
   * Calibrated War Thunder HUD symbol glyph metrics (symbols_skyquake.ttf).
   * U+2512 ("┒") renders as a solid filled circle in-game and exports via drawTexts color:c.
   */
  const WT_TEXT_METRICS = Object.freeze({
    DOT_GLYPH: '\u2512',
    HBAR_GLYPH: '\u252A',
    VBAR_GLYPH: '\u2503',
    SIZE_SCALE: 0.018,
    BASELINE_OFFSET: 0.43,
    X_OFFSET_EM: 0.018,
    CIRCLE_RADIUS_EM: (754.0 / 2048) * 0.96,
    CIRCLE_TOTAL_EM: 2043.0 / 2048,
    CIRCLE_ARC_X_EM: 0.49885,
    RENDERED_X_SHIFT_EM: 0.018 + 0.5 * (1 - 0.96) - 0.5 * (1 - 0.96) * (2043.0 / 2048),
    RENDERED_Y_SHIFT_EM: 0.43 - (0.3555 - 0.96 * 0.3166) - 0.96 * (648.5 / 2048)
  });

  function createPrng(seed) {
    let s = (seed >>> 0) || 0x9e3779b9;
    return function nextRand() {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function buildDiscSpanTable(maxRadius) {
    const cap = Math.max(1, maxRadius | 0);
    const table = new Array(cap + 1);
    for (let r = 1; r <= cap; r++) {
      const spans = new Int16Array(r * 2 + 1);
      const r2 = r * r;
      for (let dy = -r; dy <= r; dy++) {
        spans[dy + r] = Math.floor(Math.sqrt(Math.max(0, r2 - dy * dy)));
      }
      table[r] = spans;
    }
    return table;
  }

  function edt1d(f, n, out, v, z) {
    let k = 0;
    v[0] = 0;
    z[0] = -1e15;
    z[1] = 1e15;
    for (let q = 1; q < n; q++) {
      let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (k > 0 && s <= z[k]) {
        k--;
        s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      }
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = 1e15;
    }
    k = 0;
    for (let q = 0; q < n; q++) {
      while (z[k + 1] < q) k++;
      const dx = q - v[k];
      out[q] = dx * dx + f[v[k]];
    }
  }

  /**
   * Exact O(W*H) Euclidean distance transform to nearest transparent pixel.
   */
  function computeClearanceField(width, height, opaqueMask) {
    const N = width * height;
    const tmp = new Float32Array(N);
    const dist = new Float32Array(N);
    const maxDim = Math.max(width, height);
    const f = new Float32Array(maxDim);
    const d = new Float32Array(maxDim);
    const v = new Int32Array(maxDim);
    const z = new Float32Array(maxDim + 1);
    const INF = 1e9;

    for (let x = 0; x < width; x++) {
      for (let y = 0; y < height; y++) {
        f[y] = opaqueMask[y * width + x] ? INF : 0;
      }
      edt1d(f, height, d, v, z);
      for (let y = 0; y < height; y++) {
        tmp[y * width + x] = d[y];
      }
    }

    for (let y = 0; y < height; y++) {
      const row = y * width;
      for (let x = 0; x < width; x++) {
        f[x] = tmp[row + x];
      }
      edt1d(f, width, d, v, z);
      for (let x = 0; x < width; x++) {
        dist[row + x] = Math.sqrt(d[x]);
      }
    }

    return dist;
  }

  /**
   * 3x3 Scharr gradient importance field normalized to [0, 1].
   */
  function computeDetailField(width, height, rgb, opaqueMask, hasAlpha) {
    const N = width * height;
    const luma = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const i3 = i * 3;
      luma[i] = 0.299 * rgb[i3] + 0.587 * rgb[i3 + 1] + 0.114 * rgb[i3 + 2];
    }

    const detail = new Float32Array(N);
    const detailIndices = [];
    for (let y = 1; y < height - 1; y++) {
      const r0 = (y - 1) * width;
      const r1 = y * width;
      const r2 = (y + 1) * width;
      for (let x = 1; x < width - 1; x++) {
        const p = r1 + x;
        if (hasAlpha && !opaqueMask[p]) continue;
        const c = luma[p];
        const s = (idx) => (!hasAlpha || opaqueMask[idx]) ? luma[idx] : c;

        const a00 = s(r0 + x - 1), a01 = s(r0 + x), a02 = s(r0 + x + 1);
        const a10 = s(r1 + x - 1),                  a12 = s(r1 + x + 1);
        const a20 = s(r2 + x - 1), a21 = s(r2 + x), a22 = s(r2 + x + 1);

        const gx = 3 * (a02 - a00 + a22 - a20) + 10 * (a12 - a10);
        const gy = 3 * (a20 - a00 + a22 - a02) + 10 * (a21 - a01);
        const mag = Math.min(1, Math.hypot(gx, gy) / (255 * 14));
        const val = Math.pow(mag, 0.85);
        detail[p] = val;
        if (val > 0.08) detailIndices.push(p);
      }
    }

    return { detail, detailIndices };
  }

  /**
   * Build an incremental 3-phase residual-error circle-packing session for War Thunder color dots.
   * Phases: 'undercoat' (variance quadtree) -> 'refine' (tile error + coordinate search) -> 'silhouette'.
   */
  function createSession(imageData, params = {}) {
    const W = (imageData && imageData.width) | 0;
    const H = (imageData && imageData.height) | 0;
    const rawData = (imageData && imageData.data) || new Uint8ClampedArray(0);
    const N = W * H;

    if (W <= 0 || H <= 0 || rawData.length < N * 4) {
      return {
        isEmpty: true,
        step() {
          return { done: true, step: 0, total: 1, percent: 100, stage: 'done', elements: [] };
        },
        getSnapshot() {
          return [];
        }
      };
    }

    const targetBudget = Math.max(1, Math.min(8000, parseInt(params.budget, 10) || 3000));
    const edgeSensitivity = Math.max(0.1, Math.min(3.0, parseFloat(params.edgeSensitivity) || 1.0));
    const clampToRect = params.clampToRect !== false;
    const preserveAlpha = params.preserveAlpha !== false;

    const ALPHA_CUTOFF = 96;
    const UNCOVERED_ERR = 48000;
    const SPILL_PENALTY = 280;

    let seed = (W * 73856093) ^ (H * 19349663) ^ (targetBudget * 83492791);
    let hasAlpha = false;
    const stepSample = Math.max(1, Math.floor(N / 1024));
    for (let i = 0; i < N; i += stepSample) {
      const a = rawData[i * 4 + 3];
      if (preserveAlpha && a < 240) hasAlpha = true;
      seed = (seed * 1664525 + rawData[i * 4] + (rawData[i * 4 + 1] << 8) + (rawData[i * 4 + 2] << 16)) | 0;
    }
    if (preserveAlpha && !hasAlpha) {
      for (let i = 3; i < rawData.length; i += 8) {
        if (rawData[i] < 240) {
          hasAlpha = true;
          break;
        }
      }
    }

    const rand = createPrng(seed);
    const opaqueMask = new Uint8Array(N);
    const opaqueIndices = [];
    const targetRgb = new Uint8Array(N * 3);
    const targetSq = new Float32Array(N);
    const covered = new Uint8Array(N);
    const pixelErr = new Float32Array(N);

    for (let i = 0; i < N; i++) {
      const i4 = i * 4;
      const i3 = i * 3;
      const tr = rawData[i4];
      const tg = rawData[i4 + 1];
      const tb = rawData[i4 + 2];
      targetRgb[i3] = tr;
      targetRgb[i3 + 1] = tg;
      targetRgb[i3 + 2] = tb;
      targetSq[i] = tr * tr + tg * tg + tb * tb;

      const isOpaque = (!hasAlpha || rawData[i4 + 3] >= ALPHA_CUTOFF) ? 1 : 0;
      opaqueMask[i] = isOpaque;
      if (isOpaque) opaqueIndices.push(i);
    }

    if (opaqueIndices.length === 0) {
      return {
        isEmpty: true,
        step() {
          return { done: true, step: 0, total: targetBudget, percent: 100, stage: 'done', elements: [] };
        },
        getSnapshot() {
          return [];
        }
      };
    }

    const TILE_SIZE = 8;
    const tilesX = Math.max(1, Math.ceil(W / TILE_SIZE));
    const tilesY = Math.max(1, Math.ceil(H / TILE_SIZE));
    const numTiles = tilesX * tilesY;
    const tileErr = new Float32Array(numTiles);

    for (let y = 0; y < H; y++) {
      const row = y * W;
      const ty = (y / TILE_SIZE) | 0;
      const tRow = ty * tilesX;
      for (let x = 0; x < W; x++) {
        const p = row + x;
        if (!opaqueMask[p]) continue;
        pixelErr[p] = UNCOVERED_ERR;
        tileErr[tRow + ((x / TILE_SIZE) | 0)] += UNCOVERED_ERR;
      }
    }

    const clearance = hasAlpha ? computeClearanceField(W, H, opaqueMask) : null;
    const { detail, detailIndices } = computeDetailField(W, H, targetRgb, opaqueMask, hasAlpha);

    const startMaxR = Math.max(2, Math.min(96, Math.round(Math.min(W, H) * 0.22)));
    const discSpans = buildDiscSpanTable(startMaxR);

    function maxSafeRadius(x, y, desiredMaxR, tight = false) {
      let lim = Math.min(startMaxR, desiredMaxR);
      if (clampToRect) {
        const borderLim = Math.min(x + 0.5, W - 0.5 - x, y + 0.5, H - 0.5 - y);
        lim = Math.min(lim, borderLim);
      }
      if (clearance) {
        const d = clearance[y * W + x];
        const alphaLim = tight
          ? Math.max(1, d - 0.25)
          : (d <= 6 ? d + 0.35 : Math.max(6.35, d - Math.min(2.0, (d - 6) * 0.18)));
        lim = Math.min(lim, alphaLim);
      }
      return Math.max(1, Math.min(startMaxR, Math.round(lim)));
    }

    function scoreDisc(cx, cy, rad) {
      const r = Math.max(1, Math.min(startMaxR, rad | 0));
      const spans = discSpans[r];
      const y0 = Math.max(0, cy - r);
      const y1 = Math.min(H - 1, cy + r);

      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let sumSq = 0;
      let sumErr = 0;
      let count = 0;
      let spill = 0;

      for (let y = y0; y <= y1; y++) {
        const dx = spans[y - cy + r];
        const x0 = Math.max(0, cx - dx);
        const x1 = Math.min(W - 1, cx + dx);
        const row = y * W;
        for (let x = x0; x <= x1; x++) {
          const p = row + x;
          if (!opaqueMask[p]) {
            spill++;
            continue;
          }
          const p3 = p * 3;
          sumR += targetRgb[p3];
          sumG += targetRgb[p3 + 1];
          sumB += targetRgb[p3 + 2];
          sumSq += targetSq[p];
          sumErr += pixelErr[p];
          count++;
        }
      }

      if (count < 1) return { gain: -1e12, r: 0, g: 0, b: 0, count: 0 };
      const afterSse = sumSq - (sumR * sumR + sumG * sumG + sumB * sumB) / count;
      const gain = sumErr - afterSse - spill * SPILL_PENALTY;
      return {
        gain,
        r: Math.round(sumR / count),
        g: Math.round(sumG / count),
        b: Math.round(sumB / count),
        count
      };
    }

    function paintDisc(cx, cy, rad, cr, cg, cb) {
      const r = Math.max(1, Math.min(startMaxR, rad | 0));
      const spans = discSpans[r];
      const y0 = Math.max(0, cy - r);
      const y1 = Math.min(H - 1, cy + r);

      for (let y = y0; y <= y1; y++) {
        const dx = spans[y - cy + r];
        const x0 = Math.max(0, cx - dx);
        const x1 = Math.min(W - 1, cx + dx);
        const row = y * W;
        const tRow = ((y / TILE_SIZE) | 0) * tilesX;
        for (let x = x0; x <= x1; x++) {
          const p = row + x;
          if (!opaqueMask[p]) continue;
          const p3 = p * 3;
          covered[p] = 1;
          const dr = targetRgb[p3] - cr;
          const dg = targetRgb[p3 + 1] - cg;
          const db = targetRgb[p3 + 2] - cb;
          const newErr = dr * dr + dg * dg + db * db;
          const oldErr = pixelErr[p];
          pixelErr[p] = newErr;
          const tIdx = tRow + ((x / TILE_SIZE) | 0);
          tileErr[tIdx] = Math.max(0, tileErr[tIdx] + (newErr - oldErr));
        }
      }
    }

    function toNormDot(cx, cy, r, cr, cg, cb) {
      return {
        nx: cx / W,
        ny: cy / H,
        nr: r / W,
        r: cr,
        g: cg,
        b: cb
      };
    }

    // Build variance-driven quadtree regions for the undercoat phase
    function buildUndercoatRegions(maxUndercoat) {
      const leaves = [];
      const queue = [{ x: 0, y: 0, w: W, h: H }];
      const varThreshold = 420;
      const minCell = Math.max(12, Math.round(Math.min(W, H) / 28));

      let qHead = 0;
      while (qHead < queue.length && (queue.length - qHead + leaves.length) < maxUndercoat * 3) {
        const cell = queue[qHead++];
        let sumR = 0, sumG = 0, sumB = 0, sumSq = 0;
        let sumX = 0, sumY = 0, cnt = 0;
        const stride = (cell.w > 48 || cell.h > 48) ? 2 : 1;

        for (let y = cell.y; y < cell.y + cell.h; y += stride) {
          const row = y * W;
          for (let x = cell.x; x < cell.x + cell.w; x += stride) {
            const p = row + x;
            if (!opaqueMask[p]) continue;
            const p3 = p * 3;
            sumR += targetRgb[p3];
            sumG += targetRgb[p3 + 1];
            sumB += targetRgb[p3 + 2];
            sumSq += targetSq[p];
            sumX += x;
            sumY += y;
            cnt++;
          }
        }

        if (cnt === 0) continue;
        const avgSq = (sumR * sumR + sumG * sumG + sumB * sumB) / cnt;
        const variance = Math.max(0, (sumSq - avgSq) / cnt);

        const mustFitDisc = Math.hypot(cell.w, cell.h) * 0.56 > startMaxR * 0.92;
        const canSplit = cell.w >= minCell * 2 || cell.h >= minCell * 2;
        if (canSplit && (mustFitDisc || variance > varThreshold) && leaves.length + (queue.length - qHead) + 4 <= maxUndercoat * 2) {
          const hw = Math.floor(cell.w / 2);
          const hh = Math.floor(cell.h / 2);
          const rw = cell.w - hw;
          const rh = cell.h - hh;
          if (hw > 0 && hh > 0) queue.push({ x: cell.x, y: cell.y, w: hw, h: hh });
          if (rw > 0 && hh > 0) queue.push({ x: cell.x + hw, y: cell.y, w: rw, h: hh });
          if (hw > 0 && rh > 0) queue.push({ x: cell.x, y: cell.y + hh, w: hw, h: rh });
          if (rw > 0 && rh > 0) queue.push({ x: cell.x + hw, y: cell.y + hh, w: rw, h: rh });
        } else {
          leaves.push({
            cx: Math.max(0, Math.min(W - 1, Math.round(sumX / cnt))),
            cy: Math.max(0, Math.min(H - 1, Math.round(sumY / cnt))),
            rad: Math.max(2, Math.round(Math.hypot(cell.w, cell.h) * 0.56)),
            score: variance * cnt
          });
        }
      }

      leaves.sort((a, b) => b.score - a.score);
      if (leaves.length > maxUndercoat) leaves.length = maxUndercoat;
      return leaves;
    }

    const undercoatCap = Math.max(1, Math.min(Math.floor(targetBudget * 0.14), 320));
    const undercoatQueue = buildUndercoatRegions(undercoatCap);
    const silhouetteReserve = hasAlpha ? Math.min(Math.floor(targetBudget * 0.08), 240) : 0;

    const undercoatDots = [];
    const silhouetteDots = [];
    const refineDots = [];
    const allDots = [];

    let stage = 'undercoat';
    let undercoatCursor = 0;
    let refineBudget = Math.max(0, targetBudget - undercoatQueue.length - silhouetteReserve);
    let refineStep = 0;

    function runUndercoatBatch(limit) {
      let ran = 0;
      while (undercoatCursor < undercoatQueue.length && ran < limit && allDots.length < targetBudget) {
        const reg = undercoatQueue[undercoatCursor++];
        const r = maxSafeRadius(reg.cx, reg.cy, reg.rad, hasAlpha);
        if (clearance && clearance[reg.cy * W + reg.cx] < 1.25) continue;
        const evalRes = scoreDisc(reg.cx, reg.cy, r);
        if (evalRes.count > 0) {
          paintDisc(reg.cx, reg.cy, r, evalRes.r, evalRes.g, evalRes.b);
          const dot = toNormDot(reg.cx, reg.cy, r, evalRes.r, evalRes.g, evalRes.b);
          undercoatDots.push(dot);
          allDots.push(dot);
          ran++;
        }
      }
      if (undercoatCursor >= undercoatQueue.length) {
        refineBudget = Math.max(0, targetBudget - allDots.length - silhouetteReserve);
        stage = refineBudget > 0 ? 'refine' : (hasAlpha ? 'silhouette' : 'done');
      }
      return ran;
    }

    function pickCandidateCenter(edgeMix) {
      if (detailIndices.length > 0 && rand() < edgeMix) {
        const p = detailIndices[(rand() * detailIndices.length) | 0];
        let x = p % W;
        let y = (p / W) | 0;
        if (rand() < 0.5) {
          x = Math.max(0, Math.min(W - 1, x + (((rand() * 5) | 0) - 2)));
          y = Math.max(0, Math.min(H - 1, y + (((rand() * 5) | 0) - 2)));
        }
        if (opaqueMask[y * W + x]) return { x, y };
      }

      // 4-way tournament on residual tile error
      let bestTile = (rand() * numTiles) | 0;
      let bestTileErr = tileErr[bestTile];
      for (let t = 1; t < 4; t++) {
        const cand = (rand() * numTiles) | 0;
        if (tileErr[cand] > bestTileErr) {
          bestTileErr = tileErr[cand];
          bestTile = cand;
        }
      }

      if (bestTileErr > 0) {
        const tx = bestTile % tilesX;
        const ty = (bestTile / tilesX) | 0;
        const x0 = tx * TILE_SIZE;
        const y0 = ty * TILE_SIZE;
        const x1 = Math.min(W, x0 + TILE_SIZE);
        const y1 = Math.min(H, y0 + TILE_SIZE);
        let peakX = x0;
        let peakY = y0;
        let peakE = -1;
        for (let y = y0; y < y1; y++) {
          const row = y * W;
          for (let x = x0; x < x1; x++) {
            const p = row + x;
            if (!opaqueMask[p]) continue;
            if (pixelErr[p] > peakE) {
              peakE = pixelErr[p];
              peakX = x;
              peakY = y;
            }
          }
        }
        if (peakE >= 0) return { x: peakX, y: peakY };
      }

      const fallback = opaqueIndices[(rand() * opaqueIndices.length) | 0];
      return { x: fallback % W, y: (fallback / W) | 0 };
    }

    function runOneRefineStep() {
      const progress = refineBudget > 0 ? Math.min(1, refineStep / refineBudget) : 1;
      const radiusCap = Math.max(2, Math.round(startMaxR * Math.pow(1 - progress, 2.35) + 2));
      const edgeMix = Math.min(0.75, edgeSensitivity * (0.25 + 0.35 * progress));

      let bestX = 0;
      let bestY = 0;
      let bestR = 1;
      let bestScore = { gain: -1e12, r: 0, g: 0, b: 0, count: 0 };

      const PROPOSALS = 24;
      for (let i = 0; i < PROPOSALS; i++) {
        const center = pickCandidateCenter(edgeMix);
        const pIdx = center.y * W + center.x;
        let rMax = maxSafeRadius(center.x, center.y, radiusCap, false);
        const edgeStrength = detail[pIdx] * edgeSensitivity;
        if (edgeStrength > 0.15) {
          rMax = Math.max(1, Math.min(rMax, Math.round(rMax / (1 + edgeStrength * 2.5))));
        }
        const candR = Math.max(1, Math.min(rMax, Math.floor(Math.pow(rand(), 1.8) * rMax) + 1));
        const sc = scoreDisc(center.x, center.y, candR);
        if (sc.gain > bestScore.gain) {
          bestScore = sc;
          bestX = center.x;
          bestY = center.y;
          bestR = candR;
        }
      }

      // Deterministic multi-scale coordinate pattern search around winner
      let delta = Math.max(1, Math.floor(bestR * 0.35));
      let searchIter = 0;
      while (delta >= 1 && searchIter < 16) {
        searchIter++;
        let improved = false;
        const dirs = [
          [delta, 0, 0], [-delta, 0, 0],
          [0, delta, 0], [0, -delta, 0],
          [0, 0, delta], [0, 0, -delta]
        ];
        for (let d = 0; d < dirs.length; d++) {
          const nx = bestX + dirs[d][0];
          const ny = bestY + dirs[d][1];
          if (nx < 0 || nx >= W || ny < 0 || ny >= H || !opaqueMask[ny * W + nx]) continue;
          const rLimit = maxSafeRadius(nx, ny, radiusCap, false);
          const nr = Math.max(1, Math.min(rLimit, bestR + dirs[d][2]));
          const sc = scoreDisc(nx, ny, nr);
          if (sc.gain > bestScore.gain) {
            bestScore = sc;
            bestX = nx;
            bestY = ny;
            bestR = nr;
            improved = true;
          }
        }
        if (!improved) delta = delta >> 1;
      }

      if (bestScore.count <= 0 || bestScore.gain <= 0) {
        return false;
      }

      paintDisc(bestX, bestY, bestR, bestScore.r, bestScore.g, bestScore.b);
      const dot = toNormDot(bestX, bestY, bestR, bestScore.r, bestScore.g, bestScore.b);
      refineDots.push(dot);
      allDots.push(dot);
      refineStep++;
      return true;
    }

    function runSilhouettePass() {
      if (!hasAlpha || !clearance) {
        stage = 'done';
        return;
      }

      // Cover any uncovered opaque interior or boundary pixels safely without spilling outside alpha
      const gaps = [];
      for (let i = 0; i < opaqueIndices.length; i++) {
        const p = opaqueIndices[i];
        if (!covered[p] || clearance[p] <= 2.0) {
          gaps.push(p);
        }
      }

      // Prioritize strictly uncovered pixels before thin edge touch-ups
      gaps.sort((a, b) => (covered[a] - covered[b]) || (clearance[b] - clearance[a]));

      const maxSilhouetteDots = Math.max(0, targetBudget - undercoatDots.length - refineDots.length);
      for (let i = 0; i < gaps.length && silhouetteDots.length < maxSilhouetteDots; i++) {
        const p = gaps[i];
        if (covered[p] && clearance[p] > 1.5) continue;
        const cx = p % W;
        const cy = (p / W) | 0;
        const r = maxSafeRadius(cx, cy, 4, true);
        const sc = scoreDisc(cx, cy, r);
        if (sc.count > 0 && (!covered[p] || sc.gain > 0)) {
          paintDisc(cx, cy, r, sc.r, sc.g, sc.b);
          silhouetteDots.push(toNormDot(cx, cy, r, sc.r, sc.g, sc.b));
        }
      }

      // Order undercoat + silhouette underneath foreground refinement dots
      allDots.length = 0;
      for (let i = 0; i < undercoatDots.length; i++) allDots.push(undercoatDots[i]);
      for (let i = 0; i < silhouetteDots.length; i++) allDots.push(silhouetteDots[i]);
      for (let i = 0; i < refineDots.length; i++) allDots.push(refineDots[i]);
      if (allDots.length > targetBudget) allDots.length = targetBudget;
      stage = 'done';
    }

    function step(maxBatchSteps = 80) {
      const budgetCap = Math.max(1, maxBatchSteps | 0);
      let used = 0;

      if (stage === 'undercoat') {
        used += runUndercoatBatch(budgetCap);
      }

      while (stage === 'refine' && used < budgetCap) {
        if (refineStep >= refineBudget || allDots.length >= targetBudget - silhouetteReserve) {
          stage = hasAlpha ? 'silhouette' : 'done';
          break;
        }
        const ok = runOneRefineStep();
        used++;
        if (!ok) {
          stage = hasAlpha ? 'silhouette' : 'done';
          break;
        }
      }

      if (stage === 'silhouette') {
        runSilhouettePass();
      }

      const pct = stage === 'done'
        ? 100
        : Math.min(99, Math.round((allDots.length / Math.max(1, targetBudget - silhouetteReserve)) * 96));

      return {
        done: stage === 'done',
        step: allDots.length,
        total: targetBudget,
        percent: pct,
        stage,
        elements: stage === 'done' ? allDots : null
      };
    }

    function getSnapshot() {
      return allDots.length > targetBudget ? allDots.slice(0, targetBudget) : allDots.slice();
    }

    return {
      isEmpty: false,
      step,
      getSnapshot
    };
  }

  global.ColorDotsEngine = {
    WT_TEXT_METRICS,
    createSession
  };
})(typeof self !== 'undefined' ? self : window);
