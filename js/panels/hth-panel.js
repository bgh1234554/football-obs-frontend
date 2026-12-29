/**
 * [상대전적: 팀 조합 캐시와 패널 모드]
 * 현재 경기의 양 팀 ID로 상대전적을 조회하고 이벤트/상대전적/최근 경기 모드 사이를 조정한다.
 *
 * 처리 순서:
 *  1. 양 팀 ID를 확인하고 정렬한 조합 키로 메모리/세션의 6시간 캐시를 찾는다.
 *  2. 같은 조회가 진행 중이면 Promise를 공유하고 없으면 API를 호출한다.
 *  3. 요청 번호와 현재 팀 조합이 맞는 응답만 화면 상태에 반영한다.
 *  4. 경기 결과·이름·로고를 렌더하고 패널 폭에 맞춘 피팅을 적용한다.
 *  5. 이벤트 유무에 따른 자동 모드 전환은 사용자 수동 선택을 침범하지 않도록 구분한다.
 *
 * 팀 조합 캐시는 조회 데이터의 재사용 범위이고, 수동 선택/현재 모드는 화면 상태이다.
 * 동일한 두 팀의 다른 경기에서도 캐시는 공유할 수 있지만 이전 경기의 늦은 렌더는 허용하지 않는다.
 */
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// [상대 전적 패널 — Iter 7]
// fixtureId 로드 시 /api/hth를 호출해 [data-hth-panel]에 렌더링.
// 이벤트가 없는 새 경기에서는 HTH를 표시하고 첫 이벤트에 복귀하되, 수동 선택은 유지한다.
// ev-title-bar 내 토글 버튼으로 수동 전환 가능.
//
// 조회 순서: 홈/원정 팀 ID 정규화 → 6시간 캐시 확인 → 진행 중인 요청 재사용 → API 조회.
// 캐시는 팀 ID를 정렬한 키로 공유하고 sessionStorage에 보관한다.
// 화면 갱신은 요청 번호와 현재 팀 조합이 일치할 때만 수행해 경기 전환 중의 늦은 응답을 걸러낸다.
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

const HTH_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const HTH_CACHE_STORAGE_KEY = 'obs.hth.cache.v1';
const _hthCache = new Map();
// 기본으로 보여 주고 더보기로 한 번에 늘리는 경기 수. 카메라 뷰는 한 페이지에 3경기다.
const HTH_DEFAULT_MATCHES = 12;
const _hthState = {
  mode: 'events',      // 'events' | 'hth' | 'fixtures' | 'others'
  manualSelection: false, // 직접 선택한 화면은 이벤트 갱신으로 전환하지 않는다.
  hthData: null,       // HthResponseDto { matches: HthMatchDto[] }
  fixtureData: null,   // 마지막 fixture 데이터 — 팀 ID 비교용
  cacheKey: '',
  expandedFixtureKey: '',
  extraMatchCount: 0,
  fetchedAt: 0,
  expiresAt: 0,
  fetchPromise: null,
  requestSeq: 0,       // 요청마다 증가 — in-flight 구 응답 식별용
};
window._hthState = _hthState;

/** 만료되지 않은 팀 조합별 상대 전적을 sessionStorage에 저장한다. 저장소 오류는 무시한다. */
function hthPersistCache() {
  try {
    const now = Date.now();
    const entries = {};
    _hthCache.forEach((entry, key) => {
      if (Number(entry?.expiresAt) > now) entries[key] = entry;
    });
    sessionStorage.setItem(HTH_CACHE_STORAGE_KEY, JSON.stringify(entries));
  } catch {}
}

/** 탭에 저장된 유효한 상대 전적 캐시를 메모리로 복원하고 저장소의 만료 항목을 정리한다. */
function hthHydrateCache() {
  try {
    const raw = normalizeMissingValues(JSON.parse(sessionStorage.getItem(HTH_CACHE_STORAGE_KEY) || '{}'));
    const now = Date.now();
    Object.entries(raw || {}).forEach(([key, entry]) => {
      if (entry && Number(entry.expiresAt) > now) _hthCache.set(key, entry);
    });
    hthPersistCache();
  } catch {}
}
hthHydrateCache();

/** 명시된 경기 데이터 → 최근 이벤트 데이터 → 상대 전적에 보관된 경기 순으로 조회 대상을 선택한다. */
function hthGetFixtureData(fixtureData = null) {
  return fixtureData || window._eventsLastData || _hthState.fixtureData || null;
}

/** 경기의 홈·원정 팀 ID를 숫자로 반환한다. 어느 한쪽이라도 없거나 0이면 null을 반환한다. */
function hthGetTeamIds(fixtureData = null) {
  const data = hthGetFixtureData(fixtureData);
  const homeTeamId = Number(data?.matchInfo?.homeTeamId);
  const awayTeamId = Number(data?.matchInfo?.awayTeamId);
  if (!homeTeamId || !awayTeamId) return null;
  return { homeTeamId, awayTeamId };
}

/** 홈·원정이 바뀌어도 캐시를 공유하도록 팀 ID를 숫자순으로 정렬해 키를 만든다. ID가 없으면 빈 문자열. */
function hthGetCacheKey(fixtureData = null) {
  const ids = hthGetTeamIds(fixtureData);
  if (!ids) return '';
  return [ids.homeTeamId, ids.awayTeamId].sort((a, b) => a - b).join(':');
}

/** 유효한 캐시 항목만 반환한다. 만료 항목은 메모리와 저장소에서 제거하고 null을 반환한다. */
function hthGetFreshCacheEntry(cacheKey) {
  if (!cacheKey) return null;
  const entry = _hthCache.get(cacheKey);
  if (!entry) return null;
  if (Number(entry.expiresAt) <= Date.now()) {
    _hthCache.delete(cacheKey);
    hthPersistCache();
    return null;
  }
  return entry;
}

/** 양 팀 ID로 캐시 키를 만들 수 있어 상대 전적의 조회 대상을 특정할 수 있는지 반환한다. */
function hthCanLoadForFixture(fixtureData = null) {
  return !!hthGetCacheKey(fixtureData);
}

/** 현재 패널 데이터가 요청한 팀 조합과 일치하고 아직 만료되지 않았는지 검사한다. */
function hthCurrentDataIsFresh(fixtureData = null) {
  const cacheKey = hthGetCacheKey(fixtureData);
  return !!cacheKey
    && _hthState.cacheKey === cacheKey
    && !!_hthState.hthData
    && Number(_hthState.expiresAt) > Date.now();
}

