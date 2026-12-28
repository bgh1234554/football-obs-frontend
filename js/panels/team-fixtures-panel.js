/**
 * [팀 경기 목록: 양 캠의 최근/예정 경기와 요청 공유]
 * 선택 경기의 홈/원정 팀별 목록을 받아 두 카메라 화면에 표시한다. 상대전적 패널의 팀 식별·
 * 로고·모드 전환 헬퍼를 재사용하되 큰 캠과 작은 캠의 최근/예정 페이지는 독립적으로 관리한다.
 *
 * 처리 순서:
 *  1. 경기/팀 구성이 바뀌었는지 동기화하고 필요한 기간의 양 팀 요청을 시작한다.
 *  2. 같은 팀·기간의 진행 중 요청은 공유하며 양 팀의 성공/실패는 개별 결과로 받는다.
 *  3. 응답 세대가 현재와 같을 때만 저장하고 양쪽 카메라 패널을 다시 그린다.
 *  4. 현재 경기와 최근 목록의 한국 시간 기준 오늘 경기를 제외한 뒤 최대 5개를 표시한다.
 *     카메라 뷰는 한 경기를 한 줄로 놓고, '한 팀씩'을 고르면 팀을 나눠 네 페이지로 크게 보여 준다.
 *  5. 렌더 다음 프레임과 폭 변경 때 이름 피팅/행 높이를 맞춘다. 경기 초기화는 늦은 응답도 무효화한다.
 *
 * inFlight는 완료 데이터 캐시가 아니라 진행 중 요청의 중복 방지용이다. dataRows는 현재 경기의
 * 기간별 표시 결과이고 sequence는 경기 초기화 경계를 구분하므로 세 상태를 혼용하지 않는다.
 */
