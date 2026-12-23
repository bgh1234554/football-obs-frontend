require('../tactics/helpers');
const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');const {chromium}=require('playwright');
const root=path.resolve(__dirname,'../..');
(async()=>{const browser=await chromium.launch({headless:true});try{
const page=await browser.newPage({viewport:{width:1280,height:720}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin!=='http://localhost')return route.abort();const f=path.join(root,u.pathname==='/'?'overlay_dashboard.html':decodeURIComponent(u.pathname));if(!fs.existsSync(f)||fs.statSync(f).isDirectory())return route.fulfill({status:404,body:''});return route.fulfill({body:fs.readFileSync(f),contentType:{'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.ttf':'font/ttf','.woff':'font/woff'}[path.extname(f)]||'application/octet-stream'});});
await page.goto('http://localhost/');await page.addStyleTag({content:'* { transition: none !important; animation: none !important; }'});await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(200);
// 화면 이동 안내는 실제 사이드바 메뉴 이름을 그대로 사용한다.
const pageNames=await page.evaluate(()=>['main-big','main-small','theme','schedule','tactics','about'].map((page,index)=>({
 menu:document.querySelector(`[data-page="${page}"]`).firstChild.textContent.trim(),
 shortcut:shortcutActions.find(action=>action[0]==='page'+index)[2].replace(/ 화면$/,'')
})));
assert(pageNames.every(item=>item.menu===item.shortcut),JSON.stringify(pageNames));
// CSS 로드 후 실제 테마 적용이 늦어져도 단축키의 하단 알림은 적용 완료 후 표시한다.
await page.evaluate(()=>{
  const select=document.getElementById('fsmThemeSelect');select.value='pl';select.dispatchEvent(new Event('change'));
});
await page.waitForFunction(()=>!pendingThemeLink);
await page.evaluate(()=>{
  document.getElementById('copy-toast').classList.remove('show');
  window.savedThemeSettle=whenBoardFramesSettle;
  whenBoardFramesSettle=callback=>{window.releaseThemeSwap=callback;};
});
await page.keyboard.press('Shift+BracketRight');
await page.waitForFunction(()=>typeof window.releaseThemeSwap==='function');
assert.equal(await page.locator('#copy-toast').evaluate(node=>node.classList.contains('show')),false);
await page.evaluate(()=>{whenBoardFramesSettle=window.savedThemeSettle;window.releaseThemeSwap();});
await page.waitForFunction(()=>!pendingThemeLink&&document.getElementById('copy-toast').classList.contains('show'));
const themeNotice=()=>page.evaluate(()=>`점수판 변경: ${document.getElementById('fsmThemeSelect').selectedOptions[0].textContent}`);
assert.equal(await page.locator('#copy-toast').textContent(),await themeNotice());
for(const key of ['Shift+BracketLeft','Shift+BracketRight']){
  await page.locator('#copy-toast').evaluate(node=>node.classList.remove('show'));
  await page.keyboard.press(key);
  await page.waitForFunction(()=>!pendingThemeLink&&document.getElementById('copy-toast').classList.contains('show'));
  assert.equal(await page.locator('#copy-toast').textContent(),await themeNotice());
}
await page.keyboard.press('Shift+BracketRight');await page.keyboard.press('Shift+BracketRight');
await page.waitForFunction(()=>!pendingThemeLink);
assert.equal(await page.locator('#copy-toast').textContent(),await themeNotice());
// 둘러보기 단축키는 버튼과 같은 토글: 한 번 누르면 시작, 다시 누르면 멈추고 원래 점수판으로 돌아온다.
const themeBeforeTour=await page.evaluate(()=>_currentTheme);
assert.match(await page.locator('#themeTourShortcutHint').textContent(),/Shift \+ \\/);
await page.keyboard.press('Shift+Backslash');
await page.waitForFunction(()=>document.getElementById('fsmThemeTourBtn').getAttribute('aria-pressed')==='true');
await page.keyboard.press('Shift+Backslash');
await page.waitForFunction(()=>document.getElementById('fsmThemeTourBtn').getAttribute('aria-pressed')==='false');
await page.waitForFunction(()=>!pendingThemeLink);
assert.equal(await page.evaluate(()=>_currentTheme),themeBeforeTour);





await page.locator('#settingsGearBtn').evaluate(n=>n.click());await page.locator('[data-sp-tab="general"]').click();
await page.locator('#shortcutManageBtn').click();
assert(await page.locator('#shortcutSettings').isVisible());
assert.equal(await page.locator('.sc-key').count(),await page.evaluate(()=>shortcutActions.length));
assert.equal(await page.locator('.sc-key[aria-label^="같이보기:"]').count(),1);
const originalAction=await page.evaluate(()=>{const a=shortcutActions[0];const original=a.slice();a[1]='Clock Group';a[2]='Timer Action';renderShortcutSettings();return original;});
for(const query of ['  cLoCk GrOuP  ','tIMER aCTION','GROUPtimer']){
  await page.locator('#shortcutSearch').fill(query);
  assert.equal(await page.locator('.sc-key').count(),1);
}
await page.locator('#shortcutSearch').fill('Space');
assert.equal(await page.locator('.sc-key').count(),0);
await page.evaluate(original=>{shortcutActions[0].splice(0,4,...original.slice(0,4));document.getElementById('shortcutSearch').value='';renderShortcutSettings();},originalAction);
async function verifySearchHeight(){
  await page.waitForTimeout(150);
  const modal=page.locator('.sp-modal');const baseline=await modal.boundingBox();
  for(const query of ['점수','105:00','없는기능','']){
    await page.locator('#shortcutSearch').fill(query);
    const current=await modal.boundingBox();
    assert(Math.abs(current.height-baseline.height)<1,JSON.stringify({query,baseline,current}));
    assert(Math.abs(current.y-baseline.y)<1);
    if(query==='없는기능')assert.equal(await page.locator('.sc-key').count(),0);
  }
}
await verifySearchHeight();

await page.locator('.sc-key').first().click();await page.keyboard.press('r');
assert((await page.locator('.sc-status').textContent()).includes('이미'));
await page.keyboard.press('Escape');assert(await page.locator('#shortcutSettings').isVisible());
await page.locator('.sc-key').first().click();await page.keyboard.press('Control+k');
assert.equal(await page.locator('.sc-key').first().textContent(),'Ctrl + K');
await page.keyboard.press('Escape');assert(await page.locator('[data-sp-tab-section="general"]').isVisible());
await page.locator('#settingsCloseBtn').click();
const before=await page.evaluate(()=>state.running);await page.keyboard.press('Control+k');assert.equal(await page.evaluate(()=>state.running),!before);
await page.reload();await page.locator('#settingsGearBtn').evaluate(n=>n.click());await page.locator('#shortcutManageBtn').click();assert.equal(await page.locator('.sc-key').first().textContent(),'Ctrl + K');
await page.setViewportSize({width:390,height:844});
assert(await page.locator('#shortcutBackBtn').isVisible());
await verifySearchHeight();
const overflow=await page.locator('.sp-body').evaluate(n=>n.scrollWidth>n.clientWidth+1);assert.equal(overflow,false);
await page.screenshot({path:'screenshots/tests/shortcut-settings-mobile.png'});
await page.setViewportSize({width:1920,height:1080});await verifySearchHeight();await page.screenshot({path:'screenshots/tests/shortcut-settings-desktop.png'});
page.on('dialog',d=>d.accept());await page.locator('#shortcutResetBtn').click();assert.equal(await page.locator('.sc-key').first().textContent(),'Space');
await page.locator('#shortcutUndoBtn').click();assert.equal(await page.locator('.sc-key').first().textContent(),'Ctrl + K');
await page.locator('#shortcutBackBtn').click();assert(await page.locator('[data-sp-tab-section="general"]').isVisible());
assert.deepEqual(errors,[]);console.log('PASS shortcut navigation, conflict, capture, persistence, execution, reset and responsive layout');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
