// [대시보드 뷰 왼쪽 위 패널 자동 전환]
// 이벤트 -> 타구장 소식 -> 상대전적 -> 최근 경기 -> 예정 경기 순서로 넘긴다. 자동 전환 설정(statCycleAuto),
// 전환 간격(statsAutoSwipeSec), 순환할 패널 선택은 카메라 뷰(stat-cycle.js)와 같은 값을 쓰고,
// 일시정지만 이 패널이 따로 기억한다. 순위표는 순환하지 않으며, 열어 둔 동안에는 전환을 멈춘다.
//
// 한 패널을 보여 주는 순서:
//   1. 이벤트, 타구장 소식, 상대전적은 카메라 뷰와 같은 페이지로 나눠(stat-cycle.js _lpRenderPages) 끝까지 넘긴 뒤 넘어간다.
//      패널 전환을 멈췄거나 자동 전환이 꺼져 있으면 지금 패널의 페이지만 처음부터 다시 돈다.
//   2. 최근/예정 경기는 목록이 다 보이면 간격만큼 보여 주고, 넘치면 끝까지 내린 뒤 넘어간다.
//   3. 새 이벤트는 카메라 뷰와 같이 맨 위 새 행을 먼저 보여 주고, 오래된 페이지부터 거꾸로 읽는다.
//   4. 패널을 누르거나 스크롤하면 그 자리에서 간격을 처음부터 다시 센다.
//   5. 메뉴, 수정 창, 필터가 열려 있으면 닫힐 때까지 기다린다.
(() => {
  const PAUSED_KEY = 'obs.smallPanelCycle.paused.v1';
  const PAGED = ['events', 'others', 'hth'];
  const MODES = ['events', 'others', 'hth', 'fixtures'];
  const HOLD_RATIO = 0.5; // 넘치는 목록에서 내리기 전과 내린 뒤에 멈춰 있는 시간(간격 대비)
  const host = document.querySelector('.lp-events-s');
  if (!host || window.__POPOUT_MODE__) return;

  let paused = false;
  try { paused = sessionStorage.getItem(PAUSED_KEY) === '1'; } catch {}
  let timer = null;
  let frame = null;
  let hold = false;     // 새 이벤트를 맨 위에서 먼저 보여 주는 중인지
  let manual = false;   // 사용자가 직접 고른 패널인지. 항목이 적어도 설정한 간격만큼은 보여 준다.
  let request = 0;      // 상대전적을 기다리는 동안 전환이 취소됐는지 구분하는 순번
  let loading = false;
  let moving = false;   // 자동 전환이 부른 hthSetMode인지

  // ─── 버튼 ───────────────────────────────────────────────────────────────────

  const buttons = document.createElement('div');
  buttons.className = 'small-panel-side-buttons';
  const addButton = (className, onClick) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'small-panel-mode-btn ' + className;
    button.addEventListener('click', onClick);
    buttons.append(button);
    return button;
  };
  const standings = addButton('small-panel-standings-btn', () => window.scoreaxisStandingsShowForFixture(window._eventsLastData));
  standings.dataset.smallPanelMode = 'standings';
  standings.title = '순위표 보기';
  standings.setAttribute('aria-label', '순위표 보기');
  standings.innerHTML = _STAT_CYCLE_ICONS.standings;
  const pause = addButton('small-panel-pause-btn', () => {
    paused = !paused;
    try { paused ? sessionStorage.setItem(PAUSED_KEY, '1') : sessionStorage.removeItem(PAUSED_KEY); } catch {}
    restart();
  });
  host.append(buttons);

  function updateButtons() {
    const open = isStandings();
    standings.classList.toggle('is-active', open);
    standings.disabled = !window.scoreaxisStandingsHasEmbeds?.(window._eventsLastData);
    const show = _lpIsCycleAutoOn() && !open && canCycle();
    host.classList.toggle('has-pause-btn', show);
    pause.style.display = show ? '' : 'none';
    pause.classList.toggle('is-active', paused);
    if (pause.dataset.paused === String(paused)) return;
    pause.dataset.paused = paused;
    pause.innerHTML = paused ? _STAT_PAUSE_ICONS.play : _STAT_PAUSE_ICONS.pause;
    pause.title = paused ? '패널 전환 재개' : '패널 전환 일시정지';
    pause.setAttribute('aria-label', pause.title);
  }

  // ─── 순서 ───────────────────────────────────────────────────────────────────

  const isStandings = () => !!window.scoreaxisStandingsIsSmallMode?.();
  /** 최근 경기와 예정 경기는 한 패널의 두 페이지라 'fixtures:0', 'fixtures:1'로 나눈다. */
  const toSteps = modes => modes.filter(mode => MODES.includes(mode))
    .flatMap(mode => mode === 'fixtures' ? ['fixtures:0', 'fixtures:1'] : [mode]);
  const currentStep = () => _hthState.mode === 'fixtures' ? 'fixtures:' + window.teamFixturesSmallPage() : _hthState.mode;

  /** from 다음에 보여 줄 단계. 순환에서 뺀 패널을 직접 연 경우에도 원래 순서에서 이어 간다. */
  function nextStep(from) {
    const all = MODES.flatMap(mode => toSteps([mode]));
    const enabled = toSteps(_lpAutoCycleModes());
    const index = all.indexOf(from);
    return [...all.slice(index + 1), ...all.slice(0, index)].find(step => enabled.includes(step));
  }
  const canCycle = () => !!nextStep(currentStep());
  const isActive = () => !isStandings() && !!document.querySelector('#page-main-small.active');
  /** 다음 패널로 넘어갈 수 있는지. */
  const canAdvance = () => !paused && _lpIsCycleAutoOn() && isActive() && canCycle();
  /** 페이지로 나누는 패널이면 _lpPages의 키, 아니면 null. */
  const pageKey = () => !isStandings() && PAGED.includes(_hthState.mode) ? _LP_SMALL_PREFIX + _hthState.mode : null;
  const canPage = () => isActive() && !!pageKey() && !_lpPausedPages.has(pageKey()) && (_lpIsCycleAutoOn() || _lpIsStatsAutoSwipeOn());
  const canRun = () => canAdvance() || canPage();

  // ─── 전환 ───────────────────────────────────────────────────────────────────

  function stop() {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    timer = frame = null;
    loading = false;
    request++;
  }
  function restart() { stop(); sync(); }
  /** 버튼을 맞추고, 조건이 되면 전환을 시작하고 아니면 멈춘다. 이미 돌고 있으면 그대로 둔다. */
  function sync() {
    updateButtons();
    if (pageKey()) _lpRenderPages(pageKey());
    if (!canRun()) stop();
    else if (!timer && !frame && !loading) start();
  }

  /** 고른 패널을 첫 페이지부터 보여 준다. */
  function resetPages() {
    hold = false;
    for (const mode of PAGED) Object.assign(_lpPages[_LP_SMALL_PREFIX + mode], { index: 0, renderedIndex: null, reverse: false });
  }

  /** 지금 페이지를 보여 줄 시간을 잡는다. 시간 계산은 카메라 뷰의 _lpSchedulePage()와 같다. */
  function startPage(key) {
    clearTimeout(timer);
    _lpRenderPages(key);
    const state = _lpPages[key];
    const interval = _lpGetIntervalMs();
    // 페이지 넘김만 멈춘 패널은 지금 페이지를 간격만큼 보여 주고 다음 패널로 간다.
    if (_lpPausedPages.has(key) && !hold) { timer = setTimeout(advance, interval); return; }
    const count = state.pages?.[state.index]?.filter(row => !row.classList.contains('ev-period-marker')).length;
    const pageMs = stPageIntervalMs(interval, count, stListBaselineItems());
    timer = setTimeout(nextPage, hold ? window.STATS_CONFIG?.newEventHoldMs || 5000 : manual ? Math.max(interval, pageMs) : pageMs);
  }

  function nextPage() {
    if (isBusy()) { timer = setTimeout(nextPage, LP_EDITING_RECHECK_MS); return; }
    timer = null;
    const key = pageKey();
    if (!key || !canRun()) { sync(); return; }
    const state = _lpPages[key];
    const last = (state.pages?.length || 1) - 1;
    const held = hold;
    const next = held ? last : state.index + (state.reverse ? -1 : 1);
    hold = false;
    if (held && _lpPausedPages.has(key)) { state.reverse = false; restart(); return; }
    if (next >= 0 && next <= last && !(held && !last)) {
      state.index = next;
      startPage(key);
      return;
    }
    state.index = 0;
    state.reverse = false;
    // 타구장 소식은 이벤트가 있는 경기를 차례로 모두 보여 준 뒤 넘어간다.
    if (_hthState.mode === 'others') {
      state.renderedIndex = null;
      if (window.OtherMatches.next()) { startPage(key); return; }
    }
    if (canAdvance()) { advance(); return; }
    if (_hthState.mode === 'others') window.OtherMatches.render();
    startPage(key);
  }

  const scroller = () => [...host.querySelectorAll('.tf-body')].find(el => el.clientHeight > 0);
  /** 자동으로 내릴 끝 위치. 넘치지 않으면 0이다. */
  function scrollEnd(list) {
    const max = list ? list.scrollHeight - list.clientHeight : 0;
    return max > 1 ? max : 0;
  }

  function start() {
    if (pageKey()) { startPage(pageKey()); return; }
    const interval = _lpGetIntervalMs();
    const overflows = scrollEnd(scroller()) > (scroller()?.scrollTop || 0) + 1;
    timer = setTimeout(() => {
      timer = null;
      if (isBusy()) { timer = setTimeout(restart, LP_EDITING_RECHECK_MS); return; }
      // 기다리는 동안 목록이나 패널 크기가 바뀌었을 수 있어 다시 잰다.
      if (scrollEnd(scroller()) > (scroller()?.scrollTop || 0) + 1) scroll(interval);
      else advance();
    }, overflows ? interval * HOLD_RATIO : interval);
  }

  function scroll(interval) {
    const from = scroller()?.scrollTop || 0;
    const started = performance.now();
    const duration = Math.max(interval * LP_PANEL_SCROLL_DURATION_RATIO,
      (scrollEnd(scroller()) - from) / LP_BENCH_SCROLL_PX_PER_SECOND * 1000);
    const tick = now => {
      const list = scroller();
      const progress = Math.max(0, Math.min(1, (now - started) / duration));
      if (list) list.scrollTop = from + Math.max(0, scrollEnd(list) - from) * progress;
      if (progress < 1) { frame = requestAnimationFrame(tick); return; }
      frame = null;
      timer = setTimeout(advance, interval * HOLD_RATIO);
    };
    frame = requestAnimationFrame(tick);
  }

  const isBusy = () => _lpIsEditing() || eventsPanelFilterState.isOpen;

  function advance() {
    timer = null;
    if (!canAdvance()) { sync(); return; }
    if (isBusy()) { timer = setTimeout(advance, LP_EDITING_RECHECK_MS); return; }
    show(nextStep(currentStep()));
  }

  /** 바뀐 패널을 맨 위부터 보여 주고 시간을 다시 센다. */
  function settle() {
    stop();
    const list = scroller();
    if (list) list.scrollTop = 0;
    sync();
  }

  async function show(step) {
    const data = window._eventsLastData;
    if (step === 'hth' && !hthCurrentDataIsFresh(data)) {
      // 맞대결이 없거나 조회에 실패하면 빈 패널을 보여 주지 않고 건너뛴다.
      loading = true;
      const id = ++request;
      try { await hthEnsureLoadedForFixture(data); } catch {}
      if (id !== request) return;
      loading = false;
      if (!canAdvance()) { sync(); return; }
      if (isBusy()) { timer = setTimeout(advance, LP_EDITING_RECHECK_MS); return; }
      if (!hthCurrentDataIsFresh(data) || !hthHasMatchesForFixture(data)) step = nextStep('hth');
    }
    moving = true;
    manual = false;
    resetPages();
    try {
      if (step?.startsWith('fixtures')) window.teamFixturesShow(data, { index: Number(step.at(-1)), reuse: true });
      else if (step) {
        if (step === 'others') window.OtherMatches.restart();
        hthSetMode(step);
      }
    } finally { moving = false; }
    settle();
  }

  // ─── 외부 연결 ──────────────────────────────────────────────────────────────

  window.smallPanelCycle = {
    /** 사용자가 패널을 고르거나 경기가 바뀌어 화면이 달라졌을 때 시간을 다시 센다. */
    modeChanged() { if (!moving) { manual = true; resetPages(); restart(); } },
    /** 이전/다음 버튼이나 더보기로 페이지를 골랐을 때(stat-cycle.js _lpSelectPage). */
    pageSelected() { hold = false; restart(); },
    restart,
    sync,
    /** 같은 경기에 새 이벤트가 들어오면, 새 줄의 등장 효과가 보이도록 그리기 전에 이벤트 패널로 바꾼다. */
    prepareForNewEvent() {
      if (paused || !_lpIsCycleAutoOn() || isStandings() || isBusy()
        || !document.querySelector('#page-main-small.active') || !_lpAutoCycleModes().includes('events')) return;
      if (_hthState.mode !== 'events') {
        _hthState.mode = 'events';
        hthUpdateVisibility();
      }
      resetPages();
      hold = _lpPages[_LP_SMALL_PREFIX + 'events'].reverse = true;
      restart();
    },
  };

  for (const name of ['events-panel:rendered', 'hth-panel:rendered', 'team-fixtures:rendered', 'others-panel:rendered']) host.addEventListener(name, sync);
  for (const name of ['page:activated', 'boards:list']) document.addEventListener(name, sync);
  document.addEventListener('settings:change', event => {
    const category = event.detail?.category || '';
    if (category.startsWith('statsAutoSwipe') || category.startsWith('statCycle')) restart();
  });
  const interrupt = event => {
    if (event.type === 'keydown' && !_LP_SCROLL_KEYS.has(event.key)) return;
    if (!buttons.contains(event.target)) restart();
  };
  for (const type of ['wheel', 'touchmove', 'pointerdown', 'keydown']) host.addEventListener(type, interrupt, { passive: true });
  document.addEventListener('DOMContentLoaded', sync);
  updateButtons();
})();
