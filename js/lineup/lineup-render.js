/**
 * [라인업 렌더: 데이터 합성부터 화면·전술판 동기화]
 * 경기 응답을 보관하고 같은 표시용 데이터를 선발 피치·목록·교체·미출전·경기 정보에 반영한다.
 *
 * 처리 순서:
 *  1. applyLineupPanels가 경기 변경을 확인하고 필요한 스탯 기반 명단 추론/초기화를 수행한다.
 *  2. rerenderLineupPanels가 수동값과 선수 연결을 합성한 뒤 설정에 따라 교체를 명단에 반영한다.
 *  3. 보완된 이벤트/스탯으로 선수별 배지·평점·주장 조회 문맥을 한 번 만들고 각 빌더가 재사용한다.
 *  4. 모든 라인업 패널과 전술판을 갱신하되 같은 경기의 사용자 드래그 위치는 보존한다.
 *  5. 최종 화면 폭을 맞춘 뒤 lineup-name-fit.js의 피팅과 높이 균형 작업을 예약한다.
 *
 * 원본 lastFixture와 화면용 lastEffectiveData는 다른 단계이다. 팀 컬러만 변한 경우의 DOM 갱신과
 * 전체 명단 갱신도 구분해 불필요한 재생성/실측을 줄이며, 경기 전환 때만 자동 폭 잠금을 다시 구한다.
 */
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// [라인업 패널 / 렌더]
// 이벤트·평점 표시 헬퍼, 피치 좌표 매핑, 라인업/벤치/부상자 패널 HTML 빌더, 교체명단
// 사이클 패널, 전술판 동기화 + applyLineupPanels/rerenderLineupPanels/clearLineupPanels
// (외부 진입점). lineup-manual-store.js, lineup-data.js 로드 후 사용.
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

// ─── Iter 5-3: 라인업 이벤트/평점 표시 헬퍼 ───────────────────────────────
// 노드(피치) + 벤치 행 + 선발 리스트 행에서 공통으로 사용.

/** rerenderLineupPanels가 매 렌더마다 채워두는 이벤트/평점/주장 lookup 캐시. 없으면 빈 Map/Set. */
function lpGetContext(side, player) {
  const current = lineupPanelState.context || { eventsByPlayer: new Map(), ratingByPlayer: new Map(), captainSet: new Set() };
  const previous = current.previous?.[side];
  // 교체 명단만 먼저 공개된 경우 선발에만 지난 경기 기록을 연결한다.
  return previous && (previous.includesSubstitutes || player?._previousKey != null) ? previous : current;
}

/**
 * 선수 1명의 집계된 골/어시/카드/교체 이벤트. 없으면 null.
 * side/name은 playerId===0(API가 ID를 못 준 선수)일 때만 쓰인다 — lpAggregatePlayerEvents와
 * 동일한 lpEventPersonKey로 키를 맞춰야, 같은 팀에 id=0 선수가 여럿 있어도 서로 다른
 * 이벤트가 뒤섞이지 않는다(둘 다 안 넘기면 옛 동작대로 playerId만으로 조회 — id=0이면 항상 미스).
 */
function lpGetPlayerEvents(playerId, side, name, player) {
  const key = typeof lpEventPersonKey === 'function'
    ? lpEventPersonKey(playerId, side, name)
    : (playerId == null ? null : String(playerId));
  if (!key) return null;
  return lpGetContext(side, player).eventsByPlayer.get(key) || null;
}

/**
 * 직접 기록한 득점과 카드가 있으면 우선하고, 없으면 ID 또는 이름으로 연결한 이벤트를 조회한다.
 */
function lpGetPlayerEventsForPlayer(player, side) {
  const manual = typeof lpManualPlayerEventsOverride === 'function' ? lpManualPlayerEventsOverride(player) : null;
  if (manual) return manual;
  return lpGetPlayerEvents(player?.playerId, side, player?.name, player);
}

/** 선수 1명의 경기 평점. 데이터 없음(unset)과 0 평점을 구분하기 위해 has() 먼저 체크. */
function lpGetPlayerRating(playerId, side, player) {
  if (playerId == null) return null;
  const source = lpGetContext(side, player);
  const map = source.ratingByPlayer;
  if (Number(playerId) > 0 && map.has(String(playerId))) return map.get(String(playerId));
  // ID 0끼리는 맵 키를 공유할 수 없다. 클릭 메뉴와 동일한 팀/이름 조회로
  // 원본 스탯을 찾으며, 평점 0은 미제공 값이므로 기존과 같이 표시하지 않는다.
  const stats = lpFindPlayerMatchStats(source.playerStats, playerId, side, player);
  const rating = Number(stats?.rating);
  return Number.isFinite(rating) && rating > 0 ? rating : null;
}

/** 팝업에서 지정한 주장을 우선하고, 없으면 수동 폼/API 주장 정보를 사용한다. */
function lpIsCaptain(playerId, player, side) {
  if (typeof player?._captainOverride === 'boolean') return player._captainOverride;
  if (player?._manual) return !!player.manualCaptain;
  if (playerId == null) return false;
  return lpGetContext(side, player).captainSet.has(String(playerId));
}

/** 카드 마커 HTML — yellow / red / 누적(yellow+red) / null */
function lpBuildCardMarkersHtml(events) {
  const kind = typeof lpCardKind === 'function' ? lpCardKind(events) : null;
  const icon = { yellow: 'yellow-card', red: 'red-card', cumulative: 'cumulative-red' }[kind];
  return icon ? `<span class="dp-card is-${kind}">${footballIconHtml(icon)}</span>` : '';
}

/** subOut/subIn 마커 HTML — kind('bench'|'starter') 기반으로 화살표 색상/방향 결정.
 *  subIn + subOut 둘 다 있는 경우(재교체 선수): 두 마커를 모두 렌더. */
function lpBuildSubMarkerHtml(events, kind) {
  if (!events) return '';
  const fmt = typeof lpFormatEventTime === 'function' ? lpFormatEventTime : () => '';
  const mkIn  = t => `<span class="dp-sub-marker is-in"  title="교체 IN" >→ <span class="dp-sub-time-text">${dpEscape(fmt(t))}</span></span>`;
  const mkOut = t => `<span class="dp-sub-marker is-out" title="교체 OUT">→ <span class="dp-sub-time-text">${dpEscape(fmt(t))}</span></span>`;

  const hasIn  = !!events.subIn;
  const hasOut = !!events.subOut;

  // 재교체 선수(subIn + subOut 모두): 시간 오름차순으로 두 마커 표시
  if (hasIn && hasOut) {
    const inFirst = Number(events.subIn.time?.elapsed ?? 0) <= Number(events.subOut.time?.elapsed ?? 0);
    return inFirst
      ? mkIn(events.subIn.time) + mkOut(events.subOut.time)
      : mkOut(events.subOut.time) + mkIn(events.subIn.time);
  }

  if (kind === 'bench') {
    if (hasOut) return mkOut(events.subOut.time);
    if (hasIn)  return mkIn(events.subIn.time);
  }
  if (kind === 'starter') {
    if (hasIn)  return mkIn(events.subIn.time);
    if (hasOut) return mkOut(events.subOut.time);
  }
  return '';
}

/** 골/도움 이미지 — 정규 득점·도움은 반복, 자책골은 2회 이상만 횟수 배지. */
function lpBuildGoalsAssistsHtml(events) {
  if (!events) return '';
  const goalCount = events.goals?.length || 0;
  const ownGoalCount = events.ownGoals?.length || 0;
  const assistCount = events.assists?.length || 0;
  if (!goalCount && !ownGoalCount && !assistCount) return '';
  let html = '';
  for (let i = 0; i < goalCount; i++) html += `<span class="dp-event-icon dp-event-goal" title="득점">${footballIconHtml('goal')}</span>`;
  if (ownGoalCount) html += `<span class="dp-event-icon dp-event-goal dp-event-own-goal${ownGoalCount > 1 ? ' has-count' : ''}" title="자책골 ${ownGoalCount}회">${footballIconHtml('own-goal')}${ownGoalCount > 1 ? `<span class="dp-event-own-goal-count">${ownGoalCount}</span>` : ''}</span>`;
  for (let i = 0; i < assistCount; i++) html += `<span class="dp-event-icon dp-event-assist" title="도움">${footballIconHtml('assist')}</span>`;
  return html;
}

/** 평점 박스 HTML — 평점 색상 매핑은 lpRatingColor가 처리 */
function lpBuildRatingHtml(playerId, side, player) {
  const rating = lpGetPlayerRating(playerId, side, player);
  if (rating == null) return '';
  const color = typeof lpRatingColor === 'function' ? lpRatingColor(rating) : '#666';
  const foreground = teamColorContrastRatio('#000000', color) > teamColorContrastRatio('#ffffff', color) ? '#000000' : '#ffffff';
  return `<span class="dp-rating" style="background:${color};color:${foreground}">${rating.toFixed(1)}</span>`;
}

/** 명단에서도 피치 이름 라벨의 성 경계를 공유하되 필요한 경우에만 줄바꿈한다. */
function lpBuildRosterNameHtml(player, category) {
  const selected = pickName(player, category, { preserveSurnameBreaks: true });
  const raw = getLineupNameWithSurnameBreaks(player, selected);
  return raw.split(/(?<=[가-힣])-(?=[가-힣])/)
    .map(part => dpEscape(part).replace(/-(?=\p{L})/gu, '-<wbr>')).join('<wbr>');
}

/**
 * 벤치/선발-리스트 공통 행 HTML.
 * kind가 bench이면 교체 명단, starter이면 선발 목록의 행을 만든다.
 * 같이보기에서 position을 전달한 경우에만 포지션과 사진을 번호 앞에 추가한다.
 *
 * 레이아웃 — outer flex(num | content | rating). content는 내부 flex-wrap으로
 * 이름/카드/교체마커/골·어시를 한 줄에 시도하다 안 되면 둘째 줄로 넘김.
 * 평점은 outer flex에 있어서 항상 최우측 정렬 + 첫 줄 위치 유지.
 */
function lpBuildRosterRowHtml(player, kind, side, position = null) {
  const events = lpGetPlayerEventsForPlayer(player, side);
  const cardKind = typeof lpCardKind === 'function' ? lpCardKind(events) : null;
  const isOff = !!(events?.red);

  const title = player.nameKoLong && player.nameKoLong !== player.name
    ? ` title="${dpEscape(formatPlayerDisplayName(player.nameKoLong))}"`
    : '';
  const nameClass = `dp-item-name${cardKind === 'yellow' ? ' is-yellow' : ''}${isOff ? ' is-red' : ''}`;
  const itemClass = `dp-item${isOff ? ' is-sent-off' : ''}`;

  const cardsHtml = lpBuildCardMarkersHtml(events);
  const subHtml = lpBuildSubMarkerHtml(events, kind);
  const goalsAssistsHtml = lpBuildGoalsAssistsHtml(events);
  const ratingHtml = lpBuildRatingHtml(player.playerId, side, player);
  const captainHtml = typeof lpIsCaptain === 'function' && lpIsCaptain(player.playerId, player, side)
    ? '<span class="dp-roster-captain" title="주장">C</span>'
    : '';

  // 이름 뒤에는 교체 시각을 먼저 두고 카드·득점·도움 아이콘을 한데 모은다. 선발과 교체 명단이 같은 순서를 쓴다.
  return `<div class="${itemClass}" data-player-side="${dpEscape(side)}" data-player-id="${dpEscape(player.playerId ?? 0)}"${Number(player.playerId ?? 0) === 0 ? ` data-player-orig-name="${dpEscape(player.name || player.playerName || '')}"` : ''}>
    ${position === null ? '' : buildGridIdentityHtml(player, position)}
    <span class="dp-item-num">${dpEscape(player.number ?? '')}</span>
    <span class="dp-item-content">
      <span class="${nameClass}"${title}>${captainHtml}${lpBuildRosterNameHtml(player, kind === 'bench' ? 'roster' : 'lineup')}</span>
      ${subHtml}
      ${cardsHtml}
      ${goalsAssistsHtml}
    </span>
    ${ratingHtml}
  </div>`;
}

/**
 * 피치 노드 위 badge HTML (sub-in/out / 골 / 어시 / 카드).
 * 항상 모든 badge를 렌더하고, 캠 큼에서의 per-feature 토글은 body class + CSS로 숨김 처리한다.
 * (작은 캠은 항상 모두 표시 — 사용자 요청: 마스터 토글만 적용.)
 */
function lpBuildNodeSubBadgesHtml(events) {
  if (!events) return '';
  let html = '';
  const fmt = typeof lpFormatEventTime === 'function' ? lpFormatEventTime : () => '';
  const hasBothSubBadges = !!(events.subIn && events.subOut);
  // top-left: 교체 IN 시간 — 진입한 선수 (subReflect=ON에서 선발 자리로 올라온 선수)
  if (events.subIn) {
    html += `<span class="dp-node-badge dp-node-sub-in${hasBothSubBadges ? ' dp-node-sub-stacked' : ''}" title="교체 IN">→<span class="dp-node-sub-time">${dpEscape(fmt(events.subIn.time))}</span></span>`;
  }
  // top-left: 교체 OUT 시간 — subReflect=OFF에서 선발에 남아있는 OUT 선수에게 표시. 빨간 chip.
  if (events.subOut) {
    html += `<span class="dp-node-badge dp-node-sub-out${hasBothSubBadges ? ' dp-node-sub-stacked' : ''}" title="교체 OUT">→<span class="dp-node-sub-time">${dpEscape(fmt(events.subOut.time))}</span></span>`;
  }
  return html;
}
function lpBuildNodeBadgesHtml(events, includeSub = true) {
  if (!events) return '';
  let html = includeSub ? lpBuildNodeSubBadgesHtml(events) : '';
  // top-right: 어시스트
  if (events.assists?.length) {
    const n = events.assists.length;
    html += `<span class="dp-node-badge dp-node-assist" title="도움 ${n}회">${footballIconHtml('assist')}${n > 1 ? `<span class="dp-node-count">${n}</span>` : ''}</span>`;
  }
  // bottom-right: 정규 골과 자책골은 별도 공으로 구분하고 2회 이상만 숫자 표시.
  {
    const goalCount = events.goals?.length || 0;
    const ownGoalCount = events.ownGoals?.length || 0;
    if (goalCount || ownGoalCount) {
      const paired = goalCount > 0 && ownGoalCount > 0;
      const entry = (key, n, label) => `<span class="dp-node-goal-entry" title="${label} ${n}회">${footballIconHtml(key)}${n > 1 ? `<span class="dp-node-count${key === 'own-goal' ? ' dp-node-count-og' : ''}">${n}</span>` : ''}</span>`;
      html += `<span class="dp-node-badge dp-node-goal${paired ? ' has-both' : ''}">${goalCount ? entry('goal', goalCount, '득점') : ''}${ownGoalCount ? entry('own-goal', ownGoalCount, '자책골') : ''}</span>`;
    }
  }
  // left side: 카드
  const cards = lpBuildCardMarkersHtml(events);
  if (cards) html += `<span class="dp-node-badge dp-node-card">${cards}</span>`;
  return html;
}

/** 노드 평점 박스 HTML — bottom-center 위치 (CSS로 처리). 토글은 body class로 숨김 처리. */
function lpBuildNodeRatingHtml(playerId, rating = lpGetPlayerRating(playerId)) {
  if (rating == null) return '';
  const color = typeof lpRatingColor === 'function' ? lpRatingColor(rating) : '#666';
  return `<span class="dp-node-rating" style="background:${color}">${rating.toFixed(1)}</span>`;
}

/** 패널 상단 타이틀 텍스트 + 좌/우 버튼(새로고침, 입력 버튼 등) 갱신.
 * left/actionsHtml 모두 .dp-title의 flex 정렬(align-items:center)에 기대 별도 top 계산 없이 타이틀 텍스트와 동일한
 * 높이/세로 위치를 자동으로 맞춘다 — top을 지정하지 않은 absolute 요소는 static position(=flex 정렬 결과)을 따른다. */
function setPanelTitle(panel, titleText, actionsHtml = '', leftActionsHtml = '') {
  const titleEl = panel?.querySelector('.dp-title');
  if (!titleEl) return;
  titleEl.innerHTML = `${leftActionsHtml ? `<span class="dp-title-actions-left">${leftActionsHtml}</span>` : ''}<span class="dp-title-text">${dpEscape(titleText)}</span>${actionsHtml ? `<span class="dp-title-actions">${actionsHtml}</span>` : ''}`;
  // leftActionsHtml(새로고침 버튼)이 새 DOM 노드로 교체됐으므로, 쿨다운 진행 중이었다면 idle 모양으로
  // 잠깐 보였다가 다음 tick에야 따라잡는 깜빡임을 막기 위해 현재 쿨다운 상태를 즉시 재적용한다.
  if (leftActionsHtml) window.syncForceRefreshButtons?.();
}

/** 교체 명단(캠 작음) 타이틀 좌측 강제 새로고침 버튼 HTML — 쿨다운/아이콘 갱신은 fixture.js가 담당. */
function buildBenchForceRefreshButtonHtml() {
  return '<button class="lp-force-refresh-btn lp-bench-refresh-btn" type="button" title="새로고침">'
    + '<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 7A5 5 0 1 1 10.4 3.4"/><path d="M12 2.2v3.6H8.4"/></svg>'
    + '<span class="lp-force-refresh-label">새로고침</span></button>';
}

/** 패널에 .dp-title/.dp-lineup-body가 없으면 만들어 붙이고, 본문 엘리먼트를 반환. */
function ensureLineupPanelScaffold(panel) {
  if (!panel) return null;
  let title = panel.querySelector('.dp-title');
  let body = panel.querySelector('.dp-lineup-body');
  if (title && body) return body;

  title = document.createElement('div');
  title.className = 'dp-title';
  body = document.createElement('div');
  body.className = 'dp-lineup-body';
  panel.replaceChildren(title, body);
  return body;
}

/** 패널 타이틀 옆 수동입력 버튼(라인업/벤치/부상자) HTML. */
function buildTitleActionButton(kind, side) {
  // lineup 버튼 라벨은 모드에 따라 다르게: API 라인업이 있으면 "포메이션 설정"(그리드 모드),
  // 없으면 "라인업 입력"(풀폼 모드). 양 팀 컨텍스트는 버튼이 위치한 컨테이너로 구분되므로
  // 라벨에 홈/원정 prefix는 붙이지 않는다.
  if (kind === 'lineup') {
    const source = lineupPanelState.lastEffectiveData?.[side + 'Lineup'];
    if (source?.previousFixture || source?._currentLineup) {
      // 목록 헤더에서는 바로 왼쪽 포메이션 배지가 맥락을 주므로 CSS가 '포메이션' 단어를 숨겨 1행에 맞춘다.
      return `<button class="dp-side-edit-btn" data-manual="lineup" data-side="${side}" data-formation-edit title="포메이션 편집" aria-label="포메이션 편집"><span class="dp-side-edit-word">포메이션 </span>편집</button>`;
    }
    const label = isGridMode(lineupPanelState.lastFixture, side) ? '포메이션 설정' : '라인업 입력';
    return `<button class="dp-side-edit-btn" data-manual="lineup" data-side="${side}"${isGridMode(lineupPanelState.lastFixture, side) ? ' data-formation-edit' : ''}>${label}</button>`;
  }
  return `<button class="dp-side-edit-btn" data-manual="${kind}" data-side="${side}">${DETAIL_SIDE_TITLES[side]} 입력</button>`;
}

/** 교체 명단도 미출전 선수 명단과 동일하게, API에 있어도 추가 입력이 의미 있어 항상 노출. */
function shouldShowBenchManualButton(/* rawFixture, side */) {
  return true;
}

/** 미출전 선수는 API에 있어도 추가 입력이 의미 있어 항상 노출. */
function shouldShowInjuryManualButton(/* rawFixture, side */) {
  return true;
}

// 항상 표시 — 데이터가 잘못됐거나 교체 후 포메이션 수정이 필요한 경우 직접 손볼 수 있게.
// 그리드/풀폼 모드는 isGridMode로 자동 분기.
function shouldShowLineupManualButton(/* rawFixture, side */) {
  return true;
}

/**
 * 팀 전체가 아닌 해당 목록의 출처로 배지를 만든다. 지난 선발을 보여 주더라도 오늘의
 * 공식 벤치가 먼저 도착하면 교체 명단에 지난 경기 배지를 붙이지 않는다.
 * @param {object} lineup 현재 화면에 합성된 팀 명단
 * @param {'home'|'away'} side 클릭 시 전환할 팀
 * @param {boolean} bench 교체 명단의 출처를 검사할지 결정한다.
 * @returns {string} 전환 버튼, 비교 대상이 없는 오늘 명단의 안내 문구 또는 빈 문자열
 */
