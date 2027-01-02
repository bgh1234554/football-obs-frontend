/**
 * [표시 테스트: 테마 탭에서 점수판·득점자 박스·이벤트 알림을 종류별로 확인]
 * 경기 데이터 없이도 골, 카드, 교체, 구간 종료 등이 화면에 어떻게 나오는지 버튼 하나로 본다.
 * 별도 견본을 그리지 않고 경기 응답과 같은 함수(buildScorers, render, 깜빡임, evCreateRow, 알림 대기열)를 쓴다.
 *
 * 처리 흐름:
 *  1. 첫 버튼을 누르면 선택된 점수판의 지금 값을 기억하고 그 경기의 자동 갱신을 멈춘다.
 *  2. 테스트 이벤트를 목록에 쌓고, 원래 값 + 테스트 이벤트로 점수·득점자·퇴장·교체 수를 다시 계산한다.
 *  3. 바뀐 곳을 깜빡이고 알림을 띄운다. 테스트 이벤트는 경기 응답(board.poll.data)에 넣지 않으므로 패널에는 나오지 않는다.
 *  4. 끝내기 버튼, 화면 이동, 점수판 선택 변경, 실제 점수·시계 조작, 새 경기 응답, 2분 동안 조작 없음 중 하나면 되돌린다.
 *
 * 테스트 값은 저장하지 않는다. persist()가 savedValues로 원래 값을 받아 적으므로 도중에 새로고침해도 남지 않는다.
 * 별도 창의 테마 탭에서 누르면 방송 화면인 메인 창에서 실행한다.
 */
