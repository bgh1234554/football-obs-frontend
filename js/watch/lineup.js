// [오른쪽 명단과 하단 선발 목록]
// 오른쪽은 순위표, 피치, 목록 중 하나를 선택한다. 하단은 panels.js가 선발 패널을 선택한 경우에만 목록을 그린다.
// 두 표시 영역은 같은 가공된 명단을 읽되 팀 순서와 표시 가능 인원은 따로 계산한다.
((v) => {
  const { right, page } = v;
  const sides = ['home','away'];
  const name = side => side === 'home' ? '홈' : '원정';

  // 팀 인덱스는 홈 0, 원정 1이다. 하단 한 팀을 두 페이지로 나눌 때만 bottomPage로 같은 팀 안의 표시 범위를 정한다.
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
    return pitch;
  }
  function squad(side, pitch) {
    const data = lineupPanelState.lastEffectiveData;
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
    return '<section class="wt-team" style="--position-accent:'+dpEscape(colors.bg)+'" data-lineup-side="'+side+'">'+heading+
      '<div class="wt-list">'+(list || buildEmptyHtml('선발 명단 없음'))+
      '<div class="wt-coach">감독　<span>'+dpEscape(getCoachName(team) || '미정')+'</span></div></div></section>';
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

  // 하단에서 득점이나 도움 때문에 좁아진 이름만 움직인다. 카드와 평점은 이름 바깥에 그대로 둔다.
  v.hasAttackMark = label => !!label.parentElement.querySelector('.dp-event-assist,.dp-event-goal:not(.dp-event-own-goal)');
  v.fitScorerName = label => {
    if (!label.clientWidth || !v.hasAttackMark(label) || matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    if (label.scrollWidth <= label.clientWidth) return false;
    label.style.setProperty('--wt-fit-size',fittedSize(label,.9,1)+'px');
    label.classList.add('wt-name-tight');
    if (label.scrollWidth <= label.clientWidth) return true;
    const text = document.createElement('span');
    text.className = 'wt-name-track';
    text.append(...label.childNodes);
    label.append(text);
    const distance = Math.max(0,text.scrollWidth-label.clientWidth);
    text.style.setProperty('--wt-travel',-distance+'px');
    text.style.animationDuration = Math.min(8,Math.max(3,distance/30+1.5))+'s';
    return true;
  };
  // 교체 명단은 카메라와 공유하므로 영역을 다시 재거나 원래 화면으로 돌려주기 전에 원래 구조를 복구한다.
  v.restoreScorerNames = list => {
    for (const label of list.querySelectorAll('.wt-name-tight')) {
      const text = label.querySelector('.wt-name-track');
      if (text) text.replaceWith(...text.childNodes);
      label.style.removeProperty('--wt-fit-size');
      label.classList.remove('wt-name-tight');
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
    const data = lineupPanelState.lastEffectiveData;
    const field = pitch && sides.every(side => canRenderPitchMode(data?.[side+'Lineup']));
    // 목록은 팀별 제목과 12행(감독 포함)의 최소 글자 높이, 행 테두리와 간격을 먼저 확보한다.
    const compact = vertical && !field && h < 680*s;
    const headerHeight = compact ? Math.max(24,27*s) : 32*s;
    const minRow = Math.max(12,18*s)*1.1 + 3;
    const fitsLists = h >= 2*(headerHeight + 12*minRow + 2) + 2 + (v.rightSingle ? 10*s : 0);
    target.classList.toggle('wt-compact',compact && fitsLists);
    let both = vertical ? (field ? getSetting('watchPitchTeams')==='both' && h >= 675*s : fitsLists) :
      getSetting('watchTeams') === 'both' && h >= 192*s && w >= 1250*s;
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
        target.innerHTML = (both ? sides : [sides[selected]]).map(side => squad(side,field)).join('');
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
    if (!vertical && both && [...target.querySelectorAll('.dp-item-name')].some(el=>el.scrollWidth>el.clientWidth*1.06 && !v.hasAttackMark(el))) {
      both = false;
      render();
    }
    for (const section of target.querySelectorAll('.wt-team')) {
      const label = section.querySelector('.dp-side-name');
      const colors = getLineupSideColors(data,section.dataset.lineupSide);
      label.style.backgroundColor = colors.bg;
      label.style.color = colors.text;
      teamOutlineLowContrast(label,colors.bg,colors.text,teamPanelBackground(section));
    }
    if (vertical) v.rightSingle = !both;
    else v.bottomSingle = !both;
    for (const el of target.querySelectorAll('.dp-item-name,.wt-coach span')) {
      if (el.scrollWidth <= el.clientWidth) continue;
      el.title = el.textContent.trim();
      if (!vertical && el.classList.contains('dp-item-name') && v.fitScorerName(el)) continue;
      if (el.scrollWidth > el.clientWidth/.94) {
        el.style.fontSize = fittedSize(el,.76,0,1)+'px';
      }
      // 정수 단위 측정에서 잘리는 마지막 글자도 조판 폭에 포함한다.
      const fullWidth = el.scrollWidth + 2;
      const ratio = el.clientWidth/fullWidth;
      if (el.scrollWidth < el.clientWidth) continue;
      // 이름의 원래 폭에서 먼저 조판해야 말줄임표까지 압축하는 현상을 피할 수 있다.
      if (ratio >= .74) {
        const gap = fullWidth-el.clientWidth;
        el.style.flex = 'none';
        el.style.maxWidth = 'none';
        el.style.width = fullWidth+'px';
        // 변환은 화면에 그리는 폭만 바꾼다. 줄어든 만큼 오른쪽 여백도 빼야 교체 시각과 아이콘이 이름 바로 뒤에 붙는다.
        el.style.transformOrigin = 'left';
        el.style.transform = 'scaleX('+ratio+')';
        el.style.marginRight = -gap+'px';
      }
    }
    if (!both) {
      const swap = document.createElement('button');
      swap.className = 'wt-btn wt-control wt-swap';
      const split = !vertical && v.bottomSplit;
      swap.textContent = split ? name(sides[selected])+' '+(v.bottomPage+1)+'/2 ›' : name(sides[1-selected])+' ↔';
      swap.title = split ? '다음 선발 명단' : '표시 팀 전환';
      swap.onclick = () => {
        if (vertical) v.rightSide ^= 1;
        else if (split && !v.bottomPage) v.bottomPage=1;
        else { v.bottomPage=0; v.bottomSide ^= 1; }
        swap.remove();
        draw(target,vertical);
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
  standings.textContent='순위표';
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
    standings.title = standings.disabled ? '지원하지 않는 경기' : showing ? '순위표 닫기' : '오른쪽 순위표 열기';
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
