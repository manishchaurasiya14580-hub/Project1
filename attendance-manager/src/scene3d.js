// Procedural WebGL 3D engine for Aone Sharma Furniture Attendance.
// Zero external dependencies (strict CSP 'self' compatible, offline PWA ready).

const reducedMotionQuery = typeof window !== "undefined" && window.matchMedia
  ? window.matchMedia("(prefers-reduced-motion: reduce)")
  : { matches: false };

const prefersReducedMotion = () => Boolean(reducedMotionQuery.matches);

const VERTEX_SHADER = `
  attribute vec3 aPos;
  attribute vec3 aNormal;
  uniform mat4 uMVP;
  uniform mat4 uModel;
  uniform mat3 uNormalMat;
  varying vec3 vNormal;
  varying vec3 vWorldPos;
  varying vec3 vLocalPos;
  void main() {
    vec4 worldPos = uModel * vec4(aPos, 1.0);
    vWorldPos = worldPos.xyz;
    vLocalPos = aPos;
    vNormal = normalize(uNormalMat * aNormal);
    gl_Position = uMVP * vec4(aPos, 1.0);
  }
`;

const FRAGMENT_SHADER = `
  precision mediump float;
  varying vec3 vNormal;
  varying vec3 vWorldPos;
  varying vec3 vLocalPos;
  uniform vec3 uColor;
  uniform vec3 uRimColor;
  uniform vec3 uKeyColor;
  uniform vec3 uFillColor;
  uniform vec3 uCameraPos;
  uniform float uShininess;
  uniform float uSpecStrength;
  uniform float uMetalness;
  uniform float uWoodGrain;
  uniform float uEmissive;
  uniform float uAlpha;

  void main() {
    vec3 N = normalize(vNormal);
    vec3 V = normalize(uCameraPos - vWorldPos);
    vec3 baseColor = uColor;

    // Subtle procedural walnut/teak grain variation for furniture materials
    if (uWoodGrain > 0.01) {
      float wave = sin(vLocalPos.x * 16.0 + sin(vLocalPos.z * 9.0 + vLocalPos.y * 5.0) * 1.4);
      float fine = sin(vLocalPos.x * 48.0 + vLocalPos.z * 18.0) * 0.25;
      float grain = clamp(0.5 + 0.35 * wave + fine * 0.3, 0.0, 1.0);
      baseColor = mix(baseColor * 0.80, baseColor * 1.14, grain * uWoodGrain);
    }

    vec3 Lkey = normalize(vec3(3.4, 5.2, 4.2));
    vec3 Lfill = normalize(vec3(-4.0, 1.8, 2.5));
    vec3 Lrim = normalize(vec3(-1.8, 2.6, -4.5));

    float diffKey = max(dot(N, Lkey), 0.0);
    float diffFill = max(dot(N, Lfill), 0.0);
    float hemi = 0.5 + 0.5 * N.y;

    vec3 Hkey = normalize(Lkey + V);
    vec3 Hrim = normalize(Lrim + V);
    float specKey = pow(max(dot(N, Hkey), 0.0), uShininess) * uSpecStrength;
    float specRim = pow(max(dot(N, Hrim), 0.0), uShininess * 0.6) * (uSpecStrength * 0.55);

    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);
    float rimLight = max(dot(N, Lrim), 0.0) * 0.45 + fresnel * 0.68;

    vec3 ambient = baseColor * mix(0.22, 0.42, hemi);
    vec3 diffuse = baseColor * (diffKey * uKeyColor * 0.92 + diffFill * uFillColor * 0.42);
    vec3 specTint = mix(vec3(1.0), baseColor * 1.18 + vec3(0.18), uMetalness);
    vec3 specular = specTint * (specKey * uKeyColor + specRim * uRimColor);
    vec3 rim = uRimColor * rimLight * mix(0.32, 0.65, uMetalness);
    vec3 emissive = baseColor * uEmissive;

    vec3 color = ambient + diffuse + specular + rim + emissive;
    // Soft filmic tone curve for rich studio contrast
    color = color / (color + vec3(0.62));
    color = pow(color, vec3(0.92));

    gl_FragColor = vec4(color, uAlpha);
  }
`;

