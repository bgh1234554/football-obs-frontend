/**
 * [경기 스탯: 가용 높이별 페이지와 팀 비교 막대]
 * STATS_CONFIG의 표시 순서/라벨로 홈·원정 스탯을 비교하고 카메라별 독립 페이지 상태를 관리한다.
 *
 * 처리 흐름:
 *  1. 최신 경기 데이터를 보관하고 활성 화면의 가용 공간이 확정된 뒤 렌더를 예약한다.
 *  2. 현재 글자 크기/패널 높이에 맞는 페이지 항목 수를 구하고 표시할 스탯을 나눈다.
 *  3. 원본 값을 숫자/표시 문자열로 해석해 막대 비율과 큰 값 강조를 계산한다.
 *  4. 현재 페이지와 자동 넘김 상태를 패널별로 유지하고 한 순환이 끝나면 바깥 패널 순환에 알린다.
 *  5. 설정/화면 크기 변경은 활성 패널만 다시 맞춘다. 레이아웃 전환 중이면 완료를 기다린다.
 *
 * 값이 없는 것과 실제 0은 다르다. 표시 문자열과 수치 비교를 분리하고, 팀 색상은 얇은 막대에서
 * 구분 가능한지 별도 기준으로 검사한다. 숨은 패널의 이전 치수로 페이지 수를 확정하지 않는다.
 */
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// [경기 스탯 패널]
// fixture.teamStats(홈/원정)를 STATS_CONFIG.order 순서대로 페이지네이션해서 표시.
// 캠 큼(lp-stat)·캠 작음(lp-stat-s) 두 패널에 동일 데이터, 독립적인 페이지 상태로 렌더.
//
// 한 row 구조:
//   ┌──────────────────────────────────────────────┐
//   │   {homeVal}      {제목 가운데}      {awayVal} │
//   │ ━━━━━━━━━ {homeBar%} | {awayBar%} ━━━━━━━━━━ │
//   └──────────────────────────────────────────────┘
//   더 큰 값 쪽은 팀 컬러 원으로 강조 (homeBg/awayBg). 0:0이거나 동률은 강조 X.
//
// 페이지네이션:
//   - 항목 9개씩(기본 높이). 페이지 < 2면 컨트롤 숨김.
//   - 좌우 화살표 버튼 + 점(dot) 인디케이터.
//   - 자동 스와이프 토글 ON일 때 STATS_CONFIG.autoSwipeIntervalMs 간격으로 자동 전환.
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

// 패널별 상태(페이지 인덱스, 자동 스와이프 타이머) 보관 — 두 패널 독립.
// WeakMap을 쓰는 이유: panel DOM이 사라지면 state도 자동 GC.
const statsPanelStates = new WeakMap();
// 마지막 fixture 데이터 캐시 — settings 변경 / page 활성화 / resize 이벤트에서 재렌더 시 사용.
let statsLastFixtureData = null;
// 인접한 얇은 막대는 넓은 팀 색상 영역보다 더 뚜렷하게 구분해야 한다.
const ST_BAR_SIMILAR_DELTA_E = 25;
/**
 * 현재 활성 페이지(.page.active) 안의 stat 패널만 재렌더.
 * page activated / window resize / settings 변경 시 호출 — 비활성 페이지의 패널은 다음 활성화 시 자연 갱신.
 */
let statsActiveRenderRaf = 0;
let statsLayoutTransitionWait = null;
/**
 * 보드와 자식 요소에서 통계 패널의 가용 공간을 바꿀 수 있는 CSS 전환을 찾는다.
 * 높이·폭·여백·글자 크기·flex·gap 전환을 대상으로 하며 색상이나 투명도만의 변화는 제외한다.
 * 색상 전환까지 기다리면 크기가 이미 확정된 통계 갱신도 불필요하게 늦어지기 때문이다.
 * 키프레임 애니메이션처럼 transitionProperty가 없는 항목은 대상에 포함하지 않는다.
 *
 * @returns {Animation[]} 현재 진행 중인 크기 관련 전환. 보드가 없으면 빈 배열.
 */
function stGetBoardLayoutTransitions() {
  return [...document.querySelectorAll('#boardStageWrap .fsm-board')].flatMap(board => board.getAnimations({ subtree: true }))
    .filter(animation => ['running', 'pending'].includes(animation.playState)
      && /^(height|width|min-height|max-height|min-width|max-width|padding.*|margin.*|font-size|line-height|flex.*|gap|row-gap|column-gap)$/.test(animation.transitionProperty || ''));
}
/**
 * 최신 경기 데이터로 현재 활성 페이지에서 실제 표시 중인 통계 패널의 갱신을 예약한다.
 * 같은 프레임의 리사이즈·페이지 활성화 요청은 하나의 rAF로 합친다.
 * 보드 크기가 전환 중이면 완료 또는 취소를 기다린 뒤 다시 검사해 중간 높이마다
 * 행 수를 측정하지 않는다. 대기 중 새 테마 전환이 시작돼도 다음 검사에서 처리한다.
 * 실행 시점의 활성 페이지와 최신 데이터를 사용하므로 이전 페이지·경기 정보를 붙잡지 않는다.
 *
 * @returns {void} 데이터가 없거나 이미 예약·대기 중이면 추가 작업 없이 반환한다.
 */
