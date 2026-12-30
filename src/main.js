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
const manager = new T.LoadingManager();
manager.setURLModifier((url) => {
  if (!/^(blob:|data:)/i.test(url)) throw Error("GLB 需要内嵌贴图");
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
  playing = false,
  loop = true,
  pos = 0,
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
const duration = () => Math.max(0, ...current().map((o) => o.d)),
  span = () =>
    $("sync").value === "time" ? duration() : active()?.d || duration();
const at = (o) =>
  $("sync").value === "time" ? Math.min(o.d, pos * duration()) : o.d * pos;
const actName = (s, i) =>
  s.clips[i]?.name || (s.clips.length ? "动作 " + (i + 1) : "静态模型");
function source(raw, name) {
  const model = raw.scene,
    clips = raw.animations;
  model.updateMatrixWorld(true);
  const bounds = new T.Box3().setFromObject(model, true);
  if (bounds.isEmpty()) throw Error("empty");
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
  return { s, e, i, name, d, model, mix, group, act, note: "", joints };
}
function free(o) {
  if (!o) return;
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
function renderOne(o, u, x, y, w, h, small = false) {
  if (o.act) {
    o.act.paused = false;
    o.act.enabled = true;
    o.act.time = u * o.d;
    o.mix.update(0);
  }
  const aspect = w / h,
    height = Math.max(o.s.height * 2.9, 2.45),
    width = 2.7;
  let center = o.s.height;
  let tx = 0,
    tz = 0;
  if (o.joints.length) {
    o.group.updateMatrixWorld(true);
    const b = new T.Box3(),
      v = new T.Vector3();
    for (const j of o.joints)
      b.expandByPoint(v.setFromMatrixPosition(j.matrixWorld));
    const mid = b.getCenter(v),
      lim = height * 0.33;
    center = Math.max(b.max.y - lim, Math.min(center, b.min.y + lim));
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
  floor.visible = !small;
  shadow.visible = !small;
  if (bones && !small && o.s.hasBones && !o.sk) {
    o.sk = new T.SkeletonHelper(o.model);
    o.sk.material.depthTest = false;
    o.sk.renderOrder = 9;
    o.sk.material.vertexColors = false;
    o.sk.material.color.set(0x7ab820);
  }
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
    r.clock.textContent = o.d ? fmt(t) + " / " + fmt(o.d) + " s" : "";
  }
  $("bar").value = pos * 10000;
  $("bar").style.setProperty("--progress", 100 * pos + "%");
  const o = active();
  $("time").innerHTML =
    fmt(pos * span()) + " <span>/ " + fmt(span()) + " s</span>";
  $("target").title = o ? o.name + "  " + fmt(at(o)) + " s" : "未选择";
}
function tick(now) {
  if (!playing || document.hidden) return;
  if (now - then >= 32) {
    const d = span();
    if (!d) return play(false);
    pos += (Math.min(0.35, (now - then) / 1000) * Number($("speed").value)) / d;
    then = now;
    if (pos >= 1) {
      if (loop) pos %= 1;
      else {
        pos = 1;
        play(false);
        draw();
        return;
      }
    }
    draw();
  }
  raf = requestAnimationFrame(tick);
}
function play(on) {
  playing = on && !!span();
  cancelAnimationFrame(raf);
  then = performance.now();
  $("play").innerHTML = icon(playing ? "pause" : "play");
  $("play").setAttribute("aria-label", playing ? "暂停" : "播放");
  if (playing && !document.hidden) raf = requestAnimationFrame(tick);
}
function seek(p) {
  play(false);
  pos = Math.max(0, Math.min(1, p));
  draw();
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
        if (ev.key === "Enter") b.click();
      };
      b.ondragstart = (ev) =>
        startDrag(ev, { entries: multi && marked.has(e) ? [...marked] : [e] });
      b.ondragend = endDrag;
      rows.push({ b, e, grip, mark, check });
      list.append(b);
    }
  }
  $("count").textContent = rows.length;
  if (!rows.length)
    list.append(
      el(
        "div",
        "minor",
        sources.length
          ? "没有找到匹配的动作"
          : "打开或拖入 GLB 文件，动作会显示在这里。",
      ),
    );
  $("multi").disabled = $("search").disabled = !sources.length;
  list.scrollTop = before;
  updateRows();
}
function updateRows() {
  const map = new Map();
  for (const i of shown())
    if (slots[i] && !map.has(slots[i].e)) map.set(slots[i].e, i);
  for (const { b, e, mark, grip, check } of rows) {
    b.classList.toggle("chosen", multi ? marked.has(e) : active()?.e === e);
    mark.hidden = multi || !map.has(e);
    if (!mark.hidden) mark.textContent = letter(map.get(e));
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
  if (autoplay) play(true);
}
function swap(a, b) {
  if (a !== b) [slots[a], slots[b]] = [slots[b], slots[a]];
  focus = b;
  endDrag();
  refresh();
}
function resize(n) {
  if (n === 1) {
    if (!active()) focus = slots.findIndex((x) => !!x);
    if (focus < 0) focus = 0;
    solo = true;
  } else {
    solo = false;
    size = n;
    if (focus >= n) focus = 0;
  }
  refresh();
}
function expand(i) {
  if (!slots[i]) return;
  focus = i;
  solo = !solo;
  refresh();
}
function actions(cell, i) {
  const div = el("div", "actions");
  for (const [key, desc, fn] of [
    ["expand", solo ? "返回对比" : "单独查看", () => expand(i)],
    [
      "close",
      "移出画面",
      () => {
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
  if (!current().length) pos = 0;
  $("tiles").replaceChildren();
  $("backdrops").replaceChildren();
  refs = [];
  const n = solo ? 1 : size;
  stage.style.setProperty("--cols", n === 6 ? 3 : n === 1 ? 1 : 2);
  stage.style.setProperty("--rows", n > 2 ? 2 : 1);
  for (const i of shown()) {
    const o = slots[i],
      cell = el("div", "cell" + (!o ? " empty" : ""));
    cell.dataset.slot = i;
    const bg = el("div", "backdrop" + (!o ? " empty" : ""));
    $("backdrops").append(bg);
    const clock = el("span", "timing"),
      header = el("div", "cellTop"),
      handle = el("div", "handle");
    handle.append(el("span", "badge", letter(i)));
    if (o) {
      const name = el("div", "cut", o.name);
      handle.append(name);
      handle.title = "拖动交换位置 · " + o.name;
      handle.draggable = true;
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
      bottom.append(src, el("div", "flex"), clock);
      cell.append(bottom);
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
      if (!ev.target.closest("button")) expand(i);
    };
    cell.onpointerdown = (ev) => {
      if (ev.target.closest("button") || ev.button !== 0) return;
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
      zoom = Math.max(0.2, Math.min(7, zoom * Math.exp(-ev.deltaY * 0.0017)));
      draw();
    };
    $("tiles").append(cell);
    refs.push({ i, cell, clock });
  }
  selection();
  measure();
  play(playing);
}
function cameraUI() {
  for (const k in angles) $(k).classList.toggle("active", view === k);
  $("bones").classList.toggle("active", bones);
  $("loop").classList.toggle("active", loop);
}
function selection() {
  const o = active();
  for (const r of refs) r.cell.classList.toggle("selected", r.i === focus);
  $("tagButton").disabled = !o;
  $("tagButton").classList.toggle("active", !!o?.e.tags.length);
  $("target").textContent = o?.name || "空位";
  $("letter").textContent = letter(focus);
  $("note").value = o?.note || "";
  $("note").disabled = $("copy").disabled = !o;
  $("newVer").hidden = !o;
  $("compare").hidden = !o?.s.prev;
  $("watchLabel").hidden = !sources.some((s) => s.handle || s.nativeWatch);
  for (const b of document.querySelectorAll("[data-grid]"))
    b.classList.toggle("active", +b.dataset.grid === (solo ? 1 : size));
  for (const id of ["prev", "next", "play", "bar", "speed"])
    $(id).disabled = !duration();
  $("sync").disabled = solo;
  $("bones").disabled = !current().some((x) => x.s.hasBones);
  cameraUI();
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
$("reset").onclick = () => $("angle").click();
$("loop").onclick = () => {
  loop = !loop;
  cameraUI();
};
$("bones").onclick = () => {
  bones = !bones;
  cameraUI();
  draw();
};
$("bar").oninput = () => seek($("bar").value / 10000);
$("prev").onclick = () => seek(pos - 1 / 30 / span());
$("next").onclick = () => seek(pos + 1 / 30 / span());
$("play").onclick = () => {
  if (!playing && pos >= 1) pos = 0;
  play(!playing);
};
$("sync").onchange = draw;
$("search").oninput = list;
$("multi").onclick = () => {
  multi = !multi;
  marked.clear();
  updateRows();
};
$("place").onclick = () => put([...marked], 0, true);
document
  .querySelectorAll("[data-grid]")
  .forEach((b) => (b.onclick = () => resize(+b.dataset.grid)));
$("note").onfocus = () => play(false);
$("note").oninput = () => {
  play(false);
  if (active()) active().note = $("note").value;
};
$("copy").onclick = async () => {
  play(false);
  const o = active();
  if (!o) return;
  if (!o.note.trim()) {
    $("note").focus();
    toast("先写一句想改的地方");
    return;
  }
  const p = at(o),
    clip = o.s.clips[o.i],
    v = angles[view]?.[1] || "自定义";
  const msg = [
    "请修改这处" + (o.d ? "动作" : "模型") + "，其他部分保持原样。",
    "文件：" + o.s.name + "，本次预览 V" + o.s.rev,
    "选中：" +
      letter(focus) +
      " 格 · " +
      o.name +
      (clip ? "（片段 " + (o.i + 1) + "，" + clip.name + "）" : ""),
    o.d
      ? "时间：" +
        fmt(p) +
        " 秒 / " +
        fmt(o.d) +
        " 秒（" +
        ((100 * p) / o.d).toFixed(1) +
        "%）"
      : "",
    "视角：" +
      v +
      "，水平 " +
      Math.round((yaw * 180) / Math.PI) +
      "°，俯视 " +
      Math.round((pitch * 180) / Math.PI) +
      "°",
    "修改意见：" + o.note.trim(),
    "请保留原文件，另存新版 GLB，保留动作名。",
  ]
    .filter(Boolean)
    .join("\n");
  try {
    await navigator.clipboard.writeText(msg);
    toast(
      "已复制 " + letter(focus) + " 格「" + o.name + "」的反馈，粘贴给 AI 即可",
    );
  } catch {
    $("text").value = msg;
    $("manual").showModal();
    $("text").select();
  }
};
$("close").onclick = () => $("manual").close();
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
  if (e.key === "Escape" && solo) return resize(size);
  const k = { Space: "play", ArrowRight: "next", ArrowLeft: "prev" }[e.code];
  if (k) {
    e.preventDefault();
    if (!e.repeat || k !== "play") $(k).click();
  }
});
document.onvisibilitychange = () => {
  play(playing);
  draw();
  if (!document.hidden && !thumbTick && thumbQueue.length)
    thumbTick = requestAnimationFrame(pump);
};
function removeSource(s) {
  if (busy) return;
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
  return (
    s.entries.find((e) => e.name === o.name) ||
    (s.entries.length === 1 && o.s.entries.length === 1 ? s.entries[0] : null)
  );
}
function version(n, old) {
  const older = old.prev;
  old.handle = null;
  old.nativeWatch = false;
  old.prev = null;
  n.prev = old;
  n.rev = old.rev + 1;
  for (let i = 0; i < 6; i++) {
    const o = slots[i];
    if (o?.s === old) {
      const e = match(n, o);
      if (e || focus === i) {
        free(o);
        slots[i] = make(e || n.entries[0]);
      }
    } else if (older && o?.s === older) {
      const e = match(old, o);
      free(o);
      slots[i] = e ? make(e) : null;
    }
  }
  if (older) {
    sources = sources.filter((s) => s !== older);
    cleanup(older);
  }
}
$("compare").onclick = () => {
  const o = active(),
    e = match(o.s.prev, o);
  if (!e) return toast("上版没有同名动作");
  if (solo || size === 1) {
    solo = false;
    size = Math.max(2, size);
  }
  const right = focus % 2 === 0 ? focus + 1 : focus,
    left = right - 1;
  const other = slots[focus === left ? right : left];
  if (other?.e !== e) free(other);
  slots[left] = other?.e === e ? other : make(e);
  slots[right] = o;
  focus = right;
  refresh();
};
async function ingest(files, index, update = null, auto = false) {
  if (busy || !files.length) return;
  busy = true;
  let changed = false;
  const batch = [],
    failed = [];
  try {
    for (const { f, h } of files.slice(0, 6)) {
      try {
        if (!f.name.toLowerCase().endsWith(".glb")) throw Error("type");
        const bytes = await f.arrayBuffer();
        const s = source(await loader.parseAsync(bytes, ""), f.name);
        await restore(s, assetId(bytes));
        s.handle = h;
        s.stamp = signature(f);
        if (update) {
          version(s, update);
          changed = true;
        } else batch.push(s.entries[0]);
        sources.unshift(s);
      } catch (e) {
        console.warn(e);
        failed.push(f.name);
      }
    }
    if (batch.length || changed) {
      marked.clear();
      multi = false;
      $("search").value = "";
      list();
      $("list").scrollTop = 0;
      if (batch.length) {
        if (!slots.some(Boolean)) {
          pos = 0;
          if (!Number.isInteger(index) && !solo && batch.length === 1)
            batch.push(...batch[0].s.entries.slice(1, size));
        }
        put(batch, index ?? focus);
      } else refresh();
    }
    if (failed.length)
      toast("未能打开 " + failed.join("、") + "。请选择内嵌资源的普通 GLB。");
    else if (files.length > 6) toast("一次最多导入 6 个文件，已导入前 6 个");
    else if (changed)
      toast(
        auto
          ? "文件已更新，可点击「对比上版」"
          : "已载入新版，点「对比上版」查看变化",
      );
    return changed;
  } finally {
    busy = false;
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
document.ondragover = (e) => e.preventDefault();
document.ondrop = (e) => {
  e.preventDefault();
  endDrag();
  if (e.dataTransfer.files.length) dropFiles(e, null);
};
let polling = false;
setInterval(async () => {
  if (
    document.querySelector("dialog[open]") ||
    !$("watch").checked ||
    busy ||
    polling ||
    document.hidden ||
    document.activeElement === $("note")
  )
    return;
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
          if (!(await ingest([{ f, h: s.handle }], null, s, true)))
            s.handle = null;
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
  let data = {};
  try {
    data = await tagsFor(id);
  } catch (err) {
    console.error(err);
    toast("无法读取本地标签");
  }
  for (const e of s.entries) e.tags = data[e.i] || [];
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
function start() {
  list();
  refresh();
  serveDesktop({
    canReceive: () => !busy && !document.querySelector("dialog[open]"),
    watchEnabled: () =>
      sources.some((s) => s.nativeWatch) &&
      $("watch").checked &&
      document.activeElement !== $("note"),
    handle: desktopImport,
    report: toast,
    status: () => ({
      ok: true,
      playing,
      layout: solo ? 1 : size,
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
                time: +fmt(at(o)),
                duration: o.d,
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
  busy = true;
  let pending;
  const wasPlaying = playing;
  play(false);
  try {
    const bytes = await read();
    const asset = assetId(bytes);
    if (job.op === "watch" && asset === prior.asset) {
      play(wasPlaying);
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
      slots.forEach(free);
      slots.fill(null);
      solo = chosen.length === 1;
      size = chosen.length <= 2 ? 2 : chosen.length <= 4 ? 4 : 6;
      pos = 0;
      zoom = 1;
      $("search").value = "";
      list();
      $("list").scrollTop = 0;
      put(chosen, 0, !job.paused);
      toast(
        "已导入 " +
          chosen.length +
          " 项" +
          (job.watch ? " · 自动更新已开启" : ""),
      );
    } else {
      const selected = slots.filter((o) => o?.s === prior);
      if (!selected.length || selected.some((o) => !match(s, o)))
        throw Error("新版缺少正在预览的动作，已保留原版");
      for (const o of selected) {
        const e = match(s, o);
        const tags = [...new Set([...e.tags, ...o.e.tags])];
        if (tags.length > 24) throw Error("合并后标签超出 24 个");
        if (tags.length !== e.tags.length) {
          await saveTags(asset, e.i, tags);
          e.tags = tags;
        }
      }
      s.nativeWatch = job.op === "watch";
      version(s, prior);
      sources.unshift(s);
      pending = null;
      marked.clear();
      multi = false;
      list();
      if (job.op === "compare") $("compare").click();
      else refresh();
      play(wasPlaying);
      toast("已更新 " + s.name + " · V" + s.rev);
    }
  } catch (err) {
    play(wasPlaying);
    throw err;
  } finally {
    if (pending) cleanup(pending);
    busy = false;
  }
}
