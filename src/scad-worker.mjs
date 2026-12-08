// Runs OpenSCAD (wasm) in a worker thread so the parent can kill it on timeout. No network, no file access beyond the in-memory source.
import { parentPort, workerData } from "node:worker_threads";
import { createOpenSCAD } from "openscad-wasm-prebuilt";
const errs = [];
try {
  const o = await createOpenSCAD({ print: () => {}, printErr: (s) => errs.push(String(s)) });
  const stl = await o.renderToStl(workerData.scad);
  parentPort.postMessage({ stl, errs: errs.slice(-30) });
} catch (e) { parentPort.postMessage({ error: String(e && e.message || e), errs: errs.slice(-30) }); }
