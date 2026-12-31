import { createTimeline } from "./timeline.js";
import { createReview } from "./review.js";
import { notesFor } from "./notes.js";
import {
  clockState,
  frame,
  fraction,
  resizeClock,
  toggle,
  advance,
  positionFor,
  notePosition,
  clamp,
} from "./transport.js";
import { serveDesktop } from "./desktop.js";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { assetId, tagsFor, saveTags } from "./tags.js";
const $ = (id) => document.getElementById(id),
  icons = {
    play: "M6 4l14 8-14 8z",
    pause: "M8 5v14M16 5v14",
    folder: "M3 18V5h6l3 3h9v10a1 1 0 0 1-1 1H4z",
    prev: "M6 5v14M18 5L8 12l10 7z",
    next: "M18 5v14M6 5l10 7-10 7z",
    copy: "M9 8h11v13H9zM5 16H3V3h11v2",
    split: "M3 4h18v16H3zM12 5v14",
    box: "M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10",
  };
Object.assign(icons, {
  trail:
    "M22 12a6 6 0 1 1-12 0 6 6 0 1 1 12 0M10 6a6 6 0 0 0 0 12M5 7a6 6 0 0 0 0 10",
  rail: "M3 4h18v16H3zM10 4v16M6 8h1m-1 4h1",
  keys: "M2 5h20v14H2zM6 9h.1m4 0h.1m4 0h.1m4 0h.1M6 12h.1m4 0h.1m4 0h.1m4 0h.1M8 15h8",
  switchVersion: "M3 8h17l-5-5m6 13H4l5 5",
  gridFloor: "M3 16l4-9h10l4 9H3zM5 12h14M11 7l-1 9m3-9 1 9M2 19h20",
  in: "M10 4H6v16h4M20 12H10m4-4-4 4 4 4",
  out: "M14 4h4v16h-4M4 12h10m-4-4 4 4-4 4",
  clear: "M8 5H4v14h4M16 5h4v14h-4M9 9l6 6M15 9l-6 6",
  save: "M5 3h12l4 4v14H3V3zM8 3v6h8V3M8 21v-7h8v7",
  notes: "M4 4h16v13H10l-6 4V4zM8 9h8m-8 4h5",
  history: "M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v6l4 2",
  pin: "M7 3h10l-1 7 3 4v1H5v-1l3-4-1-7M12 15v6",
  trash: "M4 6h16M9 3h6M6 6l1 15h10l1-15M10 10v7m4-7v7",
  tag: "M3 4h9l9 9-8 8-10-10ZM8 8h.1",
  help: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 2.8c-1 .4-1 .8-1 2M12 17h.01",
  refresh: "M20 10a8 8 0 1 0-2 8M20 4v6h-6",
  search: "M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0M15 15l6 6",
  bone: "M14 6a2.8 2.8 0 1 1 5-1 2.8 2.8 0 1 1-1 5l-8 8a2.8 2.8 0 1 1-5 1 2.8 2.8 0 1 1 1-5z",
  one: "M3 4h18v16H3z",
  four: "M3 4h18v16H3zM12 4v16M3 12h18",
  six: "M2 4h20v16H2zM8.6 4v16M15.4 4v16M2 12h20",
  loop: "M6 6h12l-3-3m3 3-3 3M3 15V9q0-3 3-3m12 12H6l3-3m-3 3 3 3m12-12v6q0 3-3 3",
  reset:
    "M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  grip: "M9 5h.2M15 5h.2M9 12h.2M15 12h.2M9 19h.2M15 19h.2",
  add: "M12 5v14M5 12h14",
  close: "M6 6l12 12M6 18L18 6",
  expand: "M4 9V4h5M15 4h5v5M4 15v5h5M20 15v5h-5",
  folder: "M2 19V5h7l2 3h10v3M2 19l4-8h16l-4 8z",
});
const icon = (k) =>
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' +
  icons[k] +
  '" ' +
  (k == "play" ? 'fill="currentColor"' : "") +
  "/></svg>";
document
  .querySelectorAll("[data-i]")
  .forEach((b) => b.insertAdjacentHTML("afterbegin", icon(b.dataset.i)));
let timer;
function toast(t) {
  clearTimeout(timer);
  $("toast").textContent = t;
  timer = setTimeout(() => ($("toast").textContent = ""), 3900);
}
const cv = $("cv"),
  stage = $("stage");
let renderer;
try {
  renderer = new T.WebGLRenderer({
    canvas: cv,
    antialias: true,
    alpha: true,
    powerPreference: "low-power",
  });
} catch (e) {
  toast("请用开启硬件加速的 Chrome 或 Edge 打开");
  throw e;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.25));
renderer.autoClear = false;
const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 120);
const scene = new T.Scene(),
  sun = new T.DirectionalLight(0xfff6ea, 2.85),
  rim = new T.DirectionalLight(0xb8d8ff, 3.5);
sun.position.set(-3, 6, 4);
rim.position.set(1, 3, -4);
scene.add(new T.HemisphereLight(0xeff6ff, 0xa5b7dc, 1.12), sun, rim);

const floor = new T.GridHelper(14, 40, 0x96a3b8, 0x96a3b8);
floor.material.transparent = true;
floor.material.depthWrite = false;
floor.material.opacity = 0.14;
floor.material.onBeforeCompile = (s) => {
  s.vertexShader =
    "varying vec3 local;\n" +
    s.vertexShader.replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\n local=position;",
    );
  s.fragmentShader =
    "varying vec3 local;\n" +
    s.fragmentShader.replace(
      "#include <opaque_fragment>",
      "diffuseColor.a*=1.-smoothstep(0.55,3.3,length(local.xz));\n#include <opaque_fragment>",
    );
};
scene.add(floor);
const c = document.createElement("canvas");
c.width = c.height = 128;
const ctx = c.getContext("2d"),
  g = ctx.createRadialGradient(64, 64, 0, 64, 64, 63);
g.addColorStop(0, "#010613ce");
g.addColorStop(0.45, "#02060b55");
g.addColorStop(1, "#29302900");
ctx.fillStyle = g;
ctx.fillRect(0, 0, 128, 128);
const shadow = new T.Mesh(
  new T.PlaneGeometry(2.1, 1.3),
  new T.MeshBasicMaterial({
    map: new T.CanvasTexture(c),
    transparent: true,
    depthWrite: false,
  }),
);
shadow.rotation.x = -Math.PI / 2;
shadow.position.y = 0.002;
scene.add(shadow);
const angles = {
  angle: [0.99, "斜侧"],
  front: [0, "正面"],
  side: [Math.PI / 2, "侧面"],
  back: [Math.PI, "背面"],
};
const signature = (f) => f.lastModified + "-" + f.size;
class ImportError extends Error {}
function checkContainer(bytes) {
  const data = new DataView(bytes);
  if (bytes.byteLength < 20)
    throw new ImportError("文件不完整，请等待写入完成后再试");
  if (data.getUint32(0, true) !== 0x46546c67 || data.getUint32(4, true) !== 2)
    throw new ImportError("需要 GLB 2.0 文件，请检查是否为 Git LFS 指针");
  if (data.getUint32(8, true) !== bytes.byteLength)
    throw new ImportError("文件长度不符，请等待写入完成或重新导出");
}
const manager = new T.LoadingManager();
manager.setURLModifier((url) => {
  if (!/^(blob:|data:)/i.test(url))
    throw new ImportError("请把所有资源内嵌到 GLB 中再导入");
  return url;
});
const loader = new GLTFLoader(manager);
const fmt = (t) => t.toFixed(2),
  letter = (i) => "ABCDEF"[i],
  el = (tag, cls = "", txt = "") => {
    const x = document.createElement(tag);
    x.className = cls;
    x.textContent = txt;
    return x;
  };
let sources = [],
  slots = Array(6).fill(null),
  focus = 0,
  size = 4,
  solo = false,
  multi = false,
  marked = new Set(),
  drag = null,
  view = "angle",
  yaw = 1.02,
  pitch = 0.14,
  zoom = 1,
  bones = false,
  gridFloor = true,
  trail = false,
  trailStep = 3,
  fps = 30,
  comparison = null,
  soloLink = null,
  raf = 0,
  then = 0,
  busy = false,
  seq = 0,
  refs = [],
  thumbQueue = [],
  thumbTick = 0;
