const { pageDelay } = require('../helpers');
const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');const {chromium}=require('playwright');
const root=path.resolve(__dirname,'../..');
(async()=>{const browser=await chromium.launch({headless:true});try{
const page=await browser.newPage({viewport:{width:1280,height:720}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin!=='http://localhost')return route.abort();const f=path.join(root,u.pathname==='/'?'overlay_dashboard.html':decodeURIComponent(u.pathname));if(!fs.existsSync(f)||fs.statSync(f).isDirectory())return route.fulfill({status:404,body:''});return route.fulfill({body:fs.readFileSync(f),contentType:{'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.ttf':'font/ttf','.woff':'font/woff'}[path.extname(f)]||'application/octet-stream'});});
await page.goto('http://localhost/');await page.addStyleTag({content:'* { transition: none !important; animation: none !important; }'});await page.evaluate(()=>document.fonts.ready);await pageDelay(page, 200);




// 글꼴은 css/core/fsm-fonts.css에서 한 번만 선언한다. 테마 CSS가 @font-face를 다시 선언하면 테마 교체마다 글꼴 객체가 새로 생겨 전환이 끊긴다.
const themeDir=path.join(root,'css/theme');assert.deepEqual(fs.readdirSync(themeDir).filter(f=>/^result_style_.*\.css$/.test(f)&&fs.readFileSync(path.join(themeDir,f),'utf8').includes('@font-face')),[]);
// 점수판마다 다른 테마를 띄울 수 있도록(Iter 12) 테마 CSS의 모든 선택자는 [data-fsm-theme] 범위 안에 있어야 하고,
// 점수판 안 요소는 ID 대신 :is(#id, [data-fsm-part="id"])로 가리켜야 ID가 없는 다른 점수판에도 같은 규칙이 걸린다.
{const splitTop=sel=>{const out=[];let depth=0,cur='';for(const ch of sel){if(ch==='('||ch==='[')depth++;if(ch===')'||ch===']')depth--;if(ch===','&&!depth){out.push(cur);cur='';}else cur+=ch;}out.push(cur);return out.map(s=>s.trim()).filter(Boolean);};
const partIds=[...fs.readFileSync(path.join(root,'overlay_dashboard.html'),'utf8').matchAll(/data-fsm-part="([^"]+)"/g)].map(m=>m[1]);
const bad=[];for(const f of fs.readdirSync(themeDir).filter(f=>f.endsWith('.css'))){const css=fs.readFileSync(path.join(themeDir,f),'utf8').replace(/\/\*[\s\S]*?\*\//g,'').replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g,'');
for(const m of css.matchAll(/([^{};]+)\{/g)){const sel=m[1].trim();if(!sel||sel.startsWith('@'))continue;for(const part of splitTop(sel)){if(!part.includes('data-fsm-theme'))bad.push(`${f}: ${part}`);const bare=part.replace(/:is\(#[\w-]+,\s*\[data-fsm-part="[\w-]+"\]\)/g,'');for(const id of partIds)if(new RegExp(`#${id}(?![\\w-])`).test(bare))bad.push(`${f}: #${id} in ${part}`);}}}
assert.deepEqual(bad.slice(0,10),[],'theme selectors are scoped per board theme');}
await page.evaluate(()=>{state.fsmTheme='auto';autoApplyTemplateByLeagueId(39,null);});await page.waitForFunction(()=>!pendingThemeLink&&_currentTheme==='pl');
let resolveRequest;let requested=new Promise(resolve=>resolveRequest=resolve);await page.route('**/result_style_RPL.css',route=>resolveRequest(route));
await page.evaluate(()=>{autoApplyTemplateByLeagueId(235,null);fsmBoardRender();});let held=await requested;
assert.equal(await page.evaluate(()=>_currentTheme),'pl');assert.equal(await page.locator('#board').getAttribute('data-fsm-theme'),'pl');
await held.abort();await page.waitForFunction(()=>!pendingThemeLink);assert.equal(await page.evaluate(()=>_currentTheme),'pl');assert((await page.locator('#fsm-theme-link').getAttribute('href')).endsWith('result_style_EPL.css'));
requested=new Promise(resolve=>resolveRequest=resolve);await page.evaluate(()=>applyTheme('rpl',null));held=await requested;await page.evaluate(()=>applyTheme('pl',null));assert.equal(await page.evaluate(()=>_currentTheme),'pl');await held.abort();await page.unroute('**/result_style_RPL.css');
await page.evaluate(()=>{state.leagueId=39;state.leagueLogoUrl=null;syncScoreboardStateFromStorage(JSON.stringify({...state,leagueId:235,leagueLogoUrl:'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"/>'}));});await page.waitForFunction(()=>!pendingThemeLink&&_currentTheme==='rpl');assert.equal(await page.evaluate(()=>state.leagueId),235);
const newLogo='data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="50"/>';
await page.evaluate(logo=>syncScoreboardStateFromStorage(JSON.stringify({...state,leagueLogoUrl:logo})),newLogo);
assert.equal(await page.locator('.epl-lion').getAttribute('src'),'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/RPL.svg');assert.equal(await page.evaluate(()=>_currentTheme),'rpl');
// 직접 로고를 바꾼 뒤 저장소 갱신이 지정 로고 우선순위를 다시 적용하는지 확인한다.
await page.evaluate(logo=>applyTheme('rpl',logo),newLogo);
assert.equal(await page.locator('.epl-lion').getAttribute('src'),newLogo);
const changedLogo='data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="70"/>';
await page.evaluate(logo=>syncScoreboardStateFromStorage(JSON.stringify({...state,leagueLogoUrl:logo})),changedLogo);
assert.equal(await page.locator('.epl-lion').getAttribute('src'),'https://bgh1234554.github.io/football-obs-logo-cdn/leagues/RPL.svg');assert.equal(await page.evaluate(()=>_currentTheme),'rpl');// 이미 로드한 글꼴을 쓰는 테마로 바꿀 때 글꼴을 다시 로딩(loadingdone -> 점수판 재렌더)하지 않는다.
const fontReloads=await page.evaluate(async()=>{let n=0;const count=()=>n++;document.fonts.addEventListener('loadingdone',count);for(const t of ['pl','rpl','pl']){applyTheme(t,null);await new Promise(r=>{const w=()=>pendingThemeLink?requestAnimationFrame(w):setTimeout(r,300);w();});}document.fonts.removeEventListener('loadingdone',count);return n;});
assert.equal(fontReloads,0,'theme switches reuse the shared font faces');assert.deepEqual(errors,[]);
// 테마 CSS가 준비돼도 무거운 프레임이 이어지는 동안에는 교체하지 않고, 프레임이 가벼워지면 교체한다(fsm-board.js whenBoardFramesSettle).
// 계속 바쁘더라도 600ms 안에는 교체한다. 경기 로딩 직후 작업과 전환 애니메이션이 겹쳐 끊기던 문제(2026-10-17).
{const busy=await page.evaluate(async()=>{const block=ms=>{const end=performance.now()+ms;while(performance.now()<end);};
const run=async(frames)=>{let n=0;const heavy=()=>{block(80);if(++n<frames)requestAnimationFrame(heavy);};requestAnimationFrame(heavy);const t=performance.now();applyTheme(_currentTheme==='pl'?'rpl':'pl',null);
let appliedDuringBusy=false;await new Promise(r=>{const w=()=>{if(!pendingThemeLink){r();return;}requestAnimationFrame(w);};w();});const waited=performance.now()-t;appliedDuringBusy=n<frames;return {waited,appliedDuringBusy};};
const short=await run(4);await new Promise(r=>setTimeout(r,300));const long=await run(40);await new Promise(r=>setTimeout(r,3000));return {short,long};});
assert.equal(busy.short.appliedDuringBusy,false,`swap waits for heavy frames to pass ${JSON.stringify(busy)}`);
assert(busy.long.appliedDuringBusy&&busy.long.waited<1000,`swap is not delayed beyond the cap while busy ${JSON.stringify(busy)}`);}
console.log('PASS theme swap waits for heavy frames, capped');
// CSS 글꼴 목록만 검사하면 Á 한 글자만 시스템 폰트로 그려지는 문제를 놓친다.
// Chromium이 실제 글리프를 그릴 때 쓴 글꼴을 팀별로 확인한다.
await page.evaluate(() => applyTheme('cdr', null));
await page.waitForFunction(() => !pendingThemeLink && _currentTheme === 'cdr');
const cdp = await page.context().newCDPSession(page);
await cdp.send('DOM.enable');
await cdp.send('CSS.enable');
const { root: doc } = await cdp.send('DOM.getDocument');
async function renderedFonts(selector) {
  const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: doc.nodeId, selector });
  const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
  return fonts.filter(font => font.glyphCount).map(font => font.familyName);
}
for (const [home, away] of [['Real Ávila', '레알 마드리드'], ['Real Avila', 'Real A\u0301vila']]) {
  await page.evaluate(async ([left, right]) => {
    state.homeName = left;
    state.awayName = right;
    fsmBoardRender();
    await document.fonts.ready;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  }, [home, away]);
  const left = await renderedFonts('#team-text-left');
  const right = await renderedFonts('#team-text-right');
  assert.deepEqual(home.includes('Á') ? left : right, ['Ubuntu derivative Scoreline']);
  assert.match((home.includes('Á') ? right : left).join(), /Gmarket/i);
  assert(!(await renderedFonts('#homeScore')).some(name => name.startsWith('Ubuntu')));
}
await cdp.detach();
console.log('PASS whole team name uses Ubuntu only for unsupported letters');
// 배포 화면(localhost가 아닌 주소)은 한가할 때 모든 테마 CSS를 rel=prefetch로 미리 받아 두고 적용하지는 않는다(fsm-board.js prefetchThemeStylesheets).
// 목록은 applyTheme의 changeCSS 경로 전체와 같아야 하고, 로컬(localhost)은 미리 받지 않는다.
assert.equal(await page.locator('link[rel="prefetch"]').count(),0,'localhost skips theme prefetch');
{const themeFiles=[...new Set(fs.readFileSync(path.join(root,'js/core/fsm-board.js'),'utf8').match(/changeCSS\('(css\/theme\/[\w.-]+\.css)'/g).map(s=>s.slice(11,-1)))].sort();
themeFiles.forEach(f=>assert(fs.existsSync(path.join(root,f)),`theme file exists ${f}`));
const remote=await browser.newPage({viewport:{width:1280,height:720}});const remoteErrors=[];remote.on('pageerror',e=>remoteErrors.push(e.message));
await remote.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin!=='http://obs.test')return route.abort();const f=path.join(root,u.pathname==='/'?'overlay_dashboard.html':decodeURIComponent(u.pathname));if(!fs.existsSync(f)||fs.statSync(f).isDirectory())return route.fulfill({status:404,body:''});return route.fulfill({body:fs.readFileSync(f),contentType:{'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.woff2':'font/woff2'}[path.extname(f)]||'application/octet-stream'});});
await remote.goto('http://obs.test/');await remote.waitForFunction(()=>document.querySelectorAll('link[rel="prefetch"]').length>0,null,{timeout:15000});
const prefetched=await remote.evaluate(()=>{const theme=document.getElementById('fsm-theme-link').href;return {files:[...document.querySelectorAll('link[rel="prefetch"]')].map(l=>new URL(l.href).pathname.slice(1)).concat(new URL(theme).pathname.slice(1)).sort(),applied:[...document.querySelectorAll('link[rel="prefetch"]')].filter(l=>l.sheet).length,as:[...new Set([...document.querySelectorAll('link[rel="prefetch"]')].map(l=>l.as))]};});
assert.deepEqual(prefetched.files,themeFiles,'every theme stylesheet is prefetched once (current theme already loaded)');assert.equal(prefetched.applied,0,'prefetched stylesheets are not applied');assert.deepEqual(prefetched.as,['style']);
assert.deepEqual(remoteErrors,[]);await remote.close();}
// 기반 파일 관계는 @import 대신 FSM_THEME_CSS_BASES로 붙인다(Iter 12). 테마 CSS에 @import가 남아 있으면 다른 점수판의 테마 link 안 기반 규칙 사본이 덧씌운 규칙을 덮는다.
// 기반 파일의 :where() 목록은 그 파일을 쓰는 모든 테마 키(기반 관계를 따라가며)와 같아야 한다.
{const map=await page.evaluate(()=>({bases:FSM_THEME_CSS_BASES,files:Object.fromEntries(Object.keys(FSM_THEMES).map(t=>{let f=null;const orig=window.changeCSS;window.changeCSS=file=>{f=file;};try{applyTheme(t,null);}finally{window.changeCSS=orig;}return [t,f];}))}));
const users={};for(const [theme,file] of Object.entries(map.files)){let f=file&&file.split('/').pop();while(f){(users[f]||=new Set()).add(theme);f=map.bases[f];}}
assert(Object.keys(users).length>=60,`theme files resolved ${Object.keys(users).length}`);for(const f of fs.readdirSync(themeDir).filter(f=>f.endsWith('.css'))){const css=fs.readFileSync(path.join(themeDir,f),'utf8');assert(!/@import/.test(css),`${f} has no @import`);if(!users[f])continue;
const keys=new Set([...css.matchAll(/data-fsm-theme="([\w-]+)"/g)].map(m=>m[1]));for(const k of users[f])assert(keys.has(k),`${f} scope includes ${k}`);}}
// 한 테마가 실패해도 다른 점수판은 같은 기반 파일을 기다린다. 삭제 중 준비되면 되돌릴 때 적용한다.
{
 await page.evaluate(()=>applyTheme('pl',null));
 await page.waitForFunction(()=>!pendingThemeLink&&_currentTheme==='pl');
 const base='**/result_style_LIGUE1.css',failed='**/result_style_ALEAGUE.css';
 let hold;
 const pending=new Promise(resolve=>{hold=resolve;});
 await page.route(base,route=>hold(route));
 await page.route(failed,route=>route.abort());
 await page.evaluate(()=>{
  const second=addBoard(createBoardRoot());
  applyTheme('aleague',null);
  withBoard(second,()=>applyTheme('saudi',null));
 });
 const link=await pending;
 await page.waitForFunction(()=>!boards[0].theme.pendingLink);
 assert.equal(await page.evaluate(()=>_currentTheme),'pl');
 const ready=await page.evaluateHandle(()=>{
  const second=boards[1];
  const loaded=Promise.all(second.theme.pendingChain.map(url=>fsmThemeLinks.get(url).ready));
  boardEditing.remove([second]);
  return {loaded};
 });
 await link.fulfill({path:path.join(themeDir,'result_style_LIGUE1.css'),contentType:'text/css'});
 await ready.evaluate(async value=>{await value.loaded;});
 await page.evaluate(()=>boardEditing.undo());
 await page.waitForFunction(()=>boards[1]?.theme.current==='saudi'&&!boards[1].theme.pendingLink&&!boards[1].root.classList.contains('is-awaiting-theme'));
 await page.evaluate(()=>{const second=boards[1];removeBoard(second);releaseBoardTheme(second);});
 await page.unroute(base);
 await page.unroute(failed);
}
// 점수판 두 개가 같은 기반 파일(LIGUE1)을 쓰는 서로 다른 테마를 함께 띄워도 각 점수판은 혼자 그 테마일 때와 같은 스타일이다.
{const read=()=>page.evaluate(()=>{const pick=root=>['.scoreboard-main','[data-fsm-part="homeCard"]','[data-fsm-part="team-text-left"]','[data-fsm-part="homeScore"]','.score-div','[data-fsm-part="clock"]'].map(s=>{const c=getComputedStyle(root.querySelector(s));return [c.backgroundColor,c.backgroundImage,c.color,c.height,c.fontFamily,c.fontSize].join('|');});return boards.map(b=>pick(b.root));});
const settle=()=>page.waitForFunction(()=>boards.every(b=>!b.theme.pendingLink));
const alone={};for(const t of ['aleague','saudi','ligue1']){await page.evaluate(t=>applyTheme(t,null),t);await settle();alone[t]=(await read())[0];}
await page.evaluate(()=>{const root=document.getElementById('boardStageInner').cloneNode(true);root.removeAttribute('id');root.querySelectorAll('[id]').forEach(n=>n.removeAttribute('id'));root.style.position='absolute';root.style.top='300px';root.style.left='0';document.getElementById('boardStageWrap').append(root);boards.push(createBoardInstance(2,root,createBoardState()));});
for(const [a,b] of [['aleague','saudi'],['saudi','aleague'],['ligue1','saudi']]){await page.evaluate(([a,b])=>{applyTheme(a,null);withBoard(boards[1],()=>applyTheme(b,null));},[a,b]);await settle();await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
const [one,two]=await read();assert.deepEqual(one,alone[a],`board 1 ${a} unchanged next to ${b}`);assert.deepEqual(two,alone[b],`board 2 ${b} next to ${a}`);}
// 도형을 스크립트로 그리는 테마도 ID가 없는 점수판에서 1번 점수판과 같은 모양이다.
for(const theme of ['azerbaijan','russiancup','danish']){
 await page.evaluate(theme=>boards.forEach(board=>withBoard(board,()=>applyTheme(theme,null))),theme);await settle();
 await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 const drawn=await page.evaluate(()=>boards.map(({root})=>[...root.querySelectorAll('.team-color svg')].filter(svg=>svg.getClientRects().length).map(svg=>[...svg.querySelectorAll('path')].map(p=>p.getAttribute('d')))));
 assert(drawn[0].length>=2,theme);assert.deepEqual(drawn[1],drawn[0],`${theme}: 두 점수판의 도형이 같다`);
 assert(await page.evaluate(()=>{const ids=[...document.querySelectorAll('clipPath[id]')].map(n=>n.id);return new Set(ids).size===ids.length;}),`${theme}: clipPath ID는 겹치지 않는다`);
}
const shared=await page.evaluate(()=>{boards[0].state.boardScale=77;const r=[boards[1].state.boardScale,boards[1].state.colors.meta===boards[0].state.colors.meta];boards[0].state.colors.homeBg='#123456';r.push(boards[1].state.colors.homeBg!=='#123456');selectBoard(1);r.push(state===boards[1].state,el.homeName===boards[1].el.homeName);selectBoard(0);return r;});
assert.deepEqual(shared,[77,true,true,true,true],'shared settings, per-board colors and selection');
await page.evaluate(()=>{boards[1].root.remove();boards.pop();});console.log('PASS concurrent board themes share base stylesheets without overriding each other; shared settings and selection');}
console.log('PASS theme stylesheets prefetched on deployed hosts only, not applied');console.log('PASS committed theme survives loading/failure/cancel; theme switches reuse shared font faces; storage changes reapply registered logo priority');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