/**
 * 이 팀 조합의 상대 전적에 실제로 표시할 과거 경기가 있는지.
 * hthCanLoadForFixture는 "조회를 시도할 수 있는지"(팀 ID 존재 여부)만 보고, 실제 결과가
 * 0건인 상대 조합(맞대결 이력이 없는 팀 등)도 항상 true를 반환한다 — 그래서 stat-cycle.js의
 * 자동 전환 목록(lpStatAvailableModes)이 "표시할 데이터가 없는 패널은 건너뛴다"는 다른 모드들
 * (stats 등)과 다르게 상대전적만 빈 패널로 계속 순환에 남아있었다.
 * 아직 이 조합으로 데이터를 불러온 적이 없으면(fetch 전/다른 조합 캐시) 판정을 보류하고
 * true를 반환 — 로드가 끝나면 다음 호출 때 실제 결과로 정확히 재판정된다.
 */
function hthHasMatchesForFixture(fixtureData = null) {
  if (!hthCurrentDataIsFresh(fixtureData)) return true;
  return Array.isArray(_hthState.displayMatches) && _hthState.displayMatches.length > 0;
}

/** 모든 상대 전적 패널의 본문을 로딩·실패 메시지로 교체하고 제목 바를 다시 만든다. */
function hthRenderStatus(message) {
  document.querySelectorAll('[data-hth-panel]').forEach(container => {
    const titleBar = hthCreateTitleBar(container);
    const status = document.createElement('div');
    status.className = 'ev-empty';
    status.textContent = message;
    container.replaceChildren(titleBar, status);
  });
}

// fixture.js의 FT_STALE_AFTER_MS(폴링 종료 기준)와 동일한 값 — "경기가 확실히 끝났다"고
// 볼 수 있는 공통 기준을 두 곳에서 같이 쓴다.
const HTH_PAST_MATCH_STALE_AFTER_MS = 4 * 60 * 60 * 1000;

/**
 * 킥오프로부터 4시간이 지난 경기만 상대 전적으로 유효.
 * API가 두 팀의 향후 예정 경기(같은 시즌 역대전 등)까지 목록에 섞어 내려주는 경우가 있는데,
 * 아직 열리지 않았거나 진행 중인 경기는 스코어가 확정되지 않아 상대 전적에 포함시키면 안 된다.
 * 이전에는 "오늘 0시 이전 킥오프"만 걸렀는데, 그러면 당일 킥오프한 경기는 이미 종료됐어도
 * (예: 오전 경기가 저녁에 끝난 경우) 영원히 상대 전적에 반영되지 않는 버그가 있었다 —
 * 날짜 대신 킥오프 후 경과 시간으로 판단해 당일 경기도 4시간 지나면 자연스럽게 포함된다.
 * 점수가 비어 있는 경기는 시간이 지났어도 결과를 모르므로 0-0 무승부로 세지 않게 뺀다.
 * 날짜 파싱이 안 되는 항목은 걸러낼 근거가 없으므로 안전하게 표시 쪽(true)으로 둔다.
 */
function hthIsPastMatch(match) {
  if (match && (match.homeScore === null || match.awayScore === null)) return false;
  if (!match?.date) return true;
  const d = new Date(match.date);
  if (isNaN(d.getTime())) return true;
  return (Date.now() - d.getTime()) >= HTH_PAST_MATCH_STALE_AFTER_MS;
}

/** hthIsPastMatch 필터를 배열에 적용. 렌더링뿐 아니라 스크롤 속도 등 크기 계산도 이 결과를 공유한다. */
function hthFilterPastMatches(matches) {
  return (Array.isArray(matches) ? matches : []).filter(hthIsPastMatch);
}

/** 승자 판정: 'home' | 'away' | 'draw' */
function hthGetWinner(match) {
  if (match.homePenaltyScore != null) {
    if (match.homePenaltyScore > match.awayPenaltyScore) return 'home';
    if (match.awayPenaltyScore > match.homePenaltyScore) return 'away';
    return 'draw';
  }
  if (match.homeScore > match.awayScore) return 'home';
  if (match.awayScore > match.homeScore) return 'away';
  return 'draw';
}

/**
 * 승자 팀 ID가 현재 fixture의 홈/원정 중 어느 쪽인지 반환.
 * 테마 CSS 변수(--home-bg / --away-bg) 선택에 사용.
 */
function hthGetColorSide(match, fixtureData) {
  const winner = hthGetWinner(match);
  if (winner === 'draw') return 'draw';
  const homeId = Number(fixtureData?.matchInfo?.homeTeamId);
  const awayId = Number(fixtureData?.matchInfo?.awayTeamId);
  const winnerId = winner === 'home' ? Number(match.homeTeamId) : Number(match.awayTeamId);
  if (homeId && winnerId === homeId) return 'home';
  if (awayId && winnerId === awayId) return 'away';
  return 'unknown';
}

/**
 * 상대전적 패널 위쪽의 기록 줄("팀 배지 / 최근 N경기 / 승 무 패")을 채운다.
 *
 * 계산:
 *   - 지금 화면에 표시하는 경기(_hthState.displayMatches)만 센다. 더보기로 늘리면 함께 늘어난다.
 *   - 과거 경기의 홈/원정이 오늘과 뒤바뀌어도 hthGetColorSide()로 현재 홈팀 기준 승패를 구한다.
 *   - 점수가 없는 경기(연기·취소)는 세지 않는다. 센 경기가 없으면 줄 전체를 숨긴다.
 *
 * 참고: 배지는 현재 홈팀의 팀 컬러를 쓴다. 세 칸은 CSS 그리드로 "최근 N경기"를 패널 가운데에 둔다.
 *
 * @param {HTMLElement} record .lp-hth-record 요소.
 * @param {object} data 현재 경기 데이터.
 */
function hthFillRecord(record,data) {
  const totals={home:0,draw:0,away:0};
  for (const match of _hthState.displayMatches || []) {
    if (match.homeScore==null || match.awayScore==null) continue;
    const result=hthGetColorSide(match,data);
    if (result in totals) totals[result]++;
  }
  const count=totals.home+totals.draw+totals.away;
  record.hidden=!count;
  record.innerHTML='<span>최근 '+count+'경기</span><strong><i class="tf-win">'+totals.home+'승</i> <i class="tf-draw">'+totals.draw+'무</i> <i class="tf-loss">'+totals.away+'패</i></strong>';
  const team=document.createElement('b');
  team.textContent=getTeamName(data,'home') || '홈팀';
  team.title=team.textContent+' (홈팀) 기준';
  // 카메라 뷰의 좁은 줄에서 전체 이름이 넘치면 hthCheckMetaWrap()이 단축명으로 바꾼다.
  const info=data?.matchInfo;
  team.dataset.longName=teamNicknameDisplay(info,'home',info?.homeTeamName || team.textContent);
  team.dataset.shortName=teamNicknameDisplay(info,'home',info?.homeTeamNameShort || team.textContent);
  const colors=getLineupSideColors(data,'home');
  team.style.background=colors.bg;
  team.style.color=colors.text;
  record.prepend(team);
}

