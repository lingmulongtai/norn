import { useEffect, useRef } from 'react';

export interface CellLiquidTarget {
  /** Layer 0 (lowest ink tier — heatmap pale wash) */
  l0: number;
  /** Layer 1 (maybe / heatmap mist tier) */
  l1: number;
  /** Layer 2 (heatmap charcoal tier) */
  l2: number;
  /** Layer 3 (highest ink tier — OK obsidian / heatmap peak) */
  l3: number;
}

export interface LiquidPalette {
  hover: [number, number, number];
  l0: [number, number, number];
  l1: [number, number, number];
  l2: [number, number, number];
  l3: [number, number, number];
}

export const DEFAULT_PALETTE: LiquidPalette = {
  hover: [239 / 255, 238 / 255, 241 / 255], // #efeef1
  l0: [232 / 255, 235 / 255, 230 / 255],    // #e8ebe6 (heatmap low)
  l1: [212 / 255, 216 / 255, 210 / 255],    // #d4d8d2 (△ maybe / heatmap mid)
  l2: [86 / 255, 88 / 255, 96 / 255],       // #565860 (heatmap high)
  l3: [23 / 255, 22 / 255, 27 / 255],       // #17161b (○ OK / heatmap peak)
};

export const DARK_PALETTE: LiquidPalette = {
  hover: [42 / 255, 45 / 255, 56 / 255],    // #2a2d38
  l0: [38 / 255, 41 / 255, 51 / 255],       // #262933 (heatmap low)
  l1: [68 / 255, 72 / 255, 86 / 255],       // #444856 (△ maybe / heatmap mid)
  l2: [158 / 255, 163 / 255, 174 / 255],    // #9ea3ae (heatmap high)
  l3: [244 / 255, 246 / 255, 243 / 255],    // #f4f6f3 (○ OK / heatmap peak)
};

interface Props {
  rows: number;
  cols: number;
  targets: CellLiquidTarget[];
  hoveredIndex: number | null;
  pointerNorm: { x: number; y: number; active: boolean };
  palette?: LiquidPalette;
  /** Changing this key snaps springs immediately (e.g. month/page change) */
  snapKey: string;
}

