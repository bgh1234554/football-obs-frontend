/**
 * [이벤트 패널: 교체 보완·행 생성·최신순 표시]
 * 경기 이벤트를 표시용으로 분류하고 공통 시간 판정/필터/수동 편집 UI와 연결한다.
 *
 * 처리 흐름:
 *  1. 교체의 빈 이름은 출전 스탯과 명단으로 보완하고 저장된 수동 연결을 우선 반영한다.
 *  2. 골·카드·교체·VAR 등의 표시 종류와 선수 이름/코멘트를 정리한다.
 *  3. event-time.js의 정렬 키와 구간 마커로 최신순 목록을 만들고 필터를 적용한다.
 *  4. 행 재사용/신규 표시를 처리한 뒤 가용 폭에 맞춰 글자를 피팅한다.
 *  5. 렌더 결과는 신규 이벤트 표시 모듈에 알리고, 편집은 event-hide.js의 팝업/재적용 경로로 연결한다.
 *
 * 교체 추론 함수는 라인업·전술판에서도 호출한다. DOM 렌더 전용 코드와 데이터 보완 코드를
 * 분리해 두어 같은 경기의 여러 화면이 서로 다른 IN 이름이나 수동 연결을 사용하지 않게 한다.
 */
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// [이벤트 패널 / 문자중계 타임라인]
// [data-events-panel]을 가진 화면에 fixture.events를 최신순으로 렌더한다.
// 작은 캠의 이벤트 칼럼과 큰 캠의 패널 순환이 같은 렌더/분류 규칙을 공유한다.
//
// 주요 동작:
// - 시간 기준 내림차순 정렬 (최신이 위)
// - 같은 선수가 두 번째 옐로우 카드 받은 뒤 레드 카드 이벤트가 오면 "경고 누적 퇴장"으로 자동 분류
// - 이벤트 종류별 좌측 색깔 막대 + 아이콘 + 한글 라벨
// - 골/카드/교체/VAR/PK 미스/자책골 등 9가지 케이스 분기
// - 한 줄 폭 안 들어가면 폰트 점진 축소 (10px까지). 그 이하로 가야 하면 wrap 허용.
// - comments 필드(예: "Foul last man") 있으면 보조 줄에 작은 글씨로 표시
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

const EVENTS_PANEL_FONT_DEFAULT = 15;
const SUBST_OVERRIDE_STORAGE_KEY = 'obs.subst.override.v1';
const EVENTS_PANEL_FONT_MIN = 10;
const EVENTS_PANEL_ROW_ANIM_MS = 340;
const EVENTS_PANEL_ROW_ENTER_OFFSET_PX = 16;
// 새 이벤트 row의 팀 컬러 글로우(.ev-row-new, css/panels/events-panel.css @keyframes ev-row-glow)
// 지속 시간. 진입 슬라이드/페이드(EVENTS_PANEL_ROW_ANIM_MS)보다 길게 둬서 글로우가 눈에 띄게
// 한 번 확실히 보이게 한다 — CSS의 애니메이션 duration과 반드시 같은 값이어야 함(둘 다 900ms).
const EVENTS_PANEL_ROW_GLOW_MS = 900;
const EVENTS_PANEL_FILTER_STORAGE_KEY = 'obs.eventsPanel.filters.v1';
const EVENTS_PANEL_FILTER_ORDER = [
  'goal',
  'pk-goal',
  'own-goal',
  'pk-miss',
  'yellow-card',
  'red-card',
  'cumulative-red',
  'subst',
  'var',
  'var-card-upgrade',
  'var-red-card-cancel',
  'var-goal-cancel',
  'var-penalty-cancel',
  'var-goal-confirm',
  'var-penalty-confirm',
];
const eventsPanelFilterState = {
  isOpen: false,
  disabledKeys: evLoadDisabledFilterKeys(),
};

/** localStorage(필터 키)에서 비활성 카테고리 Set 복원. 손상되면 빈 Set. */
function evLoadDisabledFilterKeys() {
  try {
    const raw = localStorage.getItem(EVENTS_PANEL_FILTER_STORAGE_KEY);
    const parsed = JSON.parse(raw || '[]');
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.map(value => String(value || '').trim()).filter(Boolean));
  } catch {
    return new Set();
  }
}

/** 현재 비활성 카테고리 Set을 localStorage에 직렬화 저장. */
function evSaveDisabledFilterKeys() {
  try {
    localStorage.setItem(
      EVENTS_PANEL_FILTER_STORAGE_KEY,
      JSON.stringify(Array.from(eventsPanelFilterState.disabledKeys))
    );
  } catch {}
}

/** 카테고리 키가 활성 상태인지 — disabledKeys Set에 없으면 true. */
function evIsFilterEnabled(key) {
  return !eventsPanelFilterState.disabledKeys.has(key);
}

/** 카테고리 단일 토글. enabled=true면 Set에서 제거, false면 추가. 직후 영속화. */
function evSetFilterEnabled(key, enabled) {
  const normalized = String(key || '').trim();
  if (!normalized) return;
  if (enabled) eventsPanelFilterState.disabledKeys.delete(normalized);
  else eventsPanelFilterState.disabledKeys.add(normalized);
  evSaveDisabledFilterKeys();
}

/** 여러 카테고리를 한 번에 같은 상태로 토글. "전체 표시"/"전체 숨김" 버튼용. */
function evSetAllFilters(filterKeys, enabled) {
  Array.from(new Set((Array.isArray(filterKeys) ? filterKeys : []).map(key => String(key || '').trim()).filter(Boolean)))
    .forEach(key => evSetFilterEnabled(key, enabled));
}

/** 필터 옵션 정렬용 가중치 — EVENTS_PANEL_FILTER_ORDER의 인덱스, 누락이면 큰 값. */
function evFilterSortWeight(key) {
  const index = EVENTS_PANEL_FILTER_ORDER.indexOf(String(key || ''));
  return index >= 0 ? index : EVENTS_PANEL_FILTER_ORDER.length + 100;
}

/** 이벤트 type이 target과 case-insensitive 일치하는지. */
function evTypeIs(ev, type) {
  return String(ev?.type || '').toLowerCase() === String(type || '').toLowerCase();
}

/** detail이 target과 case-insensitive + trim 일치하는지. API 데이터 잡음 흡수. */
function evDetailIs(detail, target) {
  return String(detail || '').trim().toLowerCase() === String(target || '').trim().toLowerCase();
}

/** 승부차기 분류와 구간 판정은 detail/comments의 같은 표기 규칙을 사용한다. */
function evIsPenaltyShootoutEvent(ev) {
  return evTimeIsShootout(ev);
}

/**
 * VAR detail 문자열을 파싱해 4종 필터 키 + 표시용 텍스트로 분리.
 * "Goal cancelled - Offside" → { key: 'goal-cancel', displayDetail: 'Goal cancelled', displayComment: 'Offside' }
 * 매칭 안 되는 detail이면 key는 빈 값.
 */
function evParseVarDetail(detail) {
  const raw = String(detail || '').trim();
  if (!raw) return { key: '', displayDetail: '', displayComment: '' };

  const match = raw.match(/^([^-]+?)(?:\s*-\s*(.+))?$/);
  const head = String(match?.[1] || raw).trim();
  const reason = String(match?.[2] || '').trim();
  const normalizedHead = head.toLowerCase();

  if (normalizedHead === 'goal disallowed'
    || normalizedHead === 'goal cancelled'
    || normalizedHead === 'goal canceled') {
    return { key: 'goal-cancel', displayDetail: 'Goal cancelled', displayComment: reason };
  }
  if (normalizedHead === 'penalty disallowed'
    || normalizedHead === 'penalty cancelled'
    || normalizedHead === 'penalty canceled') {
    return { key: 'penalty-cancel', displayDetail: 'Penalty cancelled', displayComment: reason };
  }
  if (normalizedHead === 'goal confirmed') {
    return { key: 'goal-confirm', displayDetail: 'Goal Confirmed', displayComment: reason };
  }
  if (normalizedHead === 'penalty confirmed') {
    return { key: 'penalty-confirm', displayDetail: 'Penalty confirmed', displayComment: reason };
  }
  return { key: '', displayDetail: head, displayComment: reason };
}

/** VAR detail에서 4종 필터 키만 빠르게 꺼내는 헬퍼. evParseVarDetail의 1-필드 shortcut. */
function evVarDetailKey(detail) {
  return evParseVarDetail(detail).key;
}

/** 카드 판정 변경은 실제 퇴장을 뜻하지 않는다. 퇴장은 별도의 Card 이벤트로 판단한다. */
function evIsVarCardUpgrade(ev) {
  return evTypeIs(ev, 'Var') && /^card upgrade(?: confirmed)?$/i.test(evParseVarDetail(ev.detail).displayDetail);
}

/**
 * VAR로 퇴장(레드 카드)이 취소된 판정. VAR 골 취소처럼 전용 라벨/아이콘/필터로 구분한다.
 * API 표기("Red card cancelled", 미국식 "canceled")를 모두 받는다.
 */
function evIsVarRedCardCancel(ev) {
  return evTypeIs(ev, 'Var') && /^red card cancell?ed$/i.test(evParseVarDetail(ev.detail).displayDetail);
}

// ─── 교체 선수 수동 연동 저장소 ───────────────────────────────────────────────
// API에서 OUT/IN 선수 정보가 null인 경우, 사용자가 직접 선택한 선수를
// fixtureId + 이벤트 복합키 기준으로 저장.
// 복합키: side|elapsed|extra|playerId|assistId — 이벤트 패널·라인업 패널 양쪽에서 동일하게 생성 가능.

function evSubstEventKey(ev) {
  // evPatchSubstEvents가 패치/ID 리매핑 전 원본 이벤트 기준으로 새겨둔 키를 우선한다.
  // 화면에 그려지는 이벤트는 override 적용·alt ID 연결로 playerId/assistId가 바뀐 뒤라,
  // 그대로 다시 계산하면 저장된 키와 어긋나 초기화/재선택이 엉뚱한 키를 건드린다.
  if (ev?._evSubstKey) return ev._evSubstKey;
  return [
    ev?.side || '',
    Number(ev?.elapsed ?? 0),
    Number(ev?.extra ?? 0),
    Number(ev?.playerId ?? 0),
    Number(ev?.assistId ?? 0),
    ev?.id ?? ev?.origIndex ?? '',
  ].join('|');
}

function evLoadSubstOverrides() {
  try { return JSON.parse(localStorage.getItem(SUBST_OVERRIDE_STORAGE_KEY) || '{}') || {}; }
  catch { return {}; }
}

function evSaveSubstOverrides(data) {
  try { localStorage.setItem(SUBST_OVERRIDE_STORAGE_KEY, JSON.stringify(data)); } catch {}
}

function evGetSubstOverride(fixtureId, ev, field) {
  if (!fixtureId) return null;
  const key = evSubstEventKey(ev);
  return evLoadSubstOverrides()[fixtureId]?.[key]?.[field] || null;
}

function evSetSubstOverride(fixtureId, ev, field, playerInfo) {
  if (!fixtureId) return;
  const key = evSubstEventKey(ev);
  const store = evLoadSubstOverrides();
  if (!store[fixtureId]) store[fixtureId] = {};
  if (!store[fixtureId][key]) store[fixtureId][key] = {};
  store[fixtureId][key][field] = playerInfo;
  evSaveSubstOverrides(store);
}

/** 교체 선수 override 삭제 — 해당 필드만 지워 API 원본(이름 또는 '?')으로 되돌린다. */
function evClearSubstOverride(fixtureId, ev, field) {
  if (!fixtureId) return;
  const key = evSubstEventKey(ev);
  const store = evLoadSubstOverrides();
  const entry = store[fixtureId]?.[key];
  if (!entry || !entry[field]) return;
  delete entry[field];
  if (!Object.keys(entry).length) delete store[fixtureId][key];
  if (!Object.keys(store[fixtureId]).length) delete store[fixtureId];
  evSaveSubstOverrides(store);
}

/**
 * API가 이름만 주고 선수 ID는 0(또는 null)으로 준 교체 선수인지 — 이름이 있어도 라인업과 연결이 안 돼
 * 틀린 선수일 수 있으므로, override가 없어도 '?'처럼 클릭해서 고칠 수 있게 한다.
 */
function evSubstHasUnlinkedId(ev, field) {
  const id = Number(field === 'player' ? ev?.playerId : ev?.assistId);
  return !Number.isFinite(id) || id === 0;
}

/**
 * 교체 이벤트의 선수 이름을 반환. override가 있으면 그것을 우선.
 * 대상 필드: 'player'(교체 아웃) 또는 'assist'(교체 투입)
 */
function evGetSubstDisplayName(ev, field, fixtureId, collisions) {
  const override = evGetSubstOverride(fixtureId, ev, field);
  if (override && evHideInitialEnabled()) {
    return evPickPlayerName({ playerId: override.playerId, playerName: override.name }, 'player', '', collisions);
  }
  if (override) return typeof formatPlayerDisplayName === 'function' ? formatPlayerDisplayName(override.name) : override.name || '';
  return evPickPlayerName(ev, field, '', collisions);
}

