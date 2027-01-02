/**
 * [업데이트 안내 창]
 * 업데이트 후 처음 접속하면 화면 가운데에 새 기능 요약을 띄운다. 위쪽 탭에서 이전 버전의 요약도 볼 수 있다.
 *
 * 표시 규칙:
 *  1. 처음 본 날부터 7일 동안 접속할 때마다 나온다. 같은 탭에서 새로고침하면 다시 나오지 않는다.
 *  2. '다시 보지 않기'를 체크하면 바로 저장하고 다음 버전이 나올 때까지 띄우지 않는다.
 *  3. OBS 브라우저 소스(방송에 그대로 보임), 분리 창, 자동화 브라우저에서는 띄우지 않는다.
 *  4. 저장이 막힌 브라우저에서는 매번 다시 나오게 되므로 띄우지 않는다.
 *  5. 메뉴 왼쪽 아래의 버튼(#updateNoticeBtn)으로는 위 규칙과 관계없이 언제든 다시 연다.
 *
 * 다음 업데이트 때는 UPDATE_NOTICES 맨 앞에 새 버전을 넣고 맨 뒤의 오래된 버전을 지운다(최근 다섯 버전 유지).
 * 맨 앞의 version이나 revision이 바뀌면 모두에게 새로 나온다. 같은 버전에 새 기능을 추가해 다시 알릴 때만 revision을 올리고,
 * 오타나 표현만 고칠 때는 그대로 둔다. revision은 화면에 표시하지 않으며 새 버전에서는 뺀다. link는 라운지 글 주소이고, 비워 두면 링크를 표시하지 않는다.
 */
