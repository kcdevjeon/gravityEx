import { KeplerSolver } from '../physics/KeplerSolver.js';

const PLANETARY_DISTANCES = [
  { name: '지구-달 거리', meters: 3.844e8 },
  { name: '태양-수성 거리', meters: 5.791e10 },
  { name: '태양-금성 거리', meters: 1.082e11 },
  { name: '태양-지구 거리', meters: 1.496e11 },
  { name: '태양-화성 거리', meters: 2.279e11 },
  { name: '태양-목성 거리', meters: 7.785e11 },
  { name: '태양-토성 거리', meters: 1.434e12 },
  { name: '태양-천왕성 거리', meters: 2.871e12 },
  { name: '태양-해왕성 거리', meters: 4.495e12 }
];

const G_EARTH_SURFACE = 9.80665; // m/s^2 (지구 표면 중력 1g)
const FORCE_EARTH_1KG = 9.80665; // N
const FORCE_EARTH_MOON = 1.982e20; // N
const FORCE_SUN_EARTH = 3.542e22; // N

export class CanvasRenderer {
  constructor(canvas, camera) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.camera = camera;
    this.dpr = window.devicePixelRatio || 1;

    // 시각화 옵션
    this.showTrails = true;
    this.showGravityVectors = true;
    this.showVelocityVectors = true;
    this.showLabels = true;
    this.showCenterOfMass = true;
    this.showGrid = true;
    this.showSpacetimeGrid = true;
  }

  clear(transparent = false) {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    const width = this.camera.getViewportWidth();
    const height = this.camera.getViewportHeight();

    if (transparent) {
      ctx.clearRect(0, 0, width, height);
    } else {
      ctx.fillStyle = '#0b0d12';
      ctx.fillRect(0, 0, width, height);
    }
  }

  // 배경 좌표 격자 (중력에 의한 시공간 왜곡 시각화 지원)
  drawGrid(bodies = []) {
    if (!this.showGrid) return;
    const ctx = this.ctx;
    const width = this.camera.getViewportWidth();
    const height = this.camera.getViewportHeight();

    const useCurvature = this.showSpacetimeGrid && bodies && bodies.length > 0;
    const targetPx = useCurvature ? 56 : 110;
    const targetMeters = this.camera.metersPerPixel * targetPx;
    const exponent = Math.floor(Math.log10(targetMeters));
    const base = Math.pow(10, exponent);

    let gridStepMeters = base;
    if (targetMeters / base >= 5) {
      gridStepMeters = base * 5;
    } else if (targetMeters / base >= 2) {
      gridStepMeters = base * 2;
    }

    const gridStepPx = gridStepMeters / this.camera.metersPerPixel;
    if (!Number.isFinite(gridStepPx) || gridStepPx < 22) return;

    const origin = this.camera.worldToScreen(0, 0);

    // 시공간 왜곡 OFF이거나 천체가 없으면 평탄한 민코프스키 격자 렌더링
    if (!useCurvature) {
      ctx.save();
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.032)';

      const startX = ((origin.x % gridStepPx) + gridStepPx) % gridStepPx;
      for (let x = startX; x < width; x += gridStepPx) {
        const px = Math.round(x) + 0.5;
        ctx.beginPath();
        ctx.moveTo(px, 0);
        ctx.lineTo(px, height);
        ctx.stroke();
      }

      const startY = ((origin.y % gridStepPx) + gridStepPx) % gridStepPx;
      for (let y = startY; y < height; y += gridStepPx) {
        const py = Math.round(y) + 0.5;
        ctx.beginPath();
        ctx.moveTo(0, py);
        ctx.lineTo(width, py);
        ctx.stroke();
      }

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.075)';
      ctx.beginPath();
      ctx.moveTo(Math.round(origin.x) + 0.5, 0);
      ctx.lineTo(Math.round(origin.x) + 0.5, height);
      ctx.moveTo(0, Math.round(origin.y) + 0.5);
      ctx.lineTo(width, Math.round(origin.y) + 0.5);
      ctx.stroke();
      ctx.restore();
      return;
    }

    // --- 중력 퍼텐셜 우물 기반 시공간 왜곡 격자 ---
    let maxMass = 0;
    for (const b of bodies) {
      if (b.mass > maxMass) maxMass = b.mass;
    }
    if (maxMass <= 0) return;

    // 화면 근처 천체들의 중력 우물 파라미터 사전 계산
    const wells = [];
    const margin = 320;
    for (const b of bodies) {
      if (b.mass <= 0) continue;
      const sp = this.camera.worldToScreen(b.position.x, b.position.y);
      if (sp.x < -margin || sp.x > width + margin || sp.y < -margin || sp.y > height + margin) {
        continue;
      }
      const relMass = Math.max(1e-9, b.mass / maxMass);
      const massFactor = Math.pow(relMass, 0.28);
      const wellRadius = Math.max(46, Math.min(250, 56 + massFactor * 170));
      const strength = 0.54 * massFactor; // < 1 이므로 격자선이 절대 뒤집히거나 꼬이지 않음
      wells.push({ x: sp.x, y: sp.y, r: wellRadius, strength, massFactor });
    }

    ctx.save();

    // 1. 미세한 중력 퍼텐셜 우물 음영 (배경 깊이감)
    for (const w of wells) {
      if (w.massFactor < 0.06) continue;
      const wellGrad = ctx.createRadialGradient(w.x, w.y, 0, w.x, w.y, w.r * 1.15);
      wellGrad.addColorStop(0, `rgba(76, 139, 245, ${(0.09 * w.massFactor).toFixed(3)})`);
      wellGrad.addColorStop(0.55, `rgba(76, 139, 245, ${(0.03 * w.massFactor).toFixed(3)})`);
      wellGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = wellGrad;
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.r * 1.15, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. 격자 정점 왜곡 계산 함수 (단조 증가 함수로 부드러운 아인슈타인 렌즈 곡률 구현)
    const warpPoint = (px, py) => {
      let dxTotal = 0;
      let dyTotal = 0;
      let strain = 0;

      for (let i = 0; i < wells.length; i++) {
        const w = wells[i];
        const vx = w.x - px;
        const vy = w.y - py;
        const distSq = vx * vx + vy * vy;
        const maxRange = w.r * 3.2;
        if (distSq > maxRange * maxRange || distSq < 1e-4) continue;

        const dist = Math.sqrt(distSq);
        const u = dist / w.r;
        const pull = w.strength / (1 + Math.pow(u, 1.65));

        dxTotal += vx * pull;
        dyTotal += vy * pull;
        strain += pull;
      }

      // 다중 천체 중첩 시 과도한 당김 완화
      if (strain > 0.72) {
        const damp = (0.72 / strain);
        dxTotal *= damp;
        dyTotal *= damp;
      }

      return { x: px + dxTotal, y: py + dyTotal, strain: Math.min(1, strain) };
    };

    const segStep = 22;
    const padSpan = gridStepPx * 2;

    const drawWarpedPolyline = (points, isAxis = false) => {
      const len = points.length;
      if (len < 2) return;

      for (let i = 1; i < len; i++) {
        const p0 = points[i - 1];
        const p1 = points[i];
        const s = (p0.strain + p1.strain) * 0.5;

        if (s > 0.025) {
          const alpha = Math.min(0.42, (isAxis ? 0.09 : 0.045) + s * 0.42);
          ctx.strokeStyle = `rgba(116, 162, 248, ${alpha.toFixed(3)})`;
          ctx.lineWidth = 1 + s * 0.55;
        } else {
          ctx.strokeStyle = isAxis ? 'rgba(255, 255, 255, 0.075)' : 'rgba(255, 255, 255, 0.038)';
          ctx.lineWidth = 1;
        }

        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
      }
    };

    // 세로 시공간 격자선
    const startX = ((origin.x % gridStepPx) + gridStepPx) % gridStepPx - padSpan;
    for (let x = startX; x <= width + padSpan; x += gridStepPx) {
      const isAxis = Math.abs(x - origin.x) < 1.5;
      const pts = [];
      for (let y = -padSpan; y <= height + padSpan; y += segStep) {
        pts.push(warpPoint(x, y));
      }
      drawWarpedPolyline(pts, isAxis);
    }

    // 가로 시공간 격자선
    const startY = ((origin.y % gridStepPx) + gridStepPx) % gridStepPx - padSpan;
    for (let y = startY; y <= height + padSpan; y += gridStepPx) {
      const isAxis = Math.abs(y - origin.y) < 1.5;
      const pts = [];
      for (let x = -padSpan; x <= width + padSpan; x += segStep) {
        pts.push(warpPoint(x, y));
      }
      drawWarpedPolyline(pts, isAxis);
    }

    ctx.restore();
  }

  // 2체 해석적 케플러 타원 궤도 렌더링
  drawAnalyticalEllipse(el, body, scale, sign) {
    if (scale <= 0) return;
    const ctx = this.ctx;
    const { a, e, Px, Py, Qx, Qy, focusX, focusY } = el;

    const aBody = a * scale;
    const bBody = aBody * Math.sqrt(Math.max(0, 1 - e * e));

    if (aBody / this.camera.metersPerPixel < 3) return;

    const segments = 96;
    ctx.save();
    ctx.strokeStyle = this.hexToRgba(body.color, 0.36);
    ctx.lineWidth = 1.25;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();

    for (let i = 0; i <= segments; i++) {
      const E = (i / segments) * Math.PI * 2;
      const cosE = Math.cos(E);
      const sinE = Math.sin(E);

      const relX = aBody * (cosE - e) * Px + bBody * sinE * Qx;
      const relY = aBody * (cosE - e) * Py + bBody * sinE * Qy;

      const wx = focusX + sign * relX;
      const wy = focusY + sign * relY;
      const sp = this.camera.worldToScreen(wx, wy);

      if (i === 0) ctx.moveTo(sp.x, sp.y);
      else ctx.lineTo(sp.x, sp.y);
    }

    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  // 다체 항성계(태양계 등)의 기준 공전 궤도선 (t=0 정지 상태에서도 전체 구조 파악 가능)
  drawCentralSystemReferenceOrbits(bodies) {
    const dominant = bodies.reduce((best, b) => (b.mass > best.mass ? b : best), bodies[0]);
    const restMass = bodies.reduce((sum, b) => (b.id === dominant.id ? sum : sum + b.mass), 0);
    if (dominant.mass <= restMass * 10) return;

    const ctx = this.ctx;
    const center = this.camera.worldToScreen(dominant.position.x, dominant.position.y);

    ctx.save();
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 5]);

    for (const b of bodies) {
      if (b.id === dominant.id) continue;
      const rMeters = dominant.position.distanceTo(b.position);
      const rPx = rMeters / this.camera.metersPerPixel;
      if (rPx < 4) continue;

      ctx.strokeStyle = this.hexToRgba(b.color, 0.24);
      ctx.beginPath();
      ctx.arc(center.x, center.y, rPx, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  // 궤도 및 궤적 (Trails) 렌더링
  drawTrails(bodies, engine = null) {
    if (!this.showTrails) return;
    const ctx = this.ctx;

    let suppressSparseTrail = false;

    if (engine && bodies.length === 2) {
      const el = KeplerSolver.getOrbitElements(bodies[0], bodies[1], engine.G);
      if (el) {
        const showGuideOrbit = engine.isKeplerFastMode || (engine.isPaused && engine.simulatedTime === 0);
        if (showGuideOrbit) {
          this.drawAnalyticalEllipse(el, bodies[0], el.scale1, -1);
          this.drawAnalyticalEllipse(el, bodies[1], el.scale2, 1);
        }

        const estimatedFrameDt = (1 / 60) * engine.timeScale;
        if (engine.isKeplerFastMode && estimatedFrameDt >= el.period * 0.05) {
          suppressSparseTrail = true;
        }
      }
    } else if (engine && bodies.length > 2 && engine.isPaused && engine.simulatedTime === 0) {
      this.drawCentralSystemReferenceOrbits(bodies);
    }

    if (suppressSparseTrail) return;

    for (const body of bodies) {
      if (body.trail.length < 2) continue;

      ctx.save();
      ctx.lineWidth = 1.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      const trailLen = body.trail.length;
      for (let i = 1; i < trailLen; i++) {
        const p1 = this.camera.worldToScreen(body.trail[i - 1].x, body.trail[i - 1].y);
        const p2 = this.camera.worldToScreen(body.trail[i].x, body.trail[i].y);

        const alpha = (i / trailLen) * 0.58;
        ctx.strokeStyle = this.hexToRgba(body.color, alpha);

        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  // 만유인력 연결선 및 힘 벡터 화살표
  drawGravityInteractions(bodies) {
    if (!this.showGravityVectors || bodies.length < 2) return;
    const ctx = this.ctx;

    // 5개 이상 다체(예: 태양계)는 순 중력 벡터 + 주 중심체 연결선으로 깔끔하게 표시
    if (bodies.length > 4) {
      const dominant = bodies.reduce((best, b) => (b.mass > best.mass ? b : best), bodies[0]);
      const sDom = this.camera.worldToScreen(dominant.position.x, dominant.position.y);

      for (const b of bodies) {
        if (b.fixed) continue;
        const s = this.camera.worldToScreen(b.position.x, b.position.y);

        if (b.id !== dominant.id) {
          const distPx = Math.hypot(sDom.x - s.x, sDom.y - s.y);
          if (distPx > 20) {
            ctx.save();
            ctx.setLineDash([2, 6]);
            ctx.strokeStyle = 'rgba(229, 169, 60, 0.14)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(s.x, s.y);
            ctx.lineTo(sDom.x, sDom.y);
            ctx.stroke();
            ctx.restore();
          }
        }

        const accMag = b.acceleration.magnitude();
        if (accMag > 0) {
          const distPx = Math.hypot(sDom.x - s.x, sDom.y - s.y);
          if (b.id !== dominant.id && distPx < 16) continue;
          const arrowLen = Math.min(distPx * 0.35, 32);
          const ux = b.acceleration.x / accMag;
          const uy = b.acceleration.y / accMag;
          this.drawArrow(s.x, s.y, s.x + ux * arrowLen, s.y + uy * arrowLen, '#e5a93c', 1.4);
        }
      }
      return;
    }

    const n = bodies.length;
    for (let i = 0; i < n; i++) {
      const b1 = bodies[i];
      const s1 = this.camera.worldToScreen(b1.position.x, b1.position.y);

      for (let j = i + 1; j < n; j++) {
        const b2 = bodies[j];
        const s2 = this.camera.worldToScreen(b2.position.x, b2.position.y);

        ctx.save();
        ctx.setLineDash([3, 5]);
        ctx.strokeStyle = 'rgba(229, 169, 60, 0.22)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(s1.x, s1.y);
        ctx.lineTo(s2.x, s2.y);
        ctx.stroke();
        ctx.restore();

        const dx = s2.x - s1.x;
        const dy = s2.y - s1.y;
        const d = Math.hypot(dx, dy);
        if (d > 24) {
          const arrowLen = Math.min(d * 0.32, 42);
          const ux = dx / d;
          const uy = dy / d;

          if (!b1.fixed) {
            this.drawArrow(s1.x, s1.y, s1.x + ux * arrowLen, s1.y + uy * arrowLen, '#e5a93c', 1.6);
          }
          if (!b2.fixed) {
            this.drawArrow(s2.x, s2.y, s2.x - ux * arrowLen, s2.y - uy * arrowLen, '#e5a93c', 1.6);
          }
        }
      }
    }
  }

  // 운동 벡터 (속도 벡터)
  drawVelocityVectors(bodies) {
    if (!this.showVelocityVectors) return;

    for (const body of bodies) {
      const speed = body.velocity.magnitude();
      if (speed <= 1e-9) continue;

      const s = this.camera.worldToScreen(body.position.x, body.position.y);
      const arrowLen = Math.max(22, Math.min(76, 16 + Math.log10(speed + 1) * 13));
      const ux = body.velocity.x / speed;
      const uy = body.velocity.y / speed;

      this.drawArrow(s.x, s.y, s.x + ux * arrowLen, s.y + uy * arrowLen, '#38b89a', 1.6);
    }
  }

  // 무게중심 (Center of Mass)
  drawCenterOfMass(engine) {
    if (!this.showCenterOfMass || engine.bodies.length < 2) return;
    const com = engine.getCenterOfMass();
    const s = this.camera.worldToScreen(com.x, com.y);
    const ctx = this.ctx;

    ctx.save();
    ctx.strokeStyle = '#e06377';
    ctx.fillStyle = '#e06377';
    ctx.lineWidth = 1.25;

    const size = 7;
    ctx.beginPath();
    ctx.moveTo(s.x - size, s.y);
    ctx.lineTo(s.x + size, s.y);
    ctx.moveTo(s.x, s.y - size);
    ctx.lineTo(s.x, s.y + size);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(s.x, s.y, 4.5, 0, Math.PI * 2);
    ctx.stroke();

    ctx.font = '500 10px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('COM', s.x + 10, s.y - 5);
    ctx.restore();
  }

  // 천체 본체 렌더링 (겹치는 라벨 자동 정리 포함)
  drawBodies(bodies, selectedBodyId = null) {
    const ctx = this.ctx;
    const vpW = this.camera.getViewportWidth();
    const vpH = this.camera.getViewportHeight();

    const labelCandidates = [];

    for (const body of bodies) {
      const s = this.camera.worldToScreen(body.position.x, body.position.y);
      if (s.x < -120 || s.x > vpW + 120 || s.y < -120 || s.y > vpH + 120) {
        continue;
      }

      const truePxRadius = body.radius / this.camera.metersPerPixel;
      const minRadius = bodies.length > 4 ? 4 : 5.5;
      const displayRadius = Math.max(minRadius, Math.min(88, truePxRadius));

      ctx.save();

      // 미세 외곽 헤일로
      const glowGrad = ctx.createRadialGradient(
        s.x, s.y, displayRadius * 0.6,
        s.x, s.y, displayRadius * 2.0
      );
      glowGrad.addColorStop(0, this.hexToRgba(body.color, 0.24));
      glowGrad.addColorStop(1, 'rgba(0,0,0,0)');

      ctx.fillStyle = glowGrad;
      ctx.beginPath();
      ctx.arc(s.x, s.y, displayRadius * 2.0, 0, Math.PI * 2);
      ctx.fill();

      // 본체
      ctx.fillStyle = body.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, displayRadius, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.lineWidth = 1;
      ctx.stroke();

      const isSelected = body.id === selectedBodyId;
      if (isSelected) {
        ctx.strokeStyle = '#8ab4f8';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(s.x, s.y, displayRadius + 6, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();

      if (this.showLabels) {
        labelCandidates.push({ body, s, displayRadius, isSelected });
      }
    }

    // 선택된 천체 -> 질량이 큰 천체 순으로 라벨을 배치하고, 좁게 뭉친 라벨은 겹치지 않게 생략
    if (this.showLabels && labelCandidates.length > 0) {
      labelCandidates.sort((a, b) => {
        if (a.isSelected !== b.isSelected) return a.isSelected ? -1 : 1;
        return b.body.mass - a.body.mass;
      });

      const placedBoxes = [];
      ctx.save();
      ctx.textAlign = 'center';

      for (const item of labelCandidates) {
        const { body, s, displayRadius, isSelected } = item;
        const labelOffset = displayRadius + (isSelected ? 19 : 14);
        const yName = s.y + labelOffset;
        const massStr = this.formatMass(body.mass);

        ctx.font = '500 11px -apple-system, BlinkMacSystemFont, "Pretendard", sans-serif';
        const wName = ctx.measureText(body.name).width;
        ctx.font = '10px "JetBrains Mono", ui-monospace, monospace';
        const wMass = ctx.measureText(massStr).width;
        const boxW = Math.max(wName, wMass) + 8;
        const boxH = 26;
        const box = {
          left: s.x - boxW / 2,
          right: s.x + boxW / 2,
          top: yName - 10,
          bottom: yName + 16
        };

        const overlaps = !isSelected && placedBoxes.some(p =>
          !(box.right < p.left || box.left > p.right || box.bottom < p.top || box.top > p.bottom)
        );
        if (overlaps) continue;

        placedBoxes.push(box);

        ctx.font = '500 11px -apple-system, BlinkMacSystemFont, "Pretendard", sans-serif';
        ctx.fillStyle = '#eceff4';
        ctx.fillText(body.name, s.x, yName);

        ctx.font = '10px "JetBrains Mono", ui-monospace, monospace';
        ctx.fillStyle = 'rgba(152, 162, 179, 0.85)';
        ctx.fillText(massStr, s.x, yName + 13);
      }

      ctx.restore();
    }
  }

  // 오브젝트 추가 시 초기 속도 벡터 드래그 프리뷰
  drawSpawnPreview(startScreen, currentScreen, mass, velocityVec, color = '#4c8bf5') {
    const ctx = this.ctx;
    const dx = currentScreen.x - startScreen.x;
    const dy = currentScreen.y - startScreen.y;
    const dragDist = Math.hypot(dx, dy);

    ctx.save();

    const r = 8;
    ctx.fillStyle = this.hexToRgba(color, 0.25);
    ctx.beginPath();
    ctx.arc(startScreen.x, startScreen.y, r + 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(startScreen.x, startScreen.y, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#eceff4';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    const speed = velocityVec.magnitude();
    if (dragDist >= 6 && speed > 0) {
      this.drawArrow(startScreen.x, startScreen.y, currentScreen.x, currentScreen.y, '#38b89a', 2);
    }

    const angleDeg = speed > 0 ? Math.round((Math.atan2(-velocityVec.y, velocityVec.x) * 180) / Math.PI) : 0;
    const labelX = (dragDist >= 6 ? currentScreen.x : startScreen.x) + 14;
    const labelY = (dragDist >= 6 ? currentScreen.y : startScreen.y) - 6;

    const line1 = `질량 ${this.formatMass(mass)}`;
    const line2 = speed > 0
      ? `초기 속도 ${this.formatVelocity(speed)} (${angleDeg}°)`
      : '초기 속도 0 m/s (드래그: 속도 지정)';

    ctx.font = '500 11px "JetBrains Mono", ui-monospace, monospace';
    const boxW = Math.max(ctx.measureText(line1).width, ctx.measureText(line2).width) + 16;
    const boxH = 38;
    const vpW = this.camera.getViewportWidth();
    const clampedX = Math.min(labelX, vpW - boxW - 10);
    const clampedY = Math.max(12, labelY - 14);

    ctx.fillStyle = 'rgba(18, 21, 29, 0.92)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(clampedX, clampedY, boxW, boxH, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#eceff4';
    ctx.textAlign = 'left';
    ctx.fillText(line1, clampedX + 8, clampedY + 15);
    ctx.fillStyle = '#38b89a';
    ctx.fillText(line2, clampedX + 8, clampedY + 30);

    ctx.restore();
  }

  // 가장 근사한 행성간 거리 기준 배수 산출 (예: 200,000km -> 지구-달 거리 × 0.52)
  getClosestPlanetaryDistance(meters) {
    if (!Number.isFinite(meters) || meters < 1e6) return null;

    let best = PLANETARY_DISTANCES[0];
    let bestLogDiff = Infinity;

    for (const ref of PLANETARY_DISTANCES) {
      const diff = Math.abs(Math.log10(meters / ref.meters));
      if (diff < bestLogDiff) {
        bestLogDiff = diff;
        best = ref;
      }
    }

    const ratio = meters / best.meters;
    let ratioText;
    if (ratio >= 100) ratioText = Math.round(ratio).toLocaleString('ko-KR');
    else if (ratio >= 10) ratioText = ratio.toFixed(1);
    else if (ratio >= 1) ratioText = ratio.toFixed(1);
    else if (ratio >= 0.1) ratioText = ratio.toFixed(2);
    else ratioText = ratio.toFixed(3);

    return `${best.name} × ${ratioText}`;
  }

  // 좌하단 축척(Scale Bar) — 가장 근사한 행성간 거리 배수 + 실제 거리 표기
  drawScaleBar(controlDeckEl = null) {
    const ctx = this.ctx;
    const vpW = this.camera.getViewportWidth();
    const vpH = this.camera.getViewportHeight();
    const isMobile = vpW <= 768;

    const targetPx = isMobile ? 76 : 120;
    const targetMeters = targetPx * this.camera.metersPerPixel;
    if (!Number.isFinite(targetMeters) || targetMeters <= 0) return;

    const exponent = Math.floor(Math.log10(targetMeters));
    const base = Math.pow(10, exponent);
    let niceMeters = base;
    if (targetMeters / base >= 5) niceMeters = base * 5;
    else if (targetMeters / base >= 2) niceMeters = base * 2;

    const actualPx = niceMeters / this.camera.metersPerPixel;
    const x = isMobile ? 12 : 16;

    let y = vpH - 18;
    if (controlDeckEl && this.canvas) {
      const stageRect = this.canvas.getBoundingClientRect();
      const deckRect = controlDeckEl.getBoundingClientRect();
      const deckLeftRel = deckRect.left - stageRect.left;
      const deckTopRel = deckRect.top - stageRect.top;
      const barRight = x + Math.max(actualPx, 150) + 12;

      if (barRight > deckLeftRel && deckTopRel < vpH - 8) {
        y = Math.max(82, deckTopRel - 12);
      }
    }

    const planetaryRef = this.getClosestPlanetaryDistance(niceMeters);
    const metricText = this.formatDistance(niceMeters);

    ctx.save();
    ctx.strokeStyle = 'rgba(236, 239, 244, 0.55)';
    ctx.lineWidth = 1.5;

    ctx.beginPath();
    ctx.moveTo(x, y - 4);
    ctx.lineTo(x, y);
    ctx.lineTo(x + actualPx, y);
    ctx.lineTo(x + actualPx, y - 4);
    ctx.stroke();

    ctx.textAlign = 'left';
    if (planetaryRef) {
      ctx.font = '500 10.5px -apple-system, BlinkMacSystemFont, "Pretendard", sans-serif';
      ctx.fillStyle = '#eceff4';
      ctx.fillText(planetaryRef, x, y - 19);

      ctx.font = '10px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillStyle = 'rgba(152, 162, 179, 0.8)';
      ctx.fillText(metricText, x, y - 7);
    } else {
      ctx.font = '10px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillStyle = 'rgba(152, 162, 179, 0.9)';
      ctx.fillText(metricText, x, y - 7);
    }
    ctx.restore();
  }

  // 화살표 유틸리티
  drawArrow(fromX, fromY, toX, toY, color = '#eceff4', lineWidth = 1.8) {
    const ctx = this.ctx;
    const headLen = 8;
    const angle = Math.atan2(toY - fromY, toX - fromX);

    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';

    ctx.beginPath();
    ctx.moveTo(fromX, fromY);
    ctx.lineTo(toX, toY);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(toX, toY);
    ctx.lineTo(toX - headLen * Math.cos(angle - Math.PI / 6), toY - headLen * Math.sin(angle - Math.PI / 6));
    ctx.lineTo(toX - headLen * Math.cos(angle + Math.PI / 6), toY - headLen * Math.sin(angle + Math.PI / 6));
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  hexToRgba(hex, alpha = 1) {
    let c = hex.replace('#', '');
    if (c.length === 3) c = c.split('').map(x => x + x).join('');
    const num = parseInt(c, 16);
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  formatKoreanLargeNumber(n) {
    if (!Number.isFinite(n)) return '-';
    const abs = Math.abs(n);
    const sign = n < 0 ? '-' : '';
    if (abs >= 1e16) return `${sign}${(abs / 1e16).toFixed(1)}경`;
    if (abs >= 1e12) return `${sign}${(abs / 1e12).toFixed(1)}조`;
    if (abs >= 1e8) return `${sign}${(abs / 1e8).toFixed(1)}억`;
    if (abs >= 1e4) return `${sign}${(abs / 1e4).toFixed(1)}만`;
    if (abs >= 100) return `${sign}${Math.round(abs).toLocaleString('ko-KR')}`;
    if (abs >= 1) return `${sign}${abs.toFixed(1)}`;
    return `${sign}${abs.toFixed(2)}`;
  }

  formatDistance(meters) {
    if (meters >= 1.496e11) return `${(meters / 1.496e11).toFixed(2)} AU`;
    if (meters >= 1e6) return `${Math.round(meters / 1e3).toLocaleString('ko-KR')} km`;
    if (meters >= 1e3) return `${(meters / 1e3).toFixed(1)} km`;
    if (meters >= 1) return `${meters.toFixed(1)} m`;
    return `${(meters * 100).toFixed(1)} cm`;
  }

  formatVelocity(mPerSec) {
    if (mPerSec >= 1000) return `${(mPerSec / 1000).toFixed(2)} km/s`;
    if (mPerSec >= 10) return `${mPerSec.toFixed(1)} m/s`;
    return `${mPerSec.toFixed(2)} m/s`;
  }

  // 지수 표기(e+24 등) 없이 지구/달/태양 배수 및 직관적 한국어 단위로 표시
  formatMass(kg) {
    if (!Number.isFinite(kg) || kg <= 0) return '0 kg';

    const sunMass = 1.989e30;
    const earthMass = 5.972e24;
    const moonMass = 7.342e22;

    if (kg >= sunMass * 0.5) {
      const mul = kg / sunMass;
      return `태양 × ${mul >= 100 ? Math.round(mul).toLocaleString('ko-KR') : mul.toFixed(1)}배`;
    }
    if (kg >= earthMass * 0.5) {
      const mul = kg / earthMass;
      return `지구 × ${mul >= 1000 ? this.formatKoreanLargeNumber(mul) : mul.toFixed(1)}배`;
    }
    if (kg >= moonMass * 0.01) {
      const mul = kg / moonMass;
      return `달 × ${mul >= 1 ? mul.toFixed(1) : mul.toFixed(2)}배`;
    }
    if (kg >= 1e15) {
      return `${(kg / 1e15).toFixed(1)}조 톤`;
    }
    if (kg >= 1e11) {
      return `${Math.round(kg / 1e11).toLocaleString('ko-KR')}억 톤`;
    }
    if (kg >= 1e7) {
      return `${Math.round(kg / 1e7).toLocaleString('ko-KR')}만 톤`;
    }
    if (kg >= 1000) {
      return `${(kg / 1000).toLocaleString('ko-KR', { maximumFractionDigits: 1 })} 톤`;
    }
    if (kg >= 1) {
      return `${Number(kg.toFixed(1))} kg`;
    }
    return `${(kg * 1000).toFixed(0)} g`;
  }

  // 중력가속도(a = F/m)를 지구 표면 중력(1g = 9.81 m/s²)의 몇 배로 표시
  formatEarthGravityMultiple(accelMetersPerSecSq) {
    if (!Number.isFinite(accelMetersPerSecSq) || accelMetersPerSecSq <= 0) {
      return '지구 중력 × 0배';
    }
    const gMul = accelMetersPerSecSq / G_EARTH_SURFACE;
    if (gMul >= 1e4) return `지구 중력 × ${this.formatKoreanLargeNumber(gMul)}배`;
    if (gMul >= 100) return `지구 중력 × ${Math.round(gMul).toLocaleString('ko-KR')}배`;
    if (gMul >= 1) return `지구 중력 × ${gMul.toFixed(2)}배`;
    if (gMul >= 0.001) return `지구 중력 × ${gMul.toFixed(4)}배`;
    if (gMul >= 1e-6) return `지구 중력 × ${gMul.toFixed(6)}배`;
    return `지구 중력 × 1/${this.formatKoreanLargeNumber(1 / gMul)}배`;
  }

  // 총 상호 만유인력(N)을 직관적인 기준 인력 배수로 보조 표기 (지수 표현 제거)
  formatMutualForceReference(newtons) {
    if (!Number.isFinite(newtons) || newtons <= 0) return '상호 인력 없음';
    if (newtons >= 1e21) {
      const mul = newtons / FORCE_SUN_EARTH;
      return `태양-지구 인력 × ${mul >= 100 ? this.formatKoreanLargeNumber(mul) : mul.toFixed(2)}배`;
    }
    if (newtons >= 1e17) {
      const mul = newtons / FORCE_EARTH_MOON;
      return `지구-달 인력 × ${mul >= 100 ? this.formatKoreanLargeNumber(mul) : mul.toFixed(2)}배`;
    }
    const earthKgMul = newtons / FORCE_EARTH_1KG;
    if (earthKgMul >= 1e4) {
      return `지구 1kg 중력 × ${this.formatKoreanLargeNumber(earthKgMul)}배`;
    }
    if (earthKgMul >= 0.01) {
      return `지구 1kg 중력 × ${earthKgMul >= 10 ? earthKgMul.toFixed(1) : earthKgMul.toFixed(2)}배`;
    }
    return `지구 1kg 중력 × 1/${this.formatKoreanLargeNumber(1 / earthKgMul)}배`;
  }

  // 일반상대론 중력 시간지연(Δt/t = |Φ|/c²)을 하루/1년 기준 직관적 단위로 포맷
  formatTimeDilation(psi) {
    if (!Number.isFinite(psi) || psi <= 0) return '시간지연 없음 (평탄)';
    const secPerDay = psi * 86400;
    const secPerYear = psi * 31536000;
    if (secPerDay >= 1) return `하루 ${secPerDay.toFixed(2)}초 느려짐`;
    if (secPerDay >= 1e-3) return `하루 ${(secPerDay * 1e3).toFixed(2)} ms 느려짐`;
    if (secPerDay >= 1e-6) return `하루 ${(secPerDay * 1e6).toFixed(2)} μs 느려짐`;
    if (secPerYear >= 1e-6) return `1년 ${(secPerYear * 1e6).toFixed(2)} μs 느려짐`;
    if (secPerYear >= 1e-9) return `1년 ${(secPerYear * 1e9).toFixed(2)} ns 느려짐`;
    return '거의 0 (사실상 평탄 시공간)';
  }
}