function stRerenderActivePanels() {
  if (statsLastFixtureData == null) return;
  // 높이 보정·모드 전환·경기 적용이 같은 프레임에 요청한 재렌더는 한 번으로 합친다.
  // 실행 시점의 활성 페이지와 최신 데이터를 사용하므로 중간 상태를 다시 그리지 않는다.
  if (statsActiveRenderRaf || statsLayoutTransitionWait) return;
  statsActiveRenderRaf = requestAnimationFrame(() => {
    statsActiveRenderRaf = 0;
    if (statsLastFixtureData == null) return;
    // 테마 높이가 변하는 동안의 중간 크기로 매 프레임 다시 측정하지 않는다.
    // 취소된 전환도 기다림을 해제하며, 새 전환은 다음 실행에서 다시 확인한다.
    const transitions = stGetBoardLayoutTransitions();
    if (transitions.length) {
      const wait = Promise.allSettled(transitions.map(animation => animation.finished));
      statsLayoutTransitionWait = wait;
      wait.then(() => {
        if (statsLayoutTransitionWait !== wait) return;
        statsLayoutTransitionWait = null;
        stRerenderActivePanels();
      });
      return;
    }
    const panels = Array.from(document.querySelectorAll('.page.active [data-stat-panel]'))
      .filter(panel => getComputedStyle(panel).display !== 'none' && panel.getClientRects().length > 0);
    panels.forEach(panel => stRenderPanel(panel, statsLastFixtureData));
  });
}

/** API 응답의 색상이 #으로 시작 안 할 수 있어 정규화. "1d4ed8" → "#1d4ed8". */
function stEnsureHashColor(c) {
  if (!c) return null;
  const s = String(c).trim();
  if (!s) return null;
  if (s.startsWith('#') || s.startsWith('rgb') || s.startsWith('hsl')) return s;
  if (/^[0-9a-fA-F]{3,8}$/.test(s)) return '#' + s;
  return s;
}

/** HEX/RGB/HSL 등 CSS 표시 색상 → {r,g,b}. 실패 시 null. */
function stHexToRgb(hex) {
  if (!hex || typeof hex !== 'string') return null;
  if (typeof parseAnyColor === 'function') {
    const parsed = parseAnyColor(hex);
    if (parsed) return parsed;
  }
  const m = hex.trim().replace('#', '');
  if (/^[0-9a-fA-F]{6}$/.test(m)) {
    return { r: parseInt(m.slice(0, 2), 16), g: parseInt(m.slice(2, 4), 16), b: parseInt(m.slice(4, 6), 16) };
  }
  if (/^[0-9a-fA-F]{3}$/.test(m)) {
    return { r: parseInt(m[0] + m[0], 16), g: parseInt(m[1] + m[1], 16), b: parseInt(m[2] + m[2], 16) };
  }
  // 브라우저가 지원하는 다른 CSS 색상(HSL, 색상 이름 등)을 정규화한다.
  if (typeof document !== 'undefined' && CSS.supports('color', hex)) {
    const context = document.createElement('canvas').getContext('2d');
    context.fillStyle = hex;
    context.fillRect(0, 0, 1, 1);
    const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
    return { r, g, b };
  }
  return null;
}

