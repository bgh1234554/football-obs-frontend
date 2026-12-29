const { pageDelay } = require('../helpers');
const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');const {chromium}=require('playwright');
const root=path.resolve(__dirname,'../..');
(async()=>{const browser=await chromium.launch({headless:true});try{
const page=await browser.newPage({viewport:{width:1280,height:720}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin!=='http://localhost')return route.abort();const f=path.join(root,u.pathname==='/'?'overlay_dashboard.html':decodeURIComponent(u.pathname));if(!fs.existsSync(f)||fs.statSync(f).isDirectory())return route.fulfill({status:404,body:''});return route.fulfill({body:fs.readFileSync(f),contentType:{'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.ttf':'font/ttf','.woff':'font/woff'}[path.extname(f)]||'application/octet-stream'});});
await page.goto('http://localhost/');await page.addStyleTag({content:'* { transition: none !important; animation: none !important; }'});await page.evaluate(()=>document.fonts.ready);await pageDelay(page, 200);

// 같은 URL을 유지해야 수동 조회 결과가 브라우저 캐시에도 덮어써진다.
const refreshRequests=[];
await page.route('https://football-obs-backend.onrender.com/api/fixtures/987654321',async route=>{
 const request=route.request();
 const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET, OPTIONS','Access-Control-Allow-Headers':'x-force-refresh,x-caller'};
 if(request.method()==='OPTIONS')return route.fulfill({status:204,headers});
 refreshRequests.push({url:request.url(),refresh:request.headers()['x-force-refresh']||null,caller:request.headers()['x-caller']||null});
 return route.fulfill({status:200,headers,contentType:'application/json',body:'{}'});
});
await page.evaluate(async()=>{
 await fetchFixture(987654321);
 await fetchFixture(987654321,{cache:'reload'});
 await fetchFixture(987654321);
});
assert.deepEqual(refreshRequests.map(r=>r.refresh),[null,'true',null]);
assert.equal(new Set(refreshRequests.map(r=>r.url)).size,1);
console.log('PASS manual refresh sends backend cache bypass while normal polling keeps the same URL without bypass');

const callerHeaders=await page.evaluate(async()=>{
 const headers=new Headers({'X-Caller':'preserved','X-Force-Refresh':'false'});
 await fetchFixture(987654321,{cache:'reload',headers});
 await fetchFixture(987654321,{cache:'reload',headers:[['X-Caller','tuple']]});
 await fetchFixture(987654321,{cache:'reload',headers:{'X-Caller':'object'}});
 return {caller:headers.get('X-Caller'),refresh:headers.get('X-Force-Refresh')};
});
assert.deepEqual(refreshRequests.slice(3).map(r=>[r.caller,r.refresh]),[['preserved','true'],['tuple','true'],['object','true']]);
assert.deepEqual(callerHeaders,{caller:'preserved',refresh:'false'});
console.log('PASS forced refresh preserves supported caller headers without mutating them');





const cdp=await page.context().newCDPSession(page);
await page.evaluate(()=>{window.freezeWakes=0;schedulePollingWake(()=>freezeWakes++,100);});
await cdp.send('Page.setWebLifecycleState',{state:'frozen'});
await new Promise(resolve=>setTimeout(resolve,250));
await cdp.send('Page.setWebLifecycleState',{state:'active'});
await page.waitForFunction(()=>freezeWakes===1);assert.equal(await page.evaluate(()=>freezeWakes),1);
await cdp.detach();
const scheduler=await page.evaluate(async()=>{
 clearPolling();
 const originals={setTimeout:window.setTimeout,clearTimeout:window.clearTimeout,now:Date.now,fetchAndApplyFixtureData};
 const pending=new Map();let nextId=0,now=100000,wakes=0;
 try{
  window.setTimeout=fn=>{pending.set(++nextId,fn);return nextId;};window.clearTimeout=id=>pending.delete(id);Date.now=()=>now;
  schedulePollingWake(()=>wakes++,15000);
  const firstFallback=[...pending.values()][0];now+=15000;
  resumeOverduePolling();firstFallback();
  const single=wakes===1&&!_pollWake;
  schedulePollingWake(()=>wakes++,15000);const canceled=[...pending.values()][0];clearPolling();now+=15000;canceled();const cancellation=wakes===1;
  for(const target of ['focus','online','resume','pageshow']){
   schedulePollingWake(()=>wakes++,15000);const before=wakes;
   (target==='resume'?document:window).dispatchEvent(new Event(target));if(wakes!==before)throw Error('Early lifecycle wake');
   now+=16000;(target==='resume'?document:window).dispatchEvent(new Event(target));if(wakes!==before+1)throw Error('Missing lifecycle recovery');
  }
  // 화면이 숨겨진 동안 타이머가 실행되지 않아도 다시 표시되면 복구한다.
  schedulePollingWake(()=>wakes++,15000);now+=16000;document.dispatchEvent(new Event('visibilitychange'));const lifecycle=wakes===6;
  const data={matchInfo:{fixtureId:'123',status:'1H'}};let fetches=0;state.manualMode=false;_lastFetchId='123';_lastFixtureData=data;
  fetchAndApplyFixtureData=async()=>{_fetchSeq++;fetches++;return data;};schedulePoll(data);now+=16000;resumeOverduePolling();await Promise.resolve();
  const live=fetches===1;schedulePoll(data);state.manualMode=true;now+=16000;resumeOverduePolling();const manual=fetches===1;
  state.manualMode=false;schedulePoll(data);_lastFetchId='999';now+=16000;resumeOverduePolling();const stale=fetches===1;
  clearPolling();schedulePoll({matchInfo:{fixtureId:'123',status:'CANC'}});const terminal=!_pollWake;
  window.__POPOUT_MODE__='theme';schedulePoll(data);const popout=!_pollWake;window.__POPOUT_MODE__=false;
  schedulePollingWake(()=>wakes++,15);now+=15;[...pending.values()][0]();const fallback=wakes===7;
  // 실패 후 재예약과 종료 유예 시간, 더 최근 조회의 예약 보존을 확인한다.
  _lastFetchId='123';_lastFixtureData=data;
  fetchAndApplyFixtureData=async()=>{_fetchSeq++;return null;};
  schedulePoll(data);now+=16000;resumeOverduePolling();await Promise.resolve();await Promise.resolve();
  const retry=_pollDueAt===now+15000;
  clearPolling();const finished={matchInfo:{fixtureId:'123',status:'FT'}};_lastFixtureData=finished;
  schedulePoll(finished);now+=360001;resumeOverduePolling();await Promise.resolve();await Promise.resolve();
  const finishedStopped=!_pollWake;
  let finish;_lastFixtureData=data;
  fetchAndApplyFixtureData=()=>{_fetchSeq++;return new Promise(resolve=>{finish=resolve;});};
  schedulePoll(data);now+=16000;resumeOverduePolling();_fetchSeq++;schedulePollingWake(()=>{},5000);
  const newerDeadline=_pollDueAt;finish(null);await Promise.resolve();await Promise.resolve();
  const newerRequest=_pollDueAt===newerDeadline;
  return {single,cancellation,lifecycle,live,manual,stale,terminal,popout,fallback,retry,finishedStopped,newerRequest};
 }finally{
  clearPolling();window.setTimeout=originals.setTimeout;window.clearTimeout=originals.clearTimeout;Date.now=originals.now;fetchAndApplyFixtureData=originals.fetchAndApplyFixtureData;
 }
});assert(Object.values(scheduler).every(Boolean),JSON.stringify(scheduler));
const bodyTimeout=await page.evaluate(async()=>{
 const originalFetch=window.fetch;let aborted=false;
 try{
  window.fetch=async(url,{signal})=>({ok:true,text:()=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>{aborted=true;reject(new DOMException('Aborted','AbortError'));},{once:true}))});
  try{await apiFetch('/api/test',{timeoutMs:30,rateLimitRetries:0});return {unexpectedSuccess:true};}catch(e){return {code:e.code,aborted};}
 }finally{window.fetch=originalFetch;}
});assert.deepEqual(bodyTimeout,{code:'NETWORK_TIMEOUT',aborted:true});
const manualDuringRequest=await page.evaluate(async()=>{
 const original=fetchFixture;const previous=_lastFixtureData;let finish;
 try{
  state.manualMode=false;fetchFixture=()=>new Promise(resolve=>{finish=resolve;});
  const request=fetchAndApplyFixtureData('123',{silent:true});state.manualMode=true;
  finish({matchInfo:{fixtureId:'123',status:'1H',homeScore:99}});
  return (await request)===null&&_lastFixtureData===previous;
 }finally{fetchFixture=original;state.manualMode=false;clearPolling();}
});assert.equal(manualDuringRequest,true);
// 자동 갱신이 두 번 연달아 실패하면 메뉴 버튼에 표시하고, 성공하면 지운다. 점수판 값은 그대로 둔다.
const pollFailures=await page.evaluate(async()=>{
 const original=fetchFixture;const marks=[];const score=state.homeScore;
 const refresh=async()=>{await fetchAndApplyFixtureData('123',{silent:true});clearPolling();marks.push(document.getElementById('tabsBar').classList.contains('is-poll-failed'));};
 try{
  fetchFixture=async()=>{throw Error('offline');};await refresh();await refresh();
  const kept=state.homeScore===score;const label=document.getElementById('tabsBar').getAttribute('aria-label');
  fetchFixture=async()=>({matchInfo:{fixtureId:'123',status:'1H'}});await refresh();
  return {marks,kept,named:label.includes('갱신 실패')};
 }finally{fetchFixture=original;clearPolling();}
});assert.deepEqual(pollFailures,{marks:[false,true,false],kept:true,named:true});
const retryHeader=await page.evaluate(()=>readRetryAfterMs({headers:new Headers({'Retry-After':'5'})}));
assert.equal(retryHeader,5000);
// 실제 폴링 예약이 silent 조회와 화면 렌더까지 연결되는 경로를 확인한다.
const fixture=JSON.parse(fs.readFileSync(path.join(root,'tests','fixtures','juveparma.json'),'utf8').replace(/^\uFEFF/,''));
const screen=await page.evaluate(async base=>{
 const original=fetchFixture;let current=structuredClone(base),requests=0;
 const frames=async()=>{for(let i=0;i<4;i++)await new Promise(requestAnimationFrame);};
 const notes=()=>[el.homeNote.innerHTML,el.awayNote.innerHTML,getComputedStyle(el.homeNote).fontSize];
 try{
  state.manualMode=false;state.teamColorOverride=false;state.noteEnabled=true;state.noteFontSize=32;
  current.matchInfo={...current.matchInfo,fixtureId:'poll-screen',status:'2H',elapsed:70,homeScore:1,awayScore:0,
    homePrimaryColor:'#2563eb',homeNumberColor:'#ffffff',awayPrimaryColor:'#dc2626',awayNumberColor:'#ffffff'};
  current.events=[{elapsed:12,side:'home',teamId:current.matchInfo.homeTeamId,playerId:999991,
    playerName:'폴링화면갱신시이름축소를유지하는검사선수'.repeat(2),type:'Goal',detail:'Normal Goal'}];
  fetchFixture=async()=>{requests++;return structuredClone(current);};
  activatePage('main-small');await fetchAndApplyFixtureData('poll-screen');clearPolling();
  await document.fonts.ready;await frames();
  state.noteEnabled=true;state.noteFontSize=32;state.boardScale=150;render();fsmBoardRender();await frames();
  const before=notes();
  const tick=async()=>{schedulePoll(current);_pollDueAt=Date.now()-1;resumeOverduePolling();await frames();clearPolling();};
  const initialRequests=requests;await tick();const unchanged=JSON.stringify(before)===JSON.stringify(notes());
  const shrunk=parseFloat(before[2])<state.noteFontSize;
  const statsPanel=document.querySelector('.page.active [data-stat-panel]');const oldStats=statsPanel.textContent;
  current.matchInfo.homeScore=2;
  current.events.push({elapsed:71,side:'home',teamId:current.matchInfo.homeTeamId,playerId:999992,
    playerName:'폴링추가선수',type:'Goal',detail:'Normal Goal'});
  current.teamStats[0].totalShots+=5;
  current.homeLineup.startXi[0].number=99;
  await tick();
  const updated=state.homeScore===2&&el.homeNote.textContent.includes('폴링추가선수')
    &&statsPanel.textContent!==oldStats
    &&document.querySelector('.page.active [data-dp-role="lineup"]').textContent.includes('99');
  const latest=notes();noteLayoutStamp=null;render();fsmBoardRender();
  const sameAsFresh=JSON.stringify(latest)===JSON.stringify(notes());
  return {unchanged,shrunk,updated,sameAsFresh,polls:requests-initialRequests,
    font:before[2],configured:state.noteFontSize,label:el.homeNote.textContent.slice(0,140),width:document.getElementById('boardStageWrap').clientWidth};
 }finally{fetchFixture=original;clearPolling();}
},fixture);
assert.equal(screen.polls,2,'scheduler performs both silent polls');
assert.ok(screen.unchanged&&screen.shrunk,`unchanged polling preserves fitted scorer font and layout: ${JSON.stringify(screen)}`);
assert.ok(screen.updated,'poll updates score, scorer, lineup number and stats');
assert.ok(screen.sameAsFresh,'polling result matches full scorer layout');
console.log('PASS scheduled silent polls preserve fitted notes and update scores, scorers, lineup and stats');
// 점수판 여러 개(Iter 12 D-3): 서브 점수판 폴링은 그 점수판에만 반영되고 패널은 선택된 점수판 경기를 유지한다.
// 응답 대기 중 선택을 바꿔도 요청한 점수판에 반영되고, 선택을 바꾸면 요청 없이 패널을 다시 그린다.
const multi=await page.evaluate(async base=>{
 const original=fetchFixture;const originalAlert=window.alert;const requests=[];const alerts=[];
 // 선택 뒤 나눠 그리는 패널까지 끝난 상태를 본다.
 const frames=async()=>{for(let i=0;i<3;i++)await new Promise(requestAnimationFrame);if(document.querySelector('#page-main-big.active,#page-main-small.active'))flushSelectedPanels();};
 const make=(id,home,away)=>{const d=structuredClone(base);d.matchInfo={...d.matchInfo,fixtureId:id,status:'2H',elapsed:60,homeScore:home,awayScore:away};return d;};
 const panelId=()=>document.querySelector('.page.active [data-events-panel]')?.dataset.evFixtureId;
 const subRoot=createBoardRoot();
 let sub=null;
 try{
  state.manualMode=false;activatePage('main-small');
  const responses={A:make('mb-A',1,0),B:make('mb-B',3,2)};let hold=null;
  fetchFixture=async id=>{requests.push(String(id));if(hold&&String(id)===hold.id)return new Promise(resolve=>{hold.resolve=resolve;});return structuredClone(responses[String(id).slice(3)]);};
  await fetchAndApplyFixtureData('mb-A');await frames();
  sub=addBoard(subRoot);
  const before={score:[state.homeScore,state.awayScore],panel:panelId(),cache:JSON.parse(sessionStorage.getItem('cached_fixture_data')||'null')?.matchInfo?.fixtureId};
  await fetchAndApplyFixtureData('mb-B',{board:sub});await frames();
  const subOnly=sub.state.homeScore===3&&sub.state.awayScore===2&&state.homeScore===1&&state.awayScore===0
    &&panelId()==='mb-A'&&before.panel==='mb-A'&&sessionStorage.getItem('cached_fixture_data')&&JSON.parse(sessionStorage.getItem('cached_fixture_data')).matchInfo.fixtureId==='mb-A'
    &&sub.poll.data.matchInfo.fixtureId==='mb-B'&&!!sub.poll.wake&&!!boards[0].poll.wake&&_lastFixtureData.matchInfo.fixtureId==='mb-A'
    &&boardPartIn(subRoot,'homeScore').textContent.includes('3');
  // 응답 대기 중 선택을 바꿔도 요청한 1번 점수판에 반영된다.
  responses.A=make('mb-A',2,0);hold={id:'mb-A'};
  const pending=fetchAndApplyFixtureData('mb-A',{silent:true});
  // 서브 점수판 요청 직후라 폴링 엇갈리기로 최대 2초 늦게 요청한다.
  while(!hold.resolve)await new Promise(resolve=>setTimeout(resolve,50));
  const count=requests.length;selectBoard(1);await frames();
  const switched=panelId()==='mb-B'&&requests.length===count&&state===sub.state;
  hold.resolve(structuredClone(responses.A));hold=null;await pending;await frames();
  const lateApplied=boards[0].state.homeScore===2&&sub.state.homeScore===3&&panelId()==='mb-B';
  selectBoard(0);await frames();
  const back=panelId()==='mb-A'&&requests.length===count;
  // 수동 점수판을 선택하면 패널은 직전 경기와 그 경기의 색을 그대로 쓴다. 목록이 바뀔 때만 boards:list로 알린다.
  const lists=[];const onList=event=>lists.push(event.detail);document.addEventListener('boards:list',onList);
  withBoard(sub,()=>{state.manualMode=true;state.colors.homeBg='#123456';});selectBoard(1);await frames();
  const keptPanel=panelId()==='mb-A'&&panelState()===boards[0].state&&state===sub.state;
  persist();await frames();const announced=lists.length>0&&lists.at(-1).selected===sub.id&&lists.at(-1).boards.find(item=>item.id===sub.id).manual;
  const count2=lists.length;persist();await frames();const quiet=lists.length===count2;document.removeEventListener('boards:list',onList);
  withBoard(sub,()=>{state.manualMode=false;});selectBoard(0);await frames();
  // 패널이 없는 화면에서는 선택해도 패널을 그리지 않고, 패널이 있는 화면으로 갈 때 마지막 선택만 그린다.
  const pageBefore=document.querySelector('.page.active').id.replace('page-','');activatePage('theme');
  selectBoard(1);await frames();const deferred=_eventsLastData.matchInfo.fixtureId==='mb-A'&&state===sub.state;
  activatePage('main-big');const drawnOnReturn=panelId()==='mb-B';selectBoard(0);await frames();
  const tacticsDrawn=()=>tacticsTimelineState.fixture?.matchInfo?.fixtureId;activatePage('tactics');const tactics=tacticsDrawn()==='mb-A';
  activatePage(pageBefore);
  // 시계 하나의 인터벌로 실행 중인 모든 점수판을 올린다.
  withBoard(sub,()=>setClockSeconds(100,{autoStart:true}));setClockSeconds(200,{autoStart:true});
  await new Promise(resolve=>setTimeout(resolve,450));
  const clocks=sub.state.seconds>100&&boards[0].state.seconds>200;
  withBoard(sub,()=>pauseClockTimer());pauseClockTimer();
  // 다른 점수판 요청이 2초 안에 있었으면 미루고, 같은 점수판이나 사용자 요청은 기다리지 않는다.
  const gate=[pollGateDelay(boards[0],false),pollGateDelay(sub,false),pollGateDelay(sub,false),pollGateDelay(boards[0],true)];
  const gated=gate[0]===0&&gate[1]>1900&&gate[2]===0&&gate[3]===0;
  // 같은 순간의 중단 안내는 점수판 이름을 붙여 한 창으로 합친다.
  window.alert=message=>alerts.push(message);
  boards.forEach(board=>withBoard(board,()=>{_intAlertShown=false;showPollingStopReason('INT');}));
  await new Promise(resolve=>setTimeout(resolve,20));
  const merged=alerts.length===1&&alerts[0].includes('1번 점수판')&&alerts[0].includes('2번 점수판');
  return {deferred,drawnOnReturn,tactics,keptPanel,announced,quiet,subOnly,switched,lateApplied,back,clocks,gated,merged,gate};
 }finally{
  fetchFixture=original;window.alert=originalAlert;
  if(sub){cancelPollingWake(sub.poll);boards.splice(boards.indexOf(sub),1);}
  if(selectedBoard()!==boards[0])selectBoard(0);
  subRoot.remove();clearPolling();
 }
},fixture);
assert.ok(Object.entries(multi).every(([key,value])=>key==='gate'||value),JSON.stringify(multi));
console.log('PASS multiple boards: sub-board polling stays on its board, late responses keep their board, selection redraws panels without requests, shared clock, request spacing and merged alerts');
await verifyBoardRestore(browser,fixture,errors);
assert.deepEqual(errors,[]);console.log('PASS polling recovery, duplicate prevention, selection/manual/terminal/popout guards and stalled response body timeout');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});

