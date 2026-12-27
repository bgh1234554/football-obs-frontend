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
 const frames=async()=>{for(let i=0;i<3;i++)await new Promise(requestAnimationFrame);};
 const make=(id,home,away)=>{const d=structuredClone(base);d.matchInfo={...d.matchInfo,fixtureId:id,status:'2H',elapsed:60,homeScore:home,awayScore:away};return d;};
 const panelId=()=>document.querySelector('.page.active [data-events-panel]')?.dataset.evFixtureId;
 // 1번 점수판 마크업을 복사해 ID만 뺀 서브 점수판(화면 밖). D-5 전까지는 점수판 추가 화면이 없다.
 const subRoot=document.getElementById('boardStageInner').cloneNode(true);
 subRoot.querySelectorAll('[id]').forEach(node=>node.removeAttribute('id'));subRoot.removeAttribute('id');
 Object.assign(subRoot.style,{position:'fixed',left:'-5000px',top:'0'});document.body.append(subRoot);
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
  return {subOnly,switched,lateApplied,back,clocks,gated,merged,gate};
 }finally{
  fetchFixture=original;window.alert=originalAlert;
  if(sub){cancelPollingWake(sub.poll);boards.splice(boards.indexOf(sub),1);}
  if(selectedBoard()!==boards[0])selectBoard(0);
  subRoot.remove();clearPolling();
 }
},fixture);
assert.ok(Object.entries(multi).every(([key,value])=>key==='gate'||value),JSON.stringify(multi));
console.log('PASS multiple boards: sub-board polling stays on its board, late responses keep their board, selection redraws panels without requests, shared clock, request spacing and merged alerts');
assert.deepEqual(errors,[]);console.log('PASS polling recovery, duplicate prevention, selection/manual/terminal/popout guards and stalled response body timeout');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