// Minimal column-major 4x4 matrix math
const mat4 = {
  create() {
    return new Float32Array([
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 0, 1, 0,
      0, 0, 0, 1
    ]);
  },
  multiply(out, a, b) {
    const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
    const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
    const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
    const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];
    for (let i = 0; i < 4; i++) {
      const b0 = b[i * 4], b1 = b[i * 4 + 1], b2 = b[i * 4 + 2], b3 = b[i * 4 + 3];
      out[i * 4] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
      out[i * 4 + 1] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
      out[i * 4 + 2] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
      out[i * 4 + 3] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;
    }
    return out;
  },
  perspective(out, fovy, aspect, near, far) {
    const f = 1.0 / Math.tan(fovy / 2);
    const nf = 1 / (near - far);
    out.fill(0);
    out[0] = f / aspect;
    out[5] = f;
    out[10] = (far + near) * nf;
    out[11] = -1;
    out[14] = 2 * far * near * nf;
    return out;
  },
  lookAt(out, eye, center, up) {
    let zx = eye[0] - center[0];
    let zy = eye[1] - center[1];
    let zz = eye[2] - center[2];
    let len = Math.hypot(zx, zy, zz) || 1;
    zx /= len; zy /= len; zz /= len;
    let xx = up[1] * zz - up[2] * zy;
    let xy = up[2] * zx - up[0] * zz;
    let xz = up[0] * zy - up[1] * zx;
    len = Math.hypot(xx, xy, xz) || 1;
    xx /= len; xy /= len; xz /= len;
    const yx = zy * xz - zz * xy;
    const yy = zz * xx - zx * xz;
    const yz = zx * xy - zy * xx;
    out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
    out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
    out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
    out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
    out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
    out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
    out[15] = 1;
    return out;
  },
  fromTRS(pos, rot, scale) {
    const cx = Math.cos(rot[0]), sx = Math.sin(rot[0]);
    const cy = Math.cos(rot[1]), sy = Math.sin(rot[1]);
    const cz = Math.cos(rot[2]), sz = Math.sin(rot[2]);
    const [scx, scy, scz] = scale;
    // Rotation order Y * X * Z
    const r00 = (cy * cz + sy * sx * sz);
    const r01 = (cx * sz);
    const r02 = (-sy * cz + cy * sx * sz);
    const r10 = (-cy * sz + sy * sx * cz);
    const r11 = (cx * cz);
    const r12 = (sy * sz + cy * sx * cz);
    const r20 = (sy * cx);
    const r21 = (-sx);
    const r22 = (cy * cx);
    return new Float32Array([
      r00 * scx, r01 * scx, r02 * scx, 0,
      r10 * scy, r11 * scy, r12 * scy, 0,
      r20 * scz, r21 * scz, r22 * scz, 0,
      pos[0], pos[1], pos[2], 1
    ]);
  },
  normalFromMat4(out, m) {
    const a00 = m[0], a01 = m[1], a02 = m[2];
    const a10 = m[4], a11 = m[5], a12 = m[6];
    const a20 = m[8], a21 = m[9], a22 = m[10];
    const b01 = a22 * a11 - a12 * a21;
    const b11 = -a22 * a10 + a12 * a20;
    const b21 = a21 * a10 - a11 * a20;
    let det = a00 * b01 + a01 * b11 + a02 * b21;
    if (!det) return out;
    det = 1.0 / det;
    out[0] = b01 * det;
    out[1] = (-a22 * a01 + a02 * a21) * det;
    out[2] = (a12 * a01 - a02 * a11) * det;
    out[3] = b11 * det;
    out[4] = (a22 * a00 - a02 * a20) * det;
    out[5] = (-a12 * a00 + a02 * a10) * det;
    out[6] = b21 * det;
    out[7] = (-a21 * a00 + a01 * a20) * det;
    out[8] = (a11 * a00 - a01 * a10) * det;
    return out;
  }
};

// Procedural Geometry Builders (indexed positions + smooth/flat normals)
function createBox(w = 1, h = 1, d = 1) {
  const x = w / 2, y = h / 2, z = d / 2;
  const faces = [
    // normal, 4 corners CCW
    [[0, 0, 1], [[-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]]],
    [[0, 0, -1], [[x, -y, -z], [-x, -y, -z], [-x, y, -z], [x, y, -z]]],
    [[1, 0, 0], [[x, -y, z], [x, -y, -z], [x, y, -z], [x, y, z]]],
    [[-1, 0, 0], [[-x, -y, -z], [-x, -y, z], [-x, y, z], [-x, y, -z]]],
    [[0, 1, 0], [[-x, y, z], [x, y, z], [x, y, -z], [-x, y, -z]]],
    [[0, -1, 0], [[-x, -y, -z], [x, -y, -z], [x, -y, z], [-x, -y, z]]]
  ];
  const positions = [];
  const normals = [];
  const indices = [];
  let offset = 0;
  for (const [n, verts] of faces) {
    for (const v of verts) {
      positions.push(v[0], v[1], v[2]);
      normals.push(n[0], n[1], n[2]);
    }
    indices.push(offset, offset + 1, offset + 2, offset, offset + 2, offset + 3);
    offset += 4;
  }
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    indices: new Uint16Array(indices)
  };
}

function createCylinder(rTop = 0.5, rBot = 0.5, height = 1, segs = 28) {
  const positions = [];
  const normals = [];
  const indices = [];
  const hy = height / 2;
  const slope = (rBot - rTop) / (height || 1);

  // Side ring
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const c = Math.cos(a), s = Math.sin(a);
    const len = Math.hypot(c, slope, s) || 1;
    positions.push(c * rTop, hy, s * rTop);
    normals.push(c / len, slope / len, s / len);
    positions.push(c * rBot, -hy, s * rBot);
    normals.push(c / len, slope / len, s / len);
  }
  for (let i = 0; i < segs; i++) {
    const k = i * 2;
    indices.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
  }

  // Top cap
  const topCenter = positions.length / 3;
  positions.push(0, hy, 0);
  normals.push(0, 1, 0);
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    positions.push(Math.cos(a) * rTop, hy, Math.sin(a) * rTop);
    normals.push(0, 1, 0);
  }
  for (let i = 0; i < segs; i++) {
    indices.push(topCenter, topCenter + i + 2, topCenter + i + 1);
  }

  // Bottom cap
  const botCenter = positions.length / 3;
  positions.push(0, -hy, 0);
  normals.push(0, -1, 0);
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    positions.push(Math.cos(a) * rBot, -hy, Math.sin(a) * rBot);
    normals.push(0, -1, 0);
  }
  for (let i = 0; i < segs; i++) {
    indices.push(botCenter, botCenter + i + 1, botCenter + i + 2);
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    indices: new Uint16Array(indices)
  };
}

