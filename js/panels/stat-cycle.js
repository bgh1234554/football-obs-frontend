/**
 * [큰 캠 패널 순환: 수동 모드·자동 진행·신규 이벤트 우선 표시]
 * 같은 스탯 영역에 여러 패널을 번갈아 표시하고 각 패널의 완료 조건에 맞춰 다음 화면으로 이동한다.
 *
 * 처리 흐름:
 *  1. 현재 모드와 설정에서 표시 가능한 패널을 확인하고 수동/자동 전환을 구분한다.
 *  2. 스탯은 내부 페이지 순환 완료를 기다리고 다른 패널은 시간 또는 전용 스크롤 진행을 기다린다.
 *  3. 신규 이벤트가 오면 기존 진행 상태와 복귀 대상을 구분해 이벤트 표시 시간을 확보한다.
 *  4. 직접 스크롤·일시정지·설정 변경에서는 기존 타이머/완료 대기를 정리하고 새 진행을 준비한다.
 *  5. 비동기 예약은 세대 값으로 구분해 이전 모드의 콜백이 나중 모드를 다시 전환하지 않게 한다.
 *
 * 각 패널의 데이터 조회/내용 렌더와 순환 제어는 별개이다. 스탯 내부 자동 페이지와 바깥 패널
 * 순환을 같은 타이머로 취급하면 아직 보지 않은 페이지가 건너뛰어질 수 있어 완료 이벤트로 연결한다.
 */
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// [캠 큰 패널 사이클 — Iter 7 + 자동 사이클 확장]
// lp-stat 안에서 스탯/이벤트/상대전적/홈교체/원정교체를 하나의 버튼으로 순환.
// 자동 사이클: statCycleAuto 설정 ON일 때 statsAutoSwipeSec 간격으로 자동 전환.
//   - 스탯 패널: 모든 페이지가 다 보인 뒤(statspanel:cycle-done) 다음 패널로 이동.
//   - 이벤트와 상대전적은 최신 페이지부터 표시한다. 신규 이벤트를 알릴 때만 과거부터 다시 읽는다.
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

const LP_CYCLE_PAUSED_KEY = 'obs.statCycle.paused.v1';
/** 이 탭에서 패널 전환을 일시정지해 두었는지. 새로고침해도 유지하고 새 탭은 전환 중으로 시작한다. */
function _lpReadCyclePaused() {
  try { return sessionStorage.getItem(LP_CYCLE_PAUSED_KEY) === '1'; } catch { return false; }
}
const _lpStatCycle = { mode: 'stats', paused: _lpReadCyclePaused(), fixturesPage: 0, manual: null };
function _lpSetCyclePaused(paused) {
  _lpStatCycle.paused = paused;
  try {
    if (paused) sessionStorage.setItem(LP_CYCLE_PAUSED_KEY, '1');
    else sessionStorage.removeItem(LP_CYCLE_PAUSED_KEY);
  } catch {}
}
const LP_EDITING_RECHECK_MS = 500; // 메뉴나 수정 창이 닫혔는지 다시 확인하는 간격
let _lpNewEventReturn = null;
window._lpStatCycle = _lpStatCycle;

// 자동 사이클 내부 상태
const _lpAuto = {
  generation: 0,
  timer: null,          // setTimeout ID (비-stats 모드 또는 stats 단일페이지 fallback)
  fallback: null,       // stats 다중페이지 fallback timeout
  listening: false,     // statspanel:cycle-done 대기 중 여부
  scrollEl: null,
  scrollRaf: null,      // 목록 패널 스크롤 rAF
  scrollTimer: null,    // 목록 패널 스크롤 end timer
  scrollProgrammatic: false,
  scrollProgrammaticTimer: null,
  scrollExpectedTop: null,
  scrollListeners: [],
  pendingNewEventHoldMs: null, // 새 이벤트를 먼저 보여 주는 동안만 유지한다.
};

const _LP_SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']);
const LP_PANEL_SCROLL_START_HOLD_RATIO = 0.10;
const LP_PANEL_SCROLL_DURATION_RATIO = 0.65;

const _STAT_CYCLE_LABELS = {
  fixtures: '최근·예정 경기',
  stats: '스탯',
  events: '이벤트',
  others: '타구장 소식',
  hth: '상대전적',
  bench_home: '홈 교체',
  bench_away: '원정 교체',
  standings: '순위표',
  match_info: '경기 정보',
  injuries: '미출전 선수 명단',
};

/**
 * 패널 종류별 아이콘. 카메라 뷰 사이클 버튼/패널 선택 목록, 같이보기 하단 패널(js/watch/panels.js),
 * 대시보드 뷰 이벤트/순위표/상대전적/최근 경기 토글 버튼(scoreaxis-standings-panel.js)이 함께 쓴다.
 * 이 파일보다 먼저 로드되는 파일도 렌더 시점에만 참조하므로 순서 문제가 없다.
 *
 * 참고:
 *   - 두 화면의 아이콘이 서로 달라 패널마다 더 잘 읽히는 쪽으로 통일했다. 스탯(막대)·부상(십자)·일정·경기 정보는
 *     카메라 뷰 것을, 이벤트(경기 흐름 파형)·상대전적(맞선 화살표)·교체(주고받는 화살표, 홈/원정 방향 구분)·
 *     순위표(시상대)는 같이보기 것을 쓴다. 순위표를 가로줄로 두면 목록형 이벤트 아이콘과 헷갈렸다.
 *   - 크기는 각 화면의 CSS가 정한다(width/height 속성은 CSS가 없을 때의 기본값).
 */
const _STAT_CYCLE_ICONS = {
  fixtures: '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="1.5" y="3" width="11" height="9.5" rx="1"/><path d="M4 1v4M10 1v4M2 6h10M4 8h2M8 8h2"/></svg>',
  stats:      `<svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor"><rect x="1" y="8" width="3" height="5"/><rect x="5.5" y="4" width="3" height="9"/><rect x="10" y="1" width="3" height="12"/></svg>`,
  others: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h16v12H4zM8 21h8M12 17v4M9 9l3 2-3 2zM14 11h3"/></svg>`,
  events: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h5l3-9 4 18 2-9h4"/></svg>`,
  hth: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5l16 14M20 5 4 19M4 10V5h5M15 5h5v5"/></svg>`,
  bench_home: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8h17l-4-4M21 16H4l4 4"/></svg>`,
  bench_away: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8H4l4-4M3 16h17l-4 4"/></svg>`,
  standings: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 20v-9h6V4h6v10h6v6z"/></svg>`,
  match_info: `<svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor"><circle cx="7" cy="7" r="5.5" fill="none" stroke="currentColor" stroke-width="1.5"/><rect x="6.25" y="6" width="1.5" height="4.5" rx=".6"/><circle cx="7" cy="3.75" r=".9"/></svg>`,
  injuries: `<svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor"><path d="M5 1h4v4h4v4H9v4H5V9H1V5h4z"/></svg>`,
};

const _STAT_PAUSE_ICONS = {
  pause: `<svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor"><rect x="3" y="2" width="3" height="10" rx="1"/><rect x="8" y="2" width="3" height="10" rx="1"/></svg>`,
  play:  `<svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor"><path d="M3.5 2.3v9.4a1 1 0 0 0 1.52.85l7.5-4.7a1 1 0 0 0 0-1.7l-7.5-4.7a1 1 0 0 0-1.52.85z"/></svg>`,
};

// 교체 명단 수동 입력(연필) 아이콘 — 캠 작음 교체 명단 패널의 "홈/원정 입력" 버튼과 같은 모달을 연다.
const _STAT_BENCH_EDIT_ICON = `<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"><path d="M9.2 2.3l2.5 2.5-6.9 6.9H2.3V9.2z"/><path d="M8 3.5l2.5 2.5"/></svg>`;

// ─── 헬퍼 ────────────────────────────────────────────────────────────────────

/** 패널 자동 전환(statCycleAuto) 설정이 ON인지. */
function _lpIsCycleAutoOn() {
  return (typeof getSetting === 'function') && getSetting('statCycleAuto') === 'on';
}

/** 스탯 패널 자동 스와이프(statsAutoSwipe) 설정이 ON인지. */
function _lpIsStatsAutoSwipeOn() {
  return (typeof getSetting === 'function') && getSetting('statsAutoSwipe') === 'on';
}

/**
 * 목록형 패널이 끝까지 간 뒤 다음 패널로 넘기지 않고 지금 패널을 처음부터 다시 돌지.
 * 패널 일시정지, 패널 자동 전환 OFF(페이지 넘김만 켜진 경우), 순환 패널이 하나뿐인 경우가 해당한다.
 * 패널 자동 전환이 꺼져 있으면 lpStatAutoAdvance()가 아무것도 하지 않으므로 여기서 반복을 맡아야 한다.
 *
 * @param {number} [minModes=2] 이 수보다 순환 패널이 적으면 반복한다.
 * @returns {boolean}
 */
function _lpLoopCurrentMode(minModes = 2) {
  return _lpStatCycle.paused || !_lpIsCycleAutoOn() || _lpAutoCycleModes().length < minModes;
}

/** 자동 전환 간격(ms). 사용자 설정(statsAutoSwipeSec) 우선, 없으면 STATS_CONFIG 기본값. */
function _lpGetIntervalMs() {
  const cfgMs = window.STATS_CONFIG?.autoSwipeIntervalMs || 10000;
  const userSec = (typeof getSetting === 'function') ? Number(getSetting('statsAutoSwipeSec')) : NaN;
  const minSec = typeof STATS_SWIPE_SEC_MIN === 'number' ? STATS_SWIPE_SEC_MIN : 2.5;
  return Number.isFinite(userSec) && userSec >= minSec ? Math.round(userSec * 1000) : cfgMs;
}

/** lp-stat 안의 stat 패널 총 페이지 수. 렌더 직후 DOM에서 읽음. */
function _lpStatPageCount() {
  const panel = document.querySelector('.lp-stat [data-stat-panel]');
  if (!panel) return 1;
  return Number(panel.querySelector('.st-controls')?.dataset.pages) || 1;
}

// 대시보드 뷰 왼쪽 위 패널(.lp-events-s)의 페이지 상태는 'small_events'처럼 앞에 붙여 카메라 뷰와 구분한다.
const _LP_SMALL_PREFIX = 'small_';
const _lpIsSmallKey = key => key.startsWith(_LP_SMALL_PREFIX);
const _lpBaseMode = key => _lpIsSmallKey(key) ? key.slice(_LP_SMALL_PREFIX.length) : key;

