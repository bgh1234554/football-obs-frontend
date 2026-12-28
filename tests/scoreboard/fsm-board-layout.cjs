const { pageDelay } = require('../helpers');
const { fsmTestThemes } = require('../fsm-themes');
const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');const {chromium}=require('playwright');
const root=path.resolve(__dirname,'../..');
(async()=>{const browser=await chromium.launch({headless:true});try{
const page=await browser.newPage({viewport:{width:1280,height:720}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin!=='http://localhost')return route.abort();const f=path.join(root,u.pathname==='/'?'overlay_dashboard.html':decodeURIComponent(u.pathname));if(!fs.existsSync(f)||fs.statSync(f).isDirectory())return route.fulfill({status:404,body:''});return route.fulfill({body:fs.readFileSync(f),contentType:{'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.ttf':'font/ttf','.woff':'font/woff'}[path.extname(f)]||'application/octet-stream'});});
await page.goto('http://localhost/');await page.evaluate(()=>document.fonts.ready);await pageDelay(page, 200);
const limits=await page.evaluate(()=>FSM_WIDTH_LIMITS);
for(const theme of fsmTestThemes(['kazakh', 'concacafcc', 'concacafcentral', 'concacafcaribbean', 'belarus'])){
 await page.evaluate(theme=>applyTheme(theme,null),theme);await page.waitForFunction(()=>!pendingThemeLink);await page.evaluate(()=>document.fonts.ready);
 for(const agg of [false,true])for(const names of [['A','B'],['Medium Football Club','B'],['Very Long Football Club Name That Needs To Shrink','B'],['본머스','리버풀'],['러시아','나이지리아'],['야기엘로니아 비아위스토크','맨체스터 유나이티드'],['야기엘로니아 비아위스토크','보되/글림트'],['FC 미트윌란','페렌츠바로시 TC'],['Jagiellonia Białystok','Manchester United'],['A Very Long Football Club Name','Another Long Football Club Name'],['A','B']]){
 const result=await page.evaluate(({names,agg})=>{state.homeName=names[0];state.awayName=names[1];state.aggEnabled=agg;state.homeScore=3;state.awayScore=2;render();fsmBoardRender();const board=document.querySelector('.scoreboard-main');return {width:board.offsetWidth,aggregateWidth:document.querySelector('.fsm-board').dataset.fsmAggregate==='true'?[...board.querySelectorAll('.total-score')].reduce((sum,n)=>sum+n.offsetWidth,0):0,cards:[el.homeCard.offsetWidth,el.awayCard.offsetWidth],fonts:[...document.querySelectorAll('.team-name .text')].map(e=>parseFloat(getComputedStyle(e).fontSize)),fits:[...document.querySelectorAll('.team-name')].map(e=>{const t=e.querySelector('.text'),s=getComputedStyle(e);return t.scrollWidth<=e.clientWidth-parseFloat(s.paddingLeft)-parseFloat(s.paddingRight)+1}),scores:[el.homeScore.textContent,el.awayScore.textContent]};},{names,agg});
 assert(result.width>=limits.minBoard&&result.width<=limits.maxBoard+result.aggregateWidth,JSON.stringify({theme,result}));assert.equal(result.cards[0],result.cards[1]);assert(result.fits.every(Boolean),JSON.stringify({theme,result}));assert.deepEqual(result.scores,['3','2']);assert(result.fonts.every(font=>font>0&&font<=limits.maxFont),JSON.stringify({theme,names,agg,result}));if(names[0]==='A')assert.deepEqual(result.fonts,[33,33]);
 // 컬러 칩을 제외한 실제 팀명 영역의 중앙에 짧고 긴 이름이 모두 놓여야 합니다.
 if(['kazakh','concacafcc','concacafcentral','concacafcaribbean'].includes(theme)) {
  const errors=await page.evaluate(()=>['home','away'].map((side,index)=>{
   const card=document.getElementById(side+'Card').getBoundingClientRect();
   const chip=document.getElementById(side+'Color').getBoundingClientRect();
   const text=document.querySelector('#'+side+'Card .text').getBoundingClientRect();
   const left=index?chip.right:card.left,right=index?card.right:chip.left;
   return text.left+text.width/2-(left+right)/2;
  }));
  assert(errors.every(error=>Math.abs(error)<.2),JSON.stringify({theme,names,agg,errors}));
 }
 }
 // 교체 장수 점: 팀명 바로 바깥쪽에 덧붙이므로 켜도 팀명 칸 폭·글꼴은 그대로이고, 점은 팀 칸 안에서 팀명·로고와 겹치지 않는다.
 const manualBefore=await page.evaluate(()=>state.manualMode);
 await page.addStyleTag({content:'*{transition:none!important;animation:none!important}'});
 for(const [names,used,bench] of [[['A','B'],[3,1],[0,0]],[['A Very Long Football Club Name','Another Long Football Club Name'],[12,7],[15,0]]]){
  const measure=async on=>page.evaluate(async({names,used,bench,on})=>{state.homeName=names[0];state.awayName=names[1];state.aggEnabled=false;state.manualMode=false;state.subsLinked=true;state.subsUsed={home:used[0],away:used[1]};state.subsBench={home:bench[0],away:bench[1]};state.subsExtraTime=false;settingsState.scoreboardSubs=on?'on':'off';render();fsmBoardRender();
   // 장식(J리그 원호 등)을 피하려고 점수판을 한 번 더 그리는 경우까지 기다린다.
   await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
   const r=e=>e.getBoundingClientRect();
   return ['home','away'].map(side=>{const card=document.getElementById(side+'Card'),name=card.querySelector('.team-name'),text=name.querySelector('.text'),col=name.querySelector('.fsm-subs'),logo=document.getElementById(side==='home'?'team-logo-left':'team-logo-right');
    return {nameWidth:name.getBoundingClientRect().width,font:getComputedStyle(text).fontSize,card:r(card).toJSON(),text:r(text).toJSON(),col:col.hidden?null:r(col).toJSON(),dots:col.querySelectorAll('.fsm-subs-dot').length,usedDots:col.querySelectorAll('.used').length,logo:r(logo).toJSON(),decor:col.hidden?0:fsmSubsDecorClearance(card,col,side==='home'?1:-1),centerLeft:col.hidden||FSM_SUBS_CENTER_TEXT_THEMES.includes(_currentTheme)?0:(()=>{const scale=card.getBoundingClientRect().height/card.offsetHeight||1;const moved=Math.abs(parseFloat(text.style.translate)||0);return moved>=fsmSubsLayout().addedWidth/2-.5?0:fsmSubsVisibleCenterShift(card,side==='home'?0:1,name,text,col,scale);})(),usedContrast:(()=>{const bg=!col.hidden&&fsmSubsBackground(card,side,col),dot=col.querySelector('.used');return bg&&dot?teamColorContrastRatio(getComputedStyle(dot).backgroundColor,`rgb(${bg.r},${bg.g},${bg.b})`):null;})()};});},{names,used,bench,on});
  const off=await measure(false),on=await measure(true);
  on.forEach((s,i)=>{const label=JSON.stringify({theme,names,side:i,off:off[i],on:s});
   assert(Math.abs(s.nameWidth-off[i].nameWidth)<=1&&s.font===off[i].font,label);
   assert(s.col&&s.col.left>=s.card.left-.5&&s.col.right<=s.card.right+.5,label);
   assert(s.col.right<=s.text.left||s.col.left>=s.text.right,label);
   assert(!(s.col.right>s.logo.left+1&&s.col.left<s.logo.right-1&&s.col.bottom>s.logo.top&&s.col.top<s.logo.bottom),label);
   assert.equal(s.usedDots,Math.min(used[i],s.dots),label);
   // 점은 팀 칸 장식의 칠해진 영역과 겹치지 않고, 사용한 칸은 기둥 자리 배경과 3:1 이상 대비된다(그라데이션 칸 포함).
   assert.equal(s.decor,0,label);
   assert(s.usedContrast===null||s.usedContrast>=3,label);
   // 짧은 팀명은 기둥까지 포함한 팀 칸의 보이는 영역 가운데에 있다(더 옮길 거리가 남지 않거나, 늘린 폭의 절반까지 옮겼다).
   if(names[0]==='A')assert(s.centerLeft<=1,label);});
 }
 // 연장 6칸은 한 줄, 세로 공간이 좁은 남미 대항전만 3+3 두 줄이다.
 const extraTimeColumns=await page.evaluate(()=>{state.subsUsed={home:4,away:6};state.subsBench={home:12,away:12};state.subsExtraTime=true;render();fsmBoardRender();const groups=['home','away'].map(side=>[...document.querySelectorAll(`#${side}Card .fsm-subs-col`)].map(col=>col.children.length).join('+'));state.subsExtraTime=false;return groups;});
 assert.deepEqual(extraTimeColumns,['libertadores','sudamericana','recopa'].includes(theme)?['3+3','3+3']:['6','6'],theme);
 // 팀 칸 전체를 대표색으로 칠하는 테마는 기둥 자리 배경도 그 대표색으로 읽어야 한다(::before로 칠하는 벨라루스 포함). J리그는 팀 칸이 대표색이 아니라 제외한다.
 const solidBackgrounds=await page.evaluate(theme=>theme!=='jleague'&&FSM_SOLID_TEAM_BACKGROUND_THEMES.includes(theme)?['home','away'].map(side=>{const card=document.getElementById(side+'Card'),bg=fsmSubsBackground(card,side,card.querySelector('.fsm-subs'));
  return [bg&&rgbToHex(bg.r,bg.g,bg.b).toLowerCase(),normalizeTeamColorHex(card.closest('.fsm-board').style.getPropertyValue(`--fsm-${side}-primary-color`)).toLowerCase()];}):[],theme);
 for(const [actual,expected] of solidBackgrounds)assert.equal(actual,expected,theme);
 await page.evaluate(manual=>{document.querySelectorAll('style').forEach(s=>{if(s.textContent.startsWith('*{transition:none!important'))s.remove();});settingsState.scoreboardSubs='on';state.subsLinked=false;state.manualMode=manual;render();fsmBoardRender();},manualBefore);
 console.log('PASS FSM width, equal cards, long-name fit, short-name recovery, scores, substitution dots:',theme);
}
// 교체 장수 칸 수: 정규 5칸, 연장 6칸, 넘게 쓰면 쓴 만큼, 교체 명단 인원이 상한. 7칸까지 한 기둥, 8칸부터 고르게 나눈다.
// 한 기둥 최대가 5칸인 남미 대항전이 마지막 테마로 남아 있을 수 있어 일반 테마로 바꾸고 센다.
await page.evaluate(()=>applyTheme('pl',null));await page.waitForFunction(()=>!pendingThemeLink);
const manualModeBefore=await page.evaluate(()=>state.manualMode);
const subsCounts=await page.evaluate(()=>{const run=(used,bench,et)=>{state.subsUsed={home:used,away:0};state.subsBench={home:bench,away:0};state.subsExtraTime=et;return fsmSubsCounts('home');};return [run(2,15,false),run(2,15,true),run(7,15,false),run(9,7,false)];});
assert.deepEqual(subsCounts,[{total:5,used:2},{total:6,used:2},{total:7,used:7},{total:7,used:7}]);
const subsRows=await page.evaluate(async()=>{settingsState.scoreboardSubs='on';state.manualMode=false;state.subsLinked=true;state.subsBench={home:0,away:0};state.subsExtraTime=false;const rows=[];for(const used of [7,8,12]){state.subsUsed={home:used,away:0};render();fsmBoardRender();const col=document.getElementById('subsHome');rows.push(getComputedStyle(col).getPropertyValue('--fsm-subs-rows').trim()+'|'+[...col.children].map(group=>group.children.length).join('+'));}
 state.manualMode=true;render();fsmBoardRender();const manualHidden=document.getElementById('subsHome').hidden;state.manualMode=false;state.subsLinked=false;render();fsmBoardRender();return {rows,manualHidden,unlinkedHidden:document.getElementById('subsHome').hidden};});
assert.deepEqual(subsRows,{rows:['4|4+3','4|4+4','6|6+6'],manualHidden:true,unlinkedHidden:true});
await page.evaluate(manual=>{state.manualMode=manual;state.subsUsed={home:0,away:0};render();fsmBoardRender();},manualModeBefore);
// 교체 한 장은 칸을 다시 만들지 않고 색만 바꾸고, 테마가 바뀌면 점 기둥이 서서히 나타난다. 프리미어리그 지그재그 색도 팀 칸처럼 서서히 바뀐다.
const dotMotion=await page.evaluate(async()=>{state.manualMode=false;state.subsLinked=true;const draw=used=>{state.subsUsed={home:used,away:0};render();fsmBoardRender();};
 const column=document.getElementById('subsHome'),fading=()=>column.getAnimations().some(a=>a.id==='fsm-subs-in'&&a.playState==='running');
 const settle=()=>Promise.all(document.getElementById('board').getAnimations({subtree:true}).map(a=>a.finished.catch(()=>{})));
 draw(1);await settle();const first=column.querySelector('.fsm-subs-dot');draw(2);const kept=first.isConnected&&!fading()&&column.querySelectorAll('.used').length===2;
 const saved={...state.colors};await settle();state.colors.homeBg='#0057b8';state.colors.awayBg='#118844';render();
 const zigzag=document.querySelector('#board .div-background');await new Promise(requestAnimationFrame);const moving=zigzag.getAnimations().map(a=>a.transitionProperty).filter(name=>name?.startsWith('--fsm-pl-')).length;
 Object.assign(state.colors,saved);applyTheme('laliga',null);while(pendingThemeLink)await new Promise(requestAnimationFrame);render();fsmBoardRender();const themeFade=fading();await settle();
 const result={kept,moving:moving>=2,themeFade,visible:getComputedStyle(column).opacity==='1'&&!column.classList.contains('is-entering')};
 applyTheme('pl',null);while(pendingThemeLink)await new Promise(requestAnimationFrame);state.subsLinked=false;render();fsmBoardRender();return result;});
assert.deepEqual(dotMotion,{kept:true,moving:true,themeFade:true,visible:true});
await page.evaluate(manual=>{state.manualMode=manual;state.subsUsed={home:0,away:0};render();fsmBoardRender();},manualModeBefore);
console.log('PASS substitution dot counts, column split, hidden in manual mode and without fixture');
await page.evaluate(()=>{state.half='PK';state.pk.home=['G','M','G','G','M','G','G'];state.pk.away=['M','G'];state.redHome=2;state.redAway=1;render();fsmBoardRender();});
assert.equal(await page.locator('#pso-left .pso-circle').count(),7);assert.equal(await page.locator('#pso-right .pso-circle').count(),5);assert.equal(await page.locator('#rcHome').count(),1);assert.equal(await page.locator('#rcHome .rc-card').count(),2);
await page.evaluate(()=>{state.pk.home=['G','M'];state.pk.away=[];render();fsmBoardRender();});assert.equal(await page.locator('#pso-left .pso-circle').count(),5);
// 미시도 공은 테마에 따라 빈 배경이거나 테두리 색으로 채워지므로, 성공/실축 색과 다른지만 확인한다.
const psoBackgrounds=await page.evaluate(()=>{const bg=selector=>document.querySelector(selector).style.background;return {goal:bg('#pso-left .pso-circle:nth-child(1)'),miss:bg('#pso-left .pso-circle:nth-child(2)'),pending:bg('#pso-right .pso-circle')};});
assert.notEqual(psoBackgrounds.pending,psoBackgrounds.goal);assert.notEqual(psoBackgrounds.pending,psoBackgrounds.miss);
console.log('PASS asymmetric PSO attempts, sudden death, reset, red cards and unique IDs');
await page.evaluate(()=>{activatePage('schedule');document.querySelector('#games-list').innerHTML='<div style="height:3000px">matches</div>';});await page.locator('#games-list').hover();await page.mouse.wheel(0,500);await pageDelay(page, 200);assert(await page.locator('#games-list').evaluate(e=>e.scrollTop>0));assert.deepEqual(errors,[]);console.log('PASS schedule wheel scrolling and no page errors');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
