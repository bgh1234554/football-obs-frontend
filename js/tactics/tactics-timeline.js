/**
 * [전술 타임라인: 선택 시점의 공식 명단 재구성]
 * 마지막 경기 데이터와 교체/퇴장 이벤트로 특정 시점의 선발·벤치를 재구성해 전술판에 전달한다.
 *
 * 처리 순서:
 *  1. 현재 응답에 교체 자동 보완/수동 연결을 적용한 뒤 명단 변화 이벤트와 공통 시간 키를 만든다.
 *  2. 경기 변경 여부와 진행/종료 상태에 따라 기본 시점을 정하고 같은 경기의 사용자 선택을 구분한다.
 *  3. 선택 시점까지의 교체/퇴장을 순서대로 반영해 새 명단을 만든다.
 *  4. 전술판에 명단을 적용하고 시간 라벨·슬라이더·사이드 패널을 갱신한다.
 *  5. 이벤트만 바뀐 재적용은 선택 위치를 유지하며, 전술판 벤치의 수동 실험은 별도 모듈에서 합성한다.
 *
 * 내부 위치는 단순 정수 분이 아니다. event-time.js가 구분한 추가시간/휴식 구간 위치를 그대로
 * 사용해야 전반 추가시간을 볼 때 하프타임 교체를 미리 적용하는 오류를 피할 수 있다.
 */
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// [전술판 시간 슬라이더 / 라인업 재구성] (Iter 5-8)
//
// 전술판에서 "경기 시점 T"의 라인업을 재현하기 위한 모듈.
//   - 슬라이더로 0~max분 사이 임의 시점 선택 가능
//   - subst IN/OUT, Red Card, Second Yellow Card 이벤트만 라인업 변화에 영향
//   - 슬라이더 변경 시 그 시점까지의 이벤트를 누적 적용해 startXi/벤치 재구성 후 전술판 갱신
//   - 풀스크린 모드: 우측 슬라이드 인 패널 + 토글 버튼
//
// 기본 슬라이더 위치:
//   - pre-FT (경기 진행 중/전): 가장 최근 이벤트 시점 (= 현재 라인업 상태)
//   - post-FT: 0' (= 선발 라인업, 전술 분석에 자연스러움)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

const tacticsTimelineState = {
  fixture: null,            // 마지막으로 받은 fixture data
  events: [],               // 라인업 변화에 영향 주는 이벤트만 추출 (subst/Red/Second Yellow)
  maxElapsed: 90,           // 슬라이더 max (가장 늦은 이벤트 시각 또는 90' 중 큰 값)
  currentElapsed: 0,        // 현재 슬라이더 위치
  isFullscreenPanelOpen: false,
};

/** 패널/수정 후보와 같은 구간 판정을 사용한다. 45.04(전반 추가시간), 45.51(HT)를 구분한다. */
function ttEventTimeKey(ev, context) {
  return evResolveEventTime(ev, context).timelinePosition;
}

/**
 * 라인업 재구성 헬퍼 — 선수 ID/이름 매칭. lpFindLineupPlayerIndex와 동일한 로직.
 * lineup-events.js의 함수를 재사용하되, 미로드 시 fallback도 제공.
 */
function ttFindPlayerIndex(players, matcher) {
  if (typeof lpFindLineupPlayerIndex === 'function') {
    return lpFindLineupPlayerIndex(players, matcher);
  }
  // fallback: ID 매칭만 시도
  if (!Array.isArray(players) || !matcher) return -1;
  const id = String(matcher.playerId ?? '');
  if (!id) return -1;
  return players.findIndex(p => String(p?.playerId) === id);
}

/**
 * 이벤트 종류 판정.
 * - 교체('subst'): type === 'subst' (playerId=교체 아웃, assistId=교체 투입)
 * - 퇴장('red'): type === 'Card' && (detail === 'Red Card' || 'Second Yellow Card')
 * - null   : 라인업 변화에 영향 없음
 */