/** 두 색의 RGB 거리(0~441). 70 이하면 시각적으로 거의 비슷 → 구분선 필요. */
function stColorDistance(a, b) {
  if (!a || !b) return Infinity;
  const dr = a.r - b.r, dg = a.g - b.g, db = a.b - b.b;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

/** RGB 보색 — "rgb(r,g,b)" 문자열. 막대 경계선 색상으로 사용 (홈 컬러 반대). */
function stInvertRgb(rgb) {
  if (!rgb) return 'rgba(0,0,0,.6)';
  return `rgb(${255 - rgb.r}, ${255 - rgb.g}, ${255 - rgb.b})`;
}

/** 스탯 값을 숫자로 변환. "31%" → 31, null → null, "1.23" → 1.23. 비교/막대 비율 계산용. */
function stParseNumber(val) {
  if (val == null) return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  const s = String(val).trim().replace('%', '');
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
}

/** 한 row의 표시 문자열. 숫자는 그대로, %는 그대로, null은 "-". */
function stDisplayValue(val) {
  return displayText(val, '-');
}

/**
 * passesPercent가 null이면 passesAccurate/totalPasses로 계산한 % 반환.
 * 그 외 키는 stats 객체에서 그대로 꺼냄.
 */
function stResolveValue(stats, key) {
  if (!stats) return null;
  if (key === 'passesPercent') {
    if (displayText(stats.passesPercent)) return stats.passesPercent;
    const total = stParseNumber(stats.totalPasses);
    const accurate = stParseNumber(stats.passesAccurate);
    if (total && accurate != null) return Math.round((accurate / total) * 100) + '%';
    return null;
  }
  return stats[key] ?? null;
}

/**
 * fixture data → 표시할 stat row 목록.
 * STATS_CONFIG.order 순회, 양 팀 모두 null/빈값이면 skip.
 * 반환: [{ key, label, homeVal, awayVal }, ...]
 */
function stCollectRows(fixtureData) {
  const cfg = window.STATS_CONFIG;
  if (!cfg) return [];
  const teamStats = Array.isArray(fixtureData?.teamStats) ? fixtureData.teamStats : [];
  const home = teamStats.find(s => s?.side === 'home') || null;
  const away = teamStats.find(s => s?.side === 'away') || null;

  const rows = [];
  for (const key of cfg.order) {
    const label = cfg.labels[key];
    if (!label) continue;
    const homeVal = stResolveValue(home, key);
    const awayVal = stResolveValue(away, key);
    // 양쪽 다 null/빈문자열이면 skip
    const homeEmpty = !displayText(homeVal);
    const awayEmpty = !displayText(awayVal);
    if (homeEmpty && awayEmpty) continue;
    // goalsPrevented는 양쪽 모두 0이면 의미 없는 항목으로 skip (사용자 요청).
    if (key === 'goalsPrevented') {
      const h = stParseNumber(homeVal) ?? 0;
      const a = stParseNumber(awayVal) ?? 0;
      if (h === 0 && a === 0) continue;
    }
    rows.push({ key, label, homeVal, awayVal });
  }
  return rows;
}

/** 배열을 size 단위로 chunk. */
function stChunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

/** 막대 비율 + 강조 여부 계산. 0:0이거나 동률이면 강조 X. */
function stComputeBar(homeVal, awayVal) {
  const h = stParseNumber(homeVal);
  const a = stParseNumber(awayVal);
  // 한쪽 null인 경우 0으로 취급 (이미 collectRows에서 양쪽 모두 null인 경우는 제거됨)
  const hn = h ?? 0;
  const an = a ?? 0;
  const total = hn + an;
  if (total === 0) {
    return { homePct: 50, awayPct: 50, emphasize: 'none', zeroTotal: true };
  }
  const homePct = (hn / total) * 100;
  const awayPct = (an / total) * 100;
  let emphasize = 'none';
  if (hn > an) emphasize = 'home';
  else if (an > hn) emphasize = 'away';
  return { homePct, awayPct, emphasize, zeroTotal: false };
}

/**
 * 한 stat row의 DOM을 빌드.
 *
 * 1) 팀 컬러 결정 — state.colors(사용자 override) → matchInfo(API) → 하드코딩 default 순.
 * 2) stComputeBar로 막대 비율과 강조 사이드 계산.
 * 3) 상단(.st-top) — 홈 값, 가운데 라벨, 원정 값. 강조 사이드는 팀 컬러 원으로 표시.
 * 4) 하단(.st-bar) — 비율 막대 두 개. 0:0이면 회색 50/50.
 * 5) 팀 컬러 RGB 거리 < 80이면 막대 경계에 보색 구분선 1.5px 자동 삽입.
 */
function stCreateRow(row, fixtureData, panelBackground) {
  const m = fixtureData?.matchInfo || {};
  // 우선순위: API matchInfo 컬러 → state.colors(사용자 override 반영) → 하드코딩 default.
  // greenscreen ON일 때는 chromaSafe()를 거쳐 초록 계열 → 시안 자동 치환.
  const stateCol = (typeof state !== 'undefined' && panelState()?.colors) ? panelState().colors : {};
  const cs = (typeof chromaSafe === 'function') ? chromaSafe : (v => v);
  const homeBg = cs(stEnsureHashColor(stateCol.homeBg) || stEnsureHashColor(m.homePrimaryColor) || '#1d4ed8');
  const homeText = cs(stEnsureHashColor(stateCol.homeText) || stEnsureHashColor(m.homeNumberColor) || '#ffffff');
  const awayBg = cs(stEnsureHashColor(stateCol.awayBg) || stEnsureHashColor(m.awayPrimaryColor) || '#ef4444');
  const awayText = cs(stEnsureHashColor(stateCol.awayText) || stEnsureHashColor(m.awayNumberColor) || '#ffffff');

  const { homePct, awayPct, emphasize, zeroTotal } = stComputeBar(row.homeVal, row.awayVal);

  const el = document.createElement('div');
  el.className = 'st-row';

  // 상단: 홈 값 / 제목 / 원정 값
  const top = document.createElement('div');
  top.className = 'st-top';

  const homeV = document.createElement('div');
  homeV.className = 'st-val st-val-home' + (emphasize === 'home' ? ' is-emphasized' : '');
  homeV.textContent = stDisplayValue(row.homeVal);
  if (emphasize === 'home') {
    homeV.style.background = homeBg;
    homeV.style.color = homeText;
    teamOutlineLowContrast(homeV, homeBg, homeText, panelBackground);
  }
  top.appendChild(homeV);

  const title = document.createElement('div');
  title.className = 'st-title';
  title.textContent = row.label;
  top.appendChild(title);

  const awayV = document.createElement('div');
  awayV.className = 'st-val st-val-away' + (emphasize === 'away' ? ' is-emphasized' : '');
  awayV.textContent = stDisplayValue(row.awayVal);
  if (emphasize === 'away') {
    awayV.style.background = awayBg;
    awayV.style.color = awayText;
    teamOutlineLowContrast(awayV, awayBg, awayText, panelBackground);
  }
  top.appendChild(awayV);

  el.appendChild(top);

  // 하단: 비율 막대 (홈 왼쪽, 원정 오른쪽). 0:0이면 50/50 회색.
  const bar = document.createElement('div');
  bar.className = 'st-bar';
  const homeFill = document.createElement('div');
  homeFill.className = 'st-bar-home';
  const neutralFill = `rgba(${getComputedStyle(document.documentElement).getPropertyValue('--info-ink-rgb').trim() || '255, 255, 255'}, .18)`;
  homeFill.style.width = homePct.toFixed(2) + '%';
  homeFill.style.background = zeroTotal ? neutralFill : homeBg;
  const awayFill = document.createElement('div');
  awayFill.className = 'st-bar-away';
  awayFill.style.width = awayPct.toFixed(2) + '%';
  awayFill.style.background = zeroTotal ? neutralFill : awayBg;
  // 0:0 중립 막대도 같은 대비 판단을 거쳐, 패널에 묻히면 윤곽을 보강한다.
  const neutralOutline = teamColorReadableText(panelBackground);
  teamOutlineLowContrast(homeFill, zeroTotal ? neutralFill : homeBg, zeroTotal ? neutralOutline : homeText, panelBackground);
  teamOutlineLowContrast(awayFill, zeroTotal ? neutralFill : awayBg, zeroTotal ? neutralOutline : awayText, panelBackground);
  bar.appendChild(homeFill);
  bar.appendChild(awayFill);

  // 팀 컬러가 비슷할 때 막대 경계에 가는 구분선 추가 (홈 컬러 보색).
  // 0:0은 회색 막대이므로 구분선 X. 그 외 동률도 팀 색상이 비슷하면 구분한다.
  if (!zeroTotal) {
    const homeRgb = stHexToRgb(homeBg);
    const awayRgb = stHexToRgb(awayBg);
    const dist = stColorDistance(homeRgb, awayRgb);
    const delta = homeRgb && awayRgb && typeof teamColorDeltaE === 'function'
      ? teamColorDeltaE(
        `rgb(${homeRgb.r}, ${homeRgb.g}, ${homeRgb.b})`,
        `rgb(${awayRgb.r}, ${awayRgb.g}, ${awayRgb.b})`
      ) : null;
    if (dist < 80 || (delta !== null && delta < ST_BAR_SIMILAR_DELTA_E)) {
      const divider = document.createElement('div');
      divider.className = 'st-bar-divider';
      divider.style.left = homePct.toFixed(2) + '%';
      divider.style.background = stInvertRgb(homeRgb);
      bar.appendChild(divider);
    }
  }
  el.appendChild(bar);

  return el;
}

/** 자동 스와이프 타이머 정리. */
function stClearAutoSwipe(state) {
  if (state.autoTimer) {
    clearInterval(state.autoTimer);
    state.autoTimer = null;
  }
}

/** 자동 스와이프가 settings에서 ON인지 여부. */
function stIsAutoSwipeEnabled() {
  const swipeMode = (typeof getSetting === 'function') ? getSetting('statsAutoSwipe') : 'off';
  return swipeMode === 'on';
}

/**
 * 한 페이지를 보여 줄 시간을 그 페이지의 항목 수에 비례해 정한다.
 * 패널 크기와 관계없이 항목 하나를 읽는 시간이 일정하도록 하기 위함이다.
 *
 * 계산:
 *   표시 시간 = baseMs x min(count / baseline, autoSwipeMaxStretch)
 *   - 항목이 기준보다 적으면 짧게: 9칸 기준에 3칸이면 기본 시간의 1/3.
 *   - 항목이 기준보다 많으면 길게: 5칸 기준에 8칸이면 1.6배지만 상한 1.5배로 자른다.
 *   - 결과는 STATS_SWIPE_SEC_MIN(기본 2.5초)보다 짧아지지 않는다.
 *
 * 참고:
 *   - 개수를 알 수 없거나(NaN, 0) 기준과 같으면 baseMs를 그대로 쓴다.
 *   - 같은 함수를 카메라 뷰 스탯/이벤트/상대전적과 같이보기 페이지 전환이 함께 쓴다.
 *     기준만 다르다: 스탯은 autoSwipeBaselineItemsPerPage, 목록은 stListBaselineItems().
 *
 * @param {number} baseMs 설정한 전환 간격(ms). 기준 개수가 들어간 페이지의 표시 시간.
 * @param {number} count 지금 페이지에 실제로 보이는 항목 수.
 * @param {number} [baseline] 기준 항목 수.
 * @returns {number} 이 페이지의 표시 시간(ms).
 */
function stPageIntervalMs(baseMs, count, baseline = window.STATS_CONFIG?.autoSwipeBaselineItemsPerPage || 9) {
  if (!Number.isFinite(count) || count <= 0 || count === baseline) return baseMs;
  const minSec = typeof STATS_SWIPE_SEC_MIN === 'number' ? STATS_SWIPE_SEC_MIN : 2.5;
  // 큰 패널에 항목이 더 들어가도 항목당 노출 시간을 유지한다. 한 페이지에 너무 오래 머물지 않게 상한을 둔다.
  const ratio = Math.min(count/baseline, stPageMaxStretch());
  return Math.max(Math.round(minSec*1000), Math.round(baseMs*ratio));
}
/**
 * 한 페이지가 설정 간격보다 길게 머무를 수 있는 최대 배율(STATS_CONFIG.autoSwipeMaxStretch).
 * 1보다 작게 적혀 있으면 1로 본다(늘리지 않음).
 *
 * 참고: stat-cycle.js가 다중 페이지 스탯의 안전 타이머(cycle-done을 못 받았을 때 강제로 넘기는
 * 시간)를 계산할 때도 쓴다. 페이지가 늘어난 만큼 안전 타이머도 늘려야 중간에 넘어가지 않는다.
 */
function stPageMaxStretch() {
  return Math.max(1, window.STATS_CONFIG?.autoSwipeMaxStretch || 1.5);
}
/**
 * 이벤트·상대전적 목록 한 페이지의 기준 항목 수(STATS_CONFIG.autoSwipeListBaselineItemsPerPage).
 * 기본 전체화면에서 한 페이지에 들어가는 이벤트 수에 맞춘 값이다. 카메라 뷰와 같이보기가 같은
 * 값을 읽어 두 화면의 페이지 표시 시간이 어긋나지 않게 한다.
 */
function stListBaselineItems() {
  return window.STATS_CONFIG?.autoSwipeListBaselineItemsPerPage || 5;
}

/**
 * 자동 스와이프 ON 시 일정 간격으로 페이지 advance.
 * - settings에서 statsAutoSwipe='on' + statsAutoSwipeSec 읽음.
 * - 없으면 STATS_CONFIG.autoSwipeIntervalMs 기본값.
 * - state.paused가 true이면 ON이어도 타이머 시작 안 함 (사용자가 일시정지 누른 상태).
 * - currentPageItemCount(현재 페이지에 실제로 표시되는 항목 수, 페이지당 최대 수용치가 아님)와
 *   STATS_CONFIG.autoSwipeBaselineItemsPerPage(기본 9)의 비율만큼 설정된 간격을 조정한다 —
 *   항목 하나당 노출 시간을 페이지 크기와 무관하게 일정하게 유지하기 위함. 예를 들어
 *   9,8로 나뉜 마지막 페이지(8개)는 9개짜리 페이지 대기 시간의 8/9만큼 표시한다.
 *   더 많이 들어가면 같은 비율로 늘리되 autoSwipeMaxStretch(기본 1.5배)를 넘기지 않는다.
 *   최종 값은 STATS_SWIPE_SEC_MIN(기본 2.5초) 밑으로는 내려가지 않도록 하한을 둔다.
 */
function stSetupAutoSwipe(panel, state, totalPages, currentPageItemCount) {
  stClearAutoSwipe(state);
  if (totalPages < 2) return;
  if (!stIsAutoSwipeEnabled()) return;
  if (state.paused) return;
  const cfgInterval = window.STATS_CONFIG?.autoSwipeIntervalMs || 10000;
  // settings는 초 단위로 저장됨(0.5초 단위 입력). ms로 변환.
  const userSec = (typeof getSetting === 'function') ? Number(getSetting('statsAutoSwipeSec')) : NaN;
  const minSec = typeof STATS_SWIPE_SEC_MIN === 'number' ? STATS_SWIPE_SEC_MIN : 2.5;
  const baseMs = Number.isFinite(userSec) && userSec >= minSec ? Math.round(userSec * 1000) : cfgInterval;

  const intervalMs = stPageIntervalMs(baseMs, currentPageItemCount);

  state.autoTimer = setInterval(() => {
    const isLastPage = state.page === totalPages - 1;
    state.page = (state.page + 1) % totalPages;
    // 자동 페이지 전환도 테마 높이 보정 도중 무거운 실측을 끼워 넣지 않는다.
    if (stGetBoardLayoutTransitions().length && panel.closest('.page.active')) stRerenderActivePanels();
    else stRenderPanel(panel, statsLastFixtureData);
    if (isLastPage) {
      panel.dispatchEvent(new CustomEvent('statspanel:cycle-done', { bubbles: true }));
    }
  }, intervalMs);
}

/**
 * 페이지 조작부(이전 / "현재 / 전체" / 다음 / 일시정지)를 만든다.
 * 스탯, 이벤트, 상대전적, 최근/예정 경기, 미출전 명단이 같은 모양과 위치를 쓰도록 한 곳에서 만든다.
 *
 * 구성:
 *   children[0] 이전 버튼, children[1] 페이지 번호, children[2] 다음 버튼,
 *   toggle이 있으면 마지막에 페이지 전환 일시정지 버튼(.st-pause).
 *   이전/다음은 처음과 끝에서 반대쪽으로 순환한다. 순환하지 않아야 하는 목록은 호출자가 onclick을 덮어쓴다.
 *
 * @param {number} index 현재 페이지(0부터).
 * @param {number} count 전체 페이지 수. data-pages로도 남겨 다른 모듈이 DOM에서 읽는다.
 * @param {(index:number)=>void} select 이전/다음을 눌렀을 때 고른 페이지로 부른다.
 * @param {((paused:boolean)=>void)|null} [toggle] 일시정지 상태가 바뀔 때 부른다. 없으면 버튼을 만들지 않는다.
 * @param {boolean} [paused] 처음 그릴 때의 일시정지 상태.
 * @returns {HTMLElement} .st-controls 요소.
 */
function stPageControls(index, count, select, toggle, paused=false) {
  const nav = document.createElement('div');
  nav.className = 'st-controls';
  nav.dataset.pages = count;
  nav.innerHTML = '<button type="button" class="st-arrow st-arrow-prev" title="이전 페이지" aria-label="이전 페이지">‹</button><span class="st-count"></span><button type="button" class="st-arrow st-arrow-next" title="다음 페이지" aria-label="다음 페이지">›</button>';
  nav.children[1].textContent = (index+1)+' / '+count;
  nav.children[0].onclick = ()=>select((index+count-1)%count);
  nav.children[2].onclick = ()=>select((index+1)%count);
  if (toggle) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'st-pause';
    function sync() {
      button.classList.toggle('is-paused',paused);
      button.title = paused ? '페이지 전환 재개' : '페이지 전환 일시정지';
      button.setAttribute('aria-label',button.title);
      button.textContent = paused ? '▶' : '❚❚';
    }
    button.onclick = ()=>{ paused=!paused; sync(); toggle(paused); };
    sync();
    nav.append(button);
  }
  return nav;
}

