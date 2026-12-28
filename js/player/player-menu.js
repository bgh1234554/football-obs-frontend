/**
 * [선수 메뉴: 연결 선수 조회·닉네임·경기/시즌 스탯]
 * 피치/명단에서 클릭한 선수를 현재 경기의 연결 정보와 함께 해석하고 해당 편집기나 모달을 연다.
 *
 * 처리 흐름:
 *  1. 원본 선수와 연결된 선수 ID/이름을 찾아 메뉴 대상을 확정한다.
 *  2. 닉네임은 ID 키 또는 이름 키로 저장하고 ID 승격으로 생긴 값과 사용자의 직접 지정을 구분한다.
 *  3. 경기 스탯은 현재 응답의 같은 팀/선수 기록으로 표시하고 프로필은 별도로 보강한다.
 *  4. 시즌 스탯은 받은 결과를 메모리에 유지해 선택한 시즌/대회 기준으로 다시 그린다.
 *  5. 모달을 그린 뒤 player-stats-modal-controls.js를 연결하고 닫기/다른 메뉴 열기에서 UI를 정리한다.
 *
 * 선수 신원 연결은 player-id-resolve.js, 검색 상태는 player-search.js가 맡는다. ID 0 선수들은
 * 같은 숫자 키로 스탯/닉네임을 공유할 수 없으므로 팀과 원래 이름을 함께 사용하는 경로를 유지한다.
 */
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// [선수 컨텍스트 메뉴] Iter 6 — 선발/교체/부상 패널 선수 클릭 메뉴
//   6-1: 닉네임 설정  6-2: 경기 스탯  6-3: 시즌 스탯
//
// 처리 흐름: 선수 클릭 → 연결 ID가 반영된 선수 조회 → 메뉴 → 닉네임/ID 편집 또는 스탯 모달.
// 닉네임은 localStorage, ID 연결은 player-id-resolve.js가 관리한다.
// 경기 스탯은 현재 경기 데이터로 먼저 표시하고 프로필만 추가 조회한다.
// 시즌 스탯은 API 응답을 메모리에 보관해 시즌 전환 시 재조회 없이 렌더링한다.
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

const PLAYER_NICKNAME_KEY = 'obs.player.nicknames.v1';
// id=0 선수 닉네임 키 접두어. 같은 맵에 "n:{API 원본 이름}" 형태로 id 키와 나란히 저장한다.
// 숫자 id 키와 겹칠 수 없어 기존 저장값은 마이그레이션 없이 그대로 유지된다.
const PLAYER_NICKNAME_NAME_PREFIX = 'n:';
// 이름 키 -> id 키로 자동 복사(승격)한 닉네임 기록 { idKey: nameKey }. 연결 해제/변경 시
// 승격으로 생긴 id 닉네임만 골라 지우고, 사용자가 id에 직접 설정한 닉네임은 남기기 위해 쓴다.
const PLAYER_NICKNAME_PROMOTED_KEY = 'obs.player.nicknames.promoted.v1';

// 사용자가 id 키 닉네임을 직접 지운 경우의 표시 — 다음 렌더에서 이름 키 닉네임이 다시 복사되지 않게 한다.
const PLAYER_NICKNAME_SUPPRESSED = '!deleted';

/**
 * 이름 키 닉네임이 바뀌거나 지워지면, 그 이름 키에서 복사(승격)된 id 키 닉네임도 같이 바꾸거나 지운다.
 * 승격 기록(promoted[idKey] === nameKey)이 남아 있는 것만 대상 — 사용자가 id에 직접 설정한 닉네임은
 * setPlayerNickname이 기록을 지우므로 여기서 건드리지 않는다.
 */
function syncPromotedCopies(map, nameKey, value) {
  const promoted = readPromotedNicknames();
  let changed = false;
  Object.keys(promoted).forEach(idKey => {
    if (promoted[idKey] !== nameKey) return;
    if (value) map[idKey] = value;
    else { delete map[idKey]; delete promoted[idKey]; }
    changed = true;
  });
  if (changed) writePromotedNicknames(promoted);
}

function readPromotedNicknames() {
  try { return JSON.parse(localStorage.getItem(PLAYER_NICKNAME_PROMOTED_KEY) || '{}') || {}; }
  catch { return {}; }
}
function writePromotedNicknames(promoted) {
  try {
    if (Object.keys(promoted).length) localStorage.setItem(PLAYER_NICKNAME_PROMOTED_KEY, JSON.stringify(promoted));
    else localStorage.removeItem(PLAYER_NICKNAME_PROMOTED_KEY);
  } catch {}
}

// ── 닉네임 CRUD ──────────────────────────────────────────────────────────────

/** id=0 선수의 닉네임 저장 키. 이름이 비어 있으면 null. */
function playerNicknameNameKey(origName) {
  const name = String(origName || '').trim();
  return name ? PLAYER_NICKNAME_NAME_PREFIX + name : null;
}

/**
 * id=0 선수의 이름 키에 쓸 이름을 고른다. API 원본 영문명(origName/playerOrigName)을 우선해
 * CSV 한글화나 ID 연결로 표시명이 바뀌어도 키가 유지되게 하고, 없으면 표시명으로 대체한다.
 */
function playerNicknameSourceName(player) {
  if (!player) return '';
  return String(player.origName || player.playerOrigName || player.name || player.playerName || '').trim();
}

/**
 * 저장된 닉네임을 반환한다. 미등록·저장소 오류는 null.
 * id≠0이면 id 키만 조회하고 이름 키로는 절대 넘어가지 않는다(기존 동작 그대로).
 * id가 0이고 origName이 주어졌을 때만 "n:{origName}" 이름 키를 조회한다.
 */
function getPlayerNickname(playerId, origName) {
  const hasId = playerId && Number(playerId) !== 0;
  const nameKey = hasId ? null : playerNicknameNameKey(origName);
  if (!hasId && !nameKey) return null;
  try {
    const map = JSON.parse(localStorage.getItem(PLAYER_NICKNAME_KEY) || '{}');
    return (hasId ? map[String(playerId)] : map[nameKey]) || null;
  } catch { return null; }
}

/**
 * 닉네임을 저장한다. 공백만 입력하면 해당 항목을 삭제한다.
 * id≠0은 id 키, id=0은 origName이 있을 때만 이름 키에 저장한다(둘 다 없으면 무시).
 */
function setPlayerNickname(playerId, nickname, origName) {
  const hasId = playerId && Number(playerId) !== 0;
  const key = hasId ? String(playerId) : playerNicknameNameKey(origName);
  if (!key) return;
  try {
    const map = JSON.parse(localStorage.getItem(PLAYER_NICKNAME_KEY) || '{}');
    const v = String(nickname || '').trim();
    if (v) map[key] = v;
    else delete map[key];
    if (!hasId) syncPromotedCopies(map, key, v);
    localStorage.setItem(PLAYER_NICKNAME_KEY, JSON.stringify(map));
    // id에 직접 설정한 닉네임은 더 이상 승격값이 아니다 - 연결 해제 시 지우지 않도록 기록 제거.
    // 직접 지운 경우는 "지움" 표시를 남겨 이름 키 닉네임이 다시 복사되지 않게 한다.
    if (hasId) {
      const promoted = readPromotedNicknames();
      if (v) delete promoted[key];
      else promoted[key] = PLAYER_NICKNAME_SUPPRESSED;
      writePromotedNicknames(promoted);
    }
  } catch {}
}

/** 저장소 키 문자열(id 또는 "n:이름") 그대로 닉네임을 삭제한다. 닉네임 목록 모달 전용. */
function removePlayerNicknameByKey(key) {
  if (!key) return;
  try {
    const map = JSON.parse(localStorage.getItem(PLAYER_NICKNAME_KEY) || '{}');
    const k = String(key);
    delete map[k];
    const isNameKey = k.startsWith(PLAYER_NICKNAME_NAME_PREFIX);
    if (isNameKey) syncPromotedCopies(map, k, '');
    localStorage.setItem(PLAYER_NICKNAME_KEY, JSON.stringify(map));
    // id 행을 목록에서 지운 경우도 직접 삭제로 보고 다시 복사되지 않게 표시.
    if (!isNameKey) {
      const promoted = readPromotedNicknames();
      promoted[k] = PLAYER_NICKNAME_SUPPRESSED;
      writePromotedNicknames(promoted);
    }
  } catch {}
}

/**
 * id=0 선수가 실제 ID로 연결될 때(수동 ID 입력 또는 자동 매칭) 이름 키 닉네임을 id 키로 복사한다.
 * id 키에 이미 닉네임이 있으면 덮어쓰지 않는다. 이름 키는 남겨둬 다른 경기에서 여전히
 * id=0으로 내려오는 경우에도 계속 적용되게 한다. 복사가 일어나면 true.
 */
function promoteNameNicknameToId(origName, playerId) {
  const nameKey = playerNicknameNameKey(origName);
  if (!nameKey || !playerId || Number(playerId) <= 0) return false;
  try {
    const map = JSON.parse(localStorage.getItem(PLAYER_NICKNAME_KEY) || '{}');
    const idKey = String(Number(playerId));
    if (!map[nameKey] || map[idKey]) return false;
    // 사용자가 이 id의 닉네임을 직접 지운 적이 있으면 다시 만들지 않는다.
    if (readPromotedNicknames()[idKey] === PLAYER_NICKNAME_SUPPRESSED) return false;
    map[idKey] = map[nameKey];
    localStorage.setItem(PLAYER_NICKNAME_KEY, JSON.stringify(map));
    const promoted = readPromotedNicknames();
    promoted[idKey] = nameKey;
    writePromotedNicknames(promoted);
    return true;
  } catch { return false; }
}
window.promoteNameNicknameToId = promoteNameNicknameToId;

/**
 * id=0 선수의 ID 연결이 해제/변경될 때(player-id-resolve.js pirSetByKey) 호출.
 * 그 ID의 닉네임이 승격으로 생긴 값이고 이후 사용자가 id에 직접 바꾸지 않았다면 지운다 -
 * 잘못 입력한 ID의 실제 선수에게 닉네임이 남아 다른 경기에도 표시되는 문제 방지.
 * 연결이 아직 유효한 경우엔 다음 렌더에서 promoteNameNicknameToId가 다시 복사한다.
 */
function demotePromotedNickname(playerId) {
  if (!Number(playerId)) return false;
  const idKey = String(Number(playerId));
  const promoted = readPromotedNicknames();
  if (!promoted[idKey]) return false;
  if (promoted[idKey] === PLAYER_NICKNAME_SUPPRESSED) return false;
  delete promoted[idKey];
  writePromotedNicknames(promoted);
  try {
    const map = JSON.parse(localStorage.getItem(PLAYER_NICKNAME_KEY) || '{}');
    if (map[idKey] == null) return false;
    delete map[idKey];
    localStorage.setItem(PLAYER_NICKNAME_KEY, JSON.stringify(map));
    return true;
  } catch { return false; }
}
window.demotePromotedNickname = demotePromotedNickname;

/** 모든 닉네임을 삭제하고 라인업·득점자·이벤트 표시를 원래 이름으로 갱신한다. */
function clearAllPlayerNicknames() {
  localStorage.removeItem(PLAYER_NICKNAME_KEY);
  localStorage.removeItem(PLAYER_NICKNAME_PROMOTED_KEY);
  if (typeof rerenderLineupPanels === 'function') rerenderLineupPanels();
  document.dispatchEvent(new CustomEvent('settings:change', { detail: { category: 'scorer' } }));
  if (window._eventsLastData && typeof applyEventsPanel === 'function') {
    applyEventsPanel(window._eventsLastData, { animate: false });
  }
}

// ── HTML 특수문자 이스케이프 ───────────────────────────────────────────────────────────────

/** 프로필 등 이름 선택 설정을 거치지 않는 화면에도 공통 선수명 표기 규칙을 적용한다. */
function pmFormatPlayerName(name) {
  return typeof formatPlayerDisplayName === 'function' ? formatPlayerDisplayName(name) : name;
}

