// Scope path rewriting to release builds. Keep local paths for debugging.
import { writeNotices } from "./notices.mjs";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
process.chdir(root);
const home = homedir();
const { env } = process;
const target = resolve(env.CARGO_TARGET_DIR || "target");
const release = join(target, "release");
const mappings = new Map();
function remap(path, label) {
  const absolute = resolve(path);
  mappings.set(absolute, label);
  if (existsSync(absolute)) mappings.set(realpathSync(absolute), label);
}
remap(home, "home");
remap(root, "motion-desk");
remap(target, "build");
remap(env.RUSTUP_HOME || join(home, ".rustup"), "rustup");
remap(env.CARGO_HOME || join(home, ".cargo"), "cargo");

// rustc uses the last matching mapping. Use Cargo's encoded form so spaces
// in user names, checkouts, and custom Cargo paths remain intact.
const paths = [...mappings.keys()].sort((a, b) => a.length - b.length);
const flags =
  env.CARGO_ENCODED_RUSTFLAGS?.split("\x1f") ??
  (env.RUSTFLAGS || "").split(/\s+/).filter(Boolean);
for (const path of paths)
  flags.push(`--remap-path-prefix=${path}=${mappings.get(path)}`);
env.CARGO_ENCODED_RUSTFLAGS = flags.join("\x1f");
delete env.RUSTFLAGS;

function check(file) {
  const bytes = readFileSync(file);
  for (const path of paths) {
    for (const str of new Set([
      path,
      path.replaceAll("\\", "/"),
      path.replaceAll("\\", "\\\\"),
    ])) {
      if (bytes.includes(str) || bytes.includes(Buffer.from(str, "utf16le")))
        throw Error(
          `Local build path detected in ${file}. Do not distribute this artifact.`,
        );
    }
  }
}
function checkDir(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const file = join(dir, entry.name);
    if (entry.isDirectory()) checkDir(file);
    else if (entry.isFile()) check(file);
  }
}
const run = (cmd, ...args) =>
  execFileSync(cmd, args, { stdio: "inherit", env });
const exe = process.platform === "win32" ? ".exe" : "";
const mode = process.argv[2];
if (!["cli", "desktop", "app", "nsis", "verify"].includes(mode))
  throw Error("Unknown release mode");
const build = ["build", "--locked", "--release", "-p", "motion-bridge"];
if (mode === "desktop") {
  run(process.execPath, env.npm_execpath, "run", "build");
  run(
    "cargo",
    ...build,
    "-p",
    "motion-desk",
    "--features",
    "motion-desk/custom-protocol",
  );
} else if (mode !== "verify") {
  run("cargo", ...build);
}
const filename = "THIRD_PARTY_NOTICES.txt";
const notices = join(release, filename);
if (mode !== "verify") writeNotices(notices, true);
check(notices);
check(join(release, "motionctl" + exe));
if (mode === "app" || mode === "nsis") {
  run(
    process.execPath,
    "node_modules/@tauri-apps/cli/tauri.js",
    "build",
    "--bundles",
    mode,
    "--config",
    JSON.stringify({
      bundle: {
        resources: {
          [relative("src-tauri", notices).replaceAll("\\", "/")]: filename,
        },
      },
    }),
  );
}
if (mode !== "cli") {
  check(join(release, "motion-desk" + exe));
  checkDir("dist");
}
if (mode === "app" || mode === "nsis" || mode === "verify") {
  const folder = join(release, "bundle", exe ? "nsis" : "macos");
  if (exe) {
    if (!readdirSync(folder).some((name) => name.endsWith(".exe")))
      throw Error("Missing installer");
    checkDir(folder);
  } else {
    const app = join(folder, "动览.app");
    // On a local Mac the linker signs only the executable. Seal the bundle
    // as well, leaving any identity supplied to Tauri untouched.
    if (
      mode === "app" &&
      !existsSync(join(app, "Contents", "_CodeSignature"))
    ) {
      run("codesign", "--force", "--sign", "-", app);
    }
    run("codesign", "--verify", "--strict", app);
    checkDir(app);
    const bundled = readFileSync(join(app, "Contents", "Resources", filename));
    if (!bundled.equals(readFileSync(notices)))
      throw Error("Bundled notices are stale");
  }
}
console.log("Release path check passed:", mode);
