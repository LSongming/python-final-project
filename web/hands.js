/**
 * High-detail Genshin Impact (Liyue Adeptus) first-person anime hand model for Three.js.
 * Uses smooth LatheGeometry sculpted drapery/armor, beveled ExtrudeGeometry filigree,
 * procedural hand-painted brocade/Vision/skin textures, and subtle colored anime outlines.
 *
 * Coordinate convention (strictly preserved):
 * - Camera looks along -Z, +Y is up, back of hand faces +Z, palm & curl face -Z.
 * - Origin (0, 0, 0) is palm center, palm width ~1.0 unit, arm/sleeve extends to y ≈ -4.95.
 * - Right hand thumb on -X; Left hand mirrored (+X).
 */

import {
  addOutline,
  createGenshinMaterial,
  createGenshinTextures,
  createOutlineMaterial,
} from "./toon.js";

const clamp01 = (v) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return n < 0 ? 0 : n > 1 ? 1 : n;
};
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (t) => t * t * (3 - 2 * t);

function makeMesh(THREE, geo, mat, outlineMat = null) {
  const m = new THREE.Mesh(geo, mat);
  if (outlineMat) addOutline(THREE, m, outlineMat);
  return m;
}

/**
 * Builds a smooth sculpted organic profile via LatheGeometry (gracefully falls back to CylinderGeometry in minimal test mocks).
 */
function makeLathe(THREE, pts, segs = 28) {
  if (typeof THREE.LatheGeometry === "function" && typeof THREE.Vector2 === "function") {
    return new THREE.LatheGeometry(
      pts.map(([r, y]) => new THREE.Vector2(Math.max(0.001, r), y)),
      segs
    );
  }
  const top = pts[pts.length - 1], bot = pts[0];
  return new THREE.CylinderGeometry(top[0], bot[0], Math.abs(top[1] - bot[1]) || 0.5, segs);
}

/**
 * Builds a beveled 2D ornament extruded cleanly into 3D (for Liyue cloud filigree & diamond Vision bezels).
 */
function makeDiamondPlate(THREE, rx, ry, depth, bevel = 0.018) {
  if (typeof THREE.ExtrudeGeometry === "function" && typeof THREE.Shape === "function") {
    const s = new THREE.Shape();
    s.moveTo(0, ry);
    s.quadraticCurveTo(rx * 0.42, ry * 0.42, rx, 0);
    s.quadraticCurveTo(rx * 0.42, -ry * 0.42, 0, -ry);
    s.quadraticCurveTo(-rx * 0.42, -ry * 0.42, -rx, 0);
    s.quadraticCurveTo(-rx * 0.42, ry * 0.42, 0, ry);
    const geo = new THREE.ExtrudeGeometry(s, {
      depth,
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 3,
      curveSegments: 10,
    });
    if (typeof geo.center === "function") geo.center();
    return geo;
  }
  return new THREE.OctahedronGeometry(Math.max(rx, ry), 1);
}