/** HTML에 삽입할 값을 문자열로 바꾸고 특수문자를 이스케이프한다. nullish 값은 빈 문자열이다. */
function pmEsc(v) {
  return displayText(v).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// ── 포지션 한글화 ─────────────────────────────────────────────────────────────

/** API 포지션을 표시용 약자로 바꾼다. 누락 값과 문자열 null/undefined는 정보 없음으로 표시한다. */
function pmPosKo(pos) {
  const value = displayText(pos).trim();
  if (!value) return '정보 없음';
  return ({ G: 'GK', D: 'DF', M: 'MF', F: 'FW' })[value.toUpperCase()] || value;
}

// ── 선수 데이터 조회 ──────────────────────────────────────────────────────────

/** 연결 ID가 반영된 명단에서 선수를 찾아 홈/원정과 선발/벤치/부상 구분을 붙여 반환한다. 없으면 null. */
function pmFindPlayer(playerId) {
  // override 적용 후 real ID가 부여된 선수를 찾으려면 effective data(override 반영본)를 우선 사용.
  const data = typeof lineupPanelState !== 'undefined'
    ? (lineupPanelState.lastEffectiveData || lineupPanelState.lastFixture)
    : null;
  if (!data) return null;
  const id = Number(playerId);
  if (!id) return null;
  const buckets = [
    { list: data.homeLineup?.startXi,    side: 'home', kind: 'starter' },
    { list: data.homeLineup?.substitutes, side: 'home', kind: 'bench' },
    { list: data.awayLineup?.startXi,    side: 'away', kind: 'starter' },
    { list: data.awayLineup?.substitutes, side: 'away', kind: 'bench' },
  ];
  for (const { list, side, kind } of buckets) {
    if (!Array.isArray(list)) continue;
    const p = list.find(p => p && Number(p.playerId) === id);
    if (p) return { ...p, _side: side, _kind: kind };
  }
  const injuries = [
    { list: data.homeInjuries, side: 'home' },
    { list: data.awayInjuries, side: 'away' },
  ];
  for (const { list, side } of injuries) {
    if (!Array.isArray(list)) continue;
    const p = list.find(p => p && Number(p.playerId) === id);
    if (p) return { ...p, _side: side, _kind: 'injury' };
  }
  return null;
}

/** 현재 경기의 선수별 스탯을 연결 ID 반영 데이터에서 우선 찾는다. 데이터나 해당 선수가 없으면 null. */
function pmFindMatchStats(playerId, player) {
  const matches = pmFindMatchStatCandidates(playerId, player);
  return matches.length === 1 ? matches[0] : null;
}

/** 현재 경기의 동일 팀 후보만 반환한다. 모호한 이름은 선택 화면에 그대로 전달한다. */
function pmFindMatchStatCandidates(playerId, player) {
  const stats = typeof lineupPanelState !== 'undefined'
    ? (lineupPanelState.lastEffectiveData?.playerStats || lineupPanelState.lastFixture?.playerStats) : null;
  if (!Array.isArray(stats)) return [];
  const target = player || pmFindPlayer(playerId);
  return lpFindPlayerMatchStatCandidates(stats, playerId, target?._side, target);
}

/** 이름과 추가 정보로도 특정하지 못한 경기 스탯은 후보를 보여준 뒤 선택한 행만 연다. */
function pmChooseMatchStats(playerId, player, candidates) {
  if (!candidates.length) return;
  if (candidates.length === 1) return pmShowMatchStats(playerId, player, candidates[0]);
  pmContainer().innerHTML = `<div class="pm-modal-backdrop" id="pmBackdrop">
    <div class="pm-modal" role="dialog" aria-label="경기 스탯 선수 선택">
      <div class="pm-modal-header"><span class="pm-modal-title">경기 스탯 선수 선택</span>
        <button class="pm-btn" id="pmStatChoiceClose">닫기</button></div>
      <div class="pm-szn-scroll pm-stat-choices"><p>선수 정보를 확인하고 선택하세요.</p>
        ${candidates.map((s, i) => `<button class="pm-btn" data-stat-choice="${i}">
          ${pmEsc(pmFormatPlayerName(s.playerNameKoLong || s.playerName || s.name || '-'))}
          / ${pmEsc(player._side === 'home' ? '홈' : '원정')}
          / 등번호 ${pmEsc(Number(s.number) > 0 ? s.number : '-')}
          / ${pmEsc(pmPosKo(s.position || s.pos))}
          / 출전 ${pmEsc(s.minutes ?? '-')}분 / 평점 ${pmEsc(s.rating || '-')}
        </button>`).join('')}
      </div></div></div>`;
  document.getElementById('pmStatChoiceClose').addEventListener('click', pmHideAll);
  document.getElementById('pmBackdrop').addEventListener('click', e => {
    if (e.target === e.currentTarget && !pmDockedModalOpen()) pmHideAll();
  });
  document.querySelectorAll('[data-stat-choice]').forEach(button => {
    button.addEventListener('click', () => pmShowMatchStats(playerId, player, candidates[Number(button.dataset.statChoice)]));
  });
}

/** 경기/시즌 스탯 조회용 playerId 결정. ID 연결 override가 있으면 연결된 ID, 없으면 원본 ID 그대로. */
function pmResolveLinkedProfileId(playerId, player) {
  const originalId = Number(playerId);
  if (!originalId || originalId <= 0) return playerId;
  const fixtureId = String(
    (typeof lineupPanelState !== 'undefined' ? lineupPanelState.lastFixture?.matchInfo?.fixtureId : '') ?? ''
  ).trim();
  const side = player?._side || '';
  if (!fixtureId || !side || typeof window.pirGetByKey !== 'function') return playerId;
  const key = typeof window.pirMakeIdKey === 'function'
    ? window.pirMakeIdKey(fixtureId, side, originalId)
    : `${fixtureId}:${side}:id:${originalId}`;
  const linkedId = Number(window.pirGetByKey(key)?.playerId);
  return linkedId > 0 ? linkedId : playerId;
}

// ── 팝업 컨테이너 ─────────────────────────────────────────────────────────────

let _pmActiveId = null;
let _pmMatchRequestId = 0;

/** 메뉴와 모달이 공유할 컨테이너를 반환하며, 처음 사용할 때 body에 생성한다. */
function pmContainer() {
  let c = document.getElementById('pmContainer');
  if (!c) {
    c = document.createElement('div');
    c.id = 'pmContainer';
    document.body.appendChild(c);
  }
  return c;
}

/** 선수 팝업 내용을 비우고 같은 선수 클릭 시 다시 열 수 있도록 활성 ID를 해제한다. */
function pmHideAll() {
  pmContainer().innerHTML = '';
  _pmActiveId = null;
}

/**
 * 같이보기에서 스탯·목록 모달(.pm-modal-backdrop)이 열려 있는지.
 * 같이보기는 이 모달을 화면을 덮는 창이 아니라 하단 패널 자리에 붙여 보여 주므로, 영상이나 오른쪽 패널을
 * 누를 때마다 닫히면 사용자는 닫은 적 없이 사라진 것처럼 느끼고 하단 자동 전환도 곧바로 다시 시작된다.
 * 이때는 바깥 클릭과 빈 배경 클릭으로 닫지 않고 닫기 버튼과 Esc로만 닫는다. 다른 선수를 누르면 그 선수 메뉴로 바뀐다.
 */
function pmDockedModalOpen() {
  return document.body.classList.contains('watch-active')
    && !!pmContainer().querySelector(':scope > .pm-modal-backdrop');
}

/**
 * 같이보기 스탯 창(경기/시즌)의 항목 이름이 한두 글자 때문에 줄이 바뀌지 않게 한다.
 * - 경기 스탯: 한 줄로 폈을 때 칸보다 조금(20% 이내) 넘치는 이름만 그만큼 글씨를 줄여 한 줄에 둔다.
 *   더 많이 넘치면 원래 크기로 두고 띄어쓰기 자리에서 두 줄로 나눈다(CSS keep-all).
 * - 시즌 스탯: 표 머리글은 낱말 안에서 끊지 않는다(keep-all). 그 때문에 표가 칸보다 넓어지면
 *   머리글 글씨를 5%씩 최대 20%까지 줄이고, 그래도 넘치면 예전처럼 낱말 안에서 줄을 바꾼다.
 * 크기를 모두 지운 뒤 한꺼번에 재고, 결과를 한꺼번에 쓴다. 글씨 배율 버튼과 창 크기 변경 뒤에도 다시 부른다.
 */
const PM_WATCH_LABEL_MIN_RATIO = 0.8;
function pmFitWatchStatLabels() {
  const backdrop = document.getElementById('pmBackdrop');
  if (!backdrop || !document.body.classList.contains('watch-active')) return;
  // 1) 경기 스탯 항목 이름
  const labels = [...backdrop.querySelectorAll('.pm-match-stat-scroll .pm-st-label')];
  labels.forEach(label => { label.style.fontSize = ''; label.classList.add('pm-st-oneline'); });
  const fits = labels.map(label => {
    const cs = getComputedStyle(label);
    const pad = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
    const ratio = (label.clientWidth - pad) / Math.max(1, label.scrollWidth - pad);
    return { label, base: parseFloat(cs.fontSize), ratio };
  });
  fits.forEach(({ label, base, ratio }) => {
    if (ratio >= 1) return;
    if (ratio < PM_WATCH_LABEL_MIN_RATIO) { label.classList.remove('pm-st-oneline'); return; }
    label.style.fontSize = `${Math.floor(base * ratio * 0.98 * 10) / 10}px`;
  });
  // 2) 시즌 스탯 대회 탭: 한 줄에 다 안 들어가면 고르지 않은 탭은 로고만 남기고(is-compact),
  //    그래도 넘치면 고른 탭(이름이 붙어 넓음)이 보이게 탭 줄만 옮긴다.
  const tabsEl = backdrop.querySelector('.pm-szn-tabs');
  if (tabsEl) {
    tabsEl.classList.remove('is-compact');
    if (tabsEl.scrollWidth > tabsEl.clientWidth + 1) tabsEl.classList.add('is-compact');
    // 좁혀도 넘치면 잘린 탭 대신 끝을 흐리게 해 뒤에 탭이 더 있음을 보인다(스크롤 위치는 pmSyncSeasonTabEdges).
    tabsEl.classList.toggle('is-overflow', tabsEl.scrollWidth > tabsEl.clientWidth + 1);
    const activeTab = tabsEl.querySelector('[aria-pressed="true"]');
    if (activeTab && tabsEl.scrollWidth > tabsEl.clientWidth + 1) {
      const left = activeTab.offsetLeft - tabsEl.offsetLeft;
      if (left < tabsEl.scrollLeft || left + activeTab.offsetWidth > tabsEl.scrollLeft + tabsEl.clientWidth) tabsEl.scrollLeft = left - 8;
    }
    pmSyncSeasonTabEdges(tabsEl);
  }
  // 3) 시즌 스탯 카드: 하단 높이에 맞춘 글씨가 넘치면 5%씩 최대 30%까지 줄인다.
  const cards = backdrop.querySelector('.pm-szn-cards');
  if (cards) {
    const box = cards.parentElement;
    cards.style.removeProperty('--pm-szn-fit');
    for (let ratio = 0.95; box.scrollHeight > box.clientHeight + 1 && ratio >= 0.7 - 0.001; ratio -= 0.05) {
      cards.style.setProperty('--pm-szn-fit', ratio.toFixed(2));
    }
  }
  // 4) 시즌 스탯 표 머리글
  const scroll = backdrop.querySelector('#pmModalBody');
  const heads = [...backdrop.querySelectorAll('.pm-szn-table thead th')];
  if (!scroll || !heads.length) return;
  heads.forEach(th => { th.style.fontSize = ''; });
  scroll.classList.add('pm-szn-keep-words');
  const bases = heads.map(th => parseFloat(getComputedStyle(th).fontSize));
  const overflows = () => scroll.scrollWidth > scroll.clientWidth + 1;
  for (let ratio = 0.95; overflows() && ratio >= PM_WATCH_LABEL_MIN_RATIO - 0.001; ratio -= 0.05) {
    heads.forEach((th, i) => { th.style.fontSize = `${Math.floor(bases[i] * ratio * 10) / 10}px`; });
  }
  if (overflows()) {
    heads.forEach(th => { th.style.fontSize = ''; });
    scroll.classList.remove('pm-szn-keep-words');
  }
}
window.pmFitWatchStatLabels = pmFitWatchStatLabels;

// ── 컨텍스트 메뉴 팝업 ────────────────────────────────────────────────────────

/** 선발/교체 명단 선수에게만 경기별 수동 주장 토글을 제공한다. */
function pmCaptainButtonHtml(player, side, inline = true) {
  if (!getActiveFixtureId() || !['home', 'away'].includes(side) || !player) return '';
  const key = buildCaptainPlayerKey(player);
  const data = lineupPanelState.lastEffectiveData || lineupPanelState.lastFixture;
  const lineup = data?.[`${side}Lineup`];
  if (!key || ![...(lineup?.startXi || []), ...(lineup?.substitutes || [])]
    .some(p => buildCaptainPlayerKey(p) === key)) return '';
  const saved = getManualSideData(getActiveFixtureId(), side);
  const selected = (lineup._currentLineup ? saved?.currentLineup : saved)?.captainKey === key;
  return `<button class="pm-btn${inline ? ' pm-btn-inline' : ''}" id="pmBtnCaptain" aria-pressed="${selected}" title="${selected ? '수동 지정을 해제하고 기존 주장 정보 사용' : '이 선수를 이 경기의 주장으로 지정'}">${selected ? '주장 해제' : '주장 지정'}</button>`;
}

function pmBindCaptainButton(player, side, reopen) {
  const fixtureId = getActiveFixtureId();
  document.getElementById('pmBtnCaptain')?.addEventListener('click', e => {
    e.stopPropagation();
    if (getActiveFixtureId() !== fixtureId) { pmHideAll(); return; }
    const key = buildCaptainPlayerKey(player);
    updateManualEntry(fixtureId, side, draft => {
      const current = lineupPanelState.lastEffectiveData?.[side + 'Lineup']?._currentLineup;
      // 오늘 명단의 주장은 그 작성본에만 속한다. 명단 출처를 되돌릴 때 지난 경기의 주장이나
      // 같은 경기에서 나중에 발표된 공식 명단의 주장까지 바뀌지 않도록 저장 위치를 구분한다.
      const target = current ? draft.currentLineup : draft;
      if (!target) return draft;
      if (target.captainKey === key) delete target.captainKey;
      else target.captainKey = key;
      return draft;
    });
    rerenderLineupPanels();
    pmHideAll();
    reopen();
  });
}

/** 클릭한 선수의 기본 정보와 편집·스탯 메뉴를 연다. 열린 메뉴의 같은 선수를 클릭하면 닫는다. */
function pmShowMenu(playerId, clientX, clientY) {
  // 1) ID와 토글 상태를 확인한 뒤 현재 명단에서 표시할 선수를 찾는다.
  const pid = Number(playerId);
  if (!pid) return;

  if (_pmActiveId === pid && pmContainer().innerHTML.trim()) { pmHideAll(); return; }

  const player = pmFindPlayer(pid);
  if (!player) return;

  _pmActiveId = pid;

  // 2) 닉네임·원래 이름·사진·부상 사유와 경기 스탯 가용 여부를 모아 메뉴 내용을 구성한다.
  const nickname = getPlayerNickname(pid);
  const shortName = player.name || player.playerName || '';
  const longName  = player.nameKoLong || player.playerNameKoLong || '';
  const displayName = nickname || (typeof pickName === 'function' ? pickName(player, 'roster') : shortName) || '-';
  const fullName = pmFormatPlayerName(longName || shortName);
  const number = player.number ?? '';
  const matchCandidates = pmFindMatchStatCandidates(pid, player);
  // 선수 ID 연결과 위치 확인은 별도 단계다. 사진은 ID만으로 찾을 수 있지만 동명이인 기록을
  // 임의로 골라 포지션을 단정할 수는 없다. 피치 좌표만 있으면 교체 위치임을 따로 표시한다.
  const stat = matchCandidates.length === 1 ? matchCandidates[0] : null;
  const position = player.pos || player.position || stat?.position || stat?.pos;
  const pos = !position && player._subSlot ? pmPosKo(player._subSlot) + ' (교체 위치)' : pmPosKo(position);
  const hasMatchStats = matchCandidates.length > 0;

  const photoUrl = player.photoUrl || player.playerPhotoUrl || '';
  const avatarHtml = photoUrl
    ? `<div class="pm-avatar"><img src="${pmEsc(photoUrl)}" alt="" loading="lazy"></div>`
    : `<div class="pm-avatar pm-avatar-empty"></div>`;

  const nicknameRow = nickname
    ? `<div class="pm-nick-badge">닉네임: ${pmEsc(nickname)}</div>`
    : '';
  const subNameRow = fullName && fullName !== displayName
    ? `<div class="pm-subname">${pmEsc(fullName)}</div>`
    : '';
  // 부상자 명단 선수만 — hover 툴팁이 잘 안 보이는 환경 대비 사유를 메뉴에도 노출.
  // 출전 여부 미정(Questionable)은 확정 부상/출장정지와 구분되도록 노란색으로 표시.
  const injuryReasonText = player._kind === 'injury'
    ? (typeof getInjuryReasonDisplayText === 'function' ? getInjuryReasonDisplayText(player.reason, player.type) : '')
    : '';
  const isQuestionable = player._kind === 'injury'
    && typeof isQuestionableInjuryReason === 'function'
    && isQuestionableInjuryReason(player.reason, player.type);
  const injuryReasonRow = injuryReasonText
    ? `<div class="pm-injury-reason${isQuestionable ? ' pm-injury-reason-questionable' : ''}">${pmEsc(injuryReasonText)}</div>`
    : '';

  pmContainer().innerHTML = `
<div class="pm-popup" id="pmPopup" role="dialog">
  <button class="pm-close" id="pmClose" aria-label="닫기" type="button"><svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="m5 5 6 6M11 5l-6 6" /></svg></button>
  <div class="pm-info">
    ${avatarHtml}
    <div class="pm-info-text">
      <div class="pm-name"><span class="pm-num">${pmEsc(number)}</span>${pmEsc(displayName)}</div>
      ${subNameRow}
      ${nicknameRow}
      ${injuryReasonRow}
      <div class="pm-pos pm-inline-actions">
        <span>포지션: ${pmEsc(pos)}</span>
        <button class="pm-btn pm-btn-inline" id="pmBtnIdLink">ID 입력</button>
        ${pmCaptainButtonHtml(player, player._side)}
      </div>
    </div>
  </div>
  <div class="pm-btns">
    <button class="pm-btn" id="pmBtnNick">닉네임 설정</button>
    <button class="pm-btn" id="pmBtnMatch"${hasMatchStats ? '' : ' disabled'}>경기 스탯</button>
    <button class="pm-btn" id="pmBtnSeason">시즌 스탯</button>
  </div>
</div>`;

  // 3) 클릭 위치에 배치하고 화면 경계를 보정한 뒤 각 버튼을 편집기 또는 스탯 모달로 연결한다.
  pmPositionPopup(document.getElementById('pmPopup'), clientX, clientY);

  document.getElementById('pmClose').addEventListener('click', e => { e.stopPropagation(); pmHideAll(); });
  document.getElementById('pmBtnNick').addEventListener('click', e => { e.stopPropagation(); pmEditNickname(pid, displayName); });
  if (hasMatchStats) {
    document.getElementById('pmBtnMatch').addEventListener('click', e => {
      e.stopPropagation();
      pmHideAll();
      pmChooseMatchStats(pid, player, matchCandidates);
    });
  }
  document.getElementById('pmBtnSeason').addEventListener('click', e => {
    e.stopPropagation();
    pmHideAll();
    pmShowSeasonStats(pid, player);
  });
  document.getElementById('pmBtnIdLink').addEventListener('click', e => {
    e.stopPropagation();
    pmShowIdInput(pid, player, displayName, clientX, clientY);
  });
  pmBindCaptainButton(player, player._side, () => pmShowMenu(pid, clientX, clientY));
}

/** 클릭한 화면 좌표를 레이아웃 좌표로 변환해 팝업을 옆에 배치하고 화면 경계 안으로 보정한다. */
function pmPositionPopup(el, cx, cy) {
  const point = toDisplayLayoutPoint(cx, cy);
  if (document.body.classList.contains('watch-active')) {
    // 하단 메뉴는 클릭한 가로 위치만 따라간다. 오른쪽 명단은 패널 안의 상대 좌표도 저장하되 넓은 검색창이 필요한 미연결 선수는 제외한다.
    const right = getDisplayLayoutRect(document.getElementById('wt-right'));
    el.style.setProperty('--wt-click-x', point.x+'px');
    if (el.id !== 'pirPopup' && point.x >= right.left && point.x <= right.right && point.y >= right.top && point.y < right.bottom) {
      el.dataset.watchAnchor = String(point.y-right.top);
      el.style.setProperty('--wt-anchor-x',(point.x-right.left)+'px');
    }
    // 하단 패널(최근/예정 경기, 상대전적, 교체 명단 등)의 팀 이름에서 연 팀 닉네임 창은 하단 전체를 덮지 않고
    // 하단 안에서 누른 위치에 좁은 창으로만 띄운다. 나머지 하단 카드가 그대로 보인다(css/watch.css [data-watch-float]).
    const bottom = getDisplayLayoutRect(document.getElementById('wt-bottom'));
    if (el.id === 'teamNickPopup' && point.x >= bottom.left && point.x <= bottom.right && point.y >= bottom.top && point.y < bottom.bottom) {
      el.dataset.watchFloat = '';
    }
  }
  el.style.left = (point.x + 12) + 'px';
  el.style.top  = (point.y + 12) + 'px';
  pmClampPopupToViewport(el);
}

/**
 * 팝업 엘리먼트의 실제 렌더링 크기를 측정해 화면 밖으로 넘치면 위치를 보정한다.
 * pmShowIdInput/pmEditNickname처럼 처음 메뉴보다 더 큰 내용으로 내용만 바꿔 끼우는
 * 경우, 최초 메뉴 크기 기준으로 잡힌 위치를 그대로 쓰면 화면 아래/오른쪽으로 잘릴 수
 * 있다 — 내용 교체 직후마다 호출해서 실제 높이/너비로 다시 클램프한다.
 * el을 안 넘기면 #pmPopup을 기본으로 찾는다(같은 컨테이너를 재사용하는 pmShowIdInput/
 * pmEditNickname 호출부 편의용) — id=0 전용 팝업(#pirPopup)처럼 다른 엘리먼트면
 * 반드시 명시적으로 넘겨야 한다.
 */
function pmClampPopupToViewport(el, margin = 8) {
  if (!el) el = document.getElementById('pmPopup');
  if (!el) return;
  // 검색 결과는 넓은 하단에서 보여 주고 뒤로 가면 원래 위치에 메뉴를 다시 연다.
  if (el.querySelector('#pmIdFetch')) delete el.dataset.watchAnchor;
  // 하단 위에 띄운 팀 닉네임 창은 CSS가 위치와 최대 높이를 정한다.
  if (el.dataset.watchFloat !== undefined && document.body.classList.contains('watch-active')) return;
  // 오른쪽에서 연 짧은 메뉴는 내용이 바뀌어도 같은 영역 안에서 위아래로만 이동한다.
  if (el.dataset.watchAnchor && document.body.classList.contains('watch-active')) {
    const height = document.getElementById('wt-right').clientHeight;
    const y = Number(el.dataset.watchAnchor);
    const top = y+16+el.offsetHeight <= height ? y+12 : y-el.offsetHeight-12;
    el.style.setProperty('--wt-popup-height',(el.offsetHeight+8)+'px');
    el.style.setProperty('--wt-anchor-y',Math.max(margin,top)+'px');
    return;
  }
  let rect = getDisplayLayoutRect(el);
  let minX = margin, minY = margin, maxX = document.body.clientWidth - margin, maxY = document.body.clientHeight - margin;
  // 같이보기: 하단 패널이나 오른쪽 패널에서 연 메뉴(이벤트 행 메뉴, 하단 로고 메뉴 등)는 그 패널 안에서만 움직여
  // 영상 위로 올라가지 않는다. 하단이 낮아 세로로 다 안 들어가면 버튼을 가로로 늘어놓는다(wt-menu-row).
  const area = pmWatchMenuArea(rect);
  if (area) {
    minX = Math.max(minX, area.left + 4); maxX = Math.min(maxX, area.right - 4);
    minY = area.top + 4; maxY = area.bottom - 4;
    if (area.isBottom && rect.height > maxY - minY && !el.classList.contains('wt-menu-row')) {
      el.classList.add('wt-menu-row');
      rect = getDisplayLayoutRect(el);
    }
  }
  let dx = 0, dy = 0;
  if (rect.right > maxX) dx = maxX - rect.right;
  if (rect.left + dx < minX) dx = minX - rect.left;
  if (rect.bottom > maxY) dy = maxY - rect.bottom;
  if (rect.top + dy < minY) dy = minY - rect.top;
  if (dx) el.style.left = (rect.left + dx) + 'px';
  if (dy) el.style.top = (rect.top + dy) + 'px';
}

/** 같이보기에서 메뉴가 열린 자리가 하단 패널이면 그 영역, 오른쪽 패널이면 그 영역(레이아웃 좌표)을 돌려준다. 영상 위에서 연 메뉴(점수판 등)는 null. */
function pmWatchMenuArea(rect) {
  if (!document.body.classList.contains('watch-active')) return null;
  const bottomEl = document.getElementById('wt-bottom'), rightEl = document.getElementById('wt-right');
  const bottom = bottomEl?.offsetHeight ? getDisplayLayoutRect(bottomEl) : null;
  if (bottom && rect.top >= bottom.top - 1 && rect.left < bottom.right) return { left: bottom.left, right: bottom.right, top: bottom.top, bottom: bottom.bottom, isBottom: true };
  const right = rightEl?.offsetWidth ? getDisplayLayoutRect(rightEl) : null;
  if (right && rect.left >= right.left - 1) return { left: right.left, right: right.right, top: right.top, bottom: right.bottom, isBottom: false };
  return null;
}

// ── 선수 ID 인라인 입력 뷰 (pm-popup 내부에서 전환, 뒤로가기 지원) ─────────────
/** pmPopup을 ID 입력 인라인 폼으로 전환 — 검색/미리보기/사진 유지·변경 토글/저장/연결 해제. */
async function pmShowIdInput(pid, player, displayName, clientX, clientY) {
  // 1) 현재 경기·진영·원본 ID로 저장 키를 찾는다. ID 0에서 연결된 선수는 이름 키도 역탐색한다.
  const popup = document.getElementById('pmPopup');
  if (!popup) return;

  const fixtureId = String(
    (typeof lineupPanelState !== 'undefined' ? lineupPanelState.lastFixture?.matchInfo?.fixtureId : '') ?? ''
  ).trim();
  const side = player._side || '';
  const currentApiId = Number(pid);
  // id≠0 선수는 playerId를 바꾸지 않으므로 항상 원본 API ID로 키 구성
  const _pmIdKey = fixtureId
    ? (typeof window.pirMakeIdKey === 'function'
        ? window.pirMakeIdKey(fixtureId, side, currentApiId)
        : `${fixtureId}:${side}:id:${currentApiId}`)
    : null;
  let existing = (typeof window.pirGetByKey === 'function' && _pmIdKey)
    ? window.pirGetByKey(_pmIdKey) : null;
  // id=0 선수를 이름 키로 연결한 경우: id-key로 찾지 못했을 때 n: 키를 역탐색
  let _pmClearKey = _pmIdKey;
  let _pmStoreKey = _pmIdKey;
  if (!existing && fixtureId && typeof window.pirFindNameKeyByEffectiveId === 'function') {
    const nameKey = window.pirFindNameKeyByEffectiveId(fixtureId, side, currentApiId);
    if (nameKey) {
      existing = window.pirGetByKey(nameKey);
      _pmClearKey = nameKey;
      _pmStoreKey = nameKey;
    }
  }

  // 2) 자동 연결 상태를 계산해 수동으로 저장된 연결 정보와 함께 입력 폼에 표시한다.
  // 이벤트의 다른 alt ID가 이 선수(currentApiId)로 자동 연결되고 있는지 확인 (pirAutoLinkAltToCanonical).
  // applyZeroIdOverrides와 동일한 조건으로 게이트 — 설정이 OFF면 실제로 적용되지 않으므로 배지도 안 보여준다.
  const autoLinkSettingOn = typeof getSetting !== 'function' || getSetting('autoLinkPlayerIdByName') !== 'off';
  let autoLinkedAltId = null;
  if (autoLinkSettingOn && side && typeof window.pirAutoLinkAltToCanonical === 'function') {
    const rawForAutoLink = typeof lineupPanelState !== 'undefined' ? lineupPanelState.lastFixture : null;
    const autoMap = window.pirAutoLinkAltToCanonical(rawForAutoLink);
    const prefix = `${side}:`;
    for (const [k, v] of Object.entries(autoMap)) {
      if (k.startsWith(prefix) && Number(v) === currentApiId) {
        autoLinkedAltId = k.slice(prefix.length);
        break;
      }
    }
  }

  popup.innerHTML = `
<button class="pm-close" id="pmIdBack" aria-label="뒤로가기" style="left:10px;right:auto">&#8592;</button>
<div class="pm-nick-wrap">
  <div class="pm-nick-title">선수 검색 및 연결</div>
  <div class="pm-id-help" style="font-size:11px;color:var(--ui-text,#8af);margin-bottom:6px">
    원본 데이터의 선수 ID: ${pmEsc(String(currentApiId))}${existing ? ` &nbsp;·&nbsp; 연결한 ID: ${pmEsc(String(existing.playerId))}` : ''}${autoLinkedAltId ? ` &nbsp;·&nbsp; 자동 연결한 ID: ${pmEsc(autoLinkedAltId)}` : ''}
  </div>
  <div class="ps-search-help">선수 ID 또는 영문 이름으로 검색하세요.<br>이름은 공백 포함 4글자 이상 입력하세요. 예: Saka</div>
  <div style="display:flex;gap:6px;align-items:center">
    <input class="pm-nick-input" id="pmIdInput" type="text" autocomplete="off"
      placeholder="예: 1460 / Saka" aria-label="선수 ID 또는 영문 이름"
      value="${existing ? pmEsc(String(existing.playerId)) : pmEsc(String(currentApiId))}"
      style="flex:1;min-width:0"/>
    <button class="pm-btn pm-btn-primary" id="pmIdFetch" style="white-space:nowrap;padding:4px 8px">검색</button>
  </div>
  <div id="pmIdPreview" style="margin-top:6px;min-height:20px;font-size:11px;color:var(--ui-text,#aaa)">
    ${existing ? `연결됨${existing.name ? ' - ' + pmEsc(pmFormatPlayerName(existing.name)) : ''} · 다른 선수를 선택하고 저장하면 변경됩니다.` : '검색 결과에서 선수를 선택한 뒤 저장하세요.'}
  </div>
  <div class="pm-nick-btns">
    <button class="pm-btn pm-btn-primary" id="pmIdSave">저장</button>
    ${existing ? '<button class="pm-btn pm-btn-danger" id="pmIdClear">연결 해제</button>' : ''}
    <button class="pm-btn" id="pmIdCancel">취소</button>
  </div>
</div>`;
  pmClampPopupToViewport();

  document.getElementById('pmIdBack').addEventListener('click', e => {
    e.stopPropagation();
    _pmActiveId = null; // 토글 감지 리셋 — 재오픈 허용
    pmShowMenu(pid, clientX, clientY);
  });
  document.getElementById('pmIdCancel').addEventListener('click', e => {
    e.stopPropagation();
    pmHideAll();
  });

  let _fetched = null;
  let _fetchedPid = null;
  let _useNewPhoto = true; // id≠0: 검색 결과 사진을 사용할지 여부
  const _origPhotoUrl = player.photoUrl || null; // 원본 선수 사진
  const input = document.getElementById('pmIdInput');
  const preview = document.getElementById('pmIdPreview');

  /** 원본과 검색 결과의 사진이 다를 때 사진 유지·변경 선택 UI의 HTML을 반환한다. */
  function renderPhotoToggle(newPhotoUrl) {
    // id≠0이고 양쪽 사진이 모두 있고 서로 다를 때만 before→after 비교 표시
    if (!newPhotoUrl || !_origPhotoUrl || newPhotoUrl === _origPhotoUrl) return '';
    const imgStyle = 'width:28px;height:28px;border-radius:50%;object-fit:cover;vertical-align:middle;border:1.5px solid #555';
    const arrow = '<span style="font-size:14px;margin:0 4px;color:#888">&#8594;</span>';
    const togBefore = _useNewPhoto ? '' : ' pm-btn-primary';
    const togAfter  = _useNewPhoto ? ' pm-btn-primary' : '';
    return `<div style="display:flex;align-items:center;margin-top:6px;gap:4px;flex-wrap:wrap">` +
      `<img src="${pmEsc(_origPhotoUrl)}" style="${imgStyle}">` +
      `${arrow}` +
      `<img src="${pmEsc(newPhotoUrl)}" style="${imgStyle}">` +
      `<button class="pm-btn${togBefore}" id="pmPhotoKeep" style="padding:2px 7px;font-size:10.5px;margin-left:6px">사진 유지</button>` +
      `<button class="pm-btn${togAfter}" id="pmPhotoChange" style="padding:2px 7px;font-size:10.5px">사진 변경</button>` +
      `</div>`;
  }

  /** 선택한 후보의 프로필과 사진 선택 UI를 갱신하고 저장에 쓸 결과를 보관한다. */
  function acceptSearchPlayer(p) {
    _fetched = { player: p };
    _fetchedPid = Number(p.id);
    const pname = pmFormatPlayerName(p.fullName || p.name || '');
    const photoHtml = p.photoUrl ? `<img src="${pmEsc(p.photoUrl)}" style="width:20px;height:20px;border-radius:50%;object-fit:cover;vertical-align:middle;margin-right:4px">` : '';
    const nat = p.nationality ? ` · ${pmEsc(p.nationality)}` : '';
    const age = p.age ? ` · ${p.age}세` : '';
    const photoToggle = renderPhotoToggle(p.photoUrl);
    preview.innerHTML = `<div>${photoHtml}<span style="color:#fff">${pmEsc(pname)}</span><span style="color:#888">${nat}${age}</span></div>${photoToggle}`;
    // 사진 토글 버튼 이벤트
    const keepBtn   = document.getElementById('pmPhotoKeep');
    const changeBtn = document.getElementById('pmPhotoChange');
    if (keepBtn) keepBtn.addEventListener('click', e => {
      e.stopPropagation(); _useNewPhoto = false;
      if (keepBtn)   keepBtn.className   = keepBtn.className.replace('pm-btn-primary', '').trim() + ' pm-btn-primary';
      if (changeBtn) changeBtn.className = changeBtn.className.replace(' pm-btn-primary', '');
    });
    if (changeBtn) changeBtn.addEventListener('click', e => {
      e.stopPropagation(); _useNewPhoto = true;
      if (changeBtn) changeBtn.className = changeBtn.className.replace('pm-btn-primary', '').trim() + ' pm-btn-primary';
      if (keepBtn)   keepBtn.className   = keepBtn.className.replace(' pm-btn-primary', '');
    });
    pmClampPopupToViewport(popup);
  }
  bindPopupPlayerSearch({
    input, button: document.getElementById('pmIdFetch'), popup,
    onSelect: acceptSearchPlayer,
    onInvalidate: () => { _fetched = null; _fetchedPid = null; preview.textContent = ''; },
  });
  input.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.stopPropagation(); pmShowMenu(pid, clientX, clientY); }
  });

  // 4) 중복 연결을 검사한 뒤 현재 입력 ID와 일치하는 검색 결과만 이름·사진에 반영해 저장한다.
  document.getElementById('pmIdSave').addEventListener('click', () => {
    const newPid = playerSearchId(input.value);
    if (!Number.isSafeInteger(newPid) || newPid <= 0 || !fixtureId) return;
    if (typeof window.pirIsDuplicateAltId === 'function' && _pmStoreKey &&
        window.pirIsDuplicateAltId(fixtureId, _pmStoreKey, newPid)) {
      preview.innerHTML = '<span style="color:#f88">이미 다른 선수에 연결된 ID입니다</span>';
      return;
    }
    const fetchedMatches = _fetchedPid === newPid;
    const p = fetchedMatches ? _fetched?.player : null;
    const entry = {
      playerId: newPid,
      resolvedAt: Date.now(),
    };
    // 같은 ID를 재저장(연결 해제/재검색 없이 그냥 저장)할 땐 기존에 저장된 이름/사진을 보존한다.
    if (!fetchedMatches && existing && Number(existing.playerId) === newPid) {
      if (existing.name != null) entry.name = existing.name;
      if (existing.nameKoLong != null) entry.nameKoLong = existing.nameKoLong;
      if (existing.photoUrl != null) entry.photoUrl = existing.photoUrl;
    }
    if (fetchedMatches) {
      // id≠0: 사진은 사용자가 선택한 경우에만 변경. 기본은 새 사진 사용.
      entry.name = p?.name || null;           // 단축명 (한글 단축 우선, 없으면 API 영문 단축)
      entry.nameKoLong = p?.fullName || null; // 풀네임 (한글 풀네임 우선, 없으면 API 영문 풀네임)
      entry.photoUrl = _useNewPhoto ? (p?.photoUrl || null) : _origPhotoUrl;
    }
    if (typeof window.pirSetByKey === 'function' && _pmStoreKey) {
      window.pirSetByKey(_pmStoreKey, entry);
    }
    pmHideAll();
    if (typeof rerenderLineupPanels === 'function') rerenderLineupPanels();
  });

  // 5) 연결 해제는 처음 찾은 저장 키를 삭제한다. 저장·해제 후 라인업을 다시 그려 변경을 반영한다.
  const clearBtn = document.getElementById('pmIdClear');
  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      if (!fixtureId) return;
      if (typeof window.pirSetByKey === 'function') {
        window.pirSetByKey(_pmClearKey, null);
      }
      pmHideAll();
      if (typeof rerenderLineupPanels === 'function') rerenderLineupPanels();
    });
  }

  input.focus();
  input.select();
}