const active = () => slots[focus],
  shown = () => (solo ? [focus] : Array.from({ length: size }, (_, i) => i)),
  current = () =>
    shown()
      .map((i) => slots[i])
      .filter(Boolean);
const master = clockState();
let mode = "single";
const linked = () => mode !== "single";
const control = () => (linked() ? master : active());
const at = (o) => o.time;
const playable = () => current().filter((o) => o.d);
const running = () =>
  linked() ? master.running : current().some((o) => o.running);

function align() {
  if (!linked()) return;
  for (const o of current()) {
    // Animation durations are float32. A typed 0.8 s and a 0.800000012 s
    // tail represent the same frame in the review UI.
    o.time =
      mode === "time"
        ? master.time >= o.d - 1e-6
          ? o.d
          : master.time
        : fraction(master) * o.d;
  }
}
function updateSpan() {
  const visible = current();
  for (const o of slots) if (o && !visible.includes(o)) o.running = false;
  resizeClock(
    master,
    Math.max(0, ...visible.map((o) => o.d)),
    mode === "progress",
  );
  if (linked() && playable().length < 2) {
    const one = playable()[0];
    if (one) one.running = master.running && one.time < one.d;
    master.running = false;
    mode = "single";
  }
  align();
}
function setMode(next) {
  const anchor = active()?.d ? active() : playable()[0];
  if (next === mode || !anchor) return;
  const prior = linked() ? master : anchor;
  const moving = running();
  for (const o of current()) o.running = false;
  // Changing the alignment must not rewind the group to a held short clip.
  if (!linked())
    master.time =
      next === "progress" ? fraction(anchor) * master.d : anchor.time;
  master.running = next !== "single" && moving && master.time < master.d;
  master.rate = prior.rate;
  master.loop = prior.loop;
  mode = next;
  refresh();
}
const actName = (s, i) =>
  s.clips[i]?.name || (s.clips.length ? "动作 " + (i + 1) : "静态模型");
function source(raw, name) {
  const model = raw.scene,
    clips = raw.animations;
  // Three assigns generated names to unnamed clips. Use the same one-based
  // fallback as motionctl list so a review names the exact imported entry.
  const definitions = raw.parser?.json.animations;
  clips.forEach((clip, i) => {
    if (
      definitions &&
      (!definitions[i]?.name || typeof definitions[i].name !== "string")
    )
      clip.name = "";
    if (!Number.isFinite(clip.duration) || clip.duration < 0)
      throw new ImportError("动作时长无效，请检查导出时间");
  });
  model.updateMatrixWorld(true);
  const bounds = new T.Box3().setFromObject(model, true);
  if (
    bounds.isEmpty() ||
    ![...bounds.min, ...bounds.max].every(Number.isFinite)
  )
    throw new ImportError("模型没有可见的有效几何体");
  const extent = bounds.getSize(new T.Vector3()),
    center = bounds.getCenter(new T.Vector3()),
    scale = 1.92 / (Math.max(extent.x, extent.y, extent.z) || 1);
  let hasBones = false;
  model.traverse((x) => {
    if (x.isBone) hasBones = true;
    if (x.isSkinnedMesh) x.frustumCulled = false;
  });
  const s = {
    model,
    name,
    clips,
    scale,
    hasBones,
    center,
    low: bounds.min.y,
    height: (extent.y * scale) / 2,
    id: ++seq,
    rev: 1,
  };
  s.entries = Array.from({ length: Math.max(1, clips.length) }, (_, i) => ({
    s,
    i,
    name: actName(s, i),
    d: clips[i]?.duration || 0,
  }));
  return s;
}
function make(e) {
  const { s, i, name, d } = e,
    model = clone(s.model),
    group = new T.Group(),
    mix = new T.AnimationMixer(model);
  group.add(model);
  group.scale.setScalar(s.scale);
  group.position.set(
    -s.center.x * s.scale,
    -s.low * s.scale,
    -s.center.z * s.scale,
  );
  let act = null;
  if (s.clips[i]) {
    act = mix.clipAction(s.clips[i]);
    act.setLoop(T.LoopOnce, 1);
    act.clampWhenFinished = true;
    act.play();
  }
  const joints = [];
  if (s.hasBones)
    model.traverse((n) => {
      if (n.isBone && n.name.toLowerCase() !== "root") joints.push(n);
    });
  return {
    ...clockState(),
    s,
    e,
    i,
    name,
    d,
    model,
    mix,
    group,
    act,
    draft: null,
    joints,
  };
}
function free(o) {
  if (!o) return;
  review.archive(o);
  o.mix.stopAllAction();
  o.mix.uncacheRoot(o.model);
  o.model.traverse((x) => {
    if (x.isSkinnedMesh) x.skeleton.dispose();
  });
  o.sk?.dispose();
}
function cleanup(s) {
  const mats = new Set(),
    geos = new Set();
  s.model.traverse((x) => {
    if (x.geometry) geos.add(x.geometry);
    if (x.material) [x.material].flat().forEach((m) => mats.add(m));
    if (x.isSkinnedMesh) x.skeleton.dispose();
  });
  geos.forEach((x) => x.dispose());
  mats.forEach((m) => {
    Object.values(m).forEach((x) => {
      if (x?.isTexture) {
        x.dispose();
        x.image?.close?.();
      }
    });
    m.dispose();
  });
}
const trailScene = new T.Scene();
const trailDepth = new T.MeshBasicMaterial({ colorWrite: false });
const trailMaterials = [0x55c4ff, 0xffa561].map(
  (color) =>
    new T.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    }),
);
function sample(o, seconds) {
  if (!o.act) return;
  o.act.paused = false;
  o.act.enabled = true;
  o.act.time = seconds;
  o.mix.update(0);
}
function trailPoses(o) {
  if (!trail || !o?.d || o !== active() || control()?.running) return [];
  const dt = trailStep / fps;
  return [o.time - dt, o.time + dt].map((t) =>
    t < -1e-6 || t > o.d + 1e-6 ? null : clamp(t, 0, o.d),
  );
}
// Reuse the selected rig and the current camera. Separate render passes let
// the opaque current pose stay readable while the two neighboring poses are
// actual animation samples, with no cloned materials or depth in other cells.
function renderTrail(o) {
  const poses = trailPoses(o);
  if (!poses.length) return;
  trailScene.add(o.group);
  try {
    poses.forEach((t, i) => {
      if (t === null) return;
      sample(o, t);
      // A depth prepass paints the silhouette once even where limbs overlap.
      trailScene.overrideMaterial = trailDepth;
      renderer.render(trailScene, camera);
      trailScene.overrideMaterial = trailMaterials[i];
      renderer.render(trailScene, camera);
      renderer.clearDepth();
    });
  } finally {
    trailScene.remove(o.group);
    sample(o, o.time);
  }
}
const subjectBounds = new T.Box3(),
  point = new T.Vector3();