function ttClassifyEvent(ev) {
  if (!ev) return null;
  const type = String(ev.type || '').toLowerCase();
  if (type === 'subst') return 'subst';
  if (type === 'card') {
    const d = String(ev.detail || '').trim().toLowerCase();
    if (d === 'red card' || d === 'second yellow card') return 'red';
  }
  return null;
}

/**
 * 라인업 변화에 영향 주는 이벤트만 추출 + 시간 오름차순 정렬 + side별 분리.
 * 반환: { home: [...], away: [...] } — 각 배열은 시간순.
 */
function ttCollectLineupEvents(rawEvents, fixtureData = tacticsTimelineState.fixture) {
  const home = [];
  const away = [];
  const context = evBuildTimeContext(fixtureData || { events: rawEvents });
  (Array.isArray(rawEvents) ? rawEvents : []).forEach(ev => {
    const kind = ttClassifyEvent(ev);
    if (!kind) return;
    const timing = evResolveEventTime(ev, context);
    const enriched = { ...ev, _kind: kind, _timeKey: timing.timelinePosition, _timeExplanation: evEventTimeExplanation(timing) };
    if (ev.side === 'home') home.push(enriched);
    else if (ev.side === 'away') away.push(enriched);
  });
  home.sort((a, b) => a._timeKey - b._timeKey);
  away.sort((a, b) => a._timeKey - b._timeKey);
  return { home, away };
}

/**
 * 단일 사이드의 라인업을 시점 T까지 재구성.
 *
 * 1) startXi/substitutes를 깊은 복사 (원본 보존)
 * 2) elapsed ≤ T인 이벤트를 시간순으로 적용:
 *    - subst: OUT 선수를 startXi에서 제거 → 벤치로 이동(grid를 IN에게 승계),
 *             IN 선수를 벤치에서 startXi로 이동 (subReflect=on 동작과 동일)
 *    - red/second yellow: 해당 선수를 startXi 또는 벤치에서 제거 (피치 빈 자리)
 * 3) 결과 lineup 객체 반환
 */
function ttReconstructLineupAtTime(rawLineup, sideEvents, targetElapsed) {
  if (!rawLineup || rawLineup.previousFixture) return rawLineup;
  const startXi = Array.isArray(rawLineup.startXi) ? rawLineup.startXi.map(p => ({ ...p })) : [];
  const substitutes = Array.isArray(rawLineup.substitutes) ? rawLineup.substitutes.map(p => ({ ...p })) : [];

  const cutoff = evTimelineCutoff(targetElapsed); // 선택한 stop까지만: 45분 / 45+추가시간 / HT를 분리

  for (const ev of sideEvents) {
    if (ev._timeKey > cutoff) break;

    if (ev._kind === 'subst') {
      const outIdx = ttFindPlayerIndex(startXi, {
        playerId: ev.playerId, playerName: ev.playerName, playerNameKoLong: ev.playerNameKoLong,
      });
      const inIdx = ttFindPlayerIndex(substitutes, {
        playerId: ev.assistId, playerName: ev.assistName, playerNameKoLong: ev.assistNameKoLong,
      });
      if (outIdx === -1 || inIdx === -1) continue; // 데이터 누락 → 무시

      const outPlayer = startXi[outIdx];
      const inPlayer = substitutes[inIdx];
      // grid 승계: IN 선수가 OUT 자리로
      const newStarter = { ...inPlayer, grid: outPlayer.grid || inPlayer.grid || null };
      const benchPlayer = { ...outPlayer, grid: null };

      startXi.splice(outIdx, 1, newStarter);
      substitutes.splice(inIdx, 1);
      substitutes.unshift(benchPlayer);
      continue;
    }

    if (ev._kind === 'red') {
      const matcher = { playerId: ev.playerId, playerName: ev.playerName, playerNameKoLong: ev.playerNameKoLong };
      // 1) 선발에서 찾으면 그 자리를 빈 자리로 표시 (null 대신 placeholder)
      const sIdx = ttFindPlayerIndex(startXi, matcher);
      if (sIdx !== -1) {
        const removed = startXi[sIdx];
        startXi.splice(sIdx, 1, { _emptySlot: true, grid: removed.grid || null });
        continue;
      }
      // 2) 벤치에서 찾으면 그냥 제거 (피치 영향 없음)
      const bIdx = ttFindPlayerIndex(substitutes, matcher);
      if (bIdx !== -1) substitutes.splice(bIdx, 1);
    }
  }

  return { ...rawLineup, startXi, substitutes };
}