// ── 닉네임 편집 ──────────────────────────────────────────────────────────────

/**
 * 현재 팝업을 닉네임 편집기로 바꾸고 저장·초기화·취소 및 Enter/Escape 처리를 연결한다.
 * id=0 선수는 origName(이름 키)과 팝업 id('pirPopup')를 함께 넘긴다. 생략하면 기존과 동일하게
 * #pmPopup의 id 키 닉네임을 편집한다.
 */
function pmEditNickname(playerId, currentDisplay, origName, popupId = 'pmPopup') {
  const popup = document.getElementById(popupId);
  if (!popup) return;
  const current = getPlayerNickname(playerId, origName) || '';

  popup.innerHTML = `
<div class="pm-nick-wrap">
  <div class="pm-nick-title">닉네임 설정${currentDisplay ? ` · ${pmEsc(currentDisplay)}` : ''}</div>
  <input class="pm-nick-input" id="pmNickInput" type="text"
    placeholder="빈 칸으로 저장하면 초기화" value="${pmEsc(current)}" maxlength="30" autocomplete="off"/>
  <div class="pm-nick-btns">
    <button class="pm-btn pm-btn-primary" id="pmNickSave">저장</button>
    <button class="pm-btn pm-btn-danger"  id="pmNickClear">초기화</button>
    <button class="pm-btn"               id="pmNickCancel">취소</button>
  </div>
</div>`;
  pmClampPopupToViewport(popup);

  const input = document.getElementById('pmNickInput');
  input.focus();
  input.select();

  const save = () => {
    setPlayerNickname(playerId, input.value, origName);
    pmRefreshAfterNickname();
    pmHideAll();
  };
  const clear = () => {
    setPlayerNickname(playerId, '', origName);
    pmRefreshAfterNickname();
    pmHideAll();
  };

  document.getElementById('pmNickSave').addEventListener('click', save);
  document.getElementById('pmNickClear').addEventListener('click', clear);
  document.getElementById('pmNickCancel').addEventListener('click', () => pmHideAll());
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); save(); }
    if (e.key === 'Escape') { e.stopPropagation(); pmHideAll(); }
  });
}

