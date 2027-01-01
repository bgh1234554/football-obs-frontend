  /** #RGB 또는 #RRGGBB 형식의 HEX 색상 문자열을 정규화. 유효하지 않으면 null 반환 */
  function normalizeHex(v){ if(!v) return null; v=String(v).trim(); if(/^#?[0-9a-fA-F]{3}$/.test(v)){ const h=v.replace('#',''); return '#'+h[0]+h[0]+h[1]+h[1]+h[2]+h[2]; } if(/^#?[0-9a-fA-F]{6}$/.test(v)) return '#'+v.replace('#','').toLowerCase(); return null; }

  /** 색상 선택·HEX·RGB를 동기화한다. 드래그와 확정은 화면별로 전달받은 함수가 처리한다. */
  function bindColorEditor(colorInput, key, {read, preview, commit, signal, gallery=false}){
    const colorId=colorInput.id;
    const hexInput=document.createElement('input'); hexInput.type='text'; hexInput.id=colorId+'Hex'; hexInput.placeholder='#RRGGBB'; hexInput.setAttribute('aria-label', `${colorInput.labels?.[0]?.textContent.trim() || ''} 색상 코드`.trim()); hexInput.value=read()||colorInput.value||'#000000';
    if(!gallery){
      hexInput.style.width='92px';hexInput.style.marginLeft='6px';
      hexInput.style.background='var(--ui-control-surface, #0b1220)'; hexInput.style.color='var(--ui-text, #e5e7eb)'; hexInput.style.border='1px solid rgba(var(--ui-ink-rgb, 255, 255, 255), .125)'; hexInput.style.borderRadius='10px'; hexInput.style.padding='4px 8px'; hexInput.style.height='36px';
    }
    colorInput.insertAdjacentElement('afterend', hexInput);
    const editor = document.createElement('span');
    editor.className = 'theme-color-editor';
    editor.dataset.themeColor = key;
    colorInput.before(editor);
    editor.append(colorInput, hexInput);
    hexInput.classList.add('sp-color-code');
    const rgb = document.createElement('div');
    rgb.className = 'sp-color-rgb';
    rgb.hidden = true;
    ['R', 'G', 'B'].forEach((name, index) => {
      const label = document.createElement('label');
      const input = document.createElement('input');
      Object.assign(input, { type: 'number', min: '0', max: '255', step: '1', inputMode: 'numeric' });
      input.dataset.colorChannel = index;
      input.setAttribute('aria-label', `${key} ${name}`);
      label.append(name, input);
      rgb.append(label);
    });
    const sync = (value = read()) => {
      value = normalizeHex(value) || '#000000';
      rgb.querySelectorAll('input').forEach((input, index) => {
        input.value = parseInt(value.slice(1 + index * 2, 3 + index * 2), 16);
      });
    };
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'sp-color-format-btn';
    if(!gallery)toggle.innerHTML = document.getElementById('settingsBgColorFormat').innerHTML;
    const updateToggle = () => {
      if(gallery)toggle.textContent=rgb.hidden?'RGB':'HEX';
      toggle.title = rgb.hidden ? 'RGB 입력으로 전환' : 'HEX 입력으로 전환';
      toggle.setAttribute('aria-label', toggle.title);
    };
    toggle.addEventListener('click', () => {
      rgb.hidden = !rgb.hidden;
      hexInput.hidden = !rgb.hidden;
      editor.classList.toggle('is-rgb', !rgb.hidden);
      sync();
      updateToggle();
      (rgb.hidden ? hexInput : rgb.querySelector('input')).focus();
    });
    /** 세 채널이 모두 유효할 때만 HEX로 변환해 저장해, 입력 중인 빈 칸은 색상에 반영하지 않는다. */
    const commitRgb = () => {
      const inputs = [...rgb.querySelectorAll('input')];
      if (inputs.some(input => input.value === '' || !input.validity.valid)) return false;
      commit('#' + inputs.map(input => Number(input.value).toString(16).padStart(2, '0')).join(''));
      return true;
    };
    rgb.querySelectorAll('input').forEach(input => {
      input.addEventListener('input', commitRgb);
      input.addEventListener('change', () => { if (!commitRgb()) sync(); });
    });
    colorInput.syncRgb = sync;
    if(!gallery)document.addEventListener('theme:colors-changed', () => {
      colorInput.value = hexInput.value = read();
      sync();
    }, signal ? { signal } : undefined);
    editor.append(rgb, toggle);
    sync();
    updateToggle();

    /** 드래그 중 가벼운 라이브 프리뷰 — CSS 변수와 hex 표시만 갱신. state/persist/render/dispatch 안 함. */
    const previewThemeColor = value => {
      preview(value);
      hexInput.value = value;
      sync(value);
    };

    /** 피커 닫힘/HEX 입력 확정 시 한 번만 실행되는 무거운 commit. */
    const commitThemeColor = (value, syncColorInput = false) => {
      commit(value, syncColorInput);
    };

    // input(드래그): 라이브 프리뷰만. change(피커 닫힘): 최종 commit.
    colorInput.addEventListener('input', e => previewThemeColor(e.target.value));
    colorInput.addEventListener('change', e => commitThemeColor(e.target.value));
    if(gallery)hexInput.addEventListener('keydown',e=>{if(e.key==='Enter')hexInput.blur()});

    // 16진수 색상 입력 직접 변경은 피커 드래그가 아니므로 즉시 commit. colorInput.value도 같이 동기화.
    hexInput.addEventListener('change', e => {
      const nv = normalizeHex(e.target.value);
      if (!nv) {
        hexInput.value = read();
        // 별도 창에는 알림이 없으므로 브라우저 경고창을 쓴다.
        const message = 'HEX 형식은 #RRGGBB 또는 #RGB입니다.';
        if (window.boardEditing) window.boardEditing.notify(message);
        else alert(message);
        return;
      }
      commitThemeColor(nv, true);
    });
    return value=>{colorInput.value=hexInput.value=value;sync(value)};
  }
