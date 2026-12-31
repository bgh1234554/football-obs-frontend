import {loadBoard,fitBoard,boardLogo} from './board.js';
import {boards,categories,clubs,leagues,teamInfo} from './catalog.js';
import {createOverview} from './overview.js';

const $=id=>document.getElementById(id);
const frame=$('boardFrame');
const ms=3500;
const groups=categories.flatMap(c=>c.groups);
// club이 없으면 선택한 묶음의 모아 보기, 있으면 그 팀의 상세 화면이다.
let group,club,competition,variant,away;
function readUrl(){
  const query=new URLSearchParams(location.search),league=query.get('league');
  club=clubs.find(c=>c.id===Number(query.get('team')));
  const fits=g=>g.teams.length&&(!club||g.teams.includes(club));
  group=groups.find(g=>fits(g)&&g.key===(query.get('continent')||league))||groups.find(fits);
  competition=club&&(boards(club).includes(Number(league))?Number(league):club.league);
  variant=Math.max(0,club?.scenes.findIndex(s=>s[0]===query.get('scene'))??0);
  away=query.get('side')==='away';
}
function saveUrl(push){
  const side=away?'away':'home',continent=group.continent?{continent:group.key}:{};
  const url='?'+new URLSearchParams(club
    ? {team:club.id,league:competition,...continent,scene:club.scenes[variant][0],side}
    : {...(group.continent?continent:{league:group.key}),side});
  if(url!==location.search)history[push?'pushState':'replaceState'](null,'',url);
}
readUrl();
let speed=1, loop=false, playing=false;
let paint, position=0, previous, raf, sequence=0, pending=Promise.resolve(), ready;
const expanded=new Set([group.key]);
const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)');
const pressed=(button,value)=>button.setAttribute('aria-pressed',value);
function button(text,click){
  const item=document.createElement('button');
  item.textContent=text;
  item.onclick=click;
  return item;
}
// 검색하거나 다른 팀을 고를 때 이미 읽은 엠블럼이 잠시 빈칸으로 보이지 않게 재사용한다.
const icons=new Map();
function icon(src){
  if(!icons.has(src)){
    const img=new Image();
    img.alt='';img.loading='lazy';img.src=src;
    icons.set(src,img);
  }
  return icons.get(src);
}
function browse(){
  const list=$('browse'), term=$('search').value.trim().toLowerCase();
  const active=document.activeElement?.closest('#browse button')?.dataset,used=new Set();
  list.replaceChildren();
  for(const category of categories){
    const section=document.createElement('section'),heading=document.createElement('h3');
    heading.textContent=category.name;section.append(heading);
    for(const item of category.groups){
      const matches=item.teams.filter(c=>(c.name+' '+item.name+' '+category.name+' '+teamInfo(c.id).logo.split('/').pop().split('.')[0]).toLowerCase().includes(term));
      if(term&&!matches.length)continue;
      const open=!!matches.length&&(!!term||expanded.has(item.key));
      const toggle=button(item.name,()=>{
        // 이미 보고 있는 묶음을 다시 누르면 목록만 접거나 편다.
        if(!term&&item===group&&!club){
          if(!expanded.delete(item.key))expanded.add(item.key);
          return browse();
        }
        $('search').value='';
        openGroup(item);
      });
      toggle.dataset.group=item.key;
      toggle.disabled=!item.teams.length;
      toggle.setAttribute('aria-expanded',open);
      pressed(toggle,item===group&&!club);
      if(item.logo)toggle.prepend(icon(item.logo));
      const count=document.createElement('small');
      count.textContent=item.teams.length?matches.length:'준비 중';
      toggle.append(count);
      section.append(toggle);
      if(open)for(const team of matches){
        const pick=button(team.name,()=>openTeam(team,item));
        pick.dataset.group=item.key;pick.dataset.team=team.id;
        const crest=icon(teamInfo(team.id).logo);
        // 한 팀이 리그와 대회에 함께 나오면 같은 이미지를 두 곳에 둘 수 없으므로 복제한다.
        pick.prepend(used.has(crest)?crest.cloneNode():crest);
        used.add(crest);
        pressed(pick,team===club&&item===group);
        section.append(pick);
      }
    }
    if(section.children.length>1)list.append(section);
  }
  if(!list.children.length)list.innerHTML='<p>일치하는 팀이 없습니다.</p>';
  if(active)list.querySelector('[data-group="'+active.group+'"]'+(active.team?'[data-team="'+active.team+'"]':':not([data-team])'))?.focus({preventScroll:true});
}
const overview=createOverview($('rows'),{
  autoplay:!reduceMotion.matches,
  open:team=>{openTeam(team,group);$('back').focus({preventScroll:true})},
  changed:running=>$('playAll').textContent=running?'일시정지':'재생'
});
// 아래로 내린 상태에서 다른 묶음이나 팀을 고르면 새 화면의 처음으로 올린다.
function showTop(){
  const section=$(club?'detail':'overview');
  if(section.getBoundingClientRect().top<0)section.scrollIntoView();
}
function openGroup(item){
  group=item;club=null;expanded.add(item.key);
  saveUrl(true);show();showTop();
}
function openTeam(team,item){
  group=item;club=team;variant=0;expanded.add(item.key);
  competition=item.league||team.league;
  saveUrl(true);show();showTop();
}
function show(){
  $('overview').hidden=!!club;$('detail').hidden=!club;
  browse();
  if(club){overview.hide();refresh();return}
  // 상세 화면에서 준비 중이던 요청은 무효로 하고 재생을 멈춘다.
  ++sequence;pause();
  $('groupLogo').hidden=!group.logo;
  if(group.logo)$('groupLogo').src=group.logo;
  $('groupName').textContent=group.name;
  $('groupCount').textContent=group.teams.length+'팀';
  pressed($('homeAll'),!away);pressed($('awayAll'),away);
  overview.show(group,away);
}
function seek(value){
  position=Math.min(ms,Math.max(0,value));
  $('seek').value=position;
  $('time').textContent=(position/1000).toFixed(2)+' / 3.50';
  paint?.(position);
}
function pause(){
  playing=false;cancelAnimationFrame(raf);
  $('play').setAttribute('aria-label','재생');
  $('play').firstChild.firstChild.setAttribute('d','M6 4v16l14-8Z');
}
function tick(now){
  if(!playing)return;
  const next=position+(now-previous)*speed;previous=now;
  seek(next);
  if(next>=ms){
    if(!loop)return pause();
    seek(0);
  }
  raf=requestAnimationFrame(tick);
}
function play(){
  if(!paint||playing)return;
  if(position>=ms)seek(0);
  playing=true;previous=performance.now();
  $('play').setAttribute('aria-label','일시정지');
  $('play').firstChild.firstChild.setAttribute('d','M6 4h4v16H6zM14 4h4v16h-4z');
  raf=requestAnimationFrame(tick);
}
function choices(id,entries,selected,change){
  const box=$(id),focus=box.contains(document.activeElement);
  box.replaceChildren();
  for(const [value,label] of entries){
    const item=button(label,()=>{if(value!==selected)change(value)});
    pressed(item,value===selected);box.append(item);
    if(focus&&value===selected)item.focus({preventScroll:true});
  }
}
// 경기 색은 현재 선택된 점수판에서 같은 팀 ID가 확인될 때만 제안한다.
function matchColors(id){
  try{
    const saved=JSON.parse(localStorage.getItem('obs-scoreboard-state-v2'));
    const side=['home','away'].find(s=>saved?.teamNicknameTeams?.[s]?.key===String(id));
    if(!side)return;
    const bg=saved.colors[side+'Bg'],ink=saved.colors[side+'Text'];
    if([bg,ink].every(c=>/^#[0-9a-f]{6}$/i.test(c)))return {bg,ink};
  }catch{}
}
let useMatch=false;
function refresh(){
  const team=teamInfo(club.id),other=teamInfo(club.opponent);
  const colors=matchColors(club.id);
  if(!colors)useMatch=false;
  if(useMatch)Object.assign(team,colors);
  const [key,title,motif,story,sources]=club.scenes[variant];
  $('crest').src=team.logo;
  $('club').textContent=club.name;
  $('league').textContent=group.continent?group.name:club.continent?'국가대표':leagues[club.league].name;
  $('back').textContent='← '+group.name+' 전체 보기';
  $('title').textContent=title;
  $('motif').textContent=motif;
  $('story').textContent=story;
  $('sources').replaceChildren(...sources.map(({publisher,title,url})=>{
    const link=document.createElement('a');
    link.href=url;
    link.target='_blank';
    link.rel='noopener noreferrer';
    link.textContent=publisher+' · '+title+' ↗';
    return link;
  }));
  $('variants').hidden=club.scenes.length===1;
  choices('variants',club.scenes.map((s,i)=>[i,'시안 '+String.fromCharCode(65+i)]),variant,v=>{variant=v;refresh()});
  choices('competitions',boards(club).map(id=>[id,leagues[id].name]),competition,v=>{competition=v;refresh()});
  $('colors').hidden=!colors;
  choices('palette',[[false,'기본색'],[true,'경기 색']],useMatch,v=>{useMatch=v;refresh()});
  pressed($('home'),!away);pressed($('away'),away);
  saveUrl();

  // 같은 점수판을 재사용한다. 테마 로드 중 선택을 바꿔도 마지막 요청만 화면에 표시한다.
  const serial=++sequence;
  boardLogo(team.logo);boardLogo(other.logo);
  pause();paint=null;seek(0);
  $('status').textContent='점수판 불러오는 중…';
  $('retry').hidden=true;frame.style.visibility='hidden';
  for(const id of ['play','restart','seek'])$(id).disabled=true;
  pending=pending.then(async()=>{
    if(serial!==sequence)return;
    ready ??= loadBoard(frame).catch(error=>{ready=null;throw error});
    const setup=await ready;
    const board=frame.contentWindow;
    board.clearGoal();
    const theme=await setup({league:competition,home:away?other:team,away:away?team:other});
    if(serial!==sequence)return;
    paint=board.prepareGoal(team,theme,key,away,ms);
    fit();
    seek(0);frame.style.visibility='visible';$('status').textContent='';
    for(const id of ['play','restart','seek'])$(id).disabled=false;
    if(!reduceMotion.matches&&!document.hidden)play();
  }).catch(error=>{
    if(serial!==sequence)return;
    console.error(error);ready=null;
    $('status').textContent='점수판을 불러오지 못했습니다.';
    $('retry').hidden=false;
  });
}
const fit=()=>fitBoard(frame);
new ResizeObserver(fit).observe(frame.parentElement);
$('search').oninput=browse;
$('home').onclick=()=>{away=false;refresh()};
$('away').onclick=()=>{away=true;refresh()};
$('back').onclick=()=>openGroup(group);
$('playAll').onclick=()=>overview.toggle();
$('restartAll').onclick=()=>overview.restart();
for(const side of ['home','away'])$(side+'All').onclick=()=>{
  if(away===(side==='away'))return;
  away=side==='away';saveUrl();show();
};
addEventListener('popstate',()=>{readUrl();expanded.add(group.key);show()});
$('play').onclick=()=>playing?pause():play();
$('restart').onclick=()=>{pause();seek(0);play()};
$('seek').oninput=e=>{pause();seek(Number(e.target.value))};
$('speed').onclick=()=>{speed=speed===1 ? .5 : 1;$('speed').textContent=speed+'×'};
$('loop').onclick=()=>{loop=!loop;pressed($('loop'),loop);if(loop)play()};
$('retry').onclick=refresh;
$('share').onclick=async()=>{
  try{
    await navigator.clipboard.writeText(location.href);
    $('share').lastElementChild.textContent='복사 완료';
    setTimeout(()=>$('share').lastElementChild.textContent='링크 복사',1800);
  }catch{prompt('링크를 복사하세요.',location.href)}
};
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
saveUrl();
show();
