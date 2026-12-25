import { Vector2 } from './physics/Vector2.js';
import { CelestialBody } from './physics/CelestialBody.js';
import { GravityEngine } from './physics/GravityEngine.js';
import { Camera } from './render/Camera.js';
import { CanvasRenderer } from './render/CanvasRenderer.js';
import { SpacetimeRenderer } from './render/SpacetimeRenderer.js';

// --- 앱 초기화 ---
const stageEl = document.getElementById('stage');
const spacetimeCanvas = document.getElementById('spacetimeCanvas');
const canvas = document.getElementById('simCanvas');
const engine = new GravityEngine();
const camera = new Camera(canvas);
const renderer = new CanvasRenderer(canvas, camera);
const spacetimeRenderer = new SpacetimeRenderer(spacetimeCanvas, camera);

// UI 요소 셀렉터
const universeClockEl = document.getElementById('universeClock');
const simStatusBadge = document.getElementById('simStatusBadge');
const timeScaleSlider = document.getElementById('timeScaleSlider');
const timeScaleText = document.getElementById('timeScaleText');
const btnPlayPause = document.getElementById('btnPlayPause');
const playIcon = document.getElementById('playIcon');
const playText = document.getElementById('playText');
const btnStep = document.getElementById('btnStep');
const btnResetInitial = document.getElementById('btnResetInitial');
const btnClearVoid = document.getElementById('btnClearVoid');
const chkCollision = document.getElementById('chkCollision');
const toastEl = document.getElementById('toast');
const bodyCountBadge = document.getElementById('bodyCountBadge');
const controlDeck = document.getElementById('control-deck');

// 물리 계측 요소
const valDistance = document.getElementById('valDistance');
const valDistanceSub = document.getElementById('valDistanceSub');
const valForce = document.getElementById('valForce');
const valForceSub = document.getElementById('valForceSub');
const valV1 = document.getElementById('valV1');
const valV2 = document.getElementById('valV2');
const labelV1 = document.getElementById('labelV1');
const labelV2 = document.getElementById('labelV2');
const valTimeDilation = document.getElementById('valTimeDilation');
const valTimeDilationSub = document.getElementById('valTimeDilationSub');
const valEnergy = document.getElementById('valEnergy');
const selectBodyA = document.getElementById('selectBodyA');
const selectBodyB = document.getElementById('selectBodyB');

// 툴바 버튼
const toolSpawn = document.getElementById('toolSpawn');
const toolPrecision = document.getElementById('toolPrecision');
const toolPan = document.getElementById('toolPan');
const btnFit = document.getElementById('btnFit');
const fitModeBadge = document.getElementById('fitModeBadge');
const toggleTrails = document.getElementById('toggleTrails');
const toggleGravity = document.getElementById('toggleGravity');
const toggleVelocity = document.getElementById('toggleVelocity');
const toggleCOM = document.getElementById('toggleCOM');
const toggleSpacetime = document.getElementById('toggleSpacetime');

// 추가 설정 (질량)
const spawnMassInput = document.getElementById('spawnMassInput');
const spawnMassUnit = document.getElementById('spawnMassUnit');
const spawnMassBadge = document.getElementById('spawnMassBadge');
const spawnMassPresetBtns = document.querySelectorAll('#spawnMassPresets .chip-btn');

// 선택된 오브젝트 인스펙터
const inspectorSection = document.getElementById('inspectorSection');
const selectInspectBody = document.getElementById('selectInspectBody');
const inspectName = document.getElementById('inspectName');
const inspectMass = document.getElementById('inspectMass');
const inspectMassUnit = document.getElementById('inspectMassUnit');
const inspectMassEarthMultiple = document.getElementById('inspectMassEarthMultiple');
const inspectMassRankBadge = document.getElementById('inspectMassRankBadge');
const inspectColor = document.getElementById('inspectColor');
const inspectVx = document.getElementById('inspectVx');
const inspectVy = document.getElementById('inspectVy');
const inspectSpeed = document.getElementById('inspectSpeed');
const inspectAngle = document.getElementById('inspectAngle');
const inspectFixed = document.getElementById('inspectFixed');
const btnZeroVelocity = document.getElementById('btnZeroVelocity');
const btnDeleteBody = document.getElementById('btnDeleteBody');
const inspectMassPresetBtns = document.querySelectorAll('#inspectMassPresets .chip-btn');

// 네이티브 모달 다이얼로그
const precisionModal = document.getElementById('precisionModal');

// 인터랙션 상태
let currentTool = 'spawn'; // 'spawn' | 'pan'
let spawnMass = 5.972e24; // 기본 추가 질량 (지구급)
let isDragging = false;
let isRightDragging = false;
let dragStartPos = { x: 0, y: 0 };
let dragCurrentPos = { x: 0, y: 0 };
let selectedBodyId = null;
let lastBodyListHash = '';

// 화면 맞춤 3단계 토글 상태: 0 (원래대로/자유) -> 1 (모든 오브젝트) -> 2 (모든 궤도) -> 0
let fitCycleMode = 0;
let savedCameraBeforeFit = null;

// --- 유틸리티 ---
function showToast(msg, duration = 2600) {
  toastEl.textContent = msg;
  toastEl.classList.add('visible');
  clearTimeout(toastEl._timer);
  toastEl._timer = setTimeout(() => {
    toastEl.classList.remove('visible');
  }, duration);
}

function formatInputNumber(val) {
  if (!Number.isFinite(val)) return '0';
  if (val === 0) return '0';
  const abs = Math.abs(val);
  if (abs >= 1e6) return String(Math.round(val));
  if (abs >= 100) return String(Number(val.toFixed(1)));
  if (abs >= 1) return String(Number(val.toFixed(2)));
  if (abs >= 0.01) return String(Number(val.toFixed(3)));
  return String(Number(val.toFixed(4)));
}

// 지수 표기(e+24 등) 없이 직관적인 입력 단위 자동 선택
function pickBestMassUnit(massKg) {
  if (massKg >= 1.989e30 * 0.5) return '1.989e30';
  if (massKg >= 1.898e27 * 0.5) return '1.898e27';
  if (massKg >= 5.972e24 * 0.5) return '5.972e24';
  if (massKg >= 7.342e22 * 0.01) return '7.342e22';
  if (massKg >= 1e11) return '1e14';
  if (massKg >= 1000) return '1000';
  return '1';
}

function getColorByMass(mass) {
  if (mass >= 1.989e30) return '#e5a93c'; // 태양급
  if (mass >= 1e27) return '#d98a4e';     // 목성급
  if (mass >= 1e24) return '#5b9cf6';     // 지구급
  if (mass >= 1e22) return '#cbd5e1';     // 달급
  if (mass >= 1e11) return '#a78bfa';     // 소행성급
  if (mass >= 5000) return '#4ade80';     // 10톤급
  if (mass >= 500) return '#38b89a';      // 1톤급
  if (mass >= 50) return '#67c6e3';       // 100kg급
  return '#7aa2f7';                       // 1kg급
}

