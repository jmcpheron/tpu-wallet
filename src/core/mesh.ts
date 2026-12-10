import type { Manifold } from 'manifold-3d';

/** An indexed triangle mesh in millimetres, counter-clockwise from outside. */
export interface TriMesh {
  /** x, y, z per vertex. */
  positions: Float32Array;
  /** Three vertex indices per triangle. */
  indices: Uint32Array;
}

export interface SolidStats {
  triangles: number;
  volumeMm3: number;
  massGrams: number;
  /** Metres of 1.75 mm filament. */
  filamentMetres: number;
  min: [number, number, number];
  max: [number, number, number];
}

/** g/cm³. Typical for 95A TPU; brands run from about 1.20 to 1.23. */
export const TPU_DENSITY = 1.21;
const FILAMENT_DIAMETER = 1.75;

export function meshOf(solid: Manifold): TriMesh {
  const mesh = solid.getMesh();
  const stride = mesh.numProp;
  const count = mesh.vertProperties.length / stride;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = mesh.vertProperties[i * stride]!;
    positions[i * 3 + 1] = mesh.vertProperties[i * stride + 1]!;
    positions[i * 3 + 2] = mesh.vertProperties[i * stride + 2]!;
  }
  return { positions, indices: new Uint32Array(mesh.triVerts) };
}

export function statsOf(solid: Manifold): SolidStats {
  const volumeMm3 = solid.volume();
  const box = solid.boundingBox();
  const filamentArea = Math.PI * (FILAMENT_DIAMETER / 2) ** 2;
  return {
    triangles: solid.numTri(),
    volumeMm3,
    massGrams: (volumeMm3 / 1000) * TPU_DENSITY,
    filamentMetres: volumeMm3 / filamentArea / 1000,
    min: [box.min[0], box.min[1], box.min[2]],
    max: [box.max[0], box.max[1], box.max[2]],
  };
}