/** 카메라 뷰(.lp-stat) 또는 대시보드 뷰(small_*) 패널의 목록 컨테이너 */
function _lpEventsScrollEl(key = 'events') {
  const mode = _lpBaseMode(key);
  let panelSelector = '[data-events-panel]';
  if (mode === 'fixtures') panelSelector = '[data-team-fixtures-panel]';
  if (mode === 'hth') panelSelector = '[data-hth-panel]';
  if (mode === 'others') panelSelector = '[data-other-matches-panel]';
  if (mode === 'bench_home') panelSelector = '[data-bench-home-panel]';
  if (mode === 'bench_away') panelSelector = '[data-bench-away-panel]';
  if (mode === 'match_info') panelSelector = '[data-match-info-panel]';
  if (mode === 'injuries') panelSelector = '[data-injury-cycle-panel]';
  const panel = document.querySelector(`${_lpIsSmallKey(key) ? '.lp-events-s' : '.lp-stat'} ${panelSelector}`);
  if (mode === 'bench_home' || mode === 'bench_away') return panel?.querySelector('.bc-body') || null;
  if (mode === 'match_info') return panel?.querySelector('.mi-body') || null;
  if (mode === 'injuries') return panel?.querySelector('.ic-body') || null;
  if (mode === 'fixtures') return panel?.querySelector('.tf-body') || null;
  return panel?.querySelector('.ev-list') || panel;
}
/**
 * 패널이 공통 목록 자동스크롤 절차를 사용하는지 반환한다.
 *
 * 여기서는 패널의 종류만 판정한다. 특히 교체명단의 2열 배치와 스크롤 여부는 패널을
 * 표시한 다음 프레임에 확정되므로 data-bench-scroll 같은 이전 측정값으로 시작을 막지 않는다.
 * 실제 이동할 길이가 없으면 _lpStartListScroll()이 대기 후 전환하는 경로로 처리한다.
 *
 * @param {string} mode 현재 패널 모드.
 * @returns {boolean} 공통 목록 자동스크롤을 사용하는 모드인지 여부.
 */
function _lpModeUsesPanelAutoScroll(mode) {
  // 교체 명단은 표시 후 다음 프레임에 overflow가 확정된다. 시작 전에 속성으로 거르면
  // 숨겨져 있던 패널에 처음 진입할 때 자동 스크롤이 빠진다.
  if (['fixtures', 'bench_home', 'bench_away'].includes(mode)) return true;
  return mode === 'match_info' || mode === 'injuries';
}

// ─── 목록 패널 자동 스크롤 ─────────────────────────────────────────────────

/** 이벤트 리스너 등록 + 추후 일괄 해제를 위해 _lpAuto.scrollListeners에 기록. */
function _lpAddEventsScrollListener(el, type, handler, options) {
  el.addEventListener(type, handler, options);
  _lpAuto.scrollListeners.push({ el, type, handler, options });
}

/** _lpAddEventsScrollListener로 등록한 리스너를 전부 해제. */
function _lpClearEventsScrollListeners() {
  _lpAuto.scrollListeners.forEach(({ el, type, handler, options }) => {
    el.removeEventListener(type, handler, options);
  });
  _lpAuto.scrollListeners = [];
}

/** pointerdown 좌표가 스크롤바 영역(우측 끝, 스크롤바 너비만큼)인지 판별 — 스크롤바 드래그를 사용자 개입으로 인식하기 위함. */
function _lpPointerLooksLikeScrollbarDrag(event, el) {
  if (!event || !el || event.button !== 0) return false;
  const rect = el.getBoundingClientRect();
  const scrollbarWidth = Math.max(0, el.offsetWidth - el.clientWidth);
  if (scrollbarWidth <= 0) return false;
  const hitWidth = Math.max(10, scrollbarWidth + 2);
  return event.clientX >= rect.right - hitWidth
    && event.clientX <= rect.right
    && event.clientY >= rect.top
    && event.clientY <= rect.bottom;
}

/** 프로그래밍적 스크롤(자동 스크롤)임을 표시한 뒤 scrollTop을 설정 — scroll 이벤트 핸들러가 사용자 개입과 구분하는 데 사용. */
function _lpSetEventsScrollTop(el, value) {
  _lpAuto.scrollProgrammatic = true;
  _lpAuto.scrollExpectedTop = value;
  el.scrollTop = value;
  if (_lpAuto.scrollProgrammaticTimer) clearTimeout(_lpAuto.scrollProgrammaticTimer);
  _lpAuto.scrollProgrammaticTimer = setTimeout(() => {
    _lpAuto.scrollProgrammatic = false;
    _lpAuto.scrollProgrammaticTimer = null;
  }, 0);
}

/** 진행 중인 이벤트 패널 자동 스크롤(rAF/타이머/리스너)을 전부 정리. */
function _lpStopEventsScroll() {
  if (_lpAuto.scrollRaf) { cancelAnimationFrame(_lpAuto.scrollRaf); _lpAuto.scrollRaf = null; }
  if (_lpAuto.scrollTimer) { clearTimeout(_lpAuto.scrollTimer); _lpAuto.scrollTimer = null; }
  if (_lpAuto.scrollProgrammaticTimer) {
    clearTimeout(_lpAuto.scrollProgrammaticTimer);
    _lpAuto.scrollProgrammaticTimer = null;
  }
  _lpAuto.scrollEl = null;
  _lpAuto.scrollProgrammatic = false;
  _lpAuto.scrollExpectedTop = null;
  _lpClearEventsScrollListeners();
}

/** 사용자가 이벤트 패널을 직접 스크롤/조작했을 때 호출 — 자동 스크롤을 멈추고, 자동 전환 ON이면 일반 interval 후 다음 패널로 이동을 예약. */
function _lpCancelEventsScrollByUser() {
  if (!_lpModeUsesPanelAutoScroll(_lpStatCycle.mode)) return;
  _lpStopEventsScroll();
  if (_lpIsCycleAutoOn()) {
    _lpAuto.timer = setTimeout(() => _lpAdvanceAfterPanelScroll(), _lpGetIntervalMs());
  }
}

/** 미출전 명단은 양 팀을, 경기 목록은 최근 경기와 예정 경기를 모두 보여 준 뒤 다음 패널로 이동한다. */
function _lpAdvanceAfterPanelScroll() {
  if (_lpStatCycle.mode === 'injuries') {
    const next = _lpInjuries.split && !_lpInjuries.index;
    _lpInjuries.index = next ? 1 : 0;
    if (next || _lpLoopCurrentMode()) {
      _lpLayoutInjuries();
      _lpAutoStart();
      return;
    }
  }
  if (_lpStatCycle.mode === 'fixtures') {
    const next = _lpStatCycle.fixturesPage + 1;
    if (next < (window.teamFixturesPageCount?.() || 2)) { window.lpStatShowTeamFixturesPage(next); return; }
    if (_lpLoopCurrentMode()) { window.lpStatShowTeamFixturesPage(0); return; }
  }
  lpStatAutoAdvance();
}

/** 스크롤 목록에 wheel/touch/스크롤바드래그/키보드/scroll 리스너를 걸어 사용자 개입 시 _lpCancelEventsScrollByUser 호출. */
function _lpBindEventsScrollInterruption(el) {
  _lpClearEventsScrollListeners();
  const cancel = () => _lpCancelEventsScrollByUser();
  const onPointerDown = event => {
    if (_lpPointerLooksLikeScrollbarDrag(event, el)) cancel();
  };
  const onKeyDown = event => {
    if (_LP_SCROLL_KEYS.has(event.key)) cancel();
  };
  const onScroll = () => {
    // 브라우저는 DOM에서 제거된 이전 목록에도 늦은 scroll 이벤트를 보낼 수 있다.
    // 이때 분리된 요소의 scrollTop은 0으로 보일 수 있어 마지막 자동 위치와 비교하면
    // 사용자 조작으로 오인하게 된다. 연결 여부와 현재 추적 대상 여부를 먼저 확인해야
    // 이 이벤트가 새 목록의 자동 이동과 전환 타이머를 취소하지 않는다.
    if (!el.isConnected || el !== _lpAuto.scrollEl) return;
    if (_lpAuto.scrollProgrammatic) return;
    if (_lpAuto.scrollExpectedTop != null
      && Math.abs(el.scrollTop - _lpAuto.scrollExpectedTop) <= 1) {
      return;
    }
    cancel();
  };

  _lpAddEventsScrollListener(el, 'wheel', cancel, { passive: true });
  _lpAddEventsScrollListener(el, 'touchstart', cancel, { passive: true });
  _lpAddEventsScrollListener(el, 'pointerdown', onPointerDown, { passive: true });
  _lpAddEventsScrollListener(el, 'keydown', onKeyDown);
  _lpAddEventsScrollListener(el, 'scroll', onScroll, { passive: true });
}

/**
 * 페이지로 나누지 않는 목록 패널(교체 명단, 미출전 선수 명단, 최근/예정 경기, 경기 정보)을
 * 위에서 아래로 한 번 스크롤한 뒤 다음 패널로 넘긴다.
 *
 * 처리 순서:
 *  1. 시작 대기(startHoldMs) 동안 맨 위를 보여 준다. 기본값은 간격 x LP_PANEL_SCROLL_START_HOLD_RATIO.
 *  2. 이동 시간(scrollDurationMs) 동안 경과 비율로 scrollTop을 옮긴다.
 *  3. 끝에 도달하면 남은 시간(endHoldMs)만큼 기다린 뒤 _lpAdvanceAfterPanelScroll()을 부른다.
 *
 * 참고:
 *   - 이동할 길이가 0이면 비동기로 그려지는 패널일 수 있어 한 번만 다시 측정한다(_retryCount).
 *   - 사용자가 직접 스크롤하면 _lpBindEventsScrollInterruption()이 자동 이동만 멈춘다.
 *   - 이벤트·상대전적은 이 함수가 아니라 _lpSchedulePage()로 페이지를 넘긴다.
 *
 * @param {number} intervalMs 패널 전환 간격(ms). 세 구간의 기본 길이를 이 값에서 나눈다.
 * @param {string} mode 스크롤할 패널 모드.
 * @param {number} [_retryCount] 내부 재측정 횟수. 호출자는 넘기지 않는다.
 * @param {{startHoldMs?:number, scrollDurationMs?:number, endHoldMs?:number}} [options]
 *   미출전 명단처럼 인원에 따라 이동 시간만 늘릴 때 각 구간을 직접 지정한다.
 */
