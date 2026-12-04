// A still the live renderer drew (js/loops.js stand(): the landing page's story, a loop standing on the Build page) as
// passes, so js/renders.js can show it in any reader's design, as it does Blender's stills (render/passes.py). Run in
// the page by src/story_posters.py: ({ shot, frame, W, H, strong, tops }) => { files: { name: PNG data URL }, slots, ... },
// tops the set on the pieces' tops (js/tops3d.js; the oldest by default).
//
// The scene is stand()'s own, posed at the frame, drawn again with the slots' materials swapped, into a float target
// (linear light, before the tone mapping), the catcher hidden:
//   L-bg       the drawing as it is (the first theme): what the slots don't own (the steel disc, the magnet)
//   L-alpha    its coverage
//   L-diff     the diffuse light: white less black, at each roughness, averaged (the specular cancels; three.js's
//              own energy balance between them is kept)
//   L-gloss-r  the specular light with the color of a metal (white, metalness 1) at roughness r
//   L-gcol-r   a dielectric's specular against it (black, metalness 0, over the metal's): the share renders.js gives
//              (1 - metalness), as it does Blender's glossy color
//   L-slots-*  which slot owns each pixel (board, red, black: slots 1 to 3 in r, g, b), antialiased
//   L-feat-*   which inscription: side, saying, river / palace, numbers, talk / lineage, guide
// and the truths it is scored against (src/passes_pack.py): the drawing itself in the first theme, in the strong design,
// and in the strong design with every inscription off.
async ({ shot, frame, W, H, strong, R = [0.26, 0.5, 0.88], tops = "oldest" }) => {
  const THREE = await import("three");
  const L = await import("./js/loops.js");
  const D = await import("./js/design.js");
  await D.load();
  const { studio, catalogue } = D.state;
  const FEATURES = ["side", "saying", "river", "palace", "numbers", "talk", "lineage", "guide"];
  const theme = th => ({ colours: Object.fromEntries(["board", "red", "black"].map(g => [g, [...th[g]]])), off: new Set() });
  const first = D.materials(theme(studio.themes[0]), catalogue);
  const strongDesign = strong && D.parse(strong, studio, catalogue);  // render/designs.json's strong_hash
  const cells = await fetch("renders/fold/cells.json").then(r => r.json());
  const sweep = studio.themes.slice(1).map(th => D.materials(theme(th), catalogue));
  const draw = async (mats, off) => {
    const canvas = document.createElement("canvas");
    document.body.append(canvas);
    const l = await L.stand(canvas, { shot, mats, off, studio, cells, sweep, shade: [0, 0, 0, 0], pixelRatio: 1, keep: true, tops });
    l.size(W, H);
    l.frame(frame);
    return { l, canvas };
  };
  const files = {};
  // the truths: stand()'s own drawing (no catcher: the shade's alpha is 0)
  for (const [name, mats, off] of [["orig", first, new Set()],
    ...(strongDesign ? [["orig-strong", D.materials(strongDesign, catalogue), new Set()], ["orig-strong-off", D.materials(strongDesign, catalogue), new Set(FEATURES)]] : [])]) {
    const { l, canvas } = await draw(mats, off);
    files[`${shot}-${name}.png`] = canvas.toDataURL("image/png");
    l.dispose(); canvas.remove();
  }
  // the passes
  const { l, canvas } = await draw(first, new Set());
  const { scene, renderer, camera, catcher, slotMat } = l.inside;
  catcher.visible = false;
  const slotOf = new Map(Object.entries(slotMat).map(([k, m]) => [m, k]));  // material -> "red2"
  const meshes = [];
  scene.traverse(o => { if (o.isMesh && o !== catcher) meshes.push(o); });
  const own = new Map(meshes.map(m => [m, m.material]));
  const featureOf = m => {
    const name = m.name.replace(/(body|text|disc|glyph|bottom)[._]?\d+$/, "$1");
    const tmpl = name.startsWith("board-") ? name : name.replace(/^(red|black)-[a-z]+-/, "{side}-{kind}-");
    const f = studio.features.find(x => x.meshes.includes(tmpl));
    return f ? FEATURES.indexOf(f.id) : -1;
  };
  const info = new Map(meshes.map(m => [m, { slot: slotOf.get(own.get(m)), feature: featureOf(m) }]));
  const rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.FloatType, samples: 4, colorSpace: THREE.LinearSRGBColorSpace });
  const shoot = assign => {
    for (const m of meshes) m.material = assign(m, info.get(m)) || own.get(m);
    renderer.setRenderTarget(rt);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, camera);
    const px = new Float32Array(W * H * 4);
    renderer.readRenderTargetPixels(rt, 0, 0, W, H, px);
    renderer.setRenderTarget(null);
    for (const m of meshes) m.material = own.get(m);
    return px;
  };
  const cache = new Map();
  const mat = (kind, a, b, c) => {
    const k = [kind, a, b, c].join(":");
    if (!cache.has(k)) {
      cache.set(k, kind === "std"
        ? new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(a, a, a, THREE.LinearSRGBColorSpace), roughness: b, metalness: c })
        : new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(a, b, c, THREE.LinearSRGBColorSpace) }));
    }
    return cache.get(k);
  };
  const owned = (fn, other) => (m, i) => i.slot ? fn(i) : other;
  const black = mat("basic", 0, 0, 0);
  // 8 bits a channel, as the Blender passes ship: light as sqrt(x / (1 + x)), masks and coverage as they are; rows
  // top down (a float target's are bottom up), every pixel opaque (a canvas would premultiply)
  const png = (px, fn) => {
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const x = c.getContext("2d"), img = x.createImageData(W, H), d = img.data;
    for (let y = 0; y < H; y++) for (let i = 0; i < W; i++) {
      const s = ((H - 1 - y) * W + i) * 4, o = (y * W + i) * 4, v = fn(px, s);
      d[o] = v[0]; d[o + 1] = v[1]; d[o + 2] = v[2]; d[o + 3] = 255;
    }
    x.putImageData(img, 0, 0);
    return c.toDataURL("image/png");
  };
  const enc = v => Math.round(Math.sqrt(Math.max(v, 0) / (1 + Math.max(v, 0))) * 255);
  const lin8 = v => Math.round(Math.min(1, Math.max(0, v)) * 255);
  const bg = shoot(() => null);
  files["L-bg.png"] = png(bg, (p, s) => [enc(p[s]), enc(p[s + 1]), enc(p[s + 2])]);
  files["L-alpha.png"] = png(bg, (p, s) => { const a = lin8(p[s + 3]); return [a, a, a]; });
  const diff = new Float32Array(W * H * 4);
  for (const r of R) {
    const white = shoot(owned(() => mat("std", 1, r, 0), null)), dark = shoot(owned(() => mat("std", 0, r, 0), null));
    const metal = shoot(owned(() => mat("std", 1, r, 1), null));
    for (let i = 0; i < diff.length; i++) diff[i] += (white[i] - dark[i]) / R.length;
    const tag = r.toFixed(2);
    files[`L-gloss-${tag}.png`] = png(metal, (p, s) => [enc(p[s]), enc(p[s + 1]), enc(p[s + 2])]);
    files[`L-gcol-${tag}.png`] = png(metal, (p, s) => [0, 1, 2].map(k => enc(p[s + k] > 1e-5 ? Math.min(1, Math.max(0, dark[s + k] / p[s + k])) : 0.04)));
  }
  files["L-diff.png"] = png(diff, (p, s) => [enc(p[s]), enc(p[s + 1]), enc(p[s + 2])]);
  for (const g of ["board", "red", "black"]) {
    const px = shoot((m, i) => i.slot && i.slot.startsWith(g) ? mat("basic", ...[1, 2, 3].map(n => i.slot === g + n ? 1 : 0)) : black);
    files[`L-slots-${g}.png`] = png(px, (p, s) => [lin8(p[s]), lin8(p[s + 1]), lin8(p[s + 2])]);
  }
  for (const [j, part] of ["a", "b", "c"].entries()) {
    const px = shoot((m, i) => i.slot && i.feature >= 0 && Math.floor(i.feature / 3) === j ? mat("basic", ...[0, 1, 2].map(n => i.feature % 3 === n ? 1 : 0)) : black);
    files[`L-feat-${part}.png`] = png(px, (p, s) => [lin8(p[s]), lin8(p[s + 1]), lin8(p[s + 2])]);
  }
  rt.dispose();
  for (const m of cache.values()) m.dispose();
  l.dispose(); canvas.remove();
  // the first theme's materials by slot, as the script's own (src/passes_pack.py scores the passes in them)
  const lin = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const slots = Object.fromEntries(["board", "red", "black"].flatMap(g => first[g].map((m, i) => [g + (i + 1), [lin(m.hex).map(v => +v.toFixed(4)), m.roughness, m.metalness]])));
  return { files, slots, unowned: meshes.filter(m => !info.get(m).slot).map(m => m.name) };
}