function getMassRankAndMultiple(mass) {
  const earthMass = 5.972e24;
  const moonMass = 7.342e22;
  const sunMass = 1.989e30;
  const earthMul = mass / earthMass;
  const moonMul = mass / moonMass;

  if (mass < 50) {
    return { rank: '1kg급', text: `${Number(mass.toFixed(1))} kg` };
  }
  if (mass < 500) {
    return { rank: '100kg급', text: `${Math.round(mass)} kg` };
  }
  if (mass < 5000) {
    return { rank: '1톤급', text: `${(mass / 1000).toFixed(2)} 톤` };
  }
  if (mass < 1e7) {
    return { rank: '10톤급', text: `${(mass / 1000).toLocaleString('ko-KR', { maximumFractionDigits: 1 })} 톤` };
  }
  if (mass < 1e19) {
    return { rank: '소행성급', text: `${renderer.formatMass(mass)} (소행성급)` };
  }
  if (earthMul < 0.5) {
    return {
      rank: '달급',
      text: `달 × ${moonMul >= 1 ? moonMul.toFixed(1) : moonMul.toFixed(2)}배 (지구 × ${earthMul.toFixed(3)}배)`
    };
  }
  if (earthMul < 50) {
    return {
      rank: '지구급',
      text: `지구 × ${earthMul.toFixed(1)}배 (달 × ${Math.round(moonMul).toLocaleString('ko-KR')}배)`
    };
  }
  if (mass < sunMass * 0.5) {
    return {
      rank: '목성급',
      text: `지구 × ${earthMul.toLocaleString('ko-KR', { maximumFractionDigits: 1 })}배 (목성 × ${(mass / 1.898e27).toFixed(2)}배)`
    };
  }
  const sunMul = mass / sunMass;
  return {
    rank: '태양급',
    text: `태양 × ${sunMul.toFixed(2)}배 (지구 × ${renderer.formatKoreanLargeNumber(earthMul)}배)`
  };
}

// --- 캔버스 스테이지 기준 반응형 리사이징 ---
function resizeCanvas() {
  const dpr = window.devicePixelRatio || 1;
  const rect = stageEl.getBoundingClientRect();
  const width = Math.max(1, Math.floor(rect.width));
  const height = Math.max(1, Math.floor(rect.height));

  canvas.width = Math.floor(width * dpr);
  canvas.height = Math.floor(height * dpr);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  renderer.dpr = dpr;
  spacetimeRenderer.resize(width, height, dpr);
}