function createTorus(major = 1.0, minor = 0.04, radialSegs = 14, tubularSegs = 56) {
  const positions = [];
  const normals = [];
  const indices = [];
  for (let j = 0; j <= radialSegs; j++) {
    const v = (j / radialSegs) * Math.PI * 2;
    const cv = Math.cos(v), sv = Math.sin(v);
    for (let i = 0; i <= tubularSegs; i++) {
      const u = (i / tubularSegs) * Math.PI * 2;
      const cu = Math.cos(u), su = Math.sin(u);
      const x = (major + minor * cv) * cu;
      const y = minor * sv;
      const z = (major + minor * cv) * su;
      positions.push(x, y, z);
      normals.push(cv * cu, sv, cv * su);
    }
  }
  const stride = tubularSegs + 1;
  for (let j = 0; j < radialSegs; j++) {
    for (let i = 0; i < tubularSegs; i++) {
      const a = j * stride + i;
      const b = (j + 1) * stride + i;
      const c = (j + 1) * stride + i + 1;
      const d = j * stride + i + 1;
      indices.push(a, b, d, b, c, d);
    }
  }
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    indices: new Uint16Array(indices)
  };
}

function createOctahedron() {
  const v = [
    [0, 1, 0], [1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 0, -1], [0, -1, 0]
  ];
  const tris = [
    [0, 2, 1], [0, 3, 2], [0, 4, 3], [0, 1, 4],
    [5, 1, 2], [5, 2, 3], [5, 3, 4], [5, 4, 1]
  ];
  const positions = [];
  const normals = [];
  const indices = [];
  let idx = 0;
  for (const [a, b, c] of tris) {
    const p0 = v[a], p1 = v[b], p2 = v[c];
    const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
    const vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    positions.push(...p0, ...p1, ...p2);
    normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    indices.push(idx, idx + 1, idx + 2);
    idx += 3;
  }
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    indices: new Uint16Array(indices)
  };
}

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`WebGL shader error: ${log}`);
  }
  return shader;
}

function createRenderer(canvas) {
  const gl = canvas.getContext("webgl", {
    alpha: true,
    antialias: true,
    depth: true,
    powerPreference: "high-performance",
    premultipliedAlpha: false
  });
  if (!gl) return null;

  const program = gl.createProgram();
  const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(`WebGL link error: ${gl.getProgramInfoLog(program)}`);
  }
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  gl.useProgram(program);

  const locs = {
    aPos: gl.getAttribLocation(program, "aPos"),
    aNormal: gl.getAttribLocation(program, "aNormal"),
    uMVP: gl.getUniformLocation(program, "uMVP"),
    uModel: gl.getUniformLocation(program, "uModel"),
    uNormalMat: gl.getUniformLocation(program, "uNormalMat"),
    uColor: gl.getUniformLocation(program, "uColor"),
    uRimColor: gl.getUniformLocation(program, "uRimColor"),
    uKeyColor: gl.getUniformLocation(program, "uKeyColor"),
    uFillColor: gl.getUniformLocation(program, "uFillColor"),
    uCameraPos: gl.getUniformLocation(program, "uCameraPos"),
    uShininess: gl.getUniformLocation(program, "uShininess"),
    uSpecStrength: gl.getUniformLocation(program, "uSpecStrength"),
    uMetalness: gl.getUniformLocation(program, "uMetalness"),
    uWoodGrain: gl.getUniformLocation(program, "uWoodGrain"),
    uEmissive: gl.getUniformLocation(program, "uEmissive"),
    uAlpha: gl.getUniformLocation(program, "uAlpha")
  };

  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);
  gl.cullFace(gl.BACK);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

  const upload = (geo) => {
    const posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, geo.positions, gl.STATIC_DRAW);

    const normBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
    gl.bufferData(gl.ARRAY_BUFFER, geo.normals, gl.STATIC_DRAW);

    const idxBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geo.indices, gl.STATIC_DRAW);

    return { posBuf, normBuf, idxBuf, count: geo.indices.length };
  };

  const vpMat = mat4.create();
  const mvpMat = mat4.create();
  const normMat = new Float32Array(9);

  function drawMesh(mesh, modelMat, mat, cameraPos, lighting) {
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.posBuf);
    gl.enableVertexAttribArray(locs.aPos);
    gl.vertexAttribPointer(locs.aPos, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.normBuf);
    gl.enableVertexAttribArray(locs.aNormal);
    gl.vertexAttribPointer(locs.aNormal, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.idxBuf);

    mat4.multiply(mvpMat, vpMat, modelMat);
    mat4.normalFromMat4(normMat, modelMat);

    gl.uniformMatrix4fv(locs.uMVP, false, mvpMat);
    gl.uniformMatrix4fv(locs.uModel, false, modelMat);
    gl.uniformMatrix3fv(locs.uNormalMat, false, normMat);
    gl.uniform3fv(locs.uColor, mat.color);
    gl.uniform3fv(locs.uRimColor, lighting.rim);
    gl.uniform3fv(locs.uKeyColor, lighting.key);
    gl.uniform3fv(locs.uFillColor, lighting.fill);
    gl.uniform3fv(locs.uCameraPos, cameraPos);
    gl.uniform1f(locs.uShininess, mat.shininess ?? 36);
    gl.uniform1f(locs.uSpecStrength, mat.specular ?? 0.4);
    gl.uniform1f(locs.uMetalness, mat.metal ?? 0.15);
    gl.uniform1f(locs.uWoodGrain, mat.wood ?? 0.0);
    gl.uniform1f(locs.uEmissive, mat.emissive ?? 0.0);
    gl.uniform1f(locs.uAlpha, mat.alpha ?? 1.0);

    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(rect.width * dpr));
    const height = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    return width / height;
  }

  function destroy() {
    gl.deleteProgram(program);
    const ext = gl.getExtension("WEBGL_lose_context");
    ext?.loseContext();
  }

  return { gl, upload, drawMesh, vpMat, resize, destroy };
}

function addLocalTransform(parentMat, pos, rot, scale) {
  const local = mat4.fromTRS(pos, rot, scale);
  const out = mat4.create();
  return mat4.multiply(out, parentMat, local);
}

