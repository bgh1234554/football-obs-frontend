/**
 * [페이지 전환: 경로·활성 화면·일정 위젯 수명]
 * URL 경로와 앱 페이지를 연결하고 탭/단축키/뒤로가기가 같은 활성화 경로를 사용하게 한다.
 *
 * 처리 흐름:
 *  1. 경로를 정규화해 앱 페이지를 선택하고 해당 탭/페이지의 활성 상태를 갱신한다.
 *  2. 전환 방식에 따라 히스토리를 맞추고 page:activated로 측정/피팅이 필요한 모듈에 알린다.
 *  3. 일정 위젯은 첫 방문 때 지연 생성하고, 오래 비활성이었던 화면의 복귀 정책을 적용한다.
 *
 * 일정 통신의 실제 허용/차단은 schedule-widget-network.js가 맡는다. 여기의 비활성 시간 기록은
 * 복귀 시 재초기화 판단용이며, 사이트 내부 페이지 활성 상태와 브라우저 탭 숨김을 같은 변수로 관리하지 않는다.
 */
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // [탭/페이지 전환] 탭바 숨기기(H키)와 탭 클릭·단축키 페이지 전환
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  // 비활성 일정 위젯의 통신 차단은 schedule-widget-network.js에서 처리한다.
  // 여기서는 장시간 비활성 상태에서 복귀할 때의 기존 재초기화 정책을 유지한다.
  // _widgetBlocked는 사이트 내부에서 일정을 떠난 시각을 추적하는 용도이며,
  // 브라우저 탭의 숨김 여부나 개별 요청의 허용 여부를 결정하는 변수가 아니다.
  const WIDGET_STALE_RELOAD_MS = 5 * 60 * 1000; // 이 시간 이상 차단됐다가 돌아오면 위젯이 내부적으로 망가져있을 수 있어 새로고침
  let _widgetBlocked = false;
  let _widgetBlockedAt = 0; // 차단 시작 시각(ms) — 일정확인 탭 복귀 시 얼마나 오래 비웠는지 판단용

  // --- schedule 탭 위젯 lazy mount (첫 방문 시 한 번만 삽입, 이후 유지) ---
  let _scheduleWidgetMounted = false;

  function _scheduleWidgetMount() {
    if (_scheduleWidgetMounted) return;
    _scheduleWidgetMounted = true;

    const leaguesBody = document.getElementById('widget-leagues-body');
    if (leaguesBody) {
      const w = document.createElement('api-sports-widget');
      w.setAttribute('data-type', 'leagues');
      leaguesBody.appendChild(w);

      // 리그 검색 시 위젯 내부 리스트 영역의 스크롤 높이 계산이 어긋나 이중 스크롤이
      // 생기는 버그 보정 — 개발자도구를 열고 닫을 때(리사이즈로 display-scale.js가
      // 전체 페이지를 다시 레이아웃)는 저절로 고쳐지는 걸 확인해, 검색 입력이 끝난
      // 직후 같은 효과(resize 이벤트 강제 발생)를 인위적으로 한 번 내본다.
      let leaguesResizeNudgeTimer = null;
      leaguesBody.addEventListener('input', () => {
        clearTimeout(leaguesResizeNudgeTimer);
        leaguesResizeNudgeTimer = setTimeout(() => window.dispatchEvent(new Event('resize')), 200);
      });
    }

    const gamesList = document.getElementById('games-list');
    if (gamesList) {
      _scheduleMountGamesWidget(gamesList);
      document.getElementById('games-refresh-btn').addEventListener('click', () => {
        _scheduleMountGamesWidget(gamesList, gamesList.querySelector(':scope > api-sports-widget')?.dataset);
      });
      _scheduleBindGamesHomeButton(gamesList);
    }

    const standingsContent = document.getElementById('standings-content');
    if (standingsContent) {
      const w = document.createElement('api-sports-widget');
      w.setAttribute('data-type', 'standings');
      standingsContent.appendChild(w);
    }
  }

  /** Games 칸에 새 위젯을 넣는다. 새로고침 시 현재 위젯의 리그 ID 등 조회 조건을 이어받는다. */
  function _scheduleMountGamesWidget(gamesList, settings) {
    const w = document.createElement('api-sports-widget');
    Object.assign(w.dataset, { type: 'games' }, settings);
    gamesList.replaceChildren(w);
  }

  // --- Games 칸 "날짜별 경기" 버튼 ---
  // Leagues에서 리그를 고르면 위젯이 data-target-league(#games-list)의 내용을 리그 위젯
  // (data-type="league")으로 바꿔 끼우고, 원래 날짜별 목록으로 돌아가는 버튼은 위젯에 없다.
  // 같은 DOM을 다시 붙이면 재초기화가 안 되지만, 새 games 위젯 요소를 넣으면 config 위젯
  // 설정을 그대로 받아 오늘 날짜 목록부터 다시 그린다(실측). 리그 위젯이 떠 있을 때만 버튼을 보인다.
  function _scheduleBindGamesHomeButton(gamesList) {
    const btn = document.getElementById('games-home-btn');
    if (!btn) return;
    const sync = () => {
      const type = gamesList.querySelector(':scope > api-sports-widget')?.getAttribute('data-type');
      btn.hidden = !type || type === 'games';
    };
    new MutationObserver(sync).observe(gamesList, { childList: true });
    btn.addEventListener('click', () => {
      _scheduleMountGamesWidget(gamesList);
      gamesList.scrollTop = 0;
    });
    sync();
  }
  const tabsEl = document.getElementById('tabsBar');
  const pagesEl = document.querySelector('.pages');
  let tabsHidden = false;

  /** H키로 탭바와 페이지 영역을 한 번에 숨기거나 다시 표시 */
  function toggleTabsAndPages(){
    tabsHidden = !tabsHidden;
    tabsEl.style.display = tabsHidden ? 'none' : '';
    document.body.classList.toggle('controls-hidden', tabsHidden);
    document.dispatchEvent(new CustomEvent('controls:visibility', { detail: { hidden: tabsHidden } }));
    const btn = document.getElementById('btn-toggle-tabs');
    if (btn) btn.textContent = tabsHidden ? '탭 보이기 (H)' : '탭 숨기기 (H)';
  }

  /** 해당 page id의 탭 버튼을 활성화하고 해당 페이지 콘텐츠만 표시 */
  const tabButtons = document.querySelectorAll('.tab');
  const manualToggleTabbar = $('manual-toggle-tabbar');
  const PAGE_TO_ROUTE = Object.freeze({
    'main-big': '/',
    'main-small': '/detail',
    watch: '/watch',
    'theme': '/theme',
    'schedule': '/schedule',
    'tactics': '/tactics',
    'about': '/about',
  });
  const ROUTE_TO_PAGE = Object.freeze(Object.fromEntries(
    Object.entries(PAGE_TO_ROUTE).map(([page, route]) => [route, page])
  ));
  // Live Server는 LAN IP/PC 이름으로도 접속한다. HTML 파일로 진입하면 호스트와 무관하게
  // hash 모드를 유지해야 탭 이동 후 새로고침해도 /schedule 등의 404가 발생하지 않는다.
  const LOCAL_ROUTE_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);
  const STATIC_HTML_ENTRY = /\/[^/]+\.html$/i.test(window.location.pathname);
  const ROUTING_MODE = ((window.location.protocol === 'http:' || window.location.protocol === 'https:')
    && !LOCAL_ROUTE_HOSTS.has(window.location.hostname) && !STATIC_HTML_ENTRY)
    ? 'path'
    : 'hash';

  /**
   * 경로 문자열 정규화 — 라우팅 비교용 단일 키 형식.
   * 1) 빈/falsy → "/".
   * 2) 앞에 "/" 자동 부착, 끝의 "/" 제거.
   * 3) 소문자화.
   * 4) HTML 진입 경로(index.html, overlay_dashboard_*)는 모두 "/"로 매핑.
   */
  function normalizeRoutePath(pathname){
    let path = String(pathname || '/').trim() || '/';
    if(!path.startsWith('/')) path = `/${path}`;
    path = path.replace(/\/+$/, '') || '/';
    path = path.toLowerCase();
    if(path === '/index.html'
      || path === '/overlay_dashboard' || path === '/overlay_dashboard.html'
      || path === '/overlay_dashboard_five_cols' || path === '/overlay_dashboard_five_cols.html'){
      return '/';
    }
    return path;
  }

  /** 현재 라우팅 모드(path/hash)에 맞춰 active route 정규화 후 반환. */
  function getActiveRoutePath(){
    if(ROUTING_MODE === 'hash'){
      return normalizeRoutePath((window.location.hash || '').replace(/^#/, '') || '/');
    }
    return normalizeRoutePath(window.location.pathname);
  }

  /** path → page id 매핑. 알 수 없는 path면 'main-big' 기본 반환. */
  function resolvePageFromPath(pathname = null){
    if(pathname != null) return ROUTE_TO_PAGE[normalizeRoutePath(pathname)] || 'main-big';
    return ROUTE_TO_PAGE[getActiveRoutePath()] || 'main-big';
  }

  /**
   * page id에 맞는 URL로 history 동기화.
   * 1) 매핑 없는 page → '/'.
   * 2) 이미 같은 route면 no-op.
   * 3) historyMode가 'replace'면 replaceState, 'push'면 pushState 사용.
   * 4) hash 모드에선 pathname+search를 base로 두고 # 뒤 route만 변경.
   */
  function syncRouteForPage(page, historyMode = 'push'){
    const route = PAGE_TO_ROUTE[page] || '/';
    if(getActiveRoutePath() === route) return;
    const fn = historyMode === 'replace' ? 'replaceState' : 'pushState';
    if(ROUTING_MODE === 'hash'){
      const base = `${window.location.pathname}${window.location.search}`;
      const nextUrl = route === '/' ? base : `${base}#${route}`;
      window.history[fn]({ page }, '', nextUrl);
      return;
    }
    // 쿼리스트링(예: 팝업 분리의 ?popout=theme)을 유지한 채 경로만 바꾼다 — 이전엔 route만
    // 넘겨 쿼리스트링이 사라졌고, path 라우팅(배포 환경)에서 팝업 창을 새로고침하면
    // ?popout=... 이 없어져 팝업 모드가 풀리고 일반 메인 창처럼 부팅돼버리는 문제가 있었다.
    window.history[fn]({ page }, '', route + window.location.search);
  }

  /**
   * 페이지 활성화 단일 진입점.
   * 1) 매핑 없는 page는 'main-big'으로 폴백.
   * 2) 탭 버튼 active 상태 + .page 콘텐츠 visibility 갱신.
   * 3) tactics-active body 클래스 토글(전술판 전용 글로벌 CSS).
   * 4) 테마 탭에서만 수동 모드 토글 표시.
   * 5) syncRoute=true(default)면 history 갱신.
   * 6) 'page:activated' 이벤트 dispatch — events/stats 패널 등이 받아 재렌더.
   */
  function activatePage(page, options = {}){
    const nextPage = PAGE_TO_ROUTE[page] ? page : 'main-big';
    const { syncRoute = true, historyMode = 'push' } = options;
    if (nextPage === 'schedule') {
      // 5분 넘게 차단돼있다가 돌아온 거면, 위젯이 그 사이 내부적으로 맛이 가있을 수 있어
      // fetch 트릭 대신 그냥 새로고침으로 깔끔하게 재초기화한다. 새로고침 전에 URL을
      // /schedule로 먼저 동기화해둬야 새로고침 후에도 같은 탭으로 돌아온다.
      if (_widgetBlocked && _widgetBlockedAt && (Date.now() - _widgetBlockedAt) > WIDGET_STALE_RELOAD_MS) {
        if (syncRoute) syncRouteForPage(nextPage, historyMode);
        window.location.reload();
        return;
      }
      _widgetBlocked = false;
      _scheduleWidgetMount();
    } else {
      // 이미 차단 상태면 타임스탬프를 건드리지 않는다 — 비-일정 탭 사이를 여러 번 옮겨다녀도
      // "차단이 시작된 시각"이 매번 갱신되면 5분 경과 판정이 절대 누적되지 않는 문제가 있었음.
      if (!_widgetBlocked) _widgetBlockedAt = Date.now();
      _widgetBlocked = true;
    }
    tabButtons.forEach(b=>b.classList.toggle('active', b.dataset.page===nextPage));
    document.querySelectorAll('.page').forEach(p=>p.classList.remove('active'));
    const el2=document.getElementById(`page-${nextPage}`);
    if(el2) el2.classList.add('active');
    document.body.classList.toggle('tactics-active', nextPage === 'tactics');
    document.body.classList.toggle('watch-active', nextPage === 'watch');
    document.body.classList.toggle('schedule-active', nextPage === 'schedule');
    // 테마 탭일 때만 수동 모드 토글 표시
    if(manualToggleTabbar) manualToggleTabbar.style.display = nextPage==='theme' ? 'flex' : 'none';
    if(syncRoute) syncRouteForPage(nextPage, historyMode);
    document.dispatchEvent(new CustomEvent('page:activated', { detail: { page: nextPage } }));
  }
  // 외부에서 페이지 전환 가능하도록 노출 (fixture.js의 메인 표시 버튼 등에서 사용)
  window.activatePage = activatePage;

  /**
   * 같이보기가 일정 화면을 겹쳐 띄울 때(js/watch/schedule.js) 호출한다.
   * 열 때는 위젯을 처음 한 번 만들고 차단 기록을 멈춘다. 닫을 때는 일정 탭을 떠난 것과 같이 차단 시작 시각을 기록한다.
   * 오래 비웠다가 열어도 일정 탭처럼 새로고침하지 않는다. 방송 중인 같이보기 화면 전체가 다시 로드되기 때문이다.
   */
  window.scheduleWidgetBorrow = borrowed => {
    if (borrowed) {
      _widgetBlocked = false;
      _scheduleWidgetMount();
    } else if (!document.getElementById('page-schedule')?.classList.contains('active')) {
      _widgetBlockedAt = Date.now();
      _widgetBlocked = true;
    }
  };

  // [이벤트 등록] 탭 버튼 클릭으로 페이지 전환.
  // 클릭 후 버튼 blur — 활성 버튼이 포커스를 잡고 있으면 이후 사용자가 누르는 Space가
  // 버튼의 native click 트리거에도 걸려 토글이 꼬이는 문제 방지 (또한 timer space 단축키 정상 동작)
  tabButtons.forEach(btn=>btn.addEventListener('click', ()=>{
    if (btn.dataset.page === 'theme' && typeof popoutModeEnabled === 'function' && popoutModeEnabled()) {
      window.Popout.open('theme', {});
      btn.blur();
      return;
    }
    activatePage(btn.dataset.page);
    btn.blur();
  }));
  window.addEventListener('popstate', ()=>activatePage(resolvePageFromPath(), { syncRoute: false }));
  if(ROUTING_MODE === 'hash'){
    window.addEventListener('hashchange', ()=>activatePage(resolvePageFromPath(), { syncRoute: false }));
  }
  activatePage(resolvePageFromPath(), { historyMode: 'replace' });

  // bfcache(back-forward cache)에서 페이지가 복원됐을 때 위젯 재초기화.
  // Chrome이 탭을 동결했다가 되살리는 경우 event.persisted=true. 이 때 JS 상태가
  // 그대로 재개되어 위젯이 오래된 데이터를 보여주게 된다.
  // 스케줄 탭이 활성화된 채로 복원됐다면 _widgetBlocked=false라 5분 재로드 조건이
  // 발동되지 않으므로, pageshow에서 직접 reload해 위젯을 재초기화한다.
  window.addEventListener('pageshow', event => {
    if (!event.persisted) return;
    const currentPage = resolvePageFromPath();
    if (currentPage === 'schedule') {
      window.location.reload();
    } else {
      // 스케줄 탭 밖에서 복원됐으면, 다음에 스케줄 탭으로 돌아올 때 5분 재로드가 발동되도록
      // 차단 시작 시각을 "충분히 오래 전"으로 강제 설정한다.
      _widgetBlocked = true;
      _widgetBlockedAt = Date.now() - WIDGET_STALE_RELOAD_MS - 1;
    }
  });
