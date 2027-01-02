/**
 * [점수판 렌더: 공통 상태와 실제 배치 연결]
 * state를 점수판 DOM/CSS에 반영하고 득점 메모·레드카드·승부차기·배율의 실제 배치를 맞춘다.
 *
 * 처리 흐름:
 *  1. 이름/점수/시계/메모 등의 표시값을 현재 상태와 설정에서 구한다.
 *  2. 팀 색상·로고와 활성 점수판 표시를 갱신하고 FSM 전용 처리는 fsm-board.js에 연결한다.
 *  3. 득점자 메모의 폭을 측정해 표시 위치를 맞춘다.
 *  4. 표시 내용·글꼴·배율 변화 후 메모/점수판의 자동 배치를 다시 계산한다.
 *
 * API 수신이나 영구 저장은 이 파일의 렌더 책임과 별개이다. 화면 배율이 적용된 DOMRect를
 * CSS 좌표로 되돌릴 때는 display-scale.js의 논리 좌표 변환을 사용해 중복 배율 적용을 피한다.
 */
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // [스코어보드 렌더링] 점수판 UI 갱신, 레드카드·PK 렌더, 득점자 레이아웃, 배율 조정
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  /** 레드카드 수만큼 .rc-card div를 생성해 홈/어웨이 컨테이너에 삽입 */
  function renderRedCards(){
    // 이벤트와 같은 아이콘을 쓰되 점수판의 카드 크기·직사각형 배치는 유지한다.
    /**
     * 지정한 퇴장 수만큼 점수판 크기에 맞는 카드 아이콘 요소를 생성한다.
     * @param {number} n 생성할 퇴장 카드 수이다.
     * @returns {HTMLDivElement[]} 퇴장 표시 컨테이너에 삽입할 카드 요소 배열이다.
     */
    const make = n => {
      const nodes = [];
      for (let i = 0; i < n; i++) {
        const card = document.createElement('div');
        card.className = 'rc-card has-event-icon';
        card.innerHTML = footballIconHtml('red-card');
        card.firstElementChild.setAttribute('preserveAspectRatio', 'none');
        nodes.push(card);
      }
      return nodes;
    };
    if(el.rcHome){ el.rcHome.replaceChildren(...make(state.redHome)); el.rcHome.classList.toggle('hidden', state.redHome===0); }
    if(el.rcAway){ el.rcAway.replaceChildren(...make(state.redAway)); el.rcAway.classList.toggle('hidden', state.redAway===0); }
  }

  /** PK 하프 여부에 따라 PK 패널 토글 및 PK 결과 도트(G/M) 렌더링 */
  // 현재 인라인 편집 중인 득점자 박스. 동시에 둘 이상 못 열게 단일 reference로 관리.
  let activeNoteEditor = null;

  /** 인라인 득점자 편집이 가능한 모드인지 — 수동 모드 ON + 득점자 표시 ON일 때만. */
  function canEditNotesInline() {
    return !!(state.manualMode && state.noteEnabled);
  }

  /** side('home'|'away')에 따른 note/noteSide DOM 페어 반환. 편집기 위치/사이즈 계산에 사용. */
  function getNoteTargets(side) {
    if (side === 'home') return { note: el.homeNote, noteSide: el.homeNoteSide };
    return { note: el.awayNote, noteSide: el.awayNoteSide };
  }

  let activeNoteMenu = null;
  function closeNoteMenu() {
    if (!activeNoteMenu) return;
    // 점수판 메뉴 레이어로 옮긴 메뉴라 noteSide와 별개로 제거한다.
    activeNoteMenu.menu.remove();
    activeNoteMenu.noteSide.classList.remove('note-menu-open');
    activeNoteMenu = null;
  }

  /** 편집창과 자동 득점자 박스가 같은 빠른 설정을 사용한다. */
  function createNoteMenu() {
    const menu = document.createElement('div');
    menu.className = 'note-quick-menu';
    menu.setAttribute('role', 'group');
    menu.setAttribute('aria-label', '득점자 표시 설정');
    menu.innerHTML = `<div class="note-quick-row"><span>글자 크기</span><button type="button" data-note-action="sizeMinus" aria-label="글자 크기 줄이기">−</button><output data-note-size></output><button type="button" data-note-action="sizePlus" aria-label="글자 크기 키우기">+</button><button type="button" data-note-action="reset" aria-label="글자 크기 초기화">↶</button></div><div class="note-quick-shortcuts"></div><div class="note-quick-row"><span>테두리 굵기</span><button type="button" data-note-action="strokeMinus" aria-label="테두리 굵기 줄이기">−</button><output data-note-stroke></output><button type="button" data-note-action="strokePlus" aria-label="테두리 굵기 키우기">+</button><button type="button" data-note-action="resetStroke" aria-label="테두리 굵기 초기화">↶</button></div><button type="button" data-note-action="settings" class="note-quick-settings">상세 설정</button>`;
    if (!state.manualMode) menu.append(createBoardNameRow('scorer'));
    menu.append(createNoteVisibleRow());
    if (state.manualMode) {
      const editingHint = document.createElement('div');
      editingHint.className = 'note-edit-shortcuts';
      editingHint.innerHTML = `<span><span class="kbd">Enter</span> 줄바꿈</span><span><span class="kbd">Ctrl+Enter</span> 또는 ✓ 저장</span><span><span class="kbd">Esc</span> 또는 바깥 클릭 취소</span>`;
      menu.append(editingHint);
    }
    menu.addEventListener('dblclick', event => event.stopPropagation());
    menu.addEventListener('click', event => {
      event.stopPropagation();
      const action = event.target.closest('[data-note-action]')?.dataset.noteAction;
      if (!action) return;
      if (action === 'settings') {
        closeNoteMenu();
        closeNoteEditor();
        activatePage('theme');
        const panel = document.querySelector('.theme-notes-card');
        if (panel) {
          panel.scrollIntoView({ block: 'center', behavior: 'smooth' });
          // 반복해서 열어도 강조가 겹치지 않게 다시 시작하고, 완료 후 원래 스타일로 돌아갑니다.
          panel.getAnimations().filter(animation => animation.id === 'note-settings-glow').forEach(animation => animation.cancel());
          const glow = panel.animate([
            { boxShadow: 'inset 0 0 0 1px rgba(255,255,255,.4), 0 0 0 0 rgba(255,255,255,0)', offset: 0 },
            { boxShadow: 'inset 0 0 0 2px rgba(255,255,255,.9), 0 0 16px 3px rgba(255,255,255,.8)', offset: .2 },
            { boxShadow: 'inset 0 0 0 2px rgba(255,255,255,.9), 0 0 16px 3px rgba(255,255,255,.8)', offset: .65 },
            { boxShadow: getComputedStyle(panel).boxShadow, offset: 1 }
          ], { duration: 3000, easing: 'ease-out' });
          glow.id = 'note-settings-glow';
        }
        return;
      }
      if (action === 'reset') state.noteFontSize = 18;
      if (action === 'resetStroke') state.noteStrokeWidth = 1;
      if (action.startsWith('size')) state.noteFontSize = Math.max(10, (state.noteFontSize ?? 18) + (action === 'sizePlus' ? 1 : -1));
      if (action.startsWith('stroke')) state.noteStrokeWidth = clampNum((state.noteStrokeWidth ?? 1) + (action === 'strokePlus' ? .5 : -.5), 0, 10, 1);
      render(); persist();
    });
    return menu;
  }

  /**
   * 점수판 메뉴의 풀네임 스위치. 점수판이 하나면 설정 창과 같은 값을 바꾸고, 여러 개면 메뉴를 연 점수판의 이름만 바꾼다.
   * @param {'teamName'|'scorer'} category
   */
  function createBoardNameRow(category) {
    const row = createQuickSettingRow(category, true);
    const input = row.querySelector('input');
    input.dataset.boardName = category;
    const board = input.nameBoard = currentBoard();
    input.checked = isBoardNameLong(category, board);
    input.addEventListener('change', event => {
      if (boards.length < 2) return;
      event.stopImmediatePropagation(); // 모든 점수판에 적용되는 설정은 바꾸지 않는다
      setBoardLongName(category, input.checked || 'short', toggleTargets(board));
    }, true);
    if (boards.length > 1) row.title = `이 점수판에만 적용됩니다. ${SHIFT_ALL_BOARDS_HINT}`;
    // 메뉴를 만든 뒤 화면에 붙어야 같은 설정의 스위치를 함께 맞출 수 있다.
    queueMicrotask(() => syncSwitchUi(category));
    return row;
  }

  /** 득점자 박스 표시 스위치. 끄면 누를 박스가 사라져 이 메뉴를 다시 열 수 없으므로 켜는 곳과 되돌리기를 알려 준다. */
  function createNoteVisibleRow() {
    const row = createQuickSettingRow('scorer', true).cloneNode(true);   // 모양만 빌리고 풀네임 설정 연결은 뗀다
    row.removeAttribute('title');
    row.querySelector('.sp-label-main').textContent = '득점자 박스 표시';
    const input = row.querySelector('input');
    delete input.dataset.settingsCat;
    input.removeAttribute('aria-description');
    input.setAttribute('aria-label', '득점자 박스 표시');
    input.checked = true;
    input.addEventListener('change', () => {
      closeNoteMenu();
      closeNoteEditor({ save: true });
      const targets = toggleTargets().filter(board => board.state.noteEnabled);
      const show = visible => { targets.forEach(board => withBoard(board, () => { state.noteEnabled = visible; render(); })); persist(); };
      show(false);
      const owner = boards.length < 2 ? '' : targets.length > 1 ? '모든 점수판의 ' : `${targets[0]?.id}번 점수판의 `;
      window.boardEditing?.offerUndo(`${owner}득점자 박스를 숨겼습니다. 테마 탭의 득점자 표시에서 다시 켤 수 있습니다.`,
        () => show(true), () => targets.some(board => boards.includes(board) && !board.state.noteEnabled));
    });
    if (boards.length > 1) row.title = SHIFT_ALL_BOARDS_HINT;
    return row;
  }

  function syncNoteMenus() {
    if (activeNoteMenu && (state.manualMode || !state.noteEnabled)) closeNoteMenu();
    document.querySelectorAll('.note-quick-menu').forEach(menu => {
      if (menu.querySelector('[data-settings-cat="scorer"]')) syncSwitchUi('scorer');
      menu.querySelector('[data-note-size]').textContent = state.noteFontSize ?? 18;
      menu.querySelector('[data-note-stroke]').textContent = state.noteStrokeWidth ?? 1;
      const hint = menu.querySelector('.note-quick-shortcuts');
      hint.replaceChildren(...['noteSizePlus', 'noteSizeMinus'].map((id, index) => {
        const item = document.createElement('span');
        const key = document.createElement('span');
        key.className = 'kbd';
        key.textContent = shortcutLabel(shortcutBinding(shortcutActions.find(action => action[0] === id)));
        item.append(index ? '줄이기 ' : '키우기 ', key);
        return item;
      }));
    });
    positionNoteMenus();
  }

  /** 좌우 끝의 텍스트에서 열어도 편집창과 메뉴가 화면 안에 남도록 보정한다. */
  function positionNoteMenus() {
    // 표시 설정 메뉴는 점수판 메뉴 레이어에서 따로 화면 안으로 보정한다(syncBoardFloatingMenus).
    const targets = [activeNoteEditor?.editorWrap].filter(Boolean);
    targets.forEach(node => {
      node.style.translate = 'none';
      const rect = node.getBoundingClientRect();
      const scale = rect.width / node.offsetWidth || 1;
      const shift = Math.max(8 - rect.left, Math.min(0, document.documentElement.clientWidth - 8 - rect.right));
      node.style.translate = `${shift / scale}px 0`;
    });
    syncBoardFloatingMenus();
  }

  document.addEventListener('mousedown', event => {
    if (activeNoteMenu && !activeNoteMenu.noteSide.contains(event.target) && !activeNoteMenu.menu.contains(event.target)) closeNoteMenu();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') closeNoteMenu();
  });
  // 다른 점수판을 선택하면 열린 득점자 메뉴와 편집창을 닫는다(바깥을 누른 것과 같이 입력은 취소).
  document.addEventListener('board:will-select', () => { closeNoteMenu(); closeNoteEditor(); });

  /**
   * 현재 활성 득점자 인라인 편집기를 닫는다.
   *
   * 1) activeNoteEditor 없으면 no-op.
   * 2) options.save=true면 textarea 값을 state.notes에 반영(\r\n 정규화) + persist + render.
   * 3) editorWrap DOM 제거 + note 표시 복원 + noteSide의 임시 width/editing 클래스 제거.
   * 4) outside-click 리스너 정리(cleanup).
   * 5) save가 아니면 autoLayoutNotes로 폭/폰트 재계산.
   */
  function closeNoteEditor(options = {}) {
    if (!activeNoteEditor) return;

    const { save = false } = options;
    const { side, note, noteSide, editorWrap, textarea, cleanup } = activeNoteEditor;
    const nextValue = String(textarea?.value ?? '').replace(/\r\n?/g, '\n');

    cleanup?.();
    editorWrap?.remove();
    activeNoteEditor.menu?.remove();
    if (note) note.style.display = '';
    if (noteSide) {
      noteSide.classList.remove('editing');
      noteSide.style.width = '';
    }
    activeNoteEditor = null;
    // 편집용 고정 너비를 해제했으므로 캐시를 비워 원래 클릭 영역까지 복원한다.
    currentBoard().noteLayoutStamp = null;

    if (save) {
      state.notes = state.notes || { home: '', away: '' };
      state.notes[side] = nextValue;
      if (typeof syncManualInputs === 'function') syncManualInputs();
      render();
      persist();
      return;
    }

    autoLayoutNotes();
  }

  /**
   * 득점자 텍스트 박스를 클릭하면 textarea와 확인 버튼, 표시 설정 메뉴를 함께 엽니다.
   *
   * 1) 편집 가능 모드 가드(수동 + noteEnabled). 같은 side 재오픈은 focus만 다시.
   * 2) 다른 side가 열려있으면 save하며 닫고 새 편집기 열기.
   * 3) 현재 noteSide 폭을 고정(최소 220px) → 편집 중 너비 출렁임 방지.
   * 4) textarea(value=현재 notes, rows=줄 수) + ✓ 버튼을 wrap에 담아 noteSide에 삽입.
   * 5) 외부 클릭 시 cancel(close), Ctrl/Cmd+Enter면 save+close, Escape면 cancel.
   * 6) RAF로 textarea focus + select.
   */
  function openNoteEditor(side) {
    if (!canEditNotesInline()) return;
    closeNoteMenu();

    const { note, noteSide } = getNoteTargets(side);
    if (!note || !noteSide) return;

    if (activeNoteEditor?.side === side) {
      activeNoteEditor.textarea?.focus();
      activeNoteEditor.textarea?.select();
      return;
    }
    if (activeNoteEditor) closeNoteEditor({ save: true });

    const lockedWidth = Math.max(Math.ceil(getDisplayLayoutRect(noteSide).width || 0), 280);
    const editorWrap = document.createElement('div');
    const textarea = document.createElement('textarea');
    const confirmBtn = document.createElement('button');

    editorWrap.className = `note-inline-editor ${side}`;
    textarea.className = 'note-inline-textarea';
    textarea.value = state.notes?.[side] || '';
    textarea.rows = Math.max(4, textarea.value.split('\n').length || 0);
    textarea.placeholder = "예: 54' 골";
    confirmBtn.type = 'button';
    confirmBtn.className = 'ce-confirm note-inline-save';
    confirmBtn.textContent = '✓';
    confirmBtn.setAttribute('aria-label', '득점자 저장');

    editorWrap.append(textarea, confirmBtn);
    const menu = createNoteMenu();
    note.style.display = 'none';
    noteSide.classList.add('editing');
    noteSide.style.width = `${lockedWidth}px`;
    noteSide.appendChild(editorWrap);
    // 표시 설정 메뉴는 편집창 바로 아래(기존 grid 간격 6px)에 편집창 폭으로 띄운다.
    floatBoardMenu(menu, () => ({ anchor: editorWrap, y: editorWrap.offsetHeight + 6, width: editorWrap.offsetWidth }));
    syncNoteMenus();

    const onOutsideClick = event => {
      if (!activeNoteEditor || activeNoteEditor.side !== side) return;
      if (editorWrap.contains(event.target) || menu.contains(event.target)) return;
      closeNoteEditor();
    };

    const cleanup = () => {
      document.removeEventListener('mousedown', onOutsideClick);
    };

    activeNoteEditor = { board: currentBoard(), side, note, noteSide, editorWrap, textarea, menu, cleanup };
    positionNoteMenus();

    confirmBtn.addEventListener('click', () => closeNoteEditor({ save: true }));
    textarea.addEventListener('keydown', event => {
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        event.preventDefault();
        closeNoteEditor({ save: true });
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        closeNoteEditor();
      }
    });

    setTimeout(() => document.addEventListener('mousedown', onOutsideClick), 0);
    requestAnimationFrame(() => {
      textarea.focus();
      textarea.select();
    });
  }

  onBoardRoot(() => ['home', 'away'].forEach(side => {
    getNoteTargets(side).noteSide?.addEventListener('click', event => {
      if (event.target.closest('button, input, textarea, .note-quick-menu') || !state.noteEnabled) return;
      if (state.manualMode) { openNoteEditor(side); return; }
      const { noteSide } = getNoteTargets(side);
      if (activeNoteMenu?.noteSide === noteSide) { closeNoteMenu(); return; }
      closeNoteMenu();
      const menu = createNoteMenu();
      noteSide.classList.add('note-menu-open');
      activeNoteMenu = { menu, noteSide };
      // 득점자 박스 아래 6px, 홈은 박스 오른쪽 끝·원정은 왼쪽 끝에 맞춘다(점수판 쪽으로 펼침).
      floatBoardMenu(menu, () => ({
        anchor: noteSide, x: side === 'home' ? noteSide.offsetWidth : 0, y: noteSide.offsetHeight + 6,
        align: side === 'home' ? 'right' : 'left'
      }));
      syncNoteMenus();
    });
  }));

  /** state.pk[team] 배열에서 'G'(득점) 개수 카운트. PK 점수판 표시용. */
  function countPkGoals(arr) {
    return (Array.isArray(arr) ? arr : []).filter(v => v === 'G').length;
  }

  /**
   * PK 점수판에 표시할 숫자 결정 — 자동 모드면 API 값 우선, 수동/없으면 시퀀스 'G' 개수로 폴백.
   * (Iter 4-3: PK 시퀀스 누락 시에도 점수판 숫자는 정확하게 표시되도록.)
   */
  function getPkDisplayScore(team) {
    const apiScore = state.pkScore?.[team];
    if (!state.manualMode && apiScore != null) return Math.max(0, Number(apiScore) || 0);
    return countPkGoals(state.pk?.[team]);
  }

  // 크로마키 변환 후 실제 표시 색으로 비교하고, 테두리가 없으면 배경과 대비되는 색을 사용한다.
  function resolvePenaltyColors(background, borderColor) {
    const surface = chromaSafe(background);
    const border = borderColor ? chromaSafe(borderColor) : teamColorReadableText(surface);
    const goal = chromaSafe(state.colors.pkGoal);
    const miss = chromaSafe(state.colors.pkMiss);
    // WCAG 2.2 비텍스트 대비(1.4.11)의 3:1을 미시도 공과 두 결과의 구분 기준으로 사용한다.
    const minContrast = 3;
    // 두 결과 중 구분하기 어려운 쪽의 대비가 개선될 때만 테두리 색으로 채운다.
    const resultContrast = color => Math.min(
      teamColorContrastRatio(color, goal), teamColorContrastRatio(color, miss)
    );
    const emptyContrast = resultContrast(surface);
    const pending = emptyContrast < minContrast && resultContrast(border) > emptyContrast ? border : '';
    return { surface, border, goal, miss, pending };
  }


  /**
   * 스코어보드 전체를 state 기준으로 다시 그리는 메인 렌더 함수.
   * 팀명/점수, 합산점수, 로고, 색상 CSS 변수, 타이머, PK, 레드카드, 득점자 레이아웃 등
   * 모든 UI 요소를 일괄 갱신한다.
   */
  function render(){
    // 테마 탭 입력, 페이지 배경, 전술판처럼 하나뿐인 화면은 선택된 점수판 값만 보여 준다(Iter 12).
    const isSelected = currentBoard() === selectedBoard();
    if (activeNoteEditor?.board === currentBoard() && !canEditNotesInline()) closeNoteEditor();
    if (state.clockAuto) refreshClockText();
    // 1. 팀명 / 점수 텍스트 갱신
    const homeNameText = el.homeName.querySelector('.text') || el.homeName;
    const awayNameText = el.awayName.querySelector('.text') || el.awayName;
    homeNameText.textContent = scoreboardTeamLabel('home');
    el.homeName.setAttribute('role', 'button');
    el.homeName.tabIndex = 0;
    el.homeName.setAttribute('aria-label', '홈 팀 닉네임 편집');
    awayNameText.textContent = scoreboardTeamLabel('away');
    el.awayName.setAttribute('role', 'button');
    el.awayName.tabIndex = 0;
    el.awayName.setAttribute('aria-label', '원정 팀 닉네임 편집');
    el.homeScore.textContent = shownScore('home');
    el.awayScore.textContent = shownScore('away');

    // 2. 합산 점수(Aggregate) 표시
    if (isSelected) {
      if(el.aggToggle) el.aggToggle.checked = !!state.aggEnabled;
      if(el.aggHomeBase) el.aggHomeBase.value = state.aggHomeBase;
      if(el.aggAwayBase) el.aggAwayBase.value = state.aggAwayBase;
    }

    // 3. 팀 로고 표시/숨김 및 바깥 투명 여백 보정.
    // LogoTrim이 URL별 경계를 30일 동안 캐시하고, 미분석·만료 로고만 비동기로 분석한다.
    // 원본 src는 유지하며 별·반투명 테두리까지 포함한 경계에 맞춰 크기와 중심을 조절한다.
    // URL 교체 시 이전 보정을 초기화하고, 분석 실패 시 원본을 표시하는 처리도 모듈에 위임한다.
    // 로고 렌더는 아래에서 색상·배율 적용 후 수행해 최종 표시 크기로 외곽색을 검사한다.

    // 4. 색상 CSS 변수 일괄 적용. greenscreen ON일 때는 chromaSafe()로 초록 계열만 시안으로 치환.
    //    --bg-ui는 settings-popup.js의 applyBackgroundSettings가 별도 관리하므로 여기선 건너뜀.
    setCSS('--meta-color',  chromaSafe(state.colors.meta));
    setCSS('--home-bg',     chromaSafe(state.colors.homeBg));
    setCSS('--home-text',   chromaSafe(state.colors.homeText));
    setCSS('--away-bg',     chromaSafe(state.colors.awayBg));
    setCSS('--away-text',   chromaSafe(state.colors.awayText));
    // 정상 배치의 폰트 크기는 autoLayoutNotes가 관리한다. 폴링마다 기본값으로
    // 되돌리면 축소해서 맞춘 배치도 다시 계산해야 한다. 편집 중에는 설정값을 반영한다.
    if (activeNoteEditor?.board === currentBoard()) {
      setCSS('--note-font-size-home', (state.noteFontSize??18)+'px');
      setCSS('--note-font-size-away', (state.noteFontSize??18)+'px');
    }
    setCSS('--note-stroke', chromaSafe(state.colors.noteStroke));
    const noteStrokeWidth = clampNum(state.noteStrokeWidth, 0, 10, 1);
    const noteKeyGuardWidth = isGreenscreenOn() && noteStrokeWidth > 0 ? 0.75 : 0;
    setCSS('--note-key-guard-w', noteKeyGuardWidth + 'px');
    setCSS('--note-key-guard-visibility', noteKeyGuardWidth > 0 ? 'visible' : 'hidden');
    setCSS('--note-stroke-w', noteStrokeWidth + 'px');
    setCSS('--note-stroke-w-neg', -noteStrokeWidth + 'px');
    if (el.noteStrokeWidth) el.noteStrokeWidth.value = noteStrokeWidth;
    setCSS('--note-text', chromaSafe(state.colors.noteText));
    if (isSelected && typeof applyPageBackground === 'function') applyPageBackground();
    setCSS('--home-logo-x', (state.homeLogoX??0)+'px');
    setCSS('--home-logo-y', (state.homeLogoY??0)+'px');
    setCSS('--away-logo-x', (state.awayLogoX??0)+'px');
    setCSS('--away-logo-y', (state.awayLogoY??0)+'px');
    setCSS('--font-family', state.fontFamily);
    if(el.fontFamily) el.fontFamily.value = state.fontFamily;
    if(el.fontPreset) el.fontPreset.value = Array.from(el.fontPreset.options).some(o=>o.value===state.fontFamily) ? state.fontFamily : '';
    setCSS('--rc-size', (state.rcSize??14)+'px');
    if(el.rcSize) el.rcSize.value = state.rcSize;

    // 5. 득점자 표시 여부 및 색상 피커 동기화
    if(el.homeNoteSide) el.homeNoteSide.classList.toggle('hidden', !state.noteEnabled);
    if(el.awayNoteSide) el.awayNoteSide.classList.toggle('hidden', !state.noteEnabled);
    if(el.homeNoteSide) el.homeNoteSide.classList.toggle('manual-editable', !!state.manualMode && !!state.noteEnabled);
    if(el.awayNoteSide) el.awayNoteSide.classList.toggle('manual-editable', !!state.manualMode && !!state.noteEnabled);
    if(el.homeNote) {
      el.homeNote.classList.toggle('manual-editable', !!state.manualMode && !!state.noteEnabled);
      el.homeNote.title = state.noteEnabled ? (state.manualMode ? '클릭해서 홈 득점자 편집' : '클릭해서 득점자 표시 설정') : '';
    }
    if(el.awayNote) {
      el.awayNote.classList.toggle('manual-editable', !!state.manualMode && !!state.noteEnabled);
      el.awayNote.title = state.noteEnabled ? (state.manualMode ? '클릭해서 원정 득점자 편집' : '클릭해서 득점자 표시 설정') : '';
    }
    if ($('boardPosition')) $('boardPosition').value = state.boardPosition || 'center';
    syncBoardPositionButtons();
    if(el.inNoteStroke) el.inNoteStroke.value = state.colors.noteStroke;
    if(el.inNoteText) el.inNoteText.value = state.colors.noteText;

    // 6. 득점자 텍스트 자동 레이아웃 (허용 줄 수→묶음 최적화→폰트 축소)
    autoLayoutNotes();

    // 7. 득점자 메뉴 및 로고 정렬 갱신
    if (isSelected) syncNoteMenus();
    const boardEl = currentFsmBoard();
    boardEl.classList.remove('align-outer','align-inner','align-hybrid');
    boardEl.classList.add(`align-${state.logoAlign}`);
    if(el.logoAlign) el.logoAlign.value = state.logoAlign;

    // 8. 모서리 라운드/각형 CSS 변수 적용
    if(state.radiusMode==='square'){ setCSS('--board-radius','0px'); setCSS('--team-radius','0px'); }
    else { setCSS('--board-radius','18px'); setCSS('--team-radius','14px'); }
    if($('radiusMode')) $('radiusMode').value = state.radiusMode;

    // 9. 로고 배율 및 오프셋 CSS 변수 적용
    setCSS('--home-logo-scale', state.homeLogoScale??1);
    setCSS('--away-logo-scale', state.awayLogoScale??1);

    // 10. 추가시간 표시를 갱신한다.
    el.extra.textContent = `+${state.extra}`;
    el.extra.classList.toggle('hidden', !state.extraShown||state.extra<=0);

    // 11. 테마 탭의 점수판별 입력과 전술판 색상을 선택된 점수판 값으로 맞춘다.
    if (isSelected) syncSelectedBoardControls();

    // 12. 레드카드와 로고를 갱신한다.
    renderRedCards();
    renderScoreboardLogos();
    // 경기나 수동 입력이 없는 점수판을 빈 자리로 바꾸거나 되돌린다(board-editing.js).
    window.syncBoardSlots?.();
    window.syncBoardList?.();
    window.syncWatchOthers?.();
    window.syncOtherMatches?.();
    // 다음 프레임에도 이 render()가 다룬 점수판을 그린다(선택되지 않은 점수판을 withBoard로 그린 경우 포함).
    const renderedBoard = currentBoard();
    requestAnimationFrame(() => {
      if (typeof fsmBoardRender === 'function') runForBoard(renderedBoard, fsmBoardRender);
    });
    // 공통 설정(글꼴, 득점자 크기·색 등)이 바뀌었으면 나머지 점수판도 다시 그린다.
    const sharedKey = sharedBoardRenderKey();
    if (sharedKey !== render._lastSharedKey) {
      render._lastSharedKey = sharedKey;
      scheduleOtherBoardsRender(renderedBoard);
    }
  }

  /**
   * 모든 점수판의 모양에 영향을 주는 공통 설정을 비교용 문자열로 만든다. 배율과 위치는 스테이지 배치에서
   * 모든 점수판에 한꺼번에 적용하고(applyBoardScale, syncBoardPosition), 경기별 팀 컬러 기록은 화면에 쓰지 않는다.
   * @returns {string}
   */
  function sharedBoardRenderKey(){
    return JSON.stringify(boardSettings, (key, value) => (/^boardScale|^boardPosition$|^teamColorsByFixture$/.test(key) ? undefined : value));
  }

  let otherBoardsRenderFrame = null;
  /**
   * rendered 점수판 말고 나머지 점수판을 다음 프레임에 한 번 다시 그린다. 점수판이 하나면 아무것도 하지 않는다.
   * @param {object|null} [rendered] 이미 그린 점수판
   */
  function scheduleOtherBoardsRender(rendered = selectedBoard()){
    if (otherBoardsRenderFrame !== null || stagedBoards().length < 2) return;
    otherBoardsRenderFrame = requestAnimationFrame(() => {
      otherBoardsRenderFrame = null;
      forEachStagedBoard(board => { if (board !== rendered) render(); });
    });
  }
  // 이름 표시 방식, 크로마키, 교체 장수 같은 설정과 팀 닉네임은 선택된 점수판만 다시 그려지므로 나머지도 맞춘다.
  // 같이보기 설정은 점수판 내용과 관계없다. 크기와 표시 여부는 js/watch/settings.js가 직접 맞춘다.
  document.addEventListener('settings:change', event => { if (!event.detail?.category?.startsWith('watch')) scheduleOtherBoardsRender(); });
  document.addEventListener('team-nicknames:change', () => scheduleOtherBoardsRender());
  // 선택이 바뀌면 테마 탭 입력과 페이지 배경을 새로 선택한 점수판 값으로 맞춘다.
  document.addEventListener('board:selected', () => render());

  /** 테마 탭의 점수판별 입력과 전술판 토큰 색상을 지금 다루는(선택된) 점수판 값으로 맞춘다. */
  function syncSelectedBoardControls(){
    if(el.noteOn) el.noteOn.checked = !!state.noteEnabled;
    if($('homeLogoScale')) $('homeLogoScale').value = state.homeLogoScale;
    if($('awayLogoScale')) $('awayLogoScale').value = state.awayLogoScale;
    if($('homeLogoX')) $('homeLogoX').value = state.homeLogoX;
    if($('homeLogoY')) $('homeLogoY').value = state.homeLogoY;
    if($('awayLogoX')) $('awayLogoX').value = state.awayLogoX;
    if($('awayLogoY')) $('awayLogoY').value = state.awayLogoY;
    const manualPsoMode = document.getElementById('manualPsoMode');
    const psoControls = document.getElementById('psoControls');
    const psoHost = document.querySelector(state.manualMode ? '#manual-section .manual-controls-row' : '.theme-timer-card');
    if (psoControls && psoHost && psoControls.parentElement !== psoHost) psoHost.appendChild(psoControls);
    // 수동 모드 퇴장 입력은 항상 승부차기 컨트롤 오른쪽에 둔다.
    const manualRedCards = document.getElementById('manualRedCards');
    if (state.manualMode && psoControls && manualRedCards && psoControls.nextElementSibling !== manualRedCards) psoControls.after(manualRedCards);
    if ($('manualHomeRedVal')) $('manualHomeRedVal').textContent = state.redHome ?? 0;
    if ($('manualAwayRedVal')) $('manualAwayRedVal').textContent = state.redAway ?? 0;
    if (manualPsoMode) {
      manualPsoMode.checked = state.half === 'PK';
      manualPsoMode.disabled = false;
    }
    if (typeof window.updateScoreShortcutHint === 'function') window.updateScoreShortcutHint();
    ['pkHomeGoal','pkHomeMiss','pkAwayGoal','pkAwayMiss','pkUndo','pkReset'].forEach(id => {
      const button = document.getElementById(id);
      if (button) button.disabled = state.half !== 'PK';
    });
    el.extraInput.value = state.extra;
    el.secPerTick.value = state.secPerTick;
    el.startPause.textContent = state.running ? '일시정지 (Space)' : '시작 (Space)';

    const resetApiColors = document.getElementById('resetApiTeamColors');
    if (resetApiColors) resetApiColors.disabled = !window.canResetFixtureTeamColors?.();

    // 색상 피커 input 값을 state와 동기화
    if(el.inHomeBg) el.inHomeBg.value = state.colors.homeBg;
    if(el.inHomeText) el.inHomeText.value = state.colors.homeText;
    if(el.inAwayBg) el.inAwayBg.value = state.colors.awayBg;
    if(el.inAwayText) el.inAwayText.value = state.colors.awayText;
    if($('inPkGoal')) $('inPkGoal').value = state.colors.pkGoal;
    if($('inPkMiss')) $('inPkMiss').value = state.colors.pkMiss;

    if(window.colorMap){
      window.colorMap.forEach(([id, key]) => {
        const hex = $(id+'Hex');
        if(hex) hex.value = state.colors[key];
        $(id)?.syncRgb?.(state.colors[key]);
      });
    }

    syncTacticsTokenColors();
  }

  /**
   * 전술판 토큰 색상 동기화 — 팀 색상이 실제로 바뀐 경우에만 재렌더 (매 render() 호출 시 DOM 재생성하면 드래그/선택 상태가 깨짐).
   * 전술판이 보이지 않으면 그리지 않고, 전술판을 열 때 맞춘다.
   */
  function syncTacticsTokenColors(){
    if (typeof tacticsState === 'undefined' || typeof tacticsRenderTokens !== 'function') return;
    if (!document.getElementById('page-tactics')?.classList.contains('active')) return;
    const _tck = [state.colors.homeBg, state.colors.homeText, state.colors.awayBg, state.colors.awayText].join('|');
    if (_tck !== render._lastTacticsColorKey) { render._lastTacticsColorKey = _tck; tacticsRenderTokens(); }
  }
  document.addEventListener('page:activated', syncTacticsTokenColors);

  /**
   * 현재 테마에 맞춰 양쪽 팀 로고의 투명 여백, 내부 채움, 외곽색 대비 보정을 적용한다.
   *
   * 호출 시점은 두 곳이다. 일반 render()에서는 팀 로고나 색상 변경을 반영하고,
   * swapThemeLink()에서는 비동기 CSS 교체가 끝난 뒤 목적 테마에 로고 보정을 복원한다.
   * render()만 사용하면 아직 UNL이 표시되는 동안 보정을 건너뛴 뒤, 팀 로고가 필요한
   * 테마로 이동해도 다음 폴링이나 사용자 입력까지 작은 원본 상태로 남을 수 있다.
   *
   * LogoTrim은 같은 URL의 유효한 분석 결과를 재사용하고, 새 URL만 비동기로 분석한다.
   * 따라서 테마 전환마다 분석 캐시를 지우거나 로고 원본을 다시 가공할 필요는 없다.
   * 사용자 지정 확대 배율과 이동 좌표는 CSS 변수로 별도 적용하므로 여기서 초기화하지 않는다.
   *
   * @returns {void}
   */
  function renderScoreboardLogos() {
    const board = currentBoard(); // 분석이 끝날 때는 다른 점수판이 선택돼 있을 수 있다
    for (const side of ['home', 'away']) {
      // UNL 장식에는 팀 로고 보정을 적용하지 않는다. 테마를 떠나면 캐시된 보정을 복원한다.
      if (el[`${side}Logo`]?.closest('.fsm-board')?.dataset.fsmTheme === 'unl') continue;
      LogoTrim.render(el[`${side}Logo`], state[`${side}Logo`], ready => {
        // 실제 보이는 경계가 준비된 뒤 외곽색을 판정해야 원본의 투명 여백을 로고 색으로
        // 오인하지 않는다. 분석 완료 시점의 최신 팀 색상도 콜백 안에서 다시 읽는다.
        runForBoard(board, () => ScoreboardLogoContrast.render(el[`${side}Logo`], el[`${side}Card`],
          chromaSafe(state.colors[`${side}Bg`]), chromaSafe(state.colors[`${side}Text`]), ready));
      }, { fill: scoreboardLogoNeedsFill(el[`${side}Logo`]) });
    }
  }

  /**
   * 점수판 로고 뒤 배경이 밝은 무채색이 아니면 내부 흰색 채우기가 필요하다고 판단한다(2026-12-17).
   *
   * 채우기는 옛 점수판에서 팀 색상이 로고 안쪽으로 비치지 않게 하려고 만들었다. 지금은 테마 대부분이
   * 로고 칸을 흰색/#F5F5F5로 칠하므로 흰 마스크를 깔아도 화면 차이가 없고 분석 비용만 든다.
   * 로고 부모부터 .board까지 올라가며 처음 만나는 불투명 배경색을 확인한다:
   *  - 밝은 무채색(상대 휘도 0.75 이상, 채널 차이 24 이하)이면 채우지 않는다.
   *  - 유색·어두운 배경, 반투명 배경, 배경 이미지/그라데이션, 끝까지 투명(방송 화면이 비침)이면 채운다.
   * 테마 전환 중에는 배경색 transition의 도착값을 읽어 중간 색으로 오판하지 않는다.
   * 판단할 수 없으면 기존 동작(채우기)을 유지한다. 팀 컬러를 로고 칸에 쓰는 테마도 같은 기준을 따른다.
   *
   * @param {HTMLImageElement} img 점수판 홈/원정 로고
   * @example 흰 로고 칸이 팀 색상 띠를 덮으면 가장 가까운 불투명 흰색에서 탐색을 끝낸다.
   * 로고 칸이 투명하면 그 뒤의 띠까지 확인해야 로고 안쪽에 팀 색상이 비치는지 판단할 수 있다.
   * @returns {boolean} 내부 채우기 필요 여부
   */
  function scoreboardLogoNeedsFill(img) {
    const board = img?.closest('.board');
    if (!board) return true;
    for (let node = img.parentElement; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.backgroundImage && style.backgroundImage !== 'none') return true;
      let color = style.backgroundColor;
      const transition = node.getAnimations?.().find(animation => animation.transitionProperty === 'background-color');
      if (transition) {
        const frames = transition.effect?.getKeyframes() || [];
        color = frames[frames.length - 1]?.backgroundColor || color;
      }
      const channels = (color.match(/[\d.]+/g) || []).map(Number);
      const [r, g, b] = channels;
      const alpha = color === 'transparent' ? 0 : channels.length >= 4 ? channels[3] : 1;
      if (alpha > 0 && Number.isFinite(b)) {
        if (alpha < 0.95) return true;
        const lum = [r, g, b].map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
        const luminance = 0.2126 * lum[0] + 0.7152 * lum[1] + 0.0722 * lum[2];
        return !(luminance >= 0.75 && Math.max(r, g, b) - Math.min(r, g, b) <= 24);
      }
      if (node === board) break;
    }
    return true;
  }

  /**
   * 점수판/득점자 박스 깜빡임 효과(.flash-update 클래스).
   * 이미 적용 중이면 강제 reflow(offsetWidth read)로 애니메이션 재시작.
   * animationend에서 클래스 자동 제거 — 다음 호출 때 다시 적용 가능하게.
   *
   * fixture.js의 폴링 응답 처리에서 호출. render() 안에서 자동 비교하지 않음
   * (render는 색상/폰트 등 다른 사유로도 호출되므로 깜빡임이 무관한 시점에 발동되는 문제 방지).
   */
  function flashElement(target) {
    if (!target) return;
    target.classList.remove('flash-update');
    // 강제 reflow → 같은 클래스 재부여 시 애니메이션 재시작 보장
    void target.offsetWidth;
    target.classList.add('flash-update');
    target.addEventListener('animationend', () => target.classList.remove('flash-update'), { once: true });
  }
  // 외부(fixture.js)에서 호출용. side: 'home'|'away'
  // 이번 프레임에 자리가 옮겨진 점수판. 옮겨지는 점수판은 점수 칸 대신 점수판 전체를 깜빡인다.
  const pendingPositionFlash = new Set();
  function flashBoardUpdate(target) {
    const stage = currentBoard().root;
    if (pendingPositionFlash.has(stage) || stage?.classList.contains('flash-update')) {
      stage.querySelectorAll('.flash-update').forEach(node => node.classList.remove('flash-update'));
      flashElement(stage);
      pendingPositionFlash.delete(stage);
    } else flashElement(target);
  }
  window.flashScore = side => flashBoardUpdate(side === 'away' ? el.awayScore : el.homeScore);
  window.flashNote  = side => flashBoardUpdate(side === 'home' ? el.homeNoteSide : el.awayNoteSide);

  /** state.pk 시퀀스를 양 팀 모두 빈 배열로 리셋. PK 종료 후 retention 만료 등에서 호출. */
  function clearPkState() {
    if(!state.pk) state.pk = { home: [], away: [] };
    state.pk.home = [];
    state.pk.away = [];
  }

  /**
   * PK 빠져나간 시점(pkLastExitedAt)으로부터 retention 시간이 지났으면 PK 시퀀스 자동 폐기.
   * - PK 하프 진행 중이거나 lastExitedAt가 없으면 no-op.
   * - retention 안이면 보존, 지났으면 clear.
   * 반환값: 실제 만료 처리했는지 boolean.
   * (PK 하프에서 잠깐 다른 하프로 전환했다 돌아와도 시퀀스를 일정 시간 보존하기 위함.)
   */
  function expireStalePkState(now = Date.now()) {
    const lastExitedAt = Number(state.pkLastExitedAt) || 0;
    if (state.half === 'PK' || !lastExitedAt) return false;
    if ((now - lastExitedAt) <= PK_RETENTION_MS) return false;
    clearPkState();
    state.pkLastExitedAt = 0;
    return true;
  }

  /**
   * 하프(전후반) 변경 단일 진입점. halfOrder 안 값만 허용.
   *
   * 1) 같은 값으로 변경하려 하거나 알 수 없는 값이면 no-op.
   * 2) PK → 다른 하프 전환: pkLastExitedAt 기록(시퀀스 보존 retention 시작).
   * 3) 다른 하프 → PK 진입: lastExitedAt 확인 → retention 지났으면 clear, 안 지났으면 보존.
   *    (다시 들어왔으니 lastExitedAt은 0으로.)
   * 4) state.half 갱신.
   */
  function setMatchHalf(nextHalf) {
    if (!halfOrder.includes(nextHalf) || nextHalf === state.half) return;
    const now = Date.now();
    const prevHalf = state.half;
    if (prevHalf === 'PK' && nextHalf !== 'PK') {
      state.pkLastExitedAt = now;
    } else if (prevHalf !== 'PK' && nextHalf === 'PK') {
      const lastExitedAt = Number(state.pkLastExitedAt) || 0;
      if (lastExitedAt && (now - lastExitedAt) > PK_RETENTION_MS) clearPkState();
      state.pkLastExitedAt = 0;
    }
    state.half = nextHalf;
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // [스코어보드 렌더링 - 득점자 자동 레이아웃] 허용 높이와 폭에 맞춰 줄 묶음을 최적화
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  /*
  [테스트 케이스 - 콘솔에 붙여넣어 사용]

  // 케이스 1: 한글 이름 (짧음)
  state.notes.home = "12' V. 요케레스\n34' E. 에제\n67' K. 하베르츠";
  state.notes.away = "23' R. 벤탕쿠르\n89' Kh. 크바라츠헬리아";
  render();

  // 케이스 2: 영어 긴 이름 (10명 → 2명씩 1줄 + 폰트 축소 테스트)
  state.notes.home = "12' Max Alleyne\n24' Rodri\n42' OG Jake Doyle-Hayes\n45+2' OG Jack Fitzwater\n49' Rico Lewis\n54' Antoine Semenyo\n71' Tijjani Reijnders\n79' Nico O'Reilly\n86' Ryan McAidoo\n90+1' Rico Lewis";
  state.notes.away = "51' Loum Tchouna\n62' Jaidon Anthony";
  render();

  // 케이스 3: 한글+영어 혼합
  state.notes.home = "15' 손흥민\n33' Salah\n67' 김민재\n88' K. Mbappé";
  state.notes.away = "10' K. De Bruyne\n45+3' 이강인\n78' E. Haaland";
  render();

  // 케이스 4: 양쪽 많음 (2명씩 한 줄 전환 테스트)
  state.notes.home = "3' 홍길동\n12' 김철수\n24' 이민준\n31' 박지성\n45' 최강희\n52' 황희찬";
  state.notes.away = "8' L. Messi\n19' C. Ronaldo\n33' K. Mbappé\n47' E. Haaland\n61' M. Salah\n75' K. De Bruyne";
  render();

  // 케이스 5: 극단적으로 많음 (폰트 축소 테스트)
  state.notes.home = "3' 홍길동\n12' 김철수\n24' 이민준\n31' 박지성\n45' 최강희\n52' 황희찬\n60' 손흥민\n71' 이강인\n80' 조규성\n88' 김민재";
  state.notes.away = "5' L. Messi\n18' C. Ronaldo\n27' K. Mbappé\n39' E. Haaland\n50' M. Salah\n63' K. De Bruyne\n74' Neymar\n85' K. Benzema\n90' R. Lewandowski\n90+4' L. Modric";
  render();

  // 케이스 6: 한쪽만 득점 (비대칭 너비 테스트)
  state.notes.home = "45+2' (OG) Jake Doyle-Hayes\n67' Tijjani Reijnders";
  state.notes.away = "";
  render();

  // 케이스 7: PK 포함 혼합
  state.notes.home = "23' (PK) 손흥민\n45' R. 벤탕쿠르\n67' (PK) 히샤를리송";
  state.notes.away = "11' E. Haaland\n55' (PK) O. Marmoush\n90+3' R. Cherki";
  render();

  // 케이스 8: 초기화
  state.notes.home = '';
  state.notes.away = '';
  render();
  */
  function escapeNoteHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, ch => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[ch]));
  }

  function getNoteLineClass(line) {
    if (String(line).includes('(PK 실축)')) return 'note-line note-line-pk-miss';
    if (String(line).includes('(퇴장)')) return 'note-line note-line-red-card';
    if (String(line).includes('(OG)')) return 'note-line note-line-own-goal';
    return 'note-line';
  }

  function renderNoteLine(line) {
    const text = escapeNoteHtml(line);
    return `<span class="${getNoteLineClass(line)}" role="img" aria-label="${text}"><span class="note-line-measure" aria-hidden="true">${text}</span><svg class="note-line-svg" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><text class="note-line-svg-text">${text}</text></svg></span>`;
  }

  function alignNoteSvg(noteEl) {
    if (!noteEl.getClientRects().length) return;
    // HTML의 자동 줄 배치와 폭 측정은 유지하고 SVG 글자만 같은 영역에 맞춘다.
    const measurements = [...noteEl.querySelectorAll('.note-line')].map(line => {
      const text = line.querySelector('.note-line-svg-text');
      return { text, box: text.getBBox(), height: line.offsetHeight };
    });
    measurements.forEach(({ text, box, height }) => {
      text.setAttribute('transform', `translate(${-box.x} ${(height - box.height) / 2 - box.y})`);
    });
  }

  /** 득점자 줄 배열을 perRow 명씩 한 줄로 합쳐 HTML 반환 (perRow=1이면 줄마다 표시) */
  function formatScorers(lines, perRow) {
    const rows = [];
    const rowSize = Math.max(1, Number(perRow) || 1);
    for (let i = 0; i < lines.length; i += rowSize) {
      const row = lines
        .slice(i, i + rowSize)
        .map(renderNoteLine)
        .join('<span class="note-line-gap">  </span>');
      rows.push(`<span class="note-row">${row}</span>`);
    }
    return rows.join('');
  }

  // 설정 미리보기에서도 실제 득점자 SVG와 외곽선 배치를 그대로 사용한다.
  window.renderScorerPreview = (element, lines) => {
    element.innerHTML = formatScorers(lines, 1);
    if (!element.getClientRects().length) return;
    // 미리보기 폭 안에서 실제 SVG 글자와 외곽선이 잘리지 않도록 함께 맞춥니다.
    let size = 12;
    element.style.setProperty('font-size', `${size}px`, 'important');
    const availableWidth = element.parentElement.clientWidth - 8;
    const fits = () => [...element.querySelectorAll('.note-line')].every(line => line.getBoundingClientRect().width <= availableWidth);
    while (size > 8 && !fits()) {
      size--;
      element.style.setProperty('font-size', `${size}px`, 'important');
    }
    alignNoteSvg(element);
  };

  // 방송에서 읽히는 득점자 글자의 최소 크기(화면 px). 1080p 6Mbps로 압축한 화면의 한글 인식률이 이 크기부터 18px과 비슷하다.
  const NOTE_MIN_SCREEN_PX = 13;
  // 점수판이 여러 개라 자리가 모자랄 때 이름을 이니셜로 줄이거나 두 줄로 나누기 전에 허용하는 크기(fitBoards).
  const NOTE_TIGHT_SCREEN_PX = 12;
  let boardNoteMin = NOTE_MIN_SCREEN_PX;   // 지금 배치에 적용한 최소 크기
  /**
   * 이 배율에서 쓸 득점자 글자 크기(배율 적용 전 px). 점수판이 작아져도 화면에서 minPx보다 작아지지 않게 키운다.
   * 설정한 크기가 그보다 작으면 설정한 크기를 지킨다. 자리가 모자랄 때는 이 크기에서 더 줄어들 수 있다.
   */
  function noteBaseSize(pct = getBoardScale(), minPx = boardNoteMin) {
    const setting = state.noteFontSize ?? 18;
    return Math.max(setting, Math.round(Math.min(minPx, setting) / boardScaleFactor(pct) * 10) / 10);
  }

  /**
   * 단일 팀 득점자 텍스트의 폰트 크기와 줄 배치를 자동으로 조정.
   * boardH(보드 높이)를 초과하지 않도록 단계적으로 레이아웃을 최적화하고
   * 최종 적용된 폰트 크기를 반환한다.
   */
  function autoLayoutNote(noteEl, noteSideEl, lines, boardH, cssVar, maxWidth = Infinity) {
    if (!noteEl) return 0;

    const baseSize = noteBaseSize();
    const MIN_SIZE = 8;

    // 설정한 글자 크기를 우선 유지하며 배치를 탐색한다.
    let effectiveSize = baseSize;
    while (true) {
      // 1단계: 현재 글자 크기로 항목을 한 줄씩 그려 각 항목의 실제 폭을 측정한다.
      setCSS(cssVar, effectiveSize + 'px');
      noteEl.innerHTML = formatScorers(lines, 1);
      const entries = [...noteEl.querySelectorAll('.note-line')];
      if (!entries.length) break;
      const style = getComputedStyle(noteEl);
      // 2단계: 상하 패딩을 뺀 허용 높이를 줄 높이로 나눠 최대 줄 수를 정한다.
      // 줄 높이에는 글자 크기와 외곽선 두께가 포함되며, 항목 수보다 많은 줄은 만들지 않는다.
      const padding = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
      const rowHeight = parseFloat(style.lineHeight);
      const rowCount = Math.max(1, Math.min(lines.length, Math.floor((boardH - padding) / rowHeight)));
      if (rowCount < lines.length) {
        // 3단계: 항목 순서를 유지하면서 가장 긴 줄의 폭이 최소가 되는 묶음을 찾는다.
        // 누적 폭으로 연속 항목의 너비를 구하고, 항목 사이 간격도 함께 더한다.
        const gap = parseFloat(style.fontSize) * .9;
        const prefix = [0];
        entries.forEach(entry => prefix.push(prefix[prefix.length - 1] + entry.offsetWidth));
        const costs = Array.from({length: rowCount + 1}, () => Array(lines.length + 1).fill(Infinity));
        const breaks = Array.from({length: rowCount + 1}, () => []);
        costs[0][0] = 0;
        // costs[줄 수][항목 수]는 해당 항목들을 배치했을 때 가장 긴 줄의 최소 폭이다.
        // 가능한 이전 줄의 끝을 비교하고, 선택한 경계를 breaks에 기록한다.
        for (let row = 1; row <= rowCount; row++) {
          for (let end = row; end <= lines.length; end++) {
            for (let start = row - 1; start < end; start++) {
              const width = prefix[end] - prefix[start] + gap * (end - start - 1);
              const cost = Math.max(costs[row - 1][start], width);
              if (cost < costs[row][end]) {
                costs[row][end] = cost;
                breaks[row][end] = start;
              }
            }
          }
        }
        const rows = [];
        // 4단계: 마지막 항목부터 선택한 경계를 역추적해 실제 줄을 구성한다.
        // 선수 이름이나 여러 득점 시간을 나누지 않고 항목 전체를 같은 줄에 둡니다.
        let end = lines.length;
        for (let row = rowCount; row > 0; row--) {
          const start = breaks[row][end];
          rows.unshift(`<span class="note-row">${lines.slice(start, end).map(renderNoteLine).join('<span class="note-line-gap">  </span>')}</span>`);
          end = start;
        }
        noteEl.innerHTML = rows.join('');
      }
      // 5단계: 높이와 폭이 모두 맞으면 확정한다. 부족할 때만 1px 줄여 줄 수와 묶음을 다시 계산한다.
      if ((noteEl.scrollHeight <= boardH && noteEl.scrollWidth <= maxWidth) || effectiveSize <= MIN_SIZE) break;
      effectiveSize -= 1;
    }

    alignNoteSvg(noteEl);
    return effectiveSize;
  }

  let noteLayoutPaused = false; // applyBoardScale이 점수판을 차례로 다시 그리는 중

  /**
   * 홈/어웨이 득점자 패널을 각각 독립적으로 자동 레이아웃하고
   * note-side 박스를 스코어보드 양 옆에 절대 위치로 고정시키는 통합 함수.
   */
  // 득점자 배치 결과 기록은 점수판마다 따로 둔다(board.noteLayoutStamp).
  function autoLayoutNotes() {
    if (noteLayoutPaused) return;
    if (activeNoteEditor?.board === currentBoard()) return;
    // 1. 보드 높이 측정 — 아직 렌더되지 않으면 종료
    const boardEl = currentFsmBoard();
    if (!boardEl || !el.homeNote || !el.awayNote) return;

    const main = boardEl.querySelector('.scoreboard-main');
    // 띠의 가운데를 유지하면서 타이머 높이만큼 위/아래 여유를 각각 확보한다.
    // offsetHeight는 미리보기 배율 적용 전 크기이며, display:none인 타이머는 0이다.
    const timerHeights = Array.from(boardEl.querySelectorAll('.scoreboard-timer, .time, .extra-time'))
      .map(node => node.offsetHeight);
    const timerH = Math.max(0, ...timerHeights);
    const boardH = main ? main.offsetHeight + 2 * timerH : boardEl.offsetHeight;
    if (!boardH) return;

    // 2. 득점자 줄 배열 추출
    const noteLines = (side, level) => boardNoteText(side, level).split('\n').filter(l => l.trim());
    const homeLines = noteLines('home'), awayLines = noteLines('away');

    const homeNoteSide = currentBoardPart('homeNoteSide');
    const awayNoteSide = currentBoardPart('awayNoteSide');

    // 렌더·폰트 완료·크기 감지가 같은 배치를 다시 요청하더라도 내용과 실제 배치가
    // 같으면 SVG와 줄 묶음을 다시 만들지 않는다. 색상은 기존 CSS 상속으로 갱신된다.
    /**
     * 득점자 줄, 표시 설정, 보드 기하 정보, 로딩된 글꼴과 계산된 스타일을 직렬화한다.
     * 내용이 같아도 테마·배율·사용 가능한 공간이 바뀌면 다시 배치해야 하므로 함께 기록한다.
     * 캐시 적중 여부는 이 키뿐 아니라 실제 자식 노드의 동일성도 확인해 판정한다.
     * 배치 과정에서 보드 위치가 달라질 수 있으므로 최종 결과를 저장할 때 다시 호출한다.
     *
     * @returns {string} 현재 득점자 레이아웃 입력을 나타내는 JSON 문자열.
     */
    const staged = stagedBoards();
    const stageBoardCount = staged.length;
    const rowBoards = noteRowBoards(staged);
    const available = availableNoteWidth(rowBoards);
    // 점수판이 여러 개면 긴 이름(0)과 짧은 이름(1)일 때 필요한 폭을 모두 재 둔다. 자동 배율이 화면을 바꾸지 않고 비교한다(fitBoards).
    const linesByName = stageBoardCount > 1 ? [0, 2].map(level => ({ home: noteLines('home', level), away: noteLines('away', level) })) : [];
    const shownName = boardNameLevel > 1 ? 1 : 0;
    // 글자 폭에 더하는 박스 여백. 점수판이 여러 개면 옆 점수판과의 간격이 따로 있어 외곽선 몫만 둔다.
    const PAD = stageBoardCount > 1 ? 4 : 20;
    // 수동 모드 득점자 칸은 비어 있거나 짧아도 편집할 수 있게 이 폭을 차지한다. 점수판이 여러 개면 자리를 아끼려고
    // 빈 칸에만 좁게 준다. 줄 수를 정할 때 쓰는 값이라 줄 수와 상관없는 두 줄 기준 폭으로 계산한다.
    const halfRow = noteHalfRow(staged);
    const emptyWidth = stageBoardCount > 1 ? Math.min(60, Math.floor(availableNoteWidth(halfRow) / (halfRow.length * 2))) : 140;
    const minSideWidth = lines => !state.manualMode || !state.noteEnabled || (stageBoardCount > 1 && lines.length) ? 0 : emptyWidth;
    const homeMin = minSideWidth(homeLines), awayMin = minSideWidth(awayLines);
    const inputKey = () => {
      const stage = currentBoard().root;
      // 점수판이 여러 개면 옆 점수판 폭만 달라져도 자리가 옮겨진다. 득점자 박스는 점수판과 같이 움직이므로
      // 점수판 단위 안의 상대 좌표로 비교해 필요 없는 재배치를 막는다.
      const origin = stageBoardCount > 1 ? stage.getBoundingClientRect() : { left: 0, top: 0 };
      /**
       * 현재 미리보기 변환이 적용된 화면 좌표와 크기를 읽는다.
       * 득점자 배치는 보드와 주변 영역의 위치 관계에 의존하므로 폭·높이뿐 아니라
       * 좌측·상단 좌표도 기록한다. DOM을 변경하지 않지만 필요하면 브라우저 배치를 확정한다.
       *
       * @param {Element|null} node 측정할 요소.
       * @returns {number[]|null} [left, top, width, height], 요소가 없으면 null.
       */
      const rectKey = node => {
        if (!node) return null;
        const r = node.getBoundingClientRect();
        return [r.left - origin.left, r.top - origin.top, r.width, r.height];
      };
      /**
       * 득점자 글자의 자연 크기와 줄바꿈, 외곽선 여유에 영향을 주는 스타일을 수집한다.
       * 글꼴 이름이 같아도 크기·굵기·자간·패딩이 바뀔 수 있어 각 값을 함께 비교한다.
       * 현재 피팅 결과의 fontSize도 포함해 외부 스타일 변경을 캐시 적중으로 오인하지 않는다.
       *
       * @param {Element} node 득점자 텍스트 요소.
       * @returns {string[]} 계산된 글꼴·박스·외곽선 관련 값의 배열.
       */
      const fontKey = node => {
        const s = getComputedStyle(node);
        return [s.fontFamily, s.fontSize, s.lineHeight, s.fontWeight, s.fontStyle, s.fontStretch, s.letterSpacing, s.wordSpacing,
          s.padding, s.borderWidth, s.boxSizing, s.textTransform,
          s.getPropertyValue('--note-stroke-w'), s.getPropertyValue('--note-key-guard-w')];
      };
      let loadedFonts = 0;
      document.fonts?.forEach(face => { if (face.status === 'loaded') loadedFonts++; });
      return JSON.stringify([homeLines, awayLines, linesByName, state.noteFontSize ?? 18, noteBaseSize(),
        state.noteEnabled, state.manualMode, getBoardScale(), state.boardPosition,
        boardEl.className, boardEl.dataset.fsmTheme, boardH, timerH, loadedFonts,
        $('boardStageWrap').clientWidth, stageBoardCount, available,
        stageBoardCount > 1 ? rowBoards.map(board => (board === currentBoard() ? '' : board.noteNeedKey)) : '', rectKey(stage), rectKey(boardEl), rectKey(main),
        main ? Array.from(main.children, rectKey) : [], fontKey(el.homeNote), fontKey(el.awayNote)]);
    };
    const key = inputKey();
    if (currentBoard().noteLayoutStamp?.key === key && currentBoard().noteLayoutStamp.home === el.homeNote.firstChild
      && currentBoard().noteLayoutStamp.away === el.awayNote.firstChild) return;

    // 중요: autoLayoutNote는 noteEl.scrollHeight를 보고 보드 높이 초과 여부를 판정하는데,
    // .note에 overflow-wrap:anywhere + white-space:pre-line이 걸려있어서, 부모 noteSide의
    // shrink-to-fit(width:auto)이 min-content(한 토큰 폭, 예: "16'" 47px)로 떨어지는 케이스가
    // 있음. 그러면 자식이 모든 글자에 줄바꿈하여 scrollHeight가 폭증, 잘못된 압축/축소 발동.
    // → max-content로 명시 고정해 자연 폭(가장 긴 줄)을 강제로 사용하게 한 뒤 측정.
    if (homeNoteSide) homeNoteSide.style.width = 'max-content';
    if (awayNoteSide) awayNoteSide.style.width = 'max-content';

    const position = state.boardPosition || 'center';
    const other = linesByName[1 - shownName];
    const needsFor = (home, away) => [{ width: home, min: homeMin }, { width: away, min: awayMin }];
    let otherNeeds = null;
    if (other && state.noteEnabled && JSON.stringify([other.home, other.away]) !== JSON.stringify([homeLines, awayLines])) {
      autoLayoutNote(el.homeNote, homeNoteSide, other.home, boardH, '--note-font-size-home');
      autoLayoutNote(el.awayNote, awayNoteSide, other.away, boardH, '--note-font-size-away');
      otherNeeds = needsFor(other.home.length ? el.homeNote.scrollWidth + PAD : 0, other.away.length ? el.awayNote.scrollWidth + PAD : 0);
    }
    // 먼저 기존 세로 배치로 측정하고, 묶음의 중심이 과도하게 밀릴 때만 가로 폭을 줄이다.
    let homeSize = autoLayoutNote(el.homeNote, homeNoteSide, homeLines, boardH, '--note-font-size-home');
    let awaySize = autoLayoutNote(el.awayNote, awayNoteSide, awayLines, boardH, '--note-font-size-away');
    const homeNatural = state.noteEnabled && homeLines.length ? el.homeNote.scrollWidth + PAD : 0;
    const awayNatural = state.noteEnabled && awayLines.length ? el.awayNote.scrollWidth + PAD : 0;
    const totalNatural = homeNatural + awayNatural;
    // 좌우 배치에서는 기본 중심과 화면 중앙 사이의 중간선을 넘을 때 축소한다.
    const horizontalLimit = position === 'center' ? available : available / 2;
    let rowNeedChanged = false;
    let rowAfter = rowBoards;
    if (stageBoardCount > 1) {
      // 같은 줄 점수판의 득점자를 같은 비율로 줄인다. 득점자가 적은 점수판의 남는 폭은 많은 쪽이 쓴다.
      const shownNeeds = needsFor(homeNatural, awayNatural);
      const needs = shownName ? [otherNeeds || shownNeeds, shownNeeds] : [shownNeeds, otherNeeds || shownNeeds];
      const needKey = JSON.stringify(needs);
      rowNeedChanged = currentBoard().noteNeedKey !== needKey;
      Object.assign(currentBoard(), { noteNeeds: needs, noteNeedKey: needKey, noteNeedSize: noteBaseSize(), noteNeedText: JSON.stringify(linesByName) });
      // 방금 잰 폭으로 한 줄에 들어가는지가 달라질 수 있어 줄을 다시 정한다.
      rowAfter = noteRowBoards(staged);
      const ratio = state.noteEnabled ? noteShrinkRatio(noteNeedsAt(rowAfter), availableNoteWidth(rowAfter)) : 1;
      if (ratio < 1) {
        const limit = width => width * ratio - PAD;
        if (homeNatural) homeSize = autoLayoutNote(el.homeNote, homeNoteSide, homeLines, boardH, '--note-font-size-home', Math.max(0, limit(homeNatural)));
        if (awayNatural) awaySize = autoLayoutNote(el.awayNote, awayNoteSide, awayLines, boardH, '--note-font-size-away', Math.max(0, limit(awayNatural)));
      }
    } else if (state.noteEnabled && totalNatural > horizontalLimit) {
      const ratio = horizontalLimit / totalNatural;
      if (homeNatural) homeSize = autoLayoutNote(el.homeNote, homeNoteSide, homeLines, boardH,
        '--note-font-size-home', Math.max(0, homeNatural * ratio - PAD));
      if (awayNatural) awaySize = autoLayoutNote(el.awayNote, awayNoteSide, awayLines, boardH,
        '--note-font-size-away', Math.max(0, awayNatural * ratio - PAD));
    }

    // 4. 테마 탭 폰트 크기 입력란에 둘 중 작은 값 표시
    if (el.noteFontSize && currentBoard() === selectedBoard()) el.noteFontSize.value = Math.min(homeSize, awaySize, state.noteFontSize ?? 18);

    // 5. note-side 너비를 내용 scrollWidth에 맞게 동적 조정 (위에서 'auto'로 풀어둔 상태)
    const homeW = Math.max(homeMin, homeLines.length ? el.homeNote.scrollWidth + PAD : 0);
    const awayW = Math.max(awayMin, awayLines.length ? el.awayNote.scrollWidth + PAD : 0);

    if (homeNoteSide) homeNoteSide.style.width = homeW + 'px';
    if (awayNoteSide) awayNoteSide.style.width = awayW + 'px';

    // 6. stageInner 기준으로 note-side를 board 양 옆에 절대 위치로 고정
    positionNoteSides(boardEl, main);
    // 배치 과정에서 보드 중심이 이동할 수 있으므로 최종 위치를 기록한다.
    currentBoard().noteLayoutStamp = { key: inputKey(), home: el.homeNote.firstChild, away: el.awayNote.firstChild };
    // 이 점수판이 필요한 폭이 바뀌었으면 줄 수가 달라질 수 있으므로 나머지 점수판도 새 비율로 맞춘다. 필요한 폭은 글자를 줄이기 전 값이라 금방 멈춘다.
    // 배치를 기록한 뒤에 해야, 나머지의 필요한 폭도 바뀌어 이 점수판을 다시 부를 때 새 값으로 계산한다.
    if (rowNeedChanged) staged.forEach(board => {
      if (board !== currentBoard() && !noteTransitionWaits.has(board)) withBoard(board, autoLayoutNotes);
    });
    scheduleBoardScaleFit();
  }

  /** 두 줄로 놓았을 때 지금 점수판과 같은 줄에 오는 점수판들(윗줄 절반, firstBoardRowCount). */
  function noteHalfRow(staged){
    if (staged.length < 2) return staged;
    const half = Math.ceil(staged.length / 2);
    return staged.indexOf(currentBoard()) < half ? staged.slice(0, half) : staged.slice(half);
  }

  /** 점수판들의 득점자 폭을 이 배율에서 쓸 글자 크기로 바꿔 모은다. 폭을 잰 뒤 배율이 달라지면 글자 크기도 달라지기 때문이다. */
  function noteNeedsAt(row, pct = getBoardScale(), level = boardNameLevel, minPx = boardNoteMin){
    const size = noteBaseSize(pct, minPx);
    return row.flatMap(board => (board.noteNeeds?.[level > 1 ? 1 : 0] || []).map(need => ({ width: need.width * size / (board.noteNeedSize || size), min: need.min })));
  }

  // 득점자 글자를 줄이지 않고 모두 들어갈 때만 한 줄로 놓는다. 글자만 따로 줄이면 점수판과 크기가 어긋나 보인다.
  // 1보다 조금 작은 것은 배율에 따른 글자 폭의 반올림 차이로 한 줄/두 줄을 오가지 않게 하는 여유다.
  const ONE_ROW_NOTE_RATIO = .98;
  /**
   * 득점자 폭을 나눠 쓸, 지금 점수판과 같은 줄의 점수판들.
   * 지금 화면의 줄 수를 기준으로 하면 글자를 줄여 한 줄, 키워 두 줄을 반복할 수 있어
   * 글자를 줄이기 전 폭(board.noteNeeds)만으로 정한다.
   */
  function noteRowBoards(staged){
    if (staged.length < 2) return staged;
    if (staged.every(board => board.noteNeeds)) {
      if (noteRowFits(noteNeedsAt(staged), availableNoteWidth(staged), ONE_ROW_NOTE_RATIO)) return staged;
    }
    return noteHalfRow(staged);
  }

  /**
   * 팀 이름을 level 단계로 줄였을 때의 점수판 폭(배율 적용 전 px). fsm-board.js가 계산해 둔 최종 폭을 쓰므로
   * 폭 전환 애니메이션 중에도 도중 값으로 배율을 정하지 않는다.
   */
  function boardWidthAt(board, level){
    const node = boardPartIn(board.root, 'board'), width = node?.offsetWidth || 0;
    const target = board.nameWidths?.[Math.min(level, 1)], main = target && node.querySelector('.scoreboard-main');
    return main ? width - main.offsetWidth + target : width;
  }
  /** 이름 단계별 점수판 폭을 기록하고, 달라졌으면 배율과 이름 단계를 다시 정한다. fsm-board.js adjustScoreboardWidth가 부른다. */
  function setBoardNameWidths(widths){
    const board = currentBoard(), changed = JSON.stringify(board.nameWidths ?? null) !== JSON.stringify(widths);
    board.nameWidths = widths;
    if (changed && widths) scheduleBoardScaleFit();
  }

  /** 한 줄에 놓을 점수판들의 득점자 박스가 쓸 수 있는 폭의 합(배율 적용 전 px). 점수판이 하나면 그 점수판의 양쪽 폭이다. */
  function availableNoteWidth(row, pct = getBoardScale(), level = boardNameLevel){
    const boardsWidth = row.reduce((sum, board) => sum + 10 + boardWidthAt(board, level), 0);
    const width = boardStageWrap.clientWidth - 16 - Math.max(0, row.length - 1) * BOARD_ROW_GAP;
    return Math.max(0, width / boardScaleFactor(pct) - boardsWidth);
  }

  /**
   * 득점자 박스들의 폭 합이 available 안에 들어가는 비율. 최소 폭 아래로 내려가는 박스는 최소 폭으로 두고 나머지에서 줄인다.
   * @param {{width: number, min: number}[]} needs 박스마다 글자를 줄이지 않았을 때의 폭과 최소 폭
   * @param {number} available 쓸 수 있는 폭
   * @returns {number} 0~1. 1이면 줄이지 않는다
   */
  function noteShrinkRatio(needs, available){
    let ratio = 1;
    for (let i = 0; i <= needs.length; i++) {
      const isFixed = need => need.width * ratio <= need.min;
      const fixed = needs.filter(isFixed).reduce((sum, need) => sum + need.min, 0);
      const flexible = needs.filter(need => !isFixed(need)).reduce((sum, need) => sum + need.width, 0);
      const next = flexible ? Math.min(1, Math.max(0, available - fixed) / flexible) : ratio;
      if (Math.abs(next - ratio) < 1e-6) break;
      ratio = next;
    }
    return ratio;
  }

  /** 득점자 박스들이 글자를 ratio 아래로 줄이지 않고 들어가는지. 수동 모드의 빈 박스처럼 더 줄일 수 없는 최소 폭도 자리를 차지한다. */
  function noteRowFits(needs, available, ratio){
    return needs.reduce((sum, need) => sum + need.min, 0) <= available && noteShrinkRatio(needs, available) >= ratio;
  }

  /** 점수판 폭이 바뀌면 같은 줄 점수판의 득점자 폭도 달라지므로 같이 배치한다. 전환 중인 점수판은 끝난 뒤에 한다. */
  function autoLayoutStagedNotes(){
    if (stagedBoards().length < 2) { autoLayoutNotes(); return; }
    forEachStagedBoard(board => { if (!noteTransitionWaits.has(board)) autoLayoutNotes(); });
  }

  /**
   * 득점자 박스(note-side)를 점수판 띠 양 옆과 세로 가운데에 붙이고 보드 좌우 배치를 다시 맞춘다.
   * 글자 크기·줄 묶음·박스 폭은 건드리지 않는 위치 전용 단계라, 전체 피팅(autoLayoutNotes)과
   * 전환 애니메이션 중 크기 감지 경로(autoLayoutNotesOnResize)가 같은 계산을 공유한다.
   *
   * @param {HTMLElement} boardEl 점수판 요소.
   * @param {HTMLElement|null} main 점수판 띠(.scoreboard-main).
   * @returns {void} note-side의 right/left/top과 보드 이동량을 갱신한다.
   */
  function positionNoteSides(boardEl, main) {
    const stageEl = currentBoard().root;
    const homeNoteSide = currentBoardPart('homeNoteSide');
    const awayNoteSide = currentBoardPart('awayNoteSide');
    if (!stageEl || !boardEl) return;
    const boardLeft  = boardEl.offsetLeft;
    const boardRight = stageEl.offsetWidth - boardEl.offsetLeft - boardEl.offsetWidth;
    if (homeNoteSide) homeNoteSide.style.right = boardRight + boardEl.offsetWidth + 'px';
    if (awayNoteSide) awayNoteSide.style.left  = boardLeft  + boardEl.offsetWidth + 'px';
    if (main) {
      // 회전하거나 이동한 로고 영역의 끝은 점수판 배치 박스의 경계와 다릅니다.
      // 미리보기 배율도 변환하여 실제 표시 영역을 기준으로 이벤트 텍스트를 배치한다.
      const stageRect = stageEl.getBoundingClientRect();
      const scale = stageRect.width / stageEl.offsetWidth || 1;
      const slots = Array.from(main.children).filter(child => {
        const style = getComputedStyle(child);
        return style.display !== 'none' && style.position !== 'absolute';
      }).map(child => child.getBoundingClientRect());
      if (slots.length) {
        const left = (Math.min(...slots.map(rect => rect.left)) - stageRect.left) / scale;
        const right = (Math.max(...slots.map(rect => rect.right)) - stageRect.left) / scale;
        const noteGap = 5;
        if (homeNoteSide) homeNoteSide.style.right = stageEl.offsetWidth - left + noteGap + 'px';
        if (awayNoteSide) awayNoteSide.style.left = right + noteGap + 'px';
      }
    }
    const noteTop = main ? boardEl.offsetTop + main.offsetTop + main.offsetHeight / 2 + 'px' : '50%';
    if (homeNoteSide) homeNoteSide.style.top = noteTop;
    if (awayNoteSide) awayNoteSide.style.top = noteTop;
    syncBoardPosition();
    positionNoteMenus();
  }

  // 점수판 크기 감지(init.js ResizeObserver) 진입점.
  // 테마 전환 같은 CSS 전환 애니메이션(0.9초) 동안은 점수판 크기가 매 프레임 바뀌어 감지가 매 프레임 온다.
  // 이때 전체 피팅을 돌리면 캐시 키(보드 rect)가 매번 달라 적중하지 않고, 득점자 줄을 매 프레임 다시 그리며
  // 강제 레이아웃을 반복한다(2026-10-17, 득점자 있는 상태 CPU 4배 감속에서 russiancup/cl 전환당 460~566ms).
  // 전환 중에는 위치만 따라가게 하고, 전환이 모두 끝난 뒤 최종 크기로 한 번만 전체 피팅한다.
  // 전환이 끝나기를 기다리는 점수판.
  const noteTransitionWaits = new Set();
  /**
   * 점수판 안에서 진행 중인 CSS 전환(transition)을 모은다. 무한 반복 keyframe 애니메이션은
   * 끝나지 않으므로 대상이 아니다.
   *
   * @param {HTMLElement} boardEl 점수판 요소.
   * @returns {Animation[]} 진행 중인 CSSTransition 목록.
   */
  function runningBoardTransitions(boardEl) {
    if (!boardEl.getAnimations || typeof CSSTransition === 'undefined') return [];
    return boardEl.getAnimations({ subtree: true })
      .filter(anim => anim instanceof CSSTransition && anim.playState === 'running');
  }
  /**
   * 크기 감지 콜백. 전환 중이면 득점자 박스 위치만 맞추고, 전환이 끝나면 전체 피팅을 한 번 예약한다.
   * 전환이 아니면(시계 글자 폭 변화 등) 기존처럼 바로 전체 피팅한다.
   *
   * @returns {void}
   */
  function autoLayoutNotesOnResize() {
    const owner = currentBoard();
    if (activeNoteEditor?.board === owner) return;
    const boardEl = currentFsmBoard();
    if (!boardEl) return;
    const transitions = runningBoardTransitions(boardEl);
    if (!transitions.length) {
      if (!noteTransitionWaits.has(owner)) autoLayoutStagedNotes();
      return;
    }
    positionNoteSides(boardEl, boardEl.querySelector('.scoreboard-main'));
    if (noteTransitionWaits.has(owner)) return;
    // 기다리는 동안 새 전환이 시작될 수 있어, 끝날 때 다시 확인하고 남아 있으면 그것도 기다린다.
    const waitAll = list => Promise.allSettled(list.map(anim => anim.finished)).then(() => {
      const rest = runningBoardTransitions(boardEl);
      return rest.length ? waitAll(rest) : null;
    });
    noteTransitionWaits.add(owner);
    waitAll(transitions).then(() => {
      noteTransitionWaits.delete(owner);
      runForBoard(owner, autoLayoutStagedNotes);
    });
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // [스코어보드 렌더링 - 배율] 슬라이더로 스코어보드 미리보기 배율 조정
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  const boardStageWrap  = $('boardStageWrap');
  const boardScaleRange = $('boardScaleRange');
  const boardScaleLabel = $('boardScaleLabel');
  const boardFullscreenMedia = window.matchMedia('(display-mode: fullscreen)');
  let boardFullscreenApplied = null;

  /** Fullscreen API와 브라우저 F11 전체화면 모두 같은 모드별 배율을 사용한다. */
  function isBoardFullscreen() {
    return !!document.fullscreenElement || boardFullscreenMedia.matches;
  }
  /** 점수판이 같이보기의 영상 자리에 놓이는지. */
  function isWatchStage() {
    return document.body.classList.contains('watch-active') && typeof getSetting === 'function';
  }
  function getBoardScaleDefault() {
    return BOARD_SCALE_DEFAULTS[isBoardFullscreen() ? 'fullscreen' : 'windowed'];
  }
  function getBoardScale() {
    const pct = isBoardScaleAuto() && fittedBoardScale ? Math.min(fittedBoardScale, savedBoardScale()) : savedBoardScale();
    const from = window.fsmScaleDrag?.stageWidth; // 같이보기 경계를 끄는 중(startBoardStageResize)
    return from ? Math.round(pct * Math.min(1, boardStageWrap.clientWidth / from) * 10) / 10 : pct;
  }
  /** 사용자가 정한(없으면 기본) 배율. 점수판이 여러 개면 자동 배율의 최댓값이 된다. */
  function savedBoardScale() {
    // 같이보기는 영상 자리 폭에 맞춘 별도 점수판 크기(watchBoardScale)를 다른 화면의 배율처럼 쓴다.
    // 공통 배율에 곱하지 않으므로 메뉴에 보이는 값과 실제 크기가 같다.
    // 드래그하는 동안에는 저장하지 않고 놓을 때 한 번 저장한다(previewWatchBoardScale).
    if (isWatchStage()) return window.fsmScaleDrag?.watchScale ?? getSetting('watchBoardScale');
    return (isBoardFullscreen() ? state.boardScaleFullscreen : state.boardScale) ?? getBoardScaleDefault();
  }
  function setBoardScaleValue(value) {
    const mode = isBoardFullscreen() ? 'fullscreen' : 'windowed';
    state[mode === 'fullscreen' ? 'boardScaleFullscreen' : 'boardScale'] = value;
    if (boards.length > 1) state.boardScalePinned = { ...state.boardScalePinned, [mode]: true };
  }

  // [점수판 여러 개일 때의 자동 배율과 이름 줄이기]
  // 점수판이 여러 개면 자리가 남아도 팀 이름은 짧은 이름으로 쓴다(1단계). 득점자가 늘 때 방송 중에 이름이 바뀌지 않게 한다.
  // 슬라이더로 직접 정하지 않았으면 모든 경기가 한 줄에 들어가는 가장 큰 배율(60%까지)을 쓴다. 60%에도 안 들어가면
  // 득점자 글자를 12px까지 작게, 득점자 이름까지 짧은 이름으로(2단계, 13px부터 12px까지)
  // 차례로 바꿔 보고, 그래도 안 되면 두 줄로 놓는다.
  // 두 줄도 같은 순서로 정하며, 배율이 줄마다 다르면 어색하므로 두 줄이 모두 들어가는 하나의 배율을 쓴다.
  // 두 줄의 마지막 단계도 60%에 안 들어가면 60%로 놓고 득점자 글자만 더 줄인다. 직접 정한 배율은 그대로 두고 이름과 줄 수만 정한다.
  const BOARD_SCALE_MIN = 60;
  const WATCH_BOARD_SCALE_MIN = 50; // 같이보기는 점수판 자리가 화면 폭의 80%쯤이라 조금 더 줄인다
  let fittedBoardScale = null;
  let boardFit = null;               // 지금 적용한 배치 { pct, level, minPx, rows }
  // 이름을 줄이는 단계. 0 설정대로(점수판 하나), 1 팀 이름을 짧게, 2 득점자 이름도 짧게. 화면 표시만 바꾸고 state는 그대로 둔다.
  var boardNameLevel = 0;
  /** 점수판이 지금 풀네임으로 보이는지. @param {'teamName'|'scorer'} category */
  window.isBoardNameLong = (category, board = currentBoard()) => {
    const long = getSetting(category) === 'long', choice = board.state.boardLongNames?.[category];
    if (boards.length < 2) return long;
    return choice ? choice === true : category === 'scorer' && boardNameLevel < 2 && long;
  };
  /**
   * 점수판별 이름 표시를 정한다. 필요한 폭이 달라지므로 배치를 새로 정한다.
   * @param {'teamName'|'scorer'} category
   * @param {true|'short'|false} choice 자리가 모자라도 풀네임, 항상 짧은 이름, 자동
   * @param {object[]} [targets] 바꿀 점수판
   */
  function setBoardLongName(category, choice, targets = [currentBoard()]) {
    const changed = targets.filter(board => (board.state.boardLongNames?.[category] || false) !== choice);
    if (boards.length < 2 || !changed.length) return;
    changed.forEach(({ state }) => { state.boardLongNames = { ...state.boardLongNames, [category]: choice }; });
    boardFit = null;
    forEachStagedBoard(() => { window.fsmBoardRender?.(); autoLayoutNotes(); });
    initBoardScale();
    persist();
    syncSwitchUi(category);
    window.syncBoardList?.();
    window.syncOtherMatches?.();
  }
  let boardScaleFitKey = '';
  let boardScaleFitQueued = false;
  let boardScaleTried = new Set();   // 같은 내용에서 이미 써 본 배치(배율, 줄 수, 이름 단계)
  let applyingBoardScale = false;
  let boardScaleFitCount = 0;        // 한 프레임 안에서 자동 배율을 다시 정한 횟수
  const BOARD_SCALE_FIT_LIMIT = 8;
  function isBoardScaleAuto() {
    // 같이보기의 점수판 크기는 직접 정해도 최댓값으로만 쓴다. 영상 자리 폭을 넘으면 옆의 명단에 가려진다.
    if (isWatchStage()) return boards.length > 1;
    return boards.length > 1 && !state.boardScalePinned?.[isBoardFullscreen() ? 'fullscreen' : 'windowed'];
  }
  /** 이 배율에서 줄마다 점수판과 득점자가 화면 폭에 들어가는지. 득점자는 점수판과 같은 비율로 줄이되 최소 크기를 지킨다. ratio는 반올림 여유다. */
  function boardRowsFit(rows, pct, ratio = 1, level = boardNameLevel, minPx = boardNoteMin) {
    return rows.every(row => {
      const available = availableNoteWidth(row, pct, level);
      return available > 0 && noteRowFits(noteNeedsAt(row, pct, level, minPx), available, ratio);
    });
  }
  /**
   * 점수판들을 놓을 배율, 이름 단계, 줄 수를 정한다. 위 순서대로 처음 들어가는 배치에서 가장 큰 배율을 고른다.
   * @returns {{pct: number, level: number, minPx: number, rows: number}}
   */
  function fitBoards() {
    const max = savedBoardScale();
    const staged = stagedBoards();
    if (staged.length < 2 || !boardStageWrap.clientWidth) return { pct: max, level: staged.length < 2 ? 0 : 1, minPx: NOTE_MIN_SCREEN_PX, rows: 1 };
    const min = isBoardScaleAuto() ? Math.min(max, isWatchStage() ? WATCH_BOARD_SCALE_MIN : BOARD_SCALE_MIN) : max;
    const half = Math.ceil(staged.length / 2);
    const plans = [[staged], [staged.slice(0, half), staged.slice(half)]]
      .flatMap(rows => [[1, NOTE_MIN_SCREEN_PX], [1, NOTE_TIGHT_SCREEN_PX], [2, NOTE_MIN_SCREEN_PX], [2, NOTE_TIGHT_SCREEN_PX]]
        .map(([level, minPx]) => ({ rows, level, minPx })));
    const fits = (plan, pct, ratio = 1) => boardRowsFit(plan.rows, pct, ratio, plan.level, plan.minPx);
    const found = plans.find(plan => fits(plan, min));
    const plan = found || plans.at(-1);
    let pct = found ? max : min;
    while (pct > min && !fits(plan, pct)) pct = Math.max(min, pct - 1);
    const next = { pct, level: plan.level, minPx: plan.minPx, rows: plan.rows.length };
    const current = boardFit;
    const key = JSON.stringify([min, max, boardStageWrap.clientWidth, state.noteFontSize, boards.map(board => board.state.boardLongNames),
      [...(document.fonts || [])].filter(face => face.status === 'loaded').length,
      staged.map(board => [boardWidthAt(board, 0), boardWidthAt(board, 1), board.noteNeedText, board.state.noteEnabled, board.state.manualMode])]);
    const sameContent = key === boardScaleFitKey && !!current;
    boardScaleFitKey = key;
    if (!sameContent) boardScaleTried = new Set();
    // 글자 폭은 배율에 따라 1px쯤 달라지고, 최소 크기 때문에 줄 묶음이 바뀌면 예상과도 다르다. 그 차이로 두 배치를 오가지 않게
    // 내용이 그대로이거나 배율만 조금 달라졌으면, 지금 배치가 거의 맞는 동안은 그대로 둔다.
    const applied = current && current.pct >= min && current.pct <= max
      && plans.find(item => item.rows.length === current.rows && item.level === current.level && item.minPx === current.minPx);
    if (applied && fits(applied, current.pct, .99)
      && (sameContent || (applied === plan && current.pct < max && !fits(plan, Math.min(max, current.pct + 2))))) return current;
    // 배치마다 폭 예상이 번갈아 바뀌어도, 같은 내용에서 써 본 배치로 돌아가지 않으므로 반드시 멈춘다.
    const id = fit => `${fit.pct}/${fit.level}/${fit.minPx}/${fit.rows}`;
    if (sameContent && id(next) !== id(current) && boardScaleTried.has(id(next))) return current;
    boardScaleTried.add(id(next));
    return next;
  }
  /** fitBoards가 정한 배치를 적용한다. 이름 단계가 바뀌면 모든 점수판의 이름과 폭을 먼저 다시 그린다. */
  function applyBoardFit(fit) {
    boardFit = fit;
    boardNoteMin = fit.minPx;
    fittedBoardScale = isBoardScaleAuto() ? fit.pct : null;
    const renamed = boardNameLevel !== fit.level;
    boardNameLevel = fit.level;
    applyBoardScale(getBoardScale(), renamed);
    if (renamed) ['teamName', 'scorer'].forEach(syncSwitchUi);
  }
  /** 득점자나 점수판 폭이 바뀐 뒤 배율과 이름 단계를 다시 정한다. 화면에 그려지기 전에 한 번만 실행한다. */
  function scheduleBoardScaleFit() {
    if (boardScaleFitQueued || boards.length < 2) return;
    boardScaleFitQueued = true;
    queueMicrotask(() => {
      boardScaleFitQueued = false;
      if (applyingBoardScale || boards.length < 2 || window.fsmScaleDrag) return;
      const next = fitBoards();
      if (boardFit && next.pct === boardFit.pct && next.level === boardFit.level && next.minPx === boardFit.minPx) { boardFit = next; return; }
      // 점수판 폭도 배율에 따라 1px쯤 달라진다. 그래서 두 배율을 오가더라도 화면을 멈추지 않고 이 프레임에서는 그친다.
      if (boardScaleFitCount++ >= BOARD_SCALE_FIT_LIMIT) return;
      if (boardScaleFitCount === 1) requestAnimationFrame(() => { boardScaleFitCount = 0; });
      applyBoardFit(next);
    });
  }
  /** 배율 초기화. 기본 배율로 돌리고, 점수판이 여러 개면 직접 켠 풀네임도 풀어 한 줄에 들어가는 가장 큰 배율로 맞춘다. */
  window.resetBoardScale = () => {
    ['teamName', 'scorer'].forEach(category => setBoardLongName(category, false, boards));
    setBoardScaleValue(getBoardScaleDefault());
    state.boardScalePinned = { ...state.boardScalePinned, [isBoardFullscreen() ? 'fullscreen' : 'windowed']: false };
    fittedBoardScale = null;
    boardFit = null;
    initBoardScale();
  };
  function syncBoardFullscreenScale() {
    if (boardFullscreenApplied === isBoardFullscreen()) return;
    initBoardScale();
    forEachStagedBoard(autoLayoutNotes);
  }

  // 터치 기기 전술판 배치(js/tactics/tactics.js: tacticsApplyTouchLayout)에서 점수판을 작게 줄이는 비율.
  // 사용자가 정한 배율의 70%까지만 쓰고, 좁은 세로 화면에서는 점수판이 화면 폭 안에 들어오도록 더 줄인다.
  const TOUCH_BOARD_SHRINK = 0.7;
  /** 보드 미리보기를 pct% 배율로 scale 변환하고, 래퍼 높이도 실제 렌더 크기에 맞게 조정 */
  function boardScaleFactor(pct){
    let s = pct / 100;
    if (document.body.classList.contains('tactics-active') && document.body.classList.contains('td-touch-board')) {
      const boardW = Math.max(0, ...stagedBoards().map(({ root }) => boardPartIn(root, 'board')?.offsetWidth || 0));
      const avail = document.body.clientWidth - 24;
      s = Math.min(s * TOUCH_BOARD_SHRINK, boardW > 0 ? avail / boardW : s);
    }
    return s;
  }
  /**
   * [점수판 메뉴 레이어]
   * 점수판 배율을 드래그하는 동안에도 메뉴가 함께 래스터화되지 않도록 득점자 표시 설정,
   * 점수판 배율·합계 점수, 승부차기 메뉴를 body의 별도 레이어로 옮기고 기준 요소 아래에 놓는다.
   * 메뉴는 운영자 조작용이라 팀 이름·로고 메뉴처럼 점수판 배율과 무관하게 글자·버튼 크기를 고정한다.
   * place()는 기준 요소(anchor)의 배율 적용 전 CSS px 좌표로 { anchor, x, y, width?, stretch?, align? }를 돌려준다.
   * width가 있으면 [x, x+width] 칸 가운데 아래에 100% 배율 기준 width 폭으로 놓는다.
   * stretch=true(승부차기 메뉴처럼 버튼 열을 점수판 칸과 맞춰야 하는 메뉴)만 점수판이 100%보다 크면
   * 칸의 화면 폭까지 늘리고, 늘린 비율을 --board-menu-fit으로 넘겨 가운데 열 폭도 같은 비율을 쓰게 한다.
   * width가 없으면 내용 폭을 쓰고, align='right'면 x가 메뉴 오른쪽 끝이다.
   */
  const boardFloatingMenus = new Map();
  function boardMenuLayer() {
    let layer = document.getElementById('boardMenuLayer');
    if (!layer) {
      layer = document.createElement('div');
      layer.id = 'boardMenuLayer';
      document.body.append(layer);
    }
    return layer;
  }
  /** 메뉴를 점수판 메뉴 레이어로 옮기고 place() 기준 위치에 맞춘다. 메뉴를 DOM에서 빼면 자동 해제된다. */
  window.floatBoardMenu = (menu, place) => {
    if (menu.parentElement !== boardMenuLayer()) boardMenuLayer().append(menu);
    boardFloatingMenus.set(menu, place);
    syncBoardFloatingMenus();
  };
  /** 열린 점수판 메뉴의 위치·폭을 기준 요소의 현재 화면 배치에 맞추고 화면 밖으로 넘치지 않게 한다. */
  function syncBoardFloatingMenus() {
    // 배율 슬라이더를 끄는 동안 조작 중인 메뉴는 화면의 같은 자리·크기를 유지한다.
    if (window.fsmScaleDrag) return;
    for (const [menu, place] of boardFloatingMenus) {
      if (!menu.isConnected) { boardFloatingMenus.delete(menu); continue; }
      if (menu.hidden) continue;
      const { anchor, x = 0, y = 0, width, stretch = false, align = 'left' } = place();
      if (!anchor?.isConnected || !anchor.offsetWidth) continue;
      const bounds = getDisplayLayoutRect(anchor);
      const scale = bounds.width / anchor.offsetWidth || 1;
      const fit = stretch ? Math.max(scale, 1) : 1;
      menu.style.setProperty('--board-menu-fit', String(fit));
      menu.style.width = width == null ? '' : `${width * fit}px`;
      const menuWidth = menu.offsetWidth;
      let left = width == null
        ? bounds.left + x * scale - (align === 'right' ? menuWidth : 0)
        : bounds.left + (x + width / 2) * scale - menuWidth / 2;
      left = Math.max(8, Math.min(left, document.body.clientWidth - 8 - menuWidth));
      menu.style.left = `${left}px`;
      menu.style.top = `${bounds.top + y * scale}px`;
    }
  }
  window.syncBoardFloatingMenus = syncBoardFloatingMenus;
  // 테마 전환 애니메이션처럼 점수판 크기가 바뀌는 동안 열린 메뉴가 따라간다.
  const boardMenuObserver = window.ResizeObserver ? new ResizeObserver(syncBoardFloatingMenus) : null;
  // 배율 변경은 transform 전환(.2s)이라 크기 감지가 없으므로 전환이 끝난 뒤 맞춘다.
  boardStageWrap?.addEventListener('transitionend', event => {
    if (event.target.parentElement === boardStageWrap) syncBoardFloatingMenus();
  });

  let appliedBoardScale = 1;
  /** 한 줄에 놓인 점수판 단위(득점자 박스 포함) 사이 간격(화면 배율 적용 전 px). */
  const BOARD_ROW_GAP = 24;

  /**
   * 점수판 단위를 한 줄에 둘지 두 줄로 나눌지 정한다(최대 두 줄, 배율은 줄이지 않음).
   * 두 줄이면 순서를 지키고 윗줄에 절반(올림)을 둔다. 그렇게 해서 한 줄이 넘치면 다른 나누기 중 들어가는 것을,
   * 모두 넘치면 가장 긴 줄이 짧은 것을 쓴다. 항상 가장 긴 줄이 짧은 것을 고르면 득점자 이름이 바뀔 때마다
   * 2+1과 1+2를 오갈 수 있다.
   * @param {number[]} widths 점수판 단위 폭
   * @param {number} gap 사이 간격
   * @param {number} limit 한 줄에 쓸 수 있는 폭
   * @returns {number} 윗줄에 둘 점수판 수. widths.length면 한 줄
   */
  function firstBoardRowCount(widths, gap, limit){
    const rowWidth = list => list.reduce((sum, width) => sum + width, 0) + gap * Math.max(0, list.length - 1);
    const count = widths.length;
    if (count < 2 || rowWidth(widths) <= limit) return count;
    const half = Math.ceil(count / 2);
    const splits = Array.from({ length: count - 1 }, (_, index) => index + 1)
      .sort((a, b) => Math.abs(a - half) - Math.abs(b - half) || b - a);
    const widest = split => Math.max(rowWidth(widths.slice(0, split)), rowWidth(widths.slice(split)));
    return splits.find(split => widest(split) <= limit)
      ?? splits.reduce((best, split) => (widest(split) < widest(best) ? split : best));
  }

  /**
   * 점수판 단위의 자연 높이(배율 적용 전). 시계 편집기와 득점자 편집창은 아래 패널 위에 겹쳐 띄우는 것이라
   * 잠깐 숨기고 잰다. 안 그러면 편집창을 열 때마다 아래 패널이 밀려난다.
   * 합계 점수·승부차기·득점자 표시 설정 메뉴는 점수판 메뉴 레이어(#boardMenuLayer)에 있어 측정 대상이 아니다.
   */
  function boardNaturalHeight(root){
    const quickMenus = [...root.querySelectorAll('.clock-editor.active, .note-inline-editor')];
    quickMenus.forEach(menu => { menu.style.display = 'none'; });
    const height = root.scrollHeight;
    quickMenus.forEach(menu => { menu.style.display = ''; });
    return height;
  }

  /** 줄마다 가장 높은 점수판의 화면 높이. 줄 번호는 syncBoardPosition이 root.dataset.boardRow에 적는다. */
  function boardRowHeights(){
    const rows = [0];
    stagedBoards().forEach(({ root }) => {
      const row = Number(root.dataset.boardRow || 0);
      rows[row] = Math.max(rows[row] || 0, boardNaturalHeight(root) * appliedBoardScale);
    });
    return rows;
  }

  /**
   * 보드의 자연 높이에 마지막으로 적용한 배율을 곱해 래퍼의 높이를 동기화한다.
   * 빠른 입력 메뉴와 득점자 편집창은 본문 위에 겹쳐 표시되므로 측정 중 잠시 숨긴다.
   * 메뉴를 scrollHeight에 포함하면 메뉴를 열기만 해도 아래 패널이 밀려난다.
   * 높이가 같으면 인라인 스타일을 다시 쓰지 않는다. 배율·슬라이더·위치 전체를
   * 재적용하지 않으므로 ResizeObserver에서 애니메이션의 중간 높이를 반영할 때도 사용한다.
   *
   * @returns {void} boardStageWrap.style.height를 필요할 때만 변경한다.
   */
  function syncBoardStageHeight(){
    // 두 뷰 모두 드래그 중에는 주변 패널을 고정하고 종료 시 최종 높이를 적용한다.
    if (window.fsmScaleDrag) return;
    // wrap 높이를 실제 축소 높이에 맞게 조정. 두 줄이면 줄 높이를 더한다.
    const rowHeights = boardRowHeights();
    const height = rowHeights.reduce((sum, rowHeight) => sum + rowHeight, 0) + 'px';
    // 카메라 뷰 피치의 기본 크기는 점수판이 한 줄일 때를 기준으로 한다(lineup-resize.js _lineupOneRowHeight).
    boardStageWrap.dataset.extraRowsHeight = rowHeights.slice(1).reduce((sum, rowHeight) => sum + rowHeight, 0);
    if (boardStageWrap.style.height !== height) {
      boardStageWrap.style.height = height;
      // 피치가 이미 고정 높이이면 부모가 커져도 자체 ResizeObserver는 울리지 않는다.
      // 카메라 뷰의 기존 저장 비율 계산을 다시 실행해 줄었던 높이도 복원한다.
      if (document.getElementById('page-main-big')?.classList.contains('active')) {
        window.scheduleLineupViewportFit?.();
      }
    }
  }
  let boardScaleInputFrame = null;
  /**
   * 사용자가 선택한 백분율 배율에 터치 전술판의 화면 폭 제한을 반영한다.
   * 실제 변환 배율을 저장한 뒤 보드 transform, 래퍼 높이, 슬라이더와 표시값을 맞춘다.
   * 이어 좌우·중앙 배치와 테마별 경계 픽셀 보정을 수행한다.
   * 단순 높이 변화는 이 함수 대신 syncBoardStageHeight를 사용해 전체 보정을 반복하지 않는다.
   *
   * @param {number} pct 사용자가 선택한 백분율 배율.
   * @returns {void} 미리보기 배치 및 배율 컨트롤을 갱신한다.
   */
  /** @param {number} pct 배율(%) @param {boolean} [rerender] 이름 길이처럼 점수판 내용도 바뀌어 모든 점수판을 다시 그려야 하는지 */
  function applyBoardScale(pct, rerender = false){
    // 종료·초기화 시 남은 미리보기가 최종 배율을 다시 덮어쓰지 않게 한다.
    if (boardScaleInputFrame !== null) {
      cancelAnimationFrame(boardScaleInputFrame);
      boardScaleInputFrame = null;
    }
    const s = boardScaleFactor(pct);
    appliedBoardScale = s;
    // 드래그 중에는 기존 배치를 확대하고, 놓으면 글자와 이미지의 실제 배치 크기를 바꾼다.
    // 확대의 기준은 드래그를 시작할 때의 zoom 그대로다. zoom을 바꾸면 모든 점수판의 글자를 다시 재느라 시작할 때 멈춘다.
    const preview = Boolean(window.fsmScaleDrag);
    const staged = stagedBoards();
    const resized = staged.filter(({ root }) => {
      root.style.transition = 'none';
      // 브라우저는 zoom을 소수 여섯 자리로 저장한다. 그대로 비교하면 0.5599999 같은 배율(터치 전술판)이 매번 바뀐 것으로
      // 보여 교체 장수가 있을 때 fsmBoardRender와 서로 끝없이 부른다.
      const current = Number(root.style.zoom || 1), zoom = preview ? current : s;
      const transform = preview ? `scale(${s / current})` : '';
      const layoutChanged = Math.abs(current - zoom) > 1e-5;
      if (layoutChanged) {
        root.style.zoom = String(zoom);
        root.style.translate = '';
        root.dataset.positionShift = '0';
        root.dataset.positionShiftY = '0';
        root.dataset.rowShiftY = '0';
      }
      if (root.style.transform !== transform) root.style.transform = transform;
      return layoutChanged;
    });
    const outermost = !applyingBoardScale;
    applyingBoardScale = true;
    // 점수판이 여러 개면 아래에서 모두 새 배율이 된 뒤 득점자를 한 번에 맞추므로, 하나씩 그리는 동안에는 건너뛴다.
    noteLayoutPaused = !preview && staged.length > 1;
    try { (rerender ? staged : resized).forEach(item => withBoard(item, () => {
      const board = currentFsmBoard();
      if (board) positionNoteSides(board, board.querySelector('.scoreboard-main'));
      // 글자가 새 배율의 실제 크기로 다시 그려지므로 시계 숫자와 팀 이름의 세로 가운데도 다시 맞춘다.
      if (board?.classList.contains('fsm-board')) { window.syncFsmTimerInk?.(board); window.syncFsmNameInk?.(board); }
      // 교체 장수 점은 점수판 배율 x 화면 배율의 화면 픽셀 정수로 크기를 맞추므로 배율이 바뀌면 다시 계산한다.
      // 그대로 두면 4.5px처럼 소수 크기가 돼 같은 기둥 안에서 점마다 4px/5px로 다르게 그려진다.
      if (rerender || board?.classList.contains('fsm-board') && window.fsmSubsVisible?.()) window.fsmBoardRender?.();
    })); } finally { noteLayoutPaused = false; if (outermost) applyingBoardScale = false; }
    syncBoardStageHeight();
    if(boardScaleLabel) boardScaleLabel.textContent = pct;
    if(boardScaleRange) boardScaleRange.value = pct;
    document.querySelectorAll('.fsm-scale-control').forEach(control => {
      control.querySelector('input').value = pct;
      control.querySelector('output').textContent = `${pct}%`;
    });
    // 배율이 바뀌면 한 줄에 놓을 수 있는지와 득점자가 나눠 쓸 폭도 바뀐다. 한 점수판만 다시 맞추면 글자 크기가 어긋난다.
    if (!preview && staged.length > 1) autoLayoutStagedNotes();
    syncBoardPosition();
    syncBoundaryPixelGrids();
  }

  /** 실제 화면 픽셀에 경계를 맞추는 테마(벨라루스, 엑스트라클라사)를 쓰는 모든 점수판을 다시 맞춘다. */
  function syncBoundaryPixelGrids() {
    forEachStagedBoard(() => {
      window.syncBelarusBoundaryPixelGrid?.();
      window.syncEkstraklasaBoundaryPixelGrid?.();
    });
  }

  /**
   * 득점자 박스와 배율을 포함한 실제 표시 영역을 기준으로 점수판을 배치한다.
   * 점수판이 여러 개면 줄을 정하고(firstBoardRowCount) 줄마다 왼쪽부터 붙인 뒤, 점수판 하나일 때와 같은 계산으로
   * 그 줄 전체를 위치 설정(왼쪽/가운데/오른쪽)에 맞춰 옮긴다. 크기는 바꾸지 않아 크기 감지가 반복되지 않는다.
   */
  function syncBoardPosition() {
    const wrap = boardStageWrap;
    const units = stagedBoards().map(({ root }) => ({ stage: root, board: boardPartIn(root, 'board') }))
      .filter(unit => unit.board?.offsetWidth);
    if (!wrap || !units.length) return;
    const position = ['left', 'right'].includes(state.boardPosition) ? state.boardPosition : 'center';
    if (document.body.dataset.boardPosition !== position) {
      // 닫힌 메뉴가 반대편으로 옮겨질 때 화면을 가로질러 미끄러지지 않도록 이번 변경만 전환 효과를 끕니다.
      const nav = $('sidebarNav');
      if (nav) nav.style.transition = 'none';
      document.body.dataset.boardPosition = position;
      if (nav) { void nav.offsetWidth; nav.style.transition = ''; }
    }
    const bounds = wrap.getBoundingClientRect();
    const surfaceScale = bounds.width / wrap.offsetWidth || 1;
    const dpr = window.devicePixelRatio || 1;
    // 1. 이미 옮긴 거리를 뺀 자리에서 점수판과 보이는 득점자 박스의 좌우 끝을 잰다.
    units.forEach(unit => {
      const { stage, board } = unit;
      const previous = unit.previous = Number(stage.dataset.positionShift || 0) * surfaceScale;
      const notes = ['homeNoteSide', 'awayNoteSide'].map(part => boardPartIn(stage, part)).filter(node =>
        node && node.offsetWidth && getComputedStyle(node).display !== 'none');
      const boxes = [board, ...notes].map(node => node.getBoundingClientRect());
      unit.left = boxes[0].left - previous;
      unit.right = boxes[0].right - previous;
      unit.min = Math.min(...boxes.map(box => box.left - previous));
      unit.max = Math.max(...boxes.map(box => box.right - previous));
      unit.offset = 0;
    });
    // 2. 줄을 나누고 줄 안에서 왼쪽부터 간격을 두고 붙인다. 점수판이 하나면 offset은 0이다.
    const multiple = units.length > 1;
    const gap = BOARD_ROW_GAP * surfaceScale;
    const first = firstBoardRowCount(units.map(unit => unit.max - unit.min), gap, bounds.width - 16 * surfaceScale);
    const rows = [units.slice(0, first), units.slice(first)].filter(row => row.length);
    let rowsChanged = false;
    rows.forEach((row, index) => {
      let cursor = 0;
      row.forEach(unit => {
        if (multiple) {
          unit.offset = cursor - unit.min;
          cursor += unit.max - unit.min + gap;
        }
        if (unit.stage.dataset.boardRow !== String(index)) {
          unit.stage.dataset.boardRow = index;
          rowsChanged = true;
        }
      });
    });
    if (rowsChanged) syncBoardStageHeight();
    const rowHeights = multiple ? boardRowHeights() : [0];
    // 3. 줄마다 위치 설정에 맞추고, 득점자 박스가 화면 밖으로 나가지 않게 민다.
    rows.forEach((row, index) => {
      const left = row[0].left + row[0].offset, right = row.at(-1).right + row.at(-1).offset;
      const min = Math.min(...row.map(unit => unit.min + unit.offset));
      const max = Math.max(...row.map(unit => unit.max + unit.offset));
      let rowShift = position === 'left' ? bounds.left + 16 - left
        : position === 'right' ? bounds.right - 16 - right
        // 한 줄이면 득점자까지 합친 묶음을 가운데에 둬 양 끝 여백을 같게 한다. 두 줄이면 득점자에 따라 위아래 줄이 어긋나지 않게 점수판끼리 가운데를 맞춘다.
        : !multiple ? 0 : (bounds.left + bounds.right - (rows.length > 1 ? left + right : min + max)) / 2;
      const lower = bounds.left + 8 - min, upper = bounds.right - 8 - max;
      rowShift = lower <= upper ? Math.max(lower, Math.min(upper, rowShift)) : (lower + upper) / 2;
      const rowTop = rowHeights.slice(0, index).reduce((sum, height) => sum + height, 0);
      // 줄 위치도 화면 픽셀 단위로 옮겨 boardPixelSnapShiftY의 세로 맞춤이 줄마다 달라지지 않게 한다.
      const rowShiftY = Math.round(rowTop * surfaceScale * dpr) / dpr / surfaceScale;
      row.forEach(unit => {
        const { stage, board, previous } = unit;
        // 이동으로 로고 경계의 픽셀 정렬이 달라지지 않도록 화면 픽셀 단위로 옮깁니다.
        const shift = Math.round((unit.offset + rowShift) * dpr) / dpr;
        if (Math.abs(shift - previous) > .5 || Math.abs(rowShiftY - Number(stage.dataset.rowShiftY || 0)) > .5) {
          pendingPositionFlash.add(stage);
          requestAnimationFrame(() => pendingPositionFlash.delete(stage));
          if (stage.querySelector('.flash-update')) {
            stage.querySelectorAll('.flash-update').forEach(node => node.classList.remove('flash-update'));
            flashElement(stage);
          }
        }
        stage.dataset.positionShift = shift / surfaceScale;
        const shiftY = boardPixelSnapShiftY(stage, board, surfaceScale) + rowShiftY;
        stage.dataset.rowShiftY = rowShiftY;
        const zoom = Number(stage.style.zoom || 1);
        stage.style.translate = `${shift / surfaceScale / zoom}px ${shiftY / zoom}px`;
      });
    });
    window.syncScoreboardMenuPosition?.();
    syncBoardFloatingMenus();
    window.syncBoardEditMarks?.();
  }

  // 띠 위아래 경계의 가로선을 화면 픽셀에 맞출 테마와 그 선의 굵기(CSS px, 배율 적용 전).
  // 1px 흰 테두리처럼 얇은 가로선이 띠 경계에 붙은 테마만 대상이다.
  const BOARD_PIXEL_SNAP_Y_THEMES = { belgian: 1 };
  /**
   * 점수판 띠(.scoreboard-main)의 위·아래 경계선이 화면 픽셀에 최대한 걸치도록 미리보기 영역을 세로로 미세 이동할 값을 구한다.
   * Chrome은 배율 변환 전에 테두리 위치와 굵기를 CSS 정수 px로 반올림하므로, 75%에서 띠 위쪽이 y=31.5처럼
   * 반 픽셀에 걸리면 1px 테두리(화면 0.75px)가 두 행에 나뉘어 위쪽만 얇고 흐리게 보였다(2026-10-17, 벨기에).
   * 테마 CSS 값으로는 맞출 수 없어(정수 px로 반올림됨) 반올림되지 않는 translate로 옮긴다.
   * 띠 높이 x 배율이 화면 정수 px가 아니면(80% 등) 두 선을 동시에 맞출 수 없으므로, 각 선이 한 화면 행에
   * 칠해지는 비율 중 작은 쪽이 가장 커지는 이동량을 1/16 화면 px 단위로 찾는다(같으면 이동이 작은 쪽).
   * 이동량은 화면 1px 미만이다.
   *
   * @param {HTMLElement} stage 미리보기 영역(#boardStageInner).
   * @param {HTMLElement} board 점수판 요소.
   * @param {number} surfaceScale 바깥 영역 배율(stage translate는 이 배율 적용 전 단위).
   * @returns {number} stage translate의 세로 값(px). 대상 테마가 아니면 0.
   */
  function boardPixelSnapShiftY(stage, board, surfaceScale) {
    const previous = Number(stage.dataset.positionShiftY || 0);
    const lineWidth = BOARD_PIXEL_SNAP_Y_THEMES[board.dataset.fsmTheme];
    const main = lineWidth ? board.querySelector('.scoreboard-main') : null;
    let shiftY = 0;
    if (main && main.offsetHeight) {
      const dpr = window.devicePixelRatio || 1;
      const rect = main.getBoundingClientRect();
      // 화면 픽셀 단위 좌표. 선 굵기는 배율 변환 후 화면 px로 환산한다.
      const top = (rect.top - previous * surfaceScale) * dpr;
      const bottom = top + rect.height * dpr;
      const line = Math.min(1, lineWidth * rect.height / main.offsetHeight * dpr);
      /** [start, start+line] 구간이 가장 많이 걸친 화면 행에 칠해지는 비율. */
      const rowCoverage = start => {
        const edge = Math.floor(start) + 1;
        return start + line <= edge ? line : Math.max(edge - start, start + line - edge);
      };
      let best = 0, bestScore = -1;
      for (let step = -7; step <= 8; step++) {
        const delta = step / 16;
        const score = Math.min(rowCoverage(top + delta), rowCoverage(bottom + delta - line));
        if (score > bestScore + 1e-6 || (Math.abs(score - bestScore) <= 1e-6 && Math.abs(delta) < Math.abs(best))) {
          best = delta; bestScore = score;
        }
      }
      shiftY = best / dpr / surfaceScale;
    }
    stage.dataset.positionShiftY = shiftY;
    return shiftY;
  }
  /** 설정 창 패널/스탯 탭의 점수판 위치 버튼을 현재 값으로 표시한다. */
  function syncBoardPositionButtons() {
    const position = state.boardPosition || 'center';
    if ($('boardPosition')) $('boardPosition').value = position;
    document.querySelectorAll('[data-board-position-value]').forEach(btn => {
      const active = btn.dataset.boardPositionValue === position;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }
  /** 테마 메뉴 선택 상자와 설정 창 버튼이 같은 점수판 위치 상태를 바꿉니다. */
  function setBoardPosition(value) {
    state.boardPosition = value;
    syncBoardPositionButtons();
    syncBoardPosition();
    persist();
  }
  $('boardPosition')?.addEventListener('change', event => setBoardPosition(event.target.value));
  document.querySelectorAll('[data-board-position-value]').forEach(btn => {
    btn.addEventListener('click', () => setBoardPosition(btn.dataset.boardPositionValue));
  });
  let noteResizeFrame = null;
  let wasWatching = false;
  document.addEventListener('page:activated', e => {
    const watching = e.detail?.page ? e.detail.page === 'watch' : document.body.classList.contains('watch-active');
    // 숨긴 보드에서 폴링한 경우 팀명 폭이 0 기준으로 계산된다. 복귀한 화면에서 보드와 득점자를 함께 복원한다.
    if (wasWatching && !watching) requestAnimationFrame(() => {
      if (document.body.classList.contains('watch-active')) return;
      forEachStagedBoard(() => {
        render();
        if (typeof fsmBoardRender === 'function') fsmBoardRender();
        autoLayoutNotes();
      });
    });
    wasWatching = watching;
  });
  window.addEventListener('resize', () => {
    if (noteResizeFrame !== null) return;
    noteResizeFrame = requestAnimationFrame(() => {
      noteResizeFrame = null;
      forEachStagedBoard(autoLayoutNotes);
    });
  });

  /** restore() 후 state.boardScale 값으로 초기 배율을 적용 (DOM 렌더 후 requestAnimationFrame에서 호출) */
  function initBoardScale(){
    // applyBoardScale이 점수판을 다시 그리는 중이면(fsmBoardRender) 배율은 바깥 호출이 마저 적용한다.
    // 여기서 자동 배율을 다시 정하면 점수판끼리 서로를 끝없이 다시 그려 화면이 멈춘다.
    if (applyingBoardScale) return;
    if (boardFullscreenApplied !== isBoardFullscreen()) boardFit = null;
    boardFullscreenApplied = isBoardFullscreen();
    applyBoardFit(fitBoards());
  }
  // 터치 기기 전술판 배치 전환/탭 이동/화면 회전 시 점수판 배율을 다시 계산하도록 노출
  window.reapplyBoardScale = () => initBoardScale();
  document.addEventListener('fullscreenchange', syncBoardFullscreenScale);
  boardFullscreenMedia.addEventListener('change', syncBoardFullscreenScale);
  window.addEventListener('resize', syncBoardFullscreenScale);

  const boardStageObserver = window.ResizeObserver ? new ResizeObserver(entries => {
      if (!entries.some(entry => entry.contentRect.height > 0)) return;
      // 높이 전환은 배율 변경이 아니다. 브라우저가 배치를 계산한 직후 높이만
      // 반영해 다음 프레임의 전체 배율 재적용과 한 프레임 지연을 피한다.
      syncBoardStageHeight();
      // 전환 중 득점자와 팀 영역의 폭도 바뀔 수 있어 기존 위치·픽셀 보정은 유지한다.
      syncBoardPosition();
      syncBoundaryPixelGrids();
  }) : null;
  // 전환 애니메이션 중에는 득점자 위치만 따라가고 끝난 뒤 한 번 피팅한다(autoLayoutNotesOnResize).
  const boardNoteObserver = window.ResizeObserver ? new ResizeObserver(entries => {
    // 같이보기로 전환하면 점수판 자체는 그대로여도 득점자를 배치할 전체 폭이 바뀐다.
    const all = entries.some(entry => entry.target === boardStageWrap);
    if (window.fsmScaleDrag?.stageWidth) { if (all) previewBoardScale(); return; }
    const changed = all ? stagedBoards() : new Set(entries.map(entry => boardOfNode(entry.target)));
    changed.forEach(board => runForBoard(board, autoLayoutNotesOnResize));
  }) : null;

  /** 점수판 하나의 크기 변화를 스테이지 배치·득점자·메뉴 위치에 연결한다. 관찰자는 모든 점수판이 같이 쓴다. */
  function watchBoardLayout({ root }) {
    const board = boardPartIn(root, 'board');
    if (!board || !boardStageObserver) return;
    boardMenuObserver.observe(board);
    boardStageObserver.observe(root);
    boardNoteObserver.observe(board);
    board.querySelectorAll('.scoreboard-main, .scoreboard-timer, .time, .extra-time')
      .forEach(node => boardNoteObserver.observe(node));
  }
  /** 지운 점수판의 크기 감지를 뗀다. 되돌리면 watchBoardLayout이 다시 붙인다. */
  function unwatchBoardLayout({ root }) {
    if (!boardStageObserver) return;
    boardStageObserver.unobserve(root);
    [root, ...root.querySelectorAll('*')].forEach(node => { boardMenuObserver.unobserve(node); boardNoteObserver.unobserve(node); });
  }
  /** 점수판이 2개 이상이면 줄 배치용 CSS를 켠다. 하나면 기존 화면과 같은 규칙을 쓴다. */
  function syncBoardStageMode() {
    boardStageWrap?.classList.toggle('is-multi', stagedBoards().length > 1);
  }
  let boardRelayoutFrame = null;
  /** 보이는 점수판 수가 바뀐 뒤 배율, 줄, 득점자 폭을 다음 프레임에 한 번 다시 맞춘다. */
  function relayoutBoards() {
    syncBoardStageMode();
    // 하나로 돌아오면 다음에 점수판을 추가할 때 다시 자동 배율부터 시작한다.
    if (boards.length < 2) {
      state.boardScalePinned = { windowed: false, fullscreen: false };
      state.boardLongNames = { teamName: false, scorer: false };
    }
    if (boardRelayoutFrame !== null) return;
    boardRelayoutFrame = requestAnimationFrame(() => {
      boardRelayoutFrame = null;
      initBoardScale();
      forEachStagedBoard(autoLayoutNotes);
    });
  }
  /** 새 점수판이 준비된 프레임에 바로 배치한다. 다음 프레임까지 미루면 배율 없는 크기가 한 번 보인다(fsm-board.js revealNewBoard). */
  window.relayoutBoardsNow = () => {
    if (boardRelayoutFrame !== null) { cancelAnimationFrame(boardRelayoutFrame); boardRelayoutFrame = null; }
    syncBoardStageMode();
    initBoardScale();
    forEachStagedBoard(autoLayoutNotes);
  };
  document.addEventListener('boards:change', event => {
    const { added, removed } = event.detail || {};
    if (removed) unwatchBoardLayout(removed);
    if (added) watchBoardLayout(added);
    relayoutBoards();
  });

  // [이벤트 등록] 배율 슬라이더 및 리셋 버튼
  /** 드래그 입력이 몰려도 프레임마다 최신 배율만 미리보기로 반영한다. */
  function previewBoardScale() {
    if (boardScaleInputFrame !== null) return;
    boardScaleInputFrame = requestAnimationFrame(() => {
      boardScaleInputFrame = null;
      applyBoardScale(getBoardScale());
    });
  }
  boardScaleRange?.addEventListener('input', e=>{
    setBoardScaleValue(Number(e.target.value));
    if (window.fsmScaleDrag) previewBoardScale();
    else applyBoardScale(getBoardScale());
  });
  /**
   * 같이보기 경계를 끄는 동안 점수판 여러 개를 줄어든 폭만큼 미리 줄여 보여 준다. 폭이 바뀔 때마다 줄 수와 득점자를 다시 맞추면
   * 화면이 끊긴다. 놓으면 finishScoreboardScaleDrag가 한 번 맞춘다.
   */
  window.startBoardStageResize = () => {
    if (stagedBoards().length < 2 || !boardStageWrap.clientWidth) return;
    startScoreboardScaleDrag(null);
    window.fsmScaleDrag.stageWidth = boardStageWrap.clientWidth;
  };
  /** 같이보기 점수판 크기를 드래그하는 동안의 미리보기. 저장은 finishScoreboardScaleDrag(fsm-board.js)가 한다. */
  window.previewWatchBoardScale = value => {
    window.fsmScaleDrag.watchScale = value;
    previewBoardScale();
  };
  boardScaleRange?.addEventListener('change', () => persist());

  $('boardScaleReset')?.addEventListener('click', ()=>{
    resetBoardScale();
    persist();
  });

  // [이벤트 등록] 로고 배율 및 위치 오프셋 컨트롤
  $('homeLogoScale')?.addEventListener('input', e=>{ state.homeLogoScale=Math.min(5,Math.max(0.2,Number(e.target.value)||1)); render(); persist(); });
  $('awayLogoScale')?.addEventListener('input', e=>{ state.awayLogoScale=Math.min(5,Math.max(0.2,Number(e.target.value)||1)); render(); persist(); });
  $('homeLogoX')?.addEventListener('input', e=>{ state.homeLogoX=Number(e.target.value)||0; render(); persist(); });
  $('homeLogoY')?.addEventListener('input', e=>{ state.homeLogoY=Number(e.target.value)||0; render(); persist(); });
  $('awayLogoX')?.addEventListener('input', e=>{ state.awayLogoX=Number(e.target.value)||0; render(); persist(); });
  $('awayLogoY')?.addEventListener('input', e=>{ state.awayLogoY=Number(e.target.value)||0; render(); persist(); });
  el.homeOffsetReset?.addEventListener('click', ()=>{ state.homeLogoX=0; state.homeLogoY=0; render(); persist(); });
  el.awayOffsetReset?.addEventListener('click', ()=>{ state.awayLogoX=0; state.awayLogoY=0; render(); persist(); });

  // [이벤트 등록] 전/후반 선택, 타이머 시작/정지/리셋 및 시작 시각 설정
  document.getElementById('manualPsoMode')?.addEventListener('change', e => {
    state.psoModeForced = e.target.checked;
    state.psoModeFixtureId = e.target.checked ? String(_lastFixtureData?.matchInfo?.fixtureId ?? '') : null;
    if (e.target.checked) state.manualPsoPreviousHalf = state.half === 'PK' ? '2' : state.half;
    setMatchHalf(e.target.checked ? 'PK' : (state.manualPsoPreviousHalf || '2'));
    render();
    persist();
  });
  el.startPause?.addEventListener('click', ()=>{
    if (typeof window.toggleClockRunning === 'function') window.toggleClockRunning();
    else state.running = !state.running;
    render();
    persist();
  });
  el.resetTime?.addEventListener('click', ()=>{
    if (typeof window.setClockSeconds === 'function') window.setClockSeconds(0);
    else {
      state.seconds = 0;
      state.running = false;
      el.clock.textContent = '00:00';
    }
    render();
    persist();
  });
  el.secPerTick?.addEventListener('input', e=>{
    if (state.running && typeof window.syncRunningClockToNow === 'function') window.syncRunningClockToNow();
    state.secPerTick = Math.max(0.1, Number(e.target.value) || 1);
    render();
    persist();
  });
  el.applyStartAt?.addEventListener('click', ()=>{
    const sec = parseStartTime(el.startAt?.value);
    if(sec==null){ alert('형식은 mm:ss입니다. 예: 45:00'); return; }
    if (typeof window.setClockSeconds === 'function') window.setClockSeconds(sec);
    else {
      state.running = false;
      state.seconds = sec;
      refreshClockText();
    }
    render();
    persist();
  });
  el.quick45?.addEventListener('click', ()=>{ el.startAt.value='45:00'; el.applyStartAt.click(); });
  el.quick90?.addEventListener('click', ()=>{ el.startAt.value='90:00'; el.applyStartAt.click(); });

  // [이벤트 등록] 추가 시간 표시/숨김 및 값 조정
  /**
   * 추가시간 분 수동 설정. 0 미만은 클램프, 0보다 크면 자동 표시 ON.
   * extraManualOverride 플래그를 set해 자동 폴링이 API extra로 덮어쓰지 못하게 보호.
   */
  function setManualExtra(nextValue){
    state.extra = Math.max(0, Number(nextValue) || 0);
    state.extraShown = state.extra > 0;
    state.extraManualOverride = true; // 수동 조작 후엔 API 자동 갱신 건너뜀
    render();
    persist();
  }

  /**
   * 추가시간 표시 ON/OFF 토글 (T 키 / 토글 버튼).
   * extra 값 자체는 유지하고 extraShown만 반전. extraManualOverride로 자동 갱신 가드.
   */
  function toggleManualExtra(){
    state.extraShown = !state.extraShown;
    state.extraManualOverride = true; // 수동 토글 후엔 API 자동 갱신 건너뜀
    render();
    persist();
  }
  el.toggleExtra?.addEventListener('click', toggleManualExtra);
  el.extraInput?.addEventListener('input', e=>setManualExtra(e.target.value));
  el.extraPlus?.addEventListener('click', ()=>setManualExtra(state.extra + 1));
  el.extraMinus?.addEventListener('click', ()=>setManualExtra(state.extra - 1));

  // [이벤트 등록] 득점자 표시 여부 및 폰트 크기
  el.noteOn?.addEventListener('change', e=>{ state.noteEnabled=!!e.target.checked; render(); persist(); });
  el.noteFontSize?.addEventListener('input', e=>{ state.noteFontSize=Math.max(10,Number(e.target.value)||18); render(); persist(); });
  el.noteStrokeWidth?.addEventListener('input', e=>{ state.noteStrokeWidth=clampNum(e.target.value,0,10,1); render(); persist(); });
  // 각 초기화 버튼은 해당 항목만 기본값으로 복원한다.
  [
    ['resetNoteSize', () => { state.noteFontSize = 18; }],
    ['resetNoteText', () => { commitThemeColors({ noteText: '#e5e7eb' }); }],
    ['resetNoteStroke', () => { commitThemeColors({ noteStroke: '#000000' }); }],
    ['resetNoteStrokeWidth', () => { state.noteStrokeWidth = 1; }],
  ].forEach(([id, reset]) => $(id)?.addEventListener('click', () => { reset(); render(); persist(); }));


  // [이벤트 등록] 레드카드 크기 조정
  el.rcSize?.addEventListener('input', e=>{ state.rcSize=Math.max(6,Number(e.target.value)||14); render(); persist(); });

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // [PK 관리] 킥 결과 추가, 되돌리기, 초기화
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  /** 해당 팀(home/away)의 PK 결과 배열에 'G'(골) 또는 'M'(실패)을 추가 */
  function pkPush(team,res){
    const score = getPkDisplayScore(team);
    state.pk[team].push(res);
    if (!state.manualMode) {
      state.pkScore ??= {};
      state.pkScore[team] = score + (res === 'G' ? 1 : 0);
    }
    render(); persist();
  }
  /** 마지막으로 추가된 PK 결과를 제거 (홈/어웨이 중 더 많은 쪽에서 pop) */
  function pkUndo(){
    const h=state.pk.home.length,a=state.pk.away.length;
    if(h===0&&a===0) return;
    const team = h >= a ? 'home' : 'away';
    const score = getPkDisplayScore(team);
    const result = state.pk[team].pop();
    if (!state.manualMode) {
      state.pkScore ??= {};
      state.pkScore[team] = Math.max(0, score - (result === 'G' ? 1 : 0));
    }
    render(); persist();
  }
  /** PK 결과 전체 초기화 */
  function pkReset(){ clearPkState(); if (!state.manualMode) state.pkScore = { home: 0, away: 0 }; render(); persist(); }
  // [이벤트 등록] PK 버튼 (홈/어웨이 골/미스, 되돌리기, 초기화)
  el.pkHomeGoal?.addEventListener('click', ()=>pkPush('home','G'));
  el.pkHomeMiss?.addEventListener('click', ()=>pkPush('home','M'));
  el.pkAwayGoal?.addEventListener('click', ()=>pkPush('away','G'));
  el.pkAwayMiss?.addEventListener('click', ()=>pkPush('away','M'));
  el.pkUndo?.addEventListener('click', pkUndo);
  el.pkReset?.addEventListener('click', pkReset);
