/**
 * [FSM 점수판: 리그별 표시와 빠른 조작]
 * 공통 state를 리그별 FSM DOM/CSS에 반영하고 점수·합계·승부차기·득점 메모·배율의 조작 UI를 연결한다.
 * LEAGUE_THEME_MAP은 경기 리그와 테마의 연결이며, 실제 레이아웃/색상 규칙은 각 테마 CSS와 함께 동작한다.
 *
 * 처리 흐름:
 *  1. 선택 테마와 경기 연결 정보를 확인해 텍스트·로고·색상과 테마별 표시 상태를 맞춘다.
 *  2. 합계/승부차기 표시와 빠른 조작 버튼을 현재 state에 동기화한다.
 *  3. 득점 메모의 실제 크기와 글꼴을 기준으로 배치를 조정하고 점수판 배율을 적용한다.
 *  4. 사용자 조작은 공통 state를 변경한 뒤 기존 렌더/저장 경로로 전달한다.
 *  5. 웹폰트가 준비되면 같은 프레임의 요청을 합쳐 실제 글꼴 기준으로 다시 렌더한다.
 *
 * 팀 색상 원본과 화면의 크로마/대비 보정은 구분한다. 자동 로고 보정은 LogoTrim 등 공통 모듈에 맡기며,
 * 배율 조작 중 메뉴 좌표는 화면 기준으로 보정해 조작 대상이 커진 점수판과 함께 이동하지 않게 한다.
 */
/**
 * 점수판과 그 점수판의 시계 편집기에 테마 키를 붙인다. 테마 CSS는 모든 규칙이
 * `:where([data-fsm-theme="키"])` 범위로 쓰여 있어(Iter 12, 점수판마다 다른 테마) 이 속성이 있어야 적용된다.
 * 시계 편집기는 점수판 밖(스테이지)에 있으므로 같은 값을 따로 붙인다.
 * @param {HTMLElement|null} board 점수판 요소.
 * @param {string} theme 테마 키.
 */
function setFsmBoardThemeAttr(board, theme) {
  if (!board) return;
  board.dataset.fsmTheme = theme;
  const editor = board.parentElement?.querySelector(':scope > .clock-editor');
  if (editor) editor.dataset.fsmTheme = theme;
}
// 점수판 요소 이름(data-fsm-part) 목록. 1번 점수판에서는 요소 ID와 같다.
const FSM_BOARD_PART_IDS = new Set(Array.from(document.querySelectorAll('[data-fsm-part]'), node => node.dataset.fsmPart));
const fsmPartSelectorCache = new Map();
/**
 * 지금 다루는 점수판(board-registry.js currentBoard) 안에서 selector에 맞는 노드를 찾는다.
 * selector의 점수판 ID(#homeColor 등)는 [data-fsm-part]로 바꿔 ID가 없는 점수판에서도 같은 요소를 찾는다.
 * @param {string} selector CSS 선택자
 * @returns {Element[]}
 */
