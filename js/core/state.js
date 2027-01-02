/**
 * [점수판 상태: 기본값·저장·복원과 값 정규화]
 * 점수·시계·이름·색상·메모 등 공통 state와 저장 형식을 정의한다. 화면 적용은 render/theme/timer가 맡는다.
 *
 * 처리 흐름:
 *  1. 공통 기본값과 필드별 정규화 기준을 정의한다.
 *  2. persist가 현재 상태를 저장하며 경기별 팀 수동 색상은 별도 기록으로 관리한다. 점수판이 여러 개면
 *     선택된 점수판은 SKEY에, 나머지는 board-storage.js 형식(obs.boards.v1)으로 같이 저장한다.
 *  3. restore가 저장값을 읽고 허용되는 숫자/색상/글꼴 등을 검증해 기본값에 병합한다.
 *  4. 과거 기본값을 변경하는 마이그레이션은 지정된 조건에만 적용해 사용자 지정값을 보존한다.
 *
 * 저장 형식과 state의 실시간 계산값을 혼동하지 않는다. 실행 중 시계의 경과 시간과 경기별
 * 색상 적용 범위는 관련 기준 시각/경기 키도 함께 다뤄야 새로고침이나 경기 전환 때 일관되게 복원된다.
 */
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // [전역 상태] 스코어보드 전체 상태 객체와 LocalStorage 키 정의
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  // 전/후반 진행 순서 정의 ([ 버튼과 ] 버튼으로 순환)
  const halfOrder = ['1','2','ET1','ET2','PK'];
  // (2026-10-08) 레거시 점수판 템플릿(Theme Templates/Lists.json) 저장 키 TKEY/TLASTKEY 제거 — FSM 점수판으로 대체됨
  const SKEY = 'obs-scoreboard-state-v2';
  /** 폰트 패밀리 문자열을 정규화 — 콤마로 split, 각 부분 trim, 빈 항목 제거 후 ", "로 join. */
  function normalizeFontFamilySpec(fontMaybe){
    return String(fontMaybe || '')
      .split(',')
      .map(part => part.trim())
      .filter(Boolean)
      .join(', ');
  }
  // 기본 + 옛 default 폰트 spec — restore() 시 legacy 값을 새 default로 자동 마이그레이션.
  const DEFAULT_FONT_FAMILY = normalizeFontFamilySpec("'Ubuntu', 'Nanum Barun Gothic', 'Malgun Gothic', sans-serif");
  const LEGACY_DEFAULT_FONT_FAMILY = normalizeFontFamilySpec("'Ubuntu', 'NanumSquareRound', sans-serif");
  const LEGACY_NANUM_GOTHIC_DEFAULT_FONT_FAMILY = normalizeFontFamilySpec("'Ubuntu', 'Nanum Gothic', 'Malgun Gothic', 'Apple SD Gothic Neo', Arial, sans-serif");
  // PK 하프에서 잠시 다른 하프로 이탈했다 돌아왔을 때 시퀀스를 보존하는 retention 시간 (30초).
  const PK_RETENTION_MS = 30 * 1000;
  const BOARD_SCALE_DEFAULTS = { windowed: 85, fullscreen: 100 };

  /** PK 점수 정규화 — null은 그대로, 음수/NaN은 0으로 클램프. */
  function normalizePenaltyScore(scoreMaybe){
    if(scoreMaybe == null) return null;
    return Math.max(0, Number(scoreMaybe) || 0);
  }

  /**
   * 폰트 패밀리 spec sanitize.
   * 1) 빈 입력은 빈 문자열.
   * 2) legacy default 두 종류는 새 DEFAULT로 치환.
   * 3) NanumSquareRound / Nanum Gothic은 'Nanum Barun Gothic'으로 정규화.
   * 4) HUMidnight140은 폰트 목록에서 제거 (지원 폰트 변경).
   * 5) 'Ubuntu' 단독 + 원본에 HUMidnight140 흔적 → 안전한 default 폰트로 복귀.
   */
  function sanitizeFontFamily(fontMaybe){
    const raw = (typeof fontMaybe === 'string') ? fontMaybe.trim() : '';
    if(!raw) return '';
    const normalized = normalizeFontFamilySpec(raw);
    if(!normalized) return '';
    if(normalized === LEGACY_DEFAULT_FONT_FAMILY || normalized === LEGACY_NANUM_GOTHIC_DEFAULT_FONT_FAMILY) return DEFAULT_FONT_FAMILY;
    const parts = normalized.split(',').map(s=>s.trim()).filter(Boolean)
      .map(s => {
        if(/^['"]?NanumSquareRound['"]?$/i.test(s)) return "'Nanum Barun Gothic'";
        if(/^['"]?Nanum Gothic['"]?$/i.test(s)) return "'Nanum Barun Gothic'";
        return s;
      })
      .filter(s=>!/^['"]?HUMidnight140['"]?$/i.test(s));
    if(parts.length === 0) return '';
    if(/^['"]?Ubuntu['"]?$/i.test(parts[0]) && parts.length === 1 && /HUMidnight140/i.test(raw)) return DEFAULT_FONT_FAMILY;
    return parts.join(', ');
  }

  /**
   * 점수판 하나의 state 기본값을 새 객체로 만든다(중첩 객체도 매번 새로 만듦).
   * 점수판을 여러 개 띄울 때(Iter 12) 점수판마다 이 값으로 state를 만든다.
   * @returns {object} 공통 설정 필드까지 포함한 기본값
   */
  function defaultBoardStateValues(){ return {
    logoAlign: 'hybrid',
    homeName: 'HOME', awayName: 'AWAY',
    teamNicknameTeams: null,
    homeScore: 0, awayScore: 0,
    aggEnabled: false, aggHomeBase: 0, aggAwayBase: 0,
    homeLogo: '', awayLogo: '',
    homeLogoManual: '', awayLogoManual: '',
    homeLogoUpload: '', awayLogoUpload: '',
    radiusMode: 'round',
    boardScale: BOARD_SCALE_DEFAULTS.windowed,
    boardScaleFullscreen: BOARD_SCALE_DEFAULTS.fullscreen,
    boardScaleDefaults: { ...BOARD_SCALE_DEFAULTS },
    // 점수판이 여러 개일 때 배율을 슬라이더로 직접 정했는지. 아니면 한 줄에 들어가도록 자동으로 줄인다(render.js fitBoards).
    boardScalePinned: { windowed: false, fullscreen: false },
    // 점수판이 여러 개일 때 점수판 메뉴에서 이 점수판의 풀네임을 직접 켰거나(true) 껐는지('short'). false면 자동이다(render.js setBoardLongName).
    boardLongNames: { teamName: false, scorer: false },
    boardScaleDefault85Migrated: true,
    boardPosition: 'center',
    homeLogoScale: 1, awayLogoScale: 1,
    homeLogoX: 0, homeLogoY: 0,
    awayLogoX: 0, awayLogoY: 0,
    colors: {
      // uiBg는 Iter 5-7에서 설정 팝업의 'bgColor'로 이전됨 — state.colors에서 제거.
      meta: '#e5e7eb',
      homeBg: '#1d4ed8', homeText: '#ffffff',
      awayBg: '#ef4444', awayText: '#ffffff',
      pkGoal: '#32cd32', pkMiss: '#ff0000',
      noteText: '#e5e7eb', noteStroke: '#000000',
    },
    fontFamily: DEFAULT_FONT_FAMILY,
    half: '1', running: false, seconds: 0, secPerTick: 1,
    clockAuto: false, // 시계 자리에 경기 데이터의 시간·상태 표시(timer.js clockAutoText)
    extraShown: false, extra: 0,
    redHome: 0, redAway: 0,
    // 점수판 교체 장수 점(fsm-board.js syncFsmSubsColumns). 경기 ID 응답의 subst 이벤트 수와 교체 명단 인원,
    // 연장 진행 여부(연장이면 기본 6칸)를 보관한다. 수동 모드에서는 표시하지 않는다.
    subsUsed: { home: 0, away: 0 },
    subsBench: { home: 0, away: 0 },
    subsExtraTime: false,
    subsLinked: false,
    rcSize: 14,
    pk: { home: [], away: [] },
    pkScore: { home: null, away: null },
    pkLastExitedAt: 0,
    // Direct PSO selection survives polling for this fixture, including missing API PSO status.
    psoModeForced: false,
    psoModeFixtureId: null,
    // 사용자가 테마 탭에서 home/away 컬러를 직접 수정한 적이 있으면 true.
    // applyFixtureToState가 API 컬러로 덮어쓰지 않도록 가드용. localStorage로 영속화돼서 새로고침 후에도 보존.
    teamColorOverride: false,
    teamColorOverrideFixtureId: null,
    teamColorsByFixture: {},
    noteEnabled: true,
    notes: { home: '', away: '' },
    noteFontSize: 18,
    noteStrokeWidth: 1,
    noteBorderWidth: 1,
    noteMinHeight: 56,
    manualMode: false,
    leagueId: null,
    leagueLogoUrl: null,
    leagueThemeUpdateSilent: false,
    leagueThemeApplyVersion: 0
  }; }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // [점수판별 state와 공통 설정] Iter 12 점수판 여러 개
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 아래 필드는 모든 점수판이 같은 값을 쓴다(배율, 위치, 모서리, 글꼴, 득점자 글자 설정 등).
  // 점수판마다 state 객체는 따로 있지만 이 필드는 접근자(get/set)로 boardSettings 하나를
  // 읽고 쓰므로, state.boardScale = 90처럼 쓰는 기존 코드가 그대로 동작하고 점수판끼리
  // 값이 어긋나지 않는다. 팀 컬러(homeBg 등)와 점수/시계/테마, 득점자 박스 표시(noteEnabled)는 점수판별 값이다.
  const SHARED_BOARD_STATE_KEYS = Object.freeze([
    'logoAlign', 'radiusMode',
    'boardScale', 'boardScaleFullscreen', 'boardScaleDefaults', 'boardScaleDefault85Migrated', 'boardScalePinned', 'boardPosition',
    'fontFamily', 'rcSize', 'teamColorsByFixture',
    'noteFontSize', 'noteStrokeWidth', 'noteBorderWidth', 'noteMinHeight',
  ]);
  const SHARED_BOARD_COLOR_KEYS = Object.freeze(['meta', 'pkGoal', 'pkMiss', 'noteText', 'noteStroke']);
  const boardSettings = { colors: {} };

  /**
   * 점수판 하나의 state 객체를 만든다.
   * 공통 필드는 boardSettings를 가리키는 열거 가능한 접근자라서 JSON.stringify/{ ...state }/
   * Object.assign(state, saved)가 기존과 같은 키 순서와 값으로 동작한다. state.colors도
   * 접근자이고, 새 객체를 대입하면 키 단위로 합친다(공통 색 키는 boardSettings.colors로 감).
   * 처음 만드는 점수판의 값이 공통 설정의 시작값이 되고, 이후 점수판은 공통 값을 이어 받는다.
   * @param {object} [values] 시작값. 없으면 defaultBoardStateValues()
   * @returns {object} 점수판 state
   */
  function createBoardState(values = defaultBoardStateValues()){
    const board = {};
    const colors = {};
    const sharedKeys = new Set(SHARED_BOARD_STATE_KEYS);
    const sharedColorKeys = new Set(SHARED_BOARD_COLOR_KEYS);
    const shareKey = (target, store, key, initial) => {
      if (!(key in store)) store[key] = initial;
      Object.defineProperty(target, key, {
        enumerable: true,
        get(){ return store[key]; },
        set(value){ store[key] = value; },
      });
    };
    Object.entries(values.colors || {}).forEach(([key, value]) => {
      if (sharedColorKeys.has(key)) shareKey(colors, boardSettings.colors, key, value);
      else colors[key] = value;
    });
    Object.entries(values).forEach(([key, value]) => {
      if (key === 'colors') {
        Object.defineProperty(board, 'colors', {
          enumerable: true,
          get(){ return colors; },
          set(next){ if (next && typeof next === 'object') Object.assign(colors, next); },
        });
      } else if (sharedKeys.has(key)) {
        shareKey(board, boardSettings, key, value);
      } else {
        board[key] = value;
      }
    });
    return board;
  }

  // 지금 선택된 점수판의 state. 선택이 바뀌면 board-registry.js의 selectBoard가 이 이름만
  // 다른 점수판 state로 바꾼다. 그래서 라인업/스탯/테마 탭/단축키 코드는 늘 선택된 점수판을 본다.
  let state = createBoardState();

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // [DOM 엘리먼트 참조] 자주 사용하는 UI 요소를 초기에 한 번만 조회해 el 객체로 관리
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  const el = {
    homeCard: $('homeCard'), awayCard: $('awayCard'),
    homeName: $('homeName'), awayName: $('awayName'),
    homeScore: $('homeScore'), awayScore: $('awayScore'),
    aggToggle: $('aggToggle'), aggHomeBase: $('aggHomeBase'), aggAwayBase: $('aggAwayBase'),
    homeLogo: $('homeLogo'), awayLogo: $('awayLogo'),
    clock: $('clock'), extra: $('extra'),
    startAt: $('startAt'), applyStartAt: $('applyStartAt'),
    quick45: $('quick45'), quick90: $('quick90'),
    // inHomeLogo: $('inHomeLogo'), inAwayLogo: $('inAwayLogo'),
    // inUiBg 제거 — 설정 팝업의 bgColor로 이전.
    inHomeBg: $('inHomeBg'), inHomeText: $('inHomeText'), inAwayBg: $('inAwayBg'), inAwayText: $('inAwayText'),
    halfSelect: $('halfSelect'), prevHalf: $('prevHalf'), nextHalf: $('nextHalf'),
    startPause: $('startPause'), resetTime: $('resetTime'), secPerTick: $('secPerTick'),
    extraInput: $('extraInput'), toggleExtra: $('toggleExtra'), extraPlus: $('extraPlus'), extraMinus: $('extraMinus'),
    pkHomeGoal: $('pkHomeGoal'), pkHomeMiss: $('pkHomeMiss'), pkAwayGoal: $('pkAwayGoal'), pkAwayMiss: $('pkAwayMiss'), pkUndo: $('pkUndo'), pkReset: $('pkReset'),
    rcHome: $('rcHome'), rcAway: $('rcAway'),
    rcSize: $('rcSize'),
    fontPreset: $('fontPreset'), fontCssUrl: $('fontCssUrl'), fontFamily: $('fontFamily'), applyFont: $('applyFont'), resetFont: $('resetFont'),
    askLocalFonts: $('askLocalFonts'), systemFonts: $('systemFonts'), fontFile: $('fontFile'),
    logoAlign: $('logoAlign'),
    manualHomeName: $('manualHomeName'), manualAwayName: $('manualAwayName'),
    manualHomeLogo: $('manualHomeLogo'), manualAwayLogo: $('manualAwayLogo'),
    manualHomeLogoUrl: $('manualHomeLogoUrl'), manualAwayLogoUrl: $('manualAwayLogoUrl'),
    manualHomeLogoClear: $('manualHomeLogoClear'), manualAwayLogoClear: $('manualAwayLogoClear'),
    manualHomePlus: $('manualHomePlus'), manualHomeMinus: $('manualHomeMinus'),
    manualAwayPlus: $('manualAwayPlus'), manualAwayMinus: $('manualAwayMinus'),
    manualResetScore: $('manualResetScore'),
    manualHomeScoreVal: $('manualHomeScoreVal'), manualAwayScoreVal: $('manualAwayScoreVal'),
    manualHomeNote: $('manualHomeNote'), manualAwayNote: $('manualAwayNote'),
    manualSection: $('manual-section'), manualModeToggle: $('manualModeToggle'),
    homeLogoScale: $('homeLogoScale'), awayLogoScale: $('awayLogoScale'),
    homeLogoX: $('homeLogoX'), homeLogoY: $('homeLogoY'),
    awayLogoX: $('awayLogoX'), awayLogoY: $('awayLogoY'),
    homeOffsetReset: $('homeOffsetReset'), awayOffsetReset: $('awayOffsetReset'),
    homeNote: $('homeNote'), awayNote: $('awayNote'),
    homeNoteSide: $('homeNoteSide'), awayNoteSide: $('awayNoteSide'),
    noteOn: $('noteOn'), noteFontSize: $('noteFontSize'),
    noteStrokeWidth: $('noteStrokeWidth'),
    inNoteStroke: $('inNoteStroke'), inNoteText: $('inNoteText'),
  };

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // [상태 저장/복원] LocalStorage를 통해 state를 영속화하고 새로고침 시 복원
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  /** 현재 수동 팀 컬러를 경기별로 보관해 다른 경기를 거쳐도 복원한다. */
  function saveFixtureTeamColors() {
    const id = String(state.teamColorOverrideFixtureId || '').trim();
    if (!state.teamColorOverride || !id) return;
    if (!state.teamColorsByFixture || typeof state.teamColorsByFixture !== 'object' || Array.isArray(state.teamColorsByFixture)) state.teamColorsByFixture = {};
    const colors = {};
    for (const key of ['homeBg', 'homeText', 'awayBg', 'awayText']) {
      if (/^#[0-9a-f]{6}$/i.test(state.colors?.[key])) colors[key] = state.colors[key];
    }
    // 색을 바꿀 때의 API 색. 이후 응답의 API 색이 이 값과 달라지면 fixture.js가 새 색으로 바꾼다.
    const api = state.teamColorsByFixture[id]?.api || window.currentFixtureApiColors?.(id);
    if (api) colors.api = api;
    state.teamColorsByFixture[id] = colors;
  }

  /**
   * 팀 컬러를 직접 바꿨음을 지금 경기에 기록한다. 수동 모드의 색은 직전에 불러온 경기의 색이 아니므로
   * 경기별로 보관하지 않는다.
   */
  function markTeamColorOverride() {
    state.teamColorOverride = true;
    state.teamColorOverrideFixtureId = !state.manualMode && typeof getLastFixtureId === 'function' ? getLastFixtureId() : null;
    saveFixtureTeamColors();
  }

  /** 점수판이 보여 주는 경기 ID. 저장값을 받는 창이 같은 경기인지 가릴 때 쓴다(popout.js). 경기가 없으면 null. */
  function boardFixtureId(board){
    return String(board.poll?.data?.matchInfo?.fixtureId ?? board.poll?.cacheId ?? '').trim() || null;
  }

  const isQuotaError = e => e?.name === 'QuotaExceededError' || e?.name === 'NS_ERROR_DOM_QUOTA_REACHED';

  /**
   * 모든 점수판을 LocalStorage에 JSON으로 저장. 선택된 점수판은 SKEY에 번호(boardId)와 함께 적는다.
   * 별도 창은 자기 점수판 하나만 SKEY에 적고(fromPopout), 목록(obs.boards.v1)은 메인 창만 쓴다.
   *
   * 용량 초과 시 모든 점수판의 홈/원정 로고 중 실제로 큰 것부터 하나씩 빼고 나머지는 그대로 저장한다 —
   * "이번 저장을 통째로 건너뛰기"만 하면, 용량을 넘긴 로고가 메모리(state.homeLogo 등)에
   * 남아있는 한 그 뒤의 모든 persist() 호출(점수/타이머/색상 등 무관한 변경 포함)이 계속
   * 같은 이유로 실패해 사실상 저장 자체가 영구히 멈춰버린다. 실패한 필드만 골라 빼면 나머지
   * 변경사항은 계속 저장되고, 반대편 로고도(예전처럼 둘 다 비우지 않고) 그대로 유지된다.
   */
  function persist(){
    const all = typeof boards === 'undefined' ? [{ id: 1, state }] : boards;
    const selected = typeof boards === 'undefined' ? all[0] : selectedBoard();
    const fromPopout = typeof window !== 'undefined' && !!window.__POPOUT_MODE__;
    // 별도 창이 새 점수판으로 다시 열리는 중이면 이전 점수판 값으로 덮지 않는다(popout.js).
    if (fromPopout && window.__POPOUT_SWITCHING__) return;
    // 별도 창이 선택되지 않은 점수판을 적으면 메인 창이 받아 반영하고 SKEY를 되돌려 적는다. 메인 창이 이미
    // 닫혔으면 되돌릴 창이 없으므로, 선택된 점수판의 저장값을 덮지 않게 건너뛴다.
    if (fromPopout && (!window.opener || window.opener.closed)) {
      let savedId;
      try { savedId = JSON.parse(localStorage.getItem(SKEY) || 'null')?.boardId; } catch {}
      if (savedId != null && savedId !== selected.id) return;
    }
    const saveList = !fromPopout && typeof serializeBoardList === 'function';
    if (saveList) announceBoardList();
    const dropped = new Map(); // 점수판 -> 이번 저장에서 뺄 로고 필드
    const snapshot = board => {
      // 테마 탭의 표시 테스트 중에는 테스트 값 대신 원래 값을 저장한다(board-test.js).
      const snap = { ...board.state, ...(typeof window !== 'undefined' ? window.boardTest?.savedValues(board) : null) };
      (dropped.get(board) || []).forEach(key => { snap[key] = ''; });
      return snap;
    };
    const write = () => {
      localStorage.setItem(SKEY, JSON.stringify({ ...snapshot(selected), boardId: selected.id, fixtureId: boardFixtureId(selected), tab: typeof currentBoardsTab === 'function' ? currentBoardsTab() : null, ...(fromPopout ? { fromPopout } : {}) }));
      if (saveList) localStorage.setItem(BOARDS_KEY, serializeBoardList(snapshot));
    };
    // 저장에 성공하면 true, 용량 초과면 false. 다른 오류는 그대로 던진다.
    const tryWrite = () => {
      try { write(); return true; } catch (e) { if (!isQuotaError(e)) throw e; return false; }
    };
    try{
      const previousState = localStorage.getItem(SKEY);
      if (tryWrite()) return;
      // 선택이 바뀌면 같은 점수판이 잠시 두 키에 겹칠 수 있다. 어차피 새로 쓸 목록을 비우고 한 번 더 시도한다.
      const previousList = saveList ? localStorage.getItem(BOARDS_KEY) : null;
      if (previousList) {
        localStorage.removeItem(BOARDS_KEY);
        if (tryWrite()) return;
      }
      const sizeOf = (board, keys) => keys.reduce((size, key) => size + (JSON.stringify(board.state[key]) || '').length, 0);
      const logos = all.flatMap(board => [
        { board, label: '홈 로고', keys: ['homeLogo', 'homeLogoManual', 'homeLogoUpload'] },
        { board, label: '원정 로고', keys: ['awayLogo', 'awayLogoManual', 'awayLogoUpload'] },
      ]).map(logo => ({ ...logo, size: sizeOf(logo.board, logo.keys) })).sort((a, b) => b.size - a.size);
      const labels = [];
      for (const { board, label, keys } of logos) {
        dropped.set(board, [...(dropped.get(board) || []), ...keys]);
        labels.push(all.length > 1 ? `${board.id}번 점수판 ${label}` : label);
        if (!tryWrite()) continue;
        console.warn(`${labels.join(', ')} 데이터가 너무 커서 이번 저장에서 제외했습니다(새로고침 시 사라짐). 나머지 값은 정상 저장됨.`);
        return;
      }
      // 로고를 전부 비워도 여전히 용량 초과면(다른 값이 큰 경우 등) 이번 저장만 건너뛴다.
      // 선택된 점수판만 새 값으로 남아 목록과 어긋나지 않게 둘 다 이전 값으로 되돌린다.
      try {
        if (previousState != null) localStorage.setItem(SKEY, previousState);
        if (previousList) localStorage.setItem(BOARDS_KEY, previousList);
      } catch {}
      console.warn('Logo data was too large to save to localStorage; this change will be lost on reload.');
    }catch(e){ console.warn('저장 실패 (' + SKEY + '):', e); }
  }
  /**
   * LocalStorage에서 저장된 state를 불러와 현재 state에 병합.
   *
   * 1) saved를 Object.assign으로 병합 — running 상태도 보존(이전엔 항상 false 리셋했음).
   * 2) running + lastRunningTickMs 있으면 (Date.now - lastRunningTickMs)만큼 seconds에 더해 시계 끊김 보정.
   *    하루(24h) 이상 차이는 stale로 보고 적용 안 함 (브라우저 재시작 등).
   * 3) colors / pk / pkScore / notes 같은 중첩 객체는 default와 shallow merge — 누락 키 보완.
   * 4) PK retention 만료 체크(expireStalePkState).
   * 5) legacy 키(homeLogoManualOverride 등) → 새 키(homeLogoManual)로 마이그레이션.
   * 6) 폰트/노트 폰트 사이즈 sanitize.
   * 7) teamColorOverride 플래그 정규화 (boolean + fixtureId 문자열).
   * 8) 나머지 점수판과 선택을 되살린다(board-storage.js). 옛 기본값 이전으로 다시 저장하는 일은 반드시
   *    그 뒤에 한다. 먼저 저장하면 아직 읽지 않은 점수판 목록을 덮는다.
   * @param {(() => Element)|null} [createRoot] 점수판 화면 요소를 만드는 함수(restoreBoards 참고)
   */
  function restore(createRoot = null){
    try{
      const saved = JSON.parse(localStorage.getItem(SKEY)||'null');
      if (saved) { delete saved.boardId; delete saved.fixtureId; delete saved.tab; delete saved.fromPopout; }
      const migrated = applySavedBoardState(saved, { shared: true });
      if (typeof restoreBoards === 'function') restoreBoards(createRoot);
      if (migrated) persist();
    }catch(e){ console.warn('복원 실패:', e); }
  }

  /**
   * 저장된 공통 설정(배율, 글꼴, 득점자 글자 등)을 검증하고 옛 기본값을 이전한다. 병합 뒤에 부른다.
   * @returns {boolean} 이전한 값이 있어 다시 저장해야 하면 true
   */
  function restoreSharedSettings(saved){
    // 이전 기본 배율만 한 번 올리고, 이후 사용자가 다시 고른 75%는 유지한다.
    const migrateBoardScale = saved && saved.boardScaleDefault85Migrated !== true;
    if (migrateBoardScale && Number(saved.boardScale) === 75) state.boardScale = 85;
    state.boardScaleDefault85Migrated = true;
    // 기존 공통 배율은 두 모드로 옮기되, 이전 기본값 85만 전체화면 기본값 100으로 바꾼다.
    const previousScaleDefaults = saved?.boardScaleDefaults || { windowed: 85, fullscreen: 85 };
    const validScale = value => Number.isFinite(value) && value >= 50 && value <= 125;
    const previousWindowed = validScale(state.boardScale) ? state.boardScale : BOARD_SCALE_DEFAULTS.windowed;
    const previousFullscreen = validScale(saved?.boardScaleFullscreen) ? saved.boardScaleFullscreen : previousWindowed;
    state.boardScale = previousWindowed === previousScaleDefaults.windowed ? BOARD_SCALE_DEFAULTS.windowed : previousWindowed;
    state.boardScaleFullscreen = previousFullscreen === previousScaleDefaults.fullscreen ? BOARD_SCALE_DEFAULTS.fullscreen : previousFullscreen;
    state.boardScaleDefaults = { ...BOARD_SCALE_DEFAULTS };
    state.boardScalePinned = { windowed: saved?.boardScalePinned?.windowed === true, fullscreen: saved?.boardScalePinned?.fullscreen === true };
    const migrateScaleDefaults = saved && JSON.stringify(saved.boardScaleDefaults) !== JSON.stringify(BOARD_SCALE_DEFAULTS);
    state.fontFamily = sanitizeFontFamily(state.fontFamily) || DEFAULT_FONT_FAMILY;
    state.noteFontSize = clampNum(state.noteFontSize, 10, 60, 18);
    state.noteStrokeWidth = clampNum(state.noteStrokeWidth, 0, 10, 1);
    if (!state.teamColorsByFixture || typeof state.teamColorsByFixture !== 'object' || Array.isArray(state.teamColorsByFixture)) state.teamColorsByFixture = {};
    return !!(migrateBoardScale || migrateScaleDefaults);
  }

  /**
   * 저장된 state 하나를 지금 다루는 점수판에 병합하고 정규화한다.
   * @param {object|null} saved 저장값
   * @param {{shared?:boolean}} [options] shared면 공통 설정까지 되살린다(선택된 점수판의 SKEY만 해당)
   * @returns {boolean} 옛 기본값을 이전해 다시 저장해야 하면 true
   */
  function applySavedBoardState(saved, { shared = false } = {}){
    // colors/pk/notes는 중첩 객체이므로 shallow assign 후 기본값으로 누락 키를 보완
    const defaultColors = {...state.colors};
    // running 상태 보존 — 새로고침 사이에도 타이머가 이어지도록 (이전엔 항상 false로 리셋했음)
    if(saved) Object.assign(state, saved);
    const migrated = shared && restoreSharedSettings(saved);
    // 새로고침 사이 경과한 실제 시간을 더해줘서 시계가 끊기지 않게 보정.
    // lastRunningTickMs는 timer.js의 tick()에서 매 틱마다 Date.now()로 갱신 + beforeunload에서 persist.
    if (state.running && state.lastRunningTickMs) {
      const elapsedMs = Date.now() - Number(state.lastRunningTickMs);
      const ONE_DAY = 24 * 60 * 60 * 1000;
      if (elapsedMs > 0 && elapsedMs < ONE_DAY) {
        const secPerTick = Number(state.secPerTick) || 1;
        state.seconds = Number(state.seconds || 0) + (elapsedMs / 1000) * secPerTick;
      }
    }
    state.lastRunningTickMs = 0; // 현재 세션에서 다시 채워짐
    state.colors = Object.assign({}, defaultColors, (saved||{}).colors || {});
    state.pk = Object.assign({home:[],away:[]}, (saved||{}).pk || {});
    state.pkScore = Object.assign({home:null,away:null}, (saved||{}).pkScore || {});
    state.notes = Object.assign({home:'',away:''}, (saved||{}).notes || {});
    state.pkScore.home = normalizePenaltyScore(state.pkScore.home);
    state.pkScore.away = normalizePenaltyScore(state.pkScore.away);
    state.pkLastExitedAt = Math.max(0, Number(state.pkLastExitedAt) || 0);
    state.psoModeForced = state.psoModeForced === true;
    state.psoModeFixtureId = state.psoModeForced ? String(state.psoModeFixtureId ?? '') : null;
    expireStalePkState();
    const legacyHomeManual = !!state.homeLogoManualOverride;
    const legacyAwayManual = !!state.awayLogoManualOverride;
    state.homeLogoManual = typeof state.homeLogoManual === 'string' ? state.homeLogoManual : '';
    state.awayLogoManual = typeof state.awayLogoManual === 'string' ? state.awayLogoManual : '';
    if(!state.homeLogoManual && legacyHomeManual && state.homeLogo) state.homeLogoManual = state.homeLogo;
    if(!state.awayLogoManual && legacyAwayManual && state.awayLogo) state.awayLogoManual = state.awayLogo;
    if(state.manualMode){
      // 자동 경기에서 이어 받은 표시 로고도 수동 모드의 새로고침에서는 유지한다.
      state.homeLogo = state.homeLogoManual || state.homeLogo || '';
      state.awayLogo = state.awayLogoManual || state.awayLogo || '';
    }else{
      if(legacyHomeManual && !('homeLogoManual' in (saved || {}))) state.homeLogo = '';
      if(legacyAwayManual && !('awayLogoManual' in (saved || {}))) state.awayLogo = '';
    }
    delete state.homeLogoManualOverride;
    delete state.awayLogoManualOverride;
    const savedName = key => [true, 'short'].includes(saved?.boardLongNames?.[key]) && saved.boardLongNames[key];
    state.boardLongNames = { teamName: savedName('teamName'), scorer: savedName('scorer') };
    state.teamColorOverride = !!state.teamColorOverride;
    state.teamColorOverrideFixtureId = String(state.teamColorOverrideFixtureId || '').trim() || null;
    // 기존에 마지막 경기 한 개만 저장했던 사용자 설정도 경기별 저장소로 이어 받는다.
    if (!state.teamColorsByFixture[state.teamColorOverrideFixtureId]) saveFixtureTeamColors();
    state.leagueId = saved?.leagueId ?? null;
    state.leagueLogoUrl = saved?.leagueLogoUrl ?? null;
    return migrated;
  }