/**
 * 시점 T에서의 양 팀 라인업을 재구성한 fixture 데이터 반환.
 * tacticsApplyLineup이 받을 수 있는 형태(= buildEffectiveFixtureData 결과와 호환).
 */
function ttBuildFixtureAtTime(targetElapsed) {
  const fx = tacticsTimelineState.fixture;
  if (!fx) return null;

  // 지난 경기의 선발은 현재 경기 시간과 무관하며 사용자가 바꾼 이름과 포메이션을 유지한다.
  // 오늘 명단은 교체 전 선발에서 출발해야 슬라이더를 되감아도 실제 선발을 복원한다.
  // 슬라이더가 보관 중인 경기와 화면에서 방금 선택한 경기가 다를 수 있다. 팀 구분만으로
  // 합치면 직전에 보던 경기의 홈 선발이 새 경기로 넘어가므로 경기 ID까지 대조한다.
  const active = lineupPanelState.beforeSubstitutions;
  const source = side => {
    const lineup = active?.[side + 'Lineup'];
    const raw = fx[side + 'Lineup'];
    return (lineup?.previousFixture || lineup?._currentLineup) && getFixtureIdFromData(active) === getFixtureIdFromData(fx)
      ? lineup : raw;
  };
  const homeEvents = tacticsTimelineState.events.home || [];
  const awayEvents = tacticsTimelineState.events.away || [];

  return {
    ...fx,
    _tacticsTimelineAt: targetElapsed,
    homeLineup: ttReconstructLineupAtTime(source('home'), homeEvents, targetElapsed),
    awayLineup: ttReconstructLineupAtTime(source('away'), awayEvents, targetElapsed),
  };
}

/**
 * 슬라이더 변경 → 그 시점 라인업을 전술판에 적용.
 * lineup-render.js의 syncTacticsBoard와 같은 흐름이지만, 시간 컷오프된 데이터로 호출.
 */
function ttApplyTimelineToTactics(targetElapsed) {
  const reconstructed = ttBuildFixtureAtTime(targetElapsed);
  if (!reconstructed) return;
  if (typeof syncTacticsBoard === 'function') {
    syncTacticsBoard(reconstructed, { preservePositions: true });
  }
}

/** 슬라이더의 max 값 — 가장 늦은 이벤트 시각 또는 (extra 포함) 90' 중 큰 값. 최소 90. */
function ttComputeMaxElapsed(events) {
  const all = [...events.home, ...events.away];
  if (!all.length) return 90;
  const latest = all.reduce((max, ev) => Math.max(max, Math.ceil(ev._timeKey)), 0);
  return Math.max(90, latest);
}

/** 기본 슬라이더 위치 결정 — pre-FT는 최신 이벤트 시점, post-FT(매치 종료)는 0'. */
function ttComputeDefaultPosition(fixture, events) {
  const status = String(fixture?.matchInfo?.status || '');
  const isFt = status === 'FT';
  if (isFt) return 0;

  const all = [...events.home, ...events.away];
  if (!all.length) return Number(fixture?.matchInfo?.elapsed) || 0;
  const latest = all.reduce((max, ev) => Math.max(max, ev._timeKey), 0);
  return latest;
}