(() => {
  const IDLE_MS = 120000;   // 이 시간 동안 누르지 않으면 원래대로 되돌린다
  const FOLLOW_MS = 1800;   // 골 취소, 득점자 늦게 입력처럼 두 단계인 테스트의 간격
  const SCORERS = ['손흥민', 'E. 홀란', 'K. 음바페', 'H. 케인', 'M. 살라', 'L. 야말', '비니시우스', 'J. 벨링엄', '이강인', 'R. 레반도프스키'];

  // 진행 중인 테스트. board, base(시작할 때 값), events(테스트 이벤트), touched(바꾼 항목의 원래 값)
  let session = null;
  let message = '';
  // 별도 창에서는 메인 창의 점수판으로 테스트한다. 메인 창이 닫혔으면 이 창에서 실행한다.
  const main = window.__POPOUT_MODE__ && window.opener && !window.opener.closed && window.opener.boardTest ? window.opener : window;

  const copy = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
  const changed = () => document.dispatchEvent(new CustomEvent('board-test:change'));

  // ━━━ [시작과 되돌리기] ━━━

  function begin(board) {
    const linked = !state.manualMode && !!board.poll.data?.matchInfo;
    const keys = ['homeScore', 'awayScore', 'notes', 'redHome', 'redAway', 'subsUsed', 'pk', 'half', 'extra', 'extraShown', 'aggEnabled'];
    session = {
      board, linked, events: [], touched: new Map(), timers: new Set(),
      base: Object.fromEntries(keys.map(key => [key, copy(state[key])])),
      baseEvents: linked ? board.poll.data.events || [] : [],
      minute: Math.min(120, Number(linked && board.poll.data.matchInfo.elapsed) || Math.floor(state.seconds / 60) || 60),
      delta: { home: 0, away: 0 }, pk: null,
      flash: board.poll.flash, wasPolling: board.poll.wake != null,
    };
    clearPolling(false);
  }

  /**
   * 테스트를 끝내고 바꾼 값을 되돌린다. 그사이 사용자가 직접 바꾼 값은 그대로 둔다.
   * @param {object} [board] 이 점수판의 테스트일 때만 끝낸다. 없으면 항상 끝낸다
   */
  function stop(board) {
    if (!session || (board && session.board !== board)) return;
    const ended = session;
    session = null;
    message = '';
    clearTimeout(ended.idle);
    ended.timers.forEach(clearTimeout);
    window.evSpotlightStopTest?.();
    window.goalPlayer?.stop(ended.board);
    runForBoard(ended.board, () => {
      ended.touched.forEach(({ original, applied }, key) => {
        if (JSON.stringify(state[key]) === applied) state[key] = JSON.parse(original);
      });
      ended.board.root.querySelectorAll('.flash-update').forEach(node => node.classList.remove('flash-update'));
      _flashSnapshot = ended.flash;
      render();
      persist();
      if (ended.wasPolling && ended.board.poll.data && !ended.board.poll.wake) schedulePoll(ended.board.poll.data);
    });
    changed();
  }

  /** 테스트로 바꾸는 값은 모두 여기를 거친다. 처음 바꿀 때 원래 값을 기억한다. */
  function set(key, value) {
    const current = JSON.stringify(state[key]), next = JSON.stringify(value);
    if (current === next) return;
    if (!session.touched.has(key)) session.touched.set(key, { original: current });
    session.touched.get(key).applied = next;
    state[key] = value;
  }

  // ━━━ [점수판 반영] ━━━

  /** 한 선수의 골이 누른 순서가 아니라 시간 순서로 묶이게 한다. */
  const inOrder = events => [...events].sort((a, b) => eventSortKey(a) - eventSortKey(b));

  /** 원래 값에 테스트 이벤트를 더해 점수판을 다시 그리고, 바뀐 점수와 득점자 박스를 깜빡인다. */
  function apply() {
    const { base, events, delta } = session;
    _flashSnapshot = scoreFlashSnapshot();
    const credits = evHideGoalCredits(events.filter(event => !event.noteOnly));
    const all = inOrder([...session.baseEvents, ...events]);
    const notes = {}, subs = {};
    for (const side of ['home', 'away']) {
      const mine = events.some(event => event.side === side);
      set(`${side}Score`, Math.max(0, base[`${side}Score`] + credits[side] + delta[side]));
      set(side === 'home' ? 'redHome' : 'redAway', (base[side === 'home' ? 'redHome' : 'redAway'] || 0) + countRedCards(events, side));
      subs[side] = (base.subsUsed?.[side] || 0) + countSubstitutions(events, side);
      notes[side] = !mine ? base.notes?.[side] || ''
        : session.linked ? buildScorers(all, side)
        : [base.notes?.[side], buildScorers(inOrder(events), side)].filter(Boolean).join('\n');
    }
    set('notes', notes);
    set('subsUsed', subs);
    if (events.some(event => event.type === 'subst')) set('subsLinked', true);
    if (session.pk) {
      set('half', 'PK');
      set('pk', copy(session.pk));
      if (!state.manualMode) set('pkScore', { home: countPkGoals(session.pk.home), away: countPkGoals(session.pk.away) });
    }
    render();
    maybeTriggerFixtureFlash();
  }

  /** 두 단계 테스트의 다음 단계를 예약한다. 그 전에 테스트가 끝나면 실행하지 않는다. */
  function later(fn) {
    const owner = session;
    const timer = setTimeout(() => {
      owner.timers.delete(timer);
      if (session === owner) runForBoard(owner.board, fn);
    }, FOLLOW_MS);
    owner.timers.add(timer);
  }

  // ━━━ [이벤트와 알림] ━━━

  const makeEvent = (side, type, detail, more) => ({ side, type, detail, elapsed: session.minute, extra: null, ...more });

  /** 골을 넣을 때마다 다른 선수를 써서 득점자 박스에 줄이 쌓이게 한다. */
  const nextScorer = side => SCORERS[session.events.filter(event => event.side === side && event.type === 'Goal').length % SCORERS.length];

  /** 실제 이벤트 패널과 같은 행을 만들어 알림 대기열에 넣는다. */
  function alertEvents(events, position) {
    const fixture = { matchInfo: { fixtureId: 'board-test', status: '2H', elapsed: session.minute } };
    const time = { active: new Set(), observations: {} };
    window.evSpotlightTest(events.map(event => event.marker ? evCreateMarkerRow(event.marker)
      : evCreateRow(evProcess([event])[0], fixture, '', time, null)), session.board, position);
  }

  /** 이벤트를 점수판에 반영하고 알림을 띄운다. */
  function add(...events) {
    session.events.push(...events);
    apply();
    alertEvents(events);
  }

  const goal = (side, detail = 'Normal Goal', more) => makeEvent(side, 'Goal', detail, { playerName: nextScorer(side), ...more });
  const card = (side, detail, playerName) => makeEvent(side, 'Card', detail, { playerName });
  const varRuling = (side, detail, playerName = '손흥민') => alertEvents([makeEvent(side, 'Var', detail, { playerName })]);
  const subst = (side, playerName, assistName) => makeEvent(side, 'subst', 'Substitution', { playerName, assistName });
  const marker = (label, elapsed) => () => alertEvents([{ marker: { label, elapsed } }]);

  /** VAR 취소: 취소할 테스트 이벤트가 없으면 먼저 하나 넣고 잠시 뒤 취소한다. */
  function cancelLast(matches, create, ruling) {
    const cancel = event => {
      const index = session.events.indexOf(event);
      if (index < 0) return; // 기다리는 사이 버튼을 다시 눌러 이미 취소했다
      session.events.splice(index, 1);
      apply();
      varRuling(event.side, ruling, event.playerName);
    };
    const last = session.events.findLast(matches);
    if (last) { cancel(last); return; }
    const event = create();
    session.events.push(event);
    apply();
    later(() => cancel(event));
  }

  function shootout(side, result) {
    session.pk ??= session.base.half === 'PK' ? copy(session.base.pk) : { home: [], away: [] };
    if (result) session.pk[side].push(result);
    apply();
    if (!result) return;
    alertEvents([makeEvent(side, 'Goal', result === 'G' ? 'Penalty' : 'Missed Penalty',
      { elapsed: 120, extra: session.pk[side].length, comments: 'Penalty Shootout', playerName: SCORERS[(session.pk[side].length - 1) % SCORERS.length] })]);
  }

  const noteGoals = (side, items) => {
    session.events.push(...items.map(([elapsed, playerName, detail = 'Normal Goal']) =>
      makeEvent(side, 'Goal', detail, { elapsed, playerName, noteOnly: true })));
    apply();
  };

  /** 알림음은 설정의 켜짐 여부와 관계없이 들려준다. */
  const sound = kind => () => {
    const owner = session;
    void notificationSounds.preview(kind).then(played => {
      if (played || session !== owner) return;
      message = '브라우저가 소리를 막았습니다. 방송 화면을 한 번 클릭한 뒤 다시 눌러 주세요.';
      changed();
    });
  };

  // [이름, 실행 함수(side), 표시되지 않을 수 있는 이유(없으면 생략)]
  const noteHidden = () => !state.noteEnabled && '득점자 박스 표시가 꺼져 있습니다.';
  const subsHidden = () => (state.manualMode || getSetting('scoreboardSubs') !== 'on') && '점수판의 교체 장수 표시가 꺼져 있어 알림만 나옵니다.';
  const GROUPS = [
    ['골', {
      goal: ['골', side => add(goal(side))],
      goalAssist: ['골 + 어시스트', side => add(goal(side, 'Normal Goal', { assistName: 'K. 더브라위너' }))],
      goalPenalty: ['PK 골', side => add(goal(side, 'Penalty'))],
      goalOwn: ['자책골', side => add(goal(side, 'Own Goal'))],
      goalCommon: ['공통 골 애니메이션', side => window.goalPlayer.preview(side)],
      goalMissed: ['PK 실축', side => add(goal(side, 'Missed Penalty'))],
      goalTwo: ['두 골 동시에', side => {
        const first = goal(side);
        add(first, goal(side, 'Normal Goal', { playerName: SCORERS[(SCORERS.indexOf(first.playerName) + 1) % SCORERS.length] }));
      }],
      goalLateName: ['득점자 나중에 입력', side => {
        const event = goal(side, 'Normal Goal', { playerName: '' });
        const name = nextScorer(side);
        add(event);
        later(() => { event.playerName = name; apply(); });
      }],
    }],
    ['VAR 판정', {
      varGoalCancel: ['골 취소', side => cancelLast(event => event.side === side && event.type === 'Goal' && event.detail !== 'Missed Penalty' && !event.noteOnly,
        () => goal(side), 'Goal cancelled - Offside')],
      varGoalConfirm: ['골 선언', side => varRuling(side, 'Goal confirmed')],
      varPenaltyConfirm: ['PK 선언', side => varRuling(side, 'Penalty confirmed')],
      varPenaltyCancel: ['PK 취소', side => varRuling(side, 'Penalty cancelled')],
      varCardUpgrade: ['카드 변경', side => varRuling(side, 'Card upgrade')],
      varRedCancel: ['퇴장 취소', side => cancelLast(event => event.side === side && countRedCards([event], side) > 0,
        () => card(side, 'Red Card', 'S. 라모스'), 'Red card cancelled')],
    }],
    ['카드 · 교체', {
      yellow: ['경고', side => add(card(side, 'Yellow Card', '카세미루'))],
      red: ['퇴장', side => add(card(side, 'Red Card', 'S. 라모스'))],
      secondYellow: ['경고 누적 퇴장', side => add(card(side, 'Second Yellow Card', 'G. 자카'))],
      subst: ['교체', side => add(subst(side, '황희찬', 'B. 사카')), subsHidden],
      substThree: ['교체 3명 동시에', side => add(subst(side, '황희찬', 'B. 사카'), subst(side, 'P. 포든', 'C. 파머'), subst(side, '페드리', '가비')), subsHidden],
    }],
    ['경기 구간 알림', {
      halftime: ['하프타임', marker('하프타임', 45)],
      secondHalfEnd: ['후반 종료', marker('후반 종료', 90)],
      extraFirstEnd: ['연장 전반 종료', marker('연장 전반 종료', 105)],
      extraSecondEnd: ['연장 후반 종료', marker('연장 후반 종료', 120)],
      fulltime: ['풀타임', marker('풀타임', 90)],
    }],
    ['승부차기', {
      psoStart: ['승부차기 화면', side => shootout(side)],
      psoGoal: ['성공', side => shootout(side, 'G')],
      psoMiss: ['실축', side => shootout(side, 'M')],
    }],
    ['점수판', {
      scoreUp: ['점수만 +1', side => { session.delta[side]++; apply(); }],
      scoreDown: ['점수만 −1', side => { if (state[`${side}Score`] > 0) session.delta[side]--; apply(); }],
      flashScore: ['점수 깜빡임', side => flashScore(side)],
      extraTime: ['추가시간 켜기 / 끄기', () => { const on = !state.extraShown; if (on && !(state.extra > 0)) set('extra', 5); set('extraShown', on); render(); }],
      aggregate: ['합계 점수 켜기 / 끄기', () => {
        if (!state.aggEnabled && !state.aggHomeBase && !state.aggAwayBase) { set('aggHomeBase', 1); set('aggAwayBase', 2); }
        set('aggEnabled', !state.aggEnabled);
        render();
      }, () => !FSM_AGGREGATE_THEMES.includes(_currentTheme) && '합계 점수를 지원하지 않는 점수판입니다.'],
      entrance: ['등장 효과', () => replayFsmBoardEntrance()],
    }],
    ['득점자 박스 (점수는 그대로)', {
      noteFlash: ['박스 깜빡임', side => flashNote(side), noteHidden],
      noteHatTrick: ['한 선수 3골', side => noteGoals(side, [[12, '손흥민'], [45, '손흥민', 'Penalty'], [78, '손흥민']]), noteHidden],
      noteLongName: ['긴 이름', side => noteGoals(side, [[33, '피에르에메리크 오바메양'], [67, 'Trent Alexander-Arnold']]), noteHidden],
      noteMany: ['득점자 10명', side => noteGoals(side, SCORERS.map((name, index) => [5 + index * 9, name])), noteHidden],
    }],
    ['알림 위치 · 소리', {
      alertBoard: ['점수판 아래에 띄우기', side => alertEvents([goal(side, 'Normal Goal', { assistName: 'K. 더브라위너' })], 'board')],
      alertBottom: ['화면 아래에 띄우기', side => alertEvents([goal(side, 'Normal Goal', { assistName: 'K. 더브라위너' })], 'bottom')],
      alertQueue: ['여러 알림 이어서', side => alertEvents([goal(side), card(side, 'Yellow Card', '카세미루'), subst(side, '황희찬', 'B. 사카')])],
      soundBoard: ['점수판 알림음', sound('board')],
      soundEvent: ['이벤트 알림음', sound('event')],
    }],
  ];
  const CASES = Object.assign({}, ...GROUPS.map(([, cases]) => cases));

  /**
   * 테스트 하나를 선택된 점수판에서 실행한다. 이전 테스트로 쌓인 점수와 득점자는 유지하고, 보이던 알림은 바로 바꾼다.
   * @param {string} id GROUPS의 키
   * @param {'home'|'away'} side 테스트할 팀
   */
  function run(id, side) {
    const [label, action, notice] = CASES[id];
    const board = selectedBoard();
    if (window.boardEditing?.isSlot(board)) {
      message = '빈 자리입니다. 경기나 수동 입력이 있는 점수판을 선택해 주세요.';
      changed();
      return;
    }
    if (!session) begin(board);
    clearTimeout(session.idle);
    session.idle = setTimeout(stop, IDLE_MS);
    window.evSpotlightStopTest();
    window.goalPlayer?.stop(board); // 이어서 누르면 기다리지 않고 바로 새 장면을 보여 준다
    message = [boards.length > 1 ? `${board.id}번 점수판` : '', `${label} 테스트 중.`, notice?.() || '',
      session.wasPolling ? '끝낼 때까지 이 경기의 자동 갱신을 멈춥니다.' : ''].filter(Boolean).join(' ');
    action(side);
    changed();
  }

  // ━━━ [자동으로 끝내는 경우] ━━━

  /** 점수·시계를 직접 조작할 때 부른다. 별도 창에서 조작해도 메인 창에서 진행 중인 테스트를 끝낸다. */
  const stopActive = () => main.boardTest?.stop();

  document.addEventListener('board:will-select', () => stop());
  document.addEventListener('boards:change', () => stop());
  document.addEventListener('page:activated', () => stop());
  // 점수판이나 시계·점수 입력을 직접 조작하면 그 클릭이 처리되기 전에 원래 값으로 되돌린다.
  ['pointerdown', 'keydown'].forEach(type => document.addEventListener(type, event => {
    if (event.target.closest?.('[data-fsm-part], #boardMenuLayer, .theme-timer-card, #manual-section')) stopActive();
  }, true));

  window.boardTest = {
    run, stop, stopActive,
    status: () => ({ active: !!session, message }),
    /** persist()가 테스트 값 대신 저장할 원래 값. 사용자가 그사이 바꾼 항목은 뺀다. */
    savedValues: board => session?.board !== board ? null : Object.fromEntries([...session.touched]
      .filter(([key, { applied }]) => JSON.stringify(board.state[key]) === applied)
      .map(([key, { original }]) => [key, JSON.parse(original)])),
    /** 자리가 모자라 이름을 줄일 때(fixture.js boardNoteText) 테스트 득점자도 함께 줄이도록 이벤트를 넘긴다. */
    noteEvents: board => session?.board === board && session.linked ? inOrder([...session.baseEvents, ...session.events]) : null,
  };

  // ━━━ [테마 탭 카드] ━━━

  let side = 'home';
  const byId = id => document.getElementById(id);

  function syncCard() {
    const { active, message: text } = main.boardTest.status();
    byId('boardTestStop').disabled = !active;
    byId('boardTestStatus').textContent = text;
  }

  byId('boardTestGroups').append(...GROUPS.map(([title, cases]) => {
    const group = document.createElement('div');
    group.className = 'board-test-group';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', title);
    const heading = document.createElement('strong');
    heading.textContent = title;
    const buttons = document.createElement('div');
    buttons.append(...Object.entries(cases).map(([id, [label]]) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.boardTest = id;
      button.textContent = label;
      return button;
    }));
    group.append(heading, buttons);
    return group;
  }));
  byId('boardTestCard').addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.id === 'boardTestStop') main.boardTest.stop();
    else if (button.dataset.boardTestSide) {
      side = button.dataset.boardTestSide;
      document.querySelectorAll('[data-board-test-side]').forEach(node => node.setAttribute('aria-pressed', String(node === button)));
    } else main.boardTest.run(button.dataset.boardTest, side);
  });
  main.document.addEventListener('board-test:change', syncCard);
  if (main !== window) window.addEventListener('pagehide', () => {
    main.document.removeEventListener('board-test:change', syncCard);
    main.boardTest?.stop();
  });
})();