/** ISO-8601 날짜 → 한국 형식 (2024. 10. 6.) */
function hthFormatDate(isoDate) {
  if (!isoDate) return '';
  const d = new Date(isoDate);
  if (isNaN(d.getTime())) return String(isoDate);
  return d.toLocaleDateString('ko-KR', { year: 'numeric', month: 'short', day: 'numeric' });
}

/**
 * state.homeLogo/awayLogo는 이미 teamLogo 설정(logo/fa)이 반영된 URL.
 * match 팀 ID가 현재 fixture 팀과 일치하면 state 값을 사용하고, 아니면 fallbackLogo로 폴백.
 */
function hthResolveLogoUrl(teamId, fallbackLogo, fixtureData) {
  const m = fixtureData?.matchInfo;
  if (!m) return fallbackLogo;
  if (Number(teamId) === Number(m.homeTeamId)) return (typeof state !== 'undefined' && panelState().homeLogo) || fallbackLogo || m.homeTeamLogo;
  if (Number(teamId) === Number(m.awayTeamId)) return (typeof state !== 'undefined' && panelState().awayLogo) || fallbackLogo || m.awayTeamLogo;
  return fallbackLogo;
}

/** HTH 경기 한 줄 row DOM 생성 */
function hthCreateRow(match, fixtureData, panelBackground) {
  // 상대전적 API에 없는 단축명은 현재 경기의 같은 팀 ID에서 가져온다.
  const shortName = side => {
    const info = fixtureData?.matchInfo || {};
    const sameSide = ['home', 'away'].find(key => Number(info[`${key}TeamId`]) > 0 && Number(info[`${key}TeamId`]) === Number(match[`${side}TeamId`]));
    return teamNicknameDisplay(match, side, match[`${side}TeamNameShort`] || (sameSide && info[`${sameSide}TeamNameShort`]) || match[`${side}TeamName`] || '');
  };
  const winner = hthGetWinner(match);
  const colorSide = hthGetColorSide(match, fixtureData);

  const row = document.createElement('div');
  row.className = `hth-row hth-bar-${colorSide}`;

  const bar = document.createElement('div');
  bar.className = 'hth-bar';
  if (colorSide === 'home' || colorSide === 'away') {
    const cs = typeof chromaSafe === 'function' ? chromaSafe : (v => v);
    const colors = typeof state !== 'undefined' ? panelState()?.colors : {};
    const bg = cs(colors?.[`${colorSide}Bg`] || getCSS(`--${colorSide}-bg`));
    const text = cs(colors?.[`${colorSide}Text`] || getCSS(`--${colorSide}-text`) || '#ffffff');
    bar.style.setProperty(`--${colorSide}-bg`, bg); // 막대 배경(hth-panel.css)이 :root의 선택된 점수판 색 대신 쓴다
    teamOutlineLowContrast(bar, bg, text, panelBackground);
  }
  row.appendChild(bar);

  const content = document.createElement('div');
  content.className = 'hth-content';

  // ── 점수 행: [홈 로고+이름] [점수 중앙] [원정 이름+로고] ──
  const scoreRow = document.createElement('div');
  scoreRow.className = 'hth-score-row';

  // 홈팀
  const homeSide = document.createElement('div');
  homeSide.className = 'hth-team-side hth-team-home';
  const homeLogoUrl = hthResolveLogoUrl(match.homeTeamId, match.homeTeamLogo, fixtureData);
  if (homeLogoUrl) {
    const box = document.createElement('span');
    box.className = 'hth-logo-box';
    const img = document.createElement('img');
    img.alt = match.homeTeamName || 'HOME';
    img.className = 'hth-logo';
    box.appendChild(img);
    homeSide.appendChild(box);
    if (typeof LogoTrim !== 'undefined') LogoTrim.render(img, homeLogoUrl);
    else img.src = homeLogoUrl;
  }
  const homeNameEl = document.createElement('span');
  homeNameEl.className = 'hth-team-name';
  homeNameEl.dataset.longName = teamNicknameDisplay(match, 'home', match.homeTeamName || match.homeTeamNameShort || '');
  homeNameEl.dataset.shortName = shortName('home');
  homeNameEl.textContent = getSetting('teamName') === 'long' ? homeNameEl.dataset.longName : homeNameEl.dataset.shortName;
  bindTeamNicknameLabel(homeNameEl, match, 'home');
  homeSide.appendChild(homeNameEl);

  // 점수 중앙
  const scoreCenter = document.createElement('div');
  scoreCenter.className = 'hth-score-center';

  const scoreMain = document.createElement('div');
  scoreMain.className = 'hth-score-main';

  const homeScoreEl = document.createElement('span');
  homeScoreEl.className = `hth-score ${
    winner === 'home' ? 'hth-score-win' : winner === 'draw' ? 'hth-score-draw' : 'hth-score-loss'
  }`;
  homeScoreEl.textContent = String(match.homeScore);

  const scoreSep = document.createElement('span');
  scoreSep.className = 'hth-score-sep';
  scoreSep.textContent = ' - ';

  const awayScoreEl = document.createElement('span');
  awayScoreEl.className = `hth-score ${
    winner === 'away' ? 'hth-score-win' : winner === 'draw' ? 'hth-score-draw' : 'hth-score-loss'
  }`;
  awayScoreEl.textContent = String(match.awayScore);

  scoreMain.append(homeScoreEl, scoreSep, awayScoreEl);
  scoreCenter.appendChild(scoreMain);

  if (match.homePenaltyScore != null) {
    const pk = document.createElement('div');
    pk.className = 'hth-pk-score';
    const pkHomeWin = match.homePenaltyScore > match.awayPenaltyScore;
    const pkHomeEl = document.createElement('span');
    pkHomeEl.className = pkHomeWin ? 'hth-score-win' : 'hth-score-loss';
    pkHomeEl.textContent = String(match.homePenaltyScore);
    const pkSepEl = document.createElement('span');
    pkSepEl.className = 'hth-pk-sep';
    pkSepEl.textContent = '-';
    const pkAwayEl = document.createElement('span');
    pkAwayEl.className = !pkHomeWin ? 'hth-score-win' : 'hth-score-loss';
    pkAwayEl.textContent = String(match.awayPenaltyScore);
    pk.append('PK (', pkHomeEl, pkSepEl, pkAwayEl, ')');
    scoreCenter.appendChild(pk);
  }

  // 원정팀
  const awaySide = document.createElement('div');
  awaySide.className = 'hth-team-side hth-team-away';
  const awayNameEl = document.createElement('span');
  awayNameEl.className = 'hth-team-name';
  awayNameEl.dataset.longName = teamNicknameDisplay(match, 'away', match.awayTeamName || match.awayTeamNameShort || '');
  awayNameEl.dataset.shortName = shortName('away');
  awayNameEl.textContent = getSetting('teamName') === 'long' ? awayNameEl.dataset.longName : awayNameEl.dataset.shortName;
  bindTeamNicknameLabel(awayNameEl, match, 'away');
  awaySide.appendChild(awayNameEl);
  const awayLogoUrl = hthResolveLogoUrl(match.awayTeamId, match.awayTeamLogo, fixtureData);
  if (awayLogoUrl) {
    const box = document.createElement('span');
    box.className = 'hth-logo-box';
    const img = document.createElement('img');
    img.alt = match.awayTeamName || 'AWAY';
    img.className = 'hth-logo';
    box.appendChild(img);
    awaySide.appendChild(box);
    if (typeof LogoTrim !== 'undefined') LogoTrim.render(img, awayLogoUrl);
    else img.src = awayLogoUrl;
  }

  scoreRow.append(homeSide, scoreCenter, awaySide);
  content.appendChild(scoreRow);

  // ── 메타 행: [시즌·리그·라운드  LEFT] [경기장·날짜  RIGHT] ──
  // 공간 충분하면 한 줄(좌/우), 부족하면 두 줄(가운데) — hthCheckMetaWrap()이 wrap 감지 후 클래스 부여
  const metaRow = document.createElement('div');
  metaRow.className = 'hth-meta-row';

  const metaLeft = document.createElement('span');
  metaLeft.className = 'hth-meta hth-meta-left';
  metaLeft.textContent = [
    match.season ? `${match.season}/${String(match.season + 1).slice(-2)}` : '',
    match.leagueName || '',
    formatRoundKo(match.leagueRound),
  ].filter(Boolean).join(' · ');

  const metaRight = document.createElement('span');
  metaRight.className = 'hth-meta hth-meta-right';
  const venue = [match.venueName, match.venueCity].filter(Boolean).join(', ');
  metaRight.textContent = [venue, hthFormatDate(match.date)].filter(Boolean).join(' · ');
  metaRight.title = metaRight.textContent;
  // 한 줄에 안 들어가면 hthCheckMetaWrap()이 뒤쪽 문구로 바꾼다. "Falmer, East Sussex" -> "Falmer" -> 도시 생략.
  if (match.venueName && match.venueCity) {
    metaRight._hthTexts = [...new Set([venue, `${match.venueName}, ${match.venueCity.split(',')[0]}`, match.venueName]
      .map(place => [place, hthFormatDate(match.date)].filter(Boolean).join(' · ')))];
  }
  const details=document.createElement('span');
  details.className='wt-match-details';
  for (const text of [metaLeft.textContent,venue,hthFormatDate(match.date)]) {
    if (!text) continue;
    const line=document.createElement('span');
    line.textContent=text;
    details.append(line);
  }
  details.title=Array.from(details.children,el=>el.textContent).join('\n');

  metaRow.append(metaLeft, metaRight);
  content.appendChild(metaRow);
  content.appendChild(details);

  row.appendChild(content);
  return row;
}

