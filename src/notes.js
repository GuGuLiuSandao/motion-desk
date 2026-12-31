import { invoke, isTauri } from "@tauri-apps/api/core";
import { frame, frameRates } from "./transport.js";

const prefix = (asset) => "review/1/" + asset + "/";
export async function notesFor(asset) {
  let raw;
  if (isTauri()) raw = await invoke("load_notes", { asset });
  else {
    const base = prefix(asset);
    raw = Object.keys(localStorage)
      .filter((key) => key.startsWith(base))
      .map((key) => localStorage.getItem(key));
  }
  // Skip individual malformed records. A bad entry must not hide good notes
  // or make a GLB unopenable.
  return raw.flatMap((text) => {
    try {
      const n = JSON.parse(text);
      if (
        n.asset === asset &&
        typeof n.id === "string" &&
        n.id &&
        typeof n.note === "string" &&
        n.note.trim() &&
        n.note.length <= 1800 &&
        Number.isInteger(n.clip) &&
        n.clip >= 0 &&
        frameRates.includes(n.fps) &&
        [n.time, n.duration, n.yaw, n.pitch, n.zoom, n.updated].every(
          Number.isFinite,
        ) &&
        n.duration >= n.time &&
        n.time >= 0 &&
        n.zoom >= 0.2 &&
        n.zoom <= 7 &&
        [n.name, n.file, n.slot, n.view, n.angle].every(
          (x) => typeof x === "string",
        )
      )
        return [n];
    } catch {
      /* Leave invalid data untouched. */
    }
    return [];
  });
}
export async function writeNote(n, remove = false) {
  const { asset, id } = n;
  const payload = remove ? null : JSON.stringify(n);
  if (isTauri()) return invoke("write_note", { asset, id, payload });
  const key = prefix(asset) + id;
  if (remove) localStorage.removeItem(key);
  else localStorage.setItem(key, payload);
}

export const noteTitle = (n) =>
  n.file +
  " · V" +
  n.rev +
  " · " +
  n.slot +
  " 格 · " +
  n.name +
  (n.duration ? " · " + n.time.toFixed(2) + " s" : "");
export function feedback(n) {
  return [
    "请修改这处" + (n.duration ? "动作" : "模型") + "，其他部分保持原样。",
    "文件：" + n.file + "，本次预览 V" + n.rev,
    "选中：" +
      n.slot +
      " 格 · " +
      n.name +
      (n.duration ? "（片段 " + (n.clip + 1) + "）" : ""),
    n.duration
      ? "时间：" +
        n.time.toFixed(2) +
        " 秒 / " +
        n.duration.toFixed(2) +
        " 秒（" +
        ((100 * n.time) / n.duration).toFixed(1) +
        "%），F" +
        frame(n.time, n.fps, n.duration) +
        " @ " +
        n.fps +
        " fps"
      : "",
    n.group?.mode === "time" &&
    Number.isFinite(n.group.time) &&
    n.group.time > n.time + 1e-6
      ? "联动总时间：" + n.group.time.toFixed(2) + " 秒，选中动作已停在尾帧"
      : "",
    "视角：" +
      n.angle +
      "，水平 " +
      Math.round((n.yaw * 180) / Math.PI) +
      "°，俯视 " +
      Math.round((n.pitch * 180) / Math.PI) +
      "°，缩放 " +
      Math.round(n.zoom * 100) +
      "%",
    "修改意见：" + n.note.trim(),
    "请保留原文件，另存新版 GLB，保留动作名。",
  ]
    .filter(Boolean)
    .join("\n");
}
