import { Vector2 } from '../physics/Vector2.js';
import { KeplerSolver } from '../physics/KeplerSolver.js';

export class Camera {
  constructor(canvas) {
    this.canvas = canvas;

    // 월드 좌표계 상에서 화면 중심이 가리키는 위치 (미터 단위)
    this.center = new Vector2(0, 0);

    // 줌 스케일: 1 픽셀당 미터 수 (m / pixel)
    // 작을수록 확대(Zoom In), 클수록 축소(Zoom Out)
    this.metersPerPixel = 1e6; // 기본: 1픽셀 = 1,000km

    // 추적할 천체 id (null이면 자유 카메라)
    this.trackingBodyId = null;
    this.trackCenterOfMass = false;
  }

  getViewportWidth() {
    return this.canvas.clientWidth || window.innerWidth;
  }

  getViewportHeight() {
    return this.canvas.clientHeight || window.innerHeight;
  }

  // 화면 좌표 (CSS 픽셀) -> 월드 좌표 (미터)
  screenToWorld(screenX, screenY) {
    const halfW = this.getViewportWidth() / 2;
    const halfH = this.getViewportHeight() / 2;

    const worldX = this.center.x + (screenX - halfW) * this.metersPerPixel;
    const worldY = this.center.y + (screenY - halfH) * this.metersPerPixel;

    return new Vector2(worldX, worldY);
  }

  // 월드 좌표 (미터) -> 화면 좌표 (CSS 픽셀)
  worldToScreen(worldX, worldY) {
    const halfW = this.getViewportWidth() / 2;
    const halfH = this.getViewportHeight() / 2;

    const screenX = halfW + (worldX - this.center.x) / this.metersPerPixel;
    const screenY = halfH + (worldY - this.center.y) / this.metersPerPixel;

    return { x: screenX, y: screenY };
  }

  // 줌 조절: 커서 위치(screenX, screenY)에 해당하는 월드 좌표를 정확히 고정
  zoomAt(screenX, screenY, zoomFactor) {
    // 1. 줌 직전 커서 위치의 월드 좌표
    const beforeWorld = this.screenToWorld(screenX, screenY);

    // 2. 새로운 줌 스케일 계산 (한계 범위: 1e-3 m/px ~ 1e13 m/px — 1kg 근거리부터 은하 스케일까지)
    const newMetersPerPixel = Math.max(1e-3, Math.min(1e13, this.metersPerPixel * zoomFactor));
    this.metersPerPixel = newMetersPerPixel;

    // 3. 커서 아래의 월드 좌표가 변하지 않도록 center 좌표를 재계산
    // beforeWorld.x = newCenter.x + (screenX - halfW) * newMetersPerPixel
    // => newCenter.x = beforeWorld.x - (screenX - halfW) * newMetersPerPixel
    const halfW = this.getViewportWidth() / 2;
    const halfH = this.getViewportHeight() / 2;

    this.center.x = beforeWorld.x - (screenX - halfW) * newMetersPerPixel;
    this.center.y = beforeWorld.y - (screenY - halfH) * newMetersPerPixel;
  }

  // 카메라 드래그 이동 (팬)
  pan(deltaPixelX, deltaPixelY) {
    this.center.x -= deltaPixelX * this.metersPerPixel;
    this.center.y -= deltaPixelY * this.metersPerPixel;
  }

  // 추적 업데이트
  updateTracking(engine) {
    if (this.trackCenterOfMass) {
      const com = engine.getCenterOfMass();
      // 부드러운 카메라 보간 (Lerp)
      this.center.x += (com.x - this.center.x) * 0.1;
      this.center.y += (com.y - this.center.y) * 0.1;
      return;
    }

    if (this.trackingBodyId) {
      const body = engine.bodies.find(b => b.id === this.trackingBodyId);
      if (body) {
        this.center.x += (body.position.x - this.center.x) * 0.1;
        this.center.y += (body.position.y - this.center.y) * 0.1;
      }
    }
  }

  getState() {
    return {
      center: this.center.clone(),
      metersPerPixel: this.metersPerPixel
    };
  }

  setState(state) {
    if (!state) return;
    this.center.set(state.center.x, state.center.y);
    this.metersPerPixel = state.metersPerPixel;
  }

  // 모든 천체가 한 화면에 보이도록 자동 줌 & 포커스
  fitToBodies(bodies) {
    if (!bodies || bodies.length === 0) {
      this.center.set(0, 0);
      this.metersPerPixel = 1e6;
      return;
    }

    if (bodies.length === 1) {
      this.center.set(bodies[0].position.x, bodies[0].position.y);
      return;
    }

    let minX = Infinity, maxX = -Infinity;
    let minY = Infinity, maxY = -Infinity;
    let maxRadius = 0;

    for (const b of bodies) {
      if (b.position.x < minX) minX = b.position.x;
      if (b.position.x > maxX) maxX = b.position.x;
      if (b.position.y < minY) minY = b.position.y;
      if (b.position.y > maxY) maxY = b.position.y;
      if (b.radius > maxRadius) maxRadius = b.radius;
    }

    this.center.set((minX + maxX) / 2, (minY + maxY) / 2);

    const minSpan = Math.max(maxRadius * 12, 10);
    const spanX = Math.max(maxX - minX, minSpan);
    const spanY = Math.max(maxY - minY, minSpan);

    const pad = 1.65; // 여백 비율
    const scaleX = (spanX * pad) / Math.max(1, this.getViewportWidth());
    const scaleY = (spanY * pad) / Math.max(1, this.getViewportHeight());

    this.metersPerPixel = Math.max(1e-3, Math.min(1e13, Math.max(scaleX, scaleY)));
  }