/**
 * 타임라인 이벤트 칩 DOM 빌드 (지하철 노선도 스타일).
 *
 * 추상화 정책:
 *   - 모든 이벤트(홈+원정)를 시간순 정렬 후 고유 시간을 "stop"으로 변환
 *   - 각 stop을 균등 간격(1/(N+1) 비율)으로 배치 — 실제 분에 비례하지 않음
 *   - 0%과 100% 양 끝은 0'와 max'로 사용. stop들은 그 사이를 균등 분할.
 *   - 같은 stop의 같은 팀 이벤트는 lane 분리 없이 그대로 겹쳐서 표시
 *   - 슬라이더는 stop index step(0 = 0', N+1 = max') → 드래그하면 stop으로 자동 snap
 *
 * 스트리머 사용 편의: 절대 시간보다 "n번째 이벤트 시점"이 더 의미 있음.
 *   이벤트 사이 빈 시간을 시각적으로 압축해서 칩이 균등하게 보임.
 */
function ttRenderMarkers() {
  const homeHost = document.getElementById('tactics-timeline-events-home');
  const awayHost = document.getElementById('tactics-timeline-events-away');
  if (!homeHost || !awayHost) return;
  homeHost.innerHTML = '';
  awayHost.innerHTML = '';
  // 경기 데이터 전에는 events가 초기값 빈 배열([])이라 홈/원정 목록이 없어 그릴 칩도 없다.
  if (!tacticsTimelineState.events.home || !tacticsTimelineState.events.away) return;

  const slider = document.getElementById('tactics-time-slider');
  const max = tacticsTimelineState.maxElapsed || 90;

  // 1) 모든 이벤트 시간순 정렬 + 고유 시간 추출 → stops 배열
  const allEvents = [
    ...tacticsTimelineState.events.home,
    ...tacticsTimelineState.events.away,
  ].sort((a, b) => a._timeKey - b._timeKey);

  // 같은 판정 시각만 묶는다. ceil하면 45+4와 HT가 둘 다 46분 stop으로 합쳐진다.
  const stopTimes = [];
  allEvents.forEach(ev => {
    const t = ev._timeKey;
    if (!stopTimes.length || stopTimes[stopTimes.length - 1] !== t) {
      stopTimes.push(t);
    }
  });

  // 2) 각 stop을 균등 간격 % 위치로 매핑.
  //    0%은 kickoff(0'), 100%은 max'(경기 끝). 그 사이를 stop 수+1로 균등 분할.
  //    예: stop이 6개면 위치 = [14.3%, 28.6%, 42.9%, 57.1%, 71.4%, 85.7%]
  function stopPctByIdx(idx) {
    if (stopTimes.length === 0) return 50;
    return ((idx + 1) / (stopTimes.length + 1)) * 100;
  }
  function stopIdxOf(time) {
    const t = Number(time);
    return stopTimes.indexOf(t);
  }

  // 캐시: 슬라이더가 stop index 단위로 동작하도록 stops 정보를 state에 저장.
  tacticsTimelineState.stopTimes = stopTimes;

  // 3) 슬라이더 설정 — value 0 = kickoff, value (stopTimes.length+1) = max'
  if (slider) {
    slider.min = '0';
    slider.max = String(stopTimes.length + 1);
    slider.step = '1';
    // currentElapsed에 가장 가까운 stop으로 초기 위치 설정
    const curIdx = stopIdxOf(tacticsTimelineState.currentElapsed);
    if (curIdx >= 0) slider.value = String(curIdx + 1);
    else if (tacticsTimelineState.currentElapsed >= max) slider.value = String(stopTimes.length + 1);
    else slider.value = '0';
  }

  /**
   * (side, minute) 키로 이벤트 그룹핑 — 동일 시점 동일 팀 이벤트는 하나의 칩으로 묶는다.
   * 같은 stop, 같은 사이드에 여러 이벤트가 있을 때 칩이 겹쳐서 hover가 어색해지는 문제 해결.
   * 그룹 내 kind가 섞이면(subst+red 동시 — 매우 드뭄) red 우선으로 시각 강조.
   */
  function groupEventsByStop(events) {
    const map = new Map();
    events.forEach(ev => {
      const minute = ev._timeKey;
      const key = String(minute);
      if (!map.has(key)) map.set(key, { minute, items: [] });
      map.get(key).items.push(ev);
    });
    return Array.from(map.values()).sort((a, b) => a.minute - b.minute);
  }

  /** 그룹 → 단일 칩 DOM. 항목 수 ≥ 2면 ×N 배지 표시, 툴팁에는 모든 이벤트 나열. */
  function makeGroupChip(group, side) {
    const minute = group.minute;
    const idx = stopIdxOf(minute);
    const pct = stopPctByIdx(idx >= 0 ? idx : 0);

    // 그룹 kind 우선순위: red > subst (드물지만 동시간 발생 가능)
    const hasRed = group.items.some(ev => ev._kind === 'red');
    const groupKind = hasRed ? 'red' : 'subst';

    // 툴팁: 각 이벤트를 줄바꿈으로 나열
    const lines = group.items.map(ev => {
      const playerName = formatPlayerDisplayName(ev.playerNameKoLong || ev.playerName);
      const assistName = formatPlayerDisplayName(ev.assistNameKoLong || ev.assistName);
      if (ev._kind === 'subst') {
        return `교체 — OUT: ${playerName}${assistName ? ' / IN: ' + assistName : ''}\n${ev._timeExplanation}`;
      }
      return `퇴장 — ${playerName}\n${ev._timeExplanation}`;
    });
    const positionLabel = evTimelinePositionLabel(minute);
    const titleText = `${positionLabel}\n${lines.join('\n')}`;

    const wrap = document.createElement('div');
    wrap.className = `td-tl-event kind-${groupKind} side-${side}`;
    wrap.style.left = `${pct}%`;
    if (side === 'home') wrap.style.bottom = '0';
    else wrap.style.top = '0';
    wrap.title = titleText;

    const redEvent = group.items.find(ev => ev._kind === 'red');
    const redIcon = String(redEvent?.detail || '').trim().toLowerCase() === 'second yellow card'
      ? 'cumulative-red' : 'red-card';
    const glyph = footballIconHtml(groupKind === 'subst' ? 'subst' : redIcon);
    const countBadge = group.items.length > 1 ? `<span class="td-tl-count">×${group.items.length}</span>` : '';
    wrap.innerHTML = `<span class="td-tl-glyph">${glyph}</span>${countBadge}<span class="td-tl-time">${positionLabel}</span>`;

    wrap.addEventListener('click', () => {
      tacticsTimelineState.currentElapsed = minute;
      if (slider && idx >= 0) slider.value = String(idx + 1);
      ttUpdateTimeLabel();
      ttApplyTimelineToTactics(minute);
    });
    return wrap;
  }

  // 4) (side, minute) 그룹핑 후 그룹마다 칩 1개씩 그리기 — 동시간 동일팀 칩 겹침 문제 해결
  groupEventsByStop(tacticsTimelineState.events.home).forEach(g => homeHost.appendChild(makeGroupChip(g, 'home')));
  groupEventsByStop(tacticsTimelineState.events.away).forEach(g => awayHost.appendChild(makeGroupChip(g, 'away')));

  // 컨테이너 height는 단일 칩 높이만 차지하면 됨 (overlap 사용)
  homeHost.style.height = '';
  awayHost.style.height = '';
}

