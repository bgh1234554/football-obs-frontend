/**
 * [사이드바: 메뉴 가시성과 기존 조작 연결]
 * 메뉴 열기/닫기의 CSS 클래스와 접근성 상태를 함께 바꾸고 기존 수동 모드 입력/메뉴 바 동작에 연결한다.
 *
 * 처리 흐름:
 *  1. 메뉴 버튼·닫기·배경 클릭에 열기/닫기를 연결한다.
 *  2. 사이드바의 수동 모드 입력은 기존 입력기의 상태/변경 이벤트와 동기화한다.
 *  3. 메뉴 바 표시 함수는 기존 동작을 호출한 뒤 사이드바 버튼 문구를 맞춘다.
 *  4. Escape는 열린 사이드바를 닫고 Tab은 폼 컨트롤에 포커스가 없을 때만 메뉴를 전환한다.
 *
 * 페이지 선택과 URL 변경은 router.js가 맡는다. 입력/버튼에서 Tab을 가로채지 않아
 * 일반적인 폼 탐색과 메뉴 열기 단축 동작이 충돌하지 않도록 한다.
 */
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// [사이드바] 탭 바를 사이드바 메뉴처럼 열고 닫고, 수동 모드 토글과 기본 단축키를 연결
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
(function() {
  const backdrop  = document.getElementById('sidebarBackdrop');
  const nav       = document.getElementById('sidebarNav');
  const toggleBtn = document.getElementById('tabsBar');
  // 같이보기 전용 왼쪽 위 메뉴 버튼(#tabsBar와 같은 메뉴를 연다)
  const watchTopBtn = document.getElementById('watchTopMenu');
  const closeBtn  = document.getElementById('sidebarClose');

  /**
   * 같이보기에서 어느 버튼으로 여는지에 따라 메뉴 모양을 고른다. 왼쪽 위 버튼은 일반 화면처럼 옆에서 나오는 세로 메뉴
   * (body.wt-menu-top), 아래쪽 버튼은 하단 경계에서 올라오는 가로 메뉴. 메뉴에서 여는 설정·경기 ID 입력 등은 어느 쪽이든 같은 하단 자리.
   * 닫힌 위치가 서로 달라(옆/아래) 모양을 바꾼 순간 진행 중인 전환을 끝내 메뉴가 화면을 가로지르지 않게 한다.
   */
  function setWatchMenuMode(fromTop) {
    if (document.body.classList.contains('wt-menu-top') === fromTop) return;
    document.body.classList.toggle('wt-menu-top', fromTop);
    for (const animation of nav.getAnimations()) {
      if (['transform','visibility'].includes(animation.transitionProperty)) animation.cancel();
    }
    getComputedStyle(nav).transform;
  }

  /** 사이드바를 화면에 노출하고 접근성 상태를 열린 값으로 바꾼다. */
  function openSidebar(fromTop = false) {
    if (document.body.classList.contains('watch-active')) {
      if (document.body.classList.contains('controls-hidden')) return;
      WatchView.close();
      setWatchMenuMode(fromTop === true);
      nav.scrollTop = 0;
      nav.querySelector('.sidebar-body').scrollTop = 0;
    }
    document.body.classList.add('sidebar-open');
    nav.setAttribute('aria-hidden', 'false');
    toggleBtn.setAttribute('aria-expanded','true');
    watchTopBtn?.setAttribute('aria-expanded','true');
    if (document.body.classList.contains('watch-active')) closeBtn.focus({preventScroll:true});
  }

  /** 사이드바를 닫고 접근성 상태를 숨김으로 되돌린다. */
  function closeSidebar() {
    document.body.classList.remove('sidebar-open');
    nav.setAttribute('aria-hidden', 'true');
    toggleBtn.setAttribute('aria-expanded','false');
    watchTopBtn?.setAttribute('aria-expanded','false');
  }

  // 기본 열기/닫기 트리거 연결.
  toggleBtn.addEventListener('click', () => openSidebar());
  watchTopBtn?.addEventListener('click', () => openSidebar(true));
  document.getElementById('open-fixture-overlay')?.addEventListener('click', () => {
    if (document.body.classList.contains('watch-active')) closeSidebar();
  });
  window.closeSidebar = closeSidebar; // 메뉴의 점수판 추가(board-editing.js)가 같이보기 일정 확인을 열기 전에 부른다
  closeBtn.addEventListener('click', closeSidebar);
  backdrop.addEventListener('click', closeSidebar);
  document.addEventListener('controls:visibility', e => { if (e.detail.hidden) closeSidebar(); });
  let wasWatching = document.body.classList.contains('watch-active');
  document.addEventListener('page:activated', () => {
    closeSidebar();
    const watching = document.body.classList.contains('watch-active');
    if (watching === wasWatching) return;
    wasWatching = watching;
    // 일반 화면은 좌우로, 같이보기는 아래로 메뉴를 숨긴다. 닫힌 위치끼리 보간하면
    // 메뉴가 화면을 가로지르므로 방향이 바뀐 순간에만 진행 중인 전환을 끝낸다.
    // 이후 사용자가 직접 여닫을 때는 각 화면의 CSS 전환 시간을 그대로 사용한다.
    for (const animation of nav.getAnimations()) {
      if (['transform','visibility'].includes(animation.transitionProperty)) animation.cancel();
    }
  });

  // 탭 클릭 시 사이드바 닫기
  document.querySelectorAll('.tab[data-page]').forEach(function(btn) {
    btn.addEventListener('click', function() { closeSidebar(); });
  });

  // 사이드바 수동 모드 미러 토글 - 두 체크박스 동기화
  // manualModeToggle은 테마 탭에, sidebarManualMirror는 사이드바에 위치
  // confirm 취소 시 toggleManualMode()가 checked를 false로 되돌리므로 mirror를 재동기화
  var manualCheck   = document.getElementById('manualModeToggle');
  var sidebarMirror = document.getElementById('sidebarManualMirror');
  if (sidebarMirror) {
    sidebarMirror.addEventListener('change', function() {
      if (manualCheck) manualCheck.checked = sidebarMirror.checked;
      toggleManualMode();
      if (manualCheck) sidebarMirror.checked = manualCheck.checked;
      // 토글에 포커스가 남으면 점수 단축키가 입력 중으로 판단되어 듣지 않는다.
      sidebarMirror.blur();
    });
  }
  if (manualCheck) {
    manualCheck.addEventListener('change', function() {
      if (sidebarMirror) sidebarMirror.checked = manualCheck.checked;
    });
  }

  // toggleTabsAndPages 패치 — "탭 숨기기/보이기" 텍스트를 "메뉴 바 숨기기/보이기"로 덮어씀
  var _origToggle = window.toggleTabsAndPages;
  window.toggleTabsAndPages = function() {
    _origToggle && _origToggle();
    var btn = document.getElementById('btn-toggle-tabs');
    var bar = document.getElementById('tabsBar');
    if (btn && bar) btn.textContent = bar.style.display === 'none' ? '메뉴 바 보이기 (H)' : '메뉴 바 숨기기 (H)';
  };

  // 키보드 단축키
  document.addEventListener('keydown', function(e) {
    // Esc — 사이드바 닫기
    if (e.key === 'Escape' && document.body.classList.contains('sidebar-open')) {
      closeSidebar();
      return;
    }
    // Tab — 사이드바 열기/닫기 (input/textarea/select/button 포커스 중에는 무시)
    if (e.key === 'Tab' && !e.target.matches('input, textarea, select, button')) {
      e.preventDefault();
      document.body.classList.contains('sidebar-open') ? closeSidebar() : openSidebar();
    }
  });
})();