function extendBounds(o) {
  o.group.updateMatrixWorld(true);
  if (o.joints.length) {
    for (const joint of o.joints)
      subjectBounds.expandByPoint(
        point.setFromMatrixPosition(joint.matrixWorld),
      );
  } else {
    // Props animated via node transforms can also travel far from bind pose.
    subjectBounds.expandByObject(o.group);
  }
}
function renderOne(o, u, x, y, w, h, small = false) {
  subjectBounds.makeEmpty();
  if (!small)
    for (const t of trailPoses(o)) {
      if (t === null) continue;
      sample(o, t);
      extendBounds(o);
    }
  sample(o, u * o.d);
  const aspect = w / h,
    height = Math.max(o.s.height * 2.9, 2.45) * (!small && h < 210 ? 1.07 : 1),
    width = 2.7;
  let center = o.s.height;
  let tx = 0,
    tz = 0;
  if (o.joints.length || o.act) {
    extendBounds(o);
    const b = subjectBounds,
      mid = b.getCenter(point);
    const upper = height * (o.joints.length ? 0.28 : 0.39);
    center = Math.max(
      b.max.y - upper,
      Math.min(center, b.min.y + height * 0.35),
    );
    // Compact rows share the top of the image with the clip title. Leave
    // room for hands beyond the last joint, without hiding planted feet.
    if (!small && h < 210 && o.joints.length)
      center = Math.max(
        center,
        Math.min(b.max.y - height * 0.21, b.min.y + height * 0.29),
      );
    if (small) center = mid.y;
    const follow = (x) => (Math.abs(x) > 0.39 ? x - Math.sign(x) * 0.39 : 0);
    tx = follow(mid.x);
    tz = follow(mid.z);
  }
  shadow.position.x = tx;
  shadow.position.z = tz;
  floor.position.x = Math.round(tx / 0.35) * 0.35;
  floor.position.z = Math.round(tz / 0.35) * 0.35;
  const sc = small
    ? Math.max(height * 0.9, width * 0.88)
    : Math.max(height, width / aspect) / zoom;
  camera.left = (-sc * aspect) / 2;
  camera.right = -camera.left;
  camera.top = sc / 2;
  camera.bottom = -camera.top;
  camera.updateProjectionMatrix();
  const a = small ? 1.04 : yaw,
    p = small ? 0.1 : pitch;
  camera.position.set(
    tx + 9 * Math.sin(a) * Math.cos(p),
    9 * Math.sin(p) + center,
    tz + 9 * Math.cos(a) * Math.cos(p),
  );
  camera.lookAt(tx, center, tz);
  renderer.setViewport(x, y, w, h);
  renderer.setScissor(x, y, w, h);
  floor.visible = gridFloor && !small;
  shadow.visible = !small;
  if (bones && !small && o.s.hasBones && !o.sk) {
    o.sk = new T.SkeletonHelper(o.model);
    o.sk.material.depthTest = false;
    o.sk.renderOrder = 9;
    o.sk.material.vertexColors = false;
    o.sk.material.color.set(0x7ab820);
  }
  if (!small) renderTrail(o);
  scene.add(o.group);
  if (!small && bones && o.sk) scene.add(o.sk);
  renderer.render(scene, camera);
  scene.remove(o.group);
  if (o.sk) scene.remove(o.sk);
}
function draw() {
  if (document.hidden) return;
  renderer.setScissorTest(false);
  renderer.clear();
  renderer.setScissorTest(true);
  for (const r of refs) {
    const o = slots[r.i];
    if (!o) continue;
    const t = at(o);
    renderOne(o, o.d ? t / o.d : 0, ...r.rect);
    const hold = mode === "time" && o.d && t === o.d && o.d < master.d;
    r.cell.classList.toggle("holding", !!hold);
    const rate = linked()
      ? master.rate * (mode === "progress" ? o.d / master.d : 1)
      : o.rate;
    const on = linked() ? master.running : o.running;
    r.cell.classList.toggle("running", on && !hold && !!o.d);
    r.cell.style.setProperty("--played", fraction(o) * 100 + "%");
    const label = !o.d
      ? ""
      : hold
        ? "尾帧"
        : rate !== 1
          ? (rate < 0.005 ? "<0.005" : Number(rate.toFixed(3))) + "×"
          : "";
    if (r.rate.textContent !== (label ? label + " · " : ""))
      r.rate.textContent = label ? label + " · " : "";
    const readout = o.d ? fmt(t) + " / " + fmt(o.d) + " s" : "静态";
    if (r.readout.textContent !== readout) r.readout.textContent = readout;
    if (r.scrub) r.scrub.value = fraction(o) * 10000;
    if (r.legend) {
      const poses = trailPoses(o);
      r.legend.hidden = !poses.some((t) => t != null);
      if (!r.legend.hidden)
        for (let i = 0; i < 2; i++) {
          const mark = r.legend.children[i];
          mark.hidden = poses[i] == null;
          mark.textContent = (i ? "后" : "前") + trailStep + " 帧";
        }
    }
    if (r.button) {
      const label = (on && !hold ? "暂停" : "播放") + letter(r.i) + " 格";
      r.button.title = label;
      r.button.setAttribute("aria-label", label);
      if (r.button.dataset.label !== label) {
        r.button.dataset.label = label;
        r.button.innerHTML = icon(on && !hold ? "pause" : "play");
      }
    }
  }
  const c = control(),
    pos = timelinePosition(c),
    o = active();
  $("bar").value = pos * 10000;
  $("bar").style.setProperty("--progress", 100 * pos + "%");
  const value = fmt(c?.time || 0),
    end = " / " + fmt(c?.d || 0) + " s";
  const time = $("time");
  if (time.firstElementChild.textContent !== value)
    time.firstElementChild.textContent = value;
  if (time.lastElementChild.textContent !== end)
    time.lastElementChild.textContent = end;
  if (document.activeElement !== $("frame"))
    $("frame").value = frame(c?.time || 0, fps, c?.d);
  $("target").title = o ? o.name + "  " + fmt(o.time) + " s" : "未选择";
  const on = !!c?.running;
  if ($("play").dataset.on !== String(on)) {
    $("play").dataset.on = String(on);
    $("play").innerHTML = icon(on ? "pause" : "play");
  }
  const scope = linked()
    ? "联动 " + playable().length + " 格"
    : letter(focus) + " 格";
  const moving = refs
    .filter((r) => r.cell.classList.contains("running"))
    .map((r) => letter(r.i));
  const scopeLabel = linked()
    ? scope
    : moving.length
      ? moving.join(" ") + " 播放中"
      : "独立播放";
  if ($("scope").textContent !== scopeLabel)
    $("scope").textContent = scopeLabel;
  const localTime = $("focusTime");
  localTime.hidden = !linked() || !o?.d;
  $("hint").hidden = linked();
  if (!localTime.hidden) {
    const text =
      letter(focus) +
      " 格　" +
      fmt(o.time) +
      " s · F" +
      frame(o.time, fps, o.d);
    if (localTime.textContent !== text) localTime.textContent = text;
  }
  $("play").title = (on ? "暂停" : "播放") + scope + "（空格）";
  $("play").setAttribute("aria-label", $("play").title);
  $("bar").setAttribute(
    "aria-valuetext",
    scope + " " + fmt(c?.time || 0) + " 秒",
  );
  const all = running() ? "全部暂停" : "全部播放";
  if ($("all").textContent !== all) $("all").textContent = all;
  $("all").disabled = !master.d;
  $("all").hidden = linked() || playable().length < 2;
  const description = !c?.d
    ? o
      ? "静态模型"
      : "选择动作开始评审"
    : (mode === "time"
        ? "同秒对齐 · 短动作停在尾帧"
        : mode === "progress"
          ? "等比变速 · 与最长动作同步结束"
          : "空格控制 " + letter(focus) + " 格") +
      " · " +
      (c.loop ? "循环" : "单次");
  if ($("policy").textContent !== description)
    $("policy").textContent = description;
}
function tick(now) {
  if (document.hidden) {
    raf = 0;
    return;
  }
  const dt = (now - then) / 1000;
  if (dt >= 1 / 60 - 0.001) {
    then = now;
    if (linked()) {
      advance(master, dt);
      align();
    } else for (const o of current()) advance(o, dt);
    draw();
  }
  raf = running() ? requestAnimationFrame(tick) : 0;
}
function schedule() {
  if (!running() || document.hidden) {
    cancelAnimationFrame(raf);
    raf = 0;
  } else if (!raf) {
    then = performance.now();
    raf = requestAnimationFrame(tick);
  }
}
function play(on) {
  toggle(control(), on);
  align();
  schedule();
  draw();
}
function seek(p) {
  const c = control();
  if (!c?.d) return;
  c.time = clamp(p, 0, 1) * c.d;
  play(false);
}
function measure() {
  const a = stage.getBoundingClientRect();
  if (!a.width || !a.height) return;
  // Keep measurements in CSS pixels. Three.js applies the screen ratio once.
  const ratio = Math.min(window.devicePixelRatio || 1, 1.25);
  if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
  const resolution = renderer.getSize(new T.Vector2());
  if (resolution.x !== a.width || resolution.y !== a.height)
    renderer.setSize(a.width, a.height, false);
  refs.forEach((r) => {
    const b = r.cell.getBoundingClientRect();
    r.rect = [b.x - a.x, a.bottom - b.bottom, b.width, b.height];
  });
  updateTimeline();
  draw();
}
new ResizeObserver(measure).observe(stage);
function watchScale() {
  const change = matchMedia(
    "(resolution: " + window.devicePixelRatio + "dppx)",
  );
  change.addEventListener(
    "change",
    () => {
      measure();
      watchScale();
    },
    { once: true },
  );
}
watchScale();
function thumbnail(e, thumb) {
  const o = make(e),
    res = 96,
    sz = res / renderer.getPixelRatio();
  renderer.setScissorTest(true);
  renderer.setScissor(0, 0, sz, sz);
  renderer.clear();
  renderOne(o, 0.25, 0, 0, sz, sz, true);
  const ctx = thumb.getContext("2d");
  ctx.drawImage(cv, 0, cv.height - res, res, res, 0, 0, 96, 96);
  free(o);
}
function pump() {
  thumbTick = 0;
  if (document.hidden) return;
  let n = 0;
  while (n < 2 && thumbQueue.length) {
    const b = thumbQueue.shift();
    if (!b.isConnected || !b.visible || b.done) continue;
    try {
      thumbnail(b.e, b);
      b.done = true;
    } catch (err) {
      console.warn(err);
    }
    n++;
  }
  if (n) draw();
  if (thumbQueue.length) thumbTick = requestAnimationFrame(pump);
}
const lazy = new IntersectionObserver(
  (entries) => {
    for (const en of entries) {
      const b = en.target;
      b.visible = en.isIntersecting;
      if (b.visible && !b.done) thumbQueue.push(b);
    }
    if (thumbQueue.length && !thumbTick)
      thumbTick = requestAnimationFrame(pump);
  },
  { root: $("list") },
);
let rows = [];
function list() {
  const list = $("list"),
    q = $("search").value.trim().toLowerCase(),
    before = list.scrollTop;
  rows = [];
  lazy.disconnect();
  thumbQueue = [];
  list.replaceChildren();
  for (const s of sources) {
    const entries = s.entries.filter((e) =>
      [e.name, s.name, ...e.tags].join(" ").toLowerCase().includes(q),
    );
    if (!entries.length) continue;
    const src = el("div", "src"),
      name = el("span", "flex cut", s.name + "  ·  V" + s.rev);
    name.title = name.textContent;
    src.append(name);
    const rm = el("button");
    rm.innerHTML = icon("close");
    rm.title = "从本页移除文件";
    rm.onclick = () => removeSource(s);
    src.append(rm);
    list.append(src);
    for (const e of entries) {
      const b = el("div", "librow");
      b.tabIndex = 0;
      b.setAttribute("role", "button");
      b.draggable = true;
      b.title = [e.name, ...e.tags, "拖入画面"].join(" · ");
      b.setAttribute("aria-label", e.name + " · " + fmt(e.d) + " 秒");
      const thumb = el("canvas", "thumb");
      thumb.width = thumb.height = 96;
      thumb.e = e;
      lazy.observe(thumb);
      const info = el("div", "flex");
      info.append(
        el("b", "cut", e.name),
        el(
          "small",
          "",
          [e.d ? fmt(e.d) + " 秒" : "静态模型", ...e.tags].join(" · "),
        ),
      );
      const grip = el("div", "grip");
      grip.innerHTML = icon("grip");
      const mark = el("span", "mark"),
        check = el("input", "many");
      check.type = "checkbox";
      check.tabIndex = -1;
      b.append(thumb, info, mark, grip, check);
      b.onclick = () => {
        if (multi) {
          if (marked.has(e)) marked.delete(e);
          else if (marked.size < 6) marked.add(e);
          else return toast("一次最多选 6 个动作");
          updateRows();
        } else put([e], focus, true);
      };
      b.onkeydown = (ev) => {
        if (ev.key === "Enter") {
          ev.preventDefault();
          b.click();
        }
      };
      b.ondragstart = (ev) =>
        startDrag(ev, { entries: multi && marked.has(e) ? [...marked] : [e] });
      b.ondragend = endDrag;
      rows.push({ b, e, grip, mark, check });
      list.append(b);
    }
  }
  $("count").textContent = rows.length;
  $("clearSearch").hidden = !$("search").value;
  $("searchKey").hidden = !!$("search").value;
  $("statusText").textContent = sources.length
    ? sources.length + " 个文件 · 本地预览"
    : "本地工作台";
  if (!rows.length)
    list.append(
      el(
        "div",
        "minor",
        sources.length
          ? "没有找到匹配的动作"
          : "导入后，可在这里搜索动作、管理标签和多选对比。",
      ),
    );
  $("multi").disabled = $("search").disabled = !sources.length;
  list.scrollTop = before;
  updateRows();
}
function updateRows() {
  const map = new Map();
  for (const i of shown())
    if (slots[i]) {
      const e = slots[i].e;
      map.set(e, (map.get(e) || "") + letter(i));
    }
  for (const { b, e, mark, grip, check } of rows) {
    b.classList.toggle("chosen", multi ? marked.has(e) : active()?.e === e);
    mark.hidden = multi || !map.has(e);
    if (!mark.hidden) mark.textContent = map.get(e);
    b.classList.toggle(
      "annotated",
      e.s.notes?.some((n) => n.clip === e.i) || false,
    );
    b.setAttribute("aria-pressed", String(b.classList.contains("chosen")));
    check.hidden = !multi;
    grip.hidden = multi;
    check.checked = marked.has(e);
  }
  $("multi").textContent = multi ? "取消" : "多选";
  $("multi").classList.toggle("active", multi);
  $("place").hidden = !multi;
  $("place").textContent = "加入对比  (" + marked.size + "/6)";
  $("place").disabled = !marked.size;
}
function endDrag() {
  stage.classList.remove("dropping");
  drag = null;
  document.querySelectorAll(".over").forEach((c) => c.classList.remove("over"));
}
function startDrag(ev, d) {
  drag = d;
  ev.dataTransfer.effectAllowed = d.entries ? "copy" : "move";
  ev.dataTransfer.setData(
    "text/plain",
    d.entries ? d.entries.map((e) => e.name).join(", ") : letter(d.i),
  );
}
function put(entries, index, autoplay = false) {
  if (!entries.length) return;
  if (comparison) {
    exitComparison(false);
    index = focus;
  }
  if (entries.length > 1 || active()?.e !== entries[0]) soloLink = null;
  if (entries.length > 1) solo = false;
  if (entries.length > size)
    size = entries.length <= 2 ? 2 : entries.length <= 4 ? 4 : 6;
  for (let j = 0; j < Math.min(entries.length, size); j++) {
    const i = (index + j) % size;
    if (slots[i]?.e !== entries[j]) {
      free(slots[i]);
      slots[i] = make(entries[j]);
    }
  }
  focus = index;
  marked.clear();
  multi = false;
  endDrag();
  refresh();
  if (autoplay && !linked()) play(true);
}
function swap(a, b) {
  if (a !== b) [slots[a], slots[b]] = [slots[b], slots[a]];
  focus = b;
  endDrag();
  refresh();
}
function soloView(on) {
  if (on === solo) return;
  if (on && linked()) {
    soloLink = {
      mode,
      clock: { ...master },
      entry: active()?.e,
      at: active()?.time,
    };
    if (active()?.d)
      active().running = master.running && active().time < active().d;
    mode = "single";
    master.running = false;
  } else if (!on && soloLink) {
    const s = soloLink;
    soloLink = null;
    if (active()?.e === s.entry) {
      mode = s.mode;
      Object.assign(master, s.clock);
      const o = active();
      if (o.time !== s.at)
        master.time = positionFor(mode, o, master, o.time) * master.d;
      master.running = o.running;
      o.running = false;
    }
  }
  solo = on;
}
function resize(n) {
  if (comparison && n > 2) exitComparison(false);
  if (n === 1) {
    if (!active()) focus = slots.findIndex((x) => !!x);
    if (focus < 0) focus = 0;
    soloView(true);
  } else {
    soloView(false);
    size = n;
    if (focus >= n) focus = 0;
  }
  refresh();
}
function expand(i) {
  if (!slots[i]) return;
  focus = i;
  soloView(!solo);
  refresh();
}
function actions(cell, i) {
  const div = el("div", "actions");
  for (const [key, desc, fn] of [
    ["expand", solo ? "返回对比" : "单独查看", () => expand(i)],
    [
      "close",
      comparison ? "返回工作台" : "移出画面",
      () => {
        if (comparison) return exitComparison();
        soloLink = null;
        free(slots[i]);
        slots[i] = null;
        if (solo) solo = false;
        if (!active()) focus = shown().find((k) => slots[k]) ?? i;
        refresh();
      },
    ],
  ]) {
    const b = el("button");
    b.innerHTML = icon(key);
    b.title = desc;
    b.onclick = (ev) => {
      ev.stopPropagation();
      fn();
    };
    div.append(b);
  }
  cell.append(div);
}
function refresh() {
  updateSpan();
  $("tiles").replaceChildren();
  $("backdrops").replaceChildren();
  refs = [];
  const n = solo ? 1 : size;
  stage.classList.toggle("vacant", !sources.length);
  $("welcome").hidden = !!sources.length;
  stage.classList.toggle("comparing", !!comparison);
  stage.style.setProperty("--cols", n === 6 ? 3 : n === 1 ? 1 : 2);
  stage.style.setProperty("--rows", n > 2 ? 2 : 1);
  for (const i of shown()) {
    const o = slots[i],
      cell = el("div", "cell" + (!o ? " empty" : ""));
    cell.dataset.slot = i;
    const bg = el("div", "backdrop" + (!o ? " empty" : ""));
    $("backdrops").append(bg);
    const clock = el("span", "timing"),
      rate = el("span", "effectiveRate"),
      readout = el("span", "readout"),
      header = el("div", "cellTop"),
      handle = el("div", "handle");
    handle.append(el("span", "badge", letter(i)));
    if (o) {
      const name = el("div", "cut", o.name);
      cell.setAttribute("role", "group");
      cell.setAttribute(
        "aria-label",
        letter(i) + " 格 · " + o.name + " · V" + o.s.rev,
      );
      if (comparison)
        handle.append(
          el("span", "revision", (i === 0 ? "上版" : "新版") + " V" + o.s.rev),
        );
      handle.append(name);
      handle.title = "拖动交换位置 · " + o.name;
      handle.draggable = !comparison;
      handle.ondragstart = (ev) => startDrag(ev, { i });
      handle.ondragend = endDrag;
    }
    header.append(handle, el("div", "flex"));
    cell.append(header);
    if (o) {
      actions(header, i);
      const bottom = el("div", "bottom"),
        src = el("span", "cut", o.s.name + " · V" + o.s.rev);
      src.title = src.textContent;
      if (o.d && !linked()) {
        const b = el("button", "cellPlay");
        b.onclick = () => {
          focus = i;
          selection();
          play(!o.running);
        };
        bottom.append(b);
      }
      clock.append(rate, readout);
      bottom.append(src, el("div", "flex"), clock);
      cell.append(bottom);
      if (o.d) {
        const legend = el("div", "trailLegend");
        legend.hidden = true;
        legend.append(el("span", "past"), el("span", "future"));
        cell.append(legend);
        const scrub = el("input", "cellBar");
        scrub.type = "range";
        scrub.max = 10000;
        scrub.title =
          letter(i) +
          " 格进度" +
          (linked() ? " · 同步定位所有格" : " · 只定位此格");
        scrub.setAttribute("aria-label", scrub.title);
        const choose = () => {
          if (focus !== i) {
            focus = i;
            selection();
          }
        };
        scrub.onfocus = () => {
          if (focus !== i) {
            choose();
            draw();
          }
        };
        scrub.onpointerdown = () => {
          choose();
          play(false);
        };
        scrub.oninput = () => {
          choose();
          seek(
            positionFor(
              mode,
              o,
              control(),
              (o.d * Number(scrub.value)) / 10000,
            ),
          );
        };
        cell.append(scrub);
      }
    } else {
      const plus = el("div", "drop");
      plus.innerHTML =
        icon("add") +
        (sources.length
          ? "<span>拖入动作</span>"
          : "<span>拖入 GLB 文件</span>");
      cell.append(plus);
    }
    cell.ondragover = (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      ev.dataTransfer.dropEffect = drag?.i != null ? "move" : "copy";
      cell.classList.add("over");
    };
    cell.ondragleave = (ev) => {
      if (!cell.contains(ev.relatedTarget)) cell.classList.remove("over");
    };
    cell.ondrop = (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      const data = drag;
      endDrag();
      if (data?.entries) return put(data.entries, i);
      if (data?.i != null) return swap(data.i, i);
      dropFiles(ev, i);
    };
    cell.ondblclick = (ev) => {
      if (!ev.target.closest("button,input")) expand(i);
    };
    cell.onpointerdown = (ev) => {
      if (ev.target.closest("button,input") || ev.button !== 0) return;
      if (focus !== i) {
        focus = i;
        selection();
        draw();
      }
      if (!o || ev.target.closest(".handle")) return;
      cell.setPointerCapture(ev.pointerId);
      let x = ev.clientX,
        y = ev.clientY;
      cell.onpointermove = (e) => {
        if (!cell.hasPointerCapture(e.pointerId)) return;
        yaw -= (e.clientX - x) * 0.012;
        pitch = Math.max(
          -1.38,
          Math.min(1.38, pitch + (e.clientY - y) * 0.008),
        );
        x = e.clientX;
        y = e.clientY;
        view = "";
        cameraUI();
        draw();
      };
    };
    cell.onwheel = (ev) => {
      ev.preventDefault();
      if (!o) return;
      zoom = Math.max(0.2, Math.min(7, zoom * Math.exp(-ev.deltaY * 0.0017)));
      cameraUI();
      draw();
    };
    $("tiles").append(cell);
    refs.push({
      i,
      cell,
      rate,
      readout,
      button: cell.querySelector(".cellPlay"),
      scrub: cell.querySelector(".cellBar"),
      legend: cell.querySelector(".trailLegend"),
    });
  }
  selection();
  measure();
  schedule();
}
function cameraUI() {
  for (const k in angles) $(k).classList.toggle("active", view === k);
  $("bones").classList.toggle("active", bones);
  $("bones").setAttribute("aria-pressed", String(bones));
  $("gridFloor").setAttribute("aria-pressed", String(gridFloor));
  $("trail").disabled = !active()?.d;
  $("trail").setAttribute("aria-pressed", String(trail));
  $("trailStep").hidden = !trail || !active()?.d;
  $("trailStep").value = String(trailStep);
  $("cameraInfo").textContent =
    (view ? "" : "自定义 · ") + Math.round(zoom * 100) + "%";
  for (const button of document.querySelectorAll(".tabs button"))
    button.setAttribute(
      "aria-pressed",
      String(button.classList.contains("active")),
    );
  const c = control();
  $("loop").classList.toggle("active", !!c?.loop);
  $("loop").setAttribute("aria-pressed", String(!!c?.loop));
  $("loop").title = c?.loop
    ? "循环播放中，点击改为单次"
    : "单次播放，点击开启循环";
  $("speed").value =
    c?.rate === 0.25 ? ".25" : c?.rate === 0.5 ? ".5" : String(c?.rate || 1);
}
function selection() {
  const o = active();
  for (const r of refs) r.cell.classList.toggle("selected", r.i === focus);
  $("tagButton").disabled = !o;
  $("tagButton").classList.toggle("active", !!o?.e.tags.length);
  $("target").textContent = o?.name || "空位";
  $("letter").textContent = letter(focus);
  review.sync();
  const newer = o && sources.find((s) => s.prev === o.s);
  $("newVer").hidden = !o || !!newer;
  $("compare").hidden = !comparison && !o?.s.prev && !newer;
  $("compare").querySelector("span").textContent = comparison
    ? "返回工作台"
    : newer
      ? "对比新版"
      : "对比上版";
  $("switchVersion").hidden = !o || !!comparison || (!o.s.prev && !newer);
  $("switchVersion").querySelector("span").textContent = newer
    ? "切到 V" + newer.rev
    : "切到 V" + o?.s.prev?.rev;
  $("switchVersion").title = "切换本格版本（V）";
  $("compare").title =
    (comparison ? "返回工作台" : "左右对比版本") + "（Shift + V）";
  $("watchLabel").hidden = !sources.some((s) => s.handle || s.nativeWatch);
  for (const b of document.querySelectorAll("[data-grid]"))
    b.classList.toggle("active", +b.dataset.grid === (solo ? 1 : size));
  for (const id of [
    "prev",
    "next",
    "play",
    "bar",
    "speed",
    "loop",
    "fps",
    "frame",
    "markIn",
    "markOut",
  ])
    $(id).disabled = !control()?.d;
  $("sync").disabled = playable().length < 2;
  $("sync").options[0].textContent = letter(focus) + " 格 · 独立";
  $("sync").value = mode;
  $("time").title = linked()
    ? "联动总时间 · 取最长动作时长"
    : letter(focus) + " 格时间";
  $("frame").setAttribute(
    "aria-label",
    linked() ? "跳转到联动时间轴帧号" : "跳转到帧",
  );
  $("bones").disabled = !current().some((x) => x.s.hasBones);
  cameraUI();
  updateTimeline();
  updateRows();
}
for (const k in angles)
  $(k).onclick = () => {
    view = k;
    [yaw] = angles[k];
    pitch = k === "angle" ? 0.14 : 0.025;
    zoom = 1;
    cameraUI();
    draw();
  };
