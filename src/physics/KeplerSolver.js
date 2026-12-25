/**
 * 2체 문제(Two-body problem)의 수학적 완전해(Exact Kepler Solution) 전파기
 * 초고속 시간 배속에서도 원/타원 궤도가 에너지 오차 없이 보존되며,
 * 한 천체가 고정(fixed)된 경우도 중심 드리프트 없이 정확히 처리합니다.
 */
export class KeplerSolver {
  /**
   * 유효 중력 상수 μ 계산
   * - 둘 다 자유 운동: μ = G * (m1 + m2)
   * - b1 고정: μ = G * m1 (b2만 b1의 중력으로 공전)
   * - b2 고정: μ = G * m2 (b1만 b2의 중력으로 공전)
   */
  static getEffectiveMu(b1, b2, G) {
    if (b1.fixed && b2.fixed) return 0;
    if (b1.fixed) return G * b1.mass;
    if (b2.fixed) return G * b2.mass;
    return G * (b1.mass + b2.mass);
  }

  /**
   * 두 천체가 충돌하지 않고 안정적으로 공전하는 중력 구속 상태(타원/원 궤도)인지 검사
   */
  static isBoundOrbit(b1, b2, G) {
    if (b1.fixed && b2.fixed) return false;

    const mu = this.getEffectiveMu(b1, b2, G);
    if (mu <= 0) return false;

    const r = b1.position.distanceTo(b2.position);
    const combinedRadius = (b1.radius + b2.radius) * 1.2;
    if (r <= combinedRadius) return false;

    const rx = b2.position.x - b1.position.x;
    const ry = b2.position.y - b1.position.y;
    const vx = b2.velocity.x - b1.velocity.x;
    const vy = b2.velocity.y - b1.velocity.y;
    const vSq = vx * vx + vy * vy;

    // 비에너지: ε = v^2/2 - μ/r
    const specificEnergy = 0.5 * vSq - mu / r;
    if (specificEnergy >= -1e-12) return false;

    const a = -mu / (2 * specificEnergy);
    if (!Number.isFinite(a) || a <= 0) return false;

    // 비각운동량 h
    const h = rx * vy - ry * vx;

    // 이심률 벡터 크기 e
    const ex = (vy * h) / mu - rx / r;
    const ey = (-vx * h) / mu - ry / r;
    const e = Math.hypot(ex, ey);

    // 거의 직선 충돌 궤도 -> 수치 적분/충돌 엔진으로 위임
    if (e >= 0.95) return false;

    // 근일점 거리 검사: 충돌 반경 이하로 가까워지면 수치 적분/충돌 엔진으로 위임
    const periapsis = a * (1 - e);
    if (periapsis <= combinedRadius) return false;

    return true;
  }

  /**
   * 2체 구속 궤도의 기하학적 요소 계산 (렌더링 및 전파 공용)
   */
  static getOrbitElements(b1, b2, G) {
    if (!this.isBoundOrbit(b1, b2, G)) return null;

    const mu = this.getEffectiveMu(b1, b2, G);
    const rx = b2.position.x - b1.position.x;
    const ry = b2.position.y - b1.position.y;
    const vx = b2.velocity.x - b1.velocity.x;
    const vy = b2.velocity.y - b1.velocity.y;

    const r = Math.hypot(rx, ry);
    const vSq = vx * vx + vy * vy;
    const energy = 0.5 * vSq - mu / r;
    if (energy >= -1e-12) return null;

    const a = -mu / (2 * energy);
    const h = rx * vy - ry * vx;

    const ex = (vy * h) / mu - rx / r;
    const ey = (-vx * h) / mu - ry / r;
    let e = Math.hypot(ex, ey);

    let Px, Py, Qx, Qy;
    const sgnH = h >= 0 ? 1 : -1;
    if (e < 1e-6) {
      e = 0;
      Px = rx / r;
      Py = ry / r;
    } else {
      Px = ex / e;
      Py = ey / e;
    }
    Qx = -Py * sgnH;
    Qy = Px * sgnH;

    const period = 2 * Math.PI * Math.sqrt((a * a * a) / mu);

    // 각 천체의 상대 궤도 스케일과 초점(focus) 위치
    const totalMass = b1.mass + b2.mass;
    let focusX, focusY, scale1, scale2;

    if (b1.fixed) {
      focusX = b1.position.x;
      focusY = b1.position.y;
      scale1 = 0;
      scale2 = 1;
    } else if (b2.fixed) {
      focusX = b2.position.x;
      focusY = b2.position.y;
      scale1 = 1;
      scale2 = 0;
    } else {
      focusX = (b1.mass * b1.position.x + b2.mass * b2.position.x) / totalMass;
      focusY = (b1.mass * b1.position.y + b2.mass * b2.position.y) / totalMass;
      scale1 = b2.mass / totalMass;
      scale2 = b1.mass / totalMass;
    }

    return {
      mu, a, e, h,
      Px, Py, Qx, Qy,
      period,
      focusX, focusY,
      scale1, scale2,
      r, rx, ry, vx, vy
    };
  }