function fsmQueryAll(selector) {
  let scoped = fsmPartSelectorCache.get(selector);
  if (!scoped) {
    scoped = selector.replace(/#([\w-]+)/g, (match, id) => FSM_BOARD_PART_IDS.has(id) ? `[data-fsm-part="${id}"]` : match);
    fsmPartSelectorCache.set(selector, scoped);
  }
  const root = currentBoard()?.root;
  return Array.from(root ? root.querySelectorAll(scoped) : document.querySelectorAll(selector));
}
/**
 * 점수판 요소를 찾는다. 설정 미리보기 iframe처럼 다른 문서면 그 문서의 ID로 찾는다.
 * @param {Document} doc 대상 문서
 * @param {string} part 점수판 요소 이름(ID)
 */
function fsmDocPart(doc, part) {
  return doc === document ? currentBoardPart(part) : doc.getElementById(part);
}
/** 문서의 점수판 요소. 메인 문서면 지금 다루는 점수판이다. */
function fsmDocBoard(doc) {
  return doc === document ? currentFsmBoard() : doc.querySelector('.fsm-board');
}
/** selector에 맞는 노드(index를 주면 그 하나만)에 인라인 스타일 객체를 적용한다. */
function setFsmStyle(selector, styles, index) {
  const nodes = fsmQueryAll(selector);
  (index == null ? Array.from(nodes) : [nodes[index]]).filter(Boolean).forEach(node => Object.assign(node.style, styles));
}
/** selector에 맞는 모든 노드의 텍스트를 바꾼다. null/undefined는 빈 문자열. */
function setFsmText(selector, value) {
  fsmQueryAll(selector).forEach(node => {
    const text = String(value ?? '');
    if (node.textContent !== text) node.textContent = text;
  });
}
/** selector에 맞는 모든 노드의 속성을 설정한다. 값이 비어 있으면 속성을 제거한다. */
function setFsmAttr(selector, name, value) {
  fsmQueryAll(selector).forEach(node => {
    if (value) node.setAttribute(name, value); else node.removeAttribute(name);
  });
}
const LEAGUE_THEME_MAP = {
  39:  { theme: 'pl',      logoUrl: 'https://indvel.github.io/utils/fsm/logos/EPL/premierleague-1536x1536.png', type: 'club' },
  40: { theme: 'eflchampionship', logoUrl: null, type: 'club' },
  41: { theme: 'eflleagueone', logoUrl: null, type: 'club' },
  42: { theme: 'eflleaguetwo', logoUrl: null, type: 'club' },
  43: { theme: 'nationalleague', logoUrl: null, type: 'club' },
  50: { theme: 'nationalleague', logoUrl: null, type: 'club' },
  51: { theme: 'nationalleague', logoUrl: null, type: 'club' },
  984: { theme: 'nationalleague', logoUrl: null, type: 'club' },
  985: { theme: 'nationalleague', logoUrl: null, type: 'club' },
  45:  { theme: 'facup', logoUrl: "https://indvel.github.io/utils/fsm/logos/Cups/emirates-fa-cup-logo-trophy.svg", type: 'club' }, // FA컵
  48:  { theme: 'carabao', logoUrl: "https://indvel.github.io/utils/fsm/logos/Cups/EFL_Carabao_Cup_without_back.svg", type: 'club' }, // EFL컵(카라바오컵)
  46:  { theme: 'efltrophy', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/EFLTrophyScoreboard.png', type: 'club' }, // EFL 트로피(저지 마이크스 트로피) - 대회 로고에서 스폰서 부분만 자른 점수판용 이미지
  135: { theme: 'seriea',  logoUrl: 'https://indvel.github.io/utils/fsm/logos/SerieA/Serie_A_symbol_stroke.svg', type: 'club' },
  136: { theme: 'serieb', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/SerieB.svg', type: 'club' },
  137: { theme: 'coppaitalia', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/CoppaItalia.svg', type: 'club' },
  547: { theme: 'supercoppaitaliana', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/SupercoppaItalianaScoreboard.svg', type: 'club' },
  140: { theme: 'laliga', logoUrl: 'https://indvel.github.io/utils/fsm/logos/Laliga/LL_RGB_white.png', type: 'club' }, // 라리가
  141: { theme: 'laliga2', logoUrl: 'https://indvel.github.io/utils/fsm/logos/Laliga/LL_RGB_white.png', type: 'club' }, // 라리가 2
  143:  { theme: 'cdr', logoUrl: "https://indvel.github.io/utils/fsm/logos/Cups/Copa_del_Rey_logo_(2021)_white.svg", type: 'club' }, // 코파 델 레이
  78: { theme: 'bundes', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/Bundesliga.svg', type: 'club' }, // 분데스리가
  80: { theme: 'thirdliga', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/3.LigaWhite.svg', type: 'club' },
  79: { theme: 'bundes2', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/Bundesliga2.svg', type: 'club' }, // 분데스리가 2
  81:  { theme: 'dfb', logoUrl: "https://indvel.github.io/utils/fsm/logos/Cups/dfb-pokal-logo.svg", type: 'club' }, // DFB 포칼
  61:  { theme: 'ligue1',  logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/Ligue1White.svg', type: 'club' },
  62:  { theme: 'ligue2',  logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/Ligue2Black.svg', type: 'club' },  // 프랑스 리그2 — 추후 logoUrl에 전용 로고 URL 지정
  66: { theme: 'coupedefrance', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/CoupeDeFrance.svg', type: 'club' },
  94: { theme: 'ligaportugal', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/PrimeiraLiga.png', type: 'club' },
  88: { theme: 'eredivisie', logoUrl: null, type: 'club' },
  89: { theme: 'eredivisie', logoUrl: null, type: 'club' }, //eerste divisie
  144: { theme: 'belgian', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/BelgianProLeague.svg', type: 'club' },
  203: { theme: 'superlig', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/TurkishSuperLig.svg', type: 'club' },
  204: { theme: 'tff1lig', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/TFF1Lig.svg', type: 'club' },
  206: { theme: 'turkishcup', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/TurkishCup.svg', type: 'club' },
  235: { theme: 'rpl', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/RPL.svg', type: 'club' },  // Russian Premier League - API logo
  286: { theme: 'serbia', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/SerbianSuperliga.svg', type: 'club' },  // 세르비아 수페르리가
  236: { theme: 'fnl', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/RussianFirstLeague.svg', type: 'club' },
  1025: { theme: 'fnl2a', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/RussianSecondLeagueA.svg', type: 'club' },
  1026: { theme: 'fnl2a', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/RussianSecondLeagueA.svg', type: 'club' },
  651: { theme: 'fnl2b', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/RussianSecondLeagueB.svg', type: 'club' },
  652: { theme: 'fnl2b', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/RussianSecondLeagueB.svg', type: 'club' },
  650: { theme: 'fnl2b', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/RussianSecondLeagueB.svg', type: 'club' },
  653: { theme: 'fnl2b', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/RussianSecondLeagueB.svg', type: 'club' },
  237: { theme: 'russiancup', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/KubokRossii.png', type: 'club' },
  197: { theme: 'greecesuperleague', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/GreeceSuperLeague.svg', type: 'club' },
  345: { theme: 'czech', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/CzechFirstLeagueTransparent.svg', type: 'club' },
  106: { theme: 'ekstraklasa', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/Ekstraklasa.svg', type: 'club' },
  103: { theme: 'eliteserien', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/Eliteserien.svg', type: 'club' },
  119: { theme: 'danish', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/DanishSuperliga.svg', type: 'club' },
  318: { theme: 'cypriotfirstdivision', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/CypriotFirstDivision.svg', type: 'club' },
  207: { theme: 'swisssuperleague', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/SwissSuperLeague.svg', type: 'club' },
  179: { theme: 'spfl', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/ScottishPremiership.svg', type: 'club' },
  180: { theme: 'spfl', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/ScottishPremiership.svg', type: 'club' },
  183: { theme: 'spfl', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/ScottishPremiership.svg', type: 'club' },
  184: { theme: 'spfl', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/ScottishPremiership.svg', type: 'club' },
  181: { theme: 'scottishcup', logoUrl: null, type: 'club' },
  185: { theme: 'scottishcup', logoUrl: null, type: 'club' },
  113: { theme: 'allsvenskan', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/Allsvenskan.svg', type: 'club' },
  283: { theme: 'romanian', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/RomaniaLigaICup.svg', type: 'club' },
  333: { theme: 'ukrainian', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/UkrainianPremierLeague.svg', type: 'club' },
  334: { theme: 'ukrainianfirst', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/UkrainianFirstLeague.png', type: 'club' },
  336: { theme: 'ukrainianfirst', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/UkrainianFirstLeague.png', type: 'club' },
  419: { theme: 'azerbaijan', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/AzerbaijanPremierLeague.svg', type: 'club' },
  342: { theme: 'armenian', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/ArmenianPremierLeague.svg', type: 'club' },
  327: { theme: 'erovnuli', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/ErovnuliLiga.svg', type: 'club' },
  389: { theme: 'kazakh', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/KazakhPremierLEague.svg', type: 'club' },
  116: { theme: 'belarus', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/BelarusianPremierLeague.svg', type: 'club' },
  2:   { theme: 'cl',      logoUrl: null, type: 'club' },  // UEFA 챔피언스리그
  3:   { theme: 'uel',     logoUrl: null, type: 'club' },  // UEFA 유로파리그
  848: { theme: 'uecl',    logoUrl: null, type: 'club' },  // UEFA 컨퍼런스 리그
  17:  { theme: 'acle',    logoUrl: null, type: 'club' },  // AFC 챔피언스리그 엘리트
  18:  { theme: 'acl2',   logoUrl: null, type: 'club' },  // AFC 챔피언스리그 2
  1132: { theme: 'acgl', logoUrl: null, type: 'club' },  // AFC 챌린지 리그
  536: { theme: 'cnl', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/ConcacafNationsLeagueCup.svg', type: 'national' },
  5:   { theme: 'unl',     logoUrl: null, type: 'national' },  // UEFA 네이션스리그
  4:   { theme: 'er24',    logoUrl: null, type: 'national' },  // UEFA 유로 2024
  856: { theme: 'concacafcaribbean', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/ConcacafCaribbeanCup.svg', type: 'club' },
  1028: { theme: 'concacafcentral', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/ConcacafCentralAmericanCup.svg', type: 'club' },
  16: { theme: 'concacafcc', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/ConcacafChampionsCupCrop.svg', type: 'club' },
  12: { theme: 'cafcl', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/CafChampionsLeague.svg', type: 'club' },
  20: { theme: 'cafcc', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/CafConfederationCup.png', type: 'club' },
  541: { theme: 'recopa', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/RecopaSudamericana.png', type: 'club' },
  11: { theme: 'sudamericana', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/CopaSudamericana.svg', type: 'club' },
  13: { theme: 'libertadores', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/CopaLibertadores.svg', type: 'club' },
  15: { theme: 'cwc', logoUrl: "https://indvel.github.io/utils/fsm/logos/Cups/2025FIFACWC.svg", type: 'club' }, // FIFA 클럽 월드컵
  188: { theme: 'aleague', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/ALeagueMen.svg', type: 'club' },
  169: { theme: 'chinesesuperleague', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/ChineseSuperLeague.svg', type: 'club' },
  71: { theme: 'brazilseriea', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/BrazilSerieA.svg', type: 'club' },
  504: { theme: 'saudikingscup', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/SaudiKingsCup.png', type: 'club' },
  368: { theme: 'singapore', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/SingaporePremierLeagueWhite.svg', type: 'club' },
  307: { theme: 'saudi', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/SaudiProLeague.svg', type: 'club' },
  369: { theme: 'uzbek', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/UzbekSuperLeague.svg', type: 'club' },
  292: { theme: 'kleague', logoUrl: null, type: 'club' },  // K리그 1
  293: { theme: 'kleague', logoUrl: null, type: 'club' },  // K리그 2
  294: { theme: 'korcup', logoUrl: "https://indvel.github.io/utils/fsm/logos/Cups/Korea_Cup_Logo.svg", type: 'club' },  // 코리아컵
  295: { theme: 'kleague', logoUrl: null, type: 'club' },  // K3리그
  100: { theme: 'jleague', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/JLeague.svg', type: 'club' },
  99: { theme: 'jleague', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/JLeague.svg', type: 'club' },
  98: { theme: 'jleague', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/JLeague.svg', type: 'club' },
  253: { theme: 'mls', logoUrl: null, type: 'club' },
  772: { theme: 'mls', logoUrl: null, type: 'club' }, // 리그스컵
  262: { theme: 'ligamx', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/LigaMX.svg', type: 'club' },
  1166:{ theme: 'cwc25',   logoUrl: 'https://indvel.github.io/utils/fsm/logos/Cups/2025FIFACWC.svg', type: 'club' },
  1168: { theme: 'fifaintercontinental', logoUrl: 'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/FIFAIntercontinentalCup.png', type: 'club' },
  1:   { theme: 'wc26', logoUrl: 'https://indvel.github.io/utils/fsm/logos/Cups/2026FIFAWorldCup_white.svg', type: 'national' }
  // 리그 추가 시 여기에만 한 줄 추가
};
const FSM_FALLBACK_THEME = 'default';  // 친선경기 포함 매핑 없는 모든 리그
const FSM_FALLBACK_TYPE = 'club';
const FSM_THEMES = Object.freeze({
  default: '기본',
  //잉글랜드
  pl: '프리미어 리그', eflchampionship: 'EFL 챔피언십', eflleagueone: 'EFL 리그 원', eflleaguetwo: 'EFL 리그 투', nationalleague: '내셔널리그', facup: 'FA 컵', carabao: 'EFL 컵', efltrophy: 'EFL 트로피',
  //UEFA 계수 2,3위
  seriea: '세리에 A', serieb: '세리에 B', coppaitalia: '코파 이탈리아', supercoppaitaliana: '수페르코파 이탈리아나', laliga: '라리가', laliga2: '세군다 디비시온', cdr: '코파 델 레이',
  //UEFA 계수 4,5위
  bundes: '분데스리가', bundes2: '2. 분데스리가', thirdliga: '3. 리가', dfb: 'DFB-포칼', ligue1: '리그 1', ligue2: '리그 2', coupedefrance: '쿠프 드 프랑스',
  //UEFA 계수 6~9위
  ligaportugal: '프리메이라리가', eredivisie: '에레디비시', belgian: '벨기에 프로 리그', superlig: '튀르키예 쉬페르리그', tff1lig: 'TFF 1. 리그', turkishcup: '튀르키예 쿠파스',
  //러시아
  rpl: '러시아 프리미어 리그', fnl: '러시아 퍼스트 리그', fnl2a: '러시아 세컨드리그 A', fnl2b: '러시아 세컨드리그 B', russiancup: '러시아 컵',
  //기타 유럽 리그 (가능하면 UEFA 남자 국가 계수 순)
  greecesuperleague: '그리스 슈퍼리그', czech: '체코 퍼스트 리그', ekstraklasa: '엑스트라클라사', eliteserien: '엘리트세리엔',
  danish: '덴마크 수페르리가', cypriotfirstdivision: '키프로스 퍼스트 디비전', swisssuperleague: '스위스 슈퍼리그',
  spfl: 'SPFL', scottishcup: '스코티시 컵', allsvenskan: '알스벤스칸', ukrainian: '우크라이나 프리미어 리그', ukrainianfirst: '우크라이나 퍼스트 리그',
  romanian: '루마니아 리가 I', serbia: '세르비아 수페르리가', azerbaijan: '아제르바이잔 프리미어 리그', armenian: '아르메니아 프리미어 리그',
  erovnuli: '에로브눌리리가', kazakh: '카자흐스탄 프리미어 리그', belarus: '벨라루스 프리미어 리그',
  //유럽 대항전
  cl: 'UEFA 챔피언스 리그',  uel: 'UEFA 유로파 리그', uecl: 'UEFA 컨퍼런스 리그', unl: 'UEFA 네이션스리그', er24: '유로',
  //아시아 리그
  kleague: 'K리그', korcup: '코리아컵', saudi: '사우디 프로 리그', saudikingscup: '사우디 국왕컵', jleague: 'J리그',
  aleague: 'A리그 남자부', chinesesuperleague: '중국 슈퍼리그', uzbek: '우즈베키스탄 슈퍼 리그',  singapore: '싱가포르 프리미어리그', 
  //아시아 대항전
  acle: 'AFC 챔피언스리그 엘리트', acl2: 'AFC 챔피언스리그 2', acgl: 'AFC 챌린지 리그',
  //북중미
  mls: 'MLS', ligamx: '리가 MX', concacafcc: 'CONCACAF 챔피언스 컵', concacafcentral: 'CONCACAF 중앙아메리카 컵', concacafcaribbean: 'CONCACAF 캐리비안컵', cnl: 'CONCACAF 네이션스리그',
  //남미
  brazilseriea: '브라질 세리 A', libertadores: '코파 리베르타도레스', sudamericana: '코파 수다메리카나', recopa: '레코파 수다메리카나',
  //아프리카
  cafcl: 'CAF 챔피언스리그', cafcc: 'CAF 컨페더레이션 컵',
  //오세아니아 + 세계
  wc26: '월드컵', fifaintercontinental: 'FIFA 인터컨티넨탈 컵', cwc: 'FIFA 클럽 월드컵'
});

// 기존 컵 테마와 홈·원정 합산 승강 플레이오프가 있는 리그만 허용한다.
// 리그별 확인 근거와 시즌 예외는 about.md의 합계 점수 안내를 참고한다.
const FSM_AGGREGATE_THEMES = Object.freeze([
  'cypriotfirstdivision', 'default', 'cl', 'uel', 'uecl', 'acle', 'acl2', 'acgl', 'russiancup', 'tff1lig', 'turkishcup',
  'allsvenskan', 'scottishcup', 'spfl', 'eflchampionship', 'eflleagueone', 'eflleaguetwo', 'nationalleague', 'laliga2',
  'bundes', 'bundes2', 'eliteserien', 'ligue1', 'mls', 'ligamx', 'ligue2', 'serieb', 'greecesuperleague', 'swisssuperleague', 'ligaportugal', 'eredivisie',
  'rpl', 'erovnuli', 'serbia', 'kazakh', 'azerbaijan', 'fnl', 'fnl2a', 'czech', 'romanian', 'belarus', 'kleague', 'jleague', 'unl', 'cnl', 'thirdliga', 'aleague', 'uzbek', 'ukrainian', 'ukrainianfirst', 'saudi', 'singapore', 'chinesesuperleague', 'saudikingscup', 'brazilseriea',
  'libertadores', 'sudamericana', 'recopa', 'cafcl', 'cafcc', 'concacafcc', 'concacafcentral', 'concacafcaribbean', 'facup', 'carabao', 'seriea', 'coppaitalia', 'coupedefrance', 'cdr', 'korcup'
  // DFB-포칼은 단판 경기라 합계 점수를 쓰지 않는다(체크해도 표시하지 않음).
]);

// 점수·합계 칸과 겹치는 폭을 팀명 영역에서 제외하는 테마이다.
const FSM_SCORE_OVERLAP_THEMES = Object.freeze([
  'russiancup', 'romanian', 'serieb', 'danish', 'ekstraklasa', 'czech',
  'seriea', 'superlig', 'tff1lig', 'turkishcup', 'belgian', 'armenian',
  'cnl', 'thirdliga', 'aleague', 'uzbek', 'ukrainian', 'ukrainianfirst', 'saudi',
  'singapore', 'chinesesuperleague', 'saudikingscup', 'brazilseriea', 'ligaportugal', 'rpl',
  'erovnuli', 'serbia', 'kazakh', 'azerbaijan', 'wc26', 'cypriotfirstdivision',
  'eliteserien', 'ligue1', 'ligamx', 'ligue2', 'greecesuperleague', 'swisssuperleague',
  'fnl', 'fnl2a', 'fnl2b', 'nationalleague', 'allsvenskan', 'scottishcup',
  'spfl', 'eflchampionship', 'eflleagueone', 'eflleaguetwo', 'libertadores', 'sudamericana',
  'recopa', 'cafcl', 'cafcc', 'concacafcc', 'concacafcentral', 'concacafcaribbean',
  'coppaitalia', 'supercoppaitaliana', 'coupedefrance', 'dfb'
]);

// 점수 칸 바깥에 8px 팀컬러 칩을 더 확보하는 테마이다.
const FSM_NAME_CHIP_8PX_THEMES = Object.freeze([
  'allsvenskan', 'rpl', 'erovnuli', 'serbia', 'kazakh', 'belgian',
  'coupedefrance', 'brazilseriea', 'concacafcc', 'concacafcentral', 'concacafcaribbean'
]);

// 팀명 영역에서 7px 팀컬러 폭을 더 제외한다.
const FSM_NAME_CHIP_7PX_THEMES = Object.freeze([
  'cnl', 'thirdliga', 'azerbaijan'
]);

// 원형 로고 배경을 사용하는 테마이다.
const FSM_ROUND_LOGO_THEMES = Object.freeze([
  'carabao', 'efltrophy', 'fifaintercontinental'
]);

// 곡선 팀컬러 도형을 별도로 계산하는 테마이다.
const FSM_CURVED_COLOR_THEMES = Object.freeze([
  'cnl', 'thirdliga', 'uzbek', 'ukrainian'
]);

// 팀컬러 외곽선을 추가하지 않는 테마이다.
const FSM_NO_COLOR_EDGE_THEMES = Object.freeze([
  'bundes', 'bundes2', 'serieb', 'laliga', 'laliga2', 'ligamx',
  'brazilseriea', 'russiancup', 'romanian', 'danish', 'pl', 'jleague',
  'belarus', 'fnl', 'fnl2a', 'fnl2b', 'nationalleague', 'scottishcup',
  'spfl', 'eflchampionship', 'eflleagueone', 'eflleaguetwo', 'saudi', 'singapore',
  'chinesesuperleague', 'wc26', 'uel', 'uecl', 'eredivisie', 'mls'
]);

// 상단 팀컬러 띠와 해당 배경 처리를 함께 사용하는 테마이다.
const FSM_TOP_COLOR_STRIP_THEMES = Object.freeze([
  'czech', 'ekstraklasa'
]);

// 세로 팀컬러 칩의 외곽선과 단색 배경을 함께 사용하는 테마이다.
const FSM_COLOR_CHIP_THEMES = Object.freeze([
  'allsvenskan', 'rpl', 'erovnuli', 'serbia', 'kazakh', 'azerbaijan',
  'belgian', 'concacafcc', 'concacafcentral', 'concacafcaribbean', 'armenian', 'cnl', 'thirdliga',
  'uzbek', 'ukrainian', 'ukrainianfirst', 'ligaportugal', 'coupedefrance'
]);

// 팀 카드 전체를 기본 팀컬러로 채우는 테마이다.
const FSM_SOLID_TEAM_BACKGROUND_THEMES = Object.freeze([
  'jleague', 'belarus', 'fnl', 'fnl2a', 'fnl2b', 'nationalleague',
  'scottishcup', 'spfl', 'eflchampionship', 'eflleagueone', 'eflleaguetwo', 'saudi',
  'singapore', 'chinesesuperleague'
]);

// 팀컬러 띠를 두 색의 세로 그라데이션으로 채웁니다.
const FSM_GRADIENT_COLOR_THEMES = Object.freeze(['laliga', 'laliga2', 'ligamx', 'brazilseriea', 'serieb']);

/** 테마 선택 목록을 초기화하고 선택 변경을 저장 상태와 점수판에 반영한다. */
function initFsmThemeSelect() {
  const select = document.getElementById('fsmThemeSelect');
  if (!select) return;
  if (!Object.hasOwn(FSM_THEMES, state.fsmTheme)) state.fsmTheme = 'auto';
  select.replaceChildren(...Object.entries({auto: '경기에 맞춰 자동', ...FSM_THEMES})
    .map(([value, label]) => new Option(label, value)));
  select.value = state.fsmTheme;
  select.addEventListener('change', () => {
    stopFsmThemeTour({ restore: false });
    state.fsmTheme = select.value;
    window.autoApplyTemplateByLeagueId(state.leagueId, state.leagueLogoUrl);
    render();
    persist();
  });
}
/**
 * 사용 가능한 테마를 순환 선택하고 전환 완료 후 선택한 테마를 안내한다.
 * @param {number} direction 이전 테마는 -1, 다음 테마는 1이다.
 */
function cycleFsmTheme(direction) {
  const select = document.getElementById('fsmThemeSelect');
  const options = Array.from(select?.options || []).filter(option => !option.disabled);
  if (!options.length) return;
  const index = options.findIndex(option => option.value === state.fsmTheme);
  const next = options[((index < 0 ? 0 : index) + direction + options.length) % options.length];
  select.value = next.value;
  select.dispatchEvent(new Event('change'));
  const notify = () => {
    if (state.fsmTheme === next.value) showToast(`점수판 변경: ${next.textContent}`);
  };
  const link = pendingThemeLink;
  if (link) {
    link.addEventListener('fsm-theme-applied', () => {
      if (oldlink === link) notify();
    }, { once: true });
  } else {
    notify();
  }
}
/** 점수판 둘러보기: 전환 효과가 끝난 뒤 한 테마를 보여 주는 시간(ms). */
const FSM_THEME_TOUR_HOLD_MS = 1000;
/** 테마 전환 효과 시간(ms). css의 --fsm-transition-duration(.9s)과 같다. */
const FSM_THEME_TOUR_TRANSITION_MS = 750;
let fsmThemeTour = null;

/**
 * 모든 점수판 테마를 목록 순서대로 하나씩 보여 주고 원래 선택으로 돌아온다.
 * 저장된 테마 선택(state.fsmTheme)은 바꾸지 않고 화면에만 적용하므로, 중간에 새로고침해도 설정은 그대로다.
 */
function startFsmThemeTour() {
  if (fsmThemeTour) return;
  const button = document.getElementById('fsmThemeTourBtn');
  const themes = Object.keys(FSM_THEMES);
  fsmThemeTour = { index: -1, timer: null };
  button?.setAttribute('aria-pressed', 'true');
  const next = () => {
    if (!fsmThemeTour) return;
    fsmThemeTour.index++;
    if (fsmThemeTour.index >= themes.length) { stopFsmThemeTour(); return; }
    const theme = themes[fsmThemeTour.index];
    // 버튼에는 진행 순서만 두고, 점수판 이름은 Shift+[ / ] 순환과 같은 아래쪽 알림으로 보여 준다(긴 이름이 버튼을 넘치지 않게).
    if (button) button.textContent = `${fsmThemeTour.index + 1}/${themes.length} · 멈추기`;
    showToast(`점수판 둘러보기: ${FSM_THEMES[theme]}`);
    const entry = Object.values(LEAGUE_THEME_MAP).find(item => item.theme === theme);
    _currentType = entry ? entry.type : FSM_FALLBACK_TYPE;
    applyTheme(theme, entry?.logoUrl || state.leagueLogoUrl || null);
    render();
    // CSS 로딩이 끝나고 전환 효과까지 마친 뒤 2초 보여 준다.
    const waitLoaded = () => {
      if (!fsmThemeTour) return;
      if (pendingThemeLink) { fsmThemeTour.timer = setTimeout(waitLoaded, 50); return; }
      fsmThemeTour.timer = setTimeout(next, FSM_THEME_TOUR_TRANSITION_MS + FSM_THEME_TOUR_HOLD_MS);
    };
    waitLoaded();
  };
  next();
}

/**
 * 둘러보기를 멈춘다. restore가 true면 원래 선택(자동/수동 테마)으로 되돌리고,
 * 사용자가 둘러보기 중 직접 테마를 고른 경우에는 그 선택을 그대로 둔다.
 */
function stopFsmThemeTour({ restore = true } = {}) {
  if (!fsmThemeTour) return;
  clearTimeout(fsmThemeTour.timer);
  fsmThemeTour = null;
  const button = document.getElementById('fsmThemeTourBtn');
  if (button) { button.textContent = '점수판 둘러보기'; button.setAttribute('aria-pressed', 'false'); }
  if (restore) { window.autoApplyTemplateByLeagueId(state.leagueId, state.leagueLogoUrl); render(); }
}

/** 둘러보기 버튼과 단축키(기본 Shift+\)가 함께 쓰는 토글. 진행 중이면 멈추고 원래 점수판으로 돌아온다. */
function toggleFsmThemeTour() {
  if (fsmThemeTour) stopFsmThemeTour(); else startFsmThemeTour();
}

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('fsmThemeTourBtn')?.addEventListener('click', toggleFsmThemeTour);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && fsmThemeTour) stopFsmThemeTour();
  });
});

/**
 * 테마 CSS 사이의 기반 파일 관계. 키 파일은 값 파일의 규칙 위에 자기 규칙을 덧씌운다.
 * 예전에는 테마 CSS 첫 줄의 @import로 불러왔지만, 점수판마다 다른 테마를 함께 띄우면(Iter 12)
 * 한 link 안에 들어간 기반 규칙 사본이 다른 테마 link의 덧씌운 규칙보다 뒤에 놓여 그 테마를 덮었다.
 * 그래서 기반 파일도 link 하나로만 붙이고, 기반 파일 link를 그 위에 덧씌우는 파일보다 앞에 둔다.
 * 점수판 하나일 때의 적용 순서(기반 규칙 -> 자기 규칙)는 예전 @import와 같다.
 * 새 테마가 다른 테마 CSS를 기반으로 쓰면 여기에 추가하고, 기반 파일의 :where() 목록에 새 테마 키를 넣는다.
 */
const FSM_THEME_CSS_BASES = Object.freeze({
  'result_style_ACGL.css': 'result_style_ACL2.css',
  'result_style_ALEAGUE.css': 'result_style_LIGUE1.css',
  'result_style_ALLSVENSKAN.css': 'result_style_LIGUE1.css',
  'result_style_AZERBAIJAN.css': 'result_style_CNL.css',
  'result_style_BRAZIL_SERIE_A.css': 'result_style_SAUDI_KINGS_CUP.css',
  'result_style_CHINESE_SUPER_LEAGUE.css': 'result_style_LIGUE1.css',
  'result_style_COPPA_ITALIA.css': 'result_style_SERIEA.css',
  'result_style_COUPE_DE_FRANCE.css': 'result_style_LIGUE1.css',
  'result_style_EFL_TROPHY.css': 'result_style_CARABAO.css',
  'result_style_EROVNULI.css': 'result_style_RPL.css',
  'result_style_FIFA_INTERCONTINENTAL.css': 'result_style_CARABAO.css',
  'result_style_KAZAKH.css': 'result_style_RPL.css',
  'result_style_LIGAMX.css': 'result_style_LIGUE1.css',
  'result_style_SAUDI.css': 'result_style_LIGUE1.css',
  'result_style_SAUDI_KINGS_CUP.css': 'result_style_LIGUE1.css',
  'result_style_SERBIA.css': 'result_style_RPL.css',
  'result_style_SERIEB.css': 'result_style_SERIEA.css',
  'result_style_SINGAPORE.css': 'result_style_SAUDI.css',
  'result_style_SUPERCOPPA_ITALIANA.css': 'result_style_COPPA_ITALIA.css',
  'result_style_THIRDLIGA.css': 'result_style_CNL.css',
  'result_style_UKRAINIAN.css': 'result_style_UZBEK.css',
  'result_style_UKRAINIAN_FIRST.css': 'result_style_LIGUE1.css',
  'result_style_UZBEK.css': 'result_style_LIGUE1.css',
});

/**
 * 점수판별 테마 상태를 지금 다루는 점수판(board-registry.js currentBoard)에서 읽고 쓰는 전역 이름.
 * 기존 코드와 테스트가 쓰던 _currentTheme/_currentType/_timerMargin/pendingThemeLink/oldlink를
 * 그대로 두되, 값은 점수판마다 따로 가진다(선택된 점수판 또는 withBoard로 다루는 점수판).
 */
['current:_currentTheme', 'type:_currentType', 'timerMargin:_timerMargin', 'pendingLink:pendingThemeLink', 'link:oldlink', 'entranceEndListener:fsmEntranceEndListener']
  .forEach(pair => {
    const [field, name] = pair.split(':');
    Object.defineProperty(window, name, {
      configurable: true,
      get() { return currentBoard().theme[field]; },
      set(value) { currentBoard().theme[field] = value; },
    });
  });

/**
 * 수동 테마 선택을 우선하고, 자동 모드에서는 리그 매핑에 따라 테마와 로고를 적용한다.
 * @param {number|null} leagueId 경기의 리그 ID이다.
 * @param {string|null} apiLeagueLogoUrl 매핑에 로고가 없을 때 사용할 API 로고 URL이다.
 */
window.autoApplyTemplateByLeagueId = function(leagueId, apiLeagueLogoUrl) {
  const selectedTheme = Object.hasOwn(FSM_THEMES, state.fsmTheme) ? state.fsmTheme : null;
  const entry = selectedTheme
    ? Object.values(LEAGUE_THEME_MAP).find(entry => entry.theme === selectedTheme)
    : LEAGUE_THEME_MAP[leagueId];
  const theme = selectedTheme || (entry ? entry.theme : FSM_FALLBACK_THEME);
  const type = entry ? entry.type : FSM_FALLBACK_TYPE;
  // 지정 대회 로고를 우선하고, 등록된 로고가 없으면 API 응답 URL을 사용한다.
  const logoUrl = entry?.logoUrl || apiLeagueLogoUrl || null;

  _currentType = type;
  // FSM의 기존 switch 로직을 그대로 재활용
  applyTheme(theme, logoUrl);
};

// 붙어 있는 테마 CSS link 목록. href -> { link, depth, loaded, ready, users, pending, chroma }.
// users는 이 파일을 적용 중인 점수판, pending은 적용을 기다리는 점수판이다. 둘 다 비면 link를 뗀다.
const fsmThemeLinks = new Map();
// 테마 link들은 처음 HTML의 #fsm-theme-link 자리(다른 스타일시트와의 우선순위 자리) 안에서만 움직인다.
const fsmThemeLinkStart = document.createComment('fsm-theme-links');
const fsmThemeLinkEnd = document.createComment('/fsm-theme-links');
(() => {
  const initial = document.getElementById('fsm-theme-link');
  if (!initial) { document.head.append(fsmThemeLinkStart, fsmThemeLinkEnd); return; }
  initial.before(fsmThemeLinkStart);
  initial.after(fsmThemeLinkEnd);
  const href = initial.href;
  const users = new Set([selectedBoard()]);
  fsmThemeLinks.set(href, { link: initial, depth: fsmThemeChain(href).length - 1, loaded: true, ready: Promise.resolve(), users, pending: new Set(), chroma: null });
  selectedBoard().theme.link = initial;
  selectedBoard().theme.chain = [href];
})();
var fsmInitialStateReady = false;

/**
 * 테마 CSS 파일 하나를 적용할 때 필요한 link 목록(기반 파일부터)을 구한다.
 * @param {string} cssFile 테마 CSS 경로나 절대 URL
 * @returns {string[]} 절대 URL 목록. 마지막이 그 테마 파일이다.
 */
function fsmThemeChain(cssFile) {
  const chain = [];
  let href = new URL(cssFile, document.baseURI).href;
  while (href && !chain.includes(href)) {
    chain.unshift(href);
    const base = FSM_THEME_CSS_BASES[href.split('/').pop()];
    href = base ? new URL(base, href).href : null;
  }
  return chain;
}

/**
 * 테마 link를 찾거나 새로 붙인다. 새 link는 로딩이 끝날 때까지 media='not all'로 둔다.
 * 기반 파일이 그 위에 덧씌우는 파일보다 앞에 오도록 깊이 순서로 넣는다. 서로 관계없는
 * 테마 파일끼리는 :where([data-fsm-theme]) 범위가 겹치지 않아 순서가 결과에 영향을 주지 않는다.
 * @param {string} href 절대 URL
 * @returns {object} fsmThemeLinks 항목
 */
function ensureFsmThemeLink(href) {
  const existing = fsmThemeLinks.get(href);
  if (existing) return existing;
  const depth = fsmThemeChain(href).length - 1;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = href;
  // 새 CSS가 준비될 때까지 현재 테마를 유지한다. 로딩 중 스타일이 사라지면
  // initBoardScale()이 로고의 원본 크기 등을 측정해 패널 높이를 0으로 만들 수 있다.
  link.media = 'not all';
  const entry = { link, depth, loaded: false, ready: null, users: new Set(), pending: new Set(), chroma: null };
  entry.ready = new Promise((resolve, reject) => {
    link.onload = () => { link.onload = link.onerror = null; entry.loaded = true; resolve(); };
    link.onerror = () => { link.onload = link.onerror = null; reject(new Error(href)); };
  });
  entry.ready.catch(() => {});
  const deeper = [...fsmThemeLinks.values()].filter(other => other.depth > depth && other.link.isConnected)
    .sort((a, b) => (a.link.compareDocumentPosition(b.link) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))[0];
  fsmThemeLinkEnd.parentNode.insertBefore(link, deeper ? deeper.link : fsmThemeLinkEnd);
  fsmThemeLinks.set(href, entry);
  return entry;
}

/** 아무 점수판도 쓰거나 기다리지 않는 테마 link와 그 크로마키 보정 시트를 뗀다. */
function releaseUnusedFsmThemeLinks() {
  fsmThemeLinks.forEach((entry, href) => {
    if (entry.users.size || entry.pending.size) return;
    entry.link.onload = entry.link.onerror = null;
    entry.link.remove();
    entry.chroma?.style.remove();
    fsmThemeLinks.delete(href);
  });
}

/** 되돌릴 수 없게 된(지운 뒤 시간이 지난) 점수판이 쓰던 테마 link를 놓아준다. */
function releaseBoardTheme(board) {
  cancelPendingFsmTheme(board);
  fsmThemeLinks.forEach(entry => entry.users.delete(board));
  releaseUnusedFsmThemeLinks();
}

/** 지금 다루는 점수판의 대기 중인 테마 요청을 취소한다. */
function cancelPendingFsmTheme(board = currentBoard()) {
  const theme = board.theme;
  if (!theme.pendingLink) return;
  (theme.pendingChain || []).forEach(href => fsmThemeLinks.get(href)?.pending.delete(board));
  theme.resumeSwap = null;
  theme.pendingLink = null;
  theme.pendingChain = null;
  releaseUnusedFsmThemeLinks();
}

/**
 * 선택된 점수판의 테마 파일 link에 #fsm-theme-link를 붙인다. 설정 미리보기와 기존 테스트가 이 ID로
 * "지금 보이는 점수판의 테마 파일"을 찾는다.
 */
function syncFsmThemeLinkId() {
  const link = selectedBoard().theme.link;
  document.querySelectorAll('#fsm-theme-link').forEach(node => { if (node !== link) node.removeAttribute('id'); });
  if (link) link.id = 'fsm-theme-link';
}

/**
 * 선택된 점수판 테마를 그리는 데 필요한 CSS URL 목록(기반 파일부터). 설정 미리보기 iframe이 같은 순서로 붙인다.
 * @returns {string[]}
 */
window.fsmSelectedThemeStylesheets = function() {
  return [...(selectedBoard().theme.chain || [])];
};

/** 초기 상태 준비와 테마 로딩이 완료된 점수판의 등장 효과를 다시 시작한다. */
window.replayFsmBoardEntrance = function() {
  const board = currentFsmBoard();
  // 다른 테마로 바뀌는 경우에는 기존 테마 전환을 유지한다.
  if (!board || pendingThemeLink || !fsmInitialStateReady) return;
  if (fsmEntranceEndListener) {
    board.removeEventListener('animationend', fsmEntranceEndListener);
    fsmEntranceEndListener = null;
  }
  board.classList.remove('fsm-entering');
  board.classList.add('fsm-starting');
  window.fsmBoardRender();
};

/** 테마와 글꼴 로딩 후 배치를 확정하고 준비 중인 점수판의 등장 효과를 실행한다. */
function revealFsmBoard() {
  const owner = currentBoard();
  const board = currentFsmBoard();
  if (!board?.classList.contains('fsm-starting') || pendingThemeLink || !fsmInitialStateReady) return;
  const again = () => runForBoard(owner, revealFsmBoard);
  // 최종 테마의 크기를 transition:none 상태에서 확정한다. CSS 교체와
  // fsm-starting 제거가 같은 스타일 계산에 합쳐지면 이전 크기에서 전환된다.
  // 이 계산으로 테마 폰트 로딩도 시작하므로 fonts.status는 이후 확인한다.
  void board.offsetHeight;
  if (document.fonts?.status === 'loading') {
    document.fonts.ready.then(again);
    return;
  }
  requestAnimationFrame(() => {
    if (owner.theme.pendingLink || !board.classList.contains('fsm-starting')) return;
    // 예약 후 render/폰트 갱신이 발생해도 표시 직전의 레이아웃을 확정한다.
    void board.offsetHeight;
    if (document.fonts?.status === 'loading') {
      document.fonts.ready.then(again);
      return;
    }
    board.classList.remove('fsm-starting');
    board.classList.add('fsm-entering');
    if (getComputedStyle(board).animationName === 'none') {
      board.classList.remove('fsm-entering');
      return;
    }
    const finishEntrance = event => {
      if (event.target === board && event.animationName === 'fsm-board-enter') {
        board.classList.remove('fsm-entering');
        board.removeEventListener('animationend', finishEntrance);
        if (owner.theme.entranceEndListener === finishEntrance) owner.theme.entranceEndListener = null;
      }
    };
    owner.theme.entranceEndListener = finishEntrance;
    board.addEventListener('animationend', finishEntrance);
  });
}

/**
 * 모든 점수판 테마 CSS를 미리 받아 브라우저 캐시에 넣어 둔다(적용하지 않음).
 * 배포 화면에서는 경기를 불러와 테마가 바뀔 때 테마 CSS를 네트워크로 받느라 전환 시작이 약 250ms 늦어지고,
 * 그 사이 경기 로딩 후속 작업(로고 색상 추출 등)과 0.9초 전환 애니메이션이 겹쳐 끊겨 보였다(2026-10-17,
 * 로컬은 파일이 즉시 도착해 해당 없음). rel=prefetch는 가장 낮은 우선순위로 받기만 하고 스타일을 적용하지
 * 않으므로 화면이나 스타일 계산에 영향이 없다. 66개 합계 압축 전송 약 104KB.
 * 파일 목록은 applyTheme의 changeCSS 경로에서 뽑아 테마 추가 시 별도 목록을 고치지 않게 한다.
 * @import로 불러오는 파일(LIGUE1 등)도 같은 목록에 있어 함께 받아진다.
 * 로컬(localhost)은 파일이 즉시 도착하므로 건너뛴다.
 */
function prefetchThemeStylesheets() {
  if (['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)) return;
  const files = new Set(applyTheme.toString().match(/css\/theme\/[\w.-]+\.css/g) || []);
  files.forEach(file => {
    const href = new URL(file, document.baseURI).href;
    if (fsmThemeLinks.has(href) || document.querySelector(`link[rel="prefetch"][href="${href}"]`)) return;
    const link = document.createElement('link');
    link.rel = 'prefetch';
    link.as = 'style';
    link.href = href;
    document.head.appendChild(link);
  });
}
// 첫 화면과 저장된 경기 복원 요청이 끝날 시간을 두고, 브라우저가 한가할 때 받는다.
window.addEventListener('load', () => setTimeout(() => {
  if (window.requestIdleCallback) requestIdleCallback(prefetchThemeStylesheets, { timeout: 5000 });
  else prefetchThemeStylesheets();
}, 3000));

/**
 * 테마 스타일시트를 교체하고 로딩이 끝난 최신 요청의 점수판 배치를 갱신한다.
 * @param {string} cssFile 적용할 테마 CSS 경로이다.
 * @param {string} requestedTheme 요청한 테마 키이다.
 */
function changeCSS(cssFile, requestedTheme = _currentTheme) {
  const board = currentBoard();
  const theme = board.theme;
  const chain = fsmThemeChain(cssFile);
  const href = chain[chain.length - 1];
  if (theme.pendingLink?.href === href) return;

  // 연속 테마 변경 시 이전 요청이 늦게 완료되어 최신 테마를 덮어쓰지 않게 한다.
  cancelPendingFsmTheme(board);
  if (theme.link?.href === href) {
    theme.current = requestedTheme;
    return;
  }

  const entries = chain.map(ensureFsmThemeLink);
  entries.forEach(entry => entry.pending.add(board));
  const newlink = entries[entries.length - 1].link;
  theme.pendingLink = newlink;
  theme.pendingChain = chain;
  // 새로 만든 점수판은 테마 없이 그려지면 크기가 몇 번 바뀌어 아래 패널까지 출렁인다. 준비된 뒤 한 번에 넣는다.
  const firstTheme = !theme.link && !board.root.id;
  if (firstTheme) {
    board.root.classList.add('is-awaiting-theme');
    window.syncBoardStageMode?.();
  }
  Promise.all(entries.map(entry => entry.ready)).then(() => {
    if (theme.pendingLink !== newlink) return;
    // CSS가 준비돼도 경기 로딩 직후의 무거운 프레임이 지나간 뒤에 교체해 전환 애니메이션이 그 프레임과 겹치지 않게 한다.
    // 기다리는 동안에도 pendingLink로 남아 있어 다른 테마 요청이 오면 이 교체는 취소된다.
    const swap = () => {
      if (theme.pendingChain !== chain) return;
      // 삭제 후 되돌리기를 기다리는 동안 준비된 테마는 점수판이 다시 연결될 때 적용한다.
      if (!boards.includes(board)) {
        theme.resumeSwap = swap;
        return;
      }
      withBoard(board, () => swapThemeLink(newlink, requestedTheme));
    };
    // 새 점수판은 이어질 전환 애니메이션이 없으므로 기다리지 않는다.
    if (firstTheme) swap(); else whenBoardFramesSettle(swap);
  }, () => {
    if (theme.pendingLink !== newlink) return;
    cancelPendingFsmTheme(board);
    revealNewBoard(board);
    console.warn('Scoreboard theme stylesheet failed to load:', href);
    if (boards.includes(board)) withBoard(board, () => window.fsmBoardRender());
  });
}

document.addEventListener('boards:change', event => {
  const theme = event.detail?.added?.theme;
  if (!theme?.resumeSwap) return;
  const resume = theme.resumeSwap;
  theme.resumeSwap = null;
  resume();
});

/** 첫 테마와 글꼴이 준비된 새 점수판을 스테이지에 넣고 같은 프레임에 배치한다. 글꼴이 늦으면 NEW_BOARD_FONT_WAIT_MS만 기다린다. */
const NEW_BOARD_FONT_WAIT_MS = 400;
function revealNewBoard(board) {
  if (!board.root.classList.contains('is-awaiting-theme')) return;
  void board.root.offsetWidth; // 테마 글꼴 요청을 시작한다.
  Promise.race([document.fonts?.ready, new Promise(resolve => setTimeout(resolve, NEW_BOARD_FONT_WAIT_MS))]).then(() => {
    // 기다리는 동안 다른 테마로 바뀌었으면 그 테마가 적용될 때 다시 부른다.
    if (board.theme.pendingLink || !board.root.classList.contains('is-awaiting-theme')) return;
    board.root.classList.remove('is-awaiting-theme');
    if (boards.includes(board)) window.relayoutBoardsNow();
  });
}

/**
 * 메인 스레드가 한가해질 때(연속 두 프레임이 THEME_SWAP_CALM_FRAME_MS 이내로 그려질 때) callback을 실행한다.
 * 경기를 불러오며 테마가 바뀌면, 페이지 전환으로 처음 보이는 라인업 이름 맞추기(약 114ms) 같은 무거운 작업이
 * 테마 교체와 같은 프레임에 겹쳐 0.9초 전환 애니메이션의 첫 프레임부터 끊겼다(2026-10-17, 사용자 실측 241ms 프레임).
 * 전환 시작만 그 뒤로 미루며 애니메이션 자체는 바꾸지 않는다. 계속 바쁘더라도 THEME_SWAP_MAX_WAIT_MS 안에는 실행한다.
 * 탭이 숨어 있어 requestAnimationFrame이 멈춰도 같은 시간 제한으로 실행된다.
 *
 * @param {Function} callback 실행할 함수(한 번만 호출).
 * @returns {void}
 */
const THEME_SWAP_CALM_FRAME_MS = 40;
const THEME_SWAP_MAX_WAIT_MS = 600;
function whenBoardFramesSettle(callback) {
  let done = false, last = performance.now(), calm = 0;
  const finish = () => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    callback();
  };
  const timer = setTimeout(finish, THEME_SWAP_MAX_WAIT_MS);
  const tick = now => {
    if (done) return;
    calm = now - last <= THEME_SWAP_CALM_FRAME_MS ? calm + 1 : 0;
    last = now;
    if (calm >= 2) finish(); else requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/**
 * 로딩이 끝난 테마 link를 적용하고 다음 프레임에 점수판 배치를 갱신한다.
 * @param {HTMLLinkElement} newlink 적용할 테마 link.
 * @param {string} requestedTheme 요청한 테마 키이다.
 */
function swapThemeLink(newlink, requestedTheme) {
  // 목적 테마의 전환 속성을 CSS 교체 전에 준비해야 크기/위치 전환이
  // 스타일 계산 타이밍에 따라 생략되지 않는다.
  const owner = currentBoard();
  const theme = owner.theme;
  const board = currentFsmBoard();
  theme.current = requestedTheme;
  setFsmBoardThemeAttr(board, theme.current);
  // 로고 래퍼도 CSS와 같은 프레임에 교체해야 > img 규칙이 빠져 원본 크기로 튀지 않는다.
  syncFsmLogoClip();
  const chain = theme.pendingChain || [newlink.href];
  (theme.chain || []).forEach(href => fsmThemeLinks.get(href)?.users.delete(owner));
  chain.forEach(href => {
    const entry = fsmThemeLinks.get(href);
    if (!entry) return;
    entry.pending.delete(owner);
    entry.users.add(owner);
    entry.link.media = 'all';
  });
  theme.chain = chain;
  theme.link = newlink;
  theme.pendingLink = null;
  theme.pendingChain = null;
  releaseUnusedFsmThemeLinks();
  syncFsmThemeLinkId();
  // CSS 로드와 실제 적용 사이에 대기 시간이 있으므로, 완료 알림은 교체가 끝난 뒤 보낸다.
  newlink.dispatchEvent(new Event('fsm-theme-applied'));
  requestAnimationFrame(() => withBoard(owner, () => {
    window.fsmBoardRender();
    // 테마 선택 직후의 render()는 CSS 다운로드가 끝나기 전에 실행될 수 있다.
    // 이때 이전 테마가 UNL이면 장식 이미지를 유지하기 위해 로고 분석을 건너뛴다.
    // CSS가 교체된 지금, fsmBoardRender()가 팀 로고 src와 목적 테마의 표시 칸을 복원한
    // 다음 보정을 다시 적용한다. 순서를 바꾸면 UNL 장식에 보정이 붙거나, 팀 로고가
    // 다음 폴링까지 보정되지 않은 작은 원본으로 남는다. 전체 render()를 재호출하지 않고
    // 로고 처리만 수행해 테마 교체 프레임에 다른 패널의 갱신 작업을 중복시키지 않는다.
    renderScoreboardLogos();
    // 목적 테마에서 투명한 칸은 이전 배경색이 사라지는 동안 박스로 남기지 않는다.
    // 불투명한 배경끼리의 색상 전환과 다른 전환 효과는 그대로 유지한다.
    currentFsmBoard()?.querySelectorAll(':is(.scoreboard-main, .team-logo, .team-score, .score-div)')
      .forEach(node => node.getAnimations().forEach(animation => {
        if (animation.transitionProperty !== 'background-color') return;
        const frames = animation.effect.getKeyframes();
        const target = frames[frames.length - 1]?.backgroundColor;
        if (target === 'transparent' || target === 'rgba(0, 0, 0, 0)') animation.finish();
      }));
    revealNewBoard(owner);
    // 실제 글꼴 로딩 완료는 공통 loadingdone 처리에서 다시 그린다.
    // 이미 준비된 fonts.ready로 같은 전환을 한 번 더 갱신하지 않는다.
  }));
}

/**
 * 적용 중인 테마 CSS의 색상 선언을 크로마키 안전색으로 보정하는 추가 스타일을 link마다 갱신한다.
 * 보정 시트는 그 link 바로 뒤에 두어, 기반 파일의 보정이 그 위에 덧씌우는 테마 파일 규칙을 덮지 않게 한다.
 * 선택자는 테마 CSS의 것을 그대로 복사하므로 [data-fsm-theme] 범위도 그대로 유지된다.
 */
function applyFsmChromaTheme() {
  const mode = isGreenscreenOn() ? getGreenscreenIntensity() : 'off';
  const keyColor = getSetting('chromaKeyColor');
  fsmThemeLinks.forEach(entry => {
    const sheet = entry.users.size ? entry.link.sheet : null;
    if (!sheet) return;
    const chroma = entry.chroma || (entry.chroma = { sheet: null, mode: '', keyColor: '', style: null });
    if (sheet === chroma.sheet && mode === chroma.mode && keyColor === chroma.keyColor) return;
    if (!chroma.style) { chroma.style = document.createElement('style'); chroma.style.dataset.fsmChroma = ''; }
    entry.link.after(chroma.style);
    const rules = [];
    const visit = list => Array.from(list).forEach(rule => {
      if (rule.selectorText && rule.style) {
        const declarations = [];
        Array.from(rule.style).forEach(property => {
          if (!/^(--|color|background|border|outline|box-shadow|text-shadow)/.test(property)) return;
          const original = rule.style.getPropertyValue(property);
          const converted = chromaSafeGradient(original);
          if (converted !== original) declarations.push(`${property}:${converted}${rule.style.getPropertyPriority(property) ? ' !important' : ''};`);
        });
        if (declarations.length) rules.push(`${rule.selectorText}{${declarations.join('')}}`);
      } else if (rule.cssRules) {
        const start = rules.length;
        visit(rule.cssRules);
        if (rules.length > start) {
          const nested = rules.splice(start).join('\n');
          rules.push(`${rule.cssText.slice(0, rule.cssText.indexOf('{'))}{${nested}}`);
        }
      }
    });
    if (mode !== 'off') visit(sheet.cssRules);
    chroma.style.textContent = rules.join('\n');
    chroma.sheet = sheet;
    chroma.mode = mode;
    chroma.keyColor = keyColor;
  });
}

/**
 * FSM 점수판 테마를 적용한다 — 테마 CSS(changeCSS)를 교체하고 리그 로고 src를 지정한다.
 * FSM의 switch(data.theme) 블록을 함수로 추출한 것.
 * @param {string} theme  FSM_THEMES의 키 (알 수 없는 값은 기본 테마)
 * @param {string|null} logoUrl  리그 로고 URL (LEAGUE_THEME_MAP 값, 없으면 null)
 */
function applyTheme(theme, logoUrl) {
  switch(theme) {
    case 'pl':
      changeCSS('css/theme/result_style_EPL.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'kleague':
      changeCSS('css/theme/result_style_KLEAGUE.css', theme);
      break;
    case 'danish':
      changeCSS('css/theme/result_style_DANISH.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'erovnuli':
      changeCSS('css/theme/result_style_EROVNULI.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'rpl':
      changeCSS('css/theme/result_style_RPL.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'serbia':
      changeCSS('css/theme/result_style_SERBIA.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'azerbaijan':
      changeCSS('css/theme/result_style_AZERBAIJAN.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'kazakh':
      changeCSS('css/theme/result_style_KAZAKH.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'superlig':
      changeCSS('css/theme/result_style_SUPERLIG.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'supercoppaitaliana':
      changeCSS('css/theme/result_style_SUPERCOPPA_ITALIANA.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'coppaitalia':
      changeCSS('css/theme/result_style_COPPA_ITALIA.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'eliteserien':
      changeCSS('css/theme/result_style_ELITESERIEN.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'seriea':
      changeCSS('css/theme/result_style_SERIEA.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'serieb':
      changeCSS('css/theme/result_style_SERIEB.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'cl':
      changeCSS('css/theme/result_style_CL.css', theme);
      break;
    case 'mls':
      changeCSS('css/theme/result_style_MLS.css', theme);
      break;
    case 'eredivisie':
      changeCSS('css/theme/result_style_EREDIVISIE.css', theme);
      break;
    case 'uel':
      changeCSS('css/theme/result_style_UEL.css', theme);
      break;
    case 'unl':
      changeCSS('css/theme/result_style_UNL.css', theme);
      break;
    case 'acle':
      changeCSS('css/theme/result_style_ACLE.css', theme);
      break;
    case 'acl2':
      changeCSS('css/theme/result_style_ACL2.css', theme);
      break;
    case 'acgl':
      changeCSS('css/theme/result_style_ACGL.css', theme);
      break;
    case 'ekstraklasa':
      changeCSS('css/theme/result_style_EKSTRAKLASA.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'czech':
      changeCSS('css/theme/result_style_CZECH.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'armenian':
      changeCSS('css/theme/result_style_ARMENIAN.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'concacafcaribbean':
      changeCSS('css/theme/result_style_CONCACAFCARIBBEAN.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'concacafcentral':
      changeCSS('css/theme/result_style_CONCACAFCENTRAL.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'concacafcc':
      changeCSS('css/theme/result_style_CONCACAFCC.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'cafcc':
      changeCSS('css/theme/result_style_CAFCC.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'cafcl':
      changeCSS('css/theme/result_style_CAFCL.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'recopa':
      changeCSS('css/theme/result_style_RECOPA.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'sudamericana':
      changeCSS('css/theme/result_style_SUDAMERICANA.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'libertadores':
      changeCSS('css/theme/result_style_LIBERTADORES.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'turkishcup':
    case 'tff1lig':
      changeCSS('css/theme/result_style_TFF1LIG.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'belgian':
      changeCSS('css/theme/result_style_BELGIAN.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'ligaportugal':
      changeCSS('css/theme/result_style_LIGAPORTUGAL.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'brazilseriea':
      changeCSS('css/theme/result_style_BRAZIL_SERIE_A.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'saudikingscup':
      changeCSS('css/theme/result_style_SAUDI_KINGS_CUP.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'chinesesuperleague':
      changeCSS('css/theme/result_style_CHINESE_SUPER_LEAGUE.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'singapore':
      changeCSS('css/theme/result_style_SINGAPORE.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'saudi':
      changeCSS('css/theme/result_style_SAUDI.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'uzbek':
      changeCSS('css/theme/result_style_UZBEK.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'ukrainianfirst':
      changeCSS('css/theme/result_style_UKRAINIAN_FIRST.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'ukrainian':
      changeCSS('css/theme/result_style_UKRAINIAN.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'aleague':
      changeCSS('css/theme/result_style_ALEAGUE.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'thirdliga':
      changeCSS('css/theme/result_style_THIRDLIGA.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'cnl':
      changeCSS('css/theme/result_style_CNL.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'coupedefrance':
      changeCSS('css/theme/result_style_COUPE_DE_FRANCE.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'greecesuperleague':
      changeCSS('css/theme/result_style_GREECE_SUPER_LEAGUE.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'swisssuperleague':
      changeCSS('css/theme/result_style_SWISS_SUPER_LEAGUE.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'cypriotfirstdivision':
      changeCSS('css/theme/result_style_CYPRIOT_FIRST_DIVISION.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'allsvenskan':
      changeCSS('css/theme/result_style_ALLSVENSKAN.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'ligamx':
      changeCSS('css/theme/result_style_LIGAMX.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'ligue1':
      changeCSS('css/theme/result_style_LIGUE1.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'ligue2':
      changeCSS('css/theme/result_style_LIGUE2.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'nationalleague':
      changeCSS('css/theme/result_style_NATIONAL_LEAGUE.css', theme);
      break;
    case 'scottishcup':
      changeCSS('css/theme/result_style_SCOTTISH_CUP.css', theme);
      setFsmAttr('.epl-lion', 'src', null);
      break;
    case 'spfl':
      changeCSS('css/theme/result_style_SPFL.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'eflchampionship':
      changeCSS('css/theme/result_style_EFL_CHAMPIONSHIP.css', theme);
      break;
    case 'eflleagueone':
      changeCSS('css/theme/result_style_EFL_LEAGUE_ONE.css', theme);
      break;
    case 'eflleaguetwo':
      changeCSS('css/theme/result_style_EFL_LEAGUE_TWO.css', theme);
      break;
    case 'jleague':
      changeCSS('css/theme/result_style_JLEAGUE.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'belarus':
      changeCSS('css/theme/result_style_BELARUS.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'russiancup':
      changeCSS('css/theme/result_style_RUSSIANCUP.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'romanian':
      changeCSS('css/theme/result_style_ROMANIAN.css', theme);
      // 지정 SVG에서 글자를 제외하고 분리한 컵 경로를 표시한다.
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'fnl':
      changeCSS('css/theme/result_style_FNL.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'fnl2a':
      changeCSS('css/theme/result_style_FNL2A.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'fnl2b':
      changeCSS('css/theme/result_style_FNL2B.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'er24':
      changeCSS('css/theme/result_style_EURO24.css', theme);
      break;
    case 'wc26':
      changeCSS('css/theme/result_style_WC26.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'uecl':
      changeCSS('css/theme/result_style_UECL.css', theme);
      break;
    case 'laliga':
      changeCSS('css/theme/result_style_LALIGA.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'laliga2':
      // 라리가와 같은 디자인에 주황색(#FF4B44)만 #00D4D6으로 바꾼 테마
      changeCSS('css/theme/result_style_LALIGA2.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'bundes':
      changeCSS('css/theme/result_style_BUNDESLIGA.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'bundes2':
      // 분데스리가와 같은 CSS를 쓰고 로고만 LEAGUE_THEME_MAP[79]에서 다르게 지정
      changeCSS('css/theme/result_style_BUNDESLIGA.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'facup':
      changeCSS('css/theme/result_style_FACUP.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'carabao':
      changeCSS('css/theme/result_style_CARABAO.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'efltrophy':
      // EFL컵과 같은 디자인에 초록색(#008F5E)만 #16497B로 바꾼 테마
      changeCSS('css/theme/result_style_EFL_TROPHY.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'fifaintercontinental':
      changeCSS('css/theme/result_style_FIFA_INTERCONTINENTAL.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'dfb':
      changeCSS('css/theme/result_style_DFB.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'cdr':
      changeCSS('css/theme/result_style_CDR.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'korcup':
      changeCSS('css/theme/result_style_KORCUP.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    case 'cwc':
      changeCSS('css/theme/result_style_CWC.css', theme);
      setFsmAttr('.epl-lion', 'src', logoUrl);
      break;
    default:
      changeCSS('css/theme/result_style_default.css', 'default');
  }
}

/**
 * 점수판 공통 팀명 글꼴에 없는 글자가 있으면 그 팀 이름 전체를 Ubuntu Bold로 표시한다.
 * document.fonts.check는 글꼴의 로딩 상태를 알려 주지만 해당 글자가 들어 있는지는 보장하지 않는다.
 * 두 원본 글꼴의 cmap(문자와 글리프를 연결하는 표)을 비교해 Ubuntu에만 있는 글자 범위를 사용한다.
 * 글꼴 파일을 교체하면 두 cmap의 차집합 중 유니코드 문자 범주 L을 다시 확인한다.
 *
 * @param {'home'|'away'} side 현재 이름과 닉네임을 조회할 팀
 * @param {string} id 점수판의 해당 팀명 요소 ID
 */
function setFsmTeamName(side, id) {
  const text = currentBoardPart(id);
  if (text) writeFsmTeamName(text, scoreboardTeamLabel(side));
}

/** 팀명 요소에 이름을 쓰고 글꼴을 고른다. 너비 계산(adjustScoreboardWidth)이 다른 이름을 잠깐 넣어 잴 때도 쓴다. */
function writeFsmTeamName(text, label) {
  // 조합형 A + 악센트도 Á와 동일하게 처리한다. 저장된 팀명이나 닉네임은 바꾸지 않는다.
  const name = label.normalize('NFC');
  if (text.textContent !== name) text.textContent = name;
  const latin = /[µÀ-ÅÇ-ÏÑ-ÖÙ-Ýà-äç-ïñ-öù-ýÿ-ĐĒ-ĥĨ-İĴ-ķĹ-ľŃ-ňŌ-őŔ-ťŨ-ɏʒʼˆˉẀ-ẅỲỳﬀ-ﬄ]/u;
  const greek = /[ΆΈ-ΊΌΎ-ΐΪ-ΰςϊ-ώἀ-ἕἘ-Ἕἠ-ὅὈ-Ὅὐ-ὗὙὛὝὟ-ώᾀ-ᾴᾶ-ᾼιῂ-ῄῆ-ῌῐ-ΐῖ-Ίῠ-Ῥῲ-ῴῶ-ῼ]/u;
  const cyrillic = /[ЀЂ-Џѐђ-џѢѣѲ-ѵҊ-ӹ]/u;
  text.classList.toggle('use-ubuntu', latin.test(name) || greek.test(name) || cyrillic.test(name));
}

  /** 현재 상태를 점수판에 반영하고 테마별 합계 점수·타이머·숫자 위치를 맞춥니다. */
  function applyText() {
    applyFsmChromaTheme();
    const board = currentFsmBoard();
    setFsmBoardThemeAttr(board, _currentTheme);
    setFsmTeamName('home', 'team-text-left');
    setFsmText('.fsm-board #homeScore', shownScore('home'));
    setFsmTeamName('away', 'team-text-right');
    setFsmText('.fsm-board #awayScore', shownScore('away'));




    // 팀 로고: state.homeLogo / state.awayLogo는 백엔드 logos.csv CDN URL에서 옵니다.
    // logos.csv에 indvel GitHub CDN URL을 등록하면 여기서 자동으로 반영된다.


    // 팀 컬러 언더라인 — 현재 테마에 따라 다르게 처리 (applyTheme()에서 호출됨)
    // pl2 테마는 언더라인 대신 팀 컬러 배경을 사용: state.colors.homeBg / state.colors.awayBg
    // 나머지 테마는 state.colors.homeBg 를 border-bottom 색상으로 사용
    applyTeamColors();

    const logoSizes = Array.from(board.querySelectorAll('.team-logo'), box => {
      const style = getComputedStyle(box);
      const width = box.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0);
      const height = box.clientHeight - (parseFloat(style.paddingTop) || 0) - (parseFloat(style.paddingBottom) || 0);
      return { box, width, height };
    });
    // 양 팀 크기를 먼저 읽어 로고 CSS 변수 쓰기 사이에 재계산이 끼지 않게 한다.
    logoSizes.forEach(({ box, width, height }) => {
      box.style.setProperty('--fsm-logo-width', Math.max(0, width) + 'px');
      box.style.setProperty('--fsm-logo-height', Math.max(0, height) + 'px');
    });

    const clock = board.querySelector('.time');
    setFsmStyle('.fsm-board .extra-time', {
      marginLeft: '0px', left: `calc(50% + ${clock.offsetWidth / 2 + (_currentTheme === 'romanian' ? 6 : 0)}px)`
    });
    syncFsmTimerInk(board);

    if(state.half == 'PK') {
       setFsmStyle('.pso-main', {height: 'auto'});
       setFsmStyle('.pso-status', {display: 'flex'});
    } else {
       setFsmStyle('.pso-main', {height: '0px'});
       setFsmStyle('.pso-status', {display: 'none'});
    }

    const supportsAggregate = FSM_AGGREGATE_THEMES.includes(_currentTheme);
    board.dataset.fsmAggregate = String(supportsAggregate && !!state.aggEnabled);
    // 테마에서 지정한 타이머·로고·팀명 칸의 색상 쌍은 대비색 자동 선택으로 바꾸지 않는다.
    const fixedAggregatePalette = {
      mls: ['#272C2F', '#D8DADE'],
      thirdliga: ['#000000', '#ffffff'],
      allsvenskan: ['#020125', '#ffffff'],
      scottishcup: ['transparent', '#ffffff'],
      spfl: ['#202956', '#ffffff'],
      cypriotfirstdivision: ['#007F8A', '#ffffff'],
      eliteserien: ['transparent', '#ffffff'],
      turkishcup: ['#08151B', '#ffffff'], tff1lig: ['#08151B', '#ffffff'],
      aleague: ['#2C2C2C', '#E6E6E6'],
      brazilseriea: ['transparent', '#ffffff'],
      saudikingscup: ['#B7993C', '#22242A'],
      chinesesuperleague: ['#03356C', '#ffffff'],
      saudi: ['#273441', '#ffffff'],
      singapore: ['#1A1E1C', '#ffffff'],
      uzbek: ['transparent', '#ffffff'],
      ukrainian: ['#070E25', '#ffffff'],
      ukrainianfirst: ['#00E597', '#20191B'],
      acgl: ['#E9DFC6', '#48002B'],
      acl2: ['#73BBF6', '#181559'],
      coupedefrance: ['#000121', '#ffffff'],
      seriea: ['#ffffff', '#2A235B'],
      coppaitalia: ['#661729', '#ffffff'],
      facup: ['#ED1C24', '#ffffff'],
      carabao: ['#008F5E', '#ffffff'],
      // 코리아컵 합계 칸은 흰 점수 원을 바깥쪽으로 연장한 칸(흰 바탕에 작은 검정 숫자)
      korcup: ['#ffffff', '#000000'],
      // 코파 델 레이 합계 칸은 흰 바탕에 점수 칸과 같은 빨간 숫자
      cdr: ['#ffffff', '#FE0B32'],
      eflchampionship: ['#b69b42', '#ffffff'],
      eflleagueone: ['#7f8384', '#ffffff'],
      eflleaguetwo: ['#cc0935', '#ffffff'],
      greecesuperleague: ['#3A3A38', '#ffffff'],
      swisssuperleague: ['#A2A2A2', '#000000'],
      ligue1: ['#085FFF', '#ffffff'],
      ligamx: ['#002237', '#54E663'],
      serieb: ['#F06503', '#ffffff'],
      ligue2: ['#00fcd0', '#000000'],
      ligaportugal: ['#ffffff', '#102556'],
      concacafcc: ['#01FCDA', '#001021'], concacafcentral: ['#FC633A', '#001021'], concacafcaribbean: ['#2B95FF', '#001021'],
      cafcc: ['#787F7E', '#ffffff'],
      cafcl: ['#B0902E', '#ffffff'],
      recopa: ['#141809', '#77F8FB'],
      sudamericana: ['#141809', '#ffffff'],
      libertadores: ['#141809', '#F2DA82'],
      rpl: ['#0e2a5c', '#ffffff'],
      erovnuli: ['#362B6D', '#ffffff'],
      // 세르비아 합계 칸은 추가시간 칸과 같은 배경/글자색
      serbia: ['#3F016F', '#5BB4FF'],
      kazakh: ['#ffffff', '#03489D'],
      // 합계 숫자는 중앙 육각형 안에 배경 없이 표시
      azerbaijan: ['transparent', '#ffffff'],
      fnl: ['#000000', '#00c7b2'],
      czech: ['#ffffff', '#181E73'],
      romanian: ['transparent', '#ffffff'],
      belarus: ['#000000', '#ffffff']
    }[_currentTheme];
    const palette = fixedAggregatePalette || FSM_PSO_PALETTES[_currentTheme] || FSM_PSO_PALETTES.default;
    board.style.setProperty('--fsm-aggregate-background', chromaSafe(palette[0]));
    board.style.setProperty('--fsm-aggregate-ink', fixedAggregatePalette ? chromaSafeText(palette[1]) : getColorContract(chromaSafe(palette[0])));
    if(supportsAggregate) {
      if(state.aggEnabled) {
        var aggHome = (Number(state.aggHomeBase)||0)+(Number(shownScore('home'))||0);
        var aggAway = (Number(state.aggAwayBase)||0)+(Number(shownScore('away'))||0);
        setFsmText('.fsm-board #totalScoreLeft', aggHome);
        setFsmText('.fsm-board #totalScoreRight', aggAway);
        setFsmStyle('.fsm-board .total-score', {display: 'flex', opacity: '100%'});
        if (_currentTheme === 'romanian') {
          // 같은 숫자 글리프 기준으로 실제 잉크 높이를 점수판의 세로 중앙에 맞춥니다.
          const style = getComputedStyle(board.querySelector('.total'));
          const context = document.createElement('canvas').getContext('2d');
          context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
          const metrics = context.measureText('0123456789');
          const shift = Number.isFinite(metrics.fontBoundingBoxAscent)
            ? (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent - metrics.fontBoundingBoxAscent + metrics.fontBoundingBoxDescent) / 2 : 0;
          board.style.setProperty('--fsm-aggregate-number-shift', `${shift}px`);
        }
        // 자리수가 달라도 양쪽 합계 폭을 같게 유지해 중앙 로고와 경기 점수가 밀리지 않게 한다.
        const totals = Array.from(board.querySelectorAll('.total-score'));
        totals.forEach(node => { node.style.width = ''; });
        const totalWidth = Math.max(...totals.map(node => Math.max(node.offsetWidth, node.scrollWidth)));
        totals.forEach(node => { node.style.width = `${totalWidth}px`; });
      } else {
        setFsmStyle('.fsm-board .total-score', {display: 'none', opacity: '0'});
      }
    } else {
        setFsmStyle('.fsm-board .total-score', {display: 'none', opacity: '0'});
    }
    if (_currentTheme === 'belarus') {
      // 실제 숫자 높이에 상하 5px 여백을 두고 두 자리 점수도 박스 안에 넣는다.
      ['home', 'away'].forEach(side => {
        const score = currentBoardPart(side + 'Score');
        const style = getComputedStyle(score);
        const context = document.createElement('canvas').getContext('2d');
        context.font = `${style.fontWeight} 64px ${style.fontFamily}`;
        const initial = context.measureText(score.textContent);
        const size = Math.min(64, 64 * 38 / (initial.actualBoundingBoxAscent + initial.actualBoundingBoxDescent), 64 * (score.parentElement.clientWidth - 4) / initial.width);
        context.font = `${style.fontWeight} ${size}px ${style.fontFamily}`;
        const ink = context.measureText(score.textContent);
        const baseline = (48 - ink.fontBoundingBoxAscent - ink.fontBoundingBoxDescent) / 2 + ink.fontBoundingBoxAscent;
        board.style.setProperty(`--fsm-belarus-${side}-size`, `${size}px`);
        const inkHeight = ink.actualBoundingBoxAscent + ink.actualBoundingBoxDescent;
        board.style.setProperty(`--fsm-belarus-${side}-shift`, `${(48 + inkHeight) / 2 - ink.actualBoundingBoxDescent - baseline}px`);
      });
    }
    adjustScoreboardWidth();
  }

  // 팀명 길이에 따라 폰트 크기 조정
/** 벨라루스 테마 — 실제 화면 픽셀에 수평 연결부를 맞추되 사선 기울기와 돌출 폭은 유지한다. */
window.syncBelarusBoundaryPixelGrid = function() {
  const board = (board => board?.dataset.fsmTheme === 'belarus' ? board : null)(currentFsmBoard());
  const score = board?.querySelector('[data-fsm-part="team-score-left"]');
  if (!score || !score.offsetHeight) return;
  const rect = score.getBoundingClientRect();
  const scale = rect.height / score.offsetHeight;
  const dpr = window.devicePixelRatio || 1;
  if (!(scale > 0)) return;
  // 바탕 팀 색상이 반 픽셀 높이로 먼저 칠해진 뒤 비치지 않도록 끝 행 전체를 덮는다.
  const overscanTop = (rect.top - Math.floor(rect.top * dpr + 1e-7) / dpr) / scale;
  const overscanBottom = (Math.ceil(rect.bottom * dpr - 1e-7) / dpr - rect.bottom) / scale;
  board.style.setProperty('--fsm-belarus-edge-top', `${-overscanTop}px`);
  board.style.setProperty('--fsm-belarus-edge-bottom', `${-overscanBottom}px`);
  board.style.setProperty('--fsm-belarus-edge-top-x', `${1.36 - overscanTop / 12}px`);
  board.style.setProperty('--fsm-belarus-edge-bottom-x', `${5.36 + overscanBottom / 12}px`);
  [['upper', 48 * .2045], ['lower', 36]].forEach(([name, originalY]) => {
    const screenY = Math.round((rect.top + originalY * scale) * dpr) / dpr;
    const y = (screenY - rect.top) / scale;
    const outerX = 1.36 + y / 12;
    board.style.setProperty(`--fsm-belarus-${name}-y`, `${y}px`);
    board.style.setProperty(`--fsm-belarus-${name}-paint-y`, `${y + overscanTop}px`);
    board.style.setProperty(`--fsm-belarus-${name}-outer`, `${outerX}px`);
    board.style.setProperty(`--fsm-belarus-${name}-inner`, `${outerX + 5.46}px`);
  });
};
window.addEventListener('resize', () => {
  if (boards.some(board => ['belarus', 'ekstraklasa'].includes(board.theme.current))) requestAnimationFrame(syncBoundaryPixelGrids);
});

/** 엑스트라클라사 테마 — 반 픽셀에 걸린 위쪽 그라데이션과 구분선을 실제 화면 픽셀에 맞춰 흐림을 없앤다. */
window.syncEkstraklasaBoundaryPixelGrid = function() {
  const board = (board => board?.dataset.fsmTheme === 'ekstraklasa' ? board : null)(currentFsmBoard());
  const score = board?.querySelector('[data-fsm-part="team-score-left"]');
  if (!score || !score.offsetHeight) return;
  const rect = score.getBoundingClientRect();
  const scale = rect.height / score.offsetHeight;
  if (!(scale > 0)) return;
  const dpr = window.devicePixelRatio || 1;
  // 반 픽셀에 걸린 위쪽 행까지 같은 그라데이션으로 칠한다.
  const overscan = (rect.top - Math.floor(rect.top * dpr + 1e-7) / dpr) / scale;
  board.style.setProperty('--fsm-ekstraklasa-paint-top', `${-overscan}px`);
  // 구분선의 시작점과 폭을 실제 화면 픽셀에 맞춰 흐릿한 반 픽셀 선을 없앱니다.
  /** CSS px 값을 가장 가까운 화면 픽셀 경계로 반올림한다. */
  const snap = value => Math.round(value * dpr) / dpr;
  board.querySelectorAll('.team-score, .score-div').forEach(node => {
    const r = node.getBoundingClientRect();
    const lineWidth = Math.max(1, Math.round(scale * dpr)) / dpr;
    const top = snap(r.top + 8 * scale);
    const bottom = snap(r.bottom - 8 * scale);
    node.style.setProperty('--fsm-line-top', `${(top - r.top) / scale}px`);
    node.style.setProperty('--fsm-line-height', `${(bottom - top) / scale}px`);
    node.style.setProperty('--fsm-line-width', `${lineWidth / scale}px`);
    const afterX = node.dataset.fsmPart === 'team-score-left' ? r.left : r.right - lineWidth;
    node.style.setProperty('--fsm-line-after-x', `${(snap(afterX) - r.left) / scale}px`);
    node.style.setProperty('--fsm-line-before-x', `${(snap(r.left) - r.left) / scale}px`);
  });
};

const FSM_WIDTH_LIMITS = Object.freeze({
  minBoard: 520, maxBoard: 1080,
  minTeam: 220, maxTeam: 480,
  teamPadding: 48, maxFont: 33, minFont: 12
});

/**
 * 두 팀 이름이 원래 글꼴 크기로 들어가도록 점수판 너비를 조정한다(FSM_WIDTH_LIMITS 범위 안).
 * 테마별로 점수 영역·로고와 겹치는 폭을 팀명 영역에서 빼고, 그래도 넘치면 글꼴을 줄인다.
 */
/**
 * 시계와 추가시간 숫자의 잉크 중심을 칸 가운데에 맞춘다.
 * 점수판 배율은 zoom이라 글자가 줄어든 실제 크기로 그려지고, 그 크기에서 ascent/descent와
 * 줄 높이 여백이 각각 정수 px로 반올림된다. 글꼴 수치만으로 계산하면 85%에서 1px 넘게 위로 뜨므로
 * 보정을 지운 상태의 실제 줄 위치를 읽어 남은 차이만큼 위아래 padding을 준다.
 * 두 박스 모두 '0123456789' 기준을 써서 추가시간과 타이머의 기준선을 맞춘다.
 * 각 값을 따로 측정하면 높이가 낮은 글자가 90:00보다 아래로 이동한다.
 * @param {HTMLElement} board 점수판 요소.
 */
function syncFsmTimerInk(board) {
  const boxes = Array.from(board.querySelectorAll('.time, .extra-time'));
  boxes.forEach(element => { element.style.paddingTop = '0px'; element.style.paddingBottom = '0px'; });
  // 모두 지운 뒤 한 번에 측정하고 나중에 한 번에 써서 박스마다 레이아웃을 다시 강제하지 않는다.
  const shifts = boxes.map(element => {
    const zoom = element.currentCSSZoom || 1;
    const rect = element.getBoundingClientRect();
    const renderScale = rect.height / element.offsetHeight || zoom;
    if (!element.firstChild || !element.offsetHeight) return 0;
    const style = getComputedStyle(element);
    const context = document.createElement('canvas').getContext('2d');
    context.font = `${style.fontWeight} ${parseFloat(style.fontSize) * zoom}px ${style.fontFamily}`;
    const metrics = context.measureText('0123456789');
    if (!Number.isFinite(metrics.fontBoundingBoxAscent)) return 0;
    const range = document.createRange();
    range.selectNodeContents(element);
    // 실제로 그려지는 크기(zoom 적용 후, 미리보기 transform 적용 전) 단위로 계산한다.
    const toZoomed = zoom / renderScale;
    const lineTop = (range.getBoundingClientRect().top - rect.top) * toZoomed;
    const inkCenter = lineTop + metrics.fontBoundingBoxAscent - (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2;
    return (element.offsetHeight * zoom / 2 - inkCenter) / zoom;
  });
  boxes.forEach((element, index) => {
    // flex 가운데 정렬이라 padding 차이의 절반만큼 글자가 움직인다.
    element.style.paddingTop = Math.max(0, 2 * shifts[index]) + 'px';
    element.style.paddingBottom = Math.max(0, -2 * shifts[index]) + 'px';
  });
}
window.syncFsmTimerInk = syncFsmTimerInk;

/**
 * 팀명 글자가 화면에 그려진 픽셀의 세로 가운데가 기준선에서 얼마나 위에 있는지(화면 픽셀) 잰다.
 * 글꼴 수치는 실제로 그려진 픽셀과 최대 1px쯤 달라 같은 크기로 직접 그려 본다. 같은 글꼴·문자열은 다시 그리지 않는다.
 */
const fsmNameInkCache = new Map();
function measureFsmNameInk(font, value, size) {
  // 팀 칸이 접혀 높이가 0인 순간에는 배율이 무한대가 되어 그릴 크기를 정할 수 없다.
  if (!(size > 0 && Number.isFinite(size))) return null;
  const key = `${font}|${value}`;
  if (fsmNameInkCache.has(key)) return fsmNameInkCache.get(key);
  const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  context.font = font;
  const baseline = Math.ceil(size * 1.5);
  const width = context.canvas.width = Math.ceil(context.measureText(value).width + 16);
  const height = context.canvas.height = baseline * 2;
  context.font = font;
  context.fillText(value, 8, baseline);
  const { data } = context.getImageData(0, 0, width, height);
  // 줄마다 가장 진한 픽셀. 맨 위와 아래 줄은 번진 정도만큼만 높이로 친다.
  const rows = Array.from({ length: height }, (_, y) => {
    let max = 0;
    for (let x = 0; x < width; x++) max = Math.max(max, data[(y * width + x) * 4 + 3]);
    return max / 255;
  });
  const top = rows.findIndex(cover => cover > .1), bottom = rows.findLastIndex(cover => cover > .1);
  const ink = top < 0 ? null : baseline - (top + 1 - rows[top] + bottom + rows[bottom]) / 2;
  // 글꼴 로딩 전 측정값이 남지 않도록 결과가 있을 때만 보관한다.
  if (ink !== null && document.fonts.status === 'loaded') {
    if (fsmNameInkCache.size > 200) fsmNameInkCache.clear();
    fsmNameInkCache.set(key, ink);
  }
  return ink;
}

/**
 * 팀명 글자를 팀 칸의 세로 가운데에 맞춘다. 글자가 그려지는 픽셀은 배율마다 달라서 배율이 바뀔 때도 다시 부른다(render.js applyBoardScale).
 * @param {HTMLElement} board 점수판 요소.
 */
function syncFsmNameInk(board) {
  const doc = board.ownerDocument;
  const cards = ['.teams-left', '.teams-right'].map(selector => board.querySelector(selector));
  const texts = cards.map(card => card?.querySelector('.team-name .text'));
  if (!texts.every(Boolean)) return;
  // 팀명마다 따로 가운데를 맞추면 '로디나'/'스파르타크'처럼 글자 높이가 거의 같아도 반올림 차이로 한쪽만 1px 올라가 보인다.
  // 두 팀명의 글자 가운데 차이가 화면 0.6px 이내면 평균을 써서 홈/원정 기준선을 같게 둔다. 차이가 크면 팀명별 가운데를 우선한다.
  texts.forEach((text, index) => {
    // 글꼴의 줄 박스가 아니라 실제 글자 높이를 기준으로 가운데 정렬한다.
    // 점수판 배율은 zoom이라 글자가 줄어든 실제 크기로 그려지고, 줄의 ascent와 글자 기준선은 정수 px로 반올림된다.
    // 배율 전 크기로 재면 75%에서 1.5px 위로 뜨는 것처럼 배율마다 어긋나므로 실제 크기로 재고 기준선을 화면 픽셀에 맞춘다.
    const textStyle = getComputedStyle(text);
    const fontAt = px => `${textStyle.fontWeight} ${px}px ${textStyle.fontFamily}`;
    const fontSize = parseFloat(textStyle.fontSize);
    const cardStyle = getComputedStyle(cards[index]);
    text.style.transform = 'none';
    const cardRect = cards[index].getBoundingClientRect();
    const range = doc.createRange();
    range.selectNodeContents(text);
    const lineTop = range.getBoundingClientRect().top;
    const layoutScale = cardRect.height / cards[index].offsetHeight || 1;
    // 팀컬러 띠와 팀명 칸 사이의 1px 경계선도 빼고 남은 높이에서 가운데를 맞춥니다.
    // K리그(하단)와 체코·엑스트라클라사(상단)는 경계선을 가상 요소로 그려 box-shadow로는 판별되지 않는다.
    const colorEdge = board.dataset.fsmColorEdge;
    const stripEdge = colorEdge === 'strip' && (cardStyle.boxShadow !== 'none' || _currentTheme === 'kleague') ? 1 : 0;
    const topStripEdge = colorEdge === 'strip-top' ? 1 : 0;
    const topInset = (parseFloat(cardStyle.borderTopWidth) || 0) + (parseFloat(cardStyle.paddingTop) || 0) + topStripEdge;
    const bottomInset = (parseFloat(cardStyle.borderBottomWidth) || 0) + (parseFloat(cardStyle.paddingBottom) || 0) + stripEdge;
    const contentCenter = cardRect.top + (cardRect.height + (topInset - bottomInset) * layoutScale) / 2;
    const dpr = (doc.defaultView || window).devicePixelRatio || 1;
    const zoom = text.currentCSSZoom || 1;
    const drawnSize = fontSize * layoutScale * dpr;
    const context = doc.createElement('canvas').getContext('2d');
    context.font = fontAt(fontSize * zoom);
    const ascent = Math.round(context.measureText(text.textContent).fontBoundingBoxAscent) / zoom * layoutScale;
    const ink = measureFsmNameInk(fontAt(drawnSize), text.textContent, drawnSize);
    if (ink === null || !Number.isFinite(ascent)) { text.style.transform = ''; return; }
    const other = measureFsmNameInk(fontAt(drawnSize), texts[1 - index]?.textContent, drawnSize) ?? ink;
    const baseline = Math.round(contentCenter * dpr + (Math.abs(other - ink) <= .6 ? (ink + other) / 2 : ink)) / dpr;
    // 브라우저는 transform이 있는 요소의 원래 위치를 화면 픽셀로 반올림한 뒤 옮긴다. 줄 윗변도 같게 반올림하고 뺀다.
    const stageTop = board.parentElement.getBoundingClientRect().top; // 점수판 영역 자체의 1px 미만 이동(벨기에)은 반올림에서 뺀다.
    const drawnTop = stageTop + Math.round((lineTop - stageTop) * dpr) / dpr;
    text.style.transform = `translateY(${(baseline - drawnTop - ascent) / layoutScale}px)`;
  });
}
window.syncFsmNameInk = syncFsmNameInk;
// 창 크기가 바뀌면 화면 배율(display-scale.js)도 바뀌어 글자가 그려지는 픽셀이 달라진다.
window.addEventListener('resize', () => requestAnimationFrame(() => forEachStagedBoard(() => {
  const board = currentFsmBoard();
  if (board?.classList.contains('fsm-board')) { syncFsmTimerInk(board); syncFsmNameInk(board); }
})));

// ━━━ [교체 장수 점] 팀명 영역 바로 바깥쪽에 덧붙이는 세로 점 기둥 ━━━
// 팀명 칸에 바깥쪽 여백을 더하고 같은 폭만큼 팀 칸·점수판을 넓혀(합계 칸처럼 최대 너비에 더함) 팀명 영역은 그대로 둔다.
// 팀 칸 바깥 끝의 팀컬러 칩·곡선·모서리 장식은 늘어난 칸의 바깥 끝에 그대로 남고, 기둥은 그 안쪽(팀명 바로 바깥)에 선다.
// 기둥은 팀명 칸(.team-name)의 절대 위치 자식이라 너비 전환 애니메이션 중에도 팀명 칸을 따라간다.
/** 한 기둥에 넣는 최대 칸 수. 넘으면 기둥을 나눠 칸을 고르게 배분한다(7칸 -> 4+3, 8칸 -> 4+4, 13칸 -> 5+4+4).
 *  7칸 한 줄은 한눈에 세기 어려워 6칸까지만 한 줄로 둔다. */
const FSM_SUBS_COLUMN_MAX = 6;
/** 점이 들어갈 세로 공간이 좁아 한 기둥에 5칸까지만 넣는 테마(남미 대륙별 대항전). 연장 6칸부터 3+3 두 줄이 된다. */
const FSM_SUBS_FIVE_ROW_THEMES = ['libertadores', 'sudamericana', 'recopa'];

/**
 * 팀명이 팀 칸 전체의 가운데에 보여야 하는 테마. J리그는 팀 칸 양 끝이 같은 원호라 팀명이 칸 한가운데에 있는 디자인인데,
 * 기둥 자리만큼 바깥으로 늘리면 팀명이 안쪽으로 치우쳐 보이므로 늘린 폭의 절반만큼 팀명을 바깥쪽으로 옮긴다(기둥과는 띄운다).
 * 나머지 테마는 팀 칸에서 눈에 보이는 영역(기둥 포함)의 가운데로 맞춘다(fsmSubsVisibleCenterShift).
 */
const FSM_SUBS_CENTER_TEXT_THEMES = ['jleague'];
/**
 * 교체 점 배치값. 점수판마다 테마와 칸 크기가 다르므로 점수판별 테마 상태에 둔다.
 * addedWidth: 이번 배치에서 팀 칸 바깥에 더한 폭(syncFsmSubsColumns 반환값).
 * decor: 팀 칸 장식(SVG 원호 등)을 피하려고 기둥 자리에 더한 폭. 테마·칸 크기가 바뀌면 다시 잰다.
 * @returns {{addedWidth: number, decor: {key: string, extra: number}}}
 */
function fsmSubsLayout() {
  return currentBoard().theme.subs ??= { addedWidth: 0, decor: { key: '', extra: 0 } };
}

/**
 * 기둥이 팀 칸 안 SVG 장식(J리그 원호 채움 등)의 칠해진 영역과 겹치는지 점마다 네 귀퉁이로 검사하고,
 * 겹치면 기둥을 팀명 쪽으로 몇 px 옮겨야 벗어나는지 돌려준다(장식은 팀 칸 바깥 끝에 붙어 있어 칸을 그만큼 늘리면 된다).
 */
function fsmSubsDecorClearance(card, column, inward) {
  const shapes = [...card.querySelectorAll('svg path, svg polygon, svg rect, svg circle, svg ellipse')]
    .filter(shape => typeof shape.isPointInFill === 'function' && getComputedStyle(shape).fill !== 'none'
      && shape.closest('svg').getBoundingClientRect().width > 0);
  if (!shapes.length) return 0;
  const dots = [...column.querySelectorAll('.fsm-subs-dot')].map(dot => dot.getBoundingClientRect());
  const hits = offset => dots.some(rect => [[rect.left, rect.top], [rect.right, rect.top], [rect.left, rect.bottom], [rect.right, rect.bottom]]
    .some(([x, y]) => shapes.some(shape => {
      const matrix = shape.getScreenCTM?.();
      if (!matrix) return false;
      const point = new DOMPoint(x + offset * inward, y).matrixTransform(matrix.inverse());
      return shape.isPointInFill(point);
    })));
  for (let offset = 0; offset <= 64; offset++) if (!hits(offset)) return offset;
  return 0;
}

/** 교체 장수 점을 표시할 상황인지 — 설정 ON + 경기 ID 응답 반영됨 + 자동 모드. */
function fsmSubsVisible() {
  return typeof getSetting === 'function' && getSetting('scoreboardSubs') === 'on'
    && !!state.subsLinked && !state.manualMode;
}

/**
 * 한 팀의 전체 칸 수와 사용 수.
 * 전체 칸 = max(규정 장수(정규 5, 연장 6), 사용 장수). 교체 명단 인원을 알면 그 수를 넘지 않는다.
 */
function fsmSubsCounts(side) {
  const used = Math.max(0, Math.floor(Number(state.subsUsed?.[side]) || 0));
  const bench = Math.max(0, Math.floor(Number(state.subsBench?.[side]) || 0));
  let total = Math.max(state.subsExtraTime ? 6 : 5, used);
  if (bench > 0) total = Math.min(total, bench);
  return { total, used: Math.min(used, total) };
}

/**
 * 교체 장수 기둥의 칸을 만들고 크기를 정한다. 팀명 칸 여백은 너비 계산 뒤 applyFsmSubsMargins가 적용한다.
 * 칸은 팀 칸 높이의 약 10%, 간격 약 6.5%이고 실제 화면 픽셀에 맞춘다. 한 기둥이 6~7칸이 되면 팀 칸 높이의 90% 안에 들어가도록 줄인다.
 * 양 팀 확보 폭은 같게 둬서(넓은 쪽 기준) 점수 영역이 가운데에서 벗어나지 않게 한다.
 * @returns {number} 팀 칸 하나에 덧붙일 폭(px). 표시하지 않으면 0.
 */
function syncFsmSubsColumns(cards, names) {
  const columns = names.map(name => name?.querySelector('.fsm-subs'));
  // 1. 이전 렌더의 여백을 지워 테마 원래 여백으로 너비를 계산하게 한다.
  names.forEach((name, index) => {
    if (!name) return;
    name.style[index ? 'marginRight' : 'marginLeft'] = '';
    name.style.width = '';
    const text = name.querySelector('.text');
    if (text) text.style.translate = '';
  });
  if (!fsmSubsVisible() || columns.some(column => !column) || !cards[0]?.clientHeight) {
    columns.forEach(column => { if (column) column.hidden = true; });
    return 0;
  }
  // 2. 칸 크기·간격은 팀 칸 높이 기준(칸 약 10%, 간격 약 6.5% -> 5칸 기둥이 팀 칸 높이의 약 77%).
  //    점수판 배율·화면 배율을 곱한 실제 화면 픽셀에 칸과 간격을 정수로 맞춰 간격이 들쭉날쭉하거나 흐려지지 않게 한다.
  const height = cards[0].clientHeight;
  const view = cards[0].ownerDocument.defaultView || window;
  const pixel = (cards[0].getBoundingClientRect().height / cards[0].offsetHeight || 1) * (view.devicePixelRatio || 1);
  const inset = Math.round(height * .2);
  const columnMax = FSM_SUBS_FIVE_ROW_THEMES.includes(_currentTheme) ? 5 : FSM_SUBS_COLUMN_MAX;
  const layouts = ['home', 'away'].map(side => {
    const { total, used } = fsmSubsCounts(side);
    const cols = Math.ceil(total / columnMax);
    return { total, used, cols, rows: Math.ceil(total / cols) };
  });
  // 한 기둥이 6칸이 되어도 5칸일 때 칸 크기를 지킨다. 양 팀 칸 크기는 같게 둔다(많은 쪽 기준).
  //   1) 팀 칸 높이의 85% 안에 들도록 간격을 칸의 절반(내림)까지 줄이고(5px 칸 -> 2px 간격, 위아래 여백 확보)
  //   2) 그래도 90%를 넘으면(팀 칸이 낮은 테마) 간격을 칸의 1/4까지 더 줄이고
  //   3) 그래도 넘치면 팀 칸 높이 전체(팀컬러 띠 등 테두리 제외)까지 허용하고, 그래도 넘칠 때만 칸을 줄인다.
  const maxRows = Math.max(...layouts.map(layout => layout.rows));
  let gapPx = Math.max(1, Math.round(height * .065 * pixel));
  let sizePx = Math.max(3, Math.round(height * .1 * pixel));
  const columnPx = () => sizePx * maxRows + gapPx * (maxRows - 1);
  while (columnPx() > height * .85 * pixel && gapPx > Math.max(1, Math.floor(sizePx / 2))) gapPx--;
  while (columnPx() > height * .9 * pixel && gapPx > Math.max(1, Math.round(sizePx / 4))) gapPx--;
  while (sizePx > 3 && columnPx() > height * pixel) {
    sizePx--;
    gapPx = Math.min(gapPx, Math.max(1, Math.floor(sizePx / 2)));
  }
  const size = sizePx / pixel, gap = gapPx / pixel;
  layouts.forEach(layout => { layout.width = layout.cols * size + (layout.cols - 1) * gap; });
  const maxWidth = Math.max(...layouts.map(layout => layout.width));
  // J리그 원호처럼 팀 칸 바깥 끝 장식이 기둥 자리까지 들어오면 그만큼 더 늘려 장식을 바깥으로 민다(syncFsmSubsDecorClearance).
  const decorKey = `${_currentTheme}|${height}|${sizePx}|${gapPx}|${maxRows}`;
  const subsLayout = fsmSubsLayout();
  if (subsLayout.decor.key !== decorKey) subsLayout.decor = { key: decorKey, extra: 0 };
  const width = Math.ceil(inset * 2 + maxWidth) + subsLayout.decor.extra;
  subsLayout.addedWidth = width;
  // 3. 칸 생성(장수가 바뀔 때만) + 크기. 칸은 기둥마다 고르게 나누고 남는 칸은 바깥쪽 기둥부터 하나씩 더 준다.
  //    짧은 기둥은 CSS에서 긴 기둥 높이의 가운데에 놓인다. 사용한 칸은 바깥쪽 기둥 위에서부터 채운다.
  columns.forEach((column, index) => {
    const { total, used, cols, rows, width: columnWidth } = layouts[index];
    const signature = `${total}/${cols}`;
    const dots = [...column.querySelectorAll('.fsm-subs-dot')];
    if (column.dataset.signature === signature && dots.length === total) {
      // 칸 수가 그대로면 칸을 다시 만들지 않아야 새로 채워진 칸의 색이 부드럽게 바뀐다.
      dots.forEach((dot, slot) => dot.classList.toggle('used', slot < used));
    } else {
      let slot = 0;
      column.replaceChildren(...Array.from({ length: cols }, (_, col) => {
        const group = document.createElement('span');
        group.className = 'fsm-subs-col';
        const count = Math.floor(total / cols) + (col < total % cols ? 1 : 0);
        group.append(...Array.from({ length: count }, () => {
          const dot = document.createElement('span');
          dot.className = slot++ < used ? 'fsm-subs-dot used' : 'fsm-subs-dot';
          return dot;
        }));
        return group;
      }));
      column.dataset.signature = signature;
    }
    column.hidden = false;
    // 짧은 기둥은 긴 기둥 높이의 가운데에 둔다. 반 칸 차이가 화면 픽셀 반쪽이 되면 점이 흐려지므로 정수 화면 픽셀로 내린다.
    [...column.children].forEach(group => {
      group.style.marginTop = `${Math.floor((rows - group.children.length) * (sizePx + gapPx) / 2) / pixel}px`;
    });
    column.style.setProperty('--fsm-subs-size', `${size}px`);
    column.style.setProperty('--fsm-subs-gap', `${gap}px`);
    column.style.setProperty('--fsm-subs-rows', rows);
    column.style.setProperty('--fsm-subs-inset', `${inset}px`);
    // 한쪽만 여러 줄이면(친선경기 8장 이상) 줄이 적은 쪽 기둥을 늘어난 공간 가운데에 둬 바깥쪽만 비어 보이지 않게 한다.
    column.style.setProperty('--fsm-subs-center', `${(maxWidth - columnWidth) / 2}px`);
    column.style.width = `${columnWidth}px`;
    column.style.height = `${rows * size + (rows - 1) * gap}px`;
    fadeInFsmSubs(column, `${_currentTheme}|${currentBoard().poll.data?.matchInfo?.fixtureId ?? ''}|${signature}`);
  });
  return width;
}

/**
 * 테마·경기·칸 수가 바뀌면 점 기둥을 새 자리에 놓고 서서히 나타나게 한다. 점의 자리와 크기는 바로 바뀌는데
 * 팀 칸 색은 서서히 바뀌어, 새 색의 점이 이전 색 위에 먼저 떠 있거나 자리를 옮기는 모습이 보였다.
 * @param {string} look 이 값이 이전과 같으면(교체 한 장 추가, 팀 색 변경 등) 아무것도 하지 않는다.
 */
function fadeInFsmSubs(column, look) {
  const previous = column.dataset.look;
  column.dataset.look = look;
  if (!previous || previous === look || !column.animate) return;
  const view = column.ownerDocument.defaultView;
  if (!view || view.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const duration = (parseFloat(getComputedStyle(column).getPropertyValue('--fsm-transition-duration')) || .9) * 1000;
  const owner = currentBoard();
  column.getAnimations().forEach(animation => animation.id === 'fsm-subs-in' && animation.cancel());
  column.classList.add('is-entering'); // 보이지 않는 동안 점 색을 바로 새 색으로 맞춘다
  const animation = column.animate([{ opacity: 0 }, { opacity: 0, offset: .5 }, { opacity: 1 }], { duration, easing: 'ease-out', id: 'fsm-subs-in' });
  // 전환이 막 시작된 때 잰 배경색은 이전 테마 것일 수 있다. 나타나기 직전에 도착 색으로 한 번 더 맞춘다.
  view.setTimeout(() => {
    if (animation.playState === 'idle' || !column.isConnected) return; // 그사이 다시 바뀌어 취소됐다
    runForBoard(owner, repaintFsmSubs);
    void column.offsetWidth;
    [...column.querySelectorAll('.fsm-subs-dot')].forEach(dot => getComputedStyle(dot).backgroundColor);
    column.classList.remove('is-entering');
  }, duration * .45);
}

/**
 * 너비 계산이 끝난 뒤 팀명 칸 바깥쪽 여백에 기둥 폭을 더한다(팀 칸이 같은 폭만큼 넓어져 팀명 폭은 유지).
 * 팀명 칸이 width: 100%처럼 퍼센트 폭이면 여백만큼 줄지 않고 밀려나거나(flex가 아닌 팀 칸) flex 축소 배분이
 * 달라지므로(팀컬러 칩 폭이 1px 바뀜) 폭도 같은 만큼 뺀다. 퍼센트 여부는 Typed OM의 계산값 단위로 판별한다.
 */
function applyFsmSubsMargins(names, width) {
  if (!width) return;
  names.forEach((name, index) => {
    const key = index ? 'marginRight' : 'marginLeft';
    name.style[key] = `${(parseFloat(getComputedStyle(name)[key]) || 0) + width}px`;
    const specified = name.computedStyleMap?.().get('width');
    if (specified?.unit === 'percent') name.style.width = `calc(${specified.value}% - ${width}px)`;
  });
}

/**
 * 요소의 CSS 값 — 전환 애니메이션 중이면 지금 값이 아니라 도착 값을 돌려준다.
 * 팀 색 맞바꾸기처럼 팀 칸 배경·글자색이 0.9초 동안 바뀌는 중에 계산해도 바뀐 뒤 색으로 점 색을 정하기 위함.
 */
function fsmSubsTargetStyle(node, property) {
  const camel = property.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
  const transition = node.getAnimations?.().find(animation => animation.transitionProperty === property);
  const frames = transition?.effect?.getKeyframes?.();
  return frames?.length ? frames[frames.length - 1][camel] || getComputedStyle(node)[camel] : getComputedStyle(node)[camel];
}

/** 팀명 글자의 도착 색 — 글자색은 팀 칸에서 상속되므로 글자부터 팀 칸까지 전환 중인 color를 찾는다. */
function fsmSubsInk(text, card) {
  const current = getComputedStyle(text).color;
  for (let node = text; node; node = node.parentElement) {
    // 팀명이 자기 색을 따로 가지면(J리그 흰 팀명 + 팀 칸은 등번호 색) 위쪽 요소의 색 전환은 팀명 색과 무관하다.
    if (getComputedStyle(node).color !== current) break;
    if (node.getAnimations?.().some(animation => animation.transitionProperty === 'color')) return fsmSubsTargetStyle(node, 'color');
    if (node === card) break;
  }
  return getComputedStyle(text).color;
}

/**
 * 선형 그라데이션에서 화면 위 한 점의 색. 방향(to left, to left bottom, 각도)과 색 위치(%)를 반영한다.
 * 계산할 수 없는 형식(방사형, 길이 단위 위치 등)이면 null.
 */
function fsmSubsGradientColorAt(image, rect, x, y) {
  const body = image.match(/^linear-gradient\((.*)\)$/)?.[1];
  if (!body) return null;
  // 색 안의 쉼표(rgb(...))를 건너뛰고 최상위 쉼표로만 나눈다.
  const parts = [];
  let depth = 0, start = 0;
  for (let i = 0; i < body.length; i++) {
    if (body[i] === '(') depth++;
    else if (body[i] === ')') depth--;
    else if (body[i] === ',' && !depth) { parts.push(body.slice(start, i).trim()); start = i + 1; }
  }
  parts.push(body.slice(start).trim());
  const w = rect.width, h = rect.height;
  let dx = 0, dy = 1;
  const head = parts[0];
  if (/^to\s/.test(head)) {
    parts.shift();
    const sx = /left/.test(head) ? -1 : /right/.test(head) ? 1 : 0;
    const sy = /top/.test(head) ? -1 : /bottom/.test(head) ? 1 : 0;
    // 모서리 방향은 이웃한 두 모서리를 잇는 대각선에 수직인 방향이다(CSS 명세).
    if (sx && sy) [dx, dy] = [sx * h, sy * w]; else [dx, dy] = [sx, sy];
  } else if (/^-?[\d.]+(deg|turn|rad)$/.test(head)) {
    parts.shift();
    const value = parseFloat(head);
    const rad = head.endsWith('turn') ? value * 2 * Math.PI : head.endsWith('rad') ? value : value * Math.PI / 180;
    [dx, dy] = [Math.sin(rad), -Math.cos(rad)];
  }
  const length = Math.hypot(dx, dy) || 1;
  [dx, dy] = [dx / length, dy / length];
  const span = Math.abs(w * dx) + Math.abs(h * dy) || 1;
  const t = ((x - (rect.left + w / 2)) * dx + (y - (rect.top + h / 2)) * dy) / span + .5;
  const stops = parts.map(part => {
    const position = part.match(/\s(-?[\d.]+)%$/);
    if (/\d(px|em|rem)$/.test(part)) return null;
    return { color: parseAnyColor(position ? part.slice(0, position.index) : part), at: position ? parseFloat(position[1]) / 100 : null };
  });
  if (stops.length < 2 || stops.some(stop => !stop?.color)) return null;
  // 위치가 없는 색은 앞뒤 위치 사이에 고르게 둔다.
  stops[0].at ??= 0;
  stops[stops.length - 1].at ??= 1;
  for (let i = 1; i < stops.length - 1; i++) {
    if (stops[i].at !== null) continue;
    let j = i;
    while (stops[j].at === null) j++;
    for (let k = i; k < j; k++) stops[k].at = stops[i - 1].at + (stops[j].at - stops[i - 1].at) * (k - i + 1) / (j - i + 1);
  }
  if (t <= stops[0].at) return stops[0].color;
  for (let i = 1; i < stops.length; i++) {
    if (t > stops[i].at) continue;
    const a = stops[i - 1], b = stops[i], ratio = b.at > a.at ? (t - a.at) / (b.at - a.at) : 1;
    const mix = key => Math.round(a.color[key] + (b.color[key] - a.color[key]) * ratio);
    return { r: mix('r'), g: mix('g'), b: mix('b'), a: Math.min(a.color.a ?? 1, b.color.a ?? 1) };
  }
  return stops[stops.length - 1].color;
}

/**
 * 팀 칸 색을 ::before/::after로 칠하는 테마(벨라루스)에서 기둥 자리를 덮는 의사 요소의 불투명 배경색. 없으면 null.
 * 의사 요소는 화면 위치를 직접 잴 수 없어, 요소 안쪽 기준 배치 값(left/top/width/height)으로 계산한다.
 */
function fsmSubsPseudoBackground(node, dots) {
  if (!dots?.width || !node.offsetWidth) return null;
  const rect = node.getBoundingClientRect();
  const scale = rect.width / node.offsetWidth || 1;
  const x = (dots.left + dots.width / 2 - rect.left) / scale - node.clientLeft;
  const y = (dots.top + dots.height / 2 - rect.top) / scale - node.clientTop;
  for (const pseudo of ['::after', '::before']) {
    const style = getComputedStyle(node, pseudo);
    if (style.content === 'none' || style.display === 'none' || style.position !== 'absolute') continue;
    const [left, top, width, height] = ['left', 'top', 'width', 'height'].map(key => parseFloat(style[key]));
    if (!(x >= left && x <= left + width && y >= top && y <= top + height)) continue;
    const color = parseAnyColor(style.backgroundColor);
    if (color && color.a >= .99) return color;
  }
  return null;
}

/**
 * 기둥 뒤 팀 칸 배경색 — 팀 칸부터 점수판까지 올라가며 처음 만나는 불투명 배경색.
 * 그라데이션이면 기둥 가운데 자리의 색(에레디비시 to left, 엘리테세리엔 대각선처럼 방향이 테마마다 다르다).
 * 계산할 수 없는 그라데이션이면 바깥쪽 끝 색.
 */
function fsmSubsBackground(card, side, column) {
  const board = card.closest('.fsm-board');
  const dots = column?.getBoundingClientRect();
  for (let node = card; node && board?.contains(node); node = node.parentElement) {
    const painted = fsmSubsPseudoBackground(node, dots);
    if (painted) return painted;
    const style = getComputedStyle(node);
    const color = parseAnyColor(fsmSubsTargetStyle(node, 'background-color'));
    if (color && color.a >= .99) return color;
    const image = style.backgroundImage;
    const layer = image.startsWith('linear-gradient(') ? image.slice(0, fsmSubsLayerEnd(image)) : '';
    const local = layer && dots?.width
      ? fsmSubsGradientColorAt(layer, node.getBoundingClientRect(), dots.left + dots.width / 2, dots.top + dots.height / 2) : null;
    if (local && (local.a ?? 1) >= .99) return local;
    const stops = image.match(/rgba?\([^)]+\)/g);
    if (stops?.length) {
      const edge = parseAnyColor(side === 'home' ? stops[0] : stops[stops.length - 1]);
      if (edge && edge.a >= .99) return edge;
    }
    if (node === board) break;
  }
  return null;
}

/** 여러 겹 background-image에서 첫 겹이 끝나는 위치(괄호 짝 기준). */
function fsmSubsLayerEnd(image) {
  let depth = 0;
  for (let i = 0; i < image.length; i++) {
    if (image[i] === '(') depth++;
    else if (image[i] === ')' && !--depth) return i + 1;
  }
  return image.length;
}

/**
 * 기둥 색: 사용한 칸은 팀명 글자색(기둥 자리 배경에 묻히면 팀 대표색 등), 남은 칸은 기둥 자리 배경을 한 단계 어둡게(아주 어두운 칸은 밝게).
 * 배경을 알 수 없으면(투명 칸 위 이미지 등) 팀명 글자색을 반투명으로 쓴다.
 */
function fsmSubsPaint(card, index, column, text) {
  const side = index ? 'away' : 'home';
  const bg = fsmSubsBackground(card, side, column);
  let ink = fsmSubsInk(text, card);
  // 에레디비시처럼 팀 칸이 그라데이션이라 기둥 자리(바깥 끝) 색이 팀명 뒤 색과 다르면 팀명 글자색이 묻힐 수 있다
  // (흰 바깥 끝 + 흰 팀명). 그때는 팀 대표색 -> 등번호 색 -> 검정/흰색 순으로 기둥 자리 배경과 3:1 이상인 색을 쓴다.
  if (bg) {
    const bgCss = `rgb(${bg.r}, ${bg.g}, ${bg.b})`;
    const minContrast = typeof TEAM_COLOR_MIN_TEXT_CONTRAST === 'number' ? TEAM_COLOR_MIN_TEXT_CONTRAST : 3;
    if (teamColorContrastRatio(ink, bgCss) < minContrast) {
      const board = card.closest('.fsm-board');
      const candidates = [`--fsm-${side}-primary-color`, `--fsm-${side}-number-color`]
        .map(name => board?.style.getPropertyValue(name).trim())
        .concat(teamColorContrastRatio('#000000', bgCss) >= teamColorContrastRatio('#ffffff', bgCss) ? '#000000' : '#ffffff');
      ink = candidates.find(color => color && teamColorContrastRatio(color, bgCss) >= minContrast) || ink;
    }
  }
  let off = `color-mix(in srgb, ${ink} 30%, transparent)`;
  if (bg) {
    // 기본은 한 단계(어두운 칸은 22% 밝게, 그 외 28% 어둡게). 검정·흰색처럼 끝 색이면 그만큼으로는 안 보이므로
    // 어두운 칸 기준은 밝기 100(J리그 진회색 칸에서 더 어두운 점은 구멍처럼 묻혀 밝은 쪽으로 섞는다).
    // 배경과의 명도 대비가 2.2:1이 될 때까지 더 섞는다(팀 색 맞바꾸기 등으로 배경이 바뀌어도 남은 칸이 보이게).
    const luma = .299 * bg.r + .587 * bg.g + .114 * bg.b;
    const target = luma < 100 ? 255 : 0;
    const hex = rgb => '#' + rgb.map(value => value.toString(16).padStart(2, '0')).join('');
    const base = hex([bg.r, bg.g, bg.b]);
    let amount = luma < 100 ? .22 : .28, rgb;
    do {
      rgb = [bg.r, bg.g, bg.b].map(value => Math.round(value + (target - value) * amount));
      amount += .04;
    } while (amount <= .7 && teamColorContrastRatio(base, hex(rgb)) < 2.2);
    off = `rgb(${rgb.join(', ')})`;
  }
  column.style.setProperty('--fsm-subs-used', ink);
  column.style.setProperty('--fsm-subs-unused', off);
}

// 테마 전환·팀 색 맞바꾸기 등 점수판 전환이 끝나면 점 위치(세로 가운데, 로고·장식 피하기)와 색을 다시 맞춘다.
// 전환 도중(테마 CSS가 막 바뀐 프레임 등)에 잰 값이 그대로 남아 새로고침 전까지 흰 점으로 보이거나(프리미어리그 -> 챔피언십)
// 팀 칸 높이가 바뀌기 전 위치에 남아 J리그 원호에 걸치던 문제.
const fsmSubsRepaintBoards = new Set();
document.addEventListener('transitionend', event => {
  if (!event.target.closest?.('.fsm-board') || event.target.closest('.fsm-subs')) return;
  const owner = boardOfNode(event.target);
  if (!owner || fsmSubsRepaintBoards.has(owner) || !fsmSubsVisible()) return;
  fsmSubsRepaintBoards.add(owner);
  requestAnimationFrame(() => {
    fsmSubsRepaintBoards.delete(owner);
    runForBoard(owner, repaintFsmSubs);
  });
});

/** 지금 다루는 점수판의 교체 점 위치와 색을 다시 맞춘다. */
function repaintFsmSubs() {
    const cards = ['homeCard', 'awayCard'].map(id => currentBoardPart(id));
    if (cards.some(card => !card)) return;
    syncFsmSubsColors(cards, cards.map(card => card.querySelector('.team-name .text')));
}

/**
 * 팀명을 기둥 쪽(바깥)으로 옮길 거리(px, 점수판 배율 적용 전). 팀명은 원래 기둥을 뺀 팀명 칸 가운데에 있어서,
 * 로고가 팀 칸 밖에 있는 대부분의 테마에서 팀 칸 가운데보다 점수 쪽으로 치우쳐 보였다(챔피언십 등).
 * 눈에 보이는 팀 칸 영역 = 팀 칸 바깥 끝(로고·바깥쪽 팀컬러 칩이 덮으면 그 안쪽)부터
 * 점수 쪽 끝(안쪽 팀컬러 칩이 있으면 그 앞)까지이고, 기둥은 이 영역 안에 포함해 가운데를 잡는다.
 * 프리미어리그처럼 점수 칸이 팀 칸 위로 겹치고 팀컬러 세로줄이 없는 테마는 옮기지 않는다(0).
 * 바깥쪽으로만 옮기고, 늘린 폭의 절반과 팀명이 팀명 칸 끝(기둥과 바깥 여백만큼 떨어진 자리)에 닿는 거리를 넘지 않는다.
 */
function fsmSubsVisibleCenterShift(card, index, name, text, column, scale) {
  const doc = card.ownerDocument;
  const rect = card.getBoundingClientRect();
  const sign = index ? -1 : 1; // 홈: 바깥 = 왼쪽, 원정: 바깥 = 오른쪽
  let outer = index ? rect.right : rect.left;
  let inner = index ? rect.left : rect.right;
  const middle = (rect.left + rect.right) / 2;
  const overlaps = other => other?.width && other.right > rect.left + .5 && other.left < rect.right - .5;
  // 바깥 끝을 덮는 로고, 바깥쪽 절반에 있는 팀컬러 칩(러시아컵 등)은 보이는 영역에서 뺀다.
  const logo = fsmDocPart(doc, index ? 'team-logo-right' : 'team-logo-left')?.getBoundingClientRect();
  const chip = fsmDocPart(doc, index ? 'awayColor' : 'homeColor')?.getBoundingClientRect();
  const score = fsmDocPart(doc, index ? 'team-score-right' : 'team-score-left')?.getBoundingClientRect();
  const innerEdge = other => (index ? other.right : other.left);
  const outerEdge = other => (index ? other.left : other.right);
  if (overlaps(logo)) outer = sign > 0 ? Math.max(outer, outerEdge(logo)) : Math.min(outer, outerEdge(logo));
  if (overlaps(chip)) {
    const chipCenter = (chip.left + chip.right) / 2;
    if ((chipCenter - middle) * sign < 0) outer = sign > 0 ? Math.max(outer, outerEdge(chip)) : Math.min(outer, outerEdge(chip));
    else inner = sign > 0 ? Math.min(inner, innerEdge(chip)) : Math.max(inner, innerEdge(chip));
  }
  // 프리미어리그·세리에 A·루마니아처럼 점수 칸이 팀 칸 위로 겹치는 테마는 옮기지 않는다(사용자 결정 2026-12-26).
  // 벨기에·러시아처럼 점수 칸 앞에 팀컬러 세로줄이 있으면 팀 칸이 그 줄에서 반듯하게 끝나므로 가운데를 맞춘다.
  const innerBar = overlaps(chip) && chip.height > rect.height * .9 && ((chip.left + chip.right) / 2 - middle) * sign > 0;
  if (overlaps(score) && !innerBar) return 0;
  const box = text.getBoundingClientRect();
  const want = ((box.left + box.right) / 2 - (outer + inner) / 2) * sign / scale;
  const value = property => parseFloat(column.style.getPropertyValue(property)) || 0;
  const room = (index ? name.offsetWidth - text.offsetLeft - text.offsetWidth : text.offsetLeft)
    + value('--fsm-subs-center') - value('--fsm-subs-shift');
  return Math.max(0, Math.min(want, fsmSubsLayout().addedWidth / 2, room));
}

/** 기둥 위치(팀 칸 세로 가운데, 로고·장식 피하기, 화면 픽셀 맞춤)와 색을 맞춘다. */
function syncFsmSubsColors(cards, texts) {
  let clearance = 0;
  cards.forEach((card, index) => {
    const column = card?.querySelector('.team-name .fsm-subs');
    if (!column || column.hidden) return;
    // 팀명 칸이 테마별로 위아래 여백을 두는 경우가 있어 세로 위치는 팀 칸(테두리 안쪽) 가운데에 맞춘다.
    const name = column.parentElement;
    const scale = card.getBoundingClientRect().height / card.offsetHeight || 1;
    const dpr = (card.ownerDocument.defaultView || window).devicePixelRatio || 1;
    const snap = value => Math.round(value * dpr) / dpr;
    const cardCenter = card.getBoundingClientRect().top + (card.clientTop + card.clientHeight / 2) * scale;
    const columnTop = snap(cardCenter - column.getBoundingClientRect().height / 2);
    column.style.top = `${(columnTop - name.getBoundingClientRect().top) / scale}px`;
    // 유로처럼 로고가 팀 칸 바깥 끝을 덮는 테마는 로고에 가리지 않도록 그만큼 팀명 쪽으로 옮긴다.
    column.style.removeProperty('--fsm-subs-shift');
    const logo = fsmDocPart(card.ownerDocument, index ? 'team-logo-right' : 'team-logo-left')?.getBoundingClientRect();
    const dots = column.getBoundingClientRect();
    if (logo?.width && logo.bottom > dots.top && logo.top < dots.bottom && logo.right > dots.left && logo.left < dots.right) {
      const inset = parseFloat(column.style.getPropertyValue('--fsm-subs-inset')) || 0;
      const overlap = (index ? dots.right - logo.left : logo.right - dots.left) / scale;
      column.style.setProperty('--fsm-subs-shift', `${Math.ceil(overlap + inset / 2)}px`);
    }
    // 가로 위치도 화면 픽셀에 맞춘다(홈은 shift가 커질수록 오른쪽, 원정은 왼쪽으로 이동).
    const left = column.getBoundingClientRect().left;
    const nudge = (snap(left) - left) / scale;
    if (Math.abs(nudge) > .001) {
      const shift = parseFloat(column.style.getPropertyValue('--fsm-subs-shift')) || 0;
      column.style.setProperty('--fsm-subs-shift', `${shift + (index ? -nudge : nudge)}px`);
    }
    const text = texts[index];
    if (!FSM_SUBS_CENTER_TEXT_THEMES.includes(_currentTheme) && text) {
      // 그 외 테마: 기둥까지 포함한, 팀 칸에서 눈에 보이는 영역의 가운데에 팀명을 둔다(fsmSubsVisibleCenterShift).
      text.style.translate = '';
      const shift = fsmSubsVisibleCenterShift(card, index, name, text, column, scale);
      text.style.translate = shift > .5 ? `${index ? shift : -shift}px 0` : '';
    }
    if (FSM_SUBS_CENTER_TEXT_THEMES.includes(_currentTheme)) {
      // 화면 위치(getBoundingClientRect)는 이미 옮긴 값과 팀 칸 너비 전환 중간값이 섞여, 다시 맞출 때마다 팀명이
      // 조금씩 안쪽으로 밀려 보였다. 배치 값(offsetLeft/offsetWidth, 변형 무시)과 기둥 CSS 값으로만 계산해 몇 번을 다시 맞춰도 같게 한다.
      const value = property => parseFloat(column.style.getPropertyValue(property)) || 0;
      // 기둥은 팀명 칸 바깥 끝에서 (바깥 여백 + 가운데 정렬 여백 - 로고/픽셀 보정)만큼 떨어져 있고, 팀명과도 바깥 여백만큼은 띄운다.
      const columnGap = value('--fsm-subs-center') - value('--fsm-subs-shift');
      const room = (index ? name.offsetWidth - text.offsetLeft - text.offsetWidth : text.offsetLeft) + columnGap;
      const shift = Math.max(0, Math.min(fsmSubsLayout().addedWidth / 2, room));
      text.style.translate = shift > .5 ? `${index ? shift : -shift}px 0` : '';
    }
    // 장식과 겹치면 필요한 폭을 기록하고 다음 프레임에 한 번 더 그린다(폭이 늘어나는 쪽으로만 바뀌어 반복되지 않는다).
    clearance = Math.max(clearance, Math.ceil(fsmSubsDecorClearance(card, column, index ? -1 : 1) / scale));
    fsmSubsPaint(card, index, column, texts[index]);
  });
  if (clearance > 0) {
    // 장식 경계에 딱 붙지 않게 로고를 피할 때처럼 기둥 바깥 여백의 절반만큼 더 띄운다.
    const card = cards.find(Boolean);
    fsmSubsLayout().decor.extra += clearance + Math.ceil(Math.round(card.clientHeight * .2) / 2);
    const owner = currentBoard();
    requestAnimationFrame(() => runForBoard(owner, () => window.fsmBoardRender?.()));
  }
}

// 메뉴/설정에서 교체 장수 표시를 켜고 끄면 점수판을 다시 그린다.
document.addEventListener('settings:change', event => {
  if (event.detail?.category === 'scoreboardSubs' && typeof render === 'function') render();
});

// 브라우저 확대/축소나 다른 배율의 모니터로 옮겨 화면 배율(devicePixelRatio)이 바뀌어도 점 크기를 화면 픽셀 정수로 다시 맞춘다.
// (점수판 배율 변경은 render.js applyBoardScale에서 다시 계산)
// 화면 크기가 그대로여도 바뀔 수 있어 resize 대신 현재 배율의 resolution 미디어 쿼리 변경을 지켜본다.
(function watchFsmSubsPixelRatio() {
  matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener('change', () => {
    if (fsmSubsVisible()) forEachStagedBoard(() => fsmBoardRender());
    watchFsmSubsPixelRatio();
  }, { once: true });
})();

/**
 * 두 팀 이름과 점수·로고의 실제 표시 경계를 측정해 테마별 점수판 너비를 보정한다.
 * 허용 너비 안에서 팀명 공간을 먼저 확보하고, 필요한 경우 글꼴 크기와 세로 위치를 맞춘다.
 * 경기 데이터는 바꾸지 않고 점수판 요소의 크기·스타일만 갱신한다.
 */
function adjustScoreboardWidth(doc = document) {
  // 설정 미리보기는 숨은 원본 대신 iframe 안의 카드와 점수 폭으로 계산한다.
  const board = fsmDocBoard(doc);
  const scoreboard = board?.querySelector('.scoreboard-main');
  const cards = [fsmDocPart(doc, 'homeCard'), fsmDocPart(doc, 'awayCard')];
  const names = cards.map(card => card?.querySelector('.team-name'));
  const texts = names.map(name => name?.querySelector('.text'));
  if (!scoreboard || texts.some(text => !text)) return;
  const limits = FSM_WIDTH_LIMITS;
  // 교체 장수 기둥은 팀 칸 바깥쪽에 덧붙이므로 팀명 영역과 별도로 팀 칸·점수판 너비에 더한다.
  const subsWidth = syncFsmSubsColumns(cards, names);
  // 모든 테마의 실제 좌우 패딩을 너비 계산에 사용하는 설정과 동기화한다.
  board.style.setProperty('--fsm-team-name-padding', `${limits.teamPadding / 2}px`);
  // 이전 렌더링 결과와 무관하게 원래 글꼴 크기로 측정한다.
  texts.forEach(text => {
    text.style.fontSize = limits.maxFont + 'px';
    text.style.width = 'max-content';
  });
  const widths = texts.map(text => text.scrollWidth);
  // 점수판이 여러 개면 긴 이름과 짧은 이름일 때의 폭을 모두 재 둔다. 자동 배율이 화면을 바꾸지 않고 비교한다(render.js fitBoards).
  const levelWidths = doc === document && boards.length > 1 ? [0, 1].map(level => texts.map((text, index) => {
    const side = index ? 'away' : 'home', shown = scoreboardTeamLabel(side), label = scoreboardTeamLabel(side, level);
    if (label === shown) return widths[index];
    writeFsmTeamName(text, label);
    const width = text.scrollWidth;
    writeFsmTeamName(text, shown);
    return width;
  })) : null;
  texts.forEach(text => { text.style.width = ''; });
  if (_currentTheme === 'jleague') {
    // 글자의 실제 높이에서 원호가 차지하는 최대 폭을 구해 최소한의 여백만 확보한다.
    const radius = cards[0].clientHeight;
    const context = doc.createElement('canvas').getContext('2d');
    const inkHeight = Math.max(...texts.map(text => {
      const style = getComputedStyle(text);
      context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const metrics = context.measureText(text.textContent);
      return metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent;
    }));
    const reach = Math.min(radius, (radius + inkHeight) / 2);
    const padding = Math.ceil(radius - Math.sqrt(Math.max(0, radius * radius - reach * reach)) + 3);
    board.style.setProperty('--fsm-jleague-name-padding', `${Math.max(16, padding)}px`);
  }
  // 합산 점수가 표시되는 경우 이를 포함해 실제 테마 영역을 측정한다.
  const fixedWidth = Array.from(scoreboard.children).reduce((sum, child) => {
    const style = getComputedStyle(child);
    if (cards.includes(child) || style.position === 'absolute' || style.display === 'none') return sum;
    return sum + child.offsetWidth + (parseFloat(style.marginLeft) || 0) + (parseFloat(style.marginRight) || 0);
  }, 0);
  board.style.removeProperty('--fsm-name-reserved-width');
  board.style.removeProperty('--fsm-score-overlap');
  if (_currentTheme === 'mls') board.style.setProperty('--fsm-name-reserved-width', '28px');
  if (_currentTheme === 'eredivisie') board.style.setProperty('--fsm-name-reserved-width', '8px');
  if (_currentTheme === 'unl') {
    // 회전된 로고 박스의 안쪽 꼭짓점까지는 팀명 영역에서 제외한다.
    const scale = scoreboard.getBoundingClientRect().width / scoreboard.offsetWidth || 1;
    const homeLogo = fsmDocPart(doc, 'team-logo-left').getBoundingClientRect();
    const awayLogo = fsmDocPart(doc, 'team-logo-right').getBoundingClientRect();
    const overlap = Math.max(0,
      (homeLogo.right - cards[0].getBoundingClientRect().left) / scale,
      (cards[1].getBoundingClientRect().right - awayLogo.left) / scale);
    board.style.setProperty('--fsm-name-reserved-width', `${overlap}px`);
  }
  if (FSM_SCORE_OVERLAP_THEMES.includes(_currentTheme)) {
    // 절대 위치의 점수 영역이 팀 카드와 겹치므로 실제 표시 경계를 기준으로
    // 세리에 A의 기울기까지 반영하여 바깥쪽 팀명 영역을 계산한다.
    const scale = scoreboard.getBoundingClientRect().width / scoreboard.offsetWidth || 1;
    const homeScore = (board.dataset.fsmAggregate === 'true' && _currentTheme !== 'czech' ? fsmDocPart(doc, 'totalScoreLeft').parentElement : fsmDocPart(doc, 'team-score-left')).getBoundingClientRect();
    const awayScore = (board.dataset.fsmAggregate === 'true' && _currentTheme !== 'czech' ? fsmDocPart(doc, 'totalScoreRight').parentElement : fsmDocPart(doc, 'team-score-right')).getBoundingClientRect();
    const overlap = Math.max(0,
      (cards[0].getBoundingClientRect().right - homeScore.left) / scale,
      (awayScore.right - cards[1].getBoundingClientRect().left) / scale);
    board.style.setProperty('--fsm-score-overlap', overlap + 'px');
    let danishWidth = 0;
    if (_currentTheme === 'danish') {
      // 타이머와 팀컬러의 실제 높이에 같은 기울기를 적용한다.
      const slope = parseFloat(getComputedStyle(board).getPropertyValue('--danish-slope')) || .3;
      const clock = board.querySelector('.time');
      const chip = board.querySelector('[data-fsm-part="homeColor"]');
      board.style.setProperty('--danish-timer-inset', `${clock.offsetHeight * slope}px`);
      board.style.setProperty('--danish-team-color-width', `${chip.offsetHeight * slope}px`);
      // 삼각형의 위쪽 바깥 꼭짓점까지 제외한 영역 안에서 팀명을 정렬한다.
      const homeEdge = board.querySelector('[data-fsm-part="homeColor"]').getBoundingClientRect().left;
      const awayEdge = board.querySelector('[data-fsm-part="awayColor"]').getBoundingClientRect().right;
      danishWidth = Math.max(
        (cards[0].getBoundingClientRect().right - homeEdge) / scale,
        (awayEdge - cards[1].getBoundingClientRect().left) / scale) - overlap;
    }
    // 사선이 팀명 칸을 덮는 최대 폭을 빼면 위아래 중 짧은 변의 유효 너비가 된다.
    let eliteserienInset = 0;
    if (_currentTheme === 'eliteserien') {
      const angle = parseFloat(getComputedStyle(board).getPropertyValue('--eliteserien-angle'));
      eliteserienInset = board.querySelector('.score-div').offsetHeight * Math.abs(Math.tan(angle * Math.PI / 180));
      board.style.setProperty('--eliteserien-inset', eliteserienInset + 'px');
    }
    const reserved = overlap + (_currentTheme === 'eliteserien' ? eliteserienInset : _currentTheme === 'russiancup' ? cards[0].clientHeight : _currentTheme === 'danish' ? danishWidth : _currentTheme === 'wc26' ? 41 : FSM_NAME_CHIP_7PX_THEMES.includes(_currentTheme) ? 7 : _currentTheme === 'ligaportugal' ? 16 : FSM_NAME_CHIP_8PX_THEMES.includes(_currentTheme) ? 8 : 0);
    board.style.setProperty('--fsm-name-reserved-width', reserved + 'px');
  }
  const reservedWidth = parseFloat(getComputedStyle(board).getPropertyValue('--fsm-name-reserved-width')) || 0;
  const requestedTeamFor = nameWidths => Math.max(limits.minTeam, ...nameWidths.map((width, index) => {
    const style = getComputedStyle(names[index]);
    const padding = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
    // 점수 영역을 위해 이미 확보한 여백은 중복해서 더하지 않는다.
    const margin = Math.max(0,
      (parseFloat(style.marginLeft) || 0) + (parseFloat(style.marginRight) || 0) - reservedWidth);
    return width + Math.max(_currentTheme === 'jleague' ? 32 : limits.teamPadding, padding + margin) + reservedWidth;
  })) + subsWidth;
  // 합계 칸이 추가되어도 기존 팀명 공간을 유지하도록 최대 너비에 표시 폭을 더한다.
  const aggregateWidth = board.dataset.fsmAggregate === 'true'
    ? Array.from(board.querySelectorAll('.total-score')).reduce((sum, node) => sum + node.offsetWidth, 0)
    : 0;
  // 중앙 배경을 실제 점수·로고·합계 칸 너비로 이어 배율에 따라 벌어지는 이음새를 막는다.
  const centerBackgroundWidth = Array.from(board.querySelectorAll('.team-score, .score-div'))
    .reduce((sum, node) => sum + node.offsetWidth, aggregateWidth);
  board.style.setProperty('--fsm-center-background-width', `${centerBackgroundWidth}px`);
  const boardWidthFor = nameWidths => Math.min(limits.maxBoard + aggregateWidth + 2 * subsWidth,
    Math.max(limits.minBoard + 2 * subsWidth, fixedWidth + 2 * requestedTeamFor(nameWidths)), fixedWidth + 2 * (limits.maxTeam + subsWidth));
  const boardWidth = boardWidthFor(widths);
  // 아래에서 여백과 폭을 바꾸면 계산 기준이 달라지므로 같은 자리에서 함께 구한다.
  const nameBoardWidths = levelWidths?.map(boardWidthFor) ?? null;
  const teamWidth = Math.max(0, (boardWidth - fixedWidth) / 2);
  applyFsmSubsMargins(names, subsWidth);
  cards.forEach(card => { card.style.width = teamWidth + 'px'; });
  scoreboard.style.width = boardWidth + 'px';
  if (doc === document) setBoardNameWidths(nameBoardWidths);
  // 브라우저·점수판 배율이 달라도 합계 이음새의 겹침은 실제 화면 2px로 유지한다.
  const paintScale = scoreboard.getBoundingClientRect().width / scoreboard.offsetWidth;
  if (paintScale > 0) board.style.setProperty('--fsm-aggregate-join-bleed', `${2 / paintScale / (window.devicePixelRatio || 1)}px`);
  if (board.dataset.fsmAggregate === 'true') board.querySelectorAll('.total-score').forEach(node => {
    const paint = getComputedStyle(node);
    const solid = paint.backgroundImage === 'none' && parseAnyColor(paint.backgroundColor)?.a === 1;
    node.toggleAttribute('data-fsm-solid-fill', solid);
    node.style.setProperty('--fsm-aggregate-join-color', paint.backgroundColor);
  });
  if (['cnl', 'thirdliga'].includes(_currentTheme)) syncCnlGeometry(board);
  if (_currentTheme === 'uzbek') syncCnlGeometry(board, 32);
  if (_currentTheme === 'ukrainian') {
    // 팀컬러 원호는 로고 원을 감싸고, 점수 칸 원은 점수판 가운데에서 점수 칸(합계 포함) 바깥 위 꼭짓점까지를 반지름으로 한다.
    syncCnlGeometry(board, 28);
    const halfWidth = Array.from(board.querySelectorAll('.team-score, .score-div, .total-score'))
      .reduce((sum, node) => sum + node.offsetWidth, 0) / 2;
    board.style.setProperty('--ukr-score-radius', `${Math.hypot(halfWidth, 24)}px`);
  }
  if (_currentTheme === 'azerbaijan') syncAzerbaijanGeometry(board);
  if (doc === document && _currentTheme === 'ekstraklasa') {
    window.syncEkstraklasaBoundaryPixelGrid();
  }
  const background = board.querySelector('.div-background');
  if (background) background.style.width = boardWidth + 'px';
  // 양쪽 팀 영역에 동일한 최종 너비를 적용한 뒤 글자를 맞춥니다.
  texts.forEach((text, index) => {
    const style = getComputedStyle(names[index]);
    // clientWidth는 정수로 반올림돼 소수 폭이 .5 근처면 교체 장수 점을 켜고 끌 때(1/64px 차이) 글꼴이 1px 달라진다.
    // 실제 소수 폭(테두리 제외)으로 비교하고, 배치 단위(1/64px) 오차로 정수 경계를 넘나들지 않게 1/16px 여유를 둔다.
    const padding = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
    const border = (parseFloat(style.borderLeftWidth) || 0) + (parseFloat(style.borderRightWidth) || 0);
    const usedWidth = parseFloat(style.width) || 0;
    const available = Math.max(0, (style.boxSizing === 'border-box' ? usedWidth - padding - border : usedWidth) + 1 / 16);
    let size = limits.maxFont;
    text.style.width = 'max-content';
    while (text.scrollWidth > available && size > limits.minFont) text.style.fontSize = --size + 'px';
    if (text.scrollWidth > available && available > 0) text.style.fontSize = (size * available / text.scrollWidth) + 'px';
    text.style.width = '';
  });
  syncFsmNameInk(board);
  syncFsmSubsColors(cards, texts);
}


  /** 로고의 확대·이동과 독립된 EFL컵 계열 원형 마스크를 현재 테마와 맞춘다. */
  function syncFsmLogoClip() {
    fsmQueryAll('.fsm-board .team-logo').forEach(box => {
      const wrapper = box.querySelector('.carabao-logo-clip');
      const usesRoundLogo = FSM_ROUND_LOGO_THEMES.includes(_currentTheme);
      if (usesRoundLogo && !wrapper) {
        const img = box.querySelector('img');
        if (!img) return;
        const clip = document.createElement('div');
        clip.className = 'carabao-logo-clip';
        box.append(clip);
        clip.append(img);
      } else if (!usesRoundLogo && wrapper) {
        wrapper.replaceWith(...wrapper.childNodes);
      }
    });
  }

  // 갤러리의 빠른 색 미리보기와 실제 점수판이 같은 글자색을 선택한다.
  function plTeamInk(bg,num) {
    return num && teamColorContrastRatio(bg,num)>=TEAM_COLOR_MIN_TEXT_CONTRAST ? num : getColorContract(bg);
  }

  /** 테마별 팀 컬러 적용 분기 — applyText()와 applyTheme() 양쪽에서 호출. 크로마키 모드면 안전한 색으로 바꿔 적용. */
  function applyTeamColors() {
    const teamColors = Object.fromEntries(Object.entries(state.colors).map(([key, value]) => [key, chromaSafe(value)]));
    syncFsmLogoClip();
    setFsmStyle('.fsm-board .team-name', {color: ''});
    // 이전 테마의 팀컬러·글자색과 카라바오 전용 마감을 현재 테마로 넘기지 않는다.
    setFsmStyle('.fsm-board .team-color', {background: ''});
    setFsmStyle('.fsm-board .teams-left, .fsm-board .teams-right', {color: '', boxShadow: ''});
    // 네이션스리그 분기가 로고 칸에 넣은 팀 컬러 배경을 지운다. 지우지 않으면 다른 테마로 바꿔도
    // 인라인 스타일이 남아 로고 칸이 테마 CSS 색(whitesmoke/검정 등) 대신 팀 컬러로 보인다.
    setFsmStyle('.fsm-board .team-logo', {background: '', border: ''});
    // UNL 전용 이미지·필터가 다른 테마의 팀 로고에 남지 않도록 복원한다.
    setFsmAttr('.fsm-board #team-logo-left img', 'src', state.homeLogo);
    setFsmAttr('.fsm-board #team-logo-right img', 'src', state.awayLogo);
    setFsmStyle('.fsm-board .team-logo img', {width: '', height: '', filter: '', mixBlendMode: ''});
    const theme = _currentTheme;  // applyTheme()에서 갱신하는 내부 변수
    // 원호를 쓰지 않는 테마에서는 SVG를 제거해 세로 팀컬러 칸 밖으로 새지 않게 한다.
    if (!FSM_CURVED_COLOR_THEMES.includes(theme)) {
      fsmQueryAll('.fsm-board .cnl-curve').forEach(curve => curve.remove());
    }
    if (theme !== 'azerbaijan') fsmQueryAll('.fsm-board .az-chevron').forEach(chevron => chevron.remove());
    const colorBoard = currentFsmBoard();
    if (colorBoard) {
      if (theme === 'scottishcup') {
        // 흰색에 가까운 팀 배경에서 흰 팀명이 묻히지 않도록 글자 외곽선만 추가한다.
        ['home', 'away'].forEach(side => {
          const rgb = parseAnyColor(teamColors[`${side}Bg`]);
          const nearWhite = rgb && Math.min(rgb.r, rgb.g, rgb.b) >= 235;
          colorBoard.style.setProperty(`--fsm-scottish-${side}-text-stroke`, nearWhite ? '1px #000000' : '0px transparent');
        });
      }
      colorBoard.style.setProperty('--fsm-home-number-color', teamColors.homeText);
      colorBoard.style.setProperty('--fsm-away-number-color', teamColors.awayText);
      colorBoard.style.setProperty('--fsm-away-primary-color', teamColors.awayBg);
      colorBoard.style.setProperty('--fsm-home-primary-color', teamColors.homeBg);

      colorBoard.dataset.fsmColorEdge = FSM_NO_COLOR_EDGE_THEMES.includes(theme)
        ? 'none' : FSM_TOP_COLOR_STRIP_THEMES.includes(theme) ? 'strip-top' : FSM_COLOR_CHIP_THEMES.includes(theme) ? 'chip' : 'strip';
    }
    if (theme === 'aleague') {
      setFsmStyle('.fsm-board .teams-left, .fsm-board .teams-right', {background: '', color: '', borderBottom: '5px solid transparent', borderTop: 'none'});
    } else if(theme == 'pl') {
      // 팀명 글자: 등번호 색이 팀 칸 위에서 충분히 읽히면(WCAG 3:1) 등번호 색, 아니면 흰색/검은색.
      const plInk = side => plTeamInk(teamColors[side+'Bg'],teamColors[side+'Text']);
      setFsmStyle('.fsm-board .teams-left', {background: teamColors.homeBg, color: plInk('home'), borderBottom: 'none', borderTop: 'none'});
      setFsmStyle('.fsm-board .teams-right', {background: teamColors.awayBg, color: plInk('away'), borderBottom: 'none', borderTop: 'none'});
      const board = currentFsmBoard();
      ['home', 'away'].forEach(side => {
        // CSS transitions expose the previous/interpolated background here.
        // The accent must follow the requested color immediately.
        board.style.setProperty(`--fsm-pl-${side}-accent`, plZigzagAccentColor(teamColors[`${side}Bg`], teamColors[`${side}Text`]));
      });
    } else if(theme == 'bundes' || theme == 'bundes2') {
      // 팀명 칸은 팀 컬러(FNL처럼), 글자는 프리미어리그처럼 칸마다 흰색/검은색 중 더 잘 보이는 쪽.
      ['home', 'away'].forEach(side => {
        const bg = teamColors[`${side}Bg`];
        const ink = getColorContract(bg);
        setFsmStyle(`.fsm-board .teams-${side === 'home' ? 'left' : 'right'}`, {background: bg, color: ink, borderBottom: 'none', borderTop: 'none'});
        setFsmStyle(`.fsm-board #${side}Name`, {color: ink});
      });
    } else if(theme == 'unl') {
      // 팀 엠블럼의 흰 채움과 비동기 분석 결과가 반투명 장식에 남지 않게 한다.
      fsmQueryAll('.fsm-board .team-logo img').forEach(img => LogoTrim.reset(img));
      // 네이션스리그 — 팀 컬러는 로고 칸(마름모) 배경으로만 표시하고 팀명 칸 아래 줄은 쓰지 않는다
      setFsmStyle('.fsm-board .teams-left, .fsm-board .teams-right', {background: '', borderBottom: 'none', borderTop: 'none'});
      setFsmStyle('.fsm-board .team-logo img', {outline: 'none'});
      setFsmStyle('.fsm-board #team-logo-left', {background: teamColors.homeBg});
      setFsmStyle('.fsm-board #team-logo-right', {background: teamColors.awayBg});
      setFsmAttr('.fsm-board .team-logo img', 'src', 'resources/imgs/UNL_shape.png');
      ['home', 'away'].forEach(side => {
        // 검정에 가까운 색만 밝게 합성하고, 나머지는 원래 팀색을 유지하며 어둡게 합성한다.
        const rgb = parseAnyColor(teamColors[`${side}Bg`]);
        const nearBlack = rgb && Math.max(rgb.r, rgb.g, rgb.b) <= 60;
        setFsmStyle(`.fsm-board #team-logo-${side === 'home' ? 'left' : 'right'} > img`, {
          width: '100%', height: '100%',
          // 투명 영역은 원래 팀색으로 남고, 회색 영역만 명암이 바뀝니다.
          // 원본의 약 75% 알파를 반영해 어두운 면은 65%, 밝은 면은 흰색 20% 혼합으로 맞춥니다.
          filter: nearBlack ? 'brightness(0.53)' : 'brightness(1.045)',
          mixBlendMode: nearBlack ? 'screen' : 'multiply'
        });
      });
    } else if(FSM_SOLID_TEAM_BACKGROUND_THEMES.includes(theme)) {
      setFsmStyle('.fsm-board .teams-left, .fsm-board .teams-right', {background: '', color: '', borderBottom: 'none', borderTop: 'none'});
      if (theme === 'jleague') {
        setFsmStyle('.fsm-board .team-color', {background: ''});
        ensureJleagueArcs();
      }
    } else if(FSM_GRADIENT_COLOR_THEMES.includes(theme)) {
      // 라리가·라리가 2 — 팀명 칸 아래 팀 컬러 줄 없이, 점수 옆 컬러 띠만 primary/number 반반으로 표시
      setFsmStyle('.fsm-board .teams-left, .fsm-board .teams-right', {background: '', color: '', borderBottom: 'none', borderTop: 'none'});
      setFsmStyle('.fsm-board #homeColor', {background: 'linear-gradient(to bottom, ' + teamColors.homeBg + ' 50%, ' + teamColors.homeText + ' 50%)'});
      setFsmStyle('.fsm-board #awayColor', {background: 'linear-gradient(to bottom, ' + teamColors.awayBg + ' 50%, ' + teamColors.awayText + ' 50%)'});
    } else if(theme == 'wc26') {
      setFsmStyle('.fsm-board .teams-left', {background: 'black', color: 'white', borderBottom: '3px solid #E9A186', borderTop: '3px solid #661D18'});
      setFsmStyle('.fsm-board .teams-right', {background: 'black', color: 'white', borderBottom: '3px solid ' + chromaSafe('#BDE74C'), borderTop: '3px solid #AD8BF7'});
      setFsmStyle('.fsm-board #homeColor', {background: teamColors.homeBg});
      setFsmStyle('.fsm-board #awayColor', {background: teamColors.awayBg});
    } else if(theme == 'mls') {
      setFsmStyle('.fsm-board .teams-left, .fsm-board .teams-right', {background: '', color: '', borderBottom: 'none', borderTop: 'none'});
      setFsmStyle('.fsm-board #homeColor', {background: teamColors.homeBg});
      setFsmStyle('.fsm-board #awayColor', {background: teamColors.awayBg});
    } else if(theme == 'eredivisie') {
      ['home', 'away'].forEach(side => {
        const primary = teamColors[`${side}Bg`];
        const number = teamColors[`${side}Text`];
        const direction = side === 'home' ? 'to left' : 'to right';
        setFsmStyle(`.fsm-board .teams-${side === 'home' ? 'left' : 'right'}`, {
          background: `linear-gradient(${direction}, ${primary}, ${number})`,
          color: '', borderBottom: 'none', borderTop: 'none'
        });
        setFsmAttr(`.fsm-board #${side}Name`, 'data-fsm-name-ink', getFsmGradientNameInk(primary, number));
        setFsmStyle(`.fsm-board #${side}Color`, {background: `linear-gradient(to bottom, ${primary} 50%, ${number} 50%)`});
      });
    } else if(FSM_TOP_COLOR_STRIP_THEMES.includes(theme)) {
      setFsmStyle('.fsm-board .teams-left', {background: '', color: '', borderBottom: 'none', borderTop: '5px solid ' + teamColors.homeBg});
      setFsmStyle('.fsm-board .teams-right', {background: '', color: '', borderBottom: 'none', borderTop: '5px solid ' + teamColors.awayBg});
    } else if(theme === 'russiancup') {
      setFsmStyle('.fsm-board .teams-left, .fsm-board .teams-right', {background: '', color: '', borderBottom: 'none', borderTop: 'none'});
      ensureRussianCupTriangles();
    } else if(theme === 'romanian') {
      ['home', 'away'].forEach(side => {
        setFsmStyle(`.fsm-board .teams-${side === 'home' ? 'left' : 'right'}`, {background: teamColors[`${side}Bg`], color: getColorContract(teamColors[`${side}Bg`]), borderBottom: '', borderTop: ''});
      });
    } else if(theme === 'danish') {
      setFsmStyle('.fsm-board .teams-left, .fsm-board .teams-right', {background: '', color: '', borderBottom: 'none', borderTop: 'none'});
      setFsmStyle('.fsm-board .team-color', {background: ''});
      ensureDanishTriangles();
    } else if(FSM_COLOR_CHIP_THEMES.includes(theme)) {
      setFsmStyle('.fsm-board .teams-left, .fsm-board .teams-right', {background: '', color: '', borderBottom: 'none', borderTop: 'none'});
      setFsmStyle('.fsm-board #homeColor', {background: teamColors.homeBg});
      setFsmStyle('.fsm-board #awayColor', {background: teamColors.awayBg});
    } else if(theme == 'uel' || theme == 'uecl') {
      setFsmStyle('.fsm-board .teams-left', {background: '', borderBottom: 'none', borderTop: 'none'});
      setFsmStyle('.fsm-board .teams-right', {background: '', borderBottom: 'none', borderTop: 'none'});
      setFsmStyle('.fsm-board #homeColor', {background: 'linear-gradient(to bottom, ' + teamColors.homeBg + ' 50%, ' + teamColors.homeText + ' 50%)'});
      setFsmStyle('.fsm-board #awayColor', {background: 'linear-gradient(to bottom, ' + teamColors.awayBg + ' 50%, ' + teamColors.awayText + ' 50%)'});
    } else if(theme == 'carabao' || theme == 'efltrophy') {
      setFsmStyle('.fsm-board .teams-left', {background: teamColors.homeBg, color: teamColors.homeText, borderBottom: 'none', borderTop: 'none', boxShadow: 'none'});
      setFsmStyle('.fsm-board .teams-right', {background: teamColors.awayBg, color: teamColors.awayText, borderBottom: 'none', borderTop: 'none', boxShadow: 'none'});
      setFsmStyle('.fsm-board #homeName', {color: teamColors.homeText});
      setFsmStyle('.fsm-board #awayName', {color: teamColors.awayText});
      setFsmStyle('.fsm-board #team-logo-left', {background: teamColors.homeBg, border: 'none'});
      setFsmStyle('.fsm-board #team-logo-right', {background: teamColors.awayBg, border: 'none'});
    } else {
      // default / cl / seriea / ligue1 등 나머지 모든 테마 — 팀명 칸 아래 5px 팀 컬러 줄
      // (테마별 고정 배경색은 applyTheme() 안의 switch에서 이미 지정됨)
      // 유로는 6px로 두어 기본 크기에서 팀명 칸 남은 높이와 글자 높이 차이가 짝수가 되게 한다(반 픽셀 없이 정중앙).
      const stripWidth = theme === 'er24' ? 6 : 5;
      setFsmStyle('.fsm-board .teams-left', {background: '', borderBottom: stripWidth + 'px solid ' + teamColors.homeBg, borderTop: 'none'});
      setFsmStyle('.fsm-board .teams-right', {background: '', borderBottom: stripWidth + 'px solid ' + teamColors.awayBg, borderTop: 'none'});
      setFsmStyle('.fsm-board .team-logo img', {outline: 'none'});
    }
  }

  let triangleClipCount = 0; // clipPath ID는 점수판이 여러 개여도 겹치지 않아야 한다
  /** 덴마크 테마 — 팀 컬러 칸마다 타이머와 같은 기울기의 SVG 삼각형(번호색 선 포함)을 한 번만 만들어 넣는다. */
  function ensureDanishTriangles() {
    const namespace = 'http://www.w3.org/2000/svg';
    fsmQueryAll('.fsm-board .team-color').forEach(panel => {
      if (panel.querySelector('.danish-triangle')) return;
      const svg = document.createElementNS(namespace, 'svg');
      svg.setAttribute('class', 'danish-triangle');
      svg.setAttribute('viewBox', '0 0 1 1');
      svg.setAttribute('preserveAspectRatio', 'none');
      svg.setAttribute('aria-hidden', 'true');
      // 타이머와 같은 0.3 기울기에 번호색 선을 겹쳐 그립니다.
      const fill = document.createElementNS(namespace, 'path');
      fill.setAttribute('class', 'danish-triangle-fill');
      fill.setAttribute('d', 'M0 0 H1 V1 Z');
      const defs = document.createElementNS(namespace, 'defs');
      const clip = document.createElementNS(namespace, 'clipPath');
      const clipId = `danish-triangle-clip-${++triangleClipCount}`;
      clip.setAttribute('id', clipId);
      const clipShape = document.createElementNS(namespace, 'path');
      clipShape.setAttribute('d', 'M0 0 H1 V1 Z');
      clip.append(clipShape);
      defs.append(clip);
      const edge = document.createElementNS(namespace, 'path');
      edge.setAttribute('class', 'danish-triangle-edge');
      edge.setAttribute('d', 'M0 0 L1 1');
      // 번호색 선을 삼각형 내부로 제한해 타이머와 만나는 사선의 외곽을 유지한다.
      edge.setAttribute('clip-path', `url(#${clipId})`);
      svg.append(defs, fill, edge);
      panel.append(svg);
    });
  }

  /** 러시아 컵 팀컬러 칸에 좌우 방향에 맞는 삼각형과 내부 경계선용 SVG를 생성한다. */
  function ensureRussianCupTriangles() {
    const namespace = 'http://www.w3.org/2000/svg';
    fsmQueryAll('.fsm-board .team-color').forEach(panel => {
      if (panel.querySelector('.russiancup-triangle')) return;
      const svg = document.createElementNS(namespace, 'svg');
      svg.setAttribute('class', 'russiancup-triangle');
      svg.setAttribute('viewBox', '0 0 48 48');
      svg.setAttribute('aria-hidden', 'true');
      const shape = panel.dataset.fsmPart === 'homeColor' ? 'M0 0 H48 L0 48 Z' : 'M0 48 H48 V0 Z';
      const defs = document.createElementNS(namespace, 'defs');
      const clip = document.createElementNS(namespace, 'clipPath');
      const id = `russiancup-clip-${++triangleClipCount}`;
      clip.setAttribute('id', id);
      const clipShape = document.createElementNS(namespace, 'path');
      clipShape.setAttribute('d', shape);
      clip.append(clipShape);
      defs.append(clip);
      const path = document.createElementNS(namespace, 'path');
      path.setAttribute('d', shape);
      path.setAttribute('clip-path', `url(#${id})`);
      svg.append(defs, path);
      panel.append(svg);
    });
  }

  /**
   * 경기 점수·합계 점수·로고의 전체 너비에 맞춰 CNL 원형 경계와 팀컬러 곡선을 갱신한다.
   * @param {HTMLElement} board 현재 FSM 점수판 요소이다.
   * @param {number|null} fixedInnerRadius 로고 원만 감싸는 테마의 고정 안쪽 반지름이다.
   * @param {boolean} withTeamCurves 중앙 원 바깥 팀컬러 원호를 생성할지 여부이다.
   */
  function syncCnlGeometry(board, fixedInnerRadius = null, withTeamCurves = true) {
    // 합계 숫자도 경기 점수·로고와 같은 원 안에 포함한다. 숨긴 합계 칸의 폭은 0이다.
    const centerWidth = Array.from(board.querySelectorAll('.team-score, .score-div, .total-score'))
      .reduce((sum, node) => sum + node.offsetWidth, 0);
    const innerRadius = fixedInnerRadius ?? centerWidth / 2;
    const radius = innerRadius + 7;
    const halfHeight = 24;
    const outerX = radius - Math.sqrt(radius * radius - halfHeight * halfHeight);
    const innerX = radius - Math.sqrt(innerRadius * innerRadius - halfHeight * halfHeight);
    board.style.setProperty('--cnl-radius', `${innerRadius}px`);
    board.style.setProperty('--cnl-color-offset', `${radius}px`);
    if (!withTeamCurves) return;
    const shape = `M${outerX} 0 A${radius} ${radius} 0 0 0 ${outerX} 48 L${innerX} 48 A${innerRadius} ${innerRadius} 0 0 1 ${innerX} 0 Z`;
    const namespace = 'http://www.w3.org/2000/svg';
    board.querySelectorAll('.team-color').forEach(panel => {
      let svg = panel.querySelector('.cnl-curve');
      if (!svg) {
        svg = document.createElementNS(namespace, 'svg');
        svg.setAttribute('class', 'cnl-curve');
        svg.setAttribute('viewBox', '0 0 16 48');
        svg.setAttribute('aria-hidden', 'true');
        const path = document.createElementNS(namespace, 'path');
        svg.append(path);
        panel.append(svg);
      }
      svg.setAttribute('viewBox', `0 0 ${fixedInnerRadius == null ? 16 : 24} 48`);
      svg.firstElementChild.setAttribute('d', shape);
    });
  }

  /**
   * 아제르바이잔 테마의 점수 마름모꼴, 팀컬러 꺾쇠, 타이머 사다리꼴을 같은 기울기로 맞춥니다.
   * 합계 점수를 켜면 중앙 폭이 넓어지므로 렌더링할 때마다 다시 계산한다.
   * @param {HTMLElement} board 현재 FSM 점수판 요소이다.
   */
  function syncAzerbaijanGeometry(board) {
    const style = getComputedStyle(board);
    const slope = parseFloat(style.getPropertyValue('--az-slope')) || .65;
    const band = parseFloat(style.getPropertyValue('--az-band')) || 5;
    // 원본 점수판처럼 좌우 꼭짓점을 사선 길이의 약 40%까지 크게 둥글립니다.
    const radius = 11;
    // 합계 숫자까지 포함한 중앙 전체 폭으로 꺾쇠와 타이머 위치를 정한다. 숨긴 합계 칸의 폭은 0이다.
    const half = Array.from(board.querySelectorAll('.team-score, .score-div, .total-score'))
      .reduce((sum, node) => sum + node.offsetWidth, 0) / 2;
    const run = 24 * slope;
    /** 지정한 꼭짓점만 이웃 변을 따라 radius만큼 깎아 둥글게 만든 닫힌 경로이다. */
    const roundedPath = points => points.map(([x, y, round], index) => {
      if (!round) return `${index ? 'L' : 'M'}${x} ${y}`;
      const toward = ([tx, ty]) => {
        const length = Math.hypot(tx - x, ty - y);
        return `${x + (tx - x) * radius / length} ${y + (ty - y) * radius / length}`;
      };
      const prev = points[(index + points.length - 1) % points.length];
      const next = points[(index + 1) % points.length];
      return `L${toward(prev)} Q${x} ${y} ${toward(next)}`;
    }).join(' ') + ' Z';
    // 홈·원정 점수 칸은 같은 쪽 합계 숫자까지 포함한 좌우 대칭 마름모꼴이다.
    const width = ['team-score-left', 'totalScoreLeft'].reduce((sum, part) => {
      const node = board.querySelector(`[data-fsm-part="${part}"]`);
      return sum + (node.classList.contains('total') ? node.parentElement : node).offsetWidth;
    }, 0);
    board.style.setProperty('--az-half', `${half}px`);
    board.style.setProperty('--az-score-width', `${width}px`);
    board.style.setProperty('--az-score-clip', `path('${roundedPath([
      [run, 0], [width - run, 0], [width, 24, true], [width - run, 48], [run, 48], [0, 24, true]
    ])}')`);
    // 꺾쇠 안쪽 선은 점수 칸 바깥 꼭짓점을 팀컬러 두께만큼 옮긴 같은 곡선이다.
    const chevron = roundedPath([[run, 0], [0, 24, true], [run, 48], [run + band, 48], [band, 24, true], [run + band, 0]]);
    board.style.setProperty('--az-color-width', `${run + band}px`);
    const namespace = 'http://www.w3.org/2000/svg';
    board.querySelectorAll('.team-color').forEach(panel => {
      let svg = panel.querySelector('.az-chevron');
      if (!svg) {
        svg = document.createElementNS(namespace, 'svg');
        svg.setAttribute('class', 'az-chevron');
        svg.setAttribute('aria-hidden', 'true');
        svg.append(document.createElementNS(namespace, 'path'));
        panel.append(svg);
      }
      svg.setAttribute('viewBox', `0 0 ${run + band} 48`);
      svg.firstElementChild.setAttribute('d', chevron);
    });
    // 타이머 윗변은 점수판 아랫변(y=48)에서 꺾쇠 바깥 선과 만나고, 같은 기울기로 좁아집니다.
    const clock = board.querySelector('.time');
    const timerWidth = 2 * (half + band - run);
    board.style.setProperty('--az-timer-width', `${timerWidth}px`);
    board.style.setProperty('--az-timer-inset', `${clock.offsetHeight * slope}px`);
    setFsmStyle('.fsm-board .extra-time', {left: `calc(50% + ${timerWidth / 2}px)`});
  }

  /** J리그 팀컬러 칸의 양 끝에 채움과 경계선으로 구성된 SVG 원호를 생성한다. */
  function ensureJleagueArcs() {
    const namespace = 'http://www.w3.org/2000/svg';
    fsmQueryAll('.fsm-board .team-color').forEach(panel => {
      if (panel.querySelector('.jleague-arc')) return;
      ['start', 'end'].forEach(edge => {
        const svg = document.createElementNS(namespace, 'svg');
        svg.setAttribute('class', `jleague-arc jleague-arc-${edge}`);
        svg.setAttribute('viewBox', '0 0 48 48');
        svg.setAttribute('aria-hidden', 'true');
        const fill = document.createElementNS(namespace, 'path');
        fill.setAttribute('class', 'jleague-arc-fill');
        fill.setAttribute('d', 'M0 0 A48 48 0 0 0 48 48 L0 48 Z');
        const curve = document.createElementNS(namespace, 'path');
        curve.setAttribute('class', 'jleague-arc-border');
        curve.setAttribute('d', 'M0 0 A48 48 0 0 0 48 48');
        svg.append(fill, curve);
        panel.append(svg);
      });
    });
  }

  /**
   * 승부차기 기록을 최소 다섯 칸의 성공·실패·미실시 값으로 변환한다.
   * @param {string[]} pkArr 성공은 G, 실패는 M으로 저장한 승부차기 기록이다.
   * @returns {number[]} 성공 1, 실패 0, 미실시 -1로 구성된 배열이다.
   */
  function toPsoArr(pkArr) {
    const base = Math.max(5, (pkArr || []).length);
    return Array.from({ length: base }, (_, i) => {
      const v = (pkArr || [])[i];
      return v === 'G' ? 1 : v === 'M' ? 0 : -1;
    });
  }

  // 점수 또는 시계에 이미 쓰이는 고정 색상만 사용한다. 전환 중 보간색은 읽지 않는다.
  const FSM_PSO_PALETTES = Object.freeze({
    allsvenskan: ['#020125', '#ffffff'],
    scottishcup: ['#ffffff', '#000000'],
    spfl: ['#202956', '#ffffff'],
    cypriotfirstdivision: ['#007F8A', '#ffffff'],
    eliteserien: ['#152132', '#ffffff'],
    aleague: ['#2C2C2C', '#E6E6E6'],
    brazilseriea: ['#131428', '#ffffff'],
    saudikingscup: ['#7A5D3B', '#37261C'],
    chinesesuperleague: ['#0772BB', '#ffffff'],
    saudi: ['#141722', '#ffffff'],
    singapore: ['#FBFDFB', '#000000'],
    uzbek: ['#ffffff', '#000000'],
    ukrainian: ['#0F244F', '#FCD480'],
    ukrainianfirst: ['#20191B', '#ffffff'],
    acgl: ['#FF784B', '#48002B'],
    acl2: ['#73BBF6', '#181559'],
    coupedefrance: ['#ffffff', '#101B36'],
    coppaitalia: ['#661729', '#ffffff'],
    supercoppaitaliana: ['#175897', '#ffffff'],
    facup: ['#ED1C24', '#ffffff'],
    carabao: ['#008F5E', '#ffffff'],
    efltrophy: ['#16497B', '#ffffff'],
    fifaintercontinental: ['#2A3146', '#BD9137'],
    cwc: ['#FDD469', '#000000'],
    // 코리아컵 승부차기 띠
    korcup: ['#00125E', '#ffffff'],
    // DFB-포칼 승부차기 띠는 팀명 칸과 같은 배경/글자색
    dfb: ['#004942', '#ffffff'],
    // 코파 델 레이 승부차기 띠는 점수 칸과 같은 빨간 배경
    cdr: ['#FE0B32', '#ffffff'],
    belarus: ['#233434', '#14EB4B'],
    jleague: ['#0D0D0D', '#ffffff'],
    default: ['#ffd700', '#000000'], pl: ['#3E0B3D', '#ffffff'],
    seriea: ['#0456e5', '#f5f5f5'], serieb: ['#0A4920', '#ffffff'], superlig: ['#ff0203', '#ffffff'],
    // 라리가·라리가 2·분데스리가는 추가시간 칸과 같은 배경/글자색
    laliga: ['#FF4B44', '#ffffff'], laliga2: ['#00D4D6', '#ffffff'], bundes: ['#D20515', '#ffffff'], bundes2: ['#8F9191', '#000000'],
    ekstraklasa: ['#003BEF', '#ffffff'],
    czech: ['#3041C3', '#ffffff'],
    armenian: ['#000000', '#ffffff'],
    thirdliga: ['#1CAF82', '#ffffff'],
    cnl: ['#031F98', '#ffffff'],
    greecesuperleague: ['#D4D7D6', '#0D0D0D'],
    swisssuperleague: ['#C5093F', '#ffffff'],
    ligamx: ['#002237', '#54E663'],
    ligue1: ['#ffffff', '#000000'], ligue2: ['#ffffff', '#000000'],
    ligaportugal: ['#ffffff', '#102556'], eredivisie: ['#d1d1d1', '#0a0a0a'],
    concacafcc: ['#01FCDA', '#001021'], concacafcentral: ['#FC633A', '#001021'], concacafcaribbean: ['#2B95FF', '#001021'], cafcc: ['#ECFF03', '#3F4241'], cafcl: ['#B0902E', '#ffffff'], recopa: ['#77F8FB', '#000000'], sudamericana: ['#ffffff', '#000000'], libertadores: ['#F2DA82', '#000000'], turkishcup: ['#E51636', '#ffffff'], tff1lig: ['#ffffff', '#08151B'], belgian: ['#141809', '#ffffff'], cl: ['#00009c', '#ffffff'],
    uel: ['#ffffff', '#000000'], uecl: ['#ffffff', '#000000'], acle: ['#ffffff', '#000000'],
    unl: ['#48516E', '#ffffff'], er24: ['#ffffff', '#000000'],
    russiancup: ['#162940', '#ffffff'],
    romanian: ['#ffffff', '#ea0f0a'],
    danish: ['#BDE55E', '#000000'],
    erovnuli: ['#362B6D', '#ffffff'], rpl: ['#ffffff', '#0e2a5c'], serbia: ['#00BADD', '#050505'], kazakh: ['#03489D', '#ffffff'], azerbaijan: ['#235883', '#ffffff'], fnl: ['#00c7b2', '#000000'],
    fnl2a: ['#000000', '#e31d29'], fnl2b: ['#ffffff', '#e31d29'],
    nationalleague: ['#000000', '#ffffff'],
    eflchampionship: ['#b69b42', '#ffffff'], eflleagueone: ['#7f8384', '#ffffff'],
    eflleaguetwo: ['#ffffff', '#cc0935'], kleague: ['#1F3459', '#ffffff'],
    mls: ['#e1e3e7', '#000000'], wc26: ['#A0FBDC', '#000000'],
  });

  // 점수판의 팀명·점수·시계·추가시간에 쓰이는 색에서 메뉴 배경과 글자색을 고른다.
  // 승부차기 색을 뒤집어도 본판과 일치하는 테마는 아래에 중복 등록하지 않는다.
  const BOARD_MENU_PALETTES = Object.freeze({
    seriea: ['#04235e', '#ffffff'],
    eflchampionship: ['#b69b42', '#ffffff'],
    eflleagueone: ['#7f8384', '#ffffff'],
    facup: ['#434343', '#ffffff'],
    carabao: ['#008f5e', '#ffffff'],
    efltrophy: ['#16497b', '#ffffff'],
    laliga: ['#ff4b44', '#ffffff'],
    laliga2: ['#00d4d6', '#000000'],
    // 리그1/리그2: 가운데 리그 로고 칸 배경 + 리그 로고 색(리그1 흰 로고, 리그2 검은 로고)
    ligue1: ['#085fff', '#ffffff'],
    ligue2: ['#00fcd0', '#000000'],
    cdr: ['#231c35', '#ffffff'],
    thirdliga: ['#000000', '#1caf82'],
    superlig: ['#151c2f', '#ffffff'],
    fnl2a: ['#000000', '#ffffff'],
    cafcl: ['#282825', '#d3b80c'],
    saudikingscup: ['#22242a', '#b7993c'],
    fifaintercontinental: ['#2a3146', '#d3c296'],
    belarus: ['#233434', '#14eb4b'],
    ligamx: ['#002237', '#54e663'],
    ukrainian: ['#0f244f', '#fcd480'],
    romanian: ['#ffffff', '#ea0f0a'],
    fnl2b: ['#ffffff', '#e31d29'],
    bundes2: ['#333333', '#ffffff'],
    danish: ['#000000', '#c8f063'],
    azerbaijan: ['#ffffff', '#134b83'],
    korcup: ['#ffffff', '#011261'],
    acle: ['#200734', '#e4dae6'],
    acl2: ['#191557', '#75bef7'],
  });

  /** 승부차기 띠 가운데 글자 칸의 폭(좌우 여백 포함, 배율 적용 전 px). */
  function psoMiddleWidth(board) {
    const middle = board.querySelector('.pso-middle');
    const style = getComputedStyle(middle);
    return middle.offsetWidth + parseFloat(style.marginLeft) + parseFloat(style.marginRight);
  }

  // 승부차기 띠와 점수 영역에 메뉴 열기를 붙인 점수판. 점수판마다 한 번만 붙인다.
  const psoWiredBoards = new WeakSet();
  const aggWiredBoards = new WeakSet();
  /** 승부차기·합계 점수 메뉴는 하나를 같이 쓴다. 메뉴가 붙을 선택된 점수판의 .fsm-board. */
  const quickMenuBoard = () => boardPartIn(selectedBoard().root, 'board');
  const quickMenuPsoMain = () => quickMenuBoard().querySelector('.pso-main');
  const AGG_MENU_TARGETS = '.team-score, .score-div, .total-score';

  /** 승부차기 빠른 입력을 열거나 닫고 선택된 점수판의 띠에 열림 상태를 적는다. */
  function setPsoMenuOpen(open) {
    const panel = document.getElementById('boardPsoControls');
    if (!panel) return;
    panel.hidden = !open;
    quickMenuPsoMain()?.setAttribute('aria-expanded', String(open));
    if (open) window.syncBoardFloatingMenus();
  }

  /** 합계 점수 메뉴를 열거나 닫고 점수 칸의 aria-expanded와 함께 맞춘다(승부차기 빠른 입력과 같은 방식). */
  function setAggMenuOpen(open) {
    const panel = document.getElementById('boardAggControls');
    if (!panel) return;
    panel.hidden = !open;
    const board = quickMenuBoard();
    if (board.dataset.fsmAggregateMenu === 'true') {
      board.querySelectorAll(AGG_MENU_TARGETS).forEach(node => node.setAttribute('aria-expanded', String(open)));
    }
    if (open) syncAggQuickControls(board);
  }
  // 다른 점수판을 선택하면 이전 점수판에 붙은 메뉴를 닫고, 둘러보기도 원래 테마로 돌려놓고 멈춘다.
  document.addEventListener('board:will-select', () => {
    setPsoMenuOpen(false);
    setAggMenuOpen(false);
    stopFsmThemeTour();
  });
  document.addEventListener('board:selected', () => {
    const select = document.getElementById('fsmThemeSelect');
    if (select) select.value = state.fsmTheme;
    syncFsmThemeLinkId();
  });

  /** PSO 띠 아래의 빠른 입력과 기존 테마 입력 버튼을 연결한다. board는 선택된 점수판이다. */
  function initPsoQuickControls(board) {
    let panel = document.getElementById('boardPsoControls');
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'boardPsoControls';
      panel.hidden = true;
      panel.innerHTML = `<div class="pso-quick-row"><div class="pso-quick-team"><button type="button" data-pso-action="pkHomeGoal" aria-label="홈 성공">S</button><button type="button" data-pso-action="pkHomeMiss" aria-label="홈 실패">F</button></div><div class="pso-quick-middle"><button type="button" data-pso-action="pkUndo" aria-label="되돌리기" title="되돌리기">↶</button><button type="button" data-pso-action="pkReset" aria-label="초기화" title="초기화">×</button></div><div class="pso-quick-team"><button type="button" data-pso-action="pkAwayGoal" aria-label="원정 성공">S</button><button type="button" data-pso-action="pkAwayMiss" aria-label="원정 실패">F</button></div></div><div class="pso-quick-hint"></div>`;
      // 배율로 축소되는 점수판 레이어 밖(점수판 메뉴 레이어)에서 승부차기 띠 바로 아래·같은 폭으로 띄운다.
      floatBoardMenu(panel, () => {
        const status = quickMenuBoard().querySelector('.pso-status');
        return { anchor: status, y: status.offsetHeight, width: status.offsetWidth, stretch: true };
      });
      panel.addEventListener('click', event => {
        const action = event.target.closest('[data-pso-action]')?.dataset.psoAction;
        if (action && state.half === 'PK') document.getElementById(action)?.click();
      });
      // 클릭·포커스 이동·Esc가 같은 닫힘 상태와 접근성 속성을 사용한다.
      const inside = target => quickMenuBoard().querySelector('.pso-status').contains(target) || panel.contains(target);
      document.addEventListener('pointerdown', event => { if (!inside(event.target)) setPsoMenuOpen(false); });
      document.addEventListener('focusin', event => { if (!inside(event.target)) setPsoMenuOpen(false); });
      document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && !panel.hidden) { setPsoMenuOpen(false); quickMenuPsoMain().focus({preventScroll: true}); }
      });
    }
    if (!psoWiredBoards.has(board)) {
      psoWiredBoards.add(board);
      const main = board.querySelector('.pso-main');
      main.tabIndex = 0;
      main.setAttribute('role', 'button');
      main.setAttribute('aria-label', '승부차기 입력 열기');
      main.setAttribute('aria-controls', panel.id);
      main.setAttribute('aria-expanded', 'false');
      main.addEventListener('click', () => setPsoMenuOpen(panel.hidden));
      main.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setPsoMenuOpen(panel.hidden); }
      });
    }
    // 가운데 글자의 여백까지 공유해 버튼과 공 영역의 경계를 맞춥니다.
    panel.style.setProperty('--pso-middle-width', `${psoMiddleWidth(board)}px`);
    const hint = document.getElementById('psoControlHint');
    if (hint) {
      const keys = [...hint.querySelectorAll('.kbd')];
      const input = document.createElement('span');
      const history = document.createElement('span');
      const key = index => keys[index]?.cloneNode(true) || document.createTextNode('');
      input.append('홈 성공/실패 ', key(0), '/', key(1), ' · 원정 성공/실패 ', key(2), '/', key(3));
      history.append('되돌리기 ', key(4), ' · 초기화 ', key(5));
      panel.querySelector('.pso-quick-hint').replaceChildren(input, history);
    }
    panel.querySelectorAll('.pso-quick-team button').forEach(button => {
      button.textContent = button.dataset.psoAction.endsWith('Goal') ? '성공' : '실패';
    });
  }

  // 점수 메뉴 아래쪽의 ON/OFF. 설정창과 같은 값을 쓰므로 모든 점수판에 적용된다.
  const boardQuickOptions = {
    goalScene: '골 애니메이션',
    boardFlashSound: '점수·득점자 알림음',
    eventSpotlightSound: '신규 이벤트 알림음',
  };

  /** 각 스위치를 설정창의 해당 값에 맞춘다. */
  function syncBoardQuickOptions(panel) {
    panel.querySelectorAll('[data-board-option]').forEach(input => {
      const value = typeof getSetting === 'function' ? getSetting(input.dataset.boardOption) : 'off';
      input.checked = value === 'on';
      input.closest('.sp-toggle-cluster').querySelectorAll('[data-side]').forEach(label => {
        label.classList.toggle('is-active', label.dataset.side === value);
      });
    });
  }

  /**
   * 점수 영역(경기 점수·합계 칸·구분 칸) 클릭 시 점수판 아래에 합계 점수 빠른 입력을 엽니다.
   * 테마 탭의 '합계 점수 표시'(aggToggle/aggHomeBase/aggAwayBase)와 같은 state 값을 바꾸며,
   * 메뉴 색상은 팀·로고·득점자 편집과 같은 리그 팔레트를 사용한다.
   */
  // 합계 점수 메뉴의 점수판 기준 위치(점수 영역 가운데 아래). syncAggQuickControls가 열 때마다 갱신한다.
  let aggPlace = { anchor: null };
  function syncAggQuickControls(board) {
    // 갤러리처럼 읽기 전용인 점수판에는 점수 편집 메뉴를 만들지 않는다.
    if (board?.inert) return;
    // 메뉴는 하나를 같이 쓰므로 선택된 점수판만 연결한다. 다른 점수판을 그릴 때 열린 메뉴의 값과 위치를 바꾸지 않는다.
    if (currentBoard() !== selectedBoard()) return;
    const main = board.querySelector('.scoreboard-main');
    let panel = document.getElementById('boardAggControls');
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'boardAggControls';
      panel.hidden = true;
      panel.setAttribute('role', 'group');
      panel.setAttribute('aria-label', '점수 크기·합계 점수 조절');
      const team = (side, label) => `<div class="agg-quick-team"><span class="agg-quick-label">${label}</span><div class="agg-quick-stepper"><button type="button" data-agg-action="${side}Minus" aria-label="${label} 1 감소">&minus;</button><input type="number" min="0" step="1" inputmode="numeric" data-agg-input="${side}" aria-label="${label}"><button type="button" data-agg-action="${side}Plus" aria-label="${label} 1 증가">+</button></div></div>`;
      panel.innerHTML = `<button type="button" class="agg-quick-toggle" data-agg-action="toggle" aria-pressed="false"></button><div class="agg-quick-row">${team('home', '홈 기준')}${team('away', '원정 기준')}</div><div class="pso-quick-hint"><span class="agg-quick-total"></span><span>합계 = 기준값 + 현재 점수</span><span class="agg-quick-unsupported">이 점수판은 합계 점수를 표시하지 않습니다</span></div>`;
      const scores = document.createElement('div');
      scores.className = 'manual-score-quick';
      scores.innerHTML = `<div class="agg-quick-row">${['home', 'away'].map(side => {
        const label = side === 'home' ? '홈 점수' : '원정 점수';
        return `<div class="agg-quick-team"><span class="agg-quick-label">${label}</span><div class="agg-quick-stepper"><button type="button" data-score-action="${side}Minus" aria-label="${label} 1 감소">&minus;</button><output data-score-value="${side}"></output><button type="button" data-score-action="${side}Plus" aria-label="${label} 1 증가">+</button></div></div>`;
      }).join('')}</div><div class="manual-score-quick-options"><label class="manual-score-pso-toggle"><input type="checkbox" aria-label="승부차기 (PSO)">PSO</label><div class="manual-score-quick-hint"></div></div><div class="manual-score-pso-notice" hidden>승부차기 중에는 일반 점수 변경 불가</div>`;
      panel.prepend(scores);
      for (const [category, label] of Object.entries(boardQuickOptions)) {
        const sound = document.createElement('div');
        sound.className = 'board-sound-setting';
        sound.innerHTML = `<span>${label}</span><div class="sp-toggle-cluster"><span class="sp-toggle-side" data-side="off">OFF</span><label class="sp-switch sp-switch-mini"><input type="checkbox" data-board-option="${category}" aria-label="${label}"><span class="sp-switch-slider"></span></label><span class="sp-toggle-side" data-side="on">ON</span></div>`;
        const input = sound.querySelector('input');
        input.addEventListener('change', () => setSetting(category, input.checked ? 'on' : 'off'));
        panel.append(sound);
      }
      document.addEventListener('settings:change', event => {
        if (Object.hasOwn(boardQuickOptions, event.detail?.category)) syncBoardQuickOptions(panel);
      });
      panel.append(createClockAutoToggle());
      // 테마 탭의 전환 경로를 공유해 이전 경기 구간과 승부차기 설정을 함께 유지한다.
      scores.querySelector('.manual-score-pso-toggle input').addEventListener('change', event => {
        if (!state.manualMode) return;
        const toggle = document.getElementById('manualPsoMode');
        if (toggle && toggle.checked !== event.target.checked) toggle.click();
      });
      // 일반 점수 버튼은 기존 수동 입력과 같은 경로로 반영한다.
      scores.addEventListener('click', event => {
        const action = event.target.closest('[data-score-action]')?.dataset.scoreAction;
        if (!state.manualMode || state.half === 'PK' || !action) return;
        document.getElementById(`manual${action[0].toUpperCase()}${action.slice(1)}`)?.click();
      });
      // 배율로 축소되는 점수판 레이어 밖(점수판 메뉴 레이어)에 띄우고 위치는 아래에서 계산한 aggPlace를 따른다.
      floatBoardMenu(panel, () => aggPlace);
      const commit = () => { render(); persist(); };
      const setBase = (side, value) => {
        state[side === 'home' ? 'aggHomeBase' : 'aggAwayBase'] = Math.max(0, Math.floor(Number(value) || 0));
        commit();
      };
      panel.addEventListener('click', event => {
        const action = event.target.closest('[data-agg-action]')?.dataset.aggAction;
        if (!action) return;
        if (action === 'toggle') {
          const on = !state.aggEnabled;
          toggleTargets().filter(item => FSM_AGGREGATE_THEMES.includes(item.theme.current))
            .forEach(item => withBoard(item, () => { state.aggEnabled = on; render(); }));
          persist();
          return;
        }
        const side = action.startsWith('home') ? 'home' : 'away';
        const key = side === 'home' ? 'aggHomeBase' : 'aggAwayBase';
        setBase(side, (Number(state[key]) || 0) + (action.endsWith('Plus') ? 1 : -1));
      });
      panel.addEventListener('input', event => {
        const side = event.target.dataset.aggInput;
        if (side && event.target.value !== '') setBase(side, event.target.value);
      });
      // 입력 중 칸을 비웠다가 나가면 저장된 값으로 다시 채웁니다.
      panel.addEventListener('focusout', () => requestAnimationFrame(() => syncAggQuickControls(currentFsmBoard())));
      panel.addEventListener('keydown', event => {
        if (event.key === 'Enter' && event.target.matches('input')) { event.preventDefault(); event.target.blur(); }
      });
      document.addEventListener('pointerdown', event => {
        if (!panel.contains(event.target) && !event.target.closest?.('.fsm-board .scoreboard-main :is(.team-score, .score-div, .total-score)')) setAggMenuOpen(false);
      });
      document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && !panel.hidden) setAggMenuOpen(false);
      });
    }
    if (!aggWiredBoards.has(board)) {
      aggWiredBoards.add(board);
      main.addEventListener('click', event => {
        // 합계 표시 지원 여부와 관계없이 숫자 크기는 직접 조절할 수 있다.
        if (!event.target.closest(AGG_MENU_TARGETS) || board.dataset.fsmAggregateMenu !== 'true') return;
        setAggMenuOpen(panel.hidden);
      });
      // 키보드로도 열 수 있게 점수 칸을 버튼처럼 노출한다(Enter/Space). 버튼 속성은 아래에서 테마별로 켜고 끈다.
      main.querySelectorAll(AGG_MENU_TARGETS).forEach(node => {
        node.addEventListener('keydown', event => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          if (board.dataset.fsmAggregateMenu !== 'true') return;
          event.preventDefault();
          setAggMenuOpen(panel.hidden);
        });
      });
    }
    const [background, ink] = FSM_PSO_PALETTES[_currentTheme] || FSM_PSO_PALETTES.default;
    // 득점자와 팀 메뉴는 점수판 DOM 밖에서도 같은 리그 색상을 상속한다.
    const [surface, text] = BOARD_MENU_PALETTES[_currentTheme] || [ink, background];
    const menuSurface = chromaSafe(surface);
    const menuText = chromaSafeText(text);
    const root = document.documentElement.style;
    if (root.getPropertyValue('--board-menu-surface') !== menuSurface ||
        root.getPropertyValue('--board-menu-text') !== menuText) {
      root.setProperty('--board-menu-surface', menuSurface);
      root.setProperty('--board-menu-text', menuText);
      const { r, g, b } = parseAnyColor(menuText);
      root.setProperty('--board-menu-text-rgb', `${r}, ${g}, ${b}`);
    }
    panel.style.setProperty('--fsm-pso-background', 'var(--board-menu-text)');
    panel.style.setProperty('--fsm-pso-ink', 'var(--board-menu-surface)');
    const toggle = panel.querySelector('.agg-quick-toggle');
    toggle.setAttribute('aria-pressed', String(!!state.aggEnabled));
    toggle.title = boards.length > 1 ? SHIFT_ALL_BOARDS_HINT : '';
    toggle.textContent = state.aggEnabled ? '합계 점수 표시 중' : '합계 점수 표시 안 함';
    panel.querySelectorAll('[data-agg-input]').forEach(input => {
      // 입력 중인 칸은 사용자가 친 값을 덮어쓰지 않는다.
      if (document.activeElement === input) return;
      input.value = state[input.dataset.aggInput === 'home' ? 'aggHomeBase' : 'aggAwayBase'];
    });
    const homeTotal = (Number(state.aggHomeBase) || 0) + (Number(state.homeScore) || 0);
    const awayTotal = (Number(state.aggAwayBase) || 0) + (Number(state.awayScore) || 0);
    panel.querySelector('.agg-quick-total').textContent = `합계 ${homeTotal} : ${awayTotal}`;
    panel.classList.toggle('is-unsupported', !FSM_AGGREGATE_THEMES.includes(_currentTheme));
    // 합계 미지원 테마에서는 합계 입력만 숨기고 글자 배율은 유지한다.
    const menuEnabled = true;
    board.dataset.fsmAggregateMenu = String(menuEnabled);
    if (!panel.querySelector('.fsm-scale-control')) panel.prepend(createScoreboardScaleControl('boardScale', '점수판 배율'));
    syncBoardQuickOptions(panel);
    syncClockAutoToggles();
    panel.querySelector('.agg-quick-toggle').hidden = !FSM_AGGREGATE_THEMES.includes(_currentTheme);
    panel.querySelector(':scope > .agg-quick-row').hidden = !FSM_AGGREGATE_THEMES.includes(_currentTheme);
    panel.querySelector('.pso-quick-hint').hidden = !FSM_AGGREGATE_THEMES.includes(_currentTheme);
    const scores = panel.querySelector('.manual-score-quick');
    scores.hidden = !state.manualMode;
    scores.querySelector('.manual-score-pso-toggle input').checked = state.half === 'PK';
    scores.querySelector('.manual-score-pso-notice').hidden = state.half !== 'PK';
    scores.querySelectorAll('[data-score-action]').forEach(button => {
      button.disabled = state.half === 'PK';
    });
    scores.querySelectorAll('[data-score-value]').forEach(output => {
      output.textContent = state[output.dataset.scoreValue + 'Score'] ?? 0;
    });
    const hint = scores.querySelector('.manual-score-quick-hint');
    hint.replaceChildren(...['home', 'away'].map(side => {
      const line = document.createElement('span');
      const keys = ['Plus', 'Minus'].map(change => shortcutLabel(shortcutBinding(shortcutActions.find(action => action[0] === side + change))));
      const keycaps = keys.map(key => {
        const cap = document.createElement('span');
        cap.className = 'kbd';
        cap.textContent = key;
        return cap;
      });
      line.append(`${side === 'home' ? '홈' : '원정'} ${state.half === 'PK' ? '성공 / 실패' : '+ / −'}: `, keycaps[0], ' / ', keycaps[1]);
      return line;
    }));
    syncScoreboardScaleControl(panel, 'boardScale');
    main.querySelectorAll('.team-score, .score-div, .total-score').forEach(node => {
      if (menuEnabled) {
        node.setAttribute('title', '클릭하여 점수판 배율·합계 점수 조절');
        node.tabIndex = 0;
        node.setAttribute('role', 'button');
        node.setAttribute('aria-label', '점수판 배율·합계 점수 조절 열기');
        node.setAttribute('aria-controls', panel.id);
        if (!node.hasAttribute('aria-expanded')) node.setAttribute('aria-expanded', 'false');
      } else {
        ['title', 'tabindex', 'role', 'aria-label', 'aria-controls', 'aria-expanded'].forEach(name => node.removeAttribute(name));
      }
    });
    if (!menuEnabled) panel.hidden = true;
    if (panel.hidden) return;
    // 배율 드래그 중에는 메뉴를 처음 자리에 둔다(syncBoardFloatingMenus도 드래그 중에는 멈춤).
    if (window.fsmScaleDrag?.panel === panel) return;
    // 점수 영역 가운데 아래(타이머 아래)에 열고, 좁은 점수 칸에서도 입력이 잘리지 않게 최소 폭을 둡니다.
    const boardRect = board.getBoundingClientRect();
    const scale = boardRect.width / board.offsetWidth || 1;
    const areas = [...main.querySelectorAll('.team-score, .score-div, .total-score')]
      .map(node => node.getBoundingClientRect()).filter(rect => rect.width > 0);
    const left = Math.min(...areas.map(rect => rect.left));
    const right = Math.max(...areas.map(rect => rect.right));
    const center = areas.length ? ((left + right) / 2 - boardRect.left) / scale : board.offsetWidth / 2;
    const width = Math.max(280, areas.length ? (right - left) / scale : 0);
    aggPlace = { anchor: board, x: center - width / 2, y: board.offsetHeight, width };
    window.syncBoardFloatingMenus();
  }

  /** 승부차기 상태에서만 타이머 위치에 PSO를 표시하고 기록·테마 색상·서든데스 폭을 맞춥니다. */
  function applyPSO() {
    const isPso = state.half === 'PK';
    // 빠른 입력 메뉴는 하나를 같이 쓰므로 선택된 점수판일 때만 열고 닫는다.
    const ownsMenu = currentBoard() === selectedBoard();
    setFsmStyle('.fsm-board .pso-status', {height: isPso ? 'auto' : '0'});
    currentFsmBoard().dataset.fsmPso = String(isPso);
    if (!isPso) {
      if (ownsMenu) document.querySelector('#boardPsoControls')?.setAttribute('hidden', '');
      fsmQueryAll('.pso-main[role="button"]')[0]?.setAttribute('aria-expanded', 'false');
      return;
    }
    const board = currentFsmBoard();
    const clock = board.querySelector('.time');
    const boardRect = board.getBoundingClientRect();
    const scale = boardRect.width / board.offsetWidth || 1;
    const top = (clock.getBoundingClientRect().top - boardRect.top) / scale;
    // 중앙 로고와 겹칠 때도 해당 테마의 시계와 같은 순서로 표시한다.
    const zIndex = getComputedStyle(board.querySelector('.scoreboard-timer')).zIndex;
    setFsmStyle('.fsm-board .pso-status', {top: `${top}px`, zIndex});
    const [background, ink] = FSM_PSO_PALETTES[_currentTheme] || FSM_PSO_PALETTES.default;
    const { surface, border, goal, miss, pending } = resolvePenaltyColors(background, ink);
    board.style.setProperty('--fsm-pso-background', surface);
    board.style.setProperty('--fsm-pso-ink', border);
    // 승부차기 입력은 점수판 밖 메뉴 레이어에 있어 팔레트 변수를 직접 받는다.
    // 처음 승부차기에 들어올 때도 색이 들어가도록 패널을 먼저 만든 뒤 변수를 설정한다.
    if (ownsMenu) {
      initPsoQuickControls(board);
      const psoPanel = document.getElementById('boardPsoControls');
      psoPanel.style.setProperty('--fsm-pso-background', surface);
      psoPanel.style.setProperty('--fsm-pso-ink', border);
    }
    const homePso = toPsoArr(state.pk.home);  // 'G'/'M' → [1,0,-1,...] 변환
    const awayPso = toPsoArr(state.pk.away);

    [homePso, awayPso].forEach((attempts, side) => {
      const list = fsmQueryAll(side === 0 ? '#pso-left ul' : '#pso-right ul')[0];
      if (!list) return;
      list.replaceChildren(...attempts.map(value => {
        const item = document.createElement('li');
        item.className = 'pso-circle';
        item.style.background = value === 1 ? goal : value === 0 ? miss : pending;
        return item;
      }));
    });
    // 서든데스에서는 공을 줄바꿈하지 않고 양쪽 영역을 같은 폭으로 늘립니다.
    const circle = board.querySelector('.pso-circle');
    const circleStyle = getComputedStyle(circle);
    const slotWidth = circle.offsetWidth + parseFloat(circleStyle.marginLeft) + parseFloat(circleStyle.marginRight);
    const middleWidth = psoMiddleWidth(board);
    const count = Math.max(homePso.length, awayPso.length);
    board.querySelector('.pso-status').style.width = `${Math.max(360, 5 * slotWidth * 2 + middleWidth) + Math.max(0, count - 5) * slotWidth * 2}px`;
    window.syncBoardFloatingMenus();
  }

  /**
   * 팀명 영역의 그라데이션 대비를 검사해 읽기 쉬운 검정 또는 흰 글자색을 선택한다.
   * @param {string} primary 그라데이션의 팀 배경색이다.
   * @param {string} number 그라데이션의 등번호 색상이다.
   * @returns {string} 대비 기준을 만족하면 black, 그렇지 않으면 white이다.
   */
  function getFsmGradientNameInk(primary, number) {
    const a = parseAnyColor(primary), b = parseAnyColor(number);
    if (!a || !b) return 'white';
    // Black must remain readable across the central text region; otherwise
    // white with a black stroke also covers mixed light/dark gradients.
    const blackContrast = [0.25, 0.5, 0.75].map(t => {
      const color = `rgb(${Math.round(a.r + (b.r - a.r) * t)}, ${Math.round(a.g + (b.g - a.g) * t)}, ${Math.round(a.b + (b.b - a.b) * t)})`;
      return teamColorContrastRatio(color, '#000000');
    });
    return Math.min(...blackContrast) >= 4.5 ? 'black' : 'white';
  }

  /**
   * 배경색의 가중 밝기를 기준으로 검정 또는 흰 글자색을 선택한다.
   * @param {string} color 파싱할 배경 색상이다.
   * @returns {string} 밝은 배경에는 #000000, 어둡거나 유효하지 않은 배경에는 #ffffff이다.
   */
  // 프리미어리그 지그재그 바깥 경계색. 등번호 색이 유채색이면 그 색(맨유 노랑, 토트넘 남색 등),
  // 흰색/검은색 같은 무채색이면 대표색을 어둡게 섞고(40%: 중계 화면 아스널 지그재그 안쪽이 팀 칸 빨강의
  // 밝기 38~41%로 측정됨), 대표색이 거의 검정이면 밝게 섞는다.
  // 단, 등번호가 검정이고 대표색이 어둡지 않으면(리즈 노랑+검정 등) 유채색처럼 검정을 그대로 쓴다.
  // 대표색 40% + 검정은 밝은 대표색에서 탁한 중간색이 되어 지그재그 바깥이 연하게 보였다.
  // 반대로 대표색이 거의 검정이고 등번호가 흰색이면(풀럼 등) 흰색을 그대로 쓴다. 섞으면 회색으로 보인다.
  // 검정이 아니어도 40%로 어둡게 한 색이 팀 칸과 구분되지 않으면(스코틀랜드/밀월 남색 등) 역시 흰색을 쓴다.
  // 명도로는 지그재그가 보이는 빌라 #480024(14.1%)가 스코틀랜드(13.9%)와 밀월(14.5%) 사이라 나눌 수 없어 OKLab 색 차이로 판단한다.
  const PL_ZIGZAG_MIN_DARK_DIFF = 0.105;
  function plZigzagDarkDiff(bg) {
    const rgb = parseAnyColor(bg);
    const oklab = scale => {
      const [r, g, b] = [rgb.r, rgb.g, rgb.b].map(n => {
        const v = n / 255 * scale;
        return v > 0.04045 ? Math.pow((v + 0.055) / 1.055, 2.4) : v / 12.92;
      });
      const l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0515 * b);
      const m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b);
      const s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.6300 * b);
      return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.9780 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s];
    };
    const [base, dark] = [oklab(1), oklab(0.4)];
    return Math.hypot(...base.map((v, i) => v - dark[i]));
  }

  function plZigzagAccentColor(bg, num) {
    const hsl = color => {
      const rgb = parseAnyColor(color);
      if (!rgb) return null;
      const [r, g, b] = [rgb.r / 255, rgb.g / 255, rgb.b / 255];
      const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
      return { s: d ? d / (1 - Math.abs(2 * l - 1)) : 0, l };
    };
    const n = hsl(num);
    if (n && n.s >= 0.25 && n.l > 0.08 && n.l < 0.92) return num;
    const base = hsl(bg);
    if (!base) return '#ffffff';
    if (n && n.l <= 0.08 && base.l >= 0.12) return num;
    if (n && n.l >= 0.92 && (base.l < 0.12 || plZigzagDarkDiff(bg) < PL_ZIGZAG_MIN_DARK_DIFF)) return num;
    return base.l < 0.12 ? `color-mix(in srgb, ${bg} 30%, #fff)` : `color-mix(in srgb, ${bg} 40%, #000)`;
  }

  function getColorContract(color) {
    const rgb = parseAnyColor(color);
    if (!rgb || ![rgb.r, rgb.g, rgb.b].every(Number.isFinite)) return '#ffffff';
    const brightness = (rgb.r * 299 + rgb.g * 587 + rgb.b * 114) / 1000;
    return brightness > 130 ? '#000000' : '#ffffff';
  }

(function init() {
  // 페이지 로드 즉시 default(친선경기) CSS 적용(저장된 리그 아이디가 없을 시)
  if(state.leagueId == null) {
    changeCSS('css/theme/result_style_default.css');
  }
})();

/** 점수판 내용·승부차기·메모 배치·배율을 갱신하고 준비된 점수판을 표시한다. */
/** 퇴장 카드가 팀 칸 위로 드러나는 비율. 테마와 관계없이 카드 높이의 55%만 보이게 한다. */
const FSM_RED_CARD_EXPOSURE = .55;
/**
 * 퇴장 카드를 팀 칸 윗변 기준으로 카드 높이의 55%만 위로 나오게 옮기고, 나머지(팀 칸과 겹치는 부분)는 잘라낸다.
 * 테마마다 카드 top과 z-index, 팀 칸 배경(투명/그라데이션)이 달라 겹친 부분이 비치거나(엑스트라클라사·브라질)
 * 완전히 가려지는(엘리트세리엔) 문제가 있어, 위치와 보이는 영역을 실제 렌더 좌표로 직접 맞춘다.
 */
function syncFsmRedCardExposure(board) {
  if (!board) return;
  const scale = board.getBoundingClientRect().width / board.offsetWidth || 1;
  board.querySelectorAll('.div-rc').forEach(rc => {
    rc.style.top = '';
    rc.style.clipPath = '';
    const card = rc.querySelector('.rc-card');
    const team = rc.closest('.teams-left, .teams-right');
    if (!card || !team || rc.classList.contains('hidden')) return;
    const cardRect = card.getBoundingClientRect(), teamTop = team.getBoundingClientRect().top;
    if (!cardRect.height) return;
    const shift = (teamTop - FSM_RED_CARD_EXPOSURE * cardRect.height - cardRect.top) / scale;
    rc.style.top = `${(parseFloat(getComputedStyle(rc).top) || 0) + shift}px`;
    // 이동 후 컨테이너 아랫변에서 팀 칸 윗변까지를 잘라 겹친 부분이 어떤 배경 위에서도 보이지 않게 한다.
    const bottom = rc.getBoundingClientRect().bottom;
    rc.style.clipPath = `inset(-4px -4px ${Math.max(0, (bottom - teamTop) / scale)}px -4px)`;
  });
}

window.fsmBoardRender = function() { applyText(); applyPSO(); syncAggQuickControls(currentFsmBoard()); autoLayoutNotes(); initBoardScale(); syncFsmRedCardExposure(currentFsmBoard()); revealFsmBoard(); };

/**
 * 같이보기에서는 점수판 크기를 같이보기 설정(watchBoardScale, 기본 85%)이 따로 정한다.
 * 이 화면에서 연 클릭 메뉴는 공통 점수판 배율 대신 그 값을 보여 주고 바꾼다.
 */
function scoreboardScaleUsesWatch() {
  return document.body.classList.contains('watch-active') && typeof WATCH_SETTINGS !== 'undefined';
}

/** 기존 테마 탭의 점수판 배율을 클릭 메뉴에도 표시한다. 같이보기에서는 같이보기 점수판 크기를 표시한다. */
function syncScoreboardScaleControl(root, key) {
  const control = root.querySelector(`[data-scale-key="${key}"]`);
  if (!control) return;
  const watch = scoreboardScaleUsesWatch();
  const input = control.querySelector('input');
  // 범위도 각 설정의 허용 범위를 따른다(공통 50~125%, 같이보기 WATCH_SETTINGS.watchBoardScale).
  [input.min, input.max] = watch ? WATCH_SETTINGS.watchBoardScale.slice(3, 5) : [50, 125];
  const value = watch ? getSetting('watchBoardScale') : getBoardScale();
  input.value = value;
  control.querySelector('output').textContent = `${value}%`;
}

/** 클릭 메뉴도 기존 점수판 배율 입력 경로를 사용한다. */
function createScoreboardScaleControl(key, label) {
  const control = document.createElement('div');
  control.className = 'fsm-scale-control';
  control.dataset.scaleKey = key;
  control.innerHTML = `<label><span>${label}</span><output></output></label><div><input type="range" min="50" max="125" step="1" aria-label="${label}"><button type="button">초기화</button></div>`;
  const update = value => {
    if (scoreboardScaleUsesWatch() && window.fsmScaleDrag) {
      window.previewWatchBoardScale(Number(value));
      control.querySelector('output').textContent = `${value}%`;
      return;
    }
    if (scoreboardScaleUsesWatch()) {
      // 같이보기 점수판 크기는 설정 저장 -> 같이보기 sync -> reapplyBoardScale(getBoardScale이 이 값을 읽음)로 바로 반영된다.
      setSetting('watchBoardScale', Number(value));
      syncScoreboardScaleControl(control.parentElement || control, key);
      syncAggQuickControls(currentFsmBoard());
      return;
    }
    const source = document.getElementById('boardScaleRange');
    source.value = value;
    source.dispatchEvent(new Event('input', { bubbles: true }));
    // 드래그 중에는 syncAggQuickControls를 건너뛰므로 표시 값만 바로 맞춘다(점수판은 커지는데 100%로 남던 문제).
    control.querySelector('output').textContent = `${source.value}%`;
    if (!window.fsmScaleDrag) syncAggQuickControls(currentFsmBoard());
  };
  control.querySelector('input').addEventListener('input', event => update(event.target.value));
  control.querySelector('input').addEventListener('pointerdown', () => {
    // 메뉴는 점수판 메뉴 레이어에 있어 드래그 중에는 위치를 갱신하지 않으면 그 자리에 그대로 남는다.
    startScoreboardScaleDrag(control.closest('#boardAggControls'));
  });
  control.querySelector('input').addEventListener('pointercancel', finishScoreboardScaleDrag);
  control.querySelector('input').addEventListener('lostpointercapture', finishScoreboardScaleDrag);
  control.querySelector('input').addEventListener('change', () => persist());
  control.querySelector('button').addEventListener('click', () => {
    if (scoreboardScaleUsesWatch()) update(SETTINGS_DEFAULTS.watchBoardScale);
    else {
      resetBoardScale();
      syncAggQuickControls(currentFsmBoard());
      syncScoreboardScaleControl(control.parentElement, key);
    }
    persist();
  });
  const wrapper = document.createElement('div');
  wrapper.append(control);
  syncScoreboardScaleControl(wrapper, key);
  return control;
}

/** 배율 슬라이더를 누른 동안의 상태. body 클래스로 점수판을 합성 레이어에 올린다(layout.css). */
function startScoreboardScaleDrag(panel) {
  window.fsmScaleDrag = { panel };
  document.body.classList.add('is-scaling-board');
}

/** 메뉴를 다시 열어도 전역 종료 리스너는 하나만 유지한다. */
function finishScoreboardScaleDrag() {
  const drag = window.fsmScaleDrag;
  if (!drag) return;
  window.fsmScaleDrag = null;
  document.body.classList.remove('is-scaling-board');
  syncAggQuickControls(currentFsmBoard());
  // 같이보기 크기는 설정이 바뀌면 js/watch/settings.js가 배율을 다시 적용한다. 값이 그대로여도 미리보기는 지워야 한다.
  if (drag.watchScale != null && drag.watchScale !== getSetting('watchBoardScale')) setSetting('watchBoardScale', drag.watchScale);
  else window.reapplyBoardScale?.();
  persist();
}
window.addEventListener('pointerup', finishScoreboardScaleDrag);
const settingsScaleSlider = document.getElementById('boardScaleRange');
settingsScaleSlider?.addEventListener('pointerdown', () => startScoreboardScaleDrag(null));
settingsScaleSlider?.addEventListener('pointercancel', finishScoreboardScaleDrag);
settingsScaleSlider?.addEventListener('lostpointercapture', finishScoreboardScaleDrag);

if (document.fonts) {
  let fontRenderRaf = 0;
  /**
   * 글꼴 준비 완료 후 실제 글꼴의 메트릭으로 보드 배치를 다시 계산하도록 예약한다.
   * 최초 fonts.ready와 loadingdone이 같은 프레임에 도착하면 하나의 rAF로 합친다.
   * 예약 플래그는 렌더 직전에 해제하므로 이후 다른 테마의 새 글꼴이 완료되면
   * 별도의 갱신을 예약할 수 있다. 파일 캐시 여부와 관계없이 실제 완료 알림을 처리한다.
   *
   * @returns {void} 보드 갱신은 다음 애니메이션 프레임에서 실행된다.
   */
  const scheduleFontRender = () => {
    // 같은 글꼴 완료에서 ready와 loadingdone이 함께 오는 경우 한 번만 갱신한다.
    if (fontRenderRaf) return;
    fontRenderRaf = requestAnimationFrame(() => {
      fontRenderRaf = 0;
      boards.forEach(board => withBoard(board, () => window.fsmBoardRender()));
    });
  };
  document.fonts.ready.then(scheduleFontRender);
  // 최초 글꼴 준비 완료 이후에도 테마 변경으로 새 글꼴이 로딩될 수 있다.
  // 대체 글꼴이 아닌 로딩된 글꼴로 숫자의 위치 보정값을 다시 계산한다.
  document.fonts.addEventListener('loadingdone', scheduleFontRender);
}
