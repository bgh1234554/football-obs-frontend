const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { openPage, serveApp, settle } = require('../helpers');
(async () => {
 const browser=await chromium.launch();
 try {
  const page=await openPage(browser,{viewport:{width:1920,height:1080}});
  const fixture=JSON.parse(fs.readFileSync(path.join(__dirname,'../fixtures/1637598-lineup.json'),'utf8'));
  fixture.matchInfo.homePrimaryColor='#224466'; fixture.matchInfo.homeNumberColor='#ffffff';
  fixture.matchInfo.awayPrimaryColor='#aa5533'; fixture.matchInfo.awayNumberColor='#eeeeee';
  const load=async id=>page.evaluate(async ({fixture,id})=>{
   fetchFixture=async requested=>{const data=structuredClone(fixture);data.matchInfo.fixtureId=String(requested);return data;};
   await fetchAndApplyFixtureData(id,{silent:true});clearPolling();
  },{fixture,id});
  const a=String(fixture.matchInfo.fixtureId), b=String(Number(a)+1);
  const colors=()=>page.evaluate(()=>Object.fromEntries(['homeBg','homeText','awayBg','awayText'].map(key=>[key,state.colors[key]])));
  const custom={homeBg:'#123456',homeText:'#fefefe',awayBg:'#654321',awayText:'#abcdef'};
  await load(a); await page.evaluate(colors=>commitThemeColors(colors),custom);
  await load(a); assert.deepEqual(await colors(),custom);
  await load(b); assert.notDeepEqual(await colors(),custom);
  await load(a); assert.deepEqual(await colors(),custom);
  await page.reload(); await load(a); assert.deepEqual(await colors(),custom);
  await page.evaluate(()=>resetFixtureTeamColors('home'));
  assert.equal((await colors()).homeBg,'#224466');assert.equal((await colors()).awayBg,custom.awayBg);
  await load(b);await load(a);
  assert.equal((await colors()).homeBg,'#224466');assert.equal((await colors()).awayBg,custom.awayBg);
  await page.evaluate(()=>resetFixtureTeamColors());
  await load(b);await load(a);
  assert.equal((await colors()).homeBg,'#224466');assert.equal((await colors()).awayBg,'#aa5533');
  await page.reload();await load(a);
  assert.equal((await colors()).homeBg,'#224466');
  // 직접 바꾼 색은 API 색이 그대로이거나 비면 유지하고, API 색이 달라진 팀만 새 색으로 바뀐다.
  await page.evaluate(colors=>commitThemeColors(colors),custom);
  fixture.matchInfo.awayPrimaryColor=null; fixture.matchInfo.awayNumberColor=null;
  await load(a); assert.deepEqual(await colors(),custom);
  fixture.matchInfo.awayPrimaryColor='#ddcc22'; fixture.matchInfo.awayNumberColor='#111111';
  await load(b); await page.reload(); await load(a);
  assert.deepEqual(await colors(),{...custom,awayBg:'#ddcc22',awayText:'#111111'});
  await page.evaluate(()=>commitThemeColors({awayBg:'#654321'}));
  await load(a); assert.equal((await colors()).awayBg,'#654321');
  fixture.matchInfo.homePrimaryColor='#118844'; fixture.matchInfo.awayPrimaryColor='#5533aa'; fixture.matchInfo.awayNumberColor='#ffffff';
  await load(a);
  assert.deepEqual(await colors(),{homeBg:'#118844',homeText:'#ffffff',awayBg:'#5533aa',awayText:'#ffffff'});
  // 색이 없던 경기도 직접 바꾼 뒤 API 색이 처음 들어오면 그 색을 쓴다.
  const late=String(Number(a)+3), api={...fixture.matchInfo};
  Object.assign(fixture.matchInfo,{homePrimaryColor:null,homeNumberColor:null,awayPrimaryColor:null,awayNumberColor:null});
  await load(late); await page.evaluate(colors=>commitThemeColors(colors),custom);
  await load(late); assert.deepEqual(await colors(),custom);
  Object.assign(fixture.matchInfo,api); await load(late);
  assert.equal((await colors()).homeBg,'#118844');
  // 둘 다 빨강(브렌트포드/포레스트, Delta E 약 22)이면 원정 대표색/등번호 색을 뒤집는다.
  fixture.matchInfo.homePrimaryColor='#e30613'; fixture.matchInfo.homeNumberColor='#ffffff';
  fixture.matchInfo.awayPrimaryColor='#c8102e'; fixture.matchInfo.awayNumberColor='#ffffff';
  await load(String(Number(a)+2));
  assert.deepEqual(await colors(),{homeBg:'#e30613',homeText:'#ffffff',awayBg:'#ffffff',awayText:'#c8102e'});
  // 초기화도 같은 기준으로 다시 뒤집고, 그 뒤 사용자가 맞바꾼 색은 유지한다.
  const swapped={homeBg:'#e30613',homeText:'#ffffff',awayBg:'#ffffff',awayText:'#c8102e'};
  await page.evaluate(()=>commitThemeColors({awayBg:'#c8102e',awayText:'#ffffff'}));
  await page.evaluate(()=>resetFixtureTeamColors('away')); assert.deepEqual(await colors(),swapped);
  await page.evaluate(()=>resetFixtureTeamColors()); assert.deepEqual(await colors(),swapped);
  await page.evaluate(()=>commitThemeColors({awayBg:'#c8102e',awayText:'#ffffff'}));
  await load(String(Number(a)+2)); assert.equal((await colors()).awayBg,'#c8102e');
  // 프리미어리그 팀명은 등번호 색을 쓰더라도 팀 칸 위에서 읽힌다.
  await page.evaluate(()=>applyTheme('pl',LEAGUE_THEME_MAP[39].logoUrl));
  await page.waitForFunction(()=>!pendingThemeLink);
  const nameContrast=await page.evaluate(()=>['left','right'].map(side=>{const cell=document.querySelector(`.fsm-board .teams-${side}`);
   return teamColorContrastRatio(cell.style.background||getComputedStyle(cell).backgroundColor,getComputedStyle(cell.querySelector('.team-name')).color);}));
  nameContrast.forEach(ratio=>assert(ratio>=3,`pl team name contrast ${ratio}`));
  // 검정과 흰색만 쓰는 팀은 지그재그도 섞은 회색이 아니라 등번호 색 그대로다.
  assert.deepEqual(await page.evaluate(()=>[plZigzagAccentColor('#000000','#ffffff'),plZigzagAccentColor('#ffffff','#000000')]),['#ffffff','#000000']);
  // 어둡게 섞으면 팀 칸에 묻히는 남색은 흰 등번호 색을 쓰고, 어둡게 해도 보이는 와인색은 대표색을 쓴다.
  assert.deepEqual(await page.evaluate(()=>['#101e37','#480024'].map(bg=>plZigzagAccentColor(bg,'#ffffff')==='#ffffff')),[true,false]);
  // 수동 모드에서 바꾼 색은 직전에 불러온 경기의 색으로 남지 않는다.
  const manual=String(Number(a)+4);
  await load(manual); const original=await colors();
  await page.evaluate(colors=>{state.manualMode=true;commitThemeColors(colors);state.manualMode=false;},custom);
  await load(manual); assert.deepEqual(await colors(),original);
  // 다른 경기를 보는 탭이 저장해도 색은 섞이지 않고, 공통 설정과 같은 경기에서 바꾼 색은 전달된다.
  const context=await browser.newContext({viewport:{width:1400,height:900}});
  await context.route('**/*',route=>serveApp(route));
  const open=async()=>{const tab=await context.newPage();await tab.goto('http://localhost/');await settle(tab);return tab;};
  const show=(tab,id,homeBg)=>tab.evaluate(async({fixture,id,homeBg})=>{
   fetchFixture=async requested=>{const data=structuredClone(fixture);Object.assign(data.matchInfo,{fixtureId:String(requested),homePrimaryColor:homeBg});return data;};
   await fetchAndApplyFixtureData(id,{silent:true});clearPolling();
  },{fixture,id,homeBg});
  const home=tab=>tab.evaluate(()=>state.colors.homeBg);
  const one=await open(), two=await open();
  await show(one,a,'#660099'); await show(two,b,'#118844');
  await one.evaluate(()=>{state.noteFontSize=27;persist();});
  await two.waitForFunction(()=>state.noteFontSize===27);
  assert.deepEqual([await home(one),await home(two)],['#660099','#118844']);
  await show(two,a,'#660099');
  await one.evaluate(()=>commitThemeColors({homeBg:'#123456'}));
  await two.waitForFunction(()=>state.colors.homeBg==='#123456');
  await two.close();
  // 테마 별도 창을 열어 둔 채 경기를 바꾸면, 그 창에서 고친 색은 새 경기에만 남는다.
  await one.evaluate(()=>resetFixtureTeamColors());
  const [popup]=await Promise.all([context.waitForEvent('page'),one.evaluate(()=>{window.Popout.open('theme',{});})]);
  await popup.waitForFunction(id=>typeof getLastFixtureId==='function'&&getLastFixtureId()===id,a);
  await show(one,b,'#118844');
  await popup.waitForFunction(id=>getLastFixtureId()===id&&state.colors.homeBg==='#118844',b);
  await popup.evaluate(()=>commitThemeColors({homeBg:'#abcdef'}));
  await one.waitForFunction(()=>state.colors.homeBg==='#abcdef');
  await show(one,b,'#118844'); assert.equal(await home(one),'#abcdef');
  await show(one,a,'#660099'); assert.equal(await home(one),'#660099');
  // 메인 창이 바뀐 것을 받기 전에 별도 창이 저장한 이전 경기의 색은 무시한다.
  await popup.evaluate(id=>{boards[0].poll.data.matchInfo.fixtureId=id;state.colors.homeBg='#010203';state.noteFontSize=31;persist();},b);
  await one.waitForFunction(()=>state.noteFontSize===31);
  assert.equal(await home(one),'#660099');
  await context.close();
  console.log('PASS fixture-scoped team colors: polling, A/B/A, reload, one-side and full reset, changed API colors, similar-color swap, readable pl names, manual mode, other tabs and popouts');
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
