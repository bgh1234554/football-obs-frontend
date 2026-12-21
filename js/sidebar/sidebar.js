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
  const closeBtn  = document.getElementById('sidebarClose');

  /** 사이드바를 화면에 노출하고 접근성 상태를 열린 값으로 바꾼다. */
  function openSidebar() {
    if (document.body.classList.contains('watch-active')) {
      if (document.body.classList.contains('controls-hidden')) return;
      WatchView.close();
      nav.scrollTop = 0;
      nav.querySelector('.sidebar-body').scrollTop = 0;
    }
    document.body.classList.add('sidebar-open');
    nav.setAttribute('aria-hidden', 'false');
    toggleBtn.setAttribute('aria-expanded','true');
    if (document.body.classList.contains('watch-active')) closeBtn.focus({preventScroll:true});
  }

  /** 사이드바를 닫고 접근성 상태를 숨김으로 되돌린다. */
  function closeSidebar() {
    document.body.classList.remove('sidebar-open');
    nav.setAttribute('aria-hidden', 'true');
    toggleBtn.setAttribute('aria-expanded','false');
  }

  // 기본 열기/닫기 트리거 연결.
  toggleBtn.addEventListener('click', openSidebar);
  document.getElementById('open-fixture-overlay')?.addEventListener('click', () => {
    if (document.body.classList.contains('watch-active')) closeSidebar();
  });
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