$("trail").onclick = () => {
  trail = !trail;
  if (trail) play(false);
  cameraUI();
  draw();
};
$("trailStep").onchange = () => {
  trailStep = Number($("trailStep").value);
  play(false);
  $("trailStep").blur();
};
$("gridFloor").onclick = () => {
  gridFloor = !gridFloor;
  cameraUI();
  draw();
};
$("reset").onclick = () => $("angle").click();
$("loop").onclick = () => {
  control().loop = !control().loop;
  cameraUI();
  draw();
};
$("bones").onclick = () => {
  bones = !bones;
  cameraUI();
  draw();
};
const {
  update: updateTimeline,
  position: timelinePosition,
  step,
  jumpToMark,
} = createTimeline({
  state: () => ({
    c: control(),
    active: active(),
    mode,
    fps,
    letter: letter(focus),
    items: shown().map((i) => ({ letter: letter(i), duration: slots[i]?.d })),
  }),
  seek,
  pause: () => play(false),
  setFps: (value) => {
    fps = value;
    draw();
  },
  openNote: (n) => review.open(n),
  toast,
  el,
});
$("play").onclick = () => play(!control().running);
$("all").onclick = () => {
  const on = !running();
  if (linked()) return play(on);
  for (const o of playable()) toggle(o, on);
  schedule();
  draw();
};
$("speed").onchange = () => {
  control().rate = Number($("speed").value);
  draw();
  $("speed").blur();
};
$("sync").onchange = () => {
  setMode($("sync").value);
  $("sync").blur();
};
$("search").oninput = list;
$("clearSearch").onclick = () => {
  $("search").value = "";
  list();
  $("search").focus();
};
$("search").onkeydown = (ev) => {
  if (ev.isComposing) return;
  if (ev.key === "Escape") {
    if ($("search").value) $("clearSearch").click();
    else $("search").blur();
  }
  if (ev.key === "Enter" && rows.length) {
    rows[0].b.click();
    $("search").blur();
  }
};
$("railToggle").onclick = () => {
  const hidden = document.body.classList.toggle("noRail");
  $("railToggle").setAttribute("aria-expanded", String(!hidden));
  $("railToggle").title = (hidden ? "展开" : "收起") + "动作库（\\）";
};
$("keys").onclick = () => $("help").click();
$("welcomeOpen").onclick = () => pick();
$("multi").onclick = () => {
  multi = !multi;
  marked.clear();
  updateRows();
};
$("place").onclick = () => put([...marked], 0, true);
document
  .querySelectorAll("[data-grid]")
  .forEach((b) => (b.onclick = () => resize(+b.dataset.grid)));