/**
 * 점수판 저장과 이전(Iter 12 D-4): 단일 저장값은 1번 점수판이 되고, 새로고침하면 점수판 목록/선택/시계/수동 모드가
 * 요청 없이 돌아온다. 별도 창은 선택된 점수판을 따라가며 다른 점수판을 덮지 않는다.
 */
async function verifyBoardRestore(browser,base,errors){
 const context=await browser.newContext({viewport:{width:1280,height:720}});const requests=[];
 const make=(id,home,away)=>({...base,matchInfo:{...base.matchInfo,fixtureId:Number(id),status:'2H',elapsed:60,homeScore:home,awayScore:away}});
 const responses={990001:make('990001',1,0),990002:make('990002',3,2),990003:make('990003',0,1)};
 await context.route('**/*',route=>{
  const u=new URL(route.request().url());const id=u.pathname.match(/\/api\/fixtures\/(\d+)$/)?.[1];
  if(id){const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*'};
   if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
   requests.push(id);return route.fulfill({headers,contentType:'application/json',body:JSON.stringify(responses[id]||{})});}
  if(u.origin!=='http://localhost')return route.abort();
  const f=path.join(root,u.pathname==='/'?'overlay_dashboard.html':decodeURIComponent(u.pathname));
  if(!fs.existsSync(f)||fs.statSync(f).isDirectory())return route.fulfill({status:404,body:''});
  return route.fulfill({body:fs.readFileSync(f),contentType:{'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json'}[path.extname(f)]||'application/octet-stream'});
 });
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 const read=()=>page.evaluate(()=>({ids:boards.map(b=>b.id),selected:selectedBoard().id,
  boards:Object.fromEntries(boards.map(b=>[b.id,{score:[b.state.homeScore,b.state.awayScore],shown:b.el.homeScore.textContent.trim(),name:b.state.homeName,
   manual:b.state.manualMode,running:b.state.running,seconds:b.state.seconds,polling:!!b.poll.wake,fixture:b.poll.activeId,scale:b.state.boardScale}])),
  panel:document.querySelector('.page.active [data-events-panel]')?.dataset.evFixtureId}));
 const reload=async()=>{await page.reload();await pageDelay(page,100);};
 await page.goto('http://localhost/');
 // 이전 버전 저장값(점수판 목록 없음, boardId 없음)
 await page.evaluate(()=>{const old={...state,manualMode:true,homeName:'이전 홈',homeScore:4,boardScale:90};
  localStorage.clear();localStorage.setItem(SKEY,JSON.stringify(old));});
 await reload();
 let now=await read();
 assert.deepEqual([now.ids,now.selected],[[1],1]);
 assert.deepEqual([now.boards[1].name,now.boards[1].score[0],now.boards[1].shown,now.boards[1].scale],['이전 홈',4,'4',90],'이전 저장값은 1번 점수판이 된다');

 await page.evaluate(async()=>{
  state.manualMode=false;activatePage('main-small');
  await fetchAndApplyFixtureData('990001');setClockSeconds(100,{autoStart:true});
  const sub=addBoard(createBoardRoot()),manual=addBoard(createBoardRoot());
  await fetchAndApplyFixtureData('990002',{board:sub});
  withBoard(manual,()=>{state.manualMode=true;state.homeName='수동 홈';state.homeScore=7;});
  selectBoard(1);
 });
 const verifyRestored=(state,label)=>{
  assert.deepEqual([state.ids,state.selected,state.panel],[[1,2,3],2,'990002'],label);
  const [one,two,three]=[state.boards[1],state.boards[2],state.boards[3]];
  assert.deepEqual([one.score,one.shown,one.fixture,one.polling],[[1,0],'1','990001',true],label);
  assert.ok(one.running&&one.seconds>=100&&one.seconds<200,`${label}: 선택되지 않은 점수판 시계도 이어진다 ${one.seconds}`);
  assert.deepEqual([two.score,two.shown,two.fixture,two.polling],[[3,2],'3','990002',true],label);
  assert.deepEqual([three.manual,three.name,three.shown,three.polling],[true,'수동 홈','7',false],label);
  assert.ok([one,two,three].every(board=>board.scale===90),label);
 };
 requests.length=0;await reload();
 verifyRestored(await read(),'새로고침');assert.deepEqual(requests,[],'새로고침은 경기를 다시 요청하지 않는다');

 // 용량 문제로 빠진 경기 캐시만 새로 조회하고 시계는 유지한다.
 await page.evaluate(()=>sessionStorage.setItem('obs.boards.fixtureCache.v1','{}'));
 await page.reload();await page.waitForFunction(()=>boards[0].poll.activeId==='990001');await pageDelay(page,100);
 verifyRestored(await read(),'캐시가 빠진 경기');assert.deepEqual(requests,['990001']);

 // 별도 창: 선택된 점수판으로 열리고, 메인 창에서 선택을 바꾸면 따라온다.
 const [popup]=await Promise.all([page.waitForEvent('popup'),page.evaluate(()=>{Popout.open('theme',{});})]);
 popup.on('pageerror',e=>errors.push(e.message));
 const popupOn=id=>popup.waitForFunction(id=>document.readyState==='complete'&&boards.length===1&&boards[0].id===id&&String(_lastFixtureData?.matchInfo?.fixtureId)===(id===1?'990001':'990002'),id);
 await popupOn(2);await page.evaluate(()=>{selectBoard(0);});await popupOn(1);
 // 메인 창에서 켠 시간 자동 표시도 별도 창이 따라와, 다음 저장에서 옛값으로 되돌리지 않는다.
 await page.evaluate(()=>setClockAuto(true));await popup.waitForFunction(()=>state.clockAuto);
 await popup.evaluate(()=>{state.aggHomeBase=5;persist();});
 await page.waitForFunction(()=>boards[0].state.aggHomeBase===5&&boards[1].state.aggHomeBase!==5);
 assert.equal(await page.evaluate(()=>{const {clockAuto}=boards[0].state;setClockAuto(false);return clockAuto;}),true);
 // 특정 경기 입력창은 따라가지 않으며, 그 사이 저장해도 원래 점수판에만 반영되고 선택된 점수판 저장값이 유지된다.
 await popup.evaluate(()=>{window.__POPOUT_PARAMS__={popout:'manual'};});
 await page.evaluate(()=>{selectBoard(2);state.noteFontSize=31;state.colors.noteText='#123456';persist();});
 await popup.waitForFunction(()=>state.noteFontSize===31&&state.colors.noteText==='#123456');
 await popup.evaluate(()=>{state.aggHomeBase=6;persist();});
 await page.waitForFunction(()=>boards[0].state.aggHomeBase===6&&JSON.parse(localStorage.getItem(SKEY)).boardId===3);
 assert.deepEqual(await page.evaluate(()=>[boards[2].state.aggHomeBase,boards[2].state.homeName]),[0,'수동 홈']);
 assert.equal(await popup.evaluate(()=>boards[0].id),1);
 assert.deepEqual(await page.evaluate(()=>[state.noteFontSize,state.colors.noteText]),[31,'#123456']);
 // 점수판을 지우거나 되돌려 번호가 바뀌면 열려 있는 입력창의 번호도 따라 바뀌고, 지운 점수판의 창은 어디에도 반영되지 않는다.
 const popupId=id=>popup.waitForFunction(id=>boards[0].id===id,id);
 await popup.evaluate(()=>{boards[0].id=2;});await page.bringToFront();
 await page.keyboard.press('Alt+1');await page.keyboard.press('Backspace');await popupId(1);
 await page.keyboard.press('Control+z');await popupId(2);
 await page.keyboard.press('Alt+2');await page.keyboard.press('Backspace');await popupId(0);
 await popup.evaluate(()=>{state.aggHomeBase=9;persist();});
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem(SKEY)).boardId===1);
 assert.deepEqual(await page.evaluate(()=>boards.map(b=>b.state.aggHomeBase)),[6,0]);
 await page.keyboard.press('Control+z');await popup.close();

 // 새 탭은 경기 캐시가 없으므로 빈 점수판을 정리하고 수동 점수판만 남긴다.
 const fresh=await context.newPage();fresh.on('pageerror',e=>errors.push(e.message));requests.length=0;
 await fresh.goto('http://localhost/');await pageDelay(fresh,100);
 assert.deepEqual(await fresh.evaluate(()=>boards.map(b=>[b.id,b.state.homeName,b.poll.cacheId])),[[1,'수동 홈',null]]);
 assert.deepEqual(requests,[]);
 await fresh.close();
 await verifyBoardEditing(page,requests);
 await context.close();
 console.log('PASS board storage: single-board values migrate, reload restores every board without requests, missing caches refetch, popouts follow or stay on their board');
}

