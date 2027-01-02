/**
 * [방송 점수판의 골 애니메이션 재생]
 * 점수가 늘면 팀 전용 장면을, 없으면 공통 장면(centerCircle)을 점수판 위에 재생한다.
 * 장면과 팀 목록은 갤러리와 같은 모듈(js/gallery)을 쓰고, 시안이 여러 개인 팀은 갤러리에서 정한 기본 시안(처음에는 A)을 쓴다.
 *
 * 처리 흐름:
 *  1. fixture.js(경기 응답)와 theme.js(수동 점수)가 scored로 바뀐 점수를 알린다.
 *     재생할 수 없으면 false를 돌려주고, 부른 쪽은 예전처럼 숫자를 깜빡인다.
 *  2. 재생할 골은 점수판별 대기열에 넣는다. state 점수는 이미 새 값이지만 화면은 장면이 숫자를 가릴 때까지
 *     이전 점수를 보여 준다(board.goalHold, board-registry.js shownScore).
 *  3. 장면 모듈과 엠블럼을 기다렸다가 재생한다. 늦거나 오류가 나면 새 점수를 보여 주고 숫자를 깜빡인다.
 *  4. 대기열이 비면 goal:end를 보내 미뤄 둔 이벤트 알림을 띄우게 한다(event-spotlight.js).
 *
 * 같이보기에서 점수판을 꺼 두었으면 하단의 이벤트 칸(다른 경기는 타구장 소식)에서 재생한다. 그 경기의 차례가 될 때까지
 * 기다리며, 자리는 js/watch/panels.js watchGoals가 정한다.
 *
 * 득점 취소로 점수가 줄거나 테마, 탭, 설정이 바뀌면 바로 끝내고 지금 점수를 보여 준다.
 */