function _lpStartListScroll(intervalMs, mode, _retryCount = 0, options = {}) {
  // 1) 이전 스크롤을 정리하고 대상 요소·이동 방향을 결정한 뒤 사용자 조작 시 중단 처리를 연결한다.
  _lpStopEventsScroll();
  let el = _lpEventsScrollEl(mode);
  const syncElement = () => { el = _lpAuto.scrollEl || el; };
  if (!el) {
    _lpAuto.scrollTimer = setTimeout(() => _lpAdvanceAfterPanelScroll(), intervalMs);
    return;
  }
  _lpAuto.scrollEl = el;
  _lpBindEventsScrollInterruption(el);

  // 미출전 명단이 길면 이동 시간만 늘리고 양 끝의 대기 시간은 유지한다.
  const hasCustomScrollDuration = Number.isFinite(options.scrollDurationMs);
  const hasCustomEndHold = Number.isFinite(options.endHoldMs);
  const holdStart = options.startHoldMs ?? intervalMs * LP_PANEL_SCROLL_START_HOLD_RATIO;
  const scrollDuration = hasCustomScrollDuration
    ? Math.max(0, options.scrollDurationMs)
    : Math.max(0, intervalMs * LP_PANEL_SCROLL_DURATION_RATIO);
  const waitAfter = hasCustomEndHold
    ? Math.max(0, options.endHoldMs)
    : Math.max(0, intervalMs - holdStart - scrollDuration);
  const totalDwellMs = holdStart + scrollDuration + waitAfter;

  // 3) 렌더 후 실제 스크롤 길이를 측정한다. 아직 길이가 없으면 한 번 더 기다린 후 대기만 할지 결정한다.
  const startAfterLayout = () => {
    syncElement();
    const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
    _lpSetEventsScrollTop(el, 0);

    if (maxScroll <= 0 || scrollDuration <= 0) {
      // maxScroll=0: 비동기 렌더링 패널이 아직 안 그려졌을 수 있음. 1회 재시도.
      if (maxScroll <= 0 && _retryCount < 1) {
        _lpClearEventsScrollListeners();
        _lpAuto.scrollTimer = setTimeout(() => {
          _lpAuto.scrollTimer = null;
          if (_lpStatCycle.mode === mode) {
            _lpStartListScroll(intervalMs, mode, _retryCount + 1, options);
          }
        }, 100);
        return;
      }
      _lpSetEventsScrollTop(el, maxScroll);
      _lpClearEventsScrollListeners();
      // 스크롤할 내용 자체가 없는 경우 — 고정 유지 시간이 있으면(새 이벤트 강조 표시) 그만큼은
      // 최소한 보장하고 그 위에 슬라이드 시간을 더한다.
      _lpAuto.scrollTimer = setTimeout(() => _lpAdvanceAfterPanelScroll(), totalDwellMs);
      return;
    }

    const finishAtEnd = () => {
      syncElement();
      _lpSetEventsScrollTop(el, maxScroll);
      _lpAuto.scrollTimer = setTimeout(() => _lpAdvanceAfterPanelScroll(), waitAfter);
    };

    // 4) 경과 시간 비율로 위치를 이동한다. 끝에 도달하면 마지막 대기 시간을 거쳐 다음 패널로 전환한다.
    const startScroll = () => {
      _lpAuto.scrollTimer = null;
      const startTime = performance.now();
      const tick = now => {
        syncElement();
        const progress = Math.min((now - startTime) / scrollDuration, 1);
        _lpSetEventsScrollTop(el, maxScroll * progress);

        if (progress < 1) {
          _lpAuto.scrollRaf = requestAnimationFrame(tick);
        } else {
          finishAtEnd();
        }
      };

      _lpAuto.scrollRaf = requestAnimationFrame(tick);
    };

    if (scrollDuration <= 0) {
      _lpAuto.scrollTimer = setTimeout(() => {
        _lpAuto.scrollTimer = null;
        _lpSetEventsScrollTop(el, maxScroll);
        finishAtEnd();
      }, holdStart);
      return;
    }

    _lpAuto.scrollTimer = setTimeout(startScroll, holdStart);
  };

  _lpAuto.scrollRaf = requestAnimationFrame(() => {
    _lpAuto.scrollRaf = requestAnimationFrame(startAfterLayout);
  });
}
// ─── 목록 패널 페이지 전환 ─────────────────────────────────────────────────
// 카메라 뷰와 대시보드 뷰는 같은 경기의 폴링으로 목록이 교체되어도 페이지와 남은 타이머를 유지한다.
// 행 높이가 서로 다르므로 고정 행 수로 자르면 교체나 긴 경기 정보가 다음 화면에 걸칠 수 있다.
// 위쪽 버튼은 패널 종류만 고정한다. 아래쪽 버튼은 해당 목록의 페이지 이동만 멈춘다.

/**
 * 페이지 전환을 멈춘 패널 모드 목록.
 * 패널 전환 일시정지(_lpStatCycle.paused)와 별개로 저장한다. 패널을 바꿔도 모드별로 유지되며,
 * 다시 그 패널로 돌아왔을 때 버튼이 멈춤 상태로 그려진다.
 */
const _lpPausedPages = new Set();
/**
 * 순환 패널용 페이지 조작부를 만든다. 스탯 패널과 같은 stPageControls()를 쓰고,
 * 일시정지 버튼만 _lpPausedPages에 연결한다.
 *
 * 참고:
 *   - 일시정지를 바꾸면 지금 보이는 패널일 때만 _lpAutoStart()로 남은 타이머를 다시 잡는다.
 *     대시보드 뷰의 타이머는 small-panel-cycle.js가 다시 잡는다.
 *   - 이전/다음 버튼의 동작은 호출자가 onclick을 덮어써서 정한다.
 *
 * @param {string} mode 조작부가 속한 패널 모드(events, hth, fixtures, injuries, small_events 등).
 * @param {number} index 현재 페이지(0부터).
 * @param {number} count 전체 페이지 수.
 * @param {(index:number)=>void} select 페이지를 고를 때 부를 함수.
 * @returns {HTMLElement} .st-controls 요소.
 */
function lpCycleControls(mode,index,count,select) {
  return stPageControls(index,count,select,paused=>{
    if (paused) _lpPausedPages.add(mode);
    else _lpPausedPages.delete(mode);
    if (_lpIsSmallKey(mode)) window.smallPanelCycle?.restart();
    else if (_lpStatCycle.mode===mode) _lpAutoStart();
  },_lpPausedPages.has(mode));
}

/**
 * 이벤트·타구장 소식·상대전적의 페이지 상태. small_*은 대시보드 뷰의 같은 패널이다.
 *   index   - 지금 보여 주는 페이지(0이 최신).
 *   reverse - 신규 이벤트 직후 오래된 페이지에서 최신 페이지로 거꾸로 읽는 중인지.
 * _lpRenderPages()가 list, nav, rows, pages, observer를 채운다. 목록 요소가 바뀌면 다시 만든다.
 */
const _lpPages = {
  events: { index: 0, reverse: false },
  others: { index: 0 },
  hth: { index: 0 },
  small_events: { index: 0, reverse: false },
  small_others: { index: 0 },
  small_hth: { index: 0 }
};

// 상대전적 경기 하나의 안쪽에 더 넣는 여백의 상한(px).
const LP_HTH_ROW_EXTRA_MAX_PX = 28;

/**
 * 행 목록을 목록 높이에 맞춰 페이지로 나눈다.
 *
 * 나누는 방식:
 *   - 기본: 위에서부터 행 높이와 간격을 더해, 다음 행이 잘릴 때 새 페이지를 시작한다.
 *     행 높이가 다른 이벤트(골 2줄, 교체 2줄)도 온전히 보이는 행만 한 페이지에 넣는다.
 *   - uniform: 가장 긴 행이 들어가는 수로 모든 페이지의 행 수를 똑같이 맞춘다(상대전적).
 *     경기 정보가 줄바꿈된 카드 하나 때문에 페이지마다 경기 수가 달라지지 않게 한다.
 *
 * @param {Element[]} rows 나눌 행. 화면 순서대로.
 * @param {number} height 목록의 화면 높이(getBoundingClientRect 기준).
 * @param {number} gap 행 사이 간격. height와 같은 좌표 단위로 환산해서 넘긴다.
 * @param {boolean} [uniform] 모든 페이지의 행 수를 같게 할지.
 * @returns {Element[][]} 페이지별 행 배열.
 */
function _lpMeasurePages(rows, height, gap, uniform = false) {
  // 상대전적은 가장 긴 경기 기준으로 모든 페이지의 행 수를 같게 유지한다.
  if (uniform && rows.length) {
    const tallest = Math.max(...rows.map(row => row.getBoundingClientRect().height));
    const per = Math.max(1, Math.floor((height + gap) / (tallest + gap)));
    return Array.from({length: Math.ceil(rows.length / per)}, (_, i) => rows.slice(i * per, (i + 1) * per));
  }
  const pages = [];
  let used = 0;
  for (const row of rows) {
    const size = row.getBoundingClientRect().height;
    if (!pages.length || used + gap + size > height) {
      pages.push([]);
      used = 0;
    }
    const page = pages[pages.length - 1];
    used += (page.length ? gap : 0) + size;
    page.push(row);
  }
  return pages;
}

/**
 * 사용자가 이전/다음 버튼이나 더보기로 페이지를 고른 경우.
 * 거꾸로 읽기와 신규 이벤트 대기를 끝내고, 고른 페이지부터 전환 타이머를 처음부터 다시 잡는다.
 *
 * @param {string} mode _lpPages의 키.
 * @param {number} index 보여 줄 페이지. 범위 밖이면 _lpRenderPages()가 보정한다.
 */
function _lpSelectPage(mode, index) {
  const state = _lpPages[mode];
  state.index = index;
  state.reverse = false;
  _lpRenderPages(mode);
  if (_lpIsSmallKey(mode)) { window.smallPanelCycle?.pageSelected(); return; }
  _lpAuto.pendingNewEventHoldMs = null;
  _lpAutoStart();
}

/**
 * 현재 목록을 페이지로 나누고 지금 페이지의 행만 보이게 한다.
 *
 * 처리 순서:
 *  1. 목록 요소가 바뀌었으면 행을 다시 모으고 조작부(페이지 번호, 더보기, 일시정지)를 새로 붙인다.
 *     ResizeObserver를 걸어 글자 크기·패널 크기·줄바꿈이 바뀔 때 다시 나눈다.
 *  2. _lpMeasurePages()로 페이지를 나누고 index를 범위 안으로 보정한다.
 *  3. 행 간격을 정한다.
 *     - 상대전적: 꽉 찬 페이지 기준으로 경기 안쪽 여백과 간격을 한 번 정해 모든 페이지에 쓰고 위에서부터 놓는다.
 *     - 이벤트: 남는 공간이 적으면 이벤트 행 사이에 나눠 넣는다. 구간 구분선 앞뒤는 원래 간격을 유지한다.
 *  4. 다른 페이지의 행은 lp-off-page로 숨기고 버튼 사용 가능 여부와 번호를 맞춘다.
 *
 * 참고:
 *   - 숨은 패널(clientHeight 0)은 측정하지 않는다. 패널이 보이면 다시 불린다.
 *   - 이 함수는 타이머를 만들지 않는다. 전환 예약은 _lpSchedulePage()(대시보드 뷰는 small-panel-cycle.js)가 맡는다.
 *
 * @param {string} mode _lpPages의 키.
 */