function stCreateControlsProbe() {
  return stPageControls(0,2,()=>{});
}

/** 기본 글씨 크기의 제목·9줄·페이지 버튼 높이로 초기화 크기를 구한다. */
function stDefaultPanelHeight(panel) {
  const probe = document.createElement('div');
  probe.className = panel.className;
  Object.assign(probe.style, {
    position: 'absolute', visibility: 'hidden', pointerEvents: 'none',
    width: `${panel.clientWidth || 300}px`, height: 'auto', flex: 'none',
  });
  // 사용자 글씨 크기는 내부 표시 개수에만 반영하고 초기화 높이는 기존 기본값으로 유지한다.
  probe.style.setProperty('--st-name-base-size', '12px');
  probe.style.setProperty('--st-bar-height', '6px');
  const body = document.createElement('div');
  body.setAttribute('data-stat-panel', '');
  body.style.height = 'auto';
  const title = document.createElement('div');
  title.className = 'st-title-bar';
  title.textContent = '경기 스탯';
  const wrap = document.createElement('div');
  wrap.className = 'st-wrap';
  wrap.style.flex = 'none';
  const page = document.createElement('div');
  page.className = 'st-page';
  page.style.flex = 'none';
  for (let i = 0; i < (window.STATS_CONFIG?.itemsPerPage || 9); i++) {
    page.appendChild(stCreateRow({ label: '스탯', homeVal: 1, awayVal: 0 }, null));
  }
  wrap.append(page, stCreateControlsProbe());
  body.append(title, wrap);
  probe.appendChild(body);
  panel.parentElement.appendChild(probe);
  const height = Math.ceil(getDisplayLayoutRect(probe).height - 0.01) + 1;
  probe.remove();
  return height;
}

