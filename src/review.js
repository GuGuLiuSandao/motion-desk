import { feedback, noteTitle, writeNote } from "./notes.js";
import { frame } from "./transport.js";

const $ = (id) => document.getElementById(id);
const clean = (o) => !!o?.draft && o.s.notes.includes(o.draft);

export function createReview({
  active,
  sources,
  slots,
  reviewTime,
  snapshot,
  pause,
  jump,
  changed,
  toast,
  el,
  icon,
}) {
  const history = [];
  let saving = false;
  const available = (n) =>
    sources().some(
      (s) => s.asset === n.asset && s.entries[n.clip]?.name === n.name,
    );
  function archive(o) {
    if (!o?.draft || clean(o) || !o.draft.note.trim()) return;
    const old = history.indexOf(o.draft);
    if (old >= 0) history.splice(old, 1);
    history.unshift(o.draft);
    history.length = Math.min(50, history.length);
    $("history").hidden = false;
  }

  function sync() {
    const o = active(),
      n = o?.draft;
    const saved = clean(o);
    const notes = o?.s.notes || [];
    const count = notes.filter((x) => x.clip === o.i).length;
    const note = $("note");
    if (note.value !== (n?.note ?? "")) note.value = n?.note ?? "";
    note.disabled = $("copy").disabled = !o;
    note.placeholder = !o
      ? "选择一个动作后写意见"
      : o.d
        ? "写下这一帧的修改意见…"
        : "写下模型的修改意见…";
    $("newNote").hidden = !n;
    $("pin").hidden = !n;
    $("pin").classList.toggle("saved", saved);
    $("pin").querySelector("span").textContent = n?.duration
      ? "F" + frame(n.time, n.fps, n.duration)
      : "视角";
    $("pin").title = n
      ? (saved ? "已保存" : "草稿") + " · 回到 " + noteTitle(n)
      : "";
    $("saveNote").disabled = saving || !n?.note.trim() || saved;
    $("saveNote").classList.toggle("saved", saved);
    const update = n && notes.some((item) => item.id === n.id);
    $("saveNote").querySelector("span").textContent = saving
      ? "保存中"
      : saved
        ? "已保存"
        : update
          ? "更新"
          : "保存";
    $("saveNote").title = saved
      ? "已保存到本机"
      : (update ? "更新这条" : "保存当前") + "意见（Ctrl + Enter）";
    $("reviews").disabled = !o;
    $("reviews").querySelector("b").textContent = notes.length;
    $("reviews").title =
      "本文件已保存 " + notes.length + " 条，当前动作 " + count + " 条";
    $("reviews").classList.toggle("hasNotes", !!notes.length);
    $("history").hidden = !history.length;
    $("history").title = "历史意见 · " + history.length + " 条临时草稿";
  }
  function open(n) {
    if (!available(n)) {
      toast("请先重新打开对应版本的 " + n.file);
      return;
    }
    pause();
    jump(n);
    sync();
    changed();
  }
  function navigate(direction) {
    const o = active();
    if (!o) return;
    const at = (n) => reviewTime(o, n);
    const time = at();
    const list = o.s.notes
      .filter((n) => n.clip === o.i)
      .sort((a, b) => at(a) - at(b) || a.updated - b.updated);
    if (!list.length) return toast("当前动作还没有保存的意见");
    const current = list.findIndex(
      (n) => n === o.draft && Math.abs(at(n) - time) < 1e-6,
    );
    if (current >= 0)
      return open(list[(current + direction + list.length) % list.length]);
    const n =
      direction > 0
        ? list.find((n) => at(n) > time) || list[0]
        : list.findLast((n) => at(n) < time) || list.at(-1);
    open(n);
  }
  function start() {
    const o = active();
    if (!o) return;
    pause();
    archive(o);
    o.draft = null;
    sync();
    changed();
    $("note").focus();
  }
  $("newNote").onclick = start;
  $("pin").onclick = () => open(active().draft);
  $("note").onfocus = pause;
  $("note").oninput = () => {
    const o = active();
    if (!o) return;
    const note = $("note").value;
    // A draft retains the exact pose at first input, even after seeking,
    // swapping slots, changing camera or switching the inspection frame rate.
    const before = o.draft;
    const original = before && o.s.notes.find((x) => x.id === before.id);
    // Clearing the input mid-edit must not turn a saved note into a new
    // record at the current playhead. Only "+" starts a new saved entry.
    o.draft =
      original && original.note === note
        ? original
        : note || original
          ? { ...(before || snapshot(o)), note }
          : null;
    sync();
    if (!before || !o.draft || clean(o) || o.s.notes.includes(before))
      changed();
    else {
      const marker = document.querySelector("#pins .draft");
      if (marker) {
        marker.title = noteTitle(o.draft) + " · " + note;
        marker.setAttribute("aria-label", "回到意见 " + marker.title);
      }
    }
  };
  $("note").onkeydown = (ev) => {
    if (ev.isComposing) return;
    if (ev.key === "Escape") $("note").blur();
    if ((ev.ctrlKey || ev.metaKey) && ev.key === "Enter") {
      ev.preventDefault();
      $("saveNote").click();
    }
  };

  async function save(n, remove = false) {
    if (saving) return;
    saving = true;
    sync();
    const item = { ...n, updated: Date.now() };
    try {
      await writeNote(item, remove);
      const previous = new Set(
        sources()
          .filter((s) => s.asset === item.asset)
          .flatMap((s) => s.notes.filter((x) => x.id === item.id)),
      );
      for (const s of sources())
        if (s.asset === item.asset) {
          s.notes = s.notes.filter((x) => x.id !== item.id);
          if (!remove) s.notes.push(item);
        }
      for (const o of slots()) {
        if (o?.draft?.id !== item.id || o.s.asset !== item.asset) continue;
        if (o.draft === n || previous.has(o.draft))
          o.draft = remove ? null : item;
        else if (remove) o.draft = { ...o.draft, id: crypto.randomUUID() };
      }
      const old = history.indexOf(n);
      if (old >= 0) history.splice(old, 1);
      if (remove) renderList();
      else
        toast(
          "已保存到本机 · " +
            item.name +
            (item.duration
              ? " · F" + frame(item.time, item.fps, item.duration)
              : ""),
        );
    } catch {
      const message = remove
        ? "删除失败，已保留原意见"
        : "保存失败，意见仍在当前窗口，可先复制";
      if (remove) $("reviewError").textContent = message;
      else toast(message);
    } finally {
      saving = false;
      sync();
      changed();
    }
  }
  $("saveNote").onclick = () => save(active().draft);
  async function copy(message, confirmation) {
    try {
      await navigator.clipboard.writeText(message);
      toast(confirmation);
    } catch {
      $("text").value = message;
      $("manual").showModal();
      $("text").select();
    }
  }
  $("copy").onclick = async () => {
    pause();
    const n = active()?.draft;
    if (!n?.note.trim()) {
      $("note").focus();
      toast("先写一句想改的地方");
      return;
    }
    await copy(
      feedback(n),
      "已复制 " + n.slot + " 格「" + n.name + "」的反馈，粘贴给 AI 即可",
    );
  };
  $("close").onclick = () => $("manual").close();
  let filtered = [];
  function renderList() {
    const o = active(),
      model = o.s;
    const list = $("reviewList");
    list.replaceChildren();
    $("reviewError").textContent = "";
    $("reviewSummary").textContent =
      model.name + " · " + model.notes.length + " 条，点击意见恢复时间和视角";
    if (!model.notes.length) {
      list.append(
        el(
          "p",
          "minor",
          "暂无意见。写好后点「保存」，重新打开相同内容的文件即可找回。",
        ),
      );
    }
    $("reviewTools").hidden = $("reviewActions").hidden = !model.notes.length;
    const q = $("findNote").value.trim().toLowerCase();
    const only = $("onlyClip").getAttribute("aria-pressed") === "true";
    filtered = model.notes
      .filter(
        (n) =>
          (!only || n.clip === o.i) &&
          (n.name + " " + n.note).toLowerCase().includes(q),
      )
      .sort(
        (a, b) =>
          Number(b.clip === o.i) - Number(a.clip === o.i) ||
          a.clip - b.clip ||
          (a.clip === o.i
            ? reviewTime(o, a) - reviewTime(o, b)
            : a.time - b.time) ||
          a.updated - b.updated,
      );
    $("copyNotes").disabled = !filtered.length;
    $("copyNotes").querySelector("span").textContent =
      "复制 " + filtered.length + " 条意见";
    if (model.notes.length && !filtered.length)
      list.append(el("p", "minor", "没有匹配的意见"));
    let confirm = null;
    for (const n of filtered) {
      const row = el("div", "reviewRow");
      const load = el("button", "reviewLoad");
      const title = el("b", "cut", n.name);
      const meta = el(
        "small",
        "",
        (n.duration
          ? "F" +
            frame(n.time, n.fps, n.duration) +
            " · " +
            n.time.toFixed(2) +
            " s · "
          : "") +
          (n.group?.mode === "time" &&
          Number.isFinite(n.group.time) &&
          n.group.time > n.time + 1e-6
            ? "总轴 " + n.group.time.toFixed(2) + " s · "
            : "") +
          n.angle +
          " · 原记录 V" +
          n.rev,
      );
      load.append(title, meta, el("span", "", n.note));
      load.title = noteTitle(n);
      load.onclick = () => {
        $("reviewDlg").close();
        open(n);
      };
      const del = el("button", "deleteNote");
      del.title = "删除这条本地意见";
      del.setAttribute("aria-label", del.title);
      del.innerHTML = icon("trash");
      del.onclick = () => {
        if (confirm === del) return save(n, true);
        if (confirm) {
          confirm.innerHTML = icon("trash");
          confirm.classList.remove("confirm");
        }
        confirm = del;
        del.textContent = "确认删除";
        del.classList.add("confirm");
      };
      row.append(load, del);
      list.append(row);
    }
  }
  $("findNote").oninput = renderList;
  $("onlyClip").onclick = () => {
    const b = $("onlyClip");
    b.setAttribute(
      "aria-pressed",
      String(b.getAttribute("aria-pressed") !== "true"),
    );
    renderList();
  };
  $("copyNotes").onclick = async () => {
    const entries = filtered.slice();
    $("reviewDlg").close();
    await copy(
      entries
        .map(
          (n, i) =>
            "【" + (i + 1) + "/" + entries.length + "】\n" + feedback(n),
        )
        .join("\n\n"),
      "已复制 " + entries.length + " 条意见，粘贴给 AI 即可",
    );
  };
  $("reviews").onclick = () => {
    pause();
    $("findNote").value = "";
    $("onlyClip").setAttribute("aria-pressed", "false");
    renderList();
    $("reviewDlg").showModal();
    $("reviewList").scrollTop = 0;
  };
  $("closeReviews").onclick = () => $("reviewDlg").close();

  const selected = () => history[$("draftList").selectedIndex];
  $("history").onclick = () => {
    pause();
    $("draftList").replaceChildren(
      ...history.map((n) => new Option(noteTitle(n))),
    );
    $("draftList").onchange();
    $("drafts").showModal();
  };
  $("draftList").onchange = () => {
    const n = selected();
    $("draftText").value = feedback(n);
    $("restoreDraft").disabled = !available(n);
    $("restoreDraft").title = available(n)
      ? "回到当时的画面继续编辑"
      : "先重新打开相同版本的文件";
  };
  $("restoreDraft").onclick = () => {
    const n = selected();
    $("drafts").close();
    history.splice(history.indexOf(n), 1);
    open(n);
  };
  $("copyDraft").onclick = async () => {
    try {
      await navigator.clipboard.writeText($("draftText").value);
      $("drafts").close();
      toast("已复制原版反馈");
    } catch {
      $("draftText").select();
    }
  };
  $("closeDrafts").onclick = () => $("drafts").close();
  return {
    sync,
    archive,
    open,
    start,
    navigate,
    get saving() {
      return saving;
    },
  };
}