/** 닉네임 변경을 라인업과 득점자·이벤트 패널에 반영하며 이벤트 등장 애니메이션은 생략한다. */
function pmRefreshAfterNickname() {
  if (typeof rerenderLineupPanels === 'function') rerenderLineupPanels();
  // 득점자 이름 / events-panel 갱신
  document.dispatchEvent(new CustomEvent('settings:change', { detail: { category: 'scorer' } }));
  if (window._eventsLastData && typeof applyEventsPanel === 'function') {
    applyEventsPanel(window._eventsLastData, { animate: false });
  }
}

// ── 경기 스탯 모달 ────────────────────────────────────────────────────────────

/** 경기 스탯과 기본 프로필을 즉시 표시하고, 연결 ID로 조회한 상세 프로필이 도착하면 보완한다. */
async function pmShowMatchStats(playerId, player, stats) {
  // 1) 현재 경기의 이름과 스탯으로 모달을 먼저 만든다. 프로필 API 실패 시에도 이 화면을 유지한다.
  const displayName = getPlayerNickname(playerId)
    || (typeof pickName === 'function' ? pickName(player, 'roster') : player.name || player.playerName || '');

  pmContainer().innerHTML = `
<div class="pm-modal-backdrop" id="pmBackdrop">
  <div class="pm-modal">
    <div class="pm-modal-header">
      <span class="pm-modal-title">경기 스탯 &mdash; ${pmEsc(displayName)}</span>
      <button class="pm-modal-close" id="pmModalClose" aria-label="닫기" type="button"><svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="m5 5 6 6M11 5l-6 6" /></svg></button>
    </div>
    <div class="pm-modal-body pm-body-split">
      <div class="pm-szn-profile" id="pmSznProfile"></div>
      <div class="pm-szn-scroll pm-match-stat-scroll">
        <table class="pm-stat-table">${pmBuildMatchStatRows(stats)}</table>
      </div>
    </div>
  </div>
</div>`;

  pmRenderMatchProfile(player, playerId);
  // 창 크기 슬라이더와 내용 확대 버튼(player-stats-modal-controls.js)
  window.pmMountStatsModalControls?.('match');
  pmFitWatchStatLabels();
  document.getElementById('pmModalClose').addEventListener('click', pmHideAll);
  document.getElementById('pmBackdrop').addEventListener('click', e => {
    if (e.target === e.currentTarget && !pmDockedModalOpen()) pmHideAll();
  });

  const profileId = pmResolveLinkedProfileId(playerId, player);
  // 2) 요청 번호를 부여해 더 최근의 경기 스탯 조회가 시작되면 이전 응답을 무시한다.
  const myReqId = ++_pmMatchRequestId;
  // ID가 없어도 현재 경기 스탯은 표시할 수 있다. 선수 프로필 API에는 실제
  // ID가 필요하므로 0으로 요청하지 않고 방금 그린 기본 프로필을 유지한다.
  if (!(Number(profileId) > 0)) return;
  try {
    const data = await (typeof fetchPlayerStats === 'function'
      ? fetchPlayerStats(profileId)
      : Promise.reject(new Error('fetchPlayerStats not available')));
    if (!document.getElementById('pmBackdrop') || myReqId !== _pmMatchRequestId) return;
    if (data?.player) {
      // 3) 상세 프로필과 제목만 갱신한다. 오른쪽 경기 스탯 표는 최초 경기 데이터로 유지한다.
      pmRenderSeasonProfile(data.player, player.number ?? '');
      const nick = getPlayerNickname(playerId);
      const fullName = nick || pmFormatPlayerName(data.player.fullName || data.player.name || displayName);
      const titleEl = document.querySelector('#pmBackdrop .pm-modal-title');
      if (titleEl && !document.body.classList.contains('watch-active')) titleEl.textContent = `경기 스탯 — ${fullName}`;
    }
  } catch (_) {
    // fetchPlayerStats 실패 시 기본 프로필 유지
  }
}