const MATERIALS = {
  walnut: { color: [0.44, 0.25, 0.14], shininess: 26, specular: 0.34, metal: 0.06, wood: 0.85 },
  walnutDark: { color: [0.24, 0.14, 0.09], shininess: 22, specular: 0.26, metal: 0.05, wood: 0.78 },
  teak: { color: [0.64, 0.40, 0.22], shininess: 32, specular: 0.38, metal: 0.08, wood: 0.82 },
  brass: { color: [0.86, 0.67, 0.36], shininess: 88, specular: 0.96, metal: 0.92, emissive: 0.06 },
  tealCushion: { color: [0.11, 0.47, 0.51], shininess: 14, specular: 0.16, metal: 0.02 },
  tealGlow: { color: [0.20, 0.80, 0.74], shininess: 68, specular: 0.82, metal: 0.45, emissive: 0.28 },
  ivory: { color: [0.90, 0.88, 0.84], shininess: 16, specular: 0.2, metal: 0.04 },
  plinth: { color: [0.10, 0.19, 0.22], shininess: 52, specular: 0.55, metal: 0.25 },
  glassTeal: { color: [0.18, 0.66, 0.68], shininess: 96, specular: 0.92, metal: 0.55, alpha: 0.34 },
  glassAmber: { color: [0.85, 0.64, 0.36], shininess: 92, specular: 0.88, metal: 0.65, alpha: 0.28 }
};

// Interactive finish presets for the 3D showroom armchair
export const CHAIR_FINISHES = {
  teal: {
    cushion: { color: [0.11, 0.47, 0.51], shininess: 14, specular: 0.16, metal: 0.02 },
    piping: MATERIALS.ivory,
    frame: MATERIALS.teak,
    legs: MATERIALS.walnutDark,
    accent: MATERIALS.brass
  },
  ivory: {
    cushion: { color: [0.89, 0.86, 0.79], shininess: 12, specular: 0.14, metal: 0.02 },
    piping: { color: [0.76, 0.58, 0.34], shininess: 48, specular: 0.55, metal: 0.55 },
    frame: { color: [0.50, 0.36, 0.23], shininess: 28, specular: 0.32, metal: 0.06, wood: 0.86 },
    legs: { color: [0.29, 0.20, 0.13], shininess: 22, specular: 0.26, metal: 0.05, wood: 0.80 },
    accent: MATERIALS.brass
  },
  brass: {
    cushion: { color: [0.14, 0.25, 0.30], shininess: 18, specular: 0.22, metal: 0.05 },
    piping: { color: [0.92, 0.74, 0.40], shininess: 96, specular: 0.98, metal: 0.95, emissive: 0.08 },
    frame: { color: [0.34, 0.21, 0.13], shininess: 32, specular: 0.38, metal: 0.08, wood: 0.85 },
    legs: MATERIALS.walnutDark,
    accent: { color: [0.93, 0.75, 0.41], shininess: 98, specular: 1.0, metal: 0.96, emissive: 0.09 }
  },
  walnut: {
    cushion: { color: [0.46, 0.24, 0.14], shininess: 40, specular: 0.46, metal: 0.08 },
    piping: { color: [0.74, 0.50, 0.28], shininess: 52, specular: 0.56, metal: 0.22 },
    frame: { color: [0.25, 0.14, 0.09], shininess: 28, specular: 0.36, metal: 0.06, wood: 0.88 },
    legs: { color: [0.16, 0.09, 0.06], shininess: 24, specular: 0.28, metal: 0.05, wood: 0.82 },
    accent: { color: [0.76, 0.55, 0.28], shininess: 76, specular: 0.82, metal: 0.86, emissive: 0.04 }
  }
};

let currentChairFinish = "teal";

export function setAuthChairFinish(finishKey) {
  if (!CHAIR_FINISHES[finishKey]) return;
  currentChairFinish = finishKey;
  activeScenes.get("auth")?.triggerRender?.();
}

// Track active scenes for clean teardown
const activeScenes = new Map();

function stopScene(key) {
  const existing = activeScenes.get(key);
  if (!existing) return;
  existing.dispose();
  activeScenes.delete(key);
}

