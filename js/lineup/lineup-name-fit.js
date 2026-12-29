/**
 * [라인업 피팅: 최종 폭에서 이름·칩·충돌 보정]
 * lineup-render.js가 만든 DOM을 실측해 이름 라벨과 팀 칩을 가용 공간에 맞춘다.
 *
 * 처리 흐름:
 *  1. 현재 표시/측정 가능한 요소와 최종 피치 폭을 확인한다. 숨은 패널은 활성화 후 다시 맞춘다.
 *  2. 기본 글꼴을 유지하는 한 줄/두 줄 표시부터 시도하고 필요한 경우에만 성 분리와 축소를 적용한다.
 *  3. 피치 경계와 이웃 이름의 충돌을 함께 확인해 폭·위치·글꼴을 보정한다.
 *  4. 큰 캠의 창모드/전체화면 기하와 벤치/팀 칩 피팅을 맞추고 같은 프레임의 예약을 합친다.
 *
 * 생성 전 이름 길이만으로 줄 수를 확정하지 않는다. 웹폰트·패널 폭·사용자 크기 조절 후의
 * 실제 DOM 치수가 기준이며, 사용자가 고정한 패널 폭과 자동 전체화면 폭 잠금은 구분해 유지한다.
 */
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// [라인업 패널 / 이름 라벨·팀칩 텍스트 피팅]
// 라인업 이름 pill, 벤치 하단 텍스트, 팀 칩을 렌더 후 실제 픽셀 기준으로 보정한다.
// fitLineupNamePills 4단계: 0) 자연 1줄(폰트 유지) 1) 2줄 클램프(폰트 유지)
// 2) 축소 필요 시 복합 성을 최대 3줄로 분리 후 폭/폰트 축소 3) 큰 캠 잔여 충돌 보정. lineup-render.js가 렌더한
// DOM을 다음 frame에 다시 읽어 보정하므로 그 이후 로드돼도 무방하다.
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

// ─── 텍스트 피팅 / 충돌 보정 ─────────────────────────────────────────────
// 라인업 이름 pill, 벤치 하단 텍스트, 팀 칩은 모두 렌더 후 실제 픽셀 기준으로 한 번 더 보정한다.
const LINEUP_NAME_MIN_FONT_PX = 7;
const LINEUP_NAME_MIN_WIDTH_PX = 44;
const LINEUP_NAME_PITCH_PADDING_PX = 2;
const BIG_LINEUP_NAME_PITCH_PADDING_PX = 6;
const BENCH_FOOTER_MIN_FONT_PX = 8;
const TEAM_CHIP_NAME_MIN_FONT_PX = 7;
const TEAM_CHIP_NAME_MIN_WIDTH_PX = 44;
const TEAM_CHIP_META_MIN_FONT_PX = 7;
const TEAM_CHIP_BUTTON_MIN_FONT_PX = 7;
const TEAM_CHIP_BUTTON_MIN_WIDTH_PX = 48;
const TEXT_FIT_FONT_STEP_PX = 1;

/** el이 DOM에 붙어 있고 실제로 렌더돼 치수를 잴 수 있는 상태인지. */
function canMeasureTextElement(el) {
  return !!(el && el.isConnected && el.getClientRects().length && (el.offsetWidth > 0 || el.offsetHeight > 0));
}

/** 폰트 크기를 1px 단계로 줄인다. 이미 최소값이면 false. */
function shrinkTextElement(el, minFontPx) {
  // 기존 1~2줄 피팅이 실패해 축소가 필요한 때만 성 경계를 사용한다.
  if (el.classList.contains('dp-lineup-name') && tryLineupSurnameBreaks(el)) return true;
  const current = parseFloat(getComputedStyle(el).fontSize);
  if (!Number.isFinite(current) || current <= minFontPx + 0.01) return false;
  const next = Math.max(minFontPx, current - TEXT_FIT_FONT_STEP_PX);
  if (next >= current) return false;
  el.style.fontSize = `${next}px`;
  return true;
}

/**
 * 3줄 분리 후보 라인 배열 계산.
 * 1) 하이픈 성 경계(예: "A. 메인틀런드-나일스")가 있으면 기존 방식대로 [이니셜/앞부분,
 *    첫 성, 둘째 성] 또는(앞부분에 공백이 없으면) [앞부분, 성] 2줄.
 * 2) 하이픈이 없어도 공백 2개 이상(3토큰 이상 — "후안 마누엘 보셀리"처럼 중간 이름이 있는
 *    경우)이면 공백 기준으로 최대 3줄 분리. 4토큰 이상인 드문 경우는 마지막 두 토큰을
 *    둘째/셋째 줄로 두고 나머지를 첫 줄에 몰아준다.
 * 둘 다 해당 없으면 null.
 */
function computeLineupSurnameBreakLines(raw) {
  const text = String(raw || '');
  const hyphenParts = text.split(/(?<=[가-힣])-(?=[가-힣])/);
  if (hyphenParts.length === 2 && hyphenParts.every(part => part.trim())) {
    const prefixEnd = hyphenParts[0].lastIndexOf(' ');
    return prefixEnd > 0
      ? [hyphenParts[0].slice(0, prefixEnd), hyphenParts[0].slice(prefixEnd + 1), hyphenParts[1]]
      : hyphenParts;
  }
  // 한글화되지 않은 영문 복합 성(예: "M. Schjønning-Larsen")도 한글 복합 성과 같은 줄 구성으로
  // [이니셜/앞부분, 첫 성, 둘째 성] 후보를 만든다. 영문 하이픈은 실제 철자라 숨기지 않고 첫 성 끝에 남긴다.
  // 마지막 토큰(성) 안의 하이픈만 대상 — "Jean-Philippe Mateta"처럼 이름 쪽 하이픈은 성 경계가 아니다.
  const latinMatch = text.trim().match(/^(.*\s)?(\p{L}[\p{L}'’.]*)-(\p{L}[\p{L}'’.]*)$/u);
  if (latinMatch && !/[가-힣]/.test(text)) {
    const prefix = (latinMatch[1] || '').trim();
    const lines = [`${latinMatch[2]}-`, latinMatch[3]];
    return prefix ? [prefix, ...lines] : lines;
  }
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  if (tokens.length >= 3) {
    const last = tokens[tokens.length - 1];
    const secondLast = tokens[tokens.length - 2];
    const rest = tokens.slice(0, -2).join(' ');
    return [rest, secondLast, last];
  }
  return null;
}

/** 중간 이름이 여러 개면 앞부분을 한 줄에 몰지 않고, 단어 경계의 3줄 후보도 비교한다.
 * 기존 성 경계 후보를 먼저 두어 같은 크기에서는 기존 배치를 유지한다. */
function computeLineupSurnameBreakCandidates(raw) {
  const primary = computeLineupSurnameBreakLines(raw);
  const candidates = primary ? [primary.map(stripKoreanSurnameBreaks)] : [];
  const text = String(raw || '').trim();
  // 공백과 한글 하이픈 중 두 경계를 골라 세 줄을 만든다. 선택하지 않은 하이픈은
  // 숨기되, 원래 붙여 쓰던 이름 안에 새 공백이 생기지 않도록 원문을 잘라 사용한다.
  const boundaries = [...text.matchAll(/\s+|(?<=[가-힣])-(?=[가-힣])/g)];
  if (boundaries.length >= 2) {
    for (let first = 0; first < boundaries.length - 1; first += 1) {
      for (let second = first + 1; second < boundaries.length; second += 1) {
        const a = boundaries[first];
        const b = boundaries[second];
        const lines = [
          text.slice(0, a.index),
          text.slice(a.index + a[0].length, b.index),
          text.slice(b.index + b[0].length),
        ].map(stripKoreanSurnameBreaks);
        if (!candidates.some(candidate => candidate.join('\n') === lines.join('\n'))) candidates.push(lines);
      }
    }
  }
  return candidates;
}

/** 폰트를 줄이기 직전에 (이니셜/중간 이름 등을 나눈) 최대 3줄을 시도한다. */
function tryLineupSurnameBreaks(nameEl) {
  if (nameEl.classList.contains('has-surname-breaks')) return false;
  const textEl = nameEl.querySelector('.dp-lineup-name-text[data-surname-breaks]');
  if (!textEl) return false;
  let candidate = null;
  for (const lines of computeLineupSurnameBreakCandidates(textEl.dataset.surnameBreaks)) {
    const next = getPreferredLineupSurnameCandidate(nameEl, lines);
    if (next && (!candidate || next.font > candidate.font)) candidate = { ...next, lines };
  }
  if (!candidate) return false;
  applyLineupCaptainBadgePlacement(nameEl, candidate.placement);
  applyLineupSurnameLines(nameEl, candidate.lines);
  nameEl.style.fontSize = `${candidate.font}px`;
  return true;
}

/** 이름을 지정된 줄별 span으로 다시 만들고 이전 고정 폭·단일 줄 스타일을 해제한다. */
function applyLineupSurnameLines(nameEl, lines) {
  const textEl = nameEl.querySelector('.dp-lineup-name-text');
  textEl.replaceChildren();
  lines.forEach((line, index) => {
    if (index) textEl.appendChild(document.createElement('br'));
    const segment = document.createElement('span');
    segment.className = 'dp-lineup-surname-part';
    segment.textContent = line;
    textEl.appendChild(segment);
  });
  nameEl.classList.add('has-surname-breaks');
  nameEl.style.whiteSpace = '';
  nameEl.style.display = '';
  nameEl.style.flexShrink = '';
  nameEl.style.maxWidth = '';
  nameEl.style.width = '';
}

/** 2줄/성 경계 줄바꿈 중 안전하게 표시 가능한 폰트가 큰 쪽. 동률이면 기본 2줄. */
function getPreferredLineupSurnameFont(nameEl, lines) {
  return getPreferredLineupSurnameCandidate(nameEl, lines)?.font ?? null;
}

/** 기본 줄바꿈보다 큰 폰트가 가능한 성 경계 줄바꿈·주장 배지 배치 후보만 반환한다. 개선이 없으면 null. */
function getPreferredLineupSurnameCandidate(nameEl, lines) {
  if (!canMeasureTextElement(nameEl)) return null;
  const wrap = getLineupNameWrap(nameEl) || nameEl.parentElement;
  const scope = nameEl.closest('.dp-lineup-vertical-pitch') || wrap;
  const labels = Array.from(scope.querySelectorAll('.dp-lineup-name'));
  const targets = getLineupNameNaturalWidthCollisionTargets(nameEl, labels);
  const twoLine = getCaptainPlacementCandidate(nameEl, null, targets);
  const surname = getCaptainPlacementCandidate(nameEl, lines, targets);
  if (surname.font === null || (twoLine.font !== null && surname.font <= twoLine.font)) return null;
  return surname;
}

/** 주장 배지를 앞·뒤에 놓은 경우의 안전한 폰트를 비교한다. 더 큰 쪽을 고르고 동률이면 앞 배치를 유지한다. */
function getCaptainPlacementCandidate(nameEl, lines, targets) {
  const prefixFont = measureLineupNameCandidateFont(nameEl, lines, targets);
  const suffixFont = measureLineupNameCandidateFont(
    nameEl,
    lines,
    targets,
    clone => moveLineupCaptainBadgeToLastToken(clone)
  );
  if (suffixFont !== null && (prefixFont === null || suffixFont > prefixFont)) {
    return { font: suffixFont, placement: 'suffix' };
  }
  return { font: prefixFont, placement: 'prefix' };
}

/** 주장 배지를 이름 접두부의 맨 앞으로 이동한다. 배지나 접두부가 없으면 아무 작업도 하지 않는다. */
function moveLineupCaptainBadgeToPrefix(nameEl) {
  const badge = nameEl.querySelector('.dp-lineup-captain-badge');
  if (!badge) return;
  const prefix = nameEl.querySelector('.dp-lineup-name-prefix');
  if (!prefix) return;
  prefix.insertBefore(badge, prefix.firstChild);
}

/** 주장 배지를 이름의 마지막 줄 토큰 뒤로 옮긴다. 줄별 토큰이 없으면 이름 텍스트 요소 끝에 붙인다. */
function moveLineupCaptainBadgeToLastToken(nameEl) {
  const badge = nameEl.querySelector('.dp-lineup-captain-badge');
  const textEl = nameEl.querySelector('.dp-lineup-name-text');
  if (!badge || !textEl) return;
  const prefix = badge.closest('.dp-lineup-name-prefix');
  if (prefix) prefix.removeChild(badge);
  const lastToken = textEl.querySelector('.dp-lineup-surname-part:last-of-type');
  (lastToken || textEl).appendChild(badge);
}

/** 후보의 suffix/prefix 값에 따라 주장 배지를 이름 뒤 또는 접두부로 이동한다. */
function applyLineupCaptainBadgePlacement(nameEl, placement) {
  if (placement === 'suffix') moveLineupCaptainBadgeToLastToken(nameEl);
  else moveLineupCaptainBadgeToPrefix(nameEl);
}

/**
 * 원본에 손대지 않고 각 후보의 최대 폰트를 피치 경계/라벨/원/배지 충돌까지 검사한다.
 * prepare(clone)을 넘기면 lines 적용 직후, 나머지 측정 준비 전에 클론만 추가로 변형할 수 있다
 * (예: resolveLineupCaptainBadgePlacement이 주장 완장 배지 위치를 바꿔서 비교할 때 사용).
 */
function measureLineupNameCandidateFont(nameEl, lines, targets, prepare, maxFont) {
  const wrap = getLineupNameWrap(nameEl) || nameEl.parentElement;
  const clone = nameEl.cloneNode(true);
  if (maxFont !== undefined) moveLineupCaptainBadgeToPrefix(clone);
  if (lines) applyLineupSurnameLines(clone, lines);
  else resetLineupSurnameBreaks(clone);
  if (typeof prepare === 'function') prepare(clone);
  clone.style.whiteSpace = '';
  clone.style.display = '';
  clone.style.flexShrink = '';
  clone.style.width = '';
  clone.style.position = 'absolute';
  clone.style.visibility = 'hidden';
  clone.style.pointerEvents = 'none';
  clone.style.left = '-9999px';
  clone.style.top = '0';
  clone.style.maxWidth = `${wrap.clientWidth}px`;
  wrap.appendChild(clone);
  try {
    let font = maxFont ?? parseFloat(getComputedStyle(nameEl).fontSize);
    if (!Number.isFinite(font)) return null;
    while (font >= LINEUP_NAME_MIN_FONT_PX) {
      clone.style.fontSize = `${font}px`;
      clone.style.width = '';
      if (canStayWithinLineupNameLayout(clone)) {
        lockLineupNameWidth(clone);
        const size = getDisplayLayoutRect(clone);
        const wrapRect = getDisplayLayoutRect(wrap);
        const centerX = wrapRect.left + wrapRect.width / 2;
        const candidate = {
          left: centerX - size.width / 2,
          right: centerX + size.width / 2,
          top: wrapRect.top,
          bottom: wrapRect.top + size.height,
        };
        if (wrap.matches('.is-combined-wingback')) {
          candidate.top = wrapRect.bottom - size.height;
          candidate.bottom = wrapRect.bottom;
        }
        const outsidePitch = hasLineupNamePitchOverflowForRect(candidate, nameEl, getLineupNamePitchPaddingPxForContext(nameEl));
        // 번호/이니셜의 짧은 줄 옆 빈 공간을 성의 전체 폭으로 검사하면,
        // 옆 선수 교체 배지 때문에 안전한 3줄 후보까지 최소 폰트로 축소된다.
        const textRects = clone.classList.contains('has-number-line-break')
          ? getLineupCandidateTextRects(clone, candidate, size) : null;
        const overlaps = lineupNameCandidateRectCollides(candidate, nameEl, targets, textRects);
        if (!outsidePitch && !overlaps) return font;
      }
      const next = Math.max(LINEUP_NAME_MIN_FONT_PX, font - TEXT_FIT_FONT_STEP_PX);
      if (next === font) break;
      font = next;
    }
    return null;
  } finally {
    clone.remove();
  }
}

/** 등번호·이름의 강제 줄바꿈을 제거하고 원래 이름 텍스트를 복원한다. */
function resetLineupSurnameBreaks(nameEl) {
  if (nameEl.classList.contains('has-number-line-break')) {
    moveLineupCaptainBadgeToPrefix(nameEl);
    nameEl.querySelector('.dp-lineup-name-text').textContent = nameEl.dataset.numberLineOriginal;
    delete nameEl.dataset.numberLineOriginal;
    nameEl.querySelector('.dp-lineup-number-break')?.remove();
    nameEl.classList.remove('has-number-line-break', 'has-four-name-lines');
  }
  const textEl = nameEl.querySelector('.dp-lineup-name-text[data-surname-breaks]');
  if (textEl) textEl.textContent = stripKoreanSurnameBreaks(textEl.dataset.surnameBreaks);
  nameEl.classList.remove('has-surname-breaks');
}

/** 기존 피팅을 끝낸 뒤, 등번호를 독립된 첫 줄로 두면 폰트가 더 커질 때만 채택한다. */
function improveLineupNameWithNumberLine(nameEl, labels, maxFont) {
  if (!canMeasureTextElement(nameEl) || !nameEl.querySelector('.dp-lineup-name-num')) return;
  const currentFont = parseFloat(getComputedStyle(nameEl).fontSize);
  if (!Number.isFinite(maxFont) || currentFont >= maxFont) return;
  const textEl = nameEl.querySelector('.dp-lineup-name-text');
  if (!textEl) return;
  const nameText = textEl.cloneNode(true);
  nameText.querySelector('.dp-lineup-captain-badge')?.remove();
  const raw = textEl.dataset.surnameBreaks || nameText.textContent;
  const candidates = computeLineupSurnameBreakCandidates(raw);
  if (!candidates.length) candidates.push(raw.trim().split(/\s+/));
  // 이름 자체가 2~3줄로 나뉘는 경우에만 번호 한 줄을 추가한다.
  const targets = getLineupNameNaturalWidthCollisionTargets(nameEl, labels);
  let best = null;
  for (const lines of candidates) {
    if (lines.length < 2 || lines.length > 3) continue;
    const prepare = clone => applyLineupNumberLine(clone, lines);
    const font = measureLineupNameCandidateFont(nameEl, null, targets, prepare, maxFont);
    if (font !== null && font > currentFont && (!best || font > best.font)) best = { font, lines };
  }
  if (!best) return;
  applyLineupNumberLine(nameEl, best.lines);
  nameEl.style.fontSize = `${best.font}px`;
  const wrap = getLineupNameWrap(nameEl) || nameEl.parentElement;
  nameEl.style.maxWidth = `${wrap.clientWidth}px`;
  lockLineupNameWidth(nameEl);
}

/**
 * 모든 충돌 보정이 끝난 뒤, 설정 폰트보다 작아진 라벨을 겹치지 않는 한도에서 다시 키운다.
 * 충돌 루프는 겹침이 풀릴 때까지 한 단계씩 줄이기만 하므로, 이웃 라벨이 나중에 줄어들어
 * 공간이 생겨도 먼저 줄어든 라벨은 작은 채로 남는다. 가장 작은 라벨부터 처리해 작은 쪽에
 * 먼저 공간을 준다. 후보는 기본 2줄과(있으면) 성 경계 3줄이며, 더 큰 폰트가 나오는 쪽을 쓴다.
 * 적용 후 실제 rect가 피치 밖이거나 무언가와 겹치면 원래 상태로 되돌린다.
 */
