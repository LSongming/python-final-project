/**
 * High-detail Genshin Impact-style sculpted anime elemental monsters ("imp", "wraith", "boss").
 * Uses curved spline horns & celestial ribbons, LatheGeometry draped cloaks/armor,
 * beveled ExtrudeGeometry feathered/butterfly wings & crowns, and procedural hand-painted textures.
 *
 * Conventions (strictly preserved):
 * - Faces +Z (toward camera), +Y is up, chest center is at origin (0, 0, 0).
 * - Canonical bounding size is ~2.0 units tall (including horns/crown) and ~2.0 units wide.
 * - All geometries, materials, and textures are cached per-THREE instance via WeakMap.
 */

import {
  addOutline,
  createGenshinMaterial,
  createGenshinTextures,
  createOutlineMaterial,
} from "./toon.js";

import {createSovereign} from './sovereign.js';

const assetCache = new WeakMap();

/**
 * Builds a smooth tapered 3D horn or claw along a CatmullRomCurve3 spline.
 * Gracefully falls back to ConeGeometry in minimal non-WebGL unit-test mocks.
 */
function makeTaperedCurveGeo(THREE, pts, rStart, rEnd, tubularSegs = 22, radialSegs = 10) {
  if (
    typeof THREE.TubeGeometry === "function" &&
    typeof THREE.CatmullRomCurve3 === "function" &&
    typeof THREE.Vector3 === "function"
  ) {
    const curve = new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
    const geo = new THREE.TubeGeometry(curve, tubularSegs, 1.0, radialSegs, false);
    const pos = geo.attributes && geo.attributes.position;
    if (pos && typeof pos.getX === "function") {
      const frames = curve.computeFrenetFrames(tubularSegs, false);
      const center = new THREE.Vector3();
      const v = new THREE.Vector3();
      const ringSize = radialSegs + 1;
      for (let i = 0; i <= tubularSegs; i++) {
        const u = i / tubularSegs;
        curve.getPointAt(u, center);
        // Smooth organic taper from thick base to sharp tip
        const rad = rStart * Math.pow(1 - u, 0.85) + rEnd * u;
        for (let j = 0; j < ringSize; j++) {
          const idx = i * ringSize + j;
          v.set(pos.getX(idx), pos.getY(idx), pos.getZ(idx)).sub(center).multiplyScalar(rad).add(center);
          pos.setXYZ(idx, v.x, v.y, v.z);
        }
      }
      pos.needsUpdate = true;
      if (typeof geo.computeVertexNormals === "function") geo.computeVertexNormals();
    }
    return geo;
  }
  return new THREE.ConeGeometry(rStart, 0.5, 8);
}

function makeLathe(THREE, pts, segs = 28) {
  if (typeof THREE.LatheGeometry === "function" && typeof THREE.Vector2 === "function") {
    return new THREE.LatheGeometry(
      pts.map(([r, y]) => new THREE.Vector2(Math.max(0.002, r), y)),
      segs
    );
  }
  return new THREE.CylinderGeometry(0.25, 0.35, 0.8, 12);
}

function makeExtrudedBlade(THREE, drawShapeFn, depth = 0.032, bevel = 0.012) {
  if (typeof THREE.ExtrudeGeometry === "function" && typeof THREE.Shape === "function") {
    const s = new THREE.Shape();
    drawShapeFn(s);
    const geo = new THREE.ExtrudeGeometry(s, {
      depth,
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 2,
      curveSegments: 14,
    });
    // Normalize UV to [0, 1] so painted wing/armor textures map cleanly across the blade
    if (typeof geo.computeBoundingBox === "function" && geo.attributes && geo.attributes.uv) {
      geo.computeBoundingBox();
      const bb = geo.boundingBox;
      const dx = Math.max(1e-4, bb.max.x - bb.min.x);
      const dy = Math.max(1e-4, bb.max.y - bb.min.y);
      const pos = geo.attributes.position;
      const uv = geo.attributes.uv;
      for (let i = 0; i < pos.count; i++) {
        uv.setXY(i, (pos.getX(i) - bb.min.x) / dx, (pos.getY(i) - bb.min.y) / dy);
      }
      uv.needsUpdate = true;
    }
    return geo;
  }
  return new THREE.OctahedronGeometry(0.35, 1);
}

