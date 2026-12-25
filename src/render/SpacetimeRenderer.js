/**
 * 물리적 중력 퍼텐셜 Φ(x) = -Σ (G·M_i / r_i) 및 무차원 시공간 곡률 ψ = |Φ|/c² 기반
 * 실시간 WebGL2 시공간 왜곡 배경 렌더러
 *
 * - 실제 절대 물리량(G, M, r, c²)을 64비트 CPU에서 카메라 기준 픽셀 단위로 환산해 GPU로 전달
 * - 1kg~10톤 등 미소 질량은 물리적으로 평탄(왜곡 0)하게 유지되고,
 *   달 -> 지구 -> 목성 -> 태양으로 갈수록 실제 1/r 퍼텐셜 우물이 깊어짐
 * - 아인슈타인 렌즈형 1/r 역변환: f(r) = r + A·R·r / (r + R)² (f'(r) > 0 항상 보장)
 *   → 외곽 클램프 꺾임(kink) 없음, 전역 격자 밀도 붕괴 없음, 중심부 꼬임 없음, 원거리 1/r 자연 감쇠
 * - 등퍼텐셜선(Equipotential Contours): 0.10/0.50 decade 간격으로 L1 라그랑주 안장점과 로슈 로브 시각화
 */

const C_LIGHT = 299792458; // m/s
const C_SQ = C_LIGHT * C_LIGHT;
const MAX_BODIES = 32;

const VERTEX_SHADER_SRC = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](
  vec2(-1.0, -1.0),
  vec2( 3.0, -1.0),
  vec2(-1.0,  3.0)
);
void main() {
  gl_Position = vec4(POS[gl_VertexID], 0.0, 1.0);
}
`;

const FRAGMENT_SHADER_SRC = `#version 300 es
precision highp float;

#define MAX_BODIES 32

uniform vec2 u_resolution;      // CSS viewport size (px)
uniform float u_dpr;            // devicePixelRatio
uniform vec2 u_origin;          // world (0, 0) in CSS px (top-left origin)
uniform float u_gridStepPx;     // world-aligned grid spacing in CSS px
uniform int u_bodyCount;
uniform vec4 u_bodies[MAX_BODIES]; // (bx_px, by_px, (G*M)/(c^2*mpp), eps_px)
uniform float u_showCurvature;  // 1.0 = curved spacetime, 0.0 = flat grid

out vec4 outColor;

// 안티앨리어싱된 1px 격자선 강도 계산
float gridLineAlpha(vec2 coord, float stepPx) {
  vec2 g = coord / stepPx;
  vec2 fw = max(fwidth(g), vec2(1e-4));
  vec2 dist = abs(fract(g + 0.5) - 0.5) / fw;
  float line = 1.0 - min(min(dist.x, dist.y), 1.0);
  float antiMoire = smoothstep(0.60, 0.15, max(fw.x, fw.y));
  return line * antiMoire;
}

