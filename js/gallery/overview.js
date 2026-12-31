import {loadBoard,fitBoard,boardLogo} from './board.js';
import {teamInfo} from './catalog.js';

// 묶음에 속한 팀을 한 줄씩 놓고 같은 시계로 재생한다. 화면 근처의 줄만 점수판을 만들고 멀어지면 지운다.
const ms=3500, rest=1400;
export function createOverview(box,{autoplay,open,changed}){
  let rows=[],shown,position=0,previous,raf,playing=autoplay;
  const paint=()=>{for(const row of rows)row.paint?.(Math.min(position,ms))};
  function tick(now){
    position=(position+now-previous)%(ms+rest);previous=now;
    paint();
    raf=requestAnimationFrame(tick);
  }
  // 숨은 탭에서는 멈추고, 돌아오면 사용자가 정한 재생 상태로 이어 간다.
  function sync(){
    cancelAnimationFrame(raf);
    changed(playing);
    if(!playing||!rows.length||document.hidden)return;
    previous=performance.now();
    raf=requestAnimationFrame(tick);
  }
  // 한꺼번에 만들면 모두 늦게 나온다. 로고는 함께 요청하고 점수판은 위에서부터 하나씩 만든다.
  let queue=Promise.resolve();
  function mount(row){
    if(row.frame)return;
    const frame=row.frame=document.createElement('iframe');
    Object.assign(frame,{width:1400,height:210,tabIndex:-1,title:row.club.name+' 골 애니메이션'});
    row.stage.prepend(frame);
    row.setup=null;
    prepare(row);
  }
  // 홈과 원정만 바꿀 때는 만들어 둔 점수판을 다시 쓴다.
  function prepare(row){
    const {frame,club,league}=row,serial=row.serial=(row.serial||0)+1;
    const team=teamInfo(club.id),other=teamInfo(club.opponent);
    const stale=()=>row.frame!==frame||row.serial!==serial;
    row.paint=null;
    frame.style.visibility='hidden';
    row.status.textContent='점수판 불러오는 중…';
    boardLogo(team.logo);boardLogo(other.logo);
    queue=queue.then(async()=>{
      if(stale())return;
      const {away}=row;
      row.setup??=await loadBoard(frame);
      if(stale())return;
      frame.contentWindow.clearGoal();
      const theme=await row.setup({league,home:away?other:team,away:away?team:other});
      if(stale())return;
      row.paint=frame.contentWindow.prepareGoal(team,theme,club.scenes[0][0],away,ms);
      fitBoard(frame);
      row.paint(Math.min(position,ms));
      frame.style.visibility='visible';row.status.textContent='';
    }).catch(error=>{
      if(stale())return;
      console.error(error);
      const retry=document.createElement('button');
      retry.textContent='다시 시도';
      retry.onclick=event=>{event.stopPropagation();unmount(row);mount(row)};
      row.status.replaceChildren('점수판을 불러오지 못했습니다.',retry);
    });
  }
  function unmount(row){
    row.frame?.remove();
    row.frame=row.paint=row.setup=null;
  }
  const find=element=>rows.find(row=>row.stage===element);
  const near=new IntersectionObserver(entries=>{
    for(const {target,isIntersecting} of entries){
      const row=find(target);
      if(row)isIntersecting?mount(row):unmount(row);
    }
  },{rootMargin:'300px'});
  const size=new ResizeObserver(entries=>{
    for(const {target} of entries){const row=find(target);if(row?.paint)fitBoard(row.frame)}
  });
  function hide(){
    near.disconnect();size.disconnect();
    rows.forEach(unmount);
    rows=[];box.replaceChildren();
    sync();
  }
  function show(group,away){
    if(rows.length&&shown===group){
      position=0;
      for(const row of rows){row.away=away;if(row.frame)prepare(row)}
      return sync();
    }
    hide();position=0;shown=group;
    rows=group.teams.map(club=>{
      const element=document.createElement('div'),name=document.createElement('button');
      const crest=new Image(),scene=document.createElement('span'),more=document.createElement('small');
      const stage=document.createElement('div'),status=document.createElement('p');
      element.className='row';stage.className='stage';status.setAttribute('role','status');
      crest.alt='';crest.src=teamInfo(club.id).logo;
      scene.textContent=club.scenes[0][1];
      more.textContent=club.scenes.length>1?'시안 '+club.scenes.length+'개 보기':'자세히 보기';
      name.append(crest,club.name,scene,more);
      name.onclick=stage.onclick=()=>open(club);
      stage.append(status);element.append(name,stage);box.append(element);
      return {club,league:group.league||club.league,away,stage,status};
    });
    for(const row of rows){near.observe(row.stage);size.observe(row.stage)}
    sync();
  }
  document.addEventListener('visibilitychange',sync);
  return {
    show,hide,
    toggle(){playing=!playing;sync()},
    restart(){position=0;playing=true;paint();sync()}
  };
}
