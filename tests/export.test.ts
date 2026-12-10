import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { DEFAULT_PARAMS, meshOf, statsOf, toStl, toThreeMf, TPU_DENSITY, type TriMesh } from '../src/core/index.ts';
import { withWallet } from './kernel.ts';

/** A unit tetrahedron, wound counter-clockwise from outside. */
const TETRA: TriMesh = {
  positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]),
  indices: new Uint32Array([0, 2, 1, 0, 1, 3, 1, 2, 3, 0, 3, 2]),
};

describe('STL export', () => {
  it('writes a well-formed binary STL', () => {
    const stl = toStl(TETRA, 'test');
    const view = new DataView(stl.buffer);
    expect(stl.length).toBe(84 + 4 * 50);
    expect(view.getUint32(80, true)).toBe(4);
    // First triangle lies in the z = 0 plane and faces down.
    expect([view.getFloat32(84, true), view.getFloat32(88, true), view.getFloat32(92, true)]).toEqual([0, 0, -1]);
    // Not mistakable for ASCII STL, which starts with "solid".
    expect(strFromU8(stl.slice(0, 5))).not.toBe('solid');
  });
});

describe('3MF export', () => {
  it('writes a package with the three required parts', () => {
    const files = unzipSync(toThreeMf(TETRA, { title: 'Test <wallet>', extra: { width: '105' } }));
    expect(Object.keys(files).sort()).toEqual(['3D/3dmodel.model', '[Content_Types].xml', '_rels/.rels']);

    const model = strFromU8(files['3D/3dmodel.model']!);
    expect(model).toContain('unit="millimeter"');
    expect(model.match(/<vertex /g)).toHaveLength(4);
    expect(model.match(/<triangle /g)).toHaveLength(4);
    expect(model).toContain('<metadata name="Title">Test &lt;wallet&gt;</metadata>');
    expect(model).toContain('<metadata name="width">105</metadata>');
    expect(model).toContain('<vertex x="1" y="0" z="0"/>');
  });
});

describe('wallet mesh', () => {
  it('is a closed, consistently wound mesh whose stats agree with the solid', async () => {
    await withWallet(DEFAULT_PARAMS, (solid) => {
      const mesh = meshOf(solid);
      const stats = statsOf(solid);
      expect(mesh.indices.length).toBe(stats.triangles * 3);

      // In a closed, consistently wound mesh every directed edge is matched by
      // exactly one edge running the other way.
      const edges = new Map<string, number>();
      for (let i = 0; i < mesh.indices.length; i += 3) {
        for (let j = 0; j < 3; j++) {
          const a = mesh.indices[i + j]!;
          const b = mesh.indices[i + ((j + 1) % 3)]!;
          edges.set(`${a}>${b}`, (edges.get(`${a}>${b}`) ?? 0) + 1);
        }
      }
      for (const [key, count] of edges) {
        const [a, b] = key.split('>');
        expect(count).toBe(1);
        expect(edges.get(`${b}>${a}`)).toBe(1);
      }

      // Volume by the divergence theorem, straight from the exported triangles.
      const p = mesh.positions;
      let six = 0;
      for (let i = 0; i < mesh.indices.length; i += 3) {
        const a = mesh.indices[i]! * 3, b = mesh.indices[i + 1]! * 3, c = mesh.indices[i + 2]! * 3;
        six +=
          p[a]! * (p[b + 1]! * p[c + 2]! - p[b + 2]! * p[c + 1]!) -
          p[a + 1]! * (p[b]! * p[c + 2]! - p[b + 2]! * p[c]!) +
          p[a + 2]! * (p[b]! * p[c + 1]! - p[b + 1]! * p[c]!);
      }
      expect(six / 6).toBeCloseTo(stats.volumeMm3, -1);
      expect(stats.massGrams).toBeCloseTo((stats.volumeMm3 / 1000) * TPU_DENSITY, 9);
      expect(stats.massGrams).toBeGreaterThan(20);
      expect(stats.massGrams).toBeLessThan(120);
    });
  });
});
