/**
 * [라인업 저장소: 경기별 수동값과 공통 상태]
 * 라인업 관련 모듈이 공유하는 복제/표시 헬퍼, 현재 경기·모달 상태, 수동 override 저장을 제공한다.
 * 다른 lineup 모듈보다 먼저 로드하며, 화면 합성은 lineup-data.js와 lineup-render.js에 맡긴다.
 *
 * 저장 흐름:
 *  1. 경기 ID로 항목을 읽고 만료/손상된 저장값을 정리한다. 수동값의 유효 기간은 7일이다.
 *  2. 홈/원정의 명단·감독과 경기 공통 주심/장소를 구분해 필요한 필드만 병합한다.
 *  3. 필드별 초기화는 나머지 팀/경기 공통 필드를 보존하고, 실제로 빈 항목만 제거한다.
 *  4. 저장된 API 기준 정보는 이후 응답과 비교해 수동값을 계속 적용할지 판단하는 데 사용한다.
 *
 * lineupPanelState의 열린 모달/그리드 편집 상태는 메모리 상태이다. 이를 localStorage에 저장한
 * 확정 수동값과 구분해야 폴링 중 임시 편집 내용과 실제 표시 데이터가 섞이지 않는다.
 */
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// [라인업 패널 / 공통 유틸 + 수동 입력 저장소]
// dpEscape/clonePlayers 등 lineup-data.js, lineup-render.js, lineup-manual-modal.js가
// 공유하는 저수준 유틸 + lineupPanelState(현재 표시 중인 fixture/모달/그리드 상태) +
// fixture 단위 수동 override(localStorage, TTL 7일) CRUD. 다른 lineup-*.js 파일보다
// 먼저 로드되어야 한다.
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// [상세 패널 / 라인업] 교체 명단·부상자 명단·선발 라인업 렌더와 수동 입력, 전술판 동기화
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
const DETAIL_MANUAL_STORAGE_KEY = 'obs.detail.manual.v1';
const DETAIL_MANUAL_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const DETAIL_DEFAULT_FORMATION = '4-3-3';
const DETAIL_BENCH_ROWS = 18;
/** 빈 슬롯에 직접 입력한 선수의 기본 프로필 사진. */
function getManualSlotPhotoUrl() {
  const path = 'resources/imgs/manual-player.png';
  return typeof appAssetPath === 'function' ? appAssetPath(path) : path;
}