function createFinger(THREE, cfg, mats, mirror) {
  const { x, y, z, lengths, radii, baseSplay, fistSplay, curlScale, hasRing } = cfg;

  const root = new THREE.Group();
  root.position.set(x * mirror, y, z);

  // Smooth sculpted knuckle dome
  const knuckle = makeMesh(THREE, new THREE.SphereGeometry(radii[0] * 1.03, 18, 14), mats.skin, mats.outlineFine);
  knuckle.scale.set(1.0, 0.9, 0.86);
  root.add(knuckle);

  const joints = [];
  let parent = root;

  for (let i = 0; i < 3; i++) {
    const joint = new THREE.Group();
    if (i > 0) joint.position.set(0, lengths[i - 1], 0);
    parent.add(joint);

    const len = lengths[i];
    const rBot = radii[i];
    const rTop = radii[i + 1];

    // Sculpted waisted phalanx profile (subtle anatomical pinch in the middle of each finger bone)
    const phalanxGeo = makeLathe(
      THREE,
      [
        [rBot * 0.98, 0.0],
        [rBot * 0.92, len * 0.35],
        [lerp(rBot, rTop, 0.55) * 0.94, len * 0.65],
        [rTop * 0.98, len],
      ],
      18
    );
    const seg = makeMesh(THREE, phalanxGeo, mats.skin, mats.outlineFine);
    seg.scale.set(1.0, 1.0, 0.86);
    joint.add(seg);

    // Ornate double-band Liyue gold & jade ring on index / ring fingers
    if (i === 0 && hasRing) {
      const ringA = makeMesh(THREE, new THREE.TorusGeometry(rBot * 1.01, 0.015, 10, 22), mats.gold);
      ringA.position.set(0, len * 0.44, 0);
      ringA.rotation.x = Math.PI * 0.5;
      ringA.scale.set(1.02, 0.88, 1.0);
      joint.add(ringA);
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.024, 1), mats.jade);
      gem.position.set(0, len * 0.44, rBot * 0.96);
      joint.add(gem);
    }

    // Smooth joint sphere / sculpted tapered anime fingertip
    const capGeo =
      i === 2
        ? makeLathe(
            THREE,
            [
              [rTop, 0.0],
              [rTop * 0.94, rTop * 0.48],
              [rTop * 0.7, rTop * 0.92],
              [rTop * 0.25, rTop * 1.2],
              [0.002, rTop * 1.28],
            ],
            16
          )
        : new THREE.SphereGeometry(rTop * 0.99, 16, 12);
    const cap = makeMesh(THREE, capGeo, mats.skin, mats.outlineFine);
    cap.position.set(0, len, 0);
    cap.scale.set(1.0, 1.0, 0.84);
    joint.add(cap);

    // Delicate glossy curved anime fingernail on +Z
    if (i === 2) {
      const nail = new THREE.Mesh(new THREE.SphereGeometry(rTop * 0.68, 12, 10), mats.nail);
      nail.position.set(0, len + rTop * 0.14, rTop * 0.54);
      nail.scale.set(0.92, 1.38, 0.28);
      joint.add(nail);
    }

    joints.push(joint);
    parent = joint;
  }

  return {
    root,
    joints,
    baseSplay: baseSplay * mirror,
    fistSplay: fistSplay * mirror,
    curlScale,
  };
}

function createThumb(THREE, mats, mirror) {
  const base = new THREE.Group();
  base.position.set(-0.44 * mirror, -0.2, -0.05);

  const thenar = makeMesh(THREE, new THREE.SphereGeometry(0.18, 18, 14), mats.glove, mats.outlineFine);
  thenar.position.set(0.08 * mirror, 0.06, -0.04);
  thenar.scale.set(1.12, 1.44, 0.8);
  base.add(thenar);

  const segSpecs = [
    { len: 0.34, rBot: 0.104, rTop: 0.09, mat: mats.glove },
    { len: 0.28, rBot: 0.088, rTop: 0.076, mat: mats.skin },
    { len: 0.23, rBot: 0.074, rTop: 0.062, mat: mats.skin },
  ];

  const joints = [];
  let parent = base;
  for (let i = 0; i < segSpecs.length; i++) {
    const joint = new THREE.Group();
    if (i > 0) joint.position.set(0, segSpecs[i - 1].len, 0);
    parent.add(joint);

    const { len, rBot, rTop, mat } = segSpecs[i];
    const geo = makeLathe(
      THREE,
      [
        [rBot, 0.0],
        [lerp(rBot, rTop, 0.45) * 0.94, len * 0.45],
        [rTop, len],
      ],
      16
    );
    const seg = makeMesh(THREE, geo, mat, mats.outlineFine);
    seg.scale.set(1.02, 1.0, 0.86);
    joint.add(seg);

    const cap = makeMesh(THREE, new THREE.SphereGeometry(rTop, 16, 12), mat, mats.outlineFine);
    cap.position.set(0, len, 0);
    cap.scale.set(1.02, i === 2 ? 1.18 : 0.9, 0.84);
    joint.add(cap);

    if (i === 0) {
      const cuff = makeMesh(THREE, new THREE.TorusGeometry(rTop * 1.06, 0.017, 10, 20), mats.gold);
      cuff.position.set(0, len * 0.95, 0);
      cuff.rotation.x = Math.PI * 0.5;
      joint.add(cuff);
    }
    if (i === 2) {
      const nail = new THREE.Mesh(new THREE.SphereGeometry(rTop * 0.7, 12, 10), mats.nail);
      nail.position.set(-rTop * 0.16 * mirror, len + rTop * 0.08, rTop * 0.56);
      nail.scale.set(0.95, 1.35, 0.26);
      nail.rotation.y = -0.35 * mirror;
      joint.add(nail);
    }

    joints.push(joint);
    parent = joint;
  }

  return { base, joints, mirror };
}