/** 경기 명단에 있는 사진·등번호·닉네임·포지션으로 상세 조회 전의 기본 프로필을 표시한다. */
function pmRenderMatchProfile(player, playerId) {
  const el = document.getElementById('pmSznProfile');
  if (!el) return;

  const photoUrl = player.photoUrl || player.playerPhotoUrl || '';
  const photoHtml = photoUrl
    ? `<div class="pm-avatar pm-avatar-lg"><img src="${pmEsc(photoUrl)}" alt="" loading="lazy"></div>`
    : `<div class="pm-avatar pm-avatar-lg pm-avatar-empty"></div>`;

  const nick = getPlayerNickname(playerId);
  const baseName = nick || (typeof pickName === 'function' ? pickName(player, 'roster') : player.name || player.playerName || '');
  const number = player.number ?? '';
  const displayName = (number !== '' && number != null ? `${number} ` : '') + baseName;
  const pos = pmPosKo(player.pos || player.position);

  el.innerHTML = `
<div class="pm-profile-wrap">
  ${photoHtml}
  <div class="pm-profile-info">
    <div class="pm-profile-name">${pmEsc(displayName)}</div>
    <div class="pm-profile-sub">${pmEsc(pos)}</div>
  </div>
</div>`;
}

/** 선수 경기 스탯 객체를 표 행 HTML로 변환한다. 빈 항목은 생략하고 평점은 색상 배지로 표시한다. */
function pmBuildMatchStatRows(s) {
  s = normalizeMissingValues(s);
  // 1) 라벨과 공통 값 포맷을 준비한다. 0은 유효한 기록이므로 일반 행에서 생략하지 않는다.
  const L = (typeof PLAYER_MATCH_STAT_LABELS !== 'undefined') ? PLAYER_MATCH_STAT_LABELS : {};
  const lbl = key => L[key] || key;

  const row = (key, val) => {
    if (val === null || val === undefined || val === '') return '';
    return `<tr><td class="pm-st-label">${pmEsc(lbl(key))}</td><td class="pm-st-val">${pmEsc(String(val))}</td></tr>`;
  };
  const frac = (a, b) => (a != null && b != null) ? `${a} / ${b}` : (a != null ? String(a) : null);
  const passValue = (total, successful) => {
    const totalEmpty = total == null || String(total).trim() === '';
    const successfulEmpty = successful == null || String(successful).trim() === '';
    if (totalEmpty && successfulEmpty) return null;
    if (successfulEmpty) return String(total);
    if (totalEmpty) return `-(${successful})`;
    return `${total}(${successful})`;
  };

  const tackleParts = [s.tacklesTotal, s.tacklesBlocks, s.tacklesInterceptions];
  const tackleAllNull = tackleParts.every(v => v == null);
  const tackleLabel = [lbl('tacklesTotal'), lbl('tacklesBlocks'), lbl('tacklesInterceptions')].join(' / ');
  const tackleVal = tackleAllNull ? null : tackleParts.map(v => v ?? '-').join(' / ');

  // 2) 복합 기록과 평점을 별도로 구성한 뒤 나머지 단일 기록과 정해진 순서로 합친다.
  // 평점은 다른 스탯과 달리 순수 텍스트가 아니라 포메이션 라인업 평점 배지와 동일한
  // 배경색(_pmRatingHtml — lpRatingColor와 같은 구간 기준)을 입혀야 하므로 row()를 안 거친다.
  const ratingRow = (s.rating != null && s.rating !== '')
    ? `<tr><td class="pm-st-label">${pmEsc(lbl('rating'))}</td><td class="pm-st-val">${_pmRatingHtml(s.rating)}</td></tr>`
    : '';

  return [
    row('minutes',  s.minutes != null ? `${s.minutes}분` : null),
    row('position', pmPosKo(s.position)),
    ratingRow,
    // 슛을 한 행으로 묶어 표시 (총 / 유효)
    `${row('shotsTotal', s.shotsTotal)}${row('shotsOn', s.shotsOn)}`,
    row('goalsScored', s.goalsScored),
    row('assists',     s.assists),
    row('saves',       s.saves),
    row('goalsConceded', s.goalsConceded),
    row('passesTotal', passValue(s.passesTotal, s.passesSuccessful)),
    row('passesAccuracy', s.passesAccuracy != null ? `${s.passesAccuracy}%` : null),
    row('passesKey',   s.passesKey),
    // 태클/블록/인터셉트 한 행
    tackleVal ? `<tr><td class="pm-st-label">${pmEsc(tackleLabel)}</td><td class="pm-st-val">${pmEsc(tackleVal)}</td></tr>` : '',
    row('dribblesAttempts', s.dribblesAttempts),
    row('dribblesSuccess',  s.dribblesSuccess),
    row('duelsTotal', frac(s.duelsTotal, s.duelsWon)),
    row('foulsDrawn',     s.foulsDrawn),
    row('foulsCommitted', s.foulsCommitted),
    row('yellowCards', s.yellowCards || null),
    row('redCards',    s.redCards    || null),
  ].join('');
}

