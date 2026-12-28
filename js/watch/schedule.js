// [같이보기에서 일정 확인 열기]
// 1. 하단 조작 칸의 버튼으로 일정 확인을 열고, 점수판 표시 설정으로 영상 자리를 어떻게 쓰는지 보고 띄울 자리를 정한다.
//    점수판 OFF(영상 자리에 중계 화면)는 영상 자리, 점수판 ON(영상 자리에 캠)은 일반 브라우저면 별도 창,
//    OBS 브라우저 소스면 오른쪽 패널. 캠 자리와 하단 패널에는 띄우지 않는다.
// 2. 일정 탭 화면(#page-schedule)을 옮기지 않고 그 자리 폭에 맞춰 겹쳐 그린다(칸이 모자랄 때만 배율을 줄인다). 위젯 요소를 다시 붙이면
//    위젯 내부 요소가 다시 초기화될 수 있어서 같은 DOM을 그대로 보여 준다. 보던 날짜·리그와 위젯 수가 그대로라 API 호출도 늘지 않는다.
// 3. 4칸(또는 순위 칸을 뺀 3칸)이 거의 원래 크기로 들어가면 칸을 나란히 두고, 아니면 한 칸씩 크게 보여 주고
//    위쪽 탭(리그/경기/상세/순위)으로 바꾼다. 그래도 들어가지 않으면 일정 확인 탭으로 전환한다.
// 4. 경기를 불러오면 바로 닫고 원래 화면으로 돌아간다. 열려 있는 동안 하단 패널 자동 전환은 panels.js의 editing()이 멈춘다.
((v) => {
  const {page} = v;
  const schedule = document.getElementById('page-schedule');
  const pages = schedule?.parentElement;
  if (!schedule || !pages) return;
  // 이보다 작게 줄이면 위젯 글씨를 읽을 수 없다. 순위 칸을 빼도 이 배율이 안 나오면 일정 탭으로 전환한다.
  const MIN_SCALE = 0.6;
  // 배율을 줄이기 전 일정 화면의 최소 높이. 날짜 목록과 상세 정보가 몇 줄은 보여야 고를 수 있다.
  const MIN_HEIGHT = 420;
  // 선수 스탯 창이 일정 자리 안에 들어갈 최소 크기(레이아웃 px). 작으면 원래처럼 화면 전체 팝업으로 둔다.
  const MODAL_MIN = 420;
  // schedule-resize.js의 칼럼 최소 폭과 기본 비율. 겹쳐 그리는 동안에는 transform 때문에 그 모듈의 실측이 어긋나므로
  // 저장된 비율을 fr로 바꿔 CSS가 직접 나누게 한다.
  const MIN_PX = typeof SCHED_GRID_MIN_PX !== 'undefined' ? SCHED_GRID_MIN_PX : [140,160,280,220];
  const GAP = 8, PAD = 16;
  const minWidth = columns => MIN_PX.slice(0,columns).reduce((a,b)=>a+b,0) + GAP*(columns-1) + PAD;
  // 칸을 나란히 둘 때 이보다 작게 줄여야 하면 한 칸씩 보여 준다. OBS 오른쪽 패널(기본 384px)은 3칸이 0.63배가 되어
  // 위젯 글씨와 버튼이 너무 작았다.
  const GRID_SCALE = 0.85;
  // 한 칸씩 보여 줄 때의 최소 폭. 위젯 경기 목록이 줄바꿈 없이 읽히는 폭이다.
  const STACK_MIN = 300;
  const grid = schedule.querySelector('.widgetGrid');
  const panels = grid ? [...grid.children].filter(n => n.classList.contains('panel')) : [];
  // 탭 순서와 보여 줄 칸(.widgetGrid 안 순서). 일정 탭의 칸 순서와 같게 두고, 열 때는 경기 탭이 선택된다.
  const TABS = [['리그',0],['경기',1],['상세',2],['순위',3]];
  const GAMES = 1, DETAILS = 2;

  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'wt-schedule';
  button.title = '일정 확인';
  button.setAttribute('aria-label','일정 확인 열기');
  button.setAttribute('aria-pressed','false');
  button.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>';
  document.getElementById('wt-actions').prepend(button);

  let where = '';      // 'video' | 'right'
  let modalObserver;
  let tab = GAMES;     // 한 칸씩 볼 때 보이는 칸(.widgetGrid 안 순서). 열 때마다 날짜별 경기 목록부터
  let tabBar = null;

  const isOpen = () => document.body.classList.contains('wt-schedule-open');

  /**
   * 띄울 자리의 사각형(.pages 기준 레이아웃 px)을 돌려준다.
   * 같이보기 영역 계산(layout.js)의 box를 그대로 쓴다. 오른쪽 패널은 캠 위의 명단 자리(영상 오른쪽, 위쪽 경계까지)다.
   */
  function area(kind) {
    const b = v.box;
    if (!b) return null;
    return kind === 'video' ? { left:0, top:0, width:b.x, height:b.y }
      : { left:b.x, top:0, width:b.w - b.x, height:b.y - b.up };
  }

  /**
   * 배율과 원래 크기를 정한다. 글씨가 일정 탭과 같은 크기로 보이도록 배율 1(자리 폭 그대로)을 먼저 쓰고,
   * 칼럼 최소 폭이 자리보다 넓을 때만 그만큼 줄인다. 처음에는 페이지 폭 화면을 통째로 줄였는데
   * 영상 자리에서도 0.8배가 되어 패널 제목과 위젯 글씨가 너무 작았다.
   * 4칸, 순위 칸을 뺀 3칸 순서로 GRID_SCALE 이상이 나오는지 보고, 둘 다 안 되면 한 칸씩(columns 1) 보여 준다.
   */
  function fit(rect) {
    const size = (scale, columns) => {
      const height = rect.height / scale;
      return height < MIN_HEIGHT ? null : { scale, width: rect.width / scale, height, columns };
    };
    for (const columns of [4,3]) {
      const scale = Math.min(1, rect.width / minWidth(columns));
      if (scale >= GRID_SCALE) return size(scale, columns);
    }
    const scale = Math.min(1, rect.width / STACK_MIN);
    return scale < MIN_SCALE ? null : size(scale, 1);
  }

  // 한 칸씩 볼 때 위쪽 탭. 위젯 요소가 아니라서 열 때 붙이고 닫을 때 뗀다.
  function showTab(index) {
    tab = index;
    panels.forEach((p,i) => p.classList.toggle('wt-schedule-current', i === index));
    tabBar?.querySelectorAll('button').forEach((b,i) => b.setAttribute('aria-pressed', String(TABS[i][1] === index)));
  }
  function mountTabs(on) {
    if (!on) { tabBar?.remove(); tabBar = null; return; }
    if (tabBar) return;
    tabBar = document.createElement('div');
    tabBar.className = 'wt-schedule-tabs wt-segments';
    tabBar.setAttribute('role','group');
    tabBar.setAttribute('aria-label','일정 확인 칸');
    TABS.forEach(([label,index]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.addEventListener('click', () => showTab(index));
      tabBar.append(b);
    });
    grid.before(tabBar);
    showTab(tab);
    syncTabColors();
  }

  /**
   * 탭 줄은 같이보기 패널 색(같이보기 설정의 패널 색, 정보 패널 색 공유 포함)을 따른다. 일정 화면은 #page-watch 밖이라
   * --wt-bg/--wt-text를 물려받지 못해 계산된 값을 옮겨 적는다. 배경 이미지 위에서도 보이도록 투명도는 빼고 불투명하게 칠한다.
   */
  function syncTabColors() {
    if (!tabBar) return;
    const css = getComputedStyle(page);
    const rgb = css.getPropertyValue('--wt-bg').match(/[\d.]+/g);
    if (rgb?.length >= 3) tabBar.style.setProperty('--wt-tab-bg', `rgb(${rgb.slice(0,3).join(',')})`);
    const text = css.getPropertyValue('--wt-text').trim();
    if (text) tabBar.style.setProperty('--wt-tab-text', text);
  }

  // 위젯이 다음 칸에 내용을 그리면 그 칸으로 넘어간다. 리그를 고르면 Games 칸에 리그 위젯이,
  // 경기를 고르면 Details 칸에 경기 위젯이 새로 들어간다.
  const follow = new MutationObserver(list => {
    if (!document.body.classList.contains('wt-schedule-stack')) return;
    for (const m of list) if (m.addedNodes.length) showTab(m.target.id === 'game-content' ? DETAILS : GAMES);
  });
  for (const id of ['games-list','game-content']) {
    const target = document.getElementById(id);
    if (target) follow.observe(target, { childList:true });
  }

  // 순위 칸을 빼면 남은 3칸만 같은 비율로 나눈다. 저장된 비율이 없으면 일정 탭 기본값과 같다.
  function columnsTemplate(columns) {
    const ratios = (typeof scheduleGridLoadRatios === 'function' && scheduleGridLoadRatios()) || [247/1880,316/1880,667/1880,650/1880];
    return ratios.slice(0,columns).map((r,i) => `minmax(${MIN_PX[i]}px,${r}fr)`).join(' ');
  }

  // 지금 자리에 맞춰 위치와 배율을 다시 적용한다. 들어가지 않으면 false.
  function place() {
    const rect = area(where);
    const size = rect && fit(rect);
    if (!size) return false;
    const s = schedule.style;
    s.left = rect.left + 'px';
    s.top = rect.top + 'px';
    s.width = size.width + 'px';
    s.height = size.height + 'px';
    s.transform = `scale(${size.scale})`;
    document.body.classList.toggle('wt-schedule-narrow', size.columns === 3);
    document.body.classList.toggle('wt-schedule-stack', size.columns === 1);
    mountTabs(size.columns === 1);
    if (size.columns > 1) grid?.style.setProperty('--wt-schedule-columns', columnsTemplate(size.columns));
    return true;
  }

  /**
   * 위젯의 선수 스탯 창(modal-component)은 body 끝에 화면 전체 크기로 붙는다.
   * 일정 자리가 충분히 크면 그 자리만 덮게 줄이고, 작으면 원래처럼 화면 전체 팝업으로 둔다.
   */
  function fitModal(modal) {
    const backdrop = modal.querySelector('.modal-widget-backdrop');
    if (!backdrop || !isOpen()) return;
    const r = getDisplayLayoutRect(schedule);
    if (r.width < MODAL_MIN || r.height < MODAL_MIN) return;
    Object.assign(backdrop.style, { left:r.left+'px', top:r.top+'px', width:r.width+'px', height:r.height+'px' });
  }

  function open() {
    if (isOpen()) return;
    const board = getSetting('watchBoard') === 'on';
    if (board && !window.obsstudio && window.Popout) {
      // 영상 자리가 캠이고 일반 브라우저(창 캡처)면 방송 화면은 그대로 두고 별도 창에서 고른다.
      if (window.Popout.open('schedule', {})) return;
    }
    where = board ? 'right' : 'video';
    tab = GAMES;
    document.body.classList.add('wt-schedule-open');
    if (!place()) {
      close();
      window.activatePage?.('schedule');
      return;
    }
    // 위젯이 아직 없으면 만들고, 일정 화면이 보이는 동안 위젯 요청을 허용한다(schedule-widget-network.js).
    window.scheduleWidgetBorrow?.(true);
    button.setAttribute('aria-pressed','true');
    button.setAttribute('aria-label','일정 확인 닫기');
    modalObserver = new MutationObserver(list => {
      for (const m of list) for (const n of m.addedNodes) if (n.localName === 'modal-component') fitModal(n);
    });
    modalObserver.observe(document.body,{childList:true});
    page.dispatchEvent(new Event('watch:drawer'));
  }

  function close() {
    if (!isOpen()) return;
    document.body.classList.remove('wt-schedule-open','wt-schedule-narrow','wt-schedule-stack');
    mountTabs(false);
    for (const key of ['left','top','width','height','transform']) schedule.style[key] = '';
    grid?.style.removeProperty('--wt-schedule-columns');
    modalObserver?.disconnect();
    modalObserver = null;
    // 일정 자리 안으로 줄여 둔 선수 스탯 창은 기준 자리가 없어지므로 같이 닫는다.
    for (const modal of document.querySelectorAll('body > modal-component')) modal.remove();
    window.scheduleWidgetBorrow?.(false);
    button.setAttribute('aria-pressed','false');
    button.setAttribute('aria-label','일정 확인 열기');
    page.dispatchEvent(new Event('watch:drawer'));
  }

  button.addEventListener('click', () => { isOpen() ? close() : open(); button.blur(); });
  // 같이보기 경계를 옮기거나 창 크기가 바뀌면 같은 자리에 다시 맞춘다. 더 이상 들어가지 않으면 일정 탭으로 전환한다.
  page.addEventListener('watch:layout', () => {
    if (isOpen() && !place()) { close(); window.activatePage?.('schedule'); }
  });
  // 경기를 불러오면 fixture.js가 같이보기 배치를 유지한 채 경기만 바꾼다. 그다음 일정 확인을 닫는다.
  document.getElementById('panel-fixture-load-btn')?.addEventListener('click', () => { if (isOpen()) setTimeout(close); });
  document.addEventListener('page:activated', () => { if (!v.active()) close(); });
  document.addEventListener('settings:change', e => { e.detail?.category === 'watchBoard' ? close() : syncTabColors(); });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !isOpen() || document.querySelector('body > modal-component, #fixture-overlay.open')) return;
    close();
  });
  v.openSchedule = open; // 메뉴와 빈 점수판의 '일정에서 고르기'(board-editing.js)
  v.closeSchedule = close;
})(WatchView);
