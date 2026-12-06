// STL reading and writing, written for this project.

/** Binary or ASCII STL → flat triangle positions. Written for this project. */
export function parseStl(bytes: Uint8Array): { positions: Float32Array<ArrayBuffer> } {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length >= 84) {
    const n = dv.getUint32(80, true);
    if (84 + n * 50 === bytes.length) {
      const pos = new Float32Array(n * 9);
      for (let t = 0; t < n; t++) {
        const o = 84 + t * 50 + 12; // skip the facet normal
        for (let k = 0; k < 9; k++) pos[t * 9 + k] = dv.getFloat32(o + k * 4, true);
      }
      return { positions: pos };
    }
  }
  const text = new TextDecoder().decode(bytes);
  const nums: number[] = [];
  const re = /vertex\s+([-+\d.eE]+)\s+([-+\d.eE]+)\s+([-+\d.eE]+)/g;
  for (let m = re.exec(text); m; m = re.exec(text)) nums.push(+m[1], +m[2], +m[3]);
  if (!nums.length || nums.length % 9) throw new Error("This doesn't look like a valid STL file.");
  return { positions: new Float32Array(nums) };
}

/** Flat triangle positions → binary STL (80-byte header, 50 bytes per triangle). Written for this project. */
export function writeBinaryStl(positions: Float32Array<ArrayBuffer>): Uint8Array {
  const n = positions.length / 9;
  const out = new Uint8Array(84 + n * 50);
  const dv = new DataView(out.buffer);
  out.set(new TextEncoder().encode("Compression Lab binary STL"), 0);
  dv.setUint32(80, n, true);
  for (let t = 0; t < n; t++) {
    const p = (i: number) => positions[t * 9 + i];
    const ux = p(3) - p(0), uy = p(4) - p(1), uz = p(5) - p(2);
    const vx = p(6) - p(0), vy = p(7) - p(1), vz = p(8) - p(2);
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1; nx /= len; ny /= len; nz /= len;
    const o = 84 + t * 50;
    dv.setFloat32(o, nx, true); dv.setFloat32(o + 4, ny, true); dv.setFloat32(o + 8, nz, true);
    for (let k = 0; k < 9; k++) dv.setFloat32(o + 12 + k * 4, p(k), true);
  }
  return out;
}
