/* 사용 안내(About) 전용 표시 블록.
 * about.md에서 아래처럼 쓰고, 안쪽에 다른 블록을 넣을 때는 바깥쪽 콜론을 하나 더 쓴다.
 *   ::: details 제목   접었다 펼치는 설명
 *   ::: steps          번호 목록을 단계 카드로 표시
 *   :::: tabs 설명     방법별 탭 묶음. 안에 ::: tab 제목 을 차례로 넣는다
 * 키보드 키는 <kbd>Space</kbd>로 쓰고, 안내 이미지는 누르면 크게 열린다.
 */
(() => {
  // ━━━ [마크다운] 블록 문법 등록 ━━━
  /**
   * 블록 이름별 여닫는 HTML을 markdown-it-container에 등록한다.
   * @param {object} md markdown-it 인스턴스
   * @param {Function} plugin markdown-it-container
   */
  function use(md, plugin) {
    const blocks = {
      details: [title => `<details class="guide-details"><summary>${title}</summary><div class="guide-details-body">\n`, '</div></details>\n'],
      steps: [() => '<div class="guide-steps">\n', '</div>\n'],
      tabs: [title => `<div class="guide-tabs" data-label="${title}">\n`, '</div>\n'],
      tab: [title => `<section class="guide-tab" data-title="${title}">\n`, '</section>\n'],
    };
    for (const [name, [open, close]] of Object.entries(blocks)) {
      const pattern = new RegExp(`^${name}(?:\\s+(.*))?$`);
      md.use(plugin, name, {
        validate: params => pattern.test(params.trim()),
        render(tokens, index) {
          if (tokens[index].nesting !== 1) return close;
          return open(md.utils.escapeHtml(tokens[index].info.trim().match(pattern)[1] || ''));
        },
      });
    }
  }

  // ━━━ [방법별 탭] ━━━
  /** 한 묶음에서 고른 탭만 보여 준다. */
  function selectTab(tab) {
    for (const button of tab.parentElement.children) {
      const active = button === tab;
      button.setAttribute('aria-selected', String(active));
      button.tabIndex = active ? 0 : -1;
      document.getElementById(button.getAttribute('aria-controls')).hidden = !active;
    }
  }

  /** 탭 제목으로 버튼 줄을 만들고 첫 번째 탭을 연다. */
  function buildTabs(group, groupIndex) {
    const list = document.createElement('div');
    list.className = 'guide-tab-list';
    list.setAttribute('role', 'tablist');
    list.setAttribute('aria-label', group.dataset.label);
    [...group.children].filter(child => child.matches('.guide-tab')).forEach((panel, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.id = `guide-tab-${groupIndex}-${index}`;
      button.textContent = panel.dataset.title;
      button.setAttribute('role', 'tab');
      panel.id = `guide-tab-panel-${groupIndex}-${index}`;
      panel.setAttribute('role', 'tabpanel');
      panel.setAttribute('aria-labelledby', button.id);
      button.setAttribute('aria-controls', panel.id);
      button.addEventListener('click', () => selectTab(button));
      list.append(button);
    });
    list.addEventListener('keydown', event => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (!step) return;
      event.preventDefault();
      event.stopPropagation();
      const buttons = [...list.children];
      const next = buttons[(buttons.indexOf(event.target) + step + buttons.length) % buttons.length];
      selectTab(next);
      next.focus();
    });
    group.prepend(list);
    if (list.firstElementChild) selectTab(list.firstElementChild);
  }

  // ━━━ [이미지 크게 보기] ━━━
  let viewer = null;
  /** 이미지를 화면 전체 창으로 연다. 작은 메뉴 이미지는 두 배까지만 키운다. */
  function openImage(image) {
    if (!viewer) {
      viewer = document.createElement('dialog');
      viewer.className = 'guide-image-viewer';
      viewer.innerHTML = '<button type="button" aria-label="닫기">×</button><img alt="">';
      viewer.addEventListener('click', () => viewer.close());
      // 이미지를 보는 동안에는 단축키가 방송 화면을 바꾸지 않게 한다. Esc 닫기는 브라우저가 처리한다.
      viewer.addEventListener('keydown', event => event.stopPropagation());
      document.body.append(viewer);
    }
    const large = viewer.querySelector('img');
    large.src = image.src;
    large.alt = image.alt;
    large.style.width = `${image.naturalWidth * (image.naturalWidth < 960 ? 2 : 1)}px`;
    viewer.setAttribute('aria-label', image.alt || '안내 이미지');
    viewer.showModal();
  }

  /**
   * 렌더링된 본문의 탭과 이미지에 동작을 붙인다. 안내서를 다시 불러오면 새 본문에 다시 부른다.
   * @param {HTMLElement} root About 본문
   */
  function enhance(root) {
    root.querySelectorAll('.guide-tabs').forEach(buildTabs);
    root.querySelectorAll('img[src*="/guide/images/"]:not(.guide-panel-icon)').forEach(image => {
      image.classList.add('guide-zoom');
      image.tabIndex = 0;
      image.setAttribute('role', 'button');
      image.setAttribute('aria-label', `${image.alt} 크게 보기`);
      image.title = '눌러서 크게 보기';
      image.addEventListener('click', () => openImage(image));
      image.addEventListener('keydown', event => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        openImage(image);
      });
    });
    // 포커스가 있는 항목의 Space·Enter·Tab이 타이머나 메뉴 단축키로 넘어가지 않게 한다.
    root.querySelectorAll('summary, .guide-tab-list, .guide-zoom').forEach(element => {
      element.addEventListener('keydown', event => {
        if ([' ', 'Enter', 'Tab'].includes(event.key)) event.stopPropagation();
      });
    });
  }

  /** 검색이나 링크로 이동할 위치가 접혀 있거나 다른 탭에 있으면 먼저 펼친다. */
  function reveal(element) {
    for (let parent = element; parent; parent = parent.parentElement) {
      if (parent.matches('details')) parent.open = true;
      if (parent.matches('.guide-tab[hidden]')) selectTab(document.getElementById(parent.getAttribute('aria-labelledby')));
    }
  }

  window.aboutBlocks = { use, enhance, reveal };
})();