function previousLineupBadge(lineup, side, bench = false) {
  const current = lineup?._currentLineup;
  if (current ? (bench && lineup._officialBench) : !(bench ? lineup?.previousFixture?.includesSubstitutes : lineup?.previousFixture)) return '';
  const icon = '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="M2 2.5v4h4M2.3 6a6 6 0 1 1 .7 5.5M8 5v3l2 1.5"/></svg>';
  const label = current ? '오늘 경기' : '지난 경기';
  const hint = current ? '지난 경기 명단과 기록 보기' : '오늘 경기 명단 보기 또는 작성';
  if (current && !lineupPanelState.lastFixture?.[side + 'Lineup']?.previousFixture) {
    return '<span class="lp-previous-match is-current" title="직접 입력한 오늘 경기 명단입니다.">✎ 오늘 경기</span>';
  }
  return `<button type="button" class="lp-previous-match${current ? ' is-current' : ''}" data-lineup-source="${side}" aria-label="${label} 표시 중 · ${hint}" title="${hint}">${current ? '✎' : icon}<span>${label}</span></button>`;
}

/** 라인업 패널 한쪽(홈/원정) 헤더 HTML — 팀명 + 포메이션 + (있으면) 입력 버튼. */
function buildLineupSideHeaderHtml(side, teamName, formationText, showManual, lineup, showSwitch) {
  return `<div class="dp-side-header">
    <span class="dp-side-name"${teamNicknameLabelAttrs(side)} title="${dpEscape(teamName)}">${dpEscape(teamName)}</span>
    ${formationText ? `<span class="dp-side-formation">${dpEscape(formationText)}</span>` : ''}
    ${showSwitch ? buildLineupSwitchButton(side) : ''}
    ${showManual ? buildTitleActionButton('lineup', side) : ''}
    ${previousLineupBadge(lineup, side)}
  </div>`;
}

// 다시 그리는 동안 쓰는 패널 배경색 { panels: Map(패널 -> 색), info }. 그리는 중에 배경색을 읽으면 패널마다
// 스타일 계산이 새로 돌아 느려지므로 rerenderLineupPanels가 시작할 때 한 번에 읽는다.
let lpRenderBackgrounds = null;

/** 패널 안 한쪽 팀명 텍스트 + accent 컬러(팀칩 등) 갱신. */
function setSideName(panel, dataAttrPrefix, side, teamName, accentColor, accentTextColor) {
  const nameEl = panel?.querySelector(`[data-${dataAttrPrefix}-side="${side}"] .dp-side-name`);
  if (!nameEl) return;
  nameEl.dataset.teamNicknameSide = side;
  nameEl.setAttribute('role', 'button');
  nameEl.tabIndex = 0;
  nameEl.setAttribute('aria-label', `${side === 'home' ? '홈' : '원정'} 팀 닉네임 편집`);
  nameEl.textContent = teamName;
  nameEl.title = teamName;
  if (accentColor) {
    nameEl.style.setProperty('--dp-team-accent', accentColor);
    nameEl.style.setProperty('--dp-team-text', accentTextColor || '#fff');
    if (dataAttrPrefix === 'bench' || dataAttrPrefix === 'injury' || dataAttrPrefix === 'lineup') {
      teamOutlineLowContrast(nameEl, accentColor, accentTextColor || '#fff', lpRenderBackgrounds?.panels.get(panel) || teamPanelBackground(panel));
    }
  } else {
    nameEl.style.removeProperty('--dp-team-accent');
    nameEl.style.removeProperty('--dp-team-text');
    nameEl.style.removeProperty('box-shadow');
  }
}

/** lineup.coach에서 표시용 이름(닉네임 우선순위 pickName) 추출. */
function getCoachName(lineupLike) {
  return typeof pickName === 'function' ? pickName(lineupLike?.coach, 'roster') : '';
}

/**
 * 감독 이름 표시 + API에 없을 때만 더블클릭 인라인 편집 가능하도록 editable 표시.
 * accentColor가 주어지면 캠 큰 메뉴 경기 정보 패널(buildMatchInfoCyclePanel의 miRow)과
 * 동일한 로직으로 라벨(mi-label)을 팀 컬러로 물들이고, 패널 배경과 대비가 부족하면
 * 은은한 화이트 stroke(mi-label-accented)를 추가한다.
 */
function setCoachElement(el, effectiveData, rawData, side, accentColor) {
  if (!el) return;

  const fixtureId = getActiveFixtureId();
  const rawCoachName = normalizeCoachName(getCoachName(rawData?.[`${side}Lineup`]));
  // 수동 감독명은 buildEffectiveFixtureData가 적용을 허용한 경우에만 effectiveData에 들어 있다 —
  // 저장값으로 폴백하면 API 감독이 바뀌어 무효가 된 예전 수동값이 다시 보일 수 있어 폴백하지 않는다.
  const effectiveCoachName = normalizeCoachName(getCoachName(effectiveData?.[`${side}Lineup`]));
  const editable = !rawCoachName;

  el.textContent = effectiveCoachName || '(정보 없음. 직접 입력)';
  el.classList.toggle('dp-coach-editable', editable);
  el.dataset.coachSide = side;
  el.dataset.apiMissing = editable ? 'true' : 'false';
  el.title = editable ? '더블클릭해서 감독 이름 입력' : '';

  const labelEl = el.previousElementSibling;
  if (labelEl && labelEl.classList.contains('mi-label') && accentColor) {
    labelEl.style.setProperty('--mi-label-color', accentColor);
    const effectiveBg = (typeof miResolveEffectiveBgHex === 'function') ? miResolveEffectiveBgHex() : '#0b1220';
    const contrast = (typeof teamColorContrastRatio === 'function')
      ? teamColorContrastRatio(accentColor, effectiveBg) : 21;
    const accented = contrast < MI_LABEL_MIN_CONTRAST;
    labelEl.classList.toggle('mi-label-accented', accented);
    if (accented) labelEl.style.setProperty('--mi-label-border-color', miLabelBorderColor());
    else labelEl.style.removeProperty('--mi-label-border-color');
  }
}

// setCoachElement와 동일한 패턴 — 단, 안내 텍스트 없이 빈 값엔 '정보 없음' 표시 (사용자 요청).
function setRefereeElement(el, effectiveData, rawData) {
  if (!el) return;

  const fixtureId = getActiveFixtureId();
  const manualReferee = displayText(getManualEntry(fixtureId)?.refereeName).trim();
  const rawReferee = displayText(rawData?.matchInfo?.refereeName).trim();
  const effectiveReferee = displayText(effectiveData?.matchInfo?.refereeName).trim() || manualReferee;
  const editable = !rawReferee;

  el.textContent = effectiveReferee || '(정보 없음)';
  el.classList.toggle('dp-referee-editable', editable);
  el.dataset.apiMissing = editable ? 'true' : 'false';
  el.title = editable ? '더블클릭해서 주심 이름 입력' : '';
}

/** 경기장 표시 텍스트 — venueName + venueCity (도시 있으면 ", 도시" 형태로 붙임). 둘 다 없으면 ''. */
function formatVenueText(matchInfo) {
  const venueName = displayText(matchInfo?.venueName).trim();
  const venueCity = displayText(matchInfo?.venueCity).trim();
  if (venueName && venueCity && venueCity !== venueName) return `${venueName}, ${venueCity}`;
  return venueName || venueCity;
}

// setRefereeElement와 동일한 패턴 — API가 경기장 이름(venueName)을 안 줬을 때만 더블클릭 편집 허용,
// 빈 값엔 '(정보 없음)' 표시. 캠 작음(벤치 패널 하단)과 캠 큼(경기 정보 사이클 패널) 공용.
function setVenueElement(el, effectiveData, rawData) {
  if (!el) return;

  const rawVenue = displayText(rawData?.matchInfo?.venueName).trim();
  const venueText = formatVenueText(effectiveData?.matchInfo);
  const editable = !rawVenue;

  el.textContent = venueText || '(정보 없음)';
  el.classList.toggle('dp-venue-editable', editable);
  el.dataset.apiMissing = editable ? 'true' : 'false';
  el.title = editable ? '더블클릭해서 경기장 이름 입력' : '';
}

/** 벤치 패널 헤더용 킥오프 시각 — 로컬 타임존, "M월 D일 (요일) HH:mm" 형식. */
function formatBenchKickoffLocal(matchInfo) {
  const kickoffRaw = matchInfo?.kickoffAt || matchInfo?.kickoffUtc;
  if (!kickoffRaw) return '-';

  const kickoff = new Date(kickoffRaw);
  if (Number.isNaN(kickoff.getTime())) return '-';

  const parts = new Intl.DateTimeFormat('ko-KR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZoneName: 'short',
  }).formatToParts(kickoff);

  const pick = type => parts.find(part => part.type === type)?.value?.trim() || '';
  const year = pick('year');
  const month = pick('month');
  const day = pick('day');
  const weekday = pick('weekday').replace(/\.$/, '');
  const hour = pick('hour');
  const minute = pick('minute');
  const rawTimeZoneName = pick('timeZoneName');

  const offsetMinutes = -kickoff.getTimezoneOffset();
  const offsetSign = offsetMinutes >= 0 ? '+' : '-';
  const offsetAbs = Math.abs(offsetMinutes);
  const offsetHours = Math.floor(offsetAbs / 60);
  const offsetRemainder = offsetAbs % 60;
  const offsetText = offsetRemainder === 0
    ? `UTC${offsetSign}${offsetHours}`
    : `UTC${offsetSign}${String(offsetHours).padStart(2, '0')}:${String(offsetRemainder).padStart(2, '0')}`;

  const resolvedZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'LOCAL';
  const normalizedTzLabel = (!rawTimeZoneName || /^(GMT|UTC)/i.test(rawTimeZoneName))
    ? resolvedZone
    : rawTimeZoneName;
  const timeZone = `${normalizedTzLabel}:${offsetText}`;

  if (!year || !month || !day || !hour || !minute) return '-';

  return `${year}.${month}.${day} ${hour}:${minute} (${weekday}) (${timeZone})`;
}

/** 벤치 목록 행 개수에 따른 보조 카운트 class 리셋. */
function applyBenchCountClass(listEl) {
  if (!listEl) return;
  listEl.classList.remove('dp-count-md');
}

/** 교체 명단 목록 HTML. 빈 배열이면 "후보 없음"/"벤치 정보 미제공"으로 API 유무를 구분. */
function buildBenchListHtml(players, lineupExists, side) {
  if (!players || players.length === 0) {
    return buildEmptyHtml(lineupExists ? '후보 없음' : '벤치 정보 미제공');
  }
  // Iter 5-3: 카드/교체/골/어시/평점 마커는 lpBuildRosterRowHtml이 일괄 처리.
  return players.map(player => lpBuildRosterRowHtml(player, 'bench', side)).join('');
}

/** 아이콘 분기와 동일한 우선순위로 사유 카테고리 순번(부상=0/의심=1/출장정지=2/국가대표 차출=3/미등록=4)을 매긴다. 국가대표 차출은 미등록 아이콘을 쓰지만 진짜 미등록보다 앞에 둔다. */
function getInjuryCategoryRank(injury) {
  if (typeof isOffRoster === 'function' && isOffRoster(injury.reason)) return 4;
  if (typeof isNationalTeamDuty === 'function' && isNationalTeamDuty(injury.reason)) return 3;
  if (isQuestionableInjuryReason(injury.reason, injury.type)) return 1;
  if (typeof isSuspension === 'function' && isSuspension(injury.reason)) return 2;
  return 0;
}

/** 미출전 선수 명단 목록 HTML — 사유별 아이콘(부상/의심/출장정지/미등록) + 한글 사유 툴팁. 아이콘 표시 순서(부상→의심→출장정지→미등록)대로 정렬. */
function buildInjuryListHtml(injuries, provided, options = {}) {
  if (!injuries || injuries.length === 0) {
    return buildEmptyHtml(provided ? '결장자 없음' : '부상 정보 미제공');
  }

  // 카테고리별로 묶어서 정렬하되, 같은 카테고리 안에서는 원본 순서 그대로 유지(안정 정렬).
  const sortedInjuries = injuries
    .map((injury, index) => ({ injury, index }))
    .sort((a, b) => {
      const rankDiff = getInjuryCategoryRank(a.injury) - getInjuryCategoryRank(b.injury);
      if (rankDiff !== 0) return rankDiff;
      return a.index - b.index;
    })
    .map(entry => entry.injury);

  return sortedInjuries.map(injury => {
    const reasonKo = getInjuryReasonDisplayText(injury.reason, injury.type);
    const tooltip = reasonKo ? ` title="${dpEscape(reasonKo)}"` : '';
    // 의심 여부는 ? 아이콘으로 나타내고, 본문에는 접두어 뒤의 실제 사유를 표시한다.
    const visibleReason = (reasonKo || '정보 없음').replace(/^출전 여부 미정\s*-\s*/, '').trim() || '출전 여부 미정';
    const inlineReason = options.inlineReason
      ? ` <span class="ic-reason${isQuestionableInjuryReason(injury.reason, injury.type) ? ' is-questionable' : ''}">${dpEscape(visibleReason)}</span>` : '';

    let iconHtml = '<span class="dp-icon dp-icon-injury" aria-label="부상"></span>';
    if (typeof isOffRoster === 'function' && isOffRoster(injury.reason)) {
      iconHtml = '<span class="dp-icon dp-icon-unregistered" aria-label="선수단 미등록"></span>';
    } else if (typeof isNationalTeamDuty === 'function' && isNationalTeamDuty(injury.reason)) {
      iconHtml = '<span class="dp-icon dp-icon-unregistered" aria-label="국가대표 차출"></span>';
    } else if (isQuestionableInjuryReason(injury.reason, injury.type)) {
      iconHtml = '<span class="dp-icon dp-icon-questionable" aria-label="의심"></span>';
    } else if (typeof isSuspension === 'function' && isSuspension(injury.reason)) {
      iconHtml = `<span class="dp-icon dp-icon-redcard" aria-label="출장 정지">${footballIconHtml('red-card')}</span>`;
    }

    return `<div class="dp-item${options.inlineReason ? ' has-inline-reason' : ''}" data-player-id="${dpEscape(injury.playerId)}"${Number(injury.playerId) === 0 ? ` data-player-orig-name="${dpEscape(injury.name || injury.playerName || '')}"` : ''}>
      ${iconHtml}
      <span class="dp-item-num">${dpEscape(injury.number ?? '')}</span>
      <span class="dp-item-name dp-injury-name"${tooltip}>${dpEscape(pickName(injury, 'roster') || '-')}${inlineReason}</span>
    </div>`;
  }).join('');
}

/**
 * TACTICS_FM의 가로 좌표(x: 5~44, y: 0~100)를 세로 피치 좌표로 변환.
 * 전술판이 away를 (100-x, 100-y)로 미러링하는 것과 동일하게 양 팀 위치를 반영해서
 * 화면 기준으로 양 팀의 LW/RW가 서로 반대 사이드에 위치하게 한다.
 *
 * 세로 피치 매핑:
 *   - tactics_x (자기 골문 5 → 공격라인 44) → 자기 진영의 깊이
 *     양 팀 모두 이름 박스가 원 아래로 표시되므로, 가장자리(0/100%)에서 안쪽으로
 *     충분한 여백을 둬야 GK 이름이 피치 밖으로 잘리지 않음.
 *     → home: top 8% (자기 골박스) → 47% (하프라인 직전)
 *     → away: top 92% → 53% (위 mirror)
 *   - tactics_y (0 → 100) → 화면 가로 (5% → 95%)
 *     좌우 반전 처리:
 *       · home: y → 100 - rawY (작은 y가 화면 오른쪽 = RW/RB 자연스럽게 위치)
 *       · away: 전술판에서 이미 (100-y)로 반전된 좌표를 받으므로 화면에서는 rawY 그대로 사용
 */
/**
 * 캠 큰 split 전용 좌표 매핑.
 * 한 피치에 한 팀만 들어가므로 자기 진영 절반만 쓰지 않고 풀 피치를 사용.
 *   - 세로: GK top 92% → FW top 8%를 기본으로 하되, split 전용으로 전체를 살짝 위로 올린다.
 *           추가로 최전방 라인을 제외한 모든 줄은 이름 라벨 한 줄 정도 더 위로 올려
 *           GK/수비 라벨이 패널 하단에 걸리지 않게 한다.
 *   - 가로: 홈/원정 모두 같은 좌우 기준을 써야 하므로 100-rawY를 공통 적용한다.
 */
function mapFormationSlotToBigSplitPitchPosition(slot, side, options = {}) {
  const rawX = Number(slot?.coord?.x) || 5;
  const rawY = Number(slot?.coord?.y) || 50;
  const depth = Math.max(0, Math.min(1, (rawX - 5) / 39));
  // big split 전용:
  // - 두 피치는 같은 방향의 독립 보드이므로 홈/원정 모두 같은 좌우 기준을 쓴다.
  // - 두 팀 모두 바둑알+라벨 전체를 살짝 위로 올려, 하단 라벨이 쓸 여유 공간을 만든다.
  const SPLIT_NODE_LIFT_PCT = 4;
  let top = 92 - depth * 84 - SPLIT_NODE_LIFT_PCT;
  // GK 포함 비최전방 라인은 이름 라벨이 하단으로 잘리지 않도록 위로 올린다.
  const SPLIT_LABEL_LINE_LIFT_PCT = 4.75;
  if (depth < 0.82) top -= SPLIT_LABEL_LINE_LIFT_PCT;
  if (depth === 0) top += 1; // GK: 이름 pill 살짝 안쪽으로
  // split 원정은 수비/미드 라인이 하단에 촘촘하게 몰리므로 중간 라인만 추가 lift.
  // 단, FW 바로 앞 라인(preFwDepth)은 제외 — 이 라인까지 들어올리면 FW와의 간격이
  // 좁아져 라벨이 겹친다 (포메이션별로 FW 앞 라인 depth가 달라 동적으로 계산해 제외).
  const SPLIT_AWAY_SUPPORT_LIFT_PCT = 2.5;
  const preFwDepth = options.preFwDepth;
  const isPreFwLine = preFwDepth != null && Math.abs(depth - preFwDepth) < 0.001;
  if (side === 'away' && depth > 0 && depth < 0.82 && !isPreFwLine) {
    top -= SPLIT_AWAY_SUPPORT_LIFT_PCT;
  }
  // 바둑알(원) 반지름이 컨테이너 높이 대비 ~6%이므로, 포메이션에 관계없이 상단 잘림을 막는
  // 보편적 하한선. 4-3-1-2처럼 x=44(depth=1.0)인 극단 포메이션에서도 안전하게 적용된다.
  top = Math.max(8, top);
  const yLocal = 100 - rawY;
  const left = 5 + (yLocal / 100) * 90;
  return { left, top };
}

/** 한 피치에 양 팀이 같이 들어가는 combined 모드용 좌표 매핑(위 Iter 0 주석 참조). */
function mapFormationSlotToPitchPosition(slot, side, options = {}) {
  const rawX = Number(slot?.coord?.x) || 5;
  const rawY = Number(slot?.coord?.y) || 50;
  // tactics_x 정규화: 5(GK) → 0, 44(FW) → 1
  const depth = Math.max(0, Math.min(1, (rawX - 5) / 39));
  const isHome = side === 'home';
  // 자기 진영 깊이 8~47% (39% 폭). 자연 GK 위치 = home 8% / away 92%.
  const homeTop = 8 + depth * 39;
  let top = isHome ? homeTop : (100 - homeTop);
  // GK(depth=0) 추가 오프셋: 양 팀 모두 화면상 "위쪽"(top% 감소) 방향으로 이동. 비대칭.
  //   - home: -3.5% (≈ 16px on 470px pitch) — 수비수와 GK 사이 간격 확보. 긴 이름이 수비수 얼굴
  //           위로 가려지는 케이스 방지.
  //   - away: -0.5% (≈  4px on 470px pitch) — 이름 pill이 원 아래로 그려져 피치 밖으로 잘리지
  //           않을 정도로만 살짝 올림. 너무 올리면 미드필더와 겹치므로 조금만.
  if (depth === 0) top -= isHome ? 3.5 : 0.5;
  // combined 피치에서는 원정팀의 미드/수비 줄(GK·공격 최전방 제외)을 살짝 올려
  // 이름 라벨이 패널 하단에서 잘릴 가능성을 줄인다.
  // 캠 큰 화면은 여유 있게, 캠 작은 화면은 라벨 한 줄 정도만 가볍게 올리도록 호출부가 강도를 나눈다.
  const awaySupportLiftPct = Number(options.awaySupportLiftPct) || 0;
  if (!isHome && depth > 0 && depth < 0.85 && awaySupportLiftPct > 0) {
    top -= awaySupportLiftPct;
  }
  // away 최전방(depth≥0.85): 수비/미드와 별도 lift — 미드라인 너머 상대 진영에 배치
  const awayFwLiftPct = Number(options.awayFwLiftPct) || 0;
  if (!isHome && depth >= 0.85 && awayFwLiftPct > 0) {
    top -= awayFwLiftPct;
  }
  // home 최전방(depth≥0.85): 미드라인 쪽으로 올릴 때 사용 (양수면 위로)
  const homeFwLiftPct = Number(options.homeFwLiftPct) || 0;
  if (isHome && depth >= 0.85 && homeFwLiftPct !== 0) {
    top -= homeFwLiftPct;
  }
  // 원톱 이름표의 아래가 하프라인에 오도록 기본 위치를 두고, 실측 피팅 후 미세 보정한다.
  if (isHome && rawX === options.soloForwardX) top = 44;
  // 홈팀은 rawY 그대로, 원정팀은 100 - rawY를 써서 서로 마주보는 방향으로 배치한다.
  const lateralY = options.spreadLine ? 50 + (rawY - 50) * 1.12 : rawY;
  const yLocal = isHome ? lateralY : (100 - lateralY);
  // 가로는 5~95% (90% 폭)
  const left = 5 + (yLocal / 100) * 90;
  return { left, top };
}

