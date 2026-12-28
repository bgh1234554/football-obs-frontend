/**
 * [라운드 이름 한글 표기]
 * API의 leagueRound를 상대전적, 경기 정보, 교체 명단 아래 대회 줄에 표시할 한글로 바꾼다.
 *
 *  - 이름 전체가 맞을 때만 바꾸며, 표에 없는 이름은 API 표기를 그대로 보여 준다.
 *  - 뒤에 붙는 번호('- 10')의 단위는 어느 표에 넣는지로 정해진다.
 *    ROUND_LEAGUE_STAGES는 10R, ROUND_MATCH_STAGES는 10차전, ROUND_KNOCKOUT_STAGES는 번호 없이 쓴다.
 *  - 새 이름은 해당하는 표에 [영문 소문자 정규식, 한글] 한 줄을 추가한다.
 */
const ROUND_LEAGUE_STAGES = [
  [/^regular season$/, '정규시즌'],
  [/^league (stage|phase)$/, '리그 스테이지'],
  [/^(championship|title) (group|round)$/, '챔피언십 라운드'],
  [/^relegation (group|round)$/, '강등 라운드'],
  [/^(\d+)(st|nd|rd|th) (phase|stage)$/, '$1차 스테이지'],
  [/^apertura$/, '아페르투라'],
  [/^clausura$/, '클라우수라'],
  [/^round$/, ''],
];
const ROUND_MATCH_STAGES = [
  [/^group stage$/, '조별리그'],
  [/^group ([a-z]|\d+)$/, '$1조'],
  [/^league ([a-d])$/, '리그 $1'],
  [/^final round$/, '최종 라운드'],
  [/^(\d+)(st|nd|rd|th) round$/, '$1라운드'],
];
const ROUND_KNOCKOUT_STAGES = [
  [/^knockout round play-?offs?$/, '녹아웃 플레이오프'],
  [/^(\d+)(st|nd|rd|th) qualifying round$/, '예선 $1라운드'],
  [/^qualifying round$|^qualification$/, '예선'],
  [/^preliminary round$/, '예비 라운드'],
  [/^promotion play-?offs?$/, '승격 플레이오프'],
  [/^relegation play-?offs?$/, '강등 플레이오프'],
  [/^play-?offs?$|^play-?off round$/, '플레이오프'],
  [/^(round of 128|64th finals)$/, '128강'],
  [/^(round of 64|32nd finals)$/, '64강'],
  [/^(round of 32|16th finals)$/, '32강'],
  [/^(round of 16|8th finals)$/, '16강'],
  [/^quarter-?finals?$/, '8강'],
  [/^semi-?finals?$/, '4강'],
  [/^3rd place( final| play-?off)?$/, '3위 결정전'],
  [/^finals?$/, '결승'],
  [/^(club )?friendlies( \d+)?$|^friendly international$/, '친선경기'],
];

/** API 라운드 이름을 한글로 바꾼다. 예: 'Regular Season - 30' -> '정규시즌 30R', 'Clausura - Semi-finals' -> '클라우수라 4강' */
function formatRoundKo(round) {
  const text = String(round || '').trim();
  const replay = /\s+replays?$/i.test(text);
  const find = (table, name) => {
    const entry = table.find(([re]) => re.test(name.toLowerCase()));
    // 조 이름처럼 원문에서 가져오는 글자는 대문자로 적는다.
    return entry ? name.toLowerCase().replace(entry[0], entry[1]).toUpperCase() : null;
  };
  const parts = text.replace(/\s+replays?$/i, '').split(/\s+-\s+/);
  const number = /^\d+$/.test(parts.at(-1)) && parts.length > 1 ? parts.pop() : '';
  let unit = '';
  const names = parts.map(name => {
    const league = find(ROUND_LEAGUE_STAGES, name);
    if (league !== null) { unit = 'R'; return league; }
    const match = find(ROUND_MATCH_STAGES, name);
    if (match !== null) { unit = '차전'; return match; }
    return find(ROUND_KNOCKOUT_STAGES, name);
  });
  if (names.includes(null) || (number && !unit)) return text;
  return [...names, number && number + unit, replay && '재경기'].filter(Boolean).join(' ');
}
