// [같이보기 하단 패널의 렌더링과 자동 순환]
// 1. 경기 데이터로 선택 가능한 목록을 구하고 자동 순환에 포함할 패널을 따로 추린다.
// 2. 선발, 스탯, 이벤트는 하단 크기에 맞춰 구성하고 나머지는 큰 카메라 화면의 요소를 옮겨 쓴다.
// 3. 현재 패널의 마지막 페이지까지 보여 준 뒤 다음 패널로 이동한다. 뷰를 떠나면 옮긴 요소를 돌려놓는다.
// 오른쪽 팀 전환과 하단 패널 전환은 각자 순서를 기억한다. 폴링은 전환 시간을 다시 시작하지 않는다.
((v) => {
  const {page,content,bottom,drawer} = v;
  const labels = {lineup:'선발 라인업',...WATCH_PANELS};
  const paths = {
    stats:'M4 20V10M12 20V4M20 20V7', events:'M3 12h5l3-9 4 18 2-9h4',
    lineup:'M4 3h16v18H4zM4 12h16M9 3v4h6V3M9 21v-4h6v4',
    bench_home:'M3 8h17l-4-4M21 16H4l4 4', bench_away:'M21 8H4l4-4M3 16h17l-4 4',
    injuries:'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z', hth:'M4 5l16 14M20 5 4 19M4 10V5h5M15 5h5v5',
    fixtures:'M3 5h18v16H3zM3 10h18M8 3v4M16 3v4M8 15h3', match_info:'M12 11v6M12 7v.5M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
    standings:'M3 20v-9h6V4h6v10h6v6z',
    grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    pause:'M8 5v14M16 5v14', play:'M7 4v16l12-8z', prev:'M15 5l-7 7 7 7', next:'M9 5l7 7-7 7', close:'M6 6l12 12M18 6 6 18'
  };
  const icon = id => '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="'+(paths[id] || paths.grid)+'"/></svg>';
  const strip = document.createElement('div');
  strip.className = 'wt-strip';
  strip.innerHTML = '<button id="wt-choose" class="wt-control wt-btn" aria-controls="wt-drawer" type="button" title="클릭하면 다음 패널로 이동합니다. 마우스를 올리거나 ↓ 키로 목록을 엽니다."></button><b></b><button class="wt-control wt-btn" type="button"></button>';
  bottom.prepend(strip);
  const select = strip.querySelector('#wt-choose'), pause = strip.lastElementChild;
  // mode는 사용자가 보던 패널이다. 새 이벤트가 들어오면 hold로 표시만 잠시 바꿔 원래 위치를 보존한다.
  let mode = '', paused = false, timer, rightTimer, hold = false, statPage = 0, pages = 1;
  let frame, fixture, borrowed, anchor, fixturePage=0;
  const current = () => window._eventsLastData || lineupPanelState.lastEffectiveData;
  const editing = () => !drawer.hidden || !!document.querySelector('.ev-subst-picker-overlay,.ev-row-menu,.dp-manual-backdrop.open,#settingsBackdrop.open,#fixture-overlay.open,#pmContainer:not(:empty),body.sidebar-open,#wt-content .mi-value input');
  const running = () => v.active() && !paused && !editing() && getSetting('watchAuto') === 'on';
  const interval = () => getSetting('watchSeconds')*1000;
  // 수동 선택은 자동 순환에서 제외한 항목도 허용한다. 선발은 별도 체크박스 대신 라인업 표시 위치를 따른다.
  function modes() {
    const list = lpStatAvailableModes(true);
    if (v.lineupAt('bottom') && ['home','away'].some(side => lineupPanelState.lastEffectiveData?.[side+'Lineup']?.startXi?.length)) list.unshift('lineup');
    return list;
  }
  function cycle() {
    return modes().filter(m => m === 'lineup' || getSetting('watchShow_'+m)==='on');
  }
  // 이동한 실제 패널을 제자리에 돌려놓아 기존 이벤트 핸들러와 위젯 인스턴스를 유지한다.
  function release() {
    if (borrowed) {
      v.restoreScorerNames(borrowed);
      borrowed.querySelectorAll('.bc-body [data-role]').forEach(el=>delete el.dataset.role);
      borrowed.querySelectorAll('.wt-team-logo').forEach(el=>el.remove());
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

  // 카메라의 세로 명단을 빌려올 때 하단 높이에 맞춰 위에서 아래로 채울 행 수를 정한다.
  function arrangeBench() {
    for (const el of content.querySelectorAll('.bc-cycle-title [data-team-nickname-side],[data-injury-side],.tf-team[data-fixture-side]')) {
      const side=el.dataset.teamNicknameSide || el.dataset.injurySide || el.dataset.fixtureSide;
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
            logo.onerror=()=>{logo.hidden=true;};
            header.prepend(logo);
            if (typeof LogoTrim!=='undefined') LogoTrim.render(logo,url);
            else logo.src=url;
          }
        }
      }
      el.style.setProperty('--wt-team-bg',colors.bg);
      el.style.setProperty('--wt-team-ink',colors.text);
    }
    if (content.querySelector('.tf-body')) fitFixtureNames();
    const list = content.querySelector('.bc-body');
    if (!list) {
      v.fitTeamLabels(content.querySelectorAll('.ic-team .dp-side-name'));
      return;
    }
    const players = window._lpStatBenchData?.[list.dataset.benchSide] || [];
    v.restoreScorerNames(list);
    const items = list.querySelectorAll('.dp-item');
    const preferred = Math.min(getSetting('watchOtherFont')*v.box.scale,content.clientHeight/4.8);
    content.style.fontSize=preferred+'px';
    // 제목과 로고를 제외한 실제 너비에 맞춰 열 수를 정한다. 9em은 CSS의 선수 한 칸 최소 폭이다.
    // 행을 한 줄 더 쓰는 편이 글씨를 덜 줄일 때만 행 수를 늘린다.
    const style = getComputedStyle(list);
    const gapX = parseFloat(style.columnGap), gapY = parseFloat(style.rowGap);
    const width = list.clientWidth, height = list.offsetHeight;
    const capacity = Math.floor((height+gapY)/(preferred*1.3+2+gapY));
    let rows = Math.max(1,Math.min(5,capacity,items.length));
    let size = 0;
    for (let n=rows; n<=Math.min(5,items.length); n++) {
      const cols = Math.ceil(items.length/n);
      const maxWidth = (width-(cols-1)*gapX-1)/cols/9;
      const maxHeight = ((height-(n-1)*gapY)/n-2)/1.3;
      const fit = Math.min(preferred,maxWidth,maxHeight);
      if (fit>size) { size=fit; rows=n; }
      if (size===preferred) break;
    }
    // 읽을 수 있는 크기보다 더 좁아지면 기존 가로 이동을 허용해 마지막 선수까지 접근할 수 있게 한다.
    content.style.fontSize=Math.min(preferred,Math.max(12*v.box.scale,size))+'px';
    content.style.setProperty('--bench-rows',rows);
    v.fitTeamLabels(content.querySelectorAll('.bc-cycle-title [data-team-nickname-side]'));
    const resolve=roleFor(lineupPanelState.lastEffectiveData?.[list.dataset.benchSide+'Lineup']);
    items.forEach((el,i) => {
      const pos = resolve(players[i]);
      if (pos) el.dataset.role = pos;
    });
    for (const el of items) {
      const name = el.querySelector('.dp-item-name');
      if (name && name.scrollWidth>name.clientWidth && !v.fitScorerName(name)) delete el.dataset.role;
    }
  }
  const sectionPage={events:0,hth:0};
  let sectionCount=1;
  let sectionItems, statItems;
  // 기본 전체화면의 이벤트 5건, 상대전적 5경기를 전환 간격 한 번의 기준으로 삼는다.
  // 창이 낮아져도 같은 수의 항목에는 같은 시간을 배정하며, 한 페이지뿐이어도 비례 계산한다.
  const sectionBaseline = 5;
  function pageInterval() {
    const base = interval();
    if (mode==='stats' && pages>1) return stPageIntervalMs(base,statItems);
    if (mode in sectionPage) return stPageIntervalMs(base,sectionItems,sectionBaseline);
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
        if (type==='events') draw(); else renderRecord();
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
  // 공통 이벤트 렌더러가 만든 새 행에서 현재 페이지에 해당하는 부분만 꺼낸다. 원본 패널의 필터나 스크롤 위치는 변경하지 않는다.
  function events() {
    const rows = window.createWatchEventRows?.() || [];
    // 최신순 단일 목록으로 읽고, 좁은 패널에서는 교체 두 명을 두 줄에 배치한다.
    const font=parseFloat(content.style.fontSize);
    const narrow=content.clientWidth<font*39;
    content.classList.toggle('wt-event-stack',narrow);
    const per=Math.max(1,Math.floor((content.clientHeight-6)/((narrow?3.25:1.5)*font+5)));
    content.style.setProperty('--wt-event-count',String(per));
    const first=Math.min(sectionPage.events,Math.max(0,Math.ceil(rows.length/per)-1))*per;
    const visibleRows=rows.slice(first,first+per);
    content.style.gridTemplateColumns='minmax(0,1fr)';
    // 이름 중복이나 미연결 기록을 잘못 표시하지 않도록 팀과 선수 ID가 일치할 때만 보강한다.
    const players = new Map();
    for (const side of ['home','away']) {
      const team = lineupPanelState.lastEffectiveData?.[side+'Lineup'];
      if (!team) continue;
      const resolve=roleFor(team);
      for (const player of [...(team.startXi || []),...(team.substitutes || [])]) {
        if (!(Number(player.playerId)>0)) continue;
        const role = resolve(player);
        players.set(side+player.playerId,{number:player.number,role});
      }
    }
    visibleRows.forEach(({create,event},i) => {
      const row=create();
      for (const el of row.querySelectorAll('.ev-text-name,.ev-text-assist')) {
        const assist = el.matches('.ev-text-assist') || el.closest('.ev-text-in');
        const info = players.get(event.side+(assist ? event.assistId : event.playerId));
        if (!info) continue;
        const tag = document.createElement('span');
        tag.className='wt-player';
        const text = el.textContent;
        el.replaceChildren(tag);
        if (el.matches('.ev-text-assist')) el.prepend('도움 ');
        if (info.number != null) tag.dataset.number=info.number;
        tag.textContent = text.replace(/^어시스트:\s*/,'');
        if (info.role && !/^\d+$/.test(info.role)) tag.dataset.role=info.role;
      }
      if (!first && !i) row.classList.add('wt-latest');
      content.append(row);
    });
    paginate('events',content,rows,per);
    for (const tag of content.querySelectorAll('.wt-player[data-role]')) {
      if (tag.scrollWidth > tag.clientWidth) delete tag.dataset.role;
    }
    evRefitPanelRows(content,font);
    if (hold) content.querySelector('.wt-latest')?.classList.add('wt-fresh');
  }
  // 경기 변경으로 선택한 패널이 사라지면 순환 대상부터 찾는다. 순환할 항목이 없더라도 수동으로 볼 수 있는 데이터가 있으면 표시한다.
  function draw() {
    if (!v.active() || !v.box) return;
    const available = modes(), allowed = cycle();
    const auto = getSetting('watchAuto')==='on';
    if (!available.includes(mode)) mode = (auto && allowed.length ? allowed : available)[0] || '';
    const visible = hold ? 'events' : mode;
    select.innerHTML = icon('grid');
    select.append(labels[visible] || '패널 선택');
    select.setAttribute('aria-expanded',String(drawer.dataset.kind === 'panels'));
    strip.querySelector('b').textContent = labels[visible] || '경기 정보';
    pause.hidden = !auto;
    pause.innerHTML = icon(paused ? 'play' : 'pause');
    pause.title = paused ? '자동 순환 재개' : '자동 순환 일시정지';
    pause.setAttribute('aria-label',pause.title);
    // 같은 패널의 내용만 갱신됐다면 요소를 떼지 않는다. 편집 중인 입력과 기존 목록의 스크롤 위치를 유지한다.
    if (borrowed && content.dataset.mode === visible) {
      content.style.fontSize=Math.min(getSetting('watchOtherFont')*v.box.scale,content.clientHeight/4.2)+'px';
      if (visible==='hth') renderRecord();
      return arrangeBench();
    }
    strip.querySelectorAll('.wt-pages,.dp-side-edit-btn,.wt-swap').forEach(el => el.remove());
    release();
    content.replaceChildren();
    content.dataset.mode = visible;
    content.className = visible==='lineup' ? 'wt-rosters' : '';
    content.style.gridTemplateColumns='';
    const font = visible==='stats'?'Stats':visible==='events'?'Events':'Other';
    content.style.fontSize = Math.min(getSetting('watch'+font+'Font')*v.box.scale,content.clientHeight/4.2)+'px';
    if (visible==='lineup') v.drawLineup(content);
    else if (visible==='stats') stats();
    else if (visible==='events') events();
    else if (visible) {
      if (visible==='hth') lpStatEnsureModeReady(visible);
      const attr = {injuries:'injury-cycle',fixtures:'team-fixtures'}[visible] || visible.replace('_','-');
      borrow('[data-'+attr+'-panel]');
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
    const totals={home:0,draw:0,away:0};
    for (const match of _hthState.displayMatches || []) {
      if (match.homeScore==null || match.awayScore==null) continue;
      const result=hthGetColorSide(match,data);
      if (result in totals) totals[result]++;
    }
    const count=totals.home+totals.draw+totals.away;
    record.hidden=!count;
    record.innerHTML='<span>최근 '+count+'경기</span><strong><i class="tf-win">'+totals.home+'승</i> <i class="tf-draw">'+totals.draw+'무</i> <i class="tf-loss">'+totals.away+'패</i></strong>';
    const team=document.createElement('b');
    team.textContent=getTeamName(data,'home') || '홈팀';
    team.title=team.textContent+' (홈팀) 기준';
    const colors=getLineupSideColors(data,'home');
    team.style.background=colors.bg;
    team.style.color=colors.text;
    record.prepend(team);
    const more=borrowed?.querySelector('.hth-more');
    if (more) {
      const expand=document.createElement('button');
      expand.type='button';
      expand.textContent='더보기 +'+Math.min(10,hthFilterPastMatches(_hthState.hthData?.matches).length-_hthState.displayMatches.length);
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
    }
    function recordColumns() { return Math.max(1,Math.min(5,Math.floor((content.clientWidth-record.offsetWidth)/(225*v.box.scale)))); }
  }
  content.addEventListener('hth-panel:rendered',renderRecord);
  function showPeriod(index) {
    fixturePage=index;
    content.querySelectorAll('.wt-period button').forEach((button,i)=>button.setAttribute('aria-pressed',String(i===index)));
    window.watchFixturesEnsure(current(),index);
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
  // 처음과 끝에 각각 표시 시간의 12%를 남겨 첫 행과 마지막 행을 읽을 수 있게 한다. 사용자가 직접 움직이면 자동 스크롤만 중지한다.
  function scrollLists(delay=0) {
    const start = performance.now()+delay, duration = interval();
    // 폴링으로 목록이 교체돼도 같은 진행률로 새 요소를 찾는다.
    function step(now) {
      if (!running()) return;
      const progress = Math.min(1,Math.max(0,(now-start-duration*.12)/(duration*.76)));
      for (const el of content.querySelectorAll('.bc-body,.ic-list,.ic-body,.mi-body,.tf-body')) {
        if (el.scrollWidth > el.clientWidth) el.scrollLeft = progress*(el.scrollWidth-el.clientWidth);
        if (el.scrollHeight > el.clientHeight) el.scrollTop = progress*(el.scrollHeight-el.clientHeight);
      }
      if (progress<1) scrollFrame=requestAnimationFrame(step);
    }
    scrollFrame=requestAnimationFrame(step);
  }
  // 다음 이동 한 번만 예약한다. 새 이벤트를 보여 준 5초가 끝나면 페이지를 넘기지 않고 원래 패널로 복귀한다.
  function schedule() {
    stopScroll();
    clearTimeout(timer);
    if (!running()) return;
    if (borrowed && mode!=='hth') scrollLists();
    timer = setTimeout(() => {
      if (!running()) return;
      if (hold) hold = false;
      else if (mode in sectionPage && sectionPage[mode]+1<sectionCount) sectionPage[mode]++;
      else if (mode==='fixtures' && !fixturePage) { showPeriod(1); schedule(); return; }
      else if (mode==='lineup' && v.bottomSplit && !v.bottomPage) v.bottomPage=1;
      else if (mode==='lineup' && v.bottomSingle && !v.bottomSide) { v.bottomSide=1; v.bottomPage=0; }
      else if (mode==='stats' && statPage+1<pages) statPage++;
      else {
        sectionPage.events=sectionPage.hth=0;
        const list = cycle();
        if (list.length) mode = list[(list.indexOf(mode)+1)%list.length];
        fixturePage = v.bottomPage = v.bottomSide = statPage = 0;
        if (mode==='fixtures' && borrowed?.hasAttribute('data-team-fixtures-panel')) showPeriod(0);
      }
      draw(); schedule();
    },hold ? 5000 : pageInterval());
  }
  // 오른쪽 한 팀 피치는 하단 자동 순환을 꺼도 교대로 표시할 수 있다. 사용자가 일시정지하거나 편집 중이면 두 타이머 모두 멈춘다.
  function restart() {
    clearTimeout(rightTimer);
    if (!running()) hold=false;
    draw(); schedule();
    function swap() {
      if (!rotateTeam()) return;
      if (v.rightSingle && !hold) { v.rightSide ^= 1; v.drawRight(); }
      rightTimer = setTimeout(swap,interval());
    }
    function rotateTeam() {
      return running() || (v.active() && !paused && !editing() && getSetting('watchPitchTeams')==='single' && v.right.querySelector('.wt-pitch'));
    }
    if (rotateTeam()) rightTimer = setTimeout(swap,interval());
  }
  // 한 경기에서 여러 패널이 동시에 갱신돼도 한 프레임에 모아 처리한다. 경기 ID가 바뀐 경우에만 팀 순서와 페이지를 초기화한다.
  function update() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const id = current()?.matchInfo?.fixtureId;
      if (fixture !== id) {
        fixture=id;
        sectionPage.events=sectionPage.hth=0;
        hold=false;
        fixturePage=v.rightSide=v.bottomPage=v.bottomSide=statPage=0;
        release();
        v.drawRight();
        restart();
      } else draw();
    });
  }
  // 목록을 열어 선택한 경우에는 닫힘 이벤트가 restart를 호출한다. 버튼으로 바로 이동했을 때만 여기서 직접 호출한다.
  function pick(id) {
    if (!modes().includes(id)) return;
    if (mode!==id) { sectionPage.events=sectionPage.hth=0; fixturePage=statPage=0; v.bottomPage=v.bottomSide=0; }
    mode=id;
    hold=false;
    if (drawer.hidden) restart();
    else v.close();
  }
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
    cancelHover();
    clearTimeout(leaveTimer);
    leaveTimer = setTimeout(() => {
      if (drawer.dataset.kind!=='panels' || drawer.matches(':hover,:focus-within') || select.matches(':hover')) return;
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return v.close();
      closing=drawer.animate([{opacity:1},{opacity:0,transform:'translateY(6px)'}],{duration:120,easing:'ease-in'});
      closing.onfinish=()=>{ if (drawer.dataset.kind==='panels') v.close(); };
    },180);
  }
  select.onpointerenter = e => {
    keepChoices();
    cancelHover();
    if (e.pointerType==='mouse') hoverTimer=setTimeout(()=>{
      if (select.matches(':hover') && !editing()) openChoices(false);
    },500);
  };
  select.onpointerleave=leaveChoices;
  drawer.addEventListener('pointerenter',keepChoices);
  drawer.addEventListener('focusin',keepChoices);
  page.addEventListener('watch:drawer',keepChoices);
  drawer.addEventListener('pointerleave',leaveChoices);
  select.onpointerdown=cancelHover;
  select.onkeydown=e=>{
    if (e.key!=='ArrowDown') return;
    e.preventDefault();
    cancelHover();
    openChoices(true);
  };
  select.onclick=e=>{
    cancelHover();
    if (e.pointerType==='touch' || !e.detail) return openChoices(true);
    const options=modes();
    if (options.length) pick(options[(options.indexOf(mode)+1)%options.length]);
  };
  document.addEventListener('pointerdown', e => {
    if (drawer.dataset.kind === 'panels' && !drawer.contains(e.target) && !select.contains(e.target)) v.close();
  },true);
  pause.onclick = () => { paused=!paused; restart(); };
  window.watchFixtureUpdated = fresh => {
    if (!v.active()) return;
    v.drawRight();
    if (fresh && running()) { sectionPage.events=0; hold=true; draw(); schedule(); }
    else update();
  };
  page.addEventListener('watch:layout',update);
  content.addEventListener('bench-panel:rendered',arrangeBench);
  content.addEventListener('team-fixtures:rendered',arrangeBench);
  page.addEventListener('watch:drawer',restart);
  document.addEventListener('lineup:updated',update);
  document.addEventListener('theme:colors-changed',update);
  document.addEventListener('events-panel:rendered',update);
  document.addEventListener('page:activated',() => {
    if (!v.active()) { stopScroll(); release(); hold=false; clearTimeout(timer); clearTimeout(rightTimer); }
    else restart();
  });
  document.addEventListener('settings:change',e => {
    const k=e.detail.category;
    if (!k?.startsWith('watch')) return;
    if (k==='watchAuto') paused=false;
    if (k==='watchLocation' && v.lineupAt('bottom') && !mode) mode='lineup';
    if (getSetting('watchAuto')==='on' && !cycle().includes(mode)) mode='';
    restart();
  });
  let blocked=false;
  // 공통 편집기마다 열림과 닫힘을 알리는 방식이 다르다. DOM 변경마다 순환 시간을 초기화하지 않고 편집 여부가 바뀔 때만 다시 예약한다.
  const observer = new MutationObserver(() => {
    const next=editing();
    if (next!==blocked) { blocked=next; restart(); }
  });
  for (const el of [document.body,...document.querySelectorAll('.dp-manual-backdrop'),document.getElementById('settingsBackdrop'),document.getElementById('fixture-overlay')])
    observer.observe(el,{attributes:true,attributeFilter:['class'],childList:true});
  content.addEventListener('focusin',e=>{ if(e.target.matches('.mi-value input')) stopScroll(); });
  content.addEventListener('focusout',e=>{ if(e.target.matches('.mi-value input')) requestAnimationFrame(schedule); });
  document.addEventListener('click',() => {
    const pm=document.getElementById('pmContainer');
    if (pm) observer.observe(pm,{childList:true});
  },true);
  restart();
})(WatchView);
