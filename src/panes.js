// Leaves are stable slot IDs. A branch owns one draggable boundary.
const leaf = Number.isInteger;
const branch = (axis, a, b, ratio = 0.5) => ({ axis, a, b, ratio });
export function leaves(node) {
  return leaf(node) ? [node] : [...leaves(node.a), ...leaves(node.b)];
}
export function replace(node, id, next) {
  if (leaf(node)) return node === id ? next : node;
  const a = replace(node.a, id, next),
    b = replace(node.b, id, next);
  if (a === null) return b;
  if (b === null) return a;
  return { ...node, a, b };
}
export function dock(tree, id, next, side) {
  if (side === "center") return replace(tree, id, next);
  const axis = ["left", "right"].includes(side) ? "x" : "y";
  const before = ["left", "top"].includes(side);
  return replace(
    tree,
    id,
    before ? branch(axis, next, id) : branch(axis, id, next),
  );
}
export function arrange(ids) {
  function line(items, axis) {
    if (items.length === 1) return items[0];
    const at = Math.ceil(items.length / 2);
    return branch(
      axis,
      line(items.slice(0, at), axis),
      line(items.slice(at), axis),
      at / items.length,
    );
  }
  const rows = Math.max(1, Math.round(Math.sqrt(ids.length / 1.5)));
  const bands = [];
  for (let i = 0; i < rows; i++) {
    const limit = Math.ceil(((i + 1) * ids.length) / rows);
    bands.push(line(ids.slice(Math.ceil((i * ids.length) / rows), limit), "x"));
  }
  return line(bands, "y");
}
export function dropZone(event, box) {
  const x = (event.clientX - box.left) / box.width;
  const y = (event.clientY - box.top) / box.height;
  const distances = [x, 1 - x, y, 1 - y];
  const edge = Math.min(...distances);
  return edge < 0 || edge > 0.24
    ? "center"
    : ["left", "right", "top", "bottom"][distances.indexOf(edge)];
}

// Compute minimum subtree extents first. When the window gets too small,
// compress all minima together without changing the user's stored ratios.
export function rectangles(tree, w, h, gap) {
  const sizes = new Map(),
    cells = new Map(),
    cuts = [];
  function minimum(node) {
    if (leaf(node)) return { w: 150, h: 108 };
    const a = minimum(node.a),
      b = minimum(node.b);
    const result =
      node.axis === "x"
        ? { w: a.w + b.w + gap, h: Math.max(a.h, b.h) }
        : { w: Math.max(a.w, b.w), h: a.h + b.h + gap };
    sizes.set(node, { a, b });
    return result;
  }
  minimum(tree);
  function visit(node, box) {
    if (leaf(node)) {
      cells.set(node, box);
      return;
    }
    const { axis, ratio } = node,
      dim = axis === "x" ? "w" : "h";
    const { a, b } = sizes.get(node);
    const gutter = Math.min(gap, box[dim] / 5);
    const span = box[dim] - gutter;
    const scale = Math.min(1, span / (a[dim] + b[dim]));
    const min = a[dim] * scale,
      max = span - b[dim] * scale;
    const len = Math.max(min, Math.min(max, span * ratio));
    cuts.push({
      node,
      rect: { ...box, [axis]: box[axis] + len, [dim]: gutter },
      len,
      span,
      min,
      max,
    });
    visit(node.a, { ...box, [dim]: len });
    visit(node.b, {
      ...box,
      [axis]: box[axis] + len + gutter,
      [dim]: span - len,
    });
  }
  visit(tree, { x: 0, y: 0, w, h });
  return { cells, cuts };
}

function position(el, { x, y, w, h }) {
  Object.assign(el.style, {
    left: x + "px",
    top: y + "px",
    width: w + "px",
    height: h + "px",
  });
}

export function createLayout(stage, measure) {
  const handles = [];
  function divider(axis) {
    const el = document.createElement("div");
    el.className = "divider " + axis;
    el.tabIndex = 0;
    el.setAttribute("role", "separator");
    el.setAttribute(
      "aria-orientation",
      axis === "x" ? "vertical" : "horizontal",
    );
    el.title = "拖动调整大小 · 双击平分 · 方向键微调";
    el.setAttribute(
      "aria-label",
      axis === "x" ? "调整左右宽度" : "调整上下高度",
    );
    const coord = (e) => (axis === "x" ? e.clientX : e.clientY);
    function move(length) {
      const { node, span, min, max } = el.cut;
      node.ratio = Math.max(min, Math.min(max, length)) / span;
      measure();
    }
    let offset;
    el.onpointerdown = (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      offset = coord(e) - el.cut.len;
      el.classList.add("resizing");
    };
    el.onpointermove = (e) => {
      if (el.hasPointerCapture(e.pointerId)) move(coord(e) - offset);
    };
    el.onlostpointercapture = () => el.classList.remove("resizing");
    el.ondblclick = () => move(el.cut.span / 2);
    el.onkeydown = (e) => {
      const delta =
        axis === "x"
          ? { ArrowLeft: -1, ArrowRight: 1 }
          : { ArrowUp: -1, ArrowDown: 1 };
      if (!delta[e.key]) return;
      e.preventDefault();
      e.stopPropagation();
      move(el.cut.len + delta[e.key] * (e.shiftKey ? 32 : 8));
    };
    return el;
  }
  return (tree, refs, container) => {
    const { cells, cuts } = rectangles(
      tree,
      stage.clientWidth,
      stage.clientHeight,
      parseFloat(getComputedStyle(stage).getPropertyValue("--gap")),
    );
    for (const r of refs) {
      position(r.cell, cells.get(r.i));
      position(r.bg, cells.get(r.i));
    }
    if (handles[0]?.parentNode !== container) handles.length = 0;
    cuts.forEach((cut, i) => {
      if (!handles[i]) {
        handles[i] = divider(cut.node.axis);
        container.append(handles[i]);
      }
      const el = handles[i];
      el.cut = cut;
      position(el, cut.rect);
      for (const [name, v] of [
        ["now", cut.len],
        ["min", cut.min],
        ["max", cut.max],
      ])
        el.setAttribute("aria-value" + name, Math.round((100 * v) / cut.span));
    });
  };
}