function regrowShrunkLineupNames(labels, configuredFonts) {
  const fontOf = el => parseFloat(getComputedStyle(el).fontSize);
  const shrunk = labels
    .filter(el => canMeasureTextElement(el) && Number.isFinite(configuredFonts.get(el))
      && fontOf(el) < configuredFonts.get(el) - 0.01)
    .sort((a, b) => fontOf(a) - fontOf(b));

  shrunk.forEach(el => {
    if (!canMeasureTextElement(el)) return;
    const current = fontOf(el);
    const maxFont = configuredFonts.get(el);
    const targets = getLineupNameNaturalWidthCollisionTargets(el, labels);
    const textEl = el.querySelector('.dp-lineup-name-text[data-surname-breaks]');
    const surnameCandidates = textEl ? computeLineupSurnameBreakCandidates(textEl.dataset.surnameBreaks) : [];

    let best = { font: measureLineupNameCandidateFont(el, null, targets, undefined, maxFont), lines: null };
    for (const surnameLines of surnameCandidates) {
      const splitFont = measureLineupNameCandidateFont(el, surnameLines, targets, undefined, maxFont);
      if (splitFont !== null && (best.font === null || splitFont > best.font)) best = { font: splitFont, lines: surnameLines };
    }
    if (best.font === null || best.font <= current) return;

    const saved = { html: el.innerHTML, className: el.className, css: el.style.cssText };
    resetLineupSurnameBreaks(el);
    moveLineupCaptainBadgeToPrefix(el);
    if (best.lines) applyLineupSurnameLines(el, best.lines);
    const wrap = getLineupNameWrap(el) || el.parentElement;
    el.style.whiteSpace = '';
    el.style.display = '';
    el.style.flexShrink = '';
    el.style.width = '';
    el.style.maxWidth = `${wrap.clientWidth}px`;
    el.style.fontSize = `${best.font}px`;
    lockLineupNameWidth(el);

    const rect = getDisplayLayoutRect(el);
    const unsafe = !canStayWithinLineupNameLayout(el)
      || hasLineupNamePitchOverflowForRect(rect, el, getLineupNamePitchPaddingPxForContext(el))
      || lineupNameCandidateRectCollides(rect, el, targets);
    if (unsafe) {
      el.innerHTML = saved.html;
      el.className = saved.className;
      el.style.cssText = saved.css;
    }
  });
}

/** 이웃을 두 줄로 바꿔 작은 글자를 키우되, 두 라벨의 전체 가독성은 낮추지 않는다. */
function regrowLineupNamesWithNeighborWrap(labels, configuredFonts) {
  const specialLines = '.has-surname-breaks, .has-number-line-break';
  for (const nameEl of labels) {
    if (!canMeasureTextElement(nameEl) || nameEl.matches(specialLines)) continue;
    const currentFont = parseFloat(getComputedStyle(nameEl).fontSize);
    const maxFont = configuredFonts.get(nameEl);
    if (!Number.isFinite(maxFont) || currentFont >= maxFont) continue;
    const originalRect = getDisplayLayoutRect(nameEl);
    const pitch = getLineupNameWrap(nameEl)?.closest('.dp-lineup-vertical-pitch');
    for (const neighbor of labels) {
      if (neighbor === nameEl || !canMeasureTextElement(neighbor) || neighbor.matches(specialLines)
        || getRenderedTextLineCount(neighbor) !== 1
        || getLineupNameWrap(neighbor)?.closest('.dp-lineup-vertical-pitch') !== pitch) continue;
      const neighborRect = getDisplayLayoutRect(neighbor);
      // 다른 줄의 라벨은 바꾸지 않고 같은 줄의 이웃만 후보로 삼는다.
      if (Math.abs(originalRect.top - neighborRect.top) > 1) continue;
      const targets = getLineupNameNaturalWidthCollisionTargets(nameEl, labels).filter(el => el !== neighbor);
      const largestFont = measureLineupNameCandidateFont(nameEl, null, targets, undefined, maxFont);
      if (largestFont === null || largestFont <= currentFont) continue;
      const nameStyle = nameEl.style.cssText;
      const neighborStyle = neighbor.style.cssText;
      const neighborFont = parseFloat(getComputedStyle(neighbor).fontSize);
      const neighborMax = configuredFonts.get(neighbor);
      if (!Number.isFinite(neighborMax)) continue;
      const originalMin = Math.min(currentFont / maxFont, neighborFont / neighborMax);
      const originalTotal = currentFont / maxFont + neighborFont / neighborMax;
      let best = null;
      try {
        for (let font = largestFont; font > currentFont; font -= TEXT_FIT_FONT_STEP_PX) {
          for (let otherFont = neighborFont; otherFont >= LINEUP_NAME_MIN_FONT_PX; otherFont -= TEXT_FIT_FONT_STEP_PX) {
            const min = Math.min(font / maxFont, otherFont / neighborMax);
            const total = font / maxFont + otherFont / neighborMax;
            // 10/12→11/11은 허용하지만, 차이만 줄이려고 10/10으로 낮추지는 않는다.
            if (min <= originalMin + 0.001 || total < originalTotal - 0.001
              || (best && (min < best.min - 0.001 || (Math.abs(min - best.min) < 0.001 && total <= best.total)))) continue;
            const wrap = getLineupNameWrap(nameEl) || nameEl.parentElement;
            nameEl.style.whiteSpace = '';
            nameEl.style.display = '';
            nameEl.style.flexShrink = '';
            nameEl.style.width = '';
            nameEl.style.maxWidth = `${wrap.clientWidth}px`;
            nameEl.style.fontSize = `${font}px`;
            lockLineupNameWidth(nameEl);
            const rect = getDisplayLayoutRect(nameEl);
            const center = (neighborRect.left + neighborRect.right) / 2;
            const available = center > (rect.left + rect.right) / 2 ? center - rect.right : rect.left - center;
            const width = Math.floor(Math.min(neighborRect.width - 1, available * 2));
            const minWidth = isBigLineupName(neighbor) ? getBigLineupNameMinWidthPx(neighbor) : LINEUP_NAME_MIN_WIDTH_PX;
            if (width < minWidth) continue;
            neighbor.style.whiteSpace = '';
            neighbor.style.display = '';
            neighbor.style.flexShrink = '';
            neighbor.style.width = `${width}px`;
            neighbor.style.maxWidth = `${width}px`;
            neighbor.style.fontSize = `${otherFont}px`;
            // 늘어난 높이가 원·이름·배지·피치 경계를 침범하는 후보는 제외한다.
            const accepted = getRenderedTextLineCount(neighbor) === 2 && [nameEl, neighbor].every(el => {
              const candidate = getDisplayLayoutRect(el);
              return canStayWithinLineupNameLayout(el)
                && !hasLineupNamePitchOverflowForRect(candidate, el, getLineupNamePitchPaddingPxForContext(el))
                && !lineupNameCandidateRectCollides(candidate, el, getLineupNameNaturalWidthCollisionTargets(el, labels));
            });
            if (accepted) {
              // 줄바꿈은 유지하면서 허용 폭의 남는 부분만 실제 글자 폭까지 줄인다.
              const previousWidth = neighbor.style.width;
              const height = getDisplayLayoutRect(neighbor).height;
              lockLineupNameWidth(neighbor);
              if (!canStayWithinLineupNameLayout(neighbor) || getDisplayLayoutRect(neighbor).height > height + 0.5
                || getDisplayLayoutRect(neighbor).width > width + 0.5) neighbor.style.width = previousWidth;
              best = { min, total, nameStyle: nameEl.style.cssText, neighborStyle: neighbor.style.cssText };
            }
          }
        }
      } finally {
        nameEl.style.cssText = best ? best.nameStyle : nameStyle;
        neighbor.style.cssText = best ? best.neighborStyle : neighborStyle;
      }
      if (best) break;
    }
  }
}

/** 등번호를 별도 첫 줄에 배치하고, 지정한 이름 줄과 마지막 토큰의 주장 배지를 적용한다. */
function applyLineupNumberLine(nameEl, lines) {
  const textEl = nameEl.querySelector('.dp-lineup-name-text');
  // 이름 끝에 있던 주장 배지가 텍스트 재구성 중 사라지지 않도록 잠시 옮긴다.
  moveLineupCaptainBadgeToPrefix(nameEl);
  nameEl.dataset.numberLineOriginal = stripKoreanSurnameBreaks(textEl.dataset.surnameBreaks || textEl.textContent);
  applyLineupSurnameLines(nameEl, lines);
  // 첫 줄에는 등번호만 표시하고 주장 배지는 이름 끝에 유지한다.
  moveLineupCaptainBadgeToLastToken(nameEl);
  const lineBreak = document.createElement('br');
  lineBreak.className = 'dp-lineup-number-break';
  textEl.before(lineBreak);
  nameEl.classList.add('has-number-line-break');
  nameEl.classList.toggle('has-four-name-lines', lines.length === 3);
}

/** Range API로 el 안 텍스트가 실제로 몇 개의 줄 사각형으로 렌더됐는지 읽어온다. */
function getTextLineRects(el) {
  if (!canMeasureTextElement(el) || !el.firstChild) return [];
  const range = document.createRange();
  try {
    range.selectNodeContents(el);
    return Array.from(range.getClientRects(), toDisplayLayoutRect).filter(rect => rect.width > 0 && rect.height > 0);
  } finally {
    range.detach && range.detach();
  }
}

/** getTextLineRects 결과를 세로 위치 기준으로 묶어 "줄" 단위 사각형 목록으로 합친다. */
function getMergedTextLines(el) {
  const rects = getTextLineRects(el)
    .sort((a, b) => (a.top - b.top) || (a.left - b.left));
  const lines = [];

  rects.forEach(rect => {
    const centerY = rect.top + (rect.height / 2);
    const tolerance = Math.max(1, rect.height * 0.35);
    const line = lines.find(item => Math.abs(item.centerY - centerY) <= tolerance);
    if (!line) {
      lines.push({
        top: rect.top,
        bottom: rect.bottom,
        left: rect.left,
        right: rect.right,
        centerY,
      });
      return;
    }
    line.top = Math.min(line.top, rect.top);
    line.bottom = Math.max(line.bottom, rect.bottom);
    line.left = Math.min(line.left, rect.left);
    line.right = Math.max(line.right, rect.right);
    line.centerY = line.top + ((line.bottom - line.top) / 2);
  });

  return lines;
}

/** 렌더된 줄들 중 가장 넓은 줄의 픽셀 폭. */
function measureMaxTextLineWidth(el) {
  const rects = getMergedTextLines(el);
  let maxLineWidth = 0;
  rects.forEach(rect => {
    const width = rect.right - rect.left;
    if (width > maxLineWidth) maxLineWidth = width;
  });
  return maxLineWidth;
}

/** 좌우 padding + border 합 — 텍스트 폭에 더해 box 전체 너비를 구할 때 사용. */
function getHorizontalChromeWidth(el) {
  const styles = getComputedStyle(el);
  return ['paddingLeft', 'paddingRight', 'borderLeftWidth', 'borderRightWidth']
    .reduce((sum, key) => sum + (parseFloat(styles[key]) || 0), 0);
}

/** el의 width를 현재 렌더된 텍스트의 실제 폭(+여백)에 딱 맞춰 고정. */
function lockTextElementWidth(el, bufferPx = 1) {
  const maxLineWidth = measureMaxTextLineWidth(el);
  if (maxLineWidth > 0) {
    el.style.width = `${Math.ceil(maxLineWidth + getHorizontalChromeWidth(el) + bufferPx)}px`;
  }
}

/** 이름 라벨 width를 실제 텍스트 폭으로 고정 (폰트 축소 후 박스를 다시 줄일 때 사용). */
function lockLineupNameWidth(nameEl) {
  lockTextElementWidth(nameEl, 1);
}

/** 현재 클램프(기본 2줄, 복합 성 분리 시 3줄)의 높이를 넘지 않는지. */
function canStayWithinLineupNameClamp(nameEl) {
  return nameEl.scrollHeight <= nameEl.clientHeight + 0.5;
}

/** 주장 배지가 이름 텍스트와 별도 줄로 밀리면 클램프 높이 계산만으로는 잘림을 감지하지 못한다.
 *  단, 배지가 등번호와 같은 prefix에 있으면(번호가 표시 중이면) 번호처럼 이름과 분리된 자기 줄을
 *  가져도 된다 — 일반 선수의 "번호 줄 / 이름 줄" 2줄 분리와 동일한 레이아웃을 주장에게도 허용하기
 *  위함. 번호가 꺼져 있어 배지 혼자 prefix에 남는 경우에만 기존처럼 이름과 같은 줄 공유를 강제한다. */
function lineupCaptainBadgeSharesTextLine(nameEl) {
  const badge = nameEl.querySelector('.dp-lineup-captain-badge');
  if (!badge) return true;
  const prefix = badge.closest('.dp-lineup-name-prefix');
  if (prefix && prefix.querySelector('.dp-lineup-name-num')) return true;
  const textEl = nameEl.querySelector(':scope > .dp-lineup-name-text');
  if (!canMeasureTextElement(textEl)) return true;
  const badgeRect = getDisplayLayoutRect(badge);
  return getMergedTextLines(textEl).some(line => (
    badgeRect.top < line.bottom - 0.5 && badgeRect.bottom > line.top + 0.5
  ));
}

// tryLineupNameNaturalSingleLine이 white-space:nowrap 1줄 모드로 확정한 라벨은 폭을 줄여도
// 줄바꿈이 일어나지 않아 scrollHeight가 절대 안 변한다 — canStayWithinLineupNameClamp가 항상
// true를 반환해, 실제로는 안 맞는 폭까지 깎여 overflow:hidden에 텍스트가 잘려 보이는 사고로
// 이어진다(예: "스티븐 안투네스" -> "스티"). nowrap 상태에서는 scrollWidth <= clientWidth로
// 실제 텍스트가 박스 안에 들어가는지 직접 검사한다.
/** 주장 배지가 이름과 같은 줄에 있고, 단일 줄 또는 줄 수 제한 내에서 가로 넘침 없이 표시되는지 검사한다. */
function canStayWithinLineupNameLayout(nameEl) {
  if (!lineupCaptainBadgeSharesTextLine(nameEl)) return false;
  if (getComputedStyle(nameEl).whiteSpace === 'nowrap') {
    return nameEl.scrollWidth <= nameEl.clientWidth + 0.5;
  }
  return canStayWithinLineupNameClamp(nameEl)
    && nameEl.scrollWidth <= nameEl.clientWidth + 0.5;
}

/** 실제로 렌더된 줄 수 (Range 기반, line-clamp 자체 줄 수가 아니라 실측치). */
function getRenderedTextLineCount(el) {
  const rects = getMergedTextLines(el);
  return rects.length || 1;
}

/** 팀칩 텍스트가 2줄 이내로 잘리지 않고 들어가는지 — fitTeamChip의 canFitFn으로 사용. */
function canStayWithinTwoTextLines(el) {
  return getRenderedTextLineCount(el) <= 2
    && el.scrollHeight <= el.clientHeight + 0.5
    && el.scrollWidth <= el.clientWidth + 0.5;
}

/** 이분탐색으로 el의 width를 canFitFn이 통과하는 한도 내 최소값까지 줄인다. */
function tightenTextElementWidth(el, minWidthPx, canFitFn) {
  if (!canMeasureTextElement(el) || typeof canFitFn !== 'function') return false;
  // 화면 배율 변환을 거친 rect 폭에는 76.00001처럼 부동소수 오차가 붙는다. 그대로 올림하면
  // 77이 되어 실제로는 한 픽셀도 못 줄였는데도 "줄였다(true)"를 반환하고, 호출 측 충돌 루프가
  // 매 패스 이 가짜 성공에 걸려 폰트 축소 단계에 영영 도달하지 못했다(경기 1528895 실측).
  const startWidth = getDisplayLayoutRect(el).width;
  const currentWidth = Math.ceil(startWidth - 0.01);
  if (!Number.isFinite(currentWidth) || currentWidth <= minWidthPx) return false;

  let low = minWidthPx;
  let high = currentWidth;
  let best = currentWidth;

  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    el.style.width = `${mid}px`;
    if (canFitFn(el)) {
      best = mid;
      high = mid - 1;
    } else {
      low = mid + 1;
    }
  }

  el.style.width = `${best}px`;
  // 계산상 값이 아니라 실제로 렌더된 폭이 줄었는지로 성공 여부를 판단한다.
  return getDisplayLayoutRect(el).width < startWidth - 0.5;
}

/** 일반(작은 캠) 이름 라벨 폭 좁히기. */
function tightenLineupNameWidth(nameEl) {
  return tightenTextElementWidth(nameEl, LINEUP_NAME_MIN_WIDTH_PX, canStayWithinLineupNameLayout);
}

// 1단계(tryLineupNameNaturalSingleLine)가 nowrap 1줄로 확정해둔 라벨인지 판별.
/** 이름 라벨이 white-space:nowrap으로 자연스러운 한 줄 너비를 사용하는 상태인지 반환한다. */
function isLineupNameInNaturalSingleLineMode(nameEl) {
  return !!nameEl && getComputedStyle(nameEl).whiteSpace === 'nowrap';
}

// 폰트를 줄이기 전에 우선 시도: nowrap/inline-block/고정폭을 모두 풀어 2단계(설정 폰트
// 그대로 2줄 클램프)로 되돌린다. 폰트 크기를 유지하는 게 한 줄 유지보다 우선이기 때문에,
// 충돌 보정 루프에서 폭 좁히기가 실패하면 폰트 축소보다 이 복귀를 먼저 시도해야 한다.
/** 자연 한 줄 모드의 인라인 폭·줄바꿈 설정을 해제하고 기본 줄 수 제한에 맞춰 이름을 다시 보정한다. */
function revertLineupNameToClampMode(nameEl) {
  nameEl.style.maxWidth = '';
  nameEl.style.whiteSpace = '';
  nameEl.style.display = '';
  nameEl.style.flexShrink = '';
  nameEl.style.width = '';
  fitLineupNameSelf(nameEl);
}

/** 큰 캠(layout-big) 라인업 안의 이름 라벨인지 — 작은 캠과 보정 강도/하한선이 다르다. */
function isBigLineupName(nameEl) {
  return !!nameEl?.closest('.layout-big .lp-lineup');
}

/** 큰 캠 이름 라벨의 최소 폭 — wrap 폭의 58%, 단 30~44px 범위로 clamp. */
function getBigLineupNameMinWidthPx(nameEl) {
  const wrap = nameEl?.closest('.dp-lineup-name-wrap');
  const wrapWidth = wrap ? Math.floor(getDisplayLayoutRect(wrap).width) : 0;
  if (!Number.isFinite(wrapWidth) || wrapWidth <= 0) return LINEUP_NAME_MIN_WIDTH_PX;
  return Math.max(30, Math.min(LINEUP_NAME_MIN_WIDTH_PX, Math.floor(wrapWidth * 0.58)));
}

/** 큰 캠 이름 라벨 폭 좁히기 (최소 폭이 wrap 크기에 비례). */
function tightenBigLineupNameWidth(nameEl) {
  return tightenTextElementWidth(nameEl, getBigLineupNameMinWidthPx(nameEl), canStayWithinLineupNameLayout);
}

/** 자기 박스 안에서(2줄 클램프 기준) 넘치면 폰트를 줄이고, 끝나면 width를 텍스트에 맞게 고정. */
function fitLineupNameSelf(nameEl) {
  if (!canMeasureTextElement(nameEl) || !nameEl.firstChild) return;
  let safety = 0;
    while (safety < 16 && !canStayWithinLineupNameLayout(nameEl)) {
      if (!shrinkTextElement(nameEl, LINEUP_NAME_MIN_FONT_PX)) break;
      safety += 1;
  }
  lockLineupNameWidth(nameEl);
}

/** 일반 이름 라벨 폰트 한 단계 축소 + 재고정. */
function shrinkLineupName(nameEl) {
  if (!shrinkTextElement(nameEl, LINEUP_NAME_MIN_FONT_PX)) return false;
  fitLineupNameSelf(nameEl);
  return true;
}

/** 큰 캠 이름 라벨 폰트 한 단계 축소 + 재고정 + 폭 재타이트닝. */
function shrinkBigLineupName(nameEl) {
  if (!shrinkTextElement(nameEl, LINEUP_NAME_MIN_FONT_PX)) return false;
  fitLineupNameSelf(nameEl);
  tightenBigLineupNameWidth(nameEl);
  return true;
}