function createBracerAndSleeve(THREE, mats, mirror) {
  const armGroup = new THREE.Group();

  // 1. Sculpted hourglass wrist bridging glove to bracer
  const wristGeo = makeLathe(
    THREE,
    [
      [0.44, -0.96],
      [0.37, -0.68],
      [0.4, -0.4],
    ],
    24
  );
  const wrist = makeMesh(THREE, wristGeo, mats.gloveDark, mats.outline);
  wrist.scale.set(1.06, 1.0, 0.68);
  armGroup.add(wrist);

  // 2. Sculpted Liyue Adeptus Bracer (curved contoured armor cuff, ivory silk lining, golden Vision mount)
  const bracerGroup = new THREE.Group();
  armGroup.add(bracerGroup);

  // Flared ivory silk inner ruffle peeking gracefully from top of bracer
  const topSilkGeo = makeLathe(
    THREE,
    [
      [0.44, -0.92],
      [0.47, -0.82],
      [0.42, -0.74],
    ],
    28
  );
  const topSilk = makeMesh(THREE, topSilkGeo, mats.ivorySilk, mats.outlineFine);
  topSilk.scale.set(1.07, 1.0, 0.74);
  bracerGroup.add(topSilk);

  // Contoured curved armored bracer body with painted gold inlay texture
  const bracerGeo = makeLathe(
    THREE,
    [
      [0.58, -2.18],
      [0.54, -1.78],
      [0.5, -1.35],
      [0.47, -0.94],
      [0.49, -0.86],
    ],
    28
  );
  const bracerBody = makeMesh(THREE, bracerGeo, mats.bracerNavy, mats.outline);
  bracerBody.scale.set(1.07, 1.0, 0.77);
  bracerGroup.add(bracerBody);

  // Beveled dorsal crest shield plate (+Z)
  const dorsalShield = makeMesh(THREE, makeDiamondPlate(THREE, 0.34, 0.6, 0.08, 0.02), mats.bracerPlate, mats.outlineFine);
  dorsalShield.position.set(0, -1.5, 0.37);
  dorsalShield.rotation.x = -0.055;
  bracerGroup.add(dorsalShield);

  // Sculpted triple gold rings around bracer
  const trimSpecs = [
    { r: 0.495, tube: 0.036, y: -0.88 },
    { r: 0.515, tube: 0.02, y: -1.48 },
    { r: 0.585, tube: 0.044, y: -2.14 },
  ];
  for (const ts of trimSpecs) {
    const ring = makeMesh(THREE, new THREE.TorusGeometry(ts.r, ts.tube, 12, 32), mats.gold, mats.outlineFine);
    ring.position.set(0, ts.y, 0.0);
    ring.rotation.x = Math.PI * 0.5;
    ring.scale.set(1.08, 0.78, 1.0);
    bracerGroup.add(ring);
  }

  // Ornate Liyue Square-Diamond Vision Housing + Faceted Radiant Jade Vision Crystal on +Z
  const visionGroup = new THREE.Group();
  visionGroup.position.set(0, -1.48, 0.44);
  visionGroup.rotation.x = -0.055;
  bracerGroup.add(visionGroup);

  const bezelOuter = makeMesh(THREE, makeDiamondPlate(THREE, 0.25, 0.28, 0.055, 0.018), mats.gold, mats.outlineFine);
  visionGroup.add(bezelOuter);

  const bezelRecess = new THREE.Mesh(makeDiamondPlate(THREE, 0.17, 0.19, 0.06, 0.008), mats.bracerNavy);
  bezelRecess.position.z = 0.012;
  visionGroup.add(bezelRecess);

  // Four golden lotus-petal corner clasps framing the Vision crystal
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const clasp = makeMesh(THREE, new THREE.ConeGeometry(0.038, 0.11, 6), mats.gold);
    clasp.position.set(Math.cos(a) * 0.21, Math.sin(a) * 0.23, 0.02);
    clasp.rotation.z = a - Math.PI * 0.5;
    visionGroup.add(clasp);
  }

  // Smooth glowing Vision crystal dome with painted inner star glyph
  const visionGem = new THREE.Mesh(new THREE.SphereGeometry(0.145, 22, 18), mats.jade);
  visionGem.scale.set(0.9, 1.0, 0.46);
  visionGem.position.z = 0.045;
  visionGroup.add(visionGem);

  // Swaying Liyue golden knot + jade bead + silk crimson tassel on outer bracer edge
  const tasselPivot = new THREE.Group();
  tasselPivot.position.set(0.57 * mirror, -2.04, 0.14);
  bracerGroup.add(tasselPivot);
  const knot = makeMesh(THREE, makeDiamondPlate(THREE, 0.075, 0.095, 0.03, 0.01), mats.gold, mats.outlineFine);
  tasselPivot.add(knot);
  const jadeBead = new THREE.Mesh(new THREE.SphereGeometry(0.052, 14, 12), mats.jade);
  jadeBead.position.set(0, -0.11, 0);
  tasselPivot.add(jadeBead);
  const fringeGeo = makeLathe(
    THREE,
    [
      [0.09, -0.58],
      [0.062, -0.34],
      [0.028, -0.16],
    ],
    14
  );
  const fringe = makeMesh(THREE, fringeGeo, mats.tasselRed, mats.outlineFine);
  tasselPivot.add(fringe);

  // 3. Smooth Draped Genshin Liyue Robe Sleeve (LatheGeometry curved silk bells + painted gold brocade, down to y = -4.96)
  const sleeveGroup = new THREE.Group();
  armGroup.add(sleeveGroup);

  // Layered ivory inner silk cuff flaring smoothly out of the bracer
  const innerSilkGeo = makeLathe(
    THREE,
    [
      [0.77, -2.68],
      [0.69, -2.42],
      [0.6, -2.2],
      [0.56, -2.08],
    ],
    32
  );
  const innerSilk = makeMesh(THREE, innerSilkGeo, mats.ivorySilk, mats.outline);
  innerSilk.scale.set(1.08, 1.0, 0.84);
  sleeveGroup.add(innerSilk);

  // Smooth sculpted bell-shaped sapphire brocade outer sleeve (seamless curve, no spiky notches!)
  const outerSleeveGeo = makeLathe(
    THREE,
    [
      [1.16, -4.96],
      [1.04, -4.35],
      [0.92, -3.72],
      [0.82, -3.14],
      [0.73, -2.64],
      [0.69, -2.56],
    ],
    36
  );
  const outerSleeve = makeMesh(THREE, outerSleeveGeo, mats.sleeveBlue, mats.outline);
  outerSleeve.scale.set(1.08, 1.0, 0.85);
  sleeveGroup.add(outerSleeve);

  // Seamless braided golden trim collar hiding the ivory-to-sapphire junction cleanly
  const goldCollar = makeMesh(THREE, new THREE.TorusGeometry(0.725, 0.034, 12, 34), mats.gold, mats.outlineFine);
  goldCollar.position.set(0, -2.6, 0);
  goldCollar.rotation.x = Math.PI * 0.5;
  goldCollar.scale.set(1.08, 0.85, 1.0);
  sleeveGroup.add(goldCollar);

  // Second lower golden embroidered trim band
  const goldMidBand = new THREE.Mesh(new THREE.TorusGeometry(0.925, 0.025, 10, 34), mats.gold);
  goldMidBand.position.set(0, -3.72, 0);
  goldMidBand.rotation.x = Math.PI * 0.5;
  goldMidBand.scale.set(1.08, 0.85, 1.0);
  sleeveGroup.add(goldMidBand);

  return { armGroup, visionGem, tasselPivot };
}