if (typeof ResizeObserver !== 'undefined') {
  const stageObserver = new ResizeObserver(() => resizeCanvas());
  stageObserver.observe(stageEl);
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

// --- 천체 충돌 콜백 ---
engine.onCollision = (dominant, absorbed) => {
  lastBodyListHash = '';
  if (selectedBodyId === absorbed.id) {
    selectedBodyId = dominant.id;
  }
  refreshUI(true);
  showToast(`충돌 합체: '${absorbed.name}' → '${dominant.name}'`);
};

// --- 등간격 시간 배속 ---
const YEAR_SEC = 31536000;
const TIME_STEPS = [
  { index: 0, label: '1초', seconds: 1, text: '1초 = 1초 (실시간)' },
  { index: 1, label: '1일', seconds: 86400, text: '1초 = 1일 (86,400배)' },
  { index: 2, label: '1달', seconds: 86400 * 30, text: '1초 = 1달 (2.59×10⁶배)' },
  { index: 3, label: '1년', seconds: YEAR_SEC, text: '1초 = 1년 (3.15×10⁷배)' },
  { index: 4, label: '10년', seconds: YEAR_SEC * 10, text: '1초 = 10년 (3.15×10⁸배)' },
  { index: 5, label: '10²년', seconds: YEAR_SEC * 100, text: '1초 = 100년 (3.15×10⁹배)' },
  { index: 6, label: '10³년', seconds: YEAR_SEC * 1000, text: '1초 = 1,000년 (3.15×10¹⁰배)' },
  { index: 7, label: '10⁴년', seconds: YEAR_SEC * 10000, text: '1초 = 1만년 (3.15×10¹¹배)' },
  { index: 8, label: '10⁵년', seconds: YEAR_SEC * 100000, text: '1초 = 10만년 (3.15×10¹²배)' }
];

function setTimeStep(stepIndex) {
  const idx = Math.max(0, Math.min(TIME_STEPS.length - 1, parseInt(stepIndex, 10)));
  const step = TIME_STEPS[idx];

  timeScaleSlider.value = idx;
  engine.timeScale = step.seconds;
  timeScaleText.textContent = step.text;

  document.querySelectorAll('#sliderTicksLabels button').forEach((el, i) => {
    el.classList.toggle('active', i === idx);
  });
}

timeScaleSlider.addEventListener('input', (e) => setTimeStep(e.target.value));
document.querySelectorAll('#sliderTicksLabels button').forEach(btn => {
  btn.addEventListener('click', () => setTimeStep(btn.dataset.index));
});
setTimeStep(1);

// --- 재생 / 일시정지 / 스텝 / 초기 상태 복원 / 비우기 ---
function setPaused(paused) {
  engine.isPaused = paused;
  if (paused) {
    playIcon.textContent = '▶';
    playText.textContent = '재생';
    btnPlayPause.classList.add('btn-primary');
    simStatusBadge.textContent = '일시정지';
    simStatusBadge.classList.add('paused');
    simStatusBadge.classList.remove('running');
  } else {
    // t=0에서 처음 실행할 때 현재 초기 배치를 스냅샷으로 확정
    if (engine.simulatedTime === 0 && engine.bodies.length > 0) {
      engine.saveInitialState();
      updateResetButtonState();
    }
    playIcon.textContent = '❚❚';
    playText.textContent = '일시정지';
    btnPlayPause.classList.remove('btn-primary');
    simStatusBadge.textContent = '실행 중';
    simStatusBadge.classList.remove('paused');
    simStatusBadge.classList.add('running');
  }
}

function updateResetButtonState() {
  btnResetInitial.disabled = !engine.hasInitialState();
}

function syncInitialSnapshotIfAtStart() {
  if (engine.simulatedTime === 0) {
    engine.saveInitialState();
    updateResetButtonState();
  }
}

// 초기 상태는 반드시 일시정지
setPaused(true);

btnPlayPause.addEventListener('click', () => {
  if (engine.isPaused && engine.bodies.length === 0) {
    showToast('먼저 캔버스에 오브젝트를 추가하세요.');
    return;
  }
  setPaused(!engine.isPaused);
});

btnStep.addEventListener('click', () => {
  if (engine.bodies.length === 0) return;
  if (engine.simulatedTime === 0) {
    engine.saveInitialState();
    updateResetButtonState();
  }
  engine.isPaused = false;
  engine.update(1 / 60);
  setPaused(true);
  refreshUI(true);
});

btnResetInitial.addEventListener('click', () => {
  if (!engine.restoreInitialState()) {
    showToast('되돌릴 초기 상태가 없습니다.');
    return;
  }
  setPaused(true);
  lastBodyListHash = '';
  if (!engine.bodies.some(b => b.id === selectedBodyId)) {
    selectedBodyId = engine.bodies[0]?.id || null;
  }
  refreshUI(true);
  showToast('초기 상태(t = 0)로 되돌렸습니다.');
});

btnClearVoid.addEventListener('click', () => {
  engine.clear();
  setPaused(true);
  camera.center.set(0, 0);
  camera.metersPerPixel = 1e6;
  resetFitCycle();
  selectedBodyId = null;
  lastBodyListHash = '';
  refreshUI(true);
  showToast('모든 오브젝트를 비웠습니다.');
});

chkCollision.addEventListener('change', (e) => {
  engine.enableCollisions = e.target.checked;
});

// 단축키: Space(재생/정지), R(초기 상태로)
window.addEventListener('keydown', (e) => {
  if (precisionModal.open) return;
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') return;

  if (e.code === 'Space') {
    e.preventDefault();
    btnPlayPause.click();
  } else if (e.key === 'r' || e.key === 'R') {
    if (!e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      btnResetInitial.click();
    }
  }
});

// --- 툴바 모드 및 벡터 표시 토글 ---
function setTool(tool) {
  currentTool = tool;
  toolSpawn.classList.toggle('active', tool === 'spawn');
  toolPan.classList.toggle('active', tool === 'pan');
  canvas.style.cursor = tool === 'spawn' ? 'crosshair' : 'grab';
}

function updateFitButtonUI() {
  btnFit.classList.remove('active', 'active-orbit');
  if (fitCycleMode === 1) {
    btnFit.classList.add('active');
    btnFit.dataset.tooltip = '모든 오브젝트 맞춤 중 (클릭: 모든 궤도 맞춤)';
    fitModeBadge.textContent = '1';
    fitModeBadge.classList.remove('hidden');
  } else if (fitCycleMode === 2) {
    btnFit.classList.add('active-orbit');
    btnFit.dataset.tooltip = '모든 궤도 맞춤 중 (클릭: 원래대로)';
    fitModeBadge.textContent = '2';
    fitModeBadge.classList.remove('hidden');
  } else {
    btnFit.dataset.tooltip = '화면 맞춤 (오브젝트 → 궤도 → 원래대로)';
    fitModeBadge.textContent = '';
    fitModeBadge.classList.add('hidden');
  }
}

function resetFitCycle() {
  fitCycleMode = 0;
  savedCameraBeforeFit = null;
  updateFitButtonUI();
}

toolSpawn.addEventListener('click', () => setTool('spawn'));
toolPan.addEventListener('click', () => setTool('pan'));

btnFit.addEventListener('click', () => {
  if (engine.bodies.length === 0) {
    camera.center.set(0, 0);
    camera.metersPerPixel = 1e6;
    resetFitCycle();
    showToast('맞출 오브젝트가 없어 원점으로 초기화했습니다.');
    return;
  }

  if (fitCycleMode === 0) {
    // 1단계: 원래 카메라 상태 저장 후 모든 오브젝트 화면 맞춤
    savedCameraBeforeFit = camera.getState();
    camera.fitToBodies(engine.bodies);
    fitCycleMode = 1;
    updateFitButtonUI();
    showToast('모든 오브젝트 화면 맞춤 (다음: 모든 궤도 맞춤)');
  } else if (fitCycleMode === 1) {
    // 2단계: 모든 궤도 화면 맞춤
    camera.fitToOrbits(engine.bodies, engine);
    fitCycleMode = 2;
    updateFitButtonUI();
    showToast('모든 궤도 화면 맞춤 (다음: 원래대로)');
  } else {
    // 3단계: 원래대로 복원
    if (savedCameraBeforeFit) {
      camera.setState(savedCameraBeforeFit);
    }
    resetFitCycle();
    showToast('원래 화면으로 되돌렸습니다.');
  }
});

function bindToggle(btn, prop) {
  btn.addEventListener('click', () => {
    renderer[prop] = !renderer[prop];
    btn.classList.toggle('active', renderer[prop]);
    btn.setAttribute('aria-pressed', String(renderer[prop]));
  });
}

bindToggle(toggleTrails, 'showTrails');
bindToggle(toggleGravity, 'showGravityVectors');
bindToggle(toggleVelocity, 'showVelocityVectors');
bindToggle(toggleCOM, 'showCenterOfMass');
bindToggle(toggleSpacetime, 'showSpacetimeGrid');

// --- 추가할 오브젝트의 기본 질량 설정 (값 × 단위) ---
function setSpawnMass(mass, syncUnit = true) {
  if (!Number.isFinite(mass) || mass <= 0) return;
  spawnMass = mass;

  if (syncUnit) {
    spawnMassUnit.value = pickBestMassUnit(mass);
  }
  const unitFactor = parseFloat(spawnMassUnit.value) || 1;
  if (document.activeElement !== spawnMassInput) {
    spawnMassInput.value = formatInputNumber(mass / unitFactor);
  }

  const info = getMassRankAndMultiple(mass);
  spawnMassBadge.textContent = info.rank;

  spawnMassPresetBtns.forEach(btn => {
    const m = parseFloat(btn.dataset.mass);
    const isMatch = Math.abs(m - mass) / Math.max(m, mass) < 1e-4;
    btn.classList.toggle('active', isMatch);
  });
}

spawnMassInput.addEventListener('input', () => {
  const val = parseFloat(spawnMassInput.value);
  const unitFactor = parseFloat(spawnMassUnit.value) || 1;
  if (Number.isFinite(val) && val > 0) {
    setSpawnMass(val * unitFactor, false);
  }
});

spawnMassUnit.addEventListener('change', () => {
  const val = parseFloat(spawnMassInput.value);
  const unitFactor = parseFloat(spawnMassUnit.value) || 1;
  if (Number.isFinite(val) && val > 0) {
    setSpawnMass(val * unitFactor, false);
  }
});

spawnMassPresetBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    setSpawnMass(parseFloat(btn.dataset.mass), true);
  });
});

setSpawnMass(5.972e24, true);

// --- 드래그 거리로부터 초기 속도 벡터 산출 ---
function computeVelocityFromDrag(startScreen, currentScreen) {
  const dx = currentScreen.x - startScreen.x;
  const dy = currentScreen.y - startScreen.y;
  const dragDist = Math.hypot(dx, dy);

  if (dragDist < 6) {
    return new Vector2(0, 0);
  }

  const worldStart = camera.screenToWorld(startScreen.x, startScreen.y);

  // 기준 속력(100px 드래그 시)을 현재 씬의 중력 스케일 또는 줌 스케일에 맞춰 자연스럽게 결정
  let refSpeedAt100Px = Math.max(0.5, camera.metersPerPixel * 1e-3);

  if (engine.bodies.length > 0) {
    // 가장 큰 중력 영향(M / r)을 주는 천체 기준 원궤도 속력을 100px 기준으로 활용
    let bestOrbitSpeed = 0;
    for (const b of engine.bodies) {
      const dist = Math.max(worldStart.distanceTo(b.position), b.radius * 2, 1);
      const vCirc = Math.sqrt((engine.G * (b.mass + spawnMass)) / dist);
      if (vCirc > bestOrbitSpeed) bestOrbitSpeed = vCirc;
    }
    if (Number.isFinite(bestOrbitSpeed) && bestOrbitSpeed > 1e-4) {
      refSpeedAt100Px = bestOrbitSpeed;
    }
  }

  const speed = (dragDist / 100) * refSpeedAt100Px;
  const ux = dx / dragDist;
  const uy = dy / dragDist;

  return new Vector2(ux * speed, uy * speed);
}