/** 이름 라벨을 감싸는 위치 결정 wrap(.dp-lineup-name-wrap) 엘리먼트. */
function getLineupNameWrap(nameEl) {
  return nameEl?.closest('.dp-lineup-name-wrap') || null;
}

/** 이전 패스에서 줬던 마진 보정값(피치 경계 회피용)을 초기화. */
function resetLineupNameWrapOffset(nameEl) {
  const wrap = getLineupNameWrap(nameEl);
  if (!wrap) return;
  wrap.style.marginLeft = '';
  wrap.style.marginTop = '';
}

/** 이름 라벨이 피치 경계를 4방향으로 얼마나 넘어가는지(px). 안 넘으면 0. 측정 불가 시 null. */
function getLineupNamePitchOverflow(nameEl, paddingPx = LINEUP_NAME_PITCH_PADDING_PX) {
  const wrap = getLineupNameWrap(nameEl);
  const pitch = wrap?.closest('.dp-lineup-vertical-pitch');
  if (!wrap || !pitch || !canMeasureTextElement(nameEl) || !canMeasureTextElement(pitch)) return null;

  const wrapRect = getDisplayLayoutRect(nameEl);
  const pitchRect = getDisplayLayoutRect(pitch);
  return {
    left: Math.max(0, (pitchRect.left + paddingPx) - wrapRect.left),
    right: Math.max(0, wrapRect.right - (pitchRect.right - paddingPx)),
    top: Math.max(0, (pitchRect.top + paddingPx) - wrapRect.top),
    bottom: Math.max(0, wrapRect.bottom - (pitchRect.bottom - paddingPx)),
  };
}

/** 4방향 중 어느 쪽이든 피치 경계를 0.5px 넘게 넘어가면 true. */
function hasLineupNamePitchOverflow(nameEl, paddingPx = LINEUP_NAME_PITCH_PADDING_PX) {
  const overflow = getLineupNamePitchOverflow(nameEl, paddingPx);
  return !!(overflow && (overflow.left > 0.5 || overflow.right > 0.5 || overflow.top > 0.5 || overflow.bottom > 0.5));
}

/** 큰 캠은 더 넓은 피치 경계 패딩을 쓴다. */
function getLineupNamePitchPaddingPxForContext(nameEl) {
  return isBigLineupName(nameEl) ? BIG_LINEUP_NAME_PITCH_PADDING_PX : LINEUP_NAME_PITCH_PADDING_PX;
}

/** 위/아래로 피치 경계를 넘으면 wrap에 marginTop을 줘서 안쪽으로 밀어넣는다 (큰 캠 전용 보정). */
function nudgeLineupNameWrapVerticallyWithinPitch(nameEl, paddingPx = getLineupNamePitchPaddingPxForContext(nameEl)) {
  const wrap = getLineupNameWrap(nameEl);
  const overflow = getLineupNamePitchOverflow(nameEl, paddingPx);
  if (!wrap || !overflow) return false;

  let deltaY = 0;
  if (overflow.top > 0.5) deltaY += overflow.top + 1;
  if (overflow.bottom > 0.5) deltaY -= overflow.bottom + 1;
  if (Math.abs(deltaY) < 0.5) return false;

  const currentMarginTop = parseFloat(wrap.style.marginTop) || 0;
  wrap.style.marginTop = `${currentMarginTop + deltaY}px`;
  return true;
}

/** marginTop 보정이 더 이상 필요 없어졌으면(현재 크기로도 경계 안에 들어가면) 되돌린다. */
function relaxLineupNameWrapVerticalOffsetIfPossible(nameEl, paddingPx = getLineupNamePitchPaddingPxForContext(nameEl)) {
  const wrap = getLineupNameWrap(nameEl);
  if (!wrap) return false;

  const currentMarginTop = parseFloat(wrap.style.marginTop) || 0;
  if (Math.abs(currentMarginTop) < 0.5) return false;

  const previousMarginTop = wrap.style.marginTop;
  wrap.style.marginTop = '';
  const overflow = getLineupNamePitchOverflow(nameEl, paddingPx);
  const baselineFits = !!overflow && overflow.top <= 0.5 && overflow.bottom <= 0.5;
  if (baselineFits) return true;

  wrap.style.marginTop = previousMarginTop;
  return false;
}

/** 큰 캠/작은 캠에 맞는 폭 좁히기 함수를 골라 호출. */
function tightenLineupNameWidthForContext(nameEl) {
  return isBigLineupName(nameEl) ? tightenBigLineupNameWidth(nameEl) : tightenLineupNameWidth(nameEl);
}

/** 이름 라벨이 피치 경계를 넘으면 폭 좁히기 → 수직 nudge(큰 캠) → 폰트 축소 순으로 안에 들어올 때까지 보정. */
function fitLineupNameWithinPitchBounds(nameEl) {
  if (!canMeasureTextElement(nameEl)) return false;

  const paddingPx = getLineupNamePitchPaddingPxForContext(nameEl);
  let changed = false;
  let safety = 0;
    while (safety < 16 && hasLineupNamePitchOverflow(nameEl, paddingPx)) {
      const overflow = getLineupNamePitchOverflow(nameEl, paddingPx);
      const horizontalOverflow = overflow && (overflow.left > 0.5 || overflow.right > 0.5);
      const verticalOverflow = overflow && (overflow.top > 0.5 || overflow.bottom > 0.5);

    if (horizontalOverflow && tightenLineupNameWidthForContext(nameEl)) {
      changed = true;
      safety += 1;
      continue;
    }

    if (verticalOverflow && isBigLineupName(nameEl) && nudgeLineupNameWrapVerticallyWithinPitch(nameEl, paddingPx)) {
      changed = true;
      safety += 1;
      continue;
    }

    if (!shrinkLineupName(nameEl)) break;
    changed = true;
    safety += 1;
  }

  // 큰 화면에서 하단 GK 라벨이 두 줄→한 줄로 줄어든 뒤에도 이전의 위쪽 보정값이 남아
  // 얼굴 위로 말려 올라오지 않게, 현재 크기에서 기본 위치가 다시 가능하면 되돌린다.
  if (isBigLineupName(nameEl) && relaxLineupNameWrapVerticalOffsetIfPossible(nameEl, paddingPx)) {
    changed = true;
  }

  return changed;
}

/** 두 라벨(또는 wrap)의 bounding rect가 실제로 겹치는지 (1px 여유). */
function wrapsOverlap(leftWrap, rightWrap) {
  return lineupRectsOverlap(getDisplayLayoutRect(leftWrap), getDisplayLayoutRect(rightWrap));
}

// 한 번 측정한 사각형을 여러 상대와 비교할 수 있도록 DOM 조회를 분리한다. 두 사각형은 같은 레이아웃 좌표계여야 한다.
function lineupRectsOverlap(leftRect, rightRect) {
  return leftRect.left < rightRect.right - 1
    && leftRect.right > rightRect.left + 1
    && leftRect.top < rightRect.bottom - 1
    && leftRect.bottom > rightRect.top + 1;
}

/**
 * 겹치는 두 라벨 중 먼저 줄여야 할 쪽 — 폰트가 더 큰 쪽, 같으면 더 넓은 쪽, 그다음 텍스트 더 긴 쪽,
 * 그래도 같으면 더 아래쪽. 폰트가 큰 쪽부터 줄여야 한쪽만 최소 폰트까지 몰려 작아지지 않고
 * 두 라벨이 비슷한 크기로 맞춰진다(가장 작은 라벨을 최대한 크게).
 */
function chooseWrapToShrink(leftWrap, rightWrap) {
  const leftRect = getDisplayLayoutRect(leftWrap);
  const rightRect = getDisplayLayoutRect(rightWrap);
  const leftName = leftWrap.matches?.('.dp-lineup-name') ? leftWrap : leftWrap.querySelector('.dp-lineup-name');
  const rightName = rightWrap.matches?.('.dp-lineup-name') ? rightWrap : rightWrap.querySelector('.dp-lineup-name');
  const leftFont = leftName ? parseFloat(getComputedStyle(leftName).fontSize) : NaN;
  const rightFont = rightName ? parseFloat(getComputedStyle(rightName).fontSize) : NaN;
  if (Number.isFinite(leftFont) && Number.isFinite(rightFont) && Math.abs(leftFont - rightFont) >= 0.5) {
    return leftFont > rightFont ? leftWrap : rightWrap;
  }
  if (Math.abs(leftRect.width - rightRect.width) > 1) {
    return leftRect.width > rightRect.width ? leftWrap : rightWrap;
  }

  const leftLen = String(leftName?.textContent || '').trim().length;
  const rightLen = String(rightName?.textContent || '').trim().length;
  if (leftLen !== rightLen) return leftLen > rightLen ? leftWrap : rightWrap;

  return leftRect.top > rightRect.top ? leftWrap : rightWrap;
}

/**
 * 큰 캠 라인업 축소 시에만 추가로 도는 보정 패스.
 * 기본 pill 로직이 끝난 뒤에도 남는 충돌만 대상으로 폭 축소 → 폰트 축소 순서로 한 번 더 정리한다.
 */
function fitResidualBigLineupNameCollisions(labels) {
  const bigLabels = labels.filter(nameEl => isBigLineupName(nameEl) && canMeasureTextElement(nameEl));
  if (bigLabels.length < 2) return;

  let pass = 0;
  while (pass < 24) {
    let changed = false;

    for (let i = 0; i < bigLabels.length; i += 1) {
      for (let j = i + 1; j < bigLabels.length; j += 1) {
        const leftEl = bigLabels[i];
        const rightEl = bigLabels[j];
        if (!canMeasureTextElement(leftEl) || !canMeasureTextElement(rightEl)) continue;
        if (!wrapsOverlap(leftEl, rightEl)) continue;

        const primaryEl = chooseWrapToShrink(leftEl, rightEl);
        const secondaryEl = primaryEl === leftEl ? rightEl : leftEl;

        if ((primaryEl && tightenBigLineupNameWidth(primaryEl))
          || (secondaryEl && tightenBigLineupNameWidth(secondaryEl))) {
          changed = true;
          break;
        }

        if ((primaryEl && shrinkBigLineupName(primaryEl))
          || (secondaryEl && shrinkBigLineupName(secondaryEl))) {
          changed = true;
          break;
        }
      }
      if (changed) break;
    }

    if (!changed) break;
    pass += 1;
  }
}

/** 이름 라벨이 홈/원정 어느 쪽인지 — wrap의 is-home/is-away 클래스로 판별. */
function getLineupNameSide(nameEl) {
  const wrap = getLineupNameWrap(nameEl);
  if (!wrap) return '';
  if (wrap.classList.contains('is-home')) return 'home';
  if (wrap.classList.contains('is-away')) return 'away';
  return '';
}

/** 상대팀 노드의 배지/평점 — 충돌 검사 시 "양보하면 안 되는" 우선순위 대상. */
function getOpposingLineupBadgeTargets(nameEl) {
  const side = getLineupNameSide(nameEl);
  const pitch = nameEl?.closest('.dp-lineup-vertical-pitch');
  if (!side || !pitch) return [];

  const opposingSide = side === 'home' ? 'away' : 'home';
  return Array.from(
    pitch.querySelectorAll(`.dp-lineup-node.is-${opposingSide} .dp-node-badge, .dp-lineup-node.is-${opposingSide} .dp-node-rating, .dp-lineup-sub-layer.is-${opposingSide} .dp-node-badge`)
  ).filter(target => canMeasureTextElement(target));
}

/** 교체/어시스트 배지처럼 이름 라벨이 절대 가리면 안 되는 우선순위 배지들. */
function getPriorityLineupBadgeTargets(nameEl) {
  const pitch = nameEl?.closest('.dp-lineup-vertical-pitch');
  if (!pitch) return [];

  return Array.from(
    pitch.querySelectorAll('.dp-node-sub-in, .dp-node-sub-out, .dp-node-assist')
  ).filter(target => canMeasureTextElement(target));
}

/** 같은 피치 안 양 팀 팀칩(이름/입력버튼) — 충돌 검사 대상. */
function getTeamChipTargetsForLineupName(nameEl) {
  const pitch = nameEl?.closest('.dp-lineup-vertical-pitch');
  if (!pitch) return [];

  return Array.from(
    pitch.querySelectorAll('.dp-lineup-team-main, .dp-lineup-team-chip .dp-side-edit-btn')
  ).filter(target => canMeasureTextElement(target));
}

/** 자기 팀 팀칩만 — getTeamChipTargetsForLineupName과 달리 side로 필터링. */
function getOwnTeamChipTargetsForLineupName(nameEl) {
  const side = getLineupNameSide(nameEl);
  const pitch = nameEl?.closest('.dp-lineup-vertical-pitch');
  if (!side || !pitch) return [];

  return Array.from(
    pitch.querySelectorAll(`.dp-lineup-team-chip.is-${side} .dp-lineup-team-main, .dp-lineup-team-chip.is-${side} .dp-side-edit-btn`)
  ).filter(target => canMeasureTextElement(target));
}

// 동일 피치 안에서 이 라벨의 선수를 제외한 나머지 선수 원(node 자체)을 반환한다.
// name-wrap과 node는 동일한 data-player-id를 가지므로 이것으로 자기 원을 구분한다.
/** 같은 피치에서 충돌을 검사할 다른 선수 원들을 모은다. 본인은 ID로, ID 0이면 원래 이름·진영으로 제외한다. */
function getSiblingNodeCirclesForLabel(nameEl) {
  const nameWrap = getLineupNameWrap(nameEl);
  const playerId = nameWrap?.dataset?.playerId;
  const playerOrigName = nameWrap?.dataset?.playerOrigName || '';
  const playerSide = getLineupNameSide(nameEl);
  const pitch = nameWrap?.closest('.dp-lineup-vertical-pitch');
  if (!pitch) return [];

  return Array.from(pitch.querySelectorAll('.dp-lineup-node'))
    .filter(node => {
      if (!canMeasureTextElement(node)) return false;
      if (playerId && playerId !== '0' && node.dataset.playerId === playerId) return false;
      if (playerId === '0' && playerOrigName && node.dataset.playerId === '0') {
        const nodeSide = node.classList.contains('is-home')
          ? 'home'
          : node.classList.contains('is-away') ? 'away' : '';
        if (node.dataset.playerOrigName === playerOrigName
          && (!playerSide || !nodeSide || nodeSide === playerSide)) {
          return false;
        }
      }
      return true;
    });
}

/** badgeTargets와 겹치는 동안 큰 캠 라벨을 (폰트 축소 → 폭 축소 순으로) 반복 보정. */
function shrinkBigLineupNameForBadgeCollision(nameEl, badgeTargets) {
  let changed = false;
  let safety = 0;

  while (safety < 12
    && canMeasureTextElement(nameEl)
    && Array.isArray(badgeTargets)
    && badgeTargets.length
    && elementOverlapsAny(nameEl, badgeTargets)) {
    if (shrinkBigLineupName(nameEl)) {
      fitLineupNameWithinPitchBounds(nameEl);
      changed = true;
      safety += 1;
      continue;
    }

    if (tightenBigLineupNameWidth(nameEl)) {
      fitLineupNameWithinPitchBounds(nameEl);
      changed = true;
      safety += 1;
      continue;
    }

    break;
  }

  return changed;
}

/** 큰 캠 잔여 보정: 이름 라벨이 교체/어시 우선순위 배지를 가리면 라벨을 줄인다. */
function fitBigLineupNameAgainstPriorityBadges(labels) {
  const bigLabels = labels.filter(nameEl => isBigLineupName(nameEl) && canMeasureTextElement(nameEl));
  if (!bigLabels.length) return;

  let pass = 0;
  while (pass < 24) {
    let changed = false;

    for (const nameEl of bigLabels) {
      if (!canMeasureTextElement(nameEl)) continue;
      const badgeTargets = getPriorityLineupBadgeTargets(nameEl);
      if (!badgeTargets.length) continue;
      if (!elementOverlapsAny(nameEl, badgeTargets)) continue;

      if (shrinkBigLineupNameForBadgeCollision(nameEl, badgeTargets)) {
        changed = true;
        break;
      }
    }

    if (!changed) break;
    pass += 1;
  }
}

/** 큰 캠 잔여 보정: 다른 이름 라벨과 겹치는 라벨을 줄인다. */
function fitBigLineupNameAgainstOtherLabels(labels) {
  const bigLabels = labels.filter(nameEl => isBigLineupName(nameEl) && canMeasureTextElement(nameEl));
  if (!bigLabels.length) return;

  let pass = 0;
  while (pass < 24) {
    let changed = false;

    for (const nameEl of bigLabels) {
      if (!canMeasureTextElement(nameEl)) continue;
      const labelTargets = labels.filter(target => target !== nameEl && canMeasureTextElement(target));
      if (!labelTargets.length) continue;
      if (!elementOverlapsAny(nameEl, labelTargets)) continue;

      if (shrinkBigLineupNameForBadgeCollision(nameEl, labelTargets)) {
        changed = true;
        break;
      }
    }

    if (!changed) break;
    pass += 1;
  }
}

/** 큰 캠 잔여 보정: 이름 라벨이 (상대팀) 팀칩과 겹치면 줄인다. 자기 팀칩과의 충돌은 팀칩 쪽이 양보. */
function fitBigLineupNameAgainstTeamChips(labels) {
  const bigLabels = labels.filter(nameEl => isBigLineupName(nameEl) && canMeasureTextElement(nameEl));
  if (!bigLabels.length) return;

  let pass = 0;
  while (pass < 24) {
    let changed = false;

    for (const nameEl of bigLabels) {
      if (!canMeasureTextElement(nameEl)) continue;
      const chipTargets = getTeamChipTargetsForLineupName(nameEl);
      if (!chipTargets.length) continue;
      if (!elementOverlapsAny(nameEl, chipTargets)) continue;

      const ownChipTargets = getOwnTeamChipTargetsForLineupName(nameEl);
      const foreignChipTargets = chipTargets.filter(target => !ownChipTargets.includes(target));
      const overlapsOwnChipOnly = elementOverlapsAny(nameEl, ownChipTargets)
        && !elementOverlapsAny(nameEl, foreignChipTargets);
      // 자기 팀 칩과의 충돌은 이름을 올리거나 줄이지 말고,
      // 마지막 team-chip fitting 패스가 칩 쪽을 가장자리로 물리도록 맡긴다.
      // 특히 하단 원정 GK는 이 편이 라벨 기준선을 안정적으로 지킨다.
      if (overlapsOwnChipOnly) continue;

      if (shrinkBigLineupNameForBadgeCollision(nameEl, chipTargets)) {
        changed = true;
        break;
      }
    }

    if (!changed) break;
    pass += 1;
  }
}

/** 큰 캠 잔여 보정: 이름 라벨이 상대팀 노드의 배지/평점을 가리면 줄인다. */
function fitBigLineupNameAgainstOpposingBadges(labels) {
  const bigLabels = labels.filter(nameEl => isBigLineupName(nameEl) && canMeasureTextElement(nameEl));
  if (!bigLabels.length) return;

  let pass = 0;
  while (pass < 24) {
    let changed = false;

    for (const nameEl of bigLabels) {
      if (!canMeasureTextElement(nameEl)) continue;
      const badgeTargets = getOpposingLineupBadgeTargets(nameEl);
      if (!badgeTargets.length) continue;
      if (!elementOverlapsAny(nameEl, badgeTargets)) continue;

      if (shrinkBigLineupNameForBadgeCollision(nameEl, badgeTargets)) {
        changed = true;
        break;
      }
    }

    if (!changed) break;
    pass += 1;
  }
}