/** ID 0의 누락 사진이나 공급자의 0.png 대신 저장소의 기본 프로필을 사용한다. */
function getLineupPlayerPhotoUrl(player) {
  const photo = player?.photoUrl || player?.playerPhotoUrl || '';
  return Number(player?.playerId) === 0 && (!photo || /\/0\.png(?:[?#]|$)/.test(photo))
    ? getManualSlotPhotoUrl() : photo;
}
const DETAIL_INJURY_ROWS = 12;
const DETAIL_SIDE_TITLES = { home: '홈', away: '원정' };
const DETAIL_PANEL_BALANCE_EPSILON_PX = 1;

const lineupPanelState = {
  lastFixture: null,
  // 원본에 수동 명단과 선수 ID를 합쳤지만 교체 IN·OUT은 적용하지 않은 시점이다.
  // 이미 교체된 화면에서 선발을 다시 읽으면 벤치로 내려간 선수가 최초 선발에서 빠진다.
  beforeSubstitutions: null,
  // 현재 화면에 연결된 편집기만 둔다. 다른 팀의 폼은 활성 편집기의 other에 보관한다.
  currentEditor: null,
  manualModal: null,
  // 그리드 모드 모달 편집 중 상태 (열려있을 때만 non-null):
  //   { side, formation, slotPlayerIds: [11 players], players: { [pid]: playerInfo } }
  gridState: null,
};

let detailBenchBalanceRaf = 0;
let detailBenchResizeObserver = null;

/** HTML에 안전하게 삽입하기 위해 `& < > " '`를 entity로 escape. innerHTML 합성 시 사용. */
function dpEscape(value) {
  return displayText(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[char]));
}

/** tactics.js의 포메이션 좌표 map(TACTICS_FM)을 안전하게 반환. 없으면 빈 객체. */
function getTacticsFormationMap() {
  return typeof TACTICS_FM !== 'undefined' && TACTICS_FM ? TACTICS_FM : {};
}

/** tactics.js의 포지션 라벨 map(TACTICS_LABELS) 안전 반환. */
function getTacticsLabelMap() {
  return typeof TACTICS_LABELS !== 'undefined' && TACTICS_LABELS ? TACTICS_LABELS : {};
}

/**
 * 그리드 모드(initGridState/lineup-data.js gridByPlayerId)에서 선수를 구분하는 안정적인 키.
 * playerId=0(미해결)인 선수가 한 팀에 여럴 있으면 전부 같은 키로 충돌하므로,
 * 같은 startXi 배열 안 인덱스로 구분한다. 두 호출부(initGridState, buildEffectiveFixtureData)
 * 모두 lineupPanelState.lastFixture의 같은 startXi 배열을 같은 순서로 순회하므로 인덱스가 안정적이다.
 */
function buildLineupRosterKey(player, index) {
  const pid = Number(player?.playerId);
  return pid ? String(pid) : `0:${index}`;
}

/** ID 연결/닉네임 변경 전의 선수 키. 경기와 진영은 저장소에서 별도로 구분한다. */
function buildCaptainPlayerKey(player) {
  if (!player) return '';
  if (player._captainKey) return player._captainKey;
  const pid = Number(player.playerId);
  if (pid) return `id:${pid}`;
  const name = String(player.origName || player.name || player.playerName || '').trim();
  return name ? `n:${name}` : '';
}

/** 선수 배열 깊은 복사 (1-depth). null 항목 제거. 입력이 배열 아니면 빈 배열. */
function clonePlayers(players) {
  return Array.isArray(players) ? players.filter(Boolean).map(player => ({ ...player, photoUrl: getLineupPlayerPhotoUrl(player) || null })) : [];
}

/** 부상자 배열 깊은 복사 (1-depth). null 제거. */
function cloneInjuries(injuries) {
  return Array.isArray(injuries) ? injuries.filter(Boolean).map(injury => ({ ...injury })) : [];
}

/** lineup 객체 + 내부 startXi/substitutes/coach까지 1-depth 복사. effectiveData 합성 시 사용. */
function cloneLineup(lineup) {
  if (!lineup) return lineup;
  return {
    ...lineup,
    startXi: clonePlayers(lineup.startXi),
    substitutes: clonePlayers(lineup.substitutes),
    coach: lineup.coach ? { ...lineup.coach } : lineup.coach,
  };
}

/** fixture 응답에서 fixtureId 문자열 추출. 없거나 공백이면 빈 문자열. */
function getFixtureIdFromData(data) {
  return String(data?.matchInfo?.fixtureId ?? '').trim();
}

/** 현재 패널이 표시 중인 fixtureId. 모달의 저장 키 / 수동 store 키로 사용. */
function getActiveFixtureId() {
  return getFixtureIdFromData(lineupPanelState.lastFixture);
}

/** 감독 이름 sanitize. 빈 값/null/undefined/하이픈 단독은 빈 문자열 반환 (UI에서 placeholder). */
function normalizeCoachName(name) {
  const value = String(name ?? '').trim();
  if (!value) return '';
  if (/^(null|undefined|-)$/i.test(value)) return '';
  return value;
}

/**
 * 감독 수동 입력 시점의 API 감독 식별 키 — coachId가 있으면 id, 없으면 이름.
 * 수동 감독명은 저장 당시의 이 키(coachApiBaseline)와 지금 API 키가 같을 때만 적용되고,
 * 폴링으로 API가 다른 감독(새 정보)을 주면 수동값 대신 API 값을 그대로 쓴다.
 * id 기준이라 같은 감독의 이름 표기만 바뀌는 경우(coaches.csv 한글화 등)는 새 정보로 보지 않는다.
 */
function getCoachApiBaselineKey(lineupLike) {
  const coach = lineupLike?.coach;
  const id = Number(coach?.coachId) || 0;
  // 표시 쪽(pickName)과 같은 이름 필드를 본다 — name이 비어 있으면 nameKoLong.
  const name = normalizeCoachName(coach?.name) || normalizeCoachName(coach?.nameKoLong);
  // id가 있어도 이름이 없으면 ":noname"을 붙인다 - 이름 없이 id만 오던 감독의 이름이 나중에 들어오면
  // 키가 바뀌어 수동값 대신 API 값을 쓰게 된다. 이름 표기만 바뀌는 경우(한글화 등)는 키가 그대로.
  if (id) return name ? `id:${id}` : `id:${id}:noname`;
  return name ? `n:${name}` : '';
}

/**
 * 저장된 감독 기준값과 지금 API 키 비교. ":noname" 도입 전에 저장된 "id:N"(당시 이름이 없던 경우 포함)은
 * 지금도 이름이 없으면 같은 것으로 본다 - 기존 수동 입력이 사라지지 않도록.
 */
function coachApiBaselineMatches(stored, current) {
  return stored === current || (/^id:\d+$/.test(stored) && current === `${stored}:noname`);
}

/**
 * 교체 명단 수동 입력 시점의 API 교체 명단 식별 키 — 선수 키(buildLineupRosterKey 규칙, id=0이면 이름)를
 * 정렬해 이은 문자열. API 명단이 비어 있으면 ''. 수동 교체 명단은 저장 당시의 이 키(benchApiBaseline)와
 * 지금 API 키가 같을 때만 적용되고, API가 다른 명단(새 정보)을 주면 API 값을 그대로 쓴다.
 */
function getBenchApiBaselineKey(lineupLike) {
  // playerStats로 추정한 라인업은 API 교체 명단이 아니다 - 추정 전 원래 API 라인업(_apiLineup) 기준.
  if (lineupLike?._inferredFromPlayerStats) return getBenchApiBaselineKey(lineupLike._apiLineup || null);
  const subs =Array.isArray(lineupLike?.substitutes) ? lineupLike.substitutes.filter(Boolean) : [];
  return subs
    .map(player => {
      const pid = Number(player?.playerId) || 0;
      return pid ? `id:${pid}` : `n:${String(player?.origName || player?.name || '').trim()}`;
    })
    .sort()
    .join('|');
}

// ─── 수동 입력 저장소 (fixture 단위) ──────────────────────────────────────
// localStorage(DETAIL_MANUAL_STORAGE_KEY)에 fixtureId 기준으로 override를 보관하고,
// API 응답에 얹어서 실제 렌더 데이터로 사용. TTL은 7일.

/**
 * 저장소 raw 읽고 만료/빈 entry 정리 후 반환.
 * 1) JSON 파싱 실패 시 빈 객체.
 * 2) expiresAt 지났거나 sanitize 결과 빈 entry는 제거.
 * 3) 정리된 결과가 있으면 즉시 다시 저장.
 */
function readManualStore() {
  let parsed = {};
  try {
    parsed = JSON.parse(localStorage.getItem(DETAIL_MANUAL_STORAGE_KEY) || '{}') || {};
  } catch {}

  let dirty = false;
  const now = Date.now();
  Object.keys(parsed).forEach(fixtureId => {
    const entry = parsed[fixtureId];
    const expiresAt = Number(entry?.expiresAt);
    const isExpired = !Number.isFinite(expiresAt) || expiresAt < now;
    if (!entry || typeof entry !== 'object' || isExpired || isManualEntryEmpty(entry)) {
      delete parsed[fixtureId];
      dirty = true;
    }
  });

  if (dirty) writeManualStore(parsed);
  return parsed;
}

/**
 * localStorage는 용량이 부족하거나 사이트 저장이 차단되면 setItem에서 예외를 던질 수 있다.
 * 메모리 객체에 수정값이 있다는 사실만으로 저장 성공을 판정할 수 없다. 편집창이 실패 시
 * 입력을 보존하고 재시도할 수 있도록 직렬화와 쓰기가 모두 끝난 경우에만 true를 반환한다.
 */
function writeManualStore(store) {
  try {
    localStorage.setItem(DETAIL_MANUAL_STORAGE_KEY, JSON.stringify(store));
    return true;
  } catch { return false; }
}

/**
 * 한 side의 수동 입력 데이터를 저장 형식으로 정규화.
 *
 * - lineup: startXi 풀폼(11명+포메이션) 또는 grid-only(formation+gridByPlayerId) 두 모드 지원.
 * - bench: API 기준 키가 있으면 전체 삭제를 뜻하는 빈 배열도 보존한다.
 * - injuries: 빈 배열은 키 자체 제외(저장 공간 절약).
 * - coachName: 공백 trim 후 빈 값이면 키 제외.
 *
 * 결과가 빈 객체면 null 반환 — 호출자가 store에서 키를 지울지 판단.
 */
function sanitizeManualSideData(sideData) {
  const next = {};
  if (Array.isArray(sideData?.currentLineup?.startXi) && sideData.currentLineup.startXi.length === 11
      && Array.isArray(sideData.currentLineup.substitutes)) {
    next.currentLineup = sideData.currentLineup;
    next.lineupSource = sideData.lineupSource === 'previous' ? 'previous' : 'current';
  }
  if (typeof sideData?.captainKey === 'string' && /^(id|n):.+/.test(sideData.captainKey)) {
    next.captainKey = sideData.captainKey;
  }

  if (sideData?.previousNames?.fixtureId && Array.isArray(sideData.previousNames.changes)
      && (sideData.previousNames.changes.length || sideData.previousNames.benchOrder?.length
        || sideData.previousNames.removed?.length)) next.previousNames = sideData.previousNames;
  // 마지막 후보를 지워 bench 배열이 비어도 복원 경로는 남긴다. 지난 경기와 별도로 작성한
  // 오늘 명단은 각각 previousNames.removed와 currentLineup.removed 안에 보관한다.
  if (sideData?.removedBench?.length) next.removedBench = sideData.removedBench;

  // manualSide.lineup 두 가지 모드:
  //   (A) startXi 풀폼 — 사용자가 11명 + 포메이션을 직접 입력 (API 라인업 자체가 없을 때).
  //   (B) gridByPlayerId — API 라인업은 있지만 포메이션이 없는 경우.
  //       API startXi를 보존한 채 formation + 선수별 grid 매핑만 override.
  if (sideData?.lineup) {
    const formation = (sideData.lineup.formation || '').trim() || null;
    const hasStartXiArr = Array.isArray(sideData.lineup.startXi) && sideData.lineup.startXi.length > 0;
    const gridByPlayerId = sideData.lineup.gridByPlayerId;
    const hasGrids = gridByPlayerId && typeof gridByPlayerId === 'object'
      && Object.keys(gridByPlayerId).length > 0;
    const numberByPlayerId = { ...sideData.lineup.numberByPlayerId };
    const hasNumbers = Object.keys(numberByPlayerId).length > 0;

    if (hasStartXiArr) {
      next.lineup = { formation, startXi: clonePlayers(sideData.lineup.startXi) };
    } else if ((hasGrids && formation) || hasNumbers) {
      next.lineup = { formation, gridByPlayerId: formation ? { ...gridByPlayerId } : {}, numberByPlayerId, manualSlots: formation ? clonePlayers(sideData.lineup.manualSlots || []) : [] };
      if (sideData.lineup.previousFixtureId) next.lineup.previousFixtureId = sideData.lineup.previousFixtureId;
    }
  }

  if (Array.isArray(sideData?.bench) && (sideData.bench.length || typeof sideData.benchApiBaseline === 'string')) {
    next.bench = clonePlayers(sideData.bench);
    // 마지막 선수를 지운 빈 명단도 API 기준 키와 함께 보존한다.
    if (typeof sideData.benchApiBaseline === 'string') next.benchApiBaseline = sideData.benchApiBaseline;
  }

  if (Array.isArray(sideData?.injuries) && sideData.injuries.length) {
    next.injuries = cloneInjuries(sideData.injuries);
  }

  if (String(sideData?.coachName || '').trim()) {
    next.coachName = String(sideData.coachName).trim();
    // 수동 입력 당시의 API 감독 키 — 감독명이 있을 때만 의미가 있어 같이 보존.
    if (typeof sideData.coachApiBaseline === 'string') next.coachApiBaseline = sideData.coachApiBaseline;
  }

  return Object.keys(next).length ? next : null;
}

/** entry가 사용자 입력이 하나도 없는지 — 주심+경기장+양 사이드 모두 비면 true. store 정리 판단용. */
function isManualEntryEmpty(entry) {
  const refereeEmpty = !String(entry?.refereeName || '').trim();
  const venueEmpty = !String(entry?.venueName || '').trim();
  return refereeEmpty && venueEmpty && !sanitizeManualSideData(entry?.home) && !sanitizeManualSideData(entry?.away);
}

// fixture 단위로 저장되는 주심 이름 — entry 최상단(home/away와 동급)에 보관.
// updateManualEntry는 side 단위라 별도 헬퍼 사용.
function setManualReferee(fixtureId, value) {
  if (!fixtureId) return;
  const trimmed = String(value || '').trim();
  const store = readManualStore();
  const current = store[fixtureId] && typeof store[fixtureId] === 'object'
    ? { ...store[fixtureId] }
    : { home: {}, away: {} };

  if (trimmed) current.refereeName = trimmed;
  else delete current.refereeName;

  if (isManualEntryEmpty(current)) {
    delete store[fixtureId];
  } else {
    store[fixtureId] = {
      ...current,
      savedAt: Date.now(),
      expiresAt: Date.now() + DETAIL_MANUAL_TTL_MS,
    };
  }
  writeManualStore(store);
}

// fixture 단위로 저장되는 경기장 이름 — 주심과 동일하게 entry 최상단에 보관(setManualReferee와 같은 흐름).
function setManualVenue(fixtureId, value) {
  if (!fixtureId) return;
  const trimmed = String(value || '').trim();
  const store = readManualStore();
  const current = store[fixtureId] && typeof store[fixtureId] === 'object'
    ? { ...store[fixtureId] }
    : { home: {}, away: {} };

  if (trimmed) current.venueName = trimmed;
  else delete current.venueName;

  if (isManualEntryEmpty(current)) {
    delete store[fixtureId];
  } else {
    store[fixtureId] = {
      ...current,
      savedAt: Date.now(),
      expiresAt: Date.now() + DETAIL_MANUAL_TTL_MS,
    };
  }
  writeManualStore(store);
}

/** fixtureId의 수동 entry 전체 반환 (home/away/refereeName/venueName 포함). 없으면 null. */
function getManualEntry(fixtureId) {
  if (!fixtureId) return null;
  return readManualStore()[fixtureId] || null;
}

/**
 * fixtureId 하나의 수동 입력 중, options에서 true로 켠 항목만 선택적으로 삭제.
 * options: { lineup, bench, injuries, coachName, referee, venue } (boolean, 기본 전부 false).
 *   - lineup/bench/injuries/coachName: home/away 양쪽에서 함께 지움
 *     (lineup엔 포메이션+그리드/풀폼 라인업이 같이 들어있어 따로 못 나눔).
 *   - referee: entry 최상단 refereeName (양 팀 공통이라 side 구분 없음).
 *   - venue: entry 최상단 venueName (주심과 동일하게 양 팀 공통).
 * 다른 fixture의 저장값이나 선수 ID/닉네임 연결(player-id-resolve.js, 별도 storage key)은
 * 건드리지 않음 — "캐시 초기화"가 API 응답 캐시만 지우고 이 store는 그대로 두는 것과
 * 반대로, 이 함수는 이 store의 해당 fixture 항목 중 선택한 필드만 지운다.
 * 실제로 뭔가 지워졌으면 true, 지울 게 없었으면 false.
 */
function clearManualEntryFields(fixtureId, options = {}) {
  if (!fixtureId) return false;
  const store = readManualStore();
  const current = store[fixtureId];
  if (!current || typeof current !== 'object') return false;

  const next = {
    ...current,
    home: { ...(current.home || {}) },
    away: { ...(current.away || {}) },
  };
  let changed = false;

  ['home', 'away'].forEach(side => {
    if (options.lineup && next[side].currentLineup) {
      delete next[side].currentLineup;
      delete next[side].lineupSource;
      changed = true;
    } else if (options.bench && next[side].currentLineup) {
      next[side].currentLineup = { ...next[side].currentLineup, substitutes: [], removed: [] };
      changed = true;
    }
    if (options.bench && next[side].removedBench) {
      delete next[side].removedBench;
      changed = true;
    }
    if (options.lineup && next[side].previousNames) {
      delete next[side].previousNames;
      changed = true;
    }
    ['lineup', 'bench', 'injuries', 'coachName'].forEach(field => {
      if (options[field] && next[side][field] !== undefined) {
        delete next[side][field];
        if (field === 'coachName') delete next[side].coachApiBaseline;
        if (field === 'bench') delete next[side].benchApiBaseline;
        changed = true;
      }
    });
  });
  if (options.referee && next.refereeName !== undefined) {
    delete next.refereeName;
    changed = true;
  }
  if (options.venue && next.venueName !== undefined) {
    delete next.venueName;
    changed = true;
  }

  if (!changed) return false;

  if (isManualEntryEmpty(next)) {
    delete store[fixtureId];
  } else {
    store[fixtureId] = { ...next, savedAt: Date.now(), expiresAt: Date.now() + DETAIL_MANUAL_TTL_MS };
  }
  writeManualStore(store);
  return true;
}

/** fixtureId+side의 수동 데이터 부분만 반환. 모달 진입 시 기존 값 미리 채우는 용도. */
function getManualSideData(fixtureId, side) {
  return getManualEntry(fixtureId)?.[side] || null;
}

/**
 * 한 side의 수동 데이터를 updater 함수로 변형 후 저장.
 *
 * 1) store에서 현재 entry draft 만들기(home/away 분리 복사).
 * 2) updater(현재 side draft) → 결과를 sanitize.
 * 3) sanitize 결과가 있으면 draft에 반영, 없으면 해당 side 키 제거.
 * 4) entry가 완전히 비면 store에서 fixtureId 자체 제거, 아니면 savedAt/expiresAt 갱신해 저장.
 * 5) refereeName 등 top-level 필드는 보존하면서 home/away만 교체.
 */
function updateManualEntry(fixtureId, side, updater) {
  if (!fixtureId || !side || typeof updater !== 'function') return null;

  const store = readManualStore();
  updateManualSideInStore(store, fixtureId, side, updater);
  return writeManualStore(store) ? store[fixtureId] || null : null;
}

// 양 팀 초안을 한 번에 저장할 수 있도록 메모리에서 한 팀씩 갱신한다.
function updateManualSideInStore(store, fixtureId, side, updater) {
  const current = store[fixtureId] && typeof store[fixtureId] === 'object'
    ? store[fixtureId]
    : { home: {}, away: {} };

  const draft = {
    home: { ...(current.home || {}) },
    away: { ...(current.away || {}) },
  };

  const updated = updater({ ...(draft[side] || {}) }) || {};
  const sanitizedSide = sanitizeManualSideData(updated);

  if (sanitizedSide) draft[side] = sanitizedSide;
  // delete draft[side] 대신 undefined 대입: 아래 `{ ...current, ...draft }` 병합에서
  // draft에 side 키 자체가 없으면 spread가 current의 옛 값을 그대로 통과시켜버려서
  // (스프레드는 source에 없는 키를 지우지 못함) "삭제"가 반영되지 않는 버그가 있었음.
  // undefined를 명시적으로 대입해야 병합 시 실제로 덮어써서 지워지고,
  // JSON.stringify는 undefined 값 키를 자동으로 빼므로 저장되는 모양도 깨끗하게 유지된다.
  else draft[side] = undefined;

  // refereeName 등 top-level 필드는 draft에 없으므로, current와 합친 결과로 비어있는지 판단해야
  // home/away만 비워도 기존 refereeName이 남아있는 entry를 통째로 지우는 사고를 막는다.
  if (isManualEntryEmpty({ ...current, ...draft })) {
    delete store[fixtureId];
  } else {
    // 기존 top-level 필드 (refereeName 등)를 보존하면서 새 home/away와 병합
    store[fixtureId] = {
      ...current, // 기존 refereeName, savedAt 등 모두 유지
      ...draft,   // draft.home, draft.away로 덮어쓰기
      savedAt: Date.now(),
      expiresAt: Date.now() + DETAIL_MANUAL_TTL_MS,
    };
  }
}

/**
 * 수동 entry에서 특정 종류(lineup/bench/injury/coach)만 골라 삭제.
 * 패널 내 "수동값 삭제" 버튼이 호출. 다른 종류 입력은 그대로 유지.
 */
function deleteManualKind(fixtureId, side, kind) {
  updateManualEntry(fixtureId, side, sideData => {
    if (kind === 'lineup') delete sideData.lineup;
    if (kind === 'bench') { delete sideData.bench; delete sideData.benchApiBaseline; delete sideData.removedBench; }
    if (kind === 'injury') delete sideData.injuries;
    if (kind === 'coach') { delete sideData.coachName; delete sideData.coachApiBaseline; }
    return sideData;
  });
}