// --- 오브젝트 배치 완료 (추가 시 항상 일시정지 상태 유지) ---
function finalizeSpawn(startScreen, endScreen) {
  const worldPos = camera.screenToWorld(startScreen.x, startScreen.y);
  const initialVel = computeVelocityFromDrag(startScreen, endScreen);
  const mass = spawnMass;
  const bodyColor = getColorByMass(mass);
  const newName = `오브젝트 ${engine.bodies.length + 1}`;

  const newBody = new CelestialBody({
    name: newName,
    position: worldPos,
    velocity: initialVel,
    mass,
    color: bodyColor
  });

  engine.addBody(newBody);
  selectedBodyId = newBody.id;

  // 오브젝트가 추가되면 일시정지 상태로 대기 -> 사용자가 재생을 누르면 운동 시작
  setPaused(true);
  syncInitialSnapshotIfAtStart();

  lastBodyListHash = '';
  refreshUI(true);

  const speed = initialVel.magnitude();
  const massText = renderer.formatMass(mass);
  const velText = speed > 0 ? `, 초기 속도 ${renderer.formatVelocity(speed)}` : ', 초기 속도 0';
  showToast(`${newName} 추가 (${massText}${velText}) — 재생을 눌러 시작하세요.`);
}

// --- 캔버스 마우스 & 터치 인터랙션 ---
function findBodyAtScreen(screenX, screenY, extraPadding = 8) {
  return engine.bodies.find(b => {
    const s = camera.worldToScreen(b.position.x, b.position.y);
    const displayRadius = Math.max(10, Math.min(88, b.radius / camera.metersPerPixel));
    return Math.hypot(s.x - screenX, s.y - screenY) <= displayRadius + extraPadding;
  });
}

canvas.addEventListener('mousedown', (e) => {
  const rect = canvas.getBoundingClientRect();
  const screenX = e.clientX - rect.left;
  const screenY = e.clientY - rect.top;

  if (currentTool === 'pan' && e.button === 0) {
    const clickedBody = findBodyAtScreen(screenX, screenY, 8);
    if (clickedBody) {
      selectedBodyId = clickedBody.id;
      refreshUI(true);
      return;
    }
  }

  if (e.button === 2 || e.button === 1 || currentTool === 'pan') {
    isRightDragging = true;
    dragStartPos = { x: screenX, y: screenY };
    canvas.style.cursor = 'grabbing';
    return;
  }

  if (e.button === 0 && currentTool === 'spawn') {
    isDragging = true;
    dragStartPos = { x: screenX, y: screenY };
    dragCurrentPos = { x: screenX, y: screenY };
  }
});

canvas.addEventListener('mousemove', (e) => {
  const rect = canvas.getBoundingClientRect();
  const screenX = e.clientX - rect.left;
  const screenY = e.clientY - rect.top;

  if (isRightDragging) {
    if (fitCycleMode !== 0) resetFitCycle();
    camera.pan(screenX - dragStartPos.x, screenY - dragStartPos.y);
    dragStartPos = { x: screenX, y: screenY };
    return;
  }

  if (isDragging) {
    dragCurrentPos = { x: screenX, y: screenY };
  }
});

window.addEventListener('mouseup', (e) => {
  if (isRightDragging) {
    isRightDragging = false;
    canvas.style.cursor = currentTool === 'spawn' ? 'crosshair' : 'grab';
    return;
  }

  if (isDragging) {
    isDragging = false;
    const rect = canvas.getBoundingClientRect();
    const endX = e.clientX - rect.left;
    const endY = e.clientY - rect.top;
    finalizeSpawn(dragStartPos, { x: endX, y: endY });
  }
});

// 모바일 터치 제스처
let touchPinchDist = null;
let touchPinchCenter = null;
let isTouchPanning = false;
let touchPanStart = null;

canvas.addEventListener('touchstart', (e) => {
  e.preventDefault();
  const rect = canvas.getBoundingClientRect();

  if (e.touches.length === 1) {
    const t = e.touches[0];
    const screenX = t.clientX - rect.left;
    const screenY = t.clientY - rect.top;

    if (currentTool === 'spawn') {
      isDragging = true;
      dragStartPos = { x: screenX, y: screenY };
      dragCurrentPos = { x: screenX, y: screenY };
    } else {
      const clickedBody = findBodyAtScreen(screenX, screenY, 14);
      if (clickedBody) {
        selectedBodyId = clickedBody.id;
        refreshUI(true);
        showToast(`${clickedBody.name} 선택됨`);
      }
      isTouchPanning = true;
      touchPanStart = { x: screenX, y: screenY };
    }
  } else if (e.touches.length >= 2) {
    isDragging = false;
    isTouchPanning = false;
    const t0 = e.touches[0];
    const t1 = e.touches[1];
    touchPinchDist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
    touchPinchCenter = {
      x: (t0.clientX + t1.clientX) / 2 - rect.left,
      y: (t0.clientY + t1.clientY) / 2 - rect.top
    };
  }
}, { passive: false });

canvas.addEventListener('touchmove', (e) => {
  e.preventDefault();
  const rect = canvas.getBoundingClientRect();

  if (e.touches.length === 1) {
    const t = e.touches[0];
    const screenX = t.clientX - rect.left;
    const screenY = t.clientY - rect.top;

    if (isDragging && currentTool === 'spawn') {
      dragCurrentPos = { x: screenX, y: screenY };
    } else if (isTouchPanning && touchPanStart) {
      if (fitCycleMode !== 0) resetFitCycle();
      camera.pan(screenX - touchPanStart.x, screenY - touchPanStart.y);
      touchPanStart = { x: screenX, y: screenY };
    }
  } else if (e.touches.length >= 2 && touchPinchDist && touchPinchCenter) {
    const t0 = e.touches[0];
    const t1 = e.touches[1];
    const currentDist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
    const currentCenter = {
      x: (t0.clientX + t1.clientX) / 2 - rect.left,
      y: (t0.clientY + t1.clientY) / 2 - rect.top
    };

    if (currentDist > 0 && touchPinchDist > 0) {
      if (fitCycleMode !== 0) resetFitCycle();
      camera.zoomAt(currentCenter.x, currentCenter.y, touchPinchDist / currentDist);
      camera.pan(currentCenter.x - touchPinchCenter.x, currentCenter.y - touchPinchCenter.y);
      touchPinchDist = currentDist;
      touchPinchCenter = currentCenter;
    }
  }
}, { passive: false });

canvas.addEventListener('touchend', (e) => {
  e.preventDefault();

  if (isDragging && currentTool === 'spawn') {
    isDragging = false;
    finalizeSpawn(dragStartPos, dragCurrentPos);
  }

  if (isTouchPanning) {
    isTouchPanning = false;
    touchPanStart = null;
  }

  if (e.touches.length < 2) {
    touchPinchDist = null;
    touchPinchCenter = null;
  }
}, { passive: false });