/**
 * 일정 확인에서 불러오기(Iter 12 D-5d). 점수판 1번(990001), 2번(990002), 3번(빈 자리)에서 시작하고 같은 상태로 끝낸다.
 */
async function verifyScheduleLoading(page,requests,read){
 const idle=()=>page.waitForFunction(()=>!_mainShowBtnBusy);
 const load=async id=>{await page.evaluate(id=>loadFixtureFromSchedule(id),id);await idle();};
 const poll=()=>page.evaluate(()=>{const {fetchId,activeId,wake,last}=selectedBoard().poll;return [fetchId,activeId,!!wake,last?.status];});
 // 실패하면 원래 경기와 자동 갱신을 유지하고, 빈 점수판은 빈 채로 둔다.
 await load('999999');
 assert.deepEqual([(await read()).fixtures,await poll()],[['990001','990002',null],['990001','990001',true,'성공']]);
 await page.evaluate(()=>boardEditing.pick(boards[2]));await load('999999');
 assert.deepEqual([(await read()).fixtures,(await read()).slots],[['990001','990002',null],[3]]);
 // 불러온 경기는 위젯이 목록을 다시 그려도 점수판 번호가 붙는다.
 await page.evaluate(()=>{boardEditing.pick(boards[0]);activatePage('schedule');document.getElementById('games-list').innerHTML=['990001','990002','990003'].map(id=>`<game-item data-id="${id}"></game-item>`).join('');});
 const numbers=()=>page.evaluate(()=>[...document.querySelectorAll('#games-list game-item')].map(row=>row.dataset.boardNumber||''));
 await page.waitForFunction(()=>document.querySelector('#games-list game-item[data-board-number]'));assert.deepEqual(await numbers(),['1','2','']);
 // 머무르면 점수판 목록이 뜨고 고른 곳에 불러온다. 빈 자리가 없을 때만 새 점수판 줄이 있다.
 const choose=async name=>{await page.evaluate(()=>{activatePage('schedule');setFixtureId('990003',{persist:false});});await page.mouse.move(2,2);await page.locator('#panel-fixture-load-btn').hover();const rows=page.locator('.board-load-row');await rows.first().waitFor();const texts=await rows.allTextContents();await rows.filter({hasText:name}).click();await idle();return [texts.length,texts.at(-1)];};
 assert.deepEqual(await choose('빈 점수판'),[3,'3빈 점수판']);assert.deepEqual([(await read()).fixtures,(await read()).selected],[['990001','990002','990003'],3]);
 assert.deepEqual(await numbers(),['1','2','3']);
 await page.evaluate(()=>{boardEditing.remove([boards[2]]);boardEditing.pick(boards[0]);});
 assert.deepEqual(await choose('새 점수판'),[3,'+새 점수판']);assert.deepEqual((await read()).fixtures,['990001','990002','990003']);
 // 같이보기에서 점수판을 켜면 별도 창으로 열리는 일정 확인도 메인 창의 점수판 번호와 목록을 쓰고, 고른 점수판에 불러온 뒤 닫힌다.
 const chooseInPopup=async name=>{
  const [popup]=await Promise.all([page.waitForEvent('popup'),page.evaluate(()=>{activatePage('watch');setSetting('watchBoard','on');WatchView.openSchedule();})]);
  await popup.waitForFunction(()=>document.readyState==='complete'&&window.syncScheduleNumbers);
  await popup.evaluate(()=>{document.getElementById('games-list').innerHTML=['990001','990002','990003'].map(id=>`<game-item data-id="${id}"></game-item>`).join('');setFixtureId('990003',{persist:false});});
  await popup.waitForFunction(()=>document.querySelector('#games-list game-item[data-board-number]'));
  const marked=await popup.evaluate(()=>[...document.querySelectorAll('#games-list game-item')].map(row=>row.dataset.boardNumber||''));
  await popup.mouse.move(2,2);await popup.locator('#panel-fixture-load-btn').hover();const rows=popup.locator('.board-load-row');await rows.first().waitFor();
  const count=await rows.count();await Promise.all([popup.waitForEvent('close'),rows.filter({hasText:name}).click()]);
  await page.waitForFunction(()=>boards.some(board=>board.poll.activeId==='990003'));await idle();
  return [marked,count,await page.evaluate(()=>document.querySelector('.page.active').id)];
 };
 await page.evaluate(()=>{boardEditing.remove([boards[2]]);boardEditing.pick(boards[0]);});
 assert.deepEqual(await chooseInPopup('새 점수판'),[['1','2',''],3,'page-watch']);assert.deepEqual((await read()).fixtures,['990001','990002','990003']);
 await page.evaluate(async()=>{boardEditing.pick(boards[2]);removeBoard(boards[2]);boardEditing.pick(boards[0]);});
 assert.deepEqual(await chooseInPopup('2'),[['1','2',''],3,'page-watch']);assert.deepEqual([(await read()).fixtures,(await read()).selected],[['990001','990003'],2]);
 await page.evaluate(()=>{boardEditing.undo();setSetting('watchBoard','off');boardEditing.add();boardEditing.pick(boards[0]);activatePage('main-big');});
 assert.deepEqual((await read()).fixtures,['990001','990002',null]);
 // 있던 경기를 바꾸면 되돌릴 수 있고, 요청 없이 이전 경기와 시계로 돌아온다.
 await page.evaluate(()=>{removeBoard(boards[2]);boardEditing.pick(boards[0]);setClockSeconds(1000);});
 const shown=()=>page.evaluate(()=>[boards[0].poll.cacheId,boards[0].poll.activeId,state.homeScore,Math.floor(state.seconds)]);
 const before=await shown();
 // 응답 적용 도중 선택 ID 저장이 실패해도 이전 경기의 점수와 조회 대상이 함께 복원된다.
 const recovered=await page.evaluate(async()=>{
  const write=Storage.prototype.setItem;
  Storage.prototype.setItem=function(key,value){
   if(key==='last_fixture_id'&&value==='990003')throw new DOMException('full','QuotaExceededError');
   return write.call(this,key,value);
  };
  try{await renderMainGame('990003');}finally{Storage.prototype.setItem=write;}
  return [String(_lastFixtureData.matchInfo.fixtureId),currentFixtureId,el.homeScore.textContent.trim()];
 });
 assert.deepEqual(recovered,['990001','990001',String(before[2])]);
 assert.deepEqual([await shown(),await poll()],[before,['990001','990001',true,'성공']]);
 // 두 번 모두 캐시를 쓰지 못하면 이전 경기 응답을 제거하고 최신 경기 번호는 유지한다.
 const cache=await page.evaluate(async()=>{
  const write=Storage.prototype.setItem;
  Storage.prototype.setItem=function(key,value){
   if(this===sessionStorage&&key==='cached_fixture_data')throw new DOMException('full','QuotaExceededError');
   return write.call(this,key,value);
  };
  try{await renderMainGame('990003');}finally{Storage.prototype.setItem=write;}
  return [sessionStorage.getItem('cached_fixture_data'),selectedBoard().poll.cacheId,!!sessionStorage.getItem(SUB_FIXTURE_CACHE_KEY)];
 });
 assert.deepEqual(cache,[null,'990003',true]);
 await page.evaluate(async()=>{await renderMainGame('990001');setClockSeconds(1000);});
 await load('990003');assert.equal((await shown())[0],'990003');
 requests.length=0;await page.evaluate(()=>boardEditing.undo());
 assert.deepEqual([await shown(),(await poll())[2],requests],[before,true,[]]);
 // 시간 자동 표시는 켠 점수판에만 적용되고 새 점수판에 복사되지 않는다.
 assert.deepEqual(await page.evaluate(()=>{setClockAuto(true);const source=selectedBoard();boardEditing.add();const copied=boards.filter(b=>b!==source&&b.state.clockAuto).length;withBoard(source,()=>setClockAuto(false));boardEditing.pick(boards[0]);activatePage('main-big');return copied;}),0);
 console.log('PASS schedule loading: failures keep the match, row numbers, hover target, replace and undo');
}

