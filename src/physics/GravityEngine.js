import { Vector2 } from './Vector2.js';
import { CelestialBody } from './CelestialBody.js';
import { KeplerSolver } from './KeplerSolver.js';

export class GravityEngine {
  constructor() {
    // 실제 우주 만유인력 상수 G (m^3 kg^-1 s^-2)
    this.G = 6.67430e-11;

    // 우주에 존재하는 천체 목록
    this.bodies = [];

    // 초기 상태 스냅샷 (되돌리기 용)
    this.initialSnapshot = [];

    // 시뮬레이션 상태 (기본 일시정지 상태로 시작)
    this.simulatedTime = 0; // 초 단위 누적 시간
    this.timeScale = 86400; // 기본 배속: 1초 = 1일 (86,400초)
    this.isPaused = true;
    this.enableCollisions = true; // 충돌 합체 허용 여부
    this.onCollision = null; // 충돌 발생 시 콜백 리스너

    // 현재 프레임이 초고속 케플러 해석해 모드로 전파되었는지 여부
    this.isKeplerFastMode = false;

    // 수치 안정성을 위한 서브스텝 설정
    this.maxSubsteps = 600;
  }

  addBody(body) {
    this.bodies.push(body);
    this.computeAccelerations();
    return body;
  }

  removeBody(id) {
    const idx = this.bodies.findIndex(b => b.id === id);
    if (idx !== -1) {
      this.bodies.splice(idx, 1);
      this.computeAccelerations();
    }
  }

  clear() {
    this.bodies = [];
    this.initialSnapshot = [];
    this.simulatedTime = 0;
    this.isKeplerFastMode = false;
  }

  /**
   * 현재 천체 배치를 초기 상태로 스냅샷 저장
   */
  saveInitialState() {
    this.initialSnapshot = this.bodies.map(b => b.toSnapshot());
  }

  /**
   * 저장된 초기 상태로 복원 (t = 0, 일시정지 상태)
   */
  restoreInitialState() {
    if (this.initialSnapshot.length === 0) return false;
    this.bodies = this.initialSnapshot.map(snap => CelestialBody.fromSnapshot(snap));
    this.simulatedTime = 0;
    this.isPaused = true;
    this.isKeplerFastMode = false;
    this.computeAccelerations();
    return true;
  }

  hasInitialState() {
    return this.initialSnapshot.length > 0;
  }

  computeAccelerations() {
    for (const body of this.bodies) {
      body.acceleration.set(0, 0);
    }

    const n = this.bodies.length;
    for (let i = 0; i < n; i++) {
      const b1 = this.bodies[i];
      for (let j = i + 1; j < n; j++) {
        const b2 = this.bodies[j];

        const dx = b2.position.x - b1.position.x;
        const dy = b2.position.y - b1.position.y;
        const distSq = dx * dx + dy * dy;
        const dist = Math.sqrt(distSq);

        if (dist === 0) continue;

        // 천체의 실제 물리적 반지름에 비례한 미세 소프트닝 (소형 질량 정확도 보존)
        const combinedRadius = b1.radius + b2.radius;
        const softening = Math.max(1e-3, combinedRadius * 0.1);
        const effectiveDistSq = distSq + softening * softening;

        const forceMagnitude = (this.G * b1.mass * b2.mass) / effectiveDistSq;

        const nx = dx / dist;
        const ny = dy / dist;

        if (!b1.fixed && b1.mass > 0) {
          b1.acceleration.x += (forceMagnitude / b1.mass) * nx;
          b1.acceleration.y += (forceMagnitude / b1.mass) * ny;
        }

        if (!b2.fixed && b2.mass > 0) {
          b2.acceleration.x -= (forceMagnitude / b2.mass) * nx;
          b2.acceleration.y -= (forceMagnitude / b2.mass) * ny;
        }
      }
    }
  }

