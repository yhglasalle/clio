/* ============================================================
   ARMarker — repérage d'un carré imprimé (repère « Acropole »)
   et estimation de la pose de la caméra, sans bibliothèque externe.
   ------------------------------------------------------------
   Repère (page 100 × 100) :
     - carré noir extérieur  [4 ; 96]
     - anneau blanc          [17 ; 83]
     - carré noir central    [37 ; 63]
     - bloc d'orientation    [21 ; 31] × [21 ; 31] (coin haut-gauche)
   ------------------------------------------------------------
   API :
     ARMarker.detectMarkers(imageData, options) -> [{ corners, area, contrast }]
        corners : [[x,y] × 4] dans l'image d'analyse, ordre haut-gauche,
                  haut-droit, bas-droit, bas-gauche.
     ARMarker.estimatePose(corners, largeur, hauteur, focale) -> Float32Array(16)
        matrice colonne-majeur (comme THREE.Matrix4.elements) :
        repère local (côté du carré = 1, plan xOz, y vers le haut)
        -> espace caméra Three.js (caméra à l'origine, regard vers -Z).
   ============================================================ */
(function (global) {
  'use strict';

  const PAGE = 100;
  const TEST = {
    orient: [26, 26],
    center: [50, 50],
    ring: [[26, 74], [74, 26], [74, 74], [50, 25], [25, 50], [75, 50], [50, 75]]
  };

  /* ---------- maths 3×3 ---------- */
  function inv3(m) {
    const a = m[0], b = m[1], c = m[2], d = m[3], e = m[4], f = m[5], g = m[6], h = m[7], i = m[8];
    const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g;
    const det = a * A + b * B + c * C;
    if (Math.abs(det) < 1e-14) return null;
    const k = 1 / det;
    return [
      A * k, (c * h - b * i) * k, (b * f - c * e) * k,
      B * k, (a * i - c * g) * k, (c * d - a * f) * k,
      C * k, (b * g - a * h) * k, (a * e - b * d) * k
    ];
  }

  /* Homographie 3×3 (ligne-majeur) : 4 points source -> 4 points destination */
  function homography(src, dst) {
    const A = [];
    for (let i = 0; i < 4; i += 1) {
      const x = src[i * 2], y = src[i * 2 + 1], u = dst[i * 2], v = dst[i * 2 + 1];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
    }
    for (let col = 0; col < 8; col += 1) {
      let piv = col;
      for (let r = col + 1; r < 8; r += 1) if (Math.abs(A[r][col]) > Math.abs(A[piv][col])) piv = r;
      if (Math.abs(A[piv][col]) < 1e-12) return null;
      const tmp = A[col]; A[col] = A[piv]; A[piv] = tmp;
      const d = A[col][col];
      for (let k = col; k < 9; k += 1) A[col][k] /= d;
      for (let r = 0; r < 8; r += 1) {
        if (r === col) continue;
        const f = A[r][col];
        if (!f) continue;
        for (let k = col; k < 9; k += 1) A[r][k] -= f * A[col][k];
      }
    }
    const h = [];
    for (let r = 0; r < 8; r += 1) h.push(A[r][8]);
    h.push(1);
    return h;
  }

  function applyH(h, x, y) {
    const w = h[6] * x + h[7] * y + h[8];
    return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w];
  }

  /* ---------- géométrie ---------- */
  function cross(o, a, b) { return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); }

  function convexHull(points) {
    const pts = points.slice().sort((p, q) => (p[0] - q[0]) || (p[1] - q[1]));
    if (pts.length < 3) return pts;
    const lower = [];
    for (let i = 0; i < pts.length; i += 1) {
      while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], pts[i]) <= 0) lower.pop();
      lower.push(pts[i]);
    }
    const upper = [];
    for (let i = pts.length - 1; i >= 0; i -= 1) {
      while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], pts[i]) <= 0) upper.pop();
      upper.push(pts[i]);
    }
    lower.pop(); upper.pop();
    return lower.concat(upper);
  }

  function polygonArea(poly) {
    let s = 0;
    for (let i = 0; i < poly.length; i += 1) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      s += a[0] * b[1] - b[0] * a[1];
    }
    return Math.abs(s) / 2;
  }

  function triArea(a, b, c) { return Math.abs(cross(a, b, c)) / 2; }

  /* plus grand quadrilatère inscrit dans un polygone convexe (n petit) */
  function maxAreaQuad(hull) {
    const n = hull.length;
    if (n < 4) return null;
    if (n === 4) return hull.slice();
    let best = null, bestArea = -1;
    const ext = hull.concat(hull, hull);
    for (let i = 0; i < n; i += 1) {
      for (let j = i + 2; j < n; j += 1) {
        if (i === 0 && j === n - 1) continue;
        let bk = -1, ba = -1;
        for (let k = i + 1; k < j; k += 1) {
          const a1 = triArea(ext[i], ext[k], ext[j]);
          if (a1 > ba) { ba = a1; bk = k; }
        }
        let bl = -1, bb = -1;
        for (let l = j + 1; l < i + n; l += 1) {
          const a2 = triArea(ext[j], ext[l], ext[i + n]);
          if (a2 > bb) { bb = a2; bl = l; }
        }
        const total = ba + bb;
        if (total > bestArea) {
          bestArea = total;
          best = [ext[i], ext[bk], ext[j], ext[bl]];
        }
      }
    }
    return best;
  }

  /* ---------- analyse d'image ---------- */
  function sampleLum(lum, w, h, x, y) {
    // bilinéaire
    const fx = Math.min(w - 1.001, Math.max(0, x - 0.5));
    const fy = Math.min(h - 1.001, Math.max(0, y - 0.5));
    const x0 = fx | 0, y0 = fy | 0, tx = fx - x0, ty = fy - y0;
    const i = y0 * w + x0;
    const a = lum[i], b = lum[i + 1], c = lum[i + w], d = lum[i + w + 1];
    return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
  }

  function findComponents(lum, w, h, thr, minArea, maxArea) {
    const n = w * h;
    const mask = new Uint8Array(n);
    for (let i = 0; i < n; i += 1) if (lum[i] < thr) mask[i] = 1;
    const seen = new Uint8Array(n);
    const stack = new Int32Array(n);
    const comps = [];
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const start = y * w + x;
        if (!mask[start] || seen[start]) continue;
        let sp = 0; stack[sp++] = start; seen[start] = 1;
        let pts = [];
        let minX = x, maxX = x, minY = y, maxY = y;
        let aborted = false;
        while (sp > 0) {
          const p = stack[--sp];
          const px = p % w, py = (p - px) / w;
          if (!aborted) {
            pts.push([px + 0.5, py + 0.5]);
            if (px < minX) minX = px; if (px > maxX) maxX = px;
            if (py < minY) minY = py; if (py > maxY) maxY = py;
            if (pts.length > maxArea) { aborted = true; pts = null; }
          }
          if (px > 0 && mask[p - 1] && !seen[p - 1]) { seen[p - 1] = 1; stack[sp++] = p - 1; }
          if (px < w - 1 && mask[p + 1] && !seen[p + 1]) { seen[p + 1] = 1; stack[sp++] = p + 1; }
          if (py > 0 && mask[p - w] && !seen[p - w]) { seen[p - w] = 1; stack[sp++] = p - w; }
          if (py < h - 1 && mask[p + w] && !seen[p + w]) { seen[p + w] = 1; stack[sp++] = p + w; }
        }
        if (aborted || pts.length < minArea) continue;
        const bw = maxX - minX + 1, bh = maxY - minY + 1;
        if (bw < 16 || bh < 16) continue;
        comps.push({ pts, area: pts.length });
      }
    }
    return comps;
  }

  /* Vérifie la mire intérieure pour une des 4 rotations du quadrilatère. */
  function checkPattern(lum, w, h, corners, thr, sidePx) {
    const H = homography([0, 0, 1, 0, 1, 1, 0, 1], [
      corners[0][0], corners[0][1], corners[1][0], corners[1][1],
      corners[2][0], corners[2][1], corners[3][0], corners[3][1]
    ]);
    if (!H) return null;
    const at = (px, py) => {
      const q = applyH(H, px / PAGE, py / PAGE);
      const u = q[0], v = q[1];
      if (u < 0 || v < 0 || u > w || v > h) return null;
      return sampleLum(lum, w, h, u, v);
    };
    const orient = at(TEST.orient[0], TEST.orient[1]);
    const center = at(TEST.center[0], TEST.center[1]);
    if (orient == null || center == null) return null;
    const darkThr = thr + 14;
    if (orient > darkThr || center > darkThr) return null;
    const whiteThr = thr + 28;
    let whiteSum = 0, whiteOk = 0;
    for (let i = 0; i < TEST.ring.length; i += 1) {
      const v = at(TEST.ring[i][0], TEST.ring[i][1]);
      if (v == null) return null;
      whiteSum += v;
      if (v > whiteThr) whiteOk += 1;
    }
    if (whiteOk < 6) return null;
    const contrast = whiteSum / TEST.ring.length - (orient + center) / 2;
    if (contrast < 38) return null;
    return { contrast };
  }

  function detectMarkers(imageData, options) {
    const w = imageData.width, h = imageData.height, data = imageData.data;
    const n = w * h;
    const lum = new Uint8Array(n);
    for (let i = 0, j = 0; i < n; i += 1, j += 4) {
      lum[i] = (data[j] * 77 + data[j + 1] * 150 + data[j + 2] * 29) >> 8;
    }
    const opts = options || {};
    const thresholds = opts.thresholds || [100, 78, 126, 150, 60];
    const minArea = Math.max(120, Math.floor(n * (opts.minAreaRatio || 0.0022)));
    const maxArea = Math.floor(n * 0.45);
    const out = [];
    const used = [];

    for (let ti = 0; ti < thresholds.length; ti += 1) {
      const thr = thresholds[ti];
      const comps = findComponents(lum, w, h, thr, minArea, maxArea);
      comps.sort((a, b) => b.area - a.area);
      for (let ci = 0; ci < comps.length && ci < 12; ci += 1) {
        const comp = comps[ci];
        const hull = convexHull(comp.pts);
        if (hull.length < 4) continue;
        const quad0 = maxAreaQuad(hull);
        if (!quad0) continue;
        const hullArea = polygonArea(hull);
        if (hullArea < minArea) continue;
        const quadArea = polygonArea(quad0);
        if (quadArea < hullArea * 0.86) continue;
        // ordre horaire écran (TL -> TR -> BR -> BL a une aire signée positive)
        let quad = quad0.slice();
        let s = 0;
        for (let i = 0; i < 4; i += 1) { const a = quad[i], b = quad[(i + 1) % 4]; s += a[0] * b[1] - b[0] * a[1]; }
        if (s < 0) quad = [quad[0], quad[3], quad[2], quad[1]];
        // côté le plus long ~ taille du carré : filtre de forme
        const side = Math.sqrt(quadArea);
        const d01 = Math.hypot(quad[0][0] - quad[1][0], quad[0][1] - quad[1][1]);
        const d12 = Math.hypot(quad[1][0] - quad[2][0], quad[1][1] - quad[2][1]);
        if (Math.min(d01, d12) / Math.max(d01, d12) < 0.22) continue;
        // centre du composant vs centre du quadrilatère (évite les blobs bizarres)
        let cx0 = 0, cy0 = 0; for (const p of comp.pts) { cx0 += p[0]; cy0 += p[1]; } cx0 /= comp.pts.length; cy0 /= comp.pts.length;
        const qx = (quad[0][0] + quad[1][0] + quad[2][0] + quad[3][0]) / 4;
        const qy = (quad[0][1] + quad[1][1] + quad[2][1] + quad[3][1]) / 4;
        if (Math.hypot(cx0 - qx, cy0 - qy) > side * 0.16) continue;

        for (let rot = 0; rot < 4; rot += 1) {
          const corners = [quad[rot], quad[(rot + 1) % 4], quad[(rot + 2) % 4], quad[(rot + 3) % 4]];
          const ok = checkPattern(lum, w, h, corners, thr, side);
          if (!ok) continue;
          const dup = used.some((u) => Math.hypot(u[0] - qx, u[1] - qy) < side * 0.4);
          if (dup) break;
          used.push([qx, qy]);
          out.push({ corners, area: quadArea, contrast: ok.contrast, threshold: thr, side });
          break;
        }
      }
      if (out.length) break; // premier seuil qui donne un repère valide
    }
    return out;
  }

  /* ---------- pose ---------- */
  function estimatePose(corners, vw, vh, focal) {
    const H = homography([0, 0, 1, 0, 1, 1, 0, 1], [
      corners[0][0], corners[0][1], corners[1][0], corners[1][1],
      corners[2][0], corners[2][1], corners[3][0], corners[3][1]
    ]);
    if (!H) return null;
    // passage aux coordonnées centrées du repère : X = a - 0.5, Yp = b - 0.5
    const c1 = [H[0], H[3], H[6]];
    const c2 = [H[1], H[4], H[7]];
    const c3 = [
      H[2] + 0.5 * H[0] + 0.5 * H[1],
      H[5] + 0.5 * H[3] + 0.5 * H[4],
      H[8] + 0.5 * H[6] + 0.5 * H[7]
    ];
    const cx = vw / 2, cy = vh / 2, f = focal;
    const kinv = (v) => [(v[0] - cx * v[2]) / f, (v[1] - cy * v[2]) / f, v[2]];
    const a1 = kinv(c1), a2 = kinv(c2), a3 = kinv(c3);
    const n1 = Math.hypot(a1[0], a1[1], a1[2]), n2 = Math.hypot(a2[0], a2[1], a2[2]);
    if (!(n1 > 1e-9) || !(n2 > 1e-9)) return null;
    const lambda = 2 / (n1 + n2);
    let r1 = [a1[0] * lambda, a1[1] * lambda, a1[2] * lambda];
    let r2 = [a2[0] * lambda, a2[1] * lambda, a2[2] * lambda];
    const t = [a3[0] * lambda, a3[1] * lambda, a3[2] * lambda];
    // orthonormalisation
    let l = Math.hypot(r1[0], r1[1], r1[2]); r1 = [r1[0] / l, r1[1] / l, r1[2] / l];
    const d12 = r1[0] * r2[0] + r1[1] * r2[1] + r1[2] * r2[2];
    r2 = [r2[0] - d12 * r1[0], r2[1] - d12 * r1[1], r2[2] - d12 * r1[2]];
    l = Math.hypot(r2[0], r2[1], r2[2]); r2 = [r2[0] / l, r2[1] / l, r2[2] / l];
    const r3 = [r1[1] * r2[2] - r1[2] * r2[1], r1[2] * r2[0] - r1[0] * r2[2], r1[0] * r2[1] - r1[1] * r2[0]];
    // sécurité : le repère doit être devant la caméra
    if (!(t[2] > 0.05)) return null;
    // caméra CV (x droite, y bas, z avant) -> caméra Three (x droite, y haut, z arrière)
    // colonnes : x_local -> S r1 ; y_local (haut) -> -S r3 ; z_local -> S r2 ; origine -> S t
    return new Float32Array([
      r1[0], -r1[1], -r1[2], 0,
      -r3[0], r3[1], r3[2], 0,
      r2[0], -r2[1], -r2[2], 0,
      t[0], -t[1], -t[2], 1
    ]);
  }

  /* Combinaison détection + pose en coordonnées vidéo. */
  function track(imageData, videoW, videoH, focal, options) {
    const found = detectMarkers(imageData, options);
    if (!found.length) return null;
    found.sort((a, b) => b.area - a.area);
    const sx = videoW / imageData.width, sy = videoH / imageData.height;
    const corners = found[0].corners.map((c) => [c[0] * sx, c[1] * sy]);
    const pose = estimatePose(corners, videoW, videoH, focal);
    if (!pose) return null;
    return { corners, pose, area: found[0].area, contrast: found[0].contrast };
  }

  /* Projette les coins du repère avec la pose estimée (pour les tests). */
  function projectCorners(pose, vw, vh, focal) {
    const tanY = (vh / 2) / focal;
    const aspect = vw / vh;
    const res = [];
    const pts = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
    for (const [x, z] of pts) {
      const X = pose[0] * x + pose[8] * z + pose[12];
      const Y = pose[1] * x + pose[9] * z + pose[13];
      const Z = pose[2] * x + pose[10] * z + pose[14];
      const d = -Z;
      const nx = (X / d) / (tanY * aspect);
      const ny = (Y / d) / tanY;
      res.push([(nx * 0.5 + 0.5) * vw, (1 - (ny * 0.5 + 0.5)) * vh]);
    }
    return res;
  }

  global.ARMarker = { detectMarkers, estimatePose, track, projectCorners, _internal: { homography, inv3, convexHull, maxAreaQuad, findComponents, checkPattern, applyH, TEST } };
})(typeof window !== 'undefined' ? window : globalThis);