function _lpRenderPages(mode) {
  const state = _lpPages[mode];
  const isHth = _lpBaseMode(mode) === 'hth';
  const list = _lpEventsScrollEl(mode);
  if (!state) return;
  if (!list?.matches('.ev-list')) {
    state.observer?.disconnect();
    state.list = state.nav = state.rows = state.pages = null;
    return;
  }
  if (!list.clientHeight) return;
  const panel = list.parentElement;
  if (state.list !== list || !state.nav?.isConnected) {
    state.observer?.disconnect();
    state.list = list;
    // 경기 갱신으로 목록이 새로 그려져도 같은 페이지면 읽던 위치를 이어 가도록 사용자 스크롤 위치를 기억한다.
    list.addEventListener('scroll', () => { state.top = list.scrollTop; }, { passive: true });
    state.rows = [...list.querySelectorAll(':scope > .ev-row, :scope > .hth-row')];
    const nav = lpCycleControls(mode,0,2,()=>{});
    nav.classList.add('lp-page-nav');
    const more = list.querySelector('.hth-more');
    if (more) nav.append(more);
    panel.append(nav);
    state.nav = nav;
    nav.firstElementChild.onclick = () => _lpSelectPage(mode,state.index - 1);
    nav.children[2].onclick = () => _lpSelectPage(mode,state.index + 1);
    // 글자 크기, 표시 영역과 경기 정보 줄바꿈이 바뀔 때만 다시 나눈다.
    state.observer = new ResizeObserver(() => {
      if (list.isConnected && list.closest('.lp-stat, .lp-events-s') && list.clientHeight) _lpRenderPages(mode);
    });
    state.observer.observe(list);
    state.rows.forEach(row => state.observer.observe(row));
  }
  const {rows,nav} = state;
  // 상대전적은 아래에서 행 간격을 직접 정한다. 이전 계산값이 다음 측정의 기준이 되지 않게 지운다.
  if (isHth) for (const name of ['row-gap', '--hth-row-extra']) list.style.removeProperty(name);
  const gap = parseFloat(getComputedStyle(list).rowGap) || 0;
  // 행의 화면 좌표와 같은 단위로 간격도 환산해야 OBS 배율을 줄여도 마지막 행이 잘리지 않는다.
  const height = list.getBoundingClientRect().height;
  const pages = _lpMeasurePages(rows,height,gap * height / list.clientHeight,isHth);
  state.pages = pages;
  state.index = Math.min(Math.max(0,state.index),Math.max(0,pages.length - 1));
  const visible = new Set(pages[state.index]);
  // 짧은 마지막 페이지는 그대로 두고, 한 줄 미만으로 남는 여백만 행 사이로 나눈다.
  if (isHth) {
    // 페이지마다 남는 여백을 따로 나누면 간격이 매번 달라진다. 가장 긴 경기로 꽉 찬 한 페이지를
    // 기준으로 간격을 한 번만 정하고, 경기 수가 적은 마지막 페이지도 같은 간격으로 위에서부터 놓는다.
    const per = pages[0]?.length || 1;
    const tallest = Math.max(0,...rows.map(row => row.getBoundingClientRect().height));
    const fill = pages.length > 1 && per > 1 ? (height - per*tallest)/(per-1) * list.clientHeight/height : gap;
    // 남는 여백은 경기 안쪽(위아래, 점수와 경기 정보 사이)에 먼저 나누고, 너무 벌어지지 않게 넘는 몫만 경기 사이에 둔다.
    const spare = Math.max(0, fill-gap)*(per-1);
    const extra = Math.min(LP_HTH_ROW_EXTRA_MAX_PX, Math.floor(spare/per));
    list.style.setProperty('--hth-row-extra', extra+'px');
    list.style.rowGap = gap+Math.max(0,Math.floor((spare-extra*per)/(per-1 || 1)))+'px';
    list.style.justifyContent = 'flex-start';
  } else {
    const used = [...visible].reduce((sum,row)=>sum+row.getBoundingClientRect().height,0);
    const slack = (height-used)*list.clientHeight/height - gap*(visible.size-1);
    // 구간 구분선(하프타임, 풀타임)은 원래 간격으로 붙여 두고, 남는 여백은 이벤트 행 사이에만 넣는다.
    // 구분선 몫의 여백까지 이벤트 사이에 몰면 너무 벌어지므로 맨 아래에 남긴다.
    const shown = rows.filter(row => visible.has(row));
    const spread = shown.filter((row,i) => i && ![row,shown[i-1]].some(el => el.matches('.ev-period-marker')));
    const extra = slack>0 && slack<height*.25 ? Math.floor(slack/(shown.length+1)) : 0;
    for (const row of rows) row.style.marginTop = extra && spread.includes(row) ? extra+'px' : '';
  }
  for (const row of rows) row.classList.toggle('lp-off-page',!visible.has(row));
  // 패널을 아주 낮게 줄이면 줄바꿈된 행 하나가 목록보다 높을 수 있다. 그 페이지만 세로 스크롤을 허용해
  // 아래쪽 내용에 닿을 수 있게 한다. 평소 페이지는 넘치지 않으므로 그대로 페이지로 넘긴다.
  const oversized = [...visible].some(row => row.getBoundingClientRect().height > height + 1);
  list.classList.toggle('lp-page-oversized',oversized);
  nav.firstElementChild.disabled = state.index === 0;
  nav.children[2].disabled = state.index >= pages.length - 1;
  nav.children[1].textContent = (state.index+1)+' / '+Math.max(1,pages.length);
  // 선택한 페이지가 바뀔 때만 맨 위로 보낸다. 같은 페이지의 갱신은 위치를 유지하되, 내용이 짧아졌으면 끝으로 맞춘다.
  const samePage = state.renderedIndex === state.index;
  state.renderedIndex = state.index;
  list.scrollTop = samePage ? Math.min(state.top || 0, Math.max(0, list.scrollHeight - list.clientHeight)) : 0;
  state.top = list.scrollTop;
}

/** 목록의 마지막 페이지 뒤에 다음 패널로 가지 않고 지금 패널을 처음부터 다시 볼지. */
function _lpLoopsInPlace() {
  return _lpStatCycle.paused || !_lpIsCycleAutoOn()
    || (!_lpNewEventReturn && _lpAutoCycleModes().every(mode => mode === _lpStatCycle.mode));
}

// 패널 위에서 마우스를 마지막으로 움직인 시각. 그대로 두고 방송하는 동안 멈춰 있지 않도록 최근 움직임만 본다.
let _lpPointerMovedAt = 0;
const LP_POINTER_HOLD_MS = 2000;
document.addEventListener('pointermove', event => {
  if (event.target.closest?.('.lp-stat, .lp-events-s')) _lpPointerMovedAt = Date.now();
}, { passive: true });

const _lpCameraVisible = () => !!document.getElementById('page-main-big')?.classList.contains('active');

/**
 * 이벤트나 선수 메뉴, 수정 창이 열려 있거나 누를 줄로 마우스를 옮기는 중인지.
 * 그 사이에 패널이 바뀌면 다른 줄을 누르게 된다.
 */
function _lpIsEditing() {
  return Date.now() - _lpPointerMovedAt < LP_POINTER_HOLD_MS || !!document.querySelector('.ev-row-menu, .ev-subst-picker-overlay, #pmContainer:not(:empty)');
}

/**
 * 지금 페이지를 보여 줄 시간을 정하고 다음 페이지(또는 다음 패널)로 넘기는 타이머를 잡는다.
 *
 * 순서:
 *   - 평소: 최신 페이지(0)부터 오래된 페이지 쪽으로 넘기고, 마지막 페이지 뒤에 다음 패널로 간다.
 *   - 신규 이벤트: 맨 위 새 행을 newEventHoldMs 동안 먼저 보여 준 뒤 가장 오래된 페이지로 가서
 *     최신 페이지까지 거꾸로 읽고, 중단했던 패널(_lpNewEventReturn)로 돌아간다.
 *   - 패널 전환 일시정지 또는 순환 패널이 하나뿐이면 다음 패널 대신 첫 페이지부터 다시 돈다.
 *
 * 표시 시간:
 *   stPageIntervalMs()로 그 페이지의 항목 수에 비례해 정한다. 구간 구분 행(하프타임 등)은
 *   읽을 내용이 없으므로 개수에서 뺀다. 직접 고른 패널은 항목이 적어도 설정한 간격만큼은 보여 준다.
 *
 * @param {string} mode events, others 또는 hth.
 * @param {number} intervalMs 설정한 전환 간격(ms).
 */
function _lpSchedulePage(mode, intervalMs) {
  const state = _lpPages[mode];
  _lpRenderPages(mode);
  const hold = mode === 'events' && _lpAuto.pendingNewEventHoldMs;
  const count = state.pages?.[state.index]?.filter(row => !row.classList.contains('ev-period-marker')).length;
  const pageMs = stPageIntervalMs(intervalMs,count,stListBaselineItems());
  const delay = hold || (_lpStatCycle.manual === mode ? Math.max(intervalMs, pageMs) : pageMs);
  const advance = () => {
    // 타구장 소식에서 보는 경기는 대시보드 뷰와 같이 쓰므로, 카메라 뷰가 숨어 있는 동안에는 넘기지 않는다.
    if (_lpIsEditing() || (mode === 'others' && !_lpCameraVisible())) { _lpAuto.timer = setTimeout(advance, LP_EDITING_RECHECK_MS); return; }
    _lpAuto.timer = null;
    const last = (state.pages?.length || 1) - 1;
    const next = hold ? last : state.index + (state.reverse ? -1 : 1);
    _lpAuto.pendingNewEventHoldMs = null;
    // 이벤트 페이지 넘김을 일시정지한 상태면 새 이벤트를 보여 준 뒤 거꾸로 읽기를 시작하지 않는다.
    // _lpAutoStart()가 일시정지 분기(현재 페이지 유지, 순환 패널이 있으면 다음 패널 예약)로 다시 잡는다.
    if (hold && _lpPausedPages.has(mode)) {
      state.reverse = false;
      _lpAutoStart();
      return;
    }
    if (next >= 0 && next <= last && !(hold && !last)) {
      state.index = next;
      _lpSchedulePage(mode,intervalMs);
      return;
    }
    state.index = 0;
    state.reverse = false;
    // 타구장 소식은 이벤트가 있는 경기를 차례로 모두 보여 준 뒤 다음 패널로 간다.
    if (mode === 'others') {
      state.renderedIndex = null;
      if (window.OtherMatches?.next()) { _lpSchedulePage(mode, intervalMs); return; }
      if (_lpLoopsInPlace()) window.OtherMatches?.render();
    }
    if (_lpLoopsInPlace()) {
      window.evClearBigHeldGlow?.();
      _lpSchedulePage(mode,intervalMs);
    } else lpStatAutoAdvance();
  };
  _lpAuto.timer = setTimeout(advance,delay);
}

/**
 * 미출전 선수 명단의 팀 나누기 상태.
 *   index - 나눈 경우 지금 보여 주는 팀(0 홈, 1 원정).
 *   split - 양 팀이 한 화면에 들어가지 않아 팀별로 나눴는지.
 */
const _lpInjuries = { index:0, split:false };
/**
 * 미출전 선수 명단을 양 팀 함께, 또는 팀별 두 페이지로 배치한다.
 *
 * 처리 순서:
 *  1. 목록 요소가 바뀌었으면 1 / 2 조작부를 새로 붙이고 패널 크기 변화를 감시한다.
 *  2. 양 팀을 모두 펼친 상태로 넘침 여부를 측정한다.
 *  3. 넘치면 지금 팀만 남기고 다른 팀은 lp-inactive-team으로 숨긴다. 그래도 길면
 *     _lpStartListScroll()이 그 팀 안에서만 스크롤한다.
 *
 * 참고: 양 팀이 함께 들어가면 넘길 페이지가 없으므로 조작부를 숨긴다.
 */
function _lpLayoutInjuries() {
  const list = _lpEventsScrollEl('injuries');
  if (!list?.clientHeight) return;
  const state = _lpInjuries;
  if (state.list !== list) {
    state.observer?.disconnect();
    state.list = list;
    const nav = lpCycleControls('injuries',0,2,()=>{});
    nav.classList.add('lp-page-nav');
    list.after(nav);
    state.nav = nav;
    nav.querySelectorAll('.st-arrow').forEach((button,index) => button.onclick = () => {
      state.index = index;
      list.scrollTop = 0;
      _lpLayoutInjuries();
      _lpAutoStart();
    });
    state.observer = new ResizeObserver(()=> {
      if (list.closest('.lp-stat') && list.clientHeight) _lpLayoutInjuries();
    });
    state.observer.observe(list.parentElement);
  }
  const teams = [...list.querySelectorAll('.ic-team')];
  const oldTop = list.scrollTop;
  state.nav.hidden = true;
  for (const team of teams) team.classList.remove('lp-inactive-team');
  state.split = teams.length === 2 && list.scrollHeight > list.clientHeight;
  if (!state.split) state.index = 0;
  state.nav.hidden = !state.split;
  teams.forEach((team,i)=>team.classList.toggle('lp-inactive-team',state.split && i!==state.index));
  state.nav.children[1].textContent = (state.index+1)+' / 2';
  state.nav.firstChild.disabled = !state.index;
  state.nav.children[2].disabled = !!state.index;
  list.scrollTop = oldTop;
}