// 이름 라벨이 다른 선수의 바둑알(원) 자체와 겹칠 때 감지·보정한다.
// 기존 시스템이 라벨-라벨, 라벨-배지만 감지하고 라벨-원은 놓치던 gap을 메운다.
//
// 판정 기준: 이름 pill의 "텍스트 실제 표시 영역"이 바둑알(원)과 실제로 겹쳐야만 발동한다.
//   - pill 좌우 패딩(6px) + 상하 패딩(2px)을 뺀 텍스트 내부 rect 사용
//   - 원의 border-radius:50% 코너 빈 공간은 실제 원-사각형 충돌 알고리즘으로 제외
//     (중심점에서 텍스트 rect 최근접점까지의 거리 < 반지름 → 실제 겹침)
//   - AABB만 쓰면 코너 투명 공간 때문에 false positive가 발생하므로 이 방식이 정확함
/** 이름의 패딩을 뺀 텍스트 영역이 다른 선수 원의 반지름 절반 안쪽까지 침범하는지 판정한다. */
function nameOverlapsNodeCircleSignificantly(nameEl, nodeEl) {
  if (!canMeasureTextElement(nameEl) || !canMeasureTextElement(nodeEl)) return false;
  return nameRectOverlapsNodeCircleSignificantly(getDisplayLayoutRect(nameEl), nodeEl);
}

/**
 * nameOverlapsNodeCircleSignificantly의 rect 버전 — 아직 적용하지 않은 가상의 라벨 rect에도 쓸 수 있다.
 * 자연 1줄 시도(tryLineupNameNaturalSingleLine)가 원과의 겹침을 이 마지막 단계와 같은 기준으로
 * 판정하도록 공유한다. 기준이 다르면 1줄이 원 가장자리를 스치기만 해도 거절되고, 대신 선택된
 * 2줄이 원을 더 깊게 덮어 결국 폰트까지 줄어드는 역전이 생긴다.
 */
function nameRectOverlapsNodeCircleSignificantly(nr, nodeEl) {
  if (!canMeasureTextElement(nodeEl)) return false;
  const cr = getDisplayLayoutRect(nodeEl);
  // pill 패딩 제외한 텍스트 표시 영역
  const tL = nr.left + 6, tR = nr.right - 6;
  const tT = nr.top + 2,  tB = nr.bottom - 2;
  if (tR <= tL + 0.5 || tB <= tT + 0.5) return false;
  // 바둑알 중심 + 반지름 (getBoundingClientRect는 transform 적용 후 뷰포트 좌표)
  const cX = (cr.left + cr.right) / 2;
  const cY = (cr.top + cr.bottom) / 2;
  const radius = (cr.right - cr.left) / 2;
  // 텍스트 rect에서 원 중심까지의 최단 거리 (원-사각형 충돌 표준 알고리즘)
  const nearX = Math.max(tL, Math.min(cX, tR));
  const nearY = Math.max(tT, Math.min(cY, tB));
  const dist = Math.sqrt((cX - nearX) ** 2 + (cY - nearY) ** 2);
  // 원 반지름의 50% 경계에서 3px 더 들어왔을 때만 발동.
  // 라벨 테두리나 바둑알 테두리가 아주 살짝 닿는 수준은 무시하고,
  // 이름 텍스트가 바둑알 안쪽 중심부에 확실히 겹칠 때만 축소한다.
  // 자연 1줄 선택과 최종 충돌 보정에 같은 여유를 적용해 불필요한 줄바꿈·축소를 막는다.
  return dist < Math.max(1, radius * 0.5 - 3);
}

/** circles 중 하나라도 nameEl과 의미 있게 겹치면 true. */
function nameOverlapsAnyNodeCircle(nameEl, circles) {
  return circles.some(node => nameOverlapsNodeCircleSignificantly(nameEl, node));
}

/** 다른 선수 원과 겹치는 라벨을 폰트→폭→(큰 캠만) 수직 nudge 순으로 보정. 기존 패스가 놓친 gap 보완용. */
function fitLineupNamesAgainstNodeCircles(labels) {
  labels.forEach(nameEl => {
    if (!canMeasureTextElement(nameEl)) return;
    const circles = getSiblingNodeCirclesForLabel(nameEl);
    if (!circles.length || !nameOverlapsAnyNodeCircle(nameEl, circles)) return;

    let safety = 0;
    while (safety < 8 && canMeasureTextElement(nameEl) && nameOverlapsAnyNodeCircle(nameEl, circles)) {
      if (shrinkTextElement(nameEl, LINEUP_NAME_MIN_FONT_PX)) {
        fitLineupNameSelf(nameEl);
        fitLineupNameWithinPitchBounds(nameEl);
        safety++;
        continue;
      }
      if (tightenLineupNameWidthForContext(nameEl)) {
        fitLineupNameWithinPitchBounds(nameEl);
        safety++;
        continue;
      }
      // 위 두 방법이 모두 한계에 달하면 큰 캠에서만 수직 nudge를 마지막 수단으로 사용.
      if (isBigLineupName(nameEl)) nudgeLineupNameWrapVerticallyWithinPitch(nameEl);
      break;
    }
  });
}

/**
 * 벤치 패널 하단 감독 이름(홈/원정 두 칸이 한 줄을 나눠 씀) 텍스트가 넘치면 폰트를 점진 축소.
 *
 * 주심/대회/경기장/킥오프는 더 이상 이 폭 좁은 다단 레이아웃을 쓰지 않는다 — 캠 큰 메뉴
 * 경기 정보 패널과 동일하게 .dp-bench-info 안에서 한 줄씩(.mi-row/.mi-value) 표시되고,
 * .mi-value 자체가 CSS로 overflow:hidden + text-overflow:ellipsis를 처리하므로
 * (css/panels/bench-injury.css: .dp-bench-info .mi-value) 별도의 JS 폰트 축소가 필요 없다.
 */
function fitBenchFooterNames(root) {
  const scope = root || document;
  scope.querySelectorAll('.dp-bench-footer .dp-coach-name').forEach(nameEl => {
    if (!nameEl || nameEl.classList.contains('dp-coach-editing')) return;
    nameEl.style.fontSize = '';
    if (!canMeasureTextElement(nameEl)) return;

    let safety = 0;
    while (safety < 12) {
      const overflow = nameEl.scrollWidth > nameEl.clientWidth + 0.5;
      if (!overflow) break;
      if (!shrinkTextElement(nameEl, BENCH_FOOTER_MIN_FONT_PX)) break;
      safety += 1;
    }
  });
}

// ─── 벤치/부상 패널 높이 균형 ────────────────────────────────────────────
// 벤치 패널과 부상자 패널은 같은 컬럼을 나눠 쓰는데, 한쪽 명단이 짧으면 그만큼 남는 공간을
// 다른 쪽이 넘칠 때 빌려 쓸 수 있도록 flex-basis(height)를 동적으로 재배분한다.

/** margin까지 포함한 엘리먼트 바깥쪽 전체 높이. */
function getPanelOuterHeight(el) {
  if (!el) return 0;
  const style = getComputedStyle(el);
  return getDisplayLayoutRect(el).height
    + (parseFloat(style.marginTop) || 0)
    + (parseFloat(style.marginBottom) || 0);
}

/** 상하 padding 합. */
function getPanelPaddingY(el) {
  if (!el) return 0;
  const style = getComputedStyle(el);
  return (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0);
}

/** 리스트 안 실제 항목들이 차지하는 콘텐츠 높이(스크롤 유무 무관하게 실측). */
function getListContentHeight(list) {
  if (!list) return 0;
  const style = getComputedStyle(list);
  const paddingY = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0);
  const children = Array.from(list.children);
  if (!children.length) return paddingY;
  const listRect = getDisplayLayoutRect(list);
  const measuredBottom = children.reduce((maxBottom, child) => (
    Math.max(
      maxBottom,
      (getDisplayLayoutRect(child).bottom - listRect.top) + list.scrollTop
    )
  ), 0);
  return Math.max(paddingY, measuredBottom + (parseFloat(style.paddingBottom) || 0));
}

/** 패널 안 dp-split의 양쪽 컬럼 중 더 긴 쪽 기준 — 헤더+콘텐츠를 다 보여주려면 필요한 최소 높이. */
function getPanelSplitMinHeight(splitEl) {
  if (!splitEl) return 0;
  const columns = Array.from(splitEl.children).filter(child => child.classList.contains('dp-col'));
  if (!columns.length) return 0;

  return Math.max(...columns.map(column => {
    const header = column.querySelector('.dp-side-header');
    const list = column.querySelector('.dp-list');
    return getPanelOuterHeight(header) + getListContentHeight(list);
  }));
}

/** 패널의 현재 높이 대비 필요 높이 — spare(남는 만큼)/deficit(모자란 만큼)로 환산. */
function getPanelSplitMetrics(panel) {
  const split = panel?.querySelector('.dp-split');
  if (!split) return { current: 0, required: 0, spare: 0, deficit: 0 };
  const current = getDisplayLayoutRect(split).height;
  const required = getPanelSplitMinHeight(split);
  return {
    current,
    required,
    spare: Math.max(0, current - required),
    deficit: Math.max(0, required - current),
  };
}

/** 패널 전체 높이 중 dp-split을 제외한 나머지(타이틀 등 chrome) 높이. */
function getPanelChromeHeight(panel) {
  if (!panel) return 0;
  const split = panel.querySelector('.dp-split');
  const panelHeight = getDisplayLayoutRect(panel).height;
  const splitHeight = split ? getDisplayLayoutRect(split).height : 0;
  return Math.max(0, panelHeight - splitHeight);
}

// 미출전 선수 명단이 교체 명단에 밀려 완전히 사라지지 않도록 보장하는 최소 줄 수.
// 결장자가 없는 팀은 "결장자 없음" 안내 1줄만, 있는 팀은 최소 3줄 분량의 공간을 항상 확보한다.
const INJURY_PANEL_MIN_ROWS_EMPTY = 1;
const INJURY_PANEL_MIN_ROWS_WITH_ITEMS = 3;

/**
 * .dp-item 한 줄의 실제 높이(px). benchInjuryNameSize 설정에 따라 폰트가 커지면 이 값도
 * 같이 커져야 최소 높이 보장이 실제 화면 크기와 어긋나지 않는다. 화면에 이미 렌더된 .dp-item이
 * 있으면 그 실측값을 쓰고(래핑된 긴 이름 등 실제 상황 반영), 없으면(양쪽 다 결장자 0명) CSS
 * 변수(--dp-item-name-size, 기본 13px)와 .dp-item의 line-height:1.5 + 상하 padding 4px로 추정한다.
 */
function estimateDpItemRowHeight(panel) {
  const sample = panel?.querySelector('.dp-item')
    || document.querySelector('#benchPanel .dp-item, #injuryPanel .dp-item');
  if (sample) {
    const rect = getDisplayLayoutRect(sample);
    if (rect.height > 0) return rect.height;
  }
  const fontSize = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--dp-item-name-size')) || 13;
  return fontSize * 1.5 + 4;
}

/**
 * 미출전 선수 명단(injuryPanel)의 dp-split이 절대 이보다 작아지면 안 되는 최소 높이.
 * 컬럼(홈/원정)별로 결장자가 있으면 INJURY_PANEL_MIN_ROWS_WITH_ITEMS줄, 없으면
 * INJURY_PANEL_MIN_ROWS_EMPTY줄만큼의 공간 + 헤더 높이를 요구하고, 두 컬럼 중 더 큰 쪽을 채택한다
 * (dp-split은 홈/원정 컬럼이 같은 높이를 공유하므로).
 */
function getInjuryPanelMinSplitHeight(injuryPanel) {
  const split = injuryPanel?.querySelector('.dp-split');
  if (!split) return 0;
  const rowHeight = estimateDpItemRowHeight(injuryPanel);
  const columns = Array.from(split.children).filter(child => child.classList.contains('dp-col'));
  if (!columns.length) return rowHeight * INJURY_PANEL_MIN_ROWS_EMPTY;

  return Math.max(...columns.map(column => {
    const header = column.querySelector('.dp-side-header');
    const list = column.querySelector('.dp-list');
    const hasItems = !!list?.querySelector('.dp-item');
    const rows = hasItems ? INJURY_PANEL_MIN_ROWS_WITH_ITEMS : INJURY_PANEL_MIN_ROWS_EMPTY;
    return getPanelOuterHeight(header) + rows * rowHeight;
  }));
}

/** 벤치/부상 패널 높이 균형 계산에 필요한 DOM 참조 묶음. */
function getBenchPanelSections() {
  const benchPanel = document.getElementById('benchPanel');
  const injuryPanel = document.getElementById('injuryPanel');
  const benchSection = benchPanel?.closest('.lp-bench') || null;
  const injurySection = injuryPanel?.closest('.lp-injury') || null;
  const benchColumn = benchSection?.closest('.lp-col-bench') || null;
  return { benchPanel, injuryPanel, benchSection, injurySection, benchColumn };
}

/** 이전에 준 flex/height 강제값을 지워 기본(CSS) 비율로 되돌린다. */
function resetBenchInjuryPanelHeights() {
  const { benchSection, injurySection } = getBenchPanelSections();
  if (benchSection) {
    benchSection.style.flex = '';
    benchSection.style.height = '';
  }
  if (injurySection) {
    injurySection.style.flex = '';
    injurySection.style.height = '';
  }
}

/**
 * 교체 명단의 '지난 경기'/'오늘 경기' 배지가 팀명 옆에 들어가지 않으면 두 단계까지 줄여 본다.
 * 줄여도 안 들어가는 팀은 원래 크기로 다음 줄에 두고, 줄여서 들어가면 양 팀 배지를 같은 크기로 맞춘다.
 */
function fitBenchSourceBadges() {
  const badges = Array.from(document.querySelectorAll('#benchPanel .dp-side-header > .lp-previous-match'));
  if (!badges.length || !badges[0].getClientRects().length) return;
  const wraps = badge => {
    const name = badge.parentElement.querySelector('.dp-side-name');
    return !!name && badge.offsetTop >= name.offsetTop + name.offsetHeight;
  };
  badges.forEach(badge => badge.removeAttribute('data-compact'));
  const wrapped = badges.filter(wraps);
  if (!wrapped.length) return;
  let level = 0, fitted = [];
  for (const step of [1, 2]) {
    wrapped.forEach(badge => { badge.dataset.compact = step; });
    const fits = wrapped.filter(badge => !wraps(badge));
    if (fits.length > fitted.length) { level = step; fitted = fits; }
    if (fitted.length === wrapped.length) break;
  }
  badges.forEach(badge => {
    if (level && (fitted.includes(badge) || !wrapped.includes(badge))) badge.dataset.compact = level;
    else badge.removeAttribute('data-compact');
  });
}

/**
 * 벤치/부상 패널 중 한쪽이 모자라고 다른 쪽이 남으면 height를 옮겨 균형을 맞춘다.
 * 이 함수가 두 패널 "사이" 공간을 먼저 정리한 뒤, 마지막에 항상(중간의 어느 return 경로를
 * 타든) #benchPanel "안"의 후보명단/정보 블록 공간을 재분배(lpBenchPanelRebalanceInfoSpace,
 * js/lineup/lineup-render.js)한다 — 순서가 바뀌면 그 함수가 먼저 .dp-split을 줄여버려
 * 여기서 "벤치가 여유있다"고 오판하게 된다. 얇은 wrapper로 분리해 아래 로직의 여러 early
 * return을 건드리지 않고도 항상 호출을 보장한다.
 */
function balanceBenchInjuryPanelHeights() {
  let manualHeight = false;
  try {
    fitBenchSourceBadges();
    manualHeight = typeof applySmallBenchHeightOverride === 'function' && applySmallBenchHeightOverride();
    if (!manualHeight) balanceBenchInjuryPanelHeightsImpl();
  } finally {
    if (typeof lpBenchPanelRebalanceInfoSpace === 'function') {
      const benchPanel = document.getElementById('benchPanel');
      lpBenchPanelRebalanceInfoSpace(benchPanel);
      // 수동 분할에서는 목록이 넘치면 스크롤한다. 자동 높이 회수가 드래그를 되돌리면 안 된다.
      if (!manualHeight) reclaimBenchListOverflowHeight(benchPanel);
    }
    if (typeof updateSmallBenchHeightHandle === 'function') updateSmallBenchHeightHandle();
  }
}

/** 실제 교체 목록이 아직 스크롤되면 미출전 패널에서 초과 높이만 회수한다. */
function reclaimBenchListOverflowHeight(benchPanel) {
  if (!benchPanel) return;
  const { injuryPanel, injurySection } = getBenchPanelSections();
  const lists = Array.from(benchPanel.querySelectorAll('.dp-list'));
  const overflow = Math.max(0, ...lists.map(list => list.scrollHeight - list.clientHeight));
  if (overflow <= DETAIL_PANEL_BALANCE_EPSILON_PX || !injuryPanel || !injurySection) return;

  const injuryRect = getDisplayLayoutRect(injurySection);
  const injuryMinimum = getPanelChromeHeight(injuryPanel) + getInjuryPanelMinSplitHeight(injuryPanel) + DETAIL_PANEL_BALANCE_EPSILON_PX;
  const available = Math.max(0, injuryRect.height - injuryMinimum);
  const transfer = Math.min(Math.ceil(overflow), Math.floor(available));
  if (transfer <= DETAIL_PANEL_BALANCE_EPSILON_PX) return;

  const benchSection = benchPanel.closest('.lp-bench');
  if (!benchSection) return;
  const nextBenchHeight = getDisplayLayoutRect(benchSection).height + transfer;
  const nextInjuryHeight = injuryRect.height - transfer;
  benchSection.style.flex = `0 0 ${nextBenchHeight}px`;
  benchSection.style.height = `${nextBenchHeight}px`;
  injurySection.style.flex = `0 0 ${nextInjuryHeight}px`;
  injurySection.style.height = `${nextInjuryHeight}px`;
}