const review = createReview({
  active,
  sources: () => sources,
  slots: allSlots,
  reviewTime: (o, n) => {
    const c = control();
    if (!o.d) return 0;
    return n ? notePosition(mode, o, c, n) * c.d : c.time;
  },
  snapshot: (o) => ({
    id: crypto.randomUUID(),
    asset: o.s.asset,
    clip: o.i,
    name: o.name,
    file: o.s.name,
    rev: o.s.rev,
    slot: letter(focus),
    time: o.time,
    duration: o.d,
    fps,
    group:
      linked() && o.d ? { mode, time: master.time, duration: master.d } : null,
    view,
    angle: angles[view]?.[1] || "自定义",
    yaw,
    pitch,
    zoom,
    bones,
    gridFloor,
    trail,
    trailStep,
  }),
  pause: () => play(false),
  jump: restoreNote,
  changed: () => {
    updateRows();
    updateTimeline();
  },
  toast,
  el,
  icon,
});
$("help").onclick = () => {
  play(false);
  $("helpDlg").showModal();
};
$("hideHelp").onclick = () => $("helpDlg").close();
document.addEventListener("keydown", (e) => {
  if (
    document.querySelector("dialog[open]") ||
    e.target.matches("input:not([type=range]),textarea,select") ||
    e.metaKey ||
    e.ctrlKey ||
    e.altKey
  )
    return;
  if (e.isComposing) return;
  if (e.key === "Escape") {
    if (solo) return resize(size);
    if (comparison) return exitComparison();
    if (multi) return $("multi").click();
  }
  if (e.key === "?") return $("help").click();
  if (e.code === "BracketLeft" || e.code === "BracketRight") {
    e.preventDefault();
    return review.navigate(e.code === "BracketLeft" ? -1 : 1);
  }
  if (e.shiftKey && ["KeyI", "KeyO"].includes(e.code)) {
    e.preventDefault();
    return jumpToMark(e.code === "KeyI" ? "start" : "end");
  }
  if (e.code === "Slash" && sources.length) {
    e.preventDefault();
    if (document.body.classList.contains("noRail")) $("railToggle").click();
    $("search").focus();
    $("search").select();
    return;
  }
  if (e.code === "KeyL" && !$("sync").disabled) {
    e.preventDefault();
    if (!e.repeat)
      setMode({ single: "time", time: "progress", progress: "single" }[mode]);
    return;
  }
  if (e.code === "KeyV") {
    const button = $(e.shiftKey ? "compare" : "switchVersion");
    if (!button.hidden && !e.repeat && !busy) button.click();
    return;
  }
  const shortcut = {
    KeyI: "markIn",
    KeyO: "markOut",
    KeyX: "clearRange",
    KeyG: "trail",
    KeyZ: "detail",
    Backslash: "railToggle",
  }[e.code];
  if (shortcut || e.code === "KeyN") {
    e.preventDefault();
    if (!e.repeat) shortcut ? $(shortcut).click() : review.start();
    return;
  }
  const number = Number(e.key) - 1;
  if (shown().includes(number)) {
    e.preventDefault();
    focus = number;
    selection();
    draw();
    return;
  }
  if (e.shiftKey && (e.code === "ArrowLeft" || e.code === "ArrowRight")) {
    e.preventDefault();
    return step(e.code === "ArrowLeft" ? -10 : 10);
  }
  if (e.code === "Space" && e.shiftKey) {
    e.preventDefault();
    if (!e.repeat) $("all").click();
    return;
  }
  if (e.code === "Home" || e.code === "End") {
    e.preventDefault();
    seek(e.code === "Home" ? 0 : 1);
    return;
  }
  const k = { Space: "play", ArrowRight: "next", ArrowLeft: "prev" }[e.code];
  if (k) {
    e.preventDefault();
    if (!e.repeat || k !== "play") $(k).click();
  }
});
document.onvisibilitychange = () => {
  schedule();
  draw();
  if (!document.hidden && !thumbTick && thumbQueue.length)
    thumbTick = requestAnimationFrame(pump);
};
function removeSource(s) {
  if (busy) return;
  if (comparison) exitComparison(false);
  soloLink = null;
  for (let i = 0; i < 6; i++)
    if (slots[i]?.s === s) {
      free(slots[i]);
      slots[i] = null;
    }
  sources = sources.filter((x) => x !== s);
  if (!sources.length) {
    multi = false;
    $("search").value = "";
  }
  for (const x of sources) if (x.prev === s) x.prev = null;
  for (const e of s.entries) marked.delete(e);
  cleanup(s);
  if (!active() && solo) solo = false;
  focus = active() ? focus : (shown().find((i) => slots[i]) ?? 0);
  list();
  refresh();
}
function match(s, o) {
  // Preserve ordinal identity for duplicate names, never substitute the first
  // match for every preview of a duplicated animation.
  const matches = s.entries.filter((e) => e.name === o.name);
  const original = o.s.entries.filter((e) => e.name === o.name);
  if (matches.length !== original.length) return null;
  return matches[original.indexOf(o.e)];
}
function allSlots() {
  return [...new Set([...slots, ...(comparison?.slots || [])].filter(Boolean))];
}
function updateError(s, old) {
  if (!sources.includes(old) || sources.some((item) => item.prev === old))
    return "请选中新版后再更新";
  const missing = allSlots().find((o) => o?.s === old && !match(s, o));
  if (!missing) return "";
  return s.entries.some((e) => e.name === missing.name)
    ? "新版中「" + missing.name + "」的同名动作数量已变，已保留原版"
    : "新版缺少动作「" + missing.name + "」，已保留原版";
}
function replaceClip(o, e) {
  const next = make(e);
  const temp = { d: o.d, time: o.time, start: o.start, end: o.end };
  resizeClock(temp, next.d, true);
  Object.assign(next, temp);
  next.running = o.running && !!next.d;
  next.rate = o.rate;
  next.loop = o.loop;
  return next;
}
function version(n, old) {
  const older = old.prev;
  old.handle = null;
  old.nativeWatch = false;
  old.prev = null;
  n.prev = old;
  n.rev = old.rev + 1;
  const replacements = new Map();
  for (const o of allSlots()) {
    const s = o.s === old ? n : older && o.s === older ? old : null;
    if (!s) continue;
    const e = match(s, o);
    replacements.set(o, e ? replaceClip(o, e) : null);
    free(o);
  }
  for (const group of [slots, comparison?.slots]) {
    if (!group) continue;
    for (let i = 0; i < group.length; i++) {
      if (replacements.has(group[i])) group[i] = replacements.get(group[i]);
    }
  }
  soloLink = null;
  if (older) {
    sources = sources.filter((s) => s !== older);
    cleanup(older);
  }
}
function otherVersion(o) {
  const source = o?.s;
  const other = source?.prev || sources.find((s) => s.prev === source);
  return other && match(other, o);
}
function enterComparison() {
  if (comparison) return;
  const o = active(),
    e = otherVersion(o);
  if (!e) return toast("另一版没有对应的同名动作");
  const other = replaceClip(o, e);
  const pair = o.s.prev ? [other, o] : [o, other];
  // Retain the original six slots, including hidden ones. The selected
  // instance is shared with the pair so its edits survive the return trip.
  comparison = {
    slots,
    focus,
    size,
    solo,
    mode,
    soloLink,
    clock: { ...master },
    position: fraction(o),
  };
  for (const item of allSlots()) item.running = false;
  other.running = false;
  slots = [...pair, null, null, null, null];
  solo = false;
  soloLink = null;
  size = 2;
  focus = 1;
  mode = o.d && other.d ? "progress" : "single";
  const d = Math.max(o.d, other.d);
  const reference = comparison.mode === "single" ? o : comparison.clock;
  Object.assign(master, clockState(), {
    d,
    time: fraction(o) * d,
    loop: reference.loop,
    rate: reference.rate,
  });
  refresh();
}
function exitComparison(repaint = true) {
  if (!comparison) return;
  const prior = comparison;
  comparison = null;
  for (const o of slots) if (o && !prior.slots.includes(o)) free(o);
  ({ slots, focus, size, solo, mode, soloLink } = prior);
  Object.assign(master, prior.clock, { running: false });
  if (
    linked() &&
    active() &&
    Math.abs(fraction(active()) - prior.position) > 1e-6
  ) {
    resizeClock(
      master,
      Math.max(0, ...current().map((o) => o.d)),
      mode === "progress",
    );
    master.time = positionFor(mode, active(), master, active().time) * master.d;
  }
  for (const o of current()) o.running = false;
  if (repaint) refresh();
}
$("compare").onclick = () =>
  comparison ? exitComparison() : enterComparison();