const VERT_SRC = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](
  vec2(-1.0, -1.0),
  vec2( 3.0, -1.0),
  vec2(-1.0,  3.0)
);
out vec2 vUv;
void main() {
  vec2 p = POS[gl_VertexID];
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

const FRAG_SRC = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform vec2 uSize;          // canvas size in CSS px
uniform ivec2 uGrid;         // (cols, rows)
uniform vec2 uCellSize;      // (cellW, cellH) in CSS px
uniform float uSigma;        // Gaussian blur sigma in CSS px
uniform float uThreshold;    // Iso-surface threshold (~0.542)
uniform sampler2D uCellTex;  // cols x rows RGBA8 (l0, l1, l2, l3)
uniform sampler2D uHoverTex; // cols x rows R8 (hover scale)
uniform vec4 uPointer;       // (px, py, radiusScale, activeAlpha) in CSS px
uniform vec3 uColHover;
uniform vec3 uCol0;
uniform vec3 uCol1;
uniform vec3 uCol2;
uniform vec3 uCol3;

float erfApprox(float x) {
  float s = sign(x);
  float a = abs(x);
  float t = 1.0 / (1.0 + 0.3275911 * a);
  float y = 1.0 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * exp(-a * a);
  return s * y;
}

float blurBox(vec2 p, vec2 center, vec2 halfExt, float invSqrt2Sigma) {
  vec2 dMin = (center - halfExt - p) * invSqrt2Sigma;
  vec2 dMax = (center + halfExt - p) * invSqrt2Sigma;
  float ex = 0.5 * (erfApprox(dMax.x) - erfApprox(dMin.x));
  float ey = 0.5 * (erfApprox(dMax.y) - erfApprox(dMin.y));
  return ex * ey;
}

void main() {
  vec2 p = vec2(vUv.x * uSize.x, (1.0 - vUv.y) * uSize.y);
  float invS = 1.0 / (1.41421356 * uSigma);
  vec2 halfCell = uCellSize * 0.5;

  ivec2 baseCell = ivec2(floor(p / uCellSize));

  float f0 = 0.0;
  float f1 = 0.0;
  float f2 = 0.0;
  float f3 = 0.0;
  float fBaseUnion = 0.0;
  float fHoverCells = 0.0;

  // Constant-time 3x3 neighborhood lookup — exact for any grid dimensions!
  for (int dy = -1; dy <= 1; dy++) {
    int ry = baseCell.y + dy;
    if (ry < 0 || ry >= uGrid.y) continue;
    for (int dx = -1; dx <= 1; dx++) {
      int cx = baseCell.x + dx;
      if (cx < 0 || cx >= uGrid.x) continue;

      vec4 sc = texelFetch(uCellTex, ivec2(cx, ry), 0);
      float hs = texelFetch(uHoverTex, ivec2(cx, ry), 0).r;
      float maxS = max(max(sc.x, sc.y), max(max(sc.z, sc.w), hs));
      if (maxS < 0.004) continue;

      vec2 center = vec2((float(cx) + 0.5) * uCellSize.x, (float(ry) + 0.5) * uCellSize.y);

      if (sc.x > 0.004) f0 += blurBox(p, center, halfCell * sc.x, invS);
      if (sc.y > 0.004) f1 += blurBox(p, center, halfCell * sc.y, invS);
      if (sc.z > 0.004) f2 += blurBox(p, center, halfCell * sc.z, invS);
      if (sc.w > 0.004) f3 += blurBox(p, center, halfCell * sc.w, invS);

      float selMax = max(max(sc.x, sc.y), max(sc.z, sc.w));
      if (selMax > 0.004) {
        fBaseUnion += blurBox(p, center, halfCell * selMax, invS);
      }
      if (hs > 0.004) {
        fHoverCells += blurBox(p, center, halfCell * hs, invS);
      }
    }
  }

  // Smooth gliding hover droplet that melts into hovered cells & adjacent ink blobs
  float fPtr = 0.0;
  if (uPointer.w > 0.005) {
    vec2 ptrHalf = halfCell * (0.72 * uPointer.z);
    vec2 dPtr = abs(p - uPointer.xy);
    if (dPtr.x < ptrHalf.x + uSigma * 3.8 && dPtr.y < ptrHalf.y + uSigma * 3.8) {
      fPtr = blurBox(p, uPointer.xy, ptrHalf, invS) * uPointer.w;
    }
  }

  float fBaseC = clamp(fBaseUnion, 0.0, 1.0);
  float fHovC = clamp(fHoverCells, 0.0, 1.0);
  float fHoverOnly = fHovC + fPtr * (1.0 - fHovC);
  float fHoverTotal = fBaseC + fHoverOnly * (1.0 - fBaseC);

  float aaH = max(fwidth(fHoverTotal) * 0.85, 0.006);
  float aa0 = max(fwidth(f0) * 0.85, 0.006);
  float aa1 = max(fwidth(f1) * 0.85, 0.006);
  float aa2 = max(fwidth(f2) * 0.85, 0.006);
  float aa3 = max(fwidth(f3) * 0.85, 0.006);

  float aHover = smoothstep(uThreshold - aaH, uThreshold + aaH, fHoverTotal);
  float hoverPresence = smoothstep(0.002, 0.06, fHoverOnly);
  aHover *= hoverPresence;

  float a0 = smoothstep(uThreshold - aa0, uThreshold + aa0, f0);
  float a1 = smoothstep(uThreshold - aa1, uThreshold + aa1, f1);
  float a2 = smoothstep(uThreshold - aa2, uThreshold + aa2, f2);
  float a3 = smoothstep(uThreshold - aa3, uThreshold + aa3, f3);

  vec4 outCol = vec4(0.0);

  if (aHover > 0.001) {
    vec4 src = vec4(uColHover * aHover, aHover);
    outCol = src + outCol * (1.0 - src.a);
  }
  if (a0 > 0.001) {
    vec4 src = vec4(uCol0 * a0, a0);
    outCol = src + outCol * (1.0 - src.a);
  }
  if (a1 > 0.001) {
    vec4 src = vec4(uCol1 * a1, a1);
    outCol = src + outCol * (1.0 - src.a);
  }
  if (a2 > 0.001) {
    vec4 src = vec4(uCol2 * a2, a2);
    outCol = src + outCol * (1.0 - src.a);
  }
  if (a3 > 0.001) {
    vec4 src = vec4(uCol3 * a3, a3);
    outCol = src + outCol * (1.0 - src.a);
  }

  fragColor = outCol;
}
`;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    console.error('[LiquidMetaball] shader compile error:', gl.getShaderInfoLog(sh));
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

function createProgram(gl: WebGL2RenderingContext): WebGLProgram | null {
  const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
  if (!vs || !fs) return null;
  const prog = gl.createProgram();
  if (!prog) return null;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    console.error('[LiquidMetaball] link error:', gl.getProgramInfoLog(prog));
    gl.deleteProgram(prog);
    return null;
  }
  return prog;
}

function setupNearestTexture(gl: WebGL2RenderingContext): WebGLTexture | null {
  const tex = gl.createTexture();
  if (!tex) return null;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tex;
}

interface SpringState {
  val: Float32Array;
  vel: Float32Array;
  target: Float32Array;
}

export function LiquidMetaballCanvas({
  rows,
  cols,
  targets,
  hoveredIndex,
  pointerNorm,
  palette = DEFAULT_PALETTE,
  snapKey,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number>(0);
  const lastTimeRef = useRef<number>(0);
  const reducedMotionRef = useRef<boolean>(false);

  const cellCount = Math.max(1, rows * cols);

  const cellSpringsRef = useRef<SpringState>({
    val: new Float32Array(cellCount * 4),
    vel: new Float32Array(cellCount * 4),
    target: new Float32Array(cellCount * 4),
  });
  const hoverSpringsRef = useRef<SpringState>({
    val: new Float32Array(cellCount),
    vel: new Float32Array(cellCount),
    target: new Float32Array(cellCount),
  });
  const uploadBufRef = useRef<{
    cellBytes: Uint8Array;
    hoverBytes: Uint8Array;
    allocatedCells: number;
  }>({
    cellBytes: new Uint8Array(cellCount * 4),
    hoverBytes: new Uint8Array(cellCount),
    allocatedCells: cellCount,
  });

  const ptrRef = useRef({
    x: 0.5,
    y: 0.5,
    vx: 0,
    vy: 0,
    tx: 0.5,
    ty: 0.5,
    alpha: 0,
    alphaVel: 0,
    targetAlpha: 0,
    initialized: false,
  });

  const dimsRef = useRef({ width: 0, height: 0, dpr: 1, rows, cols });
  dimsRef.current.rows = rows;
  dimsRef.current.cols = cols;

  const paletteRef = useRef(palette);
  paletteRef.current = palette;

  useEffect(() => {
    wakeRef.current?.();
  }, [palette]);

  const prevSnapRef = useRef<string | null>(null);
  const prevDimsRef = useRef(`${cols}x${rows}`);

  const glStateRef = useRef<{
    gl: WebGL2RenderingContext;
    prog: WebGLProgram;
    vao: WebGLVertexArrayObject | null;
    cellTex: WebGLTexture | null;
    hoverTex: WebGLTexture | null;
    texW: number;
    texH: number;
    loc: {
      uSize: WebGLUniformLocation | null;
      uGrid: WebGLUniformLocation | null;
      uCellSize: WebGLUniformLocation | null;
      uSigma: WebGLUniformLocation | null;
      uThreshold: WebGLUniformLocation | null;
      uCellTex: WebGLUniformLocation | null;
      uHoverTex: WebGLUniformLocation | null;
      uPointer: WebGLUniformLocation | null;
      uColHover: WebGLUniformLocation | null;
      uCol0: WebGLUniformLocation | null;
      uCol1: WebGLUniformLocation | null;
      uCol2: WebGLUniformLocation | null;
      uCol3: WebGLUniformLocation | null;
    };
  } | null>(null);

  const wakeRef = useRef<() => void>(() => {});

  // Track prefers-reduced-motion
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedMotionRef.current = mq.matches;
    const onChange = (e: MediaQueryListEvent) => {
      reducedMotionRef.current = e.matches;
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Sync cell targets & resize spring buffers when grid dimensions change
  useEffect(() => {
    const total = Math.max(1, rows * cols);
    const dimsStr = `${cols}x${rows}`;
    const snap =
      prevSnapRef.current !== snapKey ||
      prevDimsRef.current !== dimsStr ||
      reducedMotionRef.current;
    prevSnapRef.current = snapKey;
    prevDimsRef.current = dimsStr;

    if (uploadBufRef.current.allocatedCells !== total) {
      cellSpringsRef.current = {
        val: new Float32Array(total * 4),
        vel: new Float32Array(total * 4),
        target: new Float32Array(total * 4),
      };
      hoverSpringsRef.current = {
        val: new Float32Array(total),
        vel: new Float32Array(total),
        target: new Float32Array(total),
      };
      uploadBufRef.current = {
        cellBytes: new Uint8Array(total * 4),
        hoverBytes: new Uint8Array(total),
        allocatedCells: total,
      };
    }

    const cs = cellSpringsRef.current;
    for (let i = 0; i < total; i++) {
      const base = i * 4;
      const t = targets[i];
      cs.target[base] = t ? t.l0 : 0;
      cs.target[base + 1] = t ? t.l1 : 0;
      cs.target[base + 2] = t ? t.l2 : 0;
      cs.target[base + 3] = t ? t.l3 : 0;

      if (snap) {
        cs.val[base] = cs.target[base];
        cs.val[base + 1] = cs.target[base + 1];
        cs.val[base + 2] = cs.target[base + 2];
        cs.val[base + 3] = cs.target[base + 3];
        cs.vel[base] = 0;
        cs.vel[base + 1] = 0;
        cs.vel[base + 2] = 0;
        cs.vel[base + 3] = 0;
      }
    }
    wakeRef.current();
  }, [targets, rows, cols, snapKey]);

  // Sync hover target
  useEffect(() => {
    const hs = hoverSpringsRef.current;
    const total = hs.target.length;
    for (let i = 0; i < total; i++) {
      hs.target[i] = hoveredIndex === i ? 1.0 : 0.0;
      if (reducedMotionRef.current) {
        hs.val[i] = hs.target[i];
        hs.vel[i] = 0;
      }
    }
    wakeRef.current();
  }, [hoveredIndex, rows, cols]);

  // Sync pointer droplet
  useEffect(() => {
    const ptr = ptrRef.current;
    if (pointerNorm.active) {
      if (!ptr.initialized || ptr.alpha < 0.02) {
        ptr.x = pointerNorm.x;
        ptr.y = pointerNorm.y;
        ptr.vx = 0;
        ptr.vy = 0;
        ptr.initialized = true;
      }
      ptr.tx = pointerNorm.x;
      ptr.ty = pointerNorm.y;
      ptr.targetAlpha = 1.0;
    } else {
      ptr.targetAlpha = 0.0;
    }
    if (reducedMotionRef.current) {
      ptr.x = ptr.tx;
      ptr.y = ptr.ty;
      ptr.alpha = ptr.targetAlpha;
      ptr.vx = 0;
      ptr.vy = 0;
      ptr.alphaVel = 0;
    }
    wakeRef.current();
  }, [pointerNorm.x, pointerNorm.y, pointerNorm.active]);

  // Initialize WebGL2 + ResizeObserver + RAF loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: false,
      premultipliedAlpha: true,
      powerPreference: 'high-performance',
    });

    if (gl) {
      const prog = createProgram(gl);
      if (prog) {
        const vao = gl.createVertexArray();
        const cellTex = setupNearestTexture(gl);
        const hoverTex = setupNearestTexture(gl);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        glStateRef.current = {
          gl,
          prog,
          vao,
          cellTex,
          hoverTex,
          texW: 0,
          texH: 0,
          loc: {
            uSize: gl.getUniformLocation(prog, 'uSize'),
            uGrid: gl.getUniformLocation(prog, 'uGrid'),
            uCellSize: gl.getUniformLocation(prog, 'uCellSize'),
            uSigma: gl.getUniformLocation(prog, 'uSigma'),
            uThreshold: gl.getUniformLocation(prog, 'uThreshold'),
            uCellTex: gl.getUniformLocation(prog, 'uCellTex'),
            uHoverTex: gl.getUniformLocation(prog, 'uHoverTex'),
            uPointer: gl.getUniformLocation(prog, 'uPointer'),
            uColHover: gl.getUniformLocation(prog, 'uColHover'),
            uCol0: gl.getUniformLocation(prog, 'uCol0'),
            uCol1: gl.getUniformLocation(prog, 'uCol1'),
            uCol2: gl.getUniformLocation(prog, 'uCol2'),
            uCol3: gl.getUniformLocation(prog, 'uCol3'),
          },
        };
      }
    }

    const renderFrame = () => {
      const state = glStateRef.current;
      const { width, height, dpr, rows: r, cols: c } = dimsRef.current;
      if (width <= 0 || height <= 0 || r <= 0 || c <= 0) return;

      const total = r * c;
      const cs = cellSpringsRef.current;
      const hs = hoverSpringsRef.current;
      if (cs.val.length < total * 4 || hs.val.length < total) return;

      if (state) {
        const { gl: ctx, prog, vao, cellTex, hoverTex, loc } = state;
        const pw = Math.round(width * dpr);
        const ph = Math.round(height * dpr);
        if (canvas.width !== pw || canvas.height !== ph) {
          canvas.width = pw;
          canvas.height = ph;
        }
        ctx.viewport(0, 0, pw, ph);
        ctx.clearColor(0, 0, 0, 0);
        ctx.clear(ctx.COLOR_BUFFER_BIT);

        // Pack floats -> bytes for texture upload
        const { cellBytes, hoverBytes } = uploadBufRef.current;
        const len4 = total * 4;
        for (let i = 0; i < len4; i++) {
          const v = cs.val[i];
          cellBytes[i] = v <= 0 ? 0 : v >= 1 ? 255 : Math.round(v * 255);
        }
        for (let i = 0; i < total; i++) {
          const v = hs.val[i];
          hoverBytes[i] = v <= 0 ? 0 : v >= 1 ? 255 : Math.round(v * 255);
        }

        const realloc = state.texW !== c || state.texH !== r;
        ctx.pixelStorei(ctx.UNPACK_ALIGNMENT, 1);

        ctx.activeTexture(ctx.TEXTURE0);
        ctx.bindTexture(ctx.TEXTURE_2D, cellTex);
        if (realloc) {
          ctx.texImage2D(ctx.TEXTURE_2D, 0, ctx.RGBA8, c, r, 0, ctx.RGBA, ctx.UNSIGNED_BYTE, cellBytes);
        } else {
          ctx.texSubImage2D(ctx.TEXTURE_2D, 0, 0, 0, c, r, ctx.RGBA, ctx.UNSIGNED_BYTE, cellBytes);
        }

        ctx.activeTexture(ctx.TEXTURE1);
        ctx.bindTexture(ctx.TEXTURE_2D, hoverTex);
        if (realloc) {
          ctx.texImage2D(ctx.TEXTURE_2D, 0, ctx.R8, c, r, 0, ctx.RED, ctx.UNSIGNED_BYTE, hoverBytes);
          state.texW = c;
          state.texH = r;
        } else {
          ctx.texSubImage2D(ctx.TEXTURE_2D, 0, 0, 0, c, r, ctx.RED, ctx.UNSIGNED_BYTE, hoverBytes);
        }

        ctx.useProgram(prog);
        if (vao) ctx.bindVertexArray(vao);

        const cellW = width / c;
        const cellH = height / r;
        // Proportional sigma keeps both tall monthly cells and compact time rows crisp
        const sigma = Math.max(4.8, Math.min(cellW, cellH) * 0.205);

        ctx.uniform2f(loc.uSize, width, height);
        ctx.uniform2i(loc.uGrid, c, r);
        ctx.uniform2f(loc.uCellSize, cellW, cellH);
        ctx.uniform1f(loc.uSigma, sigma);
        ctx.uniform1f(loc.uThreshold, 0.542);
        ctx.uniform1i(loc.uCellTex, 0);
        ctx.uniform1i(loc.uHoverTex, 1);

        const ptr = ptrRef.current;
        ctx.uniform4f(loc.uPointer, ptr.x * width, ptr.y * height, 0.95, ptr.alpha);

        const pal = paletteRef.current;
        ctx.uniform3fv(loc.uColHover, pal.hover);
        ctx.uniform3fv(loc.uCol0, pal.l0);
        ctx.uniform3fv(loc.uCol1, pal.l1);
        ctx.uniform3fv(loc.uCol2, pal.l2);
        ctx.uniform3fv(loc.uCol3, pal.l3);

        ctx.drawArrays(ctx.TRIANGLES, 0, 3);
        return;
      }

      // Clean Canvas2D fallback if WebGL2 is unavailable
      const ctx2d = canvas.getContext('2d');
      if (!ctx2d) return;
      const pw = Math.round(width * dpr);
      const ph = Math.round(height * dpr);
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
      ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx2d.clearRect(0, 0, width, height);
      const cellW = width / c;
      const cellH = height / r;
      const rad = Math.min(cellW, cellH) * 0.25;
      const pal = paletteRef.current;
      const rgb = (arr: [number, number, number]) =>
        `rgb(${Math.round(arr[0] * 255)}, ${Math.round(arr[1] * 255)}, ${Math.round(arr[2] * 255)})`;

      const layers: [number, string][] = [
        [0, rgb(pal.l0)],
        [1, rgb(pal.l1)],
        [2, rgb(pal.l2)],
        [3, rgb(pal.l3)],
      ];
      for (const [layerIdx, fill] of layers) {
        ctx2d.fillStyle = fill;
        for (let i = 0; i < total; i++) {
          const s = cs.val[i * 4 + layerIdx];
          if (s < 0.05) continue;
          const colIdx = i % c;
          const rowIdx = Math.floor(i / c);
          const w = cellW * s;
          const h = cellH * s;
          const x = colIdx * cellW + (cellW - w) * 0.5;
          const y = rowIdx * cellH + (cellH - h) * 0.5;
          ctx2d.beginPath();
          ctx2d.roundRect(x, y, w, h, Math.min(rad * s, w * 0.5, h * 0.5));
          ctx2d.fill();
        }
      }
    };

    const stepLoop = (now: number) => {
      const dt = lastTimeRef.current
        ? Math.min((now - lastTimeRef.current) / 1000, 0.04)
        : 1 / 60;
      lastTimeRef.current = now;

      let active = false;
      const cs = cellSpringsRef.current;
      const len4 = cs.val.length;
      for (let i = 0; i < len4; i++) {
        const diff = cs.target[i] - cs.val[i];
        const vel = cs.vel[i];
        if (Math.abs(diff) < 0.0008 && Math.abs(vel) < 0.002) {
          cs.val[i] = cs.target[i];
          cs.vel[i] = 0;
          continue;
        }
        const growing = cs.target[i] > cs.val[i];
        const k = growing ? 350 : 245;
        const d = growing ? 28 : 24;
        const acc = diff * k - vel * d;
        const nextVel = vel + acc * dt;
        const nextVal = Math.max(0, Math.min(1.04, cs.val[i] + nextVel * dt));
        cs.vel[i] = nextVel;
        cs.val[i] = nextVal;
        active = true;
      }

      const hs = hoverSpringsRef.current;
      const len1 = hs.val.length;
      for (let i = 0; i < len1; i++) {
        const diff = hs.target[i] - hs.val[i];
        const vel = hs.vel[i];
        if (Math.abs(diff) < 0.001 && Math.abs(vel) < 0.002) {
          hs.val[i] = hs.target[i];
          hs.vel[i] = 0;
          continue;
        }
        const growing = hs.target[i] > hs.val[i];
        const k = growing ? 300 : 175;
        const d = growing ? 27 : 22;
        const acc = diff * k - vel * d;
        hs.vel[i] = vel + acc * dt;
        hs.val[i] = Math.max(0, Math.min(1.04, hs.val[i] + hs.vel[i] * dt));
        active = true;
      }

      const ptr = ptrRef.current;
      const dx = ptr.tx - ptr.x;
      const dy = ptr.ty - ptr.y;
      const da = ptr.targetAlpha - ptr.alpha;
      if (
        Math.abs(dx) > 0.0005 ||
        Math.abs(dy) > 0.0005 ||
        Math.abs(ptr.vx) > 0.001 ||
        Math.abs(ptr.vy) > 0.001 ||
        Math.abs(da) > 0.001 ||
        Math.abs(ptr.alphaVel) > 0.002
      ) {
        const pk = 220;
        const pd = 24;
        ptr.vx += (dx * pk - ptr.vx * pd) * dt;
        ptr.vy += (dy * pk - ptr.vy * pd) * dt;
        ptr.x += ptr.vx * dt;
        ptr.y += ptr.vy * dt;

        const ak = ptr.targetAlpha > ptr.alpha ? 260 : 170;
        const ad = 24;
        ptr.alphaVel += (da * ak - ptr.alphaVel * ad) * dt;
        ptr.alpha = Math.max(0, Math.min(1, ptr.alpha + ptr.alphaVel * dt));
        active = true;
      } else {
        ptr.x = ptr.tx;
        ptr.y = ptr.ty;
        ptr.vx = 0;
        ptr.vy = 0;
        ptr.alpha = ptr.targetAlpha;
        ptr.alphaVel = 0;
      }

      renderFrame();

      if (active) {
        rafRef.current = requestAnimationFrame(stepLoop);
      } else {
        rafRef.current = 0;
        lastTimeRef.current = 0;
      }
    };

    const wake = () => {
      if (!rafRef.current) {
        lastTimeRef.current = 0;
        rafRef.current = requestAnimationFrame(stepLoop);
      }
    };
    wakeRef.current = wake;

    const updateSize = () => {
      const rect = canvas.getBoundingClientRect();
      dimsRef.current.width = rect.width;
      dimsRef.current.height = rect.height;
      const maxDim = Math.max(rect.width, rect.height, 1);
      // Keep backing buffer safely <= 4096px even on wide horizontally scrollable grids
      dimsRef.current.dpr = Math.min(window.devicePixelRatio || 1, 2.5, 4096 / maxDim);
      renderFrame();
    };

    const ro = new ResizeObserver(updateSize);
    ro.observe(canvas);
    updateSize();
    wake();

    return () => {
      ro.disconnect();
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
      if (glStateRef.current) {
        const { gl: ctx, prog, vao, cellTex, hoverTex } = glStateRef.current;
        if (cellTex) ctx.deleteTexture(cellTex);
        if (hoverTex) ctx.deleteTexture(hoverTex);
        if (vao) ctx.deleteVertexArray(vao);
        ctx.deleteProgram(prog);
        glStateRef.current = null;
      }
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  );
}