// ── 시즌 스탯 모달 ────────────────────────────────────────────────────────────

let _pmSznData = null;
let _pmSznKeys = [];
let _pmSznIdx  = 0;
let _pmSznRequestId = 0;
let _pmSznProfileId = null;
// 'idle' | 'loading' | 'none'(더 이전 시즌 기록 없음)
let _pmSznOlderState = 'idle';

/** 연결 ID의 시즌 스탯을 조회해 최신 시즌부터 표시한다. 로딩 상태와 조회 실패 메시지도 처리한다. */
async function pmShowSeasonStats(playerId, player) {
  // 1) 로딩 모달을 먼저 열고 닫기 동작을 연결한다.
  const displayName = getPlayerNickname(playerId)
    || (typeof pickName === 'function' ? pickName(player, 'roster') : player.name || player.playerName || '');

  pmContainer().innerHTML = `
<div class="pm-modal-backdrop" id="pmBackdrop">
  <div class="pm-modal pm-modal-szn">
    <div class="pm-modal-header">
      <span class="pm-modal-title">시즌 스탯 &mdash; ${pmEsc(displayName)}</span>
      <button class="pm-modal-close" id="pmModalClose" aria-label="닫기" type="button"><svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="m5 5 6 6M11 5l-6 6" /></svg></button>
    </div>
    <div class="pm-modal-body pm-body-split">
      <div class="pm-szn-profile" id="pmSznProfile"></div>
      <div class="pm-szn-nav-fixed" id="pmSznNav"></div>
      <div class="pm-szn-scroll" id="pmModalBody">
        <div class="pm-loading">로딩 중...</div>
      </div>
    </div>
  </div>
</div>`;

  window.pmMountStatsModalControls?.('season');
  document.getElementById('pmModalClose').addEventListener('click', pmHideAll);
  document.getElementById('pmBackdrop').addEventListener('click', e => {
    if (e.target === e.currentTarget && !pmDockedModalOpen()) pmHideAll();
  });

  const myReqId = ++_pmSznRequestId;
  // 2) 원본 선수 ID에 연결된 프로필 ID로 조회한다. 다음 조회가 시작됐거나 모달이 닫히면 응답을 무시한다.
  const profileId = pmResolveLinkedProfileId(playerId, player);
  try {
    const data = await (typeof fetchPlayerStats === 'function'
      ? fetchPlayerStats(profileId)
      : Promise.reject(new Error('fetchPlayerStats not available')));

    if (!document.getElementById('pmBackdrop') || myReqId !== _pmSznRequestId) return;

    // 3) 응답과 시즌 목록을 보관하고 최신 시즌을 선택한다. 이후 탐색은 캐시된 응답을 사용한다.
    _pmSznData = data;
    _pmSznKeys = Object.keys(data.statistics || {}).sort().reverse();
    _pmSznIdx  = 0;
    _pmSznProfileId = profileId;
    _pmSznOlderState = 'idle';
    pmRenderSeasonProfile(data.player, player.number);
    pmRenderSeasonPage();
  } catch (err) {
    const body = document.getElementById('pmModalBody');
    if (body) body.innerHTML = `<div class="pm-error">스탯 로딩 실패<br><small>${pmEsc(err.message || '')}</small></div>`;
  }
}

/** 상세 선수 프로필의 사진·이름·국적·신체 정보·출생 정보를 값이 있는 항목만 표시한다. */
function pmRenderSeasonProfile(p, number) {
  p = normalizeMissingValues(p);
  number = displayText(number);
  const el = document.getElementById('pmSznProfile');
  if (!el || !p) return;

  const photoHtml = p.photoUrl
    ? `<div class="pm-avatar pm-avatar-lg"><img src="${pmEsc(p.photoUrl)}" alt="" loading="lazy"></div>`
    : `<div class="pm-avatar pm-avatar-lg pm-avatar-empty"></div>`;

  const nick = getPlayerNickname(p.id);
  const baseName   = nick || pmFormatPlayerName(p.fullName || p.name || '');
  const displayName = (number !== '' && number != null ? `${number} ` : '') + baseName;

  const birthDate  = p.birth?.date ? p.birth.date.replace(/-/g, '.') : '';
  const birthPlace = [p.birth?.place, p.birth?.country].filter(Boolean).join(' / ');

  const chips = [
    p.nationality ? pmEsc(p.nationality) : null,
    p.age         ? `${p.age}세`         : null,
    pmFormatBodyMeasurement(p.height, 'cm'),
    pmFormatBodyMeasurement(p.weight, 'kg'),
  ].filter(Boolean).map(v => `<span class="pm-chip">${v}</span>`).join('');

  el.innerHTML = `
<div class="pm-profile-wrap">
  ${photoHtml}
  <div class="pm-profile-info">
    <div class="pm-profile-name">${pmEsc(displayName)}</div>
    ${chips      ? `<div class="pm-profile-chips">${chips}</div>` : ''}
    ${birthDate  ? `<div class="pm-profile-birth">생일: ${pmEsc(birthDate)}</div>` : ''}
    ${birthPlace ? `<div class="pm-profile-birth">출생지: ${pmEsc(birthPlace)}</div>` : ''}
  </div>
</div>`;
}

/**
 * 키·몸무게를 '값+단위' 칩 텍스트로 만든다. API가 '180 cm'처럼 단위를 붙여 보내도 단위는 한 번만 표시.
 * @param {number|string|null} value  API 원본 값
 * @param {'cm'|'kg'} unit
 * @returns {string|null} HTML 이스케이프된 문자열, 값이 비어 있으면 null
 */
function pmFormatBodyMeasurement(value, unit) {
  if (!displayText(value)) return null;
  // API에서 단위를 포함해 보내는 경우에도 단위는 한 번만 표시한다.
  const text = String(value).trim().replace(new RegExp(`(?:\\s*${unit})+$`, 'i'), '').trim();
  return displayText(text) ? `${pmEsc(text)}${unit}` : null;
}

/** 평점을 소수 첫째 자리와 설정된 구간 색상의 배지로 반환한다. 빈 값은 '-', 숫자가 아니면 텍스트. */
function _pmRatingHtml(r) {
  if (!displayText(r)) return '-';
  const n = Number(r);
  if (isNaN(n)) return pmEsc(String(r));
  const color = typeof getSetting === 'function' ? (
    n >= 9.5 ? getSetting('ratingColor95') :
    n >= 9.0 ? getSetting('ratingColor9')  :
    n >= 8.0 ? getSetting('ratingColor8')  :
    n >= 7.0 ? getSetting('ratingColor7')  :
    n >= 6.5 ? getSetting('ratingColor65') :
    n >= 6.0 ? getSetting('ratingColor6')  :
               getSetting('ratingColorBelow6')
  ) : null;
  const foreground = color && typeof teamColorContrastRatio === 'function'
    ? (teamColorContrastRatio('#000000', color) > teamColorContrastRatio('#ffffff', color) ? '#000000' : '#ffffff') : '#ffffff';
  const bg = color ? ` style="background:#${pmEsc(color.replace(/^#/, ''))};color:${foreground}"` : '';
  return `<span class="pm-rating-badge"${bg}>${n.toFixed(1)}</span>`;
}