/** 기본 배치에서 교체 명단의 부족한 높이를 측정해 미출전 패널에서 공간을 가져오고 양쪽 높이를 고정한다. */
function balanceBenchInjuryPanelHeightsImpl() {
  // 1) 이전 높이 보정을 지우고 활성 페이지의 실제 패널 크기를 측정한다.
  const {
    benchPanel,
    injuryPanel,
    benchSection,
    injurySection,
    benchColumn,
  } = getBenchPanelSections();

  if (!benchPanel || !injuryPanel || !benchSection || !injurySection || !benchColumn) return;

  resetBenchInjuryPanelHeights();

  const page = benchColumn.closest('.page');
  if (page && !page.classList.contains('active')) return;

  const benchRect = getDisplayLayoutRect(benchSection);
  const injuryRect = getDisplayLayoutRect(injurySection);
  if (benchRect.height <= DETAIL_PANEL_BALANCE_EPSILON_PX
    || injuryRect.height <= DETAIL_PANEL_BALANCE_EPSILON_PX) {
    return;
  }

  // 2) 콘텐츠 기준 여유·부족 높이를 비교한다. 교체 명단이 부족할 때만 공간을 이동한다.
  const benchMetrics = getPanelSplitMetrics(benchPanel);
  const injuryMetrics = getPanelSplitMetrics(injuryPanel);
  let transferTarget = null;
  let sourceSpare = 0;
  let targetDeficit = 0;

  // 기본 배치에서 둘 다 스크롤이 생기면(양쪽 모두 부족) 교체 명단을 우선해 공간을 몰아주고,
  // 그렇지 않으면(한쪽만 부족) 여유 있는 쪽에서 부족한 쪽으로 옮겨 양쪽 다 스크롤이 없도록 한다.
  if (benchMetrics.deficit > DETAIL_PANEL_BALANCE_EPSILON_PX
    && injuryMetrics.spare > DETAIL_PANEL_BALANCE_EPSILON_PX) {
    transferTarget = 'bench';
    const minInjuryHeight = getPanelChromeHeight(injuryPanel)
      + getInjuryPanelMinSplitHeight(injuryPanel)
      + DETAIL_PANEL_BALANCE_EPSILON_PX;
    sourceSpare = Math.min(
      injuryMetrics.spare,
      Math.max(0, injuryRect.height - minInjuryHeight)
    );
    targetDeficit = benchMetrics.deficit;
  } else if (benchMetrics.deficit > DETAIL_PANEL_BALANCE_EPSILON_PX
    && injuryMetrics.deficit > DETAIL_PANEL_BALANCE_EPSILON_PX) {
    // 3-a) 양쪽 모두 부족하면 교체 명단에 우선 배분하되, 미출전 패널이 완전히 사라지지 않도록
    // 제목 + 최소 콘텐츠 높이(getInjuryPanelMinSplitHeight)만큼은 항상 남긴다.
    const minInjuryHeight = getPanelChromeHeight(injuryPanel) + getInjuryPanelMinSplitHeight(injuryPanel) + DETAIL_PANEL_BALANCE_EPSILON_PX;
    const maxTransferFromInjury = Math.max(0, injuryRect.height - minInjuryHeight);
    const transfer = Math.min(
      Math.floor(maxTransferFromInjury),
      Math.ceil(benchMetrics.deficit)
    );
    if (transfer <= DETAIL_PANEL_BALANCE_EPSILON_PX) return;

    const nextBenchHeight = benchRect.height + transfer;
    const nextInjuryHeight = injuryRect.height - transfer;

    benchSection.style.flex = `0 0 ${nextBenchHeight}px`;
    benchSection.style.height = `${nextBenchHeight}px`;
    injurySection.style.flex = `0 0 ${nextInjuryHeight}px`;
    injurySection.style.height = `${nextInjuryHeight}px`;
    return;
  } else if (injuryMetrics.deficit > DETAIL_PANEL_BALANCE_EPSILON_PX
    && benchMetrics.spare > DETAIL_PANEL_BALANCE_EPSILON_PX) {
    // 3-c) 교체 명단은 이미 여유가 있는데 미출전 명단만 부족한 경우 — 반대 방향으로 옮겨
    // 미출전 패널도 스크롤이 생기지 않게 한다. (교체 명단만 우선하던 기존 로직의 누락분)
    transferTarget = 'injury';
    sourceSpare = benchMetrics.spare;
    targetDeficit = injuryMetrics.deficit;
  } else {
    return;
  }

  // 3-b) 미출전 패널에 여유가 있으면 그 여유와 교체 명단의 부족분 중 작은 만큼만 옮긴다.
  const transfer = Math.min(
    Math.floor(sourceSpare),
    Math.ceil(targetDeficit)
  );
  if (transfer <= DETAIL_PANEL_BALANCE_EPSILON_PX) return;

  // 4) 두 패널의 합계 높이는 유지하면서 flex 기준 크기와 명시적 높이를 함께 갱신한다.
  const nextBenchHeight = transferTarget === 'bench'
    ? benchRect.height + transfer
    : benchRect.height - transfer;
  const nextInjuryHeight = transferTarget === 'injury'
    ? injuryRect.height + transfer
    : injuryRect.height - transfer;

  benchSection.style.flex = `0 0 ${nextBenchHeight}px`;
  benchSection.style.height = `${nextBenchHeight}px`;
  injurySection.style.flex = `0 0 ${nextInjuryHeight}px`;
  injurySection.style.height = `${nextInjuryHeight}px`;
}

/** balanceBenchInjuryPanelHeights를 다음 frame에 한 번만 호출 (rAF로 디바운스). */
function scheduleBenchInjuryPanelBalance() {
  if (detailBenchBalanceRaf) cancelAnimationFrame(detailBenchBalanceRaf);
  detailBenchBalanceRaf = requestAnimationFrame(() => {
    detailBenchBalanceRaf = 0;
    balanceBenchInjuryPanelHeights();
  });
}

/** 벤치 컬럼 크기 변화를 감지해 높이 균형을 자동 재계산하는 ResizeObserver 등록(1회). */
function initBenchInjuryPanelObserver() {
  if (detailBenchResizeObserver || !window.ResizeObserver) return;
  const { benchColumn } = getBenchPanelSections();
  if (!benchColumn) return;

  detailBenchResizeObserver = new ResizeObserver(() => {
    scheduleBenchInjuryPanelBalance();
  });
  detailBenchResizeObserver.observe(benchColumn);
}

/** subjectEl이 targets 중 하나와 겹치면 true. */
function elementOverlapsAny(subjectEl, targets) {
  if (!canMeasureTextElement(subjectEl) || !Array.isArray(targets) || !targets.length) return false;
  return targets.some(target => canMeasureTextElement(target) && wrapsOverlap(subjectEl, target));
}

/** 선수 원은 바깥 절반의 겹침을 허용하고, 배지·이름표는 배경 경계가 닿는 것만 허용한다. */
function teamChipOverlapsAny(subjectEl, targets) {
  if (!canMeasureTextElement(subjectEl) || !Array.isArray(targets)) return false;
  const labelEl = subjectEl.matches('.dp-lineup-team-name-tag')
    ? subjectEl.querySelector('.dp-lineup-team-main') || subjectEl : subjectEl;
  const label = getDisplayLayoutRect(labelEl);
  return targets.some(target => {
    if (!canMeasureTextElement(target)) return false;
    if (!target.matches('.dp-lineup-node')) {
      const other = getDisplayLayoutRect(target);
      return label.left < other.right && label.right > other.left
        && label.top < other.bottom && label.bottom > other.top;
    }
    const body = target.querySelector('.dp-lineup-avatar, .dp-lineup-circle');
    if (!canMeasureTextElement(body)) return wrapsOverlap(subjectEl, target);
    const circle = getDisplayLayoutRect(body);
    const cx = (circle.left + circle.right) / 2, cy = (circle.top + circle.bottom) / 2;
    const nearestX = Math.max(label.left, Math.min(cx, label.right));
    const nearestY = Math.max(label.top, Math.min(cy, label.bottom));
    // 가로/세로 반지름을 따로 사용해 배율이 적용된 타원에서도 같은 기준을 유지한다.
    // 반지름 절반 부근의 작은 침범으로 급격히 축소되지 않도록 3px 오차를 허용한다.
    const rx = Math.max(1, circle.width / 4 - 3), ry = Math.max(1, circle.height / 4 - 3);
    return ((nearestX - cx) / rx) ** 2 + ((nearestY - cy) / ry) ** 2 < 1;
  });
}

/**
 * nameEl의 자연 1줄 폭 시도용 충돌 대상 — 같은 피치의 다른 이름 라벨 + 원(circle) +
 * 팀칩 + 우선순위/상대팀 배지. 기존 충돌 보정 패스들이 이미 쓰는 타겟 수집 함수를 그대로
 * 재사용해 새 동작이 기존 로직과 다른 기준으로 판정하지 않도록 한다.
 */
function getLineupNameNaturalWidthCollisionTargets(nameEl, labels) {
  return [
    ...labels.filter(other => other !== nameEl),
    ...getSiblingNodeCirclesForLabel(nameEl),
    ...getTeamChipTargetsForLineupName(nameEl),
    ...getPriorityLineupBadgeTargets(nameEl),
    ...getOpposingLineupBadgeTargets(nameEl),
  ];
}

/**
 * 주장 완장 배지(.dp-lineup-captain-badge) 위치를 두 후보 중 이름이 더 큰 폰트로 표시되는
 * 쪽으로 확정한다 — (A) 기본 렌더 순서인 "등번호 왼쪽"(완장→번호→이름) vs (B) 완장을
 * 맨 끝(번호→이름→완장)으로 옮긴 경우, measureLineupNameCandidateFont로 각각의 최대 허용
 * 폰트를 재서 비교. 완장이 없는 라벨은 그대로 둔다. 다른 fit 단계가 시작되기 전, 라벨이
 * 아직 기본 렌더 상태일 때 한 번만 호출한다(fitLineupNamePills 맨 앞).
 */
function resolveLineupCaptainBadgePlacement(nameEl, labels) {
  const badge = nameEl.querySelector('.dp-lineup-captain-badge');
  if (!badge || !canMeasureTextElement(nameEl)) return;
  moveLineupCaptainBadgeToPrefix(nameEl);

  // 이 fit 호출이 라벨을 새로 렌더한 직후가 아니라 리사이즈 등으로 같은 DOM에 재실행되는
  // 경우, 배지가 이미 지난 판정으로 "끝"에 가 있을 수 있다 — 매번 "왼쪽" 기준선으로 되돌린
  // 뒤 두 후보를 비교해야 나중에 조건이 바뀌었을 때 다시 "왼쪽"으로도 돌아올 수 있다.
  if (nameEl.firstChild !== badge) nameEl.insertBefore(badge, nameEl.firstChild);

  const targets = getLineupNameNaturalWidthCollisionTargets(nameEl, labels);
  const candidate = getCaptainPlacementCandidate(nameEl, null, targets);
  applyLineupCaptainBadgePlacement(nameEl, candidate.placement);
}

/** 화면 밖에서 측정한 텍스트 조각을 후보 위치로 옮긴다. 줄 사이 빈 공간은 포함하지 않는다. */
function getLineupCandidateTextRects(clone, candidate, size) {
  const walker = document.createTreeWalker(clone, NodeFilter.SHOW_TEXT);
  const rects = [];
  const range = document.createRange();
  while (walker.nextNode()) {
    if (!walker.currentNode.textContent.replace(/[\s\u2060]/g, '')) continue;
    range.selectNodeContents(walker.currentNode);
    for (const raw of range.getClientRects()) {
      const r = toDisplayLayoutRect(raw);
      if (r.width <= 0 || r.height <= 0) continue;
      rects.push({
        left: r.left - size.left + candidate.left - 2,
        right: r.right - size.left + candidate.left + 2,
        top: r.top - size.top + candidate.top - 1,
        bottom: r.bottom - size.top + candidate.top + 1,
      });
    }
  }
  range.detach?.();
  return rects;
}

/** 원은 반지름 절반 침범, 라벨/팀칩은 전체 박스로 검사한다.
 * 등번호 분리 후보와 선수 배지 사이만 각 줄의 글자 영역으로 검사한다. */
function lineupNameCandidateRectCollides(rect, nameEl, targets, textRects = null) {
  const circles = new Set(getSiblingNodeCirclesForLabel(nameEl));
  return targets.some(target => {
    if (!canMeasureTextElement(target)) return false;
    if (circles.has(target)) return nameRectOverlapsNodeCircleSignificantly(rect, target);
    if (textRects?.length && target.matches('.dp-node-badge')) {
      const badgeRect = getDisplayLayoutRect(target);
      return textRects.some(textRect => rectsOverlap(textRect, badgeRect));
    }
    return rectsOverlap(rect, getDisplayLayoutRect(target));
  });
}

/** 두 DOMRect가 실제로 겹치는지 (1px 여유). wrapsOverlap과 동일 기준, 가상 rect에도 사용 가능. */
function rectsOverlap(rectA, rectB) {
  return rectA.left < rectB.right - 1
    && rectA.right > rectB.left + 1
    && rectA.top < rectB.bottom - 1
    && rectA.bottom > rectB.top + 1;
}

/**
 * nameEl은 전혀 건드리지 않고, 같은 부모에 임시로 붙인 복제본에서만 "한 줄로 폈을 때"의
 * 자연 폭/높이를 측정한다. .dp-lineup-name은 -webkit-box+line-clamp 레이아웃인데, 원본을
 * 직접 mutate(inline-block 등으로 토글)했다가 되돌리는 방식은 그 라운드트립 자체가 실패한
 * 뒤에도 이어지는 fitLineupNameSelf의 측정에 영향을 주는 부작용이 있었다(서브픽셀/내부
 * line-clamp 상태 오염으로 추정). 복제본에서만 측정하면 실패 시 원본은 처음 상태 그대로
 * 남아있어 기존(이 기능 추가 전) 동작과 완전히 동일하게 폴백된다.
 * 생성한 복제본은 부모에 연결된 상태로 반환하므로 호출자가 측정 후 제거해야 한다.
 *
 * @param {HTMLElement} nameEl 부모에 연결된 원본 이름 라벨.
 * @returns {HTMLElement} 숨겨진 한 줄 측정용 복제본.
 */
function createLineupNameNaturalSizeClone(nameEl) {
  const clone = nameEl.cloneNode(true);
  clone.style.position = 'absolute';
  clone.style.visibility = 'hidden';
  clone.style.pointerEvents = 'none';
  clone.style.left = '-9999px';
  clone.style.top = '0';
  clone.style.maxWidth = 'none';
  clone.style.width = 'auto';
  clone.style.whiteSpace = 'nowrap';
  clone.style.display = 'inline-block';
  nameEl.parentNode.appendChild(clone);
  return clone;
}

/**
 * 원본 라벨을 바꾸지 않고 숨겨진 복제본에서 한 줄 자연 폭과 높이를 측정한다.
 * 측정 후 복제본을 제거한다. 높이는 미리보기 변환을 보정한 레이아웃 좌표로 구한다.
 * 여러 이름을 연속 측정할 때는 DOM 추가와 크기 읽기를 모으는
 * measureLineupNameNaturalSizes를 사용해 이름마다 강제 배치가 반복되는 것을 피한다.
 *
 * @param {HTMLElement} nameEl 부모에 연결된 측정 대상 이름 라벨.
 * @returns {{width: number, height: number}} 한 줄로 펼친 이름의 자연 크기.
 */
function measureLineupNameNaturalSizeViaClone(nameEl) {
  const clone = createLineupNameNaturalSizeClone(nameEl);
  const width = clone.scrollWidth;
  const height = getDisplayLayoutRect(clone).height;
  clone.remove();
  return { width, height };
}

/**
 * 측정 가능한 이름의 복제본을 모두 붙인 다음 크기를 읽어 DOM 쓰기와 읽기를 분리한다.
 * 숨겨졌거나 이름 래퍼가 없는 라벨은 결과에서 제외한다. 원본 라벨은 변경하지 않는다.
 * 측정 도중 오류가 발생해도 finally에서 생성한 모든 복제본을 제거한다.
 * 반환한 크기는 자연 폭 후보 검사에만 사용하며 실제 충돌 보정 순서는 호출자가 유지한다.
 *
 * @param {HTMLElement[]} labels 자연 크기를 일괄 측정할 이름 라벨 목록.
 * @returns {Map<HTMLElement, {width: number, height: number}>} 원본 라벨을 키로 하는 측정 결과.
 */
function measureLineupNameNaturalSizes(labels) {
  // 측정 가능한 요소부터 고르고, 복제본 추가와 크기 읽기를 번갈아 실행하지 않는다.
  const measurable = labels.filter(nameEl => canMeasureTextElement(nameEl) && getLineupNameWrap(nameEl));
  const clones = measurable.map(nameEl => createLineupNameNaturalSizeClone(nameEl));
  try {
    return new Map(measurable.map((nameEl, i) => [nameEl, {
      width: clones[i].scrollWidth,
      height: getDisplayLayoutRect(clones[i]).height,
    }]));
  } finally {
    clones.forEach(clone => clone.remove());
  }
}

// 좌우 한 팀 피치에서 짧은 한글 이름이 이웃과 부딪힐 때만 한 줄에 맞게 조금 줄인다.
// 한 번에 자연 폭을 비교해 같은 줄에서 앞선 선수만 넓은 자리를 차지하지 않게 한다.
function fitShortSinglePitchNames(sizes, configuredFonts) {
  if (typeof settingsState === 'undefined' || settingsState.lineup === 'long' || settingsState.lineupNameSize !== 'auto'
    || !['left', 'right'].includes(settingsState.bigLineupPosition) || settingsState.bigLineupDisplay === 'all') return;
  const items = [];
  for (const [label, size] of sizes) {
    if (!label.closest('.is-single-lateral .dp-lineup-vertical-pitch')) continue;
    const wrapEl = getLineupNameWrap(label);
    if (!wrapEl) continue;
    const wrap = getDisplayLayoutRect(wrapEl);
    items.push({ label, size, x: wrap.left + wrap.width / 2, y: wrap.top });
  }
  const changed = [];
  for (const { label, size, x, y } of items) {
    const name = (label.querySelector('.dp-lineup-name-text')?.textContent ?? '').replace(/\s/g, '');
    if (!/^(?:[A-Z]\.)?[가-힣]{1,5}$/.test(name)) continue;
    const pitch = getDisplayLayoutRect(label.closest('.dp-lineup-vertical-pitch'));
    const edge = Math.min(x - pitch.left, pitch.right - x) - BIG_LINEUP_NAME_PITCH_PADDING_PX;
    let limit = Math.min(size.width, 2 * edge);
    for (const other of items) {
      if (other.label === label || Math.abs(y - other.y) >= size.height) continue;
      const gap = Math.abs(x - other.x) - 2;
      // 이웃이 짧으면 남는 폭을 쓰고 양쪽 모두 길 때는 중심 간격을 반씩 나눈다.
      limit = Math.min(limit, Math.max(gap, 2 * gap - other.size.width));
    }
    if (limit >= size.width) continue;
    const base = configuredFonts.get(label);
    if (!Number.isFinite(base)) continue;
    const font = Math.max(base - 3, 13, Math.floor(base * limit / size.width));
    if (font >= base) continue;
    label.style.fontSize = font + 'px';
    configuredFonts.set(label, font);
    changed.push(label);
  }
  if (changed.length) {
    for (const [label, size] of measureLineupNameNaturalSizes(changed)) sizes.set(label, size);
  }
}

/** hasLineupNamePitchOverflow와 동일 판정이지만, 아직 실제로 적용 안 한 가상의 rect로 미리 검사. */
function hasLineupNamePitchOverflowForRect(rect, nameEl, paddingPx) {
  const pitch = getLineupNameWrap(nameEl)?.closest('.dp-lineup-vertical-pitch');
  if (!pitch || !canMeasureTextElement(pitch)) return false;
  const pitchRect = getDisplayLayoutRect(pitch);
  return rect.left < pitchRect.left + paddingPx - 0.5
    || rect.right > pitchRect.right - paddingPx + 0.5
    || rect.top < pitchRect.top + paddingPx - 0.5
    || rect.bottom > pitchRect.bottom - paddingPx + 0.5;
}

/**
 * 113px 캡 없이 "현재 설정된 폰트 크기" 그대로 한 줄로 폈을 때가 안전한지 시도한다 — 폰트는
 * 절대 건드리지 않는다 (1순위: 옆 공간이 있으면 설정 폰트로 1줄).
 * 복제본으로만 측정해(measureLineupNameNaturalSizeViaClone) nameEl 자체는 안전 여부를
 * 판단하기 전까지 한 번도 건드리지 않는다. 안전하면(피치 경계 안 넘고, 다른 라벨/원/배지/
 * 팀칩과도 안 겹치면) 그제서야 nameEl을 1번만 실제로 inline-block+nowrap으로 전환해 그
 * 폭을 확정한다 — nowrap이라 구조적으로 줄바꿈이 일어날 수 없다.
 * 안전하지 않으면 nameEl을 전혀 안 건드린 채 false를 반환해 호출 측의 기존 경로(2순위: 설정
 * 폰트로 2줄 — fitLineupNameSelf는 자기 박스가 line-clamp 2줄을 넘칠 때만 폰트를 줄이므로
 * 2줄로 충분하면 폰트는 그대로 유지됨, 3순위: 그래도 다른 라벨과 겹치면 fitLineupNamePills
 * 2)/3) 단계의 기존 폭/폰트 점진 축소)에 그대로 맡긴다.
 * 순서 보장: labels.forEach 순서대로 처리하므로, 뒤에 처리되는 라벨은 앞서 이미 자연폭으로
 * 확정된 라벨의 "현재" 크기를 기준으로 겹침을 검사 — 두 라벨이 동시에 넓어져 결과적으로
 * 겹치는 경우는 생기지 않는다.
 */