/** 화면, 메뉴 목록, 경기 ID 입력 창에서 끌어 놓으면 두 점수판만 자리와 번호를 맞바꾸고 되돌릴 수 있다. */
async function verifyBoardSwap(page,requests,read,center,menuOpen){
 const frame=()=>pageDelay(page,60);
 const middle=async(selector,index)=>{const box=await page.locator(selector).nth(index).boundingBox();return [box.x+box.width/2,box.y+box.height/2];};
 const drag=async(from,to,drop=true)=>{await page.mouse.move(...from);await page.mouse.down();await page.mouse.move(...to,{steps:6});if(!drop)await page.keyboard.press('Escape');await page.mouse.up();await frame();};
 const order=['990001','990002',null],swapped=['990002','990001',null];
 const spots=()=>page.evaluate(()=>boards.map(b=>Math.round(boardPartIn(b.root,'board').getBoundingClientRect().left+boardPartIn(b.root,'board').getBoundingClientRect().top*10000)));
 const check=async(fixtures,selected,label)=>{const now=await read();assert.deepEqual([now.ids,now.fixtures,now.selected,now.panel,now.idOwner,now.repeatedIds],[[1,2,3],fixtures,selected,'990001',0,[]],label);};
 const undo=async label=>{await page.keyboard.press('Control+z');await frame();await check(order,1,label);};
 await page.evaluate(()=>{boards[0].state.seconds=777;boards[0].state.running=false;});requests.length=0;
 await drag(await center(0,'homeName'),await center(1,'homeName'));
 await check(swapped,2,'화면에서 바꾸기');
 assert.deepEqual([await page.evaluate(()=>[boards[1].state.seconds,document.querySelectorAll('.board-swap-ghost,.is-swap-source,.is-drop-target').length]),await menuOpen(),requests],[[777,0],false,[]]);
 assert.deepEqual(await spots(),(await spots()).sort((a,b)=>Math.floor(a/10000)-Math.floor(b/10000)||a-b),'번호 순서대로 놓인다');
 // 새로고침이 읽는 저장값도 바뀐 순서다.
 assert.deepEqual(await page.evaluate(()=>[JSON.parse(localStorage.getItem(SKEY)).boardId,readSavedBoards().map(b=>b.fixtureId)]),[2,swapped]);
 await undo('화면에서 되돌리기');
 // 다른 점수판 밖에서 놓거나 Esc를 누르면 그대로다.
 const outside=await page.evaluate(()=>{const {left,bottom}=boardStageWrap.getBoundingClientRect();return [left+300,bottom+200];});
 await drag(await center(0,'homeName'),outside);await check(order,1,'밖에서 놓기');
 await drag(await center(0,'homeName'),await center(1,'homeName'),false);await check(order,1,'Esc로 취소');
 // 점수판 위에 열린 편집창 안에서 끌면 글자가 선택되고 점수판은 움직이지 않는다.
 await page.evaluate(()=>boardPartIn(boards[0].root,'clock').dispatchEvent(new MouseEvent('dblclick',{bubbles:true})));await page.locator('.clock-editor.active .ce-colon').hover();await frame();
 const text=await page.locator('.clock-editor.active .clock-auto-setting > span').boundingBox();
 await page.mouse.move(text.x+1,text.y+text.height/2);await page.mouse.down();await page.mouse.move(text.x+text.width-1,text.y+text.height/2,{steps:6});
 assert.deepEqual(await page.evaluate(()=>[document.querySelectorAll('.board-swap-ghost,.board-marquee').length,getSelection().toString().length>0]),[0,true],'편집창 글자 끌기');
 await page.mouse.up();await page.keyboard.press('Escape');await page.evaluate(()=>getSelection().removeAllRanges());await frame();await check(order,1,'편집창 글자 끌기');
 // 메뉴 목록: 끄는 동안 경기가 갱신돼도 끊기지 않고, 선택은 바뀌지 않는다.
 await page.locator('#tabsBar').click();await page.waitForFunction(()=>document.getElementById('sidebarNav').getAnimations().length===0);
 const [first,second]=[await middle('.board-row-title',0),await middle('.board-row-title',1)];
 await page.mouse.move(...first);await page.mouse.down();await page.mouse.move(first[0],first[1]+20,{steps:3});
 await page.evaluate(()=>{boards[1].state.homeScore+=1;syncBoardList();});await page.mouse.move(...second,{steps:3});
 assert.equal(await page.locator('.board-row.is-drop-target').count(),1);await page.mouse.up();await frame();
 await check(swapped,2,'메뉴 목록에서 바꾸기');
 await page.evaluate(()=>{boards[0].state.homeScore-=1;syncBoardList();});await undo('메뉴 목록에서 되돌리기');
 // 터치는 번호를 잡았을 때만 끌고, 줄의 나머지는 스크롤에 쓴다.
 const touch=async from=>{const to=await middle('.board-row-number',1);await page.evaluate(([from,to])=>{
  const send=(type,node,[clientX,clientY])=>node.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,isPrimary:true,pointerId:77,pointerType:'touch',button:0,clientX,clientY}));
  const node=document.elementFromPoint(...from);send('pointerdown',node,from);send('pointermove',node,[from[0],from[1]+12]);send('pointermove',node,to);send('pointerup',node,to);
 },[from,to]);await frame();};
 await touch(await middle('.board-row-title',0));await check(order,1,'터치로 줄을 끌면 그대로');
 await touch(await middle('.board-row-number',0));await check(swapped,2,'터치로 번호를 끌면 바꾸기');await undo('터치 되돌리기');
 await page.keyboard.press('Escape');
 // 경기 ID 입력 창: 끌기만 하면 불러올 점수판은 그대로이고 창도 닫히지 않는다.
 await page.keyboard.press('Digit7');await frame();
 await drag(await middle('.board-pick',0),await middle('.board-pick',1));await check(swapped,2,'경기 ID 입력 창에서 바꾸기');
 assert.ok(await page.locator('#fixture-overlay.open').count());
 await page.evaluate(()=>{closeOverlay();document.activeElement.blur();});await undo('경기 ID 입력 창에서 되돌리기');
 console.log('PASS board swap: stage, menu list and picker drags exchange two boards, cancel, undo');
}
/**
 * 점수판 추가, 선택, 삭제, 되돌리기(Iter 12 D-5b). 점수판 3개(990001, 990002, 수동)가 있는 화면에서 실제 마우스와 키보드로 조작한다.
 */
