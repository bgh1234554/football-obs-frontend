// [오른쪽 명단과 하단 선발 목록]
// 오른쪽은 순위표, 피치, 목록 중 하나를 선택한다. 하단은 panels.js가 선발 패널을 선택한 경우에만 목록을 그린다.
// 두 표시 영역은 같은 가공된 명단을 읽되 팀 순서와 표시 가능 인원은 따로 계산한다.
((v) => {
  const { right, page } = v;
  const sides = ['home','away'];
  const name = side => side === 'home' ? '홈' : '원정';

  // 팀 인덱스는 홈 0, 원정 1이다. 하단은 panels.js가 홈/원정 선발 패널에 맞춰 bottomSide를 정한다.
  // 하단 한 팀을 두 페이지로 나눌 때만 bottomPage로 같은 팀 안의 표시 범위를 정한다.
  v.rightSide = 0;
  v.bottomSide = 0;
  v.bottomPage = 0;
  // 카메라 통합·한 팀 기준을 공유하고 실제 피치에서 폭과 행 높이 중 부족한 쪽에 맞춘다.
  function pitchFont(width,height,both) {
    const value = getSetting('watchPitchFont');
    if (value !== 'auto') return Number(value);
    const base = lineupDefaultNameSizes()[both ? 1 : 2];
    const ratio = Math.min(width/400,height/(both ? 570 : 490));
    return Math.max(10,Math.min(22,Math.round(base * Math.sqrt(ratio))));
  }

  // 한 피치에 두 팀을 그릴 때 진영별로 행 간격을 계산한다. 빈 슬롯은 원래 자리를 보존한다.
  function combinedPitch(data, width, height) {
    const pitch = document.createElement('div');
    pitch.className = 'wt-pitch wt-combined dp-lineup-body';
    pitch.innerHTML = buildLineupPitchModeHtml(data,lineupPanelState.lastFixture);
    for (const side of sides) {
      const lineup = data[side+'Lineup'];
      const groups = getFormationLineGroups(lineup.formation);
      const step = (height/2-6)/groups.length;
      const font = pitchFont(width,height,true);
      const token = Math.min(42,Math.max(24,step-2.4*font-10));
      const nodes = pitch.querySelectorAll('.dp-lineup-node.is-'+side);
      const names = pitch.querySelectorAll('.dp-lineup-name-wrap.is-'+side);
      // 화면에 남은 선수의 순번으로 줄을 다시 만들면 퇴장으로 빈 자리가 사라진다. 원래 포메이션의 슬롯을 기준으로 행과 열을 찾는다.
      const assignments = getFormationAssignments(lineup);
      assignments.forEach(({slot},i) => {
        const row = groups.findIndex(line => line.some(s=>s.originalIndex===slot.originalIndex));
        const line = groups[row];
        const col = line.findIndex(s=>s.originalIndex===slot.originalIndex);
        const home = side==='home';
        // 원정은 행과 열을 함께 뒤집어 상대 진영에서도 선수 기준의 좌우 위치를 유지한다.
        const top = (home ? 3+row*step : height-3-(row+1)*step) + token/2+3;
        const left = (home ? col+.5 : line.length-col-.5) * 100 / line.length;
        const marker = nodes[i].nextElementSibling;
        const parts = [nodes[i],names[i]];
        if (marker?.classList.contains('dp-lineup-sub-layer')) parts.push(marker);
        for (const el of parts) {
          el.style.top = top+'px';
          el.style.left = left+'%';
          el.style.setProperty('--lp-token-scale',token/42);
        }
        names[i].style.width = Math.min(font*11,width/line.length-4)+'px';
        names[i].style.transform = 'translate(-50%,'+(token/2+3)+'px)';
        names[i].title = names[i].textContent.trim();
      });
    }
    // 포메이션을 편집 버튼 옆으로 옮겨 팀명과 골키퍼 이름이 겹치지 않게 한다.
    for (const main of pitch.querySelectorAll('.dp-lineup-team-main')) {
      const formation = main.querySelector('.dp-lineup-team-fm');
      if (formation) main.after(formation);
    }
    return pitch;
  }
  /**
   * 경기 ID 없이 수동으로 방송하는 중인지.
   * 경기가 연동되지 않았고, 수동 모드이거나 전술판에 직접 입력한 명단이 있으면 true.
   * 이때 같이보기는 API 명단 대신 전술판에 저장한 명단(v.rosterData)을 읽는다.
   */
  v.manualRoster = () => !lineupPanelState.lastFixture && (state.manualMode || sides.some(tacticsIsManualLineupSide));
  /**
   * 같이보기가 그릴 명단 데이터.
   *   - 경기 연동 중: 수동 입력까지 합친 현재 경기 데이터를 그대로 쓴다.
   *   - 수동 방송: 전술판 명단을 경기 데이터와 같은 모양으로 만든다. 팀 이름은 점수판 이름,
   *     grid는 포메이션에서 계산하고, 이름을 입력하지 않은 포지션(예시 선수)은 뺀다.
   * 선발 목록, 교체 명단, 이름 줄이기(shortNameFor)가 모두 이 함수로 같은 데이터를 읽는다.
   *
   * @returns {object} matchInfo와 homeLineup/awayLineup을 가진 경기 데이터.
   */
  v.rosterData = () => {
    if (!v.manualRoster()) return lineupPanelState.lastEffectiveData;
    const data = {matchInfo:{}};
    for (const side of sides) {
      data.matchInfo[side+'TeamName'] = state[side+'Name'] || name(side);
      const team = tacticsState.lineup?.[side];
      if (!team?._manual) continue;
      const grids = buildManualGridValues(team.formation);
      data[side+'Lineup'] = {
        formation:team.formation,coach:team.coach,substitutes:team.bench,
        startXi:team.players.map((player,i)=>({...player,grid:grids[i]})).filter(player=>player._enteredName)
      };
    }
    return data;
  };

  /**
   * 선발 목록 마지막 줄의 감독 행. 선수 행과 같은 행 상자와 포지션 배지("감독") 뒤에 바로 이름을 둔다.
   * 감독은 사진과 등번호가 없으므로 그 칸은 만들지 않는다.
   * 선수 메뉴가 열리지 않도록 .dp-item은 붙이지 않는다(모양은 css/watch.css가 같은 값을 준다).
   *
   * @param {object} [team] homeLineup/awayLineup. coach가 없으면 "미정".
   * @returns {string} .wt-coach 행 HTML.
   */
  function coachRow(team) {
    return '<div class="wt-coach"><span class="dp-grid-slot-label">감독</span>'+
      '<span class="wt-coach-name">'+dpEscape(getCoachName(team) || '미정')+'</span></div>';
  }
  function squad(side, pitch, data) {
    const raw = lineupPanelState.lastFixture;
    const team = data?.[side+'Lineup'];
    if (pitch && canRenderPitchMode(team)) {
      return '<div class="wt-pitch dp-lineup-body">'+buildSingleSidePitchHtml(side,data,raw)+'</div>';
    }
    const heading = buildLineupSideHeaderHtml(side,data ? getTeamName(data,side) : name(side),team?.formation,true,team);
    const roles = team?.formation ? getFormationSlotLabels(team.formation) : [];
    const players = getOrderedLineupPlayers(team?.startXi || []);
    const grids = roles.length ? buildManualGridValues(team.formation) : [];
    const list = players.map((player,i) => {
      const slot = grids.indexOf(player.grid);
      return lpBuildRosterRowHtml(player,'starter',side,roles[slot < 0 ? i : slot] || player.pos || '–');
    }).join('');
    const colors = getLineupSideColors(data, side);
    // 포지션 배지는 평소 흐린 강조색이고 가리킨 행만 팀 컬러가 된다. 글자색은 포메이션 설정(syncPositionLabelColors)과
    // 같이 등번호 색이 팀 컬러와 대비가 부족하면 흑백 중 읽히는 쪽을 쓴다.
    const ink = teamColorContrastRatio(colors.bg,colors.text)>=4.5 ? colors.text : teamColorReadableText(colors.bg);
    return '<section class="wt-team" style="--position-accent:'+dpEscape(colors.bg)+';--position-team:'+dpEscape(colors.bg)+
      ';--position-ink:'+dpEscape(ink)+'" data-lineup-side="'+side+'">'+heading+
      '<div class="wt-list">'+(list || buildEmptyHtml('선발 명단 없음'))+
      coachRow(team)+'</div></section>';
  }

  // 팀명과 선수명 모두 아이콘을 제외한 실제 이름 칸을 기준으로 줄인다.
  function fittedSize(label, minScale, reserve = 0, precision = 10) {
    const size = parseFloat(getComputedStyle(label).fontSize);
    return Math.max(size * minScale, Math.floor(size * (label.clientWidth - reserve) / label.scrollWidth * precision) / precision);
  }

  // 포메이션과 전환 버튼, 로고가 모두 배치된 뒤 남은 폭만큼 팀명 글자를 맞춘다.
  // 패널을 다시 그리거나 창을 넓히면 원래 크기부터 측정해 이전 축소값을 남기지 않는다.
  v.fitTeamLabels = labels => {
    for (const label of labels) label.style.removeProperty('--wt-team-size');
    const changes = [];
    for (const label of labels) {
      const width = label.clientWidth;
      if (!width || label.scrollWidth <= width) continue;
      changes.push([label, fittedSize(label,0,2)]);
    }
    for (const [label, size] of changes) label.style.setProperty('--wt-team-size', Math.max(11,size)+'px');
  };

  // 하단에서 득점·도움 아이콘이 있는 이름은 두 팀 배치 판정에서 넘침을 허용한다.
  v.hasAttackMark = label => !!label.parentElement.querySelector('.dp-event-assist,.dp-event-goal:not(.dp-event-own-goal)');

  // [이름 공간이 부족할 때의 처리 순서] 오른쪽 목록과 하단 명단이 같은 순서를 쓴다.
  // 1) 글자 크기를 원래의 85%까지 줄인다. 같은 목록 안에서 크기 차이가 눈에 띄지 않는 범위다.
  // 2) 가로로 90%까지 좁힌다. 1)과 합쳐 원래 폭의 약 77%까지 수용한다.
  // 3) 풀네임을 표시 중이면 그 선수만 단축명(name, 예: H. 카마라)으로 바꾼 뒤 1)~2)를 다시 시도한다.
  // 4) 그래도 넘치면 좌우로 왕복한다. 스트리머가 전체 이름을 확인할 방법이 없으므로 말줄임은 쓰지 않는다.
  // FIT_FONT_MIN    - 1) 단계에서 줄일 수 있는 최소 글자 크기 비율.
  // FIT_CONDENSE_MIN - 2) 단계에서 가로로 좁힐 수 있는 최소 비율. 이보다 더 좁히면 글자가 눌려 보인다.
  const FIT_FONT_MIN = .85, FIT_CONDENSE_MIN = .9;
  // 3) 단계에서 단축명으로 바꾼 이름표의 원래 HTML. 다시 맞출 때 resetName()이 되돌린다.
  // 이름표 요소가 사라지면 함께 지워지도록 WeakMap에 둔다.
  const originalNames = new WeakMap();
  /**
   * 3) 단계에서 쓸 단축명을 찾는다.
   *
   * 조건:
   *   - 행의 선수 ID(없으면 API 원본 이름)로 표시 데이터에서 선수를 찾는다.
   *   - 닉네임을 정한 선수는 사용자가 고른 이름이므로 바꾸지 않는다.
   *   - 단축명이 지금 이름보다 짧을 때만 쓴다. 이미 단축명이면 빈 문자열.
   *
   * @param {HTMLElement} label .dp-item-name 요소.
   * @returns {string} 바꿀 단축명. 바꿀 필요가 없으면 빈 문자열.
   */
  function shortNameFor(label) {
    const row = label.closest('[data-player-id]');
    if (!row) return '';
    const id = Number(row.dataset.playerId) || 0;
    // ID가 0인 선수의 닉네임은 API 원본 이름으로 저장된다(getPlayerNickname 두 번째 인자).
    if (typeof getPlayerNickname === 'function' && getPlayerNickname(id, row.dataset.playerOrigName)) return '';
    const team = v.rosterData()?.[row.dataset.playerSide+'Lineup'];
    const player = [...(team?.startXi || []),...(team?.substitutes || [])].find(p =>
      id ? Number(p.playerId) === id : (p.name || p.playerName) === row.dataset.playerOrigName);
    const short = player?.name ? formatPlayerDisplayName(player.name) : '';
    return short && short.length < label.textContent.trim().length ? short : '';
  }
  /**
   * fitName()이 바꾼 것을 모두 되돌린다: 왕복 트랙, 단축명, 축소 글자 크기, 가로 압축.
   * 창 크기나 글자 설정이 바뀐 뒤 다시 맞출 때 이전 결과가 남지 않도록 항상 먼저 부른다.
   *
   * @param {HTMLElement} label
   */
  function resetName(label) {
    const track = label.querySelector('.wt-name-track');
    if (track) track.replaceWith(...track.childNodes);
    if (originalNames.has(label)) {
      label.innerHTML = originalNames.get(label);
      originalNames.delete(label);
    }
    label.classList.remove('wt-name-tight','wt-name-moving');
    for (const prop of ['--wt-fit-size','flex','max-width','width','transform','transform-origin','margin-right']) label.style.removeProperty(prop);
  }
  /**
   * 1)~2) 단계. 글자를 FIT_FONT_MIN까지 줄이고, 그래도 넘치면 FIT_CONDENSE_MIN까지 가로로 좁힌다.
   *
   * 참고:
   *   - 가로 압축은 transform이라 레이아웃 폭은 그대로다. 그래서 폭을 전체 이름 폭으로 고정하고,
   *     줄어든 만큼 오른쪽 여백을 음수로 줘서 뒤따르는 교체 시각·아이콘이 이름 바로 뒤에 붙게 한다.
   *   - 필요한 압축 비율이 한도보다 작으면 아무것도 적용하지 않고 false를 돌려 다음 단계로 넘긴다.
   *
   * @param {HTMLElement} label
   * @returns {boolean} 이 단계로 다 들어갔으면 true.
   */
  function shrinkName(label) {
    label.style.setProperty('--wt-fit-size',fittedSize(label,FIT_FONT_MIN,1)+'px');
    label.classList.add('wt-name-tight');
    if (label.scrollWidth <= label.clientWidth) return true;
    // 정수 단위 측정에서 잘리는 마지막 글자도 조판 폭에 포함한다.
    const fullWidth = label.scrollWidth + 2;
    const ratio = label.clientWidth / fullWidth;
    if (ratio < FIT_CONDENSE_MIN) return false;
    // 변환은 화면에 그리는 폭만 바꾼다. 줄어든 만큼 오른쪽 여백도 빼야 교체 시각과 아이콘이 이름 바로 뒤에 붙는다.
    Object.assign(label.style,{flex:'none',maxWidth:'none',width:fullWidth+'px',transformOrigin:'left',
      transform:'scaleX('+ratio+')',marginRight:-(fullWidth-label.clientWidth)+'px'});
    return true;
  }
  /**
   * 이름표 하나를 칸에 맞춘다. 위의 1)~4) 순서를 차례로 시도하고, 맞는 단계에서 멈춘다.
   * 오른쪽 목록, 하단 선발, 하단 교체 명단, 감독 이름이 모두 이 함수를 쓴다.
   *
   * 참고:
   *   - 숨은 요소(clientWidth 0)나 이미 들어가는 이름은 건드리지 않는다.
   *   - 넘치는 이름은 title에 전체 이름을 남긴다.
   *   - 주장 표시(C)는 단축명으로 바꿀 때도 유지한다.
   *   - 움직임 줄이기 설정이면 4) 대신 들어갈 때까지 글자를 줄인다.
   *
   * @param {HTMLElement} label .dp-item-name 또는 .wt-coach-name.
   */
  v.fitName = label => {
    resetName(label);
    if (!label.clientWidth || label.scrollWidth <= label.clientWidth) return;
    label.title = label.textContent.trim();
    if (shrinkName(label)) return;
    const short = label.matches('.dp-item-name') && shortNameFor(label);
    if (short) {
      originalNames.set(label,label.innerHTML);
      const captain = label.querySelector('.dp-roster-captain');
      label.replaceChildren(...(captain ? [captain] : []),short);
      label.classList.remove('wt-name-tight');
      label.style.removeProperty('--wt-fit-size');
      if (label.scrollWidth <= label.clientWidth || shrinkName(label)) return;
      for (const prop of ['flex','max-width','width','transform','transform-origin','margin-right']) label.style.removeProperty(prop);
    }
    // 움직임 줄이기 설정에서는 왕복 대신 남은 폭에 맞을 때까지 글자를 줄인다.
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      label.style.setProperty('--wt-fit-size',fittedSize(label,0,1)+'px');
      label.classList.add('wt-name-tight');
      return;
    }
    // 4) 85% 크기에서 넘치는 만큼만 왕복한다. 양 끝에서 잠시 멈춰 처음과 끝을 읽을 수 있게 한다.
    const text = document.createElement('span');
    text.className = 'wt-name-track';
    text.append(...label.childNodes);
    label.append(text);
    label.classList.add('wt-name-moving');
    const distance = Math.max(0,text.scrollWidth-label.clientWidth);
    text.style.setProperty('--wt-travel',-distance+'px');
    text.style.animationDuration = Math.min(8,Math.max(3,distance/30+1.5))+'s';
  };
  // 교체 명단은 카메라와 공유하므로 영역을 다시 재거나 원래 화면으로 돌려주기 전에 원래 구조를 복구한다.
  v.restoreScorerNames = list => {
    for (const label of list.querySelectorAll('.wt-name-tight,.wt-name-moving')) resetName(label);
    for (const label of list.querySelectorAll('.dp-item-name')) {
      if (originalNames.has(label)) resetName(label);
    }
  };

  // 1. 오른쪽은 피치 사용 가능 여부와 두 팀의 최소 높이를, 하단은 한 팀당 확보할 수 있는 폭을 검사한다.
  // 2. 예상한 열 수로 먼저 그린 뒤 긴 이름이 잘리면 하단을 한 팀씩 다시 그린다.
  // 3. 확정된 배치를 순환 타이머에 전달하고 팀 전환 버튼까지 넣은 뒤 제목 폭을 측정한다.
  function draw(target, vertical) {
    const w = target.clientWidth, h = target.clientHeight;
    const s = v.box.scale;
    const pitch = vertical && (getSetting('watchPitch') === 'pitch' ||
      (getSetting('watchPitch') === 'auto' && w >= 470*s && h >= 500*s));
    const data = v.rosterData();
    const field = pitch && !v.manualRoster() && sides.every(side => canRenderPitchMode(data?.[side+'Lineup']));
    // 목록은 팀별 제목과 12행(감독 포함)의 최소 글자 높이, 행 테두리와 간격을 먼저 확보한다.
    const compact = vertical && !field && h < 680*s;
    const headerHeight = compact ? Math.max(24,27*s) : 32*s;
    const minRow = Math.max(12,18*s)*1.1 + 3;
    const fitsLists = h >= 2*(headerHeight + 12*minRow + 2) + 2 + (v.rightSingle ? 10*s : 0);
    target.classList.toggle('wt-compact',compact && fitsLists);
    // 하단 선발은 교체 명단처럼 팀별 패널이라 항상 한 팀만 그린다.
    let both = vertical && (field ? getSetting('watchPitchTeams')==='both' && h >= 675*s : fitsLists);
    const selected = vertical ? v.rightSide : v.bottomSide;
    const cap = getSetting(vertical ? 'watchRightFont':'watchBottomFont') * s;
    function render() {
      const sideHeader = !vertical && page.classList.contains('wt-low');
      const room = w - (sideHeader ? 138 : 0);
      const split = !vertical && !both && room < (h < 155*s ? 4 : 3)*235*s;
      const cols = vertical ? 1 : both || split ? 2 : h < 155*s ? 4 : 3;
      const header = vertical ? Math.min(both ? headerHeight : 32*s,h*.2) : Math.max(35,32*s);
      const rowFont = ((h-2)/2-header-2-12*(compact?3:4))/13.2;
      const widthFont = vertical ? cap : room / (both ? 2 : 1) / cols / 14;
      const fs = Math.min(cap,widthFont,vertical && both ? rowFont : (h-(sideHeader?0:header)-3)*cols*(split?2:1)/15.5);
      target.style.setProperty('--wt-header',header+'px');
      target.style.setProperty('--wt-font',Math.max(11*s,fs)+'px');
      target.style.setProperty('--wt-cols',cols);
      if (both && field) {
        target.replaceChildren(combinedPitch(data,w,h));
      } else {
        target.innerHTML = (both ? sides : [sides[selected]]).map(side => squad(side,field,data)).join('');
      }
      // 하단을 분할하면 선발 11명과 감독을 여섯 행씩 두 페이지로 나눈다. 넓어진 뒤에는 첫 페이지로 되돌린다.
      if (!vertical) {
        v.bottomSplit=split;
        if (!split) v.bottomPage=0;
        if (split) {
          const list=target.querySelector('.wt-list');
          list.style.gridTemplateRows='repeat(3,minmax(0,1fr))';
          [...list.children].forEach((row,i)=>{ if (Math.floor(i/6)!==v.bottomPage) row.remove(); });
        }
      }
    }
    render();
    if (field) {
      target.style.setProperty('--lp-name-base-size',pitchFont(w,h,both)+'px');
      fitLineupNamePills(target);
    }
    for (const section of target.querySelectorAll('.wt-team')) {
      const label = section.querySelector('.dp-side-name');
      const colors = getLineupSideColors(data,section.dataset.lineupSide);
      label.style.backgroundColor = colors.bg;
      label.style.color = colors.text;
      teamOutlineLowContrast(label,colors.bg,colors.text,teamPanelBackground(section));
    }
    if (vertical) v.rightSingle = !both;
    for (const el of target.querySelectorAll('.dp-item-name,.wt-coach-name')) v.fitName(el);
    // 오른쪽은 팀 전환, 하단은 한 팀을 나눈 경우의 다음 페이지 버튼만 둔다. 팀 전환은 패널 선택이 맡는다.
    if (vertical ? !both : v.bottomSplit) {
      const swap = document.createElement('button');
      swap.className = 'wt-btn wt-control wt-swap';
      const split = !vertical && v.bottomSplit;
      swap.textContent = split ? name(sides[selected])+' '+(v.bottomPage+1)+'/2 ›' : name(sides[1-selected])+' ↔';
      swap.title = split ? '다음 선발 명단' : '표시 팀 전환';
      swap.onclick = () => {
        if (vertical) v.rightSide ^= 1;
        else v.bottomPage ^= 1;
        swap.remove();
        draw(target,vertical);
        if (!vertical) page.dispatchEvent(new Event('watch:bottom-page'));
      };
      const strip = !vertical && page.classList.contains('wt-low') && page.querySelector('.wt-strip');
      (strip || target.querySelector('.dp-side-header') || target).append(swap);
    }
    v.fitTeamLabels(target.querySelectorAll('.wt-team .dp-side-name'));
  }
  v.drawLineup = target => draw(target,false);
  const standings = document.createElement('button');
  standings.id='wt-standings';
  standings.type='button';
  standings.setAttribute('aria-controls','wt-right');
  standings.setAttribute('aria-pressed','false');
  // 글자 대신 카메라 뷰/대시보드 뷰와 같은 순위표 아이콘(stat-cycle.js _STAT_CYCLE_ICONS)을 쓴다. 이름은 aria-label과 title로 알린다.
  standings.innerHTML=_STAT_CYCLE_ICONS.standings.replace('<svg ','<svg aria-hidden="true" ');
  standings.setAttribute('aria-label','순위표');
  document.getElementById('wt-actions').prepend(standings);
  standings.onclick = () => {
    standings.setAttribute('aria-pressed',String(standings.getAttribute('aria-pressed')!=='true'));
    v.drawRight();
  };
  // 순위표를 열어 둔 상태에서 경기 데이터가 갱신되면 기존 컨테이너를 재사용한다. 지원하지 않는 경기로 바뀌면 명단 표시로 복귀한다.
  v.drawRight = () => {
    if (!v.active() || !v.box) return;
    const fixture = window._eventsLastData || lineupPanelState.lastEffectiveData;
    standings.disabled = !window.scoreaxisStandingsHasEmbeds?.(fixture);
    if (standings.disabled) standings.setAttribute('aria-pressed','false');
    const showing = standings.getAttribute('aria-pressed')==='true';
    standings.title = standings.disabled ? '순위표: 지원하지 않는 경기' : showing ? '순위표 닫기' : '오른쪽 순위표 열기';
    if (showing) {
      v.rightSingle=false;
      let table = right.querySelector('.wt-standings');
      if (!table) {
        table=document.createElement('section');
        table.className='wt-standings';
        right.replaceChildren(table);
      }
      window.renderWatchStandings(table,fixture);
      return;
    }
    page.classList.toggle('wt-sub',getSetting('watchMarks')==='sub');
    if (v.lineupAt('right')) draw(right,true);
    else { right.replaceChildren(); v.rightSingle=false; }
    // 피치가 그려진 뒤에야 한 팀 교대 타이머를 시작할 수 있다(panels.js syncRightTimer).
    v.syncRightTimer?.();
  };
  let pending;
  // 한 번의 경기 갱신에서 명단과 설정 이벤트가 연이어 올 수 있어 마지막 요청만 다음 프레임에 그린다.
  function queueRight() {
    cancelAnimationFrame(pending);
    if (v.active()) pending=requestAnimationFrame(v.drawRight);
  }
  page.addEventListener('watch:layout',queueRight);
  document.addEventListener('page:activated',() => {
    if (!v.active()) {
      standings.setAttribute('aria-pressed','false');
      right.querySelector('.wt-standings')?.remove();
    }
  });
  document.addEventListener('lineup:updated',queueRight);
  document.addEventListener('settings:change',e => {
    if (['watchLocation','watchPitch','watchPitchTeams','watchPitchFont','watchRightFont','watchMarks','teamName','lineup','lineupHideInitial','lineupNode'].includes(e.detail.category)) queueRight();
  });
  v.drawRight();
})(WatchView);