  /**
   * 케플러 궤도 주기 계산 (초 단위)
   */
  static getOrbitalPeriod(b1, b2, G) {
    const mu = this.getEffectiveMu(b1, b2, G);
    if (mu <= 0) return Infinity;

    const r = b1.position.distanceTo(b2.position);
    if (r <= 0) return Infinity;

    const relVx = b2.velocity.x - b1.velocity.x;
    const relVy = b2.velocity.y - b1.velocity.y;
    const vSq = relVx * relVx + relVy * relVy;

    const specificEnergy = 0.5 * vSq - mu / r;
    if (specificEnergy >= -1e-12) return Infinity;

    const a = -mu / (2 * specificEnergy);
    return 2 * Math.PI * Math.sqrt((a * a * a) / mu);
  }

  /**
   * 케플러 전파 (dt 초 후의 위치와 속도를 해석적으로 산출하여 b1, b2에 즉시 적용)
   */
  static propagate(b1, b2, G, dt) {
    const el = this.getOrbitElements(b1, b2, G);
    if (!el) return false;

    const { mu, a, e, Px, Py, Qx, Qy, r, rx, ry, vx, vy } = el;

    // 현재 편심 이각 E0
    let cosE0, sinE0;
    if (e === 0) {
      cosE0 = 1;
      sinE0 = 0;
    } else {
      cosE0 = Math.max(-1, Math.min(1, (1 - r / a) / e));
      const rDotV = rx * vx + ry * vy;
      sinE0 = Math.max(-1, Math.min(1, rDotV / (e * Math.sqrt(mu * a))));
    }
    const E0 = Math.atan2(sinE0, cosE0);

    // 현재 평균 이각 M0 및 dt 후 평균 이각 M
    const M0 = E0 - e * Math.sin(E0);
    const n = Math.sqrt(mu / (a * a * a));
    let M = (M0 + n * dt) % (2 * Math.PI);
    if (M < 0) M += 2 * Math.PI;

    // 케플러 방정식: E - e * sin(E) = M (뉴턴-랩슨법)
    let E = M + e * Math.sin(M);
    for (let iter = 0; iter < 12; iter++) {
      const f = E - e * Math.sin(E) - M;
      const fPrime = 1 - e * Math.cos(E);
      if (Math.abs(fPrime) < 1e-12) break;
      const delta = f / fPrime;
      E -= delta;
      if (Math.abs(delta) < 1e-12) break;
    }

    // 새로운 상대 위치 및 속도
    const cosE = Math.cos(E);
    const sinE = Math.sin(E);
    const sqrtOneMinusESq = Math.sqrt(Math.max(0, 1 - e * e));

    const newRelX = a * (cosE - e) * Px + a * sqrtOneMinusESq * sinE * Qx;
    const newRelY = a * (cosE - e) * Py + a * sqrtOneMinusESq * sinE * Qy;

    const rNew = a * (1 - e * cosE);
    const Edot = Math.sqrt(mu / a) / rNew;

    const newRelVx = Edot * (-a * sinE * Px + a * sqrtOneMinusESq * cosE * Qx);
    const newRelVy = Edot * (-a * sinE * Py + a * sqrtOneMinusESq * cosE * Qy);

    // 고정 천체가 있는 경우 드리프트 없이 정확한 상대 궤도 적용
    if (b1.fixed) {
      b2.position.x = b1.position.x + newRelX;
      b2.position.y = b1.position.y + newRelY;
      b2.velocity.x = b1.velocity.x + newRelVx;
      b2.velocity.y = b1.velocity.y + newRelVy;
      return true;
    }

    if (b2.fixed) {
      b1.position.x = b2.position.x - newRelX;
      b1.position.y = b2.position.y - newRelY;
      b1.velocity.x = b2.velocity.x - newRelVx;
      b1.velocity.y = b2.velocity.y - newRelVy;
      return true;
    }

    // 자유 2체: 질량 중심(COM) 관성 이동 보존
    const m1 = b1.mass;
    const m2 = b2.mass;
    const totalMass = m1 + m2;

    const comX = (m1 * b1.position.x + m2 * b2.position.x) / totalMass;
    const comY = (m1 * b1.position.y + m2 * b2.position.y) / totalMass;
    const comVx = (m1 * b1.velocity.x + m2 * b2.velocity.x) / totalMass;
    const comVy = (m1 * b1.velocity.y + m2 * b2.velocity.y) / totalMass;

    const nextComX = comX + comVx * dt;
    const nextComY = comY + comVy * dt;

    b1.position.x = nextComX - (m2 / totalMass) * newRelX;
    b1.position.y = nextComY - (m2 / totalMass) * newRelY;
    b1.velocity.x = comVx - (m2 / totalMass) * newRelVx;
    b1.velocity.y = comVy - (m2 / totalMass) * newRelVy;

    b2.position.x = nextComX + (m1 / totalMass) * newRelX;
    b2.position.y = nextComY + (m1 / totalMass) * newRelY;
    b2.velocity.x = comVx + (m1 / totalMass) * newRelVx;
    b2.velocity.y = comVy + (m1 / totalMass) * newRelVy;

    return true;
  }
}
