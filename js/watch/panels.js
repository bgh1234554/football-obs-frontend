// [같이보기 하단 패널의 렌더링과 자동 순환]
// 1. 경기 데이터로 선택 가능한 목록을 구하고 자동 순환에 포함할 패널을 따로 추린다.
// 2. 선발, 스탯, 이벤트는 하단 크기에 맞춰 구성하고 나머지는 큰 카메라 화면의 요소를 옮겨 쓴다.
// 3. 현재 패널의 마지막 페이지까지 보여 준 뒤 다음 패널로 이동한다. 뷰를 떠나면 옮긴 요소를 돌려놓는다.
// '타구장 소식'은 함께 띄운 다른 경기의 이벤트를 경기마다 차례로 보여 주는 패널 하나로 센다(점수와 경기 목록은 others.js).
// 오른쪽 팀 전환과 하단 패널 전환은 각자 순서를 기억한다. 폴링은 전환 시간을 다시 시작하지 않는다.
((v) => {
  const {page,content,bottom,drawer} = v;
  const labels = {lineup_home:'홈 선발',lineup_away:'원정 선발',...WATCH_PANELS};
  const paths = {
    lineup_home:'M4 3h16v18H4zM4 12h16M9 3v4h6V3M9 21v-4h6v4', lineup_away:'M4 3h16v18H4zM4 12h16M9 3v4h6V3M9 21v-4h6v4',
    others:'M4 5h16v12H4zM8 21h8M12 17v4M9 9l3 2-3 2zM14 11h3',
    grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    pause:'M8 5v14M16 5v14', play:'M7 4v16l12-8z', prev:'M15 5l-7 7 7 7', next:'M9 5l7 7-7 7', close:'M6 6l12 12M18 6 6 18'
  };
  // 패널 아이콘은 카메라 뷰와 같은 것(stat-cycle.js _STAT_CYCLE_ICONS)을 쓰고, 그쪽에 없는 선발/버튼 아이콘만 paths로 그린다.
  const icon = id => _STAT_CYCLE_ICONS[id]?.replace('<svg ', '<svg aria-hidden="true" ')
    || '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="'+(paths[id] || paths.grid)+'"/></svg>';
  const strip = document.createElement('div');
  strip.className = 'wt-strip';
  // 카메라 뷰와 같이 일시정지를 두 개로 나눈다. 패널 전환은 패널 이름 옆, 페이지 전환은 페이지 번호 옆에 둔다.
  strip.innerHTML = '<div class="wt-strip-head"><button id="wt-choose" class="wt-control wt-btn" aria-controls="wt-drawer" type="button" title="클릭하면 다음 패널로 이동합니다. 마우스를 올리거나 ↓ 키로 목록을 엽니다."></button><button class="wt-control wt-btn wt-panel-pause" type="button"></button></div><b></b>';
  bottom.prepend(strip);
  const select = strip.querySelector('#wt-choose'), pause = strip.querySelector('.wt-panel-pause');
  // mode는 사용자가 보던 패널이다. 새 이벤트가 들어오면 hold로 표시만 잠시 바꿔 원래 위치를 보존한다.
  // hold는 이 경기의 새 이벤트면 'events', 다른 점수판 경기면 그 점수판 번호다. 겹쳐 들어온 경기는 holdQueue에서 차례를 기다린다.
  let mode = '', paused = false, timer, rightTimer, hold = false, statPage = 0, pages = 1;
  let frame, fixture, borrowed, anchor, fixturePage=0, otherId=null, holdQueue=[];
  const current = () => window._eventsLastData || lineupPanelState.lastEffectiveData;
  const editing = () => !drawer.hidden || !!document.querySelector('.ev-subst-picker-overlay,.ev-row-menu,.dp-manual-backdrop.open,#settingsBackdrop.open,#fixture-overlay.open,#pmContainer:not(:empty),body.sidebar-open,body.wt-schedule-open,#wt-content .mi-value input,#page-watch .wt-coach-name input');
  const running = () => v.active() && !paused && !editing() && getSetting('watchAuto') === 'on';
  /**
   * 하단 선발 패널 판별. 하단 선발은 교체 명단처럼 홈과 원정을 별도 패널(lineup_home, lineup_away)로 둔다.
   * lineupSide()는 lineup.js가 쓰는 팀 인덱스(홈 0, 원정 1)로 바꾼다. drawPanel()이 그리기 전에
   * v.bottomSide에 넣어, lineup.js가 패널 이름과 같은 팀을 그리게 한다.
   */
  const isLineup = id => id==='lineup_home' || id==='lineup_away';
  const lineupSide = id => id==='lineup_away' ? 1 : 0;
  /**
   * 지금 패널 안에 넘길 페이지가 있는지.
   *   - 선발: 화면이 좁아 한 팀을 두 페이지로 나눈 경우(v.bottomSplit)만.
   *   - 스탯: 페이지가 둘 이상일 때.
   *   - 이벤트·상대전적: paginate()가 계산한 페이지가 둘 이상일 때.
   *   - 최근/예정 경기: 항상 두 페이지.
   *   - 타구장 소식: 한 경기의 페이지가 둘 이상이거나 이벤트가 있는 경기가 둘 이상일 때.
   * 페이지 일시정지 버튼의 표시 여부와, 패널 고정 중에도 타이머를 돌릴지(paging) 판단에 쓴다.
   */
  const hasPages = () => (isLineup(mode) && v.bottomSplit) || (mode==='stats' && pages>1) ||
    (mode in sectionPage && sectionCount>1) || mode==='fixtures' || (mode==='others' && v.others.playing().length>1);
  /**
   * 페이지 전환을 멈춘 패널 모드 목록. 카메라 뷰의 _lpPausedPages와 같은 방식으로 패널별로 기억하며,
   * 다른 경기를 불러오면 update()가 비운다.
   */
  const pagePaused = new Set();
  /**
   * 하단 전환 타이머를 돌려도 되는지.
   *
   * 두 일시정지의 조합:
   *   - 둘 다 해제: 페이지를 넘기고 마지막 페이지 뒤에 다음 패널로 간다.
   *   - 패널만 고정(paused): 넘길 페이지가 있으면 그 패널 안에서만 계속 넘긴다. 없으면 멈춘다.
   *   - 페이지만 고정(pagePaused): 지금 페이지를 설정 간격 동안 보여 준 뒤 다음 패널로 간다.
   *   - 둘 다 고정: 멈춘다.
   * 같이보기가 아니거나, 자동 전환이 꺼졌거나, 편집 창·메뉴가 열려 있으면(editing) 항상 멈춘다.
   */
  const paging = () => v.active() && !editing() && getSetting('watchAuto') === 'on' &&
    (!paused || (hasPages() && !pagePaused.has(mode)));
  const interval = () => getSetting('watchSeconds')*1000;
  /** 타구장 소식에서 볼 점수판. 고른 경기가 없거나 목록에서 빠졌으면 이벤트가 있는 첫 경기다. */
  function viewedOther(id = otherId) {
    const list = v.others.list().filter(v.others.isFixture);
    return list.find(board => board.id===id) || v.others.playing()[0] || list[0] || null;
  }
  function nextOther() {
    const list = v.others.playing();
    return list[list.indexOf(viewedOther())+1] || null;
  }
  function endHold() { hold=false; holdQueue=[]; }
  /** 지금 하단에 이벤트를 보여 주는 경기. 'events'(선택된 경기), 점수판 번호, 다른 패널이면 null이다. */
  const shownKey = () => !v.active() || !drawer.hidden || content.dataset.mode!=='events' ? null
    : content.dataset.other ? Number(content.dataset.other) : 'events';
  const goalKey = board => board===selectedBoard() ? 'events' : board.id;
  const goalPlaying = () => boards.some(board => goalKey(board)===shownKey() && window.goalPlayer?.busy(board));
  /**
   * 점수판을 껐을 때 골 애니메이션을 재생할 자리(js/core/goal-player.js). 그 경기의 이벤트 패널을 연 뒤 그 위에 겹친다.
   * 자동 전환을 멈췄거나 꺼 두었으면 패널을 옮기지 않으므로, 이미 그 경기의 이벤트를 보고 있을 때만 재생한다.
   */
  window.watchGoals = {
    available: board => v.active() && !!v.box && !document.body.classList.contains('watch-board') && !board.state.manualMode
      && (board===selectedBoard() ? !v.manualRoster() && !!current()?.matchInfo : v.others.list().includes(board) && v.others.isFixture(board))
      && (running() || shownKey()===goalKey(board)),
    request(board) { if (running() && hold!==goalKey(board)) startHold(goalKey(board)); },
    shows: board => window.watchGoals.available(board) && shownKey()===goalKey(board),
    /** 앞선 경기의 표시가 끝나기를 기다리는 중인지. */
    waiting: board => holdQueue.includes(goalKey(board)),
    /** @returns {HTMLElement} 이벤트 칸과 같은 자리에 겹친 빈 칸 */
    open() {
      const host = document.createElement('div');
      host.className = 'gt-panel';
      host.setAttribute('aria-hidden','true');
      bottom.append(host);
      window.watchGoals.place(host);
      return host;
    },
    /** 칸을 이벤트 목록 자리에 맞춘다. @returns {string} 크기가 바뀌었는지 비교할 값 */
    place(host) {
      const box = [content.offsetLeft,content.offsetTop,content.offsetWidth,content.offsetHeight];
      ['left','top','width','height'].forEach((side,i) => host.style[side]=box[i]+'px');
      return box.join();
    },
  };
  /**
   * 새 이벤트가 들어온 경기를 잠시 보여 준다. 선택된 경기는 바로 보여 주고, 다른 경기는 앞선 표시가 끝난 뒤 이어서 보여 준다.
   * @param {'events'|number} key 'events' 또는 점수판 번호
   */
  function startHold(key) {
    if (hold && hold!==key) {
      // 골 애니메이션이 나오는 중이면 이 경기의 새 이벤트도 그 장면이 끝난 뒤에 보여 준다.
      if (key!=='events' || goalPlaying()) { if (!holdQueue.includes(key)) holdQueue.push(key); return; }
      holdQueue.unshift(hold);
    }
    hold=key;
    sectionPage[key==='events' ? 'events' : 'others']=0;
    draw(); schedule();
  }
  // 수동 선택은 자동 순환에서 제외한 항목도 허용한다. 선발은 별도 체크박스 대신 라인업 표시 위치를 따른다.
  function modes() {
    const others = v.others.list().some(v.others.isFixture) ? ['others'] : [];
    if (v.manualRoster()) return [...(v.lineupAt('bottom') ? ['lineup_home','lineup_away'] : []),'bench_home','bench_away',...others];
    const list = lpStatAvailableModes(true);
    list.splice(list.indexOf('events')+1 || list.length,0,...others);
    if (v.lineupAt('bottom')) list.unshift(...['home','away']
      .filter(side => lineupPanelState.lastEffectiveData?.[side+'Lineup']?.startXi?.length).map(side => 'lineup_'+side));
    return list;
  }
  /** 이벤트가 하나도 없는 타구장 소식은 차례로 넘길 때 건너뛴다. 목록에서 직접 고르면 볼 수 있다. */
  const hasContent = m => m!=='others' || v.others.playing().length>0;
  function cycle() {
    return modes().filter(m => hasContent(m) && (isLineup(m) || getSetting('watchShow_'+m)==='on'));
  }
  // 이동한 실제 패널을 제자리에 돌려놓아 기존 이벤트 핸들러와 위젯 인스턴스를 유지한다.
  function release() {
    if (borrowed) {
      v.restoreScorerNames(borrowed);
      borrowed.querySelectorAll('.bc-body [data-role]').forEach(el=>delete el.dataset.role);
      borrowed.querySelectorAll('.wt-team-logo,.wt-league-logo').forEach(el=>el.remove());
      borrowed.querySelectorAll('.wt-mi-league').forEach(el=>el.classList.remove('wt-mi-league'));
      // 경기 정보 감독 칸에서 바꾼 제목("첼시 감독")과 이름 크기를 카메라 뷰의 원래 상태("홈 감독")로 되돌린다.
      borrowed.querySelectorAll('.mi-row[data-mi-coach]').forEach(row=>{
        const label=row.querySelector('.mi-label');
        if (label?.dataset.wtOriginal) { label.textContent=label.dataset.wtOriginal; delete label.dataset.wtOriginal; }
        row.querySelectorAll('.mi-label,.mi-value').forEach(resetCoachFit);
        row.querySelector('.mi-label')?.style.removeProperty('box-shadow');
        row.style.removeProperty('--wt-team-bg');
        row.style.removeProperty('--wt-team-ink');
        row.classList.remove('wt-mi-team');
      });
      const badge = borrowed.querySelector('.bc-cycle-title > .lp-previous-match');
      if (badge) badge.parentElement.after(badge);
      // 카메라 뷰에서는 팀 이름까지 제목 메뉴를 여는 영역으로 되돌린다.
      const team = borrowed.querySelector('.bc-cycle-title [data-bench-team]');
      if (team) for (const attr of ['data-team-nickname-side','role','tabindex','aria-label']) team.removeAttribute(attr);
      anchor.replaceWith(borrowed);
      borrowed = null;
      lpStatUpdateVisibility();
    }
  }
  // 원래 부모와 형제 순서를 기억할 수 있도록 주석 노드를 남긴다. 복제본을 쓰면 폴링과 직접 편집이 서로 다른 노드에 반영된다.
  function borrow(selector) {
    const el = document.querySelector('#page-main-big '+selector);
    if (!el) return;
    anchor = document.createComment('같이보기에서 표시 중');
    borrowed = el;
    // 카메라 뷰의 좁은 제목에 맞춰 줄인 팀 이름은 원래 이름으로 되돌린 뒤 이 화면의 폭에 맞춘다.
    el.querySelectorAll('.bc-cycle-title [data-long-name]').forEach(label => { label.textContent = label.dataset.longName; });
    el.replaceWith(anchor);
    content.append(el);
  }
  // 교체로 나간 선수는 나갈 당시 좌표를 우선한다. 포메이션에서 찾지 못하면 교체 슬롯, 등록 포지션 순으로 확인한다.
  function roleFor(team) {
    const slots=team?.formation ? buildManualGridValues(team.formation) : [];
    const roles=team?.formation ? getFormationSlotLabels(team.formation) : [];
    return player=>{
      const pos=player?.pos || player?.position;
      const grid=player?._exitGrid || player?.grid;
      return (grid && roles[slots.indexOf(grid)]) || player?._subSlot || ({G:'GK',D:'DF',M:'MF',F:'FW'})[pos] || pos;
    };
  }
  // 카메라 뷰와 같이 원래 이름부터 다시 측정한다. 창을 넓히면 단축명도 풀네임으로 복원한다.
  function fitFixtureNames() {
    const labels = [...content.querySelectorAll('.tf-opponent,.tf-team .dp-side-name')];
    const long = isLongName('teamName');
    for (const label of labels) {
      label.style.removeProperty('--wt-name-size');
      label.classList.remove('wt-wrap');
      const name = long ? label.dataset.longName : label.dataset.shortName;
      if (name && label.textContent !== name) label.textContent = name;
    }
    // 카드 안의 점수와 날짜가 차지하는 높이를 포함해 실제로 들어가는지 검사한다.
    const text = document.createRange();
    const fits = label => {
      const row = label.closest('.tf-card,.dp-side-header');
      // 두 폭이 정수로 반올림되면 1px 미만의 차이로 발생한 말줄임을 놓친다.
      // 글자와 칸을 같은 화면 좌표에서 비교해 마지막 글자까지 들어가는지 확인한다.
      text.selectNodeContents(label);
      return text.getBoundingClientRect().width <= label.getBoundingClientRect().width &&
        label.scrollWidth <= label.clientWidth && label.scrollHeight <= label.clientHeight + 1 &&
        row.scrollHeight <= row.clientHeight + 1 && row.offsetHeight <= label.closest('.tf-team').clientHeight + 1 &&
        label.offsetHeight <= parseFloat(getComputedStyle(label).lineHeight)*2 + 1 + (label.matches('.dp-side-name') ? 5 : 0);
    };
    let remaining = labels.filter(label=>label.clientWidth && !fits(label)).map(label=>({
      label, size:parseFloat(getComputedStyle(label).fontSize), ratio:label.clientWidth / label.scrollWidth,
      room:label.closest('.tf-team').clientHeight
    }));
    // 읽기와 쓰기를 단계별로 모아 각 카드마다 레이아웃을 다시 계산하지 않는다.
    for (const step of ['single','wrap','small','short']) {
      if (!remaining.length) break;
      for (const {label,size,ratio,room} of remaining) {
        let px = Math.max(11,Math.floor(size * ratio * .97));
        if (step==='wrap' || step==='small') {
          label.classList.add('wt-wrap');
          px = step==='small' ? 11 : Math.min(size,Math.floor(room / 2.5),17);
        } else if (step==='short') {
          if (!long || !label.dataset.shortName || label.dataset.shortName===label.textContent) continue;
          label.textContent = label.dataset.shortName;
          px = 11;
        } else if (px < size*.8) continue;
        label.style.setProperty('--wt-name-size',Math.max(11,px)+'px');
      }
      remaining = remaining.filter(({label})=>!fits(label));
    }
    // 단축명까지 긴 경우에도 세 번째 줄이 점수나 다음 카드 영역을 밀지 않도록 한다.
    for (const {label} of remaining) label.classList.remove('wt-wrap');
  }

  /**
   * 현재 경기 팀 로고(.wt-team-logo[data-side])를 키보드로도 누를 수 있게 한다.
   * 점수판을 끈 상태에서만 로고 교체 메뉴를 열 수 있으므로 그때만 탭 이동 대상(tabIndex 0)이 되고,
   * 점수판이 보이면 탭 순서에서 뺀다. Enter/Space 처리는 아래 content keydown 핸들러가 맡는다.
   *
   * @param {HTMLImageElement} logo
   */
  function syncLogoAction(logo) {
    const usable=!document.body.classList.contains('watch-board');
    logo.setAttribute('role','button');
    logo.setAttribute('aria-label',(logo.dataset.side==='away' ? '원정' : '홈')+' 팀 로고 바꾸기');
    logo.tabIndex=usable ? 0 : -1;
    logo.setAttribute('aria-disabled',String(!usable));
  }

  /**
   * 경기 정보의 홈/원정 감독 칸을 "로고 + 팀 이름 감독 / 감독 이름" 모양으로 바꾸고 글자를 칸에 맞춘다.
   *
   * 처리 순서:
   *   1) 칸 왼쪽에 현재 경기 팀 로고를 넣는다(.wt-team-logo라 점수판을 끈 상태에서는 눌러 로고를 바꿀 수 있다).
   *   2) 제목의 "홈 감독"/"원정 감독"을 "{팀 이름} 감독"으로 바꾼다. 팀 이름은 닉네임과 풀네임 설정을 따른다(getTeamName).
   *      낮은 하단(wt-low)에서 로고가 있으면 제목은 "감독"만 둔다.
   *   3) 제목과 감독 이름을 한 줄로 두고 넘치면 글자를 원래의 80%까지 줄인다.
   *   4) 그래도 넘치는 감독 이름은 띄어쓰기 단위로 두 줄까지 나누고, 두 줄로도 넘치면 다시 줄인다.
   *      선수/팀 이름과 같이 말줄임은 쓰지 않는다.
   *
   * 참고:
   *   - 카메라 뷰에서 빌려온 패널이라 원래 제목은 data-wt-original에 두고 release()가 되돌린다.
   *   - 감독 이름을 직접 입력하는 중(input이 있을 때)에는 크기를 건드리지 않는다.
   */
  // 맞춤으로 바꾼 글자 속성만 지운다. 제목의 style에는 카메라 뷰가 넣은 팀 컬러 막대 색(--mi-label-color)이 있다.
  function resetCoachFit(el) {
    for (const name of ['font-size','white-space','word-break']) el.style.removeProperty(name);
  }
  function arrangeCoachRows() {
    const data=current();
    const rows=[...content.querySelectorAll('.mi-row[data-mi-coach]')];
    for (const row of rows) {
      const side=row.dataset.miCoach;
      const label=row.querySelector('.mi-label'), value=row.querySelector('.mi-value');
      if (!label || !value) continue;
      const url=evResolveTeamLogo({side},data);
      let logo=row.querySelector('.wt-team-logo');
      if (logo && logo.dataset.url!==url) { logo.remove(); logo=null; }
      if (!logo && url) {
        logo=document.createElement('img');
        logo.className='wt-team-logo';
        logo.alt='';
        logo.dataset.url=url;
        logo.dataset.side=side;
        logo.onerror=()=>{logo.hidden=true;};
        syncLogoAction(logo);
        row.prepend(logo);
        if (typeof LogoTrim!=='undefined') LogoTrim.render(logo,url);
        else logo.src=url;
      }
      row.classList.toggle('wt-mi-team',!!logo);
      label.dataset.wtOriginal ||= label.textContent;
      // 낮은 하단(wt-low)은 로고, 제목, 이름이 한 줄에 놓여 감독 이름 자리가 부족하므로 팀은 로고로만 구분하고 제목은 "감독"만 둔다.
      const team=logo && page.classList.contains('wt-low') ? '' : getTeamName(data,side) || label.dataset.wtOriginal.replace(/ 감독$/,'');
      label.textContent=team ? team+' 감독' : '감독';
      for (const el of [label,value]) resetCoachFit(el);
      // 제목은 다른 하단 팀 라벨과 같은 팀 컬러 라벨(배경 = 팀 컬러, 글자 = 등번호 색)로 그린다.
      // 패널 바탕과 팀 컬러가 비슷하면 teamOutlineLowContrast가 글자색 테두리를 더한다.
      if (logo) {
        const colors=getLineupSideColors(data,side);
        row.style.setProperty('--wt-team-bg',colors.bg);
        row.style.setProperty('--wt-team-ink',colors.text);
        teamOutlineLowContrast(label,colors.bg,colors.text,teamPanelBackground(bottom));
      }
    }
    // 읽기와 쓰기를 단계별로 모아 칸마다 레이아웃을 다시 계산하지 않는다.
    const targets=rows.flatMap(row=>[...row.querySelectorAll('.mi-label,.mi-value')]).filter(el=>!el.querySelector('input'));
    const over=el=>el.scrollWidth>el.clientWidth+1;
    const shrink=targets.filter(over).map(el=>[el,parseFloat(getComputedStyle(el).fontSize),el.clientWidth/el.scrollWidth]);
    for (const [el,size,ratio] of shrink) el.style.fontSize=Math.max(size*.8,Math.floor(size*ratio*10)/10)+'px';
    const wrap=shrink.map(([el])=>el).filter(el=>el.matches('.mi-value') && over(el));
    for (const el of wrap) { el.style.fontSize=''; el.style.whiteSpace='normal'; el.style.wordBreak='keep-all'; }
    const tall=wrap.filter(el=>over(el) || el.offsetHeight>parseFloat(getComputedStyle(el).lineHeight)*2+1 || el.parentElement.scrollHeight>el.parentElement.clientHeight+1);
    for (const el of tall) {
      const size=parseFloat(getComputedStyle(el).fontSize);
      el.style.fontSize=Math.max(11,size*Math.min(el.clientWidth/el.scrollWidth,el.parentElement.clientHeight/el.parentElement.scrollHeight,.8))+'px';
    }
  }
  /**
   * 경기 정보의 대회 칸 왼쪽에 리그 로고를 넣는다. 감독 칸과 같은 "로고 + 제목 / 값" 배치를 쓴다.
   *
   * 참고:
   *   - 카메라 뷰 마크업에는 대회 칸 표시가 따로 없어 제목 글자("대회")로 찾는다.
   *   - 로고 주소가 없거나 불러오지 못하면 로고 없이 원래 배치로 둔다. release()가 로고와 클래스를 지운다.
   */
  function arrangeLeagueRow() {
    const row=[...content.querySelectorAll('.mi-row')].find(el=>el.querySelector('.mi-label')?.textContent.trim()==='대회');
    if (!row) return;
    const url=current()?.matchInfo?.leagueLogoUrl || '';
    let logo=row.querySelector('.wt-league-logo');
    if (logo && logo.dataset.url!==url) { logo.remove(); logo=null; }
    if (!logo && url) {
      logo=document.createElement('img');
      logo.className='wt-league-logo';
      logo.alt='';
      logo.dataset.url=url;
      logo.onerror=()=>{logo.hidden=true;row.classList.remove('wt-mi-league');};
      row.prepend(logo);
      if (typeof LogoTrim!=='undefined') LogoTrim.render(logo,url);
      else logo.src=url;
    }
    row.classList.toggle('wt-mi-league',!!logo && !logo.hidden);
  }
  // 카메라의 세로 명단을 빌려올 때 하단 높이에 맞춰 위에서 아래로 채울 행 수를 정한다.
  // 교체 명단 한 칸의 최소 폭(em)과, 표시(교체 시각/카드/아이콘/평점/포지션)가 많은 행에서도 남길 이름 폭(em).
  // 4.5em은 한글 4~5자, 즉 단축명(예: 'J. 고메스')이 75% 축소 안에서 들어가는 정도다.
  const BENCH_COL_MIN_EM = 9, BENCH_NAME_MIN_EM = 4.5;
  function arrangeBench() {
    // 카메라용 출처 버튼은 제목의 다음 형제다. 가로 명단에서는 별도 열이 되지 않도록 제목 안에 둔다.
    const badge = content.querySelector('.bc-cycle-title + .lp-previous-match');
    if (badge) badge.previousElementSibling.append(badge);
    for (const el of content.querySelectorAll('.bc-cycle-title [data-bench-team],[data-injury-side],.tf-team[data-fixture-side]')) {
      const side=el.dataset.benchTeam || el.dataset.injurySide || el.dataset.fixtureSide;
      if (el.dataset.benchTeam) {
        el.dataset.teamNicknameSide = side;
        el.setAttribute('role','button');
        el.tabIndex = 0;
        el.setAttribute('aria-label', (side === 'home' ? '홈' : '원정') + ' 팀 닉네임 편집');
      }
      const colors = getLineupSideColors(current(),side);
      const header=el.closest('.bc-cycle-title') || el.querySelector('.dp-side-header');
      if (header && side) {
        const url=evResolveTeamLogo({side},current());
        const old=header.querySelector('.wt-team-logo');
        if (old?.dataset.url!==url) {
          old?.remove();
          if (url) {
            const logo=document.createElement('img');
            logo.className='wt-team-logo';
            logo.alt='';
            logo.dataset.url=url;
            // 점수판을 끈 상태에서 누르면 점수판 로고 칸과 같은 로고 교체 메뉴를 연다(아래 클릭 처리).
            logo.dataset.side=side;
            logo.onerror=()=>{logo.hidden=true;};
            syncLogoAction(logo);
            header.prepend(logo);
            if (typeof LogoTrim!=='undefined') LogoTrim.render(logo,url);
            else logo.src=url;
          }
        }
      }
      el.style.setProperty('--wt-team-bg',colors.bg);
      el.style.setProperty('--wt-team-ink',colors.text);
      const label = el.querySelector('.dp-side-name,.tf-team-name') || el;
      teamOutlineLowContrast(label,colors.bg,colors.text,teamPanelBackground(bottom));
    }
    // 창모드에서 세 명 이상이면 최소 세 줄을 확보한다. 저장한 글씨 크기는 바꾸지 않는다.
    const injuries = [...content.querySelectorAll('.ic-list')];
    if (injuries.length && injuries.some(el=>el.querySelectorAll('.dp-item').length>=3)) {
      const available = Math.min(...injuries.map(el=>el.parentElement.clientHeight));
      const cap = (available-11)/3/1.5;
      if (cap>0) content.style.fontSize=Math.min(getSetting('watchOtherFont')*v.box.scale,cap)+'px';
    }
    for (const label of content.querySelectorAll('.mi-row[data-mi-coach] .mi-label')) {
      const accent = getComputedStyle(label).getPropertyValue('--mi-label-color').trim();
      const contrast = teamColorContrastRatio(accent,teamPanelBackground(label.parentElement));
      label.style.setProperty('--wt-accent-edge',contrast<MI_LABEL_MIN_CONTRAST ? miLabelBorderColor() : 'transparent');
    }
    if (content.querySelector('.tf-body')) fitFixtureNames();
    if (content.querySelector('.mi-row[data-mi-coach]')) { arrangeCoachRows(); arrangeLeagueRow(); }
    const list = content.querySelector('.bc-body');
    if (!list) {
      v.fitTeamLabels(content.querySelectorAll('.ic-team .dp-side-name'));
      return;
    }
    const players = (v.manualRoster() ? v.rosterData()[list.dataset.benchSide+'Lineup']?.substitutes
      : window._lpStatBenchData?.[list.dataset.benchSide]) || [];
    v.restoreScorerNames(list);
    const items = list.querySelectorAll('.dp-item');
    const preferred = Math.min(getSetting('watchOtherFont')*v.box.scale,content.clientHeight/4.8);
    content.style.fontSize=preferred+'px';
    // 포지션 라벨(::after)도 칸 폭에 들어가므로 열 계산 전에 붙인다.
    const resolve=roleFor(lineupPanelState.lastEffectiveData?.[list.dataset.benchSide+'Lineup']);
    items.forEach((el,i) => {
      const pos = resolve(players[i]);
      if (pos) el.dataset.role = pos;
    });
    // 제목과 로고를 제외한 실제 너비에 맞춰 열 수를 정한다. minEm은 선수 한 칸 최소 폭(em)이다.
    // 행을 한 줄 더 쓰는 편이 글씨를 덜 줄일 때만 행 수를 늘린다.
    const style = getComputedStyle(list);
    const gapX = parseFloat(style.columnGap), gapY = parseFloat(style.rowGap);
    const width = list.clientWidth, height = list.offsetHeight;
    const capacity = Math.floor((height+gapY)/(preferred*1.3+2+gapY));
    const pick = (minEm,count=items.length) => {
      let rows = Math.max(1,Math.min(5,capacity,count));
      let size = 0;
      for (let n=rows; n<=Math.min(5,count); n++) {
        const cols = Math.ceil(count/n);
        const maxWidth = (width-(cols-1)*gapX-1)/cols/minEm;
        const maxHeight = ((height-(n-1)*gapY)/n-2)/1.3;
        const fit = Math.min(preferred,maxWidth,maxHeight);
        if (fit>size) { size=fit; rows=n; }
        if (size===preferred) break;
      }
      // 읽을 수 있는 크기보다 더 좁아지면 기존 가로 이동을 허용해 마지막 선수까지 접근할 수 있게 한다.
      content.style.fontSize=Math.min(preferred,Math.max(12*v.box.scale,size))+'px';
      content.style.setProperty('--bench-rows',rows);
      list.style.setProperty('--wt-bench-col',minEm+'em');
      v.restoreScorerNames(list);
      return rows;
    };
    // 교체 시각, 카드, 득점, 평점, 포지션이 모두 붙은 행은 9em 칸에서 이름 자리가 0이 되어 이름이 사라졌다.
    // 이름을 뺀 나머지 폭을 재서, 가장 긴 행도 이름이 BENCH_NAME_MIN_EM만큼 보이도록 칸 최소 폭을 넓힌다.
    // 넓어진 만큼 한 화면에 열이 덜 들어가면 글씨를 줄이거나, 최소 글자에 닿으면 가로 이동으로 나머지를 보여 준다.
    // 여러 득점/도움은 이름이 넘치는 행만 횟수 배지로 줄이므로(fitName), 줄였을 때의 폭으로 재고 다시 펼친다.
    //
    // 홈/원정 배치 맞추기: 자동 전환으로 두 팀 교체 명단이 번갈아 나오므로, 팀마다 열 x 줄이 달라지면 시청자가
    // 같은 자리를 다시 찾아야 한다. 안 보이는 팀 명단도 같은 방식으로 재서(measureOtherBench) 더 넓은 칸과
    // 더 많은 인원을 기준으로 두 팀이 같은 줄 수·칸 폭·글자 크기를 쓴다. 그 때문에 글자가 시청자 최소 크기
    // (14px, 1920 기준 — lineup.js FIT_VIEWER_MIN_PX와 같은 값) 아래로 내려가면 그때만 팀마다 따로 정한다.
    // 지금 칸이 이미 그만큼 넓으면(전체 화면 등) 배치를 바꾸지 않는다. 좁아서 이름이 눌린 경우(창 모드의 낮은 하단)만 다시 고른다.
    const layout = (need,count) => {
      const rows = pick(BENCH_COL_MIN_EM,count);
      const cols = Math.ceil(count/rows);
      const colWidth = (width-(cols-1)*gapX)/cols;
      const font = parseFloat(getComputedStyle(list).fontSize);
      if (need > BENCH_COL_MIN_EM + .05 && colWidth < need*font - 1) pick(need,count);
      return parseFloat(content.style.fontSize);
    };
    pick(BENCH_COL_MIN_EM);
    const ownNeed = benchNeed(list);
    v.restoreScorerNames(list);
    const other = measureOtherBench(list.dataset.benchSide,list);
    const shared = other && layout(Math.max(ownNeed,other.need),Math.max(items.length,other.count));
    if (!other || shared < 14*v.box.scale - .01) layout(ownNeed,items.length);
    v.fitTeamLabels(content.querySelectorAll('.bc-cycle-title [data-team-nickname-side]'));
    // 포지션 라벨은 지우지 않는다. 이름은 공통 순서(축소 > 압축 > 단축명 > 두 줄 > 왕복)로만 맞춘다.
    for (const el of items) {
      const name = el.querySelector('.dp-item-name');
      if (name) v.fitName(name);
    }
  }
  /**
   * 교체 명단 한 칸에 필요한 최소 폭(em). 이름을 뺀 나머지(교체 시각, 카드, 득점, 평점, 포지션) 폭 + 이름 최소 폭.
   * 여러 득점/도움은 이름이 넘치는 행만 횟수 배지로 줄이므로(fitName) 줄였을 때의 폭으로 잰다.
   * 배지로 줄인 상태로 남기므로 호출자가 restoreScorerNames로 되돌리거나 버린다.
   *
   * @param {HTMLElement} rowsList .bc-body
   * @returns {number}
   */
  function benchNeed(rowsList) {
    const font = parseFloat(getComputedStyle(rowsList).fontSize);
    v.compactAttackMarks(rowsList.querySelectorAll('.dp-item-content'));
    // 칸이 이미 넓으면 남는 폭(평점·포지션 앞 빈 공간)까지 재지 않도록 행을 내용 폭(max-content)으로 잠시 좁혀 잰다.
    // 그래야 보이는 팀(실제 칸)과 안 보이는 팀(임시 목록)이 같은 기준이 되어 두 팀이 같은 값을 얻는다.
    const rows = [...rowsList.querySelectorAll('.dp-item')];
    rows.forEach(el => { el.style.width='max-content'; });
    // DOMRect는 body 화면 배율이 곱해진 화면 px이고 글자 크기는 레이아웃 px이라, 폭 차이를 레이아웃 px로 바꾼 뒤 나눈다.
    const need = Math.max(BENCH_COL_MIN_EM,...rows.map(el => {
      const name = el.querySelector('.dp-item-name');
      return name ? toDisplayLayoutPixels(el.getBoundingClientRect().width - name.getBoundingClientRect().width)/font + BENCH_NAME_MIN_EM : 0;
    }));
    rows.forEach(el => el.style.removeProperty('width'));
    return Math.ceil(need*10)/10;
  }
  /**
   * 안 보이는 팀 교체 명단의 칸 폭 필요량(em)과 인원을 잰다(arrangeBench의 홈/원정 배치 맞추기용).
   * 카메라 뷰와 같은 buildBenchCyclePanelHtml로 그 팀 명단을 지금 목록 옆에 보이지 않게 그리고,
   * 같은 글자 크기·포지션 라벨·횟수 배지 조건으로 잰 뒤 바로 지운다.
   *
   * @param {'home'|'away'} side 지금 보이는 팀.
   * @param {HTMLElement} list 지금 보이는 .bc-body(글자 크기·칸 폭 기준).
   * @returns {{need:number,count:number}|null} 상대 팀 명단이 없으면 null.
   */
  function measureOtherBench(side,list) {
    const otherSide = side==='home' ? 'away' : 'home';
    const data = v.manualRoster() ? v.rosterData() : lineupPanelState.lastEffectiveData;
    const team = data?.[otherSide+'Lineup'];
    const players = team?.substitutes || [];
    if (!players.length || typeof buildBenchCyclePanelHtml!=='function') return null;
    const probe = document.createElement('div');
    probe.className = 'wt-bench-probe';
    probe.setAttribute('aria-hidden','true');
    probe.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden;pointer-events:none;width:'+list.clientWidth+'px;height:'+list.offsetHeight+'px';
    probe.innerHTML = buildBenchCyclePanelHtml(players,getTeamName(data,otherSide),panelState().colors?.[otherSide+'Bg'],otherSide,team);
    content.append(probe);
    const rows = probe.querySelector('.bc-body');
    let result = null;
    if (rows) {
      rows.style.setProperty('--wt-bench-col',list.style.getPropertyValue('--wt-bench-col') || BENCH_COL_MIN_EM+'em');
      const resolve = roleFor(team);
      rows.querySelectorAll('.dp-item').forEach((el,i) => {
        const pos = resolve(players[i]);
        if (pos) el.dataset.role = pos;
      });
      result = {need:benchNeed(rows),count:players.length};
    }
    probe.remove();
    return result;
  }
  const sectionPage={events:0,hth:0,others:0};
  const resetSections = () => { sectionPage.events=sectionPage.hth=sectionPage.others=0; otherId=null; };
  let sectionCount=1;
  let sectionItems, statItems;
  /**
   * 지금 페이지를 보여 줄 시간(ms). 카메라 뷰와 같은 stPageIntervalMs()로 항목 수에 비례해 정한다.
   *   - 스탯: 페이지가 둘 이상일 때만 스탯 기준 항목 수로 비례 계산한다.
   *   - 이벤트·상대전적: stListBaselineItems() 기준. 창이 낮아져도 같은 수의 항목에는 같은 시간을 배정하며,
   *     한 페이지뿐이어도 비례 계산한다.
   *   - 그 외(선발, 교체 명단 등): 설정 간격 그대로.
   * 페이지 일시정지 중이면 schedule()이 이 값 대신 설정 간격을 쓴다.
   */
  function pageInterval() {
    const base = interval();
    if (mode==='stats' && pages>1) return stPageIntervalMs(base,statItems);
    if (mode in sectionPage) return stPageIntervalMs(base,sectionItems,stListBaselineItems());
    return base;
  }
  // 창을 넓히거나 경기 기록을 지우면 기존 페이지 번호가 범위를 벗어날 수 있다. 보정한 번호를 기준으로 남은 항목 수도 다시 계산한다.
  function paginate(type,list,items,per) {
    sectionCount=Math.max(1,Math.ceil(items.length/per));
    const index=sectionPage[type]=Math.min(sectionPage[type],sectionCount-1);
    sectionItems=Math.min(per,items.length-index*per);
    if (type==="hth") items.forEach((el,i)=>el.classList.toggle('wt-other-page',Math.floor(i/per)!==index));
    list.scrollLeft=list.scrollTop=0;
    strip.querySelector('.wt-pages')?.remove();
    if (sectionCount<=1) return;
    const pager=document.createElement('div');
    pager.className='wt-pages wt-control';
    pager.innerHTML='<button type="button" aria-label="이전 페이지">'+icon('prev')+'</button><span>'+(index+1)+' / '+sectionCount+'</span><button type="button" aria-label="다음 페이지">'+icon('next')+'</button>';
    pager.querySelectorAll('button').forEach((btn,i)=>{
      btn.onclick=()=>{
        sectionPage[type]=(index+sectionCount+(i?1:-1))%sectionCount;
        if (type==='hth') renderRecord(); else draw();
        schedule();
        strip.querySelectorAll('.wt-pages button')[i]?.focus({preventScroll:true});
      };
    });
    strip.append(pager);
  }
  function stats() {
    const rows = stCollectRows(current());
    // 창 높이가 달라져도 같은 스탯을 유지한다. 좁아질 때만 열 수를 줄인다.
    const per = Math.max(1, Math.min(6, Math.floor(content.clientWidth/(192*v.box.scale))));
    pages = Math.max(1,Math.ceil(rows.length/per));
    if (statPage >= pages) statPage = 0;
    const columns = Math.max(1,Math.min(per,rows.length-statPage*per));
    statItems=columns;
    content.style.gridTemplateColumns = 'repeat('+columns+',minmax(0,1fr))';
    const background = teamPanelBackground(bottom);
    for (const row of rows.slice(statPage*per,(statPage+1)*per)) {
      content.append(stCreateRow(row,current(),background));
    }
    if (pages>1) {
      const pager = document.createElement('div');
      pager.className = 'wt-pages wt-control';
      pager.innerHTML = '<button type="button" aria-label="이전 스탯">'+icon('prev')+'</button><span>'+(statPage+1)+' / '+pages+'</span><button type="button" aria-label="다음 스탯">'+icon('next')+'</button>';
      pager.querySelectorAll('button').forEach((button,i) => {
        button.onclick = () => {
          statPage=(statPage+pages+(i?1:-1))%pages;
          draw(); schedule();
          strip.querySelectorAll('.wt-pages button')[i]?.focus({preventScroll:true});
        };
      });
      strip.append(pager);
    }
  }
  /**
   * 새 이벤트 행 글로우 상태. 카메라 뷰(events-panel.js evAnimateListInsertion)와 같은 효과를 낸다.
   *   - fixture: seen을 만든 경기 ID. 경기가 바뀌면 그때 있던 이벤트는 모두 본 것으로 시작한다(글로우 없음).
   *   - seen: 이미 화면에 알린 이벤트 렌더 키.
   *   - until: 키별 글로우 종료 시각. 애니메이션(EVENTS_PANEL_ROW_GLOW_MS, 900ms) 동안만 클래스를 붙인다.
   *   - held: 새 이벤트 표시(hold) 중에 들어온 키. 카메라 뷰의 자동 전환 중 강조처럼 hold가 끝날 때까지 빛을 유지한다.
   */
  const createGlow = () => ({fixture:null, seen:new Set(), until:new Map(), held:new Set(), data:null});
  // 'events'는 선택된 경기, 나머지는 점수판 번호별 기록이다.
  const glows = new Map();
  function glowOf(key) {
    if (!glows.has(key)) glows.set(key,createGlow());
    return glows.get(key);
  }
  /**
   * 현재 이벤트 목록과 seen을 비교해 새 키를 글로우 대상으로 올린다.
   *
   * 처리 순서:
   *  1. 경기가 바뀌었으면 지금 목록을 전부 seen으로 두고 끝낸다(첫 로딩의 과거 이벤트는 빛나지 않는다).
   *  2. 처음 보는 키는 seen에 넣고, 표시 중(announce)이면 글로우 종료 시각을 기록한다.
   *     hold 중이면 held에도 넣는다. 이벤트 패널이 안 보일 때는 기록만 해 나중에 패널을 열어도 빛나지 않는다.
   *  3. hold가 끝났으면 held를 비운다.
   *
   * @param {{key:string}[]} rows createWatchEventRows() 결과.
   * @param {boolean} announce 이벤트 패널이 지금 그려지는 중인지.
   * @param {'events'|number} [key] 어느 경기의 기록인지.
   * @param {object} [data] 그 경기의 데이터.
   * @returns {object} 그 경기의 글로우 기록
   */
  function syncGlow(rows, announce, key = 'events', data = current()) {
    const glow = glowOf(key);
    const id = data?.matchInfo?.fixtureId;
    if (glow.fixture !== id) {
      glow.fixture = id;
      glow.seen = new Set(rows.map(row => row.key));
      glow.until.clear();
      glow.held.clear();
      return glow;
    }
    const now = performance.now();
    for (const row of rows) {
      if (!row.key || glow.seen.has(row.key)) continue;
      glow.seen.add(row.key);
      if (!announce) continue;
      glow.until.set(row.key, now + (typeof EVENTS_PANEL_ROW_GLOW_MS === 'number' ? EVENTS_PANEL_ROW_GLOW_MS : 900));
      if (hold===key) glow.held.add(row.key);
    }
    if (hold!==key) glow.held.clear();
    return glow;
  }
  /** 화면에 없는 다른 경기의 이벤트는 본 것으로만 기록한다. 응답이 바뀐 경기만 다시 센다. 곧 보여 줄 경기는 그때 강조하도록 남겨 둔다. */
  function markOthersSeen(visible) {
    for (const board of v.others.list()) {
      const glow = glowOf(board.id);
      if (board===visible || holdQueue.includes(board.id) || !v.others.isFixture(board) || glow.data===board.poll.data) continue;
      glow.data = board.poll.data;
      const data = v.others.eventData(board);
      syncGlow(window.evCreateBoardRows(board,data),false,board.id,data);
    }
  }
  /**
   * 숨긴 이벤트가 있으면 오른쪽 조작 열(교체 명단의 '홈 편집' 자리)에 관리 버튼을 둔다.
   * 다른 뷰의 '숨김 N' 버튼(evHideCreateManageButton)을 그대로 받아 클릭 동작(관리 창 / 새 창 모드)을 공유한다.
   */
  function syncHiddenButton(data) {
    strip.querySelector('.wt-hidden-events')?.remove();
    const hidden = window.evHideCreateManageButton?.(String(data?.matchInfo?.fixtureId ?? '').trim());
    if (hidden) {
      const count = hidden.querySelector('.ev-filter-badge')?.textContent || '';
      hidden.className = 'wt-control wt-btn dp-side-edit-btn wt-hidden-events';
      // 눈 가림 아이콘은 그대로 두고 글자만 바꾼다. 창이 낮으면(wt-low) 글자를 숨기고 패널 선택 줄 끝에 아이콘 + 개수로 붙인다(watch.css).
      hidden.querySelectorAll('span').forEach(el => el.remove());
      const label = document.createElement('span');
      label.className = 'wt-hidden-long';
      label.textContent = '숨긴 이벤트';
      const num = document.createElement('span');
      num.className = 'wt-hidden-count';
      num.textContent = count;
      hidden.append(label, num);
      strip.append(hidden);
    }
  }
  // 공통 이벤트 렌더러가 만든 새 행에서 현재 페이지에 해당하는 부분만 꺼낸다. 원본 패널의 필터나 스크롤 위치는 변경하지 않는다.
  // board를 주면 타구장 소식으로, 그 점수판 경기의 이벤트를 같은 모양으로 그린다.
  function events(board = null) {
    const type = board ? 'others' : 'events';
    const data = board ? v.others.eventData(board) : lineupPanelState.lastEffectiveData;
    const rows = (board ? window.evCreateBoardRows(board,data) : window.createWatchEventRows?.()) || [];
    const glow = board ? syncGlow(rows, true, board.id, data) : syncGlow(rows, true);
    if (board && !rows.length) {
      content.classList.add('wt-no-events');
      content.textContent = '아직 이벤트가 없습니다';
      sectionCount = sectionItems = 1;
      syncHiddenButton(data); // 이벤트를 모두 숨긴 경기도 여기서 되돌릴 수 있어야 한다
      return;
    }
    // 페이지당 이벤트 수 배치:
    //  1. 설정값(watchEventCount)은 최대 개수다. 12개는 3열, 6개 이상은 2열, 그 밖에는 1열로 나눈다.
    //  2. 한 열 폭이 좁으면(480px 미만, 1920 기준) 시간·내용을 두 줄로 쌓는 배치(wt-event-stack)를 쓴다.
    //  3. 창 높이에 들어가는 행 수(lines)만큼만 한 열에 넣는다. 창이 낮을 때만 설정값보다 줄어든다.
    //  4. 글씨는 설정 크기, 행 높이, 열 폭에서 나온 값 중 가장 작은 값으로 맞춘다.
    const limit = Number(getSetting('watchEventCount'));
    const columns = limit===12 ? 3 : limit>=6 ? 2 : 1;
    const width = content.clientWidth / columns;
    const narrow = width < 480*v.box.scale;
    const line = narrow ? 2.85 : 1.52;
    const gap = parseFloat(getComputedStyle(content).rowGap) || 0;
    const height = content.clientHeight - 8;
    const lines = Math.max(1,Math.min(limit/columns,Math.floor((height+gap)/(Math.max(12,15*v.box.scale)*line+gap))));
    const per = lines*columns;
    // 타구장 소식은 점수 카드가 차지하는 폭만큼 두 열의 글씨가 작아지므로 폭 제한을 완화하고 긴 이름만 따로 맞춘다.
    const widthLimit = width / (narrow ? 26 : board && columns === 2 ? 32 : 36);
    const font = Math.min(getSetting('watchEventsFont')*v.box.scale,((height+gap)/lines-gap)/line,widthLimit);
    content.style.fontSize = font+'px';
    content.classList.toggle('wt-event-stack',narrow);
    content.classList.toggle('wt-multi-events',columns>1);
    content.style.setProperty('--wt-event-count',String(lines));
    const first=Math.min(sectionPage[type],Math.max(0,Math.ceil(rows.length/per)-1))*per;
    const visibleRows=rows.slice(first,first+per);
    content.style.gridTemplateColumns='repeat('+columns+',minmax(0,1fr))';
    // 이벤트 선수를 그 팀 명단에서 찾아 등번호/포지션을 붙인다. 선수 ID 자동/수동 연결(player-id-resolve.js)이
    // 끝난 데이터를 쓰고, 그래도 ID가 0이거나 맞지 않으면 라인업 배지와 같은 lpFindLineupPlayerIndex로
    // 이름이 그 팀에서 한 명만 가리킬 때만 연결한다. 동명이인처럼 모호하면 붙이지 않는다.
    const rosters = {};
    for (const side of ['home','away']) {
      const team = data?.[side+'Lineup'];
      if (!team) continue;
      const resolve=roleFor(team);
      const list=[...(team.startXi || []),...(team.substitutes || [])];
      rosters[side]={list,info:list.map(player=>({number:player.number,role:resolve(player)}))};
    }
    const findPlayer = (event, assist) => {
      // 자책골의 side는 득점이 인정된 팀이고 득점자는 상대 팀 선수다(API 자책골 이벤트 규칙). 득점자만 반대 팀 명단에서 찾는다.
      const ownGoal = !assist && event.type === 'Goal' && event.detail === 'Own Goal';
      const roster = rosters[ownGoal ? (event.side === 'home' ? 'away' : 'home') : event.side];
      if (!roster) return null;
      const matcher = assist
        ? {playerId:event.assistId,playerName:event.assistName,playerNameKoLong:event.assistNameKoLong}
        : {playerId:event.playerId,playerName:event.playerName,playerNameKoLong:event.playerNameKoLong};
      const index = lpFindLineupPlayerIndex(roster.list,matcher);
      return index >= 0 ? roster.info[index] : null;
    };
    const now = performance.now();
    // 가장 최근 이벤트 강조는 구간 구분선이 아닌 첫 행에 준다.
    const latest = first ? -1 : visibleRows.findIndex(item => !item.marker);
    visibleRows.forEach(({create,event,key,marker},i) => {
      const row=create();
      if (marker) { content.append(row); return; }
      // 새 이벤트 글로우: 색은 행의 이벤트 종류 클래스(.ev-bar-*)를 CSS가 그대로 쓴다.
      if (glow.held.has(key)) row.classList.add('ev-row-new','wt-glow-held');
      else if (glow.until.get(key) > now) {
        row.classList.add('ev-row-new');
        row.style.animationDelay = (glow.until.get(key)-now-900)+'ms';
      }
      for (const el of row.querySelectorAll('.ev-text-name,.ev-text-assist')) {
        const assist = el.matches('.ev-text-assist') || el.closest('.ev-text-in');
        const info = findPlayer(event,assist);
        if (!info) {
          if (el.matches('.ev-text-assist')) el.textContent = el.textContent.replace(/^어시스트:/,'도움:');
          continue;
        }
        const tag = document.createElement('span');
        tag.className='wt-player';
        const text = el.textContent;
        el.replaceChildren(tag);
        if (el.matches('.ev-text-assist')) el.prepend('도움: ');
        if (info.number != null) tag.dataset.number=info.number;
        tag.textContent = text.replace(/^어시스트:\s*/,'');
        if (info.role && !/^\d+$/.test(info.role)) tag.dataset.role=info.role;
      }
      if (i === latest) row.classList.add('wt-latest');
      content.append(row);
    });
    paginate(type,content,rows,per);
    syncHiddenButton(data);
    for (const tag of content.querySelectorAll('.wt-player[data-role]')) {
      if (tag.scrollWidth > tag.clientWidth) delete tag.dataset.role;
    }
    evRefitPanelRows(content,font);
    if (columns > 1) fitEventLines();
  }

  // 공통 이벤트 피팅은 줄 높이만 검사한다. 같이보기 여러 열에서는 도움이나 교체 문구 뒤에
  // 이름표가 통째로 가려질 수 있어 넘치는 줄만 따로 맞추고 다른 줄의 글자 크기는 유지한다.
  function fitEventLines() {
    const lines = content.querySelectorAll('.ev-text-line, .ev-text:not(.ev-text-stack)');
    const wide = [];
    for (const line of lines) {
      if (!line.clientWidth || line.scrollWidth <= line.clientWidth) continue;
      const size = parseFloat(getComputedStyle(line).fontSize);
      wide.push({line, size:Math.min(size, Math.max(EVENTS_PANEL_FONT_MIN, size*(line.clientWidth-2)/line.scrollWidth))}); // 작은 창에서는 이미 최소보다 작을 수 있다
    }
    for (const {line,size} of wide) line.style.fontSize = size+'px';
  }
  // 경기 변경으로 선택한 패널이 사라지면 순환 대상부터 찾는다. 순환할 항목이 없더라도 수동으로 볼 수 있는 데이터가 있으면 표시한다.
  /**
   * 패널 선택 버튼 안의 패널 이름을 버튼 크기에 맞춘다.
   * 이름 길이와 관계없이 버튼 크기와 위치는 그대로 둔다. 패널마다 버튼이 움직이면 조작 위치가 바뀌기 때문이다.
   *
   * 맞추는 순서:
   *  1. 이전 조정(글자 크기, 아이콘 숨김, 두 줄)을 지우고 기본 크기로 잰다.
   *  2. 넘치면 글자를 1px씩 12px까지 줄인다.
   *  3. 그래도 넘치면 아이콘을 숨겨 이름 칸을 넓힌다(wt-choose-icon-off).
   *  4. 그래도 넘치면 두 줄로 나눈다(wt-choose-wrap).
   */
  function fitSelect() {
    const label = select.querySelector('.wt-choose-label');
    select.classList.remove('wt-choose-icon-off','wt-choose-wrap');
    label.style.removeProperty('font-size');
    if (!label.clientWidth || label.scrollWidth <= label.clientWidth) return;
    let size = parseFloat(getComputedStyle(label).fontSize);
    while (size > 12 && label.scrollWidth > label.clientWidth) label.style.fontSize = --size+'px';
    if (label.scrollWidth <= label.clientWidth) return;
    select.classList.add('wt-choose-icon-off');
    if (label.scrollWidth > label.clientWidth) select.classList.add('wt-choose-wrap');
  }
  function draw() {
    drawPanel();
    syncPagePause();
    syncOthers();
  }
  /** 다른 경기 점수 목록을 지금 패널에 맞춘다. 패널은 다시 그리지 않는다. */
  function syncOthers() {
    if (v.active()) v.others.sync(content.dataset.other ? viewedOther(Number(content.dataset.other)) : null);
  }
  /**
   * 패널 이름 아래 줄에 페이지 일시정지 버튼을 붙인다. 카메라 뷰처럼 페이지 번호 바로 옆에 둔다.
   *
   * 줄 구성:
   *   - 페이지 번호(.wt-pages)가 있는 패널(스탯, 이벤트, 상대전적): 그 줄 끝에 버튼만 붙인다.
   *   - 번호가 없는 패널: 페이지 이름 줄(.wt-solo)을 새로 만든다.
   *       최근/예정 경기 -> "최근 경기" / "예정 경기"
   *       두 페이지로 나눈 선발 -> 낮은 화면에서 이 줄로 옮겨 온 다음 페이지 버튼("홈 1/2 ›"),
   *                               없으면 "홈 1/2" 이름표
   *   - 넘길 페이지가 없거나 자동 전환이 꺼져 있으면 아무것도 붙이지 않는다.
   *
   * 참고:
   *   - 패널을 다시 그릴 때, 선발 팀 페이지를 바꿀 때(watch:bottom-page), 경기 목록 기간을 바꿀 때마다 부른다.
   *   - 기존 줄을 지우기 전에 선발 다음 페이지 버튼을 strip으로 꺼내 둬야 함께 사라지지 않는다.
   */
  function syncPagePause() {
    strip.querySelector('.wt-page-pause')?.remove();
    // 낮은 화면에서 선발 다음 페이지 버튼이 이 줄에 들어와 있으면, 줄을 지우기 전에 꺼내 둔다.
    const swap = strip.querySelector('.wt-swap');
    if (swap) strip.append(swap);
    strip.querySelector('.wt-pages.wt-solo')?.remove();
    // 최근/예정 경기는 다른 패널의 페이지 번호 줄처럼 이전/다음 버튼으로도 넘길 수 있게 한다(자동 전환과 무관).
    // 두 페이지뿐이므로 양쪽 버튼 모두 다른 기간으로 바꾼다. 자동 전환이 켜져 있으면 끝에 페이지 일시정지 버튼이 붙는다.
    const fixturesNav = v.active() && mode==='fixtures' && !hold && borrowed?.hasAttribute('data-team-fixtures-panel');
    if (!fixturesNav && (!v.active() || getSetting('watchAuto')!=='on' || !hasPages())) return;
    let pager = strip.querySelector('.wt-pages');
    if (!pager) {
      pager = document.createElement('div');
      pager.className = 'wt-pages wt-control wt-solo';
      // 선발 다음 페이지 버튼이 같은 정보를 보여 주므로 이름표 대신 그 버튼을 페이지 일시정지 옆에 둔다.
      if (swap && isLineup(mode)) pager.append(swap);
      else if (fixturesNav) {
        pager.classList.add('wt-period-nav');
        pager.innerHTML = '<button type="button" aria-label="이전 기간">'+icon('prev')+'</button><span></span><button type="button" aria-label="다음 기간">'+icon('next')+'</button>';
        pager.querySelector('span').textContent = fixturePage ? '예정 경기' : '최근 경기';
        pager.querySelectorAll('button').forEach((btn,i)=>{
          btn.onclick=()=>{
            showPeriod(fixturePage ? 0 : 1);
            schedule();
            strip.querySelectorAll('.wt-pages button')[i]?.focus({preventScroll:true});
          };
        });
      } else {
        const label = document.createElement('span');
        label.textContent = mode==='fixtures' ? (fixturePage ? '예정 경기' : '최근 경기')
          : mode==='others' ? '경기 '+(v.others.playing().indexOf(viewedOther())+1)+' / '+v.others.playing().length
          : (v.bottomSide ? '원정' : '홈')+' '+(v.bottomPage+1)+'/2';
        pager.append(label);
      }
      strip.append(pager);
    }
    if (getSetting('watchAuto')!=='on' || !hasPages()) return;
    const stopped = pagePaused.has(mode);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'wt-page-pause';
    button.innerHTML = icon(stopped ? 'play' : 'pause');
    button.title = stopped ? '페이지 전환 재개' : '페이지 전환 일시정지';
    button.setAttribute('aria-label',button.title);
    button.setAttribute('aria-pressed',String(stopped));
    button.onclick = () => {
      if (pagePaused.has(mode)) pagePaused.delete(mode); else pagePaused.add(mode);
      restart();
      strip.querySelector('.wt-page-pause')?.focus({preventScroll:true});
    };
    pager.append(button);
  }
  function drawPanel() {
    if (!v.active() || !v.box) return;
    const available = modes(), allowed = cycle();
    const auto = getSetting('watchAuto')==='on';
    if (!available.includes(mode)) mode = (auto && allowed.length ? allowed : available)[0] || '';
    const visible = hold ? (hold==='events' ? hold : 'others') : mode;
    const other = visible==='others' ? viewedOther(hold || otherId) : null;
    // 이벤트 패널이 안 보이는 동안 들어온 이벤트는 본 것으로만 기록한다(나중에 열었을 때 빛나지 않게).
    if (visible !== 'events') syncGlow(window.createWatchEventRows?.() || [], false);
    markOthersSeen(other);
    // 버튼 아이콘도 패널 목록과 같은 그림으로 바꿔, 이름을 읽지 않아도 지금 패널을 알 수 있게 한다.
    select.innerHTML = icon(visible || 'grid')+'<span class="wt-choose-label"></span>';
    select.lastChild.textContent = labels[visible] || '패널 선택';
    fitSelect();
    select.setAttribute('aria-expanded',String(drawer.dataset.kind === 'panels'));
    strip.querySelector('b').textContent = labels[visible] || '경기 정보';
    pause.hidden = !auto;
    pause.innerHTML = icon(paused ? 'play' : 'pause');
    pause.title = paused ? '패널 전환 재개' : '패널 전환 일시정지';
    pause.setAttribute('aria-label',pause.title);
    // 같은 패널의 내용만 갱신됐다면 요소를 떼지 않는다. 편집 중인 입력과 기존 목록의 스크롤 위치를 유지한다.
    if (borrowed && content.dataset.mode === visible) {
      content.style.fontSize=Math.min(getSetting('watchOtherFont')*v.box.scale,content.clientHeight/4.2)+'px';
      if (visible==='hth') renderRecord();
      return arrangeBench();
    }
    strip.querySelectorAll('.wt-pages,.dp-side-edit-btn,.wt-swap,.wt-hidden-events').forEach(el => el.remove());
    release();
    content.replaceChildren();
    // 타구장 소식의 이벤트 목록은 이벤트 패널과 같은 모양이라 같은 CSS를 쓴다. 왼쪽 점수 칸을 먼저 놓아야 남은 폭을 잴 수 있다.
    content.dataset.mode = other ? 'events' : visible;
    if (other) content.dataset.other = other.id; else delete content.dataset.other;
    v.others.sync(other);
    content.className = isLineup(visible) ? 'wt-rosters' : '';
    content.style.gridTemplateColumns='';
    const font = visible==='stats'?'Stats':content.dataset.mode==='events'?'Events':'Other';
    content.style.fontSize = Math.min(getSetting('watch'+font+'Font')*v.box.scale,content.clientHeight/4.2)+'px';
    if (isLineup(visible)) { v.bottomSide = lineupSide(visible); v.drawLineup(content); }
    else if (visible==='stats') stats();
    else if (content.dataset.mode==='events') events(other);
    else if (visible) {
      if (visible==='hth') lpStatEnsureModeReady(visible);
      const attr = {injuries:'injury-cycle',fixtures:'team-fixtures'}[visible] || visible.replace('_','-');
      if (v.manualRoster() && visible.startsWith('bench_')) {
        const side = visible.slice(6);
        const data = v.rosterData(), team = data[side+'Lineup'];
        const panel = document.createElement('div');
        panel.setAttribute('data-'+attr+'-panel','');
        panel.innerHTML = buildBenchCyclePanelHtml(team?.substitutes,getTeamName(data,side),panelState().colors[side+'Bg'],side,team);
        content.append(panel);
      } else borrow('[data-'+attr+'-panel]');
      if (visible==='hth') renderRecord();
      if (visible==='fixtures') {
        const group = document.createElement('div');
        group.className='wt-period';
        group.setAttribute('role','group');
        group.setAttribute('aria-label','경기 기간');
        ['최근 경기','예정 경기'].forEach((label,index)=>{
          const button=document.createElement('button');
          button.type='button';
          button.textContent=label;
          button.onclick=()=>{ if (fixturePage!==index) { showPeriod(index); schedule(); } };
          group.append(button);
        });
        content.prepend(group);
        showPeriod(fixturePage);
      }
      arrangeBench();
      if (visible.startsWith('bench_') || visible==='injuries') {
        const sides = visible==='injuries' ? ['home','away'] : [visible.slice(6)];
        for (const side of sides) {
          const edit = document.createElement('button');
          edit.className = 'wt-control wt-btn dp-side-edit-btn';
          edit.dataset.manual = visible==='injuries' ? 'injury' : 'bench';
          edit.dataset.side = side;
          edit.textContent = (side==='home'?'홈':'원정')+' 편집';
          strip.append(edit);
        }
      }
    } else content.textContent='경기 정보를 기다리고 있습니다';
  }
  // 더보기로 펼친 경기까지만 현재 홈팀 관점에서 집계한다. 승부차기 판정은 카드와 공유한다.
  function renderRecord() {
    const record = content.querySelector('.wt-record') || document.createElement('div');
    record.className='wt-record';
    const data=_hthState.fixtureData;
    if (!data) { record.remove(); return; }
    hthFillRecord(record,data);
    const team=record.querySelector("b");
    const more=borrowed?.querySelector('.hth-more');
    if (more) {
      const expand=document.createElement('button');
      expand.type='button';
      expand.textContent='더보기 +'+Math.min(HTH_DEFAULT_MATCHES,hthFilterPastMatches(_hthState.hthData?.matches).length-_hthState.displayMatches.length);
      expand.setAttribute('aria-label',more.getAttribute('aria-label'));
      expand.onclick=()=>{
        sectionPage.hth=Math.floor(borrowed.querySelectorAll('.hth-row').length/recordColumns());
        more.click();
        schedule();
      };
      record.append(expand);
    } else {
      const done=document.createElement('small');
      done.textContent='전체 기록 표시 중';
      record.append(done);
    }
    if (!record.parentNode) content.prepend(record);
    v.fitTeamLabels([team]);
    const list=borrowed?.querySelector('.hth-list');
    if (list) {
      const per=recordColumns();
      list.style.setProperty('--wt-per',per);
      paginate('hth',list,[...list.querySelectorAll('.hth-row')],per);
      // paginate()가 페이지 번호 줄을 새로 만들면서 그 줄에 붙어 있던 페이지 일시정지 버튼도 함께 지운다.
      // 페이지 버튼·더보기·상대전적 데이터 갱신(hth-panel:rendered)은 draw()를 거치지 않으므로 여기서 다시 붙인다.
      syncPagePause();
    }
    function recordColumns() { return Math.max(1,Math.min(5,Math.floor((content.clientWidth-record.offsetWidth)/(225*v.box.scale)))); }
  }
  content.addEventListener('hth-panel:rendered',renderRecord);
  function showPeriod(index) {
    fixturePage=index;
    content.querySelectorAll('.wt-period button').forEach((button,i)=>button.setAttribute('aria-pressed',String(i===index)));
    window.watchFixturesEnsure(current(),index);
    syncPagePause();
  }
  let scrollFrame;
  function stopScroll() { cancelAnimationFrame(scrollFrame); }
  for (const type of ['wheel','pointerdown','touchstart','keydown']) content.addEventListener(type,stopScroll,{passive:true});
  content.addEventListener('wheel', e => {
    const list=e.target.closest('.bc-body');
    if (!list || !e.deltaY || e.deltaX || list.scrollWidth<=list.clientWidth) return;
    e.preventDefault();
    list.scrollLeft+=e.deltaY;
  },{passive:false});
  const SCROLL_LISTS = '.bc-body,.ic-list,.ic-body,.mi-body,.tf-body';
  /**
   * 빌려 온 목록 패널(교체·미출전 명단, 최근/예정 경기, 경기 정보)을 위에서 아래로 한 번 스크롤한다.
   *
   * 처리 순서:
   *  1. 맨 위 대기: max(1.5초, 간격의 10%) 동안 첫 행을 보여 준다.
   *  2. 이동: 간격의 65% 동안 경과 비율로 scrollTop(가로 목록은 scrollLeft)을 옮긴다.
   *     미출전 명단 양쪽이 넘치면 홈팀부터 이동하고 0.5초 뒤 원정팀을 시작한다. 대기까지 15초 안에 마친다.
   *  3. 맨 아래 대기: max(2초, 간격의 25%) 동안 마지막 행을 보여 준 뒤 다음으로 넘어간다.
   *     비율은 카메라 뷰(stat-cycle.js의 LP_PANEL_SCROLL_*_RATIO)와 같고, 간격이 짧아도
   *     양 끝을 읽을 시간이 남도록 대기에 최솟값을 둔다.
   *
   * 참고:
   *   - 넘치는 목록이 없으면 스크롤하지 않고 0을 반환한다. schedule()은 이때 원래 간격을 쓴다.
   *   - 폴링으로 목록이 교체돼도 같은 진행률로 새 요소를 찾는다.
   *   - 사용자가 직접 움직이면(wheel/pointerdown 등) 자동 스크롤만 중지한다.
   *
   * @returns {number} 대기와 이동을 합친 전체 표시 시간(ms). 스크롤할 목록이 없으면 0.
   */
  function scrollLists() {
    const lists = [...content.querySelectorAll(SCROLL_LISTS)];
    if (!lists.some(el => el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1)) return 0;
    const base = interval();
    const [home,away] = lists.filter(el => el.matches('.ic-list')).map(el => el.scrollHeight-el.clientHeight);
    const sequential = home > 1 && away > 1;
    const pause = sequential ? 500 : 0;
    // 두 팀을 차례로 보여 줄 때는 양 끝 대기를 기본 간격 수준으로 제한해 이동 시간을 확보한다.
    const holdBase = sequential ? Math.min(base,10000) : base;
    const startHold = Math.max(1500,holdBase*.1), endHold = Math.max(2000,holdBase*.25);
    // 긴 쪽의 기존 속도로 두 목록을 읽되 15초를 넘으면 양쪽을 같은 비율로 가속한다.
    const travel = sequential
      ? Math.min(base*.65*(home+away)/Math.max(home,away), 15000-startHold-pause-endHold)
      : base*.65;
    const homeTime = sequential ? travel*home/(home+away) : 0;
    const duration = travel + pause;
    const start = performance.now();
    function step(now) {
      // 패널 전환만 고정(paused)하고 페이지 넘김은 켜 둔 경우에도 schedule()이 이 시간 뒤 다음 페이지로 넘기므로
      // 스크롤도 같은 조건(paging)으로 계속한다. 같이보기 비활성·편집 중이면 paging()도 false다.
      if (!paging()) return;
      const elapsed = now-start-startHold;
      const progress = v.clamp(elapsed/duration,0,1);
      for (const el of content.querySelectorAll(SCROLL_LISTS)) {
        let fraction = progress;
        if (sequential && el.matches('.ic-list')) {
          fraction = el.parentElement.dataset.injurySide === 'home'
            ? v.clamp(elapsed/homeTime,0,1)
            : v.clamp((elapsed-homeTime-pause)/(travel-homeTime),0,1);
        }
        if (el.scrollWidth > el.clientWidth) el.scrollLeft = fraction*(el.scrollWidth-el.clientWidth);
        if (el.scrollHeight > el.clientHeight) el.scrollTop = fraction*(el.scrollHeight-el.clientHeight);
      }
      if (progress<1) scrollFrame=requestAnimationFrame(step);
    }
    scrollFrame=requestAnimationFrame(step);
    return startHold + duration + endHold;
  }
  /**
   * 다음 이동 한 번만 예약한다. 타이머가 끝나면 아래 순서로 한 가지만 하고 다시 예약한다.
   *
   *  1. 새 이벤트 표시 중(hold): 기다리는 다른 경기가 있으면 그 경기를 보여 주고, 없으면 원래 패널로 돌아간다. 페이지는 넘기지 않는다.
   *     표시 시간은 카메라 뷰와 같은 STATS_CONFIG.newEventHoldMs다.
   *  2. 페이지 일시정지가 아니면 그 패널 안에서 다음 페이지로 간다.
   *     이벤트·상대전적 -> 타구장 소식의 다음 경기 -> 최근 경기 -> 예정 경기 -> 선발 두 번째 페이지 -> 스탯 다음 페이지 순으로 확인한다.
   *  3. 넘길 페이지가 없으면 페이지를 처음으로 되돌리고, 패널 고정이 아니면 다음 패널로 간다.
   *
   * 대기 시간: hold면 newEventHoldMs, 페이지 일시정지면 설정 간격, 그 밖에는 pageInterval().
   * 남의 패널을 빌려 쓰는 중이면(borrowed) 목록을 위에서 아래로 스크롤하고, 넘치는 목록이 있으면
   * 대기 시간 대신 scrollLists()가 돌려준 시간(맨 위 대기 + 이동 + 맨 아래 대기)을 쓴다.
   */
  function schedule() {
    stopScroll();
    clearTimeout(timer);
    // 골 애니메이션이 끝나면(goal:end) 그때부터 이벤트를 보여 주는 시간을 센다.
    if (!paging() || goalPlaying()) return;
    const scrollTime = borrowed && mode!=='hth' && !hold ? scrollLists() : 0;
    timer = setTimeout(() => {
      if (!paging()) return;
      const inner = !pagePaused.has(mode);
      if (hold) {
        hold = holdQueue.shift() || false;
        if (hold) sectionPage[hold==='events' ? 'events' : 'others']=0;
      }
      else if (inner && mode in sectionPage && sectionPage[mode]+1<sectionCount) sectionPage[mode]++;
      else if (inner && mode==='others' && nextOther()) { otherId=nextOther().id; sectionPage.others=0; }
      else if (inner && mode==='fixtures' && !fixturePage) { showPeriod(1); draw(); schedule(); return; }
      else if (inner && isLineup(mode) && v.bottomSplit && !v.bottomPage) v.bottomPage=1;
      else if (inner && mode==='stats' && statPage+1<pages) statPage++;
      else {
        resetSections();
        const list = cycle();
        if (!paused && list.length) mode = list[(list.indexOf(mode)+1)%list.length];
        fixturePage = v.bottomPage = v.bottomSide = statPage = 0;
        if (mode==='fixtures' && borrowed?.hasAttribute('data-team-fixtures-panel')) showPeriod(0);
      }
      draw(); schedule();
    },hold ? (STATS_CONFIG.newEventHoldMs || 5000) : scrollTime || (pagePaused.has(mode) ? interval() : pageInterval()));
  }
  // 오른쪽 한 팀 피치는 하단 자동 순환을 꺼도 교대로 표시할 수 있다. 사용자가 일시정지하거나 편집 중이면 두 타이머 모두 멈춘다.
  function rotateTeam() {
    return running() || (v.active() && !paused && !editing() && getSetting('watchPitchTeams')==='single' && v.right.querySelector('.wt-pitch'));
  }
  function swap() {
    rightTimer = null;
    if (!rotateTeam()) return;
    if (v.rightSingle && !hold) { v.rightSide ^= 1; v.drawRight(); }
    if (!rightTimer) rightTimer = setTimeout(swap,interval());
  }
  function restart() {
    clearTimeout(rightTimer);
    rightTimer = null;
    if (!running()) endHold();
    draw(); schedule();
    if (rotateTeam()) rightTimer = setTimeout(swap,interval());
  }
  /**
   * 오른쪽을 그린 뒤 한 팀 교대 타이머가 없으면 시작한다(lineup.js drawRight가 부른다).
   * 다른 뷰에서 경기를 불러온 뒤 처음 들어오면 restart()가 오른쪽 피치보다 먼저 실행돼 rotateTeam()이
   * 피치를 못 찾고 타이머를 잡지 않는다. 같은 경기 갱신은 draw()만 하므로 그리기가 끝난 시점에 다시 확인한다.
   * 이미 예약된 타이머는 그대로 두고, 같이보기 활성·일시정지·편집 중 조건은 rotateTeam()이 그대로 검사한다.
   */
  v.syncRightTimer = () => {
    if (!rightTimer && rotateTeam()) rightTimer = setTimeout(swap,interval());
  };
  // 한 경기에서 여러 패널이 동시에 갱신돼도 한 프레임에 모아 처리한다. 경기 ID가 바뀐 경우에만 팀 순서와 페이지를 초기화한다.
  function update() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const id = current()?.matchInfo?.fixtureId;
      if (fixture !== id) {
        fixture=id;
        pagePaused.clear();
        resetSections();
        endHold();
        fixturePage=v.rightSide=v.bottomPage=v.bottomSide=statPage=0;
        release();
        v.drawRight();
        restart();
      } else draw();
      v.editingChanged();
    });
  }
  // 목록을 열어 선택한 경우에는 닫힘 이벤트가 restart를 호출한다. 버튼으로 바로 이동했을 때만 여기서 직접 호출한다.
  function pick(id) {
    if (!modes().includes(id)) return;
    if (mode!==id) { resetSections(); fixturePage=statPage=0; v.bottomPage=v.bottomSide=0; }
    mode=id;
    endHold();
    if (drawer.hidden) restart();
    else v.close();
  }
  /** 점수 목록에서 고른 경기의 타구장 소식을 연다. */
  v.showOther = id => {
    // 보고 있는 경기는 타구장 소식에 없으므로 이벤트 패널을 연다.
    if (!v.others.list().some(board => board.id === id)) return pick('events');
    if (!modes().includes('others')) return;
    mode='others';
    resetSections();
    otherId=id;
    pick('others');
  };
  function openChoices(keyboard) {
    if (!v.active() || drawer.dataset.kind==='settings') return;
    const list = document.createElement('div');
    list.className = 'wt-options';
    list.setAttribute('role','group');
    list.setAttribute('aria-label','경기 패널 선택');
    const options = modes();
    const count = options.length+1;
    list.style.setProperty('--wt-count',Math.ceil(count/Math.min(4,Math.max(1,Math.floor((bottom.clientHeight/v.controls-10)/40)))));
    for (const id of options) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.panel = id;
      button.innerHTML = icon(id);
      const caption = document.createElement('span');
      caption.textContent = labels[id];
      button.append(caption);
      button.setAttribute('aria-pressed',String(id===mode));
      button.onclick = () => pick(id);
      list.append(button);
    }
    if (!options.length) list.textContent='현재 표시할 경기 데이터가 없습니다.';
    const close = document.createElement('button');
    close.type='button';
    close.innerHTML=icon('close')+'닫기';
    close.onclick=v.close;
    list.append(close);
    list.onkeydown = e => {
      const buttons = [...list.querySelectorAll('button')];
      const cols = getComputedStyle(list).gridTemplateColumns.split(' ').length;
      const delta = {ArrowLeft:-1,ArrowRight:1,ArrowUp:-cols,ArrowDown:cols}[e.key];
      if (!delta) return;
      e.preventDefault();
      buttons[(buttons.indexOf(e.target)+delta+buttons.length)%buttons.length].focus();
    };
    v.open('panels',[list]);
    if (keyboard) (list.querySelector('[aria-pressed=true]') || close).focus({preventScroll:true});
  }
  // 카메라 뷰와 같은 대기 시간을 사용하고 버튼과 목록 사이의 간격을 지나는 동안 닫지 않는다.
  let hoverTimer, leaveTimer;
  const cancelHover = () => clearTimeout(hoverTimer);
  let closing;
  function keepChoices() {
    clearTimeout(leaveTimer);
    closing?.cancel();
    closing=null;
  }
  function leaveChoices() {
    clearTimeout(leaveTimer);
    leaveTimer = setTimeout(() => {
      if (drawer.dataset.kind!=='panels' || drawer.matches(':hover,:focus-within') || select.matches(':hover')) return;
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return v.close();
      closing=drawer.animate([{opacity:1},{opacity:0,transform:'translateY(6px)'}],{duration:120,easing:'ease-in'});
      closing.onfinish=()=>{ if (drawer.dataset.kind==='panels') v.close(); };
    },180);
  }
  // 버튼 안을 다시 그리면 마우스가 가만히 있어도 pointerenter가 다시 온다. 같은 자리면 목록을 열지 않는다.
  let hoverAt = '';
  const pointerAt = e => e.clientX+','+e.clientY;
  select.onpointerenter = e => {
    keepChoices();
    if (hoverAt===pointerAt(e)) return;
    hoverAt=pointerAt(e);
    cancelHover();
    if (e.pointerType==='mouse') hoverTimer=setTimeout(()=>{
      if (select.matches(':hover') && !editing()) openChoices(false);
    },500);
  };
  select.onpointerleave=e=>{
    if (hoverAt!==pointerAt(e)) { hoverAt=''; cancelHover(); }
    leaveChoices();
  };
  // 다시 그린 직후 마우스가 나가면 pointerleave가 오지 않기도 한다. 다른 곳에서 움직이면 벗어난 것으로 본다.
  document.addEventListener('pointermove', e => { if (hoverAt && !select.contains(e.target)) hoverAt=''; }, {passive:true});
  drawer.addEventListener('pointerenter',keepChoices);
  drawer.addEventListener('focusin',keepChoices);
  page.addEventListener('watch:drawer',keepChoices);
  drawer.addEventListener('pointerleave',leaveChoices);
  select.onpointerdown=e=>{ hoverAt=pointerAt(e); cancelHover(); };
  select.onkeydown=e=>{
    if (e.key!=='ArrowDown') return;
    e.preventDefault();
    cancelHover();
    openChoices(true);
  };
  select.onclick=e=>{
    cancelHover();
    if (e.pointerType==='touch' || !e.detail) return openChoices(true);
    const options=modes().filter(hasContent);
    if (options.length) pick(options[(options.indexOf(mode)+1)%options.length]);
  };
  document.addEventListener('pointerdown', e => {
    if (drawer.dataset.kind === 'panels' && !drawer.contains(e.target) && !select.contains(e.target)) v.close();
  },true);
  pause.onclick = () => { paused=!paused; restart(); };
  window.watchFixtureUpdated = fresh => {
    if (!v.active()) return;
    v.drawRight();
    if (fresh && running()) startHold('events');
    else update();
  };
  /** 선택되지 않은 점수판의 경기 응답이 들어왔을 때(fixture.js). fresh면 그 경기의 타구장 소식을 잠시 보여 준다. */
  window.watchOtherUpdated = (board, fresh) => {
    if (!v.active() || !v.others.list().includes(board)) return;
    if (fresh && running()) startHold(board.id);
    else if (content.dataset.other===String(board.id)) update();
    else syncOthers();
  };
  let othersFrame;
  // 점수판을 추가하거나 지우고, 점수나 이름을 직접 고쳤을 때(render.js render)도 점수 목록을 맞춘다.
  window.syncWatchOthers = () => {
    if (!v.active()) return;
    cancelAnimationFrame(othersFrame);
    othersFrame = requestAnimationFrame(() => {
      // 보고 있던 경기가 지워졌거나 선택된 경기가 됐으면 패널부터 다시 정한다.
      const shown = content.dataset.other;
      if (shown && viewedOther(Number(shown))?.id !== Number(shown)) draw(); else syncOthers();
    });
  };
  document.addEventListener('goal:end',() => { if (v.active()) schedule(); });
  page.addEventListener('watch:layout',update);
  // 하단 선발의 팀 전환 버튼은 lineup.js가 직접 다시 그린다. 페이지 이름만 맞춘다.
  page.addEventListener('watch:bottom-page',syncPagePause);
  content.addEventListener('bench-panel:rendered',arrangeBench);
  content.addEventListener('team-fixtures:rendered',arrangeBench);
  page.addEventListener('watch:drawer',restart);
  document.addEventListener('lineup:updated',update);
  document.addEventListener('theme:colors-changed',update);
  document.addEventListener('events-panel:rendered',update);
  document.addEventListener('page:activated',() => {
    if (!v.active()) { stopScroll(); release(); endHold(); clearTimeout(timer); clearTimeout(rightTimer); rightTimer=null; }
    else restart();
  });
  document.addEventListener('settings:change',e => {
    const k=e.detail.category;
    // 점수판과 배경, 피치 투명도는 하단 패널과 관계없으므로 다시 그리거나 전환 시간을 처음부터 세지 않는다.
    if (!k?.startsWith('watch') || /^watch(Board|Alert|Video|PitchAlpha)/.test(k)) return;
    if (k==='watchAuto') paused=false;
    if (k==='watchLocation' && v.lineupAt('bottom') && !mode) mode='lineup_home';
    if (getSetting('watchAuto')==='on' && !cycle().includes(mode)) mode='';
    restart();
  });
  let blocked=false;
  /**
   * 편집 여부가 바뀌었으면 순환 타이머를 다시 예약한다(편집 중이면 멈추고, 끝나면 다시 시작).
   * 명단 감독 이름 입력처럼 body 바깥 깊은 곳에 생기는 입력창은 아래 MutationObserver가 보지 못하므로
   * lineup.js가 입력을 시작한 직후와 명단을 다시 그린 뒤 이 함수를 부른다.
   */
  // 편집을 시작할 때는 타이머만 멈춘다. restart()는 draw()로 하단을 다시 그려 방금 연 입력창을 지운다.
  // 편집이 끝나면 restart()로 다시 그리고 순환을 예약한다.
  function setBlocked(next) {
    if (next===blocked) return;
    blocked=next;
    if (!blocked) return restart();
    clearTimeout(timer);
    clearTimeout(rightTimer);
    rightTimer=null;
    stopScroll();
  }
  v.editingChanged = () => setBlocked(editing());
  // 공통 편집기마다 열림과 닫힘을 알리는 방식이 다르다. DOM 변경마다 순환 시간을 초기화하지 않고 편집 여부가 바뀔 때만 다시 예약한다.
  const observer = new MutationObserver(() => {
    // 점수판을 켜고 끌 때(body.watch-board) 로고의 탭 이동 가능 여부도 맞춘다.
    content.querySelectorAll('.wt-team-logo[data-side]').forEach(syncLogoAction);
    setBlocked(editing());
  });
  for (const el of [document.body,...document.querySelectorAll('.dp-manual-backdrop'),document.getElementById('settingsBackdrop'),document.getElementById('fixture-overlay')])
    observer.observe(el,{attributes:true,attributeFilter:['class'],childList:true});
  // 점수판을 끄면 점수판 로고 칸을 누를 수 없으므로 하단 패널의 현재 경기 팀 로고가 같은 로고 교체 메뉴를 연다(theme.js).
  // 점수판이 보일 때는 기존처럼 점수판 로고 칸에서만 연다. 메뉴가 떠 있는 동안은 editing()이 자동 전환을 멈춘다.
  content.addEventListener('click',e=>{
    const logo=e.target.closest('.wt-team-logo[data-side]');
    if (!logo || document.body.classList.contains('watch-board') || !window.openScoreboardLogoMenu) return;
    e.stopPropagation();
    window.openScoreboardLogoMenu(logo.dataset.side,logo);
  });
  // 키보드 사용자는 로고에 포커스를 두고 Enter/Space로 같은 메뉴를 연다. 점수판이 보이면 클릭과 같이 무시한다.
  content.addEventListener('keydown',e=>{
    if (e.key!=='Enter' && e.key!==' ') return;
    const logo=e.target.closest?.('.wt-team-logo[data-side]');
    if (!logo || document.body.classList.contains('watch-board') || !window.openScoreboardLogoMenu) return;
    e.preventDefault();
    e.stopPropagation();
    window.openScoreboardLogoMenu(logo.dataset.side,logo);
  });
  content.addEventListener('focusin',e=>{ if(e.target.matches('.mi-value input')) stopScroll(); });
  content.addEventListener('focusout',e=>{ if(e.target.matches('.mi-value input')) requestAnimationFrame(schedule); });
  document.addEventListener('click',() => {
    const pm=document.getElementById('pmContainer');
    if (pm) observer.observe(pm,{childList:true});
  },true);
  restart();
})(WatchView);
