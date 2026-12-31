// One clock per independent slot and a separate clock for the linked group.
// Times stay in seconds. Changing the inspection frame rate never retimes a clip.
export const frameRates = [24, 25, 30, 48, 50, 60];
export const clockState = () => ({
  d: 0,
  time: 0,
  running: false,
  rate: 1,
  loop: true,
  start: null,
  end: null,
});
export const fraction = (clock) => (clock?.d ? clock.time / clock.d : 0);
export const bounds = (c) => [c.start ?? 0, c.end ?? c.d];
export const markedRange = (c) => c?.start != null || c?.end != null;
export const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));
const epsilon = 1e-7;
// An off-grid final pose has its own frame number. Ignore float32 noise at
// otherwise exact frame boundaries (for example a 0.8 s animation at 30 fps).
export function frame(time, fps, duration) {
  return time === duration
    ? Math.max(0, Math.ceil(time * fps - 0.0001))
    : Math.round(time * fps + 1e-6);
}

export function nearestFrame(time, fps, duration) {
  const regular = frame(time, fps) / fps;
  if (duration - time <= Math.abs(regular - time)) return duration;
  return clamp(regular, 0, duration);
}

export function setMark(c, which) {
  if (!c?.d) return false;
  if (which === "clear") {
    c.start = c.end = null;
    return true;
  }
  const [start, end] = bounds(c);
  if (which === "start" ? c.time >= end - epsilon : c.time <= start + epsilon)
    return false;
  c[which] = c.time;
  return true;
}

export function resizeClock(c, duration, scaled) {
  if (duration === c.d) return;
  const ratio = scaled && c.d ? duration / c.d : 1;
  c.d = duration;
  c.time = Math.min(duration, c.time * ratio);
  if (c.start != null) c.start *= ratio;
  if (c.end != null) c.end = Math.min(duration, c.end * ratio);
  const [a, b] = bounds(c);
  if (a >= b - epsilon) c.start = c.end = null;
  if (!duration) c.running = false;
}

export function toggle(c, on) {
  if (!c?.d) return;
  const [start, end] = bounds(c);
  if (on && (c.time >= end - epsilon || c.time < start)) c.time = start;
  c.running = on;
}

export function advance(c, dt) {
  if (!c.running || dt <= 0) return;
  const [start, end] = bounds(c);
  c.time += dt * c.rate;
  if (c.time < end - epsilon) return;
  if (c.loop) c.time = start + (Math.max(0, c.time - end) % (end - start));
  else {
    c.time = end;
    c.running = false;
  }
}

// Explicit stepping exposes the exact final pose, including fractional tails.
// A subsequent step wraps in a loop. A manual seek can always leave the range
// so that its endpoints can be edited.
export function stepTime(c, frames, fps, snap = false) {
  const [a, b] = bounds(c);
  const left = frames < 0;
  if (c.loop && c.time >= a - epsilon && c.time <= b + epsilon) {
    if (left && c.time <= a + epsilon) return b;
    if (!left && c.time >= b - epsilon) return a;
  }
  const from = left
    ? Math.ceil(c.time * fps - 0.0001)
    : Math.floor(c.time * fps + 0.0001);
  const t = snap ? (from + frames) / fps : c.time + frames / fps;
  if (c.time < a - epsilon || c.time > b + epsilon) return clamp(t, 0, c.d);
  return clamp(t, a, b);
}

// The frame ruler is a view over the same clock, never a new playback range.
// A stable page keeps a drag under the pointer until the playhead moves out.
export function frameWindow(c, fps, width, previous) {
  const last = Math.max(1, frame(c.d, fps, c.d));
  const span = Math.min(last, Math.max(6, Math.floor(width / 16)));
  if (
    previous?.clock === c &&
    previous.d === c.d &&
    previous.fps === fps &&
    previous.span === span &&
    c.time >= previous.start - epsilon &&
    c.time <= previous.end + epsilon
  )
    return previous;
  const first = clamp(Math.round(c.time * fps - span / 2), 0, last - span);
  const start = first / fps;
  const end = first + span === last ? c.d : (first + span) / fps;
  return { clock: c, d: c.d, fps, span, first, start, end };
}

export function frameTicks({ first, span, start, end, fps }, width) {
  const labels = [{ p: 0, text: "F" + first }];
  const gap = Math.max(60, String(first + span).length * 8 + 28);
  const stride = width / span >= gap ? 1 : width / span >= gap / 2 ? 2 : 5;
  let previous = 0;
  for (let i = 1; i < span; i++) {
    const p = i / (fps * (end - start));
    if (
      (first + i) % stride ||
      (p - previous) * width < gap ||
      (1 - p) * width < gap
    )
      continue;
    labels.push({ p, text: "F" + (first + i) });
    previous = p;
  }
  labels.push({ p: 1, text: "F" + (first + span) });
  return labels;
}

export function positionFor(mode, item, master, seconds) {
  if (!item?.d || !master?.d) return 0;
  return clamp(seconds / (mode === "time" ? master.d : item.d), 0, 1);
}

// A held pose represents many positions on a seconds-aligned timeline.
// Restore the actual review instant when the time base still matches.
export function notePosition(mode, item, clock, note) {
  const group = note.group;
  if (
    mode === "time" &&
    group?.mode === mode &&
    clock?.d > 0 &&
    group.duration === clock.d &&
    Number.isFinite(group.time) &&
    group.time >= 0 &&
    group.time <= clock.d &&
    Math.abs(Math.min(group.time, item.d) - note.time) < 1e-6
  )
    return group.time / clock.d;
  return positionFor(mode, item, clock, note.time);
}

// Use a stable 1/2/5 interval. Limit labels by actual available space and
// keep the exact end time visible for clips that end between nice ticks.
export function ticks(duration, width) {
  if (!(
    duration > 0 &&
    width > 0 &&
    Number.isFinite(duration) &&
    Number.isFinite(width)
  ))
    return [];
  const minStep = duration / Math.max(1, Math.floor(width / 72));
  const unit = 10 ** Math.floor(Math.log10(minStep));
  const delta = [1, 2, 5, 10].find((m) => unit * m >= minStep) * unit;
  const labels = [];
  const digits = Math.min(4, Math.max(0, -Math.floor(Math.log10(delta))));
  for (let i = 0; i * delta < duration; i++) {
    const p = (i * delta) / duration;
    if (i && (1 - p) * width < 50) break;
    labels.push({ p, text: Number((i * delta).toFixed(digits)) + "s" });
  }
  labels.push({ p: 1, text: Number(duration.toFixed(3)) + "s" });
  return labels;
}