canvas.addEventListener('touchcancel', () => {
  isDragging = false;
  isTouchPanning = false;
  touchPanStart = null;
  touchPinchDist = null;
  touchPinchCenter = null;
});

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  if (fitCycleMode !== 0) resetFitCycle();
  const rect = canvas.getBoundingClientRect();
  const screenX = e.clientX - rect.left;
  const screenY = e.clientY - rect.top;

  const clampedDelta = Math.max(-120, Math.min(120, e.deltaY));
  camera.zoomAt(screenX, screenY, Math.pow(1.002, clampedDelta));
}, { passive: false });

// --- 네이티브 <dialog> 정밀 2체 입력 ---
if (!('closedBy' in HTMLDialogElement.prototype)) {
  const isOutside = (e, dialog) => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  let pressedOutside = false;
  precisionModal.addEventListener('pointerdown', (e) => {
    pressedOutside = isOutside(e, precisionModal);
  });
  precisionModal.addEventListener('pointerup', (e) => {
    if (pressedOutside && isOutside(e, precisionModal)) precisionModal.close('');
  });
}

toolPrecision.addEventListener('click', () => {
  precisionModal.showModal();
});

precisionModal.addEventListener('close', () => {
  const action = precisionModal.returnValue;
  precisionModal.returnValue = '';

  if (action !== 'create') return;

  const m1Input = parseFloat(document.getElementById('pMass1').value);
  const m1Unit = parseFloat(document.getElementById('pUnitMass1').value);
  const mass1 = m1Input * m1Unit;

  const m2Input = parseFloat(document.getElementById('pMass2').value);
  const m2Unit = parseFloat(document.getElementById('pUnitMass2').value);
  const mass2 = m2Input * m2Unit;

  const distInput = parseFloat(document.getElementById('pDistance').value);
  const distUnit = parseFloat(document.getElementById('pUnitDist').value);
  const r = distInput * distUnit;

  if (!Number.isFinite(mass1) || mass1 <= 0 || !Number.isFinite(mass2) || mass2 <= 0 || !Number.isFinite(r) || r <= 0) {
    showToast('질량과 거리는 0보다 큰 값이어야 합니다.');
    return;
  }

  const motionMode = document.getElementById('pMotionMode').value;

  engine.clear();

  const totalMass = mass1 + mass2;
  const r1 = (mass2 / totalMass) * r;
  const r2 = (mass1 / totalMass) * r;

  const pos1 = new Vector2(-r1, 0);
  const pos2 = new Vector2(r2, 0);

  const v1 = new Vector2(0, 0);
  const v2 = new Vector2(0, 0);

  if (motionMode === 'circular' || motionMode === 'elliptical') {
    const factor = motionMode === 'circular' ? 1 : 0.75;
    const vOrbit = Math.sqrt((engine.G * totalMass) / r) * factor;
    v1.set(0, (mass2 / totalMass) * vOrbit);
    v2.set(0, -(mass1 / totalMass) * vOrbit);
  }

  const b1 = new CelestialBody({
    name: '물체 A',
    position: pos1,
    velocity: v1,
    mass: mass1,
    color: '#5b9cf6'
  });

  const b2 = new CelestialBody({
    name: '물체 B',
    position: pos2,
    velocity: v2,
    mass: mass2,
    color: '#e5a93c'
  });

  engine.addBody(b1);
  engine.addBody(b2);
  selectedBodyId = b1.id;

  setPaused(true);
  engine.saveInitialState();
  lastBodyListHash = '';
  camera.fitToBodies(engine.bodies);
  resetFitCycle();
  refreshUI(true);
  showToast(`2체 배치 완료 (${renderer.formatDistance(r)}) — 재생을 눌러 시작하세요.`);
});

// --- 프리셋 로더 (모두 일시정지 상태로 배치 + 초기 스냅샷 저장 + 인스펙터 동기화) ---
function loadPreset(setupFn, message, options = {}) {
  engine.clear();
  setupFn();
  setPaused(true);
  selectedBodyId = engine.bodies[0]?.id || null;
  engine.saveInitialState();
  lastBodyListHash = '';
  if (options.fitOrbits) {
    camera.fitToOrbits(engine.bodies, engine);
  } else {
    camera.fitToBodies(engine.bodies);
  }
  resetFitCycle();
  refreshUI(true);
  if (options.compareIndices && engine.bodies.length > Math.max(...options.compareIndices)) {
    selectBodyA.value = engine.bodies[options.compareIndices[0]].id;
    selectBodyB.value = engine.bodies[options.compareIndices[1]].id;
    updateMetrics();
  }
  showToast(message);
}

document.getElementById('presetVoid').addEventListener('click', () => {
  engine.clear();
  setPaused(true);
  camera.center.set(0, 0);
  camera.metersPerPixel = 1e6;
  resetFitCycle();
  selectedBodyId = null;
  lastBodyListHash = '';
  refreshUI(true);
  showToast('빈 무중력 공간입니다. 캔버스를 클릭하거나 드래그해 오브젝트를 추가하세요.');
});

document.getElementById('presetSolarSystem').addEventListener('click', () => {
  loadPreset(() => {
    const mSun = 1.9885e30;

    engine.addBody(new CelestialBody({
      name: '태양 (Sun)',
      position: new Vector2(0, 0),
      velocity: new Vector2(0, 0),
      mass: mSun,
      radius: 6.9634e8,
      color: '#e5a93c',
      fixed: true
    }));

    // 태양계 8개 행성 실제 질량·공전반경·반지름 (시각적 겹침 방지를 위해 초기 위상각 분산)
    const planets = [
      { name: '수성', mass: 3.301e23, dist: 5.791e10, radius: 2.4397e6, color: '#9ca3af', angleDeg: 25 },
      { name: '금성', mass: 4.867e24, dist: 1.082e11, radius: 6.0518e6, color: '#e2c07d', angleDeg: 135 },
      { name: '지구', mass: 5.972e24, dist: 1.496e11, radius: 6.371e6, color: '#5b9cf6', angleDeg: 0 },
      { name: '화성', mass: 6.417e23, dist: 2.279e11, radius: 3.3895e6, color: '#dc6b55', angleDeg: 230 },
      { name: '목성', mass: 1.898e27, dist: 7.785e11, radius: 6.9911e7, color: '#d99b66', angleDeg: 55 },
      { name: '토성', mass: 5.683e26, dist: 1.434e12, radius: 5.8232e7, color: '#d8c38a', angleDeg: 190 },
      { name: '천왕성', mass: 8.681e25, dist: 2.871e12, radius: 2.5362e7, color: '#7dd3fc', angleDeg: 310 },
      { name: '해왕성', mass: 1.024e26, dist: 4.495e12, radius: 2.4622e7, color: '#6082f6', angleDeg: 115 }
    ];

    for (const p of planets) {
      const rad = (p.angleDeg * Math.PI) / 180;
      const vOrbit = Math.sqrt((engine.G * mSun) / p.dist);
      // 반시계 방향 공전 (화면 좌표계: +x 오른쪽, +y 아래쪽 -> 접선 방향: (sin, -cos))
      const pos = new Vector2(p.dist * Math.cos(rad), p.dist * Math.sin(rad));
      const vel = new Vector2(vOrbit * Math.sin(rad), -vOrbit * Math.cos(rad));

      engine.addBody(new CelestialBody({
        name: p.name,
        position: pos,
        velocity: vel,
        mass: p.mass,
        radius: p.radius,
        color: p.color
      }));
    }

    setTimeStep(2); // 1초 = 1달
  }, '태양계 전체(태양 + 8개 행성) 배치 완료 — 재생을 눌러 공전을 시작하세요.', {
    fitOrbits: true,
    compareIndices: [0, 3] // 기본 계측 비교: 태양 ↔ 지구
  });
});

