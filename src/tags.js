import { invoke, isTauri } from "@tauri-apps/api/core";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";

// Same bytes, same library entry even if the file has been renamed.
export function assetId(buffer) {
  return bytesToHex(sha256(new Uint8Array(buffer)));
}
export async function tagsFor(asset) {
  if (isTauri()) return invoke("load_tags", { asset });
  return JSON.parse(localStorage.getItem("tags/" + asset) || "{}");
}
export async function saveTags(asset, clip, labels) {
  if (isTauri()) return invoke("save_tags", { asset, clip, labels });
  const data = await tagsFor(asset);
  data[clip] = labels;
  localStorage.setItem("tags/" + asset, JSON.stringify(data));
}
