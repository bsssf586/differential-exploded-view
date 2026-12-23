/*
 * MECHANICA · 差速器总成交互式爆炸图
 * ---------------------------------------------------------------------------
 * Three.js r128 (local, vendored) — no external models, textures, fonts or CDN.
 * Every part is an independent THREE.Group registered in state.parts; every
 * mesh in the 53 Groups is generated procedurally in this file. Each part has
 * its own explosion vector plus a start time / duration for staggered motion.
 */
(function () {
  'use strict';

  const V3 = THREE.Vector3;
  const TAU = Math.PI * 2;
  const FLOOR_HOME_Y = -2.04;
  const FLOOR_DROP = 1.40;
  const HIGHLIGHT_COLOR = new THREE.Color(0xff7a45).convertSRGBToLinear();
  const HOME_VIEW = {
    theta: THREE.MathUtils.degToRad(35),
    phi: THREE.MathUtils.degToRad(66),
    fov: 34
  };

  const state = {
    parts: [],
    partById: Object.create(null),
    pickables: [],
    bounds: null,
    fitPoints: null,
    fitAssembled: null,
    fitExploded: null,
    fitCurrent: null,
    fitCurrentP: -1,
    fitCurrentAspect: -1,
    homeDir: null,
    explosion: 0,
    target: 0,
    selectedId: null,
    hoverId: null,
    autoFit: true,
    cinema: false,
    cinemaStart: 0,
    cinemaPlan: null,
    programmaticCamera: false,
    reducedMotion: false,
    labelEntries: [],
    lastPercent: -1,
    lastUiMode: '',
    lastButtonTarget: -1
  };

  let renderer;
  let scene;
  let camera;
  let controls;
  let floorGroup;
  let animation = null;
  let lastFrameTime = performance.now();
  let pointer;
  let activeHighlightColor = HIGHLIGHT_COLOR;
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  const tmpVector = new V3();
  const tmpColor = new THREE.Color();
  const dom = {};
  const clock = { now: 0 };

  /* ======================================================================
   *  Small math / geometry helpers
   * ==================================================================== */

  function srgb(hex) {
    return new THREE.Color(hex).convertSRGBToLinear();
  }

  function M(hex, metalness, roughness, extra) {
    return new THREE.MeshStandardMaterial(Object.assign({
      color: srgb(hex),
      metalness: metalness === undefined ? 0.6 : metalness,
      roughness: roughness === undefined ? 0.42 : roughness,
      envMapIntensity: 1.0
    }, extra || {}));
  }

  function prepareMesh(mesh, opts) {
    const o = opts || {};
    mesh.castShadow = !o.noShadow;
    mesh.receiveShadow = !o.noShadow;
    if (o.renderOrder !== undefined) mesh.renderOrder = o.renderOrder;
    return mesh;
  }

  function addMesh(parent, geometry, material, x, y, z, opts) {
    const mesh = prepareMesh(new THREE.Mesh(geometry, material), opts);
    mesh.position.set(x || 0, y || 0, z || 0);
    parent.add(mesh);
    return mesh;
  }

  function addBox(parent, w, h, d, material, x, y, z, opts) {
    return addMesh(parent, new THREE.BoxGeometry(w, h, d), material, x, y, z, opts);
  }

  function addCylinderZ(parent, radius, length, material, x, y, z, segments, opts) {
    const geo = new THREE.CylinderGeometry(radius, radius, length, segments || 40);
    geo.rotateX(Math.PI / 2);
    return addMesh(parent, geo, material, x, y, z, opts);
  }

  function addCylinderX(parent, radiusTop, radiusBottom, length, material, x, y, z, segments, opts) {
    const geo = new THREE.CylinderGeometry(radiusTop, radiusBottom, length, segments || 40);
    geo.rotateZ(Math.PI / 2);
    return addMesh(parent, geo, material, x, y, z, opts);
  }

  function addTorus(parent, radius, tube, material, x, y, z, opts) {
    return addMesh(parent, new THREE.TorusGeometry(radius, tube, 10, 56), material, x, y, z, opts);
  }

  function roundedRectShape(w, h, r) {
    const s = new THREE.Shape();
    const x = -w / 2;
    const y = -h / 2;
    const rr = Math.min(r, w / 2, h / 2);
    s.moveTo(x + rr, y);
    s.lineTo(x + w - rr, y);
    s.quadraticCurveTo(x + w, y, x + w, y + rr);
    s.lineTo(x + w, y + h - rr);
    s.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    s.lineTo(x + rr, y + h);
    s.quadraticCurveTo(x, y + h, x, y + h - rr);
    s.lineTo(x, y + rr);
    s.quadraticCurveTo(x, y, x + rr, y);
    s.closePath();
    return s;
  }

  // Clockwise rounded-rectangle path (used as a hole, opposite to the CCW outer shape).
  function roundedRectHole(w, h, r) {
    const p = new THREE.Path();
    const x = -w / 2;
    const y = -h / 2;
    const rr = Math.min(r, w / 2, h / 2);
    p.moveTo(x + rr, y);
    p.quadraticCurveTo(x, y, x, y + rr);
    p.lineTo(x, y + h - rr);
    p.quadraticCurveTo(x, y + h, x + rr, y + h);
    p.lineTo(x + w - rr, y + h);
    p.quadraticCurveTo(x + w, y + h, x + w, y + h - rr);
    p.lineTo(x + w, y + rr);
    p.quadraticCurveTo(x + w, y, x + w - rr, y);
    p.lineTo(x + rr, y);
    p.closePath();
    return p;
  }

  function extrudeShape(shape, depth, options) {
    const o = options || {};
    const bevel = o.bevel || 0;
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: depth,
      steps: 1,
      curveSegments: o.curveSegments || 20,
      bevelEnabled: bevel > 0,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: o.bevelSegments || 2
    });
    geo.translate(0, 0, -depth / 2);
    return geo;
  }

  function addExtrudeZ(parent, shape, depth, material, options, opts) {
    return addMesh(parent, extrudeShape(shape, depth, options), material, 0, 0, 0, opts);
  }

  function addHorizontalShape(parent, shape, depth, material, y, options, opts) {
    const geo = extrudeShape(shape, depth, options);
    geo.rotateX(-Math.PI / 2);
    return addMesh(parent, geo, material, 0, y, 0, opts);
  }

  function ringShape(outer, inner) {
    const s = new THREE.Shape();
    s.absarc(0, 0, outer, 0, TAU, false);
    if (inner > 0) {
      const h = new THREE.Path();
      h.absarc(0, 0, inner, 0, TAU, true);
      s.holes.push(h);
    }
    return s;
  }

  function circleWithHoles(radius, holes) {
    const s = new THREE.Shape();
    s.absarc(0, 0, radius, 0, TAU, false);
    (holes || []).forEach(function (h) {
      const p = new THREE.Path();
      p.absarc(h.x, h.y, h.r, 0, TAU, true);
      s.holes.push(p);
    });
    return s;
  }

  function flangeShape(w, d, rim, corner) {
    const s = roundedRectShape(w, d, corner || 0.28);
    s.holes.push(roundedRectHole(w - 2 * rim, d - 2 * rim, 0.14));
    return s;
  }

  // A hollow half-ring used for the split bearing saddles.
  function archShape(inner, outer, upper) {
    const s = new THREE.Shape();
    if (upper) {
      s.moveTo(outer, 0);
      s.absarc(0, 0, outer, 0, Math.PI, false);
      s.lineTo(-inner, 0);
      s.absarc(0, 0, inner, Math.PI, 0, true);
    } else {
      s.moveTo(-outer, 0);
      s.absarc(0, 0, outer, -Math.PI, 0, false);
      s.lineTo(inner, 0);
      s.absarc(0, 0, inner, 0, -Math.PI, true);
    }
    s.closePath();
    return s;
  }

  function addArch(parent, inner, outer, depth, upper, material, x, y, z) {
    const geo = extrudeShape(archShape(inner, outer, upper), depth, { curveSegments: 40, bevel: 0.014 });
    return addMesh(parent, geo, material, x, y, z);
  }

  function addLatheZ(parent, profile, material, segments) {
    const pts = profile.map(function (p) { return new THREE.Vector2(Math.max(0, p[0]), p[1]); });
    const geo = new THREE.LatheGeometry(pts, segments || 48);
    geo.rotateX(Math.PI / 2);
    return addMesh(parent, geo, material, 0, 0, 0);
  }

  function gearShape(teeth, rootR, tipR, holeR) {
    const s = new THREE.Shape();
    const pitch = TAU / teeth;
    for (let i = 0; i < teeth; i += 1) {
      const a = i * pitch;
      const rootStart = a - pitch * 0.34;
      const tipStart = a - pitch * 0.16;
      const tipEnd = a + pitch * 0.16;
      const rootEnd = a + pitch * 0.34;
      if (i === 0) {
        s.moveTo(Math.cos(rootStart) * rootR, Math.sin(rootStart) * rootR);
      } else {
        s.lineTo(Math.cos(rootStart) * rootR, Math.sin(rootStart) * rootR);
      }
      s.lineTo(Math.cos(tipStart) * tipR, Math.sin(tipStart) * tipR);
      s.lineTo(Math.cos(tipEnd) * tipR, Math.sin(tipEnd) * tipR);
      s.lineTo(Math.cos(rootEnd) * rootR, Math.sin(rootEnd) * rootR);
      s.absarc(0, 0, rootR, rootEnd, a + pitch - pitch * 0.34, false);
    }
    s.closePath();
    const hole = new THREE.Path();
    hole.absarc(0, 0, holeR, 0, TAU, true);
    s.holes.push(hole);
    return s;
  }

  /* ======================================================================
   *  Code-generated nameplates (CanvasTexture, no files loaded)
   * ==================================================================== */

  function makePlate(title, subtitle) {
    const canvas = document.createElement('canvas');
    canvas.width = 768;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#121b1f';
    ctx.fillRect(0, 0, 768, 256);
    const grad = ctx.createLinearGradient(0, 0, 768, 256);
    grad.addColorStop(0, 'rgba(255,255,255,0.055)');
    grad.addColorStop(0.45, 'rgba(255,255,255,0)');
    grad.addColorStop(1, 'rgba(0,0,0,0.18)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 768, 256);

    ctx.strokeStyle = '#b47f4c';
    ctx.lineWidth = 6;
    ctx.strokeRect(11, 11, 746, 234);
    ctx.strokeStyle = 'rgba(231,214,190,0.24)';
    ctx.lineWidth = 2;
    ctx.strokeRect(24, 24, 720, 208);

    ctx.fillStyle = '#d88a50';
    ctx.fillRect(47, 61, 11, 134);
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f4e5cf';
    ctx.font = '700 68px "Bahnschrift", "Segoe UI", sans-serif';
    ctx.fillText(title, 79, 112);
    ctx.fillStyle = '#b59d82';
    ctx.font = '500 23px "Consolas", "Segoe UI", monospace';
    ctx.fillText(subtitle, 82, 174);

    ctx.fillStyle = 'rgba(240,222,198,0.36)';
    ctx.beginPath();
    ctx.arc(693, 51, 5, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(693, 205, 5, 0, TAU);
    ctx.fill();

    const texture = new THREE.CanvasTexture(canvas);
    texture.encoding = THREE.sRGBEncoding;
    texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    texture.needsUpdate = true;
    const material = new THREE.MeshStandardMaterial({
      map: texture,
      color: 0xffffff,
      metalness: 0.32,
      roughness: 0.46,
      envMapIntensity: 0.85
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.34, 0.447), material);
    mesh.userData.noShadow = true;
    return mesh;
  }

  /* ======================================================================
   *  Extra geometry helpers for the differential assembly
   * ==================================================================== */

  function roundedRectShapeAt(w, h, r, cx, cy) {
    const s = new THREE.Shape();
    const x = cx - w / 2;
    const y = cy - h / 2;
    const rr = Math.min(r, w / 2, h / 2);
    s.moveTo(x + rr, y);
    s.lineTo(x + w - rr, y);
    s.quadraticCurveTo(x + w, y, x + w, y + rr);
    s.lineTo(x + w, y + h - rr);
    s.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    s.lineTo(x + rr, y + h);
    s.quadraticCurveTo(x, y + h, x, y + h - rr);
    s.lineTo(x, y + rr);
    s.quadraticCurveTo(x, y, x + rr, y);
    s.closePath();
    return s;
  }

  function roundedRectPathAt(w, h, r, cx, cy) {
    const p = new THREE.Path();
    const x = cx - w / 2;
    const y = cy - h / 2;
    const rr = Math.min(r, w / 2, h / 2);
    p.moveTo(x + rr, y);
    p.quadraticCurveTo(x, y, x, y + rr);
    p.lineTo(x, y + h - rr);
    p.quadraticCurveTo(x, y + h, x + rr, y + h);
    p.lineTo(x + w - rr, y + h);
    p.quadraticCurveTo(x + w, y + h, x + w, y + h - rr);
    p.lineTo(x + w, y + rr);
    p.quadraticCurveTo(x + w, y, x + w - rr, y);
    p.lineTo(x + rr, y);
    p.closePath();
    return p;
  }

  function addCylinderY(parent, radiusTop, radiusBottom, length, material, x, y, z, segments, opts) {
    const geo = new THREE.CylinderGeometry(radiusTop, radiusBottom, length, segments || 40);
    return addMesh(parent, geo, material, x, y, z, opts);
  }

  function addTorusY(parent, radius, tube, material, x, y, z, opts) {
    const geo = new THREE.TorusGeometry(radius, tube, 12, 56);
    geo.rotateX(Math.PI / 2);
    return addMesh(parent, geo, material, x, y, z, opts);
  }

  function addTorusX(parent, radius, tube, material, x, y, z, opts) {
    const geo = new THREE.TorusGeometry(radius, tube, 12, 56);
    geo.rotateY(Math.PI / 2);
    return addMesh(parent, geo, material, x, y, z, opts);
  }

  function addProfileAlongX(parent, shape, length, material, x, opts, options) {
    const geo = extrudeShape(shape, length, options || { bevel: 0.028, curveSegments: 26, bevelSegments: 2 });
    geo.rotateY(Math.PI / 2);
    return addMesh(parent, geo, material, x || 0, 0, 0, opts);
  }

  function addArchAlongX(parent, inner, outer, depth, upper, material, x, y, z) {
    const geo = extrudeShape(archShape(inner, outer, upper), depth, { curveSegments: 36, bevel: 0.018 });
    geo.rotateY(Math.PI / 2);
    return addMesh(parent, geo, material, x, y, z);
  }

  // Thin dark contour lines give the procedurally built castings and gears the
  // crisp, technical look of a CAD viewport without loading any texture.
  function addEdgesOverlay(mesh, colorHex, opacity, threshold) {
    const edges = new THREE.EdgesGeometry(mesh.geometry, threshold === undefined ? 30 : threshold);
    const mat = new THREE.LineBasicMaterial({
      color: srgb(colorHex),
      transparent: true,
      opacity: opacity === undefined ? 0.3 : opacity,
      depthWrite: false
    });
    const lines = new THREE.LineSegments(edges, mat);
    lines.userData.noShadow = true;
    lines.renderOrder = 2;
    mesh.add(lines);
    return lines;
  }

  function roundCorners(value, decimals) {
    const f = Math.pow(10, decimals || 3);
    return Math.round(value * f) / f;
  }

  /* ======================================================================
   *  Differential part builders — every mesh is generated in code here
   * ==================================================================== */

  function buildHousingHalf(upper) {
    const g = new THREE.Group();
    const body = M(0xaebbc9, 0.38, 0.5);
    const edge = M(0x8d9caf, 0.46, 0.45);
    const dark = M(0x364252, 0.56, 0.48);
    const rubber = M(0x1e2833, 0.1, 0.82);
    const boltMat = M(0x7d8c9f, 0.78, 0.28);
    const h = upper ? 2.78 : 2.47;
    const cy = upper ? 1.39 : -1.235;
    const holeH = upper ? 2.30 : 2.06;
    const holeCy = upper ? 1.50 : -1.35;

    const profile = roundedRectShapeAt(5.16, h, 0.38, 0, cy);
    profile.holes.push(roundedRectPathAt(4.38, holeH, 0.24, 0, holeCy));
    const shell = addProfileAlongX(g, profile, 2.42, body, 0, {});
    addEdgesOverlay(shell, 0x34445a, 0.3, 32);

    // The seam face uses four frame bars, so the cavity stays really hollow.
    const fy = upper ? 0.075 : -0.075;
    addBox(g, 2.72, 0.15, 0.27, edge, 0, fy, 2.575);
    addBox(g, 2.72, 0.15, 0.27, edge, 0, fy, -2.575);
    addBox(g, 0.27, 0.15, 5.42, edge, 1.265, fy, 0);
    addBox(g, 0.27, 0.15, 5.42, edge, -1.265, fy, 0);
    // A thin dark gasket line between the two flange faces.
    addBox(g, 0.055, 0.035, 5.08, rubber, 1.405, fy, 0);
    addBox(g, 0.055, 0.035, 5.08, rubber, -1.405, fy, 0);
    addBox(g, 2.59, 0.035, 0.055, rubber, 0, fy, 2.645);
    addBox(g, 2.59, 0.035, 0.055, rubber, 0, fy, -2.645);

    if (upper) {
      [-0.86, -0.43, 0, 0.43, 0.86].forEach(function (x) {
        addBox(g, 0.105, 0.075, 4.5, edge, x, 2.817, 0);
      });
      [-1.95, 1.95].forEach(function (z) {
        addTorusX(g, 0.16, 0.045, boltMat, -0.7, 3.0, z);
        addBox(g, 0.28, 0.15, 0.22, edge, -0.7, 2.84, z);
        addTorusX(g, 0.16, 0.045, boltMat, 0.7, 3.0, z);
        addBox(g, 0.28, 0.15, 0.22, edge, 0.7, 2.84, z);
      });
    } else {
      // Raised feet with rubber pads.
      [[-0.82, -2.0], [0.82, -2.0], [-0.82, 2.0], [0.82, 2.0]].forEach(function (p) {
        addBox(g, 0.56, 0.25, 0.66, edge, p[0], -2.57, p[1]);
        addBox(g, 0.66, 0.06, 0.76, rubber, p[0], -2.72, p[1]);
      });
      addCylinderZ(g, 0.14, 0.12, boltMat, 0.65, -1.55, 2.645, 6);
      addTorusX(g, 0.25, 0.035, dark, -0.62, -1.42, 2.605);
    }

    // Side ribs on both long flanks.
    [-1, 1].forEach(function (sgn) {
      [-0.82, -0.28, 0.28, 0.82].forEach(function (x) {
        addBox(g, 0.13, upper ? 1.55 : 1.4, 0.105, edge, x, upper ? 1.15 : -1.04, sgn * 2.63);
      });
    });

    // Split bearing saddles around the final-drive axle openings.
    var boreLocalY = 0.18;
    [-1, 1].forEach(function (sgn) {
      addArchAlongX(g, 0.48, 0.91, 0.27, upper, edge, sgn * 1.31, boreLocalY, 0);
      addArchAlongX(g, 0.385, 0.475, 0.035, upper, rubber, sgn * 1.47, boreLocalY, 0);
    });

    // Small data plate rendered to a CanvasTexture in code.
    const plate = makePlate(
      upper ? 'DIFF 2.5:1' : 'FINAL DRIVE',
      upper ? '4-PINION · OPEN DIFFERENTIAL' : 'SINGLE REDUCTION · CODE-BUILT'
    );
    plate.position.set(0, upper ? 1.36 : -1.08, 2.655);
    plate.scale.setScalar(upper ? 0.92 : 0.8);
    g.add(plate);
    addBox(g, upper ? 1.28 : 1.12, upper ? 0.45 : 0.39, 0.04, dark, 0, upper ? 1.36 : -1.08, 2.605);

    return g;
  }

  function buildInspectionCover() {
    const g = new THREE.Group();
    const metal = M(0x9dadc0, 0.56, 0.38);
    const edge = M(0x78889d, 0.6, 0.36);
    const boltMat = M(0x4d5b6f, 0.78, 0.3);
    const rubber = M(0x222c38, 0.08, 0.86);
    const disc = addCylinderY(g, 0.74, 0.76, 0.16, metal, 0, 0, 0, 56);
    addEdgesOverlay(disc, 0x2f3d50, 0.28, 35);
    addTorusY(g, 0.66, 0.045, edge, 0, 0.083, 0);
    addTorusY(g, 0.78, 0.03, rubber, 0, -0.03, 0);
    addCylinderY(g, 0.25, 0.29, 0.11, edge, 0, 0.12, 0, 36);
    for (let i = 0; i < 6; i += 1) {
      const a = TAU * i / 6 + 0.25;
      addCylinderY(g, 0.075, 0.075, 0.07, boltMat, Math.cos(a) * 0.55, 0.115, Math.sin(a) * 0.55, 6);
      addTorusY(g, 0.1, 0.016, edge, Math.cos(a) * 0.55, 0.087, Math.sin(a) * 0.55);
    }
    // Lifting handle.
    addTorusX(g, 0.15, 0.04, edge, 0.1, 0.23, 0);
    return g;
  }

  function buildBreather() {
    const g = new THREE.Group();
    const metal = M(0x7d8ca0, 0.8, 0.28);
    const dark = M(0x334052, 0.72, 0.35);
    addCylinderY(g, 0.095, 0.11, 0.3, metal, 0, 0, 0, 28);
    addCylinderY(g, 0.15, 0.15, 0.11, dark, 0, 0.18, 0, 6);
    addTorusY(g, 0.105, 0.02, metal, 0, 0.245, 0);
    addCylinderX(g, 0.045, 0.045, 0.22, dark, 0, 0.03, 0.045, 18);
    return g;
  }

  function buildPinionShaft() {
    const g = new THREE.Group();
    const steel = M(0xc7d0db, 0.95, 0.2);
    const steelDark = M(0x8e9caf, 0.9, 0.25);
    const edgeDark = M(0x2c3645, 0.78, 0.32);
    const bronze = M(0xb48855, 0.82, 0.3);

    // Main shaft: upper pilot, gear seat, lower bearing seat and splined tail.
    addCylinderY(g, 0.27, 0.27, 0.82, steel, 0, 0.79, 0, 44);
    addCylinderY(g, 0.32, 0.32, 0.10, steelDark, 0, 1.14, 0, 44);
    addCylinderY(g, 0.235, 0.235, 0.2, steel, 0, 1.25, 0, 36);
    addCylinderY(g, 0.3, 0.36, 0.2, steel, 0, 0.36, 0, 44);
    addCylinderY(g, 0.34, 0.34, 0.08, bronze, 0, 0.44, 0, 40);
    addCylinderY(g, 0.25, 0.25, 0.98, steel, 0, -0.82, 0, 44);
    addCylinderY(g, 0.31, 0.31, 0.06, steelDark, 0, -1.28, 0, 40);
    addCylinderY(g, 0.215, 0.215, 0.22, steelDark, 0, -1.39, 0, 36);

    // Splines on the lower output stub.
    for (let i = 0; i < 12; i += 1) {
      const a = TAU * i / 12;
      addBox(g, 0.055, 0.27, 0.075, steelDark, Math.cos(a) * 0.235, -1.12, Math.sin(a) * 0.235).rotation.y = -a;
    }
    // Shoulder ring under the bevel pinion.
    addCylinderY(g, 0.5, 0.42, 0.11, edgeDark, 0, -0.31, 0, 48);

    // A small keyway slot under where the independent key sits.
    addBox(g, 0.035, 0.3, 0.13, darkBoxMaterial(), 0.32, -0.76, 0);
    return g;
  }

  function buildPinionGear() {
    const g = new THREE.Group();
    const gearMat = M(0x485464, 0.84, 0.28);
    const edgeDark = M(0x2c3645, 0.78, 0.32);
    const bronze = M(0xb48855, 0.82, 0.3);

    // A solid hub keeps the pinion readable once it slides off its shaft.
    addCylinderY(g, 0.5, 0.42, 0.42, gearMat, 0, 0.02, 0, 48);
    addCylinderY(g, 0.51, 0.48, 0.07, edgeDark, 0, -0.2, 0, 48);

    // Tapered pinion: four toothed layers, largest towards the crown wheel.
    // This is an independent Group so it can leave the shaft on its own vector.
    const radii = [0.89, 0.81, 0.73, 0.65];
    radii.forEach(function (tipR, i) {
      const shape = gearShape(18, tipR * 0.81, tipR, 0.285);
      const geo = extrudeShape(shape, 0.135, { bevel: 0.012, curveSegments: 18 });
      geo.rotateX(Math.PI / 2);
      const m = addMesh(g, geo, gearMat, 0, 0.24 - i * 0.14, 0);
      addEdgesOverlay(m, 0x131c27, 0.34, 28);
    });
    addTorusY(g, 0.52, 0.035, bronze, 0, -0.27, 0);
    addTorusY(g, 0.31, 0.03, bronze, 0, 0.30, 0);
    return g;
  }

  function darkBoxMaterial() {
    return M(0x18212d, 0.5, 0.55);
  }

  function buildPinionNut() {
    const g = new THREE.Group();
    const metal = M(0x8f9eb1, 0.86, 0.28);
    const bronze = M(0xb48756, 0.82, 0.3);
    addCylinderY(g, 0.40, 0.40, 0.18, metal, 0, 0, 0, 6);
    addCylinderY(g, 0.34, 0.34, 0.055, metal, 0, 0.11, 0, 40);
    addCylinderY(g, 0.30, 0.30, 0.06, bronze, 0, 0.165, 0, 40);
    addTorusY(g, 0.4, 0.025, bronze, 0, 0.045, 0);
    return g;
  }

  function buildRingGear() {
    const g = new THREE.Group();
    const gearMat = M(0x3c4756, 0.86, 0.28);
    const webMat = M(0x637285, 0.8, 0.3);
    const hubMat = M(0x4f5d70, 0.86, 0.28);
    const boltMat = M(0xb48855, 0.84, 0.28);
    const toothMat = M(0x2d3746, 0.82, 0.32);

    const teethShape = gearShape(58, 1.94, 2.25, 1.2);
    const teethGeo = extrudeShape(teethShape, 0.62, { bevel: 0.025, curveSegments: 24, bevelSegments: 2 });
    teethGeo.rotateY(Math.PI / 2);
    const teeth = addMesh(g, teethGeo, gearMat, 0, 0, 0);
    addEdgesOverlay(teeth, 0x101822, 0.38, 28);

    const holes = [{ x: 0, y: 0, r: 0.56 }];
    for (let i = 0; i < 8; i += 1) {
      const a = TAU * i / 8 + Math.PI / 8;
      holes.push({ x: Math.cos(a) * 1.38, y: Math.sin(a) * 1.38, r: 0.25 });
    }
    const webShape = circleWithHoles(1.93, holes);
    const webGeo = extrudeShape(webShape, 0.36, { bevel: 0.022, curveSegments: 28 });
    webGeo.rotateY(Math.PI / 2);
    const web = addMesh(g, webGeo, webMat, 0, 0, 0);
    addEdgesOverlay(web, 0x1b2634, 0.26, 38);

    // Hub and raised clamping collars.
    const hubGeo = extrudeShape(ringShape(0.77, 0.43), 0.95, { bevel: 0.025, curveSegments: 32 });
    hubGeo.rotateY(Math.PI / 2);
    const hub = addMesh(g, hubGeo, hubMat, 0, 0, 0);
    addEdgesOverlay(hub, 0x111a26, 0.3, 38);
    [-0.42, 0.42].forEach(function (x) {
      const collar = extrudeShape(ringShape(0.91, 0.43), 0.12, { bevel: 0.02, curveSegments: 32 });
      collar.rotateY(Math.PI / 2);
      addMesh(g, collar, hubMat, x, 0, 0);
    });
    addTorusX(g, 0.86, 0.035, boltMat, 0.5, 0, 0);

    // Ten clamp bolts on the front face (part of the ring-gear group).
    for (let i = 0; i < 10; i += 1) {
      const a = TAU * i / 10;
      const x = Math.cos(a) * 0.64;
      const y = Math.sin(a) * 0.64;
      addCylinderX(g, 0.085, 0.085, 0.1, toothMat, 0.55, x, y, 6);
      addCylinderX(g, 0.145, 0.145, 0.035, boltMat, 0.49, x, y, 32);
    }

    // Weight-relief recesses do not need textures; the dark bolts / bright
    // machined edges and real lightening holes carry the detail.
    return g;
  }

  function buildBevelGearUnit(options) {
    const g = new THREE.Group();
    const gearMat = M(0x465263, 0.84, 0.29);
    const hubMat = M(0xb08756, 0.82, 0.3);
    const layers = options.layers || 4;
    const layerDepth = options.depth / layers;
    for (let i = 0; i < layers; i += 1) {
      const f = layers === 1 ? 0 : i / (layers - 1);
      const tipR = THREE.MathUtils.lerp(options.rBig, options.rSmall, f);
      const shape = gearShape(options.teeth, tipR * 0.82, tipR, options.hole);
      const geo = extrudeShape(shape, layerDepth * 0.97, { bevel: 0.012, curveSegments: 20 });
      geo.rotateY(Math.PI / 2);
      const m = addMesh(g, geo, gearMat, options.depth / 2 - (i + 0.5) * layerDepth, 0, 0);
      addEdgesOverlay(m, 0x111b27, 0.34, 28);
    }
    const hubShape = ringShape(options.rim, options.hole);
    const hubGeo = extrudeShape(hubShape, options.depth * 0.98, { bevel: 0.018, curveSegments: 24 });
    hubGeo.rotateY(Math.PI / 2);
    addMesh(g, hubGeo, hubMat, 0, 0, 0);
    addTorusX(g, options.rim * 0.78, 0.025, hubMat, options.depth / 2 + 0.012, 0, 0);
    return g;
  }

  function buildDifferentialCase() {
    const g = new THREE.Group();
    const frameMat = M(0x9aa9ba, 0.72, 0.35);
    const dark = M(0x4e5f73, 0.72, 0.34);
    const accent = M(0xbf8a58, 0.82, 0.3);
    const boltMat = M(0x68788c, 0.82, 0.3);

    [-1, 1].forEach(function (sgn) {
      const frameGeo = extrudeShape(ringShape(1.1, 0.78), 0.23, { bevel: 0.025, curveSegments: 36 });
      frameGeo.rotateY(Math.PI / 2);
      const frame = addMesh(g, frameGeo, frameMat, sgn * 0.67, 0, 0);
      addEdgesOverlay(frame, 0x253345, 0.3, 32);
      addTorusX(g, 0.97, 0.03, accent, sgn * 0.58, 0, 0);
    });

    // Four deep ribs frame the big windows through which the gears are seen.
    for (let i = 0; i < 4; i += 1) {
      const a = Math.PI / 4 + i * Math.PI / 2;
      const ry = Math.cos(a) * 0.94;
      const rz = Math.sin(a) * 0.94;
      const rib = addBox(g, 1.36, 0.18, 0.3, frameMat, 0, ry, rz);
      rib.rotation.x = a;
      const groove = addBox(g, 1.05, 0.035, 0.16, dark, 0, Math.cos(a) * 1.035, Math.sin(a) * 1.035);
      groove.rotation.x = a;
    }

    // Left end nose (small bearing pilot) and right ring-gear mounting flange.
    const noseGeo = extrudeShape(ringShape(0.62, 0.38), 0.15, { bevel: 0.018, curveSegments: 28 });
    noseGeo.rotateY(Math.PI / 2);
    addMesh(g, noseGeo, dark, -0.84, 0, 0);

    const flangeHoles = [{ x: 0, y: 0, r: 1.0 }];
    for (let i = 0; i < 10; i += 1) {
      const a = TAU * i / 10;
      flangeHoles.push({ x: Math.cos(a) * 1.2, y: Math.sin(a) * 1.2, r: 0.07 });
    }
    const flangeGeo = extrudeShape(circleWithHoles(1.34, flangeHoles), 0.16, { bevel: 0.02, curveSegments: 32 });
    flangeGeo.rotateY(Math.PI / 2);
    const flange = addMesh(g, flangeGeo, frameMat, 0.88, 0, 0);
    addEdgesOverlay(flange, 0x253345, 0.3, 32);
    for (let i = 0; i < 10; i += 1) {
      const a = TAU * i / 10;
      addCylinderX(g, 0.085, 0.085, 0.07, boltMat, 0.99, Math.cos(a) * 1.2, Math.sin(a) * 1.2, 6);
    }
    addTorusX(g, 0.87, 0.035, accent, 0.97, 0, 0);
    return g;
  }

  function buildSpiderShaft() {
    const g = new THREE.Group();
    const steel = M(0x7d8da0, 0.9, 0.26);
    const dark = M(0x3b4758, 0.84, 0.3);
    addCylinderY(g, 0.17, 0.17, 1.24, steel, 0, 0, 0, 32);
    addCylinderZ(g, 0.17, 1.24, steel, 0, 0, 0, 32, {});
    addBox(g, 0.38, 0.38, 0.38, dark, 0, 0, 0);
    [[0.62, 0, 0], [-0.62, 0, 0], [0, 0.62, 0], [0, -0.62, 0], [0, 0, 0.62], [0, 0, -0.62]].forEach(function (p, i) {
      addMesh(g, new THREE.SphereGeometry(0.185, 20, 14), i < 2 ? dark : steel, p[0], p[1], p[2]);
    });
    [0.28, -0.28].forEach(function (off) {
      addTorusY(g, 0.172, 0.025, dark, 0, off, 0);
      addTorus(g, 0.172, 0.025, dark, 0, 0, off);
    });
    return g;
  }

  function buildPlanetWasher() {
    const g = new THREE.Group();
    const metal = M(0xb08756, 0.86, 0.28);
    const dark = M(0x5f4d3e, 0.82, 0.34);
    const torus = new THREE.TorusGeometry(0.178, 0.05, 12, 36);
    torus.rotateY(Math.PI / 2);
    addMesh(g, torus, metal, 0, 0, 0);
    const ring = extrudeShape(ringShape(0.14, 0.075), 0.06, { curveSegments: 24 });
    ring.rotateY(Math.PI / 2);
    addMesh(g, ring, dark, 0, 0, 0);
    return g;
  }

  function buildBearingUnit(innerR, outerR, width) {
    const g = new THREE.Group();
    const raceMat = M(0xb9c3d0, 0.95, 0.2);
    const darkRace = M(0x3d4a5c, 0.88, 0.26);
    const ballMat = M(0xd8e0e9, 0.98, 0.12);
    const cageMat = M(0xb48a58, 0.82, 0.3);
    const thick = (outerR - innerR) * 0.3;
    const outerRing = extrudeShape(ringShape(outerR, outerR - thick), width, { bevel: 0.016, curveSegments: 34 });
    outerRing.rotateY(Math.PI / 2);
    const outerMesh = addMesh(g, outerRing, darkRace, 0, 0, 0);
    addEdgesOverlay(outerMesh, 0x151e2b, 0.3, 35);
    const innerRing = extrudeShape(ringShape(innerR + thick, innerR), width * 0.92, { bevel: 0.014, curveSegments: 32 });
    innerRing.rotateY(Math.PI / 2);
    addMesh(g, innerRing, raceMat, 0, 0, 0);
    const pitchR = (outerR + innerR) * 0.5;
    const ballR = Math.max(0.045, (outerR - innerR - thick * 2) * 0.5);
    const ballGeo = new THREE.SphereGeometry(ballR, 16, 12);
    for (let i = 0; i < 14; i += 1) {
      const a = TAU * i / 14;
      addMesh(g, ballGeo, ballMat, 0, Math.cos(a) * pitchR, Math.sin(a) * pitchR);
    }
    [-1, 1].forEach(function (sgn) {
      addTorusX(g, pitchR + ballR * 0.3, 0.025, cageMat, sgn * width * 0.19, 0, 0);
      const lip = extrudeShape(ringShape(outerR - 0.028, outerR - 0.082), 0.035, { curveSegments: 32 });
      lip.rotateY(Math.PI / 2);
      addMesh(g, lip, raceMat, sgn * width * 0.39, 0, 0);
    });
    return g;
  }

  function buildEndCover() {
    const g = new THREE.Group();
    const metal = M(0x92a3b6, 0.68, 0.35);
    const dark = M(0x2b3747, 0.42, 0.52);
    const rubber = M(0x1c2530, 0.08, 0.86);
    const boltMat = M(0x596b80, 0.8, 0.3);
    const holes = [{ x: 0, y: 0, r: 0.51 }];
    for (let i = 0; i < 8; i += 1) {
      const a = TAU * i / 8;
      holes.push({ x: Math.cos(a) * 0.93, y: Math.sin(a) * 0.93, r: 0.077 });
    }
    const plateGeo = extrudeShape(circleWithHoles(1.17, holes), 0.18, { bevel: 0.025, curveSegments: 40 });
    plateGeo.rotateY(Math.PI / 2);
    const plate = addMesh(g, plateGeo, metal, 0, 0, 0);
    addEdgesOverlay(plate, 0x253345, 0.32, 35);
    const bossGeo = extrudeShape(ringShape(0.7, 0.4), 0.16, { bevel: 0.025, curveSegments: 32 });
    bossGeo.rotateY(Math.PI / 2);
    addMesh(g, bossGeo, dark, 0.14, 0, 0);
    addTorusX(g, 0.45, 0.055, rubber, 0.23, 0, 0);
    addTorusX(g, 0.99, 0.035, metal, 0.12, 0, 0);
    for (let i = 0; i < 8; i += 1) {
      const a = TAU * i / 8;
      addCylinderX(g, 0.09, 0.09, 0.08, boltMat, 0.12, Math.cos(a) * 0.93, Math.sin(a) * 0.93, 6);
    }
    return g;
  }

  function buildAxleShaft(sign) {
    const g = new THREE.Group();
    const s = sign;
    const steel = M(0xc8d1dc, 0.95, 0.19);
    const bright = M(0xd9e1e9, 0.97, 0.16);
    const edge = M(0x8998ab, 0.86, 0.28);
    const dark = M(0x374253, 0.8, 0.32);

    addCylinderX(g, 0.355, 0.355, 3.55, steel, s * 2.39, 0, 0, 48);
    addCylinderX(g, 0.405, 0.405, 0.18, bright, s * 2.04, 0, 0, 44);
    addTorusX(g, 0.415, 0.035, dark, s * 2.14, 0, 0);
    addCylinderX(g, 0.3, 0.33, 0.46, steel, s * 0.78, 0, 0, 40);
    for (let i = 0; i < 12; i += 1) {
      const a = TAU * i / 12;
      const spline = addBox(g, 0.43, 0.055, 0.075, bright, s * 0.78, Math.cos(a) * 0.305, Math.sin(a) * 0.305);
      spline.rotation.x = a;
    }

    const holeList = [{ x: 0, y: 0, r: 0.36 }];
    for (let i = 0; i < 6; i += 1) {
      const a = TAU * i / 6 + Math.PI / 6;
      holeList.push({ x: Math.cos(a) * 0.82, y: Math.sin(a) * 0.82, r: 0.092 });
    }
    const flangeGeo = extrudeShape(circleWithHoles(1.04, holeList), 0.26, { bevel: 0.028, curveSegments: 40 });
    flangeGeo.rotateY(Math.PI / 2);
    const flange = addMesh(g, flangeGeo, edge, s * 3.95, 0, 0);
    addEdgesOverlay(flange, 0x253345, 0.3, 35);
    addTorusX(g, 0.94, 0.035, bright, s * 4.095, 0, 0);
    const hubGeo = extrudeShape(ringShape(0.62, 0.36), 0.42, { bevel: 0.025, curveSegments: 30 });
    hubGeo.rotateY(Math.PI / 2);
    addMesh(g, hubGeo, steel, s * 3.95, 0, 0);
    addCylinderX(g, 0.36, 0.40, 0.56, bright, s * 4.30, 0, 0, 40);
    for (let i = 0; i < 12; i += 1) {
      const a = TAU * i / 12;
      const spline = addBox(g, 0.34, 0.06, 0.085, steel, s * 4.32, Math.cos(a) * 0.405, Math.sin(a) * 0.405);
      spline.rotation.x = a;
    }
    addTorusX(g, 0.42, 0.04, edge, s * 4.08, 0, 0);
    return g;
  }

  function buildKeyMesh(length, radial, tangential) {
    const g = new THREE.Group();
    const metal = M(0xaebccd, 0.9, 0.24);
    const dark = M(0x4d5d70, 0.82, 0.3);
    const core = addMesh(g, extrudeShape(roundedRectShape(length, tangential, tangential * 0.22), radial * 0.9, { bevel: radial * 0.08, curveSegments: 12 }), metal, 0, 0, 0);
    core.rotation.x = -Math.PI / 2;
    const cap = addBox(g, length * 0.7, radial * 0.2, tangential * 0.55, dark, 0, radial * 0.46, 0);
    return g;
  }

  function buildHousingBolt() {
    const g = new THREE.Group();
    const metal = M(0x8999ae, 0.86, 0.27);
    const bright = M(0xc4cedb, 0.95, 0.18);
    const dark = M(0x3b4759, 0.8, 0.32);
    addCylinderY(g, 0.15, 0.15, 0.16, metal, 0, 0.1, 0, 6);
    addCylinderY(g, 0.18, 0.18, 0.035, bright, 0, 0.012, 0, 32);
    addCylinderY(g, 0.077, 0.077, 0.5, dark, 0, -0.255, 0, 24);
    addCylinderY(g, 0.1, 0.1, 0.075, metal, 0, -0.47, 0, 24);
    addCylinderY(g, 0.15, 0.15, 0.06, metal, 0, -0.53, 0, 6);
    return g;
  }

  function buildAxleBolt(sign) {
    const g = new THREE.Group();
    const s = sign;
    const metal = M(0x8899ad, 0.86, 0.27);
    const bright = M(0xc4cedb, 0.95, 0.18);
    const dark = M(0x3b4759, 0.8, 0.32);
    addCylinderX(g, 0.135, 0.135, 0.14, metal, s * 0.105, 0, 0, 6);
    addCylinderX(g, 0.18, 0.18, 0.03, bright, s * 0.015, 0, 0, 32);
    addCylinderX(g, 0.07, 0.07, 0.34, dark, -s * 0.175, 0, 0, 22);
    addCylinderX(g, 0.12, 0.12, 0.06, metal, -s * 0.36, 0, 0, 6);
    return g;
  }

  /* ======================================================================
   *  Part metadata + registration
   * ==================================================================== */

  function registerPart(def) {
    if (!Number.isFinite(def.start)) def.start = 0.24;
    if (!Number.isFinite(def.duration)) def.duration = 0.45;
    const group = def.group;
    const id = def.id;
    group.name = id;
    group.position.copy(def.home);
    group.userData.partId = id;
    scene.add(group);

    const materials = [];
    group.traverse(function (obj) {
      if (!obj.isMesh) return;
      obj.userData.partId = id;
      if (!obj.userData.noShadow) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach(function (mat) {
        if (mat && materials.indexOf(mat) === -1) {
          materials.push(mat);
          if (mat.emissive) {
            mat.userData.baseEmissive = mat.emissive.clone();
            mat.userData.baseEmissiveIntensity = mat.emissiveIntensity;
          }
        }
      });
      state.pickables.push(obj);
    });

    const part = {
      id: id,
      index: state.parts.length + 1,
      group: group,
      home: def.home.clone(),
      offset: def.offset.clone(),
      materials: materials,
      meta: def
    };
    state.parts.push(part);
    state.partById[id] = part;
    return part;
  }

  /* ======================================================================
   *  Differential + final drive assembly (53 independent Groups)
   * ==================================================================== */

  function buildAssembly() {
    const C = new V3(0, 0.9, 0);
    const SEAM = 0.72;
    const V = function (x, y, z) { return new V3(x, y, z); };

    // ---- Housing & covers ------------------------------------------------
    registerPart({
      id: 'housing-top', group: buildHousingHalf(true), home: V(0, SEAM, 0),
      offset: V(0, 3.55, 0.30), anchor: V(0.0, 2.36, 2.45), major: true,
      name: '上箱盖', en: 'UPPER HOUSING · SPLIT CASING', category: '箱体与附件',
      desc: '水平对开式铸造上箱盖，带加强筋、吊耳与成对半圆轴承座；拆解时越过齿轮总成向上抬升。',
      material: 'HT250 灰铸铁 · 喷砂浅灰漆', move: '向上 +Y 抬升，略向前移',
      start: 0.30, duration: 0.58
    });
    registerPart({
      id: 'housing-bottom', group: buildHousingHalf(false), home: V(0, SEAM, 0),
      offset: V(0, -0.32, -1.85), anchor: V(-1.05, -1.62, 2.43), major: true,
      name: '下箱体', en: 'LOWER HOUSING · SPLIT CASING', category: '箱体与附件',
      desc: '带四个铸造底脚的下箱体，内部为容纳从动齿圈的空腔；拆解时向后退并略向下沉。',
      material: 'HT250 灰铸铁 · 喷砂浅灰漆', move: '向后 −Z，略向下 −Y',
      start: 0.26, duration: 0.54
    });
    registerPart({
      id: 'inspection-cover', group: buildInspectionCover(), home: V(0, 3.55, 0),
      offset: V(0, 4.65, 0.12), anchor: V(0, 0.22, 0.55), major: false,
      name: '检查盖', en: 'INSPECTION COVER', category: '箱体与附件',
      desc: '上箱盖顶部的圆形检修盖板，六颗盖螺栓与提手一体建模；拆解时从箱盖顶部继续上移。',
      material: 'ZL104 铸铝 · 阳极氧化', move: '向上 +Y 抬升',
      start: 0.40, duration: 0.46
    });
    registerPart({
      id: 'breather', group: buildBreather(), home: V(0, 3.47, 1.72),
      offset: V(1.95, 5.0, 1.45), anchor: V(0, 0.2, 0), major: false,
      name: '通气塞', en: 'BREATHER PLUG', category: '箱体与附件',
      desc: '平衡箱内气压的带帽通气塞，装在上箱盖顶面；随箱盖一起进入上方拆解层。',
      material: '20# 钢 · 发黑处理', move: '向上 +Y，向右 +X 移出',
      start: 0.43, duration: 0.44
    });

    // ---- Final drive: pinion gear + shaft, crown wheel, bearings ----------
    registerPart({
      id: 'pinion-gear', group: buildPinionGear(), home: V(C.x, -1.62, C.z + 0.22),
      offset: V(1.05, -0.52, 3.52), anchor: V(0.18, 0.25, 0.55), major: true,
      name: '主动小锥齿轮', en: 'BEVEL PINION · 18 TEETH', category: '主减速器',
      desc: '18 齿四层阶梯齿形的主动小锥齿轮，压装在主动轴上端并与大齿圈啮合；拆解时先沿轴向前滑出，露出花键轴。',
      material: '20CrMnTi · 渗碳淬火磨齿', move: '向前 +Z 抽出，稍向右下移',
      start: 0.15, duration: 0.52
    });
    registerPart({
      id: 'pinion-shaft', group: buildPinionShaft(), home: V(C.x, -1.62, C.z + 0.22),
      offset: V(0, -0.62, 2.72), anchor: V(0.56, 0.02, 0.45), major: false,
      name: '主动锥齿轮轴', en: 'PINION SHAFT · SPLINED', category: '主减速器',
      desc: '主动小锥齿轮的安装轴：上部为齿轮座与轴承轴颈，下部带花键、锁紧螺纹和键槽，与齿轮分开拆解。',
      material: '20CrMnTi · 渗碳淬火磨齿', move: '向前 +Z 抽出，略向下 −Y',
      start: 0.18, duration: 0.55
    });
    registerPart({
      id: 'ring-gear', group: buildRingGear(), home: C.clone(),
      offset: V(2.45, 1.78, -0.12), anchor: V(0.35, 1.56, 1.15), major: true,
      name: '从动大齿圈', en: 'CROWN WHEEL · 58 TEETH', category: '主减速器',
      desc: '58 齿从动大齿圈（盆齿），带八个减重孔与十颗连接螺栓；先于壳体向右上方脱开，让出中央齿轮。',
      material: '20CrMnTi · 渗碳淬火磨齿', move: '向右 +X 上方移出',
      start: 0.04, duration: 0.58
    });
    registerPart({
      id: 'pinion-bearing-upper', group: buildBearingUnit(0.275, 0.66, 0.3), home: V(C.x, -1.04, C.z + 0.22),
      offset: V(-1.8, -0.32, 3.2), anchor: V(0, 0.45, 0.3), major: false,
      name: '主动轴前轴承', en: 'PINION BEARING · UPPER', category: '主减速器',
      desc: '装在主动锥齿轮轴上轴颈的圆锥滚子轴承近似件，外圈、内圈、滚珠与铜保持架同组可单独选中。',
      material: 'GCr15 轴承钢 · 铜保持架', move: '向前 +Z，向左 −X 移出',
      start: 0.10, duration: 0.46
    });
    registerPart({
      id: 'pinion-bearing-lower', group: buildBearingUnit(0.275, 0.7, 0.3), home: V(C.x, -2.11, C.z + 0.22),
      offset: V(1.7, -0.52, 3.3), anchor: V(0, -0.4, 0.3), major: false,
      name: '主动轴后轴承', en: 'PINION BEARING · LOWER', category: '主减速器',
      desc: '位于锥齿轮下方、靠近锁紧螺母的后轴承；沿主动轴轴线向前抽出后与齿轮轴分离。',
      material: 'GCr15 轴承钢 · 铜保持架', move: '向前 +Z，向右 +X 移出',
      start: 0.12, duration: 0.48
    });
    registerPart({
      id: 'pinion-nut', group: buildPinionNut(), home: V(C.x, -2.67, C.z + 0.22),
      offset: V(0.7, -0.65, 3.68), anchor: V(0, 0.1, 0.25), major: false,
      name: '主动轴锁紧螺母', en: 'PINION LOCK NUT', category: '主减速器',
      desc: '六角锁紧螺母，用于压紧后轴承并消除主动轴轴向游隙；尺寸最小、最先从轴端松开。',
      material: '45# 钢 · 调质发黑', move: '向前 +Z 下方旋出',
      start: 0.04, duration: 0.42
    });
    registerPart({
      id: 'pinion-key', group: buildKeyMesh(0.28, 0.09, 0.11), home: V(C.x + 0.29, -2.42, C.z + 0.22),
      offset: V(1.95, -0.45, 3.2), anchor: V(0.1, 0.16, 0), major: false,
      name: '主动轴键', en: 'PINION SHAFT KEY', category: '主减速器',
      desc: '装在主动轴下段键槽内的平键，传递附件轮毂扭矩；独立成组，从轴侧横向飞出。',
      material: '45# 钢 · 发黑', move: '向右 +X 前方移出',
      start: 0.08, duration: 0.4
    });

    // ---- Differential mechanism ------------------------------------------
    registerPart({
      id: 'diff-case', group: buildDifferentialCase(), home: C.clone(),
      offset: V(-1.05, -1.25, 0.55), anchor: V(0.62, 0.86, 0.72), major: true,
      name: '差速器壳体', en: 'DIFFERENTIAL CASE · CARRIER', category: '差速机构',
      desc: '带四个大窗口的差速器骨架式壳体，内装十字轴和行星轮、两端安装半轴齿轮；拆解时向左下方退出。',
      material: 'QT450-10 球墨铸铁 · 精加工', move: '向左 −X，向下 −Y',
      start: 0.12, duration: 0.52
    });
    registerPart({
      id: 'spider-shaft', group: buildSpiderShaft(), home: C.clone(),
      offset: V(0.45, -1.95, 1.35), anchor: V(0, 0.25, 0.45), major: false,
      name: '行星齿轮十字轴', en: 'SPIDER SHAFT · CROSS PIN', category: '差速机构',
      desc: '互相垂直的两根行星齿轮轴在中心穿插成十字，四个轴颈分别支撑四只行星齿轮。',
      material: '40Cr · 渗碳淬火精磨', move: '向前 +Z 下方抽出',
      start: 0.18, duration: 0.48
    });

    const sideLeft = buildBevelGearUnit({ teeth: 18, rBig: 0.78, rSmall: 0.52, depth: 0.42, hole: 0.16, rim: 0.30, layers: 4 });
    registerPart({
      id: 'side-gear-left', group: sideLeft, home: V(C.x - 0.59, C.y, C.z),
      offset: V(-3.35, 0.08, -0.18), anchor: V(0.06, 0.36, 0.59), major: true,
      name: '左半轴齿轮', en: 'LEFT SIDE GEAR · BEVEL GEAR', category: '差速机构',
      desc: '与左半轴花键连接的行星锥齿轮，和右侧半轴齿轮对称布置，夹在四只行星轮之间。',
      material: '20CrMnTi · 精锻渗碳', move: '沿轴线向左 −X 抽出',
      start: 0.09, duration: 0.5
    });
    const sideRight = buildBevelGearUnit({ teeth: 18, rBig: 0.78, rSmall: 0.52, depth: 0.42, hole: 0.16, rim: 0.30, layers: 4 });
    sideRight.rotation.y = Math.PI;
    registerPart({
      id: 'side-gear-right', group: sideRight, home: V(C.x + 0.59, C.y, C.z),
      offset: V(3.35, 0.08, 0.25), anchor: V(0.06, 0.36, -0.59), major: true,
      name: '右半轴齿轮', en: 'RIGHT SIDE GEAR · BEVEL GEAR', category: '差速机构',
      desc: '与右半轴花键连接的半轴锥齿轮，齿面朝向差速器中心；爆炸时沿轴线向右与左件对称拉开。',
      material: '20CrMnTi · 精锻渗碳', move: '沿轴线向右 +X 抽出',
      start: 0.09, duration: 0.5
    });

    const planetDefs = [
      { key: 'upper', zh: '上', angle: 0, major: false, start: 0.16, label: '行星齿轮 · 上' },
      { key: 'front', zh: '前', angle: Math.PI / 2, major: true, start: 0.15, label: '前行星齿轮' },
      { key: 'lower', zh: '下', angle: Math.PI, major: false, start: 0.19, label: '行星齿轮 · 下' },
      { key: 'rear', zh: '后', angle: Math.PI * 1.5, major: false, start: 0.17, label: '行星齿轮 · 后' }
    ];
    planetDefs.forEach(function (pd) {
      const rad = new V3(0, Math.cos(pd.angle), Math.sin(pd.angle));
      const group = new THREE.Group();
      const unit = buildBevelGearUnit({ teeth: 13, rBig: 0.5, rSmall: 0.345, depth: 0.30, hole: 0.10, rim: 0.22, layers: 3 });
      unit.position.copy(rad).multiplyScalar(0.64);
      unit.quaternion.setFromUnitVectors(new V3(1, 0, 0), rad.clone().negate());
      group.add(unit);
      registerPart({
        id: 'planet-gear-' + pd.key, group: group, home: C.clone(),
        offset: new V3(0.78, rad.y * 2.5, rad.z * 2.5),
        anchor: new V3(0.34, rad.y * 1.08, rad.z * 1.08), major: pd.major,
        name: pd.label, en: 'PLANET GEAR · ' + pd.key.toUpperCase(), category: '差速机构',
        desc: '对称布置的四只行星锥齿轮之一，与左右半轴齿轮同时啮合；爆炸时沿各自径向向外散开，形成四处星形分支。',
        material: '20CrMnTi · 精锻渗碳', move: '沿径向向外，略向 +X 偏移',
        start: pd.start, duration: 0.5
      });
    });
    planetDefs.forEach(function (pd) {
      const rad = new V3(0, Math.cos(pd.angle), Math.sin(pd.angle));
      const group = new THREE.Group();
      const unit = buildPlanetWasher();
      unit.position.copy(rad).multiplyScalar(0.93);
      unit.quaternion.setFromUnitVectors(new V3(1, 0, 0), rad);
      group.add(unit);
      registerPart({
        id: 'planet-washer-' + pd.key, group: group, home: C.clone(),
        offset: new V3(0.52, rad.y * 3.0, rad.z * 3.0),
        anchor: new V3(0.2, rad.y * 0.93, rad.z * 0.93), major: false,
        name: '行星齿轮球面垫片 · ' + pd.zh,
        en: 'SPHERICAL WASHER · ' + pd.key.toUpperCase(), category: '差速机构',
        desc: '垫在行星齿轮背面与壳体之间的球面止推垫片，用来补偿锥齿轮的自动对中；每只行星轮各一件。',
        material: 'QSn6.5-0.1 锡青铜', move: '沿对应径向继续向外',
        start: pd.start + 0.05, duration: 0.46
      });
    });

    // ---- Left wheel-end output column ------------------------------------
    [
      { id: 'axle-shaft-left', fn: function () { return buildAxleShaft(-1); }, home: C.clone(), offset: V(-3.92, 0, 0), major: true,
        name: '左半轴（输出轴）', en: 'LEFT AXLE SHAFT · OUTPUT', desc: '左轮边输出半轴，内侧花键插入半轴齿轮、外侧带六孔输出法兰与花键轮毂；整根半轴沿 X 轴抽出。',
        move: '沿轴线向左 −X 抽出', anchor: V(-3.92, 0.32, 0.58), start: 0.06, duration: 0.55 },
      { id: 'axle-key-left', fn: function () { return buildKeyMesh(0.46, 0.13, 0.12); }, home: V(C.x - 3.42, C.y + 0.405, C.z), offset: V(-4.08, 0.82, 0.28), major: false,
        name: '左半轴键', en: 'LEFT AXLE KEY', desc: '装在左半轴输出端键槽中的平键，定位轮毂并传递扭矩；沿键槽上方跳出。',
        move: '向左 −X 并向上 +Y 移出', anchor: V(0.1, 0.08, 0), start: 0.10, duration: 0.4 },
      { id: 'bearing-diff-left', fn: function () { return buildBearingUnit(0.355, 1.0, 0.34); }, home: V(C.x - 1.12, C.y, C.z), offset: V(-4.48, 0, 0), major: false,
        name: '左差速器轴承', en: 'LEFT DIFFERENTIAL BEARING', desc: '支撑差速器壳体及大齿圈总成的圆锥滚子轴承近似件，安装在左侧半轴轴承座中。',
        move: '沿轴线向左 −X 抽出', anchor: V(0, 0.55, 0.5), start: 0.14, duration: 0.46 },
      { id: 'end-cover-left', fn: buildEndCover, home: V(C.x - 1.575, C.y, C.z), offset: V(-4.60, 0, 0), major: false,
        name: '左端盖', en: 'LEFT OUTPUT END COVER', desc: '带八颗螺栓孔与中心油封座的法兰端盖，压住轴承外圈并封住箱体左端。',
        move: '沿轴线向左 −X 移出', anchor: V(0, 0.66, 0.55), start: 0.18, duration: 0.45 },
      { id: 'bearing-axle-left', fn: function () { return buildBearingUnit(0.355, 0.82, 0.3); }, home: V(C.x - 2.95, C.y, C.z), offset: V(-4.27, 0, 0), major: false,
        name: '左半轴外轴承', en: 'LEFT AXLE OUTER BEARING', desc: '靠近输出法兰的轮边支撑轴承，用来承受半轴的径向载荷，先于法兰盘滑出。',
        move: '沿轴线向左 −X 抽出', anchor: V(0, -0.45, 0.4), start: 0.13, duration: 0.45 }
    ].forEach(function (d) {
      registerPart(Object.assign({ group: d.fn(), category: '轮边输出 · 左', material: '20CrMnTi / GCr15 · 精加工', start: 0.12, duration: 0.48 }, d));
    });
    for (let i = 0; i < 6; i += 1) {
      const a = TAU * i / 6 + Math.PI / 6;
      const ry = Math.cos(a) * 0.84;
      const rz = Math.sin(a) * 0.84;
      registerPart({
        id: 'axle-bolt-left-' + (i + 1), group: buildAxleBolt(-1), home: V(C.x - 4.17, C.y + ry, C.z + rz),
        offset: V(-4.36, ry * 0.66, rz * 0.66), anchor: V(0.1, 0.1, 0.1), major: false,
        name: '左输出法兰螺栓 ' + (i + 1), en: 'LEFT OUTPUT FLANGE BOLT', category: '轮边输出 · 左',
        desc: '穿过左半轴输出法兰的六角螺栓之一，把轮毂/传动法兰夹紧在输出法兰上；每颗单独拆出。',
        material: '10.9 级合金钢 · 达克罗', move: '向左 −X 并沿法兰径向散开',
        start: 0.03 + i * 0.007, duration: 0.42
      });
    }

    // ---- Right wheel-end output column -----------------------------------
    [
      { id: 'axle-shaft-right', fn: function () { return buildAxleShaft(1); }, home: C.clone(), offset: V(3.92, 0, 0), major: true,
        name: '右半轴（输出轴）', en: 'RIGHT AXLE SHAFT · OUTPUT', desc: '右轮边输出半轴，与左半轴完全对称；内侧花键插入右半轴齿轮，外侧带六孔输出法兰与花键轮毂。',
        move: '沿轴线向右 +X 抽出', anchor: V(3.92, 0.32, 0.58), start: 0.06, duration: 0.55 },
      { id: 'axle-key-right', fn: function () { return buildKeyMesh(0.46, 0.13, 0.12); }, home: V(C.x + 3.42, C.y + 0.405, C.z), offset: V(4.08, 0.82, 0.28), major: false,
        name: '右半轴键', en: 'RIGHT AXLE KEY', desc: '装在右半轴输出端键槽中的平键，与左半轴键对称；沿键槽上方跳出。',
        move: '向右 +X 并向上 +Y 移出', anchor: V(0.1, 0.08, 0), start: 0.10, duration: 0.4 },
      { id: 'bearing-diff-right', fn: function () { return buildBearingUnit(0.355, 1.0, 0.34); }, home: V(C.x + 1.12, C.y, C.z), offset: V(4.48, 0, 0), major: false,
        name: '右差速器轴承', en: 'RIGHT DIFFERENTIAL BEARING', desc: '右侧差速器支撑轴承，与左侧轴承共同承受大齿圈的啮合径向力与轴向力。',
        move: '沿轴线向右 +X 抽出', anchor: V(0, 0.55, 0.5), start: 0.14, duration: 0.46 },
      { id: 'end-cover-right', fn: buildEndCover, home: V(C.x + 1.575, C.y, C.z), offset: V(4.60, 0, 0), major: false,
        name: '右端盖', en: 'RIGHT OUTPUT END COVER', desc: '右侧带油封座的法兰端盖，八颗螺栓孔清晰可见；它与左端盖共同封闭箱体两端。',
        move: '沿轴线向右 +X 移出', anchor: V(0, 0.66, 0.55), start: 0.18, duration: 0.45 },
      { id: 'bearing-axle-right', fn: function () { return buildBearingUnit(0.355, 0.82, 0.3); }, home: V(C.x + 2.95, C.y, C.z), offset: V(4.27, 0, 0), major: false,
        name: '右半轴外轴承', en: 'RIGHT AXLE OUTER BEARING', desc: '靠近右侧输出法兰的轮边支撑轴承，支撑半轴并承担轮端径向载荷。',
        move: '沿轴线向右 +X 抽出', anchor: V(0, -0.45, 0.4), start: 0.13, duration: 0.45 }
    ].forEach(function (d) {
      registerPart(Object.assign({ group: d.fn(), category: '轮边输出 · 右', material: '20CrMnTi / GCr15 · 精加工', start: 0.12, duration: 0.48 }, d));
    });
    for (let i = 0; i < 6; i += 1) {
      const a = TAU * i / 6 + Math.PI / 6;
      const ry = Math.cos(a) * 0.84;
      const rz = Math.sin(a) * 0.84;
      registerPart({
        id: 'axle-bolt-right-' + (i + 1), group: buildAxleBolt(1), home: V(C.x + 4.17, C.y + ry, C.z + rz),
        offset: V(4.36, ry * 0.66, rz * 0.66), anchor: V(0.1, 0.1, 0.1), major: false,
        name: '右输出法兰螺栓 ' + (i + 1), en: 'RIGHT OUTPUT FLANGE BOLT', category: '轮边输出 · 右',
        desc: '穿过右半轴输出法兰的六角螺栓之一；松开后每颗螺栓独立向法兰外侧散开。',
        material: '10.9 级合金钢 · 达克罗', move: '向右 +X 并沿法兰径向散开',
        start: 0.03 + i * 0.007, duration: 0.42
      });
    }

    // ---- Housing flange bolts -------------------------------------------
    let housingBoltIndex = 0;
    [-2.05, -0.7, 0.7, 2.05].forEach(function (z) {
      [-1, 1].forEach(function (sx) {
        housingBoltIndex += 1;
        registerPart({
          id: 'housing-bolt-' + housingBoltIndex, group: buildHousingBolt(),
          home: V(sx * 1.33, SEAM, z),
          offset: V(sx * 1.85, 0.26, z * 0.22), anchor: V(0, 0.12, 0), major: false,
          name: '箱盖螺栓 ' + housingBoltIndex, en: 'HOUSING FLANGE BOLT', category: '紧固件',
          desc: '连接上箱盖与下箱体剖分法兰的六角螺栓之一，带平垫与末端螺母；八颗螺栓各自独立成组。',
          material: '10.9 级合金钢 · 镀锌钝化', move: '从剖分面向外侧 +X 散开，略向上移',
          start: 0.33 + (housingBoltIndex % 4) * 0.025, duration: 0.42
        });
      });
    });

    // Fill in any common metadata defaults for the catalog and inspector.
    state.parts.forEach(function (part) {
      if (!part.meta.material) part.meta.material = '合金钢 · 精加工';
      if (!part.meta.move) part.meta.move = '沿装配方向拆出';
      if (!part.meta.desc) part.meta.desc = '独立建模的差速器总成零件。';
      if (!part.meta.category) part.meta.category = '其他';
    });
  }

  /* ======================================================================
   *  Scene setup: environment, floor grid, lights, camera
   * ==================================================================== */

  function makeEnvironmentMap() {
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileCubemapShader();
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0xdce5ef);
    const roomGeo = new THREE.BoxGeometry(42, 26, 42);
    const room = new THREE.Mesh(roomGeo, new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.50, 0.56, 0.65), side: THREE.BackSide
    }));
    envScene.add(room);
    function panel(w, h, rgb, pos, rot) {
      const geo = new THREE.PlaneGeometry(w, h);
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(rgb[0], rgb[1], rgb[2]), side: THREE.DoubleSide
      });
      const m = new THREE.Mesh(geo, mat);
      m.position.set(pos[0], pos[1], pos[2]);
      m.rotation.set(rot[0], rot[1], rot[2]);
      envScene.add(m);
    }
    // Daylight drafting studio: big overhead softbox, warm and cool side walls.
    panel(18, 12, [5.8, 6.0, 6.5], [0, 12, 1], [-Math.PI / 2, 0, 0]);
    panel(9, 9, [3.8, 3.0, 2.2], [-13, 3, 6], [0, Math.PI / 2, 0]);
    panel(11, 8, [2.5, 3.4, 4.6], [13, 5, -2], [0, -Math.PI / 2, 0]);
    panel(9, 5, [3.0, 3.4, 4.0], [0, 4, -13], [0, 0, 0]);
    panel(4, 10, [2.0, 2.1, 2.2], [5, 2, 12], [0, Math.PI, 0]);
    panel(12, 2.4, [3.3, 2.4, 1.6], [0, -5, 8], [0, Math.PI, 0]);

    let texture = null;
    try {
      const target = pmrem.fromScene(envScene, 0.035, 0.1, 100);
      texture = target.texture;
    } catch (err) {
      console.warn('Environment map skipped:', err);
    }
    envScene.traverse(function (o) {
      if (o.isMesh) {
        o.geometry.dispose();
        o.material.dispose();
      }
    });
    pmrem.dispose();
    return texture;
  }

  function buildFloor() {
    floorGroup = new THREE.Group();
    const cx = 0;
    const cz = 0;
    const outerR = 8.8;
    const floorMat = new THREE.MeshStandardMaterial({
      color: srgb(0xdde5ef), metalness: 0.05, roughness: 0.92,
      transparent: true, opacity: 0.46, envMapIntensity: 0.36, depthWrite: false
    });
    const discGeo = new THREE.CircleGeometry(outerR, 96);
    discGeo.rotateX(-Math.PI / 2);
    const disc = new THREE.Mesh(discGeo, floorMat);
    disc.position.set(cx, 0, cz);
    disc.receiveShadow = true;
    floorgroup: {
      // Soft contact shadow base. The transparent, non writing disc lets the
      // CSS drafting grid and the model shadows show through sympathetically.
      floorGroup.add(disc);
    }

    const pts = [];
    function push(x, z) { pts.push(x, 0, z); }
    const radii = [2.05, 3.55, 5.1, 6.7, 8.3];
    radii.forEach(function (r) {
      const seg = 128;
      for (let i = 0; i < seg; i += 1) {
        const a0 = TAU * i / seg;
        const a1 = TAU * (i + 1) / seg;
        push(cx + Math.cos(a0) * r, cz + Math.sin(a0) * r);
        push(cx + Math.cos(a1) * r, cz + Math.sin(a1) * r);
      }
    });
    for (let i = 0; i < 72; i += 1) {
      const a = TAU * i / 72;
      const r0 = 8.3;
      const r1 = i % 6 === 0 ? 8.72 : (i % 3 === 0 ? 8.55 : 8.44);
      push(cx + Math.cos(a) * r0, cz + Math.sin(a) * r0);
      push(cx + Math.cos(a) * r1, cz + Math.sin(a) * r1);
    }
    for (let i = 0; i < 12; i += 1) {
      const a = TAU * i / 12;
      push(cx + Math.cos(a) * 2.05, cz + Math.sin(a) * 2.05);
      push(cx + Math.cos(a) * 8.3, cz + Math.sin(a) * 8.3);
    }
    const gridGeo = new THREE.BufferGeometry();
    gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const gridMat = new THREE.LineBasicMaterial({
      color: srgb(0x506279), transparent: true, opacity: 0.24, depthWrite: false
    });
    const grid = new THREE.LineSegments(gridGeo, gridMat);
    grid.position.y = 0.012;
    floorGroup.add(grid);

    const arcPts = [];
    const arcSeg = 64;
    for (let i = 0; i <= arcSeg; i += 1) {
      const a = THREE.MathUtils.degToRad(18 + (78 - 18) * i / arcSeg);
      arcPts.push(new V3(cx + Math.cos(a) * 8.3, 0.016, cz + Math.sin(a) * 8.3));
    }
    const arcGeo = new THREE.BufferGeometry().setFromPoints(arcPts);
    const arcMat = new THREE.LineBasicMaterial({
      color: srgb(0xd06a35), transparent: true, opacity: 0.74, depthWrite: false
    });
    floorGroup.add(new THREE.Line(arcGeo, arcMat));

    // A small registration crosshair at the centre of the turntable.
    const crossPts = [
      new V3(cx - 0.36, 0.018, cz), new V3(cx + 0.36, 0.018, cz),
      new V3(cx, 0.018, cz - 0.36), new V3(cx, 0.018, cz + 0.36)
    ];
    floorGroup.add(new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(crossPts),
      new THREE.LineBasicMaterial({ color: srgb(0xd06a35), transparent: true, opacity: 0.62, depthWrite: false })
    ));

    floorGroup.position.set(0, FLOOR_HOME_Y, 0);
    scene.add(floorGroup);
  }

  function buildLights() {
    const hemi = new THREE.HemisphereLight(0xf7fbff, 0x67758a, 0.92);
    scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff5e9, 2.15);
    key.position.set(7, 15, 10);
    key.target.position.set(0, 0.9, 0.7);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -13;
    key.shadow.camera.right = 13;
    key.shadow.camera.top = 13;
    key.shadow.camera.bottom = -13;
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 55;
    key.shadow.bias = -0.00035;
    key.shadow.normalBias = 0.025;
    scene.add(key);
    scene.add(key.target);

    const fill = new THREE.DirectionalLight(0xa6cdea, 0.55);
    fill.position.set(-11, 7, 5);
    scene.add(fill);

    const rim = new THREE.DirectionalLight(0xffc299, 0.62);
    rim.position.set(4, 7, -12);
    scene.add(rim);

    const warm = new THREE.PointLight(0xffb58c, 0.42, 28, 2);
    warm.position.set(-5, 2.8, 7);
    scene.add(warm);

    const cool = new THREE.PointLight(0x8fb9da, 0.36, 26, 2);
    cool.position.set(6, 4.5, -3);
    scene.add(cool);
  }

  /* ======================================================================
   *  Bounds + camera framing
   * ==================================================================== */

  function computeBounds() {
    scene.updateMatrixWorld(true);
    const assembled = new THREE.Box3();
    const exploded = new THREE.Box3();
    const assembledPoints = [];
    const explodedPoints = [];
    const original = new V3();
    const corner = new V3();
    state.parts.forEach(function (part) {
      original.copy(part.group.position);
      part.group.position.copy(part.home);
      part.group.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(part.group);
      assembled.union(box);
      exploded.union(box.clone().translate(part.offset));
      part.fitCorners = [];
      // Project the eight corners of every part's own box while framing. This
      // is far tighter than projecting the single box around the whole model
      // (whose empty corners otherwise make the exploded view look tiny).
      for (let i = 0; i < 8; i += 1) {
        corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
        assembledPoints.push(corner.clone());
        explodedPoints.push(corner.clone().add(part.offset));
        part.fitCorners.push(corner.clone());
      }
      part.group.position.copy(original);
      part.group.updateMatrixWorld(true);
    });
    state.fitPoints = { assembled: assembledPoints, exploded: explodedPoints };
    state.bounds = { assembled: assembled, exploded: exploded };
  }

  function directionFromAngles(theta, phi, out) {
    const sp = Math.sin(phi);
    out.set(sp * Math.sin(theta), Math.cos(phi), sp * Math.cos(theta));
    return out;
  }

  function fitForPoints(points, aspect, viewDir) {
    const dir = viewDir || state.homeDir;
    const r0 = 10;
    const center = new V3();
    points.forEach(function (point) { center.add(point); });
    center.divideScalar(points.length);
    const right = new V3().crossVectors(new V3(0, 1, 0), dir).normalize();
    const up = new V3().crossVectors(dir, right).normalize();
    const halfTan = Math.tan(THREE.MathUtils.degToRad(HOME_VIEW.fov * 0.5));
    const tempCam = new THREE.PerspectiveCamera(HOME_VIEW.fov, aspect, 0.1, 300);
    const p = new V3();
    let minX = 0;
    let maxX = 0;
    let minY = 0;
    let maxY = 0;
    const fillX = 0.84;
    const fillY = 0.68;
    let radius = r0;
    // Recenter and adjust the distance against the *actual* projected
    // silhouette at the current perspective. (A single linear estimate from
    // distance r0 overshoots badly on steep 3/4 views.)
    for (let pass = 0; pass < 8; pass += 1) {
      tempCam.position.copy(center).addScaledVector(dir, radius);
      tempCam.lookAt(center);
      tempCam.updateMatrixWorld(true);
      tempCam.updateProjectionMatrix();
      minX = Infinity;
      maxX = -Infinity;
      minY = Infinity;
      maxY = -Infinity;
      points.forEach(function (point) {
        p.copy(point).project(tempCam);
        minX = Math.min(minX, p.x);
        maxX = Math.max(maxX, p.x);
        minY = Math.min(minY, p.y);
        maxY = Math.max(maxY, p.y);
      });
      const halfHeight = radius * halfTan;
      const halfWidth = halfHeight * aspect;
      center.addScaledVector(right, (minX + maxX) * 0.5 * halfWidth);
      center.addScaledVector(up, (minY + maxY) * 0.5 * halfHeight);
      const factor = Math.max((maxX - minX) / (2 * fillX), (maxY - minY) / (2 * fillY));
      radius = THREE.MathUtils.clamp(radius * factor, 9, 160);
    }
    return { radius: radius, center: center };
  }

  // The staggered timeline means each part reaches the same master progress at
  // a different moment. Refit against the parts' *current* interpolated boxes
  // so a large half-shaft or housing lip never slips outside the stage while
  // the exploded view is still opening.
  function getFitPointsAt(p) {
    if (p <= 0.000001) return state.fitPoints.assembled;
    if (p >= 0.999999) return state.fitPoints.exploded;
    const points = [];
    state.parts.forEach(function (part) {
      const q = partExplodeProgress(part, p);
      part.fitCorners.forEach(function (corner) {
        points.push(corner.clone().addScaledVector(part.offset, q));
      });
    });
    return points;
  }

  function getCurrentFit() {
    const p = state.explosion;
    const aspect = dom.stage.clientWidth / Math.max(1, dom.stage.clientHeight);
    if (
      state.fitCurrent &&
      state.fitCurrentP === p &&
      state.fitCurrentAspect === aspect
    ) return state.fitCurrent;
    const fit = fitForPoints(getFitPointsAt(p), aspect, state.homeDir);
    state.fitCurrent = fit;
    state.fitCurrentP = p;
    state.fitCurrentAspect = aspect;
    return fit;
  }

  // Project the framing corners through the live camera. Used by the QA
  // harness to prove the model stays inside the canvas at every timeline step.
  function getViewportFit() {
    camera.updateMatrixWorld(true);
    const v = new V3();
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    getFitPointsAt(state.explosion).forEach(function (point) {
      v.copy(point).project(camera);
      minX = Math.min(minX, v.x);
      maxX = Math.max(maxX, v.x);
      minY = Math.min(minY, v.y);
      maxY = Math.max(maxY, v.y);
    });
    return { minX: minX, maxX: maxX, minY: minY, maxY: maxY };
  }

  function recomputeFits() {
    const w = dom.stage.clientWidth;
    const h = dom.stage.clientHeight;
    const aspect = w / Math.max(1, h);
    directionFromAngles(HOME_VIEW.theta, HOME_VIEW.phi, state.homeDir);
    state.fitAssembled = fitForPoints(state.fitPoints.assembled, aspect);
    state.fitExploded = fitForPoints(state.fitPoints.exploded, aspect);
    state.fitCurrent = null;
    state.fitCurrentP = -1;
    state.fitCurrentAspect = -1;
  }

  function applyAutoCamera() {
    if (!state.fitAssembled || !state.fitExploded) return;
    const fit = getCurrentFit();
    const target = fit.center.clone();
    const radius = fit.radius;
    const pos = target.clone().addScaledVector(state.homeDir, radius);
    state.programmaticCamera = true;
    try {
      camera.position.copy(pos);
      controls.target.copy(target);
      controls.update();
    } finally {
      state.programmaticCamera = false;
    }
  }

  function resize() {
    const w = dom.stage.clientWidth;
    const h = dom.stage.clientHeight;
    if (w < 2 || h < 2) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (state.bounds) recomputeFits();
    if (state.autoFit) applyAutoCamera();
  }

  /* ======================================================================
   *  Explosion state, animation and UI
   * ==================================================================== */

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function partExplodeProgress(part, p) {
    const local = THREE.MathUtils.clamp((p - part.meta.start) / part.meta.duration, 0, 1);
    return easeInOutCubic(local);
  }

  function cancelAnimation() {
    animation = null;
  }

  function animateTo(target) {
    const clamped = THREE.MathUtils.clamp(target, 0, 1);
    state.target = clamped;
    state.cinemaPlan = null;
    const from = state.explosion;
    if (Math.abs(clamped - from) < 0.0005) {
      animation = null;
      state.explosion = clamped;
      applyExplosion();
      updateUI(true);
      return;
    }
    const opening = clamped > from;
    animation = {
      from: from,
      to: clamped,
      start: performance.now(),
      duration: state.reducedMotion ? 1 : Math.max(620, (opening ? 2500 : 2050) * Math.abs(clamped - from))
    };
    updateUI(true);
  }

  function toggleExplosion() {
    const currentTarget = animation ? animation.to : state.target;
    animateTo(currentTarget > 0.5 ? 0 : 1);
    startCinema();
  }

  function setExplosion(value, animated) {
    const clamped = THREE.MathUtils.clamp(Number(value) || 0, 0, 1);
    if (animated) {
      animateTo(clamped);
      return;
    }
    cancelAnimation();
    state.cinemaPlan = null;
    state.explosion = clamped;
    state.target = clamped;
    applyExplosion();
    updateUI(true);
  }

  function applyExplosion() {
    const p = state.explosion;
    state.parts.forEach(function (part) {
      // Every part owns its slice of the master timeline. Staggered start and
      // duration values turn the slider into a mechanical assembly sequence:
      // the crown wheel lifts clear, the housing opens, then the internals and
      // small fasteners pull apart in a wave. Fractions run 0..1 per part.
      const q = partExplodeProgress(part, p);
      part.group.position.set(
        part.home.x + part.offset.x * q,
        part.home.y + part.offset.y * q,
        part.home.z + part.offset.z * q
      );
    });
    if (floorGroup) floorGroup.position.y = FLOOR_HOME_Y - FLOOR_DROP * easeInOutCubic(p);
    if (pointer) pointer.dirty = true;
  }

  function stepAnimation(now) {
    if (!animation) return false;
    const t = Math.min(1, (now - animation.start) / animation.duration);
    // The master clock stays linear: the staggered, individually eased part
    // progress values inside applyExplosion create the eased motion.
    state.explosion = animation.from + (animation.to - animation.from) * t;
    if (t >= 1) {
      state.explosion = animation.to;
      state.target = animation.to;
      animation = null;
    }
    return true;
  }

  function setModeChip(mode, text, statusText) {
    if (state.lastUiMode !== mode + '|' + text + '|' + statusText) {
      state.lastUiMode = mode + '|' + text + '|' + statusText;
      dom.modeChip.dataset.mode = mode;
      dom.modeChipText.textContent = text;
      dom.controlStatus.dataset.state = mode === 'moving' ? 'moving' : (mode === 'exploded' ? 'exploded' : 'assembled');
      dom.controlStatus.textContent = statusText;
    }
  }

  function updateUI(force) {
    const p = state.explosion;
    const pct = Math.round(p * 100);
    if (force || pct !== state.lastPercent) {
      state.lastPercent = pct;
      dom.progressValue.textContent = pad2(pct);
      dom.explodeRange.value = String(pct);
      dom.explodeRange.style.setProperty('--fill', pct + '%');
    }

    if (animation) {
      const opening = animation.to > animation.from;
      setModeChip('moving', 'MOVING', opening ? '正在展开' : '正在收回');
    } else if (pct <= 0) {
      setModeChip('assembled', 'ASSEMBLED', '已装配');
    } else if (pct >= 100) {
      setModeChip('exploded', 'EXPLODED', '已展开');
    } else {
      setModeChip('partial', 'PARTIAL', '部分拆解');
    }

    const targetForButton = animation ? animation.to : state.target;
    if (force || targetForButton !== state.lastButtonTarget) {
      state.lastButtonTarget = targetForButton;
      const out = targetForButton > 0.5;
      dom.toggleExplode.classList.toggle('is-exploded', out);
      dom.toggleExplode.setAttribute('aria-pressed', out ? 'true' : 'false');
      dom.toggleLabel.textContent = out ? '收回全部零件' : '展开全部零件';
      dom.toggleSub.textContent = out ? 'REASSEMBLE THE ASSEMBLY' : 'EXPLODE THE ASSEMBLY';
      dom.toggleExplode.querySelector('.button-arrow').textContent = out ? '←' : '→';
    }
  }

  function resetView() {
    // Flush any remaining OrbitControls damping inertia before snapping back,
    // otherwise the residual spin would keep nudging the fitted camera.
    state.cinemaPlan = null;
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = true;
    state.autoFit = true;
    controls.autoRotate = false;
    dom.toggleRotate.checked = false;
    applyAutoCamera();
  }

  /* ----------------------------------------------------------------------
   *  Presentation camera. When "演示运镜" is on, clicking the main button
   *  turns the assemble/disassemble move into a short choreographed orbit:
   *  the camera arcs 26 degrees, rises slightly and settles on a framing
   *  computed for the end pose. Any direct orbit, zoom, slider drag or
   *  toggle change hands control straight back to the viewer.
   * -------------------------------------------------------------------- */

  function stopCinema(restoreAutoFit) {
    if (!state.cinemaPlan) return;
    const wasAutoFit = state.cinemaPlan.wasAutoFit;
    state.cinemaPlan = null;
    if (restoreAutoFit && wasAutoFit) state.autoFit = true;
  }

  function startCinema() {
    state.cinemaPlan = null;
    if (state.reducedMotion || !dom.toggleCinema || !dom.toggleCinema.checked || dom.toggleRotate.checked) return;
    if (!animation || !state.fitPoints) return;
    const opening = animation.to > animation.from;
    const offset = camera.position.clone().sub(controls.target);
    const spherical = new THREE.Spherical().setFromVector3(offset);
    const endTheta = spherical.theta + (opening ? 0.46 : -0.46);
    const endPhi = THREE.MathUtils.clamp(
      spherical.phi + (opening ? -0.12 : 0.12), 0.34, Math.PI * 0.48
    );
    const wasAutoFit = state.autoFit;
    state.cinemaPlan = {
      startTime: animation.start,
      duration: animation.duration,
      startTarget: controls.target.clone(),
      startTheta: spherical.theta,
      startPhi: spherical.phi,
      startRadius: spherical.radius,
      endTheta: endTheta,
      endPhi: endPhi,
      opening: opening,
      wasAutoFit: wasAutoFit
    };
    state.autoFit = false;
  }

  function applyCinemaCamera(now) {
    const plan = state.cinemaPlan;
    if (!plan) {
      state.cinemaPlan = null;
      return false;
    }
    const raw = THREE.MathUtils.clamp((now - plan.startTime) / plan.duration, 0, 1);
    const t = easeInOutCubic(raw);
    const theta = THREE.MathUtils.lerp(plan.startTheta, plan.endTheta, t);
    const phi = THREE.MathUtils.lerp(plan.startPhi, plan.endPhi, t);
    const dir = directionFromAngles(theta, phi, new V3());
    const fitNow = fitForPoints(
      getFitPointsAt(state.explosion),
      dom.stage.clientWidth / Math.max(1, dom.stage.clientHeight),
      dir
    );
    // Follow the live fit for the current parts and orbit angle. A slow frame
    // can jump several percent of the master timeline at once; lagging the
    // target or radius behind that jump would let long shafts leave the canvas.
    // The orbit theta/phi above still eases smoothly, while framing is always
    // computed for the exact pose that is on screen this frame.
    const target = fitNow.center.clone();
    const radius = fitNow.radius * 1.012;
    camera.position.copy(target).addScaledVector(dir, radius);
    controls.target.copy(target);
    camera.lookAt(target);
    if (raw >= 1) {
      // Leave the camera where it settled; OrbitControls picks the pose up
      // seamlessly on the next frame, and "重置视角" brings back the home fit.
      state.cinemaPlan = null;
      state.autoFit = false;
    }
    return true;
  }

  /* ======================================================================
   *  Picking, selection, inspector, catalog and labels
   * ==================================================================== */

  function pickPartAt(clientX, clientY) {
    const rect = dom.canvas.getBoundingClientRect();
    if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return null;
    pointerNdc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    raycaster.setFromCamera(pointerNdc, camera);
    const hits = raycaster.intersectObjects(state.pickables, false);
    return hits.length ? (hits[0].object.userData.partId || null) : null;
  }

  // QA helper: find a genuine screen-space hit on one known part through the
  // same pickable meshes used by real pointer events. No synthetic state or
  // direct selection is used by the hover/click acceptance checks.
  function findPartPickPoint(id) {
    const part = state.partById[id];
    if (!part) return null;
    const rect = dom.canvas.getBoundingClientRect();
    camera.updateMatrixWorld(true);
    part.group.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(part.group);
    const corner = new V3();
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < 8; i += 1) {
      corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
      corner.project(camera);
      minX = Math.min(minX, corner.x);
      maxX = Math.max(maxX, corner.x);
      minY = Math.min(minY, corner.y);
      maxY = Math.max(maxY, corner.y);
    }
    for (let iy = 1; iy < 10; iy += 1) {
      for (let ix = 1; ix < 10; ix += 1) {
        const nx = THREE.MathUtils.lerp(minX, maxX, ix / 10);
        const ny = THREE.MathUtils.lerp(minY, maxY, iy / 10);
        pointerNdc.set(nx, ny);
        raycaster.setFromCamera(pointerNdc, camera);
        const hits = raycaster.intersectObjects(state.pickables, false);
        if (hits.length && hits[0].object.userData.partId === id) {
          return {
            x: rect.left + (nx * 0.5 + 0.5) * rect.width,
            y: rect.top + (-ny * 0.5 + 0.5) * rect.height
          };
        }
      }
    }
    return null;
  }

  function setHover(id) {
    if (state.hoverId === id) return;
    state.hoverId = id;
    if (id) {
      const part = state.partById[id];
      dom.hoverTipIndex.textContent = pad2(part.index);
      dom.hoverTipName.textContent = part.meta.name;
      dom.hoverTipEn.textContent = part.meta.en;
      dom.hoverTip.classList.add('is-visible');
      dom.hoverTip.setAttribute('aria-hidden', 'false');
    } else {
      dom.hoverTip.classList.remove('is-visible');
      dom.hoverTip.setAttribute('aria-hidden', 'true');
    }
    dom.canvas.classList.toggle('is-hovering', !!id && !(pointer && pointer.down));
  }

  function placeHoverTip(clientX, clientY) {
    const rect = dom.stage.getBoundingClientRect();
    const tw = dom.hoverTip.offsetWidth || 170;
    const th = dom.hoverTip.offsetHeight || 46;
    let x = clientX - rect.left + 16;
    let y = clientY - rect.top + 16;
    if (x + tw > rect.width - 8) x = clientX - rect.left - tw - 14;
    if (y + th > rect.height - 8) y = clientY - rect.top - th - 14;
    dom.hoverTip.style.left = Math.max(8, x) + 'px';
    dom.hoverTip.style.top = Math.max(8, y) + 'px';
  }

  function updateHoverFrame() {
    if (!pointer || !pointer.inside || pointer.down) return;
    if (!pointer.dirty) return;
    pointer.dirty = false;
    const id = pickPartAt(pointer.x, pointer.y);
    setHover(id);
    if (id) placeHoverTip(pointer.x, pointer.y);
  }

  function buildCatalog() {
    const groups = [];
    const byName = Object.create(null);
    state.parts.forEach(function (part) {
      const cat = part.meta.category;
      if (!byName[cat]) {
        byName[cat] = { name: cat, items: [] };
        groups.push(byName[cat]);
      }
      byName[cat].items.push(part);
    });
    dom.partCatalog.innerHTML = groups.map(function (g) {
      return '<div class="catalog-group">' + g.name + ' · ' + g.items.length + '</div>' +
        g.items.map(function (part) {
          return '<button class="catalog-item" type="button" data-part-id="' + part.id + '">' +
            '<span class="catalog-num">' + pad2(part.index) + '</span>' +
            '<span class="catalog-name">' + part.meta.name + '</span>' +
            '<span class="catalog-mark" aria-hidden="true">↗</span>' +
            '</button>';
        }).join('');
    }).join('');
  }

  function buildLabels() {
    state.parts.filter(function (p) { return p.meta.major; }).forEach(function (part) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'scene-label';
      btn.dataset.partId = part.id;
      btn.setAttribute('aria-label', '选择并高亮：' + part.meta.name);
      btn.innerHTML = '<span class="label-index">' + pad2(part.index) + '</span><span>' + part.meta.name + '</span>';
      btn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        selectPart(part.id);
      });
      dom.labelsLayer.appendChild(btn);
      state.labelEntries.push({
        part: part,
        el: btn,
        anchor: part.meta.anchor.clone()
      });
    });
  }

  function renderSelectedInspector(part) {
    if (!part) {
      dom.inspectorBody.innerHTML = dom.emptyInspectorMarkup;
      return;
    }
    const m = part.meta;
    dom.inspectorBody.innerHTML =
      '<div class="selected-card">' +
        '<div class="selected-top">' +
          '<span class="selected-no">NO. ' + pad2(part.index) + ' <i>/ ' + pad2(state.parts.length) + '</i></span>' +
          '<button type="button" class="icon-button" id="clearSelection" aria-label="取消选择零件" title="取消选择">×</button>' +
        '</div>' +
        '<div class="selected-category">' + m.category + ' · ' + m.en.split('·')[0].trim() + '</div>' +
        '<h2 class="selected-name">' + m.name + '</h2>' +
        '<p class="selected-en">' + m.en + '</p>' +
        '<p class="selected-desc">' + m.desc + '</p>' +
        '<dl class="spec-grid">' +
          '<div class="spec-row"><dt>材质</dt><dd>' + m.material + '</dd></div>' +
          '<div class="spec-row"><dt>拆解方向</dt><dd class="move">' + m.move + '</dd></div>' +
          '<div class="spec-row"><dt>零件序号</dt><dd>' + pad2(part.index) + ' / ' + pad2(state.parts.length) + ' · 独立 Group</dd></div>' +
        '</dl>' +
        '<div class="selected-foot">拖动左侧滑杆，可把拆解停在任意中间位置。</div>' +
      '</div>';
    const clearBtn = document.getElementById('clearSelection');
    if (clearBtn) clearBtn.addEventListener('click', function () { selectPart(null); });
  }

  function updateCatalogActive() {
    const buttons = dom.partCatalog.querySelectorAll('.catalog-item');
    buttons.forEach(function (btn) {
      const active = btn.dataset.partId === state.selectedId;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    state.labelEntries.forEach(function (entry) {
      entry.el.classList.toggle('is-active', entry.part.id === state.selectedId);
    });
  }

  function selectPart(id) {
    if (id && !state.partById[id]) id = null;
    if (state.selectedId === id) return;
    state.selectedId = id;
    renderSelectedInspector(id ? state.partById[id] : null);
    updateCatalogActive();
    if (id) {
      const btn = dom.partCatalog.querySelector('.catalog-item[data-part-id="' + id + '"]');
      if (btn && dom.inspector.scrollHeight > dom.inspector.clientHeight) {
        // Keep the newly selected row visible inside the catalog only.
        const list = dom.partCatalog;
        const top = btn.offsetTop - list.offsetTop;
        if (top < list.scrollTop || top + btn.offsetHeight > list.scrollTop + list.clientHeight) {
          list.scrollTop = Math.max(0, top - list.clientHeight / 2);
        }
      }
    }
  }

  function updateLabels() {
    const enabled = dom.toggleLabels.checked && state.explosion > 0.2;
    const w = dom.stage.clientWidth;
    const h = dom.stage.clientHeight;
    const fade = THREE.MathUtils.smoothstep(state.explosion, 0.2, 0.55);
    const placed = [];
    const rank = function (id) {
      if (id === 'housing-bottom') return 3;
      if (id === 'housing-top') return 2;
      if (id === 'ring-gear') return 1;
      return 0;
    };
    const ordered = state.labelEntries.slice().sort(function (a, b) {
      return rank(a.part.id) - rank(b.part.id);
    });
    ordered.forEach(function (entry) {
      if (!enabled || fade <= 0.01) {
        entry.el.classList.remove('is-visible');
        entry.el.style.opacity = '';
        entry.el.style.pointerEvents = 'none';
        return;
      }
      tmpVector.copy(entry.anchor).applyQuaternion(entry.part.group.quaternion).add(entry.part.group.position);
      tmpVector.project(camera);
      const sx = (tmpVector.x * 0.5 + 0.5) * w;
      const sy = (-tmpVector.y * 0.5 + 0.5) * h;
      const vis = tmpVector.z < 1 && sx > 44 && sx < w - 44 && sy > 86 && sy < h - 62;
      if (vis) {
        // Let the floating name tags avoid each other. In the default 3/4
        // view a lower-housing tag would otherwise sit under a shaft's
        // tag; the primary motion parts keep their anchors and the housing
        // tags step out of the way. The test uses real pixel dimensions, so
        // this also works after the user rotates, zooms or resizes.
        const bw = entry.el.offsetWidth || 65;
        const bh = entry.el.offsetHeight || 25;
        let ty = sy;
        let attempts = 0;
        const collides = function (yy) {
          return placed.some(function (r) {
            return Math.abs(sx - r.x) < (bw + r.w) * 0.5 + 7 && Math.abs(yy - r.y) < (bh + r.h) * 0.5 + 5;
          });
        };
        while (attempts < 16 && collides(ty) && ty + 7 < h - 62) { ty += 7; attempts += 1; }
        if (collides(ty)) {
          ty = sy;
          attempts = 0;
          while (attempts < 16 && collides(ty) && ty - 7 > 86) { ty -= 7; attempts += 1; }
        }
        placed.push({ x: sx, y: ty, w: bw, h: bh });
        entry.el.style.left = sx.toFixed(1) + 'px';
        entry.el.style.top = ty.toFixed(1) + 'px';
        entry.el.style.opacity = fade.toFixed(2);
        entry.el.style.pointerEvents = 'auto';
        entry.el.classList.add('is-visible');
      } else {
        entry.el.classList.remove('is-visible');
        entry.el.style.opacity = '';
        entry.el.style.pointerEvents = 'none';
      }
    });
  }

  function updateHighlights(dt) {
    const k = 1 - Math.exp(-dt * 16);
    state.parts.forEach(function (part) {
      let desired = 0;
      if (part.id === state.selectedId) desired = 1;
      else if (part.id === state.hoverId) desired = 0.55;
      part.materials.forEach(function (mat) {
        if (!mat.emissive) return;
        const baseEmissive = mat.userData.baseEmissive || null;
        const baseIntensity = mat.userData.baseEmissiveIntensity === undefined ? 1 : mat.userData.baseEmissiveIntensity;
        if (desired > 0) {
          mat.emissive.lerp(HIGHLIGHT_COLOR, k);
          tmpColor.setRGB(0, 0, 0);
          mat.emissiveIntensity += (baseIntensity + 0.86 * desired - mat.emissiveIntensity) * k;
        } else if (baseEmissive) {
          mat.emissive.lerp(baseEmissive, k);
          mat.emissiveIntensity += (baseIntensity - mat.emissiveIntensity) * k;
        }
      });
    });
  }

  /* ======================================================================
   *  Event wiring
   * ==================================================================== */

  function bindEvents() {
    dom.toggleExplode.addEventListener('click', toggleExplosion);
    dom.explodeRange.addEventListener('input', function () {
      cancelAnimation();
      stopCinema(true);
      const value = Number(dom.explodeRange.value) / 100;
      state.explosion = value;
      state.target = value;
      applyExplosion();
      updateUI(true);
    });
    dom.toggleLabels.addEventListener('change', function () {
      updateLabels();
    });
    dom.toggleRotate.addEventListener('change', function () {
      stopCinema(true);
      if (dom.toggleRotate.checked) {
        if (state.cinemaPlan) state.cinemaPlan = null;
        if (state.autoFit) applyAutoCamera();
        state.autoFit = false;
        controls.autoRotate = true;
        controls.autoRotateSpeed = 0.7;
      } else {
        controls.autoRotate = false;
      }
    });
    dom.toggleCinema.addEventListener('change', function () {
      if (dom.toggleCinema.checked) {
        if (animation) startCinema();
      } else {
        stopCinema(true);
      }
    });
    dom.resetView.addEventListener('click', resetView);
    dom.partCatalog.addEventListener('click', function (ev) {
      const btn = ev.target.closest('.catalog-item');
      if (btn) selectPart(btn.dataset.partId);
    });

    dom.canvas.addEventListener('pointerdown', function (ev) {
      pointer.down = { x: ev.clientX, y: ev.clientY, button: ev.button, id: ev.pointerId };
      pointer.moved = false;
    });
    dom.canvas.addEventListener('pointermove', function (ev) {
      pointer.inside = true;
      pointer.x = ev.clientX;
      pointer.y = ev.clientY;
      pointer.dirty = true;
      if (pointer.down) {
        if (Math.hypot(ev.clientX - pointer.down.x, ev.clientY - pointer.down.y) > 5) {
          pointer.moved = true;
          dom.canvas.classList.add('is-dragging');
          dom.canvas.classList.remove('is-hovering');
          setHover(null);
        }
      }
    });
    dom.canvas.addEventListener('pointerup', function (ev) {
      const d = pointer.down;
      pointer.down = null;
      dom.canvas.classList.remove('is-dragging');
      if (!d || d.button !== 0 || ev.button !== 0) return;
      if (!pointer.moved) {
        const id = pickPartAt(ev.clientX, ev.clientY);
        selectPart(id);
      }
      pointer.dirty = true;
      pointer.inside = true;
      pointer.x = ev.clientX;
      pointer.y = ev.clientY;
    });
    dom.canvas.addEventListener('pointercancel', function () {
      pointer.down = null;
      pointer.moved = false;
      dom.canvas.classList.remove('is-dragging');
    });
    dom.canvas.addEventListener('pointerleave', function () {
      if (!pointer.down) {
        pointer.inside = false;
        setHover(null);
      }
    });
    dom.canvas.addEventListener('contextmenu', function (ev) { ev.preventDefault(); });

    controls.addEventListener('change', function () {
      if (!state.programmaticCamera) state.autoFit = false;
    });
    controls.addEventListener('start', function () {
      if (state.cinemaPlan) {
        stopCinema(false);
        state.autoFit = false;
      }
      if (pointer && pointer.down) pointer.moved = pointer.moved || false;
    });

    window.addEventListener('keydown', function (ev) {
      const tag = (ev.target && ev.target.tagName ? ev.target.tagName : '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      if (ev.code === 'Space') {
        if (tag === 'button' || tag === 'a') return;
        ev.preventDefault();
        toggleExplosion();
      } else if (ev.key === 'r' || ev.key === 'R') {
        resetView();
      } else if (ev.key === 'Escape') {
        selectPart(null);
      }
    });

    window.addEventListener('resize', resize);
    if ('ResizeObserver' in window) {
      const ro = new ResizeObserver(function () { resize(); });
      ro.observe(dom.stage);
    }

    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) lastFrameTime = performance.now();
    });
  }

  /* ======================================================================
   *  Main loop + init
   * ==================================================================== */

  function renderLoop(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) / 1000));
    lastFrameTime = now;
    clock.now = now;

    const animating = stepAnimation(now);
    if (animating) applyExplosion();
    if (animating && state.cinemaPlan) applyCinemaCamera(now);
    else if (state.autoFit) applyAutoCamera();
    else controls.update();

    camera.updateMatrixWorld(true);
    updateLabels();
    updateHoverFrame();
    updateHighlights(dt);
    updateUI(false);
    renderer.render(scene, camera);
    requestAnimationFrame(renderLoop);
  }

  function showFatalError(message) {
    if (dom.loading) dom.loading.classList.add('is-hidden');
    if (dom.webglError) {
      dom.webglError.hidden = false;
      if (message && dom.webglErrorText) dom.webglErrorText.textContent = message;
    }
  }

  function cacheDom() {
    dom.canvas = document.getElementById('scene');
    dom.stage = document.getElementById('stage');
    dom.loading = document.getElementById('loading');
    dom.webglError = document.getElementById('webglError');
    dom.webglErrorText = document.getElementById('webglErrorText');
    dom.progressValue = document.getElementById('progressValue');
    dom.explodeRange = document.getElementById('explodeRange');
    dom.toggleExplode = document.getElementById('toggleExplode');
    dom.toggleLabel = document.getElementById('toggleLabel');
    dom.toggleSub = document.getElementById('toggleSub');
    dom.controlStatus = document.getElementById('controlStatus');
    dom.modeChip = document.getElementById('modeChip');
    dom.modeChipText = document.getElementById('modeChipText');
    dom.toggleLabels = document.getElementById('toggleLabels');
    dom.toggleRotate = document.getElementById('toggleRotate');
    dom.toggleCinema = document.getElementById('toggleCinema');
    dom.labelHint = document.getElementById('labelHint');
    dom.resetView = document.getElementById('resetView');
    dom.hoverTip = document.getElementById('hoverTip');
    dom.hoverTipIndex = document.getElementById('hoverTipIndex');
    dom.hoverTipName = document.getElementById('hoverTipName');
    dom.hoverTipEn = document.getElementById('hoverTipEn');
    dom.labelsLayer = document.getElementById('labelsLayer');
    dom.inspector = document.getElementById('inspector');
    dom.inspectorBody = document.getElementById('inspectorBody');
    dom.partCatalog = document.getElementById('partCatalog');
  }

  function init() {
    cacheDom();
    pointer = { inside: false, x: 0, y: 0, dirty: false, down: null, moved: false };
    state.reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    state.homeDir = directionFromAngles(HOME_VIEW.theta, HOME_VIEW.phi, new V3());

    if (!window.THREE || !THREE.OrbitControls) {
      showFatalError('Three.js 本地依赖没有成功加载。请确认 vendor 文件夹和 index.html 位于同一目录。');
      return;
    }

    try {
      renderer = new THREE.WebGLRenderer({
        canvas: dom.canvas,
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance'
      });
    } catch (err) {
      showFatalError('当前浏览器无法创建 WebGL 环境。请更新 Chrome / Edge / Firefox，或在浏览器设置中开启硬件加速后重试。');
      return;
    }
    if (!renderer.getContext()) {
      showFatalError('当前浏览器无法创建 WebGL 环境。请更新浏览器或开启硬件加速后重试。');
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(HOME_VIEW.fov, 1, 0.1, 160);
    scene.environment = makeEnvironmentMap();

    controls = new THREE.OrbitControls(camera, dom.canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.075;
    controls.rotateSpeed = 0.62;
    controls.zoomSpeed = 0.86;
    controls.panSpeed = 0.72;
    controls.screenSpacePanning = true;
    controls.minDistance = 7.5;
    controls.maxDistance = 62;
    controls.minPolarAngle = 0.2;
    controls.maxPolarAngle = Math.PI * 0.495;
    controls.autoRotate = false;
    controls.autoRotateSpeed = 0.7;
    controls.target.set(0, 0.8, 0.4);

    buildLights();
    buildFloor();
    buildAssembly();
    computeBounds();
    recomputeFits();

    dom.emptyInspectorMarkup = dom.inspectorBody.innerHTML;
    buildCatalog();
    buildLabels();
    const majorCount = state.parts.filter(function (p) { return p.meta.major; }).length;
    if (dom.labelHint) dom.labelHint.textContent = '标识 ' + majorCount + ' 个主要部件';
    bindEvents();

    // Start assembled, framed tightly; the camera eases out as the assembly opens.
    state.explosion = 0;
    state.target = 0;
    state.autoFit = true;
    applyExplosion();
    resize();
    applyAutoCamera();
    updateUI(true);
    updateCatalogActive();
    updateLabels();
    camera.updateMatrixWorld(true);
    renderer.render(scene, camera);
    dom.stage.classList.add('is-ready');
    requestAnimationFrame(function () {
      dom.loading.classList.add('is-hidden');
    });
    lastFrameTime = performance.now();
    requestAnimationFrame(renderLoop);

    // Small public debug handle (also used by the automated acceptance check).
    window.__DIFFERENTIAL__ = window.__REDUCER__ = {
      version: '2.0.0',
      parts: state.parts.map(function (p) {
        return { index: p.index, id: p.id, name: p.meta.name, category: p.meta.category, major: !!p.meta.major };
      }),
      get explosion() { return state.explosion; },
      get target() { return state.target; },
      get selectedId() { return state.selectedId; },
      get hoverId() { return state.hoverId; },
      get animating() { return !!animation; },
      get autoFit() { return state.autoFit; },
      get cinemaActive() { return !!state.cinemaPlan; },
      get cinemaEnabled() { return !!(dom.toggleCinema && dom.toggleCinema.checked); },
      toggle: toggleExplosion,
      setExplosion: setExplosion,
      select: selectPart,
      resetView: resetView,
      getState: function () {
        return {
          explosion: state.explosion,
          target: state.target,
          selectedId: state.selectedId,
          hoverId: state.hoverId,
          animating: !!animation,
          autoFit: state.autoFit,
          cinemaActive: !!state.cinemaPlan,
          cinemaEnabled: !!(dom.toggleCinema && dom.toggleCinema.checked),
          camera: camera.position.toArray(),
          targetPoint: controls.target.toArray()
        };
      },
      getPartPosition: function (id) {
        const p = state.partById[id];
        return p ? p.group.position.toArray() : null;
      },
      getPartOffset: function (id) {
        const p = state.partById[id];
        return p ? p.offset.toArray() : null;
      },
      getPartHome: function (id) {
        const p = state.partById[id];
        return p ? p.home.toArray() : null;
      },
      getGroupInfo: function (id) {
        const p = state.partById[id];
        if (!p) return null;
        let meshes = 0;
        p.group.traverse(function (o) { if (o.isMesh) meshes += 1; });
        return { isGroup: p.group.isGroup, meshes: meshes, children: p.group.children.length };
      },
      getPartProgress: function (id) {
        const p = state.partById[id];
        if (!p) return null;
        return partExplodeProgress(p, state.explosion);
      },
      getTimeline: function () {
        return state.parts.map(function (p) {
          return { id: p.id, start: p.meta.start, duration: p.meta.duration };
        });
      },
      getPartBounds: function (id) {
        const p = state.partById[id];
        if (!p) return null;
        p.group.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(p.group);
        return { min: box.min.toArray(), max: box.max.toArray() };
      },
      getFits: function () {
        return { assembled: state.fitAssembled, exploded: state.fitExploded };
      },
      getCurrentFit: function () {
        const fit = getCurrentFit();
        return { radius: fit.radius, center: fit.center.toArray() };
      },
      getViewportFit: function () {
        return getViewportFit();
      },
      getPickPoint: function (id) {
        return findPartPickPoint(id);
      }
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