/** 설정의 라인업 노드 모드(번호/사진). settings-popup.js 미로드 시 'number' 폴백. */
function getActiveLineupNodeMode() {
  if (typeof getLineupNodeMode === 'function') return getLineupNodeMode();
  return 'number';
}

/** 노드가 사진 모드일 때만, 설정에서 끄지 않았다면 이름 라벨 앞에 등번호를 같이 표시. */
function shouldShowLineupNameNumber() {
  if (getActiveLineupNodeMode() !== 'photo') return false;
  return typeof getSetting !== 'function' || getSetting('lineupShowNumber') !== 'off';
}

/** 풀네임에도 같은 선수의 숏네임에서 확인된 성 경계만 연결한다. */
function getLineupNameWithSurnameBreaks(player, name) {
  const selectedName = String(name || '');
  // 이름에 이미 경계가 있어도 숏네임에서 확인된 성 경계는 함께 복원한다.
  const shortName = String(player?.name || player?.playerName || '');
  const surname = stripLeadingLineupInitial(shortName);
  const parts = surname.split(/(?<=[가-힣])-(?=[가-힣])/);
  if (parts.length !== 2) return selectedName;
  const visibleSurname = stripKoreanSurnameBreaks(surname);
  if (!selectedName.endsWith(visibleSurname)) return selectedName;
  const prefix = selectedName.slice(0, -visibleSurname.length);
  // 닉네임이나 다른 성의 일부가 우연히 일치하는 경우에는 경계를 옮기지 않는다.
  if (prefix && !/\s$/.test(prefix)) return selectedName;
  return prefix + surname;
}

/** 공백으로 3토큰 이상 나뉘는 이름인지 — 후안 마누엘 보셀리처럼 중간 이름이 있는 경우.
 *  하이픈 성 경계가 없어도 이런 이름은 fitLineupNamePills의 3줄 후보 비교 대상이 된다. */
function hasLineupNameMultiSpaceBreakCandidate(name) {
  return String(name || '').trim().split(/\s+/).filter(Boolean).length >= 3;
}

/** 한글화되지 않은 영문 이름의 성(마지막 토큰)이 하이픈 복합 성인지 — "M. Schjønning-Larsen".
 *  한글 복합 성과 같은 3줄 후보(이니셜 / 첫 성 / 둘째 성) 비교 대상으로 삼는다. */
function hasLineupNameLatinHyphenSurname(name) {
  const text = String(name || '').trim();
  return !/[가-힣]/.test(text) && /(?:^|\s)\p{L}[\p{L}'’.]*-\p{L}[\p{L}'’.]*$/u.test(text);
}

/** 이름 라벨 내부 HTML — (사진 모드면) 등번호 + 이름 텍스트. 주장이면 등번호 앞에 완장 배지. */
function buildLineupNameLabelHtml(player, name, nameClass, title = '', side) {
  const rawName = getLineupNameWithSurnameBreaks(player, name);
  const visibleName = stripKoreanSurnameBreaks(rawName);
  const safeName = dpEscape(visibleName);
  // data-surname-breaks는 "이 라벨에 3줄 분리 후보가 있다"는 표시 — 하이픈 성 경계뿐 아니라
  // 하이픈 없이 공백 2개 이상(중간 이름)인 이름도 대상에 포함한다.
  const hasBreakCandidate = visibleName !== rawName
    || hasLineupNameMultiSpaceBreakCandidate(visibleName)
    || hasLineupNameLatinHyphenSurname(visibleName);
  const surnameAttr = hasBreakCandidate ? ` data-surname-breaks="${dpEscape(rawName)}"` : '';
  const rawNumber = String(player?.number ?? '').trim();
  const showNumber = shouldShowLineupNameNumber() && rawNumber !== '';
  const numberHtml = showNumber
    ? `<span class="dp-lineup-name-num">${dpEscape(rawNumber)}</span>`
    : '';
  const captainHtml = typeof lpIsCaptain === 'function' && lpIsCaptain(player?.playerId, player, side)
    ? '<span class="dp-lineup-captain-badge" title="주장">C</span>'
    : '';
  const prefixHtml = captainHtml || numberHtml
    ? `<span class="dp-lineup-name-prefix">${captainHtml}${numberHtml}</span>&#8288;`
    : '';
  return `<span class="${nameClass}"${title}>${prefixHtml}<span class="dp-lineup-name-text"${surnameAttr}>${safeName}</span></span>`;
}

/** 선수 1명의 원/아바타 + 이름 라벨 HTML 쌍. 포메이션 그리드 노드와 OUT 배지 열(buildOutScorerColumnHtml)이 공유.
 * extraClass는 CSS 타겟팅용 마커만 붙인다(크기/위치는 그리드 노드와 완전히 동일하게 유지). */
function buildLineupNodePairHtml(player, effectiveData, side, position, extraClass = '', preview = null) {
  const nodeMode = getActiveLineupNodeMode();
  const colors = getLineupSideColors(effectiveData, side);
  const name = pickName(player, 'lineup', { preserveSurnameBreaks: true }) || player.name || '';
  const title = player.nameKoLong && player.nameKoLong !== player.name
    ? ` title="${dpEscape(formatPlayerDisplayName(player.nameKoLong))}"`
    : '';
  const colorVars = `--dp-node-bg:${colors.bg};--dp-node-text:${colors.text};--dp-node-glow:${withAlpha(colors.bg, '44')};--dp-node-border:${withAlpha(colors.text, '66')};`;
  const posStyle = `left:${position.left}%;top:${position.top}%;`;

  const badge = nodeMode === 'photo' && player.photoUrl
    ? `<span class="dp-lineup-avatar" style="background-image:url('${dpEscape(player.photoUrl)}')"></span>`
    : `<span class="dp-lineup-circle">${dpEscape(player.number ?? '')}</span>`;

  // Iter 5-3: 이벤트/평점 lookup
  const events = preview ? preview.events : lpGetPlayerEventsForPlayer(player, side);
  const isSentOff = !!(events?.red);
  const badgesHtml = lpBuildNodeBadgesHtml(events, false);
  const substitutionsHtml = lpBuildNodeSubBadgesHtml(events);
  const ratingHtml = lpBuildNodeRatingHtml(player.playerId, preview ? preview.rating : lpGetPlayerRating(player.playerId, side, player));
  const extraClassSuffix = extraClass ? ` ${extraClass}` : '';
  const nodeClass = `dp-lineup-node is-${side}${extraClassSuffix}${isSentOff ? ' is-sent-off' : ''}`;
  // 양쪽 교체 기록이 있으면 최종 OUT 상태를 우선하고, 피치 옆 공격포인트 열은 강조하지 않는다.
  const substitutionClass = !extraClass.split(/\s+/).includes('dp-lineup-outscorer')
    ? (events?.subOut ? ' is-sub-out' : events?.subIn ? ' is-sub-in' : '') : '';
  const nameClass = `dp-lineup-name${isSentOff ? ' is-red' : ''}${typeof lpCardKind === 'function' && lpCardKind(events) === 'yellow' ? ' is-yellow' : ''}${substitutionClass}`;

  // SofaScore 방식: 평점은 노드 자식으로, 원 바로 아래에 부착. name-wrap은 그만큼 더 아래로 밀림.
  // API의 미연결 선수는 0, 직접 입력한 선수는 null일 수 있다. 두 경우 모두 원과 이름표에
  // 같은 검색 키를 넣어 어디를 눌러도 같은 팀의 주장 지정·선수 검색 메뉴를 연다.
  const _pirAttr = Number(player.playerId ?? 0) === 0 ? ` data-player-orig-name="${dpEscape(player.name || player.playerName || '')}"` : '';
  // 교체 표시는 별도 형제 레이어에 둬 인접 선수의 transform 스택 위에서도 보이게 한다.
  const subLayer = substitutionsHtml ? `<div class="dp-lineup-sub-layer is-${side}${extraClassSuffix}" style="${posStyle}${colorVars}"><span class="${nodeMode === 'photo' && player.photoUrl ? 'dp-lineup-avatar' : 'dp-lineup-circle'} dp-sub-layer-size" aria-hidden="true"></span>${substitutionsHtml}</div>` : '';
  const circle = `<div class="${nodeClass}" data-player-id="${dpEscape(player.playerId ?? 0)}"${_pirAttr} style="${posStyle}${colorVars}">${badge}${badgesHtml}${ratingHtml}</div>${subLayer}`;
  const nameHtml = `<div class="dp-lineup-name-wrap is-${side}${extraClassSuffix}" data-player-id="${dpEscape(player.playerId ?? 0)}"${_pirAttr} style="${posStyle}">${buildLineupNameLabelHtml(player, name, nameClass, title, side)}</div>`;
  return { circle, name: nameHtml };
}

/** subReflect=on일 때 교체 OUT 되면서 골/도움/자책골을 기록한 선수 목록. 가장 먼저 OUT된 선수가 배열 앞에 오도록 정렬. */
function getOutScorerCandidates(lineup, side) {
  if (typeof getSetting !== 'function' || getSetting('lineupShowOutScorers') !== 'on') return [];
  if (getSetting('subReflect') !== 'on') return [];
  if (!Array.isArray(lineup?.substitutes)) return [];

  return lineup.substitutes
    .map(player => {
      const events = lpGetPlayerEventsForPlayer(player, side);
      if (!events?.subOut) return null;
      const contributions = (events.goals?.length || 0) + (events.ownGoals?.length || 0) + (events.assists?.length || 0);
      if (!contributions) return null;
      return { player, timeKey: lpEventTimeKey(events.subOut.time) };
    })
    .filter(Boolean)
    .sort((a, b) => a.timeKey - b.timeKey)
    .map(c => c.player);
}

/**
 * subReflect=on일 때 교체 OUT 된 선수 중 공격포인트를 기록한 선수를 피치 "옆"(오른쪽 바깥)에
 * 표시 (lineupShowOutScorers 설정, 캠 큼 전용). 그리드 노드를 그대로 옮겨온 것처럼 크기/라벨
 * 로직을 동일하게 재사용(buildLineupNodePairHtml) — left%만 100을 넘겨 피치 밖으로 밀어낸다.
 * 반드시 .dp-lineup-vertical-pitch(overflow:hidden)가 아니라 그걸 감싸는 overflow 제약 없는
 * 컨테이너(.dp-lineup-pitch / .dp-lineup-pitch.is-split, 폭이 피치와 정확히 같음)의 형제로
 * 삽입해야 피치 경계에서 잘리지 않는다.
 * 기본은 열당 다섯 자리로 배치하고, 이름 맞춤 후 겹치는 열만 선수 단위로 이동한다.
 */
function buildOutScorerColumnHtml(lineup, effectiveData, side) {
  const candidates = lineup?.previousFixture ? [] : getOutScorerCandidates(lineup, side);
  if (!candidates.length) return '';

  const isHome = side === 'home';
  // combined 모드의 자기 진영 깊이 범위(mapFormationSlotToPitchPosition의 homeTop 8~47%)와
  // 같은 기준 — split 모드에서도 같은 컨테이너 안에서 홈은 위쪽 절반, 원정은 아래쪽 절반을
  // 차지하므로 동일하게 재사용 가능.
  const position = getSetting('bigLineupPosition');
  const fullHeight = position === 'both' || getSetting('bigLineupDisplay') !== 'all';
  const [topMin, topMax] = fullHeight ? [8, 92] : isHome ? [6, 46] : [54, 94];
  const ROWS_PER_COL = 5;
  const COL_LEFT_BASE = 112; // % — 피치 폭 기준 오른쪽 바깥, 가장자리에서 살짝 띄운 첫 열
  const COL_STEP_PCT = 22;   // 다음 열은 더 오른쪽으로

  const rows = [];
  candidates.forEach((player, i) => {
    const col = Math.floor(i / ROWS_PER_COL);
    const row = i % ROWS_PER_COL;
    // 아래에서부터 쌓아 올라가는 순서 — 같은 열 안에서 가장 먼저 OUT된 선수(row=0)가
    // topMax(맨 아래)에 오고, 이후 늦게 추가되는 선수일수록 위로 쌓인다. 한 명뿐이면
    // 그 열의 맨 아래에 위치.
    const top = topMax - row * ((topMax - topMin) / (ROWS_PER_COL - 1));
    const outside = COL_LEFT_BASE + col * COL_STEP_PCT;
    const left = position === 'right' || (position === 'both' && !isHome) ? 100 - outside : outside;
    const pair = buildLineupNodePairHtml(player, effectiveData, side, { left: 0, top: 0 }, 'dp-lineup-outscorer');
    rows.push(`<div class="dp-outscorer-row" data-side="${side}"${fullHeight ? '' : ' data-half="true"'} style="left:${left}%;top:${top}%">${pair.circle}${pair.name}</div>`);
  });
  return rows.join('');
}

// 두 패스 렌더링 — 원/아바타와 이름 라벨을 분리해 HTML 두 덩어리로 반환.
// 호출 측에서 모든 원을 먼저, 모든 이름을 나중에 DOM 삽입 → DOM 순서상 이름이 항상 위에 그려짐.
// 결과: 홈/원정 양쪽 모두 이름이 인접 팀 얼굴 위로 나옴 (이전엔 home은 가려지고 away는 안 가림).
//
// pitchMode: 'combined' (default) — 양 팀 한 피치, 자기 진영만 사용
//            'split'    — 한 팀이 풀 피치 사용 (캠 큼 splitLineup=on 전용)
function buildVerticalPitchNodesHtml(lineup, effectiveData, side, pitchMode, options = {}) {
  const circles = [];
  const names = [];
  // Iter 5-3: 노드 badge는 항상 모두 렌더 (양 캠 동일 DOM 공유).
  // per-feature 토글은 body 클래스(no-lineup-goals/cards/rating/subtime) + 캠 큼 CSS로 숨김 처리.
  const preFwDepth = pitchMode === 'split' ? getPreFwFormationDepth(lineup?.formation) : null;
  let combinedOptions = options;
  const wideLines = new Set();
  if (pitchMode !== 'split' && options.balanceSoloForward) {
    // 실제 선발 누락과 관계없이 포메이션 슬롯으로 원톱 여부를 판단한다.
    const slots = getFormationSlotsByGridOrder(lineup?.formation);
    const frontX = Math.max(...slots.map(slot => slot.coord.x));
    const frontCount = slots.filter(slot => slot.coord.x === frontX).length;
    if (frontCount === 1) {
      combinedOptions = { ...options, soloForwardX: frontX };
    } else if (frontX <= 42) {
      // 투톱·스리톱은 바로 뒤 줄과의 간격을 조금 늘리되 상대 공격 줄과의 여백도 남긴다.
      combinedOptions = { ...options, homeFwLiftPct: 1 };
    }
    for (const x of new Set(slots.map(slot => slot.coord.x))) {
      const row = slots.filter(slot => slot.coord.x === x).map(slot => slot.coord.y);
      if ((x - 5) / 39 >= 0.35 && row.length === 3 && Math.min(...row) === 25 && Math.max(...row) === 75) {
        wideLines.add(x);
      }
    }
  }

  getFormationAssignments(lineup).forEach(({ slot, player }) => {
    // 합친 피치의 윙백은 교체 표시와 앞뒤 이름표 사이에 여백을 남긴다.
    const pitchSlot = pitchMode !== 'split' && lineup?.formation === '3-5-1-1' && slot.coord.x === 18
      ? { ...slot, coord: { ...slot.coord, x: options.balanceSoloForward ? 19.5 : side === 'home' ? 20 : 17.5 } } : slot;
    const position = pitchMode === 'split'
      ? mapFormationSlotToBigSplitPitchPosition(slot, side, { preFwDepth })
      : mapFormationSlotToPitchPosition(pitchSlot, side, { ...combinedOptions, spreadLine: wideLines.has(slot.coord.x) });
    const soloForward = pitchMode !== 'split' && slot.coord.x === combinedOptions.soloForwardX;
    const midfield3511 = pitchMode !== 'split' && options.balanceSoloForward && lineup?.formation === '3-5-1-1';
    const extraClass = [soloForward ? 'is-combined-solo-forward' : '',
      midfield3511 && slot.coord.x === 18 ? 'is-combined-wingback' : '',
      midfield3511 && slot.coord.x === 25 ? 'is-combined-midfielder' : ''].filter(Boolean).join(' ');
    const pair = buildLineupNodePairHtml(player, effectiveData, side, position, extraClass);
    circles.push(pair.circle);
    names.push(pair.name);
  });

  return { circles: circles.join(''), names: names.join('') };
}

/** 피치 위 팀명/포메이션 chip HTML. formationOnly면 팀명 대신 포메이션을 메인 텍스트로. */
function buildLineupPitchTeamChipHtml(side, effectiveData, rawData, options = {}) {
  const lineup = effectiveData?.[`${side}Lineup`];
  const colors = getLineupSideColors(effectiveData, side);
  const formationOnly = options.formationOnly === true;
  const matchInfo = effectiveData?.matchInfo || {};
  const shortTeamName = String(side === 'home'
    ? (matchInfo.homeTeamNameShort || '')
    : (matchInfo.awayTeamNameShort || '')).trim();
  const longTeamName = String(side === 'home'
    ? (matchInfo.homeTeamName || '')
    : (matchInfo.awayTeamName || '')).trim();
  const primaryLabel = formationOnly
    ? String(lineup?.formation || '').trim()
    : getTeamName(effectiveData, side);
  const primaryTitle = formationOnly ? primaryLabel : getTeamName(effectiveData, side);
  const teamNameAttrs = formationOnly ? ''
    : `${teamNicknameLabelAttrs(side)} data-team-name-short="${dpEscape(shortTeamName)}" data-team-name-long="${dpEscape(longTeamName)}"`;
  return `<div class="dp-lineup-team-chip is-${side}">
    <div class="dp-lineup-team-main${formationOnly ? ' is-formation-only' : ''}" style="--dp-team-accent:${colors.bg};--dp-team-text:${colors.text};">
      <span class="dp-lineup-team-name"${teamNameAttrs} title="${dpEscape(primaryTitle)}">${dpEscape(primaryLabel)}</span>
      ${!formationOnly && lineup?.formation ? `<span class="dp-lineup-team-fm">${dpEscape(lineup.formation)}</span>` : ''}
    </div>
    ${options.separateTeamName ? '' : previousLineupBadge(lineup, side)}
    ${shouldShowLineupManualButton(rawData, side) ? buildTitleActionButton('lineup', side) : ''}
  </div>`;
}

function buildLineupSwitchButton(side) {
  const target = side === 'home' ? '원정' : '홈';
  return `<button type="button" class="dp-lineup-switch-team" aria-label="${target} 라인업으로 전환">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M4 7h16l-4-4M20 17H4l4 4"/>
        </svg>
      </button>`;
}

