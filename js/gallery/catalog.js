// 로고는 실제 점수판과 같은 로고 CDN에서 읽는다. 장면이 픽셀을 읽으므로 CORS를 허용하는 주소만 쓴다.
const cdn='https://bgh1234554.github.io/football-obs-logo-cdn/';
// 키는 경기 데이터의 리그·팀 ID다. 시즌 참가 대회와 장면을 분리해 같은 장면을 재사용한다.
export const leagues = {
  39: {name:'프리미어리그',logo:cdn+'leagues/PremierLeague.png'},
  78: {name:'분데스리가',logo:cdn+'leagues/Bundesliga.svg'},
  292: {name:'K리그 1',logo:cdn+'leagues/KLeague1.svg'},
  2: {name:'UEFA 챔피언스리그',type:'cup'},
  848: {name:'UEFA 컨퍼런스리그',type:'cup'},
  1: {name:'FIFA 월드컵',type:'national'},
  8: {name:'FIFA 여자 월드컵',type:'national'},
  7: {name:'AFC 아시안컵',type:'national'},
  22: {name:'CONCACAF 골드컵',type:'national'},
  6: {name:'아프리카 네이션스컵',type:'national'}
};
// 대표팀은 continent에 대륙을 적고, league에 먼저 보여 줄 대회를, cups에 나머지 참가 대회를 적는다.
// 남녀 대표팀은 한 항목을 함께 쓴다. 여자 대표팀은 cups에 8(여자 월드컵)만 더하면 같은 장면이 나온다.
const continents = {europe:'유럽',asia:'아시아',africa:'아프리카',northAmerica:'북중미',southAmerica:'남미',oceania:'오세아니아'};
// 점수판에는 풀네임을 쓴다. 상대는 같은 리그의 더비·라이벌 팀으로 고르고, 점수판이 너무 길면 이름이 짧은 라이벌을 쓴다.
const teams = {
  42: ['아스날',cdn+'clubs/England/Arsenal.png','#ef0107','#ffffff'],
  51: ['브라이튼 앤 호브 알비온',cdn+'clubs/England/BrightonAndHoveAlbion.png','#0054a5','#ffffff'],
  165: ['보루시아 도르트문트',cdn+'clubs/Germany/BorussiaDortmund.png','#ffe600','#000000'],
  162: ['베르더 브레멘',cdn+'clubs/Germany/WerderBremen.png','#1d9053','#ffffff'],
  47: ['토트넘 홋스퍼',cdn+'clubs/England/TottenhamHotspur.png','#ffffff','#0b1c56'],
  52: ['크리스탈 팰리스',cdn+'clubs/England/CrystalPalace.png','#ffffff','#1b458f'], // 브라이튼과 같은 파란색이라 배경과 글자색을 바꾼다.
  174: ['샬케 04',cdn+'clubs/Germany/Schalke04.png','#004a9a','#ffffff'],
  175: ['함부르크',cdn+'clubs/Germany/HamburgerSV.png','#ffffff','#0054a6'],
  2767: ['울산 HD','https://indvel.github.io/utils/fsm/logos/KLeague/Ulsan_HD_FC.svg','#013f8a','#ffffff'],
  2764: ['포항 스틸러스',cdn+'clubs/SouthKorea/PohangSteelers.png','#ad0713','#ffffff']
};
export function teamInfo(id) {
  const [name,logo,bg,ink]=teams[id];
  return {id,name,logo,bg,ink,baseColor:bg};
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
  tiger: {publisher:'울산 HD',title:'울산현대, ‘강인+용맹한 호랑이’ 신규 엠블럼 공개',url:'https://www.uhdfc.com/board/board_view.php?buid=news_g&no_seq=55613'},
};
export const clubs=[
  {id:42,name:'아스날',league:39,opponent:47,cups:[2],scenes:[
    ['cannon','정면으로 본 대포',
      '1886년 런던 울리치의 군수공장 노동자들이 팀을 창단했습니다. 엠블럼의 대포와 별명 ‘거너스’는 이 역사에서 나왔습니다.',
      '측면을 향한 포신이 정면으로 돌아옵니다. 발사와 함께 금빛 충격파가 퍼지며 GOAL이 찍힙니다.',
      [refs.badge, refs.woolwich]]
  ]},
  {id:51,name:'브라이튼',league:39,opponent:52,cups:[848],scenes:[
    ['seagull','갈매기의 비행',
      '크리스털 팰리스 팬들이 ‘이글스’를 외치자 브라이튼 팬들은 ‘시걸스’로 응수했습니다. 그 구호 속 갈매기를 부두 위에 띄웠습니다.',
      '부두 위를 날던 갈매기가 수면을 스치면 물결을 따라 GOAL이 떠오릅니다.',
      [refs.seagulls]]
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
// 왼쪽 목록과 모아 보기가 함께 쓰는 묶음이다. 클럽대항전에는 국내 리그 묶음이 없는 팀만 넣는다.
// 리그에 이미 있는 팀의 대항전 점수판은 상세 화면의 대회 버튼으로 본다.
// 리그와 클럽대항전은 장면이 있는 팀이 생기면 나타나고, 국가대표는 비어 있어도 준비 중으로 보여 준다.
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
    {key,name,continent:true,teams:clubs.filter(club=>club.continent===key)}))}
];