/**
 * 실제 스탯 행을 숨겨서 렌더링해 패널에 들어가는 항목 수를 구한다.
 * reserveControls가 true이면 페이지 버튼 공간을 확보하며, 측정 불가 시 설정값(기본 9개)을 반환한다.
 * 측정 결과는 공간이 부족해도 최소 1개를 보장한다.
 *
 * 패널 크기·계산된 스타일·글꼴 준비 상태·행 내용·제목 등의 점유 높이가 같으면
 * 직전 결과를 재사용한다. 컨트롤 유무는 서로 다른 캐시 슬롯으로 관리한다.
 * 캐시가 없으면 실제 행을 한 번에 배치해 경계로 후보를 구한 뒤 기존 넘침 판정으로
 * 후보와 다음 행을 검증한다. 추정이 맞지 않으면 탐색을 계속해 실제 최대 개수를 찾는다.
 * 숨은 패널의 기본 반환값은 캐시에 넣지 않아 페이지 활성화 후 실측을 건너뛰지 않는다.
 *
 * @param {HTMLElement} panel 제목 줄이 준비된 통계 패널. 측정용 DOM을 잠시 추가한다.
 * @param {Object[]} rows 표시 순서대로 정렬된 통계 행 목록.
 * @param {Object|null} fixtureData 행의 팀 색상 등 표시 정보에 사용하는 경기 데이터.
 * @param {Object} [options={}] 측정 옵션.
 * @param {boolean} [options.reserveControls=false] 페이지 버튼 영역을 함께 예약할지 여부.
 * @param {string} [options.panelBackground] 미리 계산한 합성 배경색. 없으면 패널에서 계산한다.
 * @returns {number} 실제로 들어가는 최대 행 수. 측정 불가 시 설정값, 측정 시 최소 1.
 */