document.getElementById('presetEarthMoon').addEventListener('click', () => {
  loadPreset(() => {
    const mEarth = 5.972e24;
    const mMoon = 7.342e22;
    const dist = 3.844e8;
    const totalM = mEarth + mMoon;

    const rEarth = (mMoon / totalM) * dist;
    const rMoon = (mEarth / totalM) * dist;
    const vOrbital = Math.sqrt((engine.G * totalM) / dist);

    engine.addBody(new CelestialBody({
      name: '지구 (Earth)',
      position: new Vector2(-rEarth, 0),
      velocity: new Vector2(0, (mMoon / totalM) * vOrbital),
      mass: mEarth,
      radius: 6.371e6,
      color: '#5b9cf6'
    }));

    engine.addBody(new CelestialBody({
      name: '달 (Moon)',
      position: new Vector2(rMoon, 0),
      velocity: new Vector2(0, -(mEarth / totalM) * vOrbital),
      mass: mMoon,
      radius: 1.737e6,
      color: '#cbd5e1'
    }));

    setTimeStep(1);
  }, '지구 & 달 배치 완료 — 재생을 눌러 공전을 시작하세요.');
});

document.getElementById('presetSunEarth').addEventListener('click', () => {
  loadPreset(() => {
    const mSun = 1.989e30;
    const mEarth = 5.972e24;
    const dist = 1.496e11;
    const vEarth = Math.sqrt((engine.G * mSun) / dist);

    engine.addBody(new CelestialBody({
      name: '태양 (Sun)',
      position: new Vector2(0, 0),
      velocity: new Vector2(0, 0),
      mass: mSun,
      radius: 6.963e8,
      color: '#e5a93c',
      fixed: true
    }));

    engine.addBody(new CelestialBody({
      name: '지구 (Earth)',
      position: new Vector2(dist, 0),
      velocity: new Vector2(0, -vEarth),
      mass: mEarth,
      radius: 6.371e6,
      color: '#5b9cf6'
    }));

    setTimeStep(2);
  }, '태양 & 지구 배치 완료 (1초 = 1달) — 재생을 눌러 시작하세요.');
});

document.getElementById('presetBinary').addEventListener('click', () => {
  loadPreset(() => {
    const mass = 1.5e30;
    const dist = 2e10;
    const vOrbit = Math.sqrt((engine.G * (mass + mass)) / dist) * 0.5;

    engine.addBody(new CelestialBody({
      name: '별 A',
      position: new Vector2(-dist / 2, 0),
      velocity: new Vector2(0, vOrbit),
      mass,
      color: '#e06377'
    }));

    engine.addBody(new CelestialBody({
      name: '별 B',
      position: new Vector2(dist / 2, 0),
      velocity: new Vector2(0, -vOrbit),
      mass,
      color: '#5b9cf6'
    }));

    setTimeStep(1);
  }, '쌍성계 배치 완료 — 재생을 눌러 시작하세요.');
});

document.getElementById('presetCollision').addEventListener('click', () => {
  loadPreset(() => {
    const mass1 = 5.972e24;
    const mass2 = 3.0e24;
    const dist = 5e7;

    engine.addBody(new CelestialBody({
      name: '천체 1',
      position: new Vector2(-dist / 2, 0),
      velocity: new Vector2(0, 0),
      mass: mass1,
      color: '#e06377'
    }));

    engine.addBody(new CelestialBody({
      name: '천체 2',
      position: new Vector2(dist / 2, 0),
      velocity: new Vector2(0, 0),
      mass: mass2,
      color: '#5b9cf6'
    }));

    setTimeStep(1);
  }, '2체 정면 충돌 배치 완료 — 재생을 눌러 시작하세요.');
});

// --- 인스펙터 편집기 (질량 & 속도 벡터 & 고정) ---
function getSelectedBody() {
  if (engine.bodies.length === 0) return null;
  let body = engine.bodies.find(b => b.id === selectedBodyId);
  if (!body) {
    body = engine.bodies[0];
    selectedBodyId = body.id;
  }
  return body;
}

function updateVelocityInputs(body, skipEl = null) {
  const vx = body.velocity.x;
  const vy = body.velocity.y;
  const speed = body.velocity.magnitude();
  const angleDeg = speed > 0 ? (Math.atan2(-vy, vx) * 180) / Math.PI : 0;

  if (skipEl !== inspectVx && document.activeElement !== inspectVx) {
    inspectVx.value = formatInputNumber(vx);
  }
  if (skipEl !== inspectVy && document.activeElement !== inspectVy) {
    inspectVy.value = formatInputNumber(vy);
  }
  if (skipEl !== inspectSpeed && document.activeElement !== inspectSpeed) {
    inspectSpeed.value = formatInputNumber(speed);
  }
  if (skipEl !== inspectAngle && document.activeElement !== inspectAngle) {
    inspectAngle.value = String(Math.round(angleDeg * 10) / 10);
  }
}

function updateInspector(force = false) {
  const body = getSelectedBody();
  if (!body) {
    inspectorSection.classList.add('hidden');
    return;
  }

  inspectorSection.classList.remove('hidden');

  if (selectInspectBody.value !== body.id) {
    selectInspectBody.value = body.id;
  }

  if (force || document.activeElement !== inspectName) {
    inspectName.value = body.name;
  }
  if (force || document.activeElement !== inspectColor) {
    inspectColor.value = body.color;
  }
  if (force || document.activeElement !== inspectMass) {
    if (force) {
      inspectMassUnit.value = pickBestMassUnit(body.mass);
    }
    const unitFactor = parseFloat(inspectMassUnit.value) || 1;
    inspectMass.value = formatInputNumber(body.mass / unitFactor);
  }

  const info = getMassRankAndMultiple(body.mass);
  inspectMassEarthMultiple.textContent = info.text;
  inspectMassRankBadge.textContent = info.rank;

  inspectMassPresetBtns.forEach(btn => {
    const m = parseFloat(btn.dataset.mass);
    const isMatch = Math.abs(m - body.mass) / Math.max(m, body.mass) < 1e-4;
    btn.classList.toggle('active', isMatch);
  });

  inspectFixed.checked = body.fixed;
  updateVelocityInputs(body);
}

selectInspectBody.addEventListener('change', (e) => {
  selectedBodyId = e.target.value;
  updateInspector(true);
});

inspectName.addEventListener('input', (e) => {
  const b = getSelectedBody();
  if (!b) return;
  b.name = e.target.value;
  lastBodyListHash = '';
  syncBodyDropdowns();
  syncInitialSnapshotIfAtStart();
});

