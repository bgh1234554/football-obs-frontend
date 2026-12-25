/**
 * [공통 유틸: 표시값 정리·좌표 외 보조 계산·색상 비교]
 * DOM 조회·숫자/시간 포맷·파일 출력과 여러 모듈이 공유하는 누락값/색상 판정 함수를 제공한다.
 *
 * 값 처리 흐름:
 *  1. API/캐시 JSON의 문자열 누락 표기는 normalizeMissingValues로 실제 null에 맞춘다.
 *  2. 화면 문자열은 displayText 등 표시 함수에서 대체값을 선택한다. 실제 0/false는 누락과 구분한다.
 *  3. 정상 데이터는 재사용하고 값이 달라진 가지에만 복사본을 만들어 원본 변경을 피한다.
 *
 * 팀 색상의 유사도와 명도 대비는 공통 기준으로 제공하되 최종 보정 여부는 소비 모듈이 정한다.
 * 이 파일의 헬퍼가 개별 화면의 저장/폴링 정책을 대신하지 않도록 입력 해석과 정책 결정을 분리한다.
 */
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // [유틸리티 헬퍼] DOM 조회, 시간 포맷, 숫자 클램핑, 파일 다운로드 등 공통 유틸
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  /** id로 DOM 엘리먼트를 가져오는 단축 함수 */
  const $ = id => document.getElementById(id);
  /**
   * 화면에 표시할 단일 값. null/undefined와 공급자가 문자열로 보낸 누락 표기를
   * 비운다. 0과 false는 유효한 값이며, 'Null FC'처럼 이름 일부인 문자열은 보존한다.
   * 단위를 붙이거나 HTML을 이스케이프하기 전에 호출해야 'null분' 같은 조합도 막는다.
   */
  function displayText(value, fallback = '') {
    if (value == null || (typeof value === 'number' && !Number.isFinite(value))) return fallback;
    const text = String(value);
    return !text.trim() || /^(null|undefined|nan)$/i.test(text.trim()) ? fallback : text;
  }

  /**
   * API/캐시의 JSON에서 문자열 누락 표기를 실제 null로 통일한다. 그래야 이름
   * fallback이나 단위 표시가 값이 없는 것으로 판단한다. 원본 객체와 키는 바꾸지
   * 않으며, 값이 달라지는 가지에만 복사본을 만들어 정상 응답은 그대로 재사용한다.
   */
  function normalizeMissingValues(value) {
    if (typeof value === 'string') return /^(null|undefined|nan)$/i.test(value.trim()) ? null : value;
    if (!value || typeof value !== 'object') return value;
    if (!Array.isArray(value) && Object.prototype.toString.call(value) !== '[object Object]') return value;
    let result = value;
    for (const key of Object.keys(value)) {
      const normalized = normalizeMissingValues(value[key]);
      if (normalized === value[key]) continue;
      if (result === value) result = Array.isArray(value) ? [...value] : { ...value };
      result[key] = normalized;
    }
    return result;
  }
  // 점수판마다 값이 다른 CSS 변수(팀 컬러, 로고 위치/배율, 득점자 글자 크기). Iter 12 점수판 여러 개.
  // 지금 다루는 점수판의 root(1번은 #boardStageInner)에 쓰고, 선택된 점수판이면 :root에도 쓴다.
  // :root 값은 라인업 칩·전술판·패널처럼 선택된 점수판 색을 쓰는 곳이 읽는다.
  const BOARD_CSS_VARS = new Set([
    '--home-bg', '--home-text', '--away-bg', '--away-text',
    '--home-logo-x', '--home-logo-y', '--away-logo-x', '--away-logo-y', '--home-logo-scale', '--away-logo-scale',
    '--note-font-size-home', '--note-font-size-away',
  ]);
  /** CSS 커스텀 변수 값을 설정하는 단축 함수. 점수판별 변수는 지금 다루는 점수판 root에도 쓴다. */
  const setCSS = (k,v) => {
    if (BOARD_CSS_VARS.has(k) && typeof currentBoard === 'function') {
      const board = currentBoard();
      board?.root?.style.setProperty(k, v);
      if (board && board !== selectedBoard()) return;
    }
    document.documentElement.style.setProperty(k, v);
  };
  /** CSS 커스텀 변수 값을 읽어오는 함수 */
  function getCSS(name){ return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
  /** 초(sec)를 MM:SS 형식의 문자열로 변환 */
  function fmtClock(sec){ const m=Math.floor(sec/60),s=Math.floor(sec%60); return `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`; }
  /** 숫자 v를 [min, max] 범위로 클램프. 유효하지 않으면 fallback 반환 */
  function clampNum(v,min,max,fallback){ const n=Number(v); if(!Number.isFinite(n)) return fallback; return Math.min(max,Math.max(min,n)); }
  /** Blob을 파일로 다운로드시키는 헬퍼 */
  function downloadBlob(filename,blob){ const a=document.createElement('a'); const url=URL.createObjectURL(blob); a.href=url; a.download=filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url),0); }
  /** 문자열을 파일명으로 안전하게 변환 (특수문자 제거, 길이 제한) */
  function slugify(s){ const max_len=200; let name=(s??'').toString().trim(); name=name.replace(/[\u0000-\u001F\u007F]+/g,''); name=name.replace(/[\\/:*?"<>|]/g,''); name=name.replace(/^\.+/,'').replace(/\.+$/,'').replace(/\s+/g,' ').trim(); if(/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/i.test(name)) name='_'+name; if(!name) name='NoNameTemplate'; return name.slice(0,max_len); }
  /** "mm:ss" 또는 "mm" 형식의 문자열을 초 단위 숫자로 파싱 (형식 불일치 시 null 반환) */
  function parseStartTime(v){
    if(!v) return 0;
    v = String(v).trim();
    // 정확히 "숫자" 또는 "숫자:00~59" 형식만 허용 — "1abc", "1:2x", "1:02:03" 등은 null
    const m = /^(\d+)(?::([0-5]?\d))?$/.exec(v);
    if(!m) return null;
    const mm = parseInt(m[1], 10);
    const ss = m[2] !== undefined ? parseInt(m[2], 10) : 0;
    return Math.max(0, mm) * 60 + ss;
  }
  /** SPA 경로 진입에서도 about.md 같은 정적 파일을 항상 루트 기준으로 읽어오기 위한 helper */
  function appAssetPath(fileName){
    const clean = String(fileName || '').replace(/^\/+/, '');
    if(window.location.protocol === 'file:') return `./${clean}`;
    return `/${clean}`;
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // [크로마키 안전 색상 변환]
  // OBS에서 크로마키 사용 시, 화면 안의 기준색 계열이 함께 투명해지는 문제를 방지한다.
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  /**
   * "#RRGGBB"/"#RGB" 또는 "rgb(r,g,b)"/"rgba(r,g,b,a)" 문자열을 {r,g,b,a} 객체로 파싱.
   * 실패 시 null. a는 0~1, 미지정 시 1.
   */
  function parseAnyColor(input) {
    if (!input) return null;
    const s = String(input).trim();
    if (!s) return null;

    // 16진수 색상
    const hex = s.startsWith('#') ? s.slice(1) : (s.match(/^[0-9a-fA-F]{3,8}$/) ? s : null);
    if (hex) {
      if (hex.length === 3) return { r: parseInt(hex[0]+hex[0],16), g: parseInt(hex[1]+hex[1],16), b: parseInt(hex[2]+hex[2],16), a: 1 };
      if (hex.length === 6) return { r: parseInt(hex.slice(0,2),16), g: parseInt(hex.slice(2,4),16), b: parseInt(hex.slice(4,6),16), a: 1 };
      if (hex.length === 8) return { r: parseInt(hex.slice(0,2),16), g: parseInt(hex.slice(2,4),16), b: parseInt(hex.slice(4,6),16), a: parseInt(hex.slice(6,8),16)/255 };
    }

    // RGB 및 RGBA 색상
    const m = s.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/i);
    if (m) {
      return { r: +m[1], g: +m[2], b: +m[3], a: m[4] !== undefined ? +m[4] : 1 };
    }

    return null;
  }

  /** {r,g,b} → {h,s,l} (HSL). 색조 h:0~360, 채도 s/명도 l:0~1 */
  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h, s; const l = (max + min) / 2;
    if (max === min) { h = 0; s = 0; }
    else {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      switch (max) {
        case r: h = (g - b) / d + (g < b ? 6 : 0); break;
        case g: h = (b - r) / d + 2; break;
        case b: h = (r - g) / d + 4; break;
      }
      h *= 60;
    }
    return { h, s, l };
  }

  /** {h,s,l} → {r,g,b}. h:0~360, s/l:0~1, 결과 r/g/b: 0~255 */
  function hslToRgb(h, s, l) {
    h = ((h % 360) + 360) % 360;
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = l - c / 2;
    let r1, g1, b1;
    if (h < 60)        { r1 = c; g1 = x; b1 = 0; }
    else if (h < 120)  { r1 = x; g1 = c; b1 = 0; }
    else if (h < 180)  { r1 = 0; g1 = c; b1 = x; }
    else if (h < 240)  { r1 = 0; g1 = x; b1 = c; }
    else if (h < 300)  { r1 = x; g1 = 0; b1 = c; }
    else               { r1 = c; g1 = 0; b1 = x; }
    return {
      r: Math.round((r1 + m) * 255),
      g: Math.round((g1 + m) * 255),
      b: Math.round((b1 + m) * 255),
    };
  }

  /** {r,g,b} → "#rrggbb" 16진 문자열 */
  function rgbToHex(r, g, b) {
    const h = n => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
    return '#' + h(r) + h(g) + h(b);
  }
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // [팀 컬러 fallback]
  // /fixture 응답 색상이 비어 있을 때 쓰는 프런트 보정 흐름.
  // 1) 서버가 primary/number를 주면 그 값을 우선 사용한다.
  // 2) 둘 다 없으면 팀 로고를 canvas로 읽고, 비슷한 색을 먼저 부류로 묶는다.
  //    가장 큰 색 부류의 최빈 hex를 primary로, 다음 색 부류의 최빈 hex를 number로 쓴다.
  //    한 부류만 잡히면 primary와 더 멀리 대비되는 흰색/검은색을 number로 쓴다.
  //    단, 로고 CDN이 CORS를 허용하지 않으면 픽셀을 읽을 수 없으므로 실패 처리한다.
  // 3) 로고 추출도 실패하면 variables.css의 기본 홈/원정 팀 컬러로 돌아간다.
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  const TEAM_COLOR_CSS_DEFAULTS = Object.freeze({
    home: Object.freeze({ bg: '#1d4ed8', text: '#ffffff' }),
    away: Object.freeze({ bg: '#ef4444', text: '#ffffff' }),
  });
  // CIELAB Delta E 기준. 30 미만은 팀 배경끼리 비슷하다고 보고(2026-12-23 20 -> 30: 빨강끼리인
  // 브렌트포드-포레스트(22), 아스널-리버풀(29) 같은 조합도 원정 색을 뒤집도록),
  // 같은 팀의 primary-number는 45 이상 벌려 swap 이후에도 구분 여유를 남긴다.
  const TEAM_COLOR_SIMILAR_DELTA_E = 30;
  const TEAM_COLOR_DISTINCT_DELTA_E = 45;
  const TEAM_COLOR_MIN_TEXT_CONTRAST = 3;
  const LOGO_PALETTE_CACHE = new Map();

  function normalizeTeamColorHex(value) {
    const rgb = parseAnyColor(value);
    if (!rgb) return null;
    return rgbToHex(rgb.r, rgb.g, rgb.b);
  }

  function teamColorComplementHex(value) {
    const rgb = parseAnyColor(value);
    if (!rgb) return null;
    return rgbToHex(255 - rgb.r, 255 - rgb.g, 255 - rgb.b);
  }

  function teamColorRelativeLuminance(value) {
    const rgb = parseAnyColor(value);
    if (!rgb) return null;
    const channel = n => {
      const v = n / 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * channel(rgb.r) + 0.7152 * channel(rgb.g) + 0.0722 * channel(rgb.b);
  }

  function teamColorContrastRatio(a, b) {
    const l1 = teamColorRelativeLuminance(a);
    const l2 = teamColorRelativeLuminance(b);
    if (l1 === null || l2 === null) return 1;
    const light = Math.max(l1, l2);
    const dark = Math.min(l1, l2);
    return (light + 0.05) / (dark + 0.05);
  }

  function teamColorRgbDistance(a, b) {
    const ar = parseAnyColor(a);
    const br = parseAnyColor(b);
    if (!ar || !br) return 0;
    const dr = ar.r - br.r;
    const dg = ar.g - br.g;
    const db = ar.b - br.b;
    return Math.sqrt(dr * dr + dg * dg + db * db);
  }

  // 백엔드 FixtureService.resolveNumberColor의 3~4단계와 동일한 체인:
  // 검정/흰색 중 대비가 더 좋은 쪽을 먼저 시도하고, 그마저 3:1 기준 미달이면(중간 톤 회색 등
  // 드문 경우) 보색으로 폴백한다. 가능하면 항상 검정/흰색 중 하나가 되도록 함.
  function teamColorReadableText(value) {
    const bg = normalizeTeamColorHex(value);
    if (!bg) return '#ffffff';
    const blackContrast = teamColorContrastRatio(bg, '#000000');
    const whiteContrast = teamColorContrastRatio(bg, '#ffffff');
    const best = blackContrast >= whiteContrast ? '#000000' : '#ffffff';
    if (Math.max(blackContrast, whiteContrast) >= TEAM_COLOR_MIN_TEXT_CONTRAST) return best;
    return teamColorComplementHex(bg) || best;
  }
  // RGB 거리는 사람이 느끼는 색 차이와 잘 맞지 않으므로, 시각적 유사도는 CIELAB Delta E로 본다.
  // 여기서는 CIE76 거리(유클리드 Delta E)를 쓴다. 구현이 짧고 triangle inequality가 성립해
  // "팀 내부 distinct 기준 > 팀 간 similar 기준" 같은 안전 여유를 계산하기 쉽다.
  function teamColorLab(value) {
    const rgb = parseAnyColor(value);
    if (!rgb) return null;
    const pivotRgb = n => {
      const v = n / 255;
      return v > 0.04045 ? Math.pow((v + 0.055) / 1.055, 2.4) : v / 12.92;
    };
    const r = pivotRgb(rgb.r);
    const g = pivotRgb(rgb.g);
    const b = pivotRgb(rgb.b);

    const x = (r * 0.4124564 + g * 0.3575761 + b * 0.1804375) / 0.95047;
    const y =  r * 0.2126729 + g * 0.7151522 + b * 0.0721750;
    const z = (r * 0.0193339 + g * 0.1191920 + b * 0.9503041) / 1.08883;
    const pivotXyz = n => n > 0.008856 ? Math.cbrt(n) : (7.787 * n) + (16 / 116);
    const fx = pivotXyz(x);
    const fy = pivotXyz(y);
    const fz = pivotXyz(z);
    return {
      l: (116 * fy) - 16,
      a: 500 * (fx - fy),
      b: 200 * (fy - fz),
    };
  }

  function teamColorDeltaE(a, b) {
    const al = teamColorLab(a);
    const bl = teamColorLab(b);
    if (!al || !bl) return null;
    const dl = al.l - bl.l;
    const da = al.a - bl.a;
    const db = al.b - bl.b;
    return Math.sqrt(dl * dl + da * da + db * db);
  }

  function teamColorsVisuallySimilar(a, b) {
    const delta = teamColorDeltaE(a, b);
    return delta !== null && delta < TEAM_COLOR_SIMILAR_DELTA_E;
  }

  function teamColorsVisuallyDistinct(a, b) {
    const delta = teamColorDeltaE(a, b);
    if (delta !== null) return delta >= TEAM_COLOR_DISTINCT_DELTA_E;
    return teamColorRgbDistance(a, b) >= 80;
  }

  function readRootCssVariableDeclaration(name) {
    if (typeof document === 'undefined' || !document.styleSheets) return '';
    for (const sheet of Array.from(document.styleSheets)) {
      let rules;
      try { rules = sheet.cssRules; }
      catch (_) { continue; }
      if (!rules) continue;
      for (const rule of Array.from(rules)) {
        if (rule.selectorText !== ':root' || !rule.style) continue;
        const value = rule.style.getPropertyValue(name).trim();
        if (value) return value;
      }
    }
    return '';
  }

  function getDefaultTeamColors(side) {
    const normalizedSide = side === 'away' ? 'away' : 'home';
    const cssNames = normalizedSide === 'away'
      ? { bg: '--away-bg', text: '--away-text' }
      : { bg: '--home-bg', text: '--home-text' };
    const fallback = TEAM_COLOR_CSS_DEFAULTS[normalizedSide];
    return {
      bg: normalizeTeamColorHex(readRootCssVariableDeclaration(cssNames.bg)) || fallback.bg,
      text: normalizeTeamColorHex(readRootCssVariableDeclaration(cssNames.text)) || fallback.text,
    };
  }

  function loadLogoImageForPalette(url, timeoutMs = 2500) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      let done = false;
      const finish = fn => value => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        fn(value);
      };
      const timer = setTimeout(finish(reject), timeoutMs, new Error('logo palette timeout'));
      img.crossOrigin = 'anonymous';
      img.decoding = 'async';
      img.onload = () => finish(resolve)(img);
      img.onerror = () => finish(reject)(new Error('logo image load failed'));
      img.src = url;
    });
  }

  // 로고 픽셀을 CIELAB 공간에서 k-means로 클러스터링해 색상 클러스터 목록을 반환한다.
  //
  // [왜 median-cut이 아니라 k-means인가]
  // 작은 아이콘/로고에서 대표 색을 뽑는 용도로는 median-cut류(Android Palette API, ColorThief —
  // 빠르지만 "원본에 없던 색"이 섞여 나올 수 있다고 알려져 있음)보다 k-means가 더 적합하다는 게
  // 색상 정량화 분야에서 일반적으로 통용되는 내용이다. 실제로 Android Palette API의 실제 구현
  // (ColorCutQuantizer, median-cut-by-volume 방식)을 그대로 포팅해서 맨유 로고에 돌려본 결과로
  // 확인했다 — 맨유 로고는 전 픽셀이 B채널 0(빨강 R≈240,G≈0,B=0 / 골드 R≈255,G≈240,B=0)인데,
  // median-cut은 매 분할마다 "R/G/B 중 값의 범위(최댓값-최솟값)가 제일 넓은 축 하나"를 골라
  // 그 축의 인구 중앙값에서 자른다. 이때 R의 범위(0~255)가 G의 범위(0~242)보다 13만큼 근소하게
  // 넓다는 이유만으로 R축을 고르는데, 정작 빨강과 골드를 가르는 축은 G다(R은 둘 다 높음). R로
  // 자르면 안 갈리고, 16번을 분할해도 "반은 빨강 반은 골드"인 박스가 여러 개 남아 그 평균이
  // 실존하지 않는 주황(#f77a00)이 되어버렸다.
  //
  // k-means가 이 문제를 피하는 이유 세 가지:
  // 1) "분할 축을 하나 고르는" 단계 자체가 없다. 픽셀마다 Lab 공간(L=밝기, a=빨강↔초록,
  //    b=노랑↔파랑) 3축을 동시에 써서 모든 중심점까지의 거리를 계산하고 제일 가까운 곳에
  //    배정한다. R 채널 하나만 보면 안 갈리는 색도, 색 전체(a/b, 즉 색상 방향)를 같이 보면
  //    정확히 갈린다.
  // 2) 한 번 정하고 끝이 아니라 계속 고친다(Lloyd's 알고리즘). "배정 -> 중심점 재계산 -> 그 새
  //    중심점 기준으로 전체 재배정"을 더 안 바뀔 때까지 반복하므로, 초반에 애매하게 배정된
  //    픽셀도 중심점이 진짜 빨강/진짜 골드 쪽으로 이동하면서 다음 라운드에 재배정된다.
  //    median-cut은 위에서 아래로 한 번 자르면 되돌릴 방법이 없다.
  // 3) 초기 중심점을 아무렇게나 안 잡는다(아래 farthest-first 참고) — 시작부터 로고 안에서
  //    서로 가장 다르게 생긴 색 근처에서 출발하므로 median-cut처럼 "어디가 진짜 클러스터인지"
  //    전혀 모르는 채로 기계적으로 반씩 자르는 것보다 유리하다.
  //
  // [초기 중심점: 결정적 farthest-first]
  // 확률적 k-means++ 대신 무게가 제일 큰 픽셀에서 시작해 매번 기존 중심점들과 가장 먼 점을
  // 순서대로 추가하는 결정적 방식을 쓴다 — 같은 로고면 페이지를 새로고침해도 항상 같은 팀
  // 컬러가 나와야 하므로 난수를 쓰지 않는다.
  //
  // [k=12인 이유]
  // 20개 팀 로고로 실측 검증한 값. k가 10~11이면 원래 다른 색인 두 클러스터(예: 사우샘프턴의
  // 빨강 vs 진회색)가 하나로 뭉쳐 엉뚱한 색이 1등이 되고, 12 이상부터 16까지는 전부 같은 결과로
  // 안정적이다(턱걸이로 겨우 맞은 경계값이 아니라 안정된 구간이라는 뜻). 유일한 예외는 맨시티 —
  // 방패 안 하늘색이 그라데이션으로 넓게 퍼져 있고 테두리/리본의 남색 계열도 실제로 꽤 넓어서,
  // k를 아무리 조절해도 평균이 하늘색보다 남색 쪽에 더 가깝게 나온다. 이건 알고리즘의 결함이
  // 아니라 그 로고 자체가 실제로 그렇게 칠해져 있기 때문(원본 해상도로 픽셀을 직접 세어 확인함).
  function logoPaletteFamilies(imageData, k = 12, maxIter = 25) {
    const data = imageData.data;

    const pts = [];
    for (let i = 0; i < data.length; i += 4) {
      const alpha = data[i + 3];
      if (alpha < 96) continue;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      pts.push({ r, g, b, weight: alpha / 255, lab: teamColorLab(rgbToHex(r, g, b)) });
    }
    if (!pts.length) return [];

    const labDist2 = (a, b) => {
      const dl = a.l - b.l, da = a.a - b.a, db = a.b - b.b;
      return dl * dl + da * da + db * db;
    };

    // 픽셀 수가 k 이하면 클러스터링할 필요 없이 픽셀 하나하나가 그대로 클러스터.
    if (pts.length <= k) {
      return pts.map(p => {
        const { s, l } = rgbToHsl(p.r, p.g, p.b);
        return { hex: rgbToHex(p.r, p.g, p.b), weight: p.weight, chromatic: s >= 0.12 && l > 0.06 && l < 0.94 };
      }).sort((a, b) => b.weight - a.weight);
    }

    // farthest-first 초기화
    const centroids = [];
    let first = pts[0];
    for (const p of pts) if (p.weight > first.weight) first = p;
    centroids.push({ lab: first.lab });
    while (centroids.length < k) {
      let farthest = null, farthestD = -1;
      for (const p of pts) {
        let minD = Infinity;
        for (const c of centroids) {
          const d = labDist2(p.lab, c.lab);
          if (d < minD) minD = d;
        }
        if (minD > farthestD) { farthestD = minD; farthest = p; }
      }
      centroids.push({ lab: farthest.lab });
    }

    // Lloyd's 알고리즘: 배정 -> 중심점 재계산 반복, 더 이상 배정이 안 바뀌면 종료
    const assign = new Array(pts.length).fill(-1);
    for (let iter = 0; iter < maxIter; iter++) {
      let changed = false;
      for (let i = 0; i < pts.length; i++) {
        let best = 0, bestD = Infinity;
        for (let c = 0; c < centroids.length; c++) {
          const d = labDist2(pts[i].lab, centroids[c].lab);
          if (d < bestD) { bestD = d; best = c; }
        }
        if (assign[i] !== best) { assign[i] = best; changed = true; }
      }
      if (!changed && iter > 0) break;

      const sums = centroids.map(() => ({ r: 0, g: 0, b: 0, weight: 0 }));
      for (let i = 0; i < pts.length; i++) {
        const s = sums[assign[i]];
        s.r += pts[i].r * pts[i].weight;
        s.g += pts[i].g * pts[i].weight;
        s.b += pts[i].b * pts[i].weight;
        s.weight += pts[i].weight;
      }
      for (let c = 0; c < centroids.length; c++) {
        if (sums[c].weight === 0) {
          centroids[c].weight = 0;
          continue;
        }
        const r = sums[c].r / sums[c].weight, g = sums[c].g / sums[c].weight, b = sums[c].b / sums[c].weight;
        centroids[c].r = r;
        centroids[c].g = g;
        centroids[c].b = b;
        centroids[c].weight = sums[c].weight;
        centroids[c].lab = teamColorLab(rgbToHex(Math.round(r), Math.round(g), Math.round(b)));
      }
    }

    return centroids
      .filter(c => c.weight > 0)
      .map(c => {
        const r = Math.round(c.r), g = Math.round(c.g), b = Math.round(c.b);
        const { s, l } = rgbToHsl(r, g, b);
        return { hex: rgbToHex(r, g, b), weight: c.weight, chromatic: s >= 0.12 && l > 0.06 && l < 0.94 };
      })
      .sort((a, b) => b.weight - a.weight);
  }

  function extractTeamColorsFromLogoImage(img) {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    const size = 72;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(img, 0, 0, size, size);

    let imageData;
    try { imageData = ctx.getImageData(0, 0, size, size); }
    catch (_) { return null; }

    const families = logoPaletteFamilies(imageData);
    if (!families.length) return null;

    const chromaticFamilies = families.filter(family => family.chromatic);
    const primaryFamily = (chromaticFamilies[0] || families[0]);
    const primary = primaryFamily.hex;
    const numberFamily = families.find(family => (
      family !== primaryFamily &&
      teamColorsVisuallyDistinct(primary, family.hex) &&
      teamColorContrastRatio(primary, family.hex) >= TEAM_COLOR_MIN_TEXT_CONTRAST
    ));

    return {
      bg: primary,
      text: numberFamily?.hex || teamColorReadableText(primary),
    };
  }

  async function extractTeamColorsFromLogo(logoUrl) {
    const url = String(logoUrl || '').trim();
    if (!url) return null;
    if (LOGO_PALETTE_CACHE.has(url)) return LOGO_PALETTE_CACHE.get(url);

    const promise = (async () => {
      try {
        const img = await loadLogoImageForPalette(url);
        return extractTeamColorsFromLogoImage(img);
      } catch (err) {
        console.warn('Failed to extract team colors from logo:', url, err);
        return null;
      }
    })();
    LOGO_PALETTE_CACHE.set(url, promise);
    return promise;
  }

  /** OBS 크로마키 필터가 쓰는 BT.601 CbCr 성분. 공통 오프셋은 거리 비교에서 상쇄되므로 생략한다. */
  function chromaComponents(rgb) {
    const r = rgb.r / 255, g = rgb.g / 255, b = rgb.b / 255;
    return {
      cb: -0.100644 * r - 0.338572 * g + 0.439216 * b,
      cr: 0.439216 * r - 0.398942 * g - 0.040274 * b,
    };
  }

  /**
   * 크로마키 기준색 해석 결과({ color, hue, cb, cr }).
   * 색 변환이 오버레이 변수·점수판 테마 규칙마다 반복 호출되므로 마지막 기준색 하나만 캐시한다.
   * 인자를 생략하면 현재 설정(chromaKeyColor)을 쓰고, 이미 해석된 객체는 그대로 돌려준다.
   */
  let chromaKeySpecCache = null;
  function chromaKeySpec(value) {
    if (value && typeof value === 'object' && value.hue !== undefined) return value;
    const selected = value || (typeof getSetting === 'function' ? getSetting('chromaKeyColor') : '#00ff00');
    if (chromaKeySpecCache?.source === selected) return chromaKeySpecCache;
    const rgb = parseAnyColor(selected) || parseAnyColor('#00ff00');
    const { h } = rgbToHsl(rgb.r, rgb.g, rgb.b);
    chromaKeySpecCache = { source: selected, color: rgbToHex(rgb.r, rgb.g, rgb.b), hue: h, ...chromaComponents(rgb) };
    return chromaKeySpecCache;
  }

  /** 기준 hue의 -60~+50° 범위를 0~1 위치로 돌려준다. 범위 밖이면 null. */
  function chromaKeyHuePosition(hue, keyColor) {
    const spec = chromaKeySpec(keyColor);
    const offset = ((hue - spec.hue + 540) % 360) - 180;
    if (offset < -60 || offset > 50) return null;
    return (offset + 60) / 110;
  }

  /** 그라데이션 묶음 판정용. includeLowerBound=false면 범위 시작 hue(초록 기준 60°, 노랑)는 제외한다. */
  function isChromaKeyHue(hue, keyColor, includeLowerBound = true) {
    const position = chromaKeyHuePosition(hue, keyColor);
    return position !== null && (includeLowerBound || position > 0);
  }

  /**
   * 기준색과 OBS 기본 유사성(400)에서 함께 제거되는 색인지 판정한다.
   * - 기준 hue 범위 안, 채도 18% 이상, 명도 5~95% (무채색·순흑/백 제외)
   * - 기준색과의 CbCr 거리 0.4 이하
   */
  function isChromaKeyColor(rgb, keyColor) {
    const spec = chromaKeySpec(keyColor);
    const { h, s, l } = rgbToHsl(rgb.r, rgb.g, rgb.b);
    if (chromaKeyHuePosition(h, spec) === null || s < 0.18 || l <= 0.05 || l >= 0.95) return false;
    const sample = chromaComponents(rgb);
    return Math.hypot(sample.cb - spec.cb, sample.cr - spec.cr) <= 0.4;
  }

  /**
   * 기준색으로 쓸 수 있는 색인지 판정한다. isChromaKeyColor가 무채색·순흑/백을 보호 대상에서 빼므로
   * 그런 색을 기준색으로 고르면 같은 색의 오버레이가 변환되지 않고 함께 제거된다.
   */
  function isSupportedChromaKeyColor(input) {
    const rgb = parseAnyColor(input);
    if (!rgb) return false;
    const { s, l } = rgbToHsl(rgb.r, rgb.g, rgb.b);
    return s >= 0.18 && l > 0.05 && l < 0.95;
  }

  /** 문자열 색 입력용 isChromaKeyColor. 파싱할 수 없는 값은 false. */
  function isChromaKeyColorLike(input, keyColor) {
    const rgb = parseAnyColor(input);
    return !!rgb && isChromaKeyColor(rgb, keyColor);
  }

  /**
   * 안전 프리셋별 hue/S/L 매핑. 기준색의 hue를 기준으로 출력색을 함께 이동한다.
   *
   *   start, end : 기준 hue의 -60° / +50°에 매핑되는 출력 hue
   *   sScale     : 채도 배율 (1 = 그대로)
   *   lDelta     : 명도 가산값 (음수면 어둡게)
   *   lCap       : 명도 상한값 (있으면 출력 l이 이 값을 넘지 못하게 강제 — 강한 어둡게 효과)
   */
  const CHROMA_SAFE_PRESETS = {
    strong:   { start: 290, end: 330, sScale: 1.00, lDelta:  0.00 },                    // 마젠타/핑크 (default 안전)
    purple:   { start: 260, end: 285, sScale: 0.95, lDelta:  0.00 },                    // 보라
    moderate: { start: 215, end: 245, sScale: 0.95, lDelta:  0.00 },                    // 파랑/네이비
    mild:     { start: 175, end: 200, sScale: 0.85, lDelta: -0.08 },                    // 어두운 청록
    // 가장 낮은 안전도. 밝기를 제한해 배경색과 구분되기 어려운 밝은 순수 초록을 피한다.
    natural:  { start: 140, end: 155, sScale: 0.45, lDelta:  0.00, lCap: 0.22 },
  };

  /** 현재 사용자 설정의 크로마키 안전도. 미설정 시 기본 'purple'. */
  function getGreenscreenIntensity() {
    if (typeof getSetting !== 'function') return 'purple';
    const v = getSetting('greenscreenIntensity');
    return CHROMA_SAFE_PRESETS[v] ? v : 'purple';
  }

  /**
   * 크로마키 안전 변환 — 입력 색이 기준색 계열이면 선택한 안전도에 따라 다른 영역으로 이동.
   * - 채도/명도/투명도(a)는 그대로 보존 (preset이 sScale/lDelta로 보정 가능)
   * - hex/rgb/rgba 모두 입력 가능, 출력은 hex 또는 rgba (입력에 alpha 있으면 rgba)
   * - 입력이 파싱 불가능하면 원본 그대로 반환 (CSS 변수, 'transparent', linear-gradient 등은 그대로 통과)
   *
   * @param {string} input  hex/rgb/rgba 색상 문자열
   * @param {string=} forcedIntensity  카테고리별 강제 강도 (예: 'strong' 마젠타 고정). 미지정 시 사용자 설정.
   * @param {number|null=} gradientLightnessScale 그라데이션의 초록을 함께 변환할 때 사용하는 공통 명도 배율.
   */
  function transformChromaSafeColor(rgb, intensity, gradientLightnessScale, keyColor) {
    const spec = chromaKeySpec(keyColor);
    const preset = CHROMA_SAFE_PRESETS[intensity] || CHROMA_SAFE_PRESETS.purple;
    const { h, s, l } = rgbToHsl(rgb.r, rgb.g, rgb.b);
    const t = chromaKeyHuePosition(h, spec);
    const hueShift = spec.hue - 120;
    const newH = preset.start + t * (preset.end - preset.start) + hueShift;
    const newS = Math.max(0, Math.min(1, s * preset.sScale));
    let newL = Math.max(0, Math.min(1, l + preset.lDelta));
    if (gradientLightnessScale !== null) newL *= gradientLightnessScale;
    if (typeof preset.lCap === 'number') newL = Math.min(newL, preset.lCap);
    const out = chromaSafeFallback(hslToRgb(newH, newS, newL), newH, newS, newL, spec);
    if (rgb.a < 1) return `rgba(${out.r}, ${out.g}, ${out.b}, ${rgb.a})`;
    return rgbToHex(out.r, out.g, out.b);
  }

  // 치환색이 기준색과 이 거리 이하이면 OBS 기본 유사성(0.4)에 함께 제거된다(isChromaKeyColor와 같은 기준).
  const CHROMA_SAFE_MIN_DISTANCE = 0.4;
  /**
   * hue를 돌리는 매핑은 CbCr 거리를 보존하지 않아, 초록이 아닌 기준색(예: #808000)에서는 치환색이
   * 여전히 제거 범위에 남을 수 있다. 입력 hue 판정 없이 치환색의 실제 CbCr 거리만 검사해, 가까우면
   * 프리셋 hue·명도에서 가까운 순서로 다른 색을 찾는다(기본 초록 기준색은 항상 첫 후보가 통과).
   */
  function chromaSafeFallback(out, h, s, l, spec) {
    const distance = rgb => {
      const c = chromaComponents(rgb);
      return Math.hypot(c.cb - spec.cb, c.cr - spec.cr);
    };
    if (distance(out) > CHROMA_SAFE_MIN_DISTANCE) return out;
    let best = out, bestDistance = distance(out);
    for (const sat of [s, 1]) {
      for (const lightness of [l, 0.35, 0.5, 0.65]) {
        for (let step = 0; step <= 180; step += 10) {
          for (const hue of step ? [h + step, h - step] : [h]) {
            const candidate = hslToRgb(hue, sat, lightness);
            const d = distance(candidate);
            if (d > CHROMA_SAFE_MIN_DISTANCE) return candidate;
            if (d > bestDistance) { best = candidate; bestDistance = d; }
          }
        }
      }
    }
    return best;
  }

  function chromaReplacementPreviewColor(intensity, keyColor) {
    const spec = chromaKeySpec(keyColor);
    return transformChromaSafeColor(parseAnyColor(spec.color), intensity, null, spec);
  }

  function toChromaSafeColor(input, forcedIntensity, gradientLightnessScale = null) {
    if (!input) return input;
    const rgb = parseAnyColor(input);
    if (!rgb) return input;
    const keyColor = chromaKeySpec();
    const { h, s } = rgbToHsl(rgb.r, rgb.g, rgb.b);
    const groupedKeyColor = gradientLightnessScale !== null && isChromaKeyHue(h, keyColor, false) && s >= 0.18;
    if (!isChromaKeyColor(rgb, keyColor) && !groupedKeyColor) return input;

    const intensity = forcedIntensity && CHROMA_SAFE_PRESETS[forcedIntensity]
      ? forcedIntensity
      : getGreenscreenIntensity();
    return transformChromaSafeColor(rgb, intensity, gradientLightnessScale, keyColor);
  }

  /**
   * 각 그라데이션 안에 보정 대상이 있으면 같은 초록 계열의 색을 함께 변환한다.
   * 여러 배경 레이어는 독립적으로 판단하며, 노랑·무채색과 투명도는 유지한다.
   */
  function toChromaSafeGradient(input, forcedIntensity) {
    if (!input || typeof input !== 'string') return input;
    const colorPattern = /#[0-9a-fA-F]{3,8}|rgba?\([^)]+\)/g;
    const gradients = [];
    const gradientPattern = /(?:repeating-)?(?:linear|radial|conic)-gradient\(/gi;
    const keyColor = chromaKeySpec();
    const intensity = forcedIntensity && CHROMA_SAFE_PRESETS[forcedIntensity]
      ? forcedIntensity : getGreenscreenIntensity();
    const preset = CHROMA_SAFE_PRESETS[intensity] || CHROMA_SAFE_PRESETS.purple;
    let match;
    while ((match = gradientPattern.exec(input))) {
      let end = gradientPattern.lastIndex, depth = 1;
      // rgb()/var()의 괄호를 포함하므로 그라데이션 함수의 닫는 위치까지 추적한다.
      for (; end < input.length && depth; end++) {
        if (input[end] === '(') depth++;
        else if (input[end] === ')') depth--;
      }
      if (depth) break;
      const colors = (input.slice(match.index, end).match(colorPattern) || []).map(parseAnyColor).filter(Boolean);
      if (colors.some(color => color.a > 0 && isChromaKeyColor(color, keyColor))) {
        const lightness = colors.filter(color => {
          const { h, s } = rgbToHsl(color.r, color.g, color.b);
          return color.a > 0 && isChromaKeyHue(h, keyColor, false) && s >= 0.18;
        }).map(color => rgbToHsl(color.r, color.g, color.b).l);
        // 어두운 초록 프리셋도 밝은 색을 개별 상한으로 잘라 평평해지지 않게 같은 비율로 낮춥니다.
        const maxLightness = Math.max(...lightness);
        const scale = typeof preset.lCap === 'number' && maxLightness > 0 ? Math.min(1, preset.lCap / maxLightness) : 1;
        gradients.push({ start: match.index, end, scale });
      }
      gradientPattern.lastIndex = end;
    }
    return input.replace(colorPattern, (color, offset) => {
      const gradient = gradients.find(range => offset >= range.start && offset < range.end);
      return toChromaSafeColor(color, intensity, gradient ? gradient.scale : null);
    });
  }

  /** 크로마키 모드가 켜져 있는지 — settings-popup.js의 getSetting을 사용. 없으면 false. */
  function isGreenscreenOn() {
    return typeof getSetting === 'function' && getSetting('greenscreen') === 'on';
  }

  /**
   * 크로마키 모드 ON일 때만 toChromaSafeColor 적용. OFF면 그대로 반환. 단일 색상용.
   * forcedIntensity로 카테고리별 강도 고정 가능 (예: 이벤트 라벨은 항상 'strong').
   */
  function chromaSafe(input, forcedIntensity) {
    return isGreenscreenOn() ? toChromaSafeColor(input, forcedIntensity) : input;
  }

  /** 어두운 초록 프리셋의 글자는 흰색으로 분리해 라벨 안에서도 읽히게 한다. */
  function chromaSafeText(input) {
    const color = chromaSafe(input);
    if (!isGreenscreenOn() || getGreenscreenIntensity() !== 'natural' || !isChromaKeyColorLike(input)) return color;
    const rgb = parseAnyColor(color);
    if (!rgb) return color;
    return rgb.a < 1 ? `rgba(255, 255, 255, ${rgb.a})` : '#ffffff';
  }

  /** greenscreen ON일 때만 toChromaSafeGradient 적용. 그라디언트 문자열용. */
  function chromaSafeGradient(input, forcedIntensity) {
    return isGreenscreenOn() ? toChromaSafeGradient(input, forcedIntensity) : input;
  }


// 배경에 묻히는 색의 제품 기준. WCAG 적합성 기준이 아니라 장식 테두리 표시 조건이다.
// 낮은 명도 대비 AND 작은 지각 색차일 때만 표시해 선명한 파랑 등의 과잉 테두리를 피한다.
const TEAM_PANEL_OUTLINE_MAX_CONTRAST = 1.8;
const TEAM_PANEL_OUTLINE_MAX_DELTA_OK = 0.22;

/** sRGB → Oklab. CSS Color 4의 ΔEOK(유클리드 거리) 계산에 사용한다. */
function teamPanelOklab(rgb) {
  const linear = n => { const v = n / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const r = linear(rgb.r), g = linear(rgb.g), b = linear(rgb.b);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
  ];
}

function teamPanelColorMetrics(color, background) {
  const rgb = parseAnyColor(color), bg = parseAnyColor(background);
  if (!rgb || !bg) return null;
  // 반투명 팀 색도 배경과 합성한 실제 표시색으로 비교한다.
  const shown = Object.fromEntries(['r', 'g', 'b'].map(k => [k, rgb[k] * rgb.a + bg[k] * (1 - rgb.a)]));
  const lab = teamPanelOklab(shown), panelLab = teamPanelOklab(bg);
  return {
    contrast: teamColorContrastRatio(`rgb(${Math.round(shown.r)}, ${Math.round(shown.g)}, ${Math.round(shown.b)})`, background),
    deltaOK: Math.hypot(...lab.map((value, i) => value - panelLab[i])),
  };
}

function teamColorBlendsIntoPanel(color, background) {
  const metrics = teamPanelColorMetrics(color, background);
  return !!metrics && metrics.contrast < TEAM_PANEL_OUTLINE_MAX_CONTRAST
    && metrics.deltaOK < TEAM_PANEL_OUTLINE_MAX_DELTA_OK;
}

/** 투명 패널은 부모 배경과 합성한 실제 표시색을 기준으로 비교한다. */
function teamPanelBackground(panel) {
  const layers = [];
  for (let el = panel; el; el = el.parentElement) {
    layers.push(getComputedStyle(el).backgroundColor);
  }
  // 페이지 바탕은 body::before에 있으므로 일반 부모 배경만 읽으면 항상 어두운 기본색이 섞인다.
  const rootStyle = getComputedStyle(document.documentElement);
  let bg = parseAnyColor(rootStyle.getPropertyValue('--bg-ui').trim()) || { r: 17, g: 24, b: 39 };
  const pageColor = parseAnyColor(getComputedStyle(document.body, '::before').backgroundColor);
  if (pageColor) {
    bg = Object.fromEntries(['r', 'g', 'b'].map(k => [k, Math.round(pageColor[k] * pageColor.a + bg[k] * (1 - pageColor.a))]));
  }
  for (const color of layers.reverse()) {
    const rgb = parseAnyColor(color);
    if (!rgb) continue;
    const parts = color.match(/[\d.]+/g);
    const alpha = color.startsWith('rgba') ? Number(parts?.[3] ?? 1) : 1;
    bg = Object.fromEntries(['r', 'g', 'b'].map(k => [k, Math.round(rgb[k] * alpha + bg[k] * (1 - alpha))]));
  }
  return `rgb(${bg.r}, ${bg.g}, ${bg.b})`;
}

/** 크기와 팀 색을 유지하면서 number color로 내부 테두리만 표시한다. */
function teamOutlineLowContrast(el, color, numberColor, panelBackground) {
  el.style.removeProperty('box-shadow');
  if (!panelBackground || !teamColorBlendsIntoPanel(color, panelBackground)) return;
  el.style.boxShadow = `inset 0 0 0 0.5px ${numberColor}`;
}

