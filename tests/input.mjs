// In-memory GLB for the file picker. A triangle and two keyframes are enough
// to exercise the real loader, renderer and per-clip controls.
export function inputFile(
  distance = 1,
  duration = 1,
  names = Array.from({ length: 6 }, (_, i) => "Test " + (i + 1)),
) {
  const data = Buffer.from(
    new Float32Array([
      -1,
      0,
      0,
      1,
      0,
      0,
      0,
      1,
      0,
      0,
      1,
      0,
      0,
      0,
      distance,
      0,
      0,
    ]).buffer,
  );
  data.writeFloatLE(duration, 40);
  const json = JSON.stringify({
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    buffers: [{ byteLength: data.length }],
    bufferViews: [
      { buffer: 0, byteLength: 36 },
      { buffer: 0, byteOffset: 36, byteLength: 8 },
      { buffer: 0, byteOffset: 44, byteLength: 24 },
    ],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: 3,
        type: "VEC3",
        min: [-1, 0, 0],
        max: [1, 1, 0],
      },
      {
        bufferView: 1,
        componentType: 5126,
        count: 2,
        type: "SCALAR",
        min: [0],
        max: [duration],
      },
      { bufferView: 2, componentType: 5126, count: 2, type: "VEC3" },
    ],
    animations: names.length
      ? names.map((name) => ({
          name,
          samplers: [{ input: 1, output: 2 }],
          channels: [{ sampler: 0, target: { node: 0, path: "translation" } }],
        }))
      : undefined,
  });
  const metadata = Buffer.from(
    json + " ".repeat((4 - (Buffer.byteLength(json) % 4)) % 4),
  );
  const header = Buffer.alloc(20);
  header.write("glTF");
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(28 + metadata.length + data.length, 8);
  header.writeUInt32LE(metadata.length, 12);
  header.write("JSON", 16);
  const bin = Buffer.alloc(8);
  bin.writeUInt32LE(data.length);
  bin.write("BIN", 4);
  return {
    name: "test.glb",
    mimeType: "model/gltf-binary",
    buffer: Buffer.concat([header, metadata, bin, data]),
  };
}