/** 분할 모드(splitLineup=on) 전용 — 피치 왼쪽 위 팀 이름 라벨. 포메이션 chip과 같은 pill 스타일 재사용. */
function buildLineupPitchTeamNameTagHtml(side, effectiveData, showSwitch) {
  const colors = getLineupSideColors(effectiveData, side);
  const teamName = getTeamName(effectiveData, side);
  const matchInfo = effectiveData?.matchInfo || {};
  const shortTeamName = String(side === 'home'
    ? (matchInfo.homeTeamNameShort || '')
    : (matchInfo.awayTeamNameShort || '')).trim();
  const longTeamName = String(side === 'home'
    ? (matchInfo.homeTeamName || '')
    : (matchInfo.awayTeamName || '')).trim();
  return `<div class="dp-lineup-team-name-tag is-${side}">
    <div class="dp-lineup-team-main" style="--dp-team-accent:${colors.bg};--dp-team-text:${colors.text};">
      <span class="dp-lineup-team-name"${teamNicknameLabelAttrs(side)} data-team-name-short="${dpEscape(shortTeamName)}" data-team-name-long="${dpEscape(longTeamName)}" title="${dpEscape(teamName)}">${dpEscape(teamName)}</span>
    </div>
    ${previousLineupBadge(effectiveData?.[`${side}Lineup`], side)}
    ${showSwitch ? buildLineupSwitchButton(side) : ''}
  </div>`;
}

/** 피치 가운데(또는 설정에 따라 좌/우) 흐린 리그 로고 워시 HTML. 로고 없으면 빈 문자열. */
function buildLineupPitchLeagueWashHtml(effectiveData, rawData) {
  const leagueLogoUrl = String(
    effectiveData?.matchInfo?.leagueLogoUrl
    || rawData?.matchInfo?.leagueLogoUrl
    || ''
  ).trim();
  if (!leagueLogoUrl) return '';

  // leagueLogoPos: 'center'(default) / 'left' / 'right' — 센터 서클이 라인업에 가려질때 사이드로 회피.
  const pos = (typeof getSetting === 'function' && getSetting('leagueLogoPos')) || 'center';
  return `<div class="dp-lineup-league-wash is-${pos}" aria-hidden="true">
    <span class="dp-lineup-league-wash-logo" style="background-image:url('${dpEscape(leagueLogoUrl)}')"></span>
  </div>`;
}

// Iter 5-X: 분할 모드 한 팀 풀 피치 마크업. 마킹/리그 로고/팀 chip은 combined와 공유.
function buildLineupNameTouchlinesHtml() {
  return Object.entries({ left: '왼쪽', right: '오른쪽', top: '위쪽', bottom: '아래쪽' })
    .map(([side, label]) => `<div class="dp-lineup-touchline is-${side}"${panelFontTitleAttrs('lineupNameSize')} aria-label="선발 라인업 이름 설정 (${label} 외곽선)"></div>`).join('');
}

function buildSingleSidePitchHtml(side, effectiveData, rawData, options = {}) {
  const lineup = effectiveData?.[`${side}Lineup`];
  const nodes = buildVerticalPitchNodesHtml(lineup, effectiveData, side, 'split', options);
  return `<div class="dp-lineup-vertical-pitch is-split is-${side}">
    ${buildLineupPitchLeagueWashHtml(effectiveData, rawData)}
    <div class="dp-lineup-markings">
      ${buildLineupNameTouchlinesHtml()}
      <div class="dp-lineup-marking dp-lineup-marking-top-box"></div>
      <div class="dp-lineup-marking dp-lineup-marking-top-goal"></div>
      <div class="dp-lineup-marking dp-lineup-marking-top-arc"></div>
      <div class="dp-lineup-marking dp-lineup-marking-midline"${panelFontTitleAttrs('lineupNameSize')}></div>
      <div class="dp-lineup-marking dp-lineup-marking-center-circle"></div>
      <div class="dp-lineup-marking dp-lineup-marking-bottom-box"></div>
      <div class="dp-lineup-marking dp-lineup-marking-bottom-goal"></div>
      <div class="dp-lineup-marking dp-lineup-marking-bottom-arc"></div>
    </div>
    ${buildLineupPitchTeamNameTagHtml(side, effectiveData, options.singleSide)}
    ${buildLineupPitchTeamChipHtml(side, effectiveData, rawData, { ...options, separateTeamName: true })}
    ${nodes.circles}
    ${nodes.names}
  </div>`;
}

/** 카메라 뷰에서 표시할 팀마다 독립된 피치를 만든다. */
function buildLineupSplitPitchModeHtml(effectiveData, rawData, options = {}) {
  if (options.singleSide) {
    const side = options.singleSide;
    const out = buildOutScorerColumnHtml(effectiveData?.[`${side}Lineup`], effectiveData, side);
    const lateral = getSetting('bigLineupPosition') !== 'center';
    const content = `${buildSingleSidePitchHtml(side, effectiveData, rawData, options)}
      ${out}`;
    return `<div class="dp-lineup-pitch is-split${lateral ? ' is-single-lateral' : ''}">${content}</div>`;
  }
  // 피치 경계에서 잘리지 않도록 OUT 열은 각 팀의 세로 피치와 같은 부모에 둔다.
  const homeOut = options.showOutScorers ? buildOutScorerColumnHtml(effectiveData?.homeLineup, effectiveData, 'home') : '';
  const awayOut = options.showOutScorers ? buildOutScorerColumnHtml(effectiveData?.awayLineup, effectiveData, 'away') : '';
  if (getSetting('bigLineupPosition') === 'both') {
    const teamPitch = (side, out) => `<div class="dp-lineup-side-pitch is-${side}">
      ${buildSingleSidePitchHtml(side, effectiveData, rawData, options)}
      ${out}
    </div>`;
    return `<div class="dp-lineup-pitch is-split">${teamPitch('home', homeOut)}${teamPitch('away', awayOut)}</div>`;
  }
  return `<div class="dp-lineup-pitch is-split">
    ${buildSingleSidePitchHtml('home', effectiveData, rawData, options)}
    ${buildSingleSidePitchHtml('away', effectiveData, rawData, options)}
    ${homeOut}${awayOut}
  </div>`;
}

/** combined 모드(기본) — 한 피치에 양 팀이 자기 진영씩 나눠서. */
function buildLineupPitchModeHtml(effectiveData, rawData, options = {}) {
  const homeNodes = buildVerticalPitchNodesHtml(
    effectiveData?.homeLineup,
    effectiveData,
    'home',
    'combined',
    options
  );
  const awayNodes = buildVerticalPitchNodesHtml(
    effectiveData?.awayLineup,
    effectiveData,
    'away',
    'combined',
    options
  );

  const homeOut = options.showOutScorers ? buildOutScorerColumnHtml(effectiveData?.homeLineup, effectiveData, 'home') : '';
  const awayOut = options.showOutScorers ? buildOutScorerColumnHtml(effectiveData?.awayLineup, effectiveData, 'away') : '';
  return `<div class="dp-lineup-pitch">
    <div class="dp-lineup-vertical-pitch">
      ${buildLineupPitchLeagueWashHtml(effectiveData, rawData)}
      <div class="dp-lineup-markings">
        ${buildLineupNameTouchlinesHtml()}
        <div class="dp-lineup-marking dp-lineup-marking-top-box"></div>
        <div class="dp-lineup-marking dp-lineup-marking-top-goal"></div>
        <div class="dp-lineup-marking dp-lineup-marking-top-arc"></div>
        <div class="dp-lineup-marking dp-lineup-marking-midline"${panelFontTitleAttrs('lineupNameSize')}></div>
        <div class="dp-lineup-marking dp-lineup-marking-center-circle"></div>
        <div class="dp-lineup-marking dp-lineup-marking-bottom-box"></div>
        <div class="dp-lineup-marking dp-lineup-marking-bottom-goal"></div>
        <div class="dp-lineup-marking dp-lineup-marking-bottom-arc"></div>
      </div>
      ${buildLineupPitchTeamChipHtml('home', effectiveData, rawData, options)}
      ${buildLineupPitchTeamChipHtml('away', effectiveData, rawData, options)}
      ${homeNodes.circles}
      ${awayNodes.circles}
      ${homeNodes.names}
      ${awayNodes.names}
    </div>
    ${homeOut}${awayOut}
  </div>`;
}

/** 포메이션 정보 없을 때(canRenderPitchMode=false) 줄글 폴백용 선발 명단 HTML. */
function buildStartXiListHtml(lineup, lineupProvided, side) {
  if (!lineupProvided || !lineup) {
    return buildEmptyHtml('선발 라인업 미제공');
  }

  const players = getOrderedLineupPlayers(lineup.startXi || []);
  if (!players.length) {
    return buildEmptyHtml('선발 명단 없음');
  }
  // Iter 5-3: 카드/교체/골/어시/평점 마커는 lpBuildRosterRowHtml이 일괄 처리.
  return players.map(player => lpBuildRosterRowHtml(player, 'starter', side)).join('');
}

/**
 * 포메이션이 없으면 피치의 팀명 태그도 사라진다. 한 팀씩 보는 화면에서 반대 팀으로
 * 이동할 수 있도록 목록 헤더가 전환 버튼을 맡는다. 두 팀이 모두 보이면 버튼을 생략한다.
 */
function buildLineupListSideHtml(effectiveData, rawData, side, showSwitch = false) {
  const lineup = effectiveData?.[`${side}Lineup`];
  const rawLineup = rawData?.[`${side}Lineup`];

  // 포메이션 미제공 안내문은 모달 description에 흡수했으므로 패널 위에 별도 노트 없음.
  return `<div class="dp-col" data-lineup-side="${side}">
    ${buildLineupSideHeaderHtml(
      side,
      getTeamName(effectiveData, side),
      lineup?.formation || '',
      shouldShowLineupManualButton(rawData, side), lineup, showSwitch
    )}
    <div class="dp-list">${buildStartXiListHtml(lineup, !!rawLineup || !!lineup, side)}</div>
  </div>`;
}

/** 포메이션 정보 자체가 없을 때(canRenderPitchMode=false) 쓰는 줄글 폴백 전체 레이아웃. */
function buildLineupListModeHtml(effectiveData, rawData) {
  return `<div class="dp-split dp-lineup-list-wrap">
    ${buildLineupListSideHtml(effectiveData, rawData, 'home')}
    <div class="dp-divider-v"></div>
    ${buildLineupListSideHtml(effectiveData, rawData, 'away')}
  </div>`;
}

// ─── 상세 패널 렌더 ──────────────────────────────────────────────────────
// 교체 명단 / 부상자 명단 / 선발 라인업 패널은 공통 fixture 데이터를 공유하되 표시 규칙은 각각 다르다.
function renderBenchPanel(effectiveData, rawData) {
  const panel = document.getElementById('benchPanel');
  if (!panel) return;

  // 1) 패널 모드(long/short)와 타이틀 액션 버튼을 먼저 확정한다.
  panel.classList.toggle('dp-mode-long', typeof isLongName === 'function' && isLongName('roster'));
  setPanelTitle(panel, '교체 명단', [
    shouldShowBenchManualButton(rawData, 'home') ? buildTitleActionButton('bench', 'home') : '',
    shouldShowBenchManualButton(rawData, 'away') ? buildTitleActionButton('bench', 'away') : '',
  ].filter(Boolean).join(''), buildBenchForceRefreshButtonHtml());

  // 2) 팀명과 양쪽 리스트를 채운다 (팀 컬러는 pill 배경/글자색에 사용).
  const cs = (typeof chromaSafe === 'function') ? chromaSafe : (v => v);
  setSideName(panel, 'bench', 'home', getTeamName(effectiveData, 'home'),
    cs(normalizeHexColor(panelState()?.colors?.homeBg, '#2563eb')), cs(normalizeHexColor(panelState()?.colors?.homeText, '#ffffff')));
  setSideName(panel, 'bench', 'away', getTeamName(effectiveData, 'away'),
    cs(normalizeHexColor(panelState()?.colors?.awayBg, '#dc2626')), cs(normalizeHexColor(panelState()?.colors?.awayText, '#ffffff')));

  for (const side of ['home', 'away']) {
    const header = panel.querySelector('[data-bench-side="' + side + '"] .dp-side-header');
    const oldBadge = header?.querySelector('.lp-previous-match');
    const compact = oldBadge?.dataset.compact;
    oldBadge?.remove();
    header?.querySelector('.dp-side-name')?.insertAdjacentHTML('afterend', previousLineupBadge(effectiveData?.[side + 'Lineup'], side, true));
    // 폴링으로 다시 그려도 크기를 다시 맞추기 전 한 프레임 동안 커지지 않게 한다.
    const badge = header?.querySelector('.lp-previous-match');
    if (badge && compact) badge.dataset.compact = compact;
  }
  const homeLineupExists = !!effectiveData?.homeLineup;
  const awayLineupExists = !!effectiveData?.awayLineup;

  const homeList = panel.querySelector('[data-bench-side="home"] .dp-list');
  const awayList = panel.querySelector('[data-bench-side="away"] .dp-list');
  // 작은 레이아웃은 .dp-list 자체를 재사용하면서 자식 선수 행만 교체한다.
  // innerHTML 변경으로 기존 위치가 줄어들거나 초기화될 수 있으므로 같은 경기의 위치를
  // 먼저 저장하고, 명단과 인원수별 클래스가 적용된 뒤 복원한다. 경기 ID가 달라졌을 때는
  // 이전 경기의 중간 위치를 넘기지 않는다. data-scroll-fixture는 stat-cycle.js의 작은
  // 레이아웃 자동스크롤도 읽으며, 진행 시간을 유지할지 새 주기로 시작할지 판단한다.
  const scrollFixture = String(effectiveData?.matchInfo?.fixtureId || '');
  if (homeList) {
    const top = homeList.dataset.scrollFixture === scrollFixture ? homeList.scrollTop : 0;
    homeList.dataset.scrollFixture = scrollFixture;
    homeList.innerHTML = buildBenchListHtml(effectiveData?.homeLineup?.substitutes || [], homeLineupExists, 'home');
    applyBenchCountClass(homeList);
    homeList.scrollTop = top;
  }
  if (awayList) {
    const top = awayList.dataset.scrollFixture === scrollFixture ? awayList.scrollTop : 0;
    awayList.dataset.scrollFixture = scrollFixture;
    awayList.innerHTML = buildBenchListHtml(effectiveData?.awayLineup?.substitutes || [], awayLineupExists, 'away');
    applyBenchCountClass(awayList);
    awayList.scrollTop = top;
  }

  // 3) 벤치 패널 하단의 감독 / 주심 인라인 편집 영역을 함께 갱신한다.
  // 감독 라벨도 경기 정보 패널(mi-row)과 동일하게 팀 컬러 accent + 대비 부족 시 stroke 적용.
  const homeAccent = cs(normalizeHexColor(panelState()?.colors?.homeBg, '#2563eb'));
  const awayAccent = cs(normalizeHexColor(panelState()?.colors?.awayBg, '#dc2626'));
  setCoachElement(panel.querySelector('[data-bench-coach="home"] .dp-coach-name'), effectiveData, rawData, 'home', homeAccent);
  setCoachElement(panel.querySelector('[data-bench-coach="away"] .dp-coach-name'), effectiveData, rawData, 'away', awayAccent);

  setRefereeElement(panel.querySelector('[data-bench-referee] .dp-referee-name'), effectiveData, rawData);

  // 4) 리그/라운드와 경기장 정보를 하단 메타 라인에 반영한다.
  // 경기장은 주심과 동일하게 API 값이 없으면 더블클릭 편집 가능(setVenueElement).
  setVenueElement(panel.querySelector('[data-bench-venue] .dp-venue-name'), effectiveData, rawData);
  const leagueEl = panel.querySelector('[data-bench-league] .dp-league-name');
  const kickoffEl = panel.querySelector('[data-bench-kickoff] .dp-kickoff-time');
  if (leagueEl || kickoffEl) {
    const matchInfo = effectiveData?.matchInfo || {};
    const leagueName = String(matchInfo.leagueName || '').trim();
    const leagueRound = String(matchInfo.leagueRound || '').trim();
    const leagueText = [leagueName, formatRoundKo(leagueRound)].filter(Boolean).join(' · ');
    if (leagueEl) leagueEl.textContent = leagueText || '-';
    if (kickoffEl) kickoffEl.textContent = formatBenchKickoffLocal(matchInfo);
  }
}

const BENCH_INFO_MIN_LEFTOVER_PX = 10; // 이보다 작은 차이는 무시(자잘한 오차로 인한 흔들림 방지)

/**
 * #benchPanel의 후보명단(.dp-split)과 정보 블록(.dp-bench-info) 사이 공간 배분.
 *
 * 순수 CSS(flex-basis:auto 등)로 ".dp-split을 콘텐츠 크기로 줄이고 남는 공간을
 * .dp-bench-info가 흡수"를 구현하려 하면, .dp-list가 overflow-y:auto라 flexbox의
 * automatic minimum size 규칙(overflow가 visible이 아닌 flex 아이템은 자동 최소 높이가 0)
 * 때문에 .dp-split의 내재 크기가 0에 가깝게 붕괴해버려 명단 자체가 거의 안 보이게 된다.
 * 그래서 JS로 실측 후 명시적 px 값을 지정하는 방식으로 처리한다(lpBenchCycleRebalance와
 * 같은 패턴).
 *
 * - 명단이 배정된 공간보다 짧으면(=밑에 여백이 남으면): .dp-split을 실제 필요한 높이로
 *   고정하고, .dp-bench-info(기본 CSS flex:1 1 auto)가 남는 공간을 자동으로 흡수 —
 *   주심/대회/경기장/킥오프가 더 여유 있게(세로 중앙 정렬) 표시된다.
 * - 남는 공간이 없으면(명단이 꽉 차거나 넘침): .dp-split은 기존과 동일하게 전체 공간을
 *   차지(내부 스크롤 유지, 명단 전체를 스크롤 없이 다 보여주는 게 최우선), .dp-bench-info는
 *   자기 콘텐츠 높이만큼만(flex:0 0 auto) 차지해 명단 공간을 침범하지 않는다.
 *
 * 호출 순서 주의: lineup-name-fit.js의 balanceBenchInjuryPanelHeights()가 #benchPanel과
 * #injuryPanel "사이"(두 패널 전체 높이)를 먼저 재분배하므로, 이 함수는 그 뒤에(같은
 * 함수 안에서 호출) #benchPanel에 "그 결과로" 남은 공간만 .dp-bench-info로 다시 나눠야
 * 한다 — 순서가 바뀌면 이 함수가 먼저 .dp-split을 줄여버려 balanceBenchInjuryPanelHeights가
 * "벤치가 여유있다"고 오판하고 부상 패널에 넘길 공간이 실제보다 적게 계산된다.
 */
function lpBenchPanelRebalanceInfoSpace(panel) {
  const split = panel?.querySelector('.dp-split');
  const info = panel?.querySelector('.dp-bench-info');
  if (!split || !info) return;

  // 재측정을 위해 이전 오버라이드를 먼저 해제 — .dp-split 기본값(flex:1 1 0, 전체 공간 차지)
  // 상태에서 재야 "지금 배정된 높이"와 "실제로 필요한 높이"를 정확히 비교할 수 있다.
  split.style.flex = '';
  info.style.flex = '';
  if (!split.getClientRects().length || split.clientHeight <= 0) return;

  // 한쪽만 출처 배지가 다음 줄로 내려갈 수 있어 팀마다 헤더와 명단 높이를 더해 비교한다.
  const naturalSplitHeight = Math.max(...['home', 'away'].map(side => {
    const column = split.querySelector(`[data-bench-side="${side}"]`);
    return toDisplayLayoutPixels(column?.querySelector('.dp-side-header')?.getBoundingClientRect().height || 0)
      + (column?.querySelector('.dp-list')?.scrollHeight || 0);
  }));
  const leftover = split.clientHeight - naturalSplitHeight;

  if (naturalSplitHeight > 0 && leftover > BENCH_INFO_MIN_LEFTOVER_PX) {
    split.style.flex = `0 0 ${Math.ceil(naturalSplitHeight)}px`;
  } else {
    info.style.flex = '0 0 auto';
  }
}
window.lpBenchPanelRebalanceInfoSpace = lpBenchPanelRebalanceInfoSpace;

// ─── lp-stat 안의 교체명단 사이클 패널 ──────────────────────────────────────

let _benchCycleResizeObs = null;
const BENCH_CYCLE_OVERFLOW_EPSILON_PX = 2;
const BC_CYCLE_TITLE_FONT_MAX = 14; // --panel-title-size와 동일
const BC_CYCLE_TITLE_FONT_MIN = 9;
const BC_CYCLE_TITLE_LONG_MIN = 11; // 전체 이름이 이보다 작아져야 하면 단축명으로 바꾼다

