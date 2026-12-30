/**
 * [테마 입력: 색상 상태·CSS·입력기 동기화]
 * 색상 피커/HEX 입력과 점수판 state를 연결하며 팀 수동 색상의 경기별 적용 범위를 관리한다.
 *
 * 처리 흐름:
 *  1. colorMap으로 입력 ID·state 키·CSS 변수를 연결하고 HEX 입력을 정규화한다.
 *  2. 사용자가 팀 색상을 직접 확정하면 현재 경기의 수동 지정 여부도 함께 기록한다.
 *  3. 상태와 실제 입력기를 동기화하고 값이 바뀐 경우 렌더·저장·변경 알림을 수행한다.
 *  4. 같은 색을 다시 확정한 경우에는 필요한 수동 지정 기록만 남기고 불필요한 렌더를 생략한다.
 *
 * 팀 색상의 원본 상태와 로고 대비/크로마 표시 보정은 구분한다. 폴링이 API 색상을 적용할 때도
 * 이 모듈이 기록한 경기별 수동 지정 범위를 확인해야 사용자의 선택을 덮어쓰지 않는다.
 */
  window.colorMap = [
    ['inMetaColor','meta','--meta-color'],
    ['inHomeBg','homeBg','--home-bg'],
    ['inHomeText','homeText','--home-text'],
    ['inAwayBg','awayBg','--away-bg'],
    ['inAwayText','awayText','--away-text'],
    ['inPkGoal','pkGoal','--pk-goal'],
    ['inPkMiss','pkMiss','--pk-miss'],
    ['inNoteText','noteText','--note-text'],
    ['inNoteStroke','noteStroke','--note-stroke'],
  ];

  /** #RGB 또는 #RRGGBB 형식의 HEX 색상 문자열을 정규화. 유효하지 않으면 null 반환 */
  function normalizeHex(v){ if(!v) return null; v=String(v).trim(); if(/^#?[0-9a-fA-F]{3}$/.test(v)){ const h=v.replace('#',''); return '#'+h[0]+h[0]+h[1]+h[1]+h[2]+h[2]; } if(/^#?[0-9a-fA-F]{6}$/.test(v)) return '#'+v.replace('#','').toLowerCase(); return null; }

  // 사용자가 테마 탭에서 직접 만지면 state.teamColorOverride=true로 마킹할 키 목록.
  // applyFixtureToState가 API 컬러로 덮어쓰지 않도록 가드.
  const TEAM_COLOR_KEYS = new Set(['homeBg','homeText','awayBg','awayText']);

  /**
   * 색상 상태와 입력기를 함께 갱신하고, 실제 변경이 있을 때 저장·렌더링·알림을 수행한다.
   * @param {Object<string,string>} updates 변경할 색상 키와 HEX 값이다.
   * @param {boolean} [syncColorInput=true] 색상 선택기의 값도 함께 동기화할지 지정한다.
   */
  function commitThemeColors(updates, syncColorInput = true) {
    const keys = Object.keys(updates);
    const changed = keys.some(key => state.colors[key] !== updates[key]);
    const teamColorChanged = keys.some(key => TEAM_COLOR_KEYS.has(key));
    const previousOverride = [state.teamColorOverride, state.teamColorOverrideFixtureId];
    if (teamColorChanged) {
      state.teamColorOverride = true;
      state.teamColorOverrideFixtureId = typeof getLastFixtureId === 'function' ? getLastFixtureId() : null;
    }
    window.colorMap.filter(([, key]) => keys.includes(key)).forEach(([id, key, cssVar]) => {
      state.colors[key] = updates[key];
      setCSS(cssVar, updates[key]);
      if (syncColorInput && $(id)) $(id).value = updates[key];
      if ($(id + 'Hex')) $(id + 'Hex').value = updates[key];
    });
    if (teamColorChanged) saveFixtureTeamColors();
    // 같은 값을 다시 확정하면 경기별 수동 색상 기록만 남기고 렌더·변경 알림은 보내지 않는다.
    if (!changed) {
      if (previousOverride[0] !== state.teamColorOverride || previousOverride[1] !== state.teamColorOverrideFixtureId) persist();
      return;
    }
    if (teamColorChanged && typeof applyTeamColors === 'function') applyTeamColors();
    persist();
    render();
    document.dispatchEvent(new CustomEvent('theme:colors-changed', { detail: { key: keys[0] } }));
  }

  /**
   * 색상 피커와 HEX 텍스트 입력 필드를 양방향으로 연결.
   *
   * 드래그 lag 방지 정책:
   *   - input(드래그 중): CSS 변수 + hex 표시만 즉시 갱신 → 라이브 프리뷰. 무거운 작업 X.
   *   - change(피커 닫힘): state 저장 + persist + render + 라인업/스탯 패널 dispatch 한 번만 실행.
   * 결과: 60fps로 점수판이 즉시 반영되면서도 드래그 도중 lag 없음.
   */
  function bindColorWithHex(colorId, key, cssVar, signal){
    const colorInput=$(colorId); if(!colorInput) return;
    const hexInput=document.createElement('input'); hexInput.type='text'; hexInput.id=colorId+'Hex'; hexInput.placeholder='#RRGGBB'; hexInput.setAttribute('aria-label', `${colorInput.labels?.[0]?.textContent.trim() || ''} 색상 코드`.trim()); hexInput.style.width='92px'; hexInput.style.marginLeft='6px'; hexInput.value=state.colors[key]||colorInput.value||'#000000';
    // bootstrap 스타일 적용
    hexInput.style.background='var(--ui-control-surface, #0b1220)'; hexInput.style.color='var(--ui-text, #e5e7eb)'; hexInput.style.border='1px solid rgba(var(--ui-ink-rgb, 255, 255, 255), .125)'; hexInput.style.borderRadius='10px'; hexInput.style.padding='4px 8px'; hexInput.style.height='36px';
    colorInput.insertAdjacentElement('afterend', hexInput);
    const editor = document.createElement('span');
    editor.className = 'theme-color-editor';
    editor.dataset.themeColor = key;
    colorInput.before(editor);
    editor.append(colorInput, hexInput);
    hexInput.classList.add('sp-color-code');
    const rgb = document.createElement('div');
    rgb.className = 'sp-color-rgb';
    rgb.hidden = true;
    ['R', 'G', 'B'].forEach((name, index) => {
      const label = document.createElement('label');
      const input = document.createElement('input');
      Object.assign(input, { type: 'number', min: '0', max: '255', step: '1', inputMode: 'numeric' });
      input.dataset.colorChannel = index;
      input.setAttribute('aria-label', `${key} ${name}`);
      label.append(name, input);
      rgb.append(label);
    });
    const sync = (value = state.colors[key]) => {
      value = normalizeHex(value) || '#000000';
      rgb.querySelectorAll('input').forEach((input, index) => {
        input.value = parseInt(value.slice(1 + index * 2, 3 + index * 2), 16);
      });
    };
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'sp-color-format-btn';
    toggle.innerHTML = document.getElementById('settingsBgColorFormat').innerHTML;
    const updateToggle = () => {
      toggle.title = rgb.hidden ? 'RGB 입력으로 전환' : 'HEX 입력으로 전환';
      toggle.setAttribute('aria-label', toggle.title);
    };
    toggle.addEventListener('click', () => {
      rgb.hidden = !rgb.hidden;
      hexInput.hidden = !rgb.hidden;
      editor.classList.toggle('is-rgb', !rgb.hidden);
      sync();
      updateToggle();
      (rgb.hidden ? hexInput : rgb.querySelector('input')).focus();
    });
    /** 세 채널이 모두 유효할 때만 HEX로 변환해 저장해, 입력 중인 빈 칸은 색상에 반영하지 않는다. */
    const commitRgb = () => {
      const inputs = [...rgb.querySelectorAll('input')];
      if (inputs.some(input => input.value === '' || !input.validity.valid)) return false;
      commitThemeColors({ [key]: '#' + inputs.map(input => Number(input.value).toString(16).padStart(2, '0')).join('') });
      return true;
    };
    rgb.querySelectorAll('input').forEach(input => {
      input.addEventListener('input', commitRgb);
      input.addEventListener('change', () => { if (!commitRgb()) sync(); });
    });
    colorInput.syncRgb = sync;
    document.addEventListener('theme:colors-changed', () => {
      colorInput.value = hexInput.value = state.colors[key];
      sync();
    }, signal ? { signal } : undefined);
    editor.append(rgb, toggle);
    sync();
    updateToggle();

    /** 드래그 중 가벼운 라이브 프리뷰 — CSS 변수와 hex 표시만 갱신. state/persist/render/dispatch 안 함. */
    const previewThemeColor = value => {
      setCSS(cssVar, value);
      hexInput.value = value;
      sync(value);
    };

    /** 피커 닫힘/HEX 입력 확정 시 한 번만 실행되는 무거운 commit. */
    const commitThemeColor = (value, syncColorInput = false) => {
      commitThemeColors({ [key]: value }, syncColorInput);
    };

    // input(드래그): 라이브 프리뷰만. change(피커 닫힘): 최종 commit.
    colorInput.addEventListener('input', e => previewThemeColor(e.target.value));
    colorInput.addEventListener('change', e => commitThemeColor(e.target.value));

    // 16진수 색상 입력 직접 변경은 피커 드래그가 아니므로 즉시 commit. colorInput.value도 같이 동기화.
    hexInput.addEventListener('change', e => {
      const nv = normalizeHex(e.target.value);
      if (!nv) {
        hexInput.value = state.colors[key];
        // 별도 창에는 알림이 없으므로 브라우저 경고창을 쓴다.
        const message = 'HEX 형식은 #RRGGBB 또는 #RGB입니다.';
        if (window.boardEditing) window.boardEditing.notify(message);
        else alert(message);
        return;
      }
      commitThemeColor(nv, true);
    });
  }
  window.colorMap.forEach(([id,key,varName])=>bindColorWithHex(id,key,varName));

  // 팝업에는 별도 입력기를 만들고 같은 색상 저장 경로로 동기화한다.
  const teamColorDialog = document.createElement('div');
  teamColorDialog.className = 'team-color-dialog pm-popup';
  teamColorDialog.popover = 'auto';
  teamColorDialog.setAttribute('role', 'dialog');
  document.body.append(teamColorDialog);
  /** 팀 메뉴를 시계 중심에서 좌우 대칭으로 배치하고 추가시간과 화면 가장자리를 피한다. */
  function positionTeamMenu(menu, side) {
    const topLayer = menu === teamColorDialog;
    const rect = element => topLayer ? element.getBoundingClientRect() : getDisplayLayoutRect(element);
    const [home, away, clock, extra] = ['homeName', 'awayName', 'clock', 'extra'].map(part => rect(currentBoardPart(part)));
    const center = clock.width ? clock.left + clock.width / 2 : (home.right + away.left) / 2;
    const showExtra = state.extraShown && state.extra > 0 && extra.width > 0;
    const radius = Math.max(clock.width / 2, center - home.right, away.left - center,
      showExtra ? Math.max(extra.right - center, center - extra.left) : 0) + 8;
    const width = menu.offsetWidth;
    const maxLeft = (topLayer ? innerWidth : document.body.clientWidth) - width - 8;
    const left = Math.max(8, Math.min(side === 'home' ? center - radius - width : center + radius, maxLeft));
    let top = (side === 'home' ? home : away).bottom + 6;
    if (left < center + radius - 1 && left + width > center - radius + 1) {
      top = Math.max(top, clock.bottom + 6, showExtra ? extra.bottom + 6 : 0);
    }
    menu.style.left = left + 'px';
    menu.style.top = top + 'px';
    if (!topLayer) pmClampPopupToViewport(menu);
  }
  window.syncScoreboardMenuPosition = () => {
    if (window.fsmScaleDrag) return;
    const menu = document.querySelector('#pmContainer [data-board-menu-side], .team-color-dialog[data-board-menu-side]:popover-open');
    if (menu) positionTeamMenu(menu, menu.dataset.boardMenuSide);
    const logoMenu = document.getElementById('scoreboardLogoMenu');
    if (logoMenu) {
      const format = logoMenu.querySelector('.logo-format-row');
      if (format) {
        format.hidden = !hasFixtureLogoFormats(logoMenu.dataset.logoSide);
        format.querySelector('input').disabled = format.hidden;
      }
      // 하단 패널 로고에 붙인 메뉴는 그 로고를 따른다. 패널이 다시 그려져 로고가 사라지면 마지막 위치에 둔다.
      const external = logoMenu._logoAnchor;
      if (external && !external.isConnected) return;
      // 메뉴 좌표는 배율이 적용된 body 안의 레이아웃 좌표이므로 하단 로고도 점수판 로고와 같이 레이아웃 좌표로 바꾼다.
      const bounds = getDisplayLayoutRect(external || currentBoardPart(logoMenu.dataset.logoAnchor));
      logoMenu.style.left = (bounds.left + (bounds.width - logoMenu.offsetWidth) / 2) + 'px';
      logoMenu.style.top = (bounds.bottom + 2) + 'px';
      pmClampPopupToViewport(logoMenu);
    }
  };
  let quickColorAbort;
  /** 닫힌 팝업의 동기화 이벤트를 해제해 다음 편집창에 이전 입력기가 남지 않게 한다. */
  const restoreColorEditors = () => {
    quickColorAbort?.abort();
    teamColorDialog.replaceChildren();
  };
  teamColorDialog.addEventListener('toggle', event => {
    if (event.newState === 'closed' && !teamColorDialog.matches(':popover-open')) restoreColorEditors();
  });
  /**
   * 팀컬러 편집 행(배경 색 / 글자 색)을 container 끝에 붙인다.
   * 각 행은 색상 선택기(팔레트) + HEX 입력 + RGB 입력 전환 버튼으로 이루어지며, bindColorWithHex()가
   * 점수판 테마 입력과 같은 저장 경로(commitThemeColors)로 연결한다.
   *
   * 참고:
   *   - 점수판 팀컬러 팝업과 같이보기 팀 이름 편집 창이 함께 쓴다.
   *   - bindColorWithHex()는 id로 입력기를 찾으므로 container가 문서에 붙어 있어야 한다.
   *   - signal을 abort하면 색상 변경 알림(theme:colors-changed) 구독이 해제된다. 창을 닫을 때 abort한다.
   *
   * @param {HTMLElement} container 행을 붙일 요소(문서에 연결된 상태).
   * @param {'home'|'away'} side 편집할 팀.
   * @param {AbortSignal} signal 창이 닫힐 때 구독을 해제할 신호.
   */
  function appendTeamColorRows(container, side, signal) {
    ['Bg', 'Text'].forEach((suffix, index) => {
      const input = document.createElement('input');
      input.type = 'color';
      input.id = 'quickTeam' + side + suffix;
      input.value = state.colors[side + suffix];
      const row = document.createElement('div');
      row.className = 'team-color-dialog-row';
      const label = document.createElement('span');
      label.textContent = index === 0 ? '배경 색' : '글자 색';
      row.append(label, input);
      container.append(row);
      bindColorWithHex(input.id, side + suffix, '--' + side + (suffix === 'Bg' ? '-bg' : '-text'), signal);
      row.querySelector('input[type=text]').classList.add('pm-nick-input');
    });
  }
  /**
   * 팀컬러 편집 창 아래쪽의 '색상 맞바꾸기'와 '초기화' 버튼을 만든다.
   * 초기화는 API 색상이 있을 때만 누를 수 있다(canResetFixtureTeamColors).
   *
   * @param {'home'|'away'} side 편집할 팀.
   * @returns {HTMLButtonElement[]} [맞바꾸기, 초기화] 버튼.
   */
  function teamColorActionButtons(side) {
    const swap = document.createElement('button');
    swap.type = 'button';
    swap.className = 'pm-btn';
    swap.textContent = '색상 맞바꾸기';
    swap.title = '배경색과 글자색 바꾸기';
    swap.addEventListener('click', () => swapTeamColors(side));
    const reset = document.createElement('button');
    reset.type = 'button';
    reset.className = 'pm-btn pm-btn-danger';
    reset.textContent = '초기화';
    reset.title = side === 'home' ? '홈 팀컬러를 API 색상으로 초기화' : '원정 팀컬러를 API 색상으로 초기화';
    reset.disabled = !window.canResetFixtureTeamColors?.();
    reset.addEventListener('click', () => window.resetFixtureTeamColors?.(side));
    return [swap, reset];
  }
  // 다른 점수판을 선택하면 팀 이름·로고·선수 메뉴와 팀컬러 창을 닫는다. 열어 둔 채 바꾸면 새로 선택한 점수판을 고치게 된다.
  document.addEventListener('board:will-select', () => {
    pmHideAll();
    if (teamColorDialog.matches(':popover-open')) teamColorDialog.hidePopover();
  });
  let embeddedColorAbort;
  /**
   * 같이보기 팀 이름 편집 창 안에 팀컬러 편집 영역을 붙인다(점수판 팀컬러 팝업과 같은 행·버튼 구성).
   *
   * 처리 순서:
   *  1. 이전에 붙였던 편집 영역의 구독을 해제한다(창은 한 번에 하나만 열린다).
   *  2. 제목(홈/원정 팀컬러) + 배경 색/글자 색 행 + 맞바꾸기/초기화 버튼을 section으로 묶어
   *     이름 편집(.pm-nick-wrap) 아래에 붙인다. 점수판 메뉴의 '팀이름 수정 -> 팀컬러 수정' 순서와 같다.
   *
   * @param {HTMLElement} popup 팀 이름 편집 창(#teamNickPopup).
   * @param {'home'|'away'} side 편집할 팀.
   */
  window.appendTeamColorEditor = (popup, side) => {
    embeddedColorAbort?.abort();
    embeddedColorAbort = new AbortController();
    const section = document.createElement('div');
    section.className = 'pm-nick-wrap wt-team-color-edit';
    const heading = document.createElement('div');
    heading.className = 'pm-nick-title';
    heading.textContent = side === 'home' ? '홈 팀컬러' : '원정 팀컬러';
    section.append(heading);
    popup.append(section);
    appendTeamColorRows(section, side, embeddedColorAbort.signal);
    const actions = document.createElement('div');
    actions.className = 'pm-nick-btns';
    actions.append(...teamColorActionButtons(side));
    section.append(actions);
  };
  /** 네이션스리그는 로고 칸으로 팀컬러를 표현한다. */
  const isLogoColorTheme = root => boardPartIn(root, 'board')?.dataset.fsmTheme === 'unl';
  onBoardRoot(root => ['home', 'away'].forEach(side => {
    const chip = boardPartIn(root, side + 'Color');
    if (!chip) return;
    chip.tabIndex = 0;
    chip.setAttribute('role', 'button');
    chip.setAttribute('aria-label', side === 'home' ? '홈 팀컬러 편집' : '원정 팀컬러 편집');
    /** 해당 팀의 편집 입력기를 새로 만들고 클릭 위치에서 화면을 벗어나지 않도록 엽니다. */
    const open = (event, boardAnchor = false) => {
      teamColorDialog.hidePopover();
      restoreColorEditors();
      teamColorDialog.replaceChildren();
      quickColorAbort = new AbortController();
      const heading = document.createElement('h3');
      heading.className = 'pm-nick-title';
      heading.textContent = side === 'home' ? '홈 팀컬러' : '원정 팀컬러';
      teamColorDialog.append(heading);
      appendTeamColorRows(teamColorDialog, side, quickColorAbort.signal);
      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'pm-btn';
      close.textContent = '닫기';
      close.addEventListener('click', () => teamColorDialog.hidePopover());
      const actions = document.createElement('div');
      actions.className = 'pm-nick-btns';
      actions.append(close, ...teamColorActionButtons(side));
      teamColorDialog.append(actions);
      teamColorDialog.showPopover();
      delete teamColorDialog.dataset.boardMenuSide;
      if (boardAnchor) {
        teamColorDialog.dataset.boardMenuSide = side;
        positionTeamMenu(teamColorDialog, side);
        return;
      }
      const rect = chip.getBoundingClientRect();
      // 최상위 popover는 body 배율이 아닌 화면 좌표로 배치한다.
      const popupRect = teamColorDialog.getBoundingClientRect();
      const x = event?.clientX ?? rect.left;
      const y = event?.clientY ?? rect.bottom;
      teamColorDialog.style.left = Math.max(8, Math.min(x + 12, innerWidth - popupRect.width - 8)) + 'px';
      teamColorDialog.style.top = Math.max(8, Math.min(y + 12, innerHeight - popupRect.height - 8)) + 'px';
    };
    const choose = event => {
      event.stopPropagation?.();
      const rect = boardPartIn(root, side + 'Card').getBoundingClientRect();
      window.openScoreboardTeamEditMenu(side, event.clientX ?? rect.left, event.clientY ?? rect.bottom,
        event.currentTarget !== chip || !!chip.closest('[data-fsm-part="board"]'));
    };
    chip.addEventListener('click', choose);
    chip.openColorEditor = open;
    const teamBox = boardPartIn(root, side + 'Card');
    teamBox?.addEventListener('click', choose);
    if (teamBox) {
      teamBox.tabIndex = 0;
      teamBox.setAttribute('role', 'button');
      teamBox.setAttribute('aria-label', side === 'home' ? '홈 팀 이름·컬러 수정' : '원정 팀 이름·컬러 수정');
      teamBox.addEventListener('keydown', event => {
        if (event.target !== teamBox || !['Enter', ' '].includes(event.key)) return;
        event.preventDefault();
        choose(event);
      });
    }
    chip.addEventListener('keydown', event => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      choose(event);
    });
    const logoBox = boardPartIn(root, side === 'home' ? 'team-logo-left' : 'team-logo-right');
    logoBox?.addEventListener('click', event => {
      if (isLogoColorTheme(root)) choose(event);
    });
    logoBox?.addEventListener('keydown', event => {
      if (!isLogoColorTheme(root) || !['Enter', ' '].includes(event.key)) return;
      event.preventDefault();
      const bounds = logoBox.getBoundingClientRect();
      choose({ clientX: bounds.left, clientY: bounds.bottom });
    });
    /** 로고 칸으로 팀컬러를 표현하는 네이션스리그에서만 로고에 키보드 편집 진입점을 둡니다. */
    const syncLogoColorButton = () => {
      const enabled = isLogoColorTheme(root);
      if (!logoBox) return;
      if (enabled) {
        logoBox.tabIndex = 0;
        logoBox.setAttribute('role', 'button');
        logoBox.setAttribute('aria-label', side === 'home' ? '홈 팀컬러 편집' : '원정 팀컬러 편집');
      } else {
        logoBox.tabIndex = 0;
        logoBox.setAttribute('role', 'button');
        logoBox.setAttribute('aria-label', side === 'home' ? '홈 로고 설정' : '원정 로고 설정');
      }
    };
    new MutationObserver(syncLogoColorButton).observe(boardPartIn(root, 'board'), { attributes: true, attributeFilter: ['data-fsm-theme'] });
    syncLogoColorButton();
  }));
  /**
   * 점수판에서 팀 이름 또는 팀컬러 편집을 선택하는 메뉴를 엽니다.
   * @param {'home'|'away'} side 편집할 팀이다.
   * @param {number} x 메뉴를 열 화면의 가로 좌표이다.
   * @param {number} y 메뉴를 열 화면의 세로 좌표이다.
   */
  window.openScoreboardTeamEditMenu = (side, x, y, boardAnchor = true) => {
    pmHideAll();
    pmContainer().innerHTML = `<div class="pm-popup" id="scoreboardTeamEditMenu" role="dialog" aria-label="팀 수정 선택">
      <button type="button" class="pm-btn" data-team-edit="name">팀이름 수정</button>
      <button type="button" class="pm-btn" data-team-edit="color">팀컬러 수정</button>
    </div>`;
    const menu = document.getElementById('scoreboardTeamEditMenu');
    menu.prepend(createScoreboardScaleControl('boardScale', '점수판 배율'));
    // 점수·로고 메뉴와 같이 조작 버튼 아래에 구분선을 두고 설정 토글을 맨 아래에 둔다.
    menu.append(createBoardNameRow('teamName'));
    // 팀 이름 풀네임 바로 아래에 교체 장수 점 표시 토글을 둔다.
    menu.append(createQuickSettingRow('scoreboardSubs', true));
    syncSwitchUi('scoreboardSubs');
    if (boardAnchor) {
      menu.dataset.boardMenuSide = side;
      positionTeamMenu(menu, side);
    } else pmPositionPopup(menu, x, y);
    menu.querySelector('[data-team-edit="name"]').onclick = () => {
      showTeamNicknameEditor(scoreboardTeamIdentity(side), x, y);
      const editor = document.getElementById('teamNickPopup');
      if (boardAnchor && editor) {
        editor.dataset.boardMenuSide = side;
        positionTeamMenu(editor, side);
      }
    };
    menu.querySelector('[data-team-edit="color"]').onclick = () => {
      pmHideAll();
      currentBoardPart(side + 'Color').openColorEditor({ clientX: x, clientY: y }, boardAnchor);
    };
    menu.querySelector('button').focus();
    return true;
  };

  // 수동 입력이 늘어나도 기본 패널 상단을 유지한다.
  const themePanel = document.getElementById('themePanel');
  /** 수동 입력 영역을 제외한 기본 높이를 기록하고, 수동 모드에서는 이미 정한 높이를 유지한다. */
  const syncThemePanelLimit = () => {
    if (!themePanel?.offsetWidth || window.__POPOUT_MODE__) return;
    if (state.manualMode && document.documentElement.style.getPropertyValue('--theme-panel-limit')) return;
    const style = getComputedStyle(themePanel);
    const children = [...themePanel.children].filter(node => node.id !== 'manual-section' && node.offsetHeight);
    const height = children.reduce((sum, node) => {
      const childStyle = getComputedStyle(node);
      return sum + node.offsetHeight + parseFloat(childStyle.marginTop) + parseFloat(childStyle.marginBottom);
    }, parseFloat(style.paddingTop) + parseFloat(style.paddingBottom))
      + Math.max(0, children.length - 1) * parseFloat(style.rowGap);
    document.documentElement.style.setProperty('--theme-panel-limit', `${Math.ceil(height)}px`);
  };
  const themePanelObserver = new ResizeObserver(syncThemePanelLimit);
  [...themePanel.children].forEach(node => themePanelObserver.observe(node));
  document.addEventListener('page:activated', () => requestAnimationFrame(syncThemePanelLimit));
  window.addEventListener('resize', syncThemePanelLimit);

  // 선택한 팀의 배경색과 글자색을 서로 바꾸고 사용자 지정 색상으로 저장한다.
  function swapTeamColors(side){
    if (side !== 'home' && side !== 'away') return;
    const bgKey = side + 'Bg';
    const textKey = side + 'Text';
    commitThemeColors({ [bgKey]: state.colors[textKey], [textKey]: state.colors[bgKey] });
  }
  $('swapHomeTeamColors')?.addEventListener('click', () => swapTeamColors('home'));
  $('swapAwayTeamColors')?.addEventListener('click', () => swapTeamColors('away'));


  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // [이벤트 바인딩] 각종 UI 컨트롤에 이벤트 리스너를 연결
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  // [이벤트 등록] 로고 업로드 (현재 주석 처리됨)
  // el.inHomeLogo?.addEventListener('change', e=>{ const f=e.target.files?.[0]; if(f){ const r=new FileReader(); r.onload=()=>{ state.homeLogo=r.result; render(); }; r.readAsDataURL(f); } });
  // el.inAwayLogo?.addEventListener('change', e=>{ const f=e.target.files?.[0]; if(f){ const r=new FileReader(); r.onload=()=>{ state.awayLogo=r.result; render(); }; r.readAsDataURL(f); } });

  // [이벤트 등록] 합계 점수(Aggregate) 토글 및 기준 점수 입력
  el.aggToggle?.addEventListener('change', e=>{ state.aggEnabled=!!e.target.checked; render(); persist(); });
  el.aggHomeBase?.addEventListener('input', e=>{ state.aggHomeBase=Math.max(0,Number(e.target.value)||0); render(); persist(); });
  el.aggAwayBase?.addEventListener('input', e=>{ state.aggAwayBase=Math.max(0,Number(e.target.value)||0); render(); persist(); });

  // [이벤트 등록] 로고 정렬 및 모서리 모드
  el.logoAlign?.addEventListener('change', e=>{ state.logoAlign=e.target.value; render(); persist(); });
  $('radiusMode')?.addEventListener('change', e=>{ state.radiusMode=e.target.value; render(); persist(); });

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // [수동 모드] 토글 및 입력 이벤트
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  /**
   * 수동 모드 ON/OFF 토글.
   * ON 시 안내 다이얼로그를 표시하고, 취소하면 체크박스를 원복한다.
   * OFF 시에는 다이얼로그 없이 즉시 해제된다.
   */
  function toggleManualMode(){
    const checkbox = el.manualModeToggle;
    // 1. 체크박스 상태 기준으로 ON/OFF 방향 결정 (checkbox가 없으면 현재 state 반전)
    const turningOn = checkbox ? checkbox.checked : !state.manualMode;
    // 2. ON 전환 시 안내 confirm — 취소하면 체크박스를 되돌리고 종료
    if(turningOn){
      const ok = confirm(
        '수동 모드를 켜시겠습니까?\n\n' +
        '수동 모드가 ON이면:\n' +
        '- 경기 ID로 API 데이터를 불러와도 점수판에 적용되지 않습니다.\n' +
        '- 팀 이름, 점수, 득점자, 로고를 직접 입력해 사용합니다.\n\n' +
        '이벤트 경기 등 API가 지원되지 않는 경기에 사용하세요.'
      );
      if(!ok){
        if(checkbox) checkbox.checked = false;
        return;
      }
    }
    // 3. state 및 체크박스 UI 반영. 표시 테스트 값은 먼저 되돌린다.
    window.boardTest?.stop();
    state.manualMode = turningOn;
    if(checkbox) checkbox.checked = turningOn;
    // 4. 수동 모드 입력 섹션 표시/숨김
    showManualSection(turningOn);
    // 5. ON 시 현재 state 값을 입력 필드에 미리 채워 넣음
    if(turningOn){
      // 현재 경기 로고는 표시값으로만 이어 받고, 직접 지정한 수동 로고와 구분한다.
      state.homeLogo = state.homeLogoManual || state.homeLogo || '';
      state.awayLogo = state.awayLogoManual || state.awayLogo || '';
      syncManualInputs();
    }else{
      state.homeLogo = '';
      state.awayLogo = '';
      reapplyFixtureLogos();
    }
    render();
    persist();
  }

  /**
   * 현재 state 값을 수동 모드 입력 필드 전체에 동기화.
   * 수동 모드를 켤 때, 그리고 점수 +/- 버튼 클릭 후 표시값 갱신에 사용한다.
   */
  function syncManualInputs(){
    if(el.manualHomeName) el.manualHomeName.value = state.homeName || '';
    if(el.manualAwayName) el.manualAwayName.value = state.awayName || '';
    if(el.manualHomeScoreVal) el.manualHomeScoreVal.textContent = state.homeScore ?? 0;
    if(el.manualAwayScoreVal) el.manualAwayScoreVal.textContent = state.awayScore ?? 0;
    if(el.extraInput) el.extraInput.value = state.extra ?? 0;
    if(el.manualHomeNote) el.manualHomeNote.value = state.notes.home || '';
    if(el.manualAwayNote) el.manualAwayNote.value = state.notes.away || '';
    if(el.manualHomeLogoUrl) el.manualHomeLogoUrl.value = (/^(https?:)?\/\//i.test(state.homeLogoManual || '') ? state.homeLogoManual : '');
    if(el.manualAwayLogoUrl) el.manualAwayLogoUrl.value = (/^(https?:)?\/\//i.test(state.awayLogoManual || '') ? state.awayLogoManual : '');
  }

  /** 수동 입력 칸을 열고 닫는다. 테마 탭은 is-manual일 때 남은 높이를 모두 쓴다(layout.css). */
  function showManualSection(on){
    el.manualSection?.classList.toggle('visible', on);
    $('page-theme')?.classList.toggle('is-manual', on);
  }

  /** 수동 모드 토글(테마 탭, 사이드바)과 수동 입력 칸을 선택된 점수판 값으로 맞춘다. */
  function syncManualModeControls(){
    if(el.manualModeToggle) el.manualModeToggle.checked = !!state.manualMode;
    const mirror = $('sidebarManualMirror');
    if(mirror) mirror.checked = !!state.manualMode;
    showManualSection(!!state.manualMode);
    syncManualInputs();
  }
  document.addEventListener('board:selected', syncManualModeControls);

  // [이벤트 등록] 수동 모드 — 팀 이름·득점자 텍스트 입력
  el.manualHomeName?.addEventListener('input', e=>{
    // 수동으로 다른 팀 이름을 입력하면 이전 API 팀 ID와 분리한다.
    if (state.teamNicknameTeams) state.teamNicknameTeams.home = null;
    state.homeName=e.target.value; render(); persist();
  });
  el.manualAwayName?.addEventListener('input', e=>{
    if (state.teamNicknameTeams) state.teamNicknameTeams.away = null;
    state.awayName=e.target.value; render(); persist();
  });
  el.manualHomeNote?.addEventListener('input', e=>{ state.notes.home=e.target.value; render(); persist(); });
  el.manualAwayNote?.addEventListener('input', e=>{ state.notes.away=e.target.value; render(); persist(); });

  // [이벤트 등록] 수동 모드 — 점수 +/- 버튼 (0 미만으로 내려가지 않음)
  el.manualHomePlus?.addEventListener('click',  ()=>{ state.homeScore++; syncManualInputs(); render(); persist(); });
  el.manualHomeMinus?.addEventListener('click', ()=>{ state.homeScore=Math.max(0,state.homeScore-1); syncManualInputs(); render(); persist(); });
  el.manualAwayPlus?.addEventListener('click',  ()=>{ state.awayScore++; syncManualInputs(); render(); persist(); });
  el.manualAwayMinus?.addEventListener('click', ()=>{ state.awayScore=Math.max(0,state.awayScore-1); syncManualInputs(); render(); persist(); });
  // [이벤트 등록] 수동 모드 — 점수 초기화
  function resetManualScore(){
    state.homeScore = 0;
    state.awayScore = 0;
    syncManualInputs();
    render();
    persist();
  }
  el.manualResetScore?.addEventListener('click', resetManualScore);
  // [이벤트 등록] 수동 모드 — 퇴장 수 +/- 버튼
  /**
   * 수동 모드 퇴장 수(점수판 레드카드 수)를 delta만큼 바꾼다. 0~5장으로 제한, 버튼과 단축키가 공용으로 사용.
   * @param {'home'|'away'} team
   * @param {number} delta  +1 또는 -1
   */
  function changeManualRedCards(team, delta){
    const key = team === 'home' ? 'redHome' : 'redAway';
    state[key] = clampNum((state[key] || 0) + delta, 0, 5, 0);
    render();
    persist();
  }
  window.changeManualRedCards = changeManualRedCards;
  [['manualHomeRedPlus','home',1],['manualHomeRedMinus','home',-1],['manualAwayRedPlus','away',1],['manualAwayRedMinus','away',-1]]
    .forEach(([id, team, delta]) => $(id)?.addEventListener('click', () => changeManualRedCards(team, delta)));

  /**
   * 이미지 파일을 읽어 URL 문자열을 콜백으로 전달.
   * - SVG: readAsText → data:image/svg+xml,{encodeURIComponent} 형식
   *   → 브라우저가 벡터로 렌더링하며, localStorage에도 문자열로 저장 가능
   * - 그 외(PNG 등): 저장 예산 이하는 원본 data URL로 읽고, 큰 파일만
   *   설정 팝업의 배경 이미지 첨부(compressBackgroundImage)와 동일한 압축을
   *   재사용 — 1920x1080 초과분만 축소하고 화질을 단계적으로 낮춰 localStorage에 안전하게
   *   들어가는 크기(약 1.8MB 이하)로 줄인다.
   *   { preserveAlpha: true }로 호출해 JPEG로 폴백하지 않게 한다 — 팀 로고는
   *   대부분 투명 배경 PNG라, 배경 이미지처럼 JPEG로 넘어가면 투명한 부분이 단색으로
   *   채워져 로고가 망가진다(WebP는 압축하면서도 알파 채널을 유지). 압축 자체가
   *   실패하면(매우 드묾) 원본 base64로 폴백 — 저장 시 용량 초과가 나더라도 persist()의
   *   quota 가드가 반대편 로고까지 지우지는 않는다.
   */
  function readLogoFile(file, cb){
    if(file.type === 'image/svg+xml'){
      const r = new FileReader();
      // SVG는 텍스트로 읽어 URL-encoded data URI 생성 (벡터 품질 유지)
      r.onload = ()=> cb('data:image/svg+xml,' + encodeURIComponent(r.result));
      r.readAsText(file);
      return;
    }
    if(file.size > BG_IMAGE_SAFE_PERSIST_BYTES && typeof compressBackgroundImage === 'function'){
      compressBackgroundImage(file, { preserveAlpha: true }).then(cb).catch(()=>{
        const r = new FileReader();
        r.onload = ()=> cb(r.result);
        r.readAsDataURL(file);
      });
      return;
    }
    const r = new FileReader();
    r.onload = ()=> cb(r.result);
    r.readAsDataURL(file);
  }
  // [이벤트 등록] 자동 경기의 교체 로고는 경기별로 보관하여 수동 로고와 섞이지 않게 한다.
  const logoMenuOpeners = {};
  /**
   * 점수판 로고 교체 메뉴를 다른 화면에서 연다. 같이보기에서 점수판을 꺼 로고 칸을 누를 수 없을 때
   * 하단 패널의 팀 로고가 이 함수로 같은 메뉴(같은 저장 규칙)를 연다.
   * @param {'home'|'away'} side 바꿀 팀.
   * @param {HTMLElement} anchor 메뉴를 바로 아래에 붙일 요소.
   */
  window.openScoreboardLogoMenu = (side, anchor) => logoMenuOpeners[side]?.(anchor);
  for (const [side, id] of [['home', 'team-logo-left'], ['away', 'team-logo-right']]) {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.hidden = true;
    input.id = side + 'ScoreboardLogoUpload';
    document.body.append(input);
    let target;
    /** 메뉴를 연 시점의 점수판·모드·경기. 파일을 읽거나 링크를 확인하는 동안 바뀌면 적용하지 않는다. */
    const captureTarget = () => ({ board: selectedBoard(), manual: !!state.manualMode, fixtureId: String(getLastFixtureId() ?? '') });
    const isTargetCurrent = selected => selected.manual === !!state.manualMode
      && (selected.manual || selected.fixtureId === String(getLastFixtureId() ?? ''));
    /** 파일·링크 공통: 수동 모드는 수동 로고로, 자동 모드는 현재 경기 전용 교체 로고로 저장한다. */
    const applyLogo = (selected, url) => runForBoard(selected.board, () => {
      if (!isTargetCurrent(selected)) return;
      if (selected.manual) state[side + 'LogoManual'] = url;
      else state[side + 'LogoUpload'] = { fixtureId: selected.fixtureId, url };
      state[side + 'Logo'] = url;
      if (currentBoard() === selectedBoard()) syncManualInputs();
      render(); persist();
    });
    const upload = () => {
      target = captureTarget();
      input.value = '';
      input.click();
    };
    /**
     * 메뉴를 링크 입력 한 줄(입력 칸 + 적용)로 바꾼다. 배경 이미지 URL과 같이 이미지를 먼저 불러와 본 뒤
     * 성공하면 적용하고 메뉴를 닫으며, 실패하면 입력 줄 아래에 안내를 표시한다.
     */
    const openLinkForm = menu => {
      const selected = captureTarget();
      const current = selected.manual
        ? state[side + 'LogoManual']
        : (state[side + 'LogoUpload']?.fixtureId === selected.fixtureId ? state[side + 'LogoUpload'].url : '');
      const form = document.createElement('form');
      form.className = 'logo-url-form';
      form.noValidate = true;
      form.innerHTML = `<input type="url" class="pm-nick-input" aria-label="로고 이미지 링크" placeholder="https://example.com/logo.png" autocomplete="off">
        <button type="submit" class="pm-btn">적용</button>
        <p class="logo-url-status" role="status"></p>`;
      const urlInput = form.querySelector('input');
      const status = form.querySelector('.logo-url-status');
      urlInput.value = /^https?:\/\//i.test(current || '') ? current : '';
      let request = 0;
      form.addEventListener('submit', event => {
        event.preventDefault();
        const url = urlInput.value.trim();
        const ticket = ++request;
        if (!url) { status.textContent = '이미지 링크를 입력하세요.'; urlInput.focus(); return; }
        status.textContent = '이미지를 불러오고 있습니다.';
        const image = new Image();
        image.onload = () => {
          if (ticket !== request || !form.isConnected) return;
          pmHideAll();
          applyLogo(selected, url);
        };
        image.onerror = () => {
          if (ticket === request && form.isConnected) status.textContent = '이미지를 불러오지 못했습니다. 링크를 확인하세요.';
        };
        image.src = url;
      });
      menu.replaceChildren(form);
      window.syncScoreboardMenuPosition();
      urlInput.focus();
      urlInput.select();
    };
    const title = `${side === 'home' ? '홈' : '원정'} 로고 설정`;
    const restore = () => {
      if (state.manualMode) clearManualLogo(side);
      else {
        state[side + 'LogoUpload'] = '';
        state[side + 'Logo'] = '';
        reapplyFixtureLogos();
        render(); persist();
      }
    };
    /**
     * 로고 교체 메뉴(업로드 / 링크 입력 / 원래 로고)를 연다.
     * @param {HTMLElement} [anchor] 메뉴를 붙일 요소. 생략하면 선택된 점수판의 로고 칸.
     *   같이보기에서 점수판을 끈 경우 하단 패널의 팀 로고(js/watch/panels.js)를 넘겨 그 아래에 연다.
     */
    const open = anchor => {
      // 네이션스리그의 로고 칸은 기존 팀컬러 편집 기능을 유지한다.
      if (isLogoColorTheme(selectedBoard().root)) return;
      pmHideAll();
      pmContainer().innerHTML = `<div class="pm-popup" id="scoreboardLogoMenu" role="dialog" aria-label="${title}">
        <button type="button" class="pm-btn" data-logo-action="upload">업로드</button>
        <button type="button" class="pm-btn" data-logo-action="link">링크 입력</button>
        <button type="button" class="pm-btn" data-logo-action="restore">원래 로고</button>
      </div>`;
      const menu = document.getElementById('scoreboardLogoMenu');
      menu.dataset.logoAnchor = id;
      // 점수판 밖의 요소에 붙일 때만 기록한다. 위치 계산(syncScoreboardMenuPosition)이 이 요소를 기준으로 삼는다.
      // data-external-anchor는 점수판 팔레트 대신 주변 화면(같이보기 하단) 디자인을 쓰도록 CSS가 구분하는 표시다.
      if (anchor) { menu._logoAnchor = anchor; menu.dataset.externalAnchor = ''; }
      menu.dataset.logoSide = side;
      const format = createQuickSettingRow('teamLogo', true);
      format.classList.add('logo-format-row');
      format.querySelector('input').setAttribute('role', 'switch');
      menu.append(format);
      window.syncScoreboardMenuPosition();
      menu.querySelector('[data-logo-action="upload"]').onclick = () => { pmHideAll(); upload(); };
      menu.querySelector('[data-logo-action="link"]').onclick = () => openLinkForm(menu);
      menu.querySelector('[data-logo-action="restore"]').onclick = () => { pmHideAll(); restore(); };
      menu.querySelector('button').focus();
    };
    logoMenuOpeners[side] = open;
    onBoardRoot(root => {
      const box = boardPartIn(root, id);
      if (!box) return;
      box.setAttribute('role', 'button');
      box.tabIndex = 0;
      box.style.cursor = 'pointer';
      box.title = title;
      box.setAttribute('aria-label', title);
      box.addEventListener('click', e => { e.stopPropagation(); open(); });
      box.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); open(); }
      });
    });
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (!file || !file.type.startsWith('image/')) return;
      const selected = target;
      readLogoFile(file, url => applyLogo(selected, url));
    });
  }
  // [이벤트 등록] 수동 모드 — 로고 파일 업로드 (파일 선택 시 URL 입력란 초기화)
  function clearManualLogo(side){
    if(side === 'home'){
      state.homeLogoManual = '';
      if(state.manualMode) state.homeLogo = '';
      if(el.manualHomeLogo) el.manualHomeLogo.value = '';
      if(el.manualHomeLogoUrl) el.manualHomeLogoUrl.value = '';
    }else{
      state.awayLogoManual = '';
      if(state.manualMode) state.awayLogo = '';
      if(el.manualAwayLogo) el.manualAwayLogo.value = '';
      if(el.manualAwayLogoUrl) el.manualAwayLogoUrl.value = '';
    }
    render();
    persist();
  }
  [['home', el.manualHomeLogo], ['away', el.manualAwayLogo]].forEach(([side, input]) => input?.addEventListener('change', e=>{
    const f=e.target.files?.[0]; if(!f) return;
    // 파일을 읽는 동안 다른 점수판을 선택해도 고른 점수판에 넣는다.
    const board=selectedBoard();
    readLogoFile(f, url=>runForBoard(board, ()=>{
      state[side+'LogoManual']=url; if(state.manualMode) state[side+'Logo']=url;
      if(board===selectedBoard()) syncManualInputs(); // 업로드 이미지면 URL 칸이 비워진다
      render(); persist();
    }));
  }));
  // [이벤트 등록] 수동 모드 — 로고 URL 직접 입력 (URL 입력 시 파일 선택 초기화)
  el.manualHomeLogoUrl?.addEventListener('change', e=>{
    const url=e.target.value.trim(); if(!url){ clearManualLogo('home'); return; }
    state.homeLogoManual=url; if(state.manualMode) state.homeLogo=url; if(el.manualHomeLogo) el.manualHomeLogo.value=''; render(); persist();
  });
  el.manualAwayLogoUrl?.addEventListener('change', e=>{
    const url=e.target.value.trim(); if(!url){ clearManualLogo('away'); return; }
    state.awayLogoManual=url; if(state.manualMode) state.awayLogo=url; if(el.manualAwayLogo) el.manualAwayLogo.value=''; render(); persist();
  });
  el.manualHomeLogoUrl?.addEventListener('input', e=>{ if(!e.target.value.trim() && state.homeLogoManual) clearManualLogo('home'); });
  el.manualAwayLogoUrl?.addEventListener('input', e=>{ if(!e.target.value.trim() && state.awayLogoManual) clearManualLogo('away'); });
  el.manualHomeLogoClear?.addEventListener('click', ()=> clearManualLogo('home'));
  el.manualAwayLogoClear?.addEventListener('click', ()=> clearManualLogo('away'));

  // [이벤트 등록] 폰트 프리셋, URL 입력, 로컬 폰트 목록, 파일 업로드
  let dynamicFontLink = null;
  let uploadedFontStyle = null;
  function clearRuntimeFontAssets(){
    if(dynamicFontLink){ dynamicFontLink.remove(); dynamicFontLink = null; }
    if(uploadedFontStyle){ uploadedFontStyle.remove(); uploadedFontStyle = null; }
    if(el.fontFile) el.fontFile.value = '';
  }
  function attachDynamicFontLink(url){
    if(!url) return;
    dynamicFontLink=document.createElement('link');
    dynamicFontLink.rel='stylesheet';
    dynamicFontLink.href=url;
    document.head.appendChild(dynamicFontLink);
  }
  function resetFontToDefault(){
    clearRuntimeFontAssets();
    if(el.fontCssUrl) el.fontCssUrl.value = '';
    if(el.systemFonts) el.systemFonts.value = '';
    if(el.fontPreset) el.fontPreset.value = DEFAULT_FONT_FAMILY;
    state.fontFamily = DEFAULT_FONT_FAMILY;
    render();
    persist();
  }
  /** CSS URL과 폰트 패밀리 입력값을 읽어 동적으로 폰트를 적용 */
  function applyFontFromInputs(){
    const url=el.fontCssUrl?.value.trim();
    const fam=sanitizeFontFamily(el.fontFamily?.value);
    if(!url && !fam){ resetFontToDefault(); return; }
    clearRuntimeFontAssets();
    if(el.systemFonts) el.systemFonts.value = '';
    if(url) attachDynamicFontLink(url);
    if(fam) state.fontFamily=fam;
    render();
    persist();
  }
  el.fontPreset?.addEventListener('change', ()=>{
    if(!el.fontPreset.value) return;
    const option=el.fontPreset.selectedOptions?.[0];
    const fam=sanitizeFontFamily(el.fontPreset.value) || DEFAULT_FONT_FAMILY;
    clearRuntimeFontAssets();
    if(el.fontCssUrl) el.fontCssUrl.value = '';
    if(el.systemFonts) el.systemFonts.value = '';
    state.fontFamily=fam;
    attachDynamicFontLink(option?.dataset?.fontUrl?.trim());
    render(); persist();
  });
  if(el.askLocalFonts) el.askLocalFonts.addEventListener('click', async()=>{
    if(!('queryLocalFonts' in window)){ alert('설치 폰트 읽기를 지원하지 않는 환경입니다.'); return; }
    try{ const fonts=await window.queryLocalFonts(); const fams=[...new Set(fonts.map(f=>f.family))].sort(); el.systemFonts.innerHTML=''; fams.forEach(name=>{ const o=document.createElement('option'); o.value=name; o.textContent=name; el.systemFonts.appendChild(o); }); }
    catch(e){ alert('설치 폰트 권한이 거부되었거나 지원되지 않습니다.'); }
  });
  if(el.systemFonts) el.systemFonts.addEventListener('change', e=>{ clearRuntimeFontAssets(); if(el.fontCssUrl) el.fontCssUrl.value = ''; state.fontFamily=sanitizeFontFamily(e.target.value) || DEFAULT_FONT_FAMILY; render(); persist(); });
  if(el.fontFile) el.fontFile.addEventListener('change', e=>{ const f=e.target.files?.[0]; if(!f) return; if(dynamicFontLink){ dynamicFontLink.remove(); dynamicFontLink = null; } const url=URL.createObjectURL(f); const fam=(f.name.replace(/\.[^.]+$/,'')||'Uploaded').replace(/[^A-Za-z0-9 _-]/g,''); const css=`@font-face{font-family:"${fam}";src:url('${url}');font-weight:100 900;font-style:normal;font-display:swap}`; if(uploadedFontStyle) uploadedFontStyle.remove(); uploadedFontStyle=document.createElement('style'); uploadedFontStyle.textContent=css; document.head.appendChild(uploadedFontStyle); if(el.fontCssUrl) el.fontCssUrl.value = ''; if(el.systemFonts) el.systemFonts.value = ''; state.fontFamily=sanitizeFontFamily(`'${fam}', ${DEFAULT_FONT_FAMILY}`) || `'${fam}', ${DEFAULT_FONT_FAMILY}`; render(); persist(); });
  el.applyFont?.addEventListener('click', applyFontFromInputs);
  el.resetFont?.addEventListener('click', resetFontToDefault);

  document.getElementById('resetApiTeamColors')?.addEventListener('click', () => window.resetFixtureTeamColors?.());
