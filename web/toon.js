/**
 * High-craft Genshin Impact anime cel/toon shading, procedural hand-painted 2D textures,
 * and refined colored ink outlines for Three.js.
 */

const TOON_VERT = `
varying vec3 vNormal;
varying vec3 vViewDir;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vNormal = normalize((vec4(normalMatrix * normal, 0.0) * viewMatrix).xyz);
  vViewDir = normalize(cameraPosition - worldPos.xyz);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

const TOON_FRAG = `
uniform vec3 uColor;
uniform vec3 uShadowColor;
uniform vec3 uRimColor;
uniform float uRimStrength;
uniform vec3 uSpecColor;
uniform float uSpecStrength;
uniform float uSpecPower;
uniform vec3 uEmissive;
uniform float uEmissiveIntensity;
uniform float uOpacity;
uniform float uUseMap;
uniform sampler2D uMap;
varying vec3 vNormal;
varying vec3 vViewDir;
varying vec2 vUv;

void main() {
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(vViewDir);
  vec3 L = normalize(vec3(-0.42, 0.80, 0.46));
  vec3 H = normalize(L + V);

  vec4 tex = uUseMap > 0.5 ? texture2D(uMap, vUv) : vec4(1.0);
  vec3 litAlbedo = uColor * tex.rgb;
  vec3 shdAlbedo = uShadowColor * mix(vec3(1.0), tex.rgb, 0.85);

  float ndl = dot(N, L) * 0.5 + 0.5;
  // Smooth 3-tier Genshin anime cel ramp: crisp lit face, soft transition band, tinted shadow
  float mainLit = smoothstep(0.45, 0.54, ndl);
  float midLift = smoothstep(0.18, 0.36, ndl) * 0.18;
  vec3 base = mix(shdAlbedo, litAlbedo, clamp(mainLit + midLift * (1.0 - mainLit), 0.0, 1.0));

  // Crisp anime metallic/gloss specular band
  float specRaw = pow(max(dot(N, H), 0.0), uSpecPower);
  float specBand = smoothstep(0.50, 0.62, specRaw) * uSpecStrength * (0.28 + 0.72 * mainLit);

  // Soft Fresnel backlit rim highlight
  float fresnel = 1.0 - max(dot(N, V), 0.0);
  float rimBand = smoothstep(0.60, 0.88, fresnel) * uRimStrength * (0.35 + 0.65 * mainLit);

  vec3 finalRgb = base + uSpecColor * specBand + uRimColor * rimBand + uEmissive * uEmissiveIntensity;
  gl_FragColor = vec4(finalRgb, uOpacity * tex.a);
}
`;

const OUTLINE_VERT = `
uniform float uThickness;
void main() {
  vec3 extruded = position + normalize(normal) * uThickness;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(extruded, 1.0);
}
`;

const OUTLINE_FRAG = `
uniform vec3 uColor;
void main() {
  gl_FragColor = vec4(uColor, 1.0);
}
`;

function deriveShadowHex(THREE, baseHex) {
  const c = new THREE.Color(baseHex);
  c.r = Math.max(0, c.r * 0.66);
  c.g = Math.max(0, c.g * 0.62);
  c.b = Math.min(1, c.b * 0.75 + 0.05);
  return c;
}

/**
 * Helper to generate a procedural hand-painted CanvasTexture (returns null cleanly in non-DOM Node tests).
 */
export function makePaintedTexture(THREE, width, height, drawFn, repeat = [1, 1]) {
  if (typeof document === "undefined" || typeof document.createElement !== "function") {
    return null;
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  drawFn(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  if (THREE.RepeatWrapping !== undefined) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  if (tex.repeat && typeof tex.repeat.set === "function") {
    tex.repeat.set(repeat[0], repeat[1]);
  }
  if (THREE.SRGBColorSpace !== undefined) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates iconic Genshin Liyue hand-painted textures for sleeves, bracer, skin, masks, wings, and armor.
 */
export function createGenshinTextures(THREE) {
  // 1. Anime skin with soft rosy blush toward fingertips/knuckles
  const skinTex = makePaintedTexture(THREE, 256, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0.0, "#ffd8c4");
    g.addColorStop(0.32, "#ffeadb");
    g.addColorStop(0.82, "#ffe5d4");
    g.addColorStop(1.0, "#f5c2b2");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });

  // 2. Liyue sapphire-teal brocade silk with painted golden fretwork & cloud-scroll motifs
  const sleeveTex = makePaintedTexture(THREE, 512, 512, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0.0, "#1d3b72");
    g.addColorStop(0.45, "#244d8a");
    g.addColorStop(0.85, "#193968");
    g.addColorStop(1.0, "#13294d");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Subtle woven diagonal silk sheen
    ctx.strokeStyle = "rgba(130, 196, 255, 0.08)";
    ctx.lineWidth = 2;
    for (let i = -h; i < w + h; i += 18) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i - h * 0.45, h);
      ctx.stroke();
    }

    // Golden Liyue diamond lattice & cloud motif band near upper & lower cuff
    for (const bandY of [56, 395]) {
      ctx.fillStyle = "rgba(12, 22, 46, 0.55)";
      ctx.fillRect(0, bandY - 26, w, 52);
      ctx.strokeStyle = "#f7cf68";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, bandY - 24);
      ctx.lineTo(w, bandY - 24);
      ctx.moveTo(0, bandY + 24);
      ctx.lineTo(w, bandY + 24);
      ctx.stroke();

      // Repeating golden diamond & cloud fretwork
      ctx.lineWidth = 3;
      for (let x = 0; x < w; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x + 32, bandY - 16);
        ctx.lineTo(x + 54, bandY);
        ctx.lineTo(x + 32, bandY + 16);
        ctx.lineTo(x + 10, bandY);
        ctx.closePath();
        ctx.stroke();
        ctx.fillStyle = "#5ef5dc";
        ctx.beginPath();
        ctx.arc(x + 32, bandY, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Subtle drifting golden cloud-scrolls on the mid sleeve
    ctx.strokeStyle = "rgba(250, 212, 114, 0.34)";
    ctx.lineWidth = 3;
    for (let i = 0; i < 6; i++) {
      const cx = (i * 92 + 40) % w;
      const cy = 160 + (i % 2) * 95;
      ctx.beginPath();
      ctx.arc(cx, cy, 18, Math.PI * 0.2, Math.PI * 1.4);
      ctx.arc(cx + 22, cy - 4, 14, Math.PI * 1.1, Math.PI * 2.15);
      ctx.stroke();
    }
  });

  // 3. Liyue obsidian-navy armored bracer texture with engraved gold trim lines
  const bracerTex = makePaintedTexture(THREE, 256, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0.0, "#243052");
    g.addColorStop(0.5, "#1d2642");
    g.addColorStop(1.0, "#151c33");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = "rgba(247, 204, 96, 0.65)";
    ctx.lineWidth = 3;
    for (let x = 16; x < w; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 22);
      ctx.lineTo(x + 18, 42);
      ctx.lineTo(x, 62);
      ctx.lineTo(x + 18, 210);
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(248, 206, 98, 0.85)";
    ctx.fillRect(0, 0, w, 12);
    ctx.fillRect(0, h - 12, w, 12);
  });

  // 4. Radiant emerald-turquoise Vision crystal texture with inner 4-point star glyph
  const jadeTex = makePaintedTexture(THREE, 256, 256, (ctx, w, h) => {
    const cx = w / 2, cy = h / 2;
    const g = ctx.createRadialGradient(cx, cy, 8, cx, cy, w * 0.52);
    g.addColorStop(0.0, "#f2fffb");
    g.addColorStop(0.35, "#59ffe0");
    g.addColorStop(0.75, "#19b89c");
    g.addColorStop(1.0, "#0b6e66");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Subtle crisp elemental diamond star emblem
    ctx.fillStyle = "rgba(255, 255, 240, 0.78)";
    ctx.beginPath();
    ctx.moveTo(cx, cy - 62);
    ctx.quadraticCurveTo(cx + 8, cy - 8, cx + 62, cy);
    ctx.quadraticCurveTo(cx + 8, cy + 8, cx, cy + 62);
    ctx.quadraticCurveTo(cx - 8, cy + 8, cx - 62, cy);
    ctx.quadraticCurveTo(cx - 8, cy - 8, cx, cy - 62);
    ctx.fill();
  });

  // 5. Pyro Abyss Spirit crimson brocade cloak with golden flame embroidery
  const pyroCloakTex = makePaintedTexture(THREE, 512, 512, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0.0, "#f24452");
    g.addColorStop(0.6, "#c92038");
    g.addColorStop(1.0, "#7a0e24");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Golden flame hem embroidery
    ctx.fillStyle = "#ffd15c";
    ctx.fillRect(0, h - 42, w, 10);
    ctx.beginPath();
    for (let x = 0; x <= w; x += 32) {
      ctx.moveTo(x, h - 42);
      ctx.quadraticCurveTo(x + 16, h - 98, x + 32, h - 42);
    }
    ctx.fillStyle = "rgba(255, 198, 72, 0.72)";
    ctx.fill();

    // Diamond runes along upper robe
    ctx.strokeStyle = "rgba(255, 224, 128, 0.72)";
    ctx.lineWidth = 4;
    for (let x = 32; x < w; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 38);
      ctx.lineTo(x + 18, 62);
      ctx.lineTo(x, 86);
      ctx.lineTo(x - 18, 62);
      ctx.closePath();
      ctx.stroke();
    }
  });

  // 6. Painted white-gold Abyss/Hilichurl-inspired spirit mask texture
  const maskTex = makePaintedTexture(THREE, 256, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0.0, "#fffaf0");
    g.addColorStop(0.7, "#f7e9d4");
    g.addColorStop(1.0, "#e3cbb0");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Symmetrical crimson & gold anime tribal cheek markings
    ctx.strokeStyle = "#d92b3a";
    ctx.lineWidth = 8;
    ctx.lineCap = "round";
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(w * 0.5 + s * 22, h * 0.56);
      ctx.quadraticCurveTo(w * 0.5 + s * 68, h * 0.64, w * 0.5 + s * 86, h * 0.44);
      ctx.stroke();
    }
    // Forehead golden diamond mark
    ctx.fillStyle = "#f2b830";
    ctx.beginPath();
    ctx.moveTo(w * 0.5, h * 0.16);
    ctx.lineTo(w * 0.5 + 18, h * 0.28);
    ctx.lineTo(w * 0.5, h * 0.4);
    ctx.lineTo(w * 0.5 - 18, h * 0.28);
    ctx.closePath();
    ctx.fill();
  });

  // 7. Electro Wraith iridescent stained-glass butterfly wing texture
  const electroWingTex = makePaintedTexture(THREE, 256, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0.0, "#4e229e");
    g.addColorStop(0.45, "#9c4eff");
    g.addColorStop(0.8, "#d49eff");
    g.addColorStop(1.0, "#5ef7ff");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Delicate glowing golden-cyan veins & star eyespots
    ctx.strokeStyle = "rgba(255, 232, 148, 0.85)";
    ctx.lineWidth = 4;
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.moveTo(0, h * 0.5);
      ctx.quadraticCurveTo(w * 0.5, h * (0.15 + i * 0.18), w, h * (0.08 + i * 0.21));
      ctx.stroke();
    }
    ctx.fillStyle = "#72fff6";
    ctx.beginPath();
    ctx.arc(w * 0.72, h * 0.36, 18, 0, Math.PI * 2);
    ctx.arc(w * 0.64, h * 0.68, 12, 0, Math.PI * 2);
    ctx.fill();
  });

  // 8. Boss Royal Indigo & Gold Filigree Armor texture
  const bossArmorTex = makePaintedTexture(THREE, 512, 512, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0.0, "#475596");
    g.addColorStop(0.5, "#313b70");
    g.addColorStop(1.0, "#1d2248");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Ornate golden filigree border & dragon-scale pattern
    ctx.strokeStyle = "rgba(250, 206, 88, 0.75)";
    ctx.lineWidth = 5;
    ctx.strokeRect(14, 14, w - 28, h - 28);
    ctx.lineWidth = 3;
    for (let y = 64; y < h - 40; y += 64) {
      for (let x = 32; x < w - 32; x += 64) {
        ctx.beginPath();
        ctx.arc(x, y, 24, 0, Math.PI);
        ctx.stroke();
      }
    }
  });

  return {
    skinTex,
    sleeveTex,
    bracerTex,
    jadeTex,
    pyroCloakTex,
    maskTex,
    electroWingTex,
    bossArmorTex,
  };
}

/**
 * Creates a Genshin-style anime cel-shaded ShaderMaterial with optional CanvasTexture map.
 */
export function createGenshinMaterial(THREE, opts = {}) {
  const baseColor = new THREE.Color(opts.color ?? 0xffffff);
  const shadowColor =
    opts.shadowColor !== undefined
      ? new THREE.Color(opts.shadowColor)
      : deriveShadowHex(THREE, baseColor);
  const rimColor = new THREE.Color(opts.rimColor ?? 0xfff7e2);
  const specColor = new THREE.Color(opts.specColor ?? 0xfffbe6);
  const emissive = new THREE.Color(opts.emissive ?? 0x000000);
  const opacity = opts.opacity ?? 1.0;
  const map = opts.map ?? null;

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: baseColor },
      uShadowColor: { value: shadowColor },
      uRimColor: { value: rimColor },
      uRimStrength: { value: opts.rimStrength ?? 0.36 },
      uSpecColor: { value: specColor },
      uSpecStrength: { value: opts.specStrength ?? 0.14 },
      uSpecPower: { value: opts.specPower ?? 26.0 },
      uEmissive: { value: emissive },
      uEmissiveIntensity: { value: opts.emissiveIntensity ?? 0.0 },
      uOpacity: { value: opacity },
      uUseMap: { value: map ? 1.0 : 0.0 },
      uMap: { value: map },
    },
    vertexShader: TOON_VERT,
    fragmentShader: TOON_FRAG,
    side: opts.side ?? THREE.FrontSide,
    transparent: Boolean(opts.transparent || opacity < 1.0),
    depthWrite: opts.depthWrite ?? !(opts.transparent || opacity < 1.0),
  });

  Object.defineProperty(mat, "emissiveIntensity", {
    get() {
      return mat.uniforms.uEmissiveIntensity.value;
    },
    set(v) {
      mat.uniforms.uEmissiveIntensity.value = Number(v) || 0;
    },
  });

  return mat;
}

/**
 * Creates a BackSide normal-extrusion anime ink outline material (colored ink, never flat black).
 */
export function createOutlineMaterial(THREE, colorHex = 0x2c1f36, thickness = 0.018) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uThickness: { value: thickness },
    },
    vertexShader: OUTLINE_VERT,
    fragmentShader: OUTLINE_FRAG,
    side: THREE.BackSide,
  });
}

/**
 * Attaches an anime ink outline child mesh reusing the exact same shared BufferGeometry.
 */
export function addOutline(THREE, mesh, outlineMat) {
  if (!outlineMat || !mesh || !mesh.geometry) return null;
  const outline = new THREE.Mesh(mesh.geometry, outlineMat);
  outline.renderOrder = -1;
  mesh.add(outline);
  return outline;
}
