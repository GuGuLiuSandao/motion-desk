// End-to-end Windows regression. Each process uses a new WebView2 profile.
// The second launch shares only the local library and the fixture bytes.
import { strict as assert } from "node:assert";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { setTimeout as delay } from "node:timers/promises";
import { once } from "node:events";
import { mkdir, mkdtemp, writeFile, readFile, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { performer } from "./performer.mjs";

if (process.platform !== "win32")
  throw Error("This test uses Windows WebView2");
const run = promisify(execFile);
const cli = resolve("target/release/motionctl.exe");
const reports = resolve("test-results/review");
await mkdir(reports, { recursive: true });
const dir = await mkdtemp(join(reports, "desktop-"));
console.log("Desktop run", dir);
const library = join(dir, "library");
await mkdir(library);
const env = { ...process.env, MOTION_DESK_DATA_DIR: library };
await writeFile(join(library, "fixture-ready"), "motion-desk");
const files = [];
const ctl = async (...args) => {
  const { stdout } = await run(cli, args, {
    env,
    windowsHide: true,
    timeout: 35000,
  });
  return JSON.parse(stdout);
};
for (const v of [1, 2]) {
  const { name, buffer } = await performer(v);
  const path = join(dir, name);
  await writeFile(path, buffer);
  const list = await ctl("list", path);
  const { clips } = list;
  await writeFile(
    join(dir, "list-v" + v + ".json"),
    JSON.stringify(list, null, 2),
  );
  assert.equal(clips.length, 6);
  files.push({ path, clips });
}
const status = async (step) => {
  const state = await ctl("status");
  console.log(
    step,
    state.mode,
    state.slots
      .map((s) => s.slot + " V" + s.version + " " + s.time + "s")
      .join(" / "),
  );
  await writeFile(join(dir, step + ".json"), JSON.stringify(state, null, 2));
  return state;
};
const show = async (file = files[0]) =>
  ctl(
    "show",
    file.path,
    ...file.clips.slice(0, 4).flatMap((c) => ["--clip", c.name]),
    "--paused",
    "--tag",
    "评审",
    "--watch",
  );
async function smokeRelease() {
  // This process is the shipping binary, without the test-only UI driver.
  const child = spawn(resolve("target/release/motion-desk.exe"), [], {
    env: { ...env, WEBVIEW2_USER_DATA_FOLDER: join(dir, "webview-release") },
    stdio: "ignore",
    windowsHide: true,
  });
  const exit = once(child, "exit");
  try {
    const start = Date.now();
    while (
      !(await stat(join(library, "bridge", "viewer.lock")).catch(() => false))
    ) {
      if (child.exitCode !== null || Date.now() - start > 20000)
        throw Error("Release app did not start");
      await delay(100);
    }
    assert.deepEqual((await status("release-empty")).slots, []);
    await show();
    const loaded = await status("release-import");
    assert.equal(loaded.watching, true);
    assert.deepEqual(
      loaded.slots.map((s) => s.name),
      files[0].clips.slice(0, 4).map((c) => c.name),
    );
    await ctl("refresh", files[1].path, "--compare");
    const pair = await status("release-pair");
    assert.equal(pair.comparing, true);
    assert.deepEqual(
      pair.slots.map((s) => [s.file, s.version, s.index]),
      [
        ["Studio-1.glb", 1, 1],
        ["Studio-2.glb", 2, 1],
      ],
    );
    await ctl("refresh", files[1].path, "--compare");
    assert.deepEqual((await status("release-identical")).slots, pair.slots);
  } finally {
    // Only the isolated child created immediately above is owned by this test.
    if (child.exitCode === null) child.kill();
    await exit;
  }
}
async function runPass(pass) {
  // Build/run the test binary, never attach to an existing user window.
  const proc = spawn(
    "cargo",
    [
      "test",
      "--locked",
      "--offline",
      "--release",
      "-p",
      "motion-desk",
      "--features",
      "custom-protocol",
      "--",
      "--ignored",
      "--nocapture",
      "native_test::run_workbench",
    ],
    {
      stdio: "inherit",
      env: {
        ...env,
        WEBVIEW2_USER_DATA_FOLDER: join(dir, "webview-" + pass),
        MOTION_DESK_PASS: pass,
      },
      windowsHide: true,
    },
  );
  const exited = once(proc, "exit");
  const read = (name) =>
    readFile(join(library, pass + "-" + name + ".json"), "utf8")
      .then(JSON.parse)
      .catch((e) => {
        if (e.code !== "ENOENT") throw e;
      });
  async function waitFor(step) {
    while (true) {
      const failure = await read("failure");
      if (failure) throw Error(failure.message);
      const result = await read(step);
      if (result) return result;
      if (proc.exitCode !== null)
        throw Error("Desktop test exited before " + step);
      await delay(150);
    }
  }
  try {
    assert.deepEqual(await waitFor("ready"), { empty: true });
    const state = await show();
    assert.deepEqual(
      state.slots.map((s) => [s.slot, s.file, s.version, s.name, s.tags]),
      files[0].clips
        .slice(0, 4)
        .map((c, i) => ["ABCD"[i], "Studio-1.glb", 1, c.name, ["评审"]]),
    );
    if (pass === "first") {
      const snap = await waitFor("linked");
      assert.equal(snap.noteFrame.trim(), "F18");
      assert.equal(snap.frameRuler, true);
      const linked = await status("linked");
      assert.equal(linked.watching, true);
      assert.equal(linked.mode, "progress");
      assert.equal(linked.dialogOpen, true);
      assert.equal(linked.focus, "B");
      assert.equal(linked.slots[1].savedNotes, 1);
      assert.deepEqual(
        linked.slots.map((s) => s.time),
        [0.3, 0.6, 0.9, 1.5],
      );
      const versions = await ctl("refresh", files[1].path, "--compare");
      await writeFile(
        join(dir, "versions.json"),
        JSON.stringify(versions, null, 2),
      );
      assert.deepEqual(
        versions.slots.map((s) => s.version),
        [1, 2],
      );
      assert.deepEqual(
        versions.slots.map((s) => s.index),
        [2, 2],
      );
      assert.deepEqual(versions.slots[0].tags, ["评审"]);
      assert.deepEqual(versions.slots[1].tags, []);
      await waitFor("returned");
      const returned = await status("returned");
      assert.equal(returned.watching, false);
      assert.equal(returned.comparing, false);
      assert.equal(returned.layout, 4);
      await ctl(
        "show",
        files[1].path,
        ...files[1].clips.flatMap((c) => ["--clip", "#" + c.index]),
        "--paused",
      );
    } else {
      await waitFor("restored");
      const restored = await status("restored");
      assert.equal(restored.slots[1].time, 0.6);
      assert.equal(restored.slots[1].savedNotes, 1);
      // Exercise the native stamp debounce, including an interrupted write.
      await writeFile(files[0].path, await readFile(files[0].path));
      await delay(2300);
      const identical = await status("unchanged");
      assert.equal(identical.slots[1].version, 1);
      assert.equal(identical.dirty, false);
      await writeFile(files[0].path, "incomplete");
      await delay(2300);
      const broken = await status("incomplete");
      assert.match(broken.watchError, /不完整/);
      assert.deepEqual(broken.slots, identical.slots);
      await writeFile(files[0].path, await readFile(files[1].path));
    }
    const done = await waitFor("done");
    assert.equal(done.restored, pass === "reopen");
    if (pass === "reopen") {
      assert.equal(done.frame, "18");
      assert.equal(done.watched, true);
    }
  } finally {
    const [code] = await exited;
    if (code !== 0) console.error("Desktop harness exited with", code);
  }
  assert.equal(proc.exitCode, 0);
}
await smokeRelease();
await runPass("first");
const original = await readFile(files[0].path);
try {
  await runPass("reopen");
} finally {
  await writeFile(files[0].path, original);
}
console.log(
  "Passed: WebView2, motionctl, independent/linked timing, loop, revision switch and SQLite restart",
);