(() => {
  const MS = 3500;
  const LOAD_MS = 2000;   // 이 시간 안에 준비되지 않으면 숫자 깜빡임으로 대신한다
  const MAX_GOALS = 3;    // 한 번에 이보다 많이 늘면 오래 비운 뒤의 갱신으로 보고 재생하지 않는다
  const COMMON = 'centerCircle';
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  /** 점수판별 재생 상태. goals[0]이 지금 재생하거나 준비 중인 골이다. { side, from, to, key, scene, frame } */
  const plays = new Map();

  // ━━━ [준비] ━━━

  let modules = null;
  /** 장면 모듈은 처음 필요할 때 한 번만 받는다. 실패하면 다음 골에서 다시 시도한다. */
  function loadModules() {
    modules ??= Promise.all([import('../gallery/animation.js'), import('../gallery/catalog.js')])
      .then(([animation, catalog]) => ({ ...animation, clubs: catalog.clubs, teamInfo: catalog.teamInfo, defaultScene: catalog.defaultScene }))
      .catch(error => { modules = null; throw error; });
    return modules;
  }

  const motifs = new Map();
  /** 전용 장면에 쓰는 문양을 갤러리와 같은 엠블럼에서 한 번만 분리한다. 점수판 로고는 다른 그림일 수 있어 쓰지 않는다. */
  function loadMotifs(tools, id) {
    if (!motifs.has(id)) {
      const image = new Image();
      image.crossOrigin = 'anonymous';
      image.src = tools.teamInfo(id).logo;
      motifs.set(id, image.decode().then(() => { tools.prepareMotifs(id, image); return true; })
        .catch(() => { motifs.delete(id); return false; }));
    }
    return motifs.get(id);
  }

  const teamIdOf = (board, side) => board.state.manualMode ? 0 : Number(board.poll.data?.matchInfo?.[`${side}TeamId`]) || 0;

  /** 재생할 장면과 필요한 파일을 준비한다. 엠블럼을 읽지 못하면 공통 장면으로 바꾼다. */
  async function loadScene(teamId) {
    const tools = await loadModules();
    const club = tools.clubs.find(item => item.id === teamId);
    const key = club?.scenes[tools.defaultScene(club)][0] || COMMON;
    if (key === COMMON || await loadMotifs(tools, teamId)) return { tools, key, club };
    return { tools, key: COMMON, club: null };
  }

  const enabled = () => typeof getSetting === 'function' && getSetting('goalScene') === 'on';
  const visible = board => !document.hidden && stagedBoards().includes(board) && !!boardPartIn(board.root, 'board')?.offsetWidth;
  /** 점수판이나 같이보기 하단 칸 중 한 곳에서 재생할 수 있는지. */
  const playable = board => visible(board) || (!document.hidden && !!window.watchGoals?.available(board));

  // ━━━ [점수 표시] ━━━

  /** 지금 표시할 점수를 점수판 글자에 쓴다. 전체 렌더를 부르지 않아 재생 중에도 가볍다. */
  function writeScores(board) {
    runForBoard(board, () => {
      for (const side of ['home', 'away']) {
        const write = (node, value) => { if (node && node.textContent !== String(value)) node.textContent = value; };
        write(el[`${side}Score`], shownScore(side));
        if (state.aggEnabled) write(currentBoardPart(side === 'home' ? 'totalScoreLeft' : 'totalScoreRight'),
          (Number(state[side === 'home' ? 'aggHomeBase' : 'aggAwayBase']) || 0) + (Number(shownScore(side)) || 0));
      }
    });
  }

  /** 대기 중인 골이 있으면 그 팀 점수를 첫 골이 들어가기 전 값으로 붙잡는다. after면 지금 장면의 골까지 센다. */
  function hold(board, after = false) {
    const values = {};
    (plays.get(board) || []).forEach((goal, index) => {
      if (index === 0) values[goal.side] = after ? goal.to : goal.from;
      else values[goal.side] ??= goal.from;
    });
    board.goalHold = values;
    writeScores(board);
  }

  // ━━━ [재생] ━━━

  const teamOf = (board, side, key, club, tools) => withBoard(board, () => {
    const color = name => normalizeTeamColorHex(chromaSafe(state.colors[side + name]));
    const bg = color('Bg') || '#1f2937';
    const info = state.manualMode ? null : board.poll.data?.matchInfo;
    const label = scoreboardTeamLabel(side), full = info?.[`${side}TeamName`];
    return {
      // 네이션스리그 점수판은 로고 자리에 무늬를 두고 국기를 배경에 깐다. 장면에서는 국기를 보여 준다.
      id: club?.id || 0, tile: _currentTheme === 'unl' ? state[`${side}Logo`] : '', bg, ink: color('Text') || '#ffffff',
      // 전용 장면을 그릴 때 쓴 구단 기본색이다. 경기 색이 다르면 장면을 그 색에 맞춰 칠한다(scene-colors.js).
      baseColor: key === COMMON ? bg : tools.teamInfo(club.id).baseColor,
      baseInk: key === COMMON ? '' : tools.teamInfo(club.id).baseInk,
      // 닉네임이 없으면 풀네임을 먼저 쓰고, 칸에 안 들어가면 점수판에 나온 이름을 쓴다.
      names: getTeamNickname(scoreboardTeamIdentity(side)) || !full ? [label] : [full, label],
    };
  });

  function start(board, goal, { tools, key, club }) {
    const root = boardPartIn(board.root, 'board');
    const { side } = goal, theme = board.theme.current, inPanel = !visible(board);
    let host = null;
    const team = teamOf(board, side, key, club, tools);
    const show = after => hold(board, after);
    const create = () => {
      goal.size = '';
      const options = { theme, key, swap: side === 'away', ms: MS, calm: calm.matches, scores: { show } };
      if (inPanel) { host = window.watchGoals.open(); goal.host = host; }
      goal.scene = inPanel ? tools.createPanelGoal(root, host, team, options) : tools.createGoal(root, team, options);
    };
    const sizeNow = () => inPanel ? window.watchGoals.place(host) : String(root.offsetWidth);
    create();
    const begun = performance.now();
    const tick = now => {
      try {
        // 득점 취소, 테마 변경, 점수판 숨김이면 더 보여 주지 않는다.
        if (board.state[`${side}Score`] < goal.to || board.theme.current !== theme || board.theme.pendingLink
          || (inPanel ? visible(board) || !window.watchGoals.shows(board) : !visible(board))) return stop(board);
        const time = Math.max(0, now - begun);
        if (time >= MS) return finish(board, goal);
        // 이름이나 점수 자릿수가 바뀌어 점수판 폭이 달라지거나 하단 칸의 크기가 바뀌면 같은 시각에서 다시 배치한다.
        if (goal.size && goal.size !== sizeNow()) { clearScene(goal); create(); }
        goal.scene.render(time);
        goal.size = sizeNow();
        goal.frame = requestAnimationFrame(tick);
      } catch (error) { fail(board, goal, error); }
    };
    tick(begun);
  }

  function clearScene(goal) {
    goal.scene?.stop();
    goal.host?.remove();
    goal.scene = goal.host = null;
  }

  function clear(goal) {
    goal.done = true;
    cancelAnimationFrame(goal.frame);
    clearScene(goal);
  }

  function finish(board, goal) {
    clear(goal);
    const goals = plays.get(board);
    goals?.shift();
    if (goals?.length) { hold(board); next(board); return; }
    end(board);
  }

  function end(board) {
    plays.delete(board);
    delete board.goalHold;
    writeScores(board);
    runForBoard(board, render); // 자릿수에 맞춘 폭처럼 재생 중 미뤄진 배치를 맞춘다
    document.dispatchEvent(new CustomEvent('goal:end', { detail: { board } }));
  }

  /** 재생할 수 없게 된 골은 새 점수를 바로 보여 주고 숫자를 깜빡인다. */
  function fail(board, goal, error) {
    console.warn('[goal] 골 애니메이션을 재생하지 못해 숫자 깜빡임으로 대신합니다.', error);
    finish(board, goal);
    if (board.state[`${goal.side}Score`] >= goal.to) runForBoard(board, () => window.flashScore?.(goal.side));
  }

  function next(board) {
    const goal = plays.get(board)[0];
    let timer;
    const late = new Promise((resolve, reject) => { timer = setTimeout(() => reject(new Error('장면 준비 시간 초과')), LOAD_MS); });
    Promise.race([loadScene(goal.teamId), late]).then(scene => {
      if (goal.done) return;
      if (!playable(board) || board.state[`${goal.side}Score`] < goal.to) stop(board);
      else if (visible(board)) start(board, goal, scene);
      else waitForPanel(board, goal, scene);
    }).catch(error => { if (!goal.done) fail(board, goal, error); }).finally(() => clearTimeout(timer));
  }

  /** 하단 칸이 이 경기의 이벤트를 보여 줄 때까지 기다렸다가 재생한다. 앞선 경기의 표시가 끝나야 차례가 온다. */
  function waitForPanel(board, goal, scene) {
    window.watchGoals.request(board);
    const check = () => {
      if (goal.done) return;
      if (visible(board) || window.watchGoals.shows(board)) { start(board, goal, scene); return; }
      if (!playable(board) || !window.watchGoals.waiting(board) || board.state[`${goal.side}Score`] < goal.to) { stop(board); return; }
      goal.frame = requestAnimationFrame(check);
    };
    check();
  }

  function add(board, goals) {
    const list = plays.get(board);
    if (list) { list.push(...goals); hold(board, !!list[0].scene && board.goalHold[list[0].side] === list[0].to); return; }
    plays.set(board, goals);
    hold(board);
    next(board);
  }

  /**
   * 점수판 하나의 재생과 대기열을 모두 끝내고 지금 점수를 보여 준다.
   * @param {object} board boards 항목
   */
  function stop(board) {
    const goals = plays.get(board);
    if (!goals) return;
    goals.forEach(clear);
    end(board);
  }
  const stopAll = () => [...plays.keys()].forEach(stop);

  window.goalPlayer = {
    /**
     * 지금 다루는 점수판의 점수가 바뀌었음을 알린다. state는 이미 새 점수여야 한다.
     * @param {'home'|'away'} side
     * @param {number} before 이전 점수
     * @param {number} after 새 점수
     * @param {{manual?:boolean}} [options] manual: 사용자가 직접 올린 점수. 팀과 관계없이 공통 장면을 쓰고,
     *   빠르게 여러 번 올리면 장면을 줄 세우지 않고 보이는 장면의 점수만 마지막 값으로 맞춘다
     * @returns {boolean} 골 장면이 이 변화를 보여 주면 true
     */
    scored(side, before, after, { manual = false } = {}) {
      const board = currentBoard();
      const count = Number(after) - Number(before);
      if (!(count > 0 && count <= MAX_GOALS) || !enabled() || !playable(board)) return false;
      const waiting = manual && plays.get(board)?.findLast(goal => goal.side === side);
      if (waiting) {
        const revealed = board.goalHold?.[side] === waiting.to;
        waiting.to = after;
        if (revealed) board.goalHold[side] = after;
        writeScores(board);
        return true;
      }
      const teamId = manual ? 0 : teamIdOf(board, side);
      add(board, Array.from({ length: manual ? 1 : count }, (_, index) =>
        ({ side, teamId, from: before + index, to: manual ? after : before + index + 1 })));
      if (!manual && visible(board)) window.notificationSounds?.score(board.el[`${side}Score`]);
      return true;
    },
    /** 표시 테스트용. 점수를 바꾸지 않고 공통 장면을 보여 준다. 설정이 꺼져 있어도 재생한다. */
    preview(side) {
      const board = currentBoard(), score = state[`${side}Score`];
      if (playable(board)) add(board, [{ side, teamId: 0, from: score, to: score }]);
    },
    /** 이 점수판 경기의 전용 장면을 미리 받아 두어 골이 들어가면 바로 재생한다. */
    prepare() {
      const board = currentBoard();
      if (!enabled() || window.__POPOUT_MODE__ || state.manualMode) return;
      for (const side of ['home', 'away']) loadScene(teamIdOf(board, side)).catch(() => {});
    },
    /** @returns {boolean} 이 점수판에서 골 장면을 재생하거나 기다리는 중이면 true */
    busy: board => plays.has(board),
    stop,
  };

  document.addEventListener('visibilitychange', () => { if (document.hidden) stopAll(); });
  document.addEventListener('settings:change', event => {
    if (event.detail?.category === 'goalScene' && !enabled()) stopAll();
  });
})();