(() => {
  const inFlight = new Map();
  let fixture = null;
  let page = 0;
  let bigPage = 0;
  // 카메라 뷰에서 한 페이지에 한 팀만 크게 보여 줄지. 페이지 순서는 홈 최근, 원정 최근, 홈 예정, 원정 예정이다.
  const ONE_TEAM_KEY = 'obs.teamFixtures.oneTeam.v1';
  let oneTeam = false;
  try { oneTeam = localStorage.getItem(ONE_TEAM_KEY) === '1'; } catch {}
  /** 카메라 뷰 페이지 번호가 최근(0)과 예정(1) 중 어느 기간인지. */
  const bigPeriod = index => oneTeam ? index >> 1 : index;
  // 초기화 이전에 시작한 요청이 새 경기의 결과를 덮어쓰지 않도록 세대를 구분한다.
  let sequence = 0;
  let dataRows = {};
  let pending = {};
  const periods = ['last', 'next'];
  const titles = ['최근 5경기', '다음 5경기'];
  const node = (tag, cls, text) => {
    const el = document.createElement(tag);
    el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  };

  /**
   * 진행 중인 팀·기간별 요청만 공유해 두 캠의 동시 중복 요청을 막는다.
   * 요청이 끝나면 제거해 다음 조회에서는 새 응답을 받는다.
   * @param {number|string} teamId 조회할 팀 ID이다.
   * @param {'last'|'next'} period 최근 경기 또는 예정 경기이다.
   * @returns {Promise<Object>} 팀의 경기 목록 응답이다.
   */
  function load(teamId, period) {
    const key = `${teamId}:${period}`;
    if (inFlight.has(key)) return inFlight.get(key);
    const promise = fetchTeamFixtures(teamId, period).finally(() => {
      if (inFlight.get(key) === promise) inFlight.delete(key);
    });
    inFlight.set(key, promise);
    return promise;
  }

  /** 'teamName' 설정(풀네임/단축명)에 맞는 팀 이름. 저장한 팀 닉네임이 있으면 닉네임이 우선. */
  function teamName(data, side) {
    const long = data?.[`${side}TeamName`] || '';
    const short = data?.[`${side}TeamNameShort`] || '';
    return teamNicknameDisplay(data, side, isLongName('teamName') ? long || short : short || long);
  }

  /**
   * 최근 경기 카드 1장(상대팀 로고·이름(H/A)·점수·날짜)을 만든다.
   * @param {object} match  최근 경기 행
   * @param {number|string} teamId  기준 팀 ID (상대팀 판별용)
   * @param {number} viewPage  현재 보고 있는 기간 페이지
   */
  function card(match, teamId, viewPage, watch, big) {
    const home = Number(match.homeTeamId) === Number(teamId);
    const opponent = home ? 'away' : 'home';
    const el = node('div', 'tf-card');
    const finished = ['FT', 'AET', 'PEN'].includes(match.status);
    const scored = match.homeScore != null && match.awayScore != null;
    const winner = finished && scored ? hthGetWinner(match) : null;
    if (viewPage === 0) {
      const result = winner === null ? 'unknown' : winner === 'draw' ? 'draw' : winner === (home ? 'home' : 'away') ? 'win' : 'loss';
      el.append(node('div', `tf-result tf-${result}`, { win: '승', draw: '무', loss: '패', unknown: '—' }[result]));
    }
    const box = node('span', 'hth-logo-box tf-logo');
    const url = hthResolveLogoUrl(match[`${opponent}TeamId`], match[`${opponent}TeamLogo`], fixture);
    if (url) {
      const img = node('img', 'hth-logo');
      img.alt = teamName(match, opponent);
      box.append(img);
      if (typeof LogoTrim !== 'undefined') LogoTrim.render(img, url);
      else img.src = url;
    }
    el.append(box);
    const venue = home ? ' (H)' : ' (A)';
    const suffix = watch ? '' : venue;
    const name = (teamName(match, opponent) || '상대팀') + suffix;
    const label = node('div', 'tf-opponent', name);
    bindTeamNicknameLabel(label, match, opponent);
    label.dataset.longName = `${getTeamNickname(teamNicknameIdentity(match, opponent)) || match[`${opponent}TeamName`] || teamName(match, opponent)}${suffix}`;
    label.dataset.shortName = `${getTeamNickname(teamNicknameIdentity(match, opponent)) || match[`${opponent}TeamNameShort`] || teamName(match, opponent)}${suffix}`;
    label.title = label.dataset.longName + (watch ? venue : '');
    el.append(label);
    if (watch) el.append(node('span','wt-venue',home?'홈':'원정'));
    const score = node('div', 'tf-score');
    if (viewPage === 0) {
      const main = node('div', 'hth-score-main');
      for (const side of ['home', 'away']) {
        if (side === 'away') main.append(node('span', 'hth-score-sep', '-'));
        main.append(node('span', `hth-score hth-score-${winner === null || winner === 'draw' ? 'draw' : winner === side ? 'win' : 'loss'}`, match[`${side}Score`] ?? '—'));
      }
      score.append(main);
      if (match.homePenaltyScore != null && match.awayPenaltyScore != null) {
        score.append(node('div', 'hth-pk-score', `${big ? '' : 'PK '}(${match.homePenaltyScore}-${match.awayPenaltyScore})`));
      }
    } else {
      const status = { PST: '연기', CANC: '취소', TBD: '시간 미정', ABD: '중단', SUSP: '중단' }[match.status];
      const date = new Date(match.date);
      score.textContent = status || (match.date && !isNaN(date) ? date.toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: false }) : '시간 미정');
    }
    const date = new Date(match.date);
    el.append(score, node('div', 'tf-date', match.date && !isNaN(date) ? date.toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }) : '날짜 미정'));
    if (watch && match.date && !isNaN(date)) el.lastChild.textContent = date.toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',weekday:'short'});
    if (big && match.date && !isNaN(date)) {
      // 한 줄 폭을 상대팀 이름에 더 주려고 연도는 툴팁에만 표시한다.
      el.lastChild.title = el.lastChild.textContent;
      el.lastChild.textContent = date.toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric' });
    }
    return el;
  }

  /** 카메라 뷰 왼쪽 아래의 '한 팀씩'/'두 팀 함께' 버튼. 보던 기간을 유지한 채 보기 방식을 바꾸고 저장한다. */
  function teamToggle() {
    const button = node('button', 'tf-team-toggle', oneTeam ? '두 팀 함께' : '한 팀씩');
    button.type = 'button';
    button.title = oneTeam ? '두 팀의 경기를 한 화면에 표시' : '한 팀씩 나눠 크게 표시';
    button.onclick = () => {
      const period = bigPeriod(bigPage);
      oneTeam = !oneTeam;
      try { localStorage.setItem(ONE_TEAM_KEY, oneTeam ? '1' : '0'); } catch {}
      window.lpStatShowTeamFixturesPage(oneTeam ? period * 2 : period);
    };
    return button;
  }

  /** 캠 큼/캠 작음의 최근 경기 패널을 현재 페이지 기준으로 다시 그리고, 다음 프레임에 카드 줄을 맞춘다. */
  function render() {
    document.querySelectorAll('[data-team-fixtures-panel]').forEach(container => {
      const isBig = !!container.closest('.lp-stat');
      const viewPage = container.closest('#wt-content') ? watchPage : isBig ? bigPeriod(bigPage) : page;
      const rows = dataRows[periods[viewPage]] || [];
      const bar = node('div', 'ev-title-bar');
      if (!isBig) bar.append(window.createSmallPanelModeButtons('fixtures', fixture));
      const title = node('div', 'ev-title', titles[viewPage]);
      bindPanelFontTitle(title, 'teamFixturesNameSize');
      bar.append(title);
      const body = node('div', 'tf-body');
      body.dataset.period = periods[viewPage];
      if (isBig && oneTeam) body.dataset.oneTeam = bigPage % 2 ? 'away' : 'home';
      ['home', 'away'].forEach((side, index) => {
        if (body.dataset.oneTeam && body.dataset.oneTeam !== side) return;
        const section = node('section', 'tf-team');
        section.dataset.fixtureSide=side;
        const header = node('div', 'dp-side-header');
        const label = node('span', 'dp-side-name', teamName(fixture?.matchInfo, side) || (side === 'home' ? '홈팀' : '원정팀'));
        bindTeamNicknameLabel(label, fixture?.matchInfo, side);
        label.title = label.textContent;
        label.dataset.longName = getTeamNickname(teamNicknameIdentity(fixture?.matchInfo, side)) || fixture?.matchInfo?.[`${side}TeamName`] || label.textContent;
        label.dataset.shortName = getTeamNickname(teamNicknameIdentity(fixture?.matchInfo, side)) || fixture?.matchInfo?.[`${side}TeamNameShort`] || label.textContent;
        label.title = label.dataset.longName;
        const cs = typeof chromaSafe === 'function' ? chromaSafe : value => value;
        const bg = cs(panelState().colors?.[`${side}Bg`] || getCSS(`--${side}-bg`));
        const fg = cs(panelState().colors?.[`${side}Text`] || '#fff');
        label.style.setProperty('--dp-team-accent', bg);
        label.style.setProperty('--dp-team-text', fg);
        teamOutlineLowContrast(label, bg, fg, teamPanelBackground(container));
        header.append(label);
        const content = node('div', 'tf-content');
        section.append(header, content);
        const grid = node('div', 'tf-grid');
        const result = rows[index];
        if (!result) content.append(node('div', 'tf-message', '불러오는 중…'));
        else if (result.status === 'rejected') content.append(node('div', 'tf-message', '경기를 불러오지 못했습니다'));
        else {
          // 최근 6경기에서 한국 시간 기준 오늘 경기와 현재 선택 경기를 제외한다.
          const dateOptions = { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' };
          const today = new Date().toLocaleDateString('ko-KR', dateOptions);
          const matches = (result.value?.matches || []).filter(match => {
            if (String(match.fixtureId) === String(fixture?.matchInfo?.fixtureId)) return false;
            if (viewPage !== 0 || !match.date) return true;
            const date = new Date(match.date);
            return isNaN(date) || date.toLocaleDateString('ko-KR', dateOptions) !== today;
          }).slice(0, 5);
          matches.forEach(match => grid.append(card(match, fixture.matchInfo[`${side}TeamId`], viewPage, !!container.closest('#wt-content'), isBig)));
          content.append(matches.length ? grid : node('div', 'tf-message', '경기 데이터가 없습니다'));
        }
        body.append(section);
      });
      const select = index => {
        if (isBig) window.lpStatShowTeamFixturesPage(index);
        else { page = index; refresh(index); }
      };
      const controls = isBig ? lpCycleControls('fixtures',bigPage,window.teamFixturesPageCount(),select) : stPageControls(viewPage,2,select);
      if (isBig) controls.append(teamToggle());
      // 같은 페이지를 다시 그릴 때 자동 스크롤 대상과 사용자 위치를 유지한다.
      const previousBody = container.querySelector('.tf-body');
      if (previousBody?.dataset.period === body.dataset.period && previousBody.dataset.oneTeam === body.dataset.oneTeam) {
        previousBody.replaceChildren(...body.children);
        container.replaceChildren(bar, previousBody, controls);
      } else {
        container.replaceChildren(bar, body, controls);
      }
      container.dispatchEvent(new CustomEvent('team-fixtures:rendered',{bubbles:true}));
    });
    requestAnimationFrame(alignCardRows);
  }

  /** 긴 이름과 승부차기가 있어도 점수·날짜 시작선을 맞추고, 커진 내용은 팀별 영역에서 스크롤한다. */
  function alignCardRows() {
    document.querySelectorAll('[data-team-fixtures-panel]').forEach(panel => {
      if (!panel.offsetWidth || panel.closest('#wt-content')) return;
      panel.querySelectorAll('.tf-opponent, .dp-side-name').forEach(label => {
        const isCard = label.classList.contains('tf-opponent');
        const big = !!label.closest('.lp-stat');
        label.style.whiteSpace = '';
        label.classList.remove('tf-name-clamped');
        label.style.fontSize = '';
        label.style.minHeight = '0';
        label.textContent = isLongName('teamName') ? label.dataset.longName : label.dataset.shortName;
        const initialSize = parseFloat(getComputedStyle(label).fontSize);
        // 카드 이름은 지정한 크기로 모두 표시한다. 늘어난 높이는 스크롤 영역이 수용한다.
        if (isCard && !big) { label.style.minHeight = ''; return; }
        /** 팀 헤더가 한 줄 폭 안에 들어가는지 확인한다. */
        const fits = () => {
          const css = getComputedStyle(label);
          // 말줄임된 flex 텍스트는 scrollWidth가 같을 수 있어 실제 글자 폭을 잰다.
          const range = document.createRange();
          range.selectNodeContents(label);
          const rect = label.getBoundingClientRect();
          const scale = rect.width / (label.offsetWidth || 1);
          return range.getBoundingClientRect().width <= rect.width - (parseFloat(css.paddingLeft) + parseFloat(css.paddingRight)) * scale + 1;
        };
        /** 원래 글자 크기부터 다시 측정해 긴 이름·단축명 모두 같은 기준으로 맞춥니다. */
        const shrink = () => {
          for (let size = initialSize; size >= initialSize * 0.8; size -= 0.5) {
            label.style.fontSize = `${size}px`;
            if (fits()) return true;
          }
          return false;
        };
        if (!shrink()) {
          label.style.fontSize = '';
          label.textContent = label.dataset.shortName;
          // 카메라 뷰의 상대팀 이름은 단축명을 줄여도 넘칠 때만 두 줄로 넘긴다.
          if (!shrink() && isCard) label.style.whiteSpace = 'normal';
        }
        label.style.minHeight = '';
      });
      // 카메라 뷰는 경기마다 한 줄이라 다른 경기와 높이를 맞출 필요가 없다.
      for (const selector of panel.closest('.lp-stat') ? [] : ['.tf-opponent', '.tf-score']) {
        const groups = selector === '.tf-score' ? [...panel.querySelectorAll('.tf-grid')] : [panel];
        groups.forEach(group => {
          const cells = [...group.querySelectorAll(selector)];
          cells.forEach(cell => { cell.style.minHeight = ''; });
          const height = Math.max(0, ...cells.map(cell => cell.offsetHeight));
          cells.forEach(cell => { cell.style.minHeight = `${height}px`; });
        });
      }
      // 두 팀의 공간은 같은 높이로 유지하고 넘치는 전체 본문만 한 번 스크롤한다.
      const minimum = Math.max(0, ...[...panel.querySelectorAll('.tf-team')].map(team => {
        const style = getComputedStyle(team);
        const list = team.querySelector('.tf-content')?.firstElementChild;
        // 카메라 뷰의 경기 목록은 남는 높이까지 늘어나 있으므로 목록 높이 대신 줄 높이의 합을 쓴다.
        const listHeight = panel.closest('.lp-stat') && list?.matches('.tf-grid')
          ? [...list.children].reduce((sum, card) => sum + card.offsetHeight, 0) + Math.max(0, list.children.length - 1) * (parseFloat(getComputedStyle(list).rowGap) || 0)
          : list?.offsetHeight || 0;
        return team.querySelector('.dp-side-header').offsetHeight
          + listHeight
          + parseFloat(style.rowGap) + parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
      }));
      panel.style.setProperty('--tf-team-min-height', `${Math.ceil(minimum)}px`);
    });
  }
  document.addEventListener('DOMContentLoaded', () => {
    const widths = new WeakMap();
    const observer = new ResizeObserver(entries => {
      // 높이 보정으로 다시 발생한 알림은 무시해 행 정렬이 반복되지 않게 한다.
      if (entries.some(entry => {
        const changed = widths.get(entry.target) !== entry.contentRect.width;
        widths.set(entry.target, entry.contentRect.width);
        return changed;
      })) requestAnimationFrame(alignCardRows);
    });
    document.querySelectorAll('[data-team-fixtures-panel]').forEach(el => observer.observe(el));
  });

  /** 양 팀을 독립적으로 조회해 한쪽 실패도 표시하며, 경기 초기화 후의 응답은 버립니다. */
  async function refresh(viewPage = page) {
    // 같은 기간의 패널 갱신도 pending으로 묶고, 네트워크 요청 자체는 load에서 팀별로 공유한다.
    // allSettled를 써 한쪽 팀 실패가 다른 팀의 정상 목록까지 숨기지 않도록 한다.
    const seq = sequence;
    const period = periods[viewPage];
    if (pending[period]) return pending[period];
    render();
    const ids = hthGetTeamIds(fixture);
    if (!ids) return;
    const request = Promise.allSettled([load(ids.homeTeamId, period), load(ids.awayTeamId, period)]).then(result => {
      if (sequence !== seq) return;
      dataRows[period] = result;
      loadedAt[period] = Date.now();
      delete pending[period];
      render();
    });
    pending[period] = request;
    return request;
  }
  // 자동 전환이 돌아올 때마다 다시 조회하지 않고 이 시간 동안은 받은 목록을 쓴다.
  const REUSE_MS = 10 * 60 * 1000;
  const loadedAt = {};
  /**
   * 작은 캠을 최근(0) 또는 예정(1) 경기 페이지로 열고, 같은 경기인지 확인한 뒤 데이터를 불러옵니다.
   * @param {boolean} reuse 양 팀 모두 최근에 받은 목록이면 다시 조회하지 않는다(small-panel-cycle.js 자동 전환).
   */
  window.teamFixturesShow = (data, { index = 0, reuse = false } = {}) => {
    if (!hthGetTeamIds(data)) return;
    window.teamFixturesSync(data);
    fixture = data;
    page = index;
    hthSetMode('fixtures');
    const period = periods[index];
    if (reuse && Date.now() - loadedAt[period] < REUSE_MS
      && dataRows[period]?.every(result => result.status === 'fulfilled')) render();
    else refresh();
  };
  /** 작은 캠에서 보고 있는 페이지. */
  window.teamFixturesSmallPage = () => page;
  /** 요청 세대를 바꿔 진행 중 응답을 무효화하고 양 캠의 표시 상태를 비웁니다. */
  window.teamFixturesReset = () => {
    // 실제 요청 취소 대신 세대를 올려 응답 적용 권한을 없앤다. 이전 Promise가 끝나도
    // 새 경기의 pending/dataRows를 지우거나 이전 팀의 카드로 덮지 못한다.
    sequence++;
    fixture = null;
    dataRows = {};
    pending = {};
    page = 0;
    bigPage = 0;
    document.querySelectorAll('[data-team-fixtures-panel]').forEach(el => el.replaceChildren());
  };
  // 경기 목록과 진행 중인 요청은 공유하지만, 같이보기에서 선택한 최근(0) 또는 예정(1) 페이지는 카메라 뷰와 따로 기억한다.
  let watchPage = 0;
  window.watchFixturesEnsure = (data,index) => {
    if (!hthGetTeamIds(data)) return;
    window.teamFixturesSync(data);
    fixture = data;
    watchPage = index;
    return refresh(index);
  };
  /** 큰 캠에서 선택한 페이지를 기록하고 해당 기간의 양 팀 경기 목록을 갱신한다. */
  window.teamFixturesEnsure = (data, index = 0) => {
    if (!hthGetTeamIds(data)) return Promise.resolve();
    window.teamFixturesSync(data);
    fixture = data;
    // 같은 기간에서 팀이나 보기 방식만 바꾸면 이미 받은 목록을 쓴다.
    const reuse = (index !== bigPage || oneTeam !== drawnOneTeam) && drawnPeriod === bigPeriod(index)
      && dataRows[periods[bigPeriod(index)]]?.every(result => result.status === 'fulfilled');
    bigPage = index;
    drawnOneTeam = oneTeam;
    drawnPeriod = bigPeriod(index);
    if (reuse) { render(); return Promise.resolve(); }
    return refresh(drawnPeriod);
  };
  // 카메라 뷰가 마지막으로 연 보기 방식과 기간. 같은 기간이면 다시 조회하지 않는다.
  let drawnOneTeam = oneTeam;
  let drawnPeriod = -1;
  /** 카메라 뷰의 페이지 수. 한 팀씩 보면 두 팀의 최근/예정이 각각 한 페이지다. */
  window.teamFixturesPageCount = () => oneTeam ? 4 : 2;
  // 경기 제거·수동 모드 진입에서도 이전 팀과 진행 중인 요청을 정리한다.
  /** 경기 또는 팀 구성이 바뀌면 패널을 초기화하고, 같은 경기의 갱신 데이터는 유지한다. */
  window.teamFixturesSync = data => {
    if (!fixture) return;
    const old = fixture.matchInfo;
    const current = data?.matchInfo;
    if (!current || ['fixtureId', 'homeTeamId', 'awayTeamId'].some(key => String(old?.[key]) !== String(current[key]))) {
      hthReset();
      return;
    }
    fixture = data;
  };
  document.addEventListener('team-nicknames:change', () => { if (fixture) render(); });
  document.addEventListener('theme:colors-changed', () => { if (fixture) render(); });
  document.addEventListener('settings:change', () => { if (fixture) render(); });
})();
