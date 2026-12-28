// 설정 창의 OBS 전용 입력 컨트롤(색 선택기, 선택 목록)을 확인한다.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { openPage, settle } = require('../helpers');

/** OBS 전용 색 선택기: RGB/HSL/HEX, 실시간 반영, 드래그, 키보드, 바깥 클릭, 저장. */
async function colorPicker(browser) {
    const page = await openPage(browser, { viewport: { width: 1280, height: 900 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const clickColor = category => page.locator(`input[data-settings-color="${category}"]:not([data-watch-key])`).evaluate(el => el.click());
    await page.evaluate(() => { openSettingsPopup(); applySettingsTab('background'); });
    await clickColor('bgColor');
    assert.equal(await page.locator('#obsColorPicker').count(), 0, 'Normal browsers retain the native picker');
    await page.evaluate(() => { window.obsstudio = {}; });
    await clickColor('bgColor');
    const picker = page.locator('#obsColorPicker');
    await picker.waitFor({ state: 'visible' });
    await picker.locator('.obs-color-format').click();
    await picker.locator('.obs-color-format').click();
    await picker.locator('[data-picker-hex]').fill('#ff0000');
    assert.equal(await picker.locator('[data-picker-hue]').inputValue(), '360', 'Pure red opens at the right end like Chrome');
    await picker.locator('[data-picker-hue]').fill('60');
    await picker.locator('[data-picker-hue]').dispatchEvent('change');
    assert.equal(await page.evaluate(() => getSetting('bgColor')), '#ff00ff', 'The left side follows the reversed Chrome hue order');
    await picker.locator('[data-picker-hue]').fill('300');
    await picker.locator('[data-picker-hue]').dispatchEvent('change');
    assert.equal(await page.evaluate(() => getSetting('bgColor')), '#ffff00', 'The right side matches the painted hue spectrum');
    await picker.locator('.obs-color-format').click();
    await picker.locator('[data-picker-rgb="0"]').fill('255');
    await picker.locator('[data-picker-rgb="0"]').press('Tab');
    assert((await page.evaluate(() => getSetting('bgColor'))).startsWith('#ff'), JSON.stringify(await page.evaluate(() => ({value:getSetting('bgColor'), hex:document.querySelector('[data-picker-hex]').value, rgb:[...document.querySelectorAll('[data-picker-rgb]')].map(c=>c.value), active:document.activeElement.outerHTML}))));
    const format = picker.locator('.obs-color-format');
    await format.click();
    assert(await picker.locator('[data-picker-fields="hsl"]').isVisible());
    for (const [index, value] of [[0, '120'], [1, '100'], [2, '50']]) {
      await picker.locator(`[data-picker-hsl="${index}"]`).fill(value);
      await picker.locator(`[data-picker-hsl="${index}"]`).press('Tab');
    }
    assert.equal(await page.evaluate(() => getSetting('bgColor')), '#00ff00');
    await format.click();
    await picker.locator('[data-picker-hex]').fill('#123456');
    await picker.locator('[data-picker-hex]').press('Tab');
    assert.equal(await page.evaluate(() => getSetting('bgColor')), '#123456', 'HEX applies immediately');
    await picker.locator('[data-picker-hex]').fill('#invalid');
    await picker.locator('[data-picker-hex]').press('Tab');
    assert.equal(await page.evaluate(() => getSetting('bgColor')), '#123456');
    await picker.locator('[data-picker-hex]').press('Escape');
    assert.equal(await picker.isVisible(), false);
    assert.equal(await page.evaluate(() => getSetting('bgColor')), '#123456', 'Closing retains the selected color');
    await clickColor('bgColor');
    await picker.locator('[data-picker-hue]').fill('120');
    const plane = picker.locator('.obs-color-plane');
    const box = await plane.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * .8, box.y + box.height * .2, { steps: 4 });
    await page.mouse.up();
    assert.notEqual(await page.evaluate(() => getSetting('bgColor')), '#123456');
    await plane.focus();
    const beforeArrow = await page.evaluate(() => getSetting('bgColor'));
    await plane.press('ArrowDown');
    assert.notEqual(await page.evaluate(() => getSetting('bgColor')), beforeArrow);
    await plane.press('Escape');
    await page.evaluate(() => { closeSettingsPopup(); document.getElementById('inHomeBg').click(); });
    await picker.locator('[data-picker-hex]').fill('#654321');
    await picker.locator('[data-picker-hex]').press('Tab');
    assert.equal(await page.evaluate(() => state.colors.homeBg), '#654321');
    await picker.locator('[data-picker-hex]').press('Escape');
    await page.evaluate(() => {
      const chip = [...document.querySelectorAll('*')].find(el => typeof el.openColorEditor === 'function');
      chip.openColorEditor({ clientX: 40, clientY: 70 });
      document.querySelector('.team-color-dialog input[type="color"]').click();
    });
    assert.equal(await page.locator('.team-color-dialog').evaluate(el => el.matches(':popover-open')), true, 'The parent team popup stays open');
    await format.click();
    await picker.locator('[data-picker-rgb="0"]').fill('163');
    await picker.locator('[data-picker-rgb="1"]').fill('51');
    await picker.locator('[data-picker-rgb="2"]').fill('89');
    assert.equal(await page.evaluate(() => state.colors.homeBg), '#a33359', 'Quick team colors update while typing');
    const batch = await page.evaluate(async () => {
      const source = document.querySelector('.team-color-dialog input[type="color"]');
      const slider = document.querySelector('[data-picker-hue]');
      let inputs = 0, changes = 0;
      const onInput = () => inputs++;
      const onChange = () => changes++;
      source.addEventListener('input', onInput);
      source.addEventListener('change', onChange);
      try {
        for (let i = 0; i < 120; i++) {
          slider.value = i;
          slider.dispatchEvent(new Event('input', { bubbles: true }));
        }
        await new Promise(requestAnimationFrame);
        const preview = { inputs, changes, value: source.value, saved: state.colors.homeBg };
        slider.dispatchEvent(new Event('change', { bubbles: true }));
        slider.dispatchEvent(new Event('change', { bubbles: true }));
        return { preview, inputs, changes, value: source.value, saved: state.colors.homeBg };
      } finally {
        source.removeEventListener('input', onInput);
        source.removeEventListener('change', onChange);
      }
    });
    assert.equal(batch.preview.inputs, 1, 'A burst of drag events previews once per frame');
    assert.equal(batch.preview.changes, 0, 'Team previews do not persist or fully render');
    assert.notEqual(batch.preview.value, batch.preview.saved, 'The visible color previews before persistence');
    assert.equal(batch.changes, 1, 'Finishing the drag commits once without duplicate writes');
    assert.equal(batch.saved, batch.value, 'The final color is saved immediately');
    await picker.locator('[data-picker-rgb="0"]').press('Escape');
    assert.equal(await page.locator('.team-color-dialog').evaluate(el => el.matches(':popover-open')), true, 'Escape closes only the color picker');
    await page.evaluate(() => document.querySelector('.team-color-dialog').hidePopover());
    await page.evaluate(() => { openSettingsPopup(); applySettingsTab('background'); });
    await clickColor('bgColor');
    const settingsBatch = await page.evaluate(async () => {
      const input = document.querySelector('input[data-settings-color="bgColor"]:not([data-watch-key])');
      const slider = document.querySelector('[data-picker-hue]');
      let changes = 0;
      const count = () => changes++;
      input.addEventListener('change', count);
      try {
        for (let i = 0; i < 120; i++) {
          slider.value = i;
          slider.dispatchEvent(new Event('input', { bubbles: true }));
        }
        await new Promise(requestAnimationFrame);
        const previewChanges = changes;
        slider.value = 240;
        slider.dispatchEvent(new Event('input', { bubbles: true }));
        document.getElementById('obsColorPicker').hidePopover();
        return { previewChanges, changes, saved: getSetting('bgColor'), value: input.value };
      } finally { input.removeEventListener('change', count); }
    });
    assert.equal(settingsBatch.previewChanges, 0, 'Settings previews never dispatch change');
    assert.equal(settingsBatch.changes, 1, 'Closing commits the latest settings color once');
    assert.equal(settingsBatch.saved, settingsBatch.value);
    const previews = await page.evaluate(() => {
      const originalSave = saveSettings, originalRender = render, originalLayout = applyLayoutSettings;
      let saves = 0, renders = 0, layouts = 0, events = 0;
      const count = () => events++;
      const before = JSON.stringify(settingsState);
      const storage = localStorage.getItem(SETTINGS_STORAGE_KEY);
      const ratings = document.createElement('div');
      ratings.innerHTML = '<span class="dp-rating">7.5</span><span class="dp-node-rating">7.5</span><span class="dp-rating">8.5</span>';
      document.body.append(ratings);
      saveSettings = () => { saves++; return true; };
      render = () => { renders++; };
      applyLayoutSettings = () => { layouts++; };
      document.addEventListener('settings:change', count);
      try {
        const categories = [...new Set([...document.querySelectorAll('input[data-settings-color]')].map(input => input.dataset.settingsColor))];
        for (const category of categories) {
          const input = document.querySelector(`input[data-settings-color="${category}"]`);
          input.value = '#a33359';
          input.dispatchEvent(new Event('input', { bubbles: true }));
        }
        return {
          saves, renders, layouts, events, categories,
          unchanged: before === JSON.stringify(settingsState) && storage === localStorage.getItem(SETTINGS_STORAGE_KEY),
          rated: ratings.children[0].style.background,
          nodeRated: ratings.children[1].style.background,
          unrelated: ratings.children[2].style.background,
          panel: document.documentElement.style.getPropertyValue('--info-panel-rgb'),
          note: document.documentElement.style.getPropertyValue('--note-own-goal')
        };
      } finally {
        saveSettings = originalSave; render = originalRender; applyLayoutSettings = originalLayout;
        document.removeEventListener('settings:change', count); ratings.remove();
      }
    });
    assert.equal(previews.saves + previews.renders + previews.layouts + previews.events, 0, 'Every settings color previews without persistence, full render, layout or change broadcasts');
    assert(previews.unchanged, 'Preview leaves saved settings and localStorage unchanged');
    assert.equal(previews.rated, 'rgb(163, 51, 89)');
    assert.equal(previews.nodeRated, previews.rated);
    assert.equal(previews.unrelated, 'rgb(163, 51, 89)', 'Each rating category receives its own preview');
    assert(previews.panel.length > 0 && previews.note.length > 0);
    await clickColor('bgColor');
    await page.locator('#settingsBgPresetOpen').click();
    assert.equal(await picker.isVisible(), false, 'Clicking outside closes the picker');
    const saved = await page.evaluate(() => getSetting('bgColor'));
    await page.reload();
    assert.equal(await page.evaluate(() => getSetting('bgColor')), saved);
    assert.deepEqual(await page.evaluate(() => {
      window.obsstudio = {};
      const descriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'showPopover');
      Object.defineProperty(HTMLElement.prototype, 'showPopover', { configurable: true, value: undefined });
      const input = document.createElement('input');
      input.type = 'color';
      document.body.append(input);
      try {
        return [['click', MouseEvent, {}]].map(([type, EventClass, options]) => input.dispatchEvent(new EventClass(type, { bubbles: true, cancelable: true, ...options })));
      } finally {
        input.remove();
        Object.defineProperty(HTMLElement.prototype, 'showPopover', descriptor);
      }
    }), [true], 'Missing Popover API preserves native input events');
    assert.deepEqual(errors, []);
    console.log('PASS OBS-only picker, RGB/HSL/HEX, live selection, drag, keyboard, light dismiss and persistence');
}

/** OBS 전용 선택 목록: 옵션, 마우스, 키보드, 닫기, 저장. */
async function selectControl(browser) {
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
}

(async () => {
  const browser = await chromium.launch();
  try {
    await colorPicker(browser);
    await selectControl(browser);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