  // 연속 충돌 검사 (Continuous Collision Detection, CCD)
  checkContinuousCollisions(prevPositions) {
    if (!this.enableCollisions || this.bodies.length < 2) return false;

    for (let i = 0; i < this.bodies.length; i++) {
      for (let j = i + 1; j < this.bodies.length; j++) {
        const b1 = this.bodies[i];
        const b2 = this.bodies[j];

        const prevP1 = prevPositions.get(b1.id) || b1.position;
        const prevP2 = prevPositions.get(b2.id) || b2.position;
        const currP1 = b1.position;
        const currP2 = b2.position;

        // 충돌 반경: 두 천체의 물리적 반지름 합 + 소폭 조석 마진(1.15배)
        const combinedRadius = (b1.radius + b2.radius) * 1.15;

        const currDist = currP1.distanceTo(currP2);
        let hasCollided = (currDist <= combinedRadius);

        // 이동 선분 터널링 검사
        if (!hasCollided) {
          const relPrevX = prevP1.x - prevP2.x;
          const relPrevY = prevP1.y - prevP2.y;
          const relCurrX = currP1.x - currP2.x;
          const relCurrY = currP1.y - currP2.y;

          const dRelX = relCurrX - relPrevX;
          const dRelY = relCurrY - relPrevY;
          const dRelSq = dRelX * dRelX + dRelY * dRelY;

          if (dRelSq > 0) {
            let tMin = -(relPrevX * dRelX + relPrevY * dRelY) / dRelSq;
            tMin = Math.max(0, Math.min(1, tMin));

            const closestRelX = relPrevX + tMin * dRelX;
            const closestRelY = relPrevY + tMin * dRelY;
            const closestDistSq = closestRelX * closestRelX + closestRelY * closestRelY;

            if (closestDistSq <= combinedRadius * combinedRadius) {
              hasCollided = true;
            }
          }
        }

        if (hasCollided) {
          this.mergeBodies(b1, b2);
          return true;
        }
      }
    }
    return false;
  }

  // 두 천체 병합 처리 (완전 비탄성 충돌 & 운동량 보존)
  mergeBodies(b1, b2) {
    const totalMass = b1.mass + b2.mass;

    const newVx = (b1.mass * b1.velocity.x + b2.mass * b2.velocity.x) / totalMass;
    const newVy = (b1.mass * b1.velocity.y + b2.mass * b2.velocity.y) / totalMass;

    const newX = (b1.mass * b1.position.x + b2.mass * b2.position.x) / totalMass;
    const newY = (b1.mass * b1.position.y + b2.mass * b2.position.y) / totalMass;

    const dominant = b1.mass >= b2.mass ? b1 : b2;
    const absorbed = b1.mass >= b2.mass ? b2 : b1;

    dominant.mass = totalMass;
    if (!dominant.fixed) {
      dominant.position.set(newX, newY);
      dominant.velocity.set(newVx, newVy);
    }
    dominant.updateRadius();

    this.removeBody(absorbed.id);

    if (typeof this.onCollision === 'function') {
      this.onCollision(dominant, absorbed);
    }
  }

  // 1회의 Velocity Verlet 서브스텝 적분
  stepVerlet(dt) {
    const halfDt = 0.5 * dt;

    const prevPositions = new Map();
    for (const b of this.bodies) {
      prevPositions.set(b.id, b.position.clone());
    }

    for (const b of this.bodies) {
      if (b.fixed) continue;
      b.position.x += b.velocity.x * dt + 0.5 * b.acceleration.x * dt * dt;
      b.position.y += b.velocity.y * dt + 0.5 * b.acceleration.y * dt * dt;
      b.velocity.x += b.acceleration.x * halfDt;
      b.velocity.y += b.acceleration.y * halfDt;
    }

    const collisionOccurred = this.checkContinuousCollisions(prevPositions);
    if (collisionOccurred) {
      this.computeAccelerations();
      return;
    }

    this.computeAccelerations();

    for (const b of this.bodies) {
      if (b.fixed) continue;
      b.velocity.x += b.acceleration.x * halfDt;
      b.velocity.y += b.acceleration.y * halfDt;
    }
  }