/** "현재 시각" 라벨 갱신. */
function ttUpdateTimeLabel() {
  const cur = document.getElementById('tactics-time-current');
  const max = document.getElementById('tactics-time-max');
  if (cur) cur.textContent = evTimelinePositionLabel(tacticsTimelineState.currentElapsed);
  if (max) max.textContent = `${tacticsTimelineState.maxElapsed}'`;
}

/**
 * evOpenSubstPicker로 저장한 교체 선수 override를 fixtureData.events에 적용한 새 객체를
 * 반환. fixture.js는 폴링마다 applyTacticsTimeline(data)를 raw data로 호출하므로(이벤트
 * 패널용 eventsPanelData=buildEffectiveFixtureData(data)와는 별개 경로), 여기서 매번
 * 다시 패치해두지 않으면 다음 폴링에서 tacticsTimelineState.fixture가 override 없는
 * raw events로 덮어써져 ttRefreshEventsData로 반영했던 수동 선택이 되돌아간다.
 */
function ttApplySubstOverrides(fixtureData) {
  if (!fixtureData || !Array.isArray(fixtureData.events)) return fixtureData;
  const fixtureId = String(fixtureData?.matchInfo?.fixtureId ?? '').trim();
  if (!fixtureId || typeof window.evPatchSubstEvents !== 'function') return fixtureData;
  return { ...fixtureData, events: window.evPatchSubstEvents(fixtureData.events, fixtureId, fixtureData) };
}

