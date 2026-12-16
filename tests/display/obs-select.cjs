const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { openPage, settle } = require('../tactics/helpers');
(async () => {
 const browser = await chromium.launch();
 try {
  const page = await openPage(browser, {viewport:{width:1280,height:900}});
  const errors=[]; page.on('pageerror',e=>errors.push(e.message));
  await page.evaluate(()=>{openSettingsPopup();applySettingsTab('background');});
  const select=page.locator('[data-settings-select="greenscreenIntensity"]');
  const initialIntensity=await select.inputValue();
  const initialControlWidth=await select.evaluate(el=>el.getBoundingClientRect().width);
  const initialSwatchX=await page.locator('[data-chroma-intensity-preview]').evaluate(el=>el.getBoundingClientRect().x);
  assert.equal(await select.evaluate(el=>getComputedStyle(el).whiteSpace),'nowrap','안전도 선택 문구는 한 줄로 표시');
  for (const value of ['natural','moderate','strong']) {
    await select.selectOption(value);
    assert.equal(await select.evaluate(el=>el.getBoundingClientRect().width),initialControlWidth,
      '선택된 단계 문구가 달라도 컨트롤 폭을 최장 옵션에 고정');
    assert.equal(await page.locator('[data-chroma-intensity-preview]').evaluate(el=>el.getBoundingClientRect().x),initialSwatchX,
      '단계를 바꿔도 현재 색상 견본 위치 유지');
  }
  await select.selectOption(initialIntensity);
  await select.evaluate(el=>el.click());
  assert.equal(await page.locator('.obs-select-list').count(),0);
  await page.evaluate(()=>{window.obsstudio={};});
  await select.click();
  const list=page.locator('.obs-select-list');
  await list.waitFor({state:'visible'});
  assert.equal(await list.locator('[role="option"]').count(),await select.locator('option').count());
  await list.getByRole('option',{name:'2단계 - 어두운 시안',exact:true}).click();
  assert.equal(await select.inputValue(),'mild');
  assert.equal(await page.evaluate(()=>getSetting('greenscreenIntensity')),'mild');
  assert.equal(await list.isVisible(),false);
  await select.focus(); await select.press('Enter');
  await page.keyboard.press('End'); await page.keyboard.press('Enter');
  assert.equal(await select.inputValue(),'strong');
  await select.click(); await page.keyboard.press('Escape');
  assert.equal(await list.isVisible(),false);
  assert.equal(await select.inputValue(),'strong');
  await select.click();
  await page.screenshot({path:'screenshots/tests/obs-select.png'});
  const bounds=await list.boundingBox(); assert(bounds.y>=0 && bounds.y+bounds.height<=900);
  const keyColorEditor=page.locator('[data-color-editor="chromaKeyColor"]');
  assert(await keyColorEditor.locator('input[type="color"]').count(),'크로마키 기준색에 컬러 피커 제공');
  const keyColorHex=keyColorEditor.locator('[data-color-hex]');
  await keyColorHex.fill('#0011ee');
  await keyColorHex.dispatchEvent('change');
  assert.equal(await page.evaluate(()=>getSetting('chromaKeyColor')),'#0011ee');
  const customIntensity=await select.inputValue();
  const customControlWidth=await select.evaluate(el=>el.getBoundingClientRect().width);
  assert.equal(customControlWidth,initialControlWidth,'기준색이 바뀌어도 견본과 선택창 위치를 고정');
  assert.equal(await page.locator('[data-chroma-intensity-preview]').evaluate(el=>el.getBoundingClientRect().x),initialSwatchX);
  for (const value of ['natural','moderate','strong']) {
    await select.selectOption(value);
    assert.equal(await select.evaluate(el=>el.getBoundingClientRect().width),customControlWidth,
      '사용자 기준색에서도 선택된 단계에 따라 컨트롤 폭이 바뀌지 않음');
    assert.equal(await page.locator('[data-chroma-intensity-preview]').evaluate(el=>el.getBoundingClientRect().x),initialSwatchX,
      '사용자 기준색에서도 견본 위치 고정');
  }
  await select.selectOption(customIntensity);
  const colorFormat=keyColorEditor.locator('.sp-color-format-btn');
  await colorFormat.click();
  assert.deepEqual(await keyColorEditor.locator('[data-color-channel]').evaluateAll(nodes=>nodes.map(node=>Number(node.value))),
    [0,17,238],'RGB 입력은 현재 HEX 값과 동기화');
  await keyColorEditor.locator('[data-color-channel="2"]').fill('240');
  assert.equal(await page.evaluate(()=>getSetting('chromaKeyColor')),'#0011f0','RGB 변경을 기준색 설정에 저장');
  await colorFormat.click();
  await keyColorHex.fill('#0011ee');
  await keyColorHex.dispatchEvent('change');
  const selectedColorPreview=page.locator('[data-chroma-intensity-preview]');
  assert.equal(await selectedColorPreview.evaluate(node=>getComputedStyle(node).backgroundColor),
    await page.evaluate(()=>{const probe=document.createElement('span');probe.style.color=chromaReplacementPreviewColor('strong','#0011ee');document.body.append(probe);const value=getComputedStyle(probe).color;probe.remove();return value;}),
    '현재 선택한 단계의 견본을 안전도 행에 표시');
  await select.click();
  const blueOptions=page.locator('.obs-select-list [role="option"]');
  assert.deepEqual(await blueOptions.allTextContents(),[
    '1단계 (가장 위험)','2단계','3단계','4단계','5단계 (가장 안전)',
  ]);
  const swatches=await blueOptions.locator('.obs-select-swatch').evaluateAll(nodes=>nodes.map(node=>getComputedStyle(node).backgroundColor));
  assert.equal(swatches.length,5,'사용자 지정 기준색에서는 다섯 단계의 색상 견본을 표시');
  const firstMenuBounds=await page.locator('.obs-select-list').boundingBox();
  const swatchLefts=await blueOptions.locator('.obs-select-swatch').evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().left));
  assert(swatchLefts.every(left=>Math.abs(left-swatchLefts[0])<1),'모든 단계의 견본을 같은 위치에 정렬');
  const maxOptionWidth=await blueOptions.evaluateAll(nodes=>Math.max(...nodes.map(node=>{
    const label=node.querySelector('.obs-select-option-label');
    const style=getComputedStyle(node);
    return label.scrollWidth+14+parseFloat(style.columnGap)+parseFloat(style.paddingLeft)+parseFloat(style.paddingRight)+10;
  })));
  assert(firstMenuBounds.width>=maxOptionWidth,'목록 폭은 가장 긴 단계 문구와 견본 칸에 맞춰 확보');
  assert.deepEqual(swatches,await page.evaluate(()=>['natural','mild','moderate','purple','strong']
    .map(level=>{const probe=document.createElement('span');probe.style.backgroundColor=chromaReplacementPreviewColor(level,'#0011ee');document.body.append(probe);const value=getComputedStyle(probe).backgroundColor;probe.remove();return value;})));
  await blueOptions.first().click();
  assert.equal(await page.evaluate(()=>getSetting('greenscreenIntensity')),'natural');
  assert.equal(await selectedColorPreview.evaluate(node=>getComputedStyle(node).backgroundColor),
    await page.evaluate(()=>{const probe=document.createElement('span');probe.style.color=chromaReplacementPreviewColor('natural','#0011ee');document.body.append(probe);const value=getComputedStyle(probe).color;probe.remove();return value;}));
  await keyColorHex.fill('#f06a28');
  await keyColorHex.dispatchEvent('change');
  await select.click();
  const secondMenuBounds=await page.locator('.obs-select-list').boundingBox();
  assert.equal(secondMenuBounds.width,firstMenuBounds.width,'옵션 내용 기준 폭은 기준색이나 단계 선택에 따라 흔들리지 않음');
  await page.keyboard.press('Escape');
  await page.locator('[data-chroma-key-reset]').click();
  assert.equal(await page.evaluate(()=>getSetting('chromaKeyColor')),'#00ff00');
  assert.equal(await selectedColorPreview.evaluate(node=>getComputedStyle(node).backgroundColor),
    await page.evaluate(()=>{const probe=document.createElement('span');probe.style.color=chromaReplacementPreviewColor('natural','#00ff00');document.body.append(probe);const value=getComputedStyle(probe).color;probe.remove();return value;}));
  assert.deepEqual(await page.locator('[data-settings-select="greenscreenIntensity"] option').allTextContents(),
    ['1단계 - 어두운 초록 (가장 위험)','2단계 - 어두운 시안','3단계 - 파랑','4단계 - 보라','5단계 - 마젠타 (가장 안전)']);
  await select.click();
  assert.equal(await page.locator('.obs-select-swatch').count(),0,'기본 초록 기준은 기존 색 이름만 표시');
  await page.keyboard.press('Escape');
  await page.evaluate(()=>setSetting('greenscreenIntensity','strong'));
  await page.setViewportSize({width:760,height:900});
  // 뷰포트 변경에 따른 배율 갱신을 기다리고 두 요소의 중심을 같은 프레임에서 측정한다.
  await settle(page);
  const centerGap=await keyColorEditor.evaluate(editor=>{
    const center=element=>{const box=element.getBoundingClientRect(); return box.y+box.height/2;};
    return Math.abs(center(editor)-center(document.querySelector('[data-chroma-key-reset]')));
  });
  assert(centerGap<2,
    '기준색 편집기와 초기화 버튼이 한 줄에 배치됨');
  await page.locator('.sp-section-title:visible').first().click();
  assert.equal(await list.isVisible(),false);
  await page.reload();
  assert.equal(await page.evaluate(()=>getSetting('greenscreenIntensity')),'strong');
  assert.equal(await page.evaluate(()=>getSetting('chromaKeyColor')),'#00ff00');
  assert.deepEqual(await page.evaluate(() => {
      window.obsstudio = {};
      const descriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'showPopover');
      Object.defineProperty(HTMLElement.prototype, 'showPopover', { configurable: true, value: undefined });
      const input = document.createElement('select');
      input.innerHTML = '<option>Test</option>';
      document.body.append(input);
      try {
        return [['mousedown', MouseEvent, { button: 0 }], ['click', MouseEvent, {}], ['keydown', KeyboardEvent, { key: 'Enter' }]].map(([type, EventClass, options]) => input.dispatchEvent(new EventClass(type, { bubbles: true, cancelable: true, ...options })));
      } finally {
        input.remove();
        Object.defineProperty(HTMLElement.prototype, 'showPopover', descriptor);
      }
    }), [true, true, true], 'Missing Popover API preserves native input events');
  assert.deepEqual(errors,[]);
  console.log('PASS OBS-only select, options, mouse, keyboard, dismissal and persistence');
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