/**
 * 선수명이 비어있을 때 표시하는 클릭 가능한 `?` 버튼.
 * 클릭 시 evOpenSubstPicker 모달을 열어 팀 선수 명단에서 선택할 수 있게 함.
 */
/** 교체 선택 창 새 창 파라미터 — 연속 교체 묶음이면 넓은 창(wide)으로 연다(popout.js 창 크기). */
function evSubstPopoutParams(ev, field) {
  const multi = typeof window.evSubstCluster === 'function' && window.evSubstCluster(ev).length > 1;
  return { evkey: evSubstEventKey(ev), field, ...(multi ? { wide: '1' } : {}) };
}

function evCreateSubstFixBtn(ev, field, fixtureData) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'ev-subst-fix-btn';
  btn.title = field === 'player' ? 'OUT 선수 선택' : 'IN 선수 선택';
  btn.textContent = '?';
  // 팝업 분리(js/core/popout.js)가 이 이벤트를 다시 찾아 같은 버튼을 클릭 시뮬레이션할 때 쓰는 키.
  btn.dataset.evKey = `${evSubstEventKey(ev)}:${field}`;
  btn.addEventListener('click', e => {
    e.stopPropagation();
    if (evUsesPopout()) {
      window.Popout.open('subst', evSubstPopoutParams(ev, field));
    } else {
      evOpenSubstPicker(ev, field, fixtureData);
    }
  });
  return btn;
}

/**
 * '?' 버튼으로 채운(override로 저장된) 교체 선수 이름 표시용 — 클릭하면 evOpenSubstPicker를
 * 다시 열어 선택을 바꿀 수 있게 함. API가 원래 제공한 이름(override 없음)은 고정 텍스트로 둠.
 */
function evCreateSubstEditableName(ev, field, fixtureData, name) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'ev-text-name ev-subst-name-editable';
  btn.title = field === 'player' ? '클릭해서 OUT 선수 다시 선택' : '클릭해서 IN 선수 다시 선택';
  btn.textContent = name;
  btn.dataset.evKey = `${evSubstEventKey(ev)}:${field}`;
  btn.addEventListener('click', e => {
    e.stopPropagation();
    if (evUsesPopout()) {
      window.Popout.open('subst', evSubstPopoutParams(ev, field));
    } else {
      evOpenSubstPicker(ev, field, fixtureData);
    }
  });
  return btn;
}

/**
 * [교체 자동 매칭: 후보 추론 단계]
 * API 교체 이벤트는 player가 OUT, assist가 IN이다. 이 함수는 ID가 0/null 등으로 연결되지 않았고
 * 이름도 없는 IN만 대상으로 하며, 이미 제공된 API 이름이나 사용자의 수동 연결은 고치지 않는다.
 *
 * 처리 순서:
 *  1. 같은 팀의 교체 명단에서 이미 IN으로 연결된 선수를 제외한다.
 *  2. 선수별 스탯이 유일하게 조회되고 출전 시간 또는 평점이 있는 선수만 후보로 남긴다.
 *  3. 스탯 갱신 지연을 보정한 관측 시점으로 예상 출전 시간을 구해 ±2분 이내 후보를 만든다.
 *  4. 연속 교체 묶음의 후보 집합을 검증한다. 같은 시각의 교체는 확인된 후보만 일부 채울 수 있다.
 *  5. 검증된 묶음 안에서 정확한 출전 시간이 서로 유일하게 대응하면 그 연결을 우선한다.
 *  6. 시간만으로 구분되지 않는 나머지는 일정한 정렬 순서로 일대일 배정한다.
 *
 * 반환값은 Map<입력 이벤트 객체, 명단 선수 객체>이다. 여기서는 입력 이벤트/명단을 수정하거나
 * 수동 override를 저장하지 않는다. 실제 이름 반영은 아래 evPatchSubstEvents가 담당한다.
 * 따라서 자동 추정은 새 응답에서 다시 판단할 수 있고, 추정 후에도 수동 수정이 가능하다.
 */
