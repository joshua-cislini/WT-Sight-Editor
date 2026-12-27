/**
 * WT Reticle Studio - Clean-Room Ballistic & Stadiametric Reticle Generator
 *
 * Implements standard point-mass exterior ballistics (RK4 quadratic drag &
 * closed-form vacuum parabola), angular mil trigonometry, and procedural
 * geometry builders emitting War Thunder CDK reticle primitives.
 */
(function (global) {
  'use strict';

  const STANDARD_GRAVITY = 9.80665;
  const SEA_LEVEL_AIR_DENSITY = 1.225;
  const MAX_RANGE_STEPS = 80;
  const LINEAR_SCROLL_PIVOT_OFFSET = -50000;

  const SHELL_ARCHETYPES = Object.freeze({
    apfsds: Object.freeze({
      label: 'APFSDS (Sabot Rod)',
      muzzleVelocityMps: 1650,
      dragPerMeter: 0.000042,
      caliberMm: 26,
      massKg: 4.3,
      dragCoeff: 0.30
    }),
    apds: Object.freeze({
      label: 'APDS (Sub-Caliber)',
      muzzleVelocityMps: 1220,
      dragPerMeter: 0.000075,
      caliberMm: 50,
      massKg: 3.8,
      dragCoeff: 0.30
    }),
    apcbc: Object.freeze({
      label: 'APCBC / APHE (Full-Caliber)',
      muzzleVelocityMps: 935,
      dragPerMeter: 0.000110,
      caliberMm: 75,
      massKg: 6.8,
      dragCoeff: 0.28
    }),
    heat_fs: Object.freeze({
      label: 'HEAT-FS (Fin-Stabilized)',
      muzzleVelocityMps: 1050,
      dragPerMeter: 0.000145,
      caliberMm: 105,
      massKg: 11.5,
      dragCoeff: 0.40
    }),
    he: Object.freeze({
      label: 'HE (High-Explosive)',
      muzzleVelocityMps: 700,
      dragPerMeter: 0.000165,
      caliberMm: 85,
      massKg: 9.5,
      dragCoeff: 0.38
    }),
    howitzer: Object.freeze({
      label: 'Low-Velocity Howitzer',
      muzzleVelocityMps: 420,
      dragPerMeter: 0.000180,
      caliberMm: 152,
      massKg: 40.0,
      dragCoeff: 0.36
    }),
    autocannon: Object.freeze({
      label: 'Autocannon AP/HE',
      muzzleVelocityMps: 1000,
      dragPerMeter: 0.000320,
      caliberMm: 30,
      massKg: 0.39,
      dragCoeff: 0.36
    })
  });

  function clamp(val, min, max) {
    return val < min ? min : (val > max ? max : val);
  }

  function roundCoord(val) {
    if (!Number.isFinite(val)) return 0;
    const r = Math.round(val * 10000) / 10000;
    return Object.is(r, -0) ? 0 : r;
  }

  function getMilsPerRadian(thousandthMode) {
    if (thousandthMode === 'nato') return 6400 / (2 * Math.PI);
    if (thousandthMode === 'real') return 1000;
    return 6000 / (2 * Math.PI);
  }

  function computeDragPerMeterFromShell(spec) {
    const caliberMm = Number(spec?.caliberMm);
    const massKg = Number(spec?.massKg);
    const dragCoeff = Number(spec?.dragCoeff);
    if (!Number.isFinite(caliberMm) || !Number.isFinite(massKg) || !Number.isFinite(dragCoeff)) {
      return 0;
    }
    if (caliberMm <= 0 || massKg <= 0 || dragCoeff < 0) {
      return 0;
    }
    const diamM = caliberMm / 1000;
    const k = (SEA_LEVEL_AIR_DENSITY * dragCoeff * Math.PI * diamM * diamM) / (8 * massKg);
    return clamp(k, 0, 0.005);
  }

  function simulateFlightToRange(angleRad, targetRangeM, muzzleV, dragK, dt = 0.01, maxTimeS = 40) {
    const cosA = Math.cos(angleRad);
    const sinA = Math.sin(angleRad);
    let x = 0;
    let y = 0;
    let vx = muzzleV * cosA;
    let vy = muzzleV * sinA;
    let t = 0;

    const deriv = (cvx, cvy) => {
      const speed = Math.hypot(cvx, cvy);
      return {
        dx: cvx,
        dy: cvy,
        dvx: -dragK * speed * cvx,
        dvy: -STANDARD_GRAVITY - dragK * speed * cvy
      };
    };

    const steps = Math.ceil(maxTimeS / dt);
    for (let i = 0; i < steps; i++) {
      const prevX = x;
      const prevY = y;
      const prevT = t;
      const prevSpeed = Math.hypot(vx, vy);

      const k1 = deriv(vx, vy);
      const k2 = deriv(vx + 0.5 * dt * k1.dvx, vy + 0.5 * dt * k1.dvy);
      const k3 = deriv(vx + 0.5 * dt * k2.dvx, vy + 0.5 * dt * k2.dvy);
      const k4 = deriv(vx + dt * k3.dvx, vy + dt * k3.dvy);

      x += (dt / 6) * (k1.dx + 2 * k2.dx + 2 * k3.dx + k4.dx);
      y += (dt / 6) * (k1.dy + 2 * k2.dy + 2 * k3.dy + k4.dy);
      vx += (dt / 6) * (k1.dvx + 2 * k2.dvx + 2 * k3.dvx + k4.dvx);
      vy += (dt / 6) * (k1.dvy + 2 * k2.dvy + 2 * k3.dvy + k4.dvy);
      t += dt;

      if (x >= targetRangeM) {
        const span = x - prevX;
        const frac = span > 1e-9 ? clamp((targetRangeM - prevX) / span, 0, 1) : 1;
        const endSpeed = Math.hypot(vx, vy);
        return {
          reached: true,
          yAtRange: prevY + frac * (y - prevY),
          flightTimeSec: prevT + frac * dt,
          impactSpeedMps: prevSpeed + frac * (endSpeed - prevSpeed)
        };
      }

      if (vx <= 1 || y < -targetRangeM * 1.5 - 500) {
        break;
      }
    }

    return {
      reached: false,
      yAtRange: y,
      flightTimeSec: t,
      impactSpeedMps: Math.hypot(vx, vy)
    };
  }

  function solveTrajectoryAtRange(rangeMeters, params = {}) {
    const r = Number(rangeMeters);
    const muzzleV = Math.max(10, Number(params.muzzleVelocityMps) || 935);
    const dragK = clamp(Number.isFinite(Number(params.dragPerMeter)) ? Number(params.dragPerMeter) : 0.00011, 0, 0.005);
    const dragModel = params.dragModel === 'vacuum' ? 'vacuum' : 'quadratic';
    const milsPerRad = getMilsPerRadian(params.thousandthMode || 'ussr');

    if (!Number.isFinite(r) || r <= 0) {
      return {
        rangeMeters: 0,
        reachable: true,
        dropRad: 0,
        dropMils: 0,
        flightTimeSec: 0,
        impactSpeedMps: muzzleV
      };
    }

    if (dragModel === 'vacuum' || dragK < 1e-8) {
      const sinTwoA = (STANDARD_GRAVITY * r) / (muzzleV * muzzleV);
      if (sinTwoA >= 0.985) {
        return {
          rangeMeters: r,
          reachable: false,
          dropRad: 0,
          dropMils: 0,
          flightTimeSec: 0,
          impactSpeedMps: 0
        };
      }
      const alpha = 0.5 * Math.asin(sinTwoA);
      const flightTimeSec = r / (muzzleV * Math.cos(alpha));
      return {
        rangeMeters: r,
        reachable: true,
        dropRad: alpha,
        dropMils: alpha * milsPerRad,
        flightTimeSec,
        impactSpeedMps: muzzleV
      };
    }

    const maxAngle = Math.PI / 4;
    const minAngle = 1e-6;
    const tEst = (Math.exp(Math.min(10, dragK * r)) - 1) / (dragK * muzzleV);
    let a0 = clamp(Math.atan((0.5 * STANDARD_GRAVITY * tEst * tEst) / r), minAngle, maxAngle * 0.9);
    let s0 = simulateFlightToRange(a0, r, muzzleV, dragK);

    if (!s0.reached) {
      // Check if steeper elevation can still reach target range
      const probe = simulateFlightToRange(maxAngle * 0.95, r, muzzleV, dragK);
      if (!probe.reached || probe.yAtRange < 0) {
        return {
          rangeMeters: r,
          reachable: false,
          dropRad: 0,
          dropMils: 0,
          flightTimeSec: 0,
          impactSpeedMps: 0
        };
      }
      a0 = maxAngle * 0.5;
      s0 = simulateFlightToRange(a0, r, muzzleV, dragK);
    }

    if (s0.reached && Math.abs(s0.yAtRange) < 0.005) {
      return {
        rangeMeters: r,
        reachable: true,
        dropRad: a0,
        dropMils: a0 * milsPerRad,
        flightTimeSec: s0.flightTimeSec,
        impactSpeedMps: s0.impactSpeedMps
      };
    }

    // Track tight bracket where possible for safeguarded secant iteration
    let loA = minAngle;
    let hiA = maxAngle;
    let loY = -r;
    let hiY = NaN;
    if (s0.reached) {
      if (s0.yAtRange < 0) {
        loA = a0;
        loY = s0.yAtRange;
      } else {
        hiA = a0;
        hiY = s0.yAtRange;
      }
    }

    let a1 = clamp(s0.reached ? a0 - Math.atan2(s0.yAtRange, r) : a0 + 0.05, loA, hiA);
    if (Math.abs(a1 - a0) < 1e-6) a1 = clamp(a0 + 0.002, minAngle, maxAngle);
    let s1 = simulateFlightToRange(a1, r, muzzleV, dragK);

    for (let iter = 0; iter < 8; iter++) {
      if (s1.reached) {
        if (Math.abs(s1.yAtRange) < 0.005) break;
        if (s1.yAtRange < 0) {
          loA = a1;
          loY = s1.yAtRange;
        } else {
          hiA = a1;
          hiY = s1.yAtRange;
        }
      } else {
        loA = a1;
        loY = -r;
      }

      let nextA;
      const dy = s1.yAtRange - s0.yAtRange;
      if (s0.reached && s1.reached && Math.abs(dy) > 1e-6) {
        nextA = a1 - s1.yAtRange * ((a1 - a0) / dy);
      } else if (Number.isFinite(hiY)) {
        nextA = 0.5 * (loA + hiA);
      } else {
        nextA = Math.min(maxAngle, a1 * 1.4 + 0.005);
      }

      const margin = Math.max(1e-6, (hiA - loA) * 0.02);
      if (!Number.isFinite(nextA) || nextA <= loA || nextA >= hiA) {
        nextA = Number.isFinite(hiY) ? 0.5 * (loA + hiA) : clamp(a1 + 0.02, loA + margin, maxAngle);
      }

      a0 = a1;
      s0 = s1;
      a1 = clamp(nextA, minAngle, maxAngle);
      s1 = simulateFlightToRange(a1, r, muzzleV, dragK);
    }

    if (!s1.reached || Math.abs(s1.yAtRange) > Math.max(5, r * 0.05)) {
      return {
        rangeMeters: r,
        reachable: false,
        dropRad: 0,
        dropMils: 0,
        flightTimeSec: 0,
        impactSpeedMps: 0
      };
    }

    return {
      rangeMeters: r,
      reachable: true,
      dropRad: a1,
      dropMils: a1 * milsPerRad,
      flightTimeSec: s1.flightTimeSec,
      impactSpeedMps: s1.impactSpeedMps
    };
  }

  function computeTrajectoryTable(params = {}) {
    const minRange = Math.max(50, Number(params.minRangeM) || 200);
    const maxRange = Math.max(minRange, Number(params.maxRangeM) || 2400);
    const rawStep = Math.max(25, Number(params.stepRangeM) || 200);
    const maxSpanSteps = Math.max(1, Math.floor((maxRange - minRange) / rawStep));
    const step = maxSpanSteps >= MAX_RANGE_STEPS
      ? Math.ceil((maxRange - minRange) / (MAX_RANGE_STEPS - 1))
      : rawStep;

    const rows = [];
    for (let r = minRange; r <= maxRange + 1e-6 && rows.length < MAX_RANGE_STEPS; r += step) {
      const roundedR = Math.round(r);
      const sol = solveTrajectoryAtRange(roundedR, params);
      if (sol.reachable) rows.push(sol);
    }
    return rows;
  }

  function computeAngularSpanMils(targetMeters, rangeMeters, thousandthMode) {
    const s = Number(targetMeters);
    const r = Number(rangeMeters);
    if (!Number.isFinite(s) || !Number.isFinite(r) || s <= 0 || r <= 0) return 0;
    return Math.atan(s / r) * getMilsPerRadian(thousandthMode);
  }

  function computeLeadAngleMils(targetSpeedKmh, flightTimeSec, rangeMeters, thousandthMode) {
    const vKmh = Number(targetSpeedKmh);
    const t = Number(flightTimeSec);
    const r = Number(rangeMeters);
    if (!Number.isFinite(vKmh) || !Number.isFinite(t) || !Number.isFinite(r) || vKmh <= 0 || t <= 0 || r <= 0) {
      return 0;
    }
    const speedMps = vKmh / 3.6;
    return Math.atan((speedMps * t) / r) * getMilsPerRadian(thousandthMode);
  }

  function formatRangeMarkLabel(rangeMeters) {
    if (rangeMeters >= 100 && rangeMeters % 100 === 0) {
      return String(Math.round(rangeMeters / 100));
    }
    if (rangeMeters >= 1000) {
      return (rangeMeters / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
    }
    return String(Math.round(rangeMeters));
  }

  function isLabelRange(rangeMeters, labelStepM) {
    if (!labelStepM || labelStepM <= 0) return true;
    const rem = rangeMeters % labelStepM;
    return rem < 1 || Math.abs(rem - labelStepM) < 1;
  }

  function createPrimitiveEmitter(config) {
    const layer = config.targetLayer === 'base' ? 'base' : 'draw';
    const nextIdFn = typeof config.nextId === 'function' ? config.nextId : null;
    const lines = [];
    const quads = [];
    const circles = [];
    const texts = [];

    const makeId = (prefix) => (nextIdFn ? nextIdFn(prefix) : undefined);

    const pushLine = (x1, y1, x2, y2, move, extra) => {
      if (!Number.isFinite(x1) || !Number.isFinite(y1) || !Number.isFinite(x2) || !Number.isFinite(y2)) return;
      const rx1 = roundCoord(x1);
      const ry1 = roundCoord(y1);
      const rx2 = roundCoord(x2);
      const ry2 = roundCoord(y2);
      if (Math.hypot(rx2 - rx1, ry2 - ry1) < 1e-4) return;
      const item = {
        layer,
        x1: rx1,
        y1: ry1,
        x2: rx2,
        y2: ry2,
        move: !!move,
        thousandth: true
      };
      const id = makeId('line');
      if (id !== undefined) item.id = id;
      if (extra) Object.assign(item, extra);
      lines.push(item);
    };

    const pushCircle = (cx, cy, diameterMils, size, move, extra) => {
      if (!Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(diameterMils) || diameterMils <= 0) return;
      const item = {
        layer,
        x: roundCoord(cx),
        y: roundCoord(cy),
        diameter: roundCoord(diameterMils),
        size: roundCoord(Math.max(0.1, Number(size) || 1.4)),
        startAngle: 0,
        endAngle: 360,
        move: !!move,
        thousandth: true
      };
      const id = makeId('circle');
      if (id !== undefined) item.id = id;
      if (extra) Object.assign(item, extra);
      circles.push(item);
    };

    const pushText = (text, x, y, size, align, move, extra) => {
      const str = String(text ?? '').trim();
      if (!str || !Number.isFinite(x) || !Number.isFinite(y)) return;
      const item = {
        layer,
        text: str,
        x: roundCoord(x),
        y: roundCoord(y),
        size: roundCoord(clamp(Number(size) || 0.65, 0.05, 10)),
        align: Number.isFinite(align) ? Math.round(align) : 0,
        move: !!move,
        thousandth: true,
        highlight: false
      };
      const id = makeId('text');
      if (id !== undefined) item.id = id;
      if (extra) Object.assign(item, extra);
      texts.push(item);
    };

    return { lines, quads, circles, texts, pushLine, pushCircle, pushText };
  }

  function computeBaseTextSize(opticZoom, userScale) {
    const zoom = Math.max(1, Number(opticZoom) || 8);
    const mult = Number.isFinite(Number(userScale)) && Number(userScale) > 0 ? Number(userScale) : 1;
    return roundCoord(clamp((0.65 / Math.sqrt(zoom / 8)) * mult, 0.35, 1.35));
  }

  function buildStadiametricFunnel(rows, config, emit) {
    const mode = config.thousandthMode || 'ussr';
    const layout = config.stadiaLayout || 'drop_funnel';
    const targetW = Math.max(0.3, Number(config.targetWidthM) || 3.4);
    const targetL = Math.max(0.3, Number(config.targetLengthM) || 6.8);
    const targetH = Math.max(0.3, Number(config.targetHeightM) || 2.5);
    const offsetX = Number(config.offsetX) || 0;
    const offsetY = Number(config.offsetY) || 0;
    const labelStep = Number(config.labelStepM) || 400;
    const showLabels = config.showLabels !== false;
    const showTof = !!config.showFlightTime;
    const showLengthMarks = !!config.showLengthMarks;
    const connectCurve = !!config.connectCurve;
    const textSize = computeBaseTextSize(config.opticZoom, config.textScale);
    const smallTextSize = roundCoord(clamp(textSize * 0.85, 0.35, 1.1));

    if (layout === 'pso_curve') {
      const colStep = clamp(4.2, 2.2, 6.0);
      const count = rows.length;
      if (count === 0) return;
      const baseX = offsetX;
      const baseY = offsetY;
      const totalSpanX = (count - 1) * colStep;
      emit.pushLine(baseX, baseY, baseX + totalSpanX, baseY, false);

      let prevPt = null;
      for (let i = 0; i < count; i++) {
        const row = rows[i];
        const x = baseX + i * colStep;
        const hMils = clamp(computeAngularSpanMils(targetH, row.rangeMeters, mode), 0.25, 80);
        const topY = baseY - hMils;
        const isMaj = isLabelRange(row.rangeMeters, labelStep);
        if (isMaj) {
          emit.pushLine(x, baseY, x, topY, false);
          if (showLabels) {
            emit.pushText(formatRangeMarkLabel(row.rangeMeters), x, topY - textSize * 2.2, smallTextSize, 0, false);
          }
          if (showTof) {
            emit.pushText(`${row.flightTimeSec.toFixed(1)}s`, x, baseY + textSize * 2.2, smallTextSize, 0, false);
          }
        } else {
          emit.pushLine(x, baseY, x, baseY - Math.min(hMils, 0.9), false);
        }
        if (prevPt) {
          emit.pushLine(prevPt.x, prevPt.y, x, topY, false);
        }
        prevPt = { x, y: topY };
      }
      if (showLabels) {
        emit.pushText(`H=${targetH.toFixed(1)}m`, baseX + totalSpanX * 0.5, baseY + textSize * (showTof ? 4.6 : 2.5), smallTextSize, 0, false);
      }
      return;
    }

    if (layout === 'standalone_funnel') {
      const rowSpacing = clamp(3.2, 2.0, 5.5);
      let prevLeft = null;
      let prevRight = null;
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const y = offsetY + i * rowSpacing;
        const halfW = computeAngularSpanMils(targetW, row.rangeMeters, mode) * 0.5;
        const halfL = computeAngularSpanMils(targetL, row.rangeMeters, mode) * 0.5;
        const isMaj = isLabelRange(row.rangeMeters, labelStep);
        const tickHalf = isMaj ? 0.85 : 0.45;

        emit.pushLine(offsetX - halfW, y - tickHalf, offsetX - halfW, y + tickHalf, false);
        emit.pushLine(offsetX + halfW, y - tickHalf, offsetX + halfW, y + tickHalf, false);
        if (isMaj) {
          emit.pushLine(offsetX - halfW, y, offsetX + halfW, y, false);
        }
        if (showLengthMarks) {
          emit.pushLine(offsetX - halfL, y - tickHalf * 0.7, offsetX - halfL, y + tickHalf * 0.7, false);
          emit.pushLine(offsetX + halfL, y - tickHalf * 0.7, offsetX + halfL, y + tickHalf * 0.7, false);
        }
        if (connectCurve && prevLeft && prevRight) {
          emit.pushLine(prevLeft.x, prevLeft.y, offsetX - halfW, y, false);
          emit.pushLine(prevRight.x, prevRight.y, offsetX + halfW, y, false);
        }
        prevLeft = { x: offsetX - halfW, y };
        prevRight = { x: offsetX + halfW, y };

        if (showLabels && isMaj) {
          emit.pushText(formatRangeMarkLabel(row.rangeMeters), offsetX + Math.max(halfW, showLengthMarks ? halfL : halfW) + 1.8, y, smallTextSize, 1, false);
        }
        if (showTof && isMaj) {
          emit.pushText(`${row.flightTimeSec.toFixed(1)}s`, offsetX - Math.max(halfW, showLengthMarks ? halfL : halfW) - 1.8, y, smallTextSize, -1, false);
        }
      }
      return;
    }

    // Default: drop_funnel (moves vertically with range correction)
    let prevLeft = null;
    let prevRight = null;
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const y = offsetY + row.dropMils;
      const halfW = computeAngularSpanMils(targetW, row.rangeMeters, mode) * 0.5;
      const halfL = computeAngularSpanMils(targetL, row.rangeMeters, mode) * 0.5;
      const isMaj = isLabelRange(row.rangeMeters, labelStep);
      const wing = isMaj ? 1.0 : 0.55;
      const notchH = isMaj ? 0.85 : 0.45;

      emit.pushLine(offsetX - halfW, y, offsetX - Math.max(0.2, halfW - wing), y, true);
      emit.pushLine(offsetX - halfW, y - notchH * 0.5, offsetX - halfW, y + notchH * 0.5, true);

      emit.pushLine(offsetX + Math.max(0.2, halfW - wing), y, offsetX + halfW, y, true);
      emit.pushLine(offsetX + halfW, y - notchH * 0.5, offsetX + halfW, y + notchH * 0.5, true);

      if (showLengthMarks) {
        const dotR = isMaj ? 0.35 : 0.25;
        emit.pushLine(offsetX - halfL, y - notchH * 0.55, offsetX - halfL, y + notchH * 0.55, true);
        emit.pushLine(offsetX + halfL, y - notchH * 0.55, offsetX + halfL, y + notchH * 0.55, true);
        if (isMaj) {
          emit.pushCircle(offsetX - halfL, y, dotR * 2, 1.2, true);
          emit.pushCircle(offsetX + halfL, y, dotR * 2, 1.2, true);
        }
      }

      if (connectCurve && prevLeft && prevRight) {
        emit.pushLine(prevLeft.x, prevLeft.y, offsetX - halfW, y, true);
        emit.pushLine(prevRight.x, prevRight.y, offsetX + halfW, y, true);
      }
      prevLeft = { x: offsetX - halfW, y };
      prevRight = { x: offsetX + halfW, y };

      const outerEdge = showLengthMarks ? halfL : halfW;
      if (showLabels && isMaj) {
        emit.pushText(formatRangeMarkLabel(row.rangeMeters), offsetX - outerEdge - 1.8, y, textSize, -1, true);
      }
      if (showTof && isMaj) {
        emit.pushText(`${row.flightTimeSec.toFixed(1)}s`, offsetX + outerEdge + 1.8, y, smallTextSize, 1, true);
      }
    }
  }

  function buildLeadLadder(rows, config, emit) {
    const mode = config.thousandthMode || 'ussr';
    const layout = config.leadLayout || 'ballistic_tree';
    const targetSpeedKmh = Math.max(5, Number(config.targetSpeedKmh) || 35);
    const offsetX = Number(config.offsetX) || 0;
    const offsetY = Number(config.offsetY) || 0;
    const labelStep = Number(config.labelStepM) || 400;
    const showLabels = config.showLabels !== false;
    const showTof = !!config.showFlightTime;
    const showHalfSpeed = config.showHalfSpeed !== false;
    const connectCurve = !!config.connectCurve;
    const textSize = computeBaseTextSize(config.opticZoom, config.textScale);
    const smallTextSize = roundCoord(clamp(textSize * 0.85, 0.35, 1.1));

    if (layout === 'horizontal_axis') {
      const refRangeM = Math.max(100, Number(config.leadRefRangeM) || 1000);
      const sol = solveTrajectoryAtRange(refRangeM, config);
      if (!sol.reachable) return;

      const mults = showHalfSpeed ? [0.5, 1.0, 1.5, 2.0] : [1.0, 2.0];
      const maxLead = computeLeadAngleMils(targetSpeedKmh * 2.0, sol.flightTimeSec, refRangeM, mode);
      emit.pushLine(offsetX - maxLead - 1.0, offsetY, offsetX - 0.8, offsetY, false);
      emit.pushLine(offsetX + 0.8, offsetY, offsetX + maxLead + 1.0, offsetY, false);

      for (const mult of mults) {
        const leadMils = computeLeadAngleMils(targetSpeedKmh * mult, sol.flightTimeSec, refRangeM, mode);
        const isWhole = Math.abs(mult - Math.round(mult)) < 1e-6;
        const tickH = isWhole ? 1.8 : 1.0;
        const label = String(Math.round(targetSpeedKmh * mult));

        emit.pushLine(offsetX - leadMils, offsetY - tickH * 0.4, offsetX - leadMils, offsetY + tickH, false);
        emit.pushLine(offsetX + leadMils, offsetY - tickH * 0.4, offsetX + leadMils, offsetY + tickH, false);

        if (showLabels) {
          emit.pushText(label, offsetX - leadMils, offsetY + tickH + textSize * 2.2, smallTextSize, 0, false);
          emit.pushText(label, offsetX + leadMils, offsetY + tickH + textSize * 2.2, smallTextSize, 0, false);
        }
      }
      if (showTof) {
        emit.pushText(`@${refRangeM}m ${sol.flightTimeSec.toFixed(2)}s`, offsetX, offsetY - textSize * 3.0, smallTextSize, 0, false);
      }
      return;
    }

    // Default: ballistic_tree (range vs speed lead lines)
    let prevLeft = null;
    let prevRight = null;
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const y = offsetY + row.dropMils;
      const fullLead = computeLeadAngleMils(targetSpeedKmh, row.flightTimeSec, row.rangeMeters, mode);
      const isMaj = isLabelRange(row.rangeMeters, labelStep);
      const tickH = isMaj ? 1.2 : 0.65;

      emit.pushLine(offsetX - fullLead, y - tickH * 0.5, offsetX - fullLead, y + tickH * 0.5, true);
      emit.pushLine(offsetX + fullLead, y - tickH * 0.5, offsetX + fullLead, y + tickH * 0.5, true);
      if (isMaj) {
        emit.pushLine(offsetX - fullLead, y, offsetX - Math.max(0.4, fullLead - 1.4), y, true);
        emit.pushLine(offsetX + Math.max(0.4, fullLead - 1.4), y, offsetX + fullLead, y, true);
      }

      if (showHalfSpeed && fullLead > 1.2) {
        const halfLead = fullLead * 0.5;
        emit.pushLine(offsetX - halfLead, y - tickH * 0.35, offsetX - halfLead, y + tickH * 0.35, true);
        emit.pushLine(offsetX + halfLead, y - tickH * 0.35, offsetX + halfLead, y + tickH * 0.35, true);
      }

      if (connectCurve && prevLeft && prevRight) {
        emit.pushLine(prevLeft.x, prevLeft.y, offsetX - fullLead, y, true);
        emit.pushLine(prevRight.x, prevRight.y, offsetX + fullLead, y, true);
      }
      prevLeft = { x: offsetX - fullLead, y };
      prevRight = { x: offsetX + fullLead, y };

      if (showLabels && isMaj) {
        emit.pushText(formatRangeMarkLabel(row.rangeMeters), offsetX - fullLead - 1.6, y, textSize, -1, true);
      }
      if (showTof && isMaj) {
        emit.pushText(`${row.flightTimeSec.toFixed(1)}s`, offsetX + fullLead + 1.6, y, smallTextSize, 1, true);
      }
    }
  }

  function buildDropLadder(rows, config, emit) {
    const style = config.dropTickStyle || 'bars';
    const offsetX = Number(config.offsetX) || 0;
    const offsetY = Number(config.offsetY) || 0;
    const labelStep = Number(config.labelStepM) || 400;
    const showLabels = config.showLabels !== false;
    const showTof = !!config.showFlightTime;
    const showSpine = config.showCenterSpine !== false;
    const showImpactVel = !!config.showImpactVelocity;
    const textSize = computeBaseTextSize(config.opticZoom, config.textScale);
    const smallTextSize = roundCoord(clamp(textSize * 0.85, 0.35, 1.1));

    if (showSpine && rows.length > 0) {
      const lastDrop = rows[rows.length - 1].dropMils;
      const startY = offsetY + Math.max(0.8, rows[0].dropMils * 0.6);
      if (style === 'bars' || style === 'dots') {
        emit.pushLine(offsetX, startY, offsetX, offsetY + lastDrop, true);
      }
    }

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const y = offsetY + row.dropMils;
      const isMaj = isLabelRange(row.rangeMeters, labelStep);
      const halfSpan = isMaj ? 3.2 : 1.6;
      const gap = isMaj ? 0.9 : 0.6;

      if (style === 'chevrons') {
        const w = isMaj ? 1.8 : 1.0;
        const h = isMaj ? 1.4 : 0.8;
        emit.pushLine(offsetX - w, y + h, offsetX, y, true);
        emit.pushLine(offsetX, y, offsetX + w, y + h, true);
      } else if (style === 'dots') {
        emit.pushCircle(offsetX, y, isMaj ? 0.9 : 0.55, isMaj ? 1.5 : 1.2, true);
        if (isMaj) {
          emit.pushLine(offsetX - halfSpan, y, offsetX - gap, y, true);
          emit.pushLine(offsetX + gap, y, offsetX + halfSpan, y, true);
        }
      } else if (style === 'brackets') {
        const w = isMaj ? 3.6 : 1.8;
        const g = isMaj ? 1.2 : 0.8;
        const h = isMaj ? 0.8 : 0.45;
        emit.pushLine(offsetX - w, y, offsetX - g, y, true);
        emit.pushLine(offsetX - w, y - h * 0.5, offsetX - w, y + h * 0.5, true);
        emit.pushLine(offsetX + g, y, offsetX + w, y, true);
        emit.pushLine(offsetX + w, y - h * 0.5, offsetX + w, y + h * 0.5, true);
      } else {
        // bars
        emit.pushLine(offsetX - halfSpan, y, offsetX + halfSpan, y, true);
      }

      const labelEdge = style === 'chevrons' ? 2.8 : (style === 'brackets' ? 4.8 : 4.4);
      if (showLabels && isMaj) {
        emit.pushText(formatRangeMarkLabel(row.rangeMeters), offsetX - labelEdge, y, textSize, -1, true);
      }

      if (isMaj && (showTof || showImpactVel)) {
        const parts = [];
        if (showTof) parts.push(`${row.flightTimeSec.toFixed(1)}s`);
        if (showImpactVel) parts.push(`${Math.round(row.impactSpeedMps)}`);
        emit.pushText(parts.join(' '), offsetX + labelEdge, y, smallTextSize, 1, true);
      }
    }
  }

  function buildLinearScrollRangefinder(rows, config, emit) {
    const mode = config.thousandthMode || 'ussr';
    const bracketStyle = config.scrollBracketStyle || 'corners';
    const scrollGain = clamp(Number(config.scrollTravelGain) || 2.5, 0.5, 12.0);
    const targetW = Math.max(0.3, Number(config.targetWidthM) || 3.4);
    const targetL = Math.max(0.3, Number(config.targetLengthM) || 6.8);
    const offsetX = Number(config.offsetX) || 0;
    const offsetY = Number(config.offsetY) || 0;
    const labelStep = Number(config.labelStepM) || 400;
    const showLabels = config.showLabels !== false;
    const showTof = !!config.showFlightTime;
    const textSize = computeBaseTextSize(config.opticZoom, config.textScale);
    const smallTextSize = roundCoord(clamp(textSize * 0.85, 0.35, 1.1));

    const pivotCenter = [roundCoord(offsetX + LINEAR_SCROLL_PIVOT_OFFSET), roundCoord(offsetY)];
    const radialProps = {
      move: false,
      moveRadial: true,
      radialCenter: pivotCenter,
      radialAngle: 0,
      radialMoveSpeed: roundCoord(scrollGain)
    };

    // Static aiming gate & center index at (offsetX, offsetY)
    const gateW = 14;
    const gateH = 2.6;
    emit.pushLine(offsetX - gateW, offsetY, offsetX - gateW + 2.5, offsetY, false);
    emit.pushLine(offsetX + gateW - 2.5, offsetY, offsetX + gateW, offsetY, false);
    emit.pushLine(offsetX - gateW, offsetY - gateH * 0.5, offsetX - gateW, offsetY + gateH * 0.5, false);
    emit.pushLine(offsetX + gateW, offsetY - gateH * 0.5, offsetX + gateW, offsetY + gateH * 0.5, false);
    // Small top & bottom index markers
    emit.pushLine(offsetX, offsetY - 2.0, offsetX, offsetY - 0.7, false);
    emit.pushLine(offsetX, offsetY + 0.7, offsetX, offsetY + 2.0, false);

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const y = offsetY + scrollGain * row.dropMils;
      const halfW = computeAngularSpanMils(targetW, row.rangeMeters, mode) * 0.5;
      const halfL = computeAngularSpanMils(targetL, row.rangeMeters, mode) * 0.5;
      const isMaj = isLabelRange(row.rangeMeters, labelStep);
      const tickH = isMaj ? 1.0 : 0.55;

      // Clone radialCenter array per item so editing one element never mutates siblings
      const rp = () => ({
        move: false,
        moveRadial: true,
        radialCenter: [pivotCenter[0], pivotCenter[1]],
        radialAngle: 0,
        radialMoveSpeed: radialProps.radialMoveSpeed
      });

      if (bracketStyle === 'bars') {
        emit.pushLine(offsetX - halfW, y, offsetX - Math.max(0.2, halfW - 1.2), y, false, rp());
        emit.pushLine(offsetX + Math.max(0.2, halfW - 1.2), y, offsetX + halfW, y, false, rp());
      } else if (bracketStyle === 'width_length') {
        emit.pushLine(offsetX - halfW, y - tickH * 0.6, offsetX - halfW, y + tickH * 0.6, false, rp());
        emit.pushLine(offsetX + halfW, y - tickH * 0.6, offsetX + halfW, y + tickH * 0.6, false, rp());
        emit.pushLine(offsetX - halfL, y - tickH * 0.35, offsetX - halfL, y + tickH * 0.35, false, rp());
        emit.pushLine(offsetX + halfL, y - tickH * 0.35, offsetX + halfL, y + tickH * 0.35, false, rp());
      } else {
        // corners
        const arm = Math.min(1.1, Math.max(0.35, halfW * 0.45));
        emit.pushLine(offsetX - halfW, y - tickH * 0.5, offsetX - halfW, y + tickH * 0.5, false, rp());
        emit.pushLine(offsetX - halfW, y, offsetX - halfW + arm, y, false, rp());
        emit.pushLine(offsetX + halfW, y - tickH * 0.5, offsetX + halfW, y + tickH * 0.5, false, rp());
        emit.pushLine(offsetX + halfW - arm, y, offsetX + halfW, y, false, rp());
      }

      const outerX = bracketStyle === 'width_length' ? halfL : halfW;
      if (showLabels && isMaj) {
        emit.pushText(formatRangeMarkLabel(row.rangeMeters), offsetX - outerX - 1.8, y, textSize, -1, false, rp());
      }
      if (showTof && isMaj) {
        emit.pushText(`${row.flightTimeSec.toFixed(1)}s`, offsetX + outerX + 1.8, y, smallTextSize, 1, false, rp());
      }
    }
  }

  function generateReticleGeometry(config = {}) {
    const mode = config.mode || 'stadiametric';
    const rows = computeTrajectoryTable(config);
    const emit = createPrimitiveEmitter(config);

    if (rows.length > 0) {
      if (mode === 'lead_ladder') {
        buildLeadLadder(rows, config, emit);
      } else if (mode === 'drop_ladder') {
        buildDropLadder(rows, config, emit);
      } else if (mode === 'linear_scroll_rf') {
        buildLinearScrollRangefinder(rows, config, emit);
      } else {
        buildStadiametricFunnel(rows, config, emit);
      }
    }

    const sample1000 = solveTrajectoryAtRange(1000, config);
    const lastRow = rows.length > 0 ? rows[rows.length - 1] : null;
    const primitiveCount = emit.lines.length + emit.quads.length + emit.circles.length + emit.texts.length;

    return {
      lines: emit.lines,
      quads: emit.quads,
      circles: emit.circles,
      texts: emit.texts,
      summary: {
        rowCount: rows.length,
        primitiveCount,
        maxDropMils: lastRow ? lastRow.dropMils : 0,
        maxFlightTimeSec: lastRow ? lastRow.flightTimeSec : 0,
        sample1000m: sample1000
      }
    };
  }

  global.BallisticReticleGenerator = {
    STANDARD_GRAVITY,
    SEA_LEVEL_AIR_DENSITY,
    LINEAR_SCROLL_PIVOT_OFFSET,
    SHELL_ARCHETYPES,
    getMilsPerRadian,
    computeDragPerMeterFromShell,
    solveTrajectoryAtRange,
    computeTrajectoryTable,
    computeAngularSpanMils,
    computeLeadAngleMils,
    generateReticleGeometry
  };
})(typeof window !== 'undefined' ? window : globalThis);
