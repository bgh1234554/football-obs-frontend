/**
 * [업데이트 안내 창]
 * 업데이트 후 처음 접속하면 화면 가운데에 새 기능 요약을 띄운다.
 *
 * 표시 규칙:
 *  1. 처음 본 날부터 7일 동안 접속할 때마다 나온다. 같은 탭에서 새로고침하면 다시 나오지 않는다.
 *  2. '다시 보지 않기'를 체크하면 바로 저장하고 이 버전의 안내는 더 띄우지 않는다.
 *  3. OBS 브라우저 소스(방송에 그대로 보임), 분리 창, 자동화 브라우저에서는 띄우지 않는다.
 *  4. 저장이 막힌 브라우저에서는 매번 다시 나오게 되므로 띄우지 않는다.
 *
 * 다음 업데이트 때는 UPDATE_NOTICE만 고친다. version이 바뀌면 모두에게 새로 나온다.
 */
const UPDATE_NOTICE = {
  version: 'beta-4.0',
  title: '베타 4.0 업데이트',
  items: [
    ['점수판 여러 개 띄우기', '동시에 열리는 경기의 점수판을 최대 4개까지 한 화면에 띄울 수 있습니다. 일정 확인 탭에서 경기를 고르고 \'경기 불러오기\' 버튼에 마우스를 잠시 올린 뒤 \'새 점수판\'을 누르세요.'],
    ['타구장 소식 패널', '점수판을 두 개 이상 불러오면 다른 경기의 점수와 이벤트를 볼 수 있습니다.'],
    ['같이보기 개선', '여러 경기의 점수를 함께 표시하고, 같이보기 화면을 유지한 채 다음 경기를 불러올 수 있습니다.'],
    ['패널 자동 전환 개선', '대시보드 뷰의 왼쪽 위 패널도 자동으로 전환됩니다. 한 패널만 계속 보려면 패널 오른쪽 위의 일시정지 버튼을 누르세요.'],
    ['시간 자동 표시', '시계 대신 경기 데이터의 시간을 22\', HT, FT처럼 표시할 수 있습니다. 시계를 더블클릭하면 켤 수 있습니다.'],
    ['사용 안내(About) 검색', 'About 탭 전체에서 원하는 내용을 검색할 수 있습니다.']
  ],
  link: 'https://game.naver.com/lounge/chzzk/board/detail/8636506'
};

(function () {
  const STORAGE_KEY = 'obs.updateNotice.v1'; // {version, firstSeen, done}
  const SESSION_KEY = 'obs.updateNotice.shown';
  const SHOW_MS = 7 * 24 * 60 * 60 * 1000;

  /** 기록을 저장한다. 저장하지 못하면 false. */
  function save(record) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(record)); return true; } catch { return false; }
  }

  /** 이번 접속에서 안내를 띄울 기록을 돌려준다. 띄우지 않으면 null. */
  function takeRecord() {
    try {
      if (sessionStorage.getItem(SESSION_KEY) === UPDATE_NOTICE.version) return null;
      let record = null;
      try { record = JSON.parse(localStorage.getItem(STORAGE_KEY)); } catch { /* 손상된 기록은 새로 만든다. */ }
      if (record?.version !== UPDATE_NOTICE.version || !Number.isFinite(record.firstSeen)) {
        record = { version: UPDATE_NOTICE.version, firstSeen: Date.now(), done: false };
      }
      if (record.done || Date.now() - record.firstSeen >= SHOW_MS || !save(record)) return null;
      sessionStorage.setItem(SESSION_KEY, UPDATE_NOTICE.version);
      return record;
    } catch { return null; }
  }

  /** 안내 창을 만들어 띄운다. X, 닫기 버튼, 바깥 클릭, Esc로 닫는다. */
  function open(record) {
    const dialog = document.createElement('dialog');
    dialog.id = 'updateNotice';
    dialog.className = 'update-notice';
    dialog.setAttribute('aria-labelledby', 'updateNoticeTitle');
    dialog.innerHTML = `<header><h2 id="updateNoticeTitle"></h2><button type="button" class="sp-close-btn" data-notice-close aria-label="닫기"><svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="m5 5 6 6M11 5l-6 6" /></svg></button></header>
      <div class="update-notice-body"><ul></ul><a target="_blank" rel="noopener noreferrer">전체 업데이트 내역 보기</a></div>
      <footer><label><input type="checkbox"> 다시 보지 않기</label><button type="button" class="update-notice-ok" data-notice-close autofocus>닫기</button></footer>`;
    dialog.querySelector('h2').textContent = UPDATE_NOTICE.title;
    dialog.querySelector('a').href = UPDATE_NOTICE.link;
    dialog.querySelector('ul').append(...UPDATE_NOTICE.items.map(([title, text]) => {
      const item = document.createElement('li');
      const strong = document.createElement('strong');
      strong.textContent = title;
      item.append(strong, text);
      return item;
    }));
    // 닫는 방법과 관계없이 선택이 남도록 체크할 때 바로 저장한다.
    dialog.querySelector('input').addEventListener('change', event => save({ ...record, done: event.target.checked }));
    // 창 안쪽에서 누르기 시작해 바깥에서 놓은 경우에는 닫지 않는다.
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', event => { pressedOutside = event.target === dialog; });
    dialog.addEventListener('click', event => {
      if (event.target.closest('[data-notice-close]') || (event.target === dialog && pressedOutside)) dialog.close();
    });
    dialog.addEventListener('close', () => dialog.remove());
    document.body.append(dialog);
    dialog.showModal();
  }

  if (window.obsstudio || window.__POPOUT_MODE__ || navigator.webdriver || typeof HTMLDialogElement === 'undefined') return;
  const record = takeRecord();
  if (record) open(record);
})();