function tryLineupNameNaturalSingleLine(nameEl, labels, naturalSize) {
  if (!canMeasureTextElement(nameEl)) return false;

  const wrap = getLineupNameWrap(nameEl);
  if (!wrap) return false;
  const wrapRect = getDisplayLayoutRect(wrap);
  const centerX = wrapRect.left + (wrapRect.width / 2);

  const { width: naturalWidthPx, height: naturalHeightPx } = naturalSize || measureLineupNameNaturalSizeViaClone(nameEl);
  if (!Number.isFinite(naturalWidthPx) || naturalWidthPx <= 0) return false;
  const top = wrap.matches('.is-combined-wingback') ? wrapRect.bottom - naturalHeightPx : wrapRect.top;

  const hypotheticalRect = {
    left: centerX - (naturalWidthPx / 2),
    right: centerX + (naturalWidthPx / 2),
    top,
    bottom: top + naturalHeightPx,
  };

  const fitsWithinPitch = !hasLineupNamePitchOverflowForRect(hypotheticalRect, nameEl, getLineupNamePitchPaddingPxForContext(nameEl));
  const collisionTargets = getLineupNameNaturalWidthCollisionTargets(nameEl, labels);
  const overlapsAnything = lineupNameCandidateRectCollides(hypotheticalRect, nameEl, collisionTargets);

  if (!fitsWithinPitch || overlapsAnything) return false; // nameEl 자체는 한 번도 안 건드림

  nameEl.style.maxWidth = 'none';
  nameEl.style.whiteSpace = 'nowrap';
  nameEl.style.display = 'inline-block';
  // .dp-lineup-name-wrap이 display:flex; width:113px라서, nameEl(flex item)은 기본
  // flex-shrink:1 때문에 113px보다 넓은 width를 줘도 다시 컨테이너 폭으로 짜부러진다.
  // nowrap 상태에서 짜부러지면 줄바꿈은 못 하고 overflow:hidden에 텍스트가 그대로 잘린다.
  // flex-shrink:0으로 풀어줘야 실제로 설정한 폭만큼 넓어진다.
  nameEl.style.flexShrink = '0';
  nameEl.style.width = `${naturalWidthPx}px`;
  return true;
}

/** 팀칩을 위/아래 가장자리 쪽으로 1px씩 밀어, collisionEls와의 충돌이 풀리는 지점을 찾는다.
 * forceBottomAnchored를 명시하면 클래스 기반 추정 대신 그 값을 그대로 쓴다 — 항상 top으로
 * 앵커링되는 .dp-lineup-team-name-tag(분할 모드 좌상단 팀명 라벨)처럼 is-home/away 클래스가
 * 실제 CSS 앵커와 무관한 경우를 위함. */
function nudgeTeamChipTowardEdge(chipEl, collisionEls, options = {}) {
  if (!chipEl || !Array.isArray(collisionEls) || !collisionEls.length) return false;

  // split 모드에서는 CSS가 home chip도 top이 아닌 bottom으로 앵커링한다(양 팀 GK가 모두
  // 피치 아래쪽에 있으므로 — lineup-manual.css의 `.dp-lineup-vertical-pitch.is-split
  // .dp-lineup-team-chip.is-home` 참고). is-away 여부만으로 prop을 고르면 split 모드의
  // home chip에 엉뚱하게 top을 인라인으로 써버려 (실제 앵커는 bottom인데) top+bottom이
  // 동시에 고정값이 되어 chip이 피치 중간까지 늘어나 버리는 버그가 있었다.
  const isBottomAnchored = options.forceBottomAnchored != null
    ? options.forceBottomAnchored
    : (chipEl.classList.contains('is-away')
      || (chipEl.classList.contains('is-home') && !!chipEl.closest('.dp-lineup-vertical-pitch.is-split')));
  const prop = isBottomAnchored ? 'bottom' : 'top';
  const currentOffset = parseFloat(getComputedStyle(chipEl)[prop]);
  const minOffset = options.minOffset ?? 2;
  if (!Number.isFinite(currentOffset) || currentOffset <= minOffset + 0.5) return false;

  let changed = false;
  for (let next = Math.floor(currentOffset) - 1; next >= minOffset; next -= 1) {
    chipEl.style[prop] = `${next}px`;
    changed = true;
    if (!teamChipOverlapsAny(chipEl, collisionEls)) break;
  }
  return changed;
}

/** 팀칩 이름/포메이션 텍스트 폰트를 한 단계씩 축소 (둘 중 하나라도 줄면 width는 재계산되게 리셋). */
function shrinkTeamChipMainText(nameEl, formationEl) {
  let changed = false;
  if (shrinkTextElement(nameEl, TEAM_CHIP_NAME_MIN_FONT_PX)) changed = true;
  if (formationEl && shrinkTextElement(formationEl, TEAM_CHIP_META_MIN_FONT_PX)) changed = true;
  if (changed) {
    nameEl.style.width = '';
    if (formationEl) formationEl.style.width = '';
  }
  return changed;
}

/** 이전 피팅에서 적용한 팀 이름 줄바꿈을 제거해 리사이즈 시 새 조건으로 다시 판단한다. */
function resetTeamChipNameBreak(nameEl) {
  if (!nameEl?.classList.contains('has-team-name-break')) return;
  nameEl.textContent = nameEl.dataset.teamNameOriginal || nameEl.textContent;
  delete nameEl.dataset.teamNameOriginal;
  nameEl.classList.remove('has-team-name-break');
}

/**
 * text를 nameEl에 실제로 렌더한 뒤(줄바꿈 없이 1줄), 실제 DOM 기준으로 겹침/잘림이 없어질
 * 때까지 폰트를 1px씩 낮춰 최종 정착한 폰트 크기를 반환한다. 0이면 최소 폰트(TEAM_CHIP_NAME_
 * MIN_FONT_PX)에서도 못 풀린다는 뜻.
 *
 * 이전에는 clone을 따로 만들어 "이 폭에 들어갈 폰트"를 예측(clientWidth 자기참조, 예측한
 * 폭과 실제 flex 레이아웃이 주는 폭의 불일치, line-clamp scrollHeight 오판정 등)했는데, 예측이
 * 실제 렌더와 계속 어긋나 짧은 이름으로 끝내 안 바뀌는 문제가 반복됐다. 여기서는 nameEl 자체를
 * 실제로 그 텍스트/폰트로 렌더해보고 실제 scrollWidth/충돌 여부를 그대로 판정 기준으로 쓰므로
 * "쟀던 값과 실제 렌더가 다르다"는 불일치가 구조적으로 생길 수 없다.
 */
function settleTeamChipNameCandidate(nameEl, mainEl, collisionEls, text) {
  nameEl.textContent = text;
  nameEl.classList.remove('has-team-name-break');
  nameEl.style.whiteSpace = 'nowrap';
  nameEl.style.width = '';
  nameEl.style.fontSize = '';
  const baseFont = parseFloat(getComputedStyle(nameEl).fontSize);
  if (!Number.isFinite(baseFont)) return 0;
  for (let font = Math.round(baseFont); font >= TEAM_CHIP_NAME_MIN_FONT_PX; font -= 1) {
    nameEl.style.fontSize = `${font}px`;
    const fits = nameEl.scrollWidth <= nameEl.clientWidth + 0.5
      && !teamChipOverlapsAny(mainEl, collisionEls);
    if (fits) return font;
  }
  return 0;
}

/**
 * 긴 이름과 짧은 이름 후보를 각각 실제로 1줄 렌더해보고(settleTeamChipNameCandidate), 더 큰
 * 폰트로 정착하는 쪽을 최종 선택한다. 동점이면(둘 다 같은 폰트, 혹은 둘 다 0) 긴 이름을
 * 유지한다 — teamName(풀네임) 설정이 ON일 때만 이 함수가 호출 대상이 되므로(currentName이
 * 이미 longName인 경우만 진입), 굳이 우열이 없으면 설정을 그대로 따르는 게 맞다.
 */
function tryTeamChipBetterName(nameEl, mainEl, collisionEls) {
  if (!nameEl || nameEl.dataset.teamNameShortTried === 'true') return false;
  // 저장한 닉네임을 API 단축명으로 바꾸지 않는다.
  const side = nameEl.dataset.teamNicknameSide;
  if (side && getTeamNickname(teamNicknameIdentity(lineupPanelState.lastEffectiveData?.matchInfo, side))) return false;
  nameEl.dataset.teamNameShortTried = 'true';

  const shortName = String(nameEl.dataset.teamNameShort || '').trim();
  const longName = String(nameEl.dataset.teamNameLong || '').trim();
  const currentName = String(nameEl.textContent || '').trim();
  if (!shortName || !longName || shortName === longName || currentName !== longName) return false;

  const longFont = settleTeamChipNameCandidate(nameEl, mainEl, collisionEls, longName);
  const shortFont = settleTeamChipNameCandidate(nameEl, mainEl, collisionEls, shortName);
  const preferShort = shortFont > longFont;

  const finalText = preferShort ? shortName : longName;
  const finalFont = preferShort ? shortFont : longFont;
  nameEl.textContent = finalText;
  nameEl.style.whiteSpace = '';
  nameEl.style.width = '';
  // finalFont가 0이면(최소 폰트로도 1줄에 안 들어감) 폰트를 강제하지 않고 이후 단계
  // (tryTeamChipTwoTokenBreak의 2줄 나누기, 일반 축소 루프)에 판단을 맡긴다.
  nameEl.style.fontSize = finalFont > 0 ? `${finalFont}px` : '';
  return preferShort;
}

/** 팀 이름이 두 토큰이면 현재 폰트를 유지한 채 두 줄로 나눠, 더 큰 글자를 살릴 수 있는지 시도한다. */
function tryTeamChipTwoTokenBreak(nameEl, collisionEls) {
  if (!nameEl || nameEl.classList.contains('has-team-name-break')) return false;
  const tokens = String(nameEl.textContent || '').trim().split(/\s+/).filter(Boolean);
  if (tokens.length !== 2) return false;

  const originalText = nameEl.textContent;
  const first = document.createElement('span');
  const second = document.createElement('span');
  first.textContent = tokens[0];
  second.textContent = tokens[1];
  nameEl.replaceChildren(first, document.createElement('br'), second);
  nameEl.classList.add('has-team-name-break');
  // max-content는 줄바꿈 이후에도 원래 한 줄의 폭을 유지할 수 있다. 두 줄 각각의
  // 실제 렌더 폭을 재서 가장 긴 줄만 감싸도록 지정해야 pill 배경이 과하게 넓어지지 않는다.
  const textWidth = Math.max(first.getBoundingClientRect().width, second.getBoundingClientRect().width);
  nameEl.style.width = `${Math.ceil(textWidth)}px`;
  nameEl.style.whiteSpace = '';

  if (canStayWithinTwoTextLines(nameEl)
    && !teamChipOverlapsAny(nameEl.closest('.dp-lineup-team-main'), collisionEls)) {
    nameEl.dataset.teamNameOriginal = originalText;
    return true;
  }

  nameEl.textContent = originalText;
  nameEl.style.width = '';
  nameEl.classList.remove('has-team-name-break');
  return false;
}

/** 자동 줄바꿈 라벨도 현재 렌더된 가장 긴 줄의 폭만 차지하도록 팀명 pill을 조인다. */
function tightenTeamChipNameToRenderedLines(nameEl) {
  if (!canMeasureTextElement(nameEl)) return false;
  const lineWidth = measureMaxTextLineWidth(nameEl);
  if (!Number.isFinite(lineWidth) || lineWidth <= 0) return false;

  const nextWidth = Math.ceil(lineWidth);
  const currentWidth = parseFloat(nameEl.style.width);
  if (Number.isFinite(currentWidth) && Math.abs(currentWidth - nextWidth) < 0.5) return false;
  nameEl.style.width = `${nextWidth}px`;
  return true;
}

/** 팀명/포메이션은 글자를 줄이기 전에 패딩을 조절한다. 동률이면 넉넉한 패딩을 유지한다. */
function fitTeamChipPadding(chipEl, mainEl, nameEl, collisionEls) {
  if (!chipEl.classList.contains('dp-lineup-team-name-tag')
    && !chipEl.closest('.layout-small .lp-lineup-s')) return;
  const formationEl = mainEl.querySelector('.dp-lineup-team-fm');
  const baseFormationFont = formationEl ? parseFloat(getComputedStyle(formationEl).fontSize) : 0;
  const style = getComputedStyle(mainEl);
  const baseFont = parseFloat(getComputedStyle(nameEl).fontSize);
  const vertical = parseFloat(style.paddingTop), horizontal = parseFloat(style.paddingLeft);
  if (!Number.isFinite(baseFont) || !Number.isFinite(vertical) || !Number.isFinite(horizontal)) return;
  const pitch = chipEl.closest('.dp-lineup-vertical-pitch');
  const bounds = getDisplayLayoutRect(pitch);
  const original = { font: nameEl.style.fontSize, width: nameEl.style.width, padding: mainEl.style.padding,
    formationFont: formationEl?.style.fontSize || '' };
  const minimum = Math.min(baseFont, TEAM_CHIP_NAME_MIN_FONT_PX);
  for (let font = baseFont; ; font = Math.max(minimum, font - 1)) {
    for (const ratio of [1, 0.75]) {
      // 기본 4/8px에서 최소 3/6px까지만 줄이고, 바둑알 배율도 같은 비율로 유지한다.
      mainEl.style.padding = `${vertical * ratio}px ${horizontal * ratio}px`;
      nameEl.style.fontSize = `${font}px`;
      if (formationEl) formationEl.style.fontSize = `${Math.max(Math.min(baseFormationFont, TEAM_CHIP_META_MIN_FONT_PX), baseFormationFont - (baseFont - font))}px`;
      nameEl.style.width = '';
      const rect = getDisplayLayoutRect(mainEl);
      if (nameEl.scrollWidth <= nameEl.clientWidth + 0.5
        && nameEl.scrollHeight <= nameEl.clientHeight + 0.5
        && rect.left >= bounds.left && rect.right <= bounds.right
        && rect.top >= bounds.top && rect.bottom <= bounds.bottom
        && !teamChipOverlapsAny(mainEl, collisionEls)) return;
    }
    if (font <= minimum) break;
  }
  nameEl.style.fontSize = original.font;
  nameEl.style.width = original.width;
  mainEl.style.padding = original.padding;
  if (formationEl) formationEl.style.fontSize = original.formationFont;
}

/** 팀칩이 충돌하면 패딩 조절 → 이름 후보/줄바꿈 → 폭/폰트 축소 순으로 보정한다. */
function fitTeamChip(chipEl, collisionEls, options = {}) {
  const preferShrink = options?.preferShrink === true;
  const mainEl = chipEl?.querySelector('.dp-lineup-team-main');
  const nameEl = mainEl?.querySelector('.dp-lineup-team-name');
  const formationEl = mainEl?.querySelector('.dp-lineup-team-fm');
  const buttonEl = chipEl?.querySelector('.dp-side-edit-btn');
  const preserveBigFormationButton = !!(
    mainEl?.classList.contains('is-formation-only')
    && chipEl?.closest('.layout-big .lp-lineup')
  );
  if (!mainEl || !nameEl || !Array.isArray(collisionEls)) return;

  resetTeamChipNameBreak(nameEl);
  delete nameEl.dataset.teamNameShortTried;
  const nameIsClipped = () => nameEl.scrollWidth > nameEl.clientWidth + 0.5
    || nameEl.scrollHeight > nameEl.clientHeight + 0.5;
  fitTeamChipPadding(chipEl, mainEl, nameEl, collisionEls);

  // 잘림/충돌 여부와 관계없이 먼저 긴 이름과 짧은 이름의 최대 폰트를 비교한다. 긴 이름이
  // 2줄로는 보이더라도 짧은 이름이 더 큰 글자를 허용할 수 있다. preferShrink(작은 캠) 여부와
  // 무관하게 항상 시도한다 — 분할 모드(splitLineup=on)의 팀 이름 라벨(.dp-lineup-team-name-tag)은
  // 캠 큼에서만 나타나는데 이 비교가 preferShrink에 묶여 있으면 캠 큼에서는 전혀 동작하지
  // 않았다(2026-09 피드백). tryTeamChipBetterName 내부 가드가 포메이션 전용 칩(짧은/긴 이름
  // data 속성 자체가 없음)은 안전하게 스킵하므로 여기서 preferShrink로 막을 필요가 없다.
  if (tryTeamChipBetterName(nameEl, mainEl, collisionEls)) return;
  if (nameIsClipped() && tryTeamChipTwoTokenBreak(nameEl, collisionEls)) return;

  let safety = 0;
  while (safety < 32) {
    const mainOverlaps = teamChipOverlapsAny(mainEl, collisionEls);
    const buttonOverlaps = teamChipOverlapsAny(buttonEl, collisionEls);
    // mainEl/buttonEl는 칩 좌우 끝의 실제 pill만 가리켜서, 라벨(예: GK 이름표)이 그 사이
    // 빈 여백(예: formationOnly 모드에서 포메이션 텍스트와 버튼 사이)에 걸리는 경우를
    // 놓친다 — 시각적으로는 칩 바(is-home/away 가로 전체 라인)와 겹쳐 지저분해 보이는데도
    // mainOverlaps/buttonOverlaps 둘 다 false라 아래 nudge/shrink 단계로 못 내려갔다.
    // 칩 전체 rect까지 같이 확인해 그 경우도 remediation 루프에 들어오게 한다.
    const chipOverlaps = teamChipOverlapsAny(chipEl, collisionEls);
    if (!mainOverlaps && !buttonOverlaps && !chipOverlaps && !nameIsClipped()) break;

    // 긴 팀명을 먼저 줄이지 않는다. 짧은 이름이 현재 폰트 크기로 안전하게 들어가면 그
    // 이름을 유지해 글자 크기를 보존한다(preferShrink/캠 큼-작음 무관, 위 설명 참조).
    if ((mainOverlaps || nameIsClipped())
      && tryTeamChipBetterName(nameEl, mainEl, collisionEls)) {
      safety += 1;
      continue;
    }

    // 두 토큰 팀 이름은 먼저 두 줄로 나눠 본다. 같은(더 큰) 폰트에서 충돌이
    // 풀리면 폰트를 줄이는 대신 이 상태를 유지하고, 실패하면 기존 보정으로 넘긴다.
    if ((mainOverlaps || nameIsClipped()) && tryTeamChipTwoTokenBreak(nameEl, collisionEls)) {
      safety += 1;
      continue;
    }

    if (preferShrink && (mainOverlaps || nameIsClipped())) {
      if (shrinkTeamChipMainText(nameEl, formationEl)) {
        safety += 1;
        continue;
      }
      if (tightenTextElementWidth(nameEl, TEAM_CHIP_NAME_MIN_WIDTH_PX, canStayWithinTwoTextLines)) {
        safety += 1;
        continue;
      }
    }

    if (!preferShrink && mainOverlaps && formationEl && !mainEl.classList.contains('is-stacked')) {
      mainEl.classList.add('is-stacked');
      safety += 1;
      continue;
    }

    if (options.allowNudge !== false
      && nudgeTeamChipTowardEdge(chipEl, collisionEls, { forceBottomAnchored: options.forceBottomAnchored })) {
      safety += 1;
      continue;
    }

    if (!preserveBigFormationButton && buttonOverlaps && buttonEl
      && tightenTextElementWidth(buttonEl, TEAM_CHIP_BUTTON_MIN_WIDTH_PX, canStayWithinTwoTextLines)) {
      safety += 1;
      continue;
    }

    let changed = false;
    if (mainOverlaps || nameIsClipped()) {
      changed = shrinkTeamChipMainText(nameEl, formationEl);
    }
    if (changed) {
      safety += 1;
      continue;
    }

    if ((mainOverlaps || nameIsClipped())
      && tightenTextElementWidth(nameEl, TEAM_CHIP_NAME_MIN_WIDTH_PX, canStayWithinTwoTextLines)) {
      safety += 1;
      continue;
    }

    if (!preserveBigFormationButton && buttonOverlaps && buttonEl && shrinkTextElement(buttonEl, TEAM_CHIP_BUTTON_MIN_FONT_PX)) {
      tightenTextElementWidth(buttonEl, TEAM_CHIP_BUTTON_MIN_WIDTH_PX, canStayWithinTwoTextLines);
      safety += 1;
      continue;
    }

    break;
  }
}