async function verifyBoardEditing(page,requests){
 page.on('dialog',dialog=>dialog.accept());
 const read=()=>page.evaluate(()=>({ids:boards.map(b=>b.id),fixtures:boards.map(b=>b.poll.cacheId),selected:selectedBoard().id,
  slots:boards.filter(b=>b.root.classList.contains('is-empty-slot')).map(b=>b.id),hidden:boards.filter(b=>b.root.hidden).map(b=>b.id),
  targets:boardEditing.targets().map(b=>b.id).sort(),marks:document.querySelectorAll('.board-mark').length,
  panel:document.querySelector('.page.active [data-events-panel]')?.dataset.evFixtureId,
  idOwner:boards.findIndex(b=>b.root.id==='boardStageInner'),
  repeatedIds:[...document.querySelectorAll('#boardStageWrap [id]')].map(n=>n.id).filter((id,i,all)=>all.indexOf(id)!==i)}));
 const center=(index,part)=>page.evaluate(([index,part])=>{const r=boardPartIn(boards[index].root,part).getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2];},[index,part]);
 const click=async(index,part)=>page.mouse.click(...await center(index,part));
 const frame=()=>pageDelay(page,60);
 await page.bringToFront();await page.keyboard.press('Alt+1');await frame();
 let now=await read();
 assert.deepEqual([now.ids,now.fixtures,now.selected,now.panel],[[1,2,3],['990001','990002',null],1,'990001']);

 // 선택되지 않은 점수판의 클릭은 선택만 하고, 선택된 뒤에는 그 점수판의 편집창이 열린다.
 const menuOpen=()=>page.locator('#scoreboardTeamEditMenu').isVisible();
 await click(1,'homeName');await frame();now=await read();
 assert.deepEqual([now.selected,now.panel,await menuOpen()],[2,'990002',false]);
 await click(1,'homeName');await frame();assert.ok(await menuOpen());await page.keyboard.press('Escape');
 await page.mouse.dblclick(...await center(1,'clock'));
 await page.evaluate(()=>{const {root}=boards[1];boardPartIn(root,'ceMin').value=33;boardPartIn(root,'ceSec').value=0;});
 await page.keyboard.press('Enter');
 const minutes=await page.evaluate(()=>boards.map(b=>Math.floor(b.state.seconds/60)));
 assert.ok(minutes[1]===33&&minutes[0]!==33,`시계 편집은 그 점수판에만 적용된다 ${minutes}`);
 // 시작/정지 버튼은 선택하지 않은 점수판에서도 바로 동작하고, 이어서 누른 Space는 선택된 점수판에 적용된다.
 const clocks=()=>page.evaluate(()=>[selectedBoard().id,boards[0].state.running,boards[0].state.seconds,boards[1].state.running]);
 const press=async part=>{await page.mouse.move(...await center(0,'clock'));await click(0,part);};
 await page.evaluate(()=>withBoard(boards[0],()=>{setClockSeconds(2790);render();}));
 await press('clockToggle');assert.deepEqual((await clocks()).filter((_,i)=>i!==2),[2,true,true]);
 await press('clockStop');assert.deepEqual(await clocks(),[2,false,2700,true]);
 await page.keyboard.press('Space');assert.deepEqual(await clocks(),[2,false,2700,false]);
 await page.keyboard.press('Space');

 // 2번을 보는 동안 1번의 숨긴 추가시간을 켜고 수정해도 선택과 경기 패널은 그대로 유지한다.
 await page.evaluate(()=>{setManualExtra(3);withBoard(boards[0],()=>setManualExtra(0));});
 const extras=()=>page.evaluate(()=>[selectedBoard().id,...boards.slice(0,2).map(b=>b.state.extra)]);
 const extraInput=page.locator('#extraEditor input');
 await click(0,'extra');
 assert.deepEqual(await extras(),[2,1,3]);
 assert.equal(await extraInput.evaluate(input=>boardOfNode(input).id),1);
 await extraInput.fill('6');await page.keyboard.press('Enter');
 assert.deepEqual(await extras(),[2,6,3]);
 await page.mouse.dblclick(...await center(0,'extra'));
 assert.equal(await extraInput.inputValue(),'6');
 await extraInput.fill('0');await page.locator('#extraEditor button').click();
 assert.deepEqual(await extras(),[2,0,3]);
 assert.deepEqual(await page.evaluate(()=>[boards[0].state.extraShown,boards[0].state.extraManualOverride]),[false,true]);
 assert.equal((await read()).panel,'990002');

 // 새로고침 버튼은 선택된 점수판의 경기만 조회하고, 대기 시간도 점수판마다 따로 센다.
 const refreshBusy=()=>page.evaluate(()=>[...document.querySelectorAll('.lp-force-refresh-btn:not(.board-row-refresh)')].some(button=>button.disabled));
 await page.keyboard.press('Alt+1');requests.length=0;await page.evaluate(()=>forceRefreshCurrentFixture());
 const busy=[await refreshBusy()];await page.keyboard.press('Alt+2');busy.push(await refreshBusy());await page.keyboard.press('Alt+1');busy.push(await refreshBusy());
 assert.deepEqual([busy,requests.map(url=>String(url).match(/\d{6}/)?.[0])],[[true,false,true],['990001']]);
 await page.keyboard.press('Alt+2');

 // 함께 선택하면 단축키가 모두에 적용되고, 시계는 선택된 점수판을 기준으로 같은 상태가 된다.
 await page.keyboard.down('Control');await click(0,'homeName');await page.keyboard.up('Control');
 assert.deepEqual((await read()).targets,[1,2]);
 const running=()=>page.evaluate(()=>boards.map(b=>b.state.running));
 const before=(await running())[0];await page.keyboard.press('Space');
 assert.deepEqual((await running()).slice(0,2),[!before,!before]);
 await page.keyboard.press('Escape');assert.deepEqual((await read()).targets,[1]);
 // 드래그한 영역에 걸친 점수판을 함께 선택한다.
 const from=await page.evaluate(()=>{const {left,bottom}=boardStageWrap.getBoundingClientRect();return [left+4,bottom-3];}),to=await center(1,'homeName');
 assert.equal(await page.evaluate(point=>boardEditing.boardAt(document.elementFromPoint(...point)),from),null);
 await page.mouse.move(...from);await page.mouse.down();await page.mouse.move(...to,{steps:5});await page.mouse.up();await frame();
 now=await read();assert.deepEqual([now.targets,await menuOpen()],[[1,2],false]);

 // 여러 개를 한 번에 지우고 한 번에 되돌린다. 번호는 다시 매기고 ID는 첫 점수판으로 옮긴다.
 requests.length=0;await page.keyboard.press('Backspace');await frame();now=await read();
 assert.deepEqual([now.ids,now.selected,now.idOwner,now.repeatedIds],[[1],1,0,[]]);
 assert.equal(await page.evaluate(()=>state.homeName),'수동 홈');
 assert.notEqual(now.panel,'990001','지운 경기를 패널에 남기지 않는다');
 await page.keyboard.press('Control+z');await page.waitForFunction(()=>document.querySelector('.page.active [data-events-panel]')?.dataset.evFixtureId==='990001');now=await read();
 assert.deepEqual([now.ids,now.fixtures,now.selected,now.panel,now.idOwner,now.repeatedIds],[[1,2,3],['990001','990002',null],1,'990001',0,[]]);
 assert.ok(await page.evaluate(()=>boards.slice(0,2).every(b=>b.poll.wake)),'되돌린 경기는 폴링을 다시 예약한다');
 assert.deepEqual(requests,[],'되돌리기는 경기를 다시 요청하지 않는다');

 await verifyBoardSwap(page,requests,read,center,menuOpen);
 // 다른 경기를 불러오던 중에 지웠다 되돌리면 원래 경기를 계속 조회하고, 늦게 온 응답은 버린다.
 await page.evaluate(()=>{const {poll}=boards[1];poll.fetchId='990009';window.staleSeq=poll.seq;boardEditing.remove([boards[1]]);boardEditing.undo();});await frame();
 assert.deepEqual(await page.evaluate(()=>[boards[1].poll.fetchId,boards[1].poll.seq!==staleSeq,!!boards[1].poll.wake]),['990002',true,true]);
 // 수동 모드의 입력값은 이름 표기 설정이나 이벤트 숨김을 바꿔도 경기 데이터로 덮지 않는다.
 assert.deepEqual(await page.evaluate(()=>{
  const board=boards[1],{homeName,homeScore}=board.state,teamName=getSetting('teamName');
  Object.assign(board.state,{manualMode:true,homeName:'직접 입력',homeScore:9});
  setSetting('teamName',teamName==='long'?'short':'long');fixtureReapplyEventHide();
  const kept=[board.state.homeName,board.state.homeScore];
  Object.assign(board.state,{manualMode:false,homeName,homeScore});setSetting('teamName',teamName);
  return kept;
 }),['직접 입력',9]);

 // (+)는 빈 자리를 하나만 만든다. 직전 경기 패널은 유지하고, 메뉴를 숨기면 자리와 편집 표시가 없어진다.
 // 새 점수판은 테마가 준비된 뒤 한 번에 들어온다. 그 전 모습의 크기로 스테이지가 커졌다 줄어들지 않는다.
 const heights=await page.evaluate(()=>new Promise(resolve=>{
  const seen=[],height=()=>Math.round(boardStageWrap.offsetHeight);seen.push(height());
  boardEditing.add();boardEditing.pickNumber(1);boardEditing.add();
  let calm=0;const tick=()=>{const now=height();if(now!==seen.at(-1))seen.push(now);calm=stagedBoards().length===4?calm+1:0;if(calm>20)resolve(seen);else requestAnimationFrame(tick);};
  requestAnimationFrame(tick);
 }));
 assert.ok(heights.length<=2,`스테이지 높이는 한 번만 바뀐다 ${heights}`);
 await frame();now=await read();
 assert.deepEqual([now.ids,now.selected,now.slots,now.panel,now.marks],[[1,2,3,4],4,[4],'990001',4]);
 await page.keyboard.press('KeyH');await frame();now=await read();
 assert.deepEqual([now.hidden,now.marks],[[4],0]);
 await page.keyboard.press('Backspace');assert.equal((await read()).ids.length,4,'메뉴를 숨긴 화면에서는 지우지 않는다');
 await page.keyboard.press('KeyH');await frame();now=await read();assert.deepEqual([now.hidden,now.marks],[[],4]);
 await page.getByRole('button',{name:'수동 입력',exact:true}).click();await frame();
 assert.deepEqual([(await read()).slots,await page.evaluate(()=>[selectedBoard().id,state.manualMode,document.getElementById('sidebarManualMirror').checked])],[[],[4,true,true]]);

 // 모두 지우면 빈 점수판 하나가 남고, 되돌리면 4개가 돌아온다.
 await page.keyboard.down('Control');for(const index of [0,1,2])await click(index,'homeName');await page.keyboard.up('Control');
 await page.keyboard.press('Backspace');await frame();now=await read();
 assert.deepEqual([now.ids,now.fixtures,now.slots,now.idOwner,now.repeatedIds],[[1],[null],[],0,[]]);
 await page.keyboard.press('Control+z');await frame();now=await read();
 assert.deepEqual([now.ids,now.fixtures,now.selected,now.repeatedIds],[[1,2,3,4],['990001','990002',null,null],3,[]]);

 // 메뉴 목록: 줄을 누르면 선택, Ctrl+클릭은 함께 선택, X는 그 점수판만 지운다. 하나만 남으면 목록과 고르기 줄을 숨긴다.
 const row=(index,name)=>page.locator('.board-row').nth(index).locator(name);
 await page.locator('#tabsBar').click();await row(1,'.board-row-main').click();await frame();
 assert.deepEqual([(await read()).selected,await page.locator('#selected-fixture-id').textContent(),await page.locator('.board-row.is-selected').count()],[2,'990002',1]);
 // 긴 풀네임은 말줄임 없이 다 보이고, 삭제 버튼이 나타나도 이름이 밀리거나 점수를 가리지 않는다.
 const teamNames=await page.evaluate(()=>{const {state}=boards[1],saved=[state.homeName,state.awayName];[state.homeName,state.awayName]=['맨체스터 유나이티드','브라이튼 앤 호브 알비온'];syncBoardList();return saved;});
 await frame();
 const nameRow=()=>page.evaluate(()=>{
  const row=document.querySelectorAll('.board-row')[1],rect=node=>node.getBoundingClientRect().toJSON(),teams=[...row.querySelectorAll('.board-row-team')];
  const remove=rect(row.querySelector('.board-row-remove')),text=[...teams,...row.querySelectorAll('.board-row-score span')].map(node=>{const range=document.createRange();range.selectNodeContents(node);return rect(range);}).filter(box=>box.width);
  return {names:teams.map(node=>node.textContent),clipped:teams.some(node=>node.scrollWidth>node.clientWidth),boxes:teams.map(rect),
   covered:text.some(box=>box.right>remove.left+3&&box.left<remove.right&&box.bottom>remove.top&&box.top<remove.bottom-6)};});
 await page.mouse.move(900,500);const idleRow=await nameRow();await row(1,'.board-row-main').hover();
 assert.deepEqual([idleRow.names,idleRow.clipped,idleRow.covered],[['맨체스터 유나이티드','브라이튼 앤 호브 알비온'],false,false]);
 assert.deepEqual(await nameRow(),idleRow);
 await page.evaluate(names=>{[boards[1].state.homeName,boards[1].state.awayName]=names;syncBoardList();},teamNames);
 // 경기 ID 복사는 어느 줄에서든 되고 선택을 바꾸지 않는다.
 await page.evaluate(()=>{window.copied=[];navigator.clipboard.writeText=async text=>{copied.push(text);};});
 await row(0,'.fixture-id-copy').click();await row(1,'.fixture-copy-btn').click();
 assert.deepEqual([await page.evaluate(()=>copied),(await read()).selected],[['990001','990002'],2]);
 // 줄의 새로고침은 선택을 바꾸지 않고 그 경기만 조회하며 그 줄만 대기한다.
 await page.evaluate(()=>{boards.forEach(board=>{board.poll.refreshUntil=0;});syncForceRefreshButtons();});
 requests.length=0;await row(0,'.board-row-refresh').click();await frame();
 assert.deepEqual([(await read()).selected,requests.map(url=>String(url).match(/\d{6}/)?.[0]),await row(0,'.board-row-refresh').isDisabled(),await row(1,'.fixture-poll-refresh').isDisabled()],[2,['990001'],true,false]);
 // 일정 위젯이 다른 경기를 보여 주고 있어도 메뉴에는 그 점수판에 불러온 경기 ID가 남는다.
 await page.evaluate(()=>setFixtureId('990009',{persist:false}));
 assert.equal(await page.locator('#selected-fixture-id').textContent(),'990002');
 // 일정 탭의 선택 경기 칸은 일정에서 고른 경기가 없을 때만 숨는다.
 assert.deepEqual(await page.evaluate(()=>[null,'990009'].map(id=>{setFixtureId(id,{persist:false});return [...document.querySelectorAll('[data-fixture-inline-wrap]')].map(wrap=>wrap.style.display!=='none');})),[[true,false],[true,true]]);
 // 목록을 다시 만들어 버튼 수가 달라져도 키보드 초점은 같은 점수판의 같은 버튼에 남는다.
 assert.deepEqual(await page.evaluate(()=>{
  const button=boardList.children[1].querySelector('.board-row-remove'),{cacheId}=boards[0].poll;button.focus();
  boards[0].poll.cacheId=null;syncBoardList();
  const active=document.activeElement,kept=[active!==button,active.className,[...boardList.children].indexOf(active.closest('.board-row'))];
  boards[0].poll.cacheId=cacheId;syncBoardList();return kept;
 }),[true,'board-row-remove',1]);
 await page.evaluate(()=>setFixtureId('990002',{persist:false}));
 // 새로고침 대기 숫자는 버튼 안에 들어가고, 버튼과 시각의 자리를 밀지 않는다.
 const refreshBoxes=await page.evaluate(()=>{const read=()=>['.fixture-poll-refresh','#fixture-poll-clock'].map(name=>{const {x,y,width,height}=document.querySelector(name).getBoundingClientRect();return [x,y,width,height];});const poll=selectedBoard().poll,before=poll.refreshUntil;poll.refreshUntil=0;syncForceRefreshButtons();const idle=read();poll.refreshUntil=Date.now()+5000;syncForceRefreshButtons();const waiting=read(),button=document.querySelector('.fixture-poll-refresh').getBoundingClientRect(),count=document.querySelector('.fixture-poll-refresh .lp-force-refresh-count').getBoundingClientRect();poll.refreshUntil=before;syncForceRefreshButtons();return {idle,waiting,inside:count.height>0&&count.top>=button.top&&count.bottom<=button.bottom&&Math.abs(count.top+count.bottom-button.top-button.bottom)<=2};});
 assert.deepEqual(refreshBoxes.waiting,refreshBoxes.idle);assert.ok(refreshBoxes.inside);
 // 일정 확인에서는 마우스를 올리지 않아도 선택된 점수판에만 테두리와 이름표가 보이고, 카메라 뷰에서는 숨는다.
 const borders=()=>page.evaluate(()=>['.is-selected',':not(.is-selected)'].flatMap(name=>{const mark=document.querySelector('.board-mark'+name);return [getComputedStyle(mark,'::before').opacity,getComputedStyle(mark.querySelector('.board-mark-tag')).opacity];}));
 await page.evaluate(()=>activatePage('schedule'));await frame();assert.deepEqual(await borders(),['1','1','0','0']);
 await page.evaluate(()=>activatePage('main-big'));await frame();assert.deepEqual(await borders(),['0','0','0','0']);
 // 번호 단축키로 고르면 마우스를 올리지 않아도 선택된 점수판의 테두리와 이름표가 잠깐 보였다 사라진다.
 await page.keyboard.press('Alt+Digit2');await frame();assert.deepEqual(await borders(),['1','1','0','0']);
 await page.waitForFunction(()=>getComputedStyle(document.querySelector('.board-mark.is-selected'),'::before').opacity==='0');
 // 마지막 조회 상태와 새로고침 버튼은 선택된 줄을 따라다니고, 점수판 하나에서는 원래 자리로 돌아온다.
 const strip=()=>page.evaluate(()=>{const wrap=document.getElementById('fixture-inline-wrap');const home=wrap.closest('.board-row');return [home?[...boardList.children].indexOf(home)+1:0,document.querySelectorAll('#fixture-inline-wrap').length];});
 assert.deepEqual(await strip(),[2,1]);
 // 같이보기에서도 같은 목록을 쓰고, (+)는 화면을 떠나지 않고 그 안의 일정 확인을 연다.
 await page.evaluate(()=>activatePage('watch'));assert.deepEqual(await strip(),[2,1]);
 await page.evaluate(()=>activatePage('main-big'));assert.deepEqual(await strip(),[2,1]);
 if(!await page.evaluate(()=>document.body.classList.contains('sidebar-open')))await page.locator('#tabsBar').click();
 await page.keyboard.down('Control');await row(0,'.board-row-main').click();await page.keyboard.up('Control');
 assert.deepEqual((await read()).targets,[1,2]);
 for(const index of [3,2]){await page.locator('.board-row').nth(index).hover();await row(index,'.board-row-remove').click();await frame();}
 assert.deepEqual((await read()).fixtures,['990001','990002']);
 // 메뉴의 (+)는 빈 점수판을 선택한 채 일정 확인으로 옮기고 메뉴를 닫는다.
 await page.locator('#boardAddBtn').click();await frame();now=await read();
 assert.deepEqual([now.ids.length,now.selected,...await page.evaluate(()=>[document.querySelector('.page.active').id,document.body.classList.contains('sidebar-open')])],[3,3,'page-schedule',false]);
 await page.keyboard.press('Backspace');await page.evaluate(()=>activatePage('main-big'));await frame();assert.equal((await read()).ids.length,2);

 // 경기 ID 입력 창: 고른 점수판에 불러오고, 새 점수판 추가 칸은 빈 자리를 만들어 고른다.
 await page.keyboard.press('Digit7');await page.locator('.board-pick').nth(0).click();
 assert.equal((await read()).selected,1);
 await page.locator('.board-pick.is-add').click();await frame();now=await read();
 assert.deepEqual([now.selected,now.slots,await page.locator('.board-pick').count(),await page.locator('.board-pick.is-add').count(),now.repeatedIds],[3,[3],3,0,[]]);
 await page.waitForFunction(()=>stagedBoards().length===3);await page.locator('.board-pick').nth(1).click();
 await page.locator('#main-fixture-input').fill('990001');await page.keyboard.press('Enter');
 // 다른 점수판에 있는 경기는 다시 조회하지 않고 그 점수판을 선택한다.
 await page.waitForFunction(()=>selectedBoard().id===1);await frame();
 assert.deepEqual([(await read()).fixtures,await page.locator('.board-toast.is-visible').textContent()],[['990001','990002',null],'이미 1번 점수판에 있는 경기입니다.']);
 await verifyScheduleLoading(page,requests,read);
 // 전체 새로고침은 경기가 있는 점수판을 한꺼번에 조회하고, 수동/빈 점수판은 건너뛴다.
 await page.evaluate(()=>boards.forEach(board=>{board.poll.refreshUntil=0;}));requests.length=0;
 await page.evaluate(()=>document.querySelector('.board-refresh-all').click());
 await page.waitForFunction(()=>boards.filter(board=>board.poll.cacheId).every(board=>board.poll.last.status==='성공'));
 assert.deepEqual([[...requests].sort(),await page.locator('.board-refresh-all').isDisabled()],[['990001','990002'],true]);
 await page.evaluate(()=>{while(boards.length>1)removeBoard(boards.at(-1));});await frame();
 assert.deepEqual(await page.evaluate(()=>[boardList.hidden,boardPicker.hidden]),[true,true]);
 assert.deepEqual(await strip(),[0,1]);
 console.log('PASS board list and fixture picker: select, multi-select, remove, load into the picked board');
 console.log('PASS board editing: select-only clicks, per-board editors, multi-select shortcuts, delete/undo, empty slots hidden with menus');
}
