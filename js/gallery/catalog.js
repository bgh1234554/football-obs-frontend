// 로고는 실제 점수판과 같은 로고 CDN에서 읽는다. 장면이 픽셀을 읽으므로 CORS를 허용하는 주소만 쓴다.
const cdn='https://bgh1234554.github.io/football-obs-logo-cdn/';
// 로고 CDN에 없는 대회는 경기 화면처럼 API 로고를 쓴다.
const media='https://media-handle-obsoverlay.b-cdn.net/football/leagues/';
// 키는 경기 데이터의 리그·팀 ID다. 시즌 참가 대회와 장면을 분리해 같은 장면을 재사용한다.
export const leagues = {
  39: {name:'프리미어리그',logo:cdn+'leagues/PremierLeague.png'},
  78: {name:'분데스리가',logo:cdn+'leagues/Bundesliga.svg'},
  292: {name:'K리그 1',logo:cdn+'leagues/KLeague1.svg'},
  2: {name:'UEFA 챔피언스리그',logo:media+'2.png',type:'cup'},
  3: {name:'UEFA 유로파리그',logo:media+'3.png',type:'cup'},
  848: {name:'UEFA 컨퍼런스리그',logo:media+'848.png',type:'cup'},
  1: {name:'FIFA 월드컵',logo:media+'1.png',type:'national'},
  8: {name:'FIFA 여자 월드컵',logo:media+'8.png',type:'national'},
  7: {name:'AFC 아시안컵',logo:media+'7.png',type:'national'},
  22: {name:'CONCACAF 골드컵',logo:media+'22.png',type:'national'},
  6: {name:'아프리카 네이션스컵',logo:media+'6.png',type:'national'}
};
// 대표팀은 continent에 대륙을 적고, league에 먼저 보여 줄 대회를, cups에 나머지 참가 대회를 적는다.
// 남녀 대표팀은 한 항목을 함께 쓴다. 여자 대표팀은 cups에 8(여자 월드컵)만 더하면 같은 장면이 나온다.
const continents = {europe:'유럽',asia:'아시아',africa:'아프리카',northAmerica:'북중미',southAmerica:'남미',oceania:'오세아니아'};
// 점수판에는 풀네임을 쓴다. 상대는 같은 리그의 더비·라이벌 팀으로 고르고, 점수판이 너무 길면 이름이 짧은 라이벌을 쓴다.
// 공통 장면의 가상 팀이 쓰는 무늬 없는 방패다.
const plainCrest=color=>'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="240"><path d="M14 14H186V126Q186 190 100 228Q14 190 14 126Z" fill="'+color+'" stroke="#c9d1da" stroke-width="10"/></svg>');
const teams = {
  42: ['아스날',cdn+'clubs/England/Arsenal.png','#ef0107','#ffffff'],
  51: ['브라이튼 앤 호브 알비온',cdn+'clubs/England/BrightonAndHoveAlbion.png','#0054a5','#ffffff'],
  165: ['보루시아 도르트문트',cdn+'clubs/Germany/BorussiaDortmund.png','#ffe600','#000000'],
  162: ['베르더 브레멘',cdn+'clubs/Germany/WerderBremen.png','#1d9053','#ffffff'],
  47: ['토트넘 홋스퍼',cdn+'clubs/England/TottenhamHotspur.png','#ffffff','#0b1c56'],
  52: ['크리스탈 팰리스',cdn+'clubs/England/CrystalPalace.png','#1b458f','#ffffff'],
  66: ['아스톤 빌라',cdn+'clubs/England/AstonVilla.png','#480024','#ffffff'],
  35: ['본머스',cdn+'clubs/England/Bournemouth.png','#d2151b','#ffffff'],
  55: ['브렌트포드',cdn+'clubs/England/Brentford.png','#e30613','#ffffff'],
  49: ['첼시',cdn+'clubs/England/Chelsea.png','#034694','#ffffff'],
  1346: ['코번트리 시티',cdn+'clubs/England/CoventryCity.png','#69b3e7','#ffffff'],
  45: ['에버튼',cdn+'clubs/England/Everton.png','#00009e','#ffffff'],
  36: ['풀럼',cdn+'clubs/England/Fulham.png','#000000','#ffffff'],
  64: ['헐 시티',cdn+'clubs/England/HullCity.png','#f28900','#000000'],
  57: ['입스위치 타운',cdn+'clubs/England/IpswichTown.png','#0032a5','#ffffff'],
  63: ['리즈 유나이티드',cdn+'clubs/England/LeedsUnited.png','#ffffff','#0060a9'],
  40: ['리버풀','https://indvel.github.io/utils/fsm/logos/EPL/Liverpool_FC_New.svg','#c8102e','#ffffff'],
  50: ['맨체스터 시티',cdn+'clubs/England/ManchesterCity.png','#a4cdee','#00285e'],
  33: ['맨체스터 유나이티드',cdn+'clubs/England/ManchesterUnited.png','#da020e','#ffe500'],
  34: ['뉴캐슬 유나이티드',cdn+'clubs/England/NewcastleUnited.svg','#000000','#ffffff'],
  65: ['노팅엄 포레스트',cdn+'clubs/England/NottinghamForest.png','#c8102e','#ffffff'],
  746: ['선덜랜드',cdn+'clubs/England/Sunderland.png','#eb172b','#ffffff'],
  174: ['샬케 04',cdn+'clubs/Germany/Schalke04.png','#004a9a','#ffffff'],
  175: ['함부르크',cdn+'clubs/Germany/HamburgerSV.png','#ffffff','#0054a6'],
  2767: ['울산 HD','https://indvel.github.io/utils/fsm/logos/KLeague/Ulsan_HD_FC.svg','#013f8a','#ffffff'],
  2764: ['포항 스틸러스',cdn+'clubs/SouthKorea/PohangSteelers.png','#ad0713','#ffffff'],
  17: ['대한민국',cdn+'nt/KFA.svg','#e6002d','#ffffff'],
  12: ['일본',cdn+'nt/JapanFA.png','#212b57','#ffffff'],
  [-1]: ['득점 팀',plainCrest('#1f4fa3'),'#1f4fa3','#ffffff'],
  [-2]: ['상대 팀',plainCrest('#59636f'),'#59636f','#ffffff']
};
// 두 팀 색이 비슷한 경기에서는 colors로 상대의 배경과 글자색을 바꾼다. base로 시작하는 값은 장면을 그릴 때 쓴 구단 기본색이다.
export function teamInfo(id,colors) {
  const [name,logo,bg,ink]=Object.assign([...teams[id]],colors&&{2:colors[0],3:colors[1]});
  return {id,name,logo,bg,ink,baseColor:teams[id][2],baseInk:teams[id][3]};
}
// 소재를 확인할 수 있는 원문을 등록하고, 장면별로 해당하는 자료만 연결한다.
const refs={
  badge: {publisher:'Premier League',title:'아스날 문장 속 대포와 거너스의 유래',url:'https://www.premierleague.com/en/news/4726407/all-20-premier-league-clubs-badges-explained/'},
  woolwich: {publisher:'Premier League',title:'울위치에서 시작된 아스날의 창단과 이름 변천',url:'https://www.premierleague.com/en/news/4592046'},
  seagulls: {publisher:'Brighton & Hove Albion',title:'Eagles! Seagulls! – The night a rivalry began',url:'https://www.brightonandhovealbion.com/media-article/Eagles%21-Seagulls%21-The-night-a-rivalry-began'},
  wall: {publisher:'BVB',title:'Südtribüne · 노란 벽과 머플러 응원 사진',url:'https://www.bvb.de/de/de/signal-iduna-park/suedtribuene.html'},
  roof: {publisher:'BVB',title:'Höher, breiter, weiter – der Ausbau des Stadions in Bildern',url:'https://www.bvb.de/de/de/aktuelles/news/news.html/News/Uebersicht/Hoeher-breiter-weiter-der-Ausbau-des-Stadions-in-Bildern.html'},
  choreo: {publisher:'BVB',title:'Danke für imposante Choreo · 서포터들의 대형 응원 연출',url:'https://www.bvb.de/de/de/aktuelles/news/news.html/2025/9/2/BVB-Danke-fuer-imposante-Choreo.html'},
  ferry: {publisher:'SV Werder Bremen',title:'Anreise mit dem Schiff · 베저슈타디온 선박 이용 안내',url:'https://www.werder.de/stadionerlebnis/weserstadion/verkehrskonzept'},
  diamond: {publisher:'SV Werder Bremen',title:'Corporate Design · 마름모와 W의 의미',url:'https://brand.werder.de/'},
  avLights: {publisher:'Aston Villa',title:'빌라 파크의 125가지 순간 · AV 조명탑',url:'https://avfc.co.uk/news/2022/april/16/125-memorable-villa-park-moments'},
  avLamps: {publisher:'When Saturday Comes',title:'Lights out · 사라진 축구장 조명탑',url:'https://www.wsc.co.uk/the-archive/lights-out/'},
  villa: {publisher:'Aston Villa',title:'구단 연혁',url:'https://www.avfc.co.uk/history/timeline/'},
  villan: {publisher:'Aston Villa',title:'돌아온 빌란, 만화 캐릭터의 역사',url:'https://www.avfc.co.uk/news/2024/november/27/the-return-of-the-villan/'},
  villanTifo: {publisher:'Aston Villa',title:'빌라 빌란의 대형 걸개들',url:'https://www.avfc.co.uk/news/2026/october/13/news-The-Villa-Villan-s-next-chapter-set-to-unfold/'},
  villanCards: {publisher:'Premier League',title:'카드를 든 빌라 빌란과 ‘클로버 에이스’',url:'https://www.premierleague.com/en/news/4607177/villa-villan-returns'},
  cherries: {publisher:'Dean Court Days',title:'디키 다우셋의 헤딩과 체리 별명 (PDF)',url:'https://www.pitchpublishing.co.uk/sites/default/files/associated_downloads/Dean%20Court%20Days%20sample.pdf#page=10'},
  beesName: {publisher:'위키백과 영어판',title:'브렌트포드의 역사 · 1894-95시즌과 별명',url:'https://en.wikipedia.org/wiki/History_of_Brentford_F.C.'},
  beesHive: {publisher:'Logo Design Love',title:'벌통이 그려진 옛 엠블럼과 새 엠블럼의 스케치',url:'https://www.logodesignlove.com/brentford-fc-crest-redesign'},
  beesDance: {publisher:'NC State Extension',title:'The Honey Bee Dance Language',url:'https://content.ces.ncsu.edu/honey-bee-dance-language'},
  bees: {publisher:'Design Week',title:'Brentford FC · 벌을 앞세운 새 엠블럼',url:'https://www.designweek.co.uk/issues/7-13-november-2016/brentford-fc-new-simpler-bolder-bee-crest/'},
  skyBlue: {publisher:'Historic Coventry',title:'스카이 블루 스페셜 · 팬 원정 열차 (PDF)',url:'https://www.historiccoventry.co.uk/skybluebirth/birth-of-sky-blues.pdf#page=16'},
  sydenham: {publisher:'Historic England',title:'시드넘 수정궁의 급수탑과 정원 · 필립 헨리 델라모트 사진',url:'https://historicengland.org.uk/images-books/photos/item/DP004605'},
  palace: {publisher:'Crystal Palace',title:'구단의 역사와 수정궁',url:'https://www.cpfc.co.uk/information/crystal-palace-history/'},
  leitchStand: {publisher:'Everton FC Heritage Society',title:'불런스 로드 스탠드 이야기',url:'https://efcheritagesociety.com/?p=16057'},
  leitchBrick: {publisher:'The Construction Index',title:'새 홈구장 벽돌에 담은 리치의 무늬',url:'https://theconstructionindex.co.uk/news/view/new-everton-kit-pays-homage-to-stadium-architect'},
  toffeeLady: {publisher:'Everton',title:'1950년대 토피 레이디의 회고',url:'https://www.evertonfc.com/news/2025/october/23/my-everton--149--life-as-a-1950s-toffee-lady/'},
  toffeeReturn: {publisher:'Premier League',title:'새 홈구장에 돌아온 토피 레이디',url:'https://www.premierleague.com/en/news/4475963/toffee-lady-returns-to-matchdays-at-hill-dickinson-stadium'},
  pavilion: {publisher:'Historic England',title:'경기장에서 본 파빌리온의 박공과 발코니 난간 · 사진 14.7',url:'https://historicengland.org.uk/images-books/publications/played-in-london-directory-sporting-assets-london/directoryofhistoricsportingassetsinlondon/#page=61'},
  balcony: {publisher:'NBC Sports',title:'코너에 있는 코티지의 지붕과 철제 난간 사진',url:'https://www.nbcsports.com/soccer/news/fulham-ever-wonder-why-there-is-an-actual-cottage-at-craven-cottage'},
  cottage: {publisher:'Fulham',title:'Craven Cottage · 홈구장의 역사',url:'https://www.fulhamfc.com/club/history/craven-cottage'},
  hullTiger: {publisher:'ITV News',title:'헐 시티의 새 호랑이 엠블럼 공개',url:'https://www.itv.com/news/calendar/2019-02-05/hull-city-reveal-new-club-crest-after-consultation-with-fans'},
  mauled: {publisher:'JOE',title:'허공을 할퀴는 헐 시티 팬들의 응원 동작',url:'https://www.joe.co.uk/sport/hull-city-worst-chant-english-football-leeds-united-213893'},
  mauledSong: {publisher:'Hull City Southern Supporters',title:'응원가 ‘Mauled by the Tigers’의 노랫말과 동작을 만든 팬들',url:'https://www.hcss.org.uk/hull-city-fans-chants-support-terrace-songs/'},
  tractorSticker: {publisher:'Ipswich Town',title:'The Tractor Boys 스티커',url:'https://shop.itfc.co.uk/products/the-tractor-boys-car-sticker'},
  tractorBoys: {publisher:'Foot The Ball',title:'트랙터 보이스라는 별명',url:'https://www.foottheball.com/explainer/tractor-boys-in-the-pl/'},
  leedsBadges: {publisher:'The Scratching Shed',title:'리즈 엠블럼의 역사',url:'https://www.thescratchingshed.com/2009/09/an-history-of-leeds-united-badges/'},
  leedsSmiley: {publisher:'FourFourTwo',title:'리즈의 스마일리 엠블럼 이야기',url:'https://www.fourfourtwo.com/us/news/leeds-uniteds-smiley-badge-explained-as-fans-heap-praise-on-clubs-retro-away-kit'},
  peacocks: {publisher:'Groundhopper Guides',title:'리즈의 별명 피콕스와 요크셔 장미',url:'https://groundhopperguides.com/club/leeds-united/'},
  shankly: {publisher:'Liverpool FC',title:'구단 문장과 문구 안내 (PDF)',url:'https://assets.liverpoolfc.com/uploads/LFCBrandGuidelines_May2016.pdf#page=12'},
  bananas: {publisher:'Manchester City',title:'관중석의 바나나 풍선',url:'https://www.mancity.com/features/citybananas/'},
  blueMoon: {publisher:'Manchester City',title:'시티 DNA · 응원가 블루문',url:'https://www.mancity.com/news/mens/city-dna-blue-moon-63723411'},
  threeRivers: {publisher:'Manchester City',title:'새 배지의 배와 세 강',url:'https://www.mancity.com/news/club-news/club-news/2016/june/mcfc-new-badge-is-here'},
  gateLions: {publisher:'Fulham SW6',title:'스탬퍼드 브리지 정문을 지킬 푸른 사자',url:'https://www.fulhamsw6.com/page/fulhamsw6/info/conchelsea032.htm'},
  gateLionsPlan: {publisher:'World Soccer Talk',title:'첼시의 사자 조형물 설치 계획',url:'https://worldsoccertalk.com/news/chelsea-plan-bizarre-statues-in-stamford-bridge-renovation-20230908-WST-454786.html'},
  liquidator: {publisher:'GOAL',title:'첼시의 입장곡 리퀴데이터',url:'https://www.goal.com/en/news/chelsea-walk-on-music-what-is-the-song-they-walk-out-to/1w1x6ush4aqc91qn85412ubwqi'},
  liquidatorClap: {publisher:'Far Out',title:'축구장을 사로잡은 1969년 자메이카 연주곡',url:'https://faroutmagazine.co.uk/liquidator-ska-instrumental-history-in-english-football/'},
  redDevils: {publisher:'Football.co.uk',title:'맨체스터 유나이티드 배지 이야기',url:'https://www.football.co.uk/news/the-story-behind-manchester-uniteds-badge/750362/'},
  toonArmy: {publisher:'Lower Block',title:'뉴캐슬을 툰 아미라고 부르는 이유',url:'https://lowerblock.com/articles/toon-army-why-are-newcastle-called-toon-army/'},
  tyneBridge: {publisher:'Northumbria University',title:'도시의 상징이 된 타인 브리지',url:'https://newsroom.northumbria.ac.uk/pressreleases/expert-comment-newcastles-iconic-tyne-bridge-how-it-became-a-symbol-of-the-citys-changing-fortunes-2753642'},
  magpies: {publisher:'Premier Skills English',title:'뉴캐슬 유나이티드 소개 (PDF)',url:'https://premierskillsenglish.britishcouncil.org/sites/default/files/learning/585/downloads/featuredclub-newcastleunited.pdf#page=2'},
  blackCats: {publisher:'The Guardian',title:'선덜랜드의 별명이 된 검은 고양이',url:'https://www.theguardian.com/football/2000/feb/22/newsstory.sport4'},
  roker: {publisher:'When Saturday Comes',title:'선덜랜드의 상징과 별명 (PDF)',url:'https://www.wsc.co.uk/wp-content/uploads/2020/03/Who_are_ya__Sunderland.pdf#page=2'},
  cockerel: {publisher:'Tottenham Hotspur',title:'공 위의 수탉을 담은 새 배지',url:'https://www.tottenhamhotspur.com/news/1028435/club-unveils-new-badge'},
  plBadges: {publisher:'Premier League',title:'프리미어리그 20개 구단의 배지 해설',url:'https://www.premierleague.com/en/news/4726407/all-20-premier-league-clubs-badges-explained/'},
  tiger: {publisher:'울산 HD',title:'울산현대, ‘강인+용맹한 호랑이’ 신규 엠블럼 공개',url:'https://www.uhdfc.com/board/board_view.php?buid=news_g&no_seq=55613'},
};
export const clubs=[
  {id:42,name:'아스날',league:39,opponent:47,cups:[2],scenes:[
    ['cannon','정면으로 본 대포',
      '1886년 런던 울리치의 군수공장 노동자들이 팀을 창단했습니다. 엠블럼의 대포와 별명 ‘거너스’는 이 역사에서 나왔습니다.',
      '측면을 향한 포신이 정면으로 돌아옵니다. 발사와 함께 금빛 충격파가 퍼지며 GOAL이 찍힙니다.',
      [refs.badge, refs.woolwich]]
  ]},
  {id:66,name:'아스톤 빌라',league:39,opponent:1346,cups:[2],scenes:[
    ['villanAce','빌란의 클로버 에이스',
      '별명 ‘빌란스’는 구단 이름 빌라에서 나왔지만 악당(villain)과 소리가 비슷합니다. 1905년 무렵부터 고깔모자와 망토, 콧수염을 갖춘 악당 만화 캐릭터 ‘빌라 빌란’이 그려졌습니다. 2026년 3월 빌라 파크에는 이 캐릭터가 클로버 에이스를 든 대형 걸개가 걸렸습니다. 카드를 던지는 동작은 이 시안을 위해 구상했습니다.',
      '빌란이 모자챙을 들고 노려보다가 카드 네 장을 뒤집어 깝니다. 마지막에 날린 클로버 에이스가 스쳐 지나가면 카드가 차례로 뒤집히며 GOAL이 나옵니다.',
      [refs.villan, refs.villanCards, refs.villanTifo]],
    ['floodlights','A와 V 모양의 조명탑',
      '1970년대 빌라 파크의 조명탑은 전구가 구단 머리글자인 A와 V 모양으로 달려 있었습니다. 고속도로를 지나는 운전자들도 볼 수 있었습니다.',
      '조명탑에 AV가 켜집니다. 전구들이 밤하늘로 튀어 올랐다가 다시 모이며 GOAL을 밝힙니다.',
      [refs.avLights, refs.avLamps]],
    ['villa','사자와 별',
      '엠블럼의 사자와 별을 가져왔습니다. 사자가 앞발로 별을 쳐 올리는 동작은 이 시안을 위해 구상했습니다.',
      '떨어진 별이 하늘색 선을 튕기면 누워 있던 GOAL이 한 번에 일어섭니다.',
      [refs.villa, refs.plBadges]],
    ['villanBadge','빌란의 클로버 에이스 · 엠블럼풍',
      '빌라 파크의 걸개에서 클로버 에이스를 든 빌란을 골랐습니다. A의 얼굴과 콧수염, 모자 형태를 유지하고 엠블럼 방패처럼 하늘색 모자에 클라렛 선을 둘렀습니다. 모자 띠에는 사자의 노란색을 썼습니다.',
      'A와 같은 순서로 모자챙이 들리고 카드가 펼쳐집니다. 빌란이 던진 에이스가 네 장을 차례로 뒤집어 GOAL을 완성합니다.',
      [refs.villan, refs.villanCards, refs.villanTifo, refs.plBadges]]
  ]},
  {id:35,name:'본머스',league:39,opponent:51,cups:[3],scenes:[
    ['cherries','헤딩과 체리',
      '배지 속 옆얼굴은 공격수 디키 다우셋을 떠올리게 합니다. 구단의 별명 ‘체리스’는 화면 양끝의 열매로 넣었습니다.',
      '옆얼굴이 배지에서 튀어나와 공을 머리로 받아 치면 줄무늬가 출렁입니다. 앞으로 튀어나온 공이 O에 꽂히고 나머지 글자가 터져 나옵니다.',
      [refs.cherries, refs.plBadges]]
  ]},
  {id:55,name:'브렌트포드',league:39,opponent:36,scenes:[
    ['waggleDance','8자 춤',
      '꿀벌은 벌집 위에서 8자로 춤추며 먹이가 있는 곳을 동료에게 알립니다. 별명 ‘비스’와 엠블럼의 벌에 이 습성을 더했습니다.',
      '벌이 벌집에 내려앉아 8자를 그리면 칸마다 꿀이 찹니다. 벌이 발을 구르자 꿀이 튀며 칸이 뒤집혀 GOAL이 나오고, 춤을 본 동료들이 날아와 함께 꼬리를 흔듭니다.',
      [refs.beesDance, refs.bees, refs.plBadges]],
    ['beesHeadline','신문에 실린 비스',
      '별명 ‘비스’는 잘못 전해진 응원에서 나왔다고 합니다. 1894-95시즌 보로 로드 칼리지 학생들이 친구 조지프 게틴스를 응원하며 외친 “Buck up B’s”가 신문에 ‘Bees’로 실렸습니다.',
      '학생들의 말풍선이 그대로 신문으로 바뀌면서 B’S가 BEES로 잘못 찍힙니다. 신문을 넘기면 다음 장에 GOAL이 실려 있고, 날아오른 벌들이 둘레에 벌집을 짓고 꿀을 채웁니다. 신문 지면과 학생들의 모습은 창작입니다.',
      [refs.beesName]],
    ['beehive','벌집 뒤집기',
      '구단의 별명은 ‘비스’입니다. 엠블럼의 벌을 그대로 가져와 육각 벌집 위에 앉혔습니다.',
      '벌이 밟은 칸부터 벌집이 차례로 뒤집히고, 흰 면에 나뉘어 있던 획이 GOAL로 맞춰집니다.',
      [refs.bees, refs.plBadges]],
    ['buckUpBees','벅 업, 비스!',
      'B와 같은 별명 이야기입니다. 학생들이 외친 “Buck up B’s”가 신문에 ‘Bees’로 실리면서 별명이 됐다고 전해집니다. 벌통은 1993년 엠블럼에서 가져왔습니다.',
      '밀짚모자를 쓴 학생들이 B를 외칩니다. 날아간 B가 날개를 펴 벌이 되고, 벌통에 들어갔다가 GOAL을 물고 나옵니다. 변신과 글자를 나르는 모습은 창작입니다.',
      [refs.beesName, refs.beesHive]]
  ]},
  {id:51,name:'브라이튼',league:39,opponent:52,opponentColors:['#ffffff','#1b458f'],cups:[848],scenes:[
    ['seagull','갈매기의 비행',
      '크리스털 팰리스 팬들이 ‘이글스’를 외치자 브라이튼 팬들은 ‘시걸스’로 응수했습니다. 그 구호 속 갈매기를 부두 위에 띄웠습니다.',
      '부두 위를 날던 갈매기가 바다로 내리꽂히면 물결을 따라 GOAL이 떠오릅니다. 갈매기는 상대 팀 로고를 먹이처럼 물고 나와 날아갑니다. 로고를 사냥하는 모습은 창작입니다.',
      [refs.seagulls]]
  ]},
  {id:49,name:'첼시',league:39,opponent:36,scenes:[
    ['gateLions','정문의 사자',
      '첼시는 2023년 스탬퍼드 브리지의 두 정문에 사자 조형물을 세우는 계획을 냈습니다. 납작한 알루미늄 판 일곱 장을 이어 엠블럼의 사자를 만드는 디자인이었습니다.',
      '흩어진 판 일곱 장이 맞물려 사자가 됩니다. 판은 다시 갈라져 GOAL을 맞추고, 양쪽 정문에는 사자가 한 마리씩 섭니다.',
      [refs.gateLions, refs.gateLionsPlan]],
    ['liquidator','박수 네 번',
      '첼시가 경기장에 들어설 때 트는 연주곡은 ‘리퀴데이터’입니다. 팬들은 박자에 맞춰 손뼉을 네 번 치고 ‘첼시!’를 외칩니다. 1969년에 나온 곡이라 레코드판으로 그렸습니다.',
      '손뼉을 칠 때마다 G, O, A, L이 하나씩 튀어나옵니다. 레코드판은 O가 되고, 마지막 함성에 사자 깃발이 올라옵니다.',
      [refs.liquidator, refs.liquidatorClap]],
    ['lionStaff','사자의 지팡이',
      '엠블럼의 사자는 앞발로 지팡이를 쥐고 있습니다. 지팡이로 간판을 돌리는 동작은 유래와 관계없이 이 시안을 위해 만든 연출입니다.',
      '지팡이 끝이 간판 홈에 걸립니다. 앞발이 반 바퀴 돌리면 뒷면의 GOAL이 정면을 향합니다.',
      [refs.plBadges]]
  ]},
  {id:1346,name:'코번트리 시티',league:39,opponent:66,scenes:[
    ['awayTrain','스카이 블루 스페셜',
      '코번트리에는 원정 팬을 태우던 열차 ‘스카이 블루 스페셜’이 있었습니다. 차창과 승차권, 하늘색 머플러를 한 장면에 담았습니다. 창밖에는 ‘세 첨탑의 도시’로 불리는 코번트리의 세인트 마이클, 홀리 트리니티, 크라이스트 처치 첨탑과 벽돌집을 그렸습니다. 테니슨은 시 「고다이바」에서 코번트리역의 기차를 기다리며 이 첨탑들을 바라봤다고 썼습니다.',
      '첨탑과 벽돌집이 창밖으로 지나갑니다. 검표기가 승차권에 구멍을 뚫어 O를 만들면 양옆의 머플러가 펴지며 나머지 글자가 나타납니다.',
      [refs.skyBlue,
        {publisher:'Wikisource',title:'테니슨의 「고다이바」',url:'https://en.wikisource.org/wiki/Poems_(Tennyson,_1843)/Volume_2/Godiva'},
        {publisher:'Wikimedia Commons',title:'배긴턴에서 본 코번트리 전경',url:'https://commons.wikimedia.org/wiki/File:Coventry_skyline_-_view_from_baginton_3g06.JPG'},
        {publisher:'Britain Express',title:'크라이스트 처치 첨탑',url:'https://www.britainexpress.com/counties/westmid/coventry/christchurch-spire.htm'}]]
  ]},
  {id:52,name:'크리스탈 팰리스',league:39,opponent:51,opponentColors:['#ffffff','#0054a5'],cups:[3],scenes:[
    ['glassRoof','발톱과 유리 지붕',
      '구단 이름은 1851년 만국박람회의 수정궁에서 왔습니다. 시드넘에 다시 세운 수정궁의 둥근 유리 지붕과 양끝 급수탑을 엠블럼 속 독수리와 함께 그렸습니다.',
      '발톱이 접힌 유리 지붕을 들어 올립니다. 네 면이 펴지면 어긋나 있던 반사상이 GOAL로 맞습니다.',
      [refs.palace, refs.sydenham, refs.plBadges]]
  ]},
  {id:45,name:'에버튼',league:39,opponent:40,scenes:[
    ['toffee','토피 사탕',
      '에버튼 홈 경기에는 관중석에 토피 사탕을 던져 주는 ‘토피 레이디’가 있습니다. 별명 ‘토피스’와도 이어지는 소재입니다.',
      '관중이 받은 토피의 양쪽 매듭을 당기면 구겨진 은박이 펴지며 GOAL이 드러납니다.',
      [refs.toffeeLady, refs.toffeeReturn]],
    ['leitch','리치의 X자 난간',
      '건축가 아치볼드 리치가 설계한 구디슨 파크 불런스 로드 스탠드의 2층 난간입니다. 파란 철골이 X자로 이어지는 이 무늬는 새 홈구장의 벽돌 벽에도 남았습니다.',
      '접혀 있던 철골이 펼쳐지며 2층 난간이 됩니다. 가운데 네 칸의 X가 양옆으로 열리면 GOAL이 나오고, 위층 관중이 머플러를 들고 뜁니다. 펼쳐지고 열리는 동작은 창작입니다.',
      [refs.leitchStand, refs.leitchBrick]]
  ]},
  {id:36,name:'풀럼',league:39,opponent:49,scenes:[
    ['cottage','크레이븐 코티지',
      '크레이븐 코티지의 경기장 모퉁이에 있는 파빌리온을 참고했습니다. 지붕 가운데 솟은 박공과 긴 발코니, 흰 철제 난간의 둥근 무늬를 살렸습니다.',
      '발코니 뒤편을 네 칸으로 나눈 건 득점 연출을 위한 각색입니다. 득점 팀 쪽부터 창이 등번호 색으로 바뀌고, 창틀 아래에서 팀 색으로 쓴 G·O·A·L이 차례로 올라옵니다.',
      [refs.pavilion, refs.balcony, refs.cottage]]
  ]},
  {id:64,name:'헐 시티',league:39,opponent:63,scenes:[
    ['maul','호랑이의 습격',
      '응원가 ‘Mauled by the Tigers’는 상대가 호랑이에게 할퀴이고 있다는 내용입니다. 팬들도 노래에 맞춰 허공을 할큅니다. 노랫말대로 호랑이가 덮치는 장면을 그렸습니다.',
      '호랑이가 화면을 X자로 두 번 할큅니다. 찢긴 자국이 벌어지면 GOAL이 드러납니다.',
      [refs.mauled, refs.mauledSong]],
    ['roar','호랑이의 포효',
      '구단의 별명은 ‘타이거스’입니다. 엠블럼의 호랑이 옆얼굴과 호박색 바탕의 검은 줄무늬를 썼습니다.',
      '포효가 검은 줄을 도미노처럼 쓰러뜨리면 가려져 있던 GOAL이 남습니다.',
      [refs.hullTiger, refs.plBadges]]
  ]},
  {id:57,name:'입스위치 타운',league:39,opponent:47,scenes:[
    ['tractor','트랙터의 바퀴 자국',
      '입스위치 팬과 선수단은 ‘트랙터 보이스’로 불립니다. 작은 앞바퀴와 큰 뒷바퀴로 트랙터를 알아볼 수 있게 했습니다.',
      '큰 뒷바퀴가 지나가면 등번호 색으로 자국이 남고 그 안에 유니폼 색으로 GOAL이 찍힙니다.',
      [refs.tractorSticker, refs.tractorBoys]]
  ]},
  {id:63,name:'리즈 유나이티드',league:39,opponent:33,scenes:[
    ['peacockScarf','공작과 흰 장미의 머플러',
      '1980년대 초 리즈 배지의 파란 공작과 지금 엠블럼의 요크셔 흰 장미를 한 장면에 담았습니다. 두 마리가 마주 보는 구도는 이 시안을 위해 만들었습니다.',
      '공작 두 마리가 가운데 핀 흰 장미에 고개를 숙이면 양쪽 꼬리깃이 펼쳐집니다. 두 마리가 물러나며 머플러가 팽팽해지고, 가운데 핀 장미가 두 송이로 나뉘어 머플러 끝을 장식합니다. 그 사이에서 GOAL이 커집니다.',
      [refs.leedsBadges, refs.peacocks, refs.plBadges]],
    ['peacockDisplay','정면으로 펼친 공작 깃',
      '리즈의 옛 공작 배지와 요크셔 흰 장미를 함께 담았습니다. 옆모습에서 정면으로 돌아서는 동작과 날개를 펼친 모습은 이 시안을 위해 그렸습니다.',
      '공작 한 마리가 중앙까지 걸어와 정면을 바라봅니다. 꼬리깃이 부채처럼 솟고 날개가 펼쳐지면 양옆에 GO와 AL이 드러나고 그 끝에 흰 장미가 핍니다.',
      [refs.leedsBadges, refs.peacocks, refs.plBadges]],
    ['peacock','장미와 공작',
      '리즈의 옛 별명 ‘피콕스’와 엠블럼의 요크셔 흰 장미를 묶었습니다.',
      '흰 장미 뒤에서 파란색과 노란색 공작 깃이 부채처럼 펼쳐집니다. 가운데에서 양쪽으로 머플러가 펴지면 팀명과 같은 배색으로 GOAL이 드러납니다.',
      [refs.peacocks, refs.plBadges]],
    ['peacockTrain','피콕의 꼬리깃',
      '별명 ‘피콕스’와 1980~1984년에 쓴 공작 엠블럼에서 가져왔습니다. 노란 원 앞에 선 왕관 쓴 파란 공작을 옮겼습니다.',
      '공작이 걸어간 자리마다 노란 깃이 일어서 막대를 덮습니다. 깃을 부르르 떨고 나면 큰 눈무늬 네 개가 열리며 GOAL이 됩니다. 걷는 모습과 글자가 되는 눈무늬는 창작입니다.',
      [refs.peacocks, refs.leedsBadges]],
    ['smiley','스마일리',
      '1973년에 나온 옛 엠블럼 ‘스마일리’입니다. 두 조각이 맞물려 웃는 얼굴이 되는 모양으로, 지금도 팬들이 아낍니다.',
      '두 조각이 굴러와 웃는 얼굴로 맞물립니다. 얼굴이 막대를 구르며 글자를 세우고, 되돌아와 O 자리에 멈춰 고개를 갸웃합니다. 구르는 동작은 창작입니다.',
      [refs.leedsSmiley, refs.leedsBadges]]
  ]},
  {id:40,name:'리버풀',league:39,opponent:45,cups:[2],scenes:[
    ['shankly','샹클리 게이트와 콥',
      '안필드의 샹클리 게이트 위에는 ‘You’ll Never Walk Alone’이 걸려 있습니다. 문 뒤에는 콥 관중석을 두었습니다.',
      '철문이 양쪽으로 열리면 콥이 아래부터 일어서며 GOAL을 밀어 올립니다.',
      [refs.shankly, refs.plBadges]]
  ]},
  {id:50,name:'맨체스터 시티',league:39,opponent:33,cups:[2],scenes:[
    ['blueMoon','세 강과 블루문',
      '‘블루문’은 1980년대부터 시티 팬들이 불러 온 응원가입니다. 제목의 푸른 달을 엠블럼의 범선, 세 강, 팬들의 바나나 풍선과 한 장면에 담았습니다.',
      '범선이 푸른 달 앞을 지나갑니다. 달은 고리만 남아 O가 되고, 나머지 글자는 강물에 비친 달빛에서 떠오릅니다. 범선을 따라온 바나나 풍선이 옆에서 출렁입니다.',
      [refs.blueMoon, refs.threeRivers, refs.bananas]],
    ['bananas','바나나 풍선',
      '1980년대 후반 시티 팬들은 관중석에 커다란 바나나 풍선을 들고 왔습니다. 그 풍선을 옆 사람에게 넘기는 장면입니다.',
      '풍선이 머리 위를 지날 때마다 팬들이 흰 카드를 들어 GOAL을 맞춥니다.',
      [refs.bananas]],
    ['threeRivers','세 강과 범선',
      '엠블럼의 배와 세 줄은 맨체스터의 항구와 강을 나타냅니다. 세 줄을 물결로 바꿔 돛대에 감았습니다.',
      '물결이 돛대를 감고 오르다 바람이 불면 흰 돛이 펴지며 GOAL이 읽힙니다.',
      [refs.threeRivers]]
  ]},
  {id:33,name:'맨체스터 유나이티드',league:39,opponent:50,cups:[2],scenes:[
    ['inferno','붉은 악마의 불길',
      '엠블럼의 붉은 악마와 삼지창을 그대로 가져왔습니다. 악마가 창을 던지고 불을 일으키는 동작은 이 시안을 위해 구상했습니다.',
      '날아온 삼지창이 돌며 불의 고리를 만듭니다. 고리가 O가 되면 불길이 옆 글자로 번지고, 창은 GOAL 옆에 박힙니다.',
      [refs.redDevils, refs.plBadges]],
    ['trident','삼지창과 리본',
      '별명 ‘붉은 악마’가 엠블럼에서 들고 있는 삼지창과 구단명을 감싼 리본을 가져왔습니다.',
      '삼지창이 리본 고리를 튕기면 양쪽 말림이 풀리며 금빛 GOAL이 펼쳐집니다.',
      [refs.redDevils, refs.plBadges]]
  ]},
  {id:34,name:'뉴캐슬 유나이티드',league:39,opponent:746,scenes:[
    ['toonArmy','툰 아미의 까치들',
      '‘툰(Toon)’은 뉴캐슬 사람들이 ‘타운(town)’을 부르는 발음에서 왔다고 전해지고, 팬들은 ‘툰 아미’라고 불립니다. 별명 ‘맥파이스’의 까치를 흑백 목도리를 두른 응원단으로 바꾸고, 도시를 상징하는 타인 브리지에 모았습니다. 까치가 글자를 바꾸는 동작은 이 시안을 위해 구상했습니다.',
      '까치 응원단이 다리에 내려앉아 구르면 TOON이 함께 뜁니다. T, O, N이 다리 아래로 빠진 자리에 까치 세 마리가 G, A, L을 물어다 놓고, 두 단어에 모두 있는 O는 자리를 지킵니다.',
      [refs.toonArmy, refs.magpies, refs.tyneBridge]],
    ['magpies','까치와 줄무늬',
      '뉴캐슬의 별명은 ‘맥파이스’입니다. 까치와 유니폼의 흑백 세로 줄무늬를 한 화면에 놓았습니다.',
      '까치가 밟고 있던 흰 줄에서 날아오르면 네 줄이 차례로 튀어 오르며 GOAL을 올립니다.',
      [refs.magpies]]
  ]},
  {id:65,name:'노팅엄 포레스트',league:39,opponent:66,scenes:[
    ['reflection','나무와 강에 비친 글자',
      '엠블럼의 나무와 그 아래 물결을 가져왔습니다. 강물에 비친 모습은 이 시안을 위해 더했습니다.',
      '물에 거꾸로 비친 글자가 수평선을 축으로 뒤집혀 강 위에 GOAL로 섭니다.',
      [refs.plBadges]]
  ]},
  {id:746,name:'선덜랜드',league:39,opponent:34,cups:[3],scenes:[
    ['blackCat','등대 앞의 검은 고양이',
      '선덜랜드 팬들은 2000년 투표로 ‘블랙 캐츠’를 별명으로 골랐습니다. 바닷가의 등대와 함께 그렸습니다.',
      '등대 불빛 속으로 고양이가 뛰어들면 빛이 벌어지며 줄무늬 위에 GOAL 그림자가 남습니다.',
      [refs.blackCats, refs.roker]]
  ]},
  {id:47,name:'토트넘 홋스퍼',league:39,opponent:42,scenes:[
    ['southStand','남쪽 지붕의 황금 수탉',
      '1909년부터 화이트 하트 레인을 지켰던 수탉을 본떠 새 경기장의 남쪽 스탠드 지붕에 세운 금빛 조형물에서 출발했습니다.',
      '황금 수탉이 지붕에 내려앉는 순간 조명이 득점 팀 쪽부터 켜집니다. 빛이 지나가는 순서대로 GOAL이 지붕 위로 튀어 오르고, 마지막에 금빛이 한 번 반짝입니다.',
      [{publisher:'Tottenham Hotspur',title:'새 경기장 지붕에 오른 황금 수탉',url:'https://www.tottenhamhotspur.com/news/983067/golden-cockerel-to-grace-new-stadium-roof'}]],
    ['cockerel','공을 멈춘 수탉',
      '구단 엠블럼은 공 위에 선 수탉입니다. 그 자세가 만들어지는 순간을 골 장면으로 옮겼습니다.',
      '수탉이 굴러온 가죽 공을 발로 멈추면 공이 O가 되어 GOAL이 완성됩니다.',
      [refs.cockerel, refs.plBadges]]
  ]},
  {id:165,name:'보루시아 도르트문트',league:78,opponent:174,cups:[2],scenes:[
    ['terrace','노란 벽과 머플러',
      '‘노란 벽’으로 불리는 남쪽 스탠드에서 팬들이 머플러를 들어 올린 사진을 참고했습니다.',
      '관중이 머플러를 펼치면 TOR의 가운데 모음이 함성처럼 길어졌다가 짧아집니다.',
      [refs.wall]],
    ['pylons','여덟 개의 노란 기둥',
      '경기장 증축 때 지붕을 받치던 안쪽 기둥을 외부의 노란 강철 기둥 여덟 개로 교체했습니다. 이 기둥의 실루엣을 살렸습니다.',
      '양쪽의 기둥이 차례로 솟아오르고 조명이 켜지며 TOR가 드러납니다.',
      [refs.roof]],
    ['cardStand','관중 카드섹션',
      '도르트문트 팬들이 관중석 전체에 큰 그림을 만드는 응원 연출에서 착안했습니다. 카드로 TOR를 만드는 동작은 이 시안을 위해 구상했습니다.',
      '관중이 검은 카드를 들어 올리면 흩어진 노란 획들이 TOR로 모입니다.',
      [refs.choreo, refs.wall]],
    ['waveScarf','관중 파도와 머플러',
      '남쪽 스탠드의 머플러 응원 사진에서 출발해, 관중의 움직임이 파도처럼 번지는 모습을 더했습니다.',
      '관중 사이로 파도가 지나가고 머플러가 팽팽하게 펴지며 TOR가 나타납니다.',
      [refs.wall]]
  ]},
  {id:162,name:'베르더 브레멘',league:78,opponent:175,scenes:[
    ['weserFerry','베저강 선착장',
      '홈 경기 전후에는 베저강을 따라 경기장까지 배가 다닙니다. 팬들이 선착장에 내리는 순간을 골 장면으로 옮겼습니다.',
      '배가 선착장에 닿으면 발판이 차례로 내려오며 TOR가 이어집니다.',
      [refs.ferry]],
    ['werderDiamond','열리는 마름모',
      '구단은 마름모에 북독일의 명확함과 결단력을, W에 전통과 소속감을 담았다고 설명합니다. 이 두 요소 중 흰 테두리를 움직이는 소품으로 골랐습니다.',
      '마름모가 움츠렸다가 갈라집니다. 녹색 물결이 퍼지고 TOR가 중앙에 안착합니다.',
      [refs.diamond]]
  ]},
  {id:2767,name:'울산 HD',league:292,opponent:2764,scenes:[
    ['tiger','호랑이의 시선',
      '울산 HD는 새 엠블럼에서 호랑이를 삼각형과 사선으로 표현했습니다. 이 선을 눈매와 발톱의 움직임으로 이어 봤습니다.',
      '호랑이의 눈이 가까워지면 발톱이 세 갈래로 화면을 가르며 GOAL을 드러냅니다.',
      [refs.tiger]]
  ]}
];
// 전용 장면이 없는 팀에 나오는 공통 장면이다.
const common=[['centerCircle','센터서클과 함성',
  '그라운드의 센터서클과 ‘GOOOAL’ 하고 길게 외치는 함성을 썼습니다. 유럽대항전에서는 대회 바탕을 유지하고 팀색은 점수판의 띠에 담습니다.',
  '득점한 쪽에서 굴러온 공이 중앙선을 밀어 센터서클을 엽니다. 원이 GOAL의 O가 됩니다. 함성에 맞춰 G와 AL이 양쪽으로 벌어지며 GOOOAL이 됐다가 다시 GOAL로 모입니다.',
  []]];
