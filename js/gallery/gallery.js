import {loadBoard,fitBoard,boardLogo} from './board.js';
import {boards,categories,clubs,commonClub,defaultScene,leagues,setDefaultScene,teamInfo} from './catalog.js';
import {createOverview} from './overview.js';
import {exportFiles,frameCount,zip} from './export.js';

const $=id=>document.getElementById(id);
const frame=$('boardFrame');
const ms=3500;
const groups=categories.flatMap(c=>c.groups);
// club이 없으면 선택한 묶음의 모아 보기, 있으면 그 팀의 상세 화면이다.
let group,club,competition,variant,away;
function readUrl(){
  const query=new URLSearchParams(location.search),league=query.get('league');
  club=[...clubs,commonClub].find(c=>c.id===Number(query.get('team')));
  const fits=g=>g.teams.length&&(!club||g.teams.includes(club));
  group=groups.find(g=>fits(g)&&g.key===(query.get('continent')||league))||groups.find(fits);
  if(group.single)club=group.teams[0]; // 공통 애니메이션은 팀 목록이나 모아 보기 없이 바로 연다
  competition=club&&(boards(club).includes(Number(league))?Number(league):club.league);
  variant=club?club.scenes.findIndex(s=>s[0]===query.get('scene')):0;
  if(variant<0)variant=defaultScene(club);
  away=query.get('side')==='away';
}
function saveUrl(push){
  const side=away?'away':'home',continent=group.continent||group.key==='common'?{continent:group.key}:{};
  const url='?'+new URLSearchParams(club
    ? {team:club.id,league:competition,...continent,scene:club.scenes[variant][0],side}
    : {...(continent.continent?continent:{league:group.key}),side});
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
  const active=document.activeElement?.closest('#browse button')?.dataset,used=new Set(),scrolled=list.scrollTop;
  list.replaceChildren();
  for(const category of categories){
    const section=document.createElement('section'),heading=document.createElement('h3');
    heading.textContent=category.name;section.append(heading);
    for(const item of category.groups){
      const matches=item.teams.filter(c=>(c.name+' '+item.name+' '+category.name+' '+teamInfo(c.id).logo.split('/').pop().split('.')[0]).toLowerCase().includes(term));
      if(term&&!matches.length)continue;
      const open=!item.single&&!!matches.length&&(!!term||expanded.has(item.key));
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
      if(!item.single)toggle.setAttribute('aria-expanded',open);
      pressed(toggle,item===group&&(!club||!!item.single));
      if(item.logo)toggle.prepend(icon(item.logo));
      if(!item.single){
        const count=document.createElement('small');
        count.textContent=item.teams.length?matches.length:'준비 중';
        toggle.append(count);
      }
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
  list.scrollTop=scrolled;
  if(!list.children.length)list.innerHTML='<p>일치하는 팀이 없습니다.</p>';
  if(active)list.querySelector('[data-group="'+active.group+'"]'+(active.team?'[data-team="'+active.team+'"]':':not([data-team])'))?.focus({preventScroll:true});
}
const overview=createOverview($('rows'),{
  autoplay:!reduceMotion.matches,
  open:(team,scene)=>{openTeam(team,group,scene);$('back').focus({preventScroll:true})},
  changed:running=>$('playAll').textContent=running?'일시정지':'재생'
});
// 아래로 내린 상태에서 다른 묶음이나 팀을 고르면 새 화면의 처음으로 올린다.
function showTop(){
  const section=$(club?'detail':'overview');
  const top=section.getBoundingClientRect().top+scrollY-parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop);
  if(scrollY>top)scrollTo(0,top);
  // 주소나 모아 보기에서 연 팀이 왼쪽 목록 밖에 있으면 보이는 곳까지만 목록을 움직인다.
  const list=$('browse'),item=list.querySelector('[aria-pressed=true]');
  if(!item||getComputedStyle(list).overflowY!=='auto')return;
  const a=list.getBoundingClientRect(),b=item.getBoundingClientRect();
  if(b.top<a.top||b.bottom>a.bottom)list.scrollTop+=b.top-a.top-a.height/3;
}
function openGroup(item){
  if(item.single)return openTeam(item.teams[0],item);
  group=item;club=null;expanded.add(item.key);
  saveUrl(true);show();showTop();
}
function openTeam(team,item,scene=defaultScene(team)){
  group=item;club=team;variant=scene;expanded.add(item.key);
  competition=item.league||team.league;
  saveUrl(true);show();showTop();
}
function show(){
  cancelPreview();
  $('picker').hidePopover();
  if(club!==save.club){custom=null;useMatch=false;tone=0}
  $('overview').hidden=!!club;$('detail').hidden=!club;
  stopExport();
  // 저장 창은 하나를 두고 보고 있는 화면으로 옮긴다. 팀이 바뀌면 고른 시안을 처음 상태로 되돌린다.
  const [section,before]=club?[$('detail'),$('player')]:[$('overview'),$('rows')];
  if($('export').parentElement!==section){section.insertBefore($('export'),before);showExport(false)}
  if(club!==save.club)save.club=club,save.scenes=null;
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
  if(!$('export').hidden)exportOptions();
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
  for(const [value,label,disabled=false] of entries){
    const item=button(label,()=>{if(item.getAttribute('aria-pressed')!=='true')change(value)});
    pressed(item,value===selected);item.disabled=disabled;box.append(item);
    if(focus&&value===selected)item.focus({preventScroll:true});
  }
}
// 공통 장면은 고른 팀 색으로 보여 준다.
let tone=0,custom=null,repaint,useMatch=false;
const picker=$('picker');
const currentKit=()=>Object.assign(teamInfo(club.id),pickedColors());
// 점수판과 같은 입력기를 사용한다. 갤러리에서는 경기 설정을 저장하지 않는다.
let previewFrame=0;
function cancelPreview(){
  cancelAnimationFrame(previewFrame);
  previewFrame=0;
}
function kitRow(key,label,chip){
  const row=document.createElement('div'),swatch=document.createElement('input');
  swatch.type='color';swatch.id='kit-'+key;swatch.setAttribute('aria-label',label+' 선택');
  row.append(label,swatch);$('kitRows').append(row);
  const sync=bindColorEditor(swatch,label,{
    gallery:true,read:()=>club?currentKit()[key]:swatch.value,
    preview:value=>{
      chip.style.background=value;
      if(previewFrame)return;
      previewFrame=requestAnimationFrame(()=>{
        previewFrame=0;
        if(paint&&club)repaint({...currentKit(),[key]:swatch.value},false);
      });
    },
    commit:value=>{
      const {bg,ink}=currentKit();
      custom={bg,ink,[key]:value.toLowerCase()};
      updateKit();
    }
  });
  return team=>{chip.style.background=team[key];sync(team[key])};
}
const fields=[kitRow('bg','배경 색',$('editKit').children[0]),kitRow('ink','글자 색',$('editKit').children[1])];
function reflectColors(team,source){
  for(const sync of fields)sync(team,source);
  $('kitTitle').textContent=(away?'원정':'홈')+' 팀컬러 · '+team.name;
}
function updateKit(source){
  cancelPreview();
  const team=currentKit();
  reflectColors(team,source);
  const presets=$('palette').children;
  const selected=presets[club.palette?tone:Number(useMatch)];
  for(const item of presets)pressed(item,!custom&&item===selected);
  if(paint)repaint(team);
}
picker.ontoggle=()=>{
  if(!picker.matches(':popover-open'))return;
  const r=$('editKit').getBoundingClientRect();
  picker.style.left=Math.max(6,Math.min(innerWidth-picker.offsetWidth-20,r.right-picker.offsetWidth))+'px';
  const height=picker.offsetHeight,stage=frame.parentElement.getBoundingClientRect();
  // 모바일에서 편집 창이 점수판을 덮으면 색을 비교할 수 없어 무대 위쪽 빈 공간을 쓴다.
  let y=r.bottom+height+12<innerHeight?r.bottom+6:r.top-height-6;
  if(y<stage.bottom&&y+height>stage.top&&stage.top>height+12)y=stage.top-height-6;
  picker.style.top=Math.max(6,y)+'px';
};
$('swapKit').onclick=()=>{
  const {bg,ink}=currentKit();
  custom={bg:ink,ink:bg};updateKit();
};
$('resetKit').onclick=()=>{custom=null;useMatch=false;tone=0;updateKit()};
function pickedColors(){
  if(custom)return custom;
  if(!club.palette)return useMatch&&matchColors(club.id)||undefined;
  const [,bg,ink]=club.palette[tone];return {bg,ink};
};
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
function refresh(){
  cancelPreview();
  picker.hidePopover();
  const team=teamInfo(club.id),other=teamInfo(club.opponent,club.opponentColors);
  const colors=matchColors(club.id);
  if(!colors)useMatch=false;
  Object.assign(team,pickedColors());
  const [key,title,motif,story,sources]=club.scenes[variant];
  $('crest').src=team.logo;
  $('club').textContent=club.name;
  $('league').textContent=group.single?'전용 애니메이션이 없는 팀에 나옵니다':group.continent?group.name:club.continent?'국가대표':leagues[club.league].name;
  $('back').hidden=!!group.single;
  $('back').textContent='← '+group.name+' 전체 보기';
  $('title').textContent=title;
  $('motif').textContent=motif;
  $('story').textContent=story;
  $('sources').hidden=$('sources').previousElementSibling.hidden=!sources.length;
  $('sources').replaceChildren(...sources.map(({publisher,title,url})=>{
    const link=document.createElement('a');
    link.href=url;
    link.target='_blank';
    link.rel='noopener noreferrer';
    link.textContent=publisher+' · '+title+' ↗';
    return link;
  }));
  $('variants').hidden=club.scenes.length===1;
  if(!$('export').hidden)exportOptions();
  choices('variants',club.scenes.map((s,i)=>[i,'시안 '+String.fromCharCode(65+i)]),variant,v=>{variant=v;refresh()});
  markDefault();
  choices('competitions',boards(club).map(id=>[id,leagues[id].name]),competition,v=>{competition=v;refresh()});
  reflectColors(team);
  $('colors').hidden=!colors&&!club.palette;
  if(club.palette)choices('palette',club.palette.map(([name],i)=>[i,name]),custom?null:tone,v=>{custom=null;tone=v;updateKit()});
  else choices('palette',[[false,'기본색'],[true,'경기 색']],custom?null:useMatch,v=>{custom=null;useMatch=v;updateKit()});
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
    // 색만 바꿀 때는 테마와 엠블럼을 다시 받지 않고 같은 시간의 장면을 그린다.
    paint=board.prepareGoal(team,theme,key,away,ms);
    repaint=({bg,ink},commit=true)=>{
      board.previewColors(away?'away':'home',bg,ink,commit);
      if(!playing)paint(position);
    };
    const latest=currentKit();
    if(latest.bg!==team.bg||latest.ink!==team.ink)repaint(latest);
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
// 실제 득점에 나올 시안을 표시한다. 버튼은 지금 보고 있는 시안을 기본으로 정한다.
function markDefault(){
  const chosen=defaultScene(club),item=$('setDefault'),current=variant===chosen;
  item.hidden=club.scenes.length===1;
  item.textContent=current?'✓ 기본 애니메이션':'기본으로 설정';
  item.title=current?'실제로 골이 들어가면 이 시안이 나옵니다':'실제로 골이 들어가면 지금 보는 시안이 나오게 합니다';
  item.setAttribute('aria-disabled',current);
  [...$('variants').children].forEach((button,i)=>{
    button.classList.toggle('chosen',i===chosen);
    button.title=i===chosen?'기본 애니메이션':'';
  });
}
$('setDefault').onclick=()=>{
  if(variant===defaultScene(club))return;
  if(setDefaultScene(club,variant))markDefault();
  else $('setDefault').textContent='저장하지 못했습니다';
};
// 다른 탭의 갤러리에서 바꾼 기본 시안도 바로 표시한다.
addEventListener('storage',()=>{if(club)markDefault()});
const fit=()=>fitBoard(frame);
new ResizeObserver(fit).observe(frame.parentElement);
$('search').oninput=browse;
$('home').onclick=()=>{away=false;refresh()};
$('away').onclick=()=>{away=true;refresh()};
$('back').onclick=()=>openGroup(group);
$('commonOpen').onclick=()=>openGroup(groups.find(item=>item.key==='common'));
$('playAll').onclick=()=>overview.toggle();
$('restartAll').onclick=()=>overview.restart();
for(const side of ['home','away'])$(side+'All').onclick=()=>{
  if(away===(side==='away'))return;
  away=side==='away';saveUrl();show();
};
// 보고 있는 묶음을 움직이는 WebP나 MP4로 저장한다. 화면을 옮기면 만들던 작업을 취소한다.
const save={type:'webp',perFile:0,all:false,width:960,fps:30,quality:.85,club:null,scenes:null};
const letter=(team,scene)=>String.fromCharCode(65+team.scenes.findIndex(s=>s[0]===scene));
let exporting;
function stopExport(){exporting?.abort();exporting=null;$('exportRun').textContent='만들기';$('exportState').textContent=''}
// 팀 화면에서 시안을 따로 고르지 않았으면 보고 있는 시안을 저장한다.
const chosen=()=>save.scenes||new Set([club.scenes[variant][0]]);
function exportItems(){
  if(club){
    const colors=pickedColors();
    return club.scenes.filter(([scene])=>chosen().has(scene)).map(([scene])=>({club,scene,league:competition,colors}));
  }
  return group.teams.flatMap(team=>(save.all?team.scenes:[team.scenes[overview.picked(team)]])
    .map(([scene])=>({club:team,scene,league:group.league||team.league})));
}
// 모든 시안을 저장해 잰 한 장면 한 프레임의 평균 용량과, 화질에 따른 비율이다. 시안에 따라 30% 정도 차이가 난다.
// MP4는 네 시안으로 쟀고, 앞 프레임과 달라진 부분만 담아 프레임이 촘촘할수록 한 프레임이 작다.
const sizes={
  webp:{frame:{640:5400,960:7700,1280:8300},quality:{.6:.69,.85:1,.95:1.49},fps:{20:1,30:1,60:1}},
  mp4:{frame:{640:1100,960:1590,1280:2060},quality:{.6:.63,.85:1,.95:2.15},fps:{20:1.15,30:1,60:.8}}
};
const fileSize=count=>{const rate=sizes[save.type];return count*frameCount(save.fps)*rate.frame[save.width]*rate.quality[save.quality]*rate.fps[save.fps]};
const megabytes=bytes=>(bytes/2**20).toFixed(1)+'MB';
const splitSize=count=>save.perFile<count?save.perFile:0;
function exportOptions(){
  const count=exportItems().length;
  // 지금 개수로 나눌 수 없는 방식은 숨기지 않고 비활성화해 버튼 자리를 유지한다.
  const splits=club?[0,1]:[0,10,5,1],perFile=splitSize(count);
  const pick=key=>value=>{stopExport();save[key]=value;exportOptions()};
  choices('exportSplit',splits.map(n=>[n,!n?'한 파일':n===1?'하나씩':n+'개씩',n>=count]),perFile,pick('perFile'));
  $('exportSplit').parentElement.hidden=!!club&&club.scenes.length<2;
  $('exportScenes').classList.toggle('multi',!!club);
  $('exportScenes').parentElement.hidden=(club?[club]:group.teams).every(team=>team.scenes.length<2);
  if(club){
    // 시안은 여러 개를 함께 고를 수 있다. 마지막 하나는 끌 수 없다.
    const picked=chosen(),box=$('exportScenes'),focus=[...box.children].indexOf(document.activeElement);
    box.replaceChildren(...club.scenes.map(([scene,title])=>{
      const item=button(letter(club,scene)+' · '+title,()=>{
        const next=new Set(chosen());
        if(next.has(scene)){if(next.size>1)next.delete(scene)}else next.add(scene);
        stopExport();save.scenes=next;exportOptions();
      });
      pressed(item,picked.has(scene));return item;
    }));
    if(focus>=0)box.children[focus].focus({preventScroll:true});
  }else choices('exportScenes',[[false,'지금 고른 시안'],[true,'모든 시안']],save.all,pick('all'));
  choices('exportType',[['webp','WebP · 움짤'],['mp4','MP4 · 영상']],save.type,pick('type'));
  $('exportNote').textContent=save.type==='mp4'?'용량이 작고 대부분의 기기와 편집 프로그램에서 열립니다. 올리는 곳에 따라 재생 버튼을 눌러야 할 수 있습니다.'
    :'움짤처럼 저절로 반복됩니다. 크롬이나 엣지로 열어야 움직이며, Windows 사진 앱에서는 첫 장면만 보일 수 있습니다.';
  choices('exportSize',[[640,'작게'],[960,'보통'],[1280,'크게']],save.width,pick('width'));
  choices('exportQuality',[[.6,'낮음'],[.85,'보통'],[.95,'높음']],save.quality,pick('quality'));
  choices('exportFps',[[20,'20'],[30,'30'],[60,'60']],save.fps,pick('fps'));
  const files=Math.ceil(count/(perFile||count));
  $('exportCount').textContent='애니메이션 '+count+'개 · 파일 '+files+'개'+(files>1?'(ZIP으로 묶음)':'')+' · '+(files>1?'하나에 ':'')+'약 '+megabytes(fileSize(perFile||count));
}
function showExport(open){
  $('export').hidden=!open;
  for(const id of ['exportOpen','exportTeam'])$(id).setAttribute('aria-expanded',open);
  if(open)exportOptions();else stopExport();
}
$('exportOpen').onclick=$('exportTeam').onclick=()=>showExport($('export').hidden);
$('exportRun').onclick=async()=>{
  if(exporting)return stopExport();
  const job=exporting=new AbortController(),items=exportItems(),perFile=splitSize(items.length)||items.length;
  const files=Math.ceil(items.length/perFile),single=club;
  // 파일 이름만 보고 어떤 설정으로 만들었는지 알 수 있게 한다.
  const title=(club?leagues[competition].name:group.name)+'_'+(away?'원정':'홈')+(club?'_'+teamInfo(club.id).name:save.all?'_모든시안':'');
  const options='_'+save.width+'px_'+{.6:'저화질',.85:'보통화질',.95:'고화질'}[save.quality]+'_'+save.fps+'fps';
  const named=(text,type)=>(text+type).replace(/[\s\\/:*?"<>|]/g,'');
  const made=[];
  overview.pause();pause();
  $('exportRun').textContent='취소';$('exportState').textContent='준비 중…';
  try{
    await exportFiles({items,away,perFile,type:save.type,width:save.width,fps:save.fps,quality:save.quality,signal:job.signal,
      progress:(value,name)=>{if(exporting===job)$('exportState').textContent=Math.floor(value*100)+'% · '+name},
      save(blob,list,index){
        const [first]=list;
        const letters=first.club.scenes.length>1?'_'+list.map(item=>letter(item.club,item.scene)).join(''):'';
        const part=single?letters:files===1?'':perFile===1?'_'+first.club.name+letters:'_'+(index+1)+'of'+files;
        made.push({name:named(title+part+options,'.'+save.type),blob});
      }});
    if(exporting!==job)return;
    // 파일이 여럿이면 내려받기 창이 여러 번 뜨지 않게 ZIP 하나로 준다.
    const result=files>1?{name:named(title+options+'_'+(perFile===1?'하나씩':perFile+'개씩'),'.zip'),blob:await zip(made)}:made[0];
    if(exporting!==job)return;
    const link=document.createElement('a');
    link.download=result.name;link.href=URL.createObjectURL(result.blob);link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),60000);
    stopExport();
    $('exportState').textContent='저장했습니다. '+(files>1?'파일 '+files+'개를 ZIP 하나로 묶었습니다. ':'')+megabytes(result.blob.size);
  }catch(error){
    if(exporting!==job)return;
    console.error(error);
    stopExport();
    $('exportState').textContent=error.message;
  }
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
showTop();