void main() {
  // Top-left CSS pixel coordinates (Canvas 2D와 완벽히 일치)
  vec2 p = vec2(gl_FragCoord.x / u_dpr, u_resolution.y - (gl_FragCoord.y / u_dpr));

  // 기본 딥 스페이스 배경 (#0b0d12)
  vec3 bg = vec3(0.0431, 0.0510, 0.0706);

  if (u_showCurvature < 0.5 || u_bodyCount <= 0) {
    float g = gridLineAlpha(p - u_origin, u_gridStepPx);
    vec2 axisDist = abs(p - u_origin);
    float axisLine = max(
      1.0 - smoothstep(0.0, 1.25, axisDist.x),
      1.0 - smoothstep(0.0, 1.25, axisDist.y)
    );
    vec3 col = bg;
    col = mix(col, vec3(0.75, 0.80, 0.90), g * 0.055);
    col = mix(col, vec3(0.85, 0.88, 0.96), axisLine * 0.08);
    outColor = vec4(col, 1.0);
    return;
  }

  // --- 실제 물리 중력 퍼텐셜 ψ = Σ G·M_i / (c²·r_i) 및 1/r 아인슈타인 렌즈 곡률 계산 ---
  float psiTotal = 0.0;
  vec2 inverseShift = vec2(0.0);
  float localCurvature = 0.0;

  // 물리적 시공간 곡률 가시화 범위:
  // log10(ψ) = -13.2 (|Φ| ≈ 5.7×10³ J/kg — 1kg~10톤은 완전히 평탄)
  // log10(ψ) = -6.0  (|Φ| ≈ 9.0×10¹⁰ J/kg — 항성/쌍성계 극한 중력 우물)
  const float LOG_MIN = -13.2;
  const float LOG_SPAN = 7.2;

  for (int i = 0; i < MAX_BODIES; i++) {
    if (i >= u_bodyCount) break;
    vec4 b = u_bodies[i];
    vec2 diff = p - b.xy; // body -> pixel
    float eps = max(b.w, 2.5);
    float distSq = dot(diff, diff);
    float r = sqrt(distSq + eps * eps);

    // 1. 실제 무차원 슈바르츠실트 퍼텐셜 ψ_i = G·M_i / (c²·r)
    float psi_i = b.z / r;
    psiTotal += psi_i;

    // 2. 해당 천체가 현재 줌 스케일(100px 기준)에서 만들어내는 물리적 시공간 곡률 강도
    float psiProbe = b.z / 100.0;
    if (psiProbe > 6.3e-14) { // 10^-13.2 이상인 천체만 시공간을 의미 있게 휘게 함
      float logProbe = log(psiProbe) * 0.4342944819;
      float weight = clamp((logProbe - LOG_MIN) / LOG_SPAN, 0.0, 1.0);

      // 아인슈타인 1/r 렌즈 변위: δ(r) = A·R·r / (r + R)²
      // - r -> 0 에서 0 (중심 매끄러움)
      // - r = R 에서 최대 휘어짐 (A / 4)
      // - r -> ∞ 에서 정확히 1/r 로 무한히 매끄럽게 0 수렴 (외곽 꺾임/클램프 불필요!)
      // - A <= 4.5*R 이므로 f'(r) >= 1 - 4.5/27 = +0.833 > 0 항상 보장 (절대 안 꼬임!)
      float R = mix(28.0, 92.0, weight);
      float A = 4.2 * R * weight;
      float denom = (r + R) * (r + R);
      float radialFactor = (A * R) / denom;

      inverseShift += diff * radialFactor;
      localCurvature += (radialFactor * r) / max(R, 1.0);
    }
  }

  vec2 warpedCoord = (p + inverseShift) - u_origin;

  // 전체 합산 퍼텐셜 깊이 (0 = 평탄, 1 = 극한 중력 우물)
  float totalDepth = 0.0;
  float logPsiTotal = -20.0;
  if (psiTotal > 1e-14) {
    logPsiTotal = log(psiTotal) * 0.4342944819;
    totalDepth = clamp((logPsiTotal - LOG_MIN) / LOG_SPAN, 0.0, 1.0);
  }

  // 1. 중력 퍼텐셜 우물 깊이 음영 (차분한 사파이어 -> 딥 인디고)
  vec3 wellTint = mix(
    vec3(0.075, 0.125, 0.24),
    vec3(0.18, 0.25, 0.48),
    smoothstep(0.25, 0.95, totalDepth)
  );
  vec3 col = mix(bg, wellTint, smoothstep(0.04, 0.95, totalDepth) * 0.44);

  // 2. 왜곡된 시공간 좌표 격자 (1px 안티앨리어싱, 1/r 자연 감쇠)
  float gLine = gridLineAlpha(warpedCoord, u_gridStepPx);
  float curveHighlight = clamp(localCurvature * 1.15, 0.0, 1.0);
  vec3 gridColor = mix(vec3(0.74, 0.80, 0.90), vec3(0.46, 0.70, 1.0), smoothstep(0.06, 0.65, curveHighlight));
  float gridAlpha = mix(0.055, 0.28, smoothstep(0.0, 0.8, curveHighlight));
  col = mix(col, gridColor, gLine * gridAlpha);

  // 원점 기준축 (왜곡된 원점 좌표선)
  vec2 fwOrigin = max(fwidth(warpedCoord), vec2(1e-4));
  vec2 originDist = abs(warpedCoord) / fwOrigin;
  float axisLine = (1.0 - smoothstep(0.5, 1.35, min(originDist.x, originDist.y)))
    * smoothstep(1.4, 0.2, min(fwOrigin.x, fwOrigin.y));
  col = mix(col, vec3(0.82, 0.88, 0.98), axisLine * 0.09);

  // 3. 실제 합산 퍼텐셜 등고선 (Equipotential Contours: 0.10 / 0.50 decade 간격)
  // 지구-달 / 쌍성계 사이에서 8자형 로슈 로브와 L1 라그랑주 안장점이 선명하게 드러남
  if (totalDepth > 0.04) {
    float fadeIn = smoothstep(0.04, 0.16, totalDepth);

    // 보조 등위선: 0.10 decade 간격 (퍼텐셜 1.26배마다 1줄 — L1 안장점/8자형 로슈 로브 정밀 포착)
    float cMinor = logPsiTotal * 10.0;
    float fwMinor = max(fwidth(cMinor), 1e-4);
    float dMinor = abs(fract(cMinor + 0.5) - 0.5) / fwMinor;
    float minorLine = (1.0 - smoothstep(0.4, 1.25, dMinor)) * smoothstep(0.55, 0.12, fwMinor);

    // 주 등위선: 0.50 decade 간격 (퍼텐셜 3.16배마다 1줄)
    float cMajor = logPsiTotal * 2.0;
    float fwMajor = max(fwidth(cMajor), 1e-4);
    float dMajor = abs(fract(cMajor + 0.5) - 0.5) / fwMajor;
    float majorLine = (1.0 - smoothstep(0.45, 1.35, dMajor)) * smoothstep(0.55, 0.12, fwMajor);

    vec3 contourColor = mix(vec3(0.36, 0.58, 0.96), vec3(0.68, 0.78, 1.0), totalDepth);
    col = mix(col, contourColor, minorLine * fadeIn * 0.12);
    col = mix(col, contourColor, majorLine * fadeIn * 0.30);
  }

  outColor = vec4(col, 1.0);
}
`;

export class SpacetimeRenderer {
  constructor(canvas, camera) {
    this.canvas = canvas;
    this.camera = camera;
    this.dpr = window.devicePixelRatio || 1;
    this.gl = null;
    this.program = null;
    this.vao = null;
    this.uniforms = {};
    this.bodyBuffer = new Float32Array(MAX_BODIES * 4);
    this.supported = false;

    this.initWebGL();
  }

  initWebGL() {
    if (!this.canvas) return;
    const gl = this.canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance'
    });
    if (!gl) return;

    const vs = this.compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
    const fs = this.compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
    if (!vs || !fs) return;

    const program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.error('SpacetimeRenderer link error:', gl.getProgramInfoLog(program));
      return;
    }

    this.gl = gl;
    this.program = program;
    this.vao = gl.createVertexArray();
    this.uniforms = {
      resolution: gl.getUniformLocation(program, 'u_resolution'),
      dpr: gl.getUniformLocation(program, 'u_dpr'),
      origin: gl.getUniformLocation(program, 'u_origin'),
      gridStepPx: gl.getUniformLocation(program, 'u_gridStepPx'),
      bodyCount: gl.getUniformLocation(program, 'u_bodyCount'),
      bodies: gl.getUniformLocation(program, 'u_bodies[0]'),
      showCurvature: gl.getUniformLocation(program, 'u_showCurvature')
    };

    this.supported = true;
  }

  compileShader(gl, type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.error('SpacetimeRenderer shader error:', gl.getShaderInfoLog(shader));
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  }

  resize(width, height, dpr) {
    if (!this.canvas) return;
    this.dpr = dpr;
    this.canvas.width = Math.floor(width * dpr);
    this.canvas.height = Math.floor(height * dpr);
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    if (this.gl) {
      this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    }
  }

  computeGridStepPx(useCurvature) {
    const targetPx = useCurvature ? 56 : 110;
    const targetMeters = this.camera.metersPerPixel * targetPx;
    if (!Number.isFinite(targetMeters) || targetMeters <= 0) return 56;

    const exponent = Math.floor(Math.log10(targetMeters));
    const base = Math.pow(10, exponent);

    let gridStepMeters = base;
    if (targetMeters / base >= 5) gridStepMeters = base * 5;
    else if (targetMeters / base >= 2) gridStepMeters = base * 2;

    const stepPx = gridStepMeters / this.camera.metersPerPixel;
    return Number.isFinite(stepPx) ? Math.max(24, stepPx) : 56;
  }

  render(bodies, G, showCurvature = true) {
    if (!this.supported || !this.gl) return false;

    const gl = this.gl;
    const width = this.camera.getViewportWidth();
    const height = this.camera.getViewportHeight();
    const origin = this.camera.worldToScreen(0, 0);
    const mpp = this.camera.metersPerPixel;

    // 64비트 정밀도로 천체 위치 및 무차원 슈바르츠실트 스케일 (G·M)/(c²·mpp) 계산
    const sorted = bodies.length <= MAX_BODIES
      ? bodies
      : [...bodies].sort((a, b) => b.mass - a.mass).slice(0, MAX_BODIES);

    const count = sorted.length;
    for (let i = 0; i < count; i++) {
      const b = sorted[i];
      const sp = this.camera.worldToScreen(b.position.x, b.position.y);
      const phiScaleOverC2 = (G * b.mass) / (C_SQ * mpp);
      const epsPx = Math.max(b.radius / mpp, 2.5);

      const offset = i * 4;
      this.bodyBuffer[offset] = sp.x;
      this.bodyBuffer[offset + 1] = sp.y;
      this.bodyBuffer[offset + 2] = phiScaleOverC2;
      this.bodyBuffer[offset + 3] = epsPx;
    }

    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);

    gl.uniform2f(this.uniforms.resolution, width, height);
    gl.uniform1f(this.uniforms.dpr, this.dpr);
    gl.uniform2f(this.uniforms.origin, origin.x, origin.y);
    gl.uniform1f(this.uniforms.gridStepPx, this.computeGridStepPx(showCurvature && count > 0));
    gl.uniform1i(this.uniforms.bodyCount, count);
    if (count > 0) {
      gl.uniform4fv(this.uniforms.bodies, this.bodyBuffer);
    }
    gl.uniform1f(this.uniforms.showCurvature, showCurvature ? 1.0 : 0.0);

    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  }
}