// 특정 팀의 것이 아니므로 가상의 팀 하나로 보여 주고, 밝기가 다른 팀 색을 골라 볼 수 있게 한다.
export const commonClub={id:-1,name:'공통 애니메이션',league:39,cups:[78,292,2,3,848,1],opponent:-2,scenes:common,
  palette:[['파랑','#1f4fa3','#ffffff'],['빨강','#c8102e','#ffffff'],['흰색','#ffffff','#111111'],['노랑','#ffd500','#111111'],['검정','#111111','#ffffff']]};
// 왼쪽 목록과 모아 보기가 함께 쓰는 묶음이다. 클럽대항전에는 국내 리그 묶음이 없는 팀만 넣는다.
// 리그에 이미 있는 팀의 대항전 점수판은 상세 화면의 대회 버튼으로 본다.
// 리그와 클럽대항전은 장면이 있는 팀이 생기면 나타나고, 국가대표는 비어 있어도 준비 중으로 보여 준다.
// 갤러리에서 고른 팀별 기본 시안이다. {팀 ID: 시안 이름}으로 저장하며 A는 저장하지 않는다.
// 방송 화면(js/core/goal-player.js)이 득점할 때마다 읽으므로 경기 중에 바꿔도 다음 골부터 쓰인다.
const SCENES='obs.goal.scenes.v1';
function savedScenes(){
  try{return JSON.parse(localStorage.getItem(SCENES))||{}}catch{return {}}
}
export const defaultScene=club=>Math.max(0,club.scenes.findIndex(([key])=>key===savedScenes()[club.id]));
export function setDefaultScene(club,index){
  const {[club.id]:_,...rest}=savedScenes();
  try{localStorage.setItem(SCENES,JSON.stringify(index?{...rest,[club.id]:club.scenes[index][0]}:rest));return true}catch{return false}
}
export const boards=club=>[club.league,...(club.cups||[])];
const group=id=>({key:String(id),league:id,name:leagues[id].name,logo:leagues[id].logo,
  teams:clubs.filter(club=>boards(club).includes(id)&&(leagues[id].type!=='cup'||leagues[club.league].type==='cup'))});
const competitionGroups=type=>Object.keys(leagues).map(Number)
  .filter(id=>(leagues[id].type||'league')===type).map(group).filter(item=>item.teams.length);
export const categories=[
  {name:'리그',groups:competitionGroups('league')},
  {name:'클럽대항전',groups:competitionGroups('cup')},
  {name:'국가대표 대회',groups:[1,8,7,22,6].map(group)},
  {name:'국가대표 대륙별',groups:Object.entries(continents).map(([key,name])=>(
    {key,name,continent:true,teams:clubs.filter(club=>club.continent===key)}))},
  {name:'공통',groups:[{key:'common',name:commonClub.name,single:true,teams:[commonClub]}]}
];