function createChargeOrb(THREE) {
  const orbGroup = new THREE.Group();
  orbGroup.position.set(0, 0.06, -0.56);
  orbGroup.visible = false;

  const coreMat = new THREE.MeshBasicMaterial({
    color: 0xfffce8,
    transparent: true,
    opacity: 0.96,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.19, 20, 18), coreMat);
  orbGroup.add(core);

  const plasmaMat = new THREE.MeshBasicMaterial({
    color: 0x4ef7d8,
    transparent: true,
    opacity: 0.68,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const plasma = new THREE.Mesh(new THREE.SphereGeometry(0.32, 20, 18), plasmaMat);
  orbGroup.add(plasma);

  const haloMat = new THREE.MeshBasicMaterial({
    color: 0xffd262,
    transparent: true,
    opacity: 0.36,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const halo = new THREE.Mesh(new THREE.SphereGeometry(0.48, 18, 16), haloMat);
  orbGroup.add(halo);

  const ringMatA = new THREE.MeshBasicMaterial({
    color: 0xffe07d,
    transparent: true,
    opacity: 0.88,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const ringA = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.018, 8, 4), ringMatA);
  ringA.rotation.x = 0.5;
  orbGroup.add(ringA);

  const ringMatB = new THREE.MeshBasicMaterial({
    color: 0x5cfff0,
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const ringB = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.014, 8, 36), ringMatB);
  ringB.rotation.y = 0.65;
  orbGroup.add(ringB);

  const sparkGeo = new THREE.OctahedronGeometry(0.04, 0);
  const sparkMatGold = new THREE.MeshBasicMaterial({
    color: 0xffe896,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sparkMatJade = new THREE.MeshBasicMaterial({
    color: 0x6bfff0,
    transparent: true,
    opacity: 0.88,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const sparks = [];
  for (let i = 0; i < 12; i++) {
    const mesh = new THREE.Mesh(sparkGeo, i % 2 === 0 ? sparkMatGold : sparkMatJade);
    orbGroup.add(mesh);
    sparks.push({
      mesh,
      phase: (i / 12) * Math.PI * 2,
      radius: 0.34 + (i % 3) * 0.14,
      speed: 2.4 + (i % 4) * 0.72,
      tilt: ((i % 5) - 2) * 0.32,
    });
  }

  const light = new THREE.PointLight(0x88ffe8, 0, 4.5, 1.6);
  orbGroup.add(light);

  return {
    orbGroup,
    core,
    plasma,
    halo,
    ringA,
    ringB,
    sparks,
    light,
    mats: { coreMat, plasmaMat, haloMat, ringMatA, ringMatB, sparkMatGold, sparkMatJade },
  };
}

/**
 * Creates a high-detail rigged Genshin Impact (Liyue) anime cel-shaded hand.
 * @param {object} THREE - Three.js module namespace
 * @param {"Right"|"Left"} side - Handedness
 * @returns {{ group: THREE.Group, update: (curl: number, charge: number, time: number) => void }}
 */
export function createHand(THREE, side = "Right") {
  const mirror = side === "Left" ? -1 : 1;
  const tex = createGenshinTextures(THREE);

  const group = new THREE.Group();
  group.name = `GenshinHand_${side}`;

  const rig = new THREE.Group();
  group.add(rig);

  const mats = {
    skin: createGenshinMaterial(THREE, {
      color: 0xffffff,
      shadowColor: 0xe6a89c,
      rimColor: 0xfff8ee,
      rimStrength: 0.3,
      specStrength: 0.1,
      map: tex.skinTex,
    }),
    nail: createGenshinMaterial(THREE, {
      color: 0xfff4eb,
      shadowColor: 0xeabdb2,
      specStrength: 0.42,
    }),
    glove: createGenshinMaterial(THREE, {
      color: 0x26355e,
      shadowColor: 0x161d38,
      rimColor: 0x8cc8ff,
      rimStrength: 0.44,
      specStrength: 0.25,
    }),
    gloveDark: createGenshinMaterial(THREE, {
      color: 0x1c2544,
      shadowColor: 0x11152a,
      rimColor: 0x7cb8ff,
      rimStrength: 0.36,
      specStrength: 0.22,
    }),
    bracerNavy: createGenshinMaterial(THREE, {
      color: 0xffffff,
      shadowColor: 0x8fa0c7,
      rimColor: 0xa3e0ff,
      rimStrength: 0.46,
      specStrength: 0.4,
      specPower: 30,
      map: tex.bracerTex,
    }),
    bracerPlate: createGenshinMaterial(THREE, {
      color: 0x2f3e6b,
      shadowColor: 0x18213e,
      rimColor: 0xfff1cc,
      rimStrength: 0.52,
      specStrength: 0.5,
      specPower: 34,
    }),
    gold: createGenshinMaterial(THREE, {
      color: 0xf8cc5c,
      shadowColor: 0xb87624,
      rimColor: 0xfffbe0,
      rimStrength: 0.62,
      specColor: 0xffffff,
      specStrength: 0.88,
      specPower: 40,
      emissive: 0x5c3906,
      emissiveIntensity: 0.16,
    }),
    jade: createGenshinMaterial(THREE, {
      color: 0xffffff,
      shadowColor: 0x4cc4b5,
      rimColor: 0xe6fffb,
      rimStrength: 0.78,
      specColor: 0xffffff,
      specStrength: 0.92,
      specPower: 44,
      emissive: 0x1ac7aa,
      emissiveIntensity: 0.62,
      map: tex.jadeTex,
    }),
    ivorySilk: createGenshinMaterial(THREE, {
      color: 0xfbf5e8,
      shadowColor: 0xc2cde0,
      rimColor: 0xffffff,
      rimStrength: 0.4,
      specStrength: 0.16,
    }),
    sleeveBlue: createGenshinMaterial(THREE, {
      color: 0xffffff,
      shadowColor: 0x889ec4,
      rimColor: 0x99e0ff,
      rimStrength: 0.44,
      specStrength: 0.18,
      map: tex.sleeveTex,
    }),
    tasselRed: createGenshinMaterial(THREE, {
      color: 0xe84848,
      shadowColor: 0x961c2e,
      rimColor: 0xffd0b5,
      rimStrength: 0.45,
      specStrength: 0.18,
    }),
    outline: createOutlineMaterial(THREE, 0x261d36, 0.017),
    outlineFine: createOutlineMaterial(THREE, 0x3a2534, 0.009),
  };

  // Sculpted organic gloved palm (rounded beveled shield silhouette instead of flat box!)
  const palmGroup = new THREE.Group();
  rig.add(palmGroup);

  const palmGeo = makeLathe(
    THREE,
    [
      [0.39, -0.46],
      [0.47, -0.22],
      [0.5, 0.08],
      [0.48, 0.38],
      [0.44, 0.47],
    ],
    28
  );
  const palmBody = makeMesh(THREE, palmGeo, mats.glove, mats.outline);
  palmBody.scale.set(1.04, 1.0, 0.3);
  palmGroup.add(palmBody);

  // Curved golden glove cuff border along the knuckle line
  const knuckleTrim = makeMesh(THREE, new THREE.TorusGeometry(0.455, 0.03, 10, 28), mats.gold, mats.outlineFine);
  knuckleTrim.position.set(0, 0.44, 0.0);
  knuckleTrim.rotation.x = Math.PI * 0.5;
  knuckleTrim.scale.set(1.04, 0.34, 1.0);
  palmGroup.add(knuckleTrim);

  // Beveled Liyue golden diamond hand-guard crest + jade core on back of glove (+Z)
  const handEmblem = new THREE.Group();
  handEmblem.position.set(0, 0.04, 0.15);
  palmGroup.add(handEmblem);
  const emblemFrame = makeMesh(THREE, makeDiamondPlate(THREE, 0.2, 0.24, 0.036, 0.014), mats.gold, mats.outlineFine);
  handEmblem.add(emblemFrame);
  const emblemCore = new THREE.Mesh(new THREE.SphereGeometry(0.085, 16, 14), mats.jade);
  emblemCore.scale.set(0.85, 1.05, 0.42);
  emblemCore.position.z = 0.025;
  handEmblem.add(emblemCore);

  // Four slender sculpted anime fingers
  const fingerConfigs = [
    {
      x: -0.34,
      y: 0.48,
      z: 0.01,
      lengths: [0.43, 0.29, 0.22],
      radii: [0.095, 0.083, 0.072, 0.058],
      baseSplay: 0.11,
      fistSplay: -0.02,
      curlScale: 0.98,
      hasRing: true,
    },
    {
      x: -0.11,
      y: 0.51,
      z: 0.02,
      lengths: [0.48, 0.32, 0.24],
      radii: [0.098, 0.085, 0.074, 0.06],
      baseSplay: 0.02,
      fistSplay: 0.0,
      curlScale: 1.02,
      hasRing: false,
    },
    {
      x: 0.13,
      y: 0.48,
      z: 0.01,
      lengths: [0.44, 0.29, 0.22],
      radii: [0.092, 0.08, 0.068, 0.056],
      baseSplay: -0.07,
      fistSplay: 0.015,
      curlScale: 1.04,
      hasRing: true,
    },
    {
      x: 0.36,
      y: 0.42,
      z: -0.01,
      lengths: [0.35, 0.23, 0.19],
      radii: [0.082, 0.07, 0.06, 0.049],
      baseSplay: -0.16,
      fistSplay: 0.03,
      curlScale: 1.06,
      hasRing: false,
    },
  ];

  const fingers = fingerConfigs.map((cfg) => {
    const f = createFinger(THREE, cfg, mats, mirror);
    palmGroup.add(f.root);
    return f;
  });

  const thumb = createThumb(THREE, mats, mirror);
  palmGroup.add(thumb.base);

  const { armGroup, tasselPivot } = createBracerAndSleeve(THREE, mats, mirror);
  rig.add(armGroup);

  const orb = createChargeOrb(THREE);
  palmGroup.add(orb.orbGroup);

  function update(curl = 0, charge = 0, time = 0) {
    const c = smoothstep(clamp01(curl));
    const q = clamp01(charge);
    const t = Number.isFinite(Number(time)) ? Number(time) : 0;

    const breathe = Math.sin(t * 2.1 + (mirror > 0 ? 0 : 1.1)) * 0.014;
    const tremble = q > 0.15 ? q * q * 0.014 : 0;
    rig.position.set(
      Math.sin(t * 37.0) * tremble,
      breathe + Math.cos(t * 43.0) * tremble * 0.8,
      Math.sin(t * 29.0) * tremble * 0.6
    );

    tasselPivot.rotation.z = Math.sin(t * 2.8 + (mirror > 0 ? 0 : 1.4)) * (0.12 + q * 0.15);
    tasselPivot.rotation.x = Math.cos(t * 2.1) * 0.09;

    palmGroup.rotation.x = lerp(0.03, -0.08, c);

    for (let i = 0; i < fingers.length; i++) {
      const f = fingers[i];
      const wave = Math.sin(t * 2.4 + i * 0.55) * 0.025 * (1 - c);
      const localC = clamp01(c * f.curlScale);

      f.root.rotation.z = lerp(f.baseSplay, f.fistSplay, c);
      f.joints[0].rotation.x = -lerp(0.06 + wave, 1.48, localC);
      f.joints[1].rotation.x = -lerp(0.08 + wave * 0.7, 1.56, localC);
      f.joints[2].rotation.x = -lerp(0.05, 0.92, localC);
    }

    thumb.base.rotation.z = lerp(0.62 * mirror, -0.24 * mirror, c);
    thumb.base.rotation.x = lerp(-0.18, -0.82, c);
    thumb.base.rotation.y = lerp(0.18 * mirror, 0.72 * mirror, c);
    thumb.joints[0].rotation.x = -lerp(0.05, 0.42, c);
    thumb.joints[1].rotation.x = -lerp(0.08, 0.68, c);
    thumb.joints[2].rotation.x = -lerp(0.06, 0.72, c);

    mats.jade.emissiveIntensity = 0.58 + 0.2 * Math.sin(t * 3.2) + q * 1.45;
    mats.gold.emissiveIntensity = 0.14 + q * 0.52;

    if (q <= 0.002) {
      orb.orbGroup.visible = false;
      orb.light.intensity = 0;
    } else {
      orb.orbGroup.visible = true;
      const pulse = 1.0 + Math.sin(t * (7.0 + q * 8.0)) * (0.06 + q * 0.08);
      const scale = lerp(0.24, 1.2, Math.pow(q, 0.75)) * pulse;
      orb.orbGroup.scale.setScalar(scale);
      orb.orbGroup.position.set(0, lerp(0.08, 0.02, c), lerp(-0.62, -0.44, c));

      orb.mats.coreMat.opacity = lerp(0.35, 0.98, q);
      orb.mats.plasmaMat.opacity = lerp(0.22, 0.74, q);
      orb.mats.haloMat.opacity = lerp(0.14, 0.46, q);
      orb.mats.ringMatA.opacity = lerp(0.28, 0.92, q);
      orb.mats.ringMatB.opacity = lerp(0.22, 0.8, q);

      orb.mats.plasmaMat.color.setHex(q > 0.78 ? 0xffd56e : 0x4ef7d8);
      orb.light.color.setHex(q > 0.78 ? 0xffd87a : 0x72ffe8);
      orb.light.intensity = q * 2.5 * pulse;

      const spinRate = 1.6 + q * 4.2;
      orb.ringA.rotation.z = t * spinRate * mirror;
      orb.ringA.rotation.x = 0.5 + Math.sin(t * 2.3) * 0.25;
      orb.ringB.rotation.z = -t * spinRate * 1.35 * mirror;
      orb.ringB.rotation.y = 0.65 + Math.cos(t * 1.9) * 0.3;

      for (let i = 0; i < orb.sparks.length; i++) {
        const sp = orb.sparks[i];
        const ang = sp.phase + t * sp.speed * (0.7 + q * 1.4) * mirror;
        const r = sp.radius * lerp(1.25, 0.88, q);
        sp.mesh.position.set(
          Math.cos(ang) * r,
          Math.sin(ang) * r * Math.cos(sp.tilt),
          Math.sin(ang) * r * Math.sin(sp.tilt)
        );
        sp.mesh.rotation.set(t * 4.0 + i, t * 3.2, 0);
        sp.mesh.scale.setScalar(lerp(0.45, 1.15, q));
      }
    }
  }

  update(0, 0, 0);
  return { group, update };
}
