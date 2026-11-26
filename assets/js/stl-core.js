// F.W.D. STL checks — pure functions, no Three.js, so they can be tested on their own.
// Everything runs in the visitor's browser. Nothing is uploaded.
// Plain script (not a module) so it also works when index.html is opened straight from the folder.
// Everything is available as globalThis.FWDSTL.
(function () {
'use strict';

// Bambu Lab H2C build volumes in mm (width X × depth Y × height Z), per nozzle mode.
const BUILD_VOLUMES = [
  { id: 'right', label: 'right nozzle', size: [305, 320, 325] },
  { id: 'left', label: 'left nozzle', size: [325, 320, 320] },
  { id: 'dual', label: 'both nozzles', size: [300, 320, 320] },
];
const PRINTER_NAME = 'Bambu Lab H2C';
const UNITS = { mm: 1, cm: 10, in: 25.4 };

const MAX_ABS_COORD = 1e7; // beyond this the file is almost certainly broken

class STLError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

/**
 * Look at the raw bytes and decide whether this is a usable STL, before handing it to a parser.
 * Returns { format: 'binary' | 'ascii', triangles }. Throws STLError with a friendly message otherwise.
 */
function inspectSTL(buffer, fileName = '') {
  const bytes = new Uint8Array(buffer);
  const ext = (fileName.split('.').pop() || '').toLowerCase();

  if (bytes.length === 0) throw new STLError('empty', 'This file is empty.');

  // Common mix-ups: other 3D formats.
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    throw new STLError('zip', ext === '3mf'
      ? 'This is a 3MF file. The preview only reads STL files, but you can still send it with your quote.'
      : 'This looks like a ZIP or 3MF file, not an STL. Export your model as STL to preview it here, or send it with your quote.');
  }
  if (['obj', '3mf', 'step', 'stp', 'f3d', 'blend', 'skp'].includes(ext)) {
    throw new STLError('other-format', 'The preview only reads STL files. Export your model as STL to preview it, or send this file with your quote as it is.');
  }

  // Binary STL: 80-byte header, uint32 triangle count, 50 bytes per triangle.
  if (bytes.length >= 84) {
    const count = new DataView(buffer, 80, 4).getUint32(0, true);
    const expected = 84 + count * 50;
    // Some exporters add a few bytes at the end; allow a small amount of trailing data.
    if (count > 0 && bytes.length >= expected && bytes.length - expected < 1024) {
      // byteLength lets the caller trim trailing bytes, so parsers that expect an exact size still work.
      return { format: 'binary', triangles: count, byteLength: expected };
    }
  }

  // ASCII STL: starts with "solid" and has facet/vertex blocks.
  const head = new TextDecoder().decode(bytes.subarray(0, Math.min(bytes.length, 4096)));
  if (/^\s*solid\b/i.test(head)) {
    const text = new TextDecoder().decode(bytes);
    if (/[\u0000-\u0008\u000e-\u001f]/.test(text.slice(0, 20000))) {
      throw new STLError('corrupt', "This STL file seems to be damaged (its size doesn't match its contents). Try exporting it again.");
    }
    const facets = (text.match(/\bfacet\s+normal\b/gi) || []).length;
    const vertices = (text.match(/\bvertex\s+[-+0-9.eE]+\s+[-+0-9.eE]+\s+[-+0-9.eE]+/gi) || []).length;
    if (facets === 0 || vertices === 0) throw new STLError('no-triangles', 'This STL file has no triangles in it, so there is nothing to show.');
    if (vertices !== facets * 3) throw new STLError('corrupt', 'This text STL file is incomplete or damaged. Try exporting it again.');
    return { format: 'ascii', triangles: facets };
  }

  if (bytes.length >= 84) {
    const count = new DataView(buffer, 80, 4).getUint32(0, true);
    if (count === 0) throw new STLError('no-triangles', 'This STL file has no triangles in it, so there is nothing to show.');
    throw new STLError('corrupt', ext === 'stl'
      ? "This STL file seems to be damaged (its size doesn't match its contents). Try exporting it again."
      : "This doesn't look like an STL file. Choose a .stl file exported from your 3D software.");
  }
  throw new STLError('not-stl', "This doesn't look like an STL file. Choose a .stl file exported from your 3D software.");
}

/**
 * Measure a triangle soup (flat [x,y,z, x,y,z, ...], 9 numbers per triangle) in the file's own units.
 * Returns { triangles, min, max, size, volume, closed } where closed is true / false / null (not checked).
 */
function measureMesh(positions, { closedCheckLimit = 600000 } = {}) {
  const n = positions.length;
  if (!n || n % 9) throw new STLError('no-triangles', 'This STL file has no triangles in it, so there is nothing to show.');
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  let volume6 = 0;
  for (let i = 0; i < n; i += 9) {
    const ax = positions[i], ay = positions[i + 1], az = positions[i + 2];
    const bx = positions[i + 3], by = positions[i + 4], bz = positions[i + 5];
    const cx = positions[i + 6], cy = positions[i + 7], cz = positions[i + 8];
    for (let k = 0; k < 9; k++) {
      const v = positions[i + k];
      if (!Number.isFinite(v) || Math.abs(v) > MAX_ABS_COORD) {
        throw new STLError('bad-coordinates', 'This STL file contains broken coordinates, so it cannot be measured. Try exporting it again.');
      }
      const a = k % 3;
      if (v < min[a]) min[a] = v;
      if (v > max[a]) max[a] = v;
    }
    // Signed volume of the tetrahedron (origin, a, b, c) × 6.
    volume6 += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
  }
  const size = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
  if (size.every(s => s === 0)) throw new STLError('degenerate', 'All points in this file are in the same place, so there is no shape to show.');
  const triangles = n / 9;
  const closed = triangles <= closedCheckLimit ? isClosed(positions) : null;
  return { triangles, min, max, size, volume: Math.abs(volume6) / 6, closed };
}

// A mesh is "closed" (watertight) when every edge is shared by exactly two triangles.
function isClosed(positions) {
  const ids = new Map();
  let next = 0;
  const id = i => {
    const key = positions[i] + ',' + positions[i + 1] + ',' + positions[i + 2];
    let v = ids.get(key);
    if (v === undefined) { v = next++; ids.set(key, v); }
    return v;
  };
  const vertexIds = new Uint32Array(positions.length / 3);
  for (let i = 0, j = 0; i < positions.length; i += 3, j++) vertexIds[j] = id(i);
  const edges = new Map();
  const N = next;
  for (let t = 0; t < vertexIds.length; t += 3) {
    for (let e = 0; e < 3; e++) {
      const a = vertexIds[t + e], b = vertexIds[t + (e + 1) % 3];
      if (a === b) continue;
      const key = a < b ? a * N + b : b * N + a;
      edges.set(key, (edges.get(key) || 0) + 1);
    }
  }
  if (edges.size === 0) return false;
  for (const count of edges.values()) if (count !== 2) return false;
  return true;
}

/** Size in mm for a measured size in file units. */
function toMillimetres(size, unit) { const f = UNITS[unit] || 1; return size.map(s => s * f); }

/**
 * Check a size in mm against the build volumes.
 * status: 'fits' (as it is), 'rotate' (fits if turned), 'too-big'.
 */
function checkFit(sizeMm) {
  const fitsIn = (s, v) => s[0] <= v[0] + 1e-6 && s[1] <= v[1] + 1e-6 && s[2] <= v[2] + 1e-6;
  const asIs = BUILD_VOLUMES.find(b => fitsIn(sizeMm, b.size));
  if (asIs) return { status: 'fits', volume: asIs };
  const [a, b, c] = sizeMm;
  const turns = [[a, c, b], [b, a, c], [b, c, a], [c, a, b], [c, b, a]];
  for (const t of turns) {
    const v = BUILD_VOLUMES.find(bv => fitsIn(t, bv.size));
    if (v) return { status: 'rotate', volume: v };
  }
  // How far over the main (right nozzle) volume, per axis.
  const main = BUILD_VOLUMES[0].size;
  const over = sizeMm.map((s, i) => Math.max(0, s - main[i]));
  return { status: 'too-big', volume: BUILD_VOLUMES[0], over };
}

/** A friendly hint when the chosen unit looks wrong. */
function unitHint(size, unit) {
  const largest = Math.max(...toMillimetres(size, unit));
  if (unit === 'mm' && largest < 5) return 'This model is very small in millimetres. If it was designed in inches or centimetres, switch the units above.';
  if (unit !== 'mm' && largest > 2000) return 'This model is very large in these units. Most STL files are in millimetres; try switching back to mm.';
  return '';
}

globalThis.FWDSTL = { BUILD_VOLUMES, PRINTER_NAME, UNITS, STLError, inspectSTL, measureMesh, toMillimetres, checkFit, unitHint };
})();