/** 합계 INJURY_SINGLE_PAGE명이 넘을 경우 시작·종료 대기를 유지하고 이동 시간을 인원수 비율로 늘린다. */
const INJURY_SINGLE_PAGE = 12;
function _lpInjuryScrollOptions(baseIntervalMs) {
  const count = _lpInjuries.split ? _lpInjuries.list.querySelectorAll('.ic-team:not(.lp-inactive-team) .dp-item').length : window._lpStatInjuryCount || 0;
  if (count < INJURY_SINGLE_PAGE || !Number.isFinite(baseIntervalMs) || baseIntervalMs <= 0) return {};
  return {
    startHoldMs: baseIntervalMs * LP_PANEL_SCROLL_START_HOLD_RATIO,
    scrollDurationMs: Math.round(baseIntervalMs * count / INJURY_SINGLE_PAGE),
    endHoldMs: baseIntervalMs * (1 - LP_PANEL_SCROLL_START_HOLD_RATIO - LP_PANEL_SCROLL_DURATION_RATIO),
  };
}

/**
 * 현재 경기의 상대전적 데이터를 준비하고, 준비된 목록의 페이지 전환을 시작한다.
 *
 * 유효한 데이터가 있으면 즉시 시작하고, 새 조회가 필요하면 로딩 중 다음 패널로 넘어갈
 * 대체 타이머를 둔다. 응답이 먼저 완료되면 이 타이머를 지우고 페이지 전환을 예약한다.
 *
 * 모드 이름만 비교하면 조회 중 다른 패널로 갔다가 다시 hth로 돌아온 경우를 구분할 수
 * 없다. 시작 당시 generation도 함께 비교해 이전 진입의 응답이 현재 진입의 타이머나
 * 스크롤을 덮어쓰지 않도록 한다. 자동 전환 해제와 일시정지도 완료 시점에 다시 검사한다.
 *
 * @param {number} intervalMs 기본 패널 전환 간격(ms).
 * @returns {void}
 */
function _lpStartHthPagesWhenReady(intervalMs) {
  const generation = _lpAuto.generation;
  const needsLoading = !(typeof window.hthCurrentDataIsFresh === 'function'
    && window.hthCurrentDataIsFresh(window._eventsLastData));
  const ready = lpStatEnsureModeReady('hth');

  if (!needsLoading) {
    _lpSchedulePage('hth', intervalMs);
    return;
  }

  _lpAuto.timer = setTimeout(() => lpStatAutoAdvance(), intervalMs);
  Promise.resolve(ready).then(() => {
    // 패널 자동 전환이 꺼져 있어도 페이지 넘김(statsAutoSwipe)만 켜져 있으면 _lpAutoStart()와 같이 페이지를 넘긴다.
    if (generation !== _lpAuto.generation || _lpStatCycle.mode !== 'hth') return;
    if (!_lpIsCycleAutoOn() && !_lpIsStatsAutoSwipeOn()) return;
    if (_lpAuto.timer) { clearTimeout(_lpAuto.timer); _lpAuto.timer = null; }
    _lpSchedulePage('hth', intervalMs);
  });
}

// ─── 자동 사이클 제어 ────────────────────────────────────────────────────────

/** 자동 사이클 타이머/fallback/이벤트 스크롤을 전부 정리(모드 전환·재시작 전 호출). */
function _lpAutoClear() {
  _lpAuto.generation++;
  if (_lpAuto.timer) { clearTimeout(_lpAuto.timer); _lpAuto.timer = null; }
  if (_lpAuto.fallback) { clearTimeout(_lpAuto.fallback); _lpAuto.fallback = null; }
  _lpAuto.listening = false;
  _lpStopEventsScroll();
}

/** 지금 진행 중인 자동 사이클 타이머/스크롤이 있는지(= _lpAutoStart를 다시 부르면
 *  안전하게 이어지는 게 아니라 처음부터 다시 시작해버리는 상태인지). */
function _lpAutoIsActive() {
  return !!(_lpAuto.timer || _lpAuto.fallback || _lpAuto.listening
    || _lpAuto.scrollRaf || _lpAuto.scrollTimer);
}

/** 현재 모드에 맞게 자동 사이클 타이머/리스너 셋업 */
function _lpAutoStart() {
  // 1) 이전 예약을 정리하고 자동 전환 설정·일시정지·가용 모드를 검사한다.
  _lpAutoClear();
  const pinned = _lpStatCycle.paused;
  const mode = _lpStatCycle.mode;
  const paged = ['events','others','hth','fixtures','injuries'].includes(mode);
  if (!_lpIsCycleAutoOn() && !(paged && _lpIsStatsAutoSwipeOn())) return;
  if (pinned && !paged) return;
  const modes = pinned || !_lpIsCycleAutoOn() ? [mode] : _lpAutoCycleModes();
  if (!modes.length) return;
  // 현재 모드가 (체크 해제 등으로) 자동 전환 대상에서 빠져 있으면, 빈/제외된 패널을 잠깐이라도
  // 보여주지 않도록 즉시 첫 허용 모드로 전환한다. lpStatUpdateVisibility()가 화면 갱신 후
  // 다시 _lpAutoStart()를 불러 정상 스케줄을 잡으므로 여기서는 그대로 리턴.
  // 버튼으로 직접 고른 패널은 자동 전환 대상이 아니어도 한 차례 보여 준 뒤 다음 패널로 넘긴다.
  if (_lpStatCycle.manual === mode && !modes.includes(mode)) modes.push(mode);
  if (!modes.includes(_lpStatCycle.mode)) {
    _lpStatCycle.mode = modes[0];
    lpStatUpdateVisibility();
    return;
  }
  if (modes.length < 2 && !['events','others','hth','injuries', 'fixtures'].includes(_lpStatCycle.mode)) return;

  const intervalMs = _lpGetIntervalMs();
  if (_lpPausedPages.has(mode) && !_lpAuto.pendingNewEventHoldMs) {
    lpStatEnsureModeReady(mode);
    if (modes.length>1) _lpAuto.timer = setTimeout(lpStatAutoAdvance,intervalMs);
    return;
  }

  // 2) 스탯은 페이지 순환 완료를 기다리고, 목록형 패널은 스크롤 또는 일반 대기로 전환을 예약한다.
  if (mode === 'stats') {
    const pages = _lpStatPageCount();
    if (pages <= 1 || !_lpIsStatsAutoSwipeOn()) {
      // 단일 페이지이거나 스탯 자동스와이프가 꺼진 경우도 현재 패널 기준 interval 후 전환
      _lpAuto.timer = setTimeout(() => lpStatAutoAdvance(), intervalMs);
    } else {
      // 다중 페이지 → statspanel:cycle-done 이벤트 대기 + safety fallback
      _lpAuto.listening = true;
      _lpAuto.fallback = setTimeout(() => {
        if (_lpAuto.listening) lpStatAutoAdvance();
      }, (intervalMs * stPageMaxStretch() * pages) + 500);
    }
  } else if (mode === 'events' || mode === 'others') {
    _lpSchedulePage(mode, intervalMs);
  } else if (mode === 'hth') {
    _lpStartHthPagesWhenReady(intervalMs);
  } else if (mode === 'fixtures') {
    // 이전 진입의 비동기 조회가 새 모드·간격의 타이머를 덮어쓰지 않게 한다.
    const generation = _lpAuto.generation;
    lpStatEnsureModeReady(mode).then(() => {
      if (generation === _lpAuto.generation && _lpStatCycle.mode === mode && !_lpAuto.timer) {
        _lpStartListScroll(intervalMs, mode);
      }
    });
  } else if (mode === 'injuries') {
    _lpStartListScroll(intervalMs, mode, 0, _lpInjuryScrollOptions(intervalMs));
  } else {
    // bench_home / bench_away(2열도 overflow인 경우) / match_info — 위→아래 자동 스크롤
    if (_lpModeUsesPanelAutoScroll(mode)) {
      _lpStartListScroll(intervalMs, mode);
    } else {
      _lpAuto.timer = setTimeout(() => lpStatAutoAdvance(), intervalMs);
    }
  }
}

/** 다음 모드로 전환하고 자동 사이클 재시작 */
function lpStatAutoAdvance() {
  if (_lpStatCycle.paused || !_lpIsCycleAutoOn()) return;
  if (_lpIsEditing()) {
    _lpAutoClear();
    _lpAuto.timer = setTimeout(lpStatAutoAdvance, LP_EDITING_RECHECK_MS);
    return;
  }
  window.evClearBigHeldGlow?.();
  _lpAutoClear();
  // 새 이벤트 표시가 끝나면 중단했던 패널로 복귀한다.
  const previous = _lpNewEventReturn;
  _lpPages.events.reverse = false;
  _lpNewEventReturn = null;
  if (previous && _lpAutoCycleModes().includes(previous.mode)) {
    _lpStatCycle.mode = previous.mode;
    _lpStatCycle.fixturesPage = previous.fixturesPage;
    lpStatUpdateVisibility();
    _lpEnsureModeReadyUnlessAutoHandled(previous.mode);
    return;
  }
  const nextMode = _lpNextCycleMode();
  if (!nextMode) return;
  if (nextMode === 'fixtures') _lpStatCycle.fixturesPage = 0;
  if (nextMode === 'others' && _lpCameraVisible()) window.OtherMatches?.restart();
  // 스탯 모드가 마지막 페이지까지 자동 스와이프된 뒤 다음 모드로 넘어간 것이므로,
  // 한 바퀴 돌아 다시 스탯 모드로 들어올 때는 첫 페이지부터 보여준다.
  if (nextMode === 'stats' && _lpStatCycle.mode !== 'stats') window.stResetAllPanelPages?.();
  _lpStatCycle.mode = nextMode;
  _lpStatCycle.manual = null;
  lpStatUpdateVisibility();
  _lpEnsureModeReadyUnlessAutoHandled(_lpStatCycle.mode);
  // lpStatUpdateVisibility 내에서 _lpAutoStart() 호출됨
}

// ─── 가용 모드 / 가시성 / 버튼 ───────────────────────────────────────────────

/**
 * 현재 데이터로 표시하거나 조회할 수 있는 패널을 수동 전환 순서대로 반환한다.
 * @param {boolean} independent 같이보기에서는 카메라의 미출전 패널 숨김 설정을 적용하지 않는다. 자동 순환 여부는 호출자가 결정한다.
 */