const statsCapacityCache = new WeakMap();
function stComputeItemsPerPage(panel, rows, fixtureData, options = {}) {
  // 1) 패널 높이나 표시할 데이터가 없으면 실측 대신 설정된 기본 개수를 사용한다.
  const cfg = window.STATS_CONFIG;
  const fallback = cfg?.itemsPerPage || 9;
  if (!panel?.clientHeight || !Array.isArray(rows) || !rows.length) return fallback;

  // 색 갱신이나 페이지 버튼 클릭은 행의 높이를 바꾸지 않는다. 실제 크기와 글꼴,
  // 행 내용이 같으면 앞서 실측한 수용 개수를 재사용한다. 숨은 패널의 기본값은 저장하지 않는다.
  const style = getComputedStyle(panel);
  let loadedFonts = 0;
  document.fonts?.forEach(face => { if (face.status === 'loaded') loadedFonts++; });
  const key = JSON.stringify([
    panel.clientWidth, panel.clientHeight, style.font, style.lineHeight,
    style.padding, style.borderWidth, style.boxSizing, style.rowGap,
    style.getPropertyValue('--st-name-base-size'), style.getPropertyValue('--st-bar-height'),
    style.getPropertyValue('--panel-title-bar-height'), loadedFonts, rows,
    Array.from(panel.children, child => [child.className, child.offsetHeight]),
  ]);
  const slot = options.reserveControls === true ? 'controls' : 'plain';
  const cached = statsCapacityCache.get(panel)?.[slot];
  if (cached?.key === key) return cached.count;
  const panelBackground = options.panelBackground || teamPanelBackground(panel);

  // 2) 실제 패널 안에 숨겨진 측정용 DOM을 만든다. 필요하면 페이지 버튼 공간도 미리 확보한다.
  // 고정 rowH 추정으로는 브라우저별 line-height 반올림을 못 따라가 마지막 행이 반쯤 보일 수 있다.
  // 실제 렌더 트리를 숨겨서 측정하고, scrollHeight가 넘치기 직전 개수를 페이지 크기로 쓴다.
  const wrap = document.createElement('div');
  wrap.className = 'st-wrap';
  Object.assign(wrap.style, {
    visibility: 'hidden',
    pointerEvents: 'none',
  });

  const page = document.createElement('div');
  page.className = 'st-page';
  wrap.appendChild(page);
  if (options.reserveControls === true) wrap.appendChild(stCreateControlsProbe());

  panel.appendChild(wrap);

  // 3) 모든 행을 한 번에 배치하고 실제 경계로 탐색 시작점을 구한다.
  // 최종 판정은 기존 scrollHeight 비교로 검증하므로 배율·반올림이나
  // 행 높이 차이가 있어도 표시 개수와 잘림 판정은 그대로 유지한다.
  const rowNodes = rows.map(row => stCreateRow(row, fixtureData, panelBackground));
  page.replaceChildren(...rowNodes);
  const availableHeight = page.clientHeight;
  const firstTop = rowNodes[0].offsetTop;
  let estimate = 0;
  for (const row of rowNodes) {
    if (row.offsetTop - firstTop + row.offsetHeight <= availableHeight + 0.5) estimate++;
    else break;
  }
  /**
   * 원본 순서의 앞 count개 행을 측정용 페이지에 넣고 실제 넘침 여부를 검사한다.
   * 행 경계로 구한 추정치만 믿지 않고 기존 scrollHeight/clientHeight 판정을 유지해
   * 배율과 브라우저 반올림 차이가 있어도 마지막 행을 잘라 표시하지 않도록 한다.
   * DOM 교체 후 크기 읽기는 강제 배치를 유발할 수 있으므로 후보 검증에 필요한 만큼만 호출한다.
   *
   * @param {number} count 이번 후보에서 표시할 행 수.
   * @returns {boolean} 페이지 높이를 넘지 않으면 true.
   */
  const measure = count => {
    page.replaceChildren(...rowNodes.slice(0, count));
    return page.scrollHeight <= page.clientHeight + 0.5;
  };
  let fits = 0;
  // 보통은 실측한 후보와 다음 한 행만 확인하면 최대 개수가 확정된다.
  let upper = Math.max(1, estimate);
  while (measure(upper)) {
    fits = upper;
    if (upper === rows.length) break;
    upper = Math.min(upper === estimate ? upper + 1 : upper * 2, rows.length);
  }
  if (fits < upper) upper -= 1;
  while (fits < upper) {
    const count = Math.ceil((fits + upper) / 2);
    if (!measure(count)) upper = count - 1;
    else fits = count;
  }

  // 4) 측정용 DOM을 제거하고 최소 1개를 보장한 결과를 반환한다.
  wrap.remove();
  // 이 지점에 도달했다면 panel.clientHeight와 rows.length는 이미 보장됨(위 가드) — 측정은 항상 시도된 상태.
  // fits===0(첫 행부터 넘침)이어도 fallback으로 되돌리지 않고 최소 1행은 보여준다.
  const count = Math.max(1, fits);
  const entries = statsCapacityCache.get(panel) || {};
  entries[slot] = { key, count };
  statsCapacityCache.set(panel, entries);
  return count;
}