inspectColor.addEventListener('input', (e) => {
  const b = getSelectedBody();
  if (!b) return;
  b.color = e.target.value;
  syncInitialSnapshotIfAtStart();
});

function applyMassChange(newMass, syncUnit = false) {
  const b = getSelectedBody();
  if (!b || !Number.isFinite(newMass) || newMass <= 0) return;
  b.mass = newMass;
  b.updateRadius();
  engine.computeAccelerations();
  syncInitialSnapshotIfAtStart();
  if (syncUnit) {
    inspectMassUnit.value = pickBestMassUnit(newMass);
    const unitFactor = parseFloat(inspectMassUnit.value) || 1;
    inspectMass.value = formatInputNumber(newMass / unitFactor);
  }
  updateInspector(false);
}

inspectMass.addEventListener('input', () => {
  const val = parseFloat(inspectMass.value);
  const unitFactor = parseFloat(inspectMassUnit.value) || 1;
  if (Number.isFinite(val) && val > 0) applyMassChange(val * unitFactor, false);
});

inspectMassUnit.addEventListener('change', () => {
  const b = getSelectedBody();
  if (!b) return;
  const unitFactor = parseFloat(inspectMassUnit.value) || 1;
  inspectMass.value = formatInputNumber(b.mass / unitFactor);
});

inspectMassPresetBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    const m = parseFloat(btn.dataset.mass);
    applyMassChange(m, true);
  });
});

// 속도 벡터 편집 (Vx / Vy)
function onCartesianVelocityInput(sourceEl) {
  const b = getSelectedBody();
  if (!b) return;
  const vx = parseFloat(inspectVx.value);
  const vy = parseFloat(inspectVy.value);
  if (!Number.isFinite(vx) || !Number.isFinite(vy)) return;

  b.velocity.set(vx, vy);
  syncInitialSnapshotIfAtStart();
  updateVelocityInputs(b, sourceEl);
}

inspectVx.addEventListener('input', () => onCartesianVelocityInput(inspectVx));
inspectVy.addEventListener('input', () => onCartesianVelocityInput(inspectVy));

// 속도 벡터 편집 (속력 |v| / 각도 °)
function onPolarVelocityInput(sourceEl) {
  const b = getSelectedBody();
  if (!b) return;
  const speed = parseFloat(inspectSpeed.value);
  const angleDeg = parseFloat(inspectAngle.value);
  if (!Number.isFinite(speed) || speed < 0 || !Number.isFinite(angleDeg)) return;

  const rad = (angleDeg * Math.PI) / 180;
  b.velocity.set(speed * Math.cos(rad), -speed * Math.sin(rad));
  syncInitialSnapshotIfAtStart();
  updateVelocityInputs(b, sourceEl);
}

inspectSpeed.addEventListener('input', () => onPolarVelocityInput(inspectSpeed));
inspectAngle.addEventListener('input', () => onPolarVelocityInput(inspectAngle));

btnZeroVelocity.addEventListener('click', () => {
  const b = getSelectedBody();
  if (!b) return;
  b.velocity.set(0, 0);
  syncInitialSnapshotIfAtStart();
  updateVelocityInputs(b);
});

inspectFixed.addEventListener('change', (e) => {
  const b = getSelectedBody();
  if (!b) return;
  b.fixed = e.target.checked;
  if (b.fixed) b.velocity.set(0, 0);
  engine.computeAccelerations();
  syncInitialSnapshotIfAtStart();
  updateVelocityInputs(b);
});

btnDeleteBody.addEventListener('click', () => {
  if (!selectedBodyId) return;
  engine.removeBody(selectedBodyId);
  selectedBodyId = engine.bodies[0]?.id || null;
  syncInitialSnapshotIfAtStart();
  lastBodyListHash = '';
  refreshUI(true);
});

// --- 모바일 드로어 & 컨트롤 덱 토글 ---
const btnToggleSidePanel = document.getElementById('btnToggleSidePanel');
const btnCloseSidePanel = document.getElementById('btnCloseSidePanel');
const sidePanelBackdrop = document.getElementById('sidePanelBackdrop');
const sidePanel = document.getElementById('side-panel');
const btnToggleDeck = document.getElementById('btnToggleDeck');

function openSidePanel() {
  sidePanel.classList.add('open');
  sidePanelBackdrop.classList.remove('hidden');
}

function closeSidePanel() {
  sidePanel.classList.remove('open');
  sidePanelBackdrop.classList.add('hidden');
}

btnToggleSidePanel.addEventListener('click', () => {
  if (sidePanel.classList.contains('open')) closeSidePanel();
  else openSidePanel();
});
btnCloseSidePanel.addEventListener('click', closeSidePanel);
sidePanelBackdrop.addEventListener('click', closeSidePanel);

document.querySelectorAll('.preset-card-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    if (window.innerWidth <= 768) closeSidePanel();
  });
});

btnToggleDeck.addEventListener('click', () => {
  const isCollapsed = controlDeck.classList.toggle('collapsed');
  btnToggleDeck.textContent = isCollapsed ? '▲' : '▼';
  btnToggleDeck.setAttribute('aria-label', isCollapsed ? '컨트롤 패널 펼치기' : '컨트롤 패널 접기');
});

// --- 적응형 우주 경과 시간 포맷터 ---
function formatUniverseTime(totalSeconds) {
  const totalDays = Math.floor(totalSeconds / 86400);
  const years = Math.floor(totalDays / 365);
  const days = totalDays % 365;

  if (years >= 10000) {
    return `${years.toLocaleString('ko-KR')}년 ${String(days).padStart(3, '0')}일`;
  }

  const sec = Math.floor(totalSeconds % 60);
  const min = Math.floor((totalSeconds / 60) % 60);
  const hour = Math.floor((totalSeconds / 3600) % 24);
  const pad2 = (n) => String(n).padStart(2, '0');
  const pad3 = (n) => String(n).padStart(3, '0');

  return `${years}년 ${pad3(days)}일 ${pad2(hour)}:${pad2(min)}:${pad2(sec)}`;
}

// --- 천체 드롭다운 & 계측 동기화 ---
function syncBodyDropdowns() {
  const currentHash = engine.bodies.map(b => `${b.id}:${b.name}`).join('|');
  if (currentHash === lastBodyListHash) return;
  lastBodyListHash = currentHash;

  const prevA = selectBodyA.value;
  const prevB = selectBodyB.value;

  selectBodyA.innerHTML = '';
  selectBodyB.innerHTML = '';
  selectInspectBody.innerHTML = '';

  if (engine.bodies.length === 0) {
    selectBodyA.innerHTML = '<option value="">천체 없음</option>';
    selectBodyB.innerHTML = '<option value="">천체 없음</option>';
    selectInspectBody.innerHTML = '<option value="">천체 없음</option>';
    return;
  }

  engine.bodies.forEach((b, idx) => {
    const label = `${idx + 1}. ${b.name}`;
    for (const sel of [selectBodyA, selectBodyB, selectInspectBody]) {
      const opt = document.createElement('option');
      opt.value = b.id;
      opt.textContent = label;
      sel.appendChild(opt);
    }
  });

  selectBodyA.value = engine.bodies.some(b => b.id === prevA) ? prevA : engine.bodies[0].id;

  if (engine.bodies.some(b => b.id === prevB) && prevB !== selectBodyA.value) {
    selectBodyB.value = prevB;
  } else if (engine.bodies.length >= 2) {
    const second = engine.bodies.find(b => b.id !== selectBodyA.value) || engine.bodies[1];
    selectBodyB.value = second.id;
  } else {
    selectBodyB.value = engine.bodies[0].id;
  }

  if (selectedBodyId && engine.bodies.some(b => b.id === selectedBodyId)) {
    selectInspectBody.value = selectedBodyId;
  } else {
    selectedBodyId = engine.bodies[0].id;
    selectInspectBody.value = selectedBodyId;
  }
}