// 1. Auth Showroom: Interactive 3D Architectural Furniture Chair + Floating Craft Studio
export function mountAuthScene(container) {
  stopScene("auth");
  if (!container) return;

  const canvas = document.createElement("canvas");
  canvas.className = "scene3d-canvas scene3d-auth";
  canvas.setAttribute("aria-hidden", "true");
  container.prepend(canvas);

  let renderer;
  try {
    renderer = createRenderer(canvas);
  } catch {
    renderer = null;
  }
  if (!renderer) {
    canvas.remove();
    return;
  }

  const { gl, upload, drawMesh, vpMat } = renderer;
  const meshes = {
    box: upload(createBox(1, 1, 1)),
    cyl: upload(createCylinder(0.5, 0.5, 1, 30)),
    taperLeg: upload(createCylinder(0.055, 0.036, 1.0, 18)),
    plinth: upload(createCylinder(1.62, 1.72, 0.14, 48)),
    plinthRim: upload(createTorus(1.63, 0.022, 14, 64)),
    orbitOuter: upload(createTorus(2.22, 0.018, 12, 72)),
    orbitInner: upload(createTorus(1.88, 0.014, 12, 64)),
    mote: upload(createOctahedron())
  };

  // Precompute architectural floating motes
  const motes = Array.from({ length: 18 }, (_, i) => {
    const angle = (i / 18) * Math.PI * 2;
    const radius = 1.95 + (i % 4) * 0.38;
    const y = -0.8 + ((i * 37) % 100) / 38;
    const size = 0.028 + (i % 3) * 0.014;
    return { angle, radius, y, size, speed: 0.25 + (i % 5) * 0.08, brass: i % 2 === 0 };
  });

  const lighting = {
    key: [1.0, 0.94, 0.84],
    fill: [0.52, 0.78, 0.80],
    rim: [0.28, 0.88, 0.82]
  };

  let targetYaw = 0.52;
  let targetPitch = 0.18;
  let currentYaw = 0.52;
  let currentPitch = 0.18;
  let pointerDragging = false;
  let lastX = 0;
  let lastY = 0;
  let rafId = 0;
  let disposed = false;
  const startTime = performance.now();

  const onPointerMove = (e) => {
    if (pointerDragging) {
      targetYaw += (e.clientX - lastX) * 0.008;
      targetPitch = Math.max(-0.22, Math.min(0.55, targetPitch + (e.clientY - lastY) * 0.005));
      lastX = e.clientX;
      lastY = e.clientY;
    } else {
      const rect = container.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      const ny = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1;
      targetYaw = 0.52 + nx * 0.42;
      targetPitch = 0.18 - ny * 0.14;
    }
  };
  const onPointerDown = (e) => {
    pointerDragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
  };
  const onPointerUp = () => { pointerDragging = false; };

  container.addEventListener("pointermove", onPointerMove, { passive: true });
  container.addEventListener("pointerdown", onPointerDown, { passive: true });
  window.addEventListener("pointerup", onPointerUp, { passive: true });

  const projMat = mat4.create();
  const viewMat = mat4.create();

  function renderFrame(now) {
    if (disposed) return;
    if (!document.hidden || !rafId) {
      const aspect = renderer.resize();
      const t = (now - startTime) * 0.001;
      const idleSpin = prefersReducedMotion() ? 0 : t * 0.24;

      currentYaw += (targetYaw + (pointerDragging ? 0 : idleSpin) - currentYaw) * 0.055;
      currentPitch += (targetPitch - currentPitch) * 0.06;

      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.depthMask(false);

      const isWideShort = aspect > 1.15;
      const camDist = isWideShort ? 6.8 : 7.0;
      const cameraPos = [
        0,
        (isWideShort ? 1.18 : 1.55) + Math.sin(currentPitch) * 1.9,
        camDist
      ];
      mat4.perspective(projMat, 0.62, aspect, 0.1, 40);
      mat4.lookAt(viewMat, cameraPos, [0, isWideShort ? 0.08 : -0.35, 0], [0, 1, 0]);
      mat4.multiply(vpMat, projMat, viewMat);

      const bob = prefersReducedMotion() ? 0 : Math.sin(t * 1.15) * 0.045;
      const studioRoot = mat4.fromTRS([0, isWideShort ? 0.10 : 0.48, 0], [currentPitch * 0.25, currentYaw, 0], [1, 1, 1]);

      // Architectural circular studio plinth
      drawMesh(meshes.plinth, addLocalTransform(studioRoot, [0, -0.82, 0], [0, 0, 0], [1, 1, 1]), MATERIALS.plinth, cameraPos, lighting);
      drawMesh(meshes.plinthRim, addLocalTransform(studioRoot, [0, -0.74, 0], [0, 0, 0], [1, 1, 1]), MATERIALS.brass, cameraPos, lighting);
      drawMesh(meshes.plinthRim, addLocalTransform(studioRoot, [0, -0.88, 0], [0, 0, 0], [1.055, 1, 1.055]), MATERIALS.tealGlow, cameraPos, lighting);

      // Centerpiece: Sculpted Mid-Century Modern Lounge Chair (Aone Signature Craft)
      const finish = CHAIR_FINISHES[currentChairFinish] || CHAIR_FINISHES.teal;
      const chair = addLocalTransform(studioRoot, [0, 0.02 + bob, 0], [0, 0.2, 0], [1.08, 1.08, 1.08]);

      // 4 tapered walnut legs splayed outward
      const legConfigs = [
        [-0.50, -0.34, 0.44, 0.12, 0, 0.10],
        [0.50, -0.34, 0.44, 0.12, 0, -0.10],
        [-0.48, -0.34, -0.44, -0.16, 0, 0.10],
        [0.48, -0.34, -0.44, -0.16, 0, -0.10]
      ];
      for (const [lx, ly, lz, rx, ry, rz] of legConfigs) {
        drawMesh(meshes.taperLeg, addLocalTransform(chair, [lx, ly, lz], [rx, ry, rz], [1, 0.88, 1]), finish.legs, cameraPos, lighting);
        // Brass foot ferrules
        drawMesh(meshes.taperLeg, addLocalTransform(chair, [lx * 1.07, ly - 0.34, lz * 1.09], [rx, ry, rz], [0.85, 0.22, 0.85]), finish.accent, cameraPos, lighting);
      }

      // Cross stretchers in warm walnut + center brass joinery rod
      drawMesh(meshes.box, addLocalTransform(chair, [0, -0.38, 0.02], [0, 0, 0], [0.98, 0.055, 0.065]), finish.frame, cameraPos, lighting);
      drawMesh(meshes.box, addLocalTransform(chair, [-0.49, -0.38, 0], [0, 0, 0], [0.055, 0.055, 0.86]), finish.frame, cameraPos, lighting);
      drawMesh(meshes.box, addLocalTransform(chair, [0.49, -0.38, 0], [0, 0, 0], [0.055, 0.055, 0.86]), finish.frame, cameraPos, lighting);
      drawMesh(meshes.cyl, addLocalTransform(chair, [0, -0.38, 0.02], [0, 0, Math.PI / 2], [0.085, 0.26, 0.085]), finish.accent, cameraPos, lighting);

      // Sculpted teak seat apron frame
      drawMesh(meshes.box, addLocalTransform(chair, [0, 0.05, 0.02], [-0.05, 0, 0], [1.22, 0.095, 1.06]), finish.frame, cameraPos, lighting);

      // Plush upholstered seat cushion + piping slab
      drawMesh(meshes.box, addLocalTransform(chair, [0, 0.16, 0.04], [-0.05, 0, 0], [1.08, 0.15, 0.96]), finish.cushion, cameraPos, lighting);
      drawMesh(meshes.box, addLocalTransform(chair, [0, 0.245, 0.04], [-0.05, 0, 0], [1.02, 0.025, 0.90]), finish.piping, cameraPos, lighting);

      // Swept sculpted wooden armrests & vertical supports
      for (const side of [-1, 1]) {
        drawMesh(meshes.box, addLocalTransform(chair, [side * 0.62, 0.30, 0.34], [0.06, 0, 0], [0.08, 0.44, 0.09]), finish.legs, cameraPos, lighting);
        drawMesh(meshes.box, addLocalTransform(chair, [side * 0.62, 0.53, -0.02], [-0.03, 0, 0], [0.115, 0.072, 0.96]), finish.frame, cameraPos, lighting);
        // Brass armrest inlay pins
        drawMesh(meshes.cyl, addLocalTransform(chair, [side * 0.62, 0.57, 0.34], [0, 0, 0], [0.05, 0.015, 0.05]), finish.accent, cameraPos, lighting);
        // Reclined backrest side rails
        drawMesh(meshes.box, addLocalTransform(chair, [side * 0.56, 0.58, -0.45], [-0.24, 0, 0], [0.082, 1.06, 0.09]), finish.legs, cameraPos, lighting);
      }

      // Ergonomic slatted backrest
      drawMesh(meshes.box, addLocalTransform(chair, [0, 0.62, -0.46], [-0.24, 0, 0], [1.04, 0.48, 0.14]), finish.cushion, cameraPos, lighting);
      drawMesh(meshes.box, addLocalTransform(chair, [0, 0.98, -0.56], [-0.24, 0, 0], [1.14, 0.13, 0.065]), finish.frame, cameraPos, lighting);
      drawMesh(meshes.box, addLocalTransform(chair, [0, 0.35, -0.40], [-0.24, 0, 0], [1.08, 0.055, 0.055]), finish.accent, cameraPos, lighting);
      drawMesh(meshes.box, addLocalTransform(chair, [0, 0.87, -0.53], [-0.24, 0, 0], [1.08, 0.04, 0.05]), finish.accent, cameraPos, lighting);

      // Side designer accent: Floating miniature timber & brass swatch cube
      const swatchY = 0.72 + (prefersReducedMotion() ? 0 : Math.sin(t * 1.45 + 1.0) * 0.11);
      drawMesh(meshes.box, addLocalTransform(studioRoot, [-1.62, swatchY, 0.55], [0.35, t * 0.6, 0.25], [0.28, 0.28, 0.28]), MATERIALS.teak, cameraPos, lighting);
      drawMesh(meshes.box, addLocalTransform(studioRoot, [1.66, 0.25 - swatchY * 0.35, -0.42], [-0.3, -t * 0.5, 0.4], [0.22, 0.44, 0.06]), MATERIALS.brass, cameraPos, lighting);

      // Precision orbital brushed-brass rings
      const rOuter = prefersReducedMotion() ? 0.35 : t * 0.32;
      const rInner = prefersReducedMotion() ? -0.4 : -t * 0.48;
      drawMesh(meshes.orbitOuter, addLocalTransform(studioRoot, [0, 0.28, 0], [0.38, rOuter, 0.24], [1, 1, 1]), MATERIALS.brass, cameraPos, lighting);
      drawMesh(meshes.orbitInner, addLocalTransform(studioRoot, [0, 0.26, 0], [-0.52, rInner, -0.18], [1, 1, 1]), MATERIALS.tealGlow, cameraPos, lighting);

      // Floating gold & teal architectural light motes (opaque, drawn before glass planes)
      for (const m of motes) {
        const ang = m.angle + (prefersReducedMotion() ? 0 : t * m.speed * 0.25);
        const my = m.y + (prefersReducedMotion() ? 0 : Math.sin(t * m.speed + m.angle) * 0.16);
        const pos = [Math.cos(ang) * m.radius, my, Math.sin(ang) * m.radius];
        drawMesh(meshes.mote, addLocalTransform(studioRoot, pos, [t * 0.9, ang, 0], [m.size, m.size, m.size]), m.brass ? MATERIALS.brass : MATERIALS.tealGlow, cameraPos, lighting);
      }

      // Subtle translucent architectural glass planes floating behind
      gl.depthMask(false);
      drawMesh(meshes.box, addLocalTransform(studioRoot, [-1.52, 0.15, -1.15], [0.1, 0.4, 0.06], [0.75, 1.35, 0.04]), MATERIALS.glassTeal, cameraPos, lighting);
      drawMesh(meshes.box, addLocalTransform(studioRoot, [1.45, 0.65, -1.05], [-0.08, -0.35, -0.08], [0.68, 0.96, 0.04]), MATERIALS.glassAmber, cameraPos, lighting);
      gl.depthMask(true);
    }

    if (!prefersReducedMotion()) {
      rafId = requestAnimationFrame(renderFrame);
    }
  }

  renderFrame(performance.now());

  const onReducedChange = () => {
    if (!prefersReducedMotion() && !disposed && !rafId) {
      rafId = requestAnimationFrame(renderFrame);
    }
  };
  const onResize = () => {
    if (prefersReducedMotion() && !disposed) renderFrame(performance.now());
  };
  window.addEventListener("resize", onResize, { passive: true });
  reducedMotionQuery.addEventListener?.("change", onReducedChange);

  activeScenes.set("auth", {
    triggerRender() {
      if (prefersReducedMotion() && !disposed) renderFrame(performance.now());
    },
    dispose() {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      container.removeEventListener("pointermove", onPointerMove);
      container.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("resize", onResize);
      reducedMotionQuery.removeEventListener?.("change", onReducedChange);
      renderer.destroy();
      canvas.remove();
    }
  });
}