function getSharedAssets(THREE) {
  let cache = assetCache.get(THREE);
  if (cache) return cache;

  const tex = createGenshinTextures(THREE);
  const toon = (params) => createGenshinMaterial(THREE, params);
  const basic = (params) => new THREE.MeshBasicMaterial(params);

  const mats = {
    outlineDark: createOutlineMaterial(THREE, 0x261830, 0.016),
    outlineGold: createOutlineMaterial(THREE, 0x452617, 0.012),

    // "imp" — High-detail Pyro Abyss Mage / Blazing Spirit
    impCloak: toon({
      color: 0xffffff,
      shadowColor: 0x99354a,
      rimColor: 0xffd58f,
      rimStrength: 0.56,
      specStrength: 0.22,
      map: tex.pyroCloakTex,
    }),
    impDark: toon({
      color: 0x2c2042,
      shadowColor: 0x171029,
      rimColor: 0xff987d,
      rimStrength: 0.48,
      specStrength: 0.24,
    }),
    impMask: toon({
      color: 0xffffff,
      shadowColor: 0xd9c2ad,
      rimColor: 0xffffff,
      rimStrength: 0.45,
      specStrength: 0.36,
      map: tex.maskTex,
    }),
    impGold: toon({
      color: 0xffce59,
      shadowColor: 0xc27721,
      rimColor: 0xfffce3,
      rimStrength: 0.65,
      specStrength: 0.88,
      specPower: 38,
      emissive: 0x633605,
      emissiveIntensity: 0.22,
    }),
    impFlameFeather: toon({
      color: 0xff6e2e,
      shadowColor: 0xb81f38,
      rimColor: 0xffee99,
      rimStrength: 0.7,
      specStrength: 0.35,
      side: THREE.DoubleSide,
    }),
    impEye: basic({ color: 0xffe84d }),
    whiteDot: basic({ color: 0xffffff }),

    // "wraith" — High-detail Electro Cicin / Seraph Specter
    wraithBody: toon({
      color: 0x8e48ff,
      shadowColor: 0x451d99,
      rimColor: 0xdecbff,
      rimStrength: 0.68,
      specStrength: 0.42,
      emissive: 0x3b1280,
      emissiveIntensity: 0.24,
    }),
    wraithCore: toon({
      color: 0x251a4f,
      shadowColor: 0x140d30,
      rimColor: 0x99deff,
      rimStrength: 0.55,
      specStrength: 0.32,
    }),
    wraithLilac: toon({
      color: 0xe3c9ff,
      shadowColor: 0x906bdb,
      rimColor: 0xffffff,
      rimStrength: 0.62,
      specStrength: 0.48,
    }),
    wraithWing: toon({
      color: 0xffffff,
      shadowColor: 0x7650c7,
      rimColor: 0x96fff7,
      rimStrength: 0.78,
      specStrength: 0.45,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      map: tex.electroWingTex,
    }),
    wraithRibbon: toon({
      color: 0xc98aff,
      shadowColor: 0x5c27b8,
      rimColor: 0x8cfff5,
      rimStrength: 0.72,
      specStrength: 0.4,
      emissive: 0x451299,
      emissiveIntensity: 0.35,
    }),
    wraithEye: basic({ color: 0x4cfff2 }),
    wraithRing: basic({ color: 0xffe280 }),

  };

  // Sculpted reusable geometries (all shared in WeakMap -> zero per-spawn GPU allocation!)
  const geos = {
    oct: new THREE.OctahedronGeometry(1, 0),
    gem: new THREE.OctahedronGeometry(1, 2),
    sphere: new THREE.SphereGeometry(1, 22, 18),
    box: new THREE.BoxGeometry(1, 1, 1),
    cone: new THREE.ConeGeometry(1, 1, 10),
    torus: new THREE.TorusGeometry(1, 0.085, 12, 32),
    thinTorus: new THREE.TorusGeometry(1, 0.042, 12, 40),

    // Sculpted flowing robes & armored torso via LatheGeometry
    impRobe: makeLathe(
      THREE,
      [
        [0.01, -0.84],
        [0.2, -0.62],
        [0.36, -0.34],
        [0.31, -0.05],
        [0.27, 0.2],
        [0.34, 0.28],
        [0.22, 0.34],
      ],
      28
    ),
    wraithDress: makeLathe(
      THREE,
      [
        [0.01, -0.92],
        [0.14, -0.68],
        [0.28, -0.38],
        [0.19, -0.14],
        [0.27, 0.14],
        [0.22, 0.3],
      ],
      28
    ),
    // Curved S-shaped horns (Right side; Left mirrors via scale.x = -1)
    impHorn: makeTaperedCurveGeo(
      THREE,
      [
        [0.13, 0.14, 0.0],
        [0.26, 0.28, -0.04],
        [0.32, 0.44, -0.02],
        [0.22, 0.56, 0.04],
      ],
      0.072,
      0.008,
      20,
      10
    ),
    wraithHorn: makeTaperedCurveGeo(
      THREE,
      [
        [0.12, 0.16, -0.02],
        [0.26, 0.3, -0.08],
        [0.34, 0.48, -0.06],
        [0.21, 0.58, 0.03],
      ],
      0.056,
      0.006,
      20,
      10
    ),
    // Graceful floating celestial silk ribbon scarf (羽衣飘带) curving behind shoulders
    celestialRibbon: makeTaperedCurveGeo(
      THREE,
      [
        [-0.78, -0.35, -0.14],
        [-0.58, 0.36, -0.24],
        [0.0, 0.66, -0.32],
        [0.58, 0.36, -0.24],
        [0.78, -0.35, -0.14],
      ],
      0.045,
      0.045,
      36,
      8
    ),

    // Beveled sculpted wing feather blade (for Imp flame wings & Boss battle wings)
    featherBlade: makeExtrudedBlade(
      THREE,
      (s) => {
        s.moveTo(0, 0);
        s.quadraticCurveTo(0.28, 0.18, 0.68, 0.24);
        s.quadraticCurveTo(0.46, 0.02, 0.56, -0.08);
        s.quadraticCurveTo(0.24, -0.14, 0, -0.06);
        s.closePath();
      },
      0.026,
      0.01
    ),

    // Scalloped curved butterfly/seraph upper wing (for Electro Wraith)
    butterflyUpper: makeExtrudedBlade(
      THREE,
      (s) => {
        s.moveTo(0, 0);
        s.bezierCurveTo(0.22, 0.34, 0.66, 0.46, 0.82, 0.28);
        s.bezierCurveTo(0.86, 0.12, 0.66, -0.02, 0.5, -0.08);
        s.quadraticCurveTo(0.24, -0.12, 0, -0.04);
        s.closePath();
      },
      0.018,
      0.008
    ),
    butterflyLower: makeExtrudedBlade(
      THREE,
      (s) => {
        s.moveTo(0, 0);
        s.quadraticCurveTo(0.32, -0.02, 0.54, -0.22);
        s.quadraticCurveTo(0.5, -0.44, 0.26, -0.42);
        s.quadraticCurveTo(0.08, -0.24, 0, -0.06);
        s.closePath();
      },
      0.016,
      0.007
    ),

    // Sculpted Boss lotus-shield breastplate
    bossBreastplate: makeExtrudedBlade(
      THREE,
      (s) => {
        s.moveTo(0, 0.26);
        s.quadraticCurveTo(0.26, 0.24, 0.3, 0.06);
        s.quadraticCurveTo(0.24, -0.18, 0, -0.3);
        s.quadraticCurveTo(-0.24, -0.18, -0.3, 0.06);
        s.quadraticCurveTo(-0.26, 0.24, 0, 0.26);
      },
      0.08,
      0.02
    ),

    // Sculpted Boss 5-spire imperial crown diadem
    bossCrownDiadem: makeExtrudedBlade(
      THREE,
      (s) => {
        s.moveTo(-0.26, 0);
        s.lineTo(-0.24, 0.2);
        s.lineTo(-0.15, 0.09);
        s.lineTo(-0.11, 0.28);
        s.lineTo(-0.04, 0.12);
        s.lineTo(0, 0.38);
        s.lineTo(0.04, 0.12);
        s.lineTo(0.11, 0.28);
        s.lineTo(0.15, 0.09);
        s.lineTo(0.24, 0.2);
        s.lineTo(0.26, 0);
        s.closePath();
      },
      0.036,
      0.01
    ),
  };

  cache = { mats, geos };
  assetCache.set(THREE, cache);
  return cache;
}