$("switchVersion").onclick = () => {
  const o = active(),
    e = otherVersion(o);
  if (!e) return toast("另一版没有对应的同名动作");
  slots[focus] = replaceClip(o, e);
  free(o);
  refresh();
};
function restoreNote(n) {
  const saved = sources.some((source) => source.notes.includes(n));
  const matchNote = (o) => o?.s.asset === n.asset && o.i === n.clip;
  if (comparison && !slots.some(matchNote)) exitComparison();
  if (solo && !matchNote(active())) {
    soloView(false);
    refresh();
  }
  if (!matchNote(active())) {
    const i = shown().find((k) => matchNote(slots[k]));
    if (i != null) focus = i;
    else {
      const s = sources.find((s) => s.asset === n.asset);
      put([s.entries[n.clip]], focus);
    }
  }
  const o = active();
  // Identical bytes can be imported twice with different display names.
  // Bind the saved record to the copy in the destination slot's library.
  if (saved) n = o.s.notes.find((item) => item.id === n.id) || n;
  if (o.draft !== n) review.archive(o);
  o.draft = n;
  fps = n.fps;
  view = n.view;
  yaw = n.yaw;
  pitch = n.pitch;
  zoom = n.zoom;
  bones = n.bones;
  gridFloor = n.gridFloor !== false;
  trail = !!n.trail;
  trailStep = [1, 3, 5, 10].includes(n.trailStep) ? n.trailStep : 3;
  selection();
  if (o.d) seek(notePosition(mode, o, control(), n));
  else draw();
}
function loading(name = "") {
  busy = !!name;
  stage.setAttribute("aria-busy", String(busy));
  $("open").disabled = $("newVer").disabled = $("welcomeOpen").disabled = busy;
  $("loading").hidden = !busy;
  $("loading").querySelector("span").textContent = busy
    ? "正在读取 " + name
    : "";
}
async function ingest(files, index, update = null, auto = false) {
  if (busy) return toast("正在读取文件，完成后可继续导入");
  if (!files.length) return;
  loading(files[0].f.name);
  let changed = false;
  const batch = [],
    failed = [];
  try {
    for (const { f, h } of files.slice(0, 6)) {
      try {
        loading(f.name);
        if (!f.name.toLowerCase().endsWith(".glb"))
          throw new ImportError("请选择 .glb 文件");
        const bytes = await f.arrayBuffer();
        checkContainer(bytes);
        const asset = assetId(bytes);
        if (update && asset === update.asset) {
          if (auto || (h && h === update.handle)) update.stamp = signature(f);
          if (!auto)
            toast("文件内容与 V" + update.rev + " 相同，已保留当前画面");
          return false;
        }
        const s = source(await loader.parseAsync(bytes, ""), f.name);
        await restore(s, asset);
        s.handle = h;
        s.stamp = signature(f);
        if (update) {
          if (auto && !watchReady()) {
            cleanup(s);
            return false;
          }
          const error = updateError(s, update);
          if (error) {
            cleanup(s);
            if (auto) update.stamp = s.stamp;
            toast(error);
            return false;
          }
          version(s, update);
          changed = true;
        } else batch.push(s.entries[0]);
        sources.unshift(s);
      } catch (e) {
        console.warn(e);
        if (auto) update.stamp = signature(f);
        failed.push({
          name: f.name,
          reason:
            e instanceof ImportError ? e.message : "请选择内嵌资源的普通 GLB",
        });
      }
    }
    if (batch.length || changed) {
      marked.clear();
      multi = false;
      $("search").value = "";
      list();
      $("list").scrollTop = 0;
      if (batch.length) {
        const fillLayout =
          !slots.some(Boolean) &&
          !Number.isInteger(index) &&
          !solo &&
          batch.length === 1;
        put(
          fillLayout ? batch[0].s.entries.slice(0, size) : batch,
          index ?? focus,
        );
      } else refresh();
    }
    if (failed.length)
      toast(
        "未能打开 " +
          failed.map((f) => f.name).join("、") +
          "。" +
          failed[0].reason +
          (update
            ? "，已保留原版"
            : batch.length
              ? "。已导入 " + batch.length + " 个有效文件"
              : ""),
      );
    else if (files.length > 6) toast("一次最多导入 6 个文件，已导入前 6 个");
    else if (changed)
      toast(
        auto
          ? "文件已更新，可点击「对比上版」"
          : "已载入新版，点「对比上版」查看变化",
      );
    return changed;
  } finally {
    loading();
  }
}
let oldForOpen = null;
async function pick(old = null) {
  if (busy) return;
  oldForOpen = old;
  if (window.showOpenFilePicker)
    try {
      const handles = await window.showOpenFilePicker({
        multiple: !old,
        types: [
          { description: "GLB", accept: { "model/gltf-binary": [".glb"] } },
        ],
      });
      await ingest(
        await Promise.all(
          handles.map(async (h) => ({ h, f: await h.getFile() })),
        ),
        null,
        old,
      );
      return;
    } catch (e) {
      if (e.name === "AbortError") return;
    }
  $("file").multiple = !old;
  $("file").value = "";
  $("file").click();
}
$("open").onclick = () => pick();
$("newVer").onclick = () => pick(active().s);
$("file").onchange = (e) =>
  ingest(
    [...e.target.files].map((f) => ({ f })),
    null,
    oldForOpen,
  );