/**
 * 한 stat 패널 렌더. 재진입 가능 — 페이지 변경/페이지네이션 클릭 시마다 다시 호출됨.
 *
 * 1) 패널별 state(page/autoTimer/paused) 가져오거나 신규 생성.
 * 2) stCollectRows로 표시할 row 추출 후 panel.innerHTML 비움.
 * 3) 제목 줄 .st-title-bar 추가.
 * 4) row가 없으면 "데이터 없음" 표시 + 자동 스와이프 정리 후 종료.
 * 5) 동적 itemsPerPage(컨테이너 높이 기준) 계산 + chunk → state.page 클램프.
 * 6) 현재 페이지 row들로 .st-page 빌드.
 * 7) 페이지 2개 이상이면 좌우 화살표/dot 인디케이터/일시정지(자동 스와이프 ON일 때만) 추가.
 * 8) stSetupAutoSwipe로 자동 스와이프 타이머 재설정(paused면 idle).
 */
function stRenderPanel(panel, fixtureData) {
  if (!panel) return;
  let state = statsPanelStates.get(panel);
  if (!state) {
    state = { page: 0, autoTimer: null, paused: false };
    statsPanelStates.set(panel, state);
  }

  const rows = stCollectRows(fixtureData);
  // 같은 렌더 안에서는 합성 배경이 같으므로 DOM을 바꾸기 전에 한 번만 읽는다.
  const panelBackground = rows.length ? teamPanelBackground(panel) : null;

  panel.innerHTML = '';

  // 제목 줄 — 교체명단/부상 패널 톤 유지
  const titleBar = document.createElement('div');
  titleBar.className = 'st-title-bar';
  titleBar.textContent = '경기 스탯';
  bindPanelFontTitle(titleBar, 'statsNameSize');
  panel.appendChild(titleBar);

  if (!rows.length) {
    const empty = document.createElement('div');
    empty.className = 'st-empty';
    empty.textContent = '데이터가 없습니다';
    panel.appendChild(empty);
    stClearAutoSwipe(state);
    return;
  }

  // 먼저 단일 페이지 기준으로 계산하고, 실제로 2페이지 이상 필요하면
  // 페이지 컨트롤 높이까지 예약해서 다시 계산한다.
  const itemsWithoutControls = stComputeItemsPerPage(panel, rows, fixtureData, { panelBackground });
  const itemsPerPage = rows.length > itemsWithoutControls
    ? stComputeItemsPerPage(panel, rows, fixtureData, { reserveControls: true, panelBackground })
    : itemsWithoutControls;
  const pages = stChunk(rows, itemsPerPage);
  if (state.page >= pages.length) state.page = pages.length - 1;
  if (state.page < 0) state.page = 0;

  const wrap = document.createElement('div');
  wrap.className = 'st-wrap';

  const pageEl = document.createElement('div');
  pageEl.className = 'st-page';
  pages[state.page].forEach(row => pageEl.appendChild(stCreateRow(row, fixtureData, panelBackground)));
  wrap.appendChild(pageEl);

  // 페이지 컨트롤 (페이지 2개 이상일 때만)
  if (pages.length > 1) {
    const controls = stPageControls(state.page,pages.length,index=>{
      state.page = index;
      stRenderPanel(panel,fixtureData);
    },stIsAutoSwipeEnabled() ? paused=>{
      state.paused = paused;
      stRenderPanel(panel,fixtureData);
    } : null,state.paused);
    wrap.appendChild(controls);
  }

  panel.appendChild(wrap);

  stSetupAutoSwipe(panel, state, pages.length, pages[state.page].length);
}

