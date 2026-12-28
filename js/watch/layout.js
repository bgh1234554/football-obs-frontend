// [같이보기 영역 계산과 메뉴 관리]
// 1. 현재 창을 페이지 내부 좌표로 환산하고 영상의 오른쪽 아래 꼭짓점을 구한다.
// 2. 나머지 영역을 오른쪽 명단, 하단 패널, 캠으로 나눠 CSS와 다른 모듈에 같은 치수를 전달한다.
// 3. 경계를 놓으면 설정을 저장하고, 취소하거나 뷰를 떠나면 저장된 치수로 복원한다.
// 같이보기는 별도의 경기나 폴링을 만들지 않고 현재 중계의 표시 영역만 관리한다.
const WatchView = (() => {
  const page = document.getElementById('page-watch');
  const right = document.getElementById('wt-right');
  const bottom = document.getElementById('wt-bottom');
  const drawer = document.getElementById('wt-drawer');
  const content = document.getElementById('wt-content');
  const gear = document.getElementById('wt-gear');
  document.getElementById('wt-refresh').append(document.querySelector('.fixture-poll-refresh svg').cloneNode(true));
  gear.append(document.querySelector('#settingsGearBtn svg').cloneNode(true));
  const active = () => page.classList.contains('active');
  const clamp = (x, min, max) => Math.min(max, Math.max(min, x));
  let drag, frame;
  // lineup.js와 panels.js가 이 객체에 그리기 함수를 추가한다. 창 크기가 바뀔 때마다 box를 교체하므로 사용할 때 다시 읽는다.
  const view = { lineupAt:where=>['both',where].includes(getSetting('watchLocation')), page, right, bottom, content, drawer, gear, active, layout, open, close, clamp };
  const value = axis => drag?.axis === axis ? drag.value : getSetting('watch' + axis);

  // 편집을 시작한 영역을 유지해 저장 후 같은 위치에서 명단을 확인할 수 있게 한다.
  page.addEventListener('click', e => {
    if (!e.target.closest('[data-manual],[data-lineup-source],[data-formation-edit],#wt-drawer button')) return;
    const useRight = right.contains(e.target) || (drawer.contains(e.target) && view.lineupAt('right'));
    // 지난 경기와 오늘 경기를 오가는 편집기는 탭과 포메이션만으로도 낮은 하단을 채운다.
    // 하단 교체 명단에서 열어도 이 편집기는 오른쪽에 배치해 입력 행을 확보한다.
    for (const modal of document.querySelectorAll('.dp-manual-backdrop')) {
      modal.classList.toggle('wt-edit-right', useRight || modal.id === 'tacticsNamesBackdrop');
    }
  },true);

  // 창 높이가 줄어도 가로 폭으로 정한 영상 좌표를 유지한다. 하단 조작 공간조차 없는 경우에만 제한한다.
  function layout() {
    if (!active() || !page.clientWidth) return;
    const w = page.clientWidth;
    const scale = w / 1920;
    // 터치 화면에서는 실제 화면 배율에 맞춰 조작부만 키운다. 영상과 캠의 16:9 기준은 유지한다.
    const viewport = page.getBoundingClientRect();
    const unit = w / viewport.width;
    const h = viewport.height * unit;
    const touch = matchMedia('(pointer:coarse)').matches;
    const controls = touch ? clamp(unit*.95,1,3.2) : 1;
    // 영상 높이는 너비의 9/16이다. 조작부를 제외한 높이를 영상 너비의 백분율로 환산해 저장값을 덮어쓰지 않고 상한만 적용한다.
    const reserve = touch ? Math.min(102*controls,h*.26) : Math.min(90*scale,h*.15);
    const maxSize = Math.min(82, (h - reserve) * 1600 / (w * 9));
    const size = Math.min(value('Size'), maxSize);
    // 세 축 모두 페이지 너비에 대한 백분율이다. 위쪽 경계도 같은 단위를 써야 창 높이가 달라져도 이동량이 같다.
    const x = w * size / 100, y = x * 9 / 16;
    // 기본 캠 높이에서 부족한 만큼 오른쪽 명단을 줄인다. 이미 높이가 충분한 창에서는 음수가 되어 명단을 아래로 늘린다.
    // 기본 캠 높이는 오른쪽 열의 폭에 맞춘다. 가로 확장과 직접 조절한 높이는 서로 독립적으로 유지한다.
    const squareUp = (w - x) - (h - y);
    const limits = {
      Size: [Math.min(70, maxSize), maxSize],
      Left: [0, Math.min(20, Math.max(0, size - 47))],
      // 자동 높이가 음수(명단을 아래로 늘린 상태)여도 드래그와 저장값이 그 위치에서 이어지도록 하한을 거기까지 넓힌다.
      // 세로로 긴 창에서는 자동 높이가 -45%보다 낮을 수 있어 고정 하한을 두지 않는다. squareUp은 y-h(명단이 화면 끝까지)
      // 아래로 내려가지 않고, 저장 검증 하한(WATCH_SETTINGS.watchUp, -300%)과도 맞춘다.
      Up: [Math.max(WATCH_SETTINGS.watchUp[3], Math.min(0, Math.floor(squareUp * 10000 / w) / 100)), Math.min(45, Math.max(0, (y - 356 * scale) * 100 / w))]
    };
    const left = Math.min(value('Left'), limits.Left[1]) * w / 100;
    const up = value('Up') === 'auto' ? Math.min(squareUp, limits.Up[1]*w/100)
      : clamp(value('Up'), ...limits.Up) * w / 100;
    view.box = { w, h, x, y, left, up, scale, limits, size };
    document.body.style.setProperty('--wt-controls',String(controls));
    view.controls = controls;
    for (const [key, n] of Object.entries({ x, y, bw:x-left, rh:y-up, bh:h-y, unit })) {
      document.body.style.setProperty('--wt-' + key, n + 'px');
    }
    page.classList.toggle('wt-low', h-y < 168*scale*controls);
    // 넓은 범위의 :has() 탐색이 다른 뷰의 이름 측정마다 반복되지 않게 한다.
    document.body.classList.toggle('wt-short',page.classList.toggle('wt-short', h-y < 148*controls));
    if (drawer.dataset.kind === 'panels') close();
    // 드래그 중에는 기존 피치의 비율만 조정하고 놓은 뒤 최종 좌표에서 이름을 다시 측정한다.
    const pitch=right.querySelector('.wt-pitch');
    if (drag && pitch) {
      pitch.style.height=drag.height+'px';
      pitch.style.flex='none';
      pitch.style.transformOrigin='top';
      pitch.style.transform='scaleY('+((y-up)/drag.height)+')';
      return;
    }
    page.dispatchEvent(new Event('watch:layout'));
  }

  // 패널 목록과 빠른 설정은 같은 컨테이너를 번갈아 쓴다. 내용을 교체한 뒤 순환 타이머가 편집 상태를 다시 판단하도록 알린다.
  function open(type, nodes) {
    drawer.replaceChildren(...nodes);
    drawer.hidden = false;
    drawer.dataset.kind = type;
    document.body.classList.toggle('wt-drawer-open',type !== 'panels');
    gear.setAttribute('aria-expanded', String(type === 'settings'));
    page.dispatchEvent(new Event('watch:drawer'));
  }

  function close() {
    if (drawer.hidden) return;
    const opener = drawer.dataset.kind==='panels' ? document.getElementById('wt-choose') : gear;
    drawer.hidden = true;
    document.body.classList.remove('wt-drawer-open');
    delete drawer.dataset.kind;
    drawer.replaceChildren();
    gear.setAttribute('aria-expanded', 'false');
    page.dispatchEvent(new Event('watch:drawer'));
    opener?.focus({preventScroll:true});
  }


  // 포인터가 다른 경계로 넘어가도 처음 누른 축을 유지하고 놓을 때 한 번만 저장한다.
  function finish(commit) {
    if (!drag) return;
    cancelAnimationFrame(frame);
    const { id, grip, axis, value, start:dragStart } = drag;
    drag = null;
    if (grip.hasPointerCapture(id)) grip.releasePointerCapture(id);
    if (commit && value !== dragStart) setSetting('watch' + axis, value);
    layout();
    if (window.fsmScaleDrag) finishScoreboardScaleDrag();
  }
  function move(e) {
    if (drag?.id !== e.pointerId) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (dx === 0 && dy === 0 && drag.value === drag.start) return;
    // 영상 모서리는 이동 벡터를 16 대 9 대각선에 투영한 뒤 가로 성분만 쓴다. 분모 337은 16² + 9²이다.
    const delta = drag.axis === 'Up' ? -dy : drag.axis === 'Left' ? -dx : (16*dx+9*dy)*16/337;
    drag.value = clamp(Math.round((drag.start + delta * 100 / drag.width) * 100) / 100, ...view.box.limits[drag.axis]);
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(layout);
  }
  for (const grip of page.querySelectorAll('[data-wt-drag]')) {
    const axis = grip.dataset.wtDrag;
    grip.onpointerdown = e => {
      if (drag || e.button !== 0 || !e.isPrimary) return;
      e.preventDefault();
      // 자동 높이도 포인터를 누른 순간의 실제 위치에서 시작해야 처음 움직일 때 경계가 튀지 않는다.
      const start = axis === 'Up' && value(axis) === 'auto'
        ? view.box.up * 100 / view.box.w : clamp(value(axis), ...view.box.limits[axis]);
      drag = { grip, axis, id:e.pointerId, start, value:start, x:e.clientX, y:e.clientY, width:page.getBoundingClientRect().width, height:Math.max(1,right.clientHeight) };
      window.startBoardStageResize?.();
      grip.setPointerCapture(e.pointerId);
    };
    grip.onpointermove = move;
    grip.onpointerup = e => { if (drag?.id === e.pointerId) { move(e); finish(true); } };
    grip.onlostpointercapture = grip.onpointercancel = e => { if (drag?.id === e.pointerId) finish(false); };
    grip.ondblclick = () => setSetting('watch' + axis, SETTINGS_DEFAULTS['watch' + axis]);
  }
  window.addEventListener('blur', () => finish(false));
  document.addEventListener('keydown', e => {
    if (active() && e.key === 'Escape') {
      if (drag) finish(false);
      else if (!document.querySelector('.sp-backdrop.open,.dp-manual-backdrop.open,body.sidebar-open')) close();
    }
  });
  document.addEventListener('controls:visibility', e => {
    if (active() && e.detail.hidden) { finish(false); close(); }
  });
  document.addEventListener('page:activated', () => {
    if (!active()) { finish(false); close(); }
    else layout();
  });
  document.addEventListener('settings:change', e => {
    if (['watchSize','watchUp','watchLeft'].includes(e.detail?.category)) layout();
  });
  // 영상 자리 안내는 확인을 누를 때까지 보인다. 저장이 막힌 브라우저에서는 새로고침하면 다시 나온다.
  const hint = document.getElementById('wt-video-hint');
  const HINT_KEY = 'obs.watch.videoHint.v1';
  try { hint.hidden = localStorage.getItem(HINT_KEY) === 'done'; } catch { hint.hidden = false; }
  hint.querySelector('button').onclick = () => {
    hint.hidden = true;
    try { localStorage.setItem(HINT_KEY, 'done'); } catch { /* 저장하지 못해도 이번 화면에서는 닫는다. */ }
  };
  new ResizeObserver(() => { finish(false); layout(); }).observe(page);
  layout();
  return view;
})();