/** HTH 패널 제목 바 ('← 이벤트' 토글 버튼 + '상대 전적' 타이틀).
 *  lp-stat 컨텍스트에서는 cycle 버튼이 이미 있으므로 전환 버튼만 생략한다. */
function hthCreateTitleBar(container) {
  const isStatPanel = container?.closest?.('.lp-stat');

  const titleBar = document.createElement('div');
  titleBar.className = 'ev-title-bar';

  if (!isStatPanel && typeof window.createSmallPanelModeButtons === 'function') {
    titleBar.appendChild(window.createSmallPanelModeButtons('hth', hthGetFixtureData()));
  }

  const title = document.createElement('div');
  title.className = 'ev-title';
  bindPanelFontTitle(title, 'hthNameSize');
  title.textContent = '상대 전적';
  titleBar.appendChild(title);

  return titleBar;
}
/**
 * 화면에 표시되는 상대전적의 팀명과 메타정보를 실제 패널 폭에 맞춰 배치한다.
 *
 * 팀명은 전체 이름, 단축명, 글씨 축소 순서로 조정하고, 메타정보는 한 줄에 좌우로
 * 배치할 수 없을 때 두 줄 가운데 정렬로 바꾼다. 숨겨진 패널은 폭을 측정할 수 없으므로
 * 제외하며, 해당 패널이 표시될 때 hthScheduleMetaWrap()이 다시 측정을 예약한다.
 *
 * 카메라 뷰(.lp-stat)와 대시보드 뷰(.lp-events-s)는 글씨가 커서 팀명을 두 줄, 단어 단위 줄바꿈까지만 허용한다. 넘치면 전체 이름을
 * 설정 크기의 80%(최소 13px)까지 줄여 보고, 그래도 넘칠 때만 단축명으로 바꾼다. 메타정보와 기록 줄의 팀 라벨도 한 줄에 맞춘다.
 *
 * 중요한 것은 DOM 쓰기와 읽기의 순서다. 선수나 경기 행마다 글자를 바꾸고 즉시 크기를
 * 읽으면 매번 강제 레이아웃이 발생해 긴 목록을 스크롤하는 프레임이 막힌다. 같은 단계의
 * 변경을 모든 행에 먼저 적용한 뒤 결과를 일괄 측정하는 순서를 유지해야 한다.
 *
 * 직접 호출하면 즉시 배치를 마친다. 가시성 변경, resize, 설정 이벤트처럼 같은 프레임에
 * 여러 번 발생하는 경로에서는 중복 작업을 합치는 hthScheduleMetaWrap()을 사용한다.
 *
 * @returns {void}
 */