/** 선택한 시즌의 대회·팀별 기록 표와 이전/다음 시즌 탐색 버튼을 캐시된 응답으로 다시 그린다. */
function pmRenderSeasonPage() {
  // 1) 모달과 데이터 유무를 확인하고 현재 시즌 및 탐색 가능 방향을 결정한다.
  const body = document.getElementById('pmModalBody');
  if (!body || !_pmSznData) return;

  if (!_pmSznKeys.length) {
    body.innerHTML = '<div class="pm-empty">시즌 데이터 없음</div>';
    return;
  }

  const L = (typeof PLAYER_SZN_LABELS !== 'undefined') ? PLAYER_SZN_LABELS : {};
  const sl = (k, fb) => L[k] != null ? L[k] : fb;
  const key  = _pmSznKeys[_pmSznIdx];
  const list = (_pmSznData.statistics || {})[key] || [];
  // 가장 오래된 시즌에서는 아직 조회하지 않은 한 해 전 시즌을 요청할 수 있다.
  const atOldest = _pmSznIdx >= _pmSznKeys.length - 1;
  const canOlder = !atOldest || _pmSznOlderState === 'idle';
  const canNewer = _pmSznIdx > 0;
  const olderLabel = !atOldest ? sl('navOlder','&#9664; 구시즌')
    : _pmSznOlderState === 'loading' ? sl('navOlderLoading','불러오는 중...')
    : _pmSznOlderState === 'none' ? sl('navOlderNone','이전 기록 없음')
    : sl('navOlder','&#9664; 구시즌');

  const v = (x, sfx = '') => displayText(x) ? `${pmEsc(x)}${sfx}` : '-';

  // 같이보기: 24열 표 대신 대회 탭 + 그룹 카드로 그린다(pmRenderSeasonWatch).
  if (document.body.classList.contains('watch-active')) {
    pmRenderSeasonWatch(body, list, key, sl, v, { canOlder, canNewer, olderLabel, atOldest });
    return;
  }

  // 2) 대회·팀별 기록을 한 행씩 만든다. 누락 기록은 '-'로, 카드와 평점은 별도 표시 형식으로 변환한다.
  const tableRows = list.map(rawStat => {
    const stat = normalizeMissingValues(rawStat);
    const lg = stat.league   || {};
    const tm = stat.team     || {};
    const gm = stat.games    || {};
    const sh = stat.shots    || {};
    const gl = stat.goals    || {};
    const ps = stat.passes   || {};
    const tk = stat.tackles  || {};
    const du = stat.duels    || {};
    const dr = stat.dribbles || {};
    const fo = stat.fouls    || {};
    const cd = stat.cards    || {};

    const lgLogo = lg.logo ? `<img class="pm-lg-logo" src="${pmEsc(lg.logo)}" alt="" loading="lazy">` : '';
    const tmLogo = tm.logo ? `<img class="pm-lg-logo" src="${pmEsc(tm.logo)}" alt="" loading="lazy">` : '';

    const yrHtml = (cd.yellowred > 0) ? `<span class="pm-card-yr">${cd.yellowred}</span>` : '';
    const yHtml  = (cd.yellow > 0)    ? `<span class="pm-card-y">${cd.yellow}</span>${yrHtml}` : (yrHtml || '-');
    const rHtml  = (cd.red > 0)       ? `<span class="pm-card-r">${cd.red}</span>` : '-';

    return `<tr>
  <td class="pm-st-sticky"><div class="pm-st-league">${lgLogo}<span>${pmEsc(lg.name || '-')}</span></div><div class="pm-st-team-row">${tmLogo}<span>${pmEsc(tm.name || '-')}</span></div></td>
  <td class="pm-st-num">${v(gm.appearences)}</td>
  <td class="pm-st-num">${v(gm.lineups)}</td>
  <td class="pm-st-num">${gm.minutes != null ? gm.minutes + "'" : '-'}</td>
  <td class="pm-st-num">${_pmRatingHtml(gm.rating)}</td>
  <td class="pm-st-num">${v(sh.total)}</td>
  <td class="pm-st-num">${v(sh.on)}</td>
  <td class="pm-st-num">${v(gl.total)}</td>
  <td class="pm-st-num">${v(gl.assists)}</td>
  <td class="pm-st-num">${v(gl.saves)}</td>
  <td class="pm-st-num">${v(ps.total)}</td>
  <td class="pm-st-num">${v(ps.key)}</td>
  <td class="pm-st-num">${ps.accuracy != null ? ps.accuracy + '%' : '-'}</td>
  <td class="pm-st-num">${v(tk.total)}</td>
  <td class="pm-st-num">${v(tk.blocks)}</td>
  <td class="pm-st-num">${v(tk.interceptions)}</td>
  <td class="pm-st-num">${v(dr.attempts)}</td>
  <td class="pm-st-num">${v(dr.success)}</td>
  <td class="pm-st-num">${v(du.total)}</td>
  <td class="pm-st-num">${v(du.won)}</td>
  <td class="pm-st-num">${v(fo.drawn)}</td>
  <td class="pm-st-num">${v(fo.committed)}</td>
  <td class="pm-st-num">${yHtml}</td>
  <td class="pm-st-num">${rHtml}</td>
</tr>`;
  }).join('');

  // 3) 시즌 탐색 바를 준비한 뒤 그룹 헤더와 기록 행을 표에 배치한다.
  const nav = document.getElementById('pmSznNav');
  if (nav) {
    nav.innerHTML = `
<div class="pm-szn-nav">
  <button class="pm-nav-btn" id="pmNavOlder" ${canOlder ? '' : 'disabled'}>${olderLabel}</button>
  <span class="pm-szn-key">${pmEsc(key)}</span>
  <button class="pm-nav-btn" id="pmNavNewer" ${canNewer ? '' : 'disabled'}>${sl('navNewer','신시즌 &#9654;')}</button>
</div>`;
  }

  body.innerHTML = `
<div class="pm-szn-table-wrap">
  <table class="pm-szn-table pm-szn-table-full">
    <thead>
      <tr class="pm-th-group-row">
        <th rowspan="2" class="pm-th-league pm-th-sticky">${sl('colLeague','대회')}</th>
        <th colspan="4" class="pm-th-group-cell">${sl('groupBasic','기본')}</th>
        <th colspan="2" class="pm-th-group-cell">${sl('groupShots','슈팅')}</th>
        <th colspan="3" class="pm-th-group-cell">${sl('groupAttack','공격')}</th>
        <th colspan="3" class="pm-th-group-cell">${sl('groupPasses','패스')}</th>
        <th colspan="3" class="pm-th-group-cell">${sl('groupDefense','수비')}</th>
        <th colspan="2" class="pm-th-group-cell">${sl('groupDribbles','드리블')}</th>
        <th colspan="2" class="pm-th-group-cell">${sl('groupDuels','경합')}</th>
        <th colspan="2" class="pm-th-group-cell">${sl('groupFouls','파울')}</th>
        <th colspan="2" class="pm-th-group-cell">${sl('groupCards','카드')}</th>
      </tr>
      <tr>
        <th class="pm-th-num">${sl('appearances','출전')}</th><th class="pm-th-num">${sl('lineups','선발')}</th>
        <th class="pm-th-num">${sl('minutes','시간')}</th><th class="pm-th-num">${sl('rating','평점')}</th>
        <th class="pm-th-num">${sl('shotsTotal','슛')}</th><th class="pm-th-num">${sl('shotsOn','유효')}</th>
        <th class="pm-th-num">${sl('goalsTotal','득점')}</th><th class="pm-th-num">${sl('assists','어시')}</th><th class="pm-th-num">${sl('saves','세이브')}</th>
        <th class="pm-th-num">${sl('passesTotal','패스')}</th><th class="pm-th-num">${sl('passesKey','키패스')}</th><th class="pm-th-num">${sl('passesAccuracy','패스%')}</th>
        <th class="pm-th-num">${sl('tacklesTotal','태클')}</th><th class="pm-th-num">${sl('tacklesBlocks','블록')}</th><th class="pm-th-num">${sl('interceptions','인터셉트')}</th>
        <th class="pm-th-num">${sl('dribblesAttempts','시도')}</th><th class="pm-th-num">${sl('dribblesSuccess','성공')}</th>
        <th class="pm-th-num">${sl('duelsTotal','총')}</th><th class="pm-th-num">${sl('duelsWon','승')}</th>
        <th class="pm-th-num">${sl('foulsDrawn','받음')}</th><th class="pm-th-num">${sl('foulsCommitted','범함')}</th>
        <th class="pm-th-num">${sl('yellowCards','황색')}</th><th class="pm-th-num">${sl('redCards','적색')}</th>
      </tr>
    </thead>
    <tbody>
      ${tableRows || `<tr><td colspan="24" class="pm-empty">${sl('emptyData','데이터 없음')}</td></tr>`}
    </tbody>
  </table>
</div>`;

  // 4) 이미 받은 시즌은 인덱스만 바꿔 재렌더하고, 가장 오래된 시즌에서는 한 해 전 시즌만 새로 조회한다.
  pmFitWatchStatLabels();
  document.getElementById('pmNavOlder')?.addEventListener('click', () => {
    if (_pmSznIdx < _pmSznKeys.length - 1) { _pmSznIdx++; pmRenderSeasonPage(); }
    else pmLoadOlderSeason();
  });
  document.getElementById('pmNavNewer')?.addEventListener('click', () => {
    if (_pmSznIdx > 0) { _pmSznIdx--; pmRenderSeasonPage(); }
  });
}

/**
 * 같이보기 시즌 스탯. 하단 높이가 낮고 폭이 넓어 24열 표는 글씨가 11~12px까지 작아지므로,
 * 대회·팀을 탭으로 고르고 한 대회의 기록을 그룹 카드(기본/슈팅/공격/패스/수비/드리블/경합/파울/카드)로 보여 준다.
 * - 탭 줄 오른쪽에 시즌 이동(◀ 시즌 ▶)을 둬서 한 줄로 끝낸다. 시즌을 바꾸면 첫 대회로 돌아간다.
 * - 탭마다 소속팀 로고를, 고른 탭에는 소속팀 이름도 붙인다(대표팀 경기와 클럽 경기를 바로 구분).
 * - 카드 글씨는 하단 높이에 맞춰 키우고(CSS cqh), 넘치면 pmFitWatchStatLabels가 줄인다.
 * - 낮은 하단에서는 카드를 한 줄로 늘어놓고 가로로 스크롤한다(CSS 컨테이너 높이 조건).
 */
