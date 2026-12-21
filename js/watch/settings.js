// [전체 설정과 같이보기 빠른 설정 연결]
// 1. WATCH_SETTINGS의 그룹 번호와 선택지를 읽어 두 화면에 필요한 입력 요소를 만든다.
// 2. 변경 사항은 setSetting으로 저장하고 sync에서 두 화면의 선택값과 사용 가능 여부를 함께 갱신한다.
// 3. 하단 공간이 달라지면 arrange가 현재 조작 중인 항목이 포함된 페이지를 다시 찾는다.
// 전체 설정의 설명과 하단 조작은 같은 설정 키와 변경 알림을 사용한다.
((view) => {
  const { page, drawer, gear } = view;
  const groups = [
    ['화면 배치','크기는 전체 너비 기준이다. 모서리는 비율을 유지하며, 캠 경계를 끌면 영상 위치가 유지된다.'],
    ['라인업','기본은 양 팀을 한 피치에 표시한다. 한 팀씩 자동 전환은 패널 전환 간격을 사용한다. 채팅 공간이 필요하면 하단 순환을 선택한다.'],
    ['패널','데이터가 있는 패널만 순환한다. 선발은 라인업 위치에 따라 포함된다.'],
    ['글씨와 배경','1920px 기준 글씨 크기다. 공간이 좁으면 저장값을 유지하고 표시 크기만 조정한다.'],
    ['점수판','점수판이 꺼지면 알림과 소리도 멈춘다.']
  ];
  // 기존 공통 설정을 바로 조정한다. 같이보기 전용 저장 및 초기화 대상에는 포함하지 않는다.
  // 전체 설정의 문구와 선택값을 공유한다. 득점자 표기는 점수판 메뉴에서 관리한다.
  const shared = {};
  for (const key of ['lineup','lineupHideInitial','event','eventHideInitial','roster','teamName','teamLogo']) {
    const row = document.querySelector('#settingsBackdrop [data-settings-cat="'+key+'"]').closest('.sp-row');
    shared[key] = [row.querySelector('.sp-label-main').textContent,
      Object.fromEntries([...row.querySelectorAll('.sp-toggle-side')].map(side=>[side.dataset.side,side.textContent.trim()]))];
  }
  const specs = Object.entries(WATCH_SETTINGS);
  const full = document.querySelector('[data-sp-tab-section="watch"]');
  const button = (label, action) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'wt-btn';
    b.textContent = label;
    b.onclick = action;
    return b;
  };
  function switches(keys) {
    const list = document.createElement('div');
    list.className='sp-manual-reset-toggles wt-panel-mode-toggles';
    for (const key of keys) {
      const label = document.createElement('label');
      label.className='sp-mini-toggle-item';
      label.innerHTML='<span class="sp-switch sp-switch-mini"><input type="checkbox"><span class="sp-switch-slider"></span></span><span class="sp-mini-toggle-label"></span>';
      label.lastChild.textContent=WATCH_SETTINGS[key][1];
      const input = label.querySelector('input');
      input.dataset.watchKey=key;
      input.onchange=()=>setSetting(key,input.checked?'on':'off');
      list.append(label);
    }
    return list;
  }
  const cycleKeys = specs.map(([key])=>key).filter(key=>key.startsWith('watchShow_'));
  // 패널별 순환 여부는 한 묶음으로 표시하므로 개별 행에서는 제외한다. 공통 이름 설정은 빠른 설정에서만 추가한다.
  function groupFields(group,compact) {
    if (compact && group===groups.length) return Object.keys(shared).map(key=>field(key,true));
    const rows = specs.filter(([key,s])=>s[0]===group && !cycleKeys.includes(key)).map(([key])=>field(key,compact));
    if (group===2) {
      const row = document.createElement('div');
      row.className = compact?'wt-cycle':'sp-row sp-row-manual-reset sp-row-panel-modes';
      row.innerHTML='<div class="sp-row-label"><span class="sp-label-main">자동 전환 시 표시할 패널</span></div>';
      row.firstChild.append(switches(cycleKeys));
      rows.push(row);
    }
    return rows;
  }
  // compact가 참이면 영상 아래에 들어가는 버튼과 슬라이더를 만든다. 전체 설정에서는 같은 키를 기존 스위치와 초기화 버튼에 연결한다.
  function field(key, compact) {
    if (compact && key==='watchAuto') {
      const row = switches([key]);
      row.classList.add(compact?'wt-auto':'sp-row');
      return row;
    }
    const [group,label,,choices,max,step] = WATCH_SETTINGS[key] || [groups.length,shared[key][0],null,shared[key][1]];
    const row = document.createElement('div');
    row.className = compact ? 'wt-field' : 'sp-row';
    row.innerHTML = '<span class="sp-row-label"><span class="sp-label-main"></span></span>';
    row.querySelector('.sp-label-main').textContent = label;
    const hints = {
      watchMarks:'명단에서 득점, 도움, 카드 아이콘을 작게 하면 긴 선수명이 들어갈 공간이 늘어납니다.',
      watchPitchTeams:'두 팀을 함께 표시할 공간이 부족하면 한 팀씩 전환합니다.',
      watchUp:'기본 높이는 오른쪽 열의 폭에 맞춥니다. 높이 경계를 두 번 클릭하면 자동으로 돌아갑니다.',
      watchLeft:'하단 패널 너비를 줄여 오른쪽에 캠 공간을 확보합니다.',
      watchShare:'기존 카메라 뷰의 패널 색상과 투명도를 같이 사용합니다.'
    };
    if (hints[key]) {
      row.title=hints[key];
      row.firstChild.setAttribute('aria-description',hints[key]);
      row.firstChild.tabIndex=0;
      row.firstChild.classList.add('wt-help');
    }
    if (!compact && specs.find(([,v]) => v[0] === group)[0] === key) {
      const hint = document.createElement('span');
      hint.className = 'sp-label-sub';
      hint.textContent = groups[group][1];
      row.firstChild.append(hint);
    }
    let el;
    if (!compact && choices?.on && choices?.off) {
      const cluster = document.createElement('div');
      cluster.className='sp-toggle-cluster';
      cluster.innerHTML='<span class="sp-toggle-side" data-side="off"></span><label class="sp-switch"><input type="checkbox"><span class="sp-switch-slider"></span></label><span class="sp-toggle-side" data-side="on"></span>';
      for (const side of cluster.querySelectorAll('[data-side]')) side.textContent=choices[side.dataset.side];
      const input=cluster.querySelector('input');
      input.dataset.watchKey=key;
      input.setAttribute('aria-label',label);
      input.onchange=()=>setSetting(key,input.checked?'on':'off');
      row.append(cluster);
      return row;
    }
    if (compact && typeof choices === 'object') {
      // 브라우저 기본 선택 목록은 영상 위로 펼쳐질 수 있어 하단 안에서만 값을 고른다.
      const segment=document.createElement('div');
      segment.className='wt-segments';
      segment.setAttribute('role','group');
      segment.setAttribute('aria-label',label);
      const short = {watchLocation:['오른쪽','하단','양쪽','숨김'],watchPitch:['자동','피치','목록'],watchPitchTeams:['양 팀','한 팀씩']};
      Object.entries(choices).forEach(([value,text],i)=>{
        const b=button(short[key]?.[i] || text,()=>setSetting(key,value));
        b.dataset.choice=value;
        b.title=text;
        b.setAttribute('aria-label',text);
        segment.append(b);
      });
      segment.dataset.watchKey=key;
      row.append(segment);
      return row;
    } else if (typeof choices === 'object') {
      el = document.createElement('select');
      el.className='sp-select';
      for (const [value,text] of Object.entries(choices)) el.add(new Option(text,value));
    } else {
      el = document.createElement('input');
      if (choices === 'color') el.type = 'color';
      else {
        Object.assign(el,{type:'range',min:choices,max,step});
        // 피치 글씨의 자동 상태를 숫자 범위 바로 아래 한 칸에 둔다. 사용자가 선택한 최소 글씨 크기와 자동 계산을 구별한다.
        if (key === 'watchPitchFont') el.min = choices-1;
        row.append(document.createElement('output'));
      }
    }
    el.dataset.watchKey = key;
    el.setAttribute('aria-label',label);
    el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', () => {
      const auto = key === 'watchPitchFont' && el.value === el.min;
      if (!setSetting(key, auto ? 'auto' : el.type === 'range' ? Number(el.value) : el.value)) sync();
    });
    if (!compact && el.type==='range') {
      const cluster=document.createElement('div');
      cluster.className='sp-slider-cluster';
      const output=row.querySelector('output');
      output.className='sp-slider-value';
      const restore=button('초기화',()=>reset([key]));
      restore.className='sp-slider-reset';
      restore.setAttribute('aria-label',label+' 초기화');
      cluster.append(output,el,restore);
      row.append(cluster);
    } else row.append(el);
    return row;
  }

  // 상위 선택에 따라 지금 적용할 수 없는 이유를 반환한다. 값을 지우지 않아 라인업이나 점수판을 다시 켜면 이전 선택을 그대로 쓸 수 있다.
  function disabledReason(key) {
    const board=getSetting('watchBoard')==='on';
    if (!board && ['watchBoardScale','watchAlert','watchAlertScale'].includes(key)) return '점수판을 켜면 사용할 수 있어요.';
    if (key==='watchAlertScale' && getSetting('watchAlert')==='off') return '경기 알림 위치를 먼저 선택하세요.';
    if (key==='lineupHideInitial' && getSetting('lineup')==='long' || key==='eventHideInitial' && getSetting('event')==='long')
      return '단축명을 선택하면 이니셜 표시를 바꿀 수 있어요.';
    const right=view.lineupAt('right'), bottom=view.lineupAt('bottom');
    if (!right && ['watchPitch','watchPitchTeams','watchPitchAlpha','watchRightFont','watchPitchFont'].includes(key))
      return '표시 위치에서 오른쪽 또는 양쪽을 선택하세요.';
    if (!bottom && ['watchTeams','watchBottomFont'].includes(key))
      return '표시 위치에서 하단 또는 양쪽을 선택하세요.';
    if (!right && !bottom && key==='watchMarks') return '선발 라인업을 표시하면 사용할 수 있어요.';
    if (getSetting('watchPitch')==='list' && ['watchPitchTeams','watchPitchAlpha','watchPitchFont'].includes(key))
      return '오른쪽 라인업 형식을 자동 또는 피치로 변경하세요.';
    if (getSetting('watchPitch')==='pitch' && key==='watchRightFont') return '오른쪽 목록에서 사용하는 글씨 크기입니다.';
    return '';
  }

  // 저장된 설정과 실제 표시 상태를 구분한다. 다른 뷰에 있는 동안에는 같이보기 점수판 설정이 켜져 있어도 공통 점수판에 적용하지 않는다.
  function sync() {
    const share = getSetting('watchShare') === 'on';
    const board = view.active() && getSetting('watchBoard') === 'on';
    const wasVisible = document.body.classList.contains('watch-board');
    if (!board && wasVisible) window.notificationSounds?.stop();
    // 점수판을 숨긴 동안 계산할 수 없었던 팀명 너비를 표시 직후 복원한다.
    if (board && !wasVisible) requestAnimationFrame(() => {
      if (document.body.classList.contains('watch-board')) window.fsmBoardRender?.();
    });
    document.body.classList.toggle('watch-board', board);
    document.body.style.setProperty('--wt-scale', String(getSetting('watchBoardScale')/100));
    for (const el of document.querySelectorAll('[data-watch-key]')) {
      const k = el.dataset.watchKey;
      const val = getSetting(k);
      const reason=disabledReason(k);
      const row=el.closest('.wt-field,.sp-row');
      if (row?.classList.contains('sp-row') && ['watchColor','watchAlpha'].includes(k)) row.hidden=share;
      if (row && (reason || row.hasAttribute('data-wt-disabled'))) {
        if (reason) {
          row.dataset.wtDisabled=reason;
          row.title=reason;
          row.setAttribute('aria-description',reason);
        } else {
          delete row.dataset.wtDisabled;
          row.title=row.querySelector('.wt-help')?.getAttribute('aria-description') || '';
          row.removeAttribute('aria-description');
        }
      }
      if (el.type === 'checkbox') {
        el.checked=val==='on';
        const cluster=el.closest('.sp-toggle-cluster');
        if (cluster) {
          el.disabled=!!reason;
          cluster.classList.toggle('is-locked',el.disabled);
          for (const side of cluster.querySelectorAll('[data-side]')) side.classList.toggle('is-active',side.dataset.side===val);
        }
        continue;
      }
      if (val !== 'auto' || el.type !== 'range') el.value = val;
      if (el.classList.contains('wt-segments')) {
        for (const b of el.children) {
          b.setAttribute('aria-pressed',String(b.dataset.choice===val));
          b.disabled=!!reason;
        }
      }
      el.disabled = !!reason || (share && ['watchColor','watchAlpha'].includes(k));
      if (el.type !== 'range') continue;
      if (el.nextElementSibling?.classList.contains('sp-slider-reset')) el.nextElementSibling.disabled=el.disabled || val===WATCH_SETTINGS[k][2];
      // 캠 높이가 자동이면 계산 결과를 슬라이더에만 표시한다. 창 크기가 바뀔 때마다 수동 설정으로 저장되는 것을 방지한다.
      const axis = k.slice(5), box = view.box;
      if (k === 'watchUp' && val === 'auto') {
        const live = view.active() && box;
        el.max = live ? box.limits.Up[1] : WATCH_SETTINGS[k][4];
        el.value = live ? box.up*100/box.w : 8.75;
        const label = live ? '자동 ('+Math.round(box.h-box.y+box.up)+'px)' : '자동';
        el.previousElementSibling.textContent = label;
        el.setAttribute('aria-valuetext',label);
        continue;
      }
      if (k === 'watchPitchFont' && val === 'auto') {
        el.value = el.min;
        const px = view.right.querySelector('.wt-pitch') && view.right.style.getPropertyValue('--lp-name-base-size');
        el.previousElementSibling.textContent = px ? '자동 ('+px+')' : '자동';
        el.setAttribute('aria-valuetext',el.previousElementSibling.textContent);
        continue;
      }
      let label = Number(val.toFixed(2)) + WATCH_SETTINGS[k][6];
      el.removeAttribute('aria-valuetext');
      if (view.active() && box && box.limits[axis]) {
        el.max = box.limits[axis][1];
        el.value = Math.min(val,box.limits[axis][1]);
        label = axis === 'Size' ? Math.round(box.x)+' × '+Math.round(box.y)
          : '+'+Math.round(axis === 'Up' ? box.up : box.left)+'px';
      } else el.max = WATCH_SETTINGS[k][4];
      el.previousElementSibling.textContent = label;
    }
    const alpha = getSetting('greenscreen') === 'on' ? 1 : 1-getSetting('watchAlpha')/100;
    const color = chromaSafe(panelSurfaceColor(getSetting('watchColor')));
    const rgb = parseAnyColor(color);
    page.style.setProperty('--wt-bg', share ? 'rgba(var(--info-panel-rgb),var(--panel-alpha))'
      : 'rgba('+[rgb.r,rgb.g,rgb.b,alpha].join(',')+')');
    page.style.setProperty('--wt-text', share ? 'var(--info-text)' :
      (teamColorContrastRatio(color,'#fff') > teamColorContrastRatio(color,'#111111') ? '#fff' : '#111111'));
    page.style.setProperty('--lp-pitch-alpha', String(1-getSetting('watchPitchAlpha')/100));
  }
  const reset = keys => {
    for (const key of keys) setSetting(key, SETTINGS_DEFAULTS[key]);
    sync();
  };
  groups.forEach(([title],i) => {
    const heading = document.createElement('div');
    heading.className = 'sp-section-title';
    heading.textContent = title;
    full.append(heading);
    full.append(...groupFields(i,false));
  });
  const restoreAll=button('같이보기 설정 초기화',()=>{
    restoreAll.hidden=true;
    confirmReset.hidden=false;
  });
  const confirmReset=document.createElement('div');
  confirmReset.hidden=true;
  confirmReset.append('같이보기 설정을 모두 초기화할까요? ',
    button('취소',cancelReset),button('모두 초기화',()=>{reset(Object.keys(WATCH_SETTINGS)); cancelReset();}));
  function cancelReset() { confirmReset.hidden=true; restoreAll.hidden=false; }
  full.append(restoreAll,confirmReset);

  let group = 1, index = 0, fields, pager, grid;
  // 배경색처럼 조건에 따라 사라지는 행은 페이지 수 계산에서 먼저 뺀다. 포커스가 남아 있으면 그 항목을 기준으로 페이지 번호를 보정한다.
  function arrange() {
    if (drawer.dataset.kind !== 'settings') return;
    const { clientWidth:w, clientHeight:h } = drawer;
    // 배경을 직접 지정하면 색과 투명도까지 한 화면에서 조정할 수 있게 한다.
    const rows = Math.min(group===3 ? 5 : 4,Math.max(2, Math.floor((h-36)/32)));
    const cols = w>=1020 ? 3 : 2;
    const activeFields=fields.filter(el=>{
      const key=el.querySelector('[data-watch-key]')?.dataset.watchKey;
      const skip=(['watchColor','watchAlpha'].includes(key) && getSetting('watchShare')==='on');
      el.hidden=skip;
      return !skip;
    });
    const count = rows*cols, total = Math.ceil(activeFields.length/count);
    const focus = activeFields.findIndex(item => item.contains(document.activeElement));
    index = focus < 0 ? Math.min(total-1,index) : Math.floor(focus/count);
    drawer.classList.toggle('wt-tight', h < 130 || w < 1150);
    if (group===2) {
      grid.style.gridTemplateColumns = 'minmax(176px,24%) 1fr';
      grid.style.gridTemplateRows = 'repeat(2,minmax(0,1fr))';
      pager.hidden=true;
      return;
    }
    grid.style.gridTemplateColumns = 'repeat('+cols+',minmax(0,1fr))';
    grid.style.gridTemplateRows = 'repeat('+Math.min(rows,Math.ceil(activeFields.length/cols))+',minmax(0,1fr))';
    activeFields.forEach((el,i) => el.hidden = Math.floor(i/count) !== index);
    pager.hidden = total <= 1;
    pager.querySelector('output').textContent = (index+1)+'/'+total;
    pager.firstChild.onclick = () => { index = (index+total-1)%total; arrange(); };
    pager.lastChild.onclick = () => { index = (index+1)%total; arrange(); };
  }
  // 그룹 0의 화면 배치는 전체 설정에서만 제공한다. 빠른 설정의 공통 이름과 로고는 같이보기 초기화 범위에서 제외한다.
  function show(i) {
    group = i;
    index = 0;
    const head = document.createElement('div');
    head.className = 'wt-head';
    const title = document.createElement('b');
    title.innerHTML = '<span>같이보기 설정</span>';
    head.append(title);
    [...groups,['이름과 로고(공통)']].forEach(([name],n) => {
      if (n===0) return;
      const b = button(name, () => show(n));
      b.dataset.watchGroup=n;
      if (n===groups.length) b.title='다른 뷰에도 적용되며 같이보기 초기화에는 포함되지 않습니다.';
      b.setAttribute('aria-pressed',String(n===i));
      head.append(b);
    });
    const all=button('전체 설정 보기',()=>{
      view.close();
      openSettingsPopup();
      applySettingsTab('watch');
    });
    const restore=button('초기화',()=>{
      const prompt=document.createElement('div');
      prompt.className='wt-reset-confirm';
      const cancel=button('취소',()=>show(group));
      prompt.append('같이보기 설정을 모두 초기화할까요?',cancel,
        button('모두 초기화',()=>{reset(Object.keys(WATCH_SETTINGS));show(group);}));
      grid.replaceChildren(prompt);
      pager.hidden=true;
      cancel.focus();
    });
    restore.classList.add('wt-reset');
    restore.hidden=i===groups.length;
    title.append(all,restore);
    all.classList.add("wt-all");
    head.append(button('완료', () => view.close()));
    fields = groupFields(i,true);

    grid = document.createElement('div');
    grid.className = 'wt-fields';
    grid.append(...fields);
    grid.dataset.group=i;
    pager = document.createElement('div');
    pager.className = 'wt-pager';
    pager.append(button('‹'),document.createElement('output'),button('›'));
    view.open('settings',[head,grid,pager]);
    arrange();
    sync();
    head.querySelector('[aria-pressed=true]').focus({preventScroll:true});
  }
  gear.onclick = () => show(group);
  view.settings = show;
  document.addEventListener('page:activated', sync);
  page.addEventListener('watch:layout', () => { arrange(); sync(); });
  document.addEventListener('settings:change', sync);
  document.addEventListener('settings:change',e=>{
    if (e.detail.category==='watchShare') arrange();
  });
  sync();
})(WatchView);
