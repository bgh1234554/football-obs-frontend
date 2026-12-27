/**
 * [앱 초기화: 저장 상태 복원과 화면 제어 연결]
 * 앞서 로드된 상태/렌더/테마/타이머 모듈을 실제 DOM에 연결하는 실행 단계이다.
 *
 * 처리 순서:
 *  1. 저장 상태를 복원하고 FSM 테마 선택/리그 연결과 수동 모드 입력을 동기화한다.
 *  2. 초기 시계와 점수판을 렌더한 뒤 실측이 필요한 배율/득점자 배치를 예약한다.
 *  3. 수동 입력·리셋·보조 조작 등 공통 컨트롤에 기존 상태 변경 함수를 연결한다.
 *  4. 창/보드 크기와 글꼴·관련 화면 변경에 따라 필요한 레이아웃 보정을 다시 예약한다.
 *
 * 저장 상태 복원 전의 기본값이 잠깐 노출되지 않도록 FSM 준비 플래그를 복원 이후에 세운다.
 * DOM 크기를 쓰는 작업은 초기 render 뒤에 두어 아직 내용이 없는 높이로 배율을 정하지 않는다.
 */
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // [초기화] 페이지 로드 시 저장된 상태를 복원하고 스코어보드를 초기 렌더링
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  // 1. LocalStorage에서 상태 복원
  //    점수판이 여러 개면 createBoardRoot로 나머지 점수판 화면을 만든다. 그 함수가 없는 동안(D-5a 전)과
  //    별도 창에서는 선택된 점수판 하나만 띄우고 나머지 저장값은 그대로 둔다.
  restore(!window.__POPOUT_MODE__ && typeof createBoardRoot === 'function' ? createBoardRoot : null);
  initFsmThemeSelect();
  boards.forEach(board => withBoard(board, () => {
    if (!Object.hasOwn(FSM_THEMES, state.fsmTheme)) state.fsmTheme = 'auto';
    window.autoApplyTemplateByLeagueId(state.leagueId, state.leagueLogoUrl || null);
  }));
  // 폰트 완료 콜백이 init.js 로딩보다 빨라도 저장 상태 복원 전에는 표시하지 않는다.
  fsmInitialStateReady = true;
  // 1-1. 수동 모드 상태 UI 반영
  if(state.manualMode){
    if(el.manualModeToggle) el.manualModeToggle.checked = true;
    if(el.manualSection) el.manualSection.classList.add('visible');
    syncManualInputs();
  }
  // 3. 시계 텍스트 초기화 및 전체 렌더
  boards.forEach(board => withBoard(board, () => {
    el.clock.textContent = fmtClock(state.seconds);
    render();
  }));
  // 4. 배율은 DOM이 렌더된 뒤 적용해야 scrollHeight가 정확함
  requestAnimationFrame(initBoardScale);

  // 5. 창 크기 변경 시 (개발자도구 열고닫기 포함) 득점자 note 위치 재계산
  window.addEventListener('resize', () => autoLayoutNotes());
  if (window.ResizeObserver) {
    const board = $('board');
    if (board) {
      // 전환 애니메이션 중에는 위치만 따라가고 끝난 뒤 한 번 피팅한다(render.js autoLayoutNotesOnResize).
      const noteLayoutObserver = new ResizeObserver(() => autoLayoutNotesOnResize());
      noteLayoutObserver.observe(board);
      // 같이보기로 전환하면 점수판 자체는 그대로여도 득점자를 배치할 전체 폭이 바뀐다.
      const wrap = $('boardStageWrap');
      if (wrap) noteLayoutObserver.observe(wrap);
      board.querySelectorAll('.scoreboard-main, .scoreboard-timer, .time, .extra-time')
        .forEach(node => noteLayoutObserver.observe(node));
    }
  }

  /** about.md 파일을 fetch하여 markdown-it으로 파싱 + DOMPurify로 sanitize 후 about-rendered에 삽입 */
  const aboutEl = document.getElementById('about-rendered');

  /**
   * 한글 포함 헤딩 텍스트를 anchor id로 변환.
   * markdown-it-anchor의 slugify 옵션으로 주입 — 영어 lowercase + 공백→하이픈 + 한글 보존.
   */
  function aboutSlug(raw) {
    return String(raw)
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s-]/gu, '')
      .replace(/\s+/g, '-')
      .replace(/-{2,}/g, '-')
      .replace(/^-|-$/g, '');
  }

  /**
   * 렌더링된 About 제목을 기준으로 본문을 주제별 탭에 나누고 문서 내 이동을 연결한다.
   * 원본 Markdown은 수정하지 않으며 탭 전환 시 접근성 상태·포커스·스크롤을 맞춘다.
   * @param {HTMLElement} scrollPane About 본문이 스크롤되는 컨테이너.
   */
  function buildAboutTabs(scrollPane) {
    const groups = [
      ['start', '시작하기'], ['broadcast', 'OBS 송출 환경'],
      ['guide', '데이터 안내'], ['keys', '단축키'],
      ['scoreboard', '점수판 조작 메뉴'],
      ['main', '중계 화면'], ['watch', '같이보기'], ['settings', '설정'], ['theme', '테마'],
      ['schedule', '일정 확인'], ['tactics', '전술판'], ['advanced', '고급'], ['info', '문의 / 기타'],
    ];
    const sections = new Map(groups.map(([key, label]) => {
      const panel = document.createElement('section');
      panel.id = `about-panel-${key}`;
      panel.className = 'about-tab-panel';
      panel.setAttribute('aria-labelledby', `about-tab-${key}`);
      panel.tabIndex = 0;
      return [key, { panel, label }];
    }));
    const nav = scrollPane.parentElement.querySelector('.about-menu');
    nav.replaceChildren();
    // 문서는 그대로 두고 렌더링된 제목을 기준으로 내용만 탭에 나눈다.
    let group = null;
    let featureSection = false;
    for (const node of [...aboutEl.children]) {
      if (node.tagName === 'H2') {
        const title = aboutSlug(node.textContent);
        featureSection = title === '탭별-기능-설명';
        if (title === '목차' || featureSection) {
          group = 'skip';
          node.remove();
          continue;
        }
        group = ['처음-사용하기', '메뉴-바-구성', '주요-기능'].includes(title) ? 'start'
          : ['권장-환경', '송출-방식에-따른-차이'].includes(title) ? 'broadcast'
          : ['주요-안내-사항', '데이터가-없거나-잘못-표시될-때'].includes(title) ? 'guide'
          : title === '주요-키보드-단축키' ? 'keys'
          : title === '점수판-조작-메뉴' ? 'scoreboard'
          : title.startsWith('고급-팁') ? 'advanced' : 'info';
      } else if (featureSection && node.tagName === 'H3') {
        const title = aboutSlug(node.textContent);
        group = title.startsWith('중계-화면') ? 'main'
          // 같이보기는 카메라 뷰·대시보드 뷰와 화면 구성과 설정이 달라 별도 탭으로 나눈다.
          : title.startsWith('같이보기') ? 'watch'
          : title.startsWith('설정-팝업') ? 'settings'
          : title.startsWith('테마-탭') ? 'theme'
          : title.startsWith('일정-확인') ? 'schedule' : 'tactics';
      }
      if (group === 'skip') node.remove();
      else if (group) sections.get(group).panel.append(node);
      else if (node.tagName === 'HR') node.remove();
    }
    /** 선택한 본문과 탭의 접근성 상태를 맞추고, 문서 내 이동에서는 스크롤을 유지한다. */
    function select(panel, { resetScroll = true } = {}) {
      for (const { panel: item, button, menu } of sections.values()) {
        const active = item === panel;
        item.hidden = !active;
        button.setAttribute('aria-expanded', String(active));
        menu.hidden = !active;
      }
      if (resetScroll) scrollPane.scrollTop = 0;
      updateCurrentHeading();
    }
    /** 문서 영역의 위쪽 경계를 기준으로 현재 읽는 항목을 표시한다. */
    function updateCurrentHeading() {
      const section = [...sections.values()].find(item => !item.panel.hidden);
      if (!section) return;
      const edge = scrollPane.getBoundingClientRect().top + 16;
      let active = section.targets[0];
      for (const heading of section.targets) {
        if (heading.getBoundingClientRect().top <= edge) active = heading;
      }
      if (scrollPane?.clientHeight && scrollPane.scrollTop > 0
          && scrollPane.scrollTop + scrollPane.clientHeight >= scrollPane.scrollHeight - 2) {
        active = section.targets.at(-1);
      }
      for (const [index, link] of [...section.menu.children].entries()) {
        if (section.targets[index] === active) link.setAttribute('aria-current', 'location');
        else link.removeAttribute('aria-current');
      }
    }
    for (const [key, section] of sections) {
      const item = document.createElement('div');
      item.className = 'about-tab-item';
      const button = document.createElement('button');
      button.type = 'button';
      button.id = `about-tab-${key}`;
      button.textContent = section.label;
      button.setAttribute('aria-controls', `about-submenu-${key} ${section.panel.id}`);
      button.setAttribute('aria-expanded', 'false');
      section.button = button;
      const menu = document.createElement('div');
      menu.id = `about-submenu-${key}`;
      menu.className = 'about-submenu';
      menu.hidden = true;
      menu.setAttribute('role', 'navigation');
      menu.setAttribute('aria-label', `${section.label} 소메뉴`);
      section.menu = menu;
      const headings = [...section.panel.querySelectorAll('h2,h3,h4')];
      // 대표 제목만 하나 있는 탭은 그대로 보여 주고, 세부 제목이 있으면 함께 제공한다.
      const targets = headings.length > 1 && headings[0].tagName === 'H3' ? headings.slice(1) : headings;
      section.targets = targets;
      for (const heading of targets) {
        const link = document.createElement('button');
        link.type = 'button';
        link.textContent = heading.textContent;
        link.className = 'about-submenu-link';
        link.addEventListener('click', () => {
          scrollToHeading(heading);
          heading.tabIndex = -1;
          heading.focus({ preventScroll: true });
          updateCurrentHeading();
        });
        menu.append(link);
      }
      button.addEventListener('click', () => {
        select(section.panel);
        const target = item.offsetHeight <= nav.parentElement.clientHeight ? item : button;
        target.scrollIntoView({ block: 'nearest' });
      });
      button.addEventListener('keydown', event => {
        const keys = ['ArrowUp', 'ArrowDown', 'Home', 'End'];
        if (!keys.includes(event.key)) return;
        event.preventDefault();
        event.stopPropagation();
        const buttons = [...sections.values()].map(item => item.button);
        const index = buttons.indexOf(button);
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
          : (index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
        buttons[next].focus();
      });
      menu.addEventListener('keydown', event => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        button.focus();
      });
      item.append(button, menu);
      nav.append(item);
    }
    function scrollToHeading(heading) {
      const rect = scrollPane.getBoundingClientRect();
      const scale = rect.height / scrollPane.offsetHeight || 1;
      scrollPane.scrollTop += (heading.getBoundingClientRect().top - rect.top) / scale - 12;
    }
    aboutEl.aboutTabsController?.abort();
    aboutEl.aboutTabsController = new AbortController();
    scrollPane?.addEventListener('scroll', updateCurrentHeading, { passive: true, signal: aboutEl.aboutTabsController.signal });
    window.addEventListener('resize', updateCurrentHeading, { signal: aboutEl.aboutTabsController.signal });
    // 메뉴와 본문을 서로 다른 영역에 두어 스크롤해도 글자가 겹치지 않게 한다.
    const header = scrollPane.parentElement.querySelector('.about-header');
    header.querySelector('h1')?.remove();
    const title = aboutEl.querySelector('h1');
    if (title) header.prepend(title);
    const start = sections.get('start').panel;
    start.prepend(...aboutEl.children);
    aboutEl.append(...[...sections.values()].map(item => item.panel));
    select(start);
    return { select, scrollToHeading };
  }

  /**
   * about.md 페이지 로드 + 렌더링.
   *
   * 1) markdown-it / markdown-it-anchor / DOMPurify 모두 로드됐는지 가드.
   * 2) markdown-it 인스턴스 생성: HTML 허용 + 자동 링크 + 줄바꿈 변환 활성화.
   *    markdown-it-anchor 플러그인으로 헤딩 id 자동 생성 (aboutSlug 사용).
   * 3) about.md fetch → md.render로 파싱 → DOMPurify.sanitize로 XSS 차단 → innerHTML 주입.
   * 4) 내부 앵커(#section) 클릭은 hash routing과 충돌하지 않게 직접 가로채서 panelBody scrollTop 조정.
   * 5) fetch 실패(보통 file:// 환경)면 안내 문구를 textContent로 안전하게 삽입.
   */
  async function loadAbout(){
    if(!aboutEl) return;
    // markdown-it 글로벌은 'markdownit', markdown-it-anchor의 UMD 글로벌은 'markdownItAnchor' (camelCase).
    const mdAnchorGlobal = window.markdownItAnchor || window.markdownitAnchor;
    if(typeof window.markdownit === 'undefined' || !mdAnchorGlobal || typeof window.DOMPurify === 'undefined'){
      aboutEl.innerHTML = '';
      const p = document.createElement('p');
      p.style.color = 'var(--muted)';
      p.textContent = '마크다운 렌더링 라이브러리(markdown-it / markdown-it-anchor / DOMPurify) 로드 실패';
      aboutEl.appendChild(p);
      return;
    }
    try {
      const guideUrl = new URL(appAssetPath('guide/about.md'), window.location.href);
      const res = await fetch(guideUrl);
      if(!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();

      // 1) markdown-it 인스턴스 + 플러그인 체인.
      //    html: about.md 안에 HTML 태그(예: <small>, <br>) 허용 — DOMPurify가 뒤에서 정화.
      //    linkify: 평문 URL 자동 링크화. breaks: 단일 줄바꿈을 <br>로 변환.
      const md = window.markdownit({ html: true, linkify: true, breaks: false });
      md.use(mdAnchorGlobal, { slugify: aboutSlug });

      // 2) ==형광펜== 강조 (markdown-it-mark) → <mark> 태그.
      if (window.markdownitMark) md.use(window.markdownitMark);

      // 3) 약어 정의(*[OBS]: ...) → <abbr> 자동 변환 (markdown-it-abbr).
      if (window.markdownitAbbr) md.use(window.markdownitAbbr);

      // 4) ::: tip / warning / danger / info ::: 콜아웃 박스 (markdown-it-container).
      //    각 종류마다 use() 한 번씩 등록해야 인식된다. validate/render 옵션으로 제목 추출 처리.
      const containerPlugin = window.markdownitContainer;
      if (containerPlugin) {
        ['tip', 'info', 'warning', 'danger'].forEach(name => {
          md.use(containerPlugin, name, {
            validate(params) {
              return params.trim().match(new RegExp('^' + name + '(?:\\s+(.*))?$'));
            },
            render(tokens, idx) {
              const token = tokens[idx];
              const m = token.info.trim().match(new RegExp('^' + name + '(?:\\s+(.*))?$'));
              if (token.nesting === 1) {
                const title = (m && m[1]) ? md.utils.escapeHtml(m[1]) : name.toUpperCase();
                return `<div class="custom-block ${name}"><p class="custom-block-title">${title}</p>\n`;
              }
              return '</div>\n';
            },
          });
        });
      }

      // 5) 마크다운 → HTML → DOMPurify 정화 (custom-block 클래스 등은 ALLOWED_ATTR로 보존).
      const rawHtml = md.render(text);
      aboutEl.innerHTML = window.DOMPurify.sanitize(rawHtml);
      // 문서와 함께 둔 상대 경로 이미지는 SPA 화면 주소가 아닌 안내서 위치를 기준으로 읽는다.
      aboutEl.querySelectorAll('img[src]').forEach(image => {
        image.src = new URL(image.getAttribute('src'), guideUrl).href;
        image.loading = 'lazy';
        image.decoding = 'async';
      });

      // 3) 내부 앵커(#section) 클릭은 hash routing과 충돌하지 않게 직접 가로채 scroll.
      const pageAbout = document.getElementById('page-about');
      const scrollPane = pageAbout?.querySelector('.panelBody');
      const tabs = buildAboutTabs(scrollPane);
      const allHeadings = Array.from(aboutEl.querySelectorAll('h1,h2,h3,h4,h5,h6'));
      aboutEl.querySelectorAll('a[href^="#"]').forEach(a => {
        a.addEventListener('click', e => {
          e.preventDefault();
          e.stopPropagation();
          const id = decodeURIComponent(a.getAttribute('href').slice(1));
          const target = allHeadings.find(h => h.id === id);
          if(!target || !scrollPane) return;
          const panel = target.closest('.about-tab-panel');
          if (panel) tabs.select(panel, { resetScroll: false });
          tabs.scrollToHeading(target);
        });
      });
    } catch(e) {
      // e.message를 innerHTML에 직접 넣으면 XSS 위험이 있으므로 DOM API로 안전 삽입.
      const p = document.createElement('p');
      p.style.color = 'var(--muted)';
      const msg = document.createElement('span');
      msg.textContent = `about.md 로드 실패: ${e.message}`;
      const br = document.createElement('br');
      const small = document.createElement('small');
      small.textContent = '로컬 파일(file://)에서 직접 열면 브라우저 보안 정책상 외부 파일을 불러올 수 없어요. Vercel 배포 환경 또는 로컬 웹서버(예: VS Code Live Server 플러그인)에서 사용하세요.';
      p.append(msg, br, small);
      aboutEl.appendChild(p);
    }
  }

  loadAbout();
