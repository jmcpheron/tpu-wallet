import { strToU8, zipSync } from 'fflate';
import type { TriMesh } from '../mesh.ts';

export interface ThreeMfMeta {
  title: string;
  description?: string;
  /** Free-form key/value pairs stored as 3MF metadata, e.g. the design parameters. */
  extra?: Record<string, string>;
}

const CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
 <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
 <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
</Types>
`;

const RELS = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
 <Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>
</Relationships>
`;

/**
 * A 3MF package holding one object. Unlike STL it carries units and keeps the
 * mesh indexed, and it has room for metadata, which is where the parameters go
 * so a file can be traced back to the design that made it.
 */
export function toThreeMf(mesh: TriMesh, meta: ThreeMfMeta): Uint8Array {
  const { positions: p, indices } = mesh;
  const parts: string[] = [];
  parts.push(
    '<?xml version="1.0" encoding="UTF-8"?>\n',
    '<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">\n',
    ` <metadata name="Title">${escapeXml(meta.title)}</metadata>\n`,
    ' <metadata name="Application">tpu-wallet</metadata>\n',
  );
  if (meta.description) parts.push(` <metadata name="Description">${escapeXml(meta.description)}</metadata>\n`);
  for (const [key, value] of Object.entries(meta.extra ?? {})) {
    parts.push(` <metadata name="${escapeXml(key)}">${escapeXml(value)}</metadata>\n`);
  }
  parts.push(' <resources>\n  <object id="1" type="model">\n   <mesh>\n    <vertices>\n');
  for (let i = 0; i < p.length; i += 3) {
    parts.push(`     <vertex x="${num(p[i]!)}" y="${num(p[i + 1]!)}" z="${num(p[i + 2]!)}"/>\n`);
  }
  parts.push('    </vertices>\n    <triangles>\n');
  for (let i = 0; i < indices.length; i += 3) {
    parts.push(`     <triangle v1="${indices[i]}" v2="${indices[i + 1]}" v3="${indices[i + 2]}"/>\n`);
  }
  parts.push(
    '    </triangles>\n   </mesh>\n  </object>\n </resources>\n',
    ' <build>\n  <item objectid="1"/>\n </build>\n</model>\n',
  );

  return zipSync(
    {
      '[Content_Types].xml': strToU8(CONTENT_TYPES),
      '_rels/.rels': strToU8(RELS),
      '3D/3dmodel.model': strToU8(parts.join('')),
    },
    { level: 6 },
  );
}

function num(v: number): string {
  // Five decimals is 10 nanometres; trim the zeros that leaves behind.
  const s = v.toFixed(5);
  return s.includes('.') ? s.replace(/\.?0+$/, '') : s;
}

function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
