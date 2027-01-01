/* 网格寻路：0.75 格 A*（8 方向、禁贴角穿）+ 圆形障碍膨胀 + 视线拉直平滑。
   返回世界坐标路点数组 [{x,z},...]（不含起点，含终点）；不可达返回 []。 */
export function createNav(opts = {}) {
  const half = opts.half || 12;
  const cell = opts.cell || 0.75;
  const inflate = opts.inflate || 0.6;
  const n = Math.round(half * 2 / cell);
  const blocked = new Uint8Array(n * n);
  const idx = (i, j) => j * n + i;
  const cellX = i => -half + (i + 0.5) * cell;
  const cellZ = j => -half + (j + 0.5) * cell;
  const toI = v => Math.min(n - 1, Math.max(0, Math.floor((v + half) / cell)));

  function blockCircle(x, z, r) {
    const R = r + inflate, R2 = R * R;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const dx = cellX(i) - x, dz = cellZ(j) - z;
      if (dx * dx + dz * dz <= R2) blocked[idx(i, j)] = 1;
    }
  }
  function cellBlocked(i, j) {
    return i < 0 || j < 0 || i >= n || j >= n || blocked[idx(i, j)] === 1;
  }
  function isBlocked(x, z) { return cellBlocked(toI(x), toI(z)); }

  function nearestFree(i, j, maxR = 6) {
    if (!cellBlocked(i, j)) return [i, j];
    for (let r = 1; r <= maxR; r++) {
      for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
        if (!cellBlocked(i + di, j + dj)) return [i + di, j + dj];
      }
    }
    return null;
  }

  function lineClear(x0, z0, x1, z1) {
    const d = Math.hypot(x1 - x0, z1 - z0);
    const steps = Math.max(1, Math.ceil(d / (cell * 0.4)));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      if (isBlocked(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t)) return false;
    }
    return true;
  }

  const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.4142], [1, -1, 1.4142], [-1, 1, 1.4142], [-1, -1, 1.4142]];

  function findPath(sx, sz, tx, tz) {
    const s = nearestFree(toI(sx), toI(sz));
    const g = nearestFree(toI(tx), toI(tz));
    if (!s || !g) return [];
    const sid = idx(s[0], s[1]), gid = idx(g[0], g[1]);
    const N = n * n;
    const gScore = new Float32Array(N).fill(Infinity);
    const came = new Int32Array(N).fill(-1);
    const closed = new Uint8Array(N);
    const open = [{ i: s[0], j: s[1], f: Math.hypot(s[0] - g[0], s[1] - g[1]) }];
    gScore[sid] = 0;
    let found = false;
    while (open.length) {
      let bi = 0;
      for (let k = 1; k < open.length; k++) if (open[k].f < open[bi].f) bi = k;
      const cur = open.splice(bi, 1)[0];
      const cid = idx(cur.i, cur.j);
      if (closed[cid]) continue;
      closed[cid] = 1;
      if (cid === gid) { found = true; break; }
      for (const d of DIRS) {
        const ni = cur.i + d[0], nj = cur.j + d[1];
        if (cellBlocked(ni, nj)) continue;
        if (d[0] && d[1] && (cellBlocked(cur.i + d[0], cur.j) || cellBlocked(cur.i, cur.j + d[1]))) continue;
        const nid = idx(ni, nj);
        if (closed[nid]) continue;
        const ng = gScore[cid] + d[2];
        if (ng < gScore[nid]) {
          gScore[nid] = ng;
          came[nid] = cid;
          open.push({ i: ni, j: nj, f: ng + Math.hypot(ni - g[0], nj - g[1]) });
        }
      }
    }
    if (!found) return [];

    const cells = [];
    for (let c = gid; c !== -1; c = came[c]) { cells.push(c); if (c === sid) break; }
    cells.reverse();

    const pts = [];
    pts.push({ x: isBlocked(sx, sz) ? cellX(s[0]) : sx, z: isBlocked(sx, sz) ? cellZ(s[1]) : sz });
    for (let k = 1; k < cells.length - 1; k++) {
      const ci = cells[k] % n, cj = (cells[k] - ci) / n;
      pts.push({ x: cellX(ci), z: cellZ(cj) });
    }
    const gl = cells[cells.length - 1], gi = gl % n, gj = (gl - gi) / n;
    pts.push({ x: isBlocked(tx, tz) ? cellX(gi) : tx, z: isBlocked(tx, tz) ? cellZ(gj) : tz });

    /* 视线拉直：能直线到达就直接连到最远点 */
    const out = [pts[0]];
    let a = 0;
    while (a < pts.length - 1) {
      let b = pts.length - 1;
      while (b > a + 1 && !lineClear(pts[a].x, pts[a].z, pts[b].x, pts[b].z)) b--;
      out.push(pts[b]);
      a = b;
    }
    return out.slice(1);
  }

  return { n, half, cell, inflate, blockCircle, cellBlocked, isBlocked, lineClear, findPath };
}