function lpStatAvailableModes(independent = false) {
  // stats도 다른 모드와 동일하게 "실제로 보여줄 데이터가 있을 때만" 포함시킨다.
  // 리그에 따라 API가 팀 스탯을 전혀 안 주는 경우(양 팀 전 항목 null) "데이터가 없다"만
  // 뜨는 빈 패널이 자동/수동 전환 목록에 남지 않도록 함. stHasStatsRows 로드 전(스크립트
  // 순서 문제 등)에는 안전하게 항상 포함(기존 동작 유지).
  const hasStats = typeof window.stHasStatsRows !== 'function'
    || window.stHasStatsRows(window._eventsLastData);
  const modes = hasStats ? ['stats'] : [];
  const hasEvents = Array.isArray(window._eventsLastData?.events)
    && window._eventsLastData.events.length > 0;
  // hthCanLoadForFixture는 "조회 가능(팀 ID 존재)"만 보고 실제 상대전적이 0건인 조합도
  // 통과시킨다 — stats와 동일하게 "실제로 보여줄 데이터가 있을 때만" 포함시키기 위해
  // hthHasMatchesForFixture(실제 표시할 과거 경기 존재 여부)도 함께 확인한다.
  const hasHth = typeof window.hthCanLoadForFixture === 'function'
    && window.hthCanLoadForFixture(window._eventsLastData)
    && (typeof window.hthHasMatchesForFixture !== 'function'
      || window.hthHasMatchesForFixture(window._eventsLastData));
  const hasBenchHome = !!(window._lpStatBenchData?.home);
  const hasBenchAway = !!(window._lpStatBenchData?.away);
  const hasMatchInfo = !!(window._lpStatMatchInfoAvailable);
  if (hasEvents) modes.push('events');
  // 같이보기는 자기 목록에 타구장 소식을 따로 넣는다(js/watch/panels.js).
  if (!independent && window.OtherMatches?.available()) modes.push('others');
  if (hasBenchHome) modes.push('bench_home');
  if (hasBenchAway) modes.push('bench_away');
  if (window._lpStatInjuryCount > 0) modes.push('injuries');
  if (hasHth) modes.push('hth');
  if (window.hthCanLoadForFixture?.(window._eventsLastData)) modes.push('fixtures');
  if (hasMatchInfo) modes.push('match_info');
  return modes;
}

/** 자동 전환(statCycleAuto) 순서 전용 설정 카테고리 매핑. */
const _STAT_CYCLE_AUTO_SETTING_KEY = {
  fixtures: 'statCycleModeTeamFixtures',
  stats: 'statCycleModeStats',
  events: 'statCycleModeEvents',
  others: 'statCycleModeOthers',
  hth: 'statCycleModeHth',
  bench_home: 'statCycleModeBenchHome',
  bench_away: 'statCycleModeBenchAway',
  match_info: 'statCycleModeMatchInfo',
  injuries: 'statCycleModeInjuries',
};

/** 자동 전환과 버튼 클릭은 켜 둔 패널만 순환하고, 마우스를 올려 여는 목록에는 모두 표시한다. */
function _lpAutoCycleModes(modes = lpStatAvailableModes()) {
  if (typeof getSetting !== 'function') return modes;
  return modes.filter(mode => getSetting(_STAT_CYCLE_AUTO_SETTING_KEY[mode]) !== 'off');
}
/** 목록에서 제외된 패널을 직접 열었을 때도 원래 순서에서 그다음으로 켜진 패널을 찾는다. */
function _lpNextCycleMode() {
  const order = lpStatAvailableModes();
  const enabled = _lpAutoCycleModes(order);
  const idx = order.indexOf(_lpStatCycle.mode);
  return [...order.slice(idx + 1), ...order.slice(0, Math.max(0, idx))].find(mode => enabled.includes(mode));
}
/**
 * lpStatEnsureModeReady(mode)를 호출하되, 자동 전환이 켜져 있을 때는 건너뛴다.
 * 자동 전환 ON이면 _lpAutoStart() -> _lpStartHthPagesWhenReady()가 이미 hth 데이터를
 * ensure하므로, 여기서 또 호출하면 applyHthPanel이 두 번 실행돼 hth-list DOM이
 * 스크롤 애니메이션 시작 직후 통째로 교체되어(스크롤 대상이 detach) "스크롤이 2번
 * 일어나는 것처럼" 보이는 버그가 있었다. 자동 전환 OFF일 때(수동 클릭)는
 * _lpAutoStart가 아무 것도 하지 않으므로 계속 직접 호출해야 한다.
 */
function _lpEnsureModeReadyUnlessAutoHandled(mode) {
  if (_lpIsCycleAutoOn()) return;
  lpStatEnsureModeReady(mode);
}

/** hth 모드로 전환될 때 데이터가 fresh하지 않으면 HTH 데이터를 미리 로드. */
function lpStatEnsureModeReady(mode) {
  if (mode === 'fixtures') return window.teamFixturesEnsure?.(window._eventsLastData, _lpStatCycle.fixturesPage) || Promise.resolve();

  if (mode !== 'hth' || typeof window.hthEnsureLoadedForFixture !== 'function') return Promise.resolve(null);
  const needsLoading = !(typeof window.hthCurrentDataIsFresh === 'function'
    && window.hthCurrentDataIsFresh(window._eventsLastData));
  return window.hthEnsureLoadedForFixture(window._eventsLastData, { renderLoading: needsLoading })
    .catch(err => {
      console.warn('HTH fetch failed:', err);
      return null;
    });
}
/** 가용 모드에 맞춰 패널과 전환 버튼을 갱신한다. 실행 중인 자동 스크롤·타이머는 다시 시작하지 않는다. */
function lpStatUpdateVisibility() {
  // 1) 데이터가 사라진 모드에 머물지 않도록 첫 가용 모드로 보정한다.
  const available = lpStatAvailableModes();
  // 'stats'가 available에 없을 수 있다(리그가 팀 스탯을 안 주는 경우) — 그때 무조건 'stats'로
  // 되돌리면 실제로 보여줄 데이터가 없는 모드로 고정돼 모든 패널이 숨어버린다. available이
  // 비어있지 않으면 그 중 첫 번째로, 완전히 비어있을 때만(모든 패널이 데이터 없음) 'stats'로.
  if (!available.includes(_lpStatCycle.mode)) {
    _lpStatCycle.mode = available.length ? available[0] : 'stats';
  }
  const mode = _lpStatCycle.mode;

  document.querySelectorAll('.lp-stat .panel-support-link').forEach(link => {
    link.hidden = !['stats', 'match_info', 'hth', 'fixtures'].includes(mode);
  });

  document.querySelectorAll('.lp-stat [data-team-fixtures-panel]').forEach(el => {
    el.style.display = mode === 'fixtures' ? '' : 'none';
  });

  // 2) 선택된 패널만 표시하고, 표시 후 치수 측정이 필요한 패널은 다음 프레임에 보정한다.
  document.querySelectorAll('.lp-stat [data-stat-panel]').forEach(el => {
    el.style.display = mode === 'stats' ? '' : 'none';
  });
  if (mode === 'stats') window.stRerenderActivePanels?.();
  document.querySelectorAll('.lp-stat [data-hth-panel]').forEach(el => {
    el.style.display = mode === 'hth' ? '' : 'none';
    if (mode === 'hth') window.hthScheduleMetaWrap?.();
  });
  document.querySelectorAll('.lp-stat [data-events-panel]').forEach(el => {
    el.style.display = mode === 'events' ? '' : 'none';
    if (mode === 'events') requestAnimationFrame(() => window.evRefitPanelRows?.(el));
  });
  document.querySelectorAll('.lp-stat [data-other-matches-panel]').forEach(el => {
    el.style.display = mode === 'others' ? '' : 'none';
  });
  if (mode === 'others') window.OtherMatches?.render();
  document.querySelectorAll('.lp-stat [data-bench-home-panel]').forEach(el => {
    el.style.display = mode === 'bench_home' ? '' : 'none';
    if (mode === 'bench_home') requestAnimationFrame(() => window.lpBenchCycleRebalance?.(el));
  });
  document.querySelectorAll('.lp-stat [data-bench-away-panel]').forEach(el => {
    el.style.display = mode === 'bench_away' ? '' : 'none';
    if (mode === 'bench_away') requestAnimationFrame(() => window.lpBenchCycleRebalance?.(el));
  });
  document.querySelectorAll('.lp-stat [data-match-info-panel]').forEach(el => {
    el.style.display = mode === 'match_info' ? '' : 'none';
  });
  document.querySelectorAll('.lp-stat [data-injury-cycle-panel]').forEach(el => {
    el.style.display = mode === 'injuries' ? '' : 'none';
    if (mode === 'injuries') { _lpLayoutInjuries(); queueFitInjuryReasons(el); }
  });
  document.querySelectorAll('.lp-stat [data-scoreaxis-standings-panel]').forEach(el => {
    el.style.display = 'none';
    el.dataset.scoreaxisRenderKey = '';
    el.replaceChildren();
  });
  window.scoreaxisStandingsUpdatePopupButton?.();

  // 3) 버튼 표시를 맞춘 뒤 실행 중인 작업이 없을 때만 자동 전환을 시작한다.
  if (_lpPages[mode]) _lpRenderPages(mode);
  lpStatUpdateBtn();
  lpStatUpdatePauseBtn();
  lpStatUpdateBenchEditBtn();
  // lpStatUpdateVisibility()는 실제 모드 전환뿐 아니라, applyStatsPanel/renderBenchCyclePanels
  // 등에서 매 폴링(진행 중 경기 15초 간격)마다도 호출된다. 이미 스크롤/타이머가 진행 중인데
  // 매번 _lpAutoStart()를 부르면 _lpAutoClear()가 진행 중인 애니메이션을 끊고 처음부터
  // 다시 시작시켜, 상대전적처럼 dwell 시간이 긴 패널이 끝까지 재생되지 못하고 계속
  // "처음부터 다시 재생"되는 것처럼 보이는 버그가 있었다. 진짜 모드 전환 경로
  // (lpStatAutoAdvance/lpStatCycleNext/lpStatReset/lpStatPrepareForNewEvent)는 전부
  // lpStatUpdateVisibility() 호출 전에 _lpAutoClear()를 먼저 부르므로, 이미 아무 것도
  // 진행 중이지 않을 때만 _lpAutoStart()를 실행해도 새 모드 전환은 그대로 즉시 반영된다.
  if (!_lpAutoIsActive()) _lpAutoStart();
}
/** 전환 가능한 패널이 둘 이상이면 사이클 버튼을 표시하고 현재 모드의 아이콘·제목·자동 상태를 반영한다. */
function lpStatUpdateBtn() {
  const available = lpStatAvailableModes();
  const canCycle = available.length > 1;
  const autoOn = _lpIsCycleAutoOn();
  document.querySelectorAll('.lp-stat-cycle-btn').forEach(btn => {
    btn.style.display = canCycle ? '' : 'none';
    if (canCycle) {
      const icon = _STAT_CYCLE_ICONS[_lpStatCycle.mode] || _STAT_CYCLE_ICONS.stats;
      const label = _STAT_CYCLE_LABELS[_lpStatCycle.mode] || '스탯';
      btn.innerHTML = icon;
      btn.title = label + (autoOn ? ' (자동 전환 중)' : '');
      btn.classList.toggle('is-auto', autoOn);
      if (!btn.dataset.hoverModesBound) {
        btn.dataset.hoverModesBound = '1';
        let hoverTimer;
        const cancelHover = () => { clearTimeout(hoverTimer); };
        btn.addEventListener('pointerenter', () => {
          cancelHover();
          hoverTimer = setTimeout(() => {
            if (btn.isConnected && btn.matches(':hover')) lpStatShowModeChoices(btn);
          }, 500);
        });
        btn.addEventListener('pointerleave', cancelHover);
        btn.addEventListener('pointerdown', cancelHover);
        btn.addEventListener('click', cancelHover);
      }
    }
  });
}