/**
 * 외부 진입점 — 새 fixture data가 도착하면 호출되어 타임라인 패널과 이벤트 패널을 갱신.
 * fixture.js의 fetchAndApplyFixtureData에서 applyEventsPanel 직후에 호출되도록 wire up 필요.
 */
function applyTacticsTimeline(fixtureData) {
  if (!fixtureData) {
    tacticsTimelineState.fixture = null;
    tacticsTimelineState.events = { home: [], away: [] };
    tacticsTimelineState.maxElapsed = 90;
    tacticsTimelineState.currentElapsed = 0;
    ttUpdateTimeLabel();
    const homeHost = document.getElementById('tactics-timeline-events-home');
    const awayHost = document.getElementById('tactics-timeline-events-away');
    const markerHost = document.getElementById('tactics-timeline-markers');
    if (homeHost) homeHost.innerHTML = '';
    if (awayHost) awayHost.innerHTML = '';
    if (markerHost) markerHost.innerHTML = '';
    const slider = document.getElementById('tactics-time-slider');
    if (slider) slider.value = '0';
    return;
  }

  fixtureData = ttApplySubstOverrides(fixtureData);
  tacticsTimelineState.fixture = fixtureData;
  tacticsTimelineState.events = ttCollectLineupEvents(fixtureData.events, fixtureData);
  tacticsTimelineState.maxElapsed = ttComputeMaxElapsed(tacticsTimelineState.events);
  tacticsTimelineState.currentElapsed = ttComputeDefaultPosition(fixtureData, tacticsTimelineState.events);

  const slider = document.getElementById('tactics-time-slider');
  if (slider) {
    slider.max = String(tacticsTimelineState.maxElapsed);
    slider.value = String(tacticsTimelineState.currentElapsed);
  }
  ttUpdateTimeLabel();
  ttRenderMarkers();
  ttApplyTimelineToTactics(tacticsTimelineState.currentElapsed);
  const tacticsPage = document.getElementById('page-tactics');
  if (tacticsPage?.classList.contains('active')) {
    requestAnimationFrame(() => ttEnsureTacticsTimelineReady({ rerenderEvents: true }));
  }
}

/**
 * 슬라이더 input 핸들러 — 지하철 노선도 모드.
 * 슬라이더 value는 stop INDEX 단위 (step=1):
 *   value 0           = 0' 킥오프 (이벤트 적용 전)
 *   value 1..N        = N번째 stop (해당 stop 시간까지 이벤트 적용된 라인업)
 *   value N+1         = max' 경기 종료
 * step=1이므로 자동으로 stop마다 snap된다.
 */
function ttBindSlider() {
  const slider = document.getElementById('tactics-time-slider');
  if (!slider) return;
  slider.addEventListener('input', () => {
    const idx = Number(slider.value) || 0;
    const stops = tacticsTimelineState.stopTimes || [];
    const max = tacticsTimelineState.maxElapsed || 90;
    let minute;
    if (idx === 0) minute = 0;                       // 킥오프
    else if (idx > stops.length) minute = max;       // 경기 종료
    else minute = stops[idx - 1];                    // N번째 stop
    tacticsTimelineState.currentElapsed = minute;
    ttUpdateTimeLabel();
    ttApplyTimelineToTactics(minute);
  });
}