  // 메인 업데이트 함수 (하이브리드 케플러-베를레 솔버)
  update(realDeltaTimeSec) {
    if (this.isPaused || this.bodies.length === 0) return;

    const targetSimDt = realDeltaTimeSec * this.timeScale;
    if (targetSimDt <= 0) return;

    this.isKeplerFastMode = false;

    // --- 초고속 배속 케플러 완전해 (비충돌 안정 공전 궤도 전용) ---
    if (this.bodies.length === 2 && KeplerSolver.isBoundOrbit(this.bodies[0], this.bodies[1], this.G)) {
      const period = KeplerSolver.getOrbitalPeriod(this.bodies[0], this.bodies[1], this.G);
      if (Number.isFinite(period) && period > 0 && targetSimDt >= period * 0.02) {
        const success = KeplerSolver.propagate(this.bodies[0], this.bodies[1], this.G, targetSimDt);
        if (success) {
          this.isKeplerFastMode = true;
          this.computeAccelerations();
          this.simulatedTime += targetSimDt;

          // 프레임당 공전 각도가 너무 크면 희소 궤적(거미줄)을 쌓지 않고 해석적 타원 렌더링에 맡김
          if (targetSimDt < period * 0.06) {
            for (const b of this.bodies) {
              b.recordTrail(1);
            }
          }
          return;
        }
      }
    }

    // 일반 수치 적분 모드 (충돌 궤도, 정면 접근 및 다체 N-body)
    let minDistance = Infinity;
    let minCombinedRadius = 0.1;
    let maxVelocity = 1e-6;

    for (let i = 0; i < this.bodies.length; i++) {
      const v = this.bodies[i].velocity.magnitude();
      if (v > maxVelocity) maxVelocity = v;

      for (let j = i + 1; j < this.bodies.length; j++) {
        const d = this.bodies[i].position.distanceTo(this.bodies[j].position);
        if (d < minDistance) {
          minDistance = d;
          minCombinedRadius = (this.bodies[i].radius + this.bodies[j].radius) * 1.15;
        }
      }
    }

    const contactMargin = Math.max(minCombinedRadius, minDistance - minCombinedRadius);
    const safeSubstepDt = Math.max(1e-3, (contactMargin / maxVelocity) * 0.025);

    let steps = Math.ceil(targetSimDt / safeSubstepDt);
    if (minDistance <= minCombinedRadius * 3) {
      steps = Math.max(steps, 80);
    }
    if (steps < 2) steps = 2;
    if (steps > this.maxSubsteps) steps = this.maxSubsteps;

    const subDt = targetSimDt / steps;

    for (let s = 0; s < steps; s++) {
      if (this.bodies.length === 0) break;
      this.stepVerlet(subDt);
    }

    this.simulatedTime += targetSimDt;

    for (const b of this.bodies) {
      b.recordTrail();
    }
  }

  // 질량 중심(Center of Mass) 계산
  getCenterOfMass() {
    let totalMass = 0;
    let comX = 0;
    let comY = 0;

    for (const b of this.bodies) {
      totalMass += b.mass;
      comX += b.mass * b.position.x;
      comY += b.mass * b.position.y;
    }

    if (totalMass === 0) return new Vector2(0, 0);
    return new Vector2(comX / totalMass, comY / totalMass);
  }

  // 총 역학적 에너지 계산 (운동에너지 + 위치에너지)
  getTotalEnergy() {
    let kinetic = 0;
    let potential = 0;

    const n = this.bodies.length;
    for (let i = 0; i < n; i++) {
      const b1 = this.bodies[i];
      kinetic += 0.5 * b1.mass * b1.velocity.magnitudeSquared();

      for (let j = i + 1; j < n; j++) {
        const b2 = this.bodies[j];
        const dist = b1.position.distanceTo(b2.position);
        if (dist > 0) {
          potential -= (this.G * b1.mass * b2.mass) / dist;
        }
      }
    }

    return { kinetic, potential, total: kinetic + potential };
  }

  // 두 물체 사이의 거리 및 중력 계산
  getTwoBodyMetrics(id1 = null, id2 = null) {
    if (this.bodies.length < 2) return null;

    let b1 = id1 ? this.bodies.find(b => b.id === id1) : null;
    let b2 = id2 ? this.bodies.find(b => b.id === id2) : null;

    if (!b1 || !b2 || b1.id === b2.id) {
      b1 = this.bodies[0];
      b2 = this.bodies[1];
    }

    const dist = b1.position.distanceTo(b2.position);
    const force = dist > 0 ? (this.G * b1.mass * b2.mass) / (dist * dist) : 0;

    return {
      distance: dist,
      force: force,
      body1: b1,
      body2: b2
    };
  }
}
