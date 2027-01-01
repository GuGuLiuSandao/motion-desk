import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const text = (file) =>
  readFileSync(file, "utf8").replaceAll("\r\n", "\n").trim();
const cargo = (...args) =>
  execFileSync("cargo", args, {
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
  });

function nativePackages(target) {
  const host =
    target ||
    execFileSync("rustc", ["-vV"], { encoding: "utf8" })
      .match(/^host: (.+)$/m)[1]
      .trim();
  const metadata = JSON.parse(
    cargo(
      "metadata",
      "--locked",
      "--format-version=1",
      "--filter-platform",
      host,
    ),
  );
  const runtime = new Set(
    cargo(
      "tree",
      "--workspace",
      "--locked",
      "--target",
      host,
      "--features",
      "motion-desk/custom-protocol",
      "--edges",
      "normal,no-proc-macro",
      "--prefix",
      "none",
      "--format",
      "{p}",
    )
      .split(/\r?\n/)
      .map((s) => s.split(" (")[0]),
  );
  return metadata.packages.filter(
    (p) => p.source && runtime.has(p.name + " v" + p.version),
  );
}

export function writeNotices(destination, native = false, target) {
  const mit = text("LICENSE");
  const summary = text("THIRD_PARTY_NOTICES.md");
  const documents = new Map();
  function include(label, body) {
    if (!documents.has(body)) documents.set(body, []);
    documents.get(body).push(label);
  }
  function collect(label, dir) {
    const files = readdirSync(dir, { withFileTypes: true })
      .filter(
        (f) =>
          f.isFile() &&
          /^(licen[cs]e|copyright|copying|notice|unlicense)/i.test(f.name),
      )
      .map((f) => f.name)
      .sort();
    for (const file of files)
      include(label + " / " + file, text(join(dir, file)));
    return files.length;
  }
  const locks = JSON.parse(text("package-lock.json")).packages;
  const packages = [];
  for (const name of Object.keys(locks[""].dependencies).sort()) {
    const dir = "node_modules/" + name;
    const { version, license, resolved } = locks[dir];
    const label = name + " " + version;
    if (!summary.includes(resolved))
      throw Error("Update THIRD_PARTY_NOTICES.md for " + label);
    if (!collect(label, dir)) throw Error("Missing license for " + label);
    packages.push(label + " [" + license + "] " + resolved);
  }
  if (native) {
    const crates = nativePackages(target);
    for (const p of crates) {
      const label = p.name + " " + p.version;
      packages.push(
        label +
          " [" +
          p.license +
          "] https://crates.io/api/v1/crates/" +
          p.name +
          "/" +
          p.version +
          "/download",
      );
      if (collect(label, dirname(p.manifest_path))) continue;
      // Some multi-crate projects publish only a repository-level license.
      if (
        p.repository === "https://github.com/madsmtm/objc2" &&
        p.license.includes("MIT")
      ) {
        include(
          label + " / MIT",
          "objc2 contributors (https://github.com/madsmtm/objc2)\n\n" +
            mit.slice(mit.indexOf("Permission is hereby granted")),
        );
      } else if (
        p.repository === "https://github.com/wravery/webview2-rs" &&
        p.license === "MIT"
      ) {
        include(
          label + " / MIT",
          mit.replace("2026-2027 GuGuLiuSandao", "2021 Bill Avery"),
        );
      } else if (p.name === "alloc-stdlib" && p.license === "BSD-3-Clause") {
        const sibling = crates.find(
          (q) => q.name === "alloc-no-stdlib" && q.repository === p.repository,
        );
        include(
          label + " / BSD-3-Clause",
          text(join(dirname(sibling.manifest_path), "LICENSE")),
        );
      } else throw Error("Missing license for " + label);
    }
  }
  const sections = [mit, summary, packages.sort().join("\n")];
  for (const [body, labels] of documents)
    sections.push(labels.join("\n") + "\n\n" + body);
  writeFileSync(
    destination,
    sections.join("\n\n----------------------------------------\n\n") + "\n",
  );
  console.log("License notices:", packages.length, "packages");
}