async function dropFiles(ev, i) {
  const dt = ev.dataTransfer,
    files = [...dt.files];
  const handles = [...dt.items].map((it) =>
    it.getAsFileSystemHandle?.().catch(() => null),
  );
  const inputs = await Promise.all(
    files.map(async (f, j) => ({ f, h: await handles[j] })),
  );
  const o = slots[i ?? focus];
  const old =
    inputs.length === 1 && o && o.s.name === files[0].name ? o.s : null;
  await ingest(inputs, i, old);
}
document.ondragover = (e) => {
  e.preventDefault();
  if (!drag && e.dataTransfer.types.includes("Files")) {
    e.dataTransfer.dropEffect = "copy";
    stage.classList.add("dropping");
  }
};
document.ondragleave = (e) => {
  if (!e.relatedTarget) stage.classList.remove("dropping");
};
document.ondrop = (e) => {
  e.preventDefault();
  endDrag();
  if (e.dataTransfer.files.length) dropFiles(e, null);
};
let polling = false;
setInterval(async () => {
  if (!watchReady() || busy || polling || document.hidden) return;
  polling = true;
  try {
    for (const s of [...sources])
      if (s.handle) {
        try {
          const f = await s.handle.getFile(),
            sig = signature(f);
          if (!f.size || sig === s.stamp || !sources.includes(s)) {
            s.pending = "";
            continue;
          }
          if (s.pending !== sig) {
            s.pending = sig;
            continue;
          }
          if (busy || !s.handle) continue;
          await ingest([{ f, h: s.handle }], null, s, true);
        } catch {
          s.handle = null;
          toast("文件访问中断，请用「载入新版」更新");
        }
      }
  } finally {
    polling = false;
  }
}, 1350);
async function restore(s, id) {
  s.asset = id;
  try {
    s.notes = (await notesFor(id)).filter(
      (n) => s.entries[n.clip]?.name === n.name,
    );
  } catch {
    s.notes = [];
    toast("无法读取本地意见，原记录未改动");
  }
  let data = {};
  try {
    data = await tagsFor(id);
  } catch (err) {
    console.error(err);
    toast("无法读取本地标签");
  }
  for (const e of s.entries) {
    const labels = data?.[e.i];
    e.tags = Array.isArray(labels)
      ? labels.filter((label) => typeof label === "string")
      : [];
  }
}
let tagEntry;
$("tagButton").onclick = () => {
  play(false);
  tagEntry = active().e;
  $("tagTitle").textContent = "标签 · " + tagEntry.name;
  $("tags").value = tagEntry.tags.join("，");
  $("tagError").textContent = "";
  $("tagDlg").showModal();
  $("tags").focus();
};
$("cancelTags").onclick = () => $("tagDlg").close();
$("tagForm").onsubmit = async (ev) => {
  ev.preventDefault();
  const labels = [
    ...new Set(
      $("tags")
        .value.split(/[,，、]/)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ];
  if (labels.length > 24 || labels.some((l) => Array.from(l).length > 32)) {
    $("tagError").textContent = "最多 24 个标签，每个不超过 32 个字";
    return;
  }
  const { s, i } = tagEntry;
  try {
    await saveTags(s.asset, i, labels);
    for (const other of sources)
      if (other.asset === s.asset) other.entries[i].tags = labels;
    $("tagDlg").close();
    list();
    selection();
    toast("标签已保存到本机");
  } catch (err) {
    console.error(err);
    $("tagError").textContent = "保存失败，请检查本机数据目录是否可用";
  }
};
function watchReady() {
  return (
    $("watch").checked &&
    document.activeElement !== $("note") &&
    !review.saving &&
    !document.querySelector("dialog[open]")
  );
}
function start() {
  list();
  refresh();
  serveDesktop({
    canReceive: () =>
      !busy && !review.saving && !document.querySelector("dialog[open]"),
    watchEnabled: () => sources.some((s) => s.nativeWatch) && watchReady(),
    handle: desktopImport,
    report: toast,
    status: () => ({
      ok: true,
      playing: running(),
      focus: letter(focus),
      comparing: !!comparison,
      dialogOpen: !!document.querySelector("dialog[open]"),
      fps,
      watching: sources.some((s) => s.nativeWatch) && $("watch").checked,
      transport: control()?.d
        ? {
            time: +fmt(control().time),
            duration: control().d,
            speed: control().rate,
            loop: control().loop,
            start: control().start,
            end: control().end,
          }
        : null,
      mode,
      layout: solo ? 1 : size,
      drafts: allSlots().filter((o) => o.draft && !o.s.notes.includes(o.draft))
        .length,
      slots: shown().flatMap((i) => {
        const o = slots[i];
        return o
          ? [
              {
                slot: letter(i),
                file: o.s.name,
                version: o.s.rev,
                index: o.i + 1,
                name: o.name,
                playing: linked() ? master.running && o.time < o.d : o.running,
                time: +fmt(at(o)),
                duration: o.d,
                savedNotes: o.s.notes.filter((n) => n.clip === o.i).length,
                tags: o.e.tags,
              },
            ]
          : [];
      }),
    }),
  });
}
start();

async function desktopImport(job, read) {
  const show = job.op === "show";
  const prior =
    job.op === "watch" ? sources.find((s) => s.nativeWatch) : active()?.s;
  if (!show && !prior) throw Error("先选中需要更新的本地模型");
  if (!show && job.op !== "watch" && sources.some((s) => s.prev === prior))
    throw Error("请选中新版后再更新");
  loading(job.name);
  let pending;

  try {
    const bytes = await read();
    const asset = assetId(bytes);
    if (job.op === "watch" && !watchReady()) return { deferred: true };
    if (!show && asset === prior.asset) {
      if (job.op === "compare" && prior.prev && !comparison) enterComparison();
      if (job.op !== "watch")
        toast("文件内容与 V" + prior.rev + " 相同，已保留当前版本");
      return;
    }
    let s = show
      ? sources.find(
          (x) =>
            x.asset === asset &&
            x.name === job.name &&
            !sources.some((other) => other.prev === x),
        )
      : null;
    if (!s) {
      pending = s = source(await loader.parseAsync(bytes, ""), job.name);
      await restore(s, asset);
    }
    if (show) {
      const chosen = job.picks.map((i) => s.entries[i]);
      if (!chosen.length || chosen.length > 6 || chosen.some((e) => !e))
        throw Error("所选动作不可用，请重新读取动作列表");
      const changes = [...new Set(chosen)].map((e) => [
        e,
        [...new Set([...e.tags, ...job.tags.map((t) => t.trim())])],
      ]);
      if (changes.some(([, tags]) => tags.length > 24))
        throw Error("合并后标签超出 24 个");
      if (job.tags.length)
        for (const [e, tags] of changes) {
          await saveTags(asset, e.i, tags);
          e.tags = tags;
          for (const other of sources)
            if (other.asset === asset) other.entries[e.i].tags = tags;
        }
      for (const item of sources) item.nativeWatch = false;
      s.nativeWatch = job.watch;
      if (job.watch) $("watch").checked = true;
      sources = [s, ...sources.filter((o) => o !== s)];
      pending = null;
      if (comparison) exitComparison(false);
      soloLink = null;
      slots.forEach(free);
      slots.fill(null);
      solo = chosen.length === 1;
      size = chosen.length <= 2 ? 2 : chosen.length <= 4 ? 4 : 6;
      mode = "single";
      Object.assign(master, clockState());
      zoom = 1;
      $("search").value = "";
      list();
      $("list").scrollTop = 0;
      put(chosen, 0);
      if (!job.paused) $("all").click();
      toast(
        "已导入 " +
          chosen.length +
          " 项" +
          (job.watch ? " · 自动更新已开启" : ""),
      );
    } else {
      if (job.op === "watch" && !watchReady()) return { deferred: true };
      const error = updateError(s, prior);
      if (error) throw Error(error);
      s.nativeWatch = job.op === "watch";
      version(s, prior);
      sources.unshift(s);
      pending = null;
      marked.clear();
      multi = false;
      list();
      if (job.op === "compare" && !comparison) enterComparison();
      else refresh();
      toast("已更新 " + s.name + " · V" + s.rev);
    }
  } finally {
    if (pending) cleanup(pending);
    loading();
  }
}