function hthCheckMetaWrap() {
  // 팀 이름 설정을 우선 적용하고 풀네임 모드에서만 폭에 따라 단축명으로 줄인다.
  const useLong = getSetting('teamName') === 'long';
  const panels = [...document.querySelectorAll('[data-hth-panel]')]
    .filter(panel => panel.getClientRects().length && panel.clientWidth);
  const labels = panels.flatMap(panel => [...panel.querySelectorAll('.hth-team-name[data-long-name]')]);
  // Range는 줄 안에서도 글자 조각별 사각형을 반환할 수 있다. 사각형 개수가 아니라
  // 같은 top 좌표를 묶어 실제 줄 수를 센다. 소수점 좌표 차이는 반올림해 한 줄로 취급한다.
  const lineCount = label => {
    const range = document.createRange();
    range.selectNodeContents(label);
    return new Set([...range.getClientRects()].map(rect => Math.round(rect.top))).size;
  };
  // 모든 쓰기를 끝낸 뒤 한꺼번에 측정한다. 행마다 DOM 변경→측정을 반복하면
  // 긴 목록에서 수십~수백 번 강제 레이아웃이 발생해 스크롤 프레임을 막는다.
  labels.forEach(label => {
    // 이전에 좁은 폭에서 적용한 축소를 먼저 해제해야, 패널이 넓어졌을 때 전체 이름과
    // 기본 글씨 크기로 돌아갈 수 있다. 이전 측정 결과를 다음 측정의 기준으로 쓰지 않는다.
    label.style.fontSize = '';
    label.textContent = useLong ? label.dataset.longName : label.dataset.shortName;
  });
  // 전체 이름을 선호하되 세 줄 이상이면 단축명을 시험한다. 단축명도 세 줄 이상이면
  // 줄 수 제한에 실질적인 이점이 없으므로 전체 이름을 복원한 뒤 글씨 크기로 해결한다.
  const LARGE = '.lp-stat, .lp-events-s';
  const camera = new Set(labels.filter(label => label.closest(LARGE)));
  // 카메라 뷰는 단어 수보다 줄 수가 많으면 단어 중간에서 끊긴 것이므로 두 줄이어도 넘친 것으로 본다.
  const overflows = label => camera.has(label)
    ? lineCount(label) > Math.min(2, label.textContent.trim().split(/\s+/).length) : lineCount(label) >= 3;
  /** 카메라 뷰 팀명을 minimum(px)까지 단계별로 함께 줄이고, 그래도 넘치는 라벨을 돌려준다. */
  const shrinkNames = (targets, minimum) => {
    let left = targets.filter(overflows).map(label => ({ label, size: parseFloat(getComputedStyle(label).fontSize) }));
    const failed = [];
    for (const ratio of [.9, .82, .75, .66, .58]) {
      left = left.filter(item => item.size * ratio >= minimum(item.size) || (failed.push(item.label), false));
      if (!left.length) break;
      left.forEach(({ label, size }) => { label.style.fontSize = `${size * ratio}px`; });
      left = left.filter(({ label }) => overflows(label));
    }
    return [...failed, ...left.map(item => item.label)];
  };
  const shortened = useLong ? [...shrinkNames([...camera], size => Math.max(13, size * .8)),
    ...labels.filter(label => !camera.has(label) && overflows(label))] : [];
  shortened.forEach(label => { label.style.fontSize = ''; });
  shortened.forEach(label => { label.textContent = label.dataset.shortName; });
  const fallback = shortened.filter(label => !camera.has(label) && lineCount(label) >= 3);
  fallback.forEach(label => { label.textContent = label.dataset.longName; });
  // 카메라 뷰의 한 줄짜리 글자(경기 정보, 기록 줄의 팀 라벨)는 넘친 폭만큼 한 번에 줄인다.
  const bigPanels = panels.filter(panel => panel.closest(LARGE));
  const records = bigPanels.flatMap(panel => [...panel.querySelectorAll('.lp-hth-record b[data-long-name]')]);
  const lines = [...bigPanels.flatMap(panel => [...panel.querySelectorAll('.hth-meta')]), ...records];
  records.forEach(label => { label.textContent = useLong ? label.dataset.longName : label.dataset.shortName; });
  lines.forEach(line => { if (line._hthTexts) line.textContent = line._hthTexts[0]; });
  lines.forEach(line => { line.style.fontSize = ''; line.style.whiteSpace = 'nowrap'; });
  const wide = label => label.scrollWidth > label.clientWidth + 1;
  // 라벨의 안쪽 여백은 글씨를 줄여도 그대로라 글자가 쓰는 폭끼리만 비교한다.
  const widthRatio = line => {
    const css = getComputedStyle(line), padding = parseFloat(css.paddingLeft) + parseFloat(css.paddingRight);
    return (line.clientWidth - padding - 1) / (line.scrollWidth - padding);
  };
  const shortRecords = records.filter(label => wide(label) && widthRatio(label) < .8);
  shortRecords.forEach(label => { label.textContent = label.dataset.shortName; });
  // 경기장 줄이 80%보다 더 줄어야 하면 글씨를 더 줄이는 대신 도시를 짧게 하거나 뺀다.
  for (const step of [1, 2]) {
    const long = lines.filter(line => line._hthTexts?.[step] && wide(line) && widthRatio(line) < .8);
    long.forEach(line => { line.textContent = line._hthTexts[step]; });
  }
  const narrowed = lines.filter(wide).map(line => ({ line,
    size: parseFloat(getComputedStyle(line).fontSize), ratio: widthRatio(line) }));
  // 한 경기만 두 줄이 되어도 모든 페이지의 경기 수가 줄므로 75%까지는 한 줄로 줄이고, 그래도 넘치면 두 줄로 넘긴다.
  narrowed.forEach(({ line, size, ratio }) => {
    if (ratio < .75 && line.matches('.hth-meta')) line.style.whiteSpace = '';
    else line.style.fontSize = `${Math.floor(size * Math.max(.75, ratio) * 10) / 10}px`;
  });
  // 단축명도 넘치면 12px까지 줄인다.
  shrinkNames(useLong ? shortened.filter(label => camera.has(label)) : [...camera], () => 12);
  // 세 줄은 그대로 허용하며 네 줄부터만 0.5px씩 줄인다. 매 반복에서도 모든 대상의
  // 크기를 먼저 쓰고 줄 수를 함께 읽어, 이름마다 별도 레이아웃을 강제하지 않는다.
  // 최소 1px에서 멈추므로 극단적으로 좁은 영역에서도 반복이 끝난다.
  let oversized = labels.map(label => ({ label, size: parseFloat(getComputedStyle(label).fontSize) }))
    .filter(({ label, size }) => size > 1 && lineCount(label) > 3);
  while (oversized.length) {
    oversized.forEach(item => {
      item.size = Math.max(1, item.size - 0.5);
      item.label.style.fontSize = `${item.size}px`;
    });
    oversized = oversized.filter(({ label, size }) => size > 1 && lineCount(label) > 3);
  }
  const rows = panels.flatMap(panel => [...panel.querySelectorAll('.hth-meta-row')]);
  // 기존 두 줄 클래스를 모두 해제한 자연 배치에서 줄바꿈을 측정한다. 클래스를 남겨 두면
  // 폭이 넓어져도 항상 두 줄로 측정돼 한 줄 배치로 돌아오지 못한다. 읽기를 끝낸 뒤에만
  // 클래스를 일괄 적용해 행마다 레이아웃을 다시 계산하는 일을 피한다.
  rows.forEach(row => row.classList.remove('hth-meta-row-wrapped'));
  const wrapped = rows.map(row => {
    const left = row.querySelector('.hth-meta-left'), right = row.querySelector('.hth-meta-right');
    return !!left && !!right && right.getBoundingClientRect().top > left.getBoundingClientRect().bottom - 2;
  });
  rows.forEach((row, index) => row.classList.toggle('hth-meta-row-wrapped', wrapped[index]));
}
let _hthMetaWrapFrame = null;
/**
 * 여러 상대전적 배치 요청을 다음 애니메이션 프레임의 한 번의 측정으로 합친다.
 *
 * 데이터 렌더, 패널 표시, ResizeObserver가 같은 변경에 연달아 반응할 수 있다.
 * 이미 예약된 프레임이 있으면 추가 예약 없이 최신 DOM을 그 프레임에서 함께 측정한다.
 * 실행 직전에 예약 표시를 해제하므로 측정 후 새로 발생한 폭 변경은 다음 프레임에
 * 다시 처리할 수 있다. 요청이 들어올 때마다 기존 예약을 취소하는 지연 방식은 아니다.
 *
 * @returns {void}
 */