// 교체명단 타이틀과 겹칠 수 있는 .lp-stat 컨트롤 버튼들 — 왼쪽/오른쪽에 뜰 수 있는 것만 구분.
// 개수/위치는 상태에 따라 달라지므로(순환 버튼만 있을 때 vs 새로고침·순위표 팝업까지 뜰 때)
// 실제로 화면에 떠 있는 것만 매번 실측한다 — 고정 padding으로 예약해두면 버튼이 적게 떠 있을 때
// 제목이 한쪽으로 쏠려 보이는 문제가 있었다(2026-08 피드백).
const BC_CYCLE_TITLE_LEFT_BTN_SELECTORS = ['.lp-stat-cycle-btn', '.lp-stat-refresh-btn', '.lp-stat-standings-popup-btn'];
const BC_CYCLE_TITLE_RIGHT_BTN_SELECTORS = ['.lp-stat-pause-btn', '.lp-stat-bench-edit-btn'];
const BC_CYCLE_TITLE_SAFE_GAP_PX = 6;

// 텍스트 폭 측정 전용 오프스크린 canvas — 재사용(매번 새로 만들지 않음).
let _bcTitleMeasureCtx = null;
/**
 * 후보 폰트 크기로 렌더했을 때 텍스트의 "진짜" 자연 폭을 잰다.
 * titleEl.scrollWidth는 쓸 수 없다 — .bc-cycle-title은 width:100%(패널 전체 폭)인 flex
 * 컨테이너라서, 텍스트가 그 폭보다 짧아 안 넘칠 때는 scrollWidth가 텍스트 폭이 아니라
 * "박스 자체의 폭"(=패널 전체 폭)을 그대로 반환한다 — 그래서 (버튼 안전영역만큼 줄인) 더 좁은
 * availableWidth와 비교하면 텍스트가 짧아도 항상 "넘친다"고 오판정해 매번 최소 폰트까지
 * 줄어드는 버그가 있었다(2026-08 피드백: "px을 줄일 필요가 없는데 줄어들었어"). canvas
 * measureText는 박스 크기와 무관하게 텍스트 자체의 폭만 재므로 이 문제가 없다.
 */