/**
 * 분할 카메라에서 팀명과 포메이션이 서로 다른 위치에 있을 때 명단 출처 배지를 배치한다.
 * 팀명 아래 한 줄 → 두 줄 → 포메이션 위 순서로 시도한다. 카드나 평점은 바둑알 바깥까지
 * 나오므로 선수 중심점만 비교하면 배지와 이벤트가 겹친다. 각 요소의 실제 사각형을 비교한다.
 * @param {HTMLElement} pitch 한 팀의 피치. 반대편 팀의 선수나 이벤트는 충돌 검사에서 제외한다.
 * @param {HTMLElement} nameTag 배지의 기준점인 팀 이름표
 * @param {HTMLElement} teamChip 대체 위치의 아래쪽 경계가 되는 포메이션 칩
 */
function fitPreviousLineupBadge(pitch, nameTag, teamChip) {
  const badge = nameTag?.querySelector('.lp-previous-match');
  if (!badge || !teamChip) return;
  badge.classList.remove('is-two-line', 'is-above-formation');
  badge.style.top = '';
  badge.style.transform = '';
  nameTag.style.removeProperty('--previous-height');

  const base = badge.getBoundingClientRect();
  if (!base.width || !base.height) return;
  const bounds = pitch.getBoundingClientRect();
  // 화면 사각형에는 대시보드 배율이 적용돼 있지만 top은 배율 적용 전 CSS 길이를 받는다.
  // 4px 간격을 화면 단위로 바꿔 검사하고 최종 위치를 기록할 때 다시 나눈다.
  const unit = base.height / badge.offsetHeight;
  const gap = 4 * unit;
  const obstacles = Array.from(pitch.querySelectorAll(
    '.dp-lineup-node, .dp-lineup-name, .dp-node-badge, .dp-node-rating, .dp-node-count, .dp-node-count-og, .dp-card'
  ), el => el.getBoundingClientRect()).filter(r => r.width && r.height);

  // 한 줄은 아이콘까지 함께 줄이되 12px 글자가 약 10px보다 작아지지 않게 한다.
  // 각 장애물의 왼쪽 또는 위쪽 중 한 방향으로만 떨어져도 충돌을 피할 수 있다.
  function fitOneLine(rect, above) {
    let scale = Math.min(1, (bounds.right - rect.left) / rect.width);
    for (const r of obstacles) {
      if (r.right + gap <= rect.left || (above ? r.top >= rect.bottom + gap : r.bottom + gap <= rect.top)) continue;
      const width = r.left - gap - rect.left;
      const height = above ? rect.bottom - gap - r.bottom : r.top - gap - rect.top;
      // 한 장애물은 가로 또는 세로 한쪽만 피하면 되므로 큰 비율까지 허용한다.
      // 모든 장애물을 동시에 피하려면 지금까지 구한 한계 중 가장 작은 비율을 적용한다.
      scale = Math.min(scale, Math.max(width / rect.width, height / rect.height));
    }
    if (scale < 0.85) return false;
    if (scale < 1) badge.style.transform = `scale(${scale})`;
    return true;
  }
  if (fitOneLine(base, false)) return;

  badge.classList.add('is-two-line');
  const two = badge.getBoundingClientRect();
  const chipTop = teamChip.getBoundingClientRect().top;
  if (two.right <= bounds.right && two.bottom + gap <= chipTop && !obstacles.some(r =>
    r.left < two.right + gap && r.right + gap > two.left && r.top < two.bottom + gap && r.bottom + gap > two.top
  )) {
    nameTag.style.setProperty('--previous-height', `${badge.offsetHeight}px`);
    return;
  }

  // 같은 팀명 요소에 둔 채 위치만 바꿔 다음 리사이즈에서 기본 배치부터 다시 검사한다.
  badge.classList.remove('is-two-line');
  badge.classList.add('is-above-formation');
  badge.style.top = `${(chipTop - nameTag.getBoundingClientRect().top - gap - base.height) / unit}px`;
  if (!fitOneLine(badge.getBoundingClientRect(), true)) {
    badge.classList.add('is-two-line');
    badge.style.top = `${(chipTop - nameTag.getBoundingClientRect().top - gap - two.height) / unit}px`;
  }
}

/** 큰/작은 캠 라인업 패널의 모든 팀칩에 대해 노드/이름라벨과의 충돌을 fitTeamChip으로 정리. */
function fitBigLineupTeamChips(root) {
  const TEAM_LABEL_REFERENCE_WIDTH_PX = 280;
  const TEAM_LABEL_MIN_SCALE = 0.55;
  const scope = root || document;
  const panels = scope?.matches?.('[data-dp-role="lineup"]')
    ? [scope]
    : Array.from(scope.querySelectorAll('[data-dp-role="lineup"]'));

  panels.forEach(panel => {
    const isBigLayout = !!panel.closest('.layout-big .lp-lineup');
    const isSmallLayout = !!panel.closest('.layout-small .lp-lineup-s');
    if (!isBigLayout && !isSmallLayout) return;

    const pitches = Array.from(panel.querySelectorAll('.dp-lineup-vertical-pitch'));
    if (!pitches.length) return;

    pitches.forEach(pitch => {
      const pitchWidth = pitch.getBoundingClientRect().width;
      const teamLabelScale = pitchWidth > 0
        ? Math.max(TEAM_LABEL_MIN_SCALE, Math.min(1, pitchWidth / TEAM_LABEL_REFERENCE_WIDTH_PX))
        : 1;
      pitch.style.setProperty('--lp-team-label-scale', teamLabelScale.toFixed(3));

      pitch.querySelectorAll('.dp-lineup-team-name, .dp-lineup-team-chip .dp-side-edit-btn').forEach(el => {
        el.style.width = '';
        el.style.fontSize = '';
      });
      pitch.querySelectorAll('.dp-lineup-team-fm').forEach(el => {
        el.style.fontSize = '';
      });
      pitch.querySelectorAll('.dp-lineup-team-main').forEach(el => {
        el.classList.remove('is-stacked');
        if (el.closest('.dp-lineup-team-name-tag, .layout-small .lp-lineup-s')) el.style.padding = '';
      });
      // .dp-lineup-team-name-tag(분할 모드 좌상단 팀명 라벨)도 같은 파이프라인으로 처리해야
      // 포메이션 chip과 마찬가지로 노드/이름표와 겹칠 때 가장자리로 밀리며, 그래야 두 라벨의
      // 실제 렌더 위치가 하프라인 기준 대칭을 유지한다 — 둘 다 겹침이 없으면 기본값(3%) 그대로,
      // 겹치면 똑같은 규칙으로 안쪽으로 밀린다.
      pitch.querySelectorAll('.dp-lineup-team-chip, .dp-lineup-team-name-tag').forEach(chip => {
        chip.style.top = '';
        chip.style.bottom = '';
      });

      pitch.querySelectorAll('.dp-lineup-team-chip, .dp-lineup-team-name-tag').forEach(chip => {
        const collisionEls = Array.from(
          pitch.querySelectorAll('.dp-lineup-node, .dp-lineup-name-wrap, .dp-node-badge, .dp-node-rating, .dp-node-count, .dp-node-count-og, .dp-card')
        ).filter(target => target !== chip && !chip.contains(target));
        const isNameTag = chip.classList.contains('dp-lineup-team-name-tag');
        fitTeamChip(chip, collisionEls, {
          preferShrink: isSmallLayout,
          // 라벨의 기준점(팀명=좌상단, 포메이션=좌하단, 버튼=우하단)을 고정하고
          // 충돌은 폭/폰트 축소로만 해결해 리사이즈 때 피치 안쪽으로 밀리지 않게 한다.
          allowNudge: false,
          // name-tag는 항상 top 앵커(CSS: .dp-lineup-team-name-tag { top:3% }) — chip처럼
          // is-home/away 클래스로 top/bottom을 추정하면 안 된다.
          forceBottomAnchored: isNameTag ? false : undefined,
        });
        tightenTeamChipNameToRenderedLines(chip.querySelector('.dp-lineup-team-name'));
        // 최소 폰트/폭에 도달해도 배지와 겹치면 마지막으로 상단 여백을 사용한다.
        // 이름 후보 선택과 최종 폭 조정 이후의 실제 배경을 다시 검사한다.
        if (isNameTag) {
          const labels = collisionEls.filter(target => !target.matches('.dp-lineup-node'));
          if (teamChipOverlapsAny(chip, labels)) {
            nudgeTeamChipTowardEdge(chip, labels, { forceBottomAnchored: false, minOffset: 0 });
          }
        }
      });

      // 팀 이름 라벨(top 앵커)과 포메이션 chip(split 모드에서는 항상 bottom 앵커)은 기본값이
      // 같아도(3%) 서로 다른 콘텐츠(윗줄 포워드 vs 아랫줄 GK)와 겹쳐서 각자 다른 만큼 밀릴 수
      // 있다 — 그러면 더 이상 하프라인 기준 대칭이 아니게 된다. 둘 다 있으면 더 많이 밀린
      // (=더 작은 오프셋) 쪽으로 강제 통일해 항상 대칭을 유지한다.
      const nameTag = pitch.querySelector('.dp-lineup-team-name-tag');
      const teamChip = pitch.querySelector('.dp-lineup-team-chip');
      if (nameTag && teamChip) {
        const tagOffset = parseFloat(getComputedStyle(nameTag).top);
        const chipOffset = parseFloat(getComputedStyle(teamChip).bottom);
        if (Number.isFinite(tagOffset) && Number.isFinite(chipOffset)) {
          const unified = Math.min(tagOffset, chipOffset);
          nameTag.style.top = `${unified}px`;
          teamChip.style.bottom = `${unified}px`;
        }
      }
      fitPreviousLineupBadge(pitch, nameTag, teamChip);
    });
  });
}

/** 카메라 합친 피치의 홈 원톱 이름표 아래를 하프라인에 맞춘다. 새 충돌이 생기면 이동하지 않는다. */
function alignCombinedSoloForwardName(labels) {
  for (const nameEl of labels) {
    const wrap = getLineupNameWrap(nameEl);
    if (!wrap?.matches('.is-combined-solo-forward.is-home') || !canMeasureTextElement(nameEl)) continue;
    const pitch = wrap.closest('.dp-lineup-vertical-pitch');
    const node = pitch.querySelector('.dp-lineup-node.is-combined-solo-forward.is-home');
    const midline = pitch.querySelector('.dp-lineup-marking-midline');
    if (!node || !midline) continue;
    const pitchRect = getDisplayLayoutRect(pitch), line = getDisplayLayoutRect(midline);
    const delta = (line.top + line.bottom) / 2 - getDisplayLayoutRect(nameEl).bottom;
    if (Math.abs(delta) < 0.5 || pitchRect.height <= 0) continue;
    const parts = [...pitch.querySelectorAll('.is-combined-solo-forward.is-home')];
    const previous = parts.map(el => el.style.top);
    parts.forEach(el => { el.style.top = `${parseFloat(el.style.top) + delta / pitchRect.height * 100}%`; });
    const others = labels.filter(el => el !== nameEl && el.closest('.dp-lineup-vertical-pitch') === pitch);
    const badges = parts.flatMap(el => [...el.querySelectorAll('.dp-node-badge, .dp-node-rating')]).filter(canMeasureTextElement);
    const safe = !lineupNameCandidateRectCollides(getDisplayLayoutRect(nameEl), nameEl, getLineupNameNaturalWidthCollisionTargets(nameEl, labels))
      && !others.some(el => nameOverlapsNodeCircleSignificantly(el, node)
        || badges.some(badge => wrapsOverlap(el, badge)));
    if (!safe) parts.forEach((el, i) => { el.style.top = previous[i]; });
  }
}

/** 3-5-1-1 윙백 이름표 하단을 같은 팀 중앙 미드필더 평점 배지 하단에 맞춘다. */
function alignCombinedWingbackNames(labels) {
  let moved = false;
  for (const nameEl of labels) {
    const wrap = getLineupNameWrap(nameEl);
    if (!wrap?.matches('.is-combined-wingback') || !canMeasureTextElement(nameEl)) continue;
    const pitch = wrap.closest('.dp-lineup-vertical-pitch');
    const side = getLineupNameSide(nameEl);
    const midfielders = [...pitch.querySelectorAll(`.dp-lineup-node.is-combined-midfielder.is-${side}`)];
    const targets = midfielders.map(node => {
      const rating = node.querySelector('.dp-node-rating');
      return canMeasureTextElement(rating) ? rating : node.querySelector('.dp-lineup-avatar, .dp-lineup-circle');
    }).filter(canMeasureTextElement);
    if (!targets.length) continue;
    const bottom = Math.max(...targets.map(el => getDisplayLayoutRect(el).bottom));
    const pitchRect = getDisplayLayoutRect(pitch);
    const height = pitchRect.height;
    if (height <= 0) continue;
    // 이름은 아래쪽을 고정해 한 줄·두 줄 후보를 같은 기준선에서 비교한다.
    wrap.style.transform = '';
    const gap = new DOMMatrix(getComputedStyle(wrap).transform).m42;
    wrap.style.transform = 'translate(-50%, -100%)';
    wrap.style.top = `${(bottom - pitchRect.top) / height * 100}%`;
    const nodeTop = (getDisplayLayoutRect(nameEl).top - gap - pitchRect.top) / height * 100;
    pitch.querySelectorAll(`.is-combined-wingback.is-${side}`).forEach(el => {
      if (el === wrap || el.matches('.dp-lineup-name-wrap')) return;
      if (el.dataset.playerId === wrap.dataset.playerId || (el.matches('.dp-lineup-sub-layer')
        && el.style.left === wrap.style.left)) {
        if (Math.abs(parseFloat(el.style.top) - nodeTop) * height / 100 > 0.5) moved = true;
        el.style.top = `${nodeTop}%`;
      }
    });
  }
  return moved;
}

/** 윙백 교체 배지는 이름표 위의 여유 안에서만 내려 수비 이름표와의 작은 접촉을 없앤다. */
function fitCombinedWingbackSubBadges(labels) {
  for (const nameEl of labels) {
    const wrap = getLineupNameWrap(nameEl);
    if (!wrap?.matches('.is-combined-wingback') || !canMeasureTextElement(nameEl)) continue;
    const pitch = wrap.closest('.dp-lineup-vertical-pitch');
    const side = getLineupNameSide(nameEl);
    const layers = [...pitch.querySelectorAll(`.dp-lineup-sub-layer.is-combined-wingback.is-${side}`)]
      .filter(el => el.style.left === wrap.style.left);
    for (const layer of layers) for (const badge of layer.querySelectorAll('.dp-node-sub-in, .dp-node-sub-out')) {
      badge.style.marginTop = '';
      const rect = getDisplayLayoutRect(badge);
      const others = labels.filter(el => el !== nameEl && el.closest('.dp-lineup-vertical-pitch') === pitch)
        .map(getDisplayLayoutRect).filter(other => rectsOverlap(rect, other));
      if (!others.length) continue;
      const delta = Math.max(...others.map(other => other.bottom - rect.top + 2));
      if (delta > 0 && rect.bottom + delta <= getDisplayLayoutRect(nameEl).top - 2) badge.style.marginTop = `${delta}px`;
    }
  }
}

/** 재측정할 때 이전 간격이나 축소 배율이 누적되지 않도록 기본 좌표를 복원한다. */
function resetOutScorerRows(rows) {
  for (const row of rows) {
    row.style.transform = '';
    row.style.marginLeft = '';
  }
}

/** 피치 밖에서는 이름이 여러 줄이 돼도 다음 선수의 원과 교체 배지를 덮지 않도록 한다. */
function fitOutScorerRows(rows) {
  const screenBottom = toDisplayLayoutRect(new DOMRect(0, 0, innerWidth, innerHeight)).bottom;
  const targets = '.dp-lineup-node, .dp-node-badge, .dp-node-rating, .dp-lineup-name';
  const rects = root => [...root.querySelectorAll(targets)].map(getDisplayLayoutRect).filter(r => r.height > 0);
  const columns = new Map();
  for (const row of rows) {
    const name = row.querySelector('.dp-lineup-name');
    if (!canMeasureTextElement(name)) continue;
    const parent = row.parentElement;
    if (!columns.has(parent)) columns.set(parent, new Map());
    const groups = columns.get(parent);
    const key = row.style.left;
    if (!groups.has(key)) groups.set(key, { home: [], away: [] });
    const anchor = getDisplayLayoutRect(row);
    const parts = rects(row);
    const top = Math.min(...parts.map(rect => rect.top));
    const bottom = Math.max(...parts.map(rect => rect.bottom));
    groups.get(key)[row.dataset.side].push({ row, anchor, top, bottom, height: bottom - top });
  }

  for (const [parent, groups] of columns) {
    const bounds = getDisplayLayoutRect(parent);
    for (const { home, away } of groups.values()) {
      // 같은 열에서는 먼저 나간 선수가 맨 아래다. 원정 선수는 홈 이름표 아래까지만 올라간다.
      for (const team of [home, away]) {
        if (!team.length) continue;
        const limit = team === away && team[0].row.dataset.half
          ? Math.max(bounds.top + bounds.height / 2, (home[0]?.bottom ?? bounds.top) + 4)
          : bounds.top + 4;
        const clipped = team[0].bottom > screenBottom;
        if (!clipped && team.every((item, i) => i === 0 || item.bottom < team[i - 1].top)
          && !(team === away && home.length && team.at(-1).top <= home[0].bottom)) continue;

        // 맨 아래 이름표를 고정한다. 여유가 없으면 간격부터 줄이고 마지막에만 열 전체를 같은 비율로 줄인다.
        let bottom = clipped ? screenBottom - 4 : team[0].bottom;
        const available = bottom - limit;
        const total = team.reduce((sum, item) => sum + item.height, 0);
        const gaps = team.length - 1;
        const gap = Math.min(10, Math.max(4, (available - total) / Math.max(1, gaps)));
        const scale = Math.min(1, (available - gaps * gap) / total);
        if (scale <= 0) continue;
        for (const item of team) {
          const dy = bottom - (item.bottom - item.anchor.top) * scale - item.anchor.top;
          item.row.style.transform = `translateY(${dy}px) scale(${scale})`;
          bottom -= item.height * scale + gap;
        }
      }
    }
  }
  // 위로 옮긴 긴 이름이 피치 안 선수나 앞 열에 닿으면 해당 열만 바깥쪽으로 띄운다.
  for (const [parent, groups] of columns) {
    const obstacles = [...parent.querySelectorAll('.dp-lineup-vertical-pitch')].flatMap(rects);
    for (const [left, { home, away }] of groups) {
      const direction = parseFloat(left) < 0 ? -1 : 1;
      const items = [...home, ...away];
      const boxes = items.flatMap(item => rects(item.row));
      let shift = 0;
      for (const box of boxes) for (const other of obstacles) {
        if (box.top >= other.bottom || box.bottom <= other.top) continue;
        const distance = direction > 0 ? other.right - box.left : box.right - other.left;
        if (distance >= 0) shift = Math.max(shift, distance + 4);
      }
      if (shift) {
        for (const { row } of items) row.style.marginLeft = `${direction * shift}px`;
      }
      for (const box of boxes) obstacles.push({
        top: box.top, bottom: box.bottom, left: box.left + direction * shift, right: box.right + direction * shift,
      });
    }
  }
}

