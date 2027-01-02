import {loadBoard,fitBoard,boardLogo,untilAborted} from './board.js';
import {defaultScene,teamInfo} from './catalog.js';

// 묶음에 속한 팀을 한 줄씩 놓고 같은 시계로 재생한다. 가까운 줄부터 점수판을 만들어 두고 화면에 보이는 줄만 그린다.
const ms=3500, rest=1400;
// 팀마다 고른 시안은 홈·원정을 바꾸거나 다른 묶음에 다녀와도 유지한다.
const picks=new Map(),pickOf=club=>picks.get(club.id)??defaultScene(club);
export function createOverview(box,{autoplay,open,changed}){
  let rows=[],shown,position=0,previous,raf,playing=autoplay;
  const paint=()=>{for(const row of rows)if(row.seen)row.paint?.(Math.min(position,ms))};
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
  // 한꺼번에 만들면 모두 늦게 나온다. 로고는 함께 요청하고 점수판은 화면에 보이는 줄부터 하나씩 만든다.
  // 점수판을 만드는 동안 화면이 잠깐 멈추므로 보이지 않는 줄은 스크롤이 끝난 뒤에 만든다.
  const jobs=[];
  let working=false,scrolled=-1e9;
  addEventListener('scroll',()=>scrolled=performance.now(),{passive:true});
  async function work(){
    if(working)return;
    working=true;
    while(jobs.length){
      let i=jobs.findIndex(job=>job.row.seen);
      if(i<0){
        if(performance.now()-scrolled<250){await new Promise(resolve=>setTimeout(resolve,100));continue}
        i=0;
      }
      await jobs.splice(i,1)[0].run();
    }
    working=false;
  }
  function mount(row){
    if(row.frame)return;
    row.stage.classList.add('loading');
    const frame=row.frame=document.createElement('iframe');
    Object.assign(frame,{width:1400,height:210,tabIndex:-1,title:row.club.name+' 골 애니메이션'});
    row.stage.prepend(frame);
    row.setup=null;
    row.removed=new AbortController();
    prepare(row);
  }
  // 홈과 원정만 바꿀 때는 만들어 둔 점수판을 다시 쓴다.
  function prepare(row){
    const {frame,club,league,removed:{signal}}=row,serial=row.serial=(row.serial||0)+1;
    const team=teamInfo(club.id),other=teamInfo(club.opponent,club.opponentColors);
    const stale=()=>row.frame!==frame||row.serial!==serial;
    row.paint=row.perform=null;
    row.stage.classList.add('loading');
    row.status.textContent='점수판 불러오는 중…';
    boardLogo(team.logo);boardLogo(other.logo);
    const run=async()=>{
      if(stale())return;
      const {away}=row;
      row.setup??=await untilAborted(loadBoard(frame),signal);
      if(stale())return;
      frame.contentWindow.clearGoal();
      const theme=await untilAborted(row.setup({league,home:away?other:team,away:away?team:other}),signal);
      if(stale())return;
      // 시안만 바꿀 때는 점수판을 다시 준비하지 않고 장면만 갈아 끼운다.
      row.perform=()=>{
        frame.contentWindow.clearGoal();
        row.paint=frame.contentWindow.prepareGoal(team,theme,club.scenes[pickOf(club)][0],away,ms);
        row.paint(Math.min(position,ms));
      };
      row.perform();
      fitBoard(frame);
      row.stage.classList.remove('loading');row.status.textContent='';
    };
    jobs.push({row,run:()=>run().catch(error=>{
      if(stale())return;
      console.error(error);
      const retry=document.createElement('button');
      retry.textContent='다시 시도';
      retry.onclick=event=>{event.stopPropagation();unmount(row);mount(row)};
      row.status.replaceChildren('점수판을 불러오지 못했습니다.',retry);
    })});
    work();
  }
  function unmount(row){
    row.frame?.remove();row.stage.classList.remove('loading');
    row.frame=row.paint=row.perform=row.setup=null;
    row.removed?.abort(); // 만들던 중이면 다음 줄로 넘어간다
  }
  const find=element=>rows.find(row=>row.stage===element);
  const near=new IntersectionObserver(entries=>{
    for(const {target,isIntersecting} of entries){
      const row=find(target);
      if(row)isIntersecting?mount(row):unmount(row);
    }
  },{rootMargin:'2400px'}); // 스크롤하는 동안 다시 불러오지 않도록 넉넉히 남긴다
  const seen=new IntersectionObserver(entries=>{
    for(const {target,isIntersecting} of entries){
      const row=find(target);
      if(!row)continue;
      row.seen=isIntersecting;
      if(isIntersecting)row.paint?.(Math.min(position,ms));
    }
  },{rootMargin:'80px'});
  const size=new ResizeObserver(entries=>{
    for(const {target} of entries){const row=find(target);if(row?.paint)fitBoard(row.frame)}
  });
  function hide(){
    near.disconnect();seen.disconnect();size.disconnect();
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
      const element=document.createElement('div'),head=document.createElement('div'),name=document.createElement('button');
      const crest=new Image(),scene=document.createElement('span'),more=document.createElement('button');
      const stage=document.createElement('div'),status=document.createElement('p');
      const row={club,league:group.league||club.league,away,stage,status};
      const detail=()=>open(club,pickOf(club));
      element.className='row';head.className='head';stage.className='stage';status.setAttribute('role','status');
      crest.alt='';crest.src=teamInfo(club.id).logo;
      name.append(crest,club.name,scene);
      more.className='more';more.textContent='자세히 보기';more.setAttribute('aria-label',club.name+' 자세히 보기');
      name.onclick=more.onclick=stage.onclick=detail;
      head.append(name);
      const buttons=club.scenes.length<2?[]:club.scenes.map((item,i)=>{
        const button=document.createElement('button');
        button.textContent=String.fromCharCode(65+i);
        button.title=item[1];button.setAttribute('aria-label','시안 '+button.textContent+' · '+item[1]);
        button.onclick=()=>{picks.set(club.id,i);mark();row.perform?.()};
        return button;
      });
      function mark(){
        const current=pickOf(club);
        scene.textContent=club.scenes[current][1];
        buttons.forEach((button,i)=>button.setAttribute('aria-pressed',i===current));
      }
      mark();
      if(buttons.length){
        const box=document.createElement('div');
        box.className='buttons';box.setAttribute('role','group');box.setAttribute('aria-label',club.name+' 시안');
        box.append(...buttons);head.append(box);
      }
      head.append(more);
      stage.append(status);element.append(head,stage);box.append(element);
      return row;
    });
    for(const row of rows){near.observe(row.stage);seen.observe(row.stage);size.observe(row.stage)}
    sync();
  }
  document.addEventListener('visibilitychange',sync);
  return {
    show,hide,
    toggle(){playing=!playing;sync()},
    pause(){playing=false;sync()},
    // 저장할 때 지금 화면에 고른 시안을 쓴다.
    picked:club=>pickOf(club),
    restart(){position=0;playing=true;paint();sync()}
  };
}