function addPart(parent, THREE, geo, mat, pos, scale, rot, outlineMat = null) {
  const mesh = new THREE.Mesh(geo, mat);
  if (pos) mesh.position.set(pos[0], pos[1], pos[2]);
  if (scale) mesh.scale.set(scale[0], scale[1], scale[2]);
  if (rot) mesh.rotation.set(rot[0], rot[1], rot[2]);
  if (outlineMat) addOutline(THREE, mesh, outlineMat);
  parent.add(mesh);
  return mesh;
}

function buildAnimeEyes(THREE, parent, geos, eyeMat, whiteMat, y, z, sep, sx, sy) {
  const eyes = [];
  for (const s of [-1, 1]) {
    const eye = addPart(parent, THREE, geos.sphere, eyeMat, [s * sep, y, z], [sx, sy, 0.04], [0, 0, -s * 0.2]);
    // Crisp anime catchlight sparkle inside each eye
    addPart(parent, THREE, geos.sphere, whiteMat, [s * sep + 0.022, y + 0.015, z + 0.032], [sx * 0.32, sy * 0.36, 0.02]);
    eyes.push(eye);
  }
  return eyes;
}

function buildImp(THREE, { mats, geos }) {
  const rig = new THREE.Group();

  // Flowing sculpted Abyss-Mage crimson brocade robe centered at (0, 0, 0)
  addPart(rig, THREE, geos.impRobe, mats.impCloak, [0, 0.0, 0], [1, 1, 0.9], null, mats.outlineDark);
  // Layered golden shoulder mantle & jewel brooch (+Z)
  addPart(rig, THREE, geos.torus, mats.impGold, [0, 0.26, 0.02], [0.28, 0.28, 0.28], [Math.PI * 0.48, 0, 0], mats.outlineGold);
  addPart(rig, THREE, geos.bossBreastplate, mats.impMask, [0, 0.06, 0.22], [0.58, 0.58, 0.55], null, mats.outlineGold);
  const core = addPart(rig, THREE, geos.gem, mats.impEye, [0, 0.06, 0.3], [0.095, 0.135, 0.05]);
  addPart(rig, THREE, geos.torus, mats.impGold, [0, 0.06, 0.28], [0.13, 0.13, 0.13]);

  // Animated lower flame skirt accents
  const tail = new THREE.Group();
  tail.position.set(0, -0.58, 0);
  rig.add(tail);
  for (const s of [-1, 1]) {
    addPart(tail, THREE, geos.featherBlade, mats.impFlameFeather, [s * 0.12, -0.02, 0.04], [s * 0.45, 0.45, 0.6], [0, 0, -s * 1.15]);
  }

  // Sculpted dark hood + painted ivory tribal mask (+Z) + sweeping curved S-horns (peak y ≈ +1.01)
  const head = new THREE.Group();
  head.position.set(0, 0.45, 0.04);
  rig.add(head);
  addPart(head, THREE, geos.sphere, mats.impDark, [0, 0, -0.02], [0.27, 0.25, 0.25], null, mats.outlineDark);
  // Sculpted painted anime mask curving cleanly over the front face
  addPart(head, THREE, geos.sphere, mats.impMask, [0, 0.0, 0.12], [0.24, 0.23, 0.16], null, mats.outlineGold);
  // Golden forehead crest + expressive glowing eyes with white catchlights
  addPart(head, THREE, geos.bossCrownDiadem, mats.impGold, [0, 0.15, 0.22], [0.56, 0.46, 0.55], [-0.15, 0, 0], mats.outlineGold);
  const eyes = buildAnimeEyes(THREE, head, geos, mats.impEye, mats.whiteDot, 0.01, 0.26, 0.092, 0.082, 0.052);

  // Sweeping S-curved sculpted horns (smooth spline tubes!)
  for (const s of [-1, 1]) {
    addPart(head, THREE, geos.impHorn, mats.impGold, [0, 0, 0], [s, 1, 1], null, mats.outlineGold);
    // Decorative gold ring cuff around horn base
    addPart(head, THREE, geos.torus, mats.impCloak, [s * 0.19, 0.21, -0.02], [0.068, 0.068, 0.068], [0.4, 0, -s * 0.65]);
  }

  // Layered 3-feather sculpted curved flame wings (-Z, width ≈ 2.0)
  const wings = [];
  for (const s of [-1, 1]) {
    const wing = new THREE.Group();
    wing.position.set(s * 0.2, 0.16, -0.15);
    rig.add(wing);
    addPart(wing, THREE, geos.featherBlade, mats.impFlameFeather, [0, 0.12, 0], [s * 1.15, 1.05, 1.0], [0, 0, s * 0.24], mats.outlineDark);
    addPart(wing, THREE, geos.featherBlade, mats.impCloak, [s * 0.06, -0.02, -0.03], [s * 0.96, 0.9, 1.0], [0, 0, -s * 0.08], mats.outlineDark);
    addPart(wing, THREE, geos.featherBlade, mats.impGold, [s * 0.02, -0.15, -0.05], [s * 0.72, 0.72, 1.0], [0, 0, -s * 0.42], mats.outlineGold);
    wings.push({ node: wing, side: s });
  }

  // Floating sculpted Pyro gauntlet claws (+Z)
  const claws = [];
  for (const s of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(s * 0.38, 0.06, 0.12);
    rig.add(arm);
    addPart(arm, THREE, geos.sphere, mats.impDark, [s * 0.08, -0.08, 0.16], [0.1, 0.1, 0.12], null, mats.outlineDark);
    addPart(arm, THREE, geos.torus, mats.impGold, [s * 0.08, -0.08, 0.16], [0.115, 0.115, 0.115], [0.6, s * 0.4, 0]);
    for (let c = -1; c <= 1; c++) {
      addPart(arm, THREE, geos.cone, mats.impGold, [s * 0.08 + c * 0.048, -0.12, 0.32], [0.026, 0.2, 0.026], [Math.PI * 0.54, 0, c * 0.18]);
    }
    claws.push({ node: arm, side: s });
  }

  return { rig, head, tail, core, eyes, wings, claws };
}