let _pmSznCompIdx = 0;
let _pmSznCompSeason = '';
function pmRenderSeasonWatch(body, list, key, sl, v, navState) {
  if (_pmSznCompSeason !== key) { _pmSznCompSeason = key; _pmSznCompIdx = 0; }
  _pmSznCompIdx = Math.min(_pmSznCompIdx, Math.max(0, list.length - 1));
  const stats = list.map(raw => normalizeMissingValues(raw));
  // 같은 대회에 팀이 둘 이상이면(시즌 중 이적) 탭에 팀 이름을 같이 적는다.
  const leagueCount = stats.reduce((map, st) => map.set(st.league?.name, (map.get(st.league?.name) || 0) + 1), new Map());
  const tabs = stats.map((st, i) => {
    const lg = st.league || {}, tm = st.team || {};
    const logo = lg.logo ? `<img class="pm-lg-logo" src="${pmEsc(lg.logo)}" alt="" loading="lazy">` : '';
    // 소속팀은 마우스 없이도 보이게 한다: 모든 탭에 팀 로고, 고른 탭(또는 같은 대회에 팀이 둘 이상인 탭)에는 팀 이름까지.
    const active = i === _pmSznCompIdx;
    const teamLogo = tm.logo ? `<img class="pm-lg-logo pm-szn-tab-team" src="${pmEsc(tm.logo)}" alt="" loading="lazy">` : '';
    const teamName = (active || leagueCount.get(lg.name) > 1) && tm.name ? `<small>${pmEsc(tm.name)}</small>` : '';
    const team = teamLogo || teamName ? `<em class="pm-szn-tab-teambox">${teamLogo}${teamName}</em>` : '';
    // 탭 줄이 넘쳐 좁혀질 때(is-compact) 대회 로고가 없는 탭은 대회 이름 앞 세 글자만 남긴다.
    const short = logo ? '' : `<b class="pm-szn-tab-short">${pmEsc(Array.from(String(lg.name || '-')).slice(0, 3).join(''))}</b>`;
    return `<button type="button" class="pm-szn-tab" data-comp="${i}" aria-pressed="${active}" title="${pmEsc([lg.name, tm.name].filter(Boolean).join(' · '))}">${logo}<span>${pmEsc(lg.name || '-')}</span>${short}${team}</button>`;
  }).join('');
  // 시즌 이동: 평소에는 화살표만, 불러오는 중/기록 없음 상태는 글자로 보여 준다.
  const olderText = navState.atOldest && _pmSznOlderState !== 'idle' ? navState.olderLabel : '&#9664;';
  const nav = document.getElementById('pmSznNav');
  if (nav) nav.innerHTML = `
<div class="pm-szn-watch-bar">
  <div class="pm-szn-tabs" role="toolbar" aria-label="대회">${tabs}</div>
  <div class="pm-szn-nav">
    <button class="pm-nav-btn" id="pmNavOlder" ${navState.canOlder ? '' : 'disabled'} title="이전 시즌">${olderText}</button>
    <span class="pm-szn-key">${pmEsc(key)}</span>
    <button class="pm-nav-btn" id="pmNavNewer" ${navState.canNewer ? '' : 'disabled'} title="다음 시즌">&#9654;</button>
  </div>
</div>`;

  const st = stats[_pmSznCompIdx];
  if (!st) {
    body.innerHTML = `<div class="pm-empty">${sl('emptyData','데이터 없음')}</div>`;
  } else {
    const gm = st.games || {}, sh = st.shots || {}, gl = st.goals || {}, ps = st.passes || {}, tk = st.tackles || {};
    const dr = st.dribbles || {}, du = st.duels || {}, fo = st.fouls || {}, cd = st.cards || {};
    const yellow = (cd.yellow > 0 ? `<span class="pm-card-y">${cd.yellow}</span>` : '') + (cd.yellowred > 0 ? `<span class="pm-card-yr">${cd.yellowred}</span>` : '');
    const groups = [
      ['groupBasic','기본', [['appearances','출전',v(gm.appearences)],['lineups','선발',v(gm.lineups)],['minutes','출전 시간',gm.minutes != null ? `${pmEsc(gm.minutes)}'` : '-'],['rating','평점',_pmRatingHtml(gm.rating)]]],
      ['groupShots','슈팅', [['shotsTotal','전체 슈팅',v(sh.total)],['shotsOn','유효 슈팅',v(sh.on)]]],
      ['groupAttack','공격', [['goalsTotal','득점',v(gl.total)],['assists','도움',v(gl.assists)],['saves','선방',v(gl.saves)]]],
      ['groupPasses','패스', [['passesTotal','전체 패스',v(ps.total)],['passesKey','키패스',v(ps.key)],['passesAccuracy','패스 성공률',ps.accuracy != null ? `${pmEsc(ps.accuracy)}%` : '-']]],
      ['groupDefense','수비', [['tacklesTotal','태클',v(tk.total)],['tacklesBlocks','블록',v(tk.blocks)],['interceptions','인터셉트',v(tk.interceptions)]]],
      ['groupDribbles','드리블', [['dribblesAttempts','시도',v(dr.attempts)],['dribblesSuccess','성공',v(dr.success)]]],
      ['groupDuels','경합', [['duelsTotal','전체',v(du.total)],['duelsWon','승리',v(du.won)]]],
      ['groupFouls','파울', [['foulsDrawn','피파울',v(fo.drawn)],['foulsCommitted','파울',v(fo.committed)]]],
      ['groupCards','카드', [['yellowCards','옐로카드',yellow || '-'],['redCards','레드카드',cd.red > 0 ? `<span class="pm-card-r">${cd.red}</span>` : '-']]],
    ];
    // 그룹 이름이 항목 이름 앞뒤에 붙어 있으면(드리블 시도 -> 시도, 전체 슈팅 -> 전체) 카드 안에서는 뗀다.
    const itemLabel = (group, k, fb) => {
      const label = sl(k, fb);
      if (label.startsWith(group + ' ')) return label.slice(group.length + 1);
      return label.endsWith(' ' + group) ? label.slice(0, -group.length - 1) : label;
    };
    body.innerHTML = `<div class="pm-szn-cards">${groups.map(([gk, gfb, items]) => {
      const group = sl(gk, gfb);
      return `<section class="pm-szn-card" style="--items:${items.length}"><h4>${pmEsc(group)}</h4><dl>${items.map(([k, fb, val]) =>
        `<div><dt>${pmEsc(itemLabel(group, k, fb))}</dt><dd>${val}</dd></div>`).join('')}</dl></section>`;
    }).join('')}</div>`;
  }

  pmFitWatchStatLabels();
  nav?.querySelector('.pm-szn-tabs')?.addEventListener('scroll', e => pmSyncSeasonTabEdges(e.currentTarget), { passive: true });
  // 좁혀도 넘치는 탭 줄은 세로 휠로도 가로로 넘긴다(스크롤바는 숨겨 둔다).
  nav?.querySelector('.pm-szn-tabs')?.addEventListener('wheel', e => {
    const tabsEl = e.currentTarget;
    if (tabsEl.scrollWidth <= tabsEl.clientWidth || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
    e.preventDefault();
    tabsEl.scrollLeft += e.deltaY;
  }, { passive: false });
  nav?.querySelectorAll('.pm-szn-tab').forEach(tab => tab.addEventListener('click', () => {
    _pmSznCompIdx = Number(tab.dataset.comp);
    pmRenderSeasonPage();
  }));
  document.getElementById('pmNavOlder')?.addEventListener('click', () => {
    if (_pmSznIdx < _pmSznKeys.length - 1) { _pmSznIdx++; pmRenderSeasonPage(); }
    else pmLoadOlderSeason();
  });
  document.getElementById('pmNavNewer')?.addEventListener('click', () => {
    if (_pmSznIdx > 0) { _pmSznIdx--; pmRenderSeasonPage(); }
  });
}

/** 넘치는 시즌 대회 탭 줄의 양 끝 중 더 넘길 탭이 있는 쪽만 흐리게 한다(CSS mask). */
function pmSyncSeasonTabEdges(tabsEl) {
  const max = tabsEl.scrollWidth - tabsEl.clientWidth;
  tabsEl.classList.toggle('has-before', tabsEl.scrollLeft > 1);
  tabsEl.classList.toggle('has-after', tabsEl.scrollLeft < max - 1);
}

/**
 * 가장 오래된 시즌보다 이전 시즌을 조회해 목록 끝에 붙이고 그 시즌으로 이동한다.
 * 백엔드가 기록 없는 해를 몇 년까지 건너뛰므로 응답의 시즌 키를 그대로 쓴다. 기록이 없으면 버튼을 잠근다.
 */
async function pmLoadOlderSeason() {
  if (_pmSznOlderState !== 'idle' || !_pmSznKeys.length || typeof fetchPlayerStats !== 'function') return;
  const oldest = Number(_pmSznKeys[_pmSznKeys.length - 1]);
  const myReqId = _pmSznRequestId;
  _pmSznOlderState = 'loading';
  pmRenderSeasonPage();
  let season = null;
  let list = null;
  try {
    const data = await fetchPlayerStats(_pmSznProfileId, { season: oldest - 1 });
    season = Object.keys(data?.statistics || {}).find(k => Number(k) < oldest) ?? null;
    list = season != null ? data.statistics[season] : null;
  } catch {
    // 일시적 실패는 다시 누를 수 있게 idle로 되돌린다.
    if (myReqId !== _pmSznRequestId) return;
    _pmSznOlderState = 'idle';
    pmRenderSeasonPage();
    return;
  }
  // 그 사이 모달이 닫혔거나 다른 선수를 열었으면 응답을 버린다.
  if (myReqId !== _pmSznRequestId || !document.getElementById('pmBackdrop')) return;
  if (list) {
    _pmSznData.statistics[season] = list;
    _pmSznKeys.push(season);
    _pmSznIdx = _pmSznKeys.length - 1;
    _pmSznOlderState = 'idle';
  } else {
    _pmSznOlderState = 'none';
  }
  pmRenderSeasonPage();
}

// ── 닉네임 목록 모달 ──────────────────────────────────────────────────────────

/** 저장된 닉네임 목록을 모달로 표시하고 개별 삭제 시 목록 수와 관련 패널의 이름을 갱신한다. */
function pmShowNicknameList() {
  // 1) 저장소를 읽고 현재 경기에서 찾을 수 있는 선수는 원래 이름을 함께 표시한다.
  let map = {};
  try { map = JSON.parse(localStorage.getItem(PLAYER_NICKNAME_KEY) || '{}'); } catch {}

  const entries = Object.entries(map); // [[playerId 또는 "n:이름", nickname], ...]

  // 현재 fixture에서 선수 이름 조회
  const getName = (pid) => {
    const p = pmFindPlayer(Number(pid));
    if (!p) return null;
    return p.nameKoLong || p.playerNameKoLong || p.name || p.playerName || null;
  };

  // id 키는 기존처럼 현재 경기에서 이름을 찾고, 이름 키(id=0 선수)는 키에 든 API 원본 이름을 그대로 표시한다.
  const rows = entries.length === 0
    ? '<tr><td colspan="4" class="pm-empty">저장된 닉네임 없음</td></tr>'
    : entries.map(([key, nick]) => {
        const isNameKey = key.startsWith(PLAYER_NICKNAME_NAME_PREFIX);
        const origName = isNameKey
          ? key.slice(PLAYER_NICKNAME_NAME_PREFIX.length)
          : (getName(key) || `선수 #${key}`);
        const idCell = isNameKey
          ? '<span title="ID 없이 내려온 선수 - API 원본 이름으로 매칭">0 (이름 매칭)</span>'
          : pmEsc(key);
        return `<tr>
          <td class="pm-nick-list-name">${pmEsc(pmFormatPlayerName(origName))}</td>
          <td class="pm-nick-list-id">${idCell}</td>
          <td class="pm-nick-list-nick">${pmEsc(nick)}</td>
          <td class="pm-nick-list-action">
            <button class="pm-btn pm-btn-danger pm-nick-del" data-key="${pmEsc(key)}">삭제</button>
          </td>
        </tr>`;
      }).join('');

  // 2) 설정 팝업과 별도로 선수 메뉴 컨테이너 안에 목록 모달을 만든다.
  pmContainer().innerHTML = `
<div class="pm-modal-backdrop" id="pmBackdrop">
  <div class="pm-modal pm-modal-wide">
    <div class="pm-modal-header">
      <span class="pm-modal-title">닉네임 목록 (${entries.length}개)</span>
      <button class="pm-modal-close" id="pmModalClose" aria-label="닫기" type="button"><svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="m5 5 6 6M11 5l-6 6" /></svg></button>
    </div>
    <div class="pm-modal-body">
      <table class="pm-szn-table pm-nick-list-table">
        <thead>
          <tr>
            <th class="pm-th-league">원래 이름</th>
            <th class="pm-th-num">playerId</th>
            <th class="pm-th-league">닉네임</th>
            <th class="pm-th-num" style="width:60px"></th>
          </tr>
        </thead>
        <tbody id="pmNickListBody">${rows}</tbody>
      </table>
    </div>
  </div>
</div>`;

  document.getElementById('pmModalClose').addEventListener('click', pmHideAll);
  document.getElementById('pmBackdrop').addEventListener('click', e => {
    if (e.target === e.currentTarget && !pmDockedModalOpen()) pmHideAll();
  });

  // 3) 삭제를 목록에 위임해 저장값·해당 행·제목의 개수를 갱신하고 경기 화면에도 반영한다.
  document.getElementById('pmNickListBody').addEventListener('click', e => {
    const btn = e.target.closest('.pm-nick-del');
    if (!btn) return;
    removePlayerNicknameByKey(btn.dataset.key);
    btn.closest('tr').remove();
    // 남은 행 수 업데이트
    const remaining = document.querySelectorAll('.pm-nick-del').length;
    const title = document.querySelector('.pm-modal-title');
    if (title) title.textContent = `닉네임 목록 (${remaining}개)`;
    pmRefreshAfterNickname();
  });
}

// ── 클릭 이벤트 위임 ──────────────────────────────────────────────────────────

/** 선수 클릭·외부 클릭·Escape를 위임 처리하고 설정 화면의 닉네임 초기화·목록 버튼을 연결한다. */
function pmInit() {
  // 선수 요소 클릭 → 컨텍스트 메뉴
  document.addEventListener('click', e => {
    const c = pmContainer();

    // 팝업/모달 내부 클릭은 내부 핸들러가 처리
    if (c.contains(e.target)) return;

    const dpEl = e.target.closest(
      '.dp-item[data-player-id], .dp-lineup-node[data-player-id], .dp-lineup-name-wrap[data-player-id]'
    );

    if (!dpEl) {
      // 같이보기의 하단 스탯·목록 모달은 바깥 클릭으로 닫지 않는다(pmDockedModalOpen).
      if (c.innerHTML.trim() && !pmDockedModalOpen()) pmHideAll();
      return;
    }

    const pid = Number(dpEl.dataset.playerId);
    if (!pid) return;

    if (_pmActiveId === pid && c.innerHTML.trim()) {
      pmHideAll();
    } else {
      pmShowMenu(pid, e.clientX, e.clientY);
    }
  }, true); // ?? ????? ?? ????? ?? ???? ?????

  // Esc → 닫기
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && pmContainer().innerHTML.trim()) {
      pmHideAll();
      e.stopPropagation();
    }
  }, true);

  // 설정 팝업 이름 탭: 닉네임 초기화 / 목록 버튼
  const clearBtn = document.getElementById('clearAllNicknamesBtn');
  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      if (confirm('저장된 모든 선수 닉네임을 초기화할까요?')) {
        clearAllPlayerNicknames();
      }
    });
  }
  const listBtn = document.getElementById('showNicknameListBtn');
  if (listBtn) {
    listBtn.addEventListener('click', pmShowNicknameList);
  }
}

document.addEventListener('DOMContentLoaded', pmInit);