function bcMeasureTitleWidth(text, fontSizePx, sampleEl) {
  if (!_bcTitleMeasureCtx) _bcTitleMeasureCtx = document.createElement('canvas').getContext('2d');
  const ctx = _bcTitleMeasureCtx;
  const cs = getComputedStyle(sampleEl);
  ctx.font = `${cs.fontWeight} ${fontSizePx}px ${cs.fontFamily}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = cs.letterSpacing;
  return ctx.measureText(text).width;
}

/**
 * 교체명단 사이클 패널 타이틀(팀명 + "교체명단")이 길어서 .lp-stat 위에 절대좌표로 뜨는
 * 순환/새로고침/순위표팝업/일시정지 버튼과 겹칠 때, 잘라내는 대신 폰트를 한 줄 안에 들어올
 * 때까지 1px씩 점진적으로 줄인다 — events-panel.js의 evFitText와 동일한 정책(기본 크기로
 * 시도 → 넘치면 축소 → 11px에도 안 들어가면 단축명으로 바꿔 처음부터 → 하한 도달하면 그대로 둠), 다만 폭 측정은 canvas로(위 설명 참조).
 *
 * 제목은 항상 정중앙 정렬(.st-title-bar의 justify-content:center)을 유지해야 하므로, 왼쪽/
 * 오른쪽에 실제로 보이는 버튼들의 폭 중 더 넓은 쪽을 기준으로 양쪽에 똑같이 안전 여백을 두고
 * (비대칭 padding을 쓰면 버튼이 적을 때 제목이 한쪽으로 쏠려 보임) 그 안에 들어오는지만 본다.
 */
function lpFitBenchCycleTitle(titleEl) {
  // 숨은 명단은 화면에 나올 때 lpStatUpdateVisibility가 그리기 전에 다시 맞춘다.
  if (!titleEl?.getClientRects().length) return;
  const lpStat = titleEl.closest('.lp-stat');
  const panelRect = lpStat && getDisplayLayoutRect(lpStat);
  if (!lpStat || !panelRect?.width) { titleEl.style.fontSize = ''; return; }

  const isVisible = el => !!el && el.offsetParent !== null;
  const btnEdgeFrom = (selectors, pick) => selectors.reduce((acc, sel) => {
    const el = lpStat.querySelector(sel);
    if (!isVisible(el)) return acc;
    return pick(acc, getDisplayLayoutRect(el));
  }, 0);
  const leftEdge = btnEdgeFrom(BC_CYCLE_TITLE_LEFT_BTN_SELECTORS,
    (acc, r) => Math.max(acc, r.right - panelRect.left));
  const rightGap = btnEdgeFrom(BC_CYCLE_TITLE_RIGHT_BTN_SELECTORS,
    (acc, r) => Math.max(acc, panelRect.right - r.left));

  const sideMargin = Math.max(leftEdge, rightGap, 0) + BC_CYCLE_TITLE_SAFE_GAP_PX;
  const availableWidth = Math.max(20, panelRect.width - sideMargin * 2);

  // 패널이 넓어지면 전체 이름으로 돌아가도록 매번 원래 이름부터 잰다.
  const name = titleEl.querySelector('[data-long-name]');
  if (name) name.textContent = name.dataset.longName;
  const MEASURE_BUFFER_PX = 2; // canvas vs 실제 DOM 렌더 간 미세한 커닝 차이 대비
  const fitSize = minimum => {
    const text = [...titleEl.children].map(el=>el.textContent).join('');
    let size = BC_CYCLE_TITLE_FONT_MAX;
    while (bcMeasureTitleWidth(text, size, titleEl) + size*.3 + MEASURE_BUFFER_PX > availableWidth && size >= minimum) size--;
    return size;
  };
  let size = fitSize(BC_CYCLE_TITLE_LONG_MIN);
  if (size < BC_CYCLE_TITLE_LONG_MIN) {
    if (name) name.textContent = name.dataset.shortName;
    size = Math.max(BC_CYCLE_TITLE_FONT_MIN, fitSize(BC_CYCLE_TITLE_FONT_MIN));
  }
  titleEl.style.fontSize = size + 'px';
}

const injuryReasonFitObserved = new WeakSet();
const injuryReasonFitQueued = new WeakSet();
const injuryReasonFitWidths = new WeakMap();
const injuryReasonFitPanels = new WeakMap();
let injuryReasonFitObserver = null;

/** 이름은 유지하고 사유의 최소 크기도 명단 글씨에 비례시킨다. 그래도 안 들어가면 기본 크기로 줄바꿈한다. */
function fitInjuryReasons(panel) {
  panel?.querySelectorAll('.has-inline-reason .dp-item-name').forEach(label => {
    const reason = label.querySelector('.ic-reason');
    if (!reason || !label.clientWidth) return;
    label.classList.remove('ic-reason-wrap', 'ic-reason-newline');
    reason.style.removeProperty('font-size');
    const base = parseFloat(getComputedStyle(reason).fontSize);
    // 기본 명단 13px에서의 하한 8px 비율을 큰 글씨에서도 유지한다.
    const nameSize = parseFloat(getComputedStyle(label).fontSize);
    const minimum = Math.min(nameSize * 8 / 13, base);
    // 선수 이름 때문에 이미 필요한 줄 수는 그대로 유지한다.
    label.classList.add('ic-reason-wrap');
    const previousDisplay = reason.style.display;
    reason.style.display = 'none';
    const nameHeight = label.clientHeight;
    const lineHeight = parseFloat(getComputedStyle(label).lineHeight);
    reason.style.display = previousDisplay;
    const nameWraps = nameHeight > lineHeight + 1;
    if (!nameWraps) label.classList.remove('ic-reason-wrap');
    const fits = () => label.scrollWidth <= label.clientWidth &&
      (!nameWraps || label.clientHeight <= nameHeight + 1);
    if (fits()) return;
    reason.style.fontSize = `${minimum}px`;
    if (!fits()) {
      label.classList.add('ic-reason-wrap', 'ic-reason-newline');
      // 축소해도 줄 수가 늘어난다면 작은 글씨를 유지할 이유가 없다.
      reason.style.removeProperty('font-size');
      return;
    }
    let low = minimum, high = base;
    for (let i = 0; i < 8; i++) {
      const mid = (low + high) / 2;
      reason.style.fontSize = `${mid}px`;
      if (fits()) low = mid;
      else high = mid;
    }
    reason.style.fontSize = `${low}px`;
  });
}

/**
 * 부상 사유의 글자 축소·줄바꿈 보정을 패널별로 다음 프레임에 한 번 예약한다.
 * 패널과 명단의 실제 내용 폭을 감지해 높이 조절 후 생긴 스크롤바 너비도 반영한다.
 * 내용 폭이 같은 높이 변화는 다시 피팅하지 않아 순환을 방지한다.
 * 내용 교체·설정 변경·페이지 활성화에서 직접 호출하면 폭이 같아도 다시 검사하므로
 * 너비 캐시 때문에 새 선수나 변경된 글꼴 설정을 놓치지 않는다.
 *
 * @param {HTMLElement|null} panel 부상 사유 라벨을 포함하는 패널.
 * @returns {void} 패널이 없거나 이미 예약 중이면 추가 작업 없이 반환한다.
 */
function queueFitInjuryReasons(panel) {
  if (!panel) return;
  if (typeof ResizeObserver !== 'undefined') {
    injuryReasonFitObserver ||= new ResizeObserver(entries => entries.forEach(entry => {
      const width = entry.contentRect.width;
      // 사유의 줄바꿈은 폭에 의존한다. 보드 높이 전환이나 피팅 결과로 패널
      // 높이만 바뀐 경우 다시 축소·측정하는 순환을 만들지 않는다.
      if (injuryReasonFitWidths.get(entry.target) === width) return;
      injuryReasonFitWidths.set(entry.target, width);
      queueFitInjuryReasons(injuryReasonFitPanels.get(entry.target));
    }));
    // 바깥 패널 폭은 그대로여도 세로 스크롤바가 생기면 명단의 내용 폭은 줄어든다.
    // 렌더링으로 교체된 명단도 등록하되, 같은 요소는 중복 관찰하지 않는다.
    [panel, ...panel.querySelectorAll('.dp-list, .ic-list')].forEach(target => {
      if (injuryReasonFitObserved.has(target)) return;
      injuryReasonFitObserved.add(target);
      injuryReasonFitPanels.set(target, panel);
      injuryReasonFitObserver.observe(target);
    });
  }
  if (injuryReasonFitQueued.has(panel)) return;
  injuryReasonFitQueued.add(panel);
  requestAnimationFrame(() => { injuryReasonFitQueued.delete(panel); fitInjuryReasons(panel); });
}

function fitAllInjuryReasons() {
  document.querySelectorAll('#injuryPanel, [data-injury-cycle-panel]').forEach(queueFitInjuryReasons);
}
document.addEventListener('page:activated', fitAllInjuryReasons);
document.addEventListener('settings:change', fitAllInjuryReasons);
window.addEventListener('resize', fitAllInjuryReasons);
document.fonts?.ready.then(fitAllInjuryReasons);

/** 캠 큰 미출전 명단: 두 팀을 세로로 배치하고 사유를 항상 노출한다. */
function renderInjuryCyclePanel(effectiveData, rawData) {
  const home = Array.isArray(effectiveData?.homeInjuries) ? effectiveData.homeInjuries : [];
  const away = Array.isArray(effectiveData?.awayInjuries) ? effectiveData.awayInjuries : [];
  window._lpStatInjuryCount = home.length + away.length;
  let changed = false;
  // 같이보기에서 빌린 패널은 원래 카메라 컨테이너 밖에 있다. 데이터 갱신 시 현재 부모 위치에 관계없이 같은 패널을 찾는다.
  document.querySelectorAll(':is(.lp-stat,#wt-content) [data-injury-cycle-panel]').forEach(panel => {
    const html = `<div class="st-title-bar"${panelFontTitleAttrs('benchInjuryNameSize')}>미출전 선수 명단</div><div class="ic-body">${['home', 'away'].map(side => {
      const list = side === 'home' ? home : away;
      const provided = Array.isArray(rawData?.[`${side}Injuries`]) || Array.isArray(effectiveData?.[`${side}Injuries`]);
      return `<section class="ic-team" data-injury-side="${side}"><div class="dp-side-header"><span class="dp-side-name"></span></div><div class="ic-list">${buildInjuryListHtml(list, provided, { inlineReason: true })}</div></section>`;
    }).join('')}</div>`;
    // 동일 데이터 폴링은 진행 중인 스크롤의 DOM을 교체하지 않는다.
    if (panel._injuryCycleHtml !== html) {
      panel.innerHTML = html;
      panel._injuryCycleHtml = html;
      changed = true;
    }
    const cs = typeof chromaSafe === 'function' ? chromaSafe : (v => v);
    for (const side of ['home', 'away']) {
      setSideName(panel, 'injury', side, getTeamName(effectiveData, side),
        cs(normalizeHexColor(panelState()?.colors?.[`${side}Bg`], side === 'home' ? '#2563eb' : '#dc2626')),
        cs(normalizeHexColor(panelState()?.colors?.[`${side}Text`], '#ffffff')));
    }
    queueFitInjuryReasons(panel);
  });
  if (changed) window.lpStatInjuryContentChanged?.();
  else window.lpStatUpdateVisibility?.();
}

/** lp-stat 교체명단 사이클 패널 HTML 빌드. 선수 없으면 빈 상태 표시. */
function buildBenchCyclePanelHtml(players, teamName, accentColor, side, lineup, shortName = teamName) {
  const accentStyle = accentColor ? ` style="--dp-team-accent:${dpEscape(accentColor)}"` : '';
  const title = `<div class="st-title-bar bc-cycle-title"${accentStyle}${panelFontTitleAttrs('benchInjuryNameSize')}><span data-bench-team="${side}" data-long-name="${dpEscape(teamName)}" data-short-name="${dpEscape(shortName)}">${dpEscape(teamName)}</span> <span class="panel-font-title-text">교체 명단</span></div>${previousLineupBadge(lineup, side, true)}`;
  if (!players || !players.length) {
    return `${title}<div class="st-empty">교체 선수 없음</div>`;
  }
  // 모든 선수를 단일 리스트로 — CSS columns + JS 오버플로 감지가 2열 전환을 처리
  return `${title}<div class="bc-body" data-bench-side="${dpEscape(side)}">${players.map(p => lpBuildRosterRowHtml(p, 'bench', side)).join('')}</div>`;
}

/**
 * 교체명단 사이클 패널의 2열 전환 처리.
 * 패딩/폰트는 항상 고정값 그대로 두고(stats-panel의 itemsPerPage 계산과 같은 방식 —
 * 정상 크기 기준으로 몇 줄이 들어가는지만 본다), 1열에 다 안 들어가면(=마지막 행이 가려짐)
 * bc-two-col로 2열 전환한다.
 * columns: 2; column-fill: auto 로 왼쪽 컬럼을 끝까지 채우고 넘치는 만큼만 오른쪽으로 보낸다
 * (balance는 균등하게 나누지만 굳이 안 옮겨도 될 줄까지 오른쪽으로 끌고 가는 단점이 있어 폐기).
 *
 * 예전엔 선수 수가 BENCH_CYCLE_SINGLE_COLUMN_MAX_ROWS(15명) 이하면 실측 없이 곧장 1열/스크롤
 * 없음으로 확정했는데, 이는 "패널이 기본 크기일 때 15명 이하는 항상 들어간다"는 가정이라
 * 사용자가 패널 자체를 수동으로 작게 리사이즈하면(교체명단은 보통 12명 이하라 항상 이 조건에
 * 걸림) 실제로는 넘치는데도 스크롤 모드가 절대 켜지지 않는 버그가 있었다. 인원 수와 무관하게
 * 항상 실측하도록 변경.
 */
function lpBenchCycleRebalance(panel) {
  lpFitBenchCycleTitle(panel?.querySelector('.bc-cycle-title'));

  const body = panel?.querySelector('.bc-body');
  if (!body) return;
  if (!body.getClientRects().length || body.clientHeight <= 0) return;
  // 측정 도중 2열 스타일을 넣으면 세로 스크롤 범위가 사라져 scrollTop이 0으로 바뀔 수
  // 있다. 최종 배치가 다시 세로 스크롤 모드가 되는 경우에만 측정 전 위치를 복원한다.
  // 실제로 1열이나 2열 안에 모두 들어가는 경우에는 스크롤 위치를 유지할 필요가 없다.
  const top = body.scrollTop;

  // 1열 상태에서 overflow 측정
  body.classList.remove('bc-two-col', 'bc-scroll-mode');
  panel.removeAttribute('data-bench-scroll');
  const overflows = body.scrollHeight > body.clientHeight + BENCH_CYCLE_OVERFLOW_EPSILON_PX;
  if (!overflows) return;

  // 2열로 전환 후에도 다 안 들어가면(=3번째 이상의 "overflow column"이 필요한 상태) 1열 +
  // 자동 스크롤 폴백. CSS 멀티컬럼(column-count 고정 + column-fill:auto)은 세로 공간이
  // 모자라면 scrollHeight를 늘리는 대신 열을 옆으로 추가 생성해(스펙상 overflow column은
  // 항상 inline 방향, 즉 가로로 생김) 뒤쪽 항목을 감춰버린다 — 그래서 scrollHeight 비교로는
  // 이 상태를 못 잡는다(패널을 극단적으로 줄이면 스크롤이 전혀 안 뜨던 버그의 원인).
  // 대신 scrollWidth(숨겨진 추가 열까지 포함한 실제 콘텐츠 폭)가 clientWidth를 넘는지로
  // 판정해야 정확하다.
  body.classList.add('bc-two-col');
  const twoColOverflows = body.scrollWidth > body.clientWidth + BENCH_CYCLE_OVERFLOW_EPSILON_PX;
  if (twoColOverflows) {
    body.classList.remove('bc-two-col');
    body.classList.add('bc-scroll-mode');
    panel.setAttribute('data-bench-scroll', 'true');
    body.scrollTop = top;
  }
}

/**
 * lineup-resize.js의 패널 너비/높이 드래그 종료 직후 호출용 — stRerenderActivePanels와 같은 시점에
 * 보이는/숨겨진 교체명단 사이클 패널을 모두 재계산한다. ResizeObserver가 .lp-stat 자체의 크기 변화는
 * 잡아내지만, 드래그 도중에는 .bc-body 안쪽 줄 수/줄바꿈이 같이 바뀌므로 드래그 종료 시점에 한 번 더
 * 정확하게 재확인할 필요가 있다.
 */
function lpBenchCycleRebalanceAll() {
  document.querySelectorAll('.lp-stat [data-bench-home-panel], .lp-stat [data-bench-away-panel]')
    .forEach(lpBenchCycleRebalance);
}
window.lpBenchCycleRebalanceAll = lpBenchCycleRebalanceAll;
window.lpBenchCycleRebalance = lpBenchCycleRebalance;

/** 홈/원정 교체명단 사이클 패널 렌더 + rebalance + ResizeObserver 등록, lp-stat 사이클 가시성 갱신. */
function renderBenchCyclePanels(effectiveData) {
  const cs = (typeof chromaSafe === 'function') ? chromaSafe : (v => v);
  const homeColor = cs(normalizeHexColor(panelState()?.colors?.homeBg, '#2563eb'));
  const awayColor = cs(normalizeHexColor(panelState()?.colors?.awayBg, '#dc2626'));
  const homeSubs = effectiveData?.homeLineup?.substitutes || [];
  const awaySubs = effectiveData?.awayLineup?.substitutes || [];

  window._lpStatBenchData = {
    home: homeSubs.length > 0 ? homeSubs : null,
    away: awaySubs.length > 0 ? awaySubs : null,
  };

  // 제목이 좁아 글씨가 너무 작아질 때 쓸 이름. 닉네임이 있으면 닉네임을 그대로 쓴다.
  const shortName = side => teamNicknameDisplay(effectiveData?.matchInfo, side,
    effectiveData?.matchInfo?.[`${side}TeamNameShort`] || getTeamName(effectiveData, side));
  document.querySelectorAll(':is(.lp-stat,#wt-content) [data-bench-home-panel]').forEach(el => {
    el.innerHTML = buildBenchCyclePanelHtml(homeSubs, getTeamName(effectiveData, 'home'), homeColor, 'home', effectiveData.homeLineup, shortName('home'));
    // DOM 교체 직후 동기적으로 알린다. 다음 rAF의 배치 측정까지 기다리면, 분리된 이전
    // 목록의 scroll 이벤트가 먼저 도착해 자동 이동을 취소하거나 새 목록의 맨 위가 노출된다.
    // stat-cycle.js는 이 이벤트에서 새 .bc-body에 현재 위치와 중단 리스너를 즉시 넘긴다.
    el.dispatchEvent(new CustomEvent('bench-panel:rendered', { bubbles: true }));
  });
  document.querySelectorAll(':is(.lp-stat,#wt-content) [data-bench-away-panel]').forEach(el => {
    el.innerHTML = buildBenchCyclePanelHtml(awaySubs, getTeamName(effectiveData, 'away'), awayColor, 'away', effectiveData.awayLineup, shortName('away'));
    el.dispatchEvent(new CustomEvent('bench-panel:rendered', { bubbles: true }));
  });

  // 스크롤 대상 교체는 위에서 끝내고, 실제 1열/2열/스크롤 배치는 다음 프레임에 측정한다.
  // lpBenchCycleRebalance()가 측정 중 바뀔 수 있는 위치를 보존하므로 진행 시간을 재시작하지 않는다.
  requestAnimationFrame(() => {
    document.querySelectorAll('.lp-stat [data-bench-home-panel], .lp-stat [data-bench-away-panel]').forEach(lpBenchCycleRebalance);
  });

  // 패널 크기 변화(lineup-resize 등) 시 자동 재계산
  if (_benchCycleResizeObs) _benchCycleResizeObs.disconnect();
  if (typeof ResizeObserver !== 'undefined') {
    _benchCycleResizeObs = new ResizeObserver(() => {
      document.querySelectorAll('.lp-stat [data-bench-home-panel], .lp-stat [data-bench-away-panel]').forEach(lpBenchCycleRebalance);
    });
    document.querySelectorAll('.lp-stat').forEach(el => _benchCycleResizeObs.observe(el));
  }

  window.lpStatUpdateVisibility?.();
}

// ─── lp-stat 경기 정보 사이클 패널 ─────────────────────────────────────────

/**
 * 경기 정보 패널의 실제 배경색 근사치.
 * [data-match-info-panel] 자신은 배경이 없고 .lp-stat의 배경(`--panel-bg:
 * rgba(var(--panel-ui-rgb), var(--panel-alpha))`)이 그대로 비친다 — .lp-lineup류가 쓰는
 * `--lp-pitch-alpha`가 아니라 `--panel-alpha`가 실제로 적용되는 값이다(이전엔 이걸 착각해서
 * 유사도 판정이 거의 항상 빗나갔음). 그 값을 페이지 배경(`--bg-ui`) 위에 알파 합성해 추정한다
 * (그린스크린 모드 등으로 `--bg-ui`가 진한 초록이고 패널이 반투명하면 그 색이 비쳐 보임).
 */
function miResolveEffectiveBgHex() {
  if (lpRenderBackgrounds?.info) return lpRenderBackgrounds.info;
  const panelRgb = (typeof parseAnyColor === 'function') ? parseAnyColor(`rgb(${getCSS('--info-panel-rgb') || '11, 18, 32'})`) : null;
  const base = (typeof parseAnyColor === 'function') ? parseAnyColor(normalizeTeamColorHex(getCSS('--bg-ui')) || '#111827') : null;
  if (!panelRgb || !base || typeof rgbToHex !== 'function') return '#0b1220';
  const alpha = clampNum(parseFloat(getCSS('--panel-alpha')), 0, 1, 1);
  const blend = (p, b) => p * alpha + b * (1 - alpha);
  return rgbToHex(blend(panelRgb.r, base.r), blend(panelRgb.g, base.g), blend(panelRgb.b, base.b));
}

// WCAG AA 기준(일반 텍스트 4.5:1)을 기준으로 삼는다. 팀 컬러 유사도(deltaE)는 "두 팀 배지색이
// 구분되는가"를 보는 지표라 톤(초록 vs 청록)만 달라도 안 비슷하다고 판정되기 쉬운데, 여기서
// 문제되는 건 어두운 팀 컬러 글자가 어두운 패널 배경에 묻히는 "명도 대비" 부족이라 밝기 기반
// contrast ratio가 더 맞다.
const MI_LABEL_MIN_CONTRAST = 4.5;
// 테두리(stroke) 색 — 팀 컬러의 보색을 쓰면 팀 컬러에 따라 형광/원색이 튀어나와 눈이 피로할 수
// 있어, 항상 이 고정된 은은한 화이트로 통일한다(완전한 #ffffff보다 살짝 차분하게).
const MI_LABEL_BORDER_COLOR = '#e6e6e6';
/** 밝은 패널에서 흰 팀 컬러 라벨이 사라지지 않게 외곽선의 명도도 맞춘다. */
function miLabelBorderColor() {
  return document.documentElement.dataset.infoTone === 'light' ? '#334155' : MI_LABEL_BORDER_COLOR;
}

/** lp-stat 경기 정보 사이클 패널 HTML 빌드. */
function buildMatchInfoCyclePanel(effectiveData) {
  const matchInfo = effectiveData?.matchInfo || {};
  const cs = (typeof chromaSafe === 'function') ? chromaSafe : (v => v);
  const homeAccent = cs(normalizeHexColor(panelState()?.colors?.homeBg, '#2563eb'));
  const awayAccent = cs(normalizeHexColor(panelState()?.colors?.awayBg, '#dc2626'));
  const effectiveBg = miResolveEffectiveBgHex();

  const leagueName = matchInfo.leagueName || '-';
  const leagueRound = String(matchInfo.leagueRound || '').trim();
  const kickoff = formatBenchKickoffLocal(matchInfo);

  const miRow = (label, value, accentColor) => {
    let labelClass = 'mi-label';
    let labelStyle = '';
    if (accentColor) {
      const styleParts = [`--mi-label-color:${dpEscape(accentColor)}`];
      // 팀 컬러와 패널 배경의 명도 대비가 부족하면(둘 다 어두운 톤이라 글자가 묻히는 경우 등)
      // 테두리를 둘러 구분되게 한다. 보색은 팀 컬러에 따라 형광/원색이 나올 수 있어 눈이
      // 피로하므로, 항상 고정된 은은한 화이트(완전 #fff는 아님)로 통일.
      const contrast = (typeof teamColorContrastRatio === 'function')
        ? teamColorContrastRatio(accentColor, effectiveBg) : 21;
      if (contrast < MI_LABEL_MIN_CONTRAST) {
        styleParts.push(`--mi-label-border-color:${miLabelBorderColor()}`);
        labelClass += ' mi-label-accented';
      }
      labelStyle = ` style="${styleParts.join(';')}"`;
    }
    return `<div class="mi-row">
      <span class="${labelClass}"${labelStyle}>${dpEscape(label)}</span>
      <span class="mi-value">${dpEscape(value || '-')}</span>
    </div>`;
  };

  // 홈/원정 감독, 주심, 경기장은 값을 여기서 바로 채우지 않고 빈 자리(placeholder)만 마련한다 —
  // DOM에 삽입된 뒤 setCoachElement/setRefereeElement(벤치 패널과 동일한 함수)가 API 유무에 따라
  // 텍스트 + 더블클릭 편집 가능 여부(dataset.apiMissing)까지 함께 채워야 캠 큰 화면에서도
  // 캠 작음 화면(벤치 패널 하단)과 똑같이 더블클릭으로 감독/주심을 직접 입력할 수 있다.
  return `<div class="st-title-bar mi-panel-title"${panelFontTitleAttrs('matchInfoNameSize')}>경기 정보</div>
<div class="mi-body">
  <div class="mi-section">
    <div class="mi-row" data-mi-coach="home"><span class="mi-label" style="--mi-label-color:${dpEscape(homeAccent)}">홈 감독</span><span class="mi-value dp-coach-name">-</span></div>
    <div class="mi-row" data-mi-coach="away"><span class="mi-label" style="--mi-label-color:${dpEscape(awayAccent)}">원정 감독</span><span class="mi-value dp-coach-name">-</span></div>
  </div>
  <div class="mi-sep"></div>
  <div class="mi-section">
    <div class="mi-row" data-mi-referee><span class="mi-label">주심</span><span class="mi-value dp-referee-name">-</span></div>
  </div>
  <div class="mi-sep"></div>
  <div class="mi-section">
    ${miRow('대회', leagueName)}
    ${leagueRound ? miRow('라운드', formatRoundKo(leagueRound)) : ''}
    <div class="mi-row" data-mi-venue><span class="mi-label">경기장</span><span class="mi-value dp-venue-name">-</span></div>
    ${miRow('킥오프', kickoff)}
  </div>
</div>`;
}

/** lp-stat 경기 정보 사이클 패널 렌더 — _lpStatMatchInfoAvailable 플래그 갱신.
 *  lpStatUpdateVisibility는 이후 renderBenchCyclePanels에서 한 번만 호출됨.
 *  rawData(원본 fixture)는 setCoachElement/setRefereeElement가 "API가 실제로 값을 제공했는지"
 *  판단하는 기준 — 벤치 패널(교체 명단)과 동일하게 API 값이 없을 때만 더블클릭 편집을 연다. */
function renderMatchInfoCyclePanel(effectiveData, rawData) {
  const hasData = !!(effectiveData?.matchInfo);
  window._lpStatMatchInfoAvailable = hasData;
  const cs = (typeof chromaSafe === 'function') ? chromaSafe : (v => v);
  const homeAccent = cs(normalizeHexColor(panelState()?.colors?.homeBg, '#2563eb'));
  const awayAccent = cs(normalizeHexColor(panelState()?.colors?.awayBg, '#dc2626'));
  document.querySelectorAll(':is(.lp-stat,#wt-content) [data-match-info-panel]').forEach(el => {
    el.innerHTML = hasData ? buildMatchInfoCyclePanel(effectiveData) : '';
    if (!hasData) return;
    setCoachElement(el.querySelector('[data-mi-coach="home"] .dp-coach-name'), effectiveData, rawData, 'home', homeAccent);
    setCoachElement(el.querySelector('[data-mi-coach="away"] .dp-coach-name'), effectiveData, rawData, 'away', awayAccent);
    setRefereeElement(el.querySelector('[data-mi-referee] .dp-referee-name'), effectiveData, rawData);
    setVenueElement(el.querySelector('[data-mi-venue] .dp-venue-name'), effectiveData, rawData);
  });
}

/** 미출전 선수 명단 패널 전체 갱신 — 타이틀/입력버튼/팀명/좌우 리스트. */
function renderInjuryPanel(effectiveData, rawData) {
  const panel = document.getElementById('injuryPanel');
  if (!panel) return;

  // 1) 패널 모드와 수동 입력 버튼 상태를 맞춘다.
  panel.classList.toggle('dp-mode-long', typeof isLongName === 'function' && isLongName('roster'));
  setPanelTitle(panel, '미출전 선수 명단', [
    shouldShowInjuryManualButton(rawData, 'home') ? buildTitleActionButton('injury', 'home') : '',
    shouldShowInjuryManualButton(rawData, 'away') ? buildTitleActionButton('injury', 'away') : '',
  ].filter(Boolean).join(''));

  // 2) 교체명단과 동일한 팀 색 라벨로 좌우 팀명을 갱신한다.
  const cs = (typeof chromaSafe === 'function') ? chromaSafe : (v => v);
  setSideName(panel, 'injury', 'home', getTeamName(effectiveData, 'home'),
    cs(normalizeHexColor(panelState()?.colors?.homeBg, '#2563eb')), cs(normalizeHexColor(panelState()?.colors?.homeText, '#ffffff')));
  setSideName(panel, 'injury', 'away', getTeamName(effectiveData, 'away'),
    cs(normalizeHexColor(panelState()?.colors?.awayBg, '#dc2626')), cs(normalizeHexColor(panelState()?.colors?.awayText, '#ffffff')));

  // 3) raw/effective 어느 쪽이든 데이터가 있는지 판단해 empty 문구를 제어한다.
  const hasHomeInjuryData = Array.isArray(rawData?.homeInjuries) || Array.isArray(effectiveData?.homeInjuries);
  const hasAwayInjuryData = Array.isArray(rawData?.awayInjuries) || Array.isArray(effectiveData?.awayInjuries);

  // 4) 최종 리스트 HTML을 좌우 컬럼에 삽입한다.
  const homeList = panel.querySelector('[data-injury-side="home"] .dp-list');
  const awayList = panel.querySelector('[data-injury-side="away"] .dp-list');
  if (homeList) homeList.innerHTML = buildInjuryListHtml(effectiveData?.homeInjuries, hasHomeInjuryData, { inlineReason: true });
  if (awayList) awayList.innerHTML = buildInjuryListHtml(effectiveData?.awayInjuries, hasAwayInjuryData, { inlineReason: true });
  queueFitInjuryReasons(panel);
}

/**
 * 선발 라인업 패널을 모든 라인업 인스턴스에 동기 렌더한다.
 * 포메이션 + startXi가 모두 유효하면 피치 모드, 아니면 리스트 모드로 자동 전환된다.
 */
// ━━━ [팀 컬러만 바뀐 재렌더] 라인업 DOM을 유지하고 색만 바꾸기 ━━━
// 로고에서 팀 컬러를 뽑은 직후나 테마 탭에서 색을 바꿀 때 라인업 전체를 innerHTML로 다시
// 넣으면 이름 피팅(fitLineupNamePills)을 처음부터 다시 해야 한다(캠 작음 실측 약 380ms).
// 이름 라벨에는 팀 컬러가 없고 피팅은 색을 보지 않으므로, 새 HTML이 직전 HTML과 색 값만
// 다르면 살아 있는 DOM의 색 속성만 바꿔 피팅 결과를 그대로 유지한다. 색 이외의 차이(문구,
// 클래스, 구조)가 하나라도 있으면 기존처럼 innerHTML로 다시 넣는다.
const lpLineupBodyRender = new WeakMap(); // body -> { html, first }: 마지막으로 넣은 HTML과 그 첫 노드

/**
 * 분리된 임시 요소의 CSSStyleDeclaration으로 인라인 스타일 문자열을 정규화한다.
 * 단축 속성 해석은 브라우저에 맡기고 !important 우선순위도 함께 보존한다.
 * 임시 요소는 문서에 연결하지 않으므로 실제 라인업이나 배치를 변경하지 않는다.
 *
 * @param {string|null} styleText 비교할 style 속성. 없으면 빈 스타일로 취급한다.
 * @returns {Map<string, string[]>} 속성명별 [값, 우선순위] 목록.
 */
function lpParseInlineStyle(styleText) {
  const probe = document.createElement('div');
  probe.setAttribute('style', styleText || '');
  const map = new Map();
  for (let i = 0; i < probe.style.length; i += 1) {
    const name = probe.style[i];
    map.set(name, [probe.style.getPropertyValue(name), probe.style.getPropertyPriority(name)]);
  }
  return map;
}

/**
 * 라인업의 색상 변경을 DOM 교체 없이 반영할 수 있는 스타일 속성인지 판단한다.
 * 알려진 색상·배경·그림자·SVG 칠 속성은 허용하고, 커스텀 속성은 이전·이후 값이
 * 모두 비어 있거나 CSS 색상으로 해석 가능한 경우에만 허용한다.
 * 일반 길이·글꼴 속성이 섞이면 false를 반환해 전체 렌더와 피팅 경로로 되돌린다.
 *
 * @param {string} name 브라우저가 정규화한 CSS 속성명.
 * @param {(string|undefined)[]} values 이전 값과 새 값.
 * @returns {boolean} 색상 변경용 부분 갱신에서 허용하는 속성이면 true.
 */
function lpIsColorStyleProperty(name, values) {
  if (/^(color|background(-.*)?|border(-[a-z]+)?-color|outline-color|box-shadow|text-shadow|fill|stroke|caret-color|accent-color)$/.test(name)) return true;
  if (!name.startsWith('--')) return false;
  return values.every(value => !value || CSS.supports('color', value.trim()));
}

/**
 * 직전 HTML(oldHtml)과 새 HTML(newHtml)이 색 값만 다르면 body의 살아 있는 DOM에 색만 반영하고 true.
 * 색 이외의 차이가 있거나 살아 있는 DOM과 대응이 맞지 않으면 아무것도 바꾸지 않고 false.
 * 변경 작업을 먼저 수집하고 전체 비교에 성공한 뒤 적용하므로 실패 시 일부 색만 바뀌지 않는다.
 * 피팅이 인라인 크기나 내부 구조를 바꿨을 수 있으므로 대응을 확신할 수 없는 분기는 포기한다.
 *
 * @param {HTMLElement} body 실제 화면에 연결된 라인업 본문.
 * @param {string} oldHtml 직전 렌더 입력 HTML. 피팅 후 실제 DOM 문자열과는 다를 수 있다.
 * @param {string} newHtml 이번 렌더에서 생성한 HTML.
 * @returns {boolean} 구조를 유지한 채 허용된 속성 변경을 모두 적용할 수 있으면 true.
 */
function lpPatchLineupBodyColors(body, oldHtml, newHtml) {
  /**
   * HTML을 실제 화면에 붙이지 않고 비교용 트리로 해석한다.
   * @param {string} html 비교할 HTML 문자열.
   * @returns {DocumentFragment} 문서와 분리된 비교용 트리.
   */
  const parse = html => { const t = document.createElement('template'); t.innerHTML = html; return t.content; };
  const patches = [];

  // 1. 같은 위치의 노드끼리 비교하며 바꿀 색 속성만 모은다(적용은 전부 확인된 뒤에 한 번에).
  /**
   * 이전·새 트리를 재귀 비교하고 대응하는 실제 노드에 적용할 변경을 수집한다.
   * 이 단계에서는 실제 DOM을 변경하지 않으며, 구조나 비색상 속성이 다르면 즉시 중단한다.
   *
   * @param {Node} oldNode 이전 렌더 입력의 노드.
   * @param {Node} newNode 새 렌더 입력의 노드.
   * @param {Node} liveNode 피팅 결과를 포함하는 실제 화면 노드.
   * @returns {boolean} 이 분기를 안전하게 부분 갱신할 수 있으면 true.
   */
  const walk = (oldNode, newNode, liveNode) => {
    if (oldNode.nodeType !== newNode.nodeType) return false;
    if (oldNode.nodeType !== Node.ELEMENT_NODE && oldNode.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) {
      return oldNode.nodeValue === newNode.nodeValue;
    }
    if (oldNode.nodeType === Node.ELEMENT_NODE) {
      if (oldNode.tagName !== newNode.tagName) return false;
      const names = new Set([...oldNode.getAttributeNames(), ...newNode.getAttributeNames()]);
      for (const name of names) {
        const oldValue = oldNode.getAttribute(name);
        const newValue = newNode.getAttribute(name);
        if (oldValue === newValue) continue;
        if (!liveNode || liveNode.nodeType !== Node.ELEMENT_NODE || liveNode.tagName !== oldNode.tagName) return false;
        if (name === 'fill' || name === 'stroke' || name === 'stop-color') {
          patches.push(() => (newValue == null ? liveNode.removeAttribute(name) : liveNode.setAttribute(name, newValue)));
          continue;
        }
        if (name !== 'style') return false;
        const oldStyle = lpParseInlineStyle(oldValue);
        const newStyle = lpParseInlineStyle(newValue);
        const changed = [...new Set([...oldStyle.keys(), ...newStyle.keys()])]
          .filter(prop => String(oldStyle.get(prop)) !== String(newStyle.get(prop)));
        if (!changed.every(prop => lpIsColorStyleProperty(prop, [oldStyle.get(prop)?.[0], newStyle.get(prop)?.[0]]))) return false;
        // 피팅이 이 요소의 style을 건드리지 않았으면 새 문자열 그대로, 건드렸으면 바뀐 색 속성만 덮는다.
        if (liveNode.getAttribute('style') === oldValue) {
          patches.push(() => liveNode.setAttribute('style', newValue));
        } else {
          patches.push(() => changed.forEach(prop => {
            const next = newStyle.get(prop);
            if (next) liveNode.style.setProperty(prop, next[0], next[1]);
            else liveNode.style.removeProperty(prop);
          }));
        }
      }
    }
    const oldKids = oldNode.childNodes;
    const newKids = newNode.childNodes;
    if (oldKids.length !== newKids.length) return false;
    for (let i = 0; i < oldKids.length; i += 1) {
      if (oldKids[i].isEqualNode(newKids[i])) continue;
      // 차이가 있는 가지만 살아 있는 DOM과 맞춰 본다. 피팅이 자식 구조를 바꾼 곳(이름 라벨 안쪽)에
      // 색 차이가 있으면 대응을 확신할 수 없으므로 포기한다.
      if (!liveNode || liveNode.childNodes.length !== oldKids.length) return false;
      if (!walk(oldKids[i], newKids[i], liveNode.childNodes[i])) return false;
    }
    return true;
  };

  if (!walk(parse(oldHtml), parse(newHtml), body)) return false;
  // 2. 모두 색 차이로 확인됐을 때만 적용한다.
  patches.forEach(apply => apply());
  return true;
}

/**
 * 라인업 패널 본문에 HTML을 넣는다. colorsOnly면 직전 HTML과 색만 다를 때 DOM을 유지하고 색만 바꾼다.
 * DOM을 유지했으면 true(이름 피팅 결과가 그대로 유효), 새로 넣었으면 false.
 * 첫 자식 참조가 바뀌면 다른 코드가 본문을 교체한 것으로 보고 재사용하지 않는다.
 * 두 경로 모두 마지막 입력 HTML과 실제 첫 자식을 저장해 다음 갱신의 기준으로 삼는다.
 *
 * @param {HTMLElement} body HTML을 표시할 라인업 본문.
 * @param {string} html 이번 렌더의 HTML 문자열.
 * @param {boolean} colorsOnly 색상만 바뀌는 경로에서 DOM 재사용을 시도할지 여부.
 * @returns {boolean} 기존 DOM을 유지했으면 true, 본문을 교체했으면 false.
 */
function lpSetLineupBodyHtml(body, html, colorsOnly) {
  const prev = lpLineupBodyRender.get(body);
  // 직전에 이 함수가 넣은 DOM이 그대로 남아 있을 때만(다른 코드가 본문을 바꾸지 않았을 때) 재사용한다.
  const reusable = colorsOnly && prev && prev.first && prev.first === body.firstChild;
  if (reusable && (prev.html === html || lpPatchLineupBodyColors(body, prev.html, html))) {
    lpLineupBodyRender.set(body, { html, first: body.firstChild });
    return true;
  }
  body.innerHTML = html;
  lpLineupBodyRender.set(body, { html, first: body.firstChild });
  return false;
}

/**
 * 수동 편집 등이 반영된 유효 라인업을 캠 큰 화면과 작은 화면의 모든 피치에 표시한다.
 * 원본 경기 데이터는 편집·상태 판정에 필요한 보조 정보로 함께 전달한다.
 * 색상 전용 갱신에서는 구조가 같을 때 DOM과 기존 이름 피팅을 유지하고,
 * 그 외에는 본문을 다시 만든다. 최종 폭 보정과 이름 피팅은 후속 예약 경로에서 처리한다.
 *
 * @param {Object} effectiveData 수동 편집 등을 반영한 표시용 경기 데이터.
 * @param {Object} rawData 원본 경기 데이터.
 * @param {Object} [options={}] 렌더링 옵션.
 * @param {boolean} [options.colorsOnly=false] 색상만 부분 갱신할 수 있는지 확인한다.
 * @returns {void} 라인업 DOM을 갱신하며 대상 패널이 없으면 종료한다.
 */
function renderLineupGrid(effectiveData, rawData, options = {}) {
  // 메인 (캠 큼) + 메인 (캠 작음) 양쪽 페이지에 같은 라인업 패널이 있으므로
  // [data-dp-role="lineup"]가 붙은 모든 인스턴스에 동일하게 렌더.
  const panels = document.querySelectorAll(options.cameraOnly ? '.layout-big [data-dp-role="lineup"]' : '[data-dp-role="lineup"]');
  if (!panels.length) return;

  // 1) 홈/원정 모두 피치 렌더가 가능한지 먼저 판단한다.
  const usePitchMode =
    canRenderPitchMode(effectiveData?.homeLineup) &&
    canRenderPitchMode(effectiveData?.awayLineup);

  // 2) 사용할 마크업(pitch/list)과 이름 길이 모드를 고른다.
  // splitLineup 설정이 ON이면 layout-big에서만 두 피치로 분리 — layout-small은 항상 combined 모드.
  const display = typeof getSetting === 'function' ? getSetting('bigLineupDisplay') : 'all';
  const singleSide = display === 'all' ? null : display;
  const bigUsePitch = singleSide ? canRenderPitchMode(effectiveData?.[`${singleSide}Lineup`]) : usePitchMode;
  const splitOn = typeof isCameraLineupSplit === 'function' && isCameraLineupSplit();
  // 분할 OFF에서는 양 팀 최전방 사이에 이름표 공간을 확보한다.
  // 원정 지원 줄도 덜 올려 최전방과 바로 뒤 중앙 선수 사이의 간격을 유지한다.
  const bigPitchOptions = { awaySupportLiftPct: 1, homeFwLiftPct: 2, balanceSoloForward: true, formationOnly: true, showOutScorers: true };
  const bigCombinedHtml = singleSide ? '' : usePitchMode
    ? buildLineupPitchModeHtml(effectiveData, rawData, bigPitchOptions)
    : buildLineupListModeHtml(effectiveData, rawData);
  const smallCombinedHtml = options.cameraOnly ? '' : usePitchMode
    ? buildLineupPitchModeHtml(effectiveData, rawData, { awaySupportLiftPct: 2, awayFwLiftPct: 2, homeFwLiftPct: 1.5 })
    : buildLineupListModeHtml(effectiveData, rawData);
  const splitHtml = (bigUsePitch && (singleSide || splitOn))
    ? buildLineupSplitPitchModeHtml(effectiveData, rawData, { formationOnly: true, showOutScorers: true, singleSide })
    : singleSide ? `<div class="dp-split dp-lineup-list-wrap">${buildLineupListSideHtml(effectiveData, rawData, singleSide, true)}</div>` : bigCombinedHtml;

  const longMode = typeof isLongName === 'function' && isLongName('lineup');

  // 팀 전환 버튼도 명단과 함께 교체되므로 기존 버튼의 참조는 재사용할 수 없다.
  // 교체 직전에 버튼을 사용 중이었을 때만 새 버튼으로 초점을 옮긴다. 자동 갱신이
  // 다른 입력란의 초점을 빼앗거나 패널의 스크롤 위치를 바꾸지 않도록 한다.
  const restoreSwitchFocus = document.activeElement?.matches('.layout-big .dp-lineup-switch-team');
  // 3) 현재 페이지에 떠 있는 모든 라인업 패널 인스턴스에 같은 결과를 주입한다.
  panels.forEach(panel => {
    const body = ensureLineupPanelScaffold(panel);
    if (!body) return;
    const isBig = !!panel.closest('.layout-big');
    const splitActive = isBig && splitOn && (bigUsePitch || !!singleSide);
    const wrap = panel.closest('.lp-lineup, .lp-lineup-s');
    const classesBefore = `${panel.className}|${wrap?.className || ''}`;
    panel.classList.toggle('dp-mode-long', longMode);
    panel.classList.toggle('dp-mode-split', splitActive);
    // outer .lp-lineup wrapper — aspect-ratio 변경을 위해 같은 클래스 미러.
    if (wrap) wrap.classList.toggle('dp-mode-split', splitActive);
    if (isBig && (bigUsePitch || singleSide) && typeof _lineupSyncSizeMode === 'function') _lineupSyncSizeMode(wrap || panel);
    setPanelTitle(panel, '선발 라인업', '');
    // 패널 모드 클래스가 바뀌면 배치가 달라지므로 색만 바꾸는 경로를 쓰지 않는다.
    const sameMode = classesBefore === `${panel.className}|${wrap?.className || ''}`;
    lpSetLineupBodyHtml(body, isBig ? splitHtml : smallCombinedHtml, !!options.colorsOnly && sameMode);
    // 목록 모드도 교체 명단과 같은 팀 라벨을 사용한다. 공통 갱신 함수를 거쳐
    // 사용자 팀색 변경, 닉네임 편집과 어두운 팀색의 대비 보정까지 함께 유지한다.
    if (!usePitchMode) for (const side of ['home', 'away']) {
      const colors = getLineupSideColors(effectiveData, side);
      setSideName(panel, 'lineup', side, getTeamName(effectiveData, side), colors.bg, colors.text);
    }
  });
  if (restoreSwitchFocus) document.querySelector('.layout-big .dp-lineup-switch-team')?.focus({ preventScroll: true });
}

/**
 * 라인업 1팀치를 전술판(tactics.js)이 기대하는 player 객체 배열로 변환.
 * - 11개 슬롯을 포메이션 grid 순서대로 정렬해 originalIndex 자리에 player 정보 삽입.
 * - _isReal=true 마킹 — tactics 렌더가 포지션 라벨 대신 nameKo를 표시하게 함.
 * - 누락된 슬롯은 null (전술판에서 빈 자리 그대로 표시).
 */
function buildTacticsPlayers(lineup) {
  const labels = getFormationSlotLabels(lineup.formation);
  const slots = getFormationSlotsByGridOrder(lineup.formation);
  const players = Array.from({ length: Math.max(slots.length, labels.length, 11) }, () => null);

  getFormationAssignments(lineup).forEach(({ slot, player }) => {
    // Iter 5-8: tactics-timeline.js의 빈 자리 마커는 토큰 렌더 X (퇴장 선수의 빈 자리).
    if (player?._emptySlot) return;
    players[slot.originalIndex] = {
      _benchKey: typeof tacticsBenchPlayerKey === 'function' ? tacticsBenchPlayerKey(player) : '',
      number: player.number ?? '',
      nameKo: pickName(player, 'lineup') || player.name || '',
      photoUrl: player.photoUrl || '',
      pos: player.pos || inferBasePos(labels[slot.originalIndex]),
      _isReal: true,
    };
  });

  return players;
}

/**
 * 공식 명단은 양 팀이 준비된 뒤 연동하고 지난 경기 명단은 한쪽만 있어도 표시한다.
 * 한쪽이라도 부족하면 null — 전술판은 기본 포메이션으로 대기.
 */
function buildTacticsPayload(effectiveData) {
  if (typeof tacticsBenchApplyFixture === 'function') effectiveData = tacticsBenchApplyFixture(effectiveData);
  const hasFallback = ['home', 'away'].some(side => {
    const team = effectiveData?.[side + 'Lineup'];
    return team?.previousFixture || team?._currentLineup;
  });
  const buildSide = side => {
    const lineup = effectiveData?.[side + 'Lineup'];
    if (!hasValidFormation(lineup) || !hasStartXi(lineup)) {
      // 직전 경기 자료가 한 팀에만 있어도 그 팀의 전술을 배치할 수 있게 한다.
      return hasFallback ? { teamName: getTeamName(effectiveData, side), formation: DETAIL_DEFAULT_FORMATION, players: [], bench: [] } : null;
    }
    return {
      teamName: getTeamName(effectiveData, side),
      formation: lineup.formation,
      players: buildTacticsPlayers(lineup),
      bench: lineup.substitutes || [],
      _currentLineup: lineup._currentLineup,
      previousFixture: lineup.previousFixture ? { fixtureId: lineup.previousFixture.fixtureId } : null,
    };
  };
  const home = buildSide('home'), away = buildSide('away');
  return home && away ? { fixtureId: effectiveData.matchInfo?.fixtureId, home, away } : null;
}

/**
 * fixture 기반 라인업이 사라졌을 때 전술판을 기본 토큰 상태로 되돌린다.
 * 경기 데이터가 없어도 토큰은 유지하고, 이름만 포지션 폴백으로 표시한다.
 */
function clearTacticsLineupSync(data = lineupPanelState.lastFixture) {
  if (
    typeof tacticsApplyLineup === 'function'
    && typeof TACTICS_MOCK_LINEUP !== 'undefined'
    && TACTICS_MOCK_LINEUP
  ) {
    tacticsApplyLineup(TACTICS_MOCK_LINEUP);
    return;
  }

  const pitch = document.getElementById('tactics-pitch');
  if (pitch) pitch.querySelectorAll('.tactics-token, .tactics-ball-token').forEach(node => node.remove());

  if (typeof tacticsState !== 'undefined' && tacticsState) {
    tacticsState.lineup = null;
    tacticsState.sourceLineup = null;
    ['home', 'away'].forEach(side => {
      const select = document.getElementById(`tactics-${side}-fm`);
      if (select) select.value = 'auto';
    });
    tacticsState.homePositions = [];
    tacticsState.awayPositions = [];
  }

  const homeLabel = document.getElementById('tactics-home-label');
  const awayLabel = document.getElementById('tactics-away-label');
  if (homeLabel) homeLabel.textContent = getTeamName(data, 'home');
  if (awayLabel) awayLabel.textContent = getTeamName(data, 'away');
}

/** 전술판에 effectiveData 기반 라인업 적용 시도. payload 만들기 실패면 false. */
function syncTacticsBoard(effectiveData, options = {}) {
  const payload = buildTacticsPayload(effectiveData);
  if (payload && typeof tacticsApplyLineup === 'function') {
    tacticsApplyLineup(payload, options);
    return true;
  }
  if (typeof tacticsState !== 'undefined' && ['home', 'away'].some(side =>
    tacticsState.lineup?.[side]?.previousFixture || tacticsState.lineup?.[side]?._currentLineup)) {
    clearTacticsLineupSync();
  }
  return false;
}


/**
 * 지난 경기 상세 기록에서 읽은 선수별 출전 시간 캐시.
 *   key   - 지난 경기 fixtureId
 *   value - Map(playerId -> 출전 시간(분)). 조회가 끝나기 전에는 빈 Map이라 같은 경기를 두 번 조회하지 않는다.
 * 오늘 경기가 바뀌면 applyLineupPanels()가 비운다.
 */
const lpPreviousMinutes = new Map();
/**
 * 지난 경기 명단에 표시할 교체·카드·골 이벤트를 만든다.
 * 오늘 경기와 같은 evPatchSubstEvents()를 거쳐, OUT이 빈 재교체(투입 후 다시 교체된 선수)도
 * 오늘 경기와 같은 규칙으로 채운다.
 *
 * 처리 순서:
 *  1. 지난 경기 이벤트에 오늘 경기 기준 side를 붙인다. 같은 팀이 그 경기에서는 반대편이었을 수 있다.
 *  2. OUT이 빈 교체가 있고 그보다 앞선 교체가 있는데 요약에 출전 시간이 없으면, 상세 기록을
 *     한 번만 조회한다. 응답이 오면 아직 같은 지난 경기를 보여 주는 중일 때만 다시 그린다.
 *  3. 캐시에 있는 출전 시간을 채운 뒤 evPatchSubstEvents()로 OUT을 추정하고, 집계용 ID를 맞춘다.
 *
 * 참고: 조회가 실패하면 OUT은 빈 채로 남고 경고만 남긴다. 화면에는 영향이 없다.
 *
 * @param {object} source 지난 경기 요약(previousFixture).
 * @param {object} lineup 그 경기의 우리 팀 라인업.
 * @param {'home'|'away'} side 오늘 경기 기준 팀.
 * @param {object[]} stats 그 경기의 선수 기록. 출전 시간을 이 배열에 채운다.
 * @returns {object[]} 집계에 쓸 이벤트.
 */
function lpPreviousMarkers(source, lineup, side, stats) {
  const events = (source.events || []).map(event=>({...event,side}));
  const id = source.fixtureId;
  if (!id || typeof evPatchSubstEvents !== 'function') return events;
  const missing = events.find(evMissingSubOut);
  if (missing && events.some(e=>e.type==='subst' && e.elapsed<missing.elapsed) &&
      !stats.some(p=>p.minutes>0) && typeof fetchFixture==='function') {
    if (!lpPreviousMinutes.has(id)) {
      const entry = new Map();
      lpPreviousMinutes.set(id,entry);
      fetchFixture(id,{silent:true,timeoutMs:10000}).then(data=>{
        if (lpPreviousMinutes.get(id)!==entry) return;
        // evInferSubOut은 경기 시계(matchInfo.elapsed)가 교체 시각보다 충분히 지났을 때만 OUT을 추정한다.
        // 지난 경기 응답(previousFixture)에는 시계가 없으므로 출전 시간과 함께 받은 경기 정보를 보관한다.
        entry.matchInfo = {elapsed:data?.matchInfo?.elapsed, status:data?.matchInfo?.status};
        for (const p of data?.playerStats || []) {
          if (p.playerId>0 && p.minutes>0) entry.set(Number(p.playerId),p.minutes);
        }
        if (entry.size && lineupPanelState.lastFixture?.[side+'Lineup']?.previousFixture?.fixtureId===id) rerenderLineupPanels();
      }).catch(error=>console.warn('지난 경기 출전 시간 조회 실패',id,error));
    }
    for (const p of stats) p.minutes ??= lpPreviousMinutes.get(id).get(Number(p.playerId));
  }
  const data = {matchInfo:{...lpPreviousMinutes.get(id)?.matchInfo,fixtureId:id},[side+'Lineup']:lineup,playerStats:stats,events};
  data.events = evPatchSubstEvents(events,id,data);
  return lpResolveSubstEventIdsForAggregation(data);
}


// ─── 라인업 패널 재렌더 진입점 ──────────────────────────────────────────
// fixture 재적용, 수동 저장/초기화, 페이지 재활성화 시 모두 이 경로로 들어온다.
/**
 * 상세 패널(라인업/벤치/부상) + 전술판 일괄 재렌더.
 *
 * 1) lastFixture 없으면 패널 비우고 종료.
 * 2) buildEffectiveFixtureData로 raw + 수동 override 합성 (mergedData).
 * 3) applySubReflectToFixture로 subReflect=on이면 교체 이벤트 기반 startXi/벤치 swap.
 * 4) 이벤트/평점 lookup 캐시 생성(lineupPanelState.context) — 렌더 헬퍼들이 매 row마다 read.
 * 5) 벤치/부상/라인업 그리드 + 전술판 4개 패널 동시 갱신.
 * 6) 화면 폭 보정 예약에서 최종 배치 후 이름·벤치 하단 피팅과 높이 균형을 맞춘다.
 *    options.colorsOnly(팀 컬러만 바뀜)이고 라인업 DOM을 유지했으면 같은 크기의 패널은 이름 피팅을 생략한다.
 *    options.awaitWidthLock(새 경기로 캠 큼 폭 잠금을 푼 경우)이면 폭이 다시 잠긴 뒤(두 프레임) 맞추고,
 *    그 외에는 다음 프레임 그리기 전에 맞춘다.
 */
function rerenderLineupPanels(options = {}) {
  if (!lineupPanelState.lastFixture) {
    clearLineupPanels();
    return;
  }

  initBenchInjuryPanelObserver();

  // 1) raw fixture + 수동 override를 합성한 표시용 데이터를 만든다.
  // (a) manual override 합성 → (b) subReflect ON이면 교체 이벤트로 startXi/벤치 자동 swap
  const mergedData = buildEffectiveFixtureData(lineupPanelState.lastFixture);
  const effectiveData = applySubReflectToFixture(mergedData);
  // 편집기와 시간 이동의 출발점은 최초 선발이다. 화면용 IN·OUT을 적용한 뒤 저장하면
  // 되감기 시점에도 투입 선수가 선발에 남고 교체 명단에서는 같은 선수가 사라진다.
  lineupPanelState.beforeSubstitutions = mergedData;
  lineupPanelState.lastEffectiveData = effectiveData;
  if (typeof tacticsSyncManualNamesButtonState === 'function') tacticsSyncManualNamesButtonState();
  if (typeof setLineupInitialCollisionContext === 'function') {
    setLineupInitialCollisionContext(effectiveData);
  }

  // Iter 5-3: 라인업 노드/벤치 행에서 사용할 이벤트/평점 lookup을 한 번만 계산해 캐시.
  // 렌더 헬퍼들이 lineupPanelState.context에서 읽어 쓰도록 한다.
  // mergedData.events는 evPatchSubstEvents를 거쳐 null playerId override가 반영됐으므로,
  // rawEvents 대신 mergedData.events를 사용해 재교체 선수 subOut이 올바르게 집계되도록 한다.
  // 추가로 ID는 틀렸지만 이름/닉네임으로 교체가 해석된 경우엔,
  // 마커 집계도 실제로 매칭된 선수 ID를 따라가야 들어온 선수에게 +분 마커가 붙는다.
  const rawEvents = Array.isArray(mergedData?.events) ? mergedData.events : [];
  const markerEvents = typeof lpResolveSubstEventIdsForAggregation === 'function'
    ? lpResolveSubstEventIdsForAggregation(mergedData)
    : rawEvents;
  // 응답 필드명은 'playerStats' (FixtureResponseDto.playerStats — PlayerStatsDto 리스트).
  // 'players'가 아니므로 주의 (CLAUDE.md 표기가 과거에 'players'로 적혀있었지만 실제 backend는 playerStats).
  const rawPlayerStats = Array.isArray(effectiveData?.playerStats) ? effectiveData.playerStats : (Array.isArray(lineupPanelState.lastFixture?.playerStats) ? lineupPanelState.lastFixture.playerStats : []);
  // 지난 경기 기록은 팀별로 분리해 현재 경기의 타임라인과 이벤트 알림에 전달하지 않는다.
  const previous = {};
  for (const side of ['home', 'away']) {
    const lineup = effectiveData[side + 'Lineup'];
    const source = lineup?.previousFixture;
    if (!source) continue;
    const stats = (source.playerStats || []).map(player => ({ ...player, side }));
    previous[side] = {
      eventsByPlayer: lpAggregatePlayerEvents(lpPreviousMarkers(source,lineup,side,stats)),
      ratingByPlayer: lpBuildRatingMap(stats),
      captainSet: lpBuildCaptainSet(stats),
      playerStats: stats,
      includesSubstitutes: source.includesSubstitutes,
    };
  }
  lineupPanelState.context = {
    previous,
    eventsByPlayer: typeof lpAggregatePlayerEvents === 'function' ? lpAggregatePlayerEvents(markerEvents) : new Map(),
    ratingByPlayer: typeof lpBuildRatingMap === 'function' ? lpBuildRatingMap(rawPlayerStats) : new Map(),
    playerStats: rawPlayerStats, // ID가 없는 선수는 팀과 원래 이름으로 같은 경기 스탯을 조회한다.
    captainSet: typeof lpBuildCaptainSet === 'function' ? lpBuildCaptainSet(rawPlayerStats) : new Set(),
  };

  // 2) 상세 패널 3종과 전술판을 같은 기준 데이터로 동시에 갱신한다.
  const panels = [...document.querySelectorAll('#benchPanel, #injuryPanel, [data-dp-role="lineup"]')];
  lpRenderBackgrounds = { panels: new Map(panels.map(panel => [panel, teamPanelBackground(panel)])), info: miResolveEffectiveBgHex() };
  try { renderLineupPanelSet(effectiveData, options); } finally { lpRenderBackgrounds = null; }
  document.dispatchEvent(new Event('lineup:updated'));

  // 3) 화면 폭 보정과 렌더 후 피팅을 같은 예약으로 합친다.
  // 먼저 최종 폭을 잠근 뒤 활성 패널을 맞추며, 숨은 패널은 페이지 활성화 때 맞춘다.
  // 새 경기라 캠 큼 폭 잠금을 풀었을 때만 두 프레임을 기다리고, 같은 경기 갱신(폴링 등)은 다음 프레임 그리기 전에
  // 맞춰 덜 맞춘 라벨이 화면에 보이지 않게 한다(scheduleLineupViewportFit 참고).
  scheduleLineupViewportFit({ nextFrame: !options.awaitWidthLock });
  syncBigLineupCycle();
}

/** 합성한 데이터로 교체·미출전·라인업·전술판·카메라 뷰 명단 패널을 차례로 채운다. */
function renderLineupPanelSet(effectiveData, options) {
  renderBenchPanel(effectiveData, lineupPanelState.lastFixture);
  renderInjuryPanel(effectiveData, lineupPanelState.lastFixture);
  renderLineupGrid(effectiveData, lineupPanelState.lastFixture, { colorsOnly: !!options.colorsOnly });
  // 같은 경기의 갱신에서는 드래그한 좌표를 유지한다. 경기 전환 시에는 앞서 좌표를 비운다.
  // 점수판 선택 전환에서는 보이지 않는 전술판을 전술판을 열 때 그린다(flushTacticsLineup).
  if (options.deferTactics) tacticsLineupPending = true;
  else if (tacticsLineupPending) window.flushTacticsLineup();
  else syncTacticsBoard(effectiveData, { preservePositions: true });
  renderMatchInfoCyclePanel(effectiveData, lineupPanelState.lastFixture);
  renderBenchCyclePanels(effectiveData);
  renderInjuryCyclePanel(effectiveData, lineupPanelState.lastFixture);
}

// 점수판을 선택했을 때 미뤄 둔 전술판 라인업이 있는지.
let tacticsLineupPending = false;
/** 미뤄 둔 전술판 라인업을 그린다. 경기가 바뀐 것이므로 이전 경기의 좌표와 입력 이름을 먼저 비운다. */
window.flushTacticsLineup = () => {
  if (!tacticsLineupPending) return;
  tacticsLineupPending = false;
  clearTacticsLineupSync();
  if (lineupPanelState.lastEffectiveData) syncTacticsBoard(lineupPanelState.lastEffectiveData, { preservePositions: true });
};

/**
 * 외부에서 fixture 데이터를 넘겨 상세 패널 전체를 적용할 때 쓰는 공개 진입점.
 * @param {object|null} fixtureData
 * @param {{deferTactics?:boolean}} [options] deferTactics면 전술판은 전술판을 열 때 그린다
 */
function applyLineupPanels(fixtureData, { deferTactics = false } = {}) {
  if (!fixtureData) {
    clearLineupPanels();
    return;
  }
  // 경기 ID가 실제로 바뀔 때만 전술판 수동 입력 이름을 지운다.
  // 같은 경기를 폴링할 때는 clearTacticsLineupSync를 생략해 전술판 상태를 보존한다.
  const incomingId = String(fixtureData?.matchInfo?.fixtureId ?? '').trim();
  const currentId = String(lineupPanelState.lastFixture?.matchInfo?.fixtureId ?? '').trim();
  if (incomingId !== currentId) {
    resetBigLineupCycle();
    if (!deferTactics) { tacticsLineupPending = false; clearTacticsLineupSync(); }
    // lineup-name-fit.js의 syncBigLineupFullscreenGeometry()가 페이지 로드 시점(=아직 경기
    // 데이터 없음)에 라인업 패널 폭을 한 번 측정해 dataset.lineupWindowWidth에 고정해둔다.
    // 그 캐시가 남아있으면 이후 실제 라인업이 렌더돼도 폭이 재측정되지 않아, 새로고침 없이
    // 경기 ID만 입력했을 때 피치가 로딩 전 크기 그대로 멈춰있는 버그가 있었다. 새 경기로
    // 전환될 때 캐시를 지우고 다음 프레임에 실제 렌더된 폭 기준으로 다시 잠그도록 한다.
    // 사용자가 엣지 핸들로 직접 폭을 고정한 패널(has-w-override/has-edge-override)은
    // syncBigLineupFullscreenGeometry도 건드리지 않는 값이므로 여기서도 그대로 둔다.
    document.querySelectorAll('.layout-big .lp-lineup').forEach(panel => {
      if (panel.classList.contains('has-w-override') || panel.classList.contains('has-edge-override')) return;
      if (typeof _lineupClearFullscreenWidthLock === 'function') _lineupClearFullscreenWidthLock(panel);
      panel.style.removeProperty('width');
    });
  }
  // API가 라인업 없이 playerStats만 준 경우 선발/교체 명단을 추정해 채운 객체로 보관 (lineup-data.js).
  const incoming = inferLineupsFromPlayerStats(fixtureData);
  // 이전 출처와의 비교는 lastFixture를 덮어쓰기 전에, 입력란 복구는 rerenderLineupPanels가
  // 새 표시용 명단을 만든 뒤에 한다. 두 시점을 잇는 콜백에는 변경된 팀만 담긴다.
  const syncDrafts = typeof tacticsSyncPreviousSource === 'function' && tacticsSyncPreviousSource(incoming);
  if (incomingId !== currentId) lpPreviousMinutes.clear();
  lineupPanelState.lastFixture = incoming;
  rerenderLineupPanels({ awaitWidthLock: incomingId !== currentId, deferTactics: deferTactics && (tacticsLineupPending || incomingId !== currentId) });
  if (syncDrafts) syncDrafts();
}

/** fixture가 비워졌을 때 상세 패널과 전술판을 모두 기본 상태로 되돌린다. */
function clearLineupPanels() {
  tacticsLineupPending = false;
  resetBigLineupCycle();
  if (typeof tacticsSyncPreviousSource === 'function') tacticsSyncPreviousSource(null);
  lineupPanelState.lastFixture = null;
  lineupPanelState.beforeSubstitutions = null;
  lineupPanelState.lastEffectiveData = null;
  document.dispatchEvent(new Event('lineup:updated'));
  lineupPanelState.context = null;
  lineupPanelState.manualModal = null;
  if (typeof setLineupInitialCollisionContext === 'function') {
    setLineupInitialCollisionContext(null);
  }
  closeManualPanel();
  resetBenchInjuryPanelHeights();

  const benchPanel = document.getElementById('benchPanel');
  if (benchPanel) {
    setPanelTitle(benchPanel, '교체 명단', '', buildBenchForceRefreshButtonHtml());
    benchPanel.classList.remove('dp-mode-long');
    benchPanel.querySelectorAll('.lp-previous-match').forEach(el => el.remove());
    benchPanel.querySelectorAll('.dp-list').forEach(list => { list.innerHTML = ''; });
    benchPanel.querySelectorAll('.dp-side-name').forEach(el => { el.textContent = 'TEAM'; });
    benchPanel.querySelectorAll('.dp-coach-name, .dp-referee-name, .dp-venue-name').forEach(el => {
      el.textContent = '-';
      el.title = '';
      el.classList.remove('dp-coach-editable', 'dp-coach-editing', 'dp-referee-editable', 'dp-referee-editing', 'dp-venue-editable', 'dp-venue-editing');
      delete el.dataset.coachSide;
      delete el.dataset.apiMissing;
    });
    const leagueEl = benchPanel.querySelector('[data-bench-league] .dp-league-name');
    const kickoffEl = benchPanel.querySelector('[data-bench-kickoff] .dp-kickoff-time');
    if (leagueEl) leagueEl.textContent = '-';
    if (kickoffEl) kickoffEl.textContent = '-';
  }

  const injuryPanel = document.getElementById('injuryPanel');
  if (injuryPanel) {
    setPanelTitle(injuryPanel, '미출전 선수 명단');
    injuryPanel.classList.remove('dp-mode-long');
    injuryPanel.querySelectorAll('.dp-list').forEach(list => { list.innerHTML = ''; });
    injuryPanel.querySelectorAll('.dp-side-name').forEach(el => { el.textContent = 'TEAM'; });
  }

  // 라인업 패널 다중 인스턴스 정리 (메인 캠 큼 + 메인 캠 작음)
  document.querySelectorAll('[data-dp-role="lineup"]').forEach(lineupPanel => {
    const body = ensureLineupPanelScaffold(lineupPanel);
    setPanelTitle(lineupPanel, '선발 라인업');
    lineupPanel.classList.remove('dp-mode-long');
    if (body) body.innerHTML = '';
  });

  clearTacticsLineupSync();
  if (typeof tacticsSyncManualNamesButtonState === 'function') tacticsSyncManualNamesButtonState();

  window._lpStatBenchData = null;
  window._lpStatInjuryCount = 0;
  document.querySelectorAll('.lp-stat [data-injury-cycle-panel]').forEach(panel => {
    panel.replaceChildren();
    delete panel._injuryCycleHtml;
  });
  window._lpStatMatchInfoAvailable = false;
  document.querySelectorAll('.lp-stat [data-match-info-panel]').forEach(el => { el.innerHTML = ''; });
  window.lpStatUpdateVisibility?.();
}


// 테마 탭에서 홈/원정 컬러 변경 시 라인업 토큰/팀 chip도 재렌더 (전술판과 동일한 동작)
document.addEventListener('theme:colors-changed', () => {
  if (!lineupPanelState.lastFixture) return;
  // 승부차기나 득점자 색상을 바꿀 때도 같은 이벤트를 받지만 라인업에는 홈·원정 색상만 반영한다.
  // 색만 바뀌므로 라인업 DOM은 유지하고 색 속성만 바꿔 이름 피팅을 다시 하지 않는다.
  rerenderLineupPanels({ colorsOnly: true });
});

let bigLineupTimer = null;

function resetBigLineupCycle() {
  clearTimeout(bigLineupTimer);
  bigLineupTimer = null;
  if (bigLineupCycleSide) {
    bigLineupCycleSide = null;
    syncRadioUi('bigLineupDisplay');
  }
}

function canCycleBigLineup() {
  const data = lineupPanelState.lastEffectiveData;
  return getSetting('bigLineupAuto') === 'on' && getSetting('bigLineupDisplay') !== 'all'
    && getSetting('bigLineupVisible') === 'on' && !document.hidden
    && document.querySelector('#page-main-big.active')
    && hasStartXi(data?.homeLineup) && hasStartXi(data?.awayLineup);
}

// 같은 경기의 폴링은 남은 시간을 유지하고 수동 전환이나 주기 변경 뒤에는 새로 센다.
function syncBigLineupCycle(restart = false) {
  const enabled = canCycleBigLineup();
  if (restart || !enabled) {
    clearTimeout(bigLineupTimer);
    bigLineupTimer = null;
  }
  if (!enabled || bigLineupTimer !== null) return;
  bigLineupTimer = setTimeout(() => {
    bigLineupTimer = null;
    if (!canCycleBigLineup()) return;
    if (!lineupPanelState.manualModal) {
      bigLineupCycleSide = getSetting('bigLineupDisplay') === 'home' ? 'away' : 'home';
      syncRadioUi('bigLineupDisplay');
      // 이미 반영된 교체·평점 데이터를 사용해 카메라 라인업만 갱신한다.
      renderLineupGrid(lineupPanelState.lastEffectiveData, lineupPanelState.lastFixture, { cameraOnly: true });
      scheduleLineupViewportFit({ nextFrame: true });
    }
    syncBigLineupCycle();
  }, getSetting('bigLineupInterval') * 1000);
}

document.addEventListener('page:activated', () => syncBigLineupCycle(true));
document.addEventListener('visibilitychange', () => syncBigLineupCycle(true));
document.addEventListener('settings:change', event => {
  if (['bigLineupAuto', 'bigLineupInterval', 'bigLineupDisplay', 'bigLineupPosition', 'bigLineupVisible'].includes(event.detail?.category)) {
    syncBigLineupCycle(true);
  }
});

document.addEventListener('click', event => {
  if (!event.target.closest?.('.layout-big .dp-lineup-switch-team')) return;
  setSetting('bigLineupDisplay', getSetting('bigLineupDisplay') === 'home' ? 'away' : 'home');
});

document.addEventListener('settings:change', event => {
  if (!lineupPanelState.lastFixture) return;
  // Iter 5-3: subReflect / per-feature 토글이 바뀌면 라인업 재렌더가 필요.
  // 평점 색상 7구간(ratingColor*)도 변경 시 노드 평점 박스 즉시 갱신.
  const re = ['roster', 'lineup', 'lineupNode', 'teamName',
    'lineupHideInitial', 'lineupShowNumber', 'uiMode', 'panelColor', 'panelAlpha', 'bgColor', 'bgAlpha', 'bgMode',
    'subReflect', 'lineupShowGoals', 'lineupShowCards', 'lineupShowRating', 'lineupShowSubTime',
    'lineupShowOutScorers', 'splitLineup', 'bigLineupPosition', 'bigLineupDisplay', 'leagueLogoPos',
    'ratingColorBelow6', 'ratingColor6', 'ratingColor65',
    'ratingColor7', 'ratingColor8', 'ratingColor9', 'ratingColor95'];
  if (!re.includes(event.detail?.category)) return;
  rerenderLineupPanels();
});

// 원의 아래 끝을 고정한 채 모든 선수와 부착 아이콘에 같은 배율을 적용한다.
function lpTokenGeometry() {
  return [...document.querySelectorAll('.dp-lineup-node')].filter(node => node.getClientRects().length && !node.closest('#settingsBackdrop')).map(node => {
    const rect = node.getBoundingClientRect();
    const scale = Number(getComputedStyle(node).getPropertyValue('--lp-token-scale')) || 1;
    const x = rect.left + rect.width / 2;
    const cameraPitch = node.closest('.layout-big .dp-lineup-vertical-pitch');
    const bounds = { left: -Infinity, right: Infinity, top: -Infinity, bottom: Infinity };
    // 카메라 뷰의 부착 표시는 피치 밖으로 나갈 수 있어도 선수 원은 피치 안에 둔다.
    if (cameraPitch) {
      const pitch = cameraPitch.getBoundingClientRect();
      Object.assign(bounds, { left: pitch.left, right: pitch.right, top: pitch.top, bottom: pitch.bottom });
    }
    for (let parent = node.parentElement; parent; parent = parent.parentElement) {
      const style = getComputedStyle(parent);
      const clip = parent.getBoundingClientRect();
      if (/hidden|clip|auto|scroll/.test(style.overflowX)) {
        bounds.left = Math.max(bounds.left, clip.left);
        bounds.right = Math.min(bounds.right, clip.right);
      }
      if (/hidden|clip|auto|scroll/.test(style.overflowY)) {
        bounds.top = Math.max(bounds.top, clip.top);
        bounds.bottom = Math.min(bounds.bottom, clip.bottom);
      }
    }
    const subLayer = node.nextElementSibling?.matches('.dp-lineup-sub-layer') ? node.nextElementSibling : null;
    const parts = [...node.querySelectorAll('.dp-lineup-circle, .dp-lineup-avatar, .dp-node-badge, .dp-node-rating'), ...(subLayer?.querySelectorAll('.dp-node-badge') || [])]
      .filter(part => part.getClientRects().length).map(part => {
        const r = part.getBoundingClientRect();
        return { left: (r.left - x) / scale, right: (r.right - x) / scale,
          bounds: cameraPitch && part.matches('.dp-node-badge, .dp-node-rating')
            ? { left: 0, right: document.documentElement.clientWidth, top: 0, bottom: document.documentElement.clientHeight } : bounds,
          top: (r.top - rect.bottom) / scale, bottom: (r.bottom - rect.bottom) / scale };
      });
    return { x, bottom: rect.bottom, radius: rect.width / scale / 2, height: rect.height / scale, bounds, parts };
  }).filter(item => item.radius > 0);
}
function lpGetTokenScaleLimit() {
  const nodes = lpTokenGeometry();
  const fits = scale => nodes.every((a, i) => {
    // 팀 이름 라벨은 자체 피팅에 맡기고 선수 원과 부착 표시만 각 경계로 제한한다.
    const inside = a.parts.every(part => a.x + part.left * scale >= part.bounds.left - 0.001
      && a.x + part.right * scale <= part.bounds.right + 0.001
      && a.bottom + part.top * scale >= part.bounds.top - 0.001
      && a.bottom + part.bottom * scale <= part.bounds.bottom + 0.001);
    return inside && nodes.slice(i + 1).every(b => {
      const dy = (a.bottom - a.height * scale / 2) - (b.bottom - b.height * scale / 2);
      return Math.hypot(a.x - b.x, dy) + 0.001 >= (a.radius + b.radius) * scale;
    });
  });
  if (fits(1.5)) return 1.5;
  let low = 0, high = 1.5;
  for (let i = 0; i < 24; i++) {
    const mid = (low + high) / 2;
    if (fits(mid)) low = mid; else high = mid;
  }
  return low;
}
window.lpUpdateTokenScale = function () {
  const requested = Number(getSetting('lineupTokenScale')) / 100 || 1;
  const scale = Math.min(requested, lpGetTokenScaleLimit());
  const previous = Number(document.documentElement.style.getPropertyValue('--lp-token-scale')) || 1;
  document.documentElement.style.setProperty('--lp-token-scale', String(scale));
  // 선수 원의 배율은 이름 맞춤이 끝난 뒤에도 바뀐다. 이때는 OUT 열 간격만 다시 계산한다.
  if (Math.abs(previous - scale) > 0.0001) {
    const rows = document.querySelectorAll('.dp-outscorer-row');
    if (rows.length) {
      resetOutScorerRows(rows);
      fitOutScorerRows(rows);
    }
  }
};
// 재렌더·분할 전환·창 크기 변경 뒤 실제 좌표로 겹침 한도를 다시 계산한다.
let lpTokenScaleFrame = 0;
const lpTokenObserved = new WeakSet();
const lpTokenResize = new ResizeObserver(() => lpScheduleTokenScale());
function lpScheduleTokenScale() {
  if (lpTokenScaleFrame) return;
  lpTokenScaleFrame = requestAnimationFrame(() => {
    lpTokenScaleFrame = 0;
    document.querySelectorAll('.dp-lineup-node').forEach(node => {
      if (!lpTokenObserved.has(node.parentElement)) {
        lpTokenObserved.add(node.parentElement);
        lpTokenResize.observe(node.parentElement);
      }
    });
    window.lpUpdateTokenScale();
  });
}
new MutationObserver(records => {
  if (records.some(record => record.target.closest?.('.lp-lineup, .lp-lineup-s') || [...record.addedNodes].some(node => node.nodeType === 1 && (node.matches('.dp-lineup-node') || node.querySelector('.dp-lineup-node'))))) lpScheduleTokenScale();
}).observe(document.body, { childList: true, subtree: true });
window.addEventListener('resize', lpScheduleTokenScale);
document.addEventListener('settings:change', lpScheduleTokenScale);
lpScheduleTokenScale();
