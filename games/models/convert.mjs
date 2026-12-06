/* Turns the GLB files that Forma exports into small JSON the games embed.
   Run: node games/models/convert.mjs <folder with .glb files>. Positions are 16 bit, normals 8 bit, one entry per part. */
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const folder = process.argv[2] ?? here;
const SIZES = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const COUNT = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

function read(glb) {
  const jsonLength = glb.readUInt32LE(12);
  const json = JSON.parse(glb.subarray(20, 20 + jsonLength).toString('utf8'));
  const binary = glb.subarray(20 + jsonLength + 8);
  const access = index => {
    const a = json.accessors[index], view = json.bufferViews[a.bufferView], Type = SIZES[a.componentType];
    const start = (view.byteOffset ?? 0) + (a.byteOffset ?? 0), width = COUNT[a.type];
    const stride = view.byteStride ?? width * Type.BYTES_PER_ELEMENT;
    const out = new Type(a.count * width);
    for (let i = 0; i < a.count; i++) {
      const bytes = binary.subarray(start + i * stride, start + i * stride + width * Type.BYTES_PER_ELEMENT);
      out.set(new Type(Uint8Array.from(bytes).buffer), i * width);
    }
    return out;
  };
  return { json, access };
}

for (const file of readdirSync(folder).filter(name => name.endsWith('.glb'))) {
  const { json, access } = read(readFileSync(join(folder, file)));
  const parts = [];
  // A node may be moved, turned and scaled (Forma shares one mesh between equal parts).
  const turn = ([x, y, z], [a, b, c, w]) => {
    const tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x);
    return [x + w * tx + b * tz - c * ty, y + w * ty + c * tx - a * tz, z + w * tz + a * ty - b * tx];
  };
  const walk = (index, chain) => {
    const node = json.nodes[index];
    if (node.matrix) throw new Error(`${file}: node ${node.name} has a matrix this script does not apply`);
    const nodes = [node, ...chain];
    const place = (point, normal) => nodes.reduce((value, n) => {
      const scale = n.scale ?? [1, 1, 1];
      let out = value.map((v, axis) => normal ? v / scale[axis] : v * scale[axis]);
      if (n.rotation) out = turn(out, n.rotation);
      return normal ? out : out.map((v, axis) => v + (n.translation?.[axis] ?? 0));
    }, point);
    for (const primitive of node.mesh === undefined ? [] : json.meshes[node.mesh].primitives) {
      const position = access(primitive.attributes.POSITION), normal = access(primitive.attributes.NORMAL), indices = access(primitive.indices);
      const material = json.materials[primitive.material], pbr = material.pbrMetallicRoughness ?? {};
      const p = new Int16Array(position.length), n = new Int8Array(normal.length);
      for (let i = 0; i < position.length; i += 3) {
        place([position[i], position[i + 1], position[i + 2]], false).forEach((v, axis) => { p[i + axis] = Math.round(v * 4000); });
        const v = place([normal[i], normal[i + 1], normal[i + 2]], true), length = Math.hypot(...v) || 1;
        v.forEach((value, axis) => { n[i + axis] = Math.round(value / length * 127); });
      }
      if (position.length / 3 > 65535) throw new Error(`${file}: too many vertices in ${node.name}`);
      const b64 = array => Buffer.from(array.buffer, array.byteOffset, array.byteLength).toString('base64');
      parts.push({
        g: node.name.split('__')[0], k: material.name,
        c: (pbr.baseColorFactor ?? [1, 1, 1, 1]).slice(0, 3).map(v => +v.toFixed(4)),
        m: +(pbr.metallicFactor ?? 0).toFixed(2), r: +(pbr.roughnessFactor ?? 0.5).toFixed(2),
        p: b64(p), n: b64(n), i: b64(Uint16Array.from(indices)),
      });
    }
    for (const child of node.children ?? []) walk(child, nodes);
  };
  for (const root of json.scenes?.[0]?.nodes ?? json.nodes.map((_, i) => i)) walk(root, []);
  const out = join(here, file.replace('.glb', '.json'));
  writeFileSync(out, JSON.stringify(parts));
  console.log(file, parts.length, 'parts', Math.round(JSON.stringify(parts).length / 1024), 'KB');
}
