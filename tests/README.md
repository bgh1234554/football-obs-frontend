# 테스트

`tests/`의 실행 코드는 기능별로 나눴다. 각 `.cjs` 파일은 독립 실행하며, 기본 작업 디렉터리는 저장소 루트다.

| 폴더 | 검증 대상 |
| --- | --- |
| `display/` | 화면 크기별 배치, 닉네임 CSV, 단축키 설정, 팀 경기 패널 |
| `scoreboard/` | 모든 FSM 점수판 테마를 도는 정렬·전환·레드카드·승부차기·합계 점수, 리그별 테마 매핑, 시계·추가시간 편집 |
| `events/` | 이벤트 시간 수정·구간 구분·자동 스크롤·새 이벤트 표시 |
| `fixture/` | 경기 상태와 시계 |
| `lineup/` | 포메이션 변환·이름 줄바꿈·수동 입력·선수 검색·교체 선수 합성·팀 닉네임·이름 피팅 재사용 |
| `tactics/` | 폴링 중 전술판 선수 위치 유지, 벤치 트레이 |
| `unit/` | 저장·닉네임·선수 식별 등 공통 로직 회귀 |

Node.js가 필요하다. 브라우저 테스트는 Playwright와 Chromium도 필요하다. 새 작업 환경에서는 `tests/`에서 `npm install`과 `npx playwright install chromium`을 실행한다.

저장소 루트에서 실행한다.

| 명령 | 내용 |
| --- | --- |
| `npm test --prefix tests` | 기본 실행. 파일 4개를 동시에 돌린다. 점수판 테스트는 대표 테마만 돈다(아래 "점수판 테마 선택") |
| `npm run test:audit --prefix tests` | 전체 검사. 점수판 테스트가 등록된 모든 테마를 돈다. develop/master에 올리면 GitHub Actions(`.github/workflows/tests.yml`)가 자동으로 실행한다 |
| `npm run test:unit --prefix tests` | 브라우저 없는 로직 테스트만 |
| `node tests/run-all.cjs scoreboard lineup` | 폴더나 파일 이름 일부로 골라 실행. `--audit`(전체 검사), `--jobs=4`(동시 실행, 없으면 하나씩)를 함께 쓸 수 있다 |
| `node tests/events/events-period-boundaries.cjs` | 파일 하나만 실행 |

언제 무엇을 돌리는지:

- 코드를 고칠 때마다: 바꾼 기능의 테스트만 돌린다(`node tests/run-all.cjs events`처럼 폴더나 파일 이름 일부로 고름).
- 작업 단위가 끝났을 때(완료 보고, 커밋 전): 기본 실행 전체(`npm test --prefix tests`)가 통과해야 한다.
- 전체 검사(`test:audit`)는 develop/master push 때 GitHub Actions에 맡기고 평소에는 직접 돌리지 않는다.

`run-all.cjs`는 파일마다 걸린 시간과 가장 느린 파일 10개를 출력한다. 공통 브라우저 설정(`openPage`, `settle`, `waitForAnimations`)은 `tests/helpers.js`, 테스트용 경기 데이터는 `tests/fixtures/`에 둔다.

### 점수판 테마 선택

점수판 테스트는 테마 목록을 `Object.keys(FSM_THEMES)` 대신 `tests/fsm-themes.js`의 `fsmTestThemes()`에서 받는다.

- 기본 실행: `fsm-board.js`의 그리는 방식 묶음(`FSM_*_THEMES`) 조합마다 대표 테마 하나, 아직 push하지 않은 변경에서 CSS가 바뀐 테마, 그 테스트가 따로 검사하는 테마(`fsmTestThemes(['unl'])`처럼 고정)를 돈다.
- 전체 검사(`--audit`, `test:audit`): 모든 테마를 돈다. 포메이션 조합처럼 경우의 수가 큰 검사도 모든 조합을 돈다.
- 새 테마나 새 묶음은 소스에서 읽어 자동으로 들어간다. 특정 테마만의 분기를 검사하면 그 테마를 고정 목록에 넣는다.

## 테스트 작성 기준

백엔드 테스트와 같은 원칙을 따른다. 테스트는 "무엇을 보장하는가(계약)"를 지키는 코드이고, 개발 중 확인용 스크립트가 아니다.

| 종류 | 백엔드에 대응하는 것 | 이 프로젝트의 예 | 실행 |
| --- | --- | --- | --- |
| 로직 테스트 | 서비스 단위 테스트 | 포메이션 변환, 이벤트 구간 계산, 저장 용량 초과 처리 (`lineup/formation-transitions.cjs`, `events/events-period-boundaries.cjs`, `unit/review-regressions.cjs`) | Node만 사용, 빠름 |
| 화면 기능 테스트 | 컨트롤러/통합 테스트(MockMvc) | 경기 데이터를 넣고 화면 결과 확인 (`fixture/`, `lineup/manual-lineup-controls.cjs`, `display/nickname-csv.cjs`) | Playwright 브라우저 |
| 전체 순회 테스트 | 파라미터화 테스트(`@ParameterizedTest`) | 모든 점수판 테마·리그를 도는 정렬·레드카드·승부차기 (`scoreboard/`) | Playwright 브라우저 |

