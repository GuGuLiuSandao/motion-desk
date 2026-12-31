// A self-contained skinned GLB. The fixture goes through the same binary
// importer as an artist's export, without checking a model into the project.
import * as T from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

export async function performer(revision = 1) {
  const scene = new T.Scene();
  const bones = [],
    parts = [];
  function joint(name, parent, ...offset) {
    const b = new T.Bone();
    b.name = name;
    b.position.set(...offset);
    parent.add(b);
    bones.push(b);
    return b;
  }
  function piece(bone, color, offset, size, round = 0) {
    const geo = round
      ? new RoundedBoxGeometry(...size, 1, round)
      : new T.SphereGeometry(1, 12, 8).toNonIndexed().scale(...size);
    const v = bone.getWorldPosition(new T.Vector3());
    geo.translate(v.x + offset[0], v.y + offset[1], v.z + offset[2]);
    geo.deleteAttribute("uv");
    const count = geo.attributes.position.count;
    const fill = new T.Color(color);
    const colors = new T.Float32BufferAttribute(new Float32Array(count * 3), 3);
    const weights = new T.Float32BufferAttribute(
      new Float32Array(count * 4),
      4,
    );
    const indices = new T.Uint16BufferAttribute(new Uint16Array(count * 4), 4);
    for (let i = 0; i < count; i++) {
      colors.setXYZ(i, fill.r, fill.g, fill.b);
      weights.setX(i, 1);
      indices.setX(i, bones.indexOf(bone));
    }
    geo.setAttribute("color", colors);
    geo.setAttribute("skinWeight", weights);
    geo.setAttribute("skinIndex", indices);
    parts.push(geo);
  }
  const shell = 0xe1e9ef,
    dark = 0x273447,
    visor = 0x102131,
    paint = revision > 1 ? 0x63d7d0 : 0xff9748;
  const root = joint("Hips", scene, 0, 0.96, 0);
  const chest = joint("Spine", root, 0, 0.14, 0);
  const head = joint("Head", chest, 0, 0.45, 0);
  piece(root, dark, [0, 0.025, 0], [0.19, 0.156, 0.139]);
  piece(root, paint, [0, 0.045, 0], [0.355, 0.06, 0.272], 0.027);
  piece(chest, dark, [0, 0.09, 0], [0.158, 0.22, 0.12]);
  piece(chest, shell, [0, 0.245, 0], [0.414, 0.32, 0.287], 0.094);
  piece(chest, paint, [0, 0.276, 0.129], [0.227, 0.045, 0.046], 0.02);
  piece(chest, paint, [0, 0.275, -0.12], [0.147, 0.173, 0.079], 0.024);
  piece(chest, dark, [0, 0.41, 0], [0.084, 0.093, 0.084]);
  piece(head, shell, [0, 0.145, 0.02], [0.147, 0.175, 0.156]);
  piece(head, visor, [0, 0.14, 0.093], [0.142, 0.107, 0.108]);
  piece(head, 0x79dde6, [0, 0.135, 0.196], [0.091, 0.021, 0.018], 0.009);
  const limbs = [-1, 1].map((side) => {
    const id = side === 1 ? "Left" : "Right";
    const arm = joint(id + "Arm", chest, side * 0.256, 0.29, 0);
    const elbow = joint(id + "Elbow", arm, 0, -0.31, 0);
    const thigh = joint(id + "Thigh", root, side * 0.109, 0, 0);
    const knee = joint(id + "Knee", thigh, 0, -0.437, 0);
    const foot = joint(id + "Ankle", knee, 0, -0.431, 0);
    piece(head, paint, [side * 0.142, 0.129, 0], [0.032, 0.068, 0.068]);
    piece(arm, dark, [0, -0.155, 0], [0.067, 0.222, 0.066]);
    piece(arm, paint, [0, -0.05, 0], [0.096, 0.132, 0.104]);
    piece(elbow, dark, [0, 0, 0], [0.072, 0.074, 0.076]);
    piece(elbow, shell, [0, -0.146, 0], [0.078, 0.167, 0.079]);
    piece(elbow, dark, [0, -0.317, 0.017], [0.069, 0.089, 0.072]);
    piece(thigh, dark, [0, -0.21, 0], [0.103, 0.267, 0.117]);
    piece(thigh, shell, [0, -0.19, 0.011], [0.106, 0.179, 0.126]);
    piece(knee, dark, [0, 0, 0], [0.093, 0.107, 0.101]);
    piece(knee, paint, [0, -0.017, 0.086], [0.077, 0.074, 0.039]);
    piece(knee, shell, [0, -0.224, -0.01], [0.084, 0.211, 0.096]);
    piece(foot, dark, [0, -0.013, 0.06], [0.18, 0.144, 0.338], 0.055);
    piece(foot, paint, [0, -0.073, 0.06], [0.184, 0.038, 0.34], 0.018);
    return { side, arm, elbow, thigh, knee, foot };
  });
  const mesh = new T.SkinnedMesh(
    mergeGeometries(parts),
    new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.54 }),
  );
  scene.add(mesh);
  scene.updateMatrixWorld(true);
  mesh.bind(new T.Skeleton(bones));
  const durations =
    revision === 1 ? [0.8, 1.6, 2.4, 4, 1.2, 3.2] : [1, 2, 3, 5, 1.5, 4];
  const names = [
    "疾跑 · Sprint",
    "起跳 · Jump",
    "侧踢 · Kick",
    "待机 · Idle",
    "行走 · Walk",
    "示意 · Wave",
  ];
  const animations = durations.map((d, index) => {
    const times = [],
      moves = [],
      tracks = new Map();
    const rotate = (b, x = 0, y = 0, z = 0) => {
      if (!tracks.has(b)) tracks.set(b, []);
      tracks
        .get(b)
        .push(
          ...new T.Quaternion().setFromEuler(new T.Euler(x, y, z)).toArray(),
        );
    };
    const frames = Math.round(d * 30);
    // V2 changes the actual takeoff and right knee bend as well as duration.
    // At the same phase reviewers should see different poses on both sides.
    const revisedJump = revision > 1 && index === 1;
    for (let i = 0; i <= frames; i++) {
      const u = i / frames,
        phase = revisedJump ? u + 0.035 * Math.sin(Math.PI * u) : u,
        a = phase * 2 * Math.PI,
        gait = Math.sin(a);
      const run = index === 0,
        walking = index === 4;
      const jump = index === 1 ? Math.max(0, -Math.cos(a)) : 0;
      const tuck = index === 1 ? Math.sin(a) ** 6 : 0;
      const kick = index === 2 ? Math.sin(Math.PI * u) ** 6 : 0;
      const wave = index === 5 ? Math.sin(Math.PI * u) ** 2 : 0;
      const bend = run ? 0.27 : walking ? 0.08 : 0.43 * tuck;
      const stride = run ? 0.94 : walking ? 0.48 : 0;
      const bob = run
        ? 0.093 * gait ** 2
        : walking
          ? 0.032 * Math.cos(2 * a)
          : 0.018 * gait;
      times.push((i * d) / frames);
      moves.push(
        -0.11 * kick,
        0.947 + bob - 0.22 * tuck + 0.34 * jump - (run ? 0.094 : 0),
        0,
      );
      rotate(root, 0, stride * 0.11 * gait, 0.11 * kick);
      rotate(
        chest,
        bend - 0.09 * jump,
        -0.38 * stride * gait + kick * 0.4,
        kick * 0.16,
      );
      rotate(head, -bend * 0.61, index === 3 ? 0.52 * gait : kick * 0.57);
      for (const { side, arm, elbow, thigh, knee, foot } of limbs) {
        const swing = gait * side;
        const lead = side === 1;
        const lift = stride * (0.24 + 0.58 * Math.max(0, -side * Math.cos(a)));
        const hip =
          -stride * swing - lift - 0.73 * tuck - jump * (lead ? 1.07 : 0.35);
        const leg =
          2 * lift +
          1.45 * tuck +
          (lead ? 1 : revisedJump ? 1.07 : 1.48) * jump;
        rotate(
          thigh,
          hip - (lead ? kick * 0.58 : 0),
          0,
          lead ? 1.47 * kick : -0.06 * kick,
        );
        rotate(knee, leg + (lead ? 0.38 * Math.sin(a) * kick : 0));
        rotate(foot, -(hip + leg) * 0.69 + jump * 0.46);
        rotate(
          arm,
          stride * swing * 0.98 +
            0.68 * tuck -
            jump * (revisedJump ? (lead ? 1.25 : 2.48) : 2.41),
          0,
          side * (0.13 + kick * 0.91 + (lead ? wave * 2.29 : 0)),
        );
        rotate(
          elbow,
          -(run ? 1.36 : 0.27) - kick * 0.61,
          0,
          lead ? wave * (0.91 + 0.6 * Math.sin(a * 4)) : 0,
        );
      }
    }
    return new T.AnimationClip(names[index], d, [
      new T.VectorKeyframeTrack("Hips.position", times, moves),
      ...Array.from(
        tracks,
        ([b, values]) =>
          new T.QuaternionKeyframeTrack(b.name + ".quaternion", times, values),
      ),
    ]);
  });
  // Node has Blob but some versions don't provide FileReader for GLTFExporter.
  const reader = globalThis.FileReader;
  globalThis.FileReader ??= class {
    async readAsArrayBuffer(blob) {
      this.result = await blob.arrayBuffer();
      this.onloadend();
    }
  };
  try {
    const data = await new GLTFExporter().parseAsync(scene, {
      binary: true,
      animations,
    });
    return {
      name: "Studio-" + revision + ".glb",
      mimeType: "model/gltf-binary",
      buffer: Buffer.from(data),
    };
  } finally {
    if (!reader) delete globalThis.FileReader;
  }
}
