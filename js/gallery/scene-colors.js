// 경기 색은 장면이 명시적으로 선택한 부분에만 쓴다. 엠블럼과 소품 픽셀은 변환하지 않는다.
const fixed=new Set([
  165, // 도르트문트의 노란 벽
  34,746, // 뉴캐슬과 선덜랜드의 줄무늬
  1346,50, // 스카이블루 특급과 맨시티의 하늘색
  162,2767 // 브레멘 마름모와 울산 호랑이
]);
const ratio=(bg,ink)=>teamColorContrastRatio(bg,ink);
const readable=(bg,ink)=>ratio(bg,ink)>=4.5?ink:ratio(bg,'#ffffff')>ratio(bg,'#000000')?'#ffffff':'#000000';
export function mixColor(a,b,k){
  const channel=(color,i)=>parseInt(color.slice(i,i+2),16);
  return '#'+[1,3,5].map(i=>Math.round(channel(a,i)*(1-k)+channel(b,i)*k).toString(16).padStart(2,'0')).join('');
}
// 소품은 제 색을 지키고, 놓인 면과 비슷해 묻힐 때만 두를 윤곽색을 고른다. 묻히지 않으면 null이다.
// tones에는 그 소재에 어울리는 어두운 색과 밝은 색을 넣는다.
export const rimFor=(ground,body,...tones)=>ratio(ground,body)>=2.2?null:
  tones.reduce((best,tone)=>Math.min(ratio(tone,ground),ratio(tone,body))>Math.min(ratio(best,ground),ratio(best,body))?tone:best);
// 어둠과 그림자에 섞는 팀색이다. 밝은 색을 그대로 섞으면 어둠이 회색이나 갈색으로 떠서 먼저 어둡게 한다.
export function deepen(color){
  let dark=color;
  for(let i=1;i<=20&&ratio(dark,'#ffffff')<12;i++)dark=mixColor(color,'#000000',i/20);
  return dark;
}
// 장면의 실제 바탕과 글자가 닿는 면을 구분한다. 밝은 종이·유리·리본의 글자는 각 그림에서 정한다.
export const cupTheme=theme=>['cl','uel','uecl'].includes(theme);

// 장면은 시안 키로 한 번만 선택한다. 유럽대항전에서는 점수판의 실제 바탕을 비워 두고
// 소품과 맞닿는 색을 고를 때만 대회 바탕의 대표색을 쓴다. 경기색 두 개는 DOM의 띠가 맡는다.
export function sceneColors(team,key,theme){
  if(!cupTheme(theme))return clubColors(team,key);
  const bg=theme==='cl'?'#00008b':'#000000',ink='#ffffff';
  return {...clubColors({...team,bg,ink},key),bg,ink,cup:true,bright:false,custom:false,
    accent:bg,secondary:ink,outline:null};
}

function clubColors({id,bg,ink,baseColor},key){
  // 팀명과 같은 면은 완성된 팀명 색을 사용한다. 별도 면만 자체 대비를 계산한다.
  const number=ratio(bg,ink)>=TEAM_COLOR_MIN_TEXT_CONTRAST?ink:readable(bg,ink);
  if(key==='centerCircle')return {bg,ink:number};
  // 리즈의 공작은 흰 바탕에 두고 머플러 앞면과 문구만 팀명 배색에 맞춘다.
  if(key==='peacock'||key==='peacockScarf'||key==='peacockDisplay')return {bg:baseColor,ink:'#0060a9',scarf:bg,print:number};
  // 옛 배지나 경기장의 글자판은 팀색과 팀명 글자색을 짝으로 쓴다. 상징은 장면이 제 색으로 그린다.
  if(key==='peacockTrain'||key==='smiley'||key==='leitch')return {bg,ink:number};
  if(fixed.has(id))return {bg:baseColor,ink:readable(baseColor,ink),accent:bg,secondary:number,custom:bg!==baseColor};
  // 타이어 자국은 등번호색, 그 안에 찍히는 글자는 유니폼색이다. 둘을 함께 뒤집는다.
  if(id===57)return {bg,ink:number,track:number,print:bg};
  if(id===64){
    // 검은 유니폼에는 호박색 면을 드러내고 그 위에 어두운 글자를 놓는다.
    const reverse=ratio(bg,'#16110d')<4.5;
    return {bg,ink:number,reverse};
  }
  if([42,51,66,49,36,55,45,52,40,47,35,65].includes(id)){
    // 팀명과 같은 바탕 위의 큰 글자는 점수판이 선택한 색을 우선한다.
    // 3:1은 넘지만 빠듯하면 글자색 대신 획 바깥에만 대비를 보탠다. 아스날의 빨강과 흰색(4.5:1)처럼 넉넉하면 두르지 않는다.
    const contrast=ratio(bg,ink);
    const outline=contrast>=TEAM_COLOR_MIN_TEXT_CONTRAST&&contrast<4?readable(ink,ink):null;
    return {bg,ink:number,outline,bright:ratio(bg,'#ffffff')<3};
  }
  if(id===33)return {bg,ink:number};
  // 흰 그래픽이 바탕에 직접 닿는 팀은 바탕만 보정한다. 밝은 무채색은 구단색을 남긴다.
  let ground=bg;
  if(bg!==baseColor&&ratio(bg,'#ffffff')<4.5){
    if(ratio(bg,'#ffffff')<1.5)ground=baseColor;
    else for(let i=1;i<=20&&ratio(ground,'#ffffff')<4.5;i++)ground=mixColor(bg,'#000000',i/20);
  }
  return {bg:ground,ink:readable(ground,ink)};
}