1. **새 파일은 새 기능 단위가 생길 때만 만든다.** 백엔드에서 서비스 클래스 하나에 테스트 클래스 하나를 두는 것과 같다. 버그 수정은 기존 파일에 검사(케이스)를 하나 추가하는 것으로 끝낸다. 백엔드에서 `@Test` 메서드를 추가하지 테스트 클래스를 새로 만들지 않는 것과 같다.
2. **테마·리그·데이터별로 파일을 나누지 않는다.** 목록(`fsmTestThemes()`, `LEAGUE_THEME_MAP`)을 도는 테스트에 넣어, 새 테마를 추가하면 자동으로 검사되게 한다.
3. **계약을 검사하고 디자인 값은 고정하지 않는다.** "홈/원정 팀명 높이가 같다", "레드카드는 55%만 보인다"처럼 지켜야 할 규칙을 검사한다. 특정 테마의 색상 코드·px 값을 그대로 적는 검사는 디자인을 바꿀 때마다 깨지므로 피한다(응답 JSON의 필드 계약은 검사하되 내부 private 값은 검사하지 않는 것과 같다).
4. **가능하면 로직 테스트로 쓴다.** 순수 계산(이름 매칭, 데이터 합성, CSV 파싱 등)은 브라우저 없이 Node에서 확인하는 편이 빠르고 덜 깨진다. 화면 결과가 핵심일 때만 브라우저 테스트를 쓴다.
5. **일회성 확인은 커밋하지 않는다.** 픽셀 측정, 특정 경기 재현, 수치 비교처럼 한 번 확인하고 끝나는 스크립트는 임시 폴더에서 돌리고 지운다. 그 확인에서 지켜야 할 규칙이 나오면 3번처럼 기존 테스트에 규칙으로 넣는다. 아무 검사도 하지 않고 저장만 하는 스크린샷·결과 파일도 남기지 않는다(픽셀을 분석하는 캡처는 메모리에서만 쓴다).
6. **모든 테스트는 `npm test`(`run-all.cjs`)로 함께 돌고, 다시 돌려도 결과가 같아야 한다.** 실패하는 테스트를 그대로 두지 않는다. 코드가 맞으면 테스트를 고치고, 테스트가 맞으면 코드를 고친다.
7. **고정 시간으로 기다리지 않는다.** `waitForTimeout` 대신 조건(`waitForFunction`), 프레임(`settle`), 애니메이션 종료(`waitForAnimations`)를 기다린다. 테마·배율을 도는 반복 안의 고정 대기는 테마 수만큼 곱해진다. 앱의 디바운스나 자동 전환처럼 실제 시간이 지나야 하는 검사는 `pageDelay(page, ms)`(helpers.js, 페이지 안의 타이머)를 쓴다. `waitForTimeout`은 Node 쪽 시계라 동시 실행(`--jobs`)으로 브라우저가 느려지면 앱 타이머보다 먼저 끝나 결과가 흔들린다.
8. **조작 흐름은 대표 경우에서 한 번, 테마별 결과는 테마 목록으로.** 클릭·키보드처럼 테마와 무관한 동작은 모든 테마에서 반복하지 않는다.

점수판 테스트는 테마 목록(`fsmTestThemes()`)을 도는 기능별 테스트로 둔다(정렬, 팀컬러 띠, 레드카드, 승부차기, 합계 점수, 테마 전환 등). 리그 ID별 자동 테마 선택과 수동 선택은 `scoreboard/fsm-league-theme-map.cjs`가, 테마 CSS의 범위·글꼴 선언 규칙은 `scoreboard/fsm-theme-load-state.cjs`가 기본 실행에서도 모든 리그·테마에 대해 확인한다.

일부 점수판 테스트는 리그 로고를 CDN URL에서 직접 불러오므로 인터넷 연결이 필요하다.

중복된 폭·긴 팀명 검증은 `scoreboard/fsm-board-layout.cjs`, K리그·세리에 A의 점수 경계 검증은 `scoreboard/fsm-score-edges.cjs`, 팀명 세로 정렬은 `scoreboard/fsm-text-alignment.cjs`(글꼴 기준)와 `scoreboard/fsm-strip-ink-alignment.cjs`(실제 픽셀·홈/원정 기준선)로 확인한다. 추가시간의 숨김 영역 클릭과 기존 편집 동작은 `scoreboard/fsm-extra-editor.cjs`에서 함께 검증한다.