/** 패널 바깥으로 잘리지 않도록 최상위 레이어에 배경 없는 전환 목록을 표시한다. */
function lpStatShowModeChoices(anchor) {
  anchor.setAttribute('aria-label', anchor.title || '패널 전환');
  anchor.title = '';
  document.querySelector('.lp-stat-mode-choices')?.remove();
  const menu = document.createElement('div');
  menu.className = 'lp-stat-mode-choices';
  menu.setAttribute('popover', 'manual');
  for (const mode of lpStatAvailableModes()) {
    const button = document.createElement('button');
    button.type = 'button';
    const icon = document.createElement('span');
    icon.className = 'lp-stat-mode-choice-icon';
    icon.innerHTML = _STAT_CYCLE_ICONS[mode] || _STAT_CYCLE_ICONS.stats;
    button.append(icon);
    const label = document.createElement('span');
    label.textContent = _STAT_CYCLE_LABELS[mode] || mode;
    button.append(label);
    button.addEventListener('click', () => {
      menu.remove();
      window.evClearBigHeldGlow?.();
      _lpPages.events.reverse = false;
      _lpNewEventReturn = null;
      _lpAuto.pendingNewEventHoldMs = null;
      _lpStatCycle.fixturesPage = 0;
      _lpAutoClear();
      if (mode === 'stats' && _lpStatCycle.mode !== 'stats') window.stResetAllPanelPages?.();
      _lpStatCycle.mode = _lpStatCycle.manual = mode;
      lpStatUpdateVisibility();
      _lpEnsureModeReadyUnlessAutoHandled(mode);
    });
    menu.append(button);
  }
  document.body.append(menu);
  menu.showPopover();
  const rect = anchor.getBoundingClientRect();
  const bounds = menu.getBoundingClientRect();
  // offsetWidth는 정수로 반올림되므로 긴 화면 좌표에 곱하면 수 px 오차가 누적된다.
  const measure = document.createElement('span');
  measure.style.cssText = 'position:absolute;width:100px;height:1px;pointer-events:none';
  menu.append(measure);
  const scale = measure.getBoundingClientRect().width / 100 || 1;
  measure.remove();
  menu.style.left = `${Math.max(0, Math.min(rect.left, innerWidth - bounds.width)) / scale}px`;
  menu.style.top = `${Math.max(0, rect.top - bounds.height) / scale}px`;
  const anchorIcon = anchor.querySelector('svg')?.getBoundingClientRect() || rect;
  const menuIcon = menu.querySelector('svg')?.getBoundingClientRect();
  if (menuIcon) {
    const shift = (anchorIcon.left + anchorIcon.width / 2) - (menuIcon.left + menuIcon.width / 2);
    menu.style.left = `${(menu.getBoundingClientRect().left + shift) / scale}px`;
  }
  menu.classList.add('is-open');
  let timer;
  const scheduleClose = () => { timer = setTimeout(() => menu.remove(), 180); };
  anchor.addEventListener('pointerleave', scheduleClose, { once: true });
  menu.addEventListener('pointerenter', () => clearTimeout(timer));
  menu.addEventListener('pointerleave', scheduleClose);
  menu.addEventListener('keydown', event => { if (event.key === 'Escape') menu.remove(); });
}

/** 자동 전환(statCycleAuto) ON일 때만 보이는 일시정지 버튼 상태 갱신. */
function lpStatUpdatePauseBtn() {
  const canCycle = lpStatAvailableModes().length > 1;
  const show = _lpIsCycleAutoOn() && canCycle;
  document.querySelectorAll('.lp-stat-pause-btn').forEach(btn => {
    btn.style.display = show ? '' : 'none';
    btn.closest('.lp-stat')?.classList.toggle('has-pause-btn', show);
    if (!show) return;
    btn.innerHTML = _lpStatCycle.paused ? _STAT_PAUSE_ICONS.play : _STAT_PAUSE_ICONS.pause;
    btn.title = _lpStatCycle.paused ? '패널 전환 재개' : '패널 전환 일시정지';
    btn.classList.toggle('is-paused', _lpStatCycle.paused);
  });
}

/**
 * 교체 명단 입력 버튼 — 홈/원정 교체 명단 모드(bench_home/bench_away)에서만 표시. 캠 작음에만 있던
 * 수동 입력("홈/원정 입력")을 캠 큼에서도 열 수 있게 일시정지 버튼 왼쪽에 아이콘으로 둔다
 * (일시정지 버튼이 없으면 그 자리). 위치 보정은 .lp-stat.has-pause-btn CSS가 처리.
 */
function lpStatUpdateBenchEditBtn() {
  const mode = _lpStatCycle.mode;
  const side = mode === 'bench_home' ? 'home' : mode === 'bench_away' ? 'away' : null;
  document.querySelectorAll('.lp-stat-bench-edit-btn').forEach(btn => {
    btn.style.display = side ? '' : 'none';
    btn.closest('.lp-stat')?.classList.toggle('has-bench-edit-btn', !!side);
    if (!side) return;
    btn.dataset.side = side;
    btn.innerHTML = _STAT_BENCH_EDIT_ICON;
    btn.title = side === 'home' ? '홈 교체 명단 입력' : '원정 교체 명단 입력';
  });
}

/** 교체 명단 입력 버튼 클릭 — 캠 작음 "홈/원정 입력" 버튼과 같은 경로(새 창 설정이면 별도 창). */
function lpStatOpenBenchEdit(event) {
  const side = event.currentTarget?.dataset.side;
  if (!side) return;
  if (typeof popoutModeEnabled === 'function' && popoutModeEnabled()) {
    window.Popout.open('manual', { kind: 'bench', side });
  } else if (typeof openRosterFromPanel === 'function') {
    // 같은 버튼도 지난 경기 후보, 오늘 직접 입력한 후보, 공식 후보에 따라 편집 범위가 다르다.
    // 표시 패널이 순환하더라도 클릭한 팀과 벤치 진입점만 전달해 피치와 같은 규칙을 적용한다.
    openRosterFromPanel('bench', side);
  }
}

/** 일시정지 버튼 클릭 — paused 토글 후 타이머 정리/재시작. */
function lpStatTogglePause() {
  window.evClearBigHeldGlow?.();
  _lpPages.events.reverse = false;
  _lpNewEventReturn = null;
  _lpAuto.pendingNewEventHoldMs = null;
  _lpSetCyclePaused(!_lpStatCycle.paused);
  _lpAutoStart();
  lpStatUpdatePauseBtn();
}

// ─── 공개 API ─────────────────────────────────────────────────────────────────

/** 수동으로 다음 가용 패널로 전환한다. 기존 자동 작업을 정리하고 새 모드의 데이터와 순환을 준비한다. */
function lpStatCycleNext() {
  document.querySelector('.lp-stat-mode-choices')?.remove();
  const nextMode = _lpNextCycleMode();
  if (!nextMode) return;
  window.evClearBigHeldGlow?.();
  _lpPages.events.reverse = false;
  _lpNewEventReturn = null;
  _lpAuto.pendingNewEventHoldMs = null;
  _lpStatCycle.fixturesPage = 0;
  // 수동 클릭 시 자동 타이머 초기화 후 수동 전환
  _lpAutoClear();
  if (nextMode === 'stats' && _lpStatCycle.mode !== 'stats') window.stResetAllPanelPages?.();
  _lpStatCycle.mode = _lpStatCycle.manual = nextMode;
  lpStatUpdateVisibility();
  _lpEnsureModeReadyUnlessAutoHandled(_lpStatCycle.mode);
}

/** 경기 전환 시 자동 작업·일시정지·벤치 데이터를 초기화하고 스탯을 우선으로 가용 패널을 표시한다. */
function lpStatReset() {
  _lpPausedPages.clear();
  _lpInjuries.index = 0;
  // 경기가 바뀌면 이전 경기의 페이지와 스크롤 위치를 이어 가지 않는다.
  for (const state of Object.values(_lpPages)) Object.assign(state, { index: 0, renderedIndex: null, reverse: false });
  window.evClearBigHeldGlow?.();
  _lpNewEventReturn = null;
  _lpAuto.pendingNewEventHoldMs = null;
  _lpStatCycle.fixturesPage = 0;
  _lpAutoClear();
  _lpStatCycle.mode = 'stats';
  _lpSetCyclePaused(false);
  window._lpStatBenchData = null;
  lpStatUpdateVisibility();
}

/**
 * 새 이벤트가 로드됐을 때(fixture.js) 호출하는 2단계 인터럽트 — Phase 1.
 * applyEventsPanel이 새 row를 렌더하기 *전에* 먼저 이벤트 패널을 보이는 상태로 전환해둔다.
 * applyEventsPanel의 삽입 애니메이션(opacity/transform transition)은 실제로 화면에 그려지고
 * 있는 요소에서만 재생되므로, 컨테이너가 display:none인 채로 렌더되면 애니메이션이 스킵된
 * 것처럼(순간 이동) 보인다 — 그래서 렌더 전에 미리 보이게 만들어야 한다.
 * 호출자는 반환값이 true일 때만 이어서 lpStatResumeAfterNewEventRendered()를 호출해야 한다
 * 이미 이벤트를 읽는 중에도 새 행으로 돌아가지만, 기존 복귀 대상은 유지한다.
 */
function lpStatPrepareForNewEvent() {
  if (!_lpIsCycleAutoOn() || _lpStatCycle.paused) return false;
  if (!_lpAutoCycleModes().includes('events')) return false;
  _lpPages.events.index = 0;
  // 새 이벤트를 보여 주려고 돌아오는 것이므로 맨 위(최신 행)부터 보여 준다.
  _lpPages.events.renderedIndex = null;
  if (_lpStatCycle.mode !== 'events') _lpNewEventReturn = { mode: _lpStatCycle.mode, fixturesPage: _lpStatCycle.fixturesPage };
  _lpAutoClear();
  _lpStatCycle.mode = 'events';
  lpStatUpdateVisibility();
  return true;
}

/** 새 행을 맨 위에서 5초간 보여준 뒤 과거 페이지부터 순환을 재개한다. */
function lpStatResumeAfterNewEventRendered() {
  if (!_lpIsCycleAutoOn() || _lpStatCycle.paused) return;
  if (_lpStatCycle.mode !== 'events') return;
  _lpAutoClear();
  _lpPages.events.index = 0;
  _lpPages.events.reverse = true;
  _lpAuto.pendingNewEventHoldMs = window.STATS_CONFIG?.newEventHoldMs || 5000;
  _lpAutoStart();
}

// ─── 이벤트 리스너 ────────────────────────────────────────────────────────────

/**
 * 목록 렌더 완료 이벤트를 받아 진행 중인 자동스크롤을 새 DOM 요소로 연결한다.
 *
 * 같은 모드의 큰 레이아웃 패널에서만 동작한다. 현재 요소를 그대로 쓴 렌더나 이미
 * 종료된 스크롤에는 관여하지 않으며, 작은 레이아웃의 독립 스크롤에도 영향을 주지 않는다.
 * 분리된 이전 목록은 scrollTop이 0으로 바뀔 수 있으므로 마지막 프로그램 이동값을 우선
 * 사용한다. 기존 사용자 조작 리스너를 제거하고 새 요소의 위치와 리스너만 교체해,
 * rAF가 계산 중인 경과 시간과 시작/종료 대기 타이머는 그대로 이어간다.
 *
 * @param {Event} event events, hth 또는 bench 패널에서 동기적으로 발생한 렌더 완료 이벤트.
 * @param {string} mode 렌더된 목록이 속한 패널 모드.
 * @returns {void}
 */