// 2. Live 3D IST Factory Clock & Precision Gimbal Emblem (Dashboard Hero Banner)
export function mountHeroShowcase(canvas) {
  stopScene("hero");
  if (!canvas) return;

  let renderer;
  try {
    renderer = createRenderer(canvas);
  } catch {
    return;
  }
  if (!renderer) return;

  const { gl, upload, drawMesh, vpMat } = renderer;
  const meshes = {
    box: upload(createBox(1, 1, 1)),
    ringA: upload(createTorus(1.18, 0.055, 16, 56)),
    ringB: upload(createTorus(0.92, 0.038, 14, 48)),
    dial: upload(createCylinder(0.76, 0.76, 0.14, 40)),
    hub: upload(createCylinder(0.08, 0.08, 0.24, 20)),
    tick: upload(createBox(0.055, 0.12, 0.04))
  };

  const lighting = {
    key: [1.0, 0.95, 0.85],
    fill: [0.55, 0.82, 0.84],
    rim: [0.30, 0.92, 0.86]
  };

  const istFormatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23"
  });

  let pointerX = 0;
  let pointerY = 0;
  const onPointerMove = (e) => {
    const r = canvas.getBoundingClientRect();
    pointerX = ((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1;
    pointerY = ((e.clientY - r.top) / Math.max(1, r.height)) * 2 - 1;
  };
  const onPointerLeave = () => { pointerX = 0; pointerY = 0; };
  canvas.addEventListener("pointermove", onPointerMove, { passive: true });
  canvas.addEventListener("pointerleave", onPointerLeave, { passive: true });

  const projMat = mat4.create();
  const viewMat = mat4.create();
  let curX = 0;
  let curY = 0;
  let rafId = 0;
  let disposed = false;
  const startTime = performance.now();

  function renderFrame(now) {
    if (disposed) return;
    if (!document.hidden || !rafId) {
      const aspect = renderer.resize();
      const t = (now - startTime) * 0.001;
      curX += (pointerX - curX) * 0.08;
      curY += (pointerY - curY) * 0.08;

      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.depthMask(false);

      const cameraPos = [0, 0.18, 3.85];
      mat4.perspective(projMat, 0.72, aspect, 0.1, 20);
      mat4.lookAt(viewMat, cameraPos, [0, 0, 0], [0, 1, 0]);
      mat4.multiply(vpMat, projMat, viewMat);

      const wobble = prefersReducedMotion() ? 0 : Math.sin(t * 0.9) * 0.18;
      const root = mat4.fromTRS([0, 0, 0], [0.16 + curY * 0.35, wobble + curX * 0.55, 0], [1, 1, 1]);

      // Outer brass & inner teal precision gimbal rings
      const gA = prefersReducedMotion() ? 0.5 : t * 0.45;
      const gB = prefersReducedMotion() ? -0.4 : -t * 0.72;
      drawMesh(meshes.ringA, addLocalTransform(root, [0, 0, 0], [Math.PI / 2 + 0.32 * Math.sin(gA), gA * 0.35, 0], [1, 1, 1]), MATERIALS.brass, cameraPos, lighting);
      drawMesh(meshes.ringB, addLocalTransform(root, [0, 0, 0], [Math.PI / 2 - 0.5 * Math.cos(gB), 0.25, gB * 0.6], [1, 1, 1]), MATERIALS.tealGlow, cameraPos, lighting);

      // Architectural walnut clock dial tilted toward viewer
      const face = addLocalTransform(root, [0, 0, 0], [Math.PI / 2, 0, 0], [1, 1, 1]);
      drawMesh(meshes.dial, face, MATERIALS.walnutDark, cameraPos, lighting);

      // 12 brass hour markers around dial
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const r = 0.60;
        const isCardinal = i % 3 === 0;
        const tx = Math.sin(a) * r;
        const tz = -Math.cos(a) * r;
        drawMesh(meshes.tick, addLocalTransform(face, [tx, 0.08, tz], [0, -a, 0], [isCardinal ? 1.25 : 0.72, 0.4, isCardinal ? 1.55 : 1.0]), isCardinal ? MATERIALS.brass : MATERIALS.ivory, cameraPos, lighting);
      }

      // Live IST clock hands
      const [hh, mm, ss] = istFormatter.format(new Date()).split(":").map(Number);
      const secAngle = (ss / 60) * Math.PI * 2;
      const minAngle = ((mm + ss / 60) / 60) * Math.PI * 2;
      const hrAngle = (((hh % 12) + mm / 60) / 12) * Math.PI * 2;

      const drawHand = (angle, length, width, yOff, mat) => {
        const pivot = addLocalTransform(face, [0, yOff, 0], [0, -angle, 0], [1, 1, 1]);
        drawMesh(meshes.box, addLocalTransform(pivot, [0, 0, -length * 0.42], [0, 0, 0], [width, 0.025, length]), mat, cameraPos, lighting);
      };
      drawHand(hrAngle, 0.36, 0.055, 0.11, MATERIALS.ivory);
      drawHand(minAngle, 0.50, 0.038, 0.135, MATERIALS.brass);
      drawHand(secAngle, 0.54, 0.018, 0.16, MATERIALS.tealGlow);
      drawMesh(meshes.hub, addLocalTransform(face, [0, 0.06, 0], [0, 0, 0], [1, 1, 1]), MATERIALS.brass, cameraPos, lighting);
    }

    if (!prefersReducedMotion()) {
      rafId = requestAnimationFrame(renderFrame);
    }
  }

  renderFrame(performance.now());
  const clockInterval = prefersReducedMotion()
    ? window.setInterval(() => !disposed && renderFrame(performance.now()), 30_000)
    : 0;

  activeScenes.set("hero", {
    dispose() {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (clockInterval) window.clearInterval(clockInterval);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerleave", onPointerLeave);
      renderer.destroy();
    }
  });
}