function buildWraith(THREE, { mats, geos }) {
  const rig = new THREE.Group();

  // Sculpted hourglass silk spirit dress centered at (0, 0, 0)
  addPart(rig, THREE, geos.wraithDress, mats.wraithBody, [0, 0.0, 0], [1, 1, 0.88], null, mats.outlineDark);
  addPart(rig, THREE, geos.bossBreastplate, mats.wraithLilac, [0, 0.08, 0.18], [0.54, 0.58, 0.48], null, mats.outlineDark);
  const core = addPart(rig, THREE, geos.gem, mats.wraithEye, [0, 0.08, 0.26], [0.085, 0.14, 0.048]);
  // Flowing 3D celestial silk scarf arching over shoulders (-Z)
  addPart(rig, THREE, geos.celestialRibbon, mats.wraithRibbon, [0, 0.08, -0.06], [0.95, 0.88, 0.9], null, mats.outlineDark);

  // Rotating golden Electro Mitsudomoe halo behind back (-Z)
  const halo = new THREE.Group();
  halo.position.set(0, 0.14, -0.24);
  rig.add(halo);
  addPart(halo, THREE, geos.thinTorus, mats.wraithRing, [0, 0, 0], [0.46, 0.46, 0.46]);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    addPart(halo, THREE, geos.gem, mats.wraithEye, [Math.cos(a) * 0.46, Math.sin(a) * 0.46, 0], [0.065, 0.065, 0.04]);
  }

  const tail = new THREE.Group();
  tail.position.set(0, -0.45, 0);
  rig.add(tail);
  for (const s of [-1, 1]) {
    addPart(tail, THREE, geos.featherBlade, mats.wraithRibbon, [s * 0.1, 0, -0.02], [s * 0.48, 0.44, 0.6], [0, 0, -s * 1.25]);
  }

  // Sculpted anime spirit head + lilac veil crown + curved crescent crystal horns (peak y ≈ +1.03)
  const head = new THREE.Group();
  head.position.set(0, 0.46, 0.05);
  rig.add(head);
  addPart(head, THREE, geos.sphere, mats.wraithCore, [0, 0.02, 0], [0.24, 0.24, 0.24], null, mats.outlineDark);
  addPart(head, THREE, geos.sphere, mats.wraithLilac, [0, 0.07, 0.06], [0.23, 0.19, 0.2], null, mats.outlineDark);
  addPart(head, THREE, geos.bossCrownDiadem, mats.wraithRing, [0, 0.18, 0.18], [0.55, 0.44, 0.55], [-0.15, 0, 0]);
  const eyes = buildAnimeEyes(THREE, head, geos, mats.wraithEye, mats.whiteDot, 0.0, 0.245, 0.084, 0.084, 0.048);

  for (const s of [-1, 1]) {
    addPart(head, THREE, geos.wraithHorn, mats.wraithLilac, [0, 0, 0], [s, 1, 1], null, mats.outlineDark);
  }

  // Delicate scalloped stained-glass Genshin Electro butterfly wings (width ≈ 2.04)
  const wings = [];
  for (const s of [-1, 1]) {
    const wing = new THREE.Group();
    wing.position.set(s * 0.16, 0.16, -0.14);
    rig.add(wing);
    addPart(wing, THREE, geos.butterflyUpper, mats.wraithWing, [0, 0.04, 0], [s * 1.05, 1.05, 1.0], null, mats.outlineDark);
    addPart(wing, THREE, geos.butterflyLower, mats.wraithWing, [0, -0.02, -0.02], [s * 0.98, 0.98, 1.0], null, mats.outlineDark);
    wings.push({ node: wing, side: s });
  }

  // Floating glowing Electro crystal blades (+Z)
  const claws = [];
  for (const s of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(s * 0.34, 0.04, 0.08);
    rig.add(arm);
    addPart(arm, THREE, geos.featherBlade, mats.wraithLilac, [s * 0.04, -0.06, 0.18], [s * 0.52, 0.45, 0.7], [0.15, -s * 1.15, 0], mats.outlineDark);
    addPart(arm, THREE, geos.gem, mats.wraithEye, [s * 0.1, -0.08, 0.42], [0.055, 0.08, 0.12]);
    claws.push({ node: arm, side: s });
  }

  return { rig, head, tail, core, halo, eyes, wings, claws };
}