  // 모든 천체와 전체 궤도(기록된 궤적 + 해석적 2체 타원 궤도)가 한 화면에 들어오도록 자동 줌 & 포커스
  fitToOrbits(bodies, engine = null) {
    if (!bodies || bodies.length === 0) {
      this.center.set(0, 0);
      this.metersPerPixel = 1e6;
      return;
    }

    let minX = Infinity, maxX = -Infinity;
    let minY = Infinity, maxY = -Infinity;
    let maxRadius = 0;

    const expandPoint = (x, y) => {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    };

    // 1. 현재 모든 천체 위치 + 궤적(trail) 포함
    for (const b of bodies) {
      expandPoint(b.position.x, b.position.y);
      if (b.radius > maxRadius) maxRadius = b.radius;
      for (const pt of b.trail) {
        expandPoint(pt.x, pt.y);
      }
    }

    // 2. 2체 구속 궤도인 경우 전체 해석적 케플러 타원 궤도 포함 (t=0 정지 상태에서도 전체 궤도 맞춤)
    if (engine && bodies.length === 2) {
      const el = KeplerSolver.getOrbitElements(bodies[0], bodies[1], engine.G);
      if (el) {
        const { a, e, Px, Py, Qx, Qy, focusX, focusY, scale1, scale2 } = el;
        const sampleEllipse = (scale, sign) => {
          if (scale <= 0) return;
          const aBody = a * scale;
          const bBody = aBody * Math.sqrt(Math.max(0, 1 - e * e));
          const steps = 64;
          for (let i = 0; i < steps; i++) {
            const E = (i / steps) * Math.PI * 2;
            const cosE = Math.cos(E);
            const sinE = Math.sin(E);
            const relX = aBody * (cosE - e) * Px + bBody * sinE * Qx;
            const relY = aBody * (cosE - e) * Py + bBody * sinE * Qy;
            expandPoint(focusX + sign * relX, focusY + sign * relY);
          }
        };
        sampleEllipse(scale1, -1);
        sampleEllipse(scale2, 1);
      }
    } else if (engine && bodies.length > 2) {
      // 다체 항성계(예: 태양계)인 경우 지배적 중심 천체 기준 각 행성의 공전 반경 포함
      const dominant = bodies.reduce((best, b) => (b.mass > best.mass ? b : best), bodies[0]);
      const restMass = bodies.reduce((sum, b) => (b.id === dominant.id ? sum : sum + b.mass), 0);
      if (dominant.mass > restMass * 10) {
        for (const b of bodies) {
          if (b.id === dominant.id) continue;
          const r = dominant.position.distanceTo(b.position);
          expandPoint(dominant.position.x - r, dominant.position.y - r);
          expandPoint(dominant.position.x + r, dominant.position.y + r);
        }
      }
    }

    if (!Number.isFinite(minX)) {
      this.fitToBodies(bodies);
      return;
    }

    const vpW = Math.max(1, this.getViewportWidth());
    const vpH = Math.max(1, this.getViewportHeight());
    // 좌측 툴바 및 하단 컨트롤 덱을 피해 전체 궤도가 깔끔하게 보이도록 가용 영역 산출
    const bottomReserve = vpW <= 768 ? 140 : 120;
    const topReserve = vpW <= 768 ? 58 : 24;
    const leftReserve = vpW <= 768 ? 16 : 64;
    const rightReserve = 24;

    const usableW = Math.max(120, vpW - leftReserve - rightReserve);
    const usableH = Math.max(120, vpH - topReserve - bottomReserve);

    const minSpan = Math.max(maxRadius * 12, 10);
    const spanX = Math.max(maxX - minX, minSpan);
    const spanY = Math.max(maxY - minY, minSpan);

    const pad = 1.2;
    const scaleX = (spanX * pad) / usableW;
    const scaleY = (spanY * pad) / usableH;
    const mpp = Math.max(1e-3, Math.min(1e13, Math.max(scaleX, scaleY)));

    // 가용 영역 중앙에 궤도 중심이 놓이도록 미세 오프셋 적용
    const offsetPxX = (leftReserve - rightReserve) / 2;
    const offsetPxY = (topReserve - bottomReserve) / 2;

    this.metersPerPixel = mpp;
    this.center.set(
      (minX + maxX) / 2 - offsetPxX * mpp,
      (minY + maxY) / 2 - offsetPxY * mpp
    );
  }
}