function hthScheduleMetaWrap() {
  if (_hthMetaWrapFrame !== null) return;
  _hthMetaWrapFrame = requestAnimationFrame(() => {
    _hthMetaWrapFrame = null;
    hthCheckMetaWrap();
  });
}
window.addEventListener('resize', hthScheduleMetaWrap);
// 패널을 드래그해 폭을 바꾸는 경우에도 현재 글씨 크기로 메타 행을 다시 배치한다.
document.addEventListener('DOMContentLoaded', () => {
  const widths = new WeakMap();
  const observer = new ResizeObserver(entries => {
    if (entries.some(entry => {
      const changed = widths.get(entry.target) !== entry.contentRect.width;
      widths.set(entry.target, entry.contentRect.width);
      return changed;
    })) hthScheduleMetaWrap();
  });
  document.querySelectorAll('[data-hth-panel]').forEach(panel => observer.observe(panel));
});

/** 모든 [data-hth-panel]에 HTH 데이터 렌더링 */
function applyHthPanel(hthData, fixtureData, meta = {}) {
  // 1) 원본 응답과 캐시 시각을 보관하고 실제로 표시할 과거 경기 목록을 별도로 만든다.
  _hthState.hthData = hthData;
  _hthState.fixtureData = fixtureData;
  _hthState.cacheKey = meta.cacheKey || hthGetCacheKey(fixtureData);
  _hthState.fetchedAt = Number(meta.fetchedAt) || Date.now();
  _hthState.expiresAt = Number(meta.expiresAt) || (_hthState.fetchedAt + HTH_CACHE_TTL_MS);
  const fixtureKey = `${_hthState.cacheKey}:${fixtureData?.matchInfo?.fixtureId || ''}`;
  if (_hthState.expandedFixtureKey !== fixtureKey) {
    _hthState.expandedFixtureKey = fixtureKey;
    _hthState.extraMatchCount = 0;
  }
  const matchTime = match => Date.parse(match?.date) || 0;
  const pastMatches = hthFilterPastMatches(hthData?.matches);
  const cameraMatches = [...pastMatches].sort((a, b) => matchTime(b) - matchTime(a));
  const cutoff = new Date();
  cutoff.setHours(0, 0, 0, 0);
  cutoff.setFullYear(cutoff.getFullYear() - 5);
  const recentCount = pastMatches.filter(match => matchTime(match) >= cutoff.getTime()).length;
  // 자동 스크롤 시간도 펼침 상태에 따라 실제로 표시하는 경기 수를 사용한다.
  _hthState.displayMatches = cameraMatches.slice(0, Math.max(HTH_DEFAULT_MATCHES, recentCount) + _hthState.extraMatchCount);

  // 2) 각 패널의 제목과 경기 목록을 교체한다. 표시할 경기가 없으면 빈 상태 메시지를 넣는다.
  document.querySelectorAll('[data-hth-panel]').forEach(container => {
    // 캐시는 같은 팀 조합을 공유하지만 사용자가 보는 경기는 서로 다를 수 있다.
    // 팀 조합과 fixtureId가 모두 같을 때만 위치를 유지해, 색상 변경이나 재렌더에서는
    // 읽던 위치를 보존하고 다른 경기를 선택하면 맨 위에서 시작하도록 한다.
    const scrollTop = container._hthScrollFixtureKey === fixtureKey
      ? container.querySelector('.hth-list')?.scrollTop || 0 : 0;
    container._hthScrollFixtureKey = fixtureKey;
    const titleBar = hthCreateTitleBar(container);
    // 더보기로 펼친 범위는 모든 화면이 공유한다.
    const matches = _hthState.displayMatches;
    if (!matches.length) {
      const empty = document.createElement('div');
      empty.className = 'ev-empty';
      empty.textContent = '상대 전적 데이터가 없습니다';
      if (titleBar) container.replaceChildren(titleBar, empty);
      else container.replaceChildren(empty);
      return;
    }
    const list = document.createElement('div');
    list.className = 'hth-list ev-list';
    const panelBackground = teamPanelBackground(container);
    matches.forEach(m => list.appendChild(hthCreateRow(m, fixtureData, panelBackground)));
    if (titleBar) container.replaceChildren(titleBar, list);
    else container.replaceChildren(list);
    if (container.closest('.lp-stat, .lp-events-s')) {
      const record = document.createElement('div');
      record.className = 'lp-hth-record';
      hthFillRecord(record,fixtureData);
      list.before(record);
    }
    if (matches.length < pastMatches.length) {
      const nextCount = Math.min(HTH_DEFAULT_MATCHES, pastMatches.length - matches.length);
      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'hth-more';
      more.textContent = '더보기';
      more.setAttribute('aria-label', `이전 상대 전적 ${nextCount}경기 더보기`);
      more.addEventListener('click', () => {
        // 더보기는 사용자 조작이다. 펼치기 전 길이로 계산된 캠 큰 패널 자동 스크롤이
        // 늘어난 목록 위치를 덮어쓰지 않도록, 직접 스크롤할 때와 같이 자동 스크롤을 멈춘다.
        window.lpStatCancelPanelScrollByUser?.(container);
        // 카메라 뷰와 대시보드 뷰 패널은 더보기를 눌러도 보던 페이지에 머문다. 목록이 다시 그려지고 페이지가
        // 다시 나뉘어도, 지금 페이지의 첫 경기가 들어 있는 페이지를 찾아 그대로 보여 준다.
        //  1. 다시 그리기 전에 지금 페이지 첫 행의 순번(anchorIndex)을 기억한다. 행 요소는 새로 만들어지므로
        //     요소 대신 순번을 쓴다. 더보기는 목록 뒤에만 경기를 붙여 앞쪽 순번이 바뀌지 않는다.
        //  2. 다시 그린 뒤 새 행으로 페이지를 바로 나누고(_lpRenderPages), 같은 순번의 행이 든 페이지를 고른다.
        //  3. 페이지 고르기는 사용자 조작과 같게 처리해 전환 타이머도 그 페이지부터 다시 잡는다.
        const pageKey = container.closest('.lp-stat') ? 'hth' : container.closest('.lp-events-s') ? 'small_hth' : null;
        const pageState = pageKey && _lpPages[pageKey];
        const anchor = pageState?.pages?.[pageState.index]?.[0] || null;
        const anchorIndex = anchor ? [...list.querySelectorAll('.hth-row')].indexOf(anchor) : -1;
        _hthState.extraMatchCount += nextCount;
        hthRerenderCurrent();
        const newRows = container.querySelectorAll('.hth-row');
        const firstOlderRow = newRows[matches.length];
        if (pageKey && anchorIndex >= 0 && newRows[anchorIndex]) {
          _lpRenderPages(pageKey);
          const index = pageState.pages?.findIndex(page => page.includes(newRows[anchorIndex]));
          if (index >= 0) _lpSelectPage(pageKey,index);
        }
        if (firstOlderRow) {
          firstOlderRow.tabIndex = -1;
          firstOlderRow.focus({ preventScroll: true });
        }
        hthScheduleMetaWrap();
      });
      list.appendChild(more);
    }
    list.scrollTop = scrollTop;
    // 작은 레이아웃의 수동 위치는 위에서 복원하고, 큰 레이아웃의 진행 중인 자동 이동은
    // 이 이벤트를 받은 stat-cycle.js가 새 목록으로 연결한다. 전환 타이머는 다시 시작하지 않는다.
    container.dispatchEvent(new CustomEvent('hth-panel:rendered', { bubbles: true }));
  });

  // 3) 표시 후 줄바꿈을 측정하고, 패널 전환 버튼에 새 데이터의 가용 상태를 반영한다.
  // _hthState.mode는 대시보드 뷰의 상태라 카메라 뷰에서는 확인하지 않는다. 숨은 패널은 측정에서 빠진다.
  hthScheduleMetaWrap();

  // lp-stat cycle 버튼 상태 갱신 (Iter 7)
  if (typeof window.lpStatUpdateBtn === 'function') window.lpStatUpdateBtn();

  // HTH 데이터 로드 완료 후 이벤트 패널 제목바 재렌더 — '상대 전적' 토글 버튼 반영
  if (_hthState.mode === 'events' && window._eventsLastData && typeof window.applyEventsPanel === 'function') {
    window.applyEventsPanel(window._eventsLastData, { animate: false });
  }
}

