// [전체 설정과 같이보기 빠른 설정 연결]
// 1. WATCH_SETTINGS의 그룹 번호와 선택지를 읽어 두 화면에 필요한 입력 요소를 만든다.
// 2. 변경 사항은 setSetting으로 저장하고 sync에서 두 화면의 선택값과 사용 가능 여부를 함께 갱신한다.
// 3. 하단 공간이 달라지면 arrange가 현재 조작 중인 항목이 포함된 페이지를 다시 찾는다.
// 전체 설정의 설명과 하단 조작은 같은 설정 키와 변경 알림을 사용한다.
((view) => {
  const { page, drawer, gear } = view;
  const groups = ['화면 배치','라인업','패널','글씨 크기','점수판','배경'];
  // 전체 설정에서는 항목 이름 아래에 적는다. 영상 아래 빠른 설정은 자리가 좁아 helpKeys 항목만 마우스를 올렸을 때 보여 준다.
  const hints = {
    watchSize:'전체 너비를 기준으로 영상 크기를 정합니다. 영상 모서리를 끌면 비율을 유지한 채 크기가 바뀝니다.',
    watchUp:'기본 높이는 오른쪽 열의 폭에 맞춥니다. 높이 경계를 두 번 클릭하면 자동으로 돌아갑니다.',
    watchLeft:'하단 패널 너비를 줄여 오른쪽에 캠 공간을 확보합니다.',
    watchLocation:'오른쪽에 채팅을 놓을 공간이 필요하면 하단 순환을 선택하세요.',
    watchPitchTeams:'두 팀을 함께 표시할 공간이 부족하면 한 팀씩 보여 줍니다. 한 팀씩 볼 때는 패널 전환 간격에 맞춰 바뀝니다.',
    watchMarks:'명단에서 득점, 도움, 카드 아이콘을 작게 하면 긴 선수명이 들어갈 공간이 늘어납니다.',
    watchAuto:'데이터가 있는 패널만 차례로 표시합니다. 선발 라인업은 하단에 표시하도록 선택했을 때만 포함됩니다.',
    watchShare:'기존 카메라 뷰의 패널 색상과 투명도를 같이 사용합니다.',
    watchRightFont:'글씨 크기는 모두 1920px 화면 기준입니다. 공간이 좁으면 설정한 값보다 작게 표시됩니다.',
    watchBoard:'점수판을 끄면 경기 알림과 소리도 함께 꺼지고, 골 애니메이션은 하단 이벤트 패널에서 나옵니다.',
    watchBoardScale:'점수판이 여러 개면 영상 자리에 들어가도록 이 크기보다 작게 표시될 수 있습니다.',
    watchOthers:'점수판이 여러 개일 때 하단 오른쪽에 불러온 모든 경기의 점수를 표시합니다.',
    boardFlashSound:'다른 화면의 알림음 설정과 함께 바뀝니다.',
    eventSpotlightSound:'다른 화면의 알림음 설정과 함께 바뀝니다.',
    watchVideoBg:'영상 자리에 다른 화면과 같은 배경을 표시합니다.',
    bgPreset:'다른 화면의 배경과 함께 바뀝니다.',
    bgTeamDirection:'다른 화면의 배경과 함께 바뀝니다.',
    bgColor:'다른 화면의 배경과 함께 바뀝니다.',
    watchVideoAlpha:'영상 자리에만 적용됩니다. 100%면 배경 없이 비워 두어 OBS의 영상 소스가 그대로 보입니다.'
  };
  const helpKeys = new Set(['watchMarks','watchPitchTeams','watchUp','watchLeft','watchShare','watchVideoAlpha','watchOthers','boardFlashSound','eventSpotlightSound','bgPreset','bgTeamDirection','bgColor']);
  // 기존 공통 설정을 바로 조정한다. 같이보기 전용 저장 및 초기화 대상에는 포함하지 않는다.
  // 전체 설정의 문구와 선택값을 공유한다. 득점자 표기는 점수판 메뉴에서 관리한다.
  const shared = {};
  for (const key of ['lineupHideInitial','lineup','eventHideInitial','event','roster','teamName','teamLogo']) {
    const row = document.querySelector('#settingsBackdrop [data-settings-cat="'+key+'"]').closest('.sp-row');
    shared[key] = [row.querySelector('.sp-label-main').textContent,
      Object.fromEntries([...row.querySelectorAll('.sp-toggle-side')].map(side=>[side.dataset.side,side.textContent.trim()]))];
  }
  // 영상 자리 탭의 배경 항목은 설정 팝업 '배경' 탭과 같은 설정 키를 그대로 조정한다(다른 화면 배경과 항상 같다).
  // 이름과 선택지는 배경 탭의 행에서 읽고, 같이보기 초기화 대상에는 포함하지 않는다.
  const backgroundKeys = ['bgPreset','bgTeamDirection','bgColor'];
  for (const key of backgroundKeys) {
    const row = document.querySelector('#settingsBackdrop [data-sp-tab-section="background"] [data-settings-select="'+key+'"], #settingsBackdrop [data-sp-tab-section="background"] [data-settings-color="'+key+'"]').closest('.sp-row');
    const select = key==='bgTeamDirection' && row.querySelector('select');
    shared[key] = [row.querySelector('.sp-label-main').textContent,
      key==='bgPreset' ? 'image' : key==='bgColor' ? 'color' : Object.fromEntries([...select.options].map(o=>[o.value,o.textContent])), 5];
  }
  // 알림음도 다른 화면과 같은 설정 키를 점수판 탭에서 바로 켜고 끈다.
  const soundKeys = ['boardFlashSound','eventSpotlightSound'];
  for (const key of soundKeys) {
    const row = document.querySelector('#settingsBackdrop [data-settings-cat="'+key+'"]').closest('.sp-row');
    shared[key] = [row.querySelector('.sp-label-main').textContent,{on:'ON',off:'OFF'},4];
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
  // 스위치는 저장이 거절되면(setSetting false) sync()로 저장된 값을 다시 보여 준다.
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
      input.onchange=()=>{ if (!setSetting(key,input.checked?'on':'off')) sync(); };
      list.append(label);
    }
    return list;
  }
  const cycleKeys = specs.map(([key])=>key).filter(key=>key.startsWith('watchShow_'));
  // 패널별 순환 여부는 한 묶음으로 표시하므로 개별 행에서는 제외한다. 공통 이름 설정은 빠른 설정에서만 추가한다.
  function groupFields(group,compact) {
    if (compact && group===groups.length) return Object.keys(shared).filter(key=>!shared[key][2]).map(key=>field(key,true));
    // 영상 자리: 표시 여부 / 배경 탭과 같은 배경 항목 / 영상 자리 투명도 순서.
    if (group===5) return ['watchVideoBg',...backgroundKeys,'watchVideoAlpha'].map(key=>field(key,compact));
    const rows = specs.filter(([key,s])=>s[0]===group && !cycleKeys.includes(key)).map(([key])=>field(key,compact));
    if (group===4) rows.push(...soundKeys.map(key=>field(key,compact)));
    if (group===2) {
      const row = document.createElement('div');
      row.className = compact?'wt-cycle':'sp-row sp-row-manual-reset sp-row-panel-modes';
      row.innerHTML='<div class="sp-row-label"><span class="sp-label-main">자동 전환 시 표시할 패널</span></div>';
      row.firstChild.append(switches(cycleKeys));
      rows.push(row);
      // 빠른 설정의 3열 배치에서 각 열 위에 붙는 제목. arrange()가 배치 방식에 따라 보이거나 숨긴다.
      if (compact) rows.push(...['전환 방식','배경','자동 전환 시 표시할 패널'].map((text,i)=>{
        const caption = document.createElement('div');
        caption.className = 'wt-caption';
        caption.style.gridArea = '1/'+(i+1);
        caption.textContent = text;
        return caption;
      }));
    }
    return rows;
  }
  // 브라우저가 선택 목록의 기준 요소를 찾지 못하면 anchor(right)가 화면 왼쪽 끝으로 풀린다.
  // 입력칸의 화면 좌표에서 최상위 레이어에도 적용되는 루트 zoom만 제외한다.
  function positionPicker(select) {
    const zoom = Number(document.documentElement.style.zoom) || 1;
    select.style.setProperty('--wt-picker-left', select.getBoundingClientRect().right / zoom + 'px');
  }
  // compact가 참이면 영상 아래에 들어가는 버튼과 슬라이더를 만든다. 전체 설정에서는 같은 키를 기존 스위치와 초기화 버튼에 연결한다.
  function field(key, compact) {
    if (compact && key==='watchAuto') {
      const row = switches([key]);
      row.classList.add(compact?'wt-auto':'sp-row');
      return row;
    }
    const [group,label,,choices,max,step] = WATCH_SETTINGS[key] || [shared[key][2] ?? groups.length,shared[key][0],null,shared[key][1]];
    const row = document.createElement('div');
    row.className = compact ? 'wt-field' : 'sp-row';
    row.innerHTML = '<span class="sp-row-label"><span class="sp-label-main"></span></span>';
    row.querySelector('.sp-label-main').textContent = label;
    if (hints[key] && !compact) {
      const hint = document.createElement('span');
      hint.className = 'sp-label-sub';
      hint.textContent = hints[key];
      row.firstChild.append(hint);
    } else if (helpKeys.has(key)) {
      row.title=hints[key];
      row.firstChild.setAttribute('aria-description',hints[key]);
      row.firstChild.tabIndex=0;
      row.firstChild.classList.add('wt-help');
    }
    // 배경 이미지: 배경 탭과 같은 현재 이미지 표시 + 변경/지우기 버튼. 같은 배경 선택 창을 연다.
    if (choices === 'image') {
      const control=document.createElement('div');
      control.className='sp-bg-preset-control';
      control.dataset.watchKey=key;
      control.innerHTML='<div class="sp-bg-preset-current"><span class="sp-bg-preset-thumb" aria-hidden="true"></span><span class="sp-bg-preset-name"></span></div>'
        +'<button type="button" class="sp-secondary-btn">변경</button>'
        +'<button type="button" class="sp-secondary-btn sp-bg-preset-clear" aria-label="배경 이미지 지우기" title="배경 이미지 지우기"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/></svg></button>';
      const [change,clear]=control.querySelectorAll('button');
      change.onclick=()=>openBackgroundPicker();
      clear.onclick=()=>commitBackgroundImage({source:'preset',preset:'off',src:''});
      row.append(control);
      return row;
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
      input.onchange=()=>{ if (!setSetting(key,input.checked?'on':'off')) sync(); };
      row.append(cluster);
      return row;
    }
    if (compact && key!=='watchEventCount' && typeof choices === 'object') {
      // 브라우저 기본 선택 목록은 영상 위로 펼쳐질 수 있어 하단 안에서만 값을 고른다.
      const segment=document.createElement('div');
      segment.className='wt-segments';
      segment.setAttribute('role','group');
      segment.setAttribute('aria-label',label);
      const short = {watchLocation:['오른쪽','하단','양쪽','숨김'],watchPitch:['자동','피치','목록'],watchPitchTeams:['양 팀','한 팀씩'],watchShare:['카메라 뷰','직접']};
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
      // 화면 배율만 바뀌면 패널의 논리 폭은 그대로여서 배치 이벤트가 오지 않을 수 있다.
      if (compact) {
        el.addEventListener('pointerdown', () => positionPicker(el));
        el.addEventListener('keydown', () => positionPicker(el));
        el.addEventListener('focus', () => positionPicker(el));
      }
    } else {
      el = document.createElement('input');
      // 입력 종류:
      //   - 배경색: 색상 선택기. 설정 팝업과 같은 HEX/RGB 편집기를 initSettingsColorEditors()가 붙인다.
      //   - 전환 간격: 0.5초 단위 숫자 입력. 슬라이더로는 2.5~60초 범위에서 정확한 값을 고르기 어렵다.
      //     Enter를 누르면 입력을 마친 것으로 보고 포커스를 뺀다(change 발생).
      //   - 그 밖의 숫자: 아래 슬라이더 경로.
      if (choices === 'color') {
        const swatch = document.createElement('label');
        el.type = 'color';
        el.dataset.settingsColor = key;
        swatch.append(el);
        row.append(swatch);
      } else if (key==='watchSeconds') {
        Object.assign(el,{type:'number',min:choices,max,step,inputMode:'decimal'});
        el.addEventListener('keydown',event=>{
          if (event.key==='Enter') el.blur();
        });
      }
      else {
        Object.assign(el,{type:'range',min:choices,max,step});
        // 피치 글씨의 자동 상태를 숫자 범위 바로 아래 한 칸에 둔다. 사용자가 선택한 최소 글씨 크기와 자동 계산을 구별한다.
        if (key === 'watchPitchFont') el.min = choices-1;
        // 캠 높이의 음수 하한은 창 크기에 따라 sync()가 정한다. 처음에는 0부터 보인다.
        if (key === 'watchUp') el.min = 0;
        row.append(document.createElement('output'));
      }
    }
    el.dataset.watchKey = key;
    el.setAttribute('aria-label',label);
    // 숫자·색상 입력은 값을 확정했을 때(change)만 저장한다. 범위를 벗어나거나 setSetting이 거절하면
    // sync()로 저장된 값을 다시 보여 줘 잘못된 값이 입력칸에 남지 않게 한다.
    if (el.type==='number' || el.type==='color') {
      el.addEventListener('change',()=>{
        const value = el.type==='number' ? el.valueAsNumber : el.value;
        if (!el.validity.valid || !setSetting(key,value)) sync();
      });
      if (el.type==='number') row.append(el,'초');
      return row;
    }
    if (key === 'watchBoardScale') {
      el.addEventListener('pointerdown',()=>startScoreboardScaleDrag(null));
      el.addEventListener('pointercancel',finishScoreboardScaleDrag);
      el.addEventListener('lostpointercapture',finishScoreboardScaleDrag);
    }
    el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', () => {
      // 드래그하는 동안에는 점수판만 미리 키우고 줄이며, 저장과 재배치는 놓을 때 한 번 한다.
      if (key === 'watchBoardScale' && window.fsmScaleDrag && view.active()) {
        window.previewWatchBoardScale(Number(el.value));
        row.querySelector('output').textContent = el.value+'%';
        return;
      }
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
    if (!board && ['watchBoardScale','watchAlert','watchAlertScale',...soundKeys].includes(key)) return '점수판을 켜면 사용할 수 있습니다.';
    if (getSetting('watchVideoBg')==='off' && [...backgroundKeys,'watchVideoAlpha'].includes(key))
      return '영상 자리 배경을 켜면 사용할 수 있습니다.';
    if (key==='watchAlertScale' && getSetting('watchAlert')==='off') return '경기 알림 위치를 먼저 선택하세요.';
    if (key==='lineupHideInitial' && getSetting('lineup')==='long' || key==='eventHideInitial' && getSetting('event')==='long')
      return '단축명을 선택하면 이니셜 표시를 바꿀 수 있습니다.';
    const right=view.lineupAt('right'), bottom=view.lineupAt('bottom');
    if (!right && ['watchPitch','watchPitchTeams','watchPitchAlpha','watchRightFont','watchPitchFont'].includes(key))
      return '표시 위치에서 오른쪽 또는 양쪽을 선택하세요.';
    if (!bottom && key==='watchBottomFont')
      return '표시 위치에서 하단 또는 양쪽을 선택하세요.';
    if (!right && !bottom && key==='watchMarks') return '선발 라인업을 표시하면 사용할 수 있습니다.';
    if (getSetting('watchPitch')==='list' && ['watchPitchTeams','watchPitchAlpha','watchPitchFont'].includes(key))
      return '오른쪽 라인업 형식을 자동 또는 피치로 변경하세요.';
    if (getSetting('watchPitch')==='pitch' && key==='watchRightFont') return '오른쪽 목록에서 사용하는 글씨 크기입니다.';
    return '';
  }

  // 저장된 설정과 실제 표시 상태를 구분한다. 다른 뷰에 있는 동안에는 같이보기 점수판 설정이 켜져 있어도 공통 점수판에 적용하지 않는다.
  let appliedBoardScaleKey = '';
  function sync() {
    const share = getSetting('watchShare') === 'on';
    const board = view.active() && getSetting('watchBoard') === 'on';
    const wasVisible = document.body.classList.contains('watch-board');
    if (!board && wasVisible) window.notificationSounds?.stop();
    // 점수판을 숨긴 동안 계산할 수 없었던 팀명 너비를 표시 직후 복원한다.
    if (board && !wasVisible) requestAnimationFrame(() => {
      if (!document.body.classList.contains('watch-board')) return;
      forEachStagedBoard(() => window.fsmBoardRender?.());
      window.reapplyBoardScale?.();
    });
    document.body.classList.toggle('watch-board', board);
    // 점수판 크기는 render.js가 zoom으로 적용한다. 값이 바뀌었거나 같이보기에 들어오고 나갈 때만 다시 맞춘다.
    const scaleKey = (view.active() ? 'watch:' : 'other:') + getSetting('watchBoardScale');
    if (scaleKey !== appliedBoardScaleKey && window.reapplyBoardScale) {
      appliedBoardScaleKey = scaleKey;
      window.reapplyBoardScale?.();
    }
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
      if (el.classList.contains('sp-bg-preset-control')) {
        const current=currentBackgroundImage();
        el.querySelector('.sp-bg-preset-name').textContent=current.name;
        const thumb=el.querySelector('.sp-bg-preset-thumb');
        thumb.hidden=!current.src;
        thumb.style.backgroundImage=current.src ? 'url('+JSON.stringify(current.src)+')' : 'none';
        const [change,clear]=el.querySelectorAll('button');
        change.disabled=!!reason;
        clear.disabled=!!reason || !current.src;
        continue;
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
        el.min = live ? box.limits.Up[0] : 0;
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
        // 캠 높이의 하한은 창마다 다르다(자동 높이가 음수인 창에서는 0보다 작다).
        el.min = box.limits[axis][0];
        el.max = box.limits[axis][1];
        el.value = Math.min(Math.max(val,box.limits[axis][0]),box.limits[axis][1]);
        const px = Math.round(axis === 'Up' ? box.up : box.left);
        label = axis === 'Size' ? Math.round(box.x)+' × '+Math.round(box.y) : (px < 0 ? '' : '+')+px+'px';
      } else {
        el.min = axis === 'Up' ? 0 : WATCH_SETTINGS[k][3];
        el.max = WATCH_SETTINGS[k][4];
      }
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
    // 영상 자리 배경: 끄면 비워 두고, 켜면 다른 화면의 전체 배경(body::before와 같은 CSS 변수)을 깐다.
    // 투명도는 패널과 같이 그린스크린에서는 불투명하게 둔다(크로마키 색이 비지 않게).
    page.dataset.videoBg = getSetting('watchVideoBg') === 'on' ? 'on' : 'off';
    page.style.setProperty('--wt-video-bg-opacity', getSetting('greenscreen') === 'on' ? '1'
      : String(1-getSetting('watchVideoAlpha')/100));
  }
  const reset = keys => {
    for (const key of keys) setSetting(key, SETTINGS_DEFAULTS[key]);
    sync();
  };
  groups.forEach((title,i) => {
    const heading = document.createElement('div');
    heading.className = 'sp-section-title';
    heading.textContent = title;
    full.append(heading);
    full.append(...groupFields(i,false));
  });
  // 전체 초기화: 다른 초기화 행과 같은 모양. 누르면 같은 자리에서 한 번 더 확인한다.
  const resetHeading=document.createElement('div');
  resetHeading.className='sp-section-title';
  resetHeading.textContent='초기화';
  const resetRow=document.createElement('div');
  resetRow.className='sp-row';
  resetRow.innerHTML='<div class="sp-row-label"><span class="sp-label-main">같이보기 설정 초기화</span><span class="sp-label-sub"></span></div><div class="sp-watch-reset"></div>';
  const resetButton=(label,danger,action)=>{
    const b=button(label,action);
    b.className='sp-secondary-btn'+(danger?' sp-secondary-btn-danger':'');
    return b;
  };
  function askReset(asking) {
    resetRow.querySelector('.sp-label-sub').textContent=asking ? '같이보기 설정을 모두 초기화할까요?'
      : '이 탭의 설정을 기본값으로 되돌립니다. 다른 화면과 함께 쓰는 배경 이미지와 색은 그대로 둡니다.';
    resetRow.lastChild.replaceChildren(...(asking
      ? [resetButton('취소',false,()=>askReset(false)),resetButton('모두 초기화',true,()=>{ reset(Object.keys(WATCH_SETTINGS)); askReset(false); })]
      : [resetButton('초기화',true,()=>askReset(true))]));
  }
  askReset(false);
  full.append(resetHeading,resetRow);
  initSettingsColorEditors(full);

  let group = 1, index = 0, fields, pager, grid;
  // 배경색처럼 조건에 따라 사라지는 행은 페이지 수 계산에서 먼저 뺀다. 포커스가 남아 있으면 그 항목을 기준으로 페이지 번호를 보정한다.
  function arrange() {
    if (drawer.dataset.kind !== 'settings') return;
    const { clientWidth:w, clientHeight:h } = drawer;
    const rows = Math.min(4,Math.max(2, Math.floor((h-36)/32)));
    const cols = w>=1020 ? 3 : 2;
    const captions = fields.filter(el=>el.classList.contains('wt-caption'));
    const activeFields=fields.filter(el=>{
      if (captions.includes(el)) return false;
      const key=el.querySelector('[data-watch-key]')?.dataset.watchKey;
      const skip=(['watchColor','watchAlpha'].includes(key) && getSetting('watchShare')==='on');
      el.hidden=skip;
      return !skip;
    });
    drawer.classList.toggle('wt-tight', h < 130 || w < 1150);
    // pages: 페이지마다 보여 줄 항목 목록. 포커스가 있는 항목의 페이지를 우선한다.
    let pages;
    if (group===2) {
      // 패널 탭은 순환 방식·패널 배경과 순환할 패널 스위치를 나란히 고정 배치한다.
      //   높이 충분(열 제목 + 3줄):
      //     1열: 자동 전환 / 전환 간격 / 페이지당 이벤트 (순환 방식)
      //     2열: 패널 배경 / 배경색 / 패널 투명도 (직접 설정일 때만 아래 두 칸이 보인다)
      //     3열: 자동 전환 시 표시할 패널 스위치 묶음 (CSS에서 1~3행에 고정)
      //   높이 부족: 위 항목을 3열 2줄로 두고 스위치 묶음은 두 번째 페이지 전체를 쓴다.
      // 위에서 숨긴 배경색·투명도는 자리를 차지하지 않으므로 열 단위 배치(gridAutoFlow column)로 위쪽부터 채운다.
      const cycleRow = activeFields.at(-1);
      // 3열 배치는 열 제목 한 줄 + 36px 세 줄이 들어갈 높이(머리글 포함 약 190px)가 있을 때만 쓴다.
      const columns = h >= 190;
      captions.forEach(el => el.hidden = !columns);
      grid.style.gridAutoFlow = 'column';
      if (columns) {
        // 세 줄 높이를 고정해 왼쪽 두 열의 칸이 같은 간격으로 맞물리고, 스위치 묶음도 같은 높이의 상자가 된다.
        // 첫 줄은 열 제목이라 자동 배치 항목은 2~4행을 열 순서대로 채운다.
        grid.dataset.layout = 'columns';
        grid.style.gridTemplateColumns = 'minmax(190px,23%) minmax(260px,31%) 1fr';
        grid.style.gridTemplateRows = 'auto repeat(3,36px)';
        cycleRow.style.gridArea = '';
        // 스위치 9개는 3열 폭에 맞춰 4열 3줄 / 3열 3줄 / 2열 5줄 중 하나로 둔다.
        // 긴 이름('미출전 선수 명단')이 줄바꿈되지 않는 칸 폭(약 150px)을 기준으로 고른다.
        const cycleWidth = w - Math.max(190,w*.23) - Math.max(260,w*.31) - 30;
        const cycleCols = cycleWidth>=620 ? 4 : cycleWidth>=450 ? 3 : 2;
        grid.style.setProperty('--wt-cycle-cols', cycleCols);
        grid.style.setProperty('--wt-cycle-gap', cycleCols===2 ? '1px' : '4px');
        pages = [activeFields];
      } else {
        grid.dataset.layout = 'pages';
        grid.style.gridTemplateColumns = 'repeat(3,minmax(0,1fr))';
        grid.style.gridTemplateRows = 'repeat(2,minmax(0,1fr))';
        cycleRow.style.gridArea = '1/1/3/4';
        grid.style.setProperty('--wt-cycle-cols', 4);
        pages = [activeFields.slice(0,-1), [cycleRow]];
      }
    } else {
      const count = rows*cols;
      grid.style.gridAutoFlow = '';
      grid.style.gridTemplateColumns = 'repeat('+cols+',minmax(0,1fr))';
      grid.style.gridTemplateRows = 'repeat('+Math.min(rows,Math.ceil(activeFields.length/cols))+',minmax(0,1fr))';
      pages = Array.from({length:Math.ceil(activeFields.length/count)},(_,i)=>activeFields.slice(i*count,(i+1)*count));
    }
    const total = pages.length;
    const focus = pages.findIndex(list => list.some(item => item.contains(document.activeElement)));
    index = focus < 0 ? Math.min(total-1,index) : focus;
    pages.forEach((list,i) => list.forEach(el => el.hidden = i !== index));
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
    [...groups,'이름/로고'].forEach((name,n) => {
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
    initSettingsColorEditors(grid);
    arrange();
    sync();
    head.querySelector('[aria-pressed=true]').focus({preventScroll:true});
  }
  gear.onclick = () => show(group);
  view.settings = show;
  document.addEventListener('page:activated', sync);
  page.addEventListener('watch:layout', () => { arrange(); sync(); });
  window.addEventListener('resize', () => {
    // 목록을 열면 선택 항목으로 포커스가 옮겨갈 수 있어 입력칸을 직접 찾는다.
    const select = drawer.querySelector('select');
    if (select?.getClientRects().length) positionPicker(select);
  });
  document.addEventListener('settings:change', sync);
  document.addEventListener('settings:change',e=>{
    if (e.detail.category==='watchShare') arrange();
  });
  sync();
})(WatchView);