/**
 * 라인업 토큰 이름 pill 처리 — 네 단계.
 *  0) 고정폭(113px) 캡 없이 한 줄로 폈을 때의 자연 폭을 먼저 시도한다. 주변 라벨/원/배지/팀칩/
 *     피치 경계 중 실제로 겹치는 게 하나도 없으면 그 폭을 그대로 유지(원톱처럼 옆이 비어 있는
 *     경우 불필요하게 2줄로 줄바꿈되는 것을 막음). 겹치는 게 있으면 즉시 되돌리고 기존 1)~3)
 *     로직에 그대로 맡긴다 — 안전망은 그대로 유지.
 *  1) (0단계가 실패한 라벨만) fitLineupNameSelf — 설정 폰트 그대로 2줄 클램프 유지 시도.
 *     2줄로도 넘치면(scrollHeight > clientHeight) 그제서야 font-size를 min 7px까지 축소,
 *     끝나면 항상 lockLineupNameWidth로 width를 실제 텍스트 폭에 맞춰 고정.
 *  2) 다른 라벨/팀칩과 겹치는 쌍이 남으면 페어별로: 폭 좁히기(tightenLineupNameWidth) →
 *     (그 라벨이 nowrap 1줄 상태였다면) 폰트 유지한 채 2단계로 되돌리기 → 그래도 안 풀리면
 *     그제서야 font-size 축소. 폰트 유지가 항상 우선이므로 이 순서를 지킨다.
 *  3) 큰 캠 축소 상황에서만 남는 충돌(잔여 라벨-라벨, 라벨-팀칩, 라벨-배지, 라벨-원)을
 *     별도 패스로 한 번 더 폭/폰트 축소.
 *
 * 호출 시점: innerHTML 갱신 후 다음 frame, 라인업 리사이즈 종료 후에도 다시 호출.
 */
function fitLineupNamePills(root, wingbackPass = 0) {
  const scope = root || document;
  const outRows = scope.querySelectorAll('.dp-outscorer-row');
  resetOutScorerRows(outRows);
  const labels = Array.from(scope.querySelectorAll('.dp-lineup-name'))
    .filter(nameEl => !!(nameEl && nameEl.firstChild));
  const configuredFonts = new Map();

  // 0) 모든 라벨을 먼저 CSS 기본 상태로 되돌린다 — 이 reset과 아래 1)의 처리를 같은 루프
  // 안에서 하면, 처리 순서상 앞선 라벨이 아직 reset 안 된(직전 렌더의 낡은 크기로 남아있는)
  // 뒤쪽 라벨을 기준으로 충돌을 판정하게 되어 — 폰트 크기 등 조건이 바뀐 직후엔 그 낡은
  // 스냅샷이 실제 결과와 달라져 둘 다 넓어진 라벨이 서로 겹치는 사고가 날 수 있다. 그래서
  // reset을 전부 끝낸 뒤에야 1)을 시작해, 모든 충돌 판정이 항상 "이번 렌더의 동일한 기준선"
  // 위에서 이뤄지도록 한다.
  labels.forEach(nameEl => {
    resetLineupNameWrapOffset(nameEl);
    resetLineupSurnameBreaks(nameEl);
    nameEl.style.width = '';
    nameEl.style.fontSize = '';
    nameEl.style.maxWidth = '';
    nameEl.style.whiteSpace = '';
    nameEl.style.display = '';
    nameEl.style.flexShrink = '';
  });
  // 모든 초기화를 마친 뒤 읽어야 라벨마다 스타일 재계산이 반복되지 않는다.
  labels.forEach(nameEl => {
    configuredFonts.set(nameEl, parseFloat(getComputedStyle(nameEl).fontSize));
  });
  alignCombinedWingbackNames(labels);
  fitCombinedWingbackSubBadges(labels);

  // 0-a) 주장 완장 배지가 있는 라벨은 reset된 측정값을 기준으로 "등번호 왼쪽" vs
  // "번호+이름 뒤" 중 이름이 더 크게 표시되는 배치로 확정한다. 이후 단계(자연 1줄/2줄/축소)가
  // 이 확정된 순서를 그대로 측정 대상으로 삼는다.
  labels.forEach(nameEl => {
    resolveLineupCaptainBadgePlacement(nameEl, labels);
  });

  // 1) 먼저 자연 1줄 폭이 안전한지 시도하고(주변과 안 겹치면 그대로 유지), 안전하지 않으면
  // 기존 텍스트 폭 고정/축소 로직으로 넘긴다.
  const naturalSizes = measureLineupNameNaturalSizes(labels);
  fitShortSinglePitchNames(naturalSizes, configuredFonts);
  labels.forEach(nameEl => {
    if (!canMeasureTextElement(nameEl)) return;
    if (tryLineupNameNaturalSingleLine(nameEl, labels, naturalSizes.get(nameEl))) return;
    fitLineupNameSelf(nameEl);
  });

  labels.forEach(nameEl => {
    fitLineupNameWithinPitchBounds(nameEl);
  });

  // 2) 공통 충돌 보정: 좁히기 가능한 쪽부터 width를 줄이고, 더 이상 안 되면 font-size를 줄인다.
  let pass = 0;
  while (pass < 24) {
    let changed = false;
    // 한 쌍이라도 조정하면 이 반복을 끝내므로 같은 패스에서는 선수별 위치를 한 번만 읽는다.
    const bounds = labels.map(el => canMeasureTextElement(el) ? getDisplayLayoutRect(el) : null);

    for (let i = 0; i < labels.length; i += 1) {
      for (let j = i + 1; j < labels.length; j += 1) {
        const leftEl = labels[i];
        const rightEl = labels[j];
        if (!bounds[i] || !bounds[j] || !lineupRectsOverlap(bounds[i], bounds[j])) continue;

        const primaryEl = chooseWrapToShrink(leftEl, rightEl);
        const secondaryEl = primaryEl === leftEl ? rightEl : leftEl;

        if ((primaryEl && tightenLineupNameWidth(primaryEl))
          || (secondaryEl && tightenLineupNameWidth(secondaryEl))) {
          changed = true;
          break;
        }

        // 폰트를 줄이기 전에, nowrap 1줄로 확정됐던 라벨이 있으면 먼저 2단계(같은 폰트로
        // 2줄 클램프)로 되돌려서 겹침이 풀리는지 시도한다. 1단계가 욕심을 내서 한 줄을
        // 시도했다가 안 맞으면, 폰트를 줄이는 것보다 줄바꿈을 허용하는 쪽이 우선이다.
        if (primaryEl && isLineupNameInNaturalSingleLineMode(primaryEl)) {
          revertLineupNameToClampMode(primaryEl);
          changed = true;
          break;
        }
        if (secondaryEl && isLineupNameInNaturalSingleLineMode(secondaryEl)) {
          revertLineupNameToClampMode(secondaryEl);
          changed = true;
          break;
        }

        if ((primaryEl && shrinkTextElement(primaryEl, LINEUP_NAME_MIN_FONT_PX))
          || (secondaryEl && shrinkTextElement(secondaryEl, LINEUP_NAME_MIN_FONT_PX))) {
          if (primaryEl) lockLineupNameWidth(primaryEl);
          if (secondaryEl) lockLineupNameWidth(secondaryEl);
          changed = true;
          break;
        }
      }
      if (changed) break;
    }

    if (!changed) break;
    pass += 1;
  }

  // 3) 큰 캠 축소 상태에서만 남는 충돌은 별도 패스로 한 번 더 정리한다.
  fitResidualBigLineupNameCollisions(labels);
  fitBigLineupNameAgainstOtherLabels(labels);
  fitBigLineupNameAgainstTeamChips(labels);
  fitBigLineupNameAgainstPriorityBadges(labels);
  fitBigLineupNameAgainstOpposingBadges(labels);
  labels.forEach(nameEl => {
    fitLineupNameWithinPitchBounds(nameEl);
  });
  fitResidualBigLineupNameCollisions(labels);
  fitBigLineupNameAgainstOtherLabels(labels);
  fitBigLineupNameAgainstTeamChips(labels);
  fitBigLineupNameAgainstPriorityBadges(labels);
  fitBigLineupNameAgainstOpposingBadges(labels);
  // 라벨이 다른 선수의 원 자체와 겹치는 경우 (기존 패스가 감지 못하는 gap 보완)
  fitLineupNamesAgainstNodeCircles(labels);
  labels.forEach(nameEl => { fitLineupNameWithinPitchBounds(nameEl); });
  fitBigLineupTeamChips(scope);
  // 줄이기만 하는 충돌 보정 이후, 이웃이 줄어 생긴 공간만큼 작아진 라벨을 다시 키운다.
  regrowShrunkLineupNames(labels, configuredFonts);
  // 기존 결과가 우선이다. 모든 충돌 보정 이후 더 큰 폰트가 안전하게 들어갈 때만 개선한다.
  labels.forEach(nameEl => improveLineupNameWithNumberLine(nameEl, labels, configuredFonts.get(nameEl)));
  regrowLineupNamesWithNeighborWrap(labels, configuredFonts);
  alignCombinedSoloForwardName(labels);
  if (alignCombinedWingbackNames(labels) && wingbackPass < 2) {
    fitLineupNamePills(scope, wingbackPass + 1);
    return;
  }
  fitCombinedWingbackSubBadges(labels);
  // 윙백 원과 함께 이동한 교체 배지를 기준으로 수비 이름표의 최종 여백을 다시 확인한다.
  if (labels.some(el => getLineupNameWrap(el)?.matches('.is-combined-wingback'))) {
    fitBigLineupNameAgainstPriorityBadges(labels.filter(el => !getLineupNameWrap(el)?.matches('.is-combined-wingback')));
  }
  if (outRows.length) fitOutScorerRows(outRows);
  stampLineupNameFit(scope);
}

// ━━━ [라인업 이름 피팅 중복 생략] 같은 렌더 결과를 같은 크기에서 다시 맞추지 않기 ━━━
// 경기 로딩 한 번에 렌더 직후 / 화면 폭 재계산 후 / 페이지 전환 후 / 패널 크기 감지 후
// 경로가 각자 fitLineupNamePills를 예약해 같은 패널을 4번까지 다시 맞췄다. 피팅 결과는
// 패널 안 DOM(라벨 요소)과 패널/피치 크기, 로딩된 폰트로만 정해지므로, 이 셋이 직전
// 피팅과 같으면 결과도 같다 — 그런 예약 호출만 fitLineupNamePillsIfChanged로 건너뛴다.
// 설정 변경/리사이즈 종료처럼 직접 호출하는 경로는 그대로 fitLineupNamePills로 항상 다시 맞춘다.
const lineupNameFitStamps = new WeakMap();
/**
 * 라벨이 쓰는 글꼴 중 로딩이 끝난 글꼴 수. 라벨 글꼴이 늦게 로딩되면 값이 바뀌어 다시 맞춘다.
 * 점수판 테마 글꼴처럼 라벨과 무관한 글꼴의 로딩은 결과에 영향이 없으므로 세지 않는다.
 *
 * @param {HTMLElement|null} label 계산된 font-family를 확인할 라벨.
 * @returns {number} 라벨의 글꼴 목록과 일치하는 loaded 상태 FontFace 수. 측정 대상이 없으면 0.
 */
function getLineupNameLoadedFontCount(label) {
  if (!label || !document.fonts) return 0;
  const families = getComputedStyle(label).fontFamily.split(',')
    .map(name => name.trim().replace(/^['"]|['"]$/g, '').toLowerCase());
  let count = 0;
  document.fonts.forEach(face => {
    if (face.status === 'loaded' && families.includes(face.family.replace(/^['"]|['"]$/g, '').toLowerCase())) count += 1;
  });
  return count;
}

/**
 * 이름 DOM의 동일성·개수, 패널과 피치의 기하 정보, 관련 글꼴 준비 상태를 기록한다.
 * 화면 전체가 이동해도 내부 충돌 관계는 같으므로 패널을 기준으로 한 상대 좌표를 사용한다.
 * 좌표는 소수 셋째 자리까지 기록해 좌표 차감의 미세한 부동소수 오차로 재피팅하지 않는다.
 * 텍스트 교체 등 DOM을 새로 만드는 경로는 첫 라벨의 참조 변경으로 구분한다.
 *
 * @param {HTMLElement} panel 피팅 입력을 수집할 라인업 패널.
 * @returns {{first: Element|null, count: number, size: string, font: number}} 재사용 비교용 입력값.
 */
function getLineupNameFitSignature(panel) {
  const labels = panel.querySelectorAll('.dp-lineup-name');
  const panelRect = panel.getBoundingClientRect();
  const rectKey = el => {
    const r = el.getBoundingClientRect();
    // 좌표를 빼면서 생긴 부동소수 오차를 없앤다. 실제 크기와 내부 배치 변화는 유지한다.
    return [r.left - panelRect.left, r.top - panelRect.top, r.width, r.height].map(n => n.toFixed(3)).join(',');
  };
  const pitches = Array.from(panel.querySelectorAll('.dp-lineup-vertical-pitch'), rectKey).join('|');
  // 같이보기의 피치 이름 크기는 패널 크기를 바꾸지 않고도 달라진다. 기준 글씨 크기가 바뀌면 이전 측정 결과를 재사용하지 않는다.
  const base = getComputedStyle(panel).getPropertyValue('--lp-name-base-size');
  // OUT 열은 마지막 이름표가 화면 아래에서 잘리는지도 검사한다.
  const bottomSpace = panel.querySelector('.dp-outscorer-row') ? (innerHeight - panelRect.bottom).toFixed(3) : '';
  return { first: labels[0] || null, count: labels.length, size: `${rectKey(panel)}|${pitches}|${base}|${bottomSpace}`, font: getLineupNameLoadedFontCount(labels[0]) };
}

/**
 * 피팅이 끝난 실제 DOM과 크기를 패널별 WeakMap에 저장한다.
 * 한 패널을 전달하면 그 패널만, 문서나 상위 컨테이너를 전달하면 내부 라인업 패널을 기록한다.
 * 결과를 적용하기 전에 저장하면 피팅 자체가 바꾼 크기를 다음 호출에서 변경으로 오인하므로
 * 반드시 피팅 완료 후 호출해야 한다.
 *
 * @param {Document|Element} [scope] 기록할 범위. 생략하면 document 전체.
 * @returns {void} 패널별 피팅 입력 캐시를 갱신한다.
 */
function stampLineupNameFit(scope) {
  const panels = scope?.matches?.('[data-dp-role="lineup"]')
    ? [scope]
    : Array.from((scope || document).querySelectorAll('[data-dp-role="lineup"]'));
  panels.forEach(panel => lineupNameFitStamps.set(panel, getLineupNameFitSignature(panel)));
}

/**
 * 표시 가능한 패널의 DOM·기하 정보·글꼴 상태가 이전 피팅과 다를 때만 이름을 다시 맞춘다.
 * 숨은 패널은 0 크기를 결과로 저장하지 않으며 활성화 후 실제 크기로 피팅하도록 남겨 둔다.
 * 직접 피팅이 필요한 설정 변경 등의 경로는 fitLineupNamePills를 호출할 수 있다.
 *
 * @param {HTMLElement} panel 재사용 여부를 검사할 라인업 패널.
 * @returns {boolean} 실제 피팅을 실행하면 true, 숨겨졌거나 입력이 같아 생략하면 false.
 */
function fitLineupNamePillsIfChanged(panel) {
  // 숨은 패널은 측정 결과를 남기지 않고, 페이지가 활성화된 뒤 실제 크기로 맞춘다.
  if (!canMeasureTextElement(panel)) return false;
  const prev = lineupNameFitStamps.get(panel);
  if (prev) {
    const next = getLineupNameFitSignature(panel);
    if (prev.first === next.first && prev.count === next.count && prev.size === next.size && prev.font === next.font) return false;
  }
  fitLineupNamePills(panel);
  return true;
}

// 라인업 리사이즈/설정 변경 후 외부에서 다시 fit을 호출할 수 있도록 노출
window.fitLineupNamePills = fitLineupNamePills;
window.fitLineupNamePillsIfChanged = fitLineupNamePillsIfChanged;
window.fitBenchFooterNames = fitBenchFooterNames;
window.balanceBenchInjuryPanelHeights = balanceBenchInjuryPanelHeights;

// 전체화면/창 모드 전환과 display-scale의 resize가 끝난 뒤 실제 피치 폭 기준으로
// 라벨을 다시 계산한다. 한 프레임만 기다리면 transform/zoom 적용 전 치수를 읽을 수
// 있으므로 두 프레임을 건너뛴다.
let lineupViewportFitRaf = 0;
function syncBigLineupFullscreenGeometry() {
  if (typeof applyStoredLineupEdgeOverrides === 'function') applyStoredLineupEdgeOverrides();
}
// 지금 걸린 예약이 두 프레임을 기다리는(폭·배율 확정 대기) 예약인지.
let lineupViewportFitWaitsForLayout = false;
/**
 * 라인업 폭 잠금과 이름·팀칩·벤치 하단 피팅, 벤치/부상 높이 균형을 예약한다.
 * 기본은 두 프레임 뒤(전체화면 전환, resize, 새 경기의 폭 잠금 해제처럼 배치가 한 프레임 뒤에야 확정되는 경우).
 * options.nextFrame이면 다음 프레임 그리기 전에 맞춘다 — 같은 경기 폴링처럼 폭이 그대로인 재렌더에서
 * 두 프레임을 기다리면, 새로 그린 라벨이 맞추기 전 기본 폭(2줄 113px)으로 한 프레임 화면에 보였다가
 * 다시 펴졌다(2026-10-17, 9c45c59에서 예약을 두 프레임으로 통합하며 생긴 회귀. 폴링 15초마다 깜빡임).
 * 두 프레임 예약이 이미 걸려 있으면 그쪽이 맞추므로 다음 프레임 예약으로 바꾸지 않는다.
 *
 * @param {{nextFrame?: boolean}} [options] nextFrame이 true면 한 프레임만 기다린다.
 * @returns {void}
 */
function scheduleLineupViewportFit(options) {
  const nextFrame = options?.nextFrame === true;
  if (lineupViewportFitRaf) {
    if (nextFrame && lineupViewportFitWaitsForLayout) return;
    cancelAnimationFrame(lineupViewportFitRaf);
  }
  lineupViewportFitWaitsForLayout = !nextFrame;
  const run = () => {
    lineupViewportFitRaf = 0;
    lineupViewportFitWaitsForLayout = false;
    syncBigLineupFullscreenGeometry();
    const activePage = document.querySelector('.page.active');
    const scope = activePage || document;
    // 렌더 직후 이미 같은 크기로 맞춘 패널은 다시 맞추지 않는다(폭 고정으로 크기가 바뀐 패널만).
    scope.querySelectorAll('[data-dp-role="lineup"]').forEach(panel => {
      // 이름을 다시 맞추면 팀명과 포메이션도 함께 측정한다. 이전 이름을 재사용한 패널만 별도로 보정한다.
      if (!fitLineupNamePillsIfChanged(panel) && canMeasureTextElement(panel)) fitBigLineupTeamChips(panel);
    });
    fitBenchFooterNames(scope.querySelector('#benchPanel') || document.getElementById('benchPanel'));
    balanceBenchInjuryPanelHeights();
  };
  lineupViewportFitRaf = requestAnimationFrame(nextFrame ? run : () => {
    lineupViewportFitRaf = requestAnimationFrame(run);
  });
}

window.addEventListener('resize', scheduleLineupViewportFit);
window.matchMedia('(display-mode: fullscreen)').addEventListener('change', scheduleLineupViewportFit);
document.addEventListener('fullscreenchange', scheduleLineupViewportFit);

// 첫 page:activated를 기다리면 사용자가 그 전에 F11을 눌렀을 때 원본 폭이
// 저장되지 않을 수 있다. DOM이 이미 준비된 경우 즉시 한 프레임 안에서 폭을 잠근다.
function initializeBigLineupWidthLock() {
  requestAnimationFrame(() => {
    syncBigLineupFullscreenGeometry();
  });
}
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initializeBigLineupWidthLock, { once: true });
} else {
  initializeBigLineupWidthLock();
}

document.addEventListener('page:activated', () => {
  scheduleLineupViewportFit();
});