/**
 * Creates a high-detail Genshin Impact sculpted monster model.
 * @param {object} THREE - Three.js namespace
 * @param {"imp"|"wraith"|"boss"} kind - Monster archetype
 * @returns {{ group: THREE.Group, update: (time: number, dt?: number) => void }}
 */
export function createMonster(THREE, kind = "imp") {
  if (kind === "boss") return createSovereign(THREE);
  const assets = getSharedAssets(THREE);
  const type = kind === "wraith" ? kind : "imp";

  const group = new THREE.Group();
  group.name = `GenshinMonster_${type}`;

  const parts = type === "wraith" ? buildWraith(THREE, assets) : buildImp(THREE, assets);
  group.add(parts.rig);

  const phase = Math.random() * Math.PI * 2;
  let internalTime = 0;

  function update(time, dt = 0) {
    let t;
    if (Number.isFinite(Number(time))) {
      t = Number(time);
    } else {
      internalTime += Number.isFinite(Number(dt)) ? Math.max(0, Number(dt)) : 0;
      t = internalTime;
    }
    const p = t + phase;

    if (type === "imp") {
      parts.rig.position.y = Math.sin(p * 4.2) * 0.08;
      parts.rig.rotation.z = Math.sin(p * 2.2) * 0.06;
      parts.head.rotation.y = Math.sin(p * 2.6) * 0.14;
      parts.tail.rotation.x = Math.sin(p * 4.8) * 0.16;

      const flap = Math.sin(p * 9.0);
      for (const w of parts.wings) {
        w.node.rotation.y = -w.side * (0.28 + flap * 0.42);
        w.node.rotation.z = w.side * (flap * 0.14);
      }
      for (const c of parts.claws) {
        c.node.rotation.x = Math.sin(p * 5.0 + c.side) * 0.22;
      }
      const pulse = 1.0 + Math.sin(p * 7.0) * 0.15;
      parts.core.scale.set(0.095 * pulse, 0.135 * pulse, 0.05);
    } else if (type === "wraith") {
      parts.rig.position.y = Math.sin(p * 2.6) * 0.11;
      parts.rig.rotation.z = Math.cos(p * 1.6) * 0.075;
      parts.head.rotation.z = Math.sin(p * 1.9) * 0.09;
      parts.tail.rotation.x = 0.12 + Math.sin(p * 3.4) * 0.2;

      if (parts.halo) parts.halo.rotation.z = -t * 1.45;
      const sweep = Math.sin(p * 4.6);
      for (const w of parts.wings) {
        w.node.rotation.y = -w.side * (0.22 + sweep * 0.36);
        w.node.rotation.z = w.side * (Math.cos(p * 4.6) * 0.14);
      }
      for (const c of parts.claws) {
        c.node.rotation.x = Math.sin(p * 3.2 + c.side * 1.4) * 0.24;
      }
      const pulse = 1.0 + Math.sin(p * 5.5) * 0.16;
      parts.core.scale.set(0.085 * pulse, 0.14 * pulse, 0.048);
    }
  }

  update(0, 0);
  return { group, update };
}