// 3. Persistent Ambient 3D Architectural Backdrop (Mounted outside #app so tab switches never flicker!)
export function mountAmbientScene(isDark = false) {
  let host = document.querySelector("#ambient-3d-layer");
  if (!host) {
    host = document.createElement("div");
    host.id = "ambient-3d-layer";
    host.setAttribute("aria-hidden", "true");
    document.body.prepend(host);
  }

  const existing = activeScenes.get("ambient");
  if (existing) {
    existing.setTheme(isDark);
    return;
  }

  const canvas = document.createElement("canvas");
  canvas.className = "scene3d-canvas scene3d-ambient";
  host.append(canvas);

  let renderer;
  try {
    renderer = createRenderer(canvas);
  } catch {
    return;
  }
  if (!renderer) {
    canvas.remove();
    return;
  }

  const { gl, upload, drawMesh, vpMat } = renderer;
  const meshes = {
    slab: upload(createBox(1, 1, 1)),
    ring: upload(createTorus(1.1, 0.025, 10, 48))
  };

  let darkMode = isDark;
  const blocks = [
    { pos: [-4.8, 2.2, -3.5], rot: [0.4, 0.7, 0.2], scale: [1.6, 2.4, 0.22], speed: 0.14, brass: false },
    { pos: [5.0, -1.6, -4.2], rot: [-0.3, -0.5, 0.3], scale: [1.9, 1.3, 0.24], speed: 0.11, brass: true },
    { pos: [3.6, 2.9, -5.2], rot: [0.2, 0.3, -0.2], scale: [1.1, 1.8, 0.18], speed: 0.18, brass: false },
    { pos: [-3.9, -2.5, -4.8], rot: [0.5, -0.4, 0.1], scale: [1.4, 0.9, 0.18], speed: 0.13, brass: true }
  ];

  const projMat = mat4.create();
  const viewMat = mat4.create();
  let pointerX = 0;
  let pointerY = 0;
  let curX = 0;
  let curY = 0;
  let rafId = 0;
  let disposed = false;
  const startTime = performance.now();

  const onMove = (e) => {
    pointerX = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    pointerY = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
  };
  window.addEventListener("pointermove", onMove, { passive: true });

  function renderFrame(now) {
    if (disposed) return;
    if (!document.hidden || !rafId) {
      const aspect = renderer.resize();
      const t = (now - startTime) * 0.001;
      curX += (pointerX - curX) * 0.03;
      curY += (pointerY - curY) * 0.03;

      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.depthMask(false);

      const cameraPos = [curX * 0.55, -curY * 0.35, 6.2];
      mat4.perspective(projMat, 0.72, aspect, 0.1, 30);
      mat4.lookAt(viewMat, cameraPos, [0, 0, -2.5], [0, 1, 0]);
      mat4.multiply(vpMat, projMat, viewMat);

      const lighting = darkMode
        ? { key: [0.95, 0.85, 0.68], fill: [0.22, 0.56, 0.58], rim: [0.20, 0.78, 0.74] }
        : { key: [1.0, 0.96, 0.88], fill: [0.65, 0.84, 0.83], rim: [0.25, 0.68, 0.66] };

      const tealMat = darkMode
        ? { color: [0.10, 0.36, 0.39], shininess: 48, specular: 0.45, metal: 0.35, alpha: 0.24 }
        : { color: [0.18, 0.49, 0.52], shininess: 48, specular: 0.42, metal: 0.22, alpha: 0.10 };
      const brassMat = darkMode
        ? { color: [0.76, 0.58, 0.30], shininess: 64, specular: 0.62, metal: 0.78, alpha: 0.20 }
        : { color: [0.74, 0.52, 0.27], shininess: 64, specular: 0.55, metal: 0.55, alpha: 0.11 };

      for (const b of blocks) {
        const dy = prefersReducedMotion() ? 0 : Math.sin(t * b.speed * 4.0 + b.pos[0]) * 0.22;
        const model = mat4.fromTRS(
          [b.pos[0], b.pos[1] + dy, b.pos[2]],
          [b.rot[0] + (prefersReducedMotion() ? 0 : t * b.speed * 0.4), b.rot[1] + (prefersReducedMotion() ? 0 : t * b.speed * 0.65), b.rot[2]],
          b.scale
        );
        drawMesh(meshes.slab, model, b.brass ? brassMat : tealMat, cameraPos, lighting);
      }

      const ringModel = mat4.fromTRS(
        [0, 0.2, -5.8],
        [0.45 + (prefersReducedMotion() ? 0 : t * 0.08), prefersReducedMotion() ? 0.3 : t * 0.11, 0.2],
        [3.1, 3.1, 3.1]
      );
      drawMesh(meshes.ring, ringModel, brassMat, cameraPos, lighting);
      gl.depthMask(true);
    }

    if (!prefersReducedMotion()) {
      rafId = requestAnimationFrame(renderFrame);
    }
  }

  renderFrame(performance.now());
  activeScenes.set("ambient", {
    setTheme(nextDark) {
      darkMode = Boolean(nextDark);
      if (prefersReducedMotion() && !disposed) renderFrame(performance.now());
    },
    dispose() {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", onMove);
      renderer.destroy();
      canvas.remove();
    }
  });
}

export function unmountAuthScene() {
  stopScene("auth");
}

export function unmountHeroShowcase() {
  stopScene("hero");
}

export function setAmbientTheme(isDark) {
  mountAmbientScene(isDark);
}