/**
 * fixture data를 받아서 모든 [data-stat-panel] 컨테이너에 렌더.
 * fixture.js에서 applyLineupPanels와 함께 호출.
 */
function applyStatsPanel(fixtureData) {
  statsLastFixtureData = fixtureData;
  document.querySelectorAll('[data-stat-panel]').forEach(panel => {
    stRenderPanel(panel, fixtureData);
  });
  window.lpStatUpdateVisibility?.();
  stRerenderActivePanels();
}

// settings 변경(자동 스와이프 토글/간격) 감지 시 즉시 반영.
// settings-popup.js가 document에 dispatch함.
document.addEventListener('settings:change', e => {
  const cat = e.detail?.category;
  if (['statsAutoSwipe', 'statsAutoSwipeSec', 'uiMode', 'panelColor', 'panelAlpha', 'lightPanelAlpha', 'bgColor', 'lightBgColor', 'bgAlpha', 'bgMode', 'bgPreset', 'lightBgPreset', 'bgTeamDirection', 'bgImageUrl', 'bgImageData'].includes(cat)) {
    if (statsLastFixtureData != null) applyStatsPanel(statsLastFixtureData);
  }
});

// 팀 컬러가 사용자 의해 변경되면 막대/강조 색을 즉시 갱신.
// theme.js가 컬러 input 핸들러에서 dispatch — homeBg/Text/awayBg/Text 4종만 반영.
document.addEventListener('theme:colors-changed', e => {
  if (statsLastFixtureData == null) return;
  const key = e.detail?.key;
  // 팀 컬러 4종 + 크로마키 모드/색상/강도 변경 시 재렌더.
  if (!['homeBg', 'homeText', 'awayBg', 'awayText', 'greenscreen', 'greenscreenIntensity', 'chromaKeyColor'].includes(key)) return;
  applyStatsPanel(statsLastFixtureData);
});

// 페이지 활성화 시점에 비활성이었던 패널의 컨테이너 높이가 0에서 실제 값으로 바뀌므로
// itemsPerPage가 다시 계산돼야 함. RAF로 layout 안정화 한 사이클 미루기.
document.addEventListener('page:activated', () => {
  stRerenderActivePanels();
});

// 윈도우 리사이즈 시에도 itemsPerPage가 바뀔 수 있어 활성 패널 재렌더.
window.addEventListener('resize', () => {
  stRerenderActivePanels();
});

/** 스탯 패널 사이클 모드로 다시 들어올 때 마지막 페이지가 아닌 첫 페이지부터 보이도록 리셋. */
function stResetAllPanelPages() {
  document.querySelectorAll('[data-stat-panel]').forEach(panel => {
    const state = statsPanelStates.get(panel);
    if (state) state.page = 0;
  });
}

/** fixtureData에 실제로 표시할 스탯 row가 하나라도 있는지. stat-cycle.js의 가용 모드 판정용. */
function stHasStatsRows(fixtureData) {
  return stCollectRows(fixtureData).length > 0;
}

window.applyStatsPanel = applyStatsPanel;
window.stRerenderActivePanels = stRerenderActivePanels;
window.stResetAllPanelPages = stResetAllPanelPages;
window.stHasStatsRows = stHasStatsRows;