selectBodyA.addEventListener('change', () => {
  if (selectBodyA.value === selectBodyB.value && engine.bodies.length >= 2) {
    const other = engine.bodies.find(b => b.id !== selectBodyA.value);
    if (other) selectBodyB.value = other.id;
  }
});

selectBodyB.addEventListener('change', () => {
  if (selectBodyA.value === selectBodyB.value && engine.bodies.length >= 2) {
    const other = engine.bodies.find(b => b.id !== selectBodyB.value);
    if (other) selectBodyA.value = other.id;
  }
});

function updateMetrics() {
  bodyCountBadge.textContent = `${engine.bodies.length}개`;
  syncBodyDropdowns();

  const idA = selectBodyA.value;
  const idB = selectBodyB.value;
  const metrics = engine.getTwoBodyMetrics(idA, idB);

  if (metrics && idA && idB && idA !== idB) {
    labelV1.textContent = `${metrics.body1.name} 속력`;
    labelV2.textContent = `${metrics.body2.name} 속력`;
    valDistance.textContent = renderer.formatDistance(metrics.distance);
    valDistanceSub.textContent = renderer.getClosestPlanetaryDistance(metrics.distance) || '';

    // 지구 중력(1g = 9.81 m/s²) 기준 체감 중력 배수 산출 (고정되지 않은 가벼운 천체 기준)
    const targetBody = metrics.body1.fixed
      ? metrics.body2
      : metrics.body2.fixed
        ? metrics.body1
        : (metrics.body1.mass <= metrics.body2.mass ? metrics.body1 : metrics.body2);
    const feltAccel = targetBody.mass > 0 ? metrics.force / targetBody.mass : 0;

    valForce.textContent = renderer.formatEarthGravityMultiple(feltAccel);
    valForceSub.textContent = `${targetBody.name} 기준 · ${renderer.formatMutualForceReference(metrics.force)}`;

    valV1.textContent = renderer.formatVelocity(metrics.body1.velocity.magnitude());
    valV2.textContent = renderer.formatVelocity(metrics.body2.velocity.magnitude());

    // 일반상대론 중력 퍼텐셜에 의한 시간지연 ψ = G·M_other / (c²·r)
    const sourceBody = targetBody.id === metrics.body1.id ? metrics.body2 : metrics.body1;
    const cSq = 299792458 * 299792458;
    const psiAtTarget = metrics.distance > 0 ? (engine.G * sourceBody.mass) / (cSq * metrics.distance) : 0;
    const escVel = metrics.distance > 0 ? Math.sqrt((2 * engine.G * sourceBody.mass) / metrics.distance) : 0;
    valTimeDilation.textContent = renderer.formatTimeDilation(psiAtTarget);
    valTimeDilationSub.textContent = `${targetBody.name} 위치 · 탈출속도 ${renderer.formatVelocity(escVel)}`;

    valEnergy.textContent = `${engine.getTotalEnergy().total.toExponential(3)} J`;
  } else if (engine.bodies.length === 1) {
    const only = engine.bodies[0];
    labelV1.textContent = `${only.name} 속력`;
    labelV2.textContent = '상대 없음';
    valDistance.textContent = '상대 천체 없음';
    valDistanceSub.textContent = '';
    valForce.textContent = '지구 중력 × 0배';
    valForceSub.textContent = '';
    valV1.textContent = renderer.formatVelocity(only.velocity.magnitude());
    valV2.textContent = '-';
    const cSq = 299792458 * 299792458;
    const psiSurface = only.radius > 0 ? (engine.G * only.mass) / (cSq * only.radius) : 0;
    const escSurface = only.radius > 0 ? Math.sqrt((2 * engine.G * only.mass) / only.radius) : 0;
    valTimeDilation.textContent = renderer.formatTimeDilation(psiSurface);
    valTimeDilationSub.textContent = `${only.name} 표면 · 탈출속도 ${renderer.formatVelocity(escSurface)}`;
    valEnergy.textContent = `${engine.getTotalEnergy().total.toExponential(3)} J`;
  } else {
    labelV1.textContent = 'A 속력';
    labelV2.textContent = 'B 속력';
    valDistance.textContent = '-';
    valDistanceSub.textContent = '';
    valForce.textContent = '-';
    valForceSub.textContent = '';
    valV1.textContent = '-';
    valV2.textContent = '-';
    valTimeDilation.textContent = '-';
    valTimeDilationSub.textContent = '';
    valEnergy.textContent = '-';
  }

  universeClockEl.textContent = formatUniverseTime(engine.simulatedTime);
}

function refreshUI(forceInspector = false) {
  syncBodyDropdowns();
  updateInspector(forceInspector);
  updateMetrics();
  updateResetButtonState();
}

// --- 메인 애니메이션 루프 ---
let lastFrameTime = performance.now();

function animate(currentTime) {
  requestAnimationFrame(animate);

  const realDeltaTime = Math.min((currentTime - lastFrameTime) / 1000, 0.1);
  lastFrameTime = currentTime;

  engine.update(realDeltaTime);
  camera.updateTracking(engine);

  const renderedWebGL = spacetimeRenderer.render(engine.bodies, engine.G, renderer.showSpacetimeGrid);

  renderer.clear(renderedWebGL);
  if (!renderedWebGL) {
    renderer.drawGrid(engine.bodies);
  }
  renderer.drawTrails(engine.bodies, engine);
  renderer.drawGravityInteractions(engine.bodies);
  renderer.drawVelocityVectors(engine.bodies);
  renderer.drawCenterOfMass(engine);
  renderer.drawBodies(engine.bodies, selectedBodyId);
  renderer.drawScaleBar(controlDeck);

  if (isDragging) {
    const previewVel = computeVelocityFromDrag(dragStartPos, dragCurrentPos);
    renderer.drawSpawnPreview(
      dragStartPos,
      dragCurrentPos,
      spawnMass,
      previewVel,
      getColorByMass(spawnMass)
    );
  }

  updateMetrics();

  // 실행 중 선택된 천체의 실시간 속도 값도 입력 중이 아닐 때만 부드럽게 반영
  if (!engine.isPaused && engine.bodies.length > 0) {
    const b = getSelectedBody();
    if (b) updateVelocityInputs(b);
  }
}

refreshUI(true);
requestAnimationFrame(animate);
showToast('빈 무중력 공간입니다. 클릭/드래그로 오브젝트를 추가한 뒤 재생을 누르세요.', 4000);
