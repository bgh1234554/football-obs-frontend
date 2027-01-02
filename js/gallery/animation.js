// 점수판 하나 위에 골 장면을 얹는다. 갤러리와 방송 화면(js/core/goal-player.js)이 같이 쓴다.
// 시간은 모두 ms이며 render(time)만으로 화면이 정해져 정지와 탐색에서도 같은 그림이 나온다.
import * as scenes from './scenes.js';
import * as england from './scenes-england.js';
import {sceneColors,cupTheme} from './scene-colors.js';
const SWAP=710; // 띠가 점수를 가린 동안 새 점수로 바꾸는 시각
const part=(board,k)=>board.querySelector('[data-fsm-part="'+k+'"]');
function decorateBand(board,fill,theme,ink,dir,track){
  const art=document.createElement('div');
  art.className='league-art';
  art.setAttribute('aria-hidden','true');
  fill.append(art);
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
    motif.innerHTML='<svg viewBox="0 0 1248 48" preserveAspectRatio="xMinYMid slice" fill="url(#plZig'+dir+')" style="width:auto;height:100%'+(dir<0?';transform:scaleX(-1)':'')+'">'+
      '<linearGradient id="plZig'+dir+'" x1="'+from+'" x2="'+to+'"><stop offset=".12" stop-color="currentColor"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient>'+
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
  const peak=theme==='bundes' ? .23 : theme==='pl' ? 1 : .29;
  track(art,[{opacity:0},{offset:.4,opacity:peak},{offset:.6,opacity:peak},{opacity:0}],300,150);
}
const nameMetrics=document.createElement('canvas').getContext('2d');
function centerTeamName(box,names,k){
  // 풀네임이 칸보다 길면 점수판에 쓰던 이름으로 바꾸고, 그래도 길면 글자를 줄인다.
  const room=box.clientWidth-20,boxCss=getComputedStyle(box);
  nameMetrics.font=boxCss.fontStyle+' '+boxCss.fontWeight+' '+boxCss.fontSize+' '+boxCss.fontFamily;
  const wide=text=>nameMetrics.measureText(text).width;
  const name=names.find(text=>wide(text)<=room)||names.at(-1);
  if(wide(name)>room)box.style.fontSize=parseFloat(boxCss.fontSize)*room/wide(name)+'px';
  const line=document.createElement('span'),baseline=document.createElement('span');
  baseline.style.cssText='display:inline-block;width:0;height:0;vertical-align:baseline';
  line.append(name,baseline);
  box.append(line);
  const css=getComputedStyle(line);
  nameMetrics.font=css.fontStyle+' '+css.fontWeight+' '+css.fontSize+' '+css.fontFamily;
  const m=nameMetrics.measureText(name);
  // 글자의 실제 위아래 끝이 막대 가운데에 오도록 기준선을 옮긴다. 레이어는 막대보다 1만큼 길어 그만큼 뺀다.
  // 기준선이 화면 픽셀 사이에 걸리면 위로 밀려 그려지므로 옮긴 뒤의 위치를 픽셀에 맞춘다. transform도 한 픽셀 위로 그려질 때가 있어 top을 쓴다.
  const now=baseline.getBoundingClientRect().top,rect=box.getBoundingClientRect();
  const wanted=(rect.top+rect.bottom-k)/2+k*(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2;
  baseline.remove();
  const offset=(Math.round(wanted*devicePixelRatio)/devicePixelRatio-now)/k;
  line.style.position='relative';line.style.top=offset+'px';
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
// 장면이 덮는 막대의 자리. 방송 화면은 점수판 배율과 화면 배율이 함께 걸려, 화면에서 잰 값을 점수판 안의 단위로 바꿔 쓴다.
function bandOf(board,side){
  const r=board.getBoundingClientRect();
  const k=Math.abs(r.width-board.offsetWidth)<1?1:r.width/board.offsetWidth;
  const bounds=name=>{
    const q=part(board,name).getBoundingClientRect();
    return {left:q.left/k,top:q.top/k,right:q.right/k,bottom:q.bottom/k,width:q.width/k};
  };
  const a=bounds('team-logo-left'),b=bounds('team-logo-right'),c=bounds(side+'Card');
  const x=Math.min(a.left,bounds('homeCard').left),y=Math.min(a.top,c.top);
  return {r,k,a,b,x,y,w:Math.max(b.right,bounds('awayCard').right)-x,h:Math.max(a.bottom,c.bottom)-y};
}
function mount(board,first,theme,key,swap,ms,scores,calm,width){
    const logo=part(board,swap?'awayLogo':'homeLogo');
    const side=swap?'away':'home',dir=swap?-1:1;
    const label=part(board,side+'Name').querySelector('.text'),style=getComputedStyle(label);
    const bar=bandOf(board,side),{r,k,a,b,y,h}=bar;
    const own=swap?b:a;
    // width를 주면 점수판 가운데를 기준으로 그 너비만큼 펼친다.
    const w=width||bar.w,x=bar.x+(bar.w-w)/2;
    const lw=Math.min(own.width,110),space=(w-lw)/2;
    const layer=document.createElement('div');layer.className='gt ga';layer.dataset.scene=key;
    const left=getComputedStyle(part(board,'team-logo-left')),right=getComputedStyle(part(board,'team-logo-right'));
    Object.assign(layer.style,{left:x-r.left/k+'px',top:y-r.top/k+'px',width:w+'px',height:h+1+'px',
      borderRadius:[left.borderTopLeftRadius,right.borderTopRightRadius,right.borderBottomRightRadius,left.borderBottomLeftRadius].join(' ')});
    board.append(layer);
    function add(className,css){
      const n=document.createElement('div');n.className=className;
      Object.assign(n.style,css);layer.append(n);return n;
    }
    const light=teamColorContrastRatio(first.bg,'#ffffff');
    const dark=teamColorContrastRatio(first.bg,'#000000');
    // 팀 칸이 팀색인 테마(PL·분데스리가 등)는 점수판의 글자색을 그대로 쓴다.
    // 팀색이 얇은 띠로만 나오는 테마(UCL·K리그 등)는 띠에 맞춘 팀 글자색을 쓴다. 읽기 어려우면 다음 후보로 넘어간다.
    const hex=color=>'#'+color.match(/\d+/g).slice(0,3).map(v=>(+v).toString(16).padStart(2,'0')).join('');
    const colors=[first.ink,light>dark ? '#ffffff':'#000000'];
    if(hasTeamFill(label,board,first.bg))colors.unshift(hex(style.color));
    const ink=colors.find(color=>teamColorContrastRatio(first.bg,color)>=TEAM_COLOR_MIN_TEXT_CONTRAST)||colors.at(-1);
    const europe=cupTheme(theme);
    const scene=england[key]||scenes[key];
    const palette=sceneColors({...first,ink},key,theme),sceneBg=palette.bg;
    const accent=add('gt-a',{background:ink});
    const fill=add('gt-f',{background:'linear-gradient(to '+(swap?'left':'right')+','+first.bg+' 49%,'+sceneBg+' 51%)'});
    // 유럽대항전은 점수판 양쪽 칸의 실제 바탕을 이어 붙인다. 팀색 띠는 점수판의 칸을
    // 복제해 점수판과 같은 CSS가 그대로 걸리게 한다. 점수판의 띠 모양이 바뀌면 여기도 따라 바뀐다.
    let stripe;
    if(europe){
      const card=getComputedStyle(part(board,side+'Card'));
      layer.dataset.cup=theme;
      layer.style.height=h+'px';
      accent.style.background=theme==='cl'?'#3232ff':getComputedStyle(board.querySelector('.scoreboard-main')).outlineColor;
      fill.style.background=theme==='cl'?getComputedStyle(board.querySelector('.scoreboard-main')).backgroundColor:card.backgroundColor;
      for(const [name,edge] of [['homeCard','left'],['awayCard','right']]){
        const cell=getComputedStyle(part(board,name));
        const half=document.createElement('div');
        Object.assign(half.style,{position:'absolute',[edge]:0,top:0,bottom:0,width:'50%',backgroundColor:cell.backgroundColor,backgroundImage:cell.backgroundImage});
        if(theme!=='cl'||name!==side+'Card')fill.append(half);
      }
      // 챔스는 팀명 칸의 아래 테두리가, 유로파와 컨퍼런스는 따로 있는 색 칸이 팀색 띠다.
      const source=part(board,side+(theme==='cl'?'Card':'Color')),width=theme==='cl'?space:source.offsetWidth;
      stripe=source.cloneNode(false);
      stripe.removeAttribute('id');
      delete stripe.dataset.fsmPart;
      stripe.classList.add('gt-stripe');
      Object.assign(stripe.style,{position:'absolute',top:0,height:'100%',margin:0,boxSizing:'border-box',transition:'none',
        [swap?'right':'left']:space-width+'px',minWidth:width+'px',maxWidth:width+'px'});
      fill.append(stripe);
    }
    const text=add('gt-n',{[swap?'right':'left']:0,width:space+'px',color:europe?style.color:ink,
      fontFamily:style.fontFamily,fontSize:style.fontSize,fontWeight:style.fontWeight});
    if(europe){
      if(theme==='cl')text.style.bottom=parseFloat(getComputedStyle(stripe).borderBottomWidth)+1+'px';
      else text.style.width=(space-stripe.offsetWidth)+'px';
    }
    centerTeamName(text,first.names||[first.name],k);
    const area=add('scene',{[swap?'left':'right']:0,width:space+'px'});
    const canvas=document.createElement('canvas');area.append(canvas);
    const density=Math.max(2,devicePixelRatio*k);
    canvas.width=Math.round(density*area.clientWidth);
    canvas.height=Math.round(density*area.clientHeight);
    const fonts=scenes.useTeamFont(label,Math.min(h*.66,space/4.4)*56/area.clientHeight,56/area.clientHeight);
    const bg=getComputedStyle(logo.parentElement).backgroundColor;
    const tile=add('gt-l',{left:space+'px',width:lw+'px',background:/, 0\)$/.test(bg)?'#f5f5f5':bg});
    if(europe){
      const css=getComputedStyle(logo.parentElement);
      Object.assign(tile.style,{boxSizing:'border-box',backgroundImage:css.backgroundImage,border:css.border});
    }
    const image=new Image();image.alt='';image.src=first.tile||logo.src;if(image.src)tile.append(image);
    // 기존 E의 전환을 같은 시간축에 두어 일시정지와 탐색에도 색 띠와 로고가 함께 움직인다.
    const masks=[],sweep='cubic-bezier(.65,0,.35,1)',slide='cubic-bezier(.2,.8,.2,1)';
    function track(node,frames,length,delay,easing='linear',fill='both'){
      const a=node.animate(frames,{duration:length,delay,easing,fill});
      a.pause();a.currentTime=0;masks.push(a);
      return a;
    }
    const hidden='inset(0 100% 0 0)',full='inset(0 0 0 0)',out='inset(0 0 0 100%)';
    const center='inset(0 50% 0 50%)';
    const enter=[{clipPath:europe?center:swap?out:hidden},{clipPath:full}];
    const cover=track(accent,enter,260,europe?155:0,sweep);
    if(calm)track(layer,[{opacity:0},{opacity:1}],200,0);
    track(fill,enter,europe?260:300,europe?164:150,sweep);
    if(europe){
      // 양 끝에서 가는 선이 만나면 중앙 배지가 서고 그 뒤로 두 칸이 동시에 열린다.
      for(const s of [-1,1]){
        const line=add('gt-trace',{left:'50%',width:'15%',height:'3px',top:s<0?'0':'auto',background:'var(--goal-stripe)'});
        track(line,[{translate:(s*3.85-.5)*100+'% 0'},{offset:.76,translate:'-50% 0',opacity:1},{translate:'-50% 0',opacity:0}],225,0,sweep);
      }
      layer.style.setProperty('--goal-stripe',first.bg);
      // 중앙에 새 배지가 뜰 때 양 끝에 이전 배지와 잘린 팀명이 남지 않도록 함께 걷는다.
      if(!calm)for(const name of ['homeLogo','awayLogo','homeName','awayName']){
        track(part(board,name),[
          {opacity:1},{offset:160/ms,opacity:1},{offset:240/ms,opacity:0},
          {offset:(ms-395)/ms,opacity:0},{offset:(ms-225)/ms,opacity:1},{opacity:1}
        ],ms,0,'linear','none');
      }
      track(tile,[{scale:'.1 .8',opacity:0},{offset:.7,scale:'1.04 1',opacity:1},{scale:'1 1',opacity:1}],280,195,slide);
    }else{
      if(['pl','bundes','kleague'].includes(theme))decorateBand(board,fill,theme,ink,dir,track);
      track(tile,[{translate:(own.left+own.width/2-x-w/2)+'px 0'},{translate:'0 0'}],480,140,slide);
    }
    track(text,[{opacity:0,translate:-dir*24+'px 0'},{opacity:1,translate:'0 0'}],360,330,slide);
    const uncover=calm?track(layer,[{opacity:1},{opacity:0}],200,ms-200,'linear','forwards'):track(layer,[{clipPath:full},{clipPath:europe?center:swap?hidden:out}],380,ms-380,sweep);
    // 전후 점수 상태를 모두 재서 숫자 폭이 달라져도 그림자까지 함께 숨긴다.
    const nodes=[...board.querySelectorAll('.team-score,.score-div,.total-score')]
      .filter(n=>n.offsetWidth&&n.offsetHeight);
    // 숫자와 가운데 대회 로고가 부모 칸보다 클 수 있어 자식까지 합친 경계를 쓴다.
    const measure=()=>nodes.map(n=>{
      const boxes=[n,...n.querySelectorAll('*')].map(item=>item.getBoundingClientRect()).filter(q=>q.width&&q.height);
      const edge=(key,pick)=>pick(...boxes.map(q=>q[key]));
      return {left:edge('left',Math.min),top:edge('top',Math.min),right:edge('right',Math.max),bottom:edge('bottom',Math.max)};
    });
    const before=measure();
    scores.show(true);
    const after=measure();
    scores.show(false);
    const band=layer.getBoundingClientRect();
    const exceeds=box=>box.top<band.top-1||box.bottom>band.bottom+1;
    if(nodes.length&&band.width&&[...before,...after].some(exceeds)){
      // 홈과 원정은 띠의 진행 방향이 반대다. 양쪽 점수와 구분자는 한 묶음으로 처리한다.
      const edge=(box,end)=>swap
        ?band.right-(end?box.left:box.right)
        :(end?box.right:box.left)-band.left;
      const first=Math.min(...before.map(b=>edge(b,false)))-6;
      const last=Math.max(...after.map(b=>edge(b,true)))+6;
      const hideBy=europe?155:sweepTime(cover,Math.max(0,first/band.width));
      const showFrom=europe?ms-65:sweepTime(uncover,Math.min(1,last/band.width));
      nodes.forEach((node,i)=>{
        // 막대 안쪽으로 살짝 들어갔다가 제자리로 나온다. 원래 레이아웃은 유지한다.
        const shift=b=>Math.max(-12,Math.min(12,(band.top+band.bottom-b.top-b.bottom)/2/k));
        const tucked=b=>({opacity:0,translate:'0 '+shift(b)+'px'});
        track(node,[
          {offset:0,opacity:1,translate:'0 0',easing:'ease-in'},
          {offset:hideBy/ms,...tucked(before[i])},
          {offset:showFrom/ms,...tucked(after[i]),easing:'ease-out'},
          {offset:1,opacity:1,translate:'0 0'}
        ],ms,0,'linear','none');
      });
    }

    // 색을 변경해도 레이아웃, 엠블럼, 캔버스, 전환 애니메이션과 재생 위치는 그대로 둔다.
    const motif=fill.querySelector('.league-art>div');
    // 상대 팀 로고를 쓰는 장면(브라이튼)에 넘긴다. 캔버스를 파일로 저장할 수 있게 CORS로 받고, 받지 못하면 장면은 로고 없이 그린다.
    const rival=part(board,swap?'homeLogo':'awayLogo').src,foe=new Image();
    foe.crossOrigin='anonymous';if(rival)foe.src=rival;
    const view={scene,canvas,masks,layer,fonts,colors:palette,foe,ink:canvas.getContext('2d')};
    view.recolor=(bg,ink,number=ink)=>{
      if(europe){
        layer.style.setProperty('--goal-stripe',bg);
        if(theme==='cl')stripe.style.borderBottomColor=bg;
        else stripe.style.background='linear-gradient('+bg+' 50%,'+number+' 50%)';
        return;
      }
      view.colors=sceneColors({...first,bg,ink},key,theme);
      accent.style.background=text.style.color=ink;
      fill.style.background='linear-gradient(to '+(swap?'left':'right')+','+bg+' 49%,'+view.colors.bg+' 51%)';
      if(motif)motif.style.color=theme==='pl'?'var(--fsm-pl-'+side+'-accent)':ink;
    };
    return view;
}
/** 장면에 필요한 문양을 엠블럼에서 분리한다. 픽셀을 읽을 수 없는 이미지면 오류가 난다. */
export function prepareMotifs(id,image){
  scenes.prepareMotifs(id,image);
  england.prepareMotifs(id,image);
}
/**
 * 점수판에 장면 하나를 준비한다. 처음에는 0ms 상태로 멈춰 있다.
 * @param {HTMLElement} board data-fsm-part="board" 요소
 * @param {{id,bg,ink,baseColor,name,names,tile}} team names는 앞에서부터 칸에 들어가는 이름을 쓴다. tile은 점수판 로고 대신 보여 줄 이미지다
 * @param {{theme:string,key:string,swap:boolean,ms:number,calm?:boolean,scores:{show:(after:boolean)=>void}}} options
 *   width는 점수판보다 넓게 펼칠 막대 너비다. swap은 원정 득점, scores.show는 점수 글자를 득점 전후 값으로 바꾸는 함수, calm은 움직임을 줄인 재생이다.
 */
export function createGoal(board,team,{theme,key,swap,ms,scores,calm=false,width}){
  // 공통 장면은 구단 기본색이 따로 없고 경기 색으로 그린다.
  if(key==='centerCircle')team={...team,baseColor:team.bg};
  const view=mount(board,team,theme,key,swap,ms,scores,calm,width);
  // 움직임을 줄일 때는 띠와 장면을 완성된 상태로 두고 전체를 짧게 나타냈다가 지운다.
  const still=ms*.72;
  return {
    recolor:view.recolor,
    render(time){
      for(const a of view.masks)a.currentTime=calm&&view.layer!==a.effect.target&&view.layer.contains(a.effect.target)?still:time;
      scores.show(time>=SWAP);
      scenes.drawScene(view,calm?still:time,ms,swap);
    },
    stop(){
      view.masks.forEach(animation=>animation.cancel());
      view.layer.remove();
    }
  };
}

/**
 * 점수판이 보이지 않을 때 host 칸 안에 장면만 재생한다. 점수판을 복제해 같은 CSS로 그리고, 복제본 자체는 숨긴다.
 * 막대는 칸 너비에 맞춰 키우고 세로 가운데에 둔다. 그 높이가 칸보다 크면 칸 전체를 채운다.
 * @param {HTMLElement} board 원래 점수판. 숨어 있어도 된다
 * @param {HTMLElement} host 크기가 정해진 칸. 뒤쪽은 어둡게 덮는다
 */
export function createPanelGoal(board,host,team,options){
  const shade=document.createElement('div'),copy=board.cloneNode(true);
  shade.className='gt-shade';
  copy.classList.add('gt-copy');
  for(const node of [copy,...copy.querySelectorAll('[id]')])node.removeAttribute('id');
  copy.querySelectorAll('.gt').forEach(node=>node.remove());
  host.append(shade,copy);
  let goal;
  const stop=()=>{goal?.stop();shade.remove();copy.remove()};
  try{
    const side=options.swap?'away':'home',{w,h}=bandOf(copy,side);
    const zoom=Math.min(host.clientWidth/w,host.clientHeight/h);
    copy.style.zoom=zoom;
    // 배율을 바꾼 뒤의 자리로 가운데를 맞춘다. 화면 배율(body zoom)이 걸려 있어도 칸과의 차이로 잰다.
    const band=bandOf(copy,side),box=host.getBoundingClientRect(),{k}=band;
    copy.style.left=(box.left+box.right)/2/k-(band.x+band.w/2)+'px';
    copy.style.top=(box.top+box.bottom)/2/k-(band.y+band.h/2)+'px';
    goal=createGoal(copy,team,{...options,width:box.width/k});
    if(band.h*k>=box.height-1)copy.querySelector('.gt').style.borderRadius=0; // 칸을 모두 채우면 모서리에 틈이 보이지 않게 한다
  }catch(error){stop();throw error}
  return {
    render(time){
      shade.style.opacity=Math.min(1,time/200,(options.ms-time)/380);
      goal.render(time);
    },
    stop
  };
}

// 갤러리의 점수판 프레임이 쓰는 통로다. 점수판 전환 전에 이전 장면의 마스크와 애니메이션을 해제한다.
let active;
window.previewGoalColors=(bg,ink,number)=>active?.recolor(bg,ink,number);
window.clearGoal = () => {active?.stop();active=null};
window.prepareGoal = (team,theme,key,swap,ms) => {
  const board=document.getElementById('board');
  prepareMotifs(team.id,team.image);
  const score=part(board,swap?'awayScore':'homeScore');
  // 견본은 언제나 1에서 2가 된다.
  const scores={show(after){const value=after?'2':'1';if(score.textContent!==value)score.textContent=value}};
  active=createGoal(board,team,{theme,key,swap,ms,scores});
  return active.render;
};