/**
 * 현재 fixture의 HTH 데이터를 보장한다.
 * - fresh cache가 있으면 네트워크 없이 바로 렌더.
 * - 같은 팀 조합 요청이 이미 진행 중이면 그 Promise를 재사용.
 * - 새 요청 응답은 현재 화면이 같은 fixture일 때만 적용하고, 아니어도 TTL 캐시는 보존.
 */
function hthEnsureLoadedForFixture(fixtureData = null, options = {}) {
  // 1) 조회할 팀 조합을 결정한다. ID나 API 함수가 없으면 요청 없이 null로 완료한다.
  const data = hthGetFixtureData(fixtureData);
  const ids = hthGetTeamIds(data);
  const cacheKey = hthGetCacheKey(data);
  if (!ids || !cacheKey || typeof fetchHeadToHead !== 'function') return Promise.resolve(null);

  // 2) 유효한 캐시는 즉시 렌더하고, 같은 팀 조합을 조회 중이면 기존 Promise를 반환한다.
  const cached = hthGetFreshCacheEntry(cacheKey);
  if (cached) {
    applyHthPanel(cached.data, data, cached);
    return Promise.resolve(cached.data);
  }

  if (_hthState.fetchPromise && _hthState.cacheKey === cacheKey) {
    return _hthState.fetchPromise;
  }

  // 3) 새 요청에 순번을 부여한다. 이 순번은 경기 전환이나 다른 요청이 이전 화면을 덮는 것을 막는다.
  if (options.renderLoading) hthRenderStatus('상대 전적 불러오는 중...');

  const fetchedAt = Date.now();
  _hthState.cacheKey = cacheKey;
  const mySeq = ++_hthState.requestSeq;
  const requestPromise = fetchHeadToHead(ids.homeTeamId, ids.awayTeamId, { silent: true })
    .then(hthData => {
      const entry = {
        data: hthData,
        cacheKey,
        fetchedAt,
        expiresAt: fetchedAt + HTH_CACHE_TTL_MS,
      };
      _hthCache.set(cacheKey, entry);
      hthPersistCache();

      // 4) 응답은 캐시하되, 화면에는 최신 요청이면서 현재 팀 조합이 같은 경우만 적용한다.
      if (_hthState.requestSeq === mySeq && hthGetCacheKey() === cacheKey) {
        applyHthPanel(hthData, data, entry);
      }
      return hthData;
    })
    .catch(err => {
      // 5) 실패 안내도 현재 요청에만 표시한다. 오류는 호출자에게 전달해 후속 처리가 가능하게 한다.
      if (_hthState.requestSeq === mySeq && hthGetCacheKey() === cacheKey && options.renderLoading) {
        hthRenderStatus('상대 전적을 불러오지 못했습니다');
      }
      throw err;
    })
    .finally(() => {
      // 다른 요청이 시작됐다면 그 Promise는 유지하고, 자신이 등록한 진행 상태만 해제한다.
      if (_hthState.fetchPromise === requestPromise) _hthState.fetchPromise = null;
    });

  _hthState.fetchPromise = requestPromise;
  return requestPromise;
}

