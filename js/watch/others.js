// [같이보기에서 함께 띄운 다른 경기 보여 주기 (Iter 12)]
// 1. 경기 목록과 점수 머리는 카메라 뷰/대시보드 뷰의 타구장 소식과 같은 것을 쓴다(js/panels/other-matches-panel.js).
// 2. 조작 칸 아래에는 보고 있는 경기까지 모든 경기의 점수를 적는다(같이보기 설정에서 끌 수 있음). 누르면 그 점수판을 선택한다.
// 3. '타구장 소식' 패널에는 왼쪽에 보는 경기의 로고·점수와 경기 목록을 둔다. 오른쪽 이벤트 목록은 panels.js가 그린다.
//    이 목록을 누르면 볼 이벤트만 바뀌고 점수판 선택은 그대로다.
// 점수판이 하나면 아무것도 만들지 않으므로 화면이 원래 모습 그대로다.
((v) => {
  const {bottom,page} = v;
  const {make,shownBoard,list,isFixture,playing,eventData,describe,createRow,fitRow,hasKickoff,createSummary} = window.OtherMatches;
  const SCORE_ROW = {min:18,max:30,gap:4}; // 점수 목록 한 줄의 높이와 간격(px)
  const SCORE_CELL = {min:36,max:52};      // 네 경기를 두 칸씩 놓을 때 한 칸의 높이(px)
  const card = make('div','wt-other-card');
  card.hidden = true;
  bottom.prepend(card);
  const scores = make('div','wt-scores');
  scores.setAttribute('role','group');
  scores.setAttribute('aria-label','경기 점수');
  scores.hidden = true;

  const keys = new Map();
  /** 내용이 바뀐 경우에만 다시 만든다. 다시 만들어도 키보드 초점은 같은 줄에 둔다. @returns {boolean} 다시 만들었는지 */
  function rebuild(target, key, nodes) {
    if (keys.get(target) === key) return false;
    keys.set(target,key);
    const focused = target.contains(document.activeElement) && document.activeElement.dataset.board;
    target.replaceChildren(...nodes());
    if (focused) target.querySelector('[data-board="'+focused+'"]')?.focus({preventScroll:true});
    return true;
  }

  // 팀명은 세 줄까지, 바로 아래에 경기 목록이 있으면 두 줄까지 표시한다.
  // 한두 글자만 다음 줄로 떨어지지 않도록 단어를 나누기 전에 11px까지 줄여 보고, 그래도 안 되면 단축명을 같은 방식으로 맞춘다.
  // 둘 다 안 될 때만 단어 안에서 나누고, 아래 목록을 덮지 않도록 글자를 더 줄인다.
  function fitCardNames() {
    const lines = card.classList.contains('has-list') ? 2 : 3;
    for (const name of card.querySelectorAll('.wt-other-name')) {
      const {fullName,shortName} = name.dataset;
      name.classList.add('is-whole');
      if ([fullName,shortName].some(text => text && shrinkToLines(name,text,lines,11))) continue;
      name.classList.remove('is-whole');
      if (!shrinkToLines(name,fullName,lines,shortName ? 12 : 9) && shortName) shrinkToLines(name,shortName,lines,9);
    }
  }
  /** @returns {boolean} 정한 줄 수와 칸 폭 안에 들어갔는지 */
  function shrinkToLines(name, text, lines, minimum) {
    name.textContent = text;
    name.style.removeProperty('font-size');
    const fits = () => name.scrollWidth <= name.clientWidth
      && name.scrollHeight <= lines * parseFloat(getComputedStyle(name).lineHeight) + 1;
    for (let size = 15; !fits() && size >= minimum; size--) name.style.fontSize = size+'px';
    return fits();
  }

  /** '타구장 소식'의 왼쪽 칸. @param {object|null} viewing 이벤트를 보고 있는 점수판 */
  function syncCard(infos, viewing) {
    card.hidden = !viewing;
    if (!viewing) { rebuild(card,'',() => []); return; }
    const size = bottom.clientWidth+'x'+bottom.clientHeight;
    if (!rebuild(card,JSON.stringify([size,viewing.id,infos]),() => createSummary(infos,viewing.id,v.showOther))) return;
    card.classList.toggle('has-list',infos.length > 1);
    card.querySelectorAll('.wt-match-row').forEach(fitRow);
    fitCardNames();
  }

  const select = id => {
    const index = boards.findIndex(board => board.id === id);
    if (index >= 0 && boards[index] !== selectedBoard()) selectBoard(index);
  };

  /**
   * 조작 칸 아래의 점수 목록. 보고 있는 경기도 점수판 순서대로 넣고 선택된 점수판을 강조한다. 높이와 글자는 남은 자리에 맞춘다.
   * 네 경기는 두 칸씩 놓고, 자리가 낮으면 한 줄씩 적는다. 그래도 모두 들어가지 않으면 보고 있는 경기를 빼 보고, 안 되면 숨긴다.
   * 타구장 소식이 보일 때도 줄 위치가 바뀌지 않게 같은 목록을 두고, 자리가 모자랄 때만 왼쪽 칸에 없는 보고 있는 경기 하나를 남긴다.
   */
  function syncScores(infos, viewing) {
    const strip = bottom.querySelector('.wt-strip');
    if (scores.parentElement !== strip) strip.append(scores);
    const enabled = infos.length > 0 && getSetting('watchOthers') === 'on';
    page.classList.toggle('has-match-scores',enabled);
    strip.classList.toggle('has-scores',enabled);
    scores.hidden = !enabled;
    if (!enabled) return;
    const used = Math.max(0,...[...strip.children].filter(node => node !== scores && node.offsetHeight).map(node => node.offsetTop+node.offsetHeight));
    const room = strip.clientHeight-used-10;
    const own = shownBoard();
    const all = boards.filter(board => board === own || infos.some(info => info.id === board.id))
      .map(board => infos.find(info => info.id === board.id) || describe(board));
    const heightFor = count => Math.floor((room+SCORE_ROW.gap)/count)-SCORE_ROW.gap;
    const cells = all.length === 4 && heightFor(2) >= SCORE_CELL.min;
    const rows = cells || heightFor(all.length) >= SCORE_ROW.min ? all : viewing ? all.filter(info => info.id === own.id) : infos;
    const height = cells ? Math.min(SCORE_CELL.max,heightFor(2)) : Math.min(SCORE_ROW.max,heightFor(rows.length));
    const current = rows.some(info => info.id === selectedBoard().id) ? selectedBoard().id : own.id;
    scores.hidden = height < SCORE_ROW.min;
    scores.style.setProperty('--wt-row-h',height+'px');
    scores.classList.toggle('is-cells',cells);
    scores.classList.toggle('has-kickoff',hasKickoff(rows));
    const built = !scores.hidden && rebuild(scores,JSON.stringify([strip.clientWidth,height,cells,current,rows]),() => rows.map(info => createRow(info,info.id === current,select,'이 경기로 바꾸기')));
    if (scores.hidden) keys.delete(scores); // 숨긴 동안에는 이름 폭을 잴 수 없다
    else if (built) scores.querySelectorAll('.wt-match-row').forEach(fitRow);
  }

  /** @param {object|null} viewing 지금 타구장 소식으로 보고 있는 점수판. 다른 패널이면 null */
  function sync(viewing) {
    if (!v.active() || !v.box) return;
    const infos = list().map(describe);
    syncCard(infos,viewing);
    syncScores(infos,viewing);
    if (viewing) bottom.dataset.eventBoard = viewing.id;
    else delete bottom.dataset.eventBoard;
  }

  // 글꼴이 늦게 들어오면 이름 폭이 달라지므로 다시 맞춘다.
  document.fonts?.addEventListener('loadingdone',() => {
    bottom.querySelectorAll('.wt-match-row').forEach(fitRow);
    if (!card.hidden) fitCardNames();
  });
  v.others = {list,isFixture,playing,eventData,sync};
})(WatchView);
