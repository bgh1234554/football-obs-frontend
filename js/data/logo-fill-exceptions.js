/**
 * [로고 채우기 예외: 원본 URL별 내부 마스크 제외]
 * 로고 내부의 투명 영역을 자동으로 색칠하지 않을 원본 이미지 URL 목록이다(사용자 직접 편집용 단일 진입점).
 * 판단은 js/core/logo-trim.js가 URL을 정규화한 뒤 수행하며, 이 파일은 불변 목록만 제공한다.
 *
 * 추가 방법:
 *   - 아래 출처별 묶음에 원본 URL을 한 줄씩 추가한다. 순서는 동작에 영향이 없다.
 *   - URL의 쿼리(?...)와 프래그먼트(#...)는 비교에서 제외하므로 원본 주소만 적는다.
 *   - 다른 출처의 같은 파일명에는 적용하지 않는다(파일명만으로 다른 CDN/경로의 로고까지 제외하지 않음).
 *
 * 참고:
 *   - 여기 등록해도 바깥 투명 여백 trim과 크기·중심 보정은 그대로 동작한다. 분석 전체를 끄는 설정이 아니라
 *     의도된 내부 투명성만 보존하는 용도다.
 *   - 기존 채우기 캐시가 있어도 예외가 우선한다.
 *   - logo-trim.js가 실행될 때 이 목록을 읽으므로 overlay_dashboard.html에서 logo-trim.js보다 먼저 로드한다.
 */
const LOGO_FILL_EXCLUDED_URLS = Object.freeze([
  'https://bgh1234554.github.io/football-obs-logo-cdn/nt/RussiaFA.svg',
  'https://bgh1234554.github.io/football-obs-logo-cdn/nt/GermanyFA.png',
  'https://bgh1234554.github.io/football-obs-logo-cdn/clubs/England/NewcastleUnited.svg',
  'https://bgh1234554.github.io/football-obs-logo-cdn/clubs/England/DerbyCounty.svg',
  'https://bgh1234554.github.io/football-obs-logo-cdn/clubs/England/PeterboroughUnited.svg',
  'https://bgh1234554.github.io/football-obs-logo-cdn/clubs/England/SheffieldWednesday.svg',
  'https://bgh1234554.github.io/football-obs-logo-cdn/clubs/Russia/Zenit.png',
  'https://bgh1234554.github.io/football-obs-logo-cdn/clubs/Russia/DynamoMoscow.png',
  'https://bgh1234554.github.io/football-obs-logo-cdn/clubs/Scotland/Hibernian.png',
  'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/PremierLeague.png',
  'https://indvel.github.io/utils/fsm/logos/EPL/Liverpool_FC_New.svg',
  'https://media-handle-obsoverlay.b-cdn.net/football/teams/33.png',
  'https://media-handle-obsoverlay.b-cdn.net/football/teams/68.png'
]);
