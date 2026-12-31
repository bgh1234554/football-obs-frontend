import * as scenes from './scenes.js';
import * as england from './scenes-england.js';
const part=(board,k)=>board.querySelector('[data-fsm-part="'+k+'"]');
function decorateBand(board,fill,theme,ink,dir,track){
  const art=document.createElement('div');
  art.className='league-art';
  art.setAttribute('aria-hidden','true');
  fill.append(art);
  if(theme==='cl'){
    art.style.background='linear-gradient(90deg,transparent 12%,#ffffff44 29%,white 33%,transparent 35% 65%,white 67%,#ffffff44 71%,transparent 88%)';
    track(art,[{scale:'.1 1'},{scale:'1.65 1'}],300,150,'ease-out');
  }else{
    const motif=document.createElement('div');
    motif.style.cssText='position:absolute;inset:0 -120px;color:'+ink;
    art.append(motif);
    art.style.transform='scaleX('+dir+')';
    if(theme==='pl'){
      // 점수판 가운데 지그재그(background_pl_zigzag.svg)의 사선 경계를 같은 크기로 반복한다.
      // 점수판처럼 바깥 경계는 강조색, 안쪽은 팀색으로 흐려진다. 원정은 이동 방향만 뒤집고 사선 방향은 유지한다.
      const accent=getComputedStyle(board).getPropertyValue('--fsm-pl-'+(dir<0?'away':'home')+'-accent').trim()||ink;
      const [from,to]=dir<0?[1,0]:[0,1];
      motif.style.color=accent;
      motif.innerHTML='<svg viewBox="0 0 1248 48" preserveAspectRatio="xMinYMid slice" fill="url(#plZig)" style="width:auto;height:100%'+(dir<0?';transform:scaleX(-1)':'')+'">'+
        '<linearGradient id="plZig" x1="'+from+'" x2="'+to+'"><stop offset=".12" stop-color="currentColor"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient>'+
        Array.from({length:13},(_,i)=>'<path transform="translate('+(i*96)+')" d="M0 0H70L96 22.5H78L100 48H30L8 22.5H26Z"/>').join('')+'</svg>';
    }else if(theme==='bundes'){
      motif.style.background=[12,26,42,58,74,88].map((y,i)=>
        'linear-gradient(90deg,currentColor 64%,transparent 64%) '+(i*91)+'px '+y+'% / '+(154+i*43)+'px '+(i%3+2)+'px repeat-x').join(',');
    }else if(theme==='kleague'){
      // 리그 배지의 위쪽 꼭짓점과 K 사이 곡선을 확대해 띠의 위아래로 이어지게 한다.
      const shard='<path d="M0 32 Q9 24 21 16 Q31 -3 44 -16 L43 1 Q22 17 13 41Z"/>'+
        '<path opacity=".62" d="M10 67 Q13 7 91 -2 Q62 16 51 32 Q57 49 78 68 Q47 58 31 45Z"/>';
      motif.innerHTML='<svg viewBox="0 0 1120 56" preserveAspectRatio="none" fill="currentColor">'+
        Array.from({length:13},(_,i)=>'<g transform="translate('+(i*92)+')">'+shard+'</g>').join('')+'</svg>';
    }
    track(motif,[{translate:'-100px 0'},{translate:'100px 0'}],300,150,'ease-out');
  }
  const peak=theme==='cl' ? .52 : theme==='bundes' ? .23 : theme==='pl' ? 1 : .29;
  track(art,[{opacity:0},{offset:.4,opacity:peak},{offset:.6,opacity:peak},{opacity:0}],300,150);
}
const nameMetrics=document.createElement('canvas').getContext('2d');
function centerTeamName(box,name){
  const line=document.createElement('span'),baseline=document.createElement('span');
  baseline.style.cssText='display:inline-block;width:0;height:0;vertical-align:baseline';
  line.append(name,baseline);
  box.append(line);
  const css=getComputedStyle(line);
  nameMetrics.font=css.fontStyle+' '+css.fontWeight+' '+css.fontSize+' '+css.fontFamily;
  const m=nameMetrics.measureText(name);
  const center=baseline.getBoundingClientRect().top+(m.actualBoundingBoxDescent-m.actualBoundingBoxAscent)/2;
  const rect=box.getBoundingClientRect();
  baseline.remove();
  // 반 픽셀을 올림하면서 한 줄 더 내려가는 현상을 막는다.
  const offset=Math.trunc(((rect.top+rect.bottom)/2-center)*devicePixelRatio)/devicePixelRatio;
  line.style.transform='translateY('+offset+'px)';
}
// 띠가 지정한 위치를 지나는 시간을 실제 이징 곡선에서 찾는다. 장면을 준비할 때만 계산한다.
function sweepTime(animation,fraction){
  const {delay,duration}=animation.effect.getTiming();
  let lo=delay,hi=delay+duration;
  for(let i=0;i<12;i++){
    const mid=(lo+hi)/2;
    animation.currentTime=mid;
    if(animation.effect.getComputedTiming().progress<fraction)lo=mid;
    else hi=mid;
  }
  animation.currentTime=0;
  return (lo+hi)/2;
}
// 팀명 뒤에서 처음 칠해진 칸이 팀색인지 본다.
function hasTeamFill(node,board,bg){
  const rgb='rgb('+[1,3,5].map(i=>parseInt(bg.slice(i,i+2),16)).join(', ')+')';
  for(;node&&node!==board.parentElement;node=node.parentElement){
    const {backgroundColor:color,backgroundImage:image}=getComputedStyle(node);
    if(image==='none'&&/, 0\)$/.test(color))continue;
    return (color+image).includes(rgb);
  }
  return false;
}
function mount(board,first,theme,scene,swap,ms){
    const name=first.name;
    const logo=part(board,swap?'awayLogo':'homeLogo');
    const score=part(board,swap?'awayScore':'homeScore');
    const side=swap?'away':'home',dir=swap?-1:1;
    const label=part(board,side+'Name').querySelector('.text'),style=getComputedStyle(label);
    const bounds=k=>part(board,k).getBoundingClientRect();
    const a=bounds('team-logo-left'),b=bounds('team-logo-right'),c=bounds(side+'Card');
    const own=swap?b:a,r=board.getBoundingClientRect();
    const x=Math.min(a.left,bounds('homeCard').left),y=Math.min(a.top,c.top);
    const w=Math.max(b.right,bounds('awayCard').right)-x,h=Math.max(a.bottom,c.bottom)-y;
    const lw=Math.min(own.width,110),space=(w-lw)/2;
    const layer=document.createElement('div');layer.className='gt ga';
    const left=getComputedStyle(part(board,'team-logo-left')),right=getComputedStyle(part(board,'team-logo-right'));
    Object.assign(layer.style,{left:x-r.left+'px',top:y-r.top+'px',width:w+'px',height:h+1+'px',
      borderRadius:[left.borderTopLeftRadius,right.borderTopRightRadius,right.borderBottomRightRadius,left.borderBottomLeftRadius].join(' ')});
    board.append(layer);
    function add(className,css){
      const n=document.createElement('div');n.className=className;
      Object.assign(n.style,css);layer.append(n);return n;
    }
    // 경기 배색의 명도가 달라져도 흰 소품과 검은 관중이 묻히지 않게 장면 쪽 바탕만 보정한다.
    const light=teamColorContrastRatio(first.bg,'#ffffff');
    const dark=teamColorContrastRatio(first.bg,'#000000');
    // 팀 칸이 팀색인 테마(PL·분데스리가 등)는 점수판의 글자색을 그대로 쓴다.
    // 팀색이 얇은 띠로만 나오는 테마(UCL·K리그 등)는 띠에 맞춘 팀 글자색을 쓴다. 읽기 어려우면 다음 후보로 넘어간다.
    const hex=color=>'#'+color.match(/\d+/g).slice(0,3).map(v=>(+v).toString(16).padStart(2,'0')).join('');
    const colors=[first.ink,light>dark ? '#ffffff':'#000000'];
    if(hasTeamFill(label,board,first.bg))colors.unshift(hex(style.color));
    const ink=colors.find(color=>teamColorContrastRatio(first.bg,color)>=TEAM_COLOR_MIN_TEXT_CONTRAST)||colors.at(-1);
    const adjust=first.id===165 ? dark<4.5 : light<4.5;
    const sceneBg=adjust ? first.baseColor : first.bg;
    const accent=add('gt-a',{background:ink});
    const fill=add('gt-f',{background:'linear-gradient(to '+(swap?'left':'right')+','+first.bg+' 49%,'+sceneBg+' 51%)'});
    const text=add('gt-n',{[swap?'right':'left']:0,width:space+'px',color:ink,
      fontFamily:style.fontFamily,fontSize:style.fontSize,fontWeight:style.fontWeight});
    centerTeamName(text,name);
    const area=add('scene',{[swap?'left':'right']:0,width:space+'px'});
    const canvas=document.createElement('canvas');area.append(canvas);
    const density=Math.max(2,devicePixelRatio);
    canvas.width=Math.round(density*area.clientWidth);
    canvas.height=Math.round(density*area.clientHeight);
    scenes.useTeamFont(label,Math.min(h*.66,space/4.4)*56/area.clientHeight,56/area.clientHeight);
    const bg=getComputedStyle(logo.parentElement).backgroundColor;
    const tile=add('gt-l',{left:space+'px',width:lw+'px',background:/, 0\)$/.test(bg)?'#f5f5f5':bg});
    const image=new Image();image.src=logo.src;tile.append(image);
    // 기존 E의 전환을 같은 시간축에 두어 일시정지와 탐색에도 색 띠와 로고가 함께 움직인다.
    const masks=[],sweep='cubic-bezier(.65,0,.35,1)',slide='cubic-bezier(.2,.8,.2,1)';
    function track(node,frames,length,delay,easing='linear',fill='both'){
      const a=node.animate(frames,{duration:length,delay,easing,fill});
      a.pause();a.currentTime=0;masks.push(a);
      return a;
    }
    const hidden='inset(0 100% 0 0)',full='inset(0 0 0 0)',out='inset(0 0 0 100%)';
    const enter=[{clipPath:swap?out:hidden},{clipPath:full}];
    const cover=track(accent,enter,260,0,sweep);
    track(fill,enter,300,150,sweep);
    if(['pl','cl','bundes','kleague'].includes(theme))decorateBand(board,fill,theme,ink,dir,track);
    track(tile,[{translate:(own.left+own.width/2-x-w/2)+'px 0'},{translate:'0 0'}],480,140,slide);
    track(text,[{opacity:0,translate:-dir*24+'px 0'},{opacity:1,translate:'0 0'}],360,330,slide);
    const uncover=track(layer,[{clipPath:full},{clipPath:swap?hidden:out}],380,ms-380,sweep);
    // 시안의 두 점수 상태를 모두 재서 숫자 폭이 달라져도 그림자까지 함께 숨긴다.
    const nodes=[...board.querySelectorAll('.team-score,.score-div,.total-score')]
      .filter(n=>n.offsetWidth&&n.offsetHeight);
    const measure=()=>nodes.map(n=>n.getBoundingClientRect());
    const before=measure();
    score.textContent='2';
    const after=measure();
    score.textContent='1';
    const band=layer.getBoundingClientRect();
    const exceeds=box=>box.top<band.top-1||box.bottom>band.bottom+1;
    if(nodes.length&&band.width&&[...before,...after].some(exceeds)){
      // 홈과 원정은 띠의 진행 방향이 반대다. 양쪽 점수와 구분자는 한 묶음으로 처리한다.
      const edge=(box,end)=>swap
        ?band.right-(end?box.left:box.right)
        :(end?box.right:box.left)-band.left;
      const first=Math.min(...before.map(b=>edge(b,false)))-6;
      const last=Math.max(...after.map(b=>edge(b,true)))+6;
      const hideBy=sweepTime(cover,Math.max(0,first/band.width));
      const showFrom=sweepTime(uncover,Math.min(1,last/band.width));
      nodes.forEach((node,i)=>{
        // 막대 안쪽으로 살짝 들어갔다가 제자리로 나온다. 원래 레이아웃은 유지한다.
        const shift=b=>Math.max(-12,Math.min(12,(band.top+band.bottom-b.top-b.bottom)/2));
        const tucked=b=>({opacity:0,translate:'0 '+shift(b)+'px'});
        track(node,[
          {offset:0,opacity:1,translate:'0 0',easing:'ease-in'},
          {offset:hideBy/ms,...tucked(before[i])},
          {offset:showFrom/ms,...tucked(after[i]),easing:'ease-out'},
          {offset:1,opacity:1,translate:'0 0'}
        ],ms,0,'linear','none');
      });
    }

    return {scene,canvas,score,masks,layer,ink:canvas.getContext('2d')};
}
function render(view,time,ms,swap){
  const {canvas,score,masks}=view;

  for(const a of masks)a.currentTime=time;
  const value=time>=710?'2':'1';
  if(score.textContent!==value)score.textContent=value;

  scenes.drawScene(view,time,ms,swap);
}

// 점수판 전환 전에 이전 프레임에 걸린 마스크와 애니메이션을 해제한다.
let active;
window.clearGoal = () => {
  if(!active)return;
  active.masks.forEach(animation=>animation.cancel());
  active.layer.remove();
  active=null;
};
window.prepareGoal = (team,theme,key,swap,ms) => {
  const board=document.getElementById('board');
  scenes.prepareMotifs(team.id,team.image);
  england.prepareMotifs(team.id,team.image);
  active=mount(board,team,theme,england[key]||scenes[key],swap,ms);
  return time=>render(active,time,ms,swap);
};