function _lpRebindPanelScroll(event, mode) {
  if (_lpStatCycle.mode !== mode || !_lpAuto.scrollEl
    || !event.target?.closest?.('.lp-stat')) return;
  const next = _lpEventsScrollEl(mode);
  if (!next || next === _lpAuto.scrollEl) return;
  const top = _lpAuto.scrollExpectedTop ?? _lpAuto.scrollEl.scrollTop;
  _lpClearEventsScrollListeners();
  _lpAuto.scrollEl = next;
  _lpSetEventsScrollTop(next, top);
  _lpBindEventsScrollInterruption(next);
}
for (const mode of ['events','others','hth']) {
  document.addEventListener(mode+'-panel:rendered', event => {
    if (event.target.closest('.lp-stat') && _lpStatCycle.mode === mode) _lpRenderPages(mode);
  });
}
document.addEventListener('bench-panel:rendered', event => {
  const mode = event.target?.hasAttribute?.('data-bench-home-panel') ? 'bench_home' : 'bench_away';
  _lpRebindPanelScroll(event, mode);
});

// stats 패널이 마지막 페이지 자동 스와이프 후 발생시키는 이벤트
document.addEventListener('statspanel:cycle-done', event => {
  const fromBigStatPanel = typeof event.target?.closest === 'function'
    && !!event.target.closest('.lp-stat');
  if (!fromBigStatPanel) return;
  if (_lpAuto.listening && _lpStatCycle.mode === 'stats') {
    lpStatAutoAdvance();
  }
});

// 자동 사이클 설정 변경 시 즉시 반영 (자동 전환 on/off, 간격, per-패널 표시 체크박스)
document.addEventListener('settings:change', e => {
  const cat = e.detail?.category;
  const isModeToggle = !!cat && Object.values(_STAT_CYCLE_AUTO_SETTING_KEY).includes(cat);
  if (cat === 'statCycleAuto' || cat === 'statsAutoSwipe' || cat === 'statsAutoSwipeSec' || isModeToggle) {
    window.evClearBigHeldGlow?.();
    _lpPages.events.reverse = false;
    _lpNewEventReturn = null;
    _lpAuto.pendingNewEventHoldMs = null;
    if (cat === 'statCycleAuto') _lpSetCyclePaused(false);
    _lpStatCycle.manual = null;
    _lpAutoClear();
    lpStatUpdateVisibility();
    lpStatUpdateBtn();
    lpStatUpdatePauseBtn();
  }
});

// window 노출
window.lpStatInjuryContentChanged = () => {
  if (_lpStatCycle.mode === 'injuries') _lpAutoClear();
  lpStatUpdateVisibility();
};
/** container 안의 목록이 자동 스크롤 중일 때만 사용자 스크롤과 같은 방식으로 자동 스크롤을 멈춘다. */
window.lpStatCancelPanelScrollByUser = container => {
  if (_lpAuto.scrollEl && container?.contains?.(_lpAuto.scrollEl)) _lpCancelEventsScrollByUser();
};
window.lpStatCycleNext = lpStatCycleNext;
/** 타구장 소식 목록에서 경기를 골랐을 때 그 경기의 첫 페이지부터 다시 시간을 잰다(other-matches-panel.js). */
window.lpStatOtherMatchPicked = () => {
  if (_lpStatCycle.mode === 'others') _lpSelectPage('others', 0);
  if (window._hthState?.mode === 'others') _lpSelectPage(_LP_SMALL_PREFIX + 'others', 0);
};
window.lpStatShowTeamFixturesPage = index => {
  _lpAutoClear();
  _lpStatCycle.mode = 'fixtures';
  _lpStatCycle.fixturesPage = Math.min(Math.max(0, Number(index) || 0), (window.teamFixturesPageCount?.() || 2) - 1);
  lpStatUpdateVisibility();
  _lpEnsureModeReadyUnlessAutoHandled(_lpStatCycle.mode);
};
window.lpStatReset = lpStatReset;
window.lpStatPrepareForNewEvent = lpStatPrepareForNewEvent;
window.lpStatResumeAfterNewEventRendered = lpStatResumeAfterNewEventRendered;
window.lpStatUpdateBtn = lpStatUpdateBtn;
window.lpStatUpdatePauseBtn = lpStatUpdatePauseBtn;
window.lpStatTogglePause = lpStatTogglePause;
window.lpStatUpdateVisibility = lpStatUpdateVisibility;
window.lpStatAutoAdvance = lpStatAutoAdvance;
// stRerenderActivePanels가 스탯 패널을 페이지 1로 리셋할 때 fallback 타이머도 같이 리셋.
// stats 모드 + 자동 전환 ON일 때만 동작 (다른 모드의 스크롤 애니메이션은 건드리지 않음).
window.lpStatAutoRestart = function lpStatAutoRestart() {
  if (_lpIsCycleAutoOn() && !_lpStatCycle.paused && _lpStatCycle.mode === 'stats') {
    _lpAutoStart();
  }
};

// 작은 레이아웃의 두 명단은 서로 다른 길이와 스크롤 위치를 가질 수 있다.
// rAF 예약은 하나만 사용하지만 주기 시작 시각, 재개 위치, 경기 ID는 목록별 WeakMap에 둔다.
// 큰 레이아웃의 _lpAuto와 분리해 한쪽 명단의 조작이 다른 쪽의 진행 시간을 초기화하지 않으며,
// 제거된 DOM을 상태 저장소가 계속 붙잡지 않도록 일반 Map 대신 WeakMap을 사용한다.
let _lpSmallBenchRaf = null;
let _lpSmallBenchStates = new WeakMap();
const LP_BENCH_SCROLL_PX_PER_SECOND = 40;
/**
 * 작은 레이아웃의 홈/원정 교체명단 자동스크롤 예약을 현재 화면과 설정에 맞춘다.
 *
 * 자동 전환이 켜진 작은 레이아웃에서만 단일 rAF 루프를 유지한다. 설정이나 페이지가
 * 바뀌어 재호출되면 기존 예약을 먼저 정리하며, 조건이 해제되면 목록별 진행 상태도 비운다.
 * 표시 중 같은 조건으로 재호출된 경우에는 상태를 유지해 진행 중인 위치를 이어간다.
 *
 * 각 목록은 시작 대기, 아래로 이동, 끝 대기 순서로 반복한다. 이동 시간은 기본 간격의
 * 65%와 남은 거리를 40px/s로 이동하는 시간 중 긴 쪽을 사용해 긴 명단이 너무 빨리
 * 지나가지 않게 한다. 같은 경기의 명단 갱신은 주기를 유지하고, 경기 ID 변경만 새로 시작한다.
 *
 * @returns {void}
 */
function _lpSyncSmallBenchScroll() {
  if (_lpSmallBenchRaf) cancelAnimationFrame(_lpSmallBenchRaf);
  _lpSmallBenchRaf = null;
  if (!_lpIsCycleAutoOn() || !document.querySelector('#page-main-small.active')) {
    _lpSmallBenchStates = new WeakMap();
    return;
  }
  const tick = now => {
    const interval = _lpGetIntervalMs();
    document.querySelectorAll('#benchPanel .dp-list').forEach(list => {
      if (!list.getClientRects().length || list.clientHeight <= 0) return;
      const max = Math.max(0, list.scrollHeight - list.clientHeight);
      if (max <= 1) { _lpSmallBenchStates.delete(list); return; }
      let state = _lpSmallBenchStates.get(list);
      if (!state) {
        state = { start: now, from: 0, fixture: list.dataset.scrollFixture };
        _lpSmallBenchStates.set(list, state);
      }
      const fixture = list.dataset.scrollFixture;
      // renderBenchPanel()이 목록을 채울 때 기록한 경기 ID로 폴링과 경기 변경을 구분한다.
      // DOM 요소가 재사용됐다는 이유만으로 이전 경기의 주기까지 넘겨서는 안 된다.
      if (fixture !== state.fixture) {
        Object.assign(state, { start: now, from: 0, fixture });
      }
      const hold = interval * LP_PANEL_SCROLL_START_HOLD_RATIO;
      const travel = Math.max(interval * LP_PANEL_SCROLL_DURATION_RATIO,
        (max - state.from) / LP_BENCH_SCROLL_PX_PER_SECOND * 1000);
      const endHold = interval * (1 - LP_PANEL_SCROLL_START_HOLD_RATIO - LP_PANEL_SCROLL_DURATION_RATIO);
      const elapsed = now - state.start;
      // 직접 조작한 목록은 start를 미래로 옮겨 둔다. 대기 중에도 실제 위치를 계속 읽어
      // 휠의 기본 동작, 터치 관성, 스크롤바 드래그가 끝난 위치에서 자연스럽게 재개한다.
      if (elapsed < 0) { state.from = list.scrollTop; return; }
      const progress = Math.max(0, Math.min(1, (elapsed - hold) / travel));
      list.scrollTop = state.from + (max - state.from) * progress;
      // 아래쪽의 마지막 선수까지 보여준 뒤 끝 대기를 마친 경우에만 맨 위의 새 주기로
      // 돌아간다. 목록 갱신이나 크기 재측정만으로 이 주기 시작 시각을 바꾸지 않는다.
      if (elapsed >= hold + travel + endHold) Object.assign(state, { start: now, from: 0 });
    });
    _lpSmallBenchRaf = requestAnimationFrame(tick);
  };
  _lpSmallBenchRaf = requestAnimationFrame(tick);
}

document.addEventListener('page:activated', _lpSyncSmallBenchScroll);
document.addEventListener('settings:change', event => {
  if (['statCycleAuto', 'statsAutoSwipeSec'].includes(event.detail?.category)) _lpSyncSmallBenchScroll();
});

document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('#benchPanel .dp-list').forEach(list => {
    // 클릭이나 스크롤과 관계없는 키 입력은 선수 메뉴 등의 기존 동작으로 남긴다.
    // 스크롤 조작만 감지해 해당 목록을 기본 간격만큼 쉬게 하고, 브라우저의 기본
    // 휠/터치 동작은 막지 않는다. 다른 팀 목록의 상태는 변경하지 않는다.
    const interrupt = event => {
      if (event.type === 'keydown' && !_LP_SCROLL_KEYS.has(event.key)) return;
      if (event.type === 'pointerdown' && !_lpPointerLooksLikeScrollbarDrag(event, list)) return;
      const state = _lpSmallBenchStates.get(list);
      if (state) {
        state.start = performance.now() + _lpGetIntervalMs();
        // wheel/touch 기본 동작이 반영된 실제 위치는 다음 프레임에 읽는다.
        requestAnimationFrame(() => { state.from = list.scrollTop; });
      }
    };
    for (const type of ['wheel', 'touchstart', 'touchmove', 'pointerdown', 'keydown']) {
      list.addEventListener(type, interrupt, { passive: true });
    }
  });
  _lpSyncSmallBenchScroll();
  document.querySelectorAll('.lp-stat-cycle-btn').forEach(btn => {
    btn.addEventListener('click', lpStatCycleNext);
  });
  document.querySelectorAll('.lp-stat-pause-btn').forEach(btn => {
    btn.addEventListener('click', lpStatTogglePause);
  });
  document.querySelectorAll('.lp-stat-bench-edit-btn').forEach(btn => {
    btn.addEventListener('click', lpStatOpenBenchEdit);
  });
  lpStatUpdateBtn();
  lpStatUpdatePauseBtn();
});
