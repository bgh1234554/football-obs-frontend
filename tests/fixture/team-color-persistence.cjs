const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { openPage } = require('../helpers');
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
  console.log('PASS fixture-scoped team colors: polling, A/B/A, reload, one-side and full reset, similar-color swap, readable pl names');
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