const UPDATE_NOTICES = [
  {
    version: '5.0',
    revision: 1,
    link: 'https://game.naver.com/lounge/chzzk/board/detail/8654098',
    items: [
      ['골 애니메이션', '골이 들어가면 점수판 위에 애니메이션이 나옵니다. 프리미어리그 20팀과 도르트문트, 브레멘, 울산은 전용 애니메이션이, 나머지 팀은 공통 애니메이션이 나옵니다. 점수판의 점수를 눌러 여는 메뉴나 설정 > 패널/스탯에서 끌 수 있습니다.'],
      ['같이보기 골 애니메이션', '같이보기에서 점수판을 끈 상태로 골이 들어가면 아래쪽 이벤트 패널에 골 애니메이션이 나옵니다. 점수판을 여러 개 불러왔다면 다른 경기의 골은 타구장 소식에 나옵니다. 패널 전환을 멈췄다면 그 경기의 이벤트를 보고 있을 때만 나옵니다.'],
      ['골 애니메이션 갤러리', '메뉴 왼쪽 아래의 갤러리 버튼으로 팀별 애니메이션을 미리 볼 수 있습니다. 애니메이션이 여러 개인 팀은 \'기본으로 설정\'을 눌러 방송에 나올 것을 고르세요. 이 선택은 사용 중인 브라우저에만 저장됩니다.'],
      ['애니메이션 저장', '갤러리에서 \'파일로 저장\'을 누르면 움짤(WebP)이나 영상(MP4)으로 저장할 수 있습니다.'],
      ['표시 테스트', '테마 탭 맨 위의 \'표시 테스트\'에서 골, VAR, 카드, 교체, 승부차기 등이 점수판과 알림에 어떻게 나오는지 방송 전에 확인할 수 있습니다. 테스트 내용은 방송 화면에도 그대로 나옵니다.'],
      ['한글 이름과 팀 컬러', '선수, 감독, 경기장의 한글 이름을 추가하고, 아랍에미리트 팀의 한글 이름과 팀 컬러를 추가했습니다.']
    ]
  },
  {
    version: '4.1',
    revision: 3,
    link: 'https://game.naver.com/lounge/chzzk/board/detail/8638045',
    items: [
      ['업데이트 내역 모아 보기', '이 창의 위쪽 탭에서 최근 다섯 버전의 업데이트 내용을 볼 수 있습니다. 창을 닫은 뒤에도 메뉴 왼쪽 아래의 업데이트 내역 버튼으로 다시 열 수 있습니다.'],
      ['여러 점수판의 추가시간 조작', '선택하지 않은 점수판의 추가시간도 바로 켜고 수정할 수 있습니다.'],
      ['점수판마다 따로 설정', '점수판이 여러 개일 때 팀 이름과 득점자 풀네임을 점수판마다 따로 켜고 끌 수 있습니다. Shift를 누른 채 ON/OFF를 클릭하면 모든 점수판에 한 번에 적용됩니다.'],
      ['같이보기 미출전 선수', '양 팀 명단이 모두 길면 홈팀부터 차례로 스크롤해 보여 줍니다.'],
      ['같이보기 설정', '설정의 선택 목록이 중계 영상을 가리지 않고 아래쪽 공간에서 열립니다.'],
      ['같이보기 이벤트 순서', '한 페이지에 이벤트를 6개 이상 표시하면 왼쪽 열을 위에서 아래로 채운 뒤 다음 열로 이어집니다.'],
      ['같이보기 타구장 소식', '이벤트가 표시되는 공간을 넓히고, 긴 팀 이름은 여러 줄로 나눠 표시합니다. 그래도 들어가지 않으면 단축명으로 표시합니다.'],
      ['메뉴의 점수판 목록', '팀 이름 풀네임을 켰을 때 긴 이름이 잘리지 않도록 두 팀을 위아래로 나눠 표시합니다. 수동 모드 스위치는 메뉴 맨 아래로 옮겼습니다.'],
      ['경기 패널 숨기기', '카메라 뷰에서 경기 패널의 제목을 누르고 \'경기 패널 표시\'를 끄면 패널 전체를 숨길 수 있습니다. 설정 > 패널/스탯 > 카메라 뷰 패널 표시에서 다시 켤 수 있습니다.'],
      ['상대전적 패널', '경기장 이름이 길거나 대시보드 뷰의 창 높이가 낮아도 한 번에 세 경기씩 볼 수 있도록 표시를 조정했습니다.'],
      ['커스텀 팀 컬러 로직 수정', '팀 컬러를 직접 바꾼 뒤에도 경기 데이터의 팀 컬러가 새로 들어오면 그 팀의 색이 자동으로 바뀝니다.'],
      ['오류 수정', '점수판이 두 줄일 때 이벤트 알림이 작아지던 문제, 점수판 메뉴의 글자를 끌면 점수판이 함께 끌리던 문제, 새 점수판에 시간 자동 표시가 켜져 있던 문제, 같이보기 명단에서 한글 이름의 윗부분이 잘리던 문제, 같이보기 이벤트를 여러 열로 표시할 때 도움·교체 선수 이름이 잘리던 문제, 프리미어리그 점수판의 지그재그 무늬 색이 팀 이름 길이에 따라 달라지던 문제를 수정했습니다.']
    ]
  },
  {
    version: '4.0',
    link: 'https://game.naver.com/lounge/chzzk/board/detail/8636506',
    items: [
      ['점수판 여러 개 띄우기', '동시에 열리는 경기의 점수판을 최대 4개까지 한 화면에 띄울 수 있습니다. 일정 확인 탭에서 경기를 고르고 \'경기 불러오기\' 버튼에 마우스를 잠시 올린 뒤 \'새 점수판\'을 누르세요.'],
      ['타구장 소식 패널', '점수판을 두 개 이상 불러오면 다른 경기의 점수와 이벤트를 볼 수 있습니다.'],
      ['같이보기 개선', '여러 경기의 점수를 함께 표시하고, 같이보기 화면을 유지한 채 다음 경기를 불러올 수 있습니다.'],
      ['패널 자동 전환 개선', '대시보드 뷰의 왼쪽 위 패널도 자동으로 전환됩니다. 한 패널만 계속 보려면 패널 오른쪽 위의 일시정지 버튼을 누르세요.'],
      ['시간 자동 표시', '시계 대신 경기 데이터의 시간을 22\', HT, FT처럼 표시할 수 있습니다. 시계를 더블클릭하면 켤 수 있습니다.'],
      ['사용 안내(About) 검색', 'About 탭 전체에서 원하는 내용을 검색할 수 있습니다.']
    ]
  },
  {
    version: '3.0',
    link: 'https://game.naver.com/lounge/chzzk/board/detail/8620058',
    items: [
      ['같이보기 뷰', '중계 영상을 함께 보며 방송할 때 쓰는 화면입니다. 중계 영상 자리, 선발 라인업, 경기 패널, 캠과 채팅 자리를 한 화면에 배치합니다. 사이드바의 \'같이보기\' 버튼이나 0 키로 열 수 있습니다.'],
      ['점수판 교체 장수 표시', '점수판 팀 이름 바깥쪽에 사용한 교체 장수를 점으로 표시합니다. 점수판의 팀 이름을 클릭하면 켜고 끌 수 있습니다.'],
      ['점수판 테마', 'EFL 트로피 점수판을 추가하고, 프리미어리그 점수판의 무늬를 실제 중계 그래픽처럼 변경했습니다.'],
      ['VAR 퇴장 취소 표시', 'VAR로 퇴장이 취소되면 전용 아이콘과 라벨로 표시합니다.'],
      ['이벤트 구간별 점수', '이벤트 패널의 하프타임, 풀타임 옆에 그 시점의 점수를 함께 표시합니다.']
    ]
  },
  {
    version: '2.7',
    link: 'https://game.naver.com/lounge/chzzk/board/detail/8599774',
    items: [
      ['지난 경기 명단 표시', '공식 라인업 발표 전에도 각 팀의 최근 경기 선발 및 교체 명단을 볼 수 있습니다. 공식 명단이 발표되면 자동으로 전환됩니다.'],
      ['오늘 경기 라인업 직접 작성', '공식 라인업이 제공되지 않으면 \'지난 경기\' 라벨을 클릭해 오늘 경기 라인업을 직접 작성할 수 있습니다.'],
      ['라인업 및 전술판 명단 편집', '선발과 벤치 선수를 드래그해 맞바꾸고, 벤치 선수를 추가하거나 삭제할 수 있습니다.'],
      ['이벤트 선수 이름 이니셜 제거', '이벤트 패널 제목을 클릭한 뒤 이름 풀네임 표기를 끄고 이니셜 제거를 켜면 J. Mateta가 Mateta로 표시됩니다.'],
      ['점수판 개선', 'MLS 점수판의 합계 점수를 지원하고, 승부차기의 성공, 실패, 미시도 상태를 구분하기 쉽게 바꿨습니다.'],
      ['About 페이지 개편', '세로형 메뉴에서 원하는 항목으로 바로 이동할 수 있습니다.']
    ]
  }
];