/** 상대 전적 화면으로 전환하고 데이터를 보장한다. 현재 데이터가 만료됐을 때만 로딩 안내를 요청한다. */
function hthShowForFixture(fixtureData = null, options = {}) {
  hthSetMode('hth', options);
  return hthEnsureLoadedForFixture(fixtureData, { renderLoading: !hthCurrentDataIsFresh(fixtureData) });
}

/**
 * 이벤트/HTH 패널 표시 전환.
 * 'events'로 전환 시 이벤트 패널 제목 바 재렌더 (토글 버튼 표시 갱신).
 */
function hthSetMode(mode, { automatic = false } = {}) {
  if (['hth', 'fixtures', 'others'].includes(mode)) window.scoreaxisStandingsHideSmall?.({ skipHthUpdate: true });
  _hthState.mode = ['hth', 'fixtures', 'others'].includes(mode) ? mode : 'events';
  _hthState.manualSelection = !automatic;
  hthUpdateVisibility();
  if (_hthState.mode === 'hth') {
    hthScheduleMetaWrap();
  } else if (window._eventsLastData && typeof window.applyEventsPanel === 'function') {
    window.applyEventsPanel(window._eventsLastData, { animate: false });
  }
  window.smallPanelCycle?.modeChanged();
}

/** lp-events-s 안의 [data-hth-panel]과 [data-events-panel] 가시성 갱신.
 *  .lp-stat [data-hth-panel]은 stat-cycle.js가 독립 관리하므로 건드리지 않음. */
function hthUpdateVisibility() {
  const isFixtures = _hthState.mode === 'fixtures' && !window.scoreaxisStandingsIsSmallMode?.();
  document.querySelectorAll('.lp-events-s [data-team-fixtures-panel]').forEach(el => {
    el.style.display = isFixtures ? '' : 'none';
  });
  const isOthers = _hthState.mode === 'others' && !window.scoreaxisStandingsIsSmallMode?.();
  document.querySelectorAll('.lp-events-s [data-other-matches-panel]').forEach(el => {
    el.style.display = isOthers ? '' : 'none';
  });
  if (isOthers) window.OtherMatches?.render();
  if (isFixtures || isOthers) {
    document.querySelectorAll('.lp-events-s [data-events-panel], .lp-events-s [data-hth-panel], .lp-events-s [data-scoreaxis-standings-panel]').forEach(el => { el.style.display = 'none'; });
    return;
  }
  if (window.scoreaxisStandingsIsSmallMode?.()) {
    document.querySelectorAll('.lp-events-s [data-hth-panel]').forEach(el => {
      el.style.display = 'none';
    });
    document.querySelectorAll('.lp-events-s [data-events-panel]').forEach(el => {
      el.style.display = 'none';
    });
    document.querySelectorAll('.lp-events-s [data-scoreaxis-standings-panel]').forEach(el => {
      el.style.display = '';
    });
    return;
  }

  const isHth = _hthState.mode === 'hth';
  document.querySelectorAll('.lp-events-s [data-hth-panel]').forEach(el => {
    el.style.display = isHth ? '' : 'none';
  });
  document.querySelectorAll('.lp-events-s [data-events-panel]').forEach(el => {
    el.style.display = isHth ? 'none' : '';
  });
  document.querySelectorAll('.lp-events-s [data-scoreaxis-standings-panel]').forEach(el => {
    el.style.display = 'none';
  });
}

/** 자동 표시된 상대전적만 첫 이벤트가 들어왔을 때 이벤트 화면으로 전환한다. */
function hthAutoSwitch(events) {
  if (Array.isArray(events) && events.length > 0
    && _hthState.mode === 'hth' && !_hthState.manualSelection) {
    hthSetMode('events', { automatic: true });
  }
}

/** fixture 전환 시 HTH 상태 초기화 */
function hthReset() {
  window.teamFixturesReset?.();
  _hthState.hthData = null;
  _hthState.displayMatches = [];
  _hthState.expandedFixtureKey = '';
  _hthState.fixtureData = null;
  _hthState.cacheKey = '';
  _hthState.fetchedAt = 0;
  _hthState.expiresAt = 0;
  _hthState.fetchPromise = null;
  _hthState.requestSeq++;
  _hthState.mode = 'events';
  _hthState.manualSelection = false;
  hthUpdateVisibility();
  window.smallPanelCycle?.modeChanged();
  document.querySelectorAll('[data-hth-panel]').forEach(el => { el.replaceChildren(); });
}

// 현재 조회 시각과 데이터를 유지한 채 상대 전적 패널을 다시 그린다.
function hthRerenderCurrent() {
  if (_hthState.hthData && _hthState.fixtureData) {
    applyHthPanel(_hthState.hthData, _hthState.fixtureData, {
      cacheKey: _hthState.cacheKey,
      fetchedAt: _hthState.fetchedAt,
      expiresAt: _hthState.expiresAt,
    });
  }
}
document.addEventListener('team-nicknames:change', hthRerenderCurrent);
document.addEventListener('settings:change', e => {
  if (['hthNameSize', 'teamName'].includes(e.detail?.category)) hthScheduleMetaWrap();
  if (!['teamLogo', 'panelColor', 'panelAlpha', 'bgColor', 'bgAlpha'].includes(e.detail?.category)) return;
  hthRerenderCurrent();
});
document.addEventListener('theme:colors-changed', hthRerenderCurrent);

window.applyHthPanel = applyHthPanel;
window.hthCanLoadForFixture = hthCanLoadForFixture;
window.hthCurrentDataIsFresh = hthCurrentDataIsFresh;
window.hthEnsureLoadedForFixture = hthEnsureLoadedForFixture;
window.hthShowForFixture = hthShowForFixture;
window.hthAutoSwitch = hthAutoSwitch;
window.hthSetMode = hthSetMode;
window.hthUpdateVisibility = hthUpdateVisibility;
window.hthReset = hthReset;
window.hthCheckMetaWrap = hthCheckMetaWrap;
window.hthScheduleMetaWrap = hthScheduleMetaWrap;
/** 메모리와 sessionStorage의 상대 전적 캐시를 비운다. 현재 표시 중인 패널 상태는 별도로 유지된다. */
window.hthClearCache = function hthClearCache() {
  _hthCache.clear();
  try { sessionStorage.removeItem(HTH_CACHE_STORAGE_KEY); } catch {}
};