/**
 * 풀스크린 슬라이드 토글 — 토글 버튼 + 닫기 버튼 + 외부 클릭으로 닫기.
 *   - `‹‹ 타임라인` 버튼: 패널 슬라이드 인 (도구 사이드바 하단)
 *   - 패널 우상단 `×` 버튼: 슬라이드 아웃
 *   - 풀스크린에서 패널 외부 영역 클릭: 슬라이드 아웃
 */
function ttBindFullscreenToggle() {
  const openBtn = document.getElementById('td-timeline-toggle');
  const closeBtn = document.getElementById('td-timeline-close');
  const panel = document.getElementById('tactics-timeline-panel');
  if (!panel) return;

  let refitFrame = 0;
  const refit = () => {
    cancelAnimationFrame(refitFrame);
    refitFrame = requestAnimationFrame(() => {
      const events = panel.querySelector('[data-events-panel]');
      if (events && typeof window.evRefitPanelRows === 'function') window.evRefitPanelRows(events);
    });
  };
  new ResizeObserver(refit).observe(panel);
  document.addEventListener('fullscreenchange', refit);

  const setOpen = (next) => {
    tacticsTimelineState.isFullscreenPanelOpen = next;
    panel.classList.toggle('is-open', next);
    if (next) refit();
    if (openBtn) {
      // 화살표/라벨 span 분리 — 세로 화면 전체화면에선 화살표를 숨기고 열림 상태(aria-expanded)를 세그먼트 버튼 색으로 표시
      const arrow = openBtn.querySelector('.td-toggle-arrow');
      if (arrow) arrow.textContent = next ? '››' : '‹‹';
      else openBtn.textContent = next ? '›› 타임라인' : '‹‹ 타임라인';
      openBtn.setAttribute('aria-expanded', next ? 'true' : 'false');
    }
  };

  if (openBtn) {
    openBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const next = !panel.classList.contains('is-open');
      // 그리기 도구 패널과 같은 우측 슬라이드 자리를 공유 — 겹치지 않도록 상대방을 먼저 닫는다.
      if (next && typeof window.tdSetDrawToolbarOpen === 'function') window.tdSetDrawToolbarOpen(false);
      setOpen(next);
    });
  }
  if (closeBtn) {
    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      setOpen(false);
    });
  }

  // 풀스크린 + 패널이 열려있을 때만 외부 클릭으로 닫기.
  // 일반 모드에서는 패널이 인라인이라 외부 클릭으로 닫을 필요 없음.
  document.addEventListener('click', (e) => {
    // 전체화면 또는 터치 기기 배치(패널이 오버레이)일 때만 바깥 클릭으로 닫기
    if (!(typeof window.tdIsOverlayPanelMode === 'function' ? window.tdIsOverlayPanelMode() : document.fullscreenElement)) return;
    if (!panel.classList.contains('is-open')) return;
    if (panel.contains(e.target)) return;
    if (openBtn && openBtn.contains(e.target)) return;
    setOpen(false);
  });

  // 그리기 도구 쪽(tactics.js)에서 타임라인 패널을 닫을 수 있도록 노출.
  window.ttSetTimelinePanelOpen = setOpen;
}

/**
 * 전술판 타임라인 바를 전술판 패널의 고정 위치(이벤트 패널 위)로 되돌린다.
 * events-panel.js의 replaceChildren가 [data-events-panel] 내부를 갈아끼워도 영향을 받지 않도록
 * timeline bar는 #tactics-events-host 바깥 형제 노드로 유지한다.
 */
function ttInjectTimelineIntoEventsPanel(panel) {
  if (!panel || panel.dataset.eventsPanelSource !== 'tactics') return;
  const timeline = document.getElementById('tactics-timeline-bar');
  const timelinePanel = document.getElementById('tactics-timeline-panel');
  const eventsHost = document.getElementById('tactics-events-host');
  if (!timeline || !timelinePanel || !eventsHost) return;
  if (timeline.parentElement === timelinePanel && timeline.nextElementSibling === eventsHost) return;
  timelinePanel.insertBefore(timeline, eventsHost);
}

