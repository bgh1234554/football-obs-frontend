const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
let count=0, now=0, id=0, advanced=0;
const timers=new Map(), frames=new Map(), listeners=new Map();
const list={isConnected:true,scrollHeight:1300,clientHeight:300,scrollTop:0,
  querySelectorAll(selector){assert.equal(selector,'.ev-row[data-ev-key]'); return Array.from({length:count});},
  addEventListener(type,cb){listeners.set(type,cb);},removeEventListener(type){listeners.delete(type);}};
const settings={statsAutoSwipeSec:10,statCycleAuto:'on'};
const context=vm.createContext({console,performance:{now:()=>now},
  document:{addEventListener(){},querySelectorAll(){return [];},querySelector(selector){return selector === '.lp-stat-mode-choices' ? null : {querySelector:()=>list};}},
  getSetting:key=>settings[key],
  setTimeout:(cb,delay)=>{timers.set(++id,{cb,delay});return id;}, clearTimeout:id=>timers.delete(id),
  requestAnimationFrame:cb=>{frames.set(++id,cb);return id;},cancelAnimationFrame:id=>frames.delete(id),
});
context.window=context;
vm.runInContext(fs.readFileSync(path.join(__dirname,'../../js/panels/stat-cycle.js'),'utf8'),context);
const run=code=>vm.runInContext(code,context);
const originalAdvance=context.lpStatAutoAdvance;
run("_lpAutoCycleModes=()=>['events','stats']; lpStatAutoAdvance=()=>recordAdvance(); _lpStatCycle.mode='events';");
context.recordAdvance=()=>advanced++;
const frame=()=>{const [key,cb]=frames.entries().next().value; frames.delete(key); cb(now);};
const fire=key=>{const timer=timers.get(key);assert(timer);timers.delete(key);timer.cb();return timer.delay;};
// 행의 높이와 간격을 합쳐 온전히 보이는 행만 배정한다.
const groups=run('_lpMeasurePages([36,36,50,22,120].map(height=>({getBoundingClientRect:()=>({height})})),76,4)');
assert.deepEqual(Array.from(groups,g=>g.length),[2,2,1]);
run("_lpRenderPages=()=>{}; stPageIntervalMs=ms=>ms; stListBaselineItems=()=>5; stPageMaxStretch=()=>1.5; _lpPages.events.pages=[[1],[2],[3]].map(()=>[{classList:{contains:()=>false}}]);");
const index=()=>run('_lpPages.events.index');
const tick=()=>fire(run('_lpAuto.timer'));
run('_lpAutoStart()');
assert.equal(index(),0);
assert.equal(tick(),10000);assert.equal(index(),1);
tick();assert.equal(index(),2);
tick();assert.equal(advanced,1);
run('lpStatResumeAfterNewEventRendered()');
assert.equal(index(),0);
assert.equal(tick(),5000);assert.equal(index(),2);
tick();assert.equal(index(),1);
tick();assert.equal(index(),0);
tick();assert.equal(advanced,2);
// 최근·예정 경기에도 같은 대기/스크롤/끝 대기를 적용하고 두 페이지를 순서대로 넘긴다.
const showFixtures = context.lpStatShowTeamFixturesPage;
const selectedPages = [];
context.lpStatShowTeamFixturesPage = index => selectedPages.push(index);
run("_lpAutoClear(); _lpStatCycle.mode='fixtures'; _lpStatCycle.fixturesPage=0;");
now=0; advanced=0;
run("_lpStartListScroll(10000,'fixtures')"); frame(); frame();
assert.equal(list.scrollTop,0);
assert.equal(fire(run('_lpAuto.scrollTimer')),1000);
now=3250; frame(); assert.equal(list.scrollTop,500);
now=6500; frame(); assert.equal(list.scrollTop,1000);
assert.equal(selectedPages.length,0,'do not change page before the end hold');
assert.equal(fire(run('_lpAuto.scrollTimer')),2500);
assert.deepEqual(selectedPages,[1],'recent scroll completes before upcoming page');
run('_lpStatCycle.fixturesPage=1; _lpAdvanceAfterPanelScroll()');
assert.equal(advanced,1,'upcoming scroll completes before the next panel');
run("_lpAutoCycleModes=()=>['fixtures']; _lpAdvanceAfterPanelScroll()");
assert.deepEqual(selectedPages,[1,0],'a fixtures-only cycle returns to recent');
run("_lpAutoClear(); _lpStartListScroll(10000,'fixtures')"); frame(); frame();
listeners.get('wheel')(); assert.equal(frames.size,0,'manual fixture scrolling interrupts animation');
assert.equal(fire(run('_lpAuto.timer')),10000);
assert.deepEqual(selectedPages,[1,0,0],'manual interruption retains fixture page order');
run('_lpAutoClear()');
context.lpStatShowTeamFixturesPage=showFixtures;
// 실제 자동 전환 함수로 이전 패널 복귀를 검사한다.
context.lpStatAutoAdvance=originalAdvance;
run(" lpStatAvailableModes=()=>['stats','events','hth','fixtures']; _lpAutoCycleModes=()=>['stats','events','hth','fixtures']; _lpEnsureModeReadyUnlessAutoHandled=()=>{}; lpStatUpdateVisibility=()=>{};");
for (const mode of ['stats','hth','fixtures']) {
  run(`_lpStatCycle.mode='${mode}'; _lpStatCycle.fixturesPage=1;`);
  assert.equal(run('lpStatPrepareForNewEvent()'),true);
  assert.equal(run('_lpStatCycle.mode'),'events');
  run('lpStatAutoAdvance()');
  assert.equal(run('_lpStatCycle.mode'),mode,'returns to interrupted panel');
  assert.equal(run('_lpStatCycle.fixturesPage'),1,'preserves fixture page');
  assert.equal(run('_lpNewEventReturn'),null,'return consumed once');
}
run("_lpStatCycle.mode='hth'; lpStatPrepareForNewEvent(); lpStatCycleNext();");
assert.equal(run('_lpNewEventReturn'),null,'manual navigation cancels return');
console.log('PASS: camera page order, new event hold, fixture scroll and interrupted panel return.');