(function () {
  const STORAGE_KEY = 'obs.updateNotice.v1'; // {version, firstSeen, done}
  const SESSION_KEY = 'obs.updateNotice.shown';
  const { version, revision } = UPDATE_NOTICES[0];
  const LATEST = 'beta-' + version + (revision ? '-r' + revision : '');
  const SHOW_MS = 7 * 24 * 60 * 60 * 1000;

  /** 기록을 저장한다. 저장하지 못하면 false. */
  function save(record) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(record)); return true; } catch { return false; }
  }

  /** 이번 접속에서 안내를 띄울 기록을 돌려준다. 띄우지 않으면 null. */
  function takeRecord() {
    try {
      if (sessionStorage.getItem(SESSION_KEY) === LATEST) return null;
      let record = null;
      try { record = JSON.parse(localStorage.getItem(STORAGE_KEY)); } catch { /* 손상된 기록은 새로 만든다. */ }
      if (record?.version !== LATEST || !Number.isFinite(record.firstSeen)) {
        record = { version: LATEST, firstSeen: Date.now(), done: false };
      }
      if (record.done || Date.now() - record.firstSeen >= SHOW_MS || !save(record)) return null;
      sessionStorage.setItem(SESSION_KEY, LATEST);
      return record;
    } catch { return null; }
  }

  /** 한 버전의 요약 목록과 라운지 글 링크를 만든다. */
  function buildContent({ items, link }) {
    const list = document.createElement('ul');
    list.append(...items.map(([title, text]) => {
      const item = document.createElement('li');
      const strong = document.createElement('strong');
      strong.textContent = title;
      item.append(strong, text);
      return item;
    }));
    if (!link) return [list];
    const anchor = document.createElement('a');
    Object.assign(anchor, { href: link, target: '_blank', rel: 'noopener noreferrer', textContent: '전체 업데이트 내역 보기' });
    return [list, anchor];
  }

  /** 버전 탭을 만들고 최신 버전을 연다. 탭에 초점이 있으면 좌우 방향키와 Home/End로도 바꾼다. */
  function setupTabs(dialog) {
    const body = dialog.querySelector('.update-notice-body');
    const tabs = UPDATE_NOTICES.map(({ version }, index) => {
      const tab = document.createElement('button');
      Object.assign(tab, { type: 'button', id: `updateNoticeTab${index}`, textContent: version });
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-controls', body.id);
      tab.addEventListener('click', () => select(index));
      return tab;
    });
    function select(index) {
      tabs.forEach((tab, i) => {
        tab.setAttribute('aria-selected', String(i === index));
        tab.tabIndex = i === index ? 0 : -1;
      });
      dialog.querySelector('h2').textContent = `베타 ${UPDATE_NOTICES[index].version} 업데이트`;
      body.setAttribute('aria-labelledby', tabs[index].id);
      body.replaceChildren(...buildContent(UPDATE_NOTICES[index]));
      body.scrollTop = 0;
    }
    const tablist = dialog.querySelector('[role="tablist"]');
    tablist.append(...tabs);
    tablist.addEventListener('keydown', event => {
      const now = tabs.indexOf(event.target);
      const next = { ArrowLeft: now - 1, ArrowRight: now + 1, Home: 0, End: tabs.length - 1 }[event.key];
      if (now < 0 || next === undefined) return;
      event.preventDefault();
      const index = (next + tabs.length) % tabs.length;
      select(index);
      tabs[index].focus();
    });
    select(0);
  }

  /**
   * 안내 창을 만들어 띄운다. X, 닫기 버튼, 바깥 클릭, Esc로 닫는다.
   * @param {object} [record] 접속할 때 띄우는 안내의 표시 기록. 메뉴에서 열면 없고 '다시 보지 않기'도 표시하지 않는다.
   */
  function open(record) {
    const dialog = document.createElement('dialog');
    dialog.id = 'updateNotice';
    dialog.className = 'update-notice';
    dialog.setAttribute('aria-labelledby', 'updateNoticeTitle');
    dialog.innerHTML = `<header><h2 id="updateNoticeTitle"></h2><button type="button" class="sp-close-btn" data-notice-close aria-label="닫기"><svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="m5 5 6 6M11 5l-6 6" /></svg></button></header>
      <div class="update-notice-tabs" role="tablist" aria-label="업데이트 버전"></div>
      <div id="updateNoticeBody" class="update-notice-body" role="tabpanel" tabindex="0"></div>
      <footer>${record ? '<label><input type="checkbox"> 다시 보지 않기</label>' : ''}<button type="button" class="update-notice-ok" data-notice-close autofocus>닫기</button></footer>`;
    setupTabs(dialog);
    // 닫는 방법과 관계없이 선택이 남도록 체크할 때 바로 저장한다.
    dialog.querySelector('input')?.addEventListener('change', event => save({ ...record, done: event.target.checked }));
    // 창 안쪽에서 누르기 시작해 바깥에서 놓은 경우에는 닫지 않는다.
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', event => { pressedOutside = event.target === dialog; });
    dialog.addEventListener('click', event => {
      if (event.target.closest('[data-notice-close]') || (event.target === dialog && pressedOutside)) dialog.close();
    });
    dialog.addEventListener('close', () => {
      dialog.remove();
      openBtn?.blur(); // 닫힌 메뉴의 버튼에 초점이 남으면 Space가 시계 대신 이 버튼을 누른다.
    });
    document.body.append(dialog);
    dialog.showModal();
  }

  const openBtn = document.getElementById('updateNoticeBtn');
  openBtn?.addEventListener('click', () => { closeSidebar(); open(); });

  if (window.obsstudio || window.__POPOUT_MODE__ || navigator.webdriver || typeof HTMLDialogElement === 'undefined') return;
  const record = takeRecord();
  if (record) open(record);
})();