document.addEventListener('events-panel:rendered', (e) => {
  ttInjectTimelineIntoEventsPanel(e.target);
});

document.addEventListener('DOMContentLoaded', () => {
  ttBindSlider();
  ttBindFullscreenToggle();
  ttUpdateTimeLabel();
  // 첫 로드 시 fixture 데이터가 없을 수 있으므로, 패널이 이미 렌더돼 있으면 즉시 삽입.
  const panel = document.querySelector('#tactics-events-host [data-events-panel]');
  if (panel) ttInjectTimelineIntoEventsPanel(panel);
});

// 외부에 노출 — fixture.js와 lineup-render.js에서 호출
function ttEnsureTacticsTimelineReady(options = {}) {
  const rerenderEvents = options.rerenderEvents === true;
  const panel = document.querySelector('#tactics-events-host [data-events-panel]');
  const fixtureData = tacticsTimelineState.fixture || window._eventsLastData || null;

  if (!tacticsTimelineState.fixture && fixtureData) {
    applyTacticsTimeline(fixtureData);
  }

  if (panel && fixtureData && (rerenderEvents || !panel.querySelector('.ev-title-bar')) && typeof window.applyEventsPanel === 'function') {
    window.applyEventsPanel(fixtureData, { animate: false });
  }

  requestAnimationFrame(() => {
    const activePanel = document.querySelector('#tactics-events-host [data-events-panel]');
    if (activePanel) ttInjectTimelineIntoEventsPanel(activePanel);
    ttUpdateTimeLabel();
    ttRenderMarkers();
  });
}

document.addEventListener('page:activated', (e) => {
  if (e.detail?.page !== 'tactics') return;
  ttEnsureTacticsTimelineReady({ rerenderEvents: true });
});

document.addEventListener('DOMContentLoaded', () => {
  ttEnsureTacticsTimelineReady();
});

window.applyTacticsTimeline = applyTacticsTimeline;

/**
 * 이벤트 패널의 교체 선수 선택 모달(evOpenSubstPicker)에서 OUT/IN 선수를 지정한 뒤 호출.
 *
 * tacticsTimelineState.fixture는 fixture.js가 최초 수신한 원본 데이터의 스냅샷이라 events에
 * evPatchSubstEvents override가 반영돼 있지 않다 — 캠 큼/캠 작음 라인업 패널은
 * buildEffectiveFixtureData(lineup-data.js)가 매번 override를 다시 적용해서 그리는 반면,
 * 전술판 타임라인은 이 스냅샷을 그대로 재사용하기 때문에 OUT 선수가 "?"로 미해결일 때
 * 슬라이더로 그 시점을 넘어가도 startXi에서 못 찾아 교체가 반영되지 않는 버그가 있었다.
 * applyTacticsTimeline을 통째로 다시 부르면 슬라이더 기본 위치(ttComputeDefaultPosition)까지
 * 재계산돼 사용자가 보고 있던 시점이 날아가므로, 여기서는 이벤트 데이터만 다시 추출해
 * 현재 슬라이더 위치(currentElapsed)를 유지한 채 그 시점의 라인업만 재구성한다.
 */
function ttRefreshEventsData(fixtureData) {
  if (!fixtureData || !tacticsTimelineState.fixture) return;
  tacticsTimelineState.fixture = fixtureData;
  tacticsTimelineState.events = ttCollectLineupEvents(fixtureData.events, fixtureData);
  tacticsTimelineState.maxElapsed = ttComputeMaxElapsed(tacticsTimelineState.events);
  ttRenderMarkers();
  ttApplyTimelineToTactics(tacticsTimelineState.currentElapsed);
}
window.ttRefreshEventsData = ttRefreshEventsData;
