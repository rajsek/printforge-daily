/** In-browser STL viewer: drag to rotate, scroll or pinch to zoom, right-drag to pan. Uses three.js files copied to site/vendor/ (no CDN, no build step). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

async function start(box: HTMLElement): Promise<void> {
  const root = box.dataset.root ?? "./";
  const files: { url: string; colour: string; name: string }[] = JSON.parse(box.dataset.files ?? "[]");
  const msg = box.querySelector<HTMLElement>(".vmsg")!;
  const T: Any = await import(`${root}vendor/three.module.min.js`);
  const { STLLoader }: Any = await import(`${root}vendor/STLLoader.js`);
  const { OrbitControls }: Any = await import(`${root}vendor/OrbitControls.js`);
  const canvas = box.querySelector("canvas")!;
  const renderer = new T.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new T.Scene(); scene.background = new T.Color(0xeef1f6);
  const camera = new T.PerspectiveCamera(35, 1, 0.1, 5000); camera.up.set(0, 0, 1);
  scene.add(new T.HemisphereLight(0xffffff, 0x8899aa, 1.1));
  const sun = new T.DirectionalLight(0xffffff, 1.4); sun.position.set(1, -2, 3); scene.add(sun);
  const group = new T.Group(); scene.add(group);
  const loader = new STLLoader();
  for (const f of files) {
    const geo = await loader.loadAsync(f.url);
    group.add(new T.Mesh(geo, new T.MeshStandardMaterial({ color: new T.Color(f.colour), roughness: 0.55, metalness: 0.05 })));
  }
  const box3 = new T.Box3().setFromObject(group), c = box3.getCenter(new T.Vector3()), size = box3.getSize(new T.Vector3());
  group.position.sub(c);
  const r = Math.max(size.x, size.y, size.z);
  camera.position.set(r * 1.3, -r * 1.6, r * 1.0);
  const controls = new OrbitControls(camera, canvas); controls.enableDamping = true;
  const resize = (): void => { const w = box.clientWidth, h = Math.round(w * 0.6); renderer.setSize(w, h, false); canvas.style.height = `${h}px`; camera.aspect = w / h; camera.updateProjectionMatrix(); };
  addEventListener("resize", resize); resize();
  msg.textContent = `${files.map((f) => f.name).join(" + ")}. Drag to rotate, scroll to zoom, right-drag to pan.`;
  const tick = (): void => { controls.update(); renderer.render(scene, camera); requestAnimationFrame(tick); };
  tick();
}

for (const box of document.querySelectorAll<HTMLElement>("#viewer")) {
  start(box).catch((e: Error) => { const m = box.querySelector<HTMLElement>(".vmsg"); if (m) m.textContent = `3D viewer could not start (${e.message}). The STL files below still download.`; });
}
export {};