function evInferSubstInFromStats(events, fixtureData, overrides) {
  const result = new Map();
  // ID 0 선수가 여럿일 수 있어 ID만으로 동일인 처리하면 안 된다. API의 약칭/풀네임/원어명을
  // 함께 비교하되 공백·일부 구두점·대소문자 차이는 제거한다. 팀 간 이름 비교는 아래에서 분리한다.
  const norm = value => String(value || '').trim().toLowerCase().replace(/[\s.\-'"]/g, '');
  const names = p => [p?.name, p?.nameKoLong, p?.origName, p?.playerOrigName, p?.playerName, p?.playerNameKoLong]
    .map(norm).filter(Boolean);
  // API 선발 명단이 빠진 경우 기존 스탯 기반 라인업 추론 결과를 이용한다.
  // 후보 역할은 이 명단에서 판단하고, 출전 시간/평점은 현재 응답의 playerStats에서 조회한다.
  const rosterData = typeof inferLineupsFromPlayerStats === 'function' ? inferLineupsFromPlayerStats(fixtureData) : fixtureData;
  for (const side of ['home', 'away']) {
    const subs = events.filter(ev => ev?.side === side && String(ev.type || '').toLowerCase() === 'subst');
    // 이름만 있고 ID가 없는 이벤트도 수동 수정은 가능하지만, 자동 추론 대상으로는 넣지 않는다.
    const unknown = subs.filter(ev => evSubstHasUnlinkedId(ev, 'assist')
      && !overrides[evSubstEventKey(ev)]?.assist
      && ![ev.assistName, ev.assistNameKoLong, ev.assistOrigName].some(v => String(v || '').trim()));
    if (!unknown.length) continue;
    const stats = (fixtureData.playerStats || []).filter(p => p?.side === side);
    const lineup = rosterData[`${side}Lineup`];
    // 팀 전체 교체를 살펴 이미 쓰인 IN을 제외한다. 수동 지정 ID를 우선하고 이름도 비교하므로,
    // ID가 없는 수동 지정 선수나 다른 시각에 이미 투입된 선수를 다시 배정하지 않는다.
    const used = (lineup?.substitutes || []).filter(p => subs.some(ev => {
      const manual = overrides[evSubstEventKey(ev)]?.assist;
      const id = Number(manual?.playerId ?? ev.assistId);
      const inNames = [manual?.name, ev.assistName, ev.assistNameKoLong, ev.assistOrigName].map(norm).filter(Boolean);
      return (id > 0 && id === Number(p.playerId)) || names(p).some(n => inNames.includes(n));
    }));
    // 선발이 아닌 교체 명단에서만 IN 후보를 찾는다. 공통 스탯 조회 함수는 팀/선수 식별을 맡고,
    // 여러 스탯 행이 겹치면 유일한 선수로 확정하지 않는다. 평점만 있는 선수도 출전 후보에는
    // 포함하지만, 뒤의 정확한 시간 우선 배정에서는 양수 출전 시간이 있는 선수만 사용한다.
    const candidates = (lineup?.substitutes || []).filter(p => p && !used.includes(p)).map(player => {
      const matches = typeof lpFindPlayerMatchStats === 'function'
        ? [lpFindPlayerMatchStats(stats, player.playerId, side, player)].filter(Boolean)
        : stats.filter(s => Number(player.playerId) > 0
          ? Number(s.playerId) === Number(player.playerId) : names(player).some(n => names(s).includes(n)));
      const stat = matches.length === 1 ? matches[0] : null;
      return stat && (Number(stat.minutes) > 0 || Number(stat.rating) > 0) ? { player, stat } : null;
    }).filter(Boolean);
    // 스탯 관측 시점은 팀 스탯의 최대 출전 시간으로 근사한다. 경기 시간이 79분이어도 최대
    // 출전 시간이 77분이면 77분 기준으로 비교한다. 둘 다 있으면 작은 값을, 하나만 있으면
    // 그 값을 사용한다. 이는 갱신 지연 보정용 근사치이며 실제 투입 시각을 보증하는 값은 아니다.
    const now = Number(fixtureData.matchInfo?.elapsed) || 0;
    const statMinute = Math.max(0, ...stats.map(p => Number(p.minutes) || 0));
    const observed = now && statMinute ? Math.min(now, statMinute) : now || statMinute;
    // 이벤트별 후보 관계를 만든다. 예상 출전 시간 = 보정 관측 시점 - 교체 elapsed이며,
    // 이벤트가 관측 시점보다 미래이면 연결하지 않는다. 양수 출전 시간이 있으면 ±2분을 허용해
    // API 분 단위 기록/갱신 차이를 흡수한다. 시간이 없고 평점만 있는 후보는 이 시간 검사를
    // 통과시키되 이후 묶음의 인원수·중복 검증은 동일하게 적용한다.
    // 현재 출전 시간 비교식은 elapsed 기준이며, extra와 경기 구간은 교체 묶음 판정에서 사용한다.
    const graph = unknown.map(ev => ({ ev, candidates: candidates.filter(({ stat }) => {
      const elapsed = Number(ev.elapsed) || 0;
      if (observed < elapsed) return false;
      return !(Number(stat.minutes) > 0) || Math.abs(Number(stat.minutes) - (observed - elapsed)) <= 2;
    }) }));
    const groups = new Map();
    // 화면에 남아 있는 이전 응답이 아닌 이번 추론의 이벤트 목록으로 묶음을 구한다.
    // evSubstCluster는 확인된 IN도 포함한 팀 전체 교체로 연쇄 간격을 판단한다. 따라서
    // 68분 미확인 → 69분 확인됨 → 70분 미확인도 하나의 묶음이며, 여기에는 미확인 칸만 모인다.
    const clusterData = { ...fixtureData, events };
    for (const edge of graph) {
      const clusterKey = evSubstEventKey(evSubstCluster(edge.ev, clusterData)[0]);
      if (!groups.has(clusterKey)) groups.set(clusterKey, []);
      groups.get(clusterKey).push(edge);
    }
    for (const group of groups.values()) {
      const pool = group[0].candidates;
      // (1) 후보가 남는 묶음은 배정하지 않는다. 후보가 부족하면 모두 같은 시각인 경우에만
      // 확인된 선수부터 채운다. 서로 다른 분이면 어느 교체에 누락이 있는지 판단할 수 없다.
      const simultaneous = group.every(({ ev }) => Number(ev.elapsed) === Number(group[0].ev.elapsed)
        && (Number(ev.extra) || 0) === (Number(group[0].ev.extra) || 0));
      if (!pool.length || pool.length > group.length || (pool.length < group.length && !simultaneous)) continue;
      // (2) 묶음의 모든 미확인 이벤트가 정확히 같은 후보 집합을 가져야 한다.
      // 후보 수만 같고 구성이 다른 경우는 지원하지 않으며 미확인 상태로 남긴다.
      if (!group.every(edge => edge.candidates.length === pool.length
        && pool.every(candidate => edge.candidates.includes(candidate)))) continue;
      // (3) 다른 묶음의 미확인 이벤트도 이 선수를 후보로 삼으면 어느 묶음에 속하는지
      // 확정하지 않는다. 묶음 처리 순서에 따라 같은 선수가 중복 배정되는 것을 방지한다.
      if (graph.some(edge => !group.includes(edge)
        && edge.candidates.some(candidate => pool.includes(candidate)))) continue;
      // 후보 집합이 확정된 뒤에만 정확한 시간으로 묶음 내부 순서를 개선한다.
      // 예: 관측 시점 90분, 교체 68/69분, 후보 출전 22/21분이면 각각 68→22, 69→21로 연결한다.
      // null/0 출전 시간을 0분 출전의 정확한 증거로 취급하지 않도록 양수 조건을 둔다.
      const exactMatches = group.map(edge => ({ edge, candidates: edge.candidates.filter(({ stat }) =>
        Number(stat.minutes) > 0 && Number(stat.minutes) === observed - (Number(edge.ev.elapsed) || 0)) }));
      const matchedPlayers = new Set();
      for (const match of exactMatches) {
        // 한 이벤트의 정확 일치 후보가 하나여야 하고, 그 선수도 다른 이벤트의 정확 일치
        // 후보이면 안 된다. 같은 분의 2명 교체/동일 출전 시간은 여기서 억지로 구분하지 않는다.
        if (match.candidates.length !== 1) continue;
        const candidate = match.candidates[0];
        if (exactMatches.filter(other => other.candidates.includes(candidate)).length !== 1) continue;
        result.set(match.edge.ev, candidate.player);
        matchedPlayers.add(candidate);
      }
      // 정확히 연결한 이벤트와 선수를 양쪽에서 제거한 뒤 나머지만 배정한다.
      // 이벤트 원본 키와 선수 ID/정규화 이름으로 정렬해 응답 배열 순서가 바뀌어도 표시를 유지한다.
      // 이는 남은 OUT–IN 조합의 표시상 추정이며 실제 조합을 확정한 것은 아니다. 수동 수정은 유지한다.
      const orderedEvents = [...group].sort((a, b) => evSubstEventKey(a.ev).localeCompare(evSubstEventKey(b.ev)));
      const remainingEvents = orderedEvents.filter(edge => !result.has(edge.ev));
      const orderedPlayers = pool.filter(candidate => !matchedPlayers.has(candidate)).sort((a, b) =>
        `${Number(a.player.playerId) || 0}|${names(a.player).join('|')}`.localeCompare(
          `${Number(b.player.playerId) || 0}|${names(b.player).join('|')}`));
      // 후보가 없는 나머지 칸은 미확인 상태로 남겨 다음 응답이나 수동 수정으로 보완한다.
      orderedPlayers.forEach((candidate, index) => result.set(remainingEvents[index].ev, candidate.player));
    }
  }
  return result;
}

/**
 * OUT 선수 정보가 비어 있는 교체 이벤트인지 판단한다.
 *
 * 조건:
 *   - 교체 이벤트이고 OUT 선수 ID가 선수 목록과 연결되지 않았다.
 *   - 표시용 이름(영문/한글/원본)이 모두 비었거나 문자열 "null"이다.
 *     공급자가 빈 이름을 "null" 글자로 보내는 경우가 있어 함께 빈 값으로 본다.
 *
 * 참고: 이름이 하나라도 있으면 사용자가 직접 고쳤거나 공급자가 준 값이므로 추정 대상에서 뺀다.
 *
 * @param {object} ev 이벤트.
 * @returns {boolean}
 */
function evMissingSubOut(ev) {
  return ev?.type === 'subst' && evSubstHasUnlinkedId(ev,'player') &&
    [ev.playerName,ev.playerNameKoLong,ev.playerOrigName].every(value => !value || /^(null)?$/i.test(String(value).trim()));
}

/**
 * 교체로 들어왔다가 다시 교체되어 나간 선수의 OUT 정보를 추정한다.
 * 공급자가 두 번째 교체의 OUT 선수를 비워 보내는 경우(예: 경기 1557521의 대니 웰벡)를 채운다.
 *
 * 판단 순서:
 *  1. evMissingSubOut()에 해당하는 교체만 대상으로 한다. 사용자가 OUT을 직접 고른 이벤트는 건너뛴다.
 *  2. 같은 팀, 같은 분에 OUT이 빈 교체가 둘 이상이면 누가 누구인지 알 수 없으므로 건너뛴다.
 *  3. 후보는 그 팀 교체 명단 중 이 이벤트보다 먼저 IN으로 들어온 선수다.
 *     이미 다른 교체의 OUT으로 기록된 선수는 제외한다.
 *  4. 그 선수의 출전 시간(playerStats.minutes)이 "이번 교체 시각 - 투입 시각"과 정확히 같아야 한다.
 *     경기 시계(matchInfo.elapsed)가 이번 교체 시각보다 2분 이상 지난 경우에만 판단한다(계속 뛰는 선수와 구별).
 *  5. 조건을 만족하는 후보가 정확히 한 명일 때만 연결한다.
 *
 * 참고: 오연결보다 미연결이 안전하므로 조금이라도 모호하면 비워 둔다. 교체 선수 선택 메뉴에서
 * 사용자가 직접 고를 수 있다.
 *
 * @param {object[]} events 경기 이벤트 전체.
 * @param {object} data 경기 데이터(교체 명단과 playerStats 사용).
 * @param {object} overrides 사용자가 저장한 교체 수정값(evSubstEventKey 기준).
 * @returns {Map<object, object>} 이벤트 -> 추정한 OUT 선수.
 */
function evInferSubOut(events, data, overrides) {
  const result = new Map();
  // 출전 시간만으로는 "그때 나갔다"와 "아직 뛰는 중"을 구별할 수 없다(60분 투입 선수는 80분에 아직 뛰고 있어도 20분).
  // 경기 시계가 그 교체 시각보다 충분히 지나 있어야, 계속 뛰고 있는 선수라면 출전 시간이 더 길게 나와 구별된다.
  // 스탯이 경기 시계보다 1분쯤 늦게 갱신될 수 있어 2분 이상 지난 교체만 추정한다. 아니면 OUT을 비워 둔다.
  const clock = Number(data?.matchInfo?.elapsed) || 0;
  for (const ev of events.filter(evMissingSubOut)) {
    if (!(clock - ev.elapsed >= 2)) continue;
    const side = ev.side;
    const subs = events.filter(e=>e?.side===side && e.type==='subst');
    if (overrides[evSubstEventKey(ev)]?.player || subs.filter(e=>evMissingSubOut(e) && e.elapsed===ev.elapsed).length!==1) continue;
    const candidates = (data[side+'Lineup']?.substitutes || []).filter(player=>{
      const id = Number(player.playerId);
      if (!(id>0) || subs.some(e=>Number(overrides[evSubstEventKey(e)]?.player?.playerId ?? e.playerId)===id)) return false;
      const incoming = subs.find(e=>Number(overrides[evSubstEventKey(e)]?.assist?.playerId ?? e.assistId)===id);
      if (!incoming || incoming.elapsed>=ev.elapsed) return false;
      // 그 시각까지 퇴장(레드, 경고 누적)당한 선수도 출전 시간이 같게 끝난다. 교체로 나갔다고 단정할 수 없어 후보에서 뺀다.
      const cards = events.filter(e=>e?.side===side && evTypeIs(e,'Card') && Number(e.playerId)===id && e.elapsed<=ev.elapsed);
      if (cards.some(e=>e._isCumulativeRed || evDetailIs(e.detail,'Red Card') || evDetailIs(e.detail,'Second Yellow Card'))
        || cards.filter(e=>evDetailIs(e.detail,'Yellow Card')).length>=2) return false;
      const stats = (data.playerStats || []).filter(p=>p.side===side && Number(p.playerId)===id);
      return stats.length===1 && Number(stats[0].minutes)===ev.elapsed-incoming.elapsed;
    });
    if (candidates.length===1) result.set(ev,candidates[0]);
  }
  return result;
}

/**
 * [교체 자동 매칭: 이벤트 반영 단계]
 * 이벤트 패널 갱신(core/fixture.js), 라인업 데이터 합성(lineup/lineup-data.js), 전술 타임라인
 * (tactics/tactics-timeline.js)에서 사용하는 보완 진입점이다. 경기별 수동 override를 읽고,
 * 스탯 추론 → 단일 ID 0 선수 보완 → 수동 지정 순서로 적용해 수동 지정이 최종 우선하도록 한다.
 * 자동 추론은 이름 메타데이터만 채우며, 수동 지정만 playerId/assistId까지 반영한다.
 */
function evPatchSubstEvents(events, fixtureId, fixtureData = window._eventsLastData) {
  if (!Array.isArray(events) || !fixtureId) return events;
  const overrides = evLoadSubstOverrides()[fixtureId] || {};
  // 기본 인자인 화면 데이터가 다른 경기일 수 있으므로 자동 추론은 fixtureId가 같을 때만 한다.
  // 추론한 이름을 저장하지 않아 스탯이 늦게 도착해도 이후 원본 응답에서 다시 판단할 수 있다.
  const sameFixture = String(fixtureData?.matchInfo?.fixtureId ?? '') === String(fixtureId);
  const outgoing = sameFixture ? evInferSubOut(events,fixtureData,overrides) : new Map();
  const statsInferred = sameFixture ? evInferSubstInFromStats(events, fixtureData, overrides) : new Map();
  // 스탯 추론과 별개인 기존 단일 후보 보완이다. 출전 스탯이 없어도 같은 팀 전체에서
  // 미연결 교체 필드와 ID 0 명단 선수가 각각 하나뿐이면 역할을 확인해 빈 이름을 채운다.
  // IN은 교체 명단, OUT은 선발 명단에 있어야 하며 API 이름/수동 지정은 덮어쓰지 않는다.
  // 미연결 필드는 이름 유무와 관계없이 세므로, 여러 미연결 필드가 있으면 이 보완은 적용하지 않는다.
  const fallback = {};
  if (sameFixture) {
    for (const side of ['home', 'away']) {
      const unresolved = events.flatMap(ev => String(ev?.type || '').toLowerCase() === 'subst' && ev.side === side
        ? ['player', 'assist'].filter(field => evSubstHasUnlinkedId(ev, field)).map(field => ({ev, field})) : []);
      const lineup = fixtureData[`${side}Lineup`];
      const candidates = [...(lineup?.startXi || []), ...(lineup?.substitutes || [])]
        .filter(player => Number(player?.playerId) === 0);
      if (unresolved.length !== 1 || candidates.length !== 1) continue;
      const {ev, field} = unresolved[0];
      const candidate = candidates[0];
      const rolePlayers = field === 'assist' ? lineup?.substitutes : lineup?.startXi;
      if (!rolePlayers?.includes(candidate) || overrides[evSubstEventKey(ev)]?.[field]) continue;
      if ([`${field}Name`, `${field}NameKoLong`, `${field}OrigName`].some(key => String(ev[key] || '').trim())) continue;
      if (!String(candidate.name || candidate.nameKoLong || '').trim()) continue;
      fallback[side] = {ev, field, candidate};
    }
  }

  // override가 없어도 모든 교체 이벤트에 원본 키(_evSubstKey)를 새겨둔다 — 이후 applyZeroIdOverrides의
  // alt ID 리매핑이나 이 함수의 패치로 ID가 바뀌어도 선택 창의 저장/초기화가 같은 키를 쓰게 하기 위함.
  return events.map(ev => {
    if (String(ev?.type || '').toLowerCase() !== 'subst') return ev;
    const key = evSubstEventKey(ev);
    const evOverride = overrides[key];
    if (!evOverride && !outgoing.has(ev) && fallback[ev.side]?.ev !== ev && !statsInferred.has(ev)) return ev._evSubstKey ? ev : { ...ev, _evSubstKey: key };
    const patched = { ...ev, _evSubstKey: key };
    const statsPlayer = statsInferred.get(ev);
    // 자동 매칭은 이름만 복사한다. 미연결 ID를 그대로 남겨 밑줄/선수 선택 창을 통한
    // 수정이 가능하게 하고, API가 확인한 선수 ID인 것처럼 취급하지 않는다.
    if (statsPlayer) {
      patched.assistName = statsPlayer.name || statsPlayer.nameKoLong;
      patched.assistNameKoLong = statsPlayer.nameKoLong || null;
      patched.assistOrigName = statsPlayer.origName || null;
    }
    const inferred = fallback[ev.side];
    // 동일 이벤트에 두 보완이 모두 가능하면 출전 스탯을 검증한 추론을 우선한다.
    if (inferred?.ev === ev && !statsPlayer) {
      patched[`${inferred.field}Name`] = inferred.candidate.name || inferred.candidate.nameKoLong;
      patched[`${inferred.field}NameKoLong`] = inferred.candidate.nameKoLong || null;
      patched[`${inferred.field}OrigName`] = inferred.candidate.origName || null;
    }
    const out = outgoing.get(ev);
    if (out) {
      patched.playerName = out.name || out.nameKoLong;
      patched.playerNameKoLong = out.nameKoLong || null;
      patched.playerOrigName = out.origName || null;
    }
    // 수동 지정은 마지막에 적용하며 ID도 반영한다. 자동 추론 결과를 로컬 저장소에 쓰지 않으므로
    // 자동 연결이 사용자의 저장된 선택을 대체하거나 다음 응답에 수동 지정으로 남지 않는다.
    if (evOverride?.player) {
      patched.playerId = evOverride.player.playerId;
      patched.playerName = evOverride.player.name;
      patched.playerNameKoLong = null;
      patched.playerOrigName = null;
    }
    if (evOverride?.assist) {
      patched.assistId = evOverride.assist.playerId;
      patched.assistName = evOverride.assist.name;
      patched.assistNameKoLong = null;
      patched.assistOrigName = null;
    }
    return patched;
  });
}
window.evPatchSubstEvents = evPatchSubstEvents;

/** 수동 IN 선택에서는 스탯 행이 조회되고 아직 연결되지 않은 벤치 선수를 먼저 보여준다. */
function evSortSubstInCandidates(players, side, fixtureData) {
  if (typeof lpFindPlayerMatchStats !== 'function' || typeof evEditRosterIndex !== 'function') return [...players];
  const lineup = fixtureData?.[`${side}Lineup`];
  const stats = fixtureData?.playerStats || [];
  const fixtureId = fixtureData?.matchInfo?.fixtureId;
  const linked = (fixtureData?.events || []).filter(ev => ev.side === side && String(ev.type || '').toLowerCase() === 'subst')
    .map(ev => {
      const manual = evGetSubstOverride(fixtureId, ev, 'assist');
      return { id: manual?.playerId ?? ev.assistId,
        names: manual ? [manual.name] : [ev.assistName, ev.assistNameKoLong, ev.assistOrigName] };
    });
  const preferred = new Set(players.filter(player =>
    evEditRosterIndex(lineup?.substitutes || [], player.playerId, [player.name, player.nameKoLong, player.origName]) >= 0
    && lpFindPlayerMatchStats(stats, player.playerId, side, player)
    && !linked.some(inPlayer => evEditRosterIndex([player], inPlayer.id, inPlayer.names) >= 0)));
  // 출전 시간·평점이 비어도 스탯 행 자체를 단서로 사용한다. 각 집합 안의 기존 순서는 유지한다.
  return [...players.filter(player => preferred.has(player)), ...players.filter(player => !preferred.has(player))];
}

/**
 * 교체 선수 선택 모달.
 * 해당 팀의 startXi + substitutes 전체를 목록으로 표시하고,
 * 선택 확인 시 override 저장 + 이벤트 패널 + 라인업 패널 즉시 재렌더.
 */
function evOpenSubstPicker(ev, field, fixtureData) {
  // 앞뒤 1분 안에 다른 교체가 이어져 있으면 묶음 전체를 한 번에 고치는 창으로 연다(event-hide.js).
  const cluster = typeof window.evSubstCluster === 'function' ? window.evSubstCluster(ev) : [ev];
  if (cluster.length > 1 && typeof window.evOpenSubstClusterEditor === 'function') {
    window.evOpenSubstClusterEditor(cluster, ev, field, fixtureData);
    return;
  }
  const fixtureId = String(fixtureData?.matchInfo?.fixtureId ?? '').trim();
  const lineup = ev.side === 'home' ? fixtureData?.homeLineup : fixtureData?.awayLineup;
  // 그 교체 시점에 실제로 가능한 선수만 — OUT은 그라운드에 있던 선수, IN은 아직 투입 안 된 교체 명단
  // 선수(event-hide.js evAvailablePlayers). 계산할 수 없으면 기존처럼 팀 전체 명단.
  let allPlayers = typeof window.evAvailablePlayers === 'function'
    ? window.evAvailablePlayers(ev, ev.side, field === 'player' ? 'onPitch' : 'bench')
    : [
      ...(lineup?.startXi || []),
      ...(lineup?.substitutes || []),
    ].filter(Boolean);
  if (field === 'assist') allPlayers = evSortSubstInCandidates(allPlayers, ev.side, fixtureData);

  // 묶음 편집 창(event-hide.js)이 열려 있으면 evClose로 닫아 키보드 리스너와 ResizeObserver까지 정리한다.
  const previous = document.querySelector('.ev-subst-picker-overlay');
  if (previous?.evClose) previous.evClose(); else previous?.remove();

  const overlay = document.createElement('div');
  overlay.className = 'ev-subst-picker-overlay';

  const modal = document.createElement('div');
  modal.className = 'ev-subst-picker-modal';
  modal.addEventListener('click', e => e.stopPropagation());

  const header = document.createElement('div');
  header.className = 'ev-subst-picker-header';
  const titleEl = document.createElement('span');
  titleEl.className = 'ev-subst-picker-title';
  titleEl.textContent = field === 'player' ? 'OUT 선수 선택' : 'IN 선수 선택';
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'ev-subst-picker-close';
  closeBtn.setAttribute('aria-label', '닫기');
  closeBtn.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="m5 5 6 6M11 5l-6 6" /></svg>';
  closeBtn.addEventListener('click', closeOverlay);
  header.append(titleEl, closeBtn);

  const list = document.createElement('div');
  list.className = 'ev-subst-picker-list';

  let selectedPlayer = null;
  // 재선택(수정)인 경우 기존 override 값을 미리 선택된 상태로 보여줌.
  const existingOverride = evGetSubstOverride(fixtureId, ev, field);

  if (!allPlayers.length) {
    const empty = document.createElement('div');
    empty.className = 'ev-subst-picker-empty';
    empty.textContent = '선수 명단 데이터가 없습니다';
    list.appendChild(empty);
  } else {
    const useLong = (typeof getSetting === 'function') && getSetting('lineup') === 'long';
    allPlayers.forEach(player => {
      const item = document.createElement('div');
      item.className = 'ev-subst-picker-item';

      const num = document.createElement('span');
      num.className = 'ev-subst-picker-number';
      num.textContent = player.number != null ? String(player.number) : '-';

      const rawDisplayName = useLong
        ? (player.nameKoLong || player.name || String(player.playerId ?? '-'))
        : (player.name || player.nameKoLong || String(player.playerId ?? '-'));
      const displayName = typeof formatPlayerDisplayName === 'function' ? formatPlayerDisplayName(rawDisplayName) : rawDisplayName;

      const nameEl = document.createElement('span');
      nameEl.className = 'ev-subst-picker-name';
      nameEl.textContent = displayName;

      const posEl = document.createElement('span');
      posEl.className = 'ev-subst-picker-pos';
      posEl.textContent = player.pos || '';

      item.append(num, nameEl, posEl);
      // 기존 선택 표시: ID가 있으면 ID로 비교(기존 동작). ID가 0인 선수는 여러 명이 같은 0을
      // 가질 수 있어 ID만 비교하면 전원이 선택돼 버리므로, 저장된 이름으로 첫 한 명만 매칭한다.
      const overrideId = Number(existingOverride?.playerId) || 0;
      const matchesExisting = !!existingOverride && !selectedPlayer && (overrideId > 0
        ? overrideId === Number(player.playerId)
        : !Number(player.playerId) && !!existingOverride.name
          && [player.name, player.nameKoLong, displayName].includes(existingOverride.name));
      if (matchesExisting) {
        item.classList.add('is-selected');
        selectedPlayer = { playerId: player.playerId, name: rawDisplayName };
      }
      item.addEventListener('click', () => {
        list.querySelectorAll('.ev-subst-picker-item.is-selected')
          .forEach(el => el.classList.remove('is-selected'));
        item.classList.add('is-selected');
        selectedPlayer = { playerId: player.playerId, name: rawDisplayName };
      });
      list.appendChild(item);
    });
  }

  const actions = document.createElement('div');
  actions.className = 'ev-subst-picker-actions';

  // 저장/초기화 후 이벤트 패널 + 라인업 패널 + 전술판 타임라인을 한 번에 다시 그린다
  function applyOverrideChange() {
    closeOverlay();
    // 원본 fixture에서 다시 합성(fixture.js) - 이벤트 패널 데이터까지 새 override 기준으로 갱신.
    if (typeof window.fixtureReapplyEventHide === 'function') { window.fixtureReapplyEventHide(); return; }
    evRerenderCurrentPanel();
    if (typeof applyLineupPanels === 'function' && window._eventsLastData) {
      applyLineupPanels(window._eventsLastData);
    }
    // 전술판 타임라인은 buildEffectiveFixtureData를 안 거치는 별도 fixture 스냅샷을 쓰므로
    // 이 override가 자동으로 반영되지 않는다 — 패치된 events로 직접 갱신해준다.
    if (typeof window.ttRefreshEventsData === 'function' && window._eventsLastData) {
      const patchedEvents = evPatchSubstEvents(window._eventsLastData.events, fixtureId);
      window.ttRefreshEventsData({ ...window._eventsLastData, events: patchedEvents });
    }
  }

  const confirmBtn = document.createElement('button');
  confirmBtn.type = 'button';
  confirmBtn.className = 'ev-subst-picker-confirm';
  confirmBtn.textContent = '확인';
  confirmBtn.addEventListener('click', () => {
    if (!selectedPlayer) return;
    evSetSubstOverride(fixtureId, ev, field, selectedPlayer);
    applyOverrideChange();
  });

  // 초기화 — 직접 고른 선수를 지우고 API 원본으로 되돌림(원본 이름이 없으면 다시 '?').
  // 고른 적이 없으면(override 없음) 되돌릴 것이 없으므로 비활성.
  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.className = 'ev-subst-picker-reset';
  resetBtn.textContent = '초기화';
  resetBtn.title = existingOverride
    ? '직접 선택한 선수를 지우고 원래 데이터로 되돌립니다.'
    : '직접 선택한 선수가 없습니다.';
  resetBtn.disabled = !existingOverride;
  resetBtn.addEventListener('click', () => {
    if (!existingOverride) return;
    evClearSubstOverride(fixtureId, ev, field);
    applyOverrideChange();
  });

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'ev-subst-picker-cancel';
  cancelBtn.textContent = '취소';
  cancelBtn.addEventListener('click', closeOverlay);

  actions.append(resetBtn, confirmBtn, cancelBtn);
  modal.append(header, list, actions);
  overlay.appendChild(modal);

  function closeOverlay() {
    overlay.remove();
    document.removeEventListener('keydown', onEsc);
  }
  /** Escape 입력 시 숨긴 이벤트 관리 창을 닫고 창에 연결된 키보드 리스너를 정리한다. */
  function onEsc(e) {
    if (e.key === 'Escape') closeOverlay();
  }
  overlay.addEventListener('click', closeOverlay);
  document.addEventListener('keydown', onEsc);

  // 전술판 전체화면 중이면 전체화면 요소 안에 띄운다 — body에 붙이면 전체화면 요소 바깥이라 보이지 않는다.
  const fsEl = document.fullscreenElement;
  (fsEl ? (fsEl.querySelector('.tactics-viewport') || fsEl) : document.body).appendChild(overlay);
}

/** 이벤트 표시 시간 — extra가 있으면 "{elapsed}+{extra}'", 없으면 "{elapsed}'". */
function evFormatTime(ev) {
  const elapsed = Number(ev.elapsed ?? 0);
  const extra = ev.extra != null ? Number(ev.extra) : null;
  return extra ? `${elapsed}+${extra}'` : `${elapsed}'`;
}

/** detail/type 한글 라벨. 라벨은 색상 막대 옆 짧은 종류 표시용. */
function evLabelKo(ev) {
  if (evIsVarCardUpgrade(ev)) return 'VAR 카드 변경';
  if (evIsVarRedCardCancel(ev)) return 'VAR 퇴장 취소';
  const detail = ev._displayDetail || ev.detail || '';
  const varDetailKey = evTypeIs(ev, 'Var') ? evVarDetailKey(detail) : '';
  if (varDetailKey === 'goal-cancel') return 'VAR 골 취소';
  if (varDetailKey === 'penalty-cancel') return 'VAR PK 취소';
  if (varDetailKey === 'goal-confirm') return 'VAR 골 선언';
  if (varDetailKey === 'penalty-confirm') return 'VAR PK 선언';
  if (evTypeIs(ev, 'Goal')) {
    if (evDetailIs(detail, 'Missed Penalty')) return 'PK 실축';
    if (evDetailIs(detail, 'Own Goal')) return '자책골';
    if (evDetailIs(detail, 'Penalty')) return 'PK 골';
    return '골';
  }
  if (evTypeIs(ev, 'Card')) {
    if (evDetailIs(detail, 'Yellow Card')) return '경고';
    if (ev._isCumulativeRed) return '경고 누적 퇴장';
    return '퇴장';
  }
  if (evTypeIs(ev, 'subst')) return '교체';
  if (evTypeIs(ev, 'Var')) {
    if (evDetailIs(detail, 'Goal cancelled')) return 'VAR 골 취소';
    if (evDetailIs(detail, 'Goal Confirmed')) return 'VAR 골 선언';
    if (evDetailIs(detail, 'Penalty confirmed')) return 'VAR PK 선언';
    return 'VAR';
  }
  return ev.type || '이벤트';
}

/** 이벤트 종류 → { color, icon } 매핑. CSS에서 ev-bar-{color}, ev-icon-{icon} 스타일 사용. */
function evStyle(ev) {
  if (evIsVarCardUpgrade(ev)) return { color: 'orange', icon: 'var-card-change' };
  if (evIsVarRedCardCancel(ev)) return { color: 'orange', icon: 'var-red-cancel' };
  const detail = ev._displayDetail || ev.detail || '';
  const varDetailKey = evTypeIs(ev, 'Var') ? evVarDetailKey(detail) : '';
  if (varDetailKey === 'goal-cancel' || varDetailKey === 'penalty-cancel') {
    return { color: 'orange', icon: 'var-cancel' };
  }
  if (varDetailKey === 'goal-confirm' || varDetailKey === 'penalty-confirm') {
    return { color: 'white', icon: 'var-confirm' };
  }
  if (evTypeIs(ev, 'Goal')) {
    if (evDetailIs(detail, 'Missed Penalty')) return { color: 'orange', icon: 'pk-miss' };
    if (evDetailIs(detail, 'Own Goal')) return { color: 'blue', icon: 'own-goal' };
    if (evDetailIs(detail, 'Penalty')) return { color: 'blue', icon: 'pk-goal' };
    return { color: 'blue', icon: 'goal' };
  }
  if (evTypeIs(ev, 'Card')) {
    if (evDetailIs(detail, 'Yellow Card')) return { color: 'yellow', icon: 'yellow-card' };
    if (ev._isCumulativeRed) return { color: 'red', icon: 'cumulative-red' };
    return { color: 'red', icon: 'red-card' };
  }
  if (evTypeIs(ev, 'subst')) return { color: 'green', icon: 'subst' };
  if (evTypeIs(ev, 'Var')) {
    if (evDetailIs(detail, 'Goal cancelled')) return { color: 'orange', icon: 'var-cancel' };
    if (evDetailIs(detail, 'Goal Confirmed')) return { color: 'white', icon: 'var-confirm' };
    if (evDetailIs(detail, 'Penalty confirmed')) return { color: 'white', icon: 'var-confirm' };
    return { color: 'white', icon: 'var' };
  }
  return { color: 'white', icon: 'default' };
}

/** 이벤트를 필터 UI에서 다룰 카테고리 키로 정규화. */
function evFilterKey(ev) {
  if (evIsVarCardUpgrade(ev)) return 'var-card-upgrade';
  if (evIsVarRedCardCancel(ev)) return 'var-red-card-cancel';
  const detail = ev._displayDetail || ev.detail || '';
  const varDetailKey = evTypeIs(ev, 'Var') ? evVarDetailKey(detail) : '';

  if (varDetailKey === 'goal-cancel') return 'var-goal-cancel';
  if (varDetailKey === 'penalty-cancel') return 'var-penalty-cancel';
  if (varDetailKey === 'goal-confirm') return 'var-goal-confirm';
  if (varDetailKey === 'penalty-confirm') return 'var-penalty-confirm';

  if (evTypeIs(ev, 'Goal')) {
    if (evDetailIs(detail, 'Missed Penalty')) return 'pk-miss';
    if (evDetailIs(detail, 'Own Goal')) return 'own-goal';
    if (evDetailIs(detail, 'Penalty')) return 'pk-goal';
    return 'goal';
  }
  if (evTypeIs(ev, 'Card')) {
    if (evDetailIs(detail, 'Yellow Card')) return 'yellow-card';
    if (ev._isCumulativeRed) return 'cumulative-red';
    return 'red-card';
  }
  if (evTypeIs(ev, 'subst')) return 'subst';
  if (evTypeIs(ev, 'Var')) return 'var';
  return `other:${String(ev?.type || 'event').trim().toLowerCase() || 'event'}`;
}

/** 이벤트 → 필터 메타데이터(카테고리 키 + 라벨 + 색상). 필터 popover 옵션 빌드용. */
function evGetFilterMeta(ev) {
  const style = evStyle(ev);
  return {
    key: evFilterKey(ev),
    label: evLabelKo(ev) || '기타',
    color: String(style.color || 'white'),
  };
}

/**
 * 이벤트 배열 → 필터 popover 옵션 배열.
 * 1) 카테고리 키별 카운트 집계.
 * 2) EVENTS_PANEL_FILTER_ORDER 가중치 + 라벨 한글 정렬로 정돈된 옵션 목록 반환.
 */
function evBuildFilterOptions(events) {
  const optionMap = new Map();
  (Array.isArray(events) ? events : []).forEach(ev => {
    const meta = evGetFilterMeta(ev);
    const current = optionMap.get(meta.key);
    if (current) {
      current.count += 1;
      return;
    }
    optionMap.set(meta.key, { ...meta, count: 1 });
  });

  return Array.from(optionMap.values()).sort((left, right) => {
    const orderDiff = evFilterSortWeight(left.key) - evFilterSortWeight(right.key);
    if (orderDiff) return orderDiff;
    return String(left.label || '').localeCompare(String(right.label || ''), 'ko');
  });
}

/** 활성 카테고리만 통과시키는 필터. evIsFilterEnabled 사용. */
function evFilterEvents(events) {
  return (Array.isArray(events) ? events : []).filter(ev => evIsFilterEnabled(evGetFilterMeta(ev).key));
}

/** 옵션 중 비활성이 하나라도 있으면 true — 필터 버튼에 활성 표시(badge)할지 결정. */
function evHasActiveFilter(filterOptions) {
  const options = Array.isArray(filterOptions) ? filterOptions : [];
  if (!options.length) return false;
  const enabledCount = options.filter(option => evIsFilterEnabled(option.key)).length;
  return enabledCount !== options.length;
}

/** 표시명 sanitize — 빈/null/undefined/하이픈 단독은 fallback으로 대체. */
function evNormalizeDisplayName(value, fallback = '') {
  const trimmed = String(value ?? '').trim();
  if (!trimmed || /^(null|undefined|-)$/i.test(trimmed)) return fallback;
  return trimmed;
}

let evNameCollisions = null;

function evHideInitialEnabled() {
  return typeof getSetting === 'function' && getSetting('event') === 'short' && getSetting('eventHideInitial') === 'on';
}

// 필터로 일부 행을 숨겨도 같은 경기의 선수 표기가 바뀌지 않도록 전체 이벤트를 사용한다.
function evBuildNameCollisions(data) {
  if (!evHideInitialEnabled()) return null;
  const players = [];
  for (const ev of Array.isArray(data?.events) ? data.events : []) {
    for (const kind of ['player', 'assist']) {
      const name = evNormalizeDisplayName(ev?.[`${kind}Name`]);
      if (!name) continue;
      players.push({
        side: ev.side, playerId: ev[`${kind}Id`], name,
        nameKoLong: ev[`${kind}NameKoLong`], origName: ev[`${kind}OrigName`],
      });
    }
  }
  return buildInitialCollisionContext(data, players);
}

/**
 * 이벤트의 선수명 또는 어시스트명 선택 — 'event' 설정(long/short)에 따라 분기.
 * long 모드면 한글 풀네임(KoLong) 우선, 없으면 short fallback.
 * 닉네임(player-menu.js)이 설정돼 있으면 최우선 — settings-popup.js의 pickName()과 동일한
 * 우선순위. 이벤트의 playerId/assistId는 호출 측(fixture.js)이 buildEffectiveFixtureData를
 * 거쳐 넘기므로, alt ID가 유사도 매칭으로 canonical ID에 연결된 경우에도 이미 canonical
 * playerId가 들어와 있어 닉네임이 자동으로 같이 연결된다.
 */
function evPickPlayerName(ev, kind /* 'player'|'assist' */, fallback = '', collisions = evNameCollisions) {
  const useLong = (typeof getSetting === 'function') && getSetting('event') === 'long';
  const pid = kind === 'assist' ? ev.assistId : ev.playerId;
  if (pid && Number(pid) !== 0 && typeof getPlayerNickname === 'function') {
    const nick = getPlayerNickname(pid);
    if (nick) return nick;
  }
  // id=0 이벤트는 API 원본 이름(playerOrigName/assistOrigName) 키로 닉네임을 찾는다.
  if (pid != null && Number(pid) === 0 && typeof getPlayerNickname === 'function') {
    const origName = kind === 'assist'
      ? (ev.assistOrigName || ev.assistName)
      : (ev.playerOrigName || ev.playerName);
    const nick = getPlayerNickname(0, origName);
    if (nick) return nick;
  }
  // 라틴 이름의 가운뎃점 구분자를 공백으로(settings-popup.js normalizeLatinNameSeparators, 점수판/라인업과 동일).
  const sep = v => (typeof formatPlayerDisplayName === 'function' ? formatPlayerDisplayName(v)
    : typeof normalizeLatinNameSeparators === 'function' ? normalizeLatinNameSeparators(v) : v);
  const long = evNormalizeDisplayName(sep(ev[`${kind}NameKoLong`] || ''));
  const short = evNormalizeDisplayName(sep(ev[`${kind}Name`] || ''));
  if (useLong || !short) return long || short || fallback;
  if (!evHideInitialEnabled()) return short;
  if (collisions?.shorts.has(normalizePlayerShortName(short))) {
    return long || evNormalizeDisplayName(sep(collisions.fullNames.get(`id:${pid}`)), short);
  }
  if (collisions && shouldKeepLineupInitial(short, collisions.bases)) return short;
  return stripLeadingLineupInitial(short) || short;
}

/**
 * 이벤트 텍스트 — 비교체 케이스용 단일 문자열.
 * 교체 케이스는 evCreateRow에서 IN/OUT 두 줄로 별도 렌더(여기서 처리 X).
 */
function evMainText(ev) {
  const name = evTypeIs(ev, 'Goal')
    ? evPickPlayerName(ev, 'player', '득점')
    : evPickPlayerName(ev, 'player');
  if (ev.type === 'Goal') {
    const assist = evPickPlayerName(ev, 'assist');
    return assist ? `${name} (어시스트: ${assist})` : name;
  }
  return name;
}

/**
 * 같은 선수가 옐로우를 두 번 받았을 때, 두 번째 옐로우 대신 API가 보내는 Red Card 이벤트를
 * "경고 누적 퇴장"으로 자동 분류. detail이 'Second Yellow Card'로 직접 명시된 경우도 같은 처리.
 *
 * 알고리즘:
 *   1. 시간 오름차순 정렬해서 옐로우 카드 카운트를 선수별로 집계
 *   2. 같은 시각까지 경고 두 장이 확인된 선수의 Red Card를 누적 퇴장으로 분류한다. 직접 퇴장으로 수동 수정한 값은 유지한다.
 *   3. 카드 종류와 아이콘만 바꾸고 comments는 파울 사유 그대로 유지한다.
 *   4. 표시용으로 다시 시간 내림차순 정렬해서 반환
 */
function evProcess(rawEvents) {
  if (!Array.isArray(rawEvents)) return [];
  const orderedEvents = rawEvents
    .map((ev, index) => ({ ev, index }))
    .sort((a, b) => {
      const elapsedDiff = Number(a.ev?.elapsed ?? 0) - Number(b.ev?.elapsed ?? 0);
      if (elapsedDiff !== 0) return elapsedDiff;
      const extraDiff = Number(a.ev?.extra ?? 0) - Number(b.ev?.extra ?? 0);
      if (extraDiff !== 0) return extraDiff;
      return a.index - b.index;
    });
  const yellows = new Map(); // playerId -> count (이전 시점까지의 경고 수)
  const processed = [];

  for (let index = 0; index < orderedEvents.length; ) {
    const current = orderedEvents[index];
    const elapsed = Number(current.ev?.elapsed ?? 0);
    const extra = Number(current.ev?.extra ?? 0);
    const group = [];

    while (index < orderedEvents.length) {
      const candidate = orderedEvents[index];
      if (Number(candidate.ev?.elapsed ?? 0) !== elapsed || Number(candidate.ev?.extra ?? 0) !== extra) break;
      group.push(candidate);
      index += 1;
    }

    group.forEach(({ ev }) => {
      const out = { ...ev };
      if (evTypeIs(out, 'Var')) {
        const parsedVar = evParseVarDetail(out.detail);
        if (parsedVar.key) {
          out._displayDetail = parsedVar.displayDetail;
          if (!out.comments && parsedVar.displayComment) out._displayComment = parsedVar.displayComment;
        }
      }

      const isRed = evTypeIs(ev, 'Card') && evDetailIs(ev.detail, 'Red Card');
      const isSecondYellow = evTypeIs(ev, 'Card') && evDetailIs(ev.detail, 'Second Yellow Card');
      const playerKey = Number(ev.playerId) > 0 ? String(ev.playerId) : '';
      const priorYellowCount = playerKey ? (yellows.get(playerKey) || 0) : 0;

      // 같은 시각의 두 번째 경고는 API 배열에서 퇴장보다 뒤에 올 수도 있다.
      const sameMomentYellowCount = playerKey ? group.filter(({ ev: candidate }) => (
        String(candidate.playerId) === playerKey
        && evTypeIs(candidate, 'Card')
        && evDetailIs(candidate.detail, 'Yellow Card')
      )).length : 0;

      if (
        isSecondYellow
        || (isRed && playerKey && priorYellowCount + sameMomentYellowCount >= 2 && !ev._evEdited)
      ) {
        out._isCumulativeRed = true;
        out._displayDetail = 'Red Card';
        // 사유는 이 퇴장 이벤트의 comments를 그대로 쓴다. 이전 경고의 사유를 가져오거나 새로 채우지 않는다.
      }

      processed.push(out);
    });

    group.forEach(({ ev }) => {
      if (!(Number(ev.playerId) > 0)) return;
      if (evTypeIs(ev, 'Card') && evDetailIs(ev.detail, 'Yellow Card')) {
        const playerKey = String(ev.playerId);
        yellows.set(playerKey, (yellows.get(playerKey) || 0) + 1);
      }
    });
  }
  const hiddenIndexes = new Set();

  processed.forEach((ev, idx) => {
    if (!ev?._isCumulativeRed) return;

    const sameMomentYellow = (candidate, candidateIdx) => (
      candidateIdx !== idx
      && evTypeIs(candidate, 'Card')
      && evDetailIs(candidate.detail, 'Yellow Card')
      && candidate.playerId === ev.playerId
      && Number(candidate.elapsed ?? -1) === Number(ev.elapsed ?? -2)
      && Number(candidate.extra ?? 0) === Number(ev.extra ?? 0)
    );

    for (let i = idx - 1; i >= 0; i -= 1) {
      if (sameMomentYellow(processed[i], i)) {
        hiddenIndexes.add(i);
        return;
      }
    }

    for (let i = idx + 1; i < processed.length; i += 1) {
      if (sameMomentYellow(processed[i], i)) {
        hiddenIndexes.add(i);
        return;
      }
    }
  });

  return processed.filter((_, idx) => !hiddenIndexes.has(idx)).reverse();
}

/**
 * 한 이벤트의 base 키 — side/type/detail/comments/시간/선수/어시스트 조합.
 * 같은 이벤트가 폴링 응답에서 반복 등장해도 동일 키로 식별돼 DOM 재생성 대신 위치만 보정.
 */
function evBaseEventKey(ev) {
  const playerToken = ev?.playerId != null && String(ev.playerId).trim() !== ''
    ? `pid:${String(ev.playerId).trim()}`
    : `pn:${evNormalizeDisplayName(ev?.playerNameKoLong || ev?.playerName || '', '-')}`;
  const assistToken = evNormalizeDisplayName(ev?.assistNameKoLong || ev?.assistName || '', '-');
  return [
    String(ev?.side || ''),
    String(ev?.type || ''),
    String(ev?._displayDetail || ev?.detail || ''),
    String(ev?._displayComment || ev?.comments || ''),
    Number(ev?.elapsed ?? -1),
    Number(ev?.extra ?? 0),
    playerToken,
    `assist:${assistToken}`,
  ].join('|');
}

/**
 * 이벤트 배열 → 고유 renderKey 배열.
 * 같은 base 키가 반복되면 #1/#2/...로 disambiguate (드물게 동시각 중복 이벤트 대응).
 */
function evBuildRenderKeys(events) {
  const seen = new Map();
  return events.map(ev => {
    const base = evBaseEventKey(ev);
    const count = (seen.get(base) || 0) + 1;
    seen.set(base, count);
    return `${base}#${count}`;
  });
}

/**
 * 재렌더 직전에 현재 row들의 화면 위치를 evKey 기준으로 캡처.
 * FLIP 애니메이션의 First 단계 — 이후 새 DOM과 비교해 deltaY 계산.
 */
function evCaptureRowRects(list) {
  const rects = new Map();
  if (!list) return rects;
  list.querySelectorAll('.ev-row[data-ev-key]').forEach(row => {
    rects.set(row.dataset.evKey, row.getBoundingClientRect());
  });
  return rects;
}

// 폴링 재렌더 이후에도 캠 큰 화면에서 강조할 이벤트 키를 유지한다.
const evBigHeldGlowKeys = new Set();
window.evClearBigHeldGlow = () => {
  evBigHeldGlowKeys.clear();
  document.querySelectorAll('.lp-stat .ev-row-glow-held').forEach(row => {
    row.classList.remove('ev-row-glow-held', 'ev-row-new');
  });
};

/** 기존 행은 이전 위치에서 이동하고 새 행은 위에서 내려오며 나타난다. */
function evAnimateListInsertion(list, previousRects) {
  if (!list || !previousRects?.size) return;
  const rows = Array.from(list.querySelectorAll('.ev-row[data-ev-key]'));
  const insertedRows = rows.filter(row => !previousRects.has(row.dataset.evKey));
  if (!insertedRows.length) return;

  rows.forEach(row => {
    const prevRect = previousRects.get(row.dataset.evKey);
    if (prevRect) {
      const nextRect = row.getBoundingClientRect();
      const deltaY = prevRect.top - nextRect.top;
      if (Math.abs(deltaY) < 0.5) return;

      row.style.transition = 'none';
      row.style.transform = `translateY(${deltaY}px)`;
      row.getBoundingClientRect();
      row.style.transition = `transform ${EVENTS_PANEL_ROW_ANIM_MS}ms cubic-bezier(.22,.78,.2,1)`;
      row.style.transform = 'translateY(0)';
      setTimeout(() => {
        row.style.transition = '';
        row.style.transform = '';
      }, EVENTS_PANEL_ROW_ANIM_MS + 40);
      return;
    }

    // 글로우 색은 이 row에 이미 붙어있는 이벤트 종류 클래스(.ev-bar-{color} — 골=파랑,
    // 경고=노랑, 퇴장=빨강, 교체=초록, PK실축/VAR취소=주황, 기타=흰색)를 CSS 쪽에서
    // 그대로 참조한다(css/panels/events-panel.css의 .ev-row-new.ev-bar-{color} 규칙).
    row.classList.add('ev-row-new');
    if (list.closest('.layout-big .lp-stat') && window._lpStatCycle?.mode === 'events'
      && !window._lpStatCycle.paused && typeof getSetting === 'function' && getSetting('statCycleAuto') === 'on') {
      evBigHeldGlowKeys.add(row.dataset.evKey);
      row.classList.add('ev-row-glow-held');
    }
    row.style.transition = 'none';
    row.style.opacity = '0';
    row.style.transform = `translateY(-${EVENTS_PANEL_ROW_ENTER_OFFSET_PX}px) scale(.985)`;
    row.getBoundingClientRect();
    row.style.transition = `transform ${EVENTS_PANEL_ROW_ANIM_MS}ms cubic-bezier(.22,.78,.2,1), opacity 220ms ease`;
    row.style.opacity = '1';
    row.style.transform = 'translateY(0) scale(1)';
    setTimeout(() => {
      row.style.transition = '';
      row.style.transform = '';
      row.style.opacity = '';
      if (!row.classList.contains('ev-row-glow-held')) row.classList.remove('ev-row-new');
    }, EVENTS_PANEL_ROW_GLOW_MS);
  });
}

function evIconHtml(iconKey) {
  return footballIconHtml(iconKey);
}

/**
 * 필터링된 실제 이벤트(내림차순)와 구간 마커를 합쳐 시간 내림차순 단일 리스트로 반환.
 * 마커는 evFilterEvents의 카테고리 필터 대상이 아니라 항상 포함됨 — 정렬 키(elapsed*100+extra)에
 * EV_PERIOD_MARKER_SORT_PADDING을 더해 같은 분의 실제 이벤트보다 항상 늦게(=내림차순에서 더 위로) 배치.
 * 단, 휴식 중 교체로 추정된 건은 extra=51로 정렬돼 extra=50인 마커보다 위에 온다.
 * activeBoundaryElapsedSet은 실제로 이어진 구간만 보정하게 하고, observations는 경계 전부터
 * 있던 이벤트가 다음 구간으로 이동하지 않도록 한다. 둘 다 evSortKey로 전달해야 한다.
 * 마커가 필터와 무관하게 항상 포함되므로, 골만 표시하는 필터에서도 전/후반 위치를 확인할 수 있다.
 */
function evMergeWithPeriodMarkers(eventsDesc, markers, activeBoundaryElapsedSet, observations) {
  const renderKeys = evBuildRenderKeys(eventsDesc);
  const eventItems = eventsDesc.map((ev, index) => ({
    kind: 'event',
    ev,
    renderKey: renderKeys[index],
  }));

  const markerItems = (Array.isArray(markers) ? markers : []).map(marker => ({ kind: 'marker', marker }));
  const sortKeyOf = item => {
    const src = item.kind === 'marker' ? item.marker : item.ev;
    return item.kind === 'marker'
      ? Number(src?.elapsed ?? 0) * 100 + Number(src?.extra ?? 0)
      : evResolveEventTime(src, { active: activeBoundaryElapsedSet, observations }).sortKey;
  };

  return [...eventItems, ...markerItems]
    .map((item, idx) => ({ item, idx }))
    .sort((a, b) => (sortKeyOf(b.item) - sortKeyOf(a.item)) || (a.idx - b.idx))
    .map(({ item }) => item);
}

/**
 * 구간 구분자마다 그 시점 점수(marker.score)를 붙인다. 필터와 무관하게 전체 이벤트(숨김/수정 반영)로 세며,
 * 목록 정렬과 같은 sortKey로 마커보다 앞선 득점만 센다. 같은 키는 목록에서 이벤트가 마커 위(나중)로 가므로 제외한다.
 * 승부차기 성공이 있으면 penHome/penAway도 함께 남긴다(evHideGoalCredits 규칙과 동일).
 */
function evAttachMarkerScores(markers, events, timeContext) {
  if (typeof evHideGoalCredits !== 'function' || !Array.isArray(markers)) return;
  const keyed = (events || []).map(ev => ({
    ev, key: evResolveEventTime(ev, { active: timeContext?.active, observations: timeContext?.observations }).sortKey,
  }));
  markers.forEach(marker => {
    const key = Number(marker?.elapsed ?? 0) * 100 + Number(marker?.extra ?? 0);
    marker.score = evHideGoalCredits(keyed.filter(item => item.key < key).map(item => item.ev));
  });
}

/** 구간 구분자 row — 가운데 정렬 라벨(+그 시점 점수) + 양옆 디바이더 라인. 폰트는 일반 이벤트와 동일 크기. */
function evCreateMarkerRow(marker) {
  const row = document.createElement('div');
  row.className = 'ev-row ev-period-marker';
  row.dataset.evMarkerKey = `${marker.elapsed}:${marker.label}`;

  const lineBefore = document.createElement('span');
  lineBefore.className = 'ev-marker-line';

  const label = document.createElement('span');
  label.className = 'ev-marker-label';
  label.textContent = marker.label;
  label.style.fontSize = evGetBaseFontSize() + 'px';

  const lineAfter = document.createElement('span');
  lineAfter.className = 'ev-marker-line';

  row.append(lineBefore, label);
  const c = marker.score;
  if (c) {
    const score = document.createElement('span');
    score.className = 'ev-marker-score';
    score.textContent = `${c.home} : ${c.away}` + (c.penHome || c.penAway ? ` (PK ${c.penHome} : ${c.penAway})` : '');
    score.style.fontSize = label.style.fontSize;
    row.append(score);
  }
  row.append(lineAfter);
  return row;
}

/**
 * 이벤트 한 행을 만들고 경기 정보에서 팀 로고를 찾는다. 득점자와 교체 양쪽 이름에는
 * 같은 동명이인 판정 결과를 넘겨 한쪽만 현재 경기의 표시 규칙을 따르는 일을 막는다.
 *
 * collisions를 생략하거나 undefined로 넘기면 자바스크립트의 기본 매개변수가 적용된다.
 * 설정 예시는 현재 경기와 무관하므로 명시적으로 null을 넘긴다. 경기 정보만 비워 두면
 * 실제 경기의 동명이인 목록이 기본값으로 들어와 예시의 F. 토레스 표기까지 바뀔 수 있다.
 */
function evCreateRow(ev, fixtureData, renderKey = '', timeContext, collisions = evNameCollisions) {
  const style = evStyle(ev);
  const row = document.createElement('div');
  row.className = `ev-row ev-bar-${style.color}`;
  row.style.setProperty('--ev-ui-scale', String(evGetBaseFontSize() / EVENTS_PANEL_FONT_DEFAULT));
  if (renderKey) row.dataset.evKey = renderKey;
  // 렌더 키는 코멘트/어시스트/세부 종류까지 담아 API가 나중에 고치면 바뀐다. 신규 이벤트 알림
  // (event-spotlight.js)이 고쳐진 기존 이벤트를 새 이벤트로 착각하지 않도록 잘 안 바뀌는 값만 따로 둔다.
  // 팀·종류·분은 코멘트/어시스트 수정, 팀·종류·선수 ID는 분 수정(예: 교체 46분 -> 45분)에 대응한다.
  // 카드는 경고/퇴장 판정까지 넣는다. 같은 선수의 경고가 퇴장으로 바뀐 것은 고쳐진 기존 이벤트가 아니라 새 소식이다.
  const cardRuling = !evTypeIs(ev, 'Card') ? []
    : [ev._isCumulativeRed || evDetailIs(ev.detail, 'Red Card') || evDetailIs(ev.detail, 'Second Yellow Card') ? 'red' : 'yellow'];
  const identityBase = [ev.side || '', String(ev.type || '').toLowerCase(), ...cardRuling];
  row.dataset.evIdentity = [...identityBase, Number(ev.elapsed ?? -1)].join('|');
  if (Number(ev.playerId) > 0) row.dataset.evPlayerIdentity = [...identityBase, `pid:${Number(ev.playerId)}`].join('|');
  if (evTypeIs(ev, 'Goal') || (evTypeIs(ev, 'Card') &&
      (ev._isCumulativeRed || evDetailIs(ev.detail, 'Red Card') || evDetailIs(ev.detail, 'Second Yellow Card')))) {
    row.dataset.majorEvent = 'true';
  }
  if (evTypeIs(ev, 'subst')) row.classList.add('ev-row-subst');

  // 좌측 컬러 막대
  const bar = document.createElement('div');
  bar.className = 'ev-bar';
  row.appendChild(bar);

  // 메인 줄 (flex row): 시간 + 라벨 + 아이콘 + 텍스트(또는 IN/OUT 스택) + 인라인 코멘트 + 팀 로고
  const main = document.createElement('div');
  main.className = 'ev-main';

  const time = document.createElement('span');
  time.className = 'ev-time';
  time.textContent = evFormatTime(ev);
  const timing = evResolveEventTime(ev, timeContext || evBuildTimeContext(fixtureData));
  time.title = evEventTimeExplanation(timing);
  time.setAttribute('aria-label', `${time.textContent} · ${time.title}`);
  time.tabIndex = 0;
  row.dataset.eventPeriod = timing.period;
  row.dataset.eventTimeReason = timing.reason;
  main.appendChild(time);

  // 라벨 — 배경색을 이벤트 색상과 매칭(.ev-label-{color})
  const label = document.createElement('span');
  label.className = `ev-label ev-label-${style.color}`;
  label.textContent = evLabelKo(ev);
  main.appendChild(label);

  const icon = document.createElement('span');
  icon.className = `ev-icon ev-icon-${style.icon}`;
  icon.innerHTML = evIconHtml(style.icon);
  main.appendChild(icon);

  // 텍스트 영역 — 케이스별 레이아웃:
  //   subst : IN(어시스트Name) / OUT(playerName) 2줄 스택. (기본 2줄 보장, 각 line wrap 시 최대 4줄)
  //   Goal  : 1줄 = playerName, 2줄 = "어시스트: assistName" (회색, 작게). 어시스트 없으면 1줄.
  //   기타  : 단일 라인 = playerName.
  // 코멘트(ev.comments)는 별도 flex 아이템이 아닌, 첫 라인의 인라인 자식으로 붙여 선수 이름 바로 옆에 위치.
  const rawComment = String(ev._displayComment || ev.comments || '').trim();
  // 별도 라벨이 없는 VAR도 detail을 표시한다. 새 원문은 공통 번역 매핑만 추가하면 된다.
  const varDetail = evTypeIs(ev, 'Var') ? evParseVarDetail(ev.detail) : null;
  const genericVar = varDetail && !varDetail.key;
  const detailComment = genericVar && !/^var$/i.test(varDetail.displayDetail) ? varDetail.displayDetail : '';
  const commentParts = genericVar ? [detailComment, varDetail.displayComment, rawComment] : [rawComment];
  const translatedComment = [...new Set(commentParts.filter(Boolean).map(comment =>
    genericVar && comment === detailComment && window.translateEventVarDetail ? window.translateEventVarDetail(comment)
      : window.translateEventComment ? window.translateEventComment(comment) : comment))].join(' · ');

  function appendName(parent, name) {
    const nameEl = document.createElement('span');
    nameEl.className = 'ev-text-name';
    nameEl.textContent = name;
    parent.appendChild(nameEl);
  }
  function appendInlineComment(parent) {
    if (!translatedComment) return;
    const cmt = document.createElement('span');
    cmt.className = 'ev-comment';
    cmt.textContent = translatedComment;
    parent.appendChild(cmt);
  }

  if (evTypeIs(ev, 'subst')) {
    const fixtureId = String(fixtureData?.matchInfo?.fixtureId ?? '').trim();
    const stack = document.createElement('span');
    stack.className = 'ev-text ev-text-stack';

    const inLine = document.createElement('span');
    inLine.className = 'ev-text-line ev-text-in';
    inLine.append('IN: ');
    const inName = evGetSubstDisplayName(ev, 'assist', fixtureId, collisions);
    if (inName) {
      // 직접 고른 선수(override)이거나, API가 이름만 주고 ID가 0인 선수면 클릭해서 다시 고를 수 있게 한다
      if (evGetSubstOverride(fixtureId, ev, 'assist') || evSubstHasUnlinkedId(ev, 'assist')) inLine.appendChild(evCreateSubstEditableName(ev, 'assist', fixtureData, inName));
      else appendName(inLine, inName);
    } else {
      inLine.appendChild(evCreateSubstFixBtn(ev, 'assist', fixtureData));
    }
    appendInlineComment(inLine); // subst의 코멘트는 IN 라인 옆에

    const outLine = document.createElement('span');
    outLine.className = 'ev-text-line ev-text-out';
    outLine.append('OUT: ');
    const outName = evGetSubstDisplayName(ev, 'player', fixtureId, collisions);
    if (outName) {
      if (evGetSubstOverride(fixtureId, ev, 'player') || evSubstHasUnlinkedId(ev, 'player')) outLine.appendChild(evCreateSubstEditableName(ev, 'player', fixtureData, outName));
      else appendName(outLine, outName);
    } else {
      outLine.appendChild(evCreateSubstFixBtn(ev, 'player', fixtureData));
    }

    stack.appendChild(inLine);
    stack.appendChild(outLine);
    main.appendChild(stack);
  } else if (evTypeIs(ev, 'Goal')) {
    const assistName = evPickPlayerName(ev, 'assist', '', collisions);
    // 득점자 정보가 뒤늦게 들어와 렌더 키가 바뀌면 같은 팀·시간의 골을 대기 중인 알림과 연결한다.
    row.dataset.goalMoment = JSON.stringify([ev.side, ev.elapsed, Number(ev.extra || 0), timing.period]);
    const stack = document.createElement('span');
    stack.className = assistName ? 'ev-text ev-text-stack' : 'ev-text';

    if (assistName) {
      const primary = document.createElement('span');
      primary.className = 'ev-text-line ev-text-primary';
      appendName(primary, evPickPlayerName(ev, 'player', '득점', collisions));
      appendInlineComment(primary);

      const assistLine = document.createElement('span');
      assistLine.className = 'ev-text-line ev-text-assist';
      assistLine.textContent = `어시스트: ${assistName}`;

      stack.appendChild(primary);
      stack.appendChild(assistLine);
    } else {
      // 어시스트 없는 골 — 단일 라인. 코멘트는 인라인.
      appendName(stack, evPickPlayerName(ev, 'player', '득점', collisions));
      appendInlineComment(stack);
    }
    main.appendChild(stack);
  } else {
    // 카드 / VAR / 기타 — 단일 라인. 선수 이름 + 인라인 코멘트.
    const text = document.createElement('span');
    text.className = 'ev-text';
    appendName(text, evPickPlayerName(ev, 'player', '', collisions));
    appendInlineComment(text);
    main.appendChild(text);
  }

  // 팀 로고 — row 우측 끝. teamLogo 설정(logo/fa) 반영하기 위해 state.homeLogo/awayLogo 우선 사용.
  // state는 fixture.js의 applyFixtureToState가 resolveTeamLogoUrl로 fa/logo 분기해 채워줌.
  // state 없거나 비었으면 fixtureData.matchInfo로 폴백.
  const logoUrl = evResolveTeamLogo(ev, fixtureData);
  if (logoUrl) {
    // .hth-logo-box(hth-panel.js)와 동일한 고정 크기 래퍼 + img absolute 배치
    // (css/panels/events-panel.css: .ev-team-logo-box/.ev-team-logo) — logo-trim.js가
    // 점수판과 동일하게 투명 여백을 보정해준다.
    const box = document.createElement('span');
    box.className = 'ev-team-logo-box';
    const img = document.createElement('img');
    img.className = 'ev-team-logo';
    img.alt = ev.side === 'home' ? 'HOME' : 'AWAY';
    box.appendChild(img);
    main.appendChild(box);
    if (typeof LogoTrim !== 'undefined') LogoTrim.render(img, logoUrl);
    else img.src = logoUrl;
  }

  row.appendChild(main);

  // 잘못 들어온 이벤트 숨기기 X 버튼 — hover 시에만 보임 (event-hide.js).
  const hideBtn = typeof window.evHideCreateRowButton === 'function' ? window.evHideCreateRowButton(ev) : null;
  if (hideBtn) {
    row.classList.add('has-hide-btn');
    row.appendChild(hideBtn);
  }
  // 골/카드 row 클릭 -> 정보 수정 메뉴 (event-hide.js).
  if (typeof window.evEditAttachRow === 'function') window.evEditAttachRow(row, ev);
  return row;
}

/** 이벤트 side로 로고 URL 선택. state.{side}Logo(teamLogo 설정 반영) → fixtureData.matchInfo 폴백. */
function evResolveTeamLogo(ev, fixtureData) {
  const useState = typeof state !== 'undefined' && state;
  if (ev.side === 'home') {
    if (useState && panelState().homeLogo) return panelState().homeLogo;
    return fixtureData?.matchInfo?.homeTeamLogo || null;
  }
  if (ev.side === 'away') {
    if (useState && panelState().awayLogo) return panelState().awayLogo;
    return fixtureData?.matchInfo?.awayTeamLogo || null;
  }
  return null;
}

/** 설정의 eventNameSize(없으면 default) 가져오기. */
function evGetBaseFontSize() {
  const fromSetting = (typeof getSetting === 'function') ? Number(getSetting('eventNameSize')) : NaN;
  if (Number.isFinite(fromSetting) && fromSetting >= EVENTS_PANEL_FONT_MIN) return fromSetting;
  return EVENTS_PANEL_FONT_DEFAULT;
}

/**
 * 폰트 적용 정책 (사용자 요청):
 *   1. 기본 폰트로 1줄 시도. 잘리면 2줄로 wrap (subst는 IN/OUT 각 최대 2줄 → 총 4줄).
 *   2. 허용된 최대 줄수에서도 넘치면 폰트 px 감소 (10px 하한).
 *   3. 최소 폰트에서도 넘치면 그냥 둠(ellipsis).
 *
 * subst에서는 IN/OUT 두 line 영역이 별도로 wrap 가능 (CSS .ev-text-line { line-clamp: 2 }).
 * 일반 이벤트는 단일 .ev-text가 line-clamp: 2.
 * 코멘트(.ev-comment)는 텍스트 폰트 -2px로 동기화.
 */
function evFitText(row, baseSize = evGetBaseFontSize()) {
  const main = row.querySelector('.ev-main');
  if (!main) return;
  const isSubst = row.classList.contains('ev-row-subst');
  const linePerSlot = 2; // 한 슬롯(.ev-text 또는 .ev-text-line)당 허용 줄수

  const textTargets = isSubst
    ? [...row.querySelectorAll('.ev-text-line')]
    : [...row.querySelectorAll('.ev-text')];
  const comment = row.querySelector('.ev-comment');

  /** scrollHeight > clientHeight면 line-clamp로 잘렸다는 뜻 → 넘침. */
  const isOverflow = el => el.scrollHeight - el.clientHeight > 1;

  function applyAndCheck(size) {
    textTargets.forEach(el => {
      el.style.fontSize = size + 'px';
      el.style.webkitLineClamp = String(linePerSlot);
      el.style.lineClamp = String(linePerSlot);
    });
    if (comment) comment.style.fontSize = Math.max(EVENTS_PANEL_FONT_MIN - 1, size - 2) + 'px';
    return textTargets.some(isOverflow);
  }

  let size = baseSize;
  let overflowing = applyAndCheck(size);
  while (overflowing && size > EVENTS_PANEL_FONT_MIN) {
    size--;
    overflowing = applyAndCheck(size);
  }
}

/** 패널이 실제로 보이는 시점에 row 텍스트 피팅을 다시 계산한다. */
function evRefitPanelRows(container, baseSize = evGetBaseFontSize()) {
  if (!container) return;
  container.querySelectorAll('.ev-row').forEach(row => evFitText(row, baseSize));
}

/** 현재 fixture 데이터로 이벤트 패널을 즉시 다시 그린다. */
function evRerenderCurrentPanel() {
  if (window._eventsLastData) {
    window.applyEventsPanel(window._eventsLastData, { animate: false });
  }
}

/** 필터 popover 닫고 패널 즉시 재렌더 (ESC/외부 클릭 핸들러). */
function evCloseFilterPopover() {
  if (!eventsPanelFilterState.isOpen) return;
  eventsPanelFilterState.isOpen = false;
  evRerenderCurrentPanel();
}

/** 패널 상단 제목 줄 ('이벤트' 라벨 + 우측 필터 버튼) DOM 빌드. */
function evCreateTitleBar(filterOptions, container) {
  const titleBar = document.createElement('div');
  titleBar.className = 'ev-title-bar';

  const isSmallEventsPanel = container?.closest?.('.lp-events-s');
  if (isSmallEventsPanel && typeof window.createSmallPanelModeButtons === 'function') {
    titleBar.appendChild(window.createSmallPanelModeButtons('events', window._eventsLastData));
  }

  const title = document.createElement('div');
  title.className = 'ev-title';
  title.textContent = '이벤트';
  bindPanelFontTitle(title, 'eventNameSize');
  titleBar.appendChild(title);

  titleBar.appendChild(evCreateFilterUi(filterOptions));
  return titleBar;
}
function evCreateFilterUi(filterOptions) {
  const options = Array.isArray(filterOptions) ? filterOptions : [];
  const totalCount = options.length;
  const enabledCount = options.filter(option => evIsFilterEnabled(option.key)).length;
  const isFiltered = evHasActiveFilter(options);

  const shell = document.createElement('div');
  shell.className = 'ev-filter-shell';

  // 숨긴 이벤트가 있을 때만 필터 버튼 왼쪽에 관리 버튼 (event-hide.js).
  const hideManageBtn = typeof window.evHideCreateManageButton === 'function' 
    ? window.evHideCreateManageButton(String(window._eventsLastData?.matchInfo?.fixtureId ?? '').trim()) : null;
  if (hideManageBtn) shell.appendChild(hideManageBtn);

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'ev-filter-btn';
  if (isFiltered) button.classList.add('is-active');
  if (eventsPanelFilterState.isOpen) button.classList.add('is-open');
  button.disabled = !totalCount;
  button.setAttribute('aria-haspopup', 'dialog');
  button.setAttribute('aria-expanded', eventsPanelFilterState.isOpen ? 'true' : 'false');
  button.title = totalCount ? '이벤트 필터' : '필터할 이벤트가 없습니다';
  button.innerHTML = [
    '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">',
    '<path d="M2 3.25C2 2.56 2.56 2 3.25 2h9.5C13.44 2 14 2.56 14 3.25c0 .3-.11.59-.31.82L10 8.08v4.17c0 .25-.12.49-.32.64l-1.75 1.25A.75.75 0 0 1 6.75 13.5V8.08L2.31 4.07A1.25 1.25 0 0 1 2 3.25Z" fill="currentColor"></path>',
    '</svg>',
    '<span class="ev-filter-btn-label">필터</span>',
  ].join('');
  if (isFiltered) {
    const badge = document.createElement('span');
    badge.className = 'ev-filter-badge';
    badge.textContent = `${enabledCount}/${totalCount}`;
    button.appendChild(badge);
  }
  button.addEventListener('click', event => {
    event.preventDefault();
    if (!totalCount) return;
    eventsPanelFilterState.isOpen = !eventsPanelFilterState.isOpen;
    evRerenderCurrentPanel();
  });
  shell.appendChild(button);

  const popover = document.createElement('div');
  popover.className = 'ev-filter-popover';
  popover.hidden = !eventsPanelFilterState.isOpen || !totalCount;
  popover.setAttribute('role', 'dialog');
  popover.setAttribute('aria-label', '이벤트 필터');
  if (!popover.hidden) {
    const heading = document.createElement('div');
    heading.className = 'ev-filter-heading';

    const headingText = document.createElement('div');
    headingText.className = 'ev-filter-heading-text';
    headingText.textContent = '표시할 이벤트';
    heading.appendChild(headingText);

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'ev-filter-reset';
    resetBtn.textContent = '전체 표시';
    resetBtn.disabled = !isFiltered;
    resetBtn.addEventListener('click', event => {
      event.preventDefault();
      evSetAllFilters(options.map(option => option.key), true);
      eventsPanelFilterState.isOpen = true;
      evRerenderCurrentPanel();
    });
    heading.appendChild(resetBtn);

    const optionList = document.createElement('div');
    optionList.className = 'ev-filter-options';

    options.forEach(option => {
      const item = document.createElement('label');
      item.className = 'ev-filter-option';

      const input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = evIsFilterEnabled(option.key);
      input.addEventListener('change', () => {
        evSetFilterEnabled(option.key, input.checked);
        eventsPanelFilterState.isOpen = true;
        evRerenderCurrentPanel();
      });

      const swatch = document.createElement('span');
      swatch.className = `ev-filter-swatch ev-filter-swatch-${option.color}`;

      const text = document.createElement('span');
      text.className = 'ev-filter-option-text';
      text.textContent = option.label;

      const count = document.createElement('span');
      count.className = 'ev-filter-count';
      count.textContent = String(option.count);

      item.append(input, swatch, text, count);
      optionList.appendChild(item);
    });

    popover.append(heading, optionList);
  }
  shell.appendChild(popover);
  return shell;
}

/**
 * fixture data를 받아 이벤트 패널을 렌더링하는 외부 진입점.
 *
 * 1) fixtureData를 캐시(window._eventsLastData) — 설정 변경 시 즉시 재사용.
 * 2) 컨테이너([data-events-panel]) 못 찾으면 종료.
 * 3) data null이면 패널 비우기.
 * 4) evProcess로 이벤트 가공(누적 레드 분류) + 필터링 → renderKey 빌드.
 * 5) 기존 row의 위치 캡처(FLIP First) → 새 DOM 그림 → evAnimateListInsertion으로 부드럽게 이동/insertion.
 * 6) 폰트 자동 축소(evFitText) 한 row씩 적용.
 *
 * options.animate=false면 FLIP 애니메이션 건너뜀 (필터 토글 등 즉각적 변경용).
 */
/**
 * 모든 [data-events-panel] 인스턴스에 같은 데이터/렌더 적용.
 * 캠 작은 페이지(메인 이벤트 패널) + 전술판 페이지(타임라인 호스트) 등 여러 곳에 동시 노출.
 */
function applyEventsPanel(fixtureData, options = {}) {
  // settings:change에서 재사용할 마지막 fixture 캐시
  window._eventsLastData = fixtureData;
  evNameCollisions = evBuildNameCollisions(fixtureData);
  window.teamFixturesSync?.(fixtureData);
  window.applyScoreaxisStandingsPanel?.(fixtureData);
  // 패널 표시 여부/필터/설정 재렌더와 무관하게 같은 fixture의 최초 관측 구간을 유지한다.
  const timeContext = evBuildTimeContext(fixtureData);

  const containers = document.querySelectorAll('[data-events-panel]');
  if (!containers.length) return;

  const nextFixtureId = String(fixtureData?.matchInfo?.fixtureId ?? '').trim();
  const processedEvents = evProcess(fixtureData?.events);
  const filterOptions = evBuildFilterOptions(processedEvents);
  if (!filterOptions.length) eventsPanelFilterState.isOpen = false;
  const events = evFilterEvents(processedEvents);
  const periodMarkers = evBuildPeriodMarkers(fixtureData?.matchInfo, processedEvents);
  evAttachMarkerScores(periodMarkers, processedEvents, timeContext);
  const renderItems = evMergeWithPeriodMarkers(events, periodMarkers, timeContext.active, timeContext.observations);
  // 같이보기에도 같은 필터와 수정 동작을 적용하기 위해 행을 새로 만든다.
  const createRow = item => item.kind === 'marker' ? evCreateMarkerRow(item.marker)
    : evCreateRow(item.ev, fixtureData, item.renderKey || '', timeContext);
  // 같이보기는 구간 구분선(하프타임/풀타임 등)도 한 행으로 세어 페이지에 들어갈 행 수를 계산한다.
  // 실제 DOM 생성은 해당 페이지에서 create를 호출할 때까지 미룬다.
  //   - key: 행의 data-ev-key와 같은 렌더 키. 같이보기가 새로 들어온 이벤트를 골라 글로우를 줄 때 쓴다(구분선은 없음).
  //   - marker: 구간 구분선이면 true. 선수 정보 보강과 '가장 최근 이벤트' 표시에서 제외한다.
  window.createWatchEventRows = () => renderItems
    .map(item => ({create:()=>createRow(item), event:item.ev, key:item.renderKey, marker:item.kind === 'marker'}));

  containers.forEach(container => {
    const previousFixtureId = String(container.dataset.evFixtureId || '').trim();
    const shouldAnimate = options.animate !== false
      && !!nextFixtureId
      && previousFixtureId === nextFixtureId;
    const previousRects = shouldAnimate
      ? evCaptureRowRects(container.querySelector('.ev-list'))
      : new Map();
    // 각 컨테이너마다 별도의 titleBar 인스턴스 (DOM 노드는 공유 불가).
    const titleBar = evCreateTitleBar(filterOptions, container);

    // 패널 제목 바 — 교체명단/부상 패널 구조 참고 (.dp-title 톤 유지)
    if (!processedEvents.length && !periodMarkers.length) {
      container.replaceChildren(titleBar);
      container.dataset.evFixtureId = nextFixtureId;
      const empty = document.createElement('div');
      empty.className = 'ev-empty';
      empty.textContent = '이벤트가 없습니다';
      container.appendChild(empty);
      container.dispatchEvent(new CustomEvent('events-panel:rendered', { bubbles: true }));
      return;
    }

    if (!renderItems.length) {
      container.replaceChildren(titleBar);
      container.dataset.evFixtureId = nextFixtureId;
      const empty = document.createElement('div');
      empty.className = 'ev-empty';
      empty.textContent = '선택한 필터에 맞는 이벤트가 없습니다';
      container.appendChild(empty);
      container.dispatchEvent(new CustomEvent('events-panel:rendered', { bubbles: true }));
      return;
    }

    const list = document.createElement('div');
    list.className = 'ev-list';
    renderItems.forEach(item => list.appendChild(createRow(item)));
    if (container.closest('.layout-big .lp-stat')) {
      list.querySelectorAll('.ev-row[data-ev-key]').forEach(row => {
        if (evBigHeldGlowKeys.has(row.dataset.evKey)) row.classList.add('ev-row-new', 'ev-row-glow-held');
      });
    }
    container.replaceChildren(titleBar, list);
    container.dataset.evFixtureId = nextFixtureId;

    // 외부 모듈(예: tactics-timeline.js)이 렌더 후 추가 DOM을 끼워넣을 수 있도록 알림.
    // bubbles:true로 document-level 리스너가 받을 수 있게.
    container.dispatchEvent(new CustomEvent('events-panel:rendered', { bubbles: true }));

    // 레이아웃 후 폰트 자동 축소 — getBoundingClientRect 사용 가능 시점에 호출
    requestAnimationFrame(() => {
      evRefitPanelRows(container);
      requestAnimationFrame(() => {
        if (shouldAnimate) evAnimateListInsertion(list, previousRects);
      });
    });
  });

  // 신규 이벤트 화면 중앙 하단 표시(event-spotlight.js)가 새로 생긴 행을 고르도록 알린다.
  window.evSpotlightAfterRender?.(nextFixtureId, containers);

  // lp-stat cycle 버튼 상태 갱신 (Iter 7)
  if (typeof window.lpStatUpdateBtn === 'function') window.lpStatUpdateBtn();
}

/**
 * 이벤트 패널이 그리지 않는 점수판 경기의 이벤트 행을 만든다(Iter 12). applyEventsPanel과 같은 가공·필터·행 생성을
 * 쓰되 패널 상태(_eventsLastData, 필터 팝업)는 건드리지 않는다. create는 나중에 불러도 그 점수판의 로고와
 * 동명이인 표기로 그린다.
 * @param {object} board 경기의 점수판
 * @param {object} fixtureData buildEffectiveFixtureData를 거친 경기 응답
 * @returns {{create: () => HTMLElement, event: object, key: string, marker: boolean}[]}
 */
function evCreateBoardRows(board, fixtureData) {
  const collisions = evBuildNameCollisions(fixtureData);
  const timeContext = evBuildTimeContext(fixtureData);
  const processedEvents = evProcess(fixtureData?.events);
  const periodMarkers = evBuildPeriodMarkers(fixtureData?.matchInfo, processedEvents);
  evAttachMarkerScores(periodMarkers, processedEvents, timeContext);
  return evMergeWithPeriodMarkers(evFilterEvents(processedEvents), periodMarkers, timeContext.active, timeContext.observations)
    .map(item => ({
      create: () => withBoard(board, () => (item.kind === 'marker' ? evCreateMarkerRow(item.marker)
        : evCreateRow(item.ev, fixtureData, item.renderKey || '', timeContext, collisions))),
      event: item.ev, key: item.renderKey, marker: item.kind === 'marker',
    }));
}

/**
 * 서브 점수판 경기의 새 이벤트 알림용 목록을 화면 밖에서 만든다(Iter 12 B-3).
 * 떼어 둔 컨테이너에 목록만 만들어 evSpotlightAfterRender에 넘긴다. 고쳐진 이벤트 무시와 구간 종료 마커 비교가
 * 패널과 똑같이 적용된다.
 * @param {object} fixtureData buildEffectiveFixtureData를 거친 경기 응답
 * @param {object} board 경기의 점수판
 */
function evSpotlightRenderOffscreen(fixtureData, board) {
  if (typeof window.evSpotlightAfterRender !== 'function') return;
  const container = document.createElement('div');
  const list = document.createElement('div');
  list.className = 'ev-list';
  list.append(...evCreateBoardRows(board, fixtureData).map(row => row.create()));
  container.appendChild(list);
  window.evSpotlightAfterRender(String(fixtureData?.matchInfo?.fixtureId ?? '').trim(), [container], { board });
}

// 전역 노출 (fixture.js에서 호출)
window.applyEventsPanel = applyEventsPanel;
window.evSpotlightRenderOffscreen = evSpotlightRenderOffscreen;
window.evCreateBoardRows = evCreateBoardRows;
window.evRefitPanelRows = evRefitPanelRows;

// settings 변경(이벤트 풀네임 토글 + 폰트 크기 + 팀 로고 모드) 시 즉시 다시 그림.
// applyEventsPanel 호출 시 window._eventsLastData에 fixtureData 캐시됨.
document.addEventListener('settings:change', e => {
  const cat = e.detail?.category;
  if (cat !== 'event' && cat !== 'eventHideInitial' && cat !== 'eventNameSize' && cat !== 'teamLogo') return;
  if (window._eventsLastData) {
    window.applyEventsPanel(window._eventsLastData, { animate: false });
  }
});

document.addEventListener('pointerdown', event => {
  if (!eventsPanelFilterState.isOpen) return;
  const shell = typeof event.target?.closest === 'function'
    ? event.target.closest('.ev-filter-shell')
    : null;
  if (shell) return;
  if (!document.querySelector('.ev-filter-shell')) {
    eventsPanelFilterState.isOpen = false;
    return;
  }
  evCloseFilterPopover();
});

document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || !eventsPanelFilterState.isOpen) return;
  event.preventDefault();
  evCloseFilterPopover();
});
