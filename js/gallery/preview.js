// 대시보드 설정과 구분해 미리보기 점수판에만 쓰는 값이다.
function boardNoteText(){ return ''; }
function getSetting(key) {
  return {chromaKeyColor:'#00ff00', greenscreen:false}[key];
}
window.previewBoard = async ({league,home,away})=>{
  // 점수판마다 모든 테마 CSS를 미리 받지 않는다. 갤러리는 화면에 나온 테마만 쓴다.
  window.prefetchThemeStylesheets = () => {};
  // 전용 테마가 없는 대회는 실제 경기 화면처럼 기본 테마를 쓴다.
  const entry = LEAGUE_THEME_MAP[league] || {theme:FSM_FALLBACK_THEME,logoUrl:null};
  state.leagueId = league;
  state.radiusMode='square';
  state.boardScale = 100;
  state.boardScalePinned.windowed = true;
  state.noteEnabled = false;
  for (const [side,team] of Object.entries({home,away})) {
    state[side+'Name'] = team.name;
    state[side+'Logo'] = team.logo;
    state[side+'Score'] = 1;
    state.colors[side+'Bg'] = team.bg;
    state.colors[side+'Text'] = team.ink;
  }
  el.clock.textContent='67:12';
  applyTheme(entry.theme, entry.logoUrl);
  render();
  const wait = () => new Promise(requestAnimationFrame);
  const until = performance.now()+5000;
  while(currentBoard().theme.pendingLink){
    if(performance.now()>until)throw new Error('테마를 불러오지 못했습니다.');
    await wait();
  }
  if(currentBoard().theme.current!==entry.theme)throw new Error('테마를 적용하지 못했습니다.');
  fsmBoardRender();
  await wait();
  await document.fonts.ready;
  // 테마 적용 시 같은 src를 다시 지정해도 디코딩 대기가 취소되지 않도록 원본을 따로 읽는다.
  await Promise.all([home,away].map(team=>{
    team.image=new Image();
    // 장면이 엠블럼의 픽셀을 읽을 수 있게 CORS로 요청한다.
    team.image.crossOrigin='anonymous';
    team.image.src=team.logo;
    return team.image.decode();
  }));
  fsmBoardRender();
  await wait();
  currentFsmBoard().classList.remove('fsm-starting');
  return entry.theme;
};

// 드래그 중에는 선택한 칸과 장면만 갱신하고, 확정 시에만 테마별 색 적용을 실행한다.
window.previewColors=(side,bg,ink,commit=true)=>{
  const board=currentFsmBoard(),theme=currentBoard().theme.current;
  const text=theme==='bundes'?getColorContract(bg):plTeamInk(bg,ink);
  if(commit){
    state.colors[side+'Bg']=bg;
    state.colors[side+'Text']=ink;
    applyTeamColors();
  }else{
    const cell=board.querySelector(side==='home'?'.teams-left':'.teams-right');
    board.style.setProperty('--fsm-'+side+'-primary-color',bg);
    board.style.setProperty('--fsm-'+side+'-number-color',ink);
    if(theme==='pl'||theme==='bundes'){
      cell.style.background=bg;cell.style.color=text;
      if(theme==='bundes')cell.querySelector('.team-name').style.color=text;
      else board.style.setProperty('--fsm-pl-'+side+'-accent',plZigzagAccentColor(bg,ink));
    }else if(theme==='uel'||theme==='uecl'){
      board.querySelector('[data-fsm-part="'+side+'Color"]').style.background='linear-gradient('+bg+' 50%,'+ink+' 50%)';
    }else if(theme==='wc26'){
      // 테두리는 대회 고유색이고 팀컬러는 점수 옆 원이 보여 준다.
      board.querySelector('[data-fsm-part="'+side+'Color"]').style.background=bg;
    }else if(cell.style.borderBottomWidth)cell.style.borderBottomColor=bg;
  }
  window.previewGoalColors(bg,text,ink);
};
