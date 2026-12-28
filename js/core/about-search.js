/* 사용 안내(About) 전체 검색.
 * 본문은 메뉴별로 나뉘어 한 메뉴만 보이므로 브라우저의 Ctrl+F로는 다른 메뉴의 내용을 찾을 수 없다.
 * 검색어 처리는 설정 검색(settings-popup.js settingsSearchTerms)을 함께 쓰고, 결과는 제목 단위 목록으로 보여 준다.
 */
(() => {
  const BLOCKS = 'h1,h2,h3,h4,h5,h6,p,li,tr,pre,summary,figcaption';
  const HIGHLIGHT = 'about-search';
  let controller = null;

  /** 설정 검색처럼 띄어쓰기를 무시하면서 원문 위치를 알 수 있도록 글자 사이의 공백을 허용한다. */
  function termPattern(alternatives) {
    const source = alternatives
      .map(term => [...term].map(ch => ch.replace(/[\\^$.*+?()[\]{}|/-]/g, '\\$&')).join('\\s*'))
      .join('|');
    return new RegExp(source, 'giu');
  }

  function matchRanges(text, patterns) {
    return patterns.flatMap(pattern => [...text.matchAll(pattern)].map(m => [m.index, m.index + m[0].length]))
      .sort((a, b) => a[0] - b[0]);
  }

  /** 제목마다 한 묶음으로 본문을 모은다. 중첩 목록은 글자가 실제로 들어 있는 가장 안쪽 항목에만 넣는다. */
  function collectSections(panels) {
    const sections = [];
    for (const { panel, label } of panels) {
      let section = null, block = null;
      const walker = document.createTreeWalker(panel, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode;
        const element = node.parentElement.closest(BLOCKS);
        if (!element || !panel.contains(element)) continue;
        const heading = /^H[1-6]$/.test(element.tagName);
        if (!section || (heading && section.heading !== element)) {
          section = { panel, label, heading: heading ? element : null, blocks: [] };
          sections.push(section);
          block = null;
        }
        if (block?.element !== element) {
          block = section.blocks.find(item => item.element === element);
          if (!block) section.blocks.push(block = { element, nodes: [], text: '' });
        }
        // 표의 칸은 붙어 있지 않으므로 한 칸 띄워 다른 칸의 글자가 한 단어처럼 이어지지 않게 한다.
        const cell = node.parentElement.closest('td,th');
        if (cell !== block.cell && block.text) block.text += ' ';
        block.cell = cell;
        block.nodes.push([node, block.text.length]);
        block.text += node.data;
      }
    }
    return sections.filter(section => section.blocks.some(item => item.text.trim()));
  }

  /** 모든 검색어가 들어 있는 제목만 남기고, 제목에서 찾은 결과와 입력한 말이 그대로 있는 결과를 앞에 둔다. */
  function search(sections, query) {
    const terms = settingsSearchTerms(query);
    if (!terms.length) return { results: [], patterns: [] };
    const patterns = terms.map(termPattern);
    const literal = terms.map(list => termPattern(list.slice(0, 1)));
    // 입력한 말이 그대로 이어서 나오는 항목이 단어가 흩어져 있는 항목보다 앞선다.
    const phrase = termPattern([query.replace(/\s+/g, '').toLowerCase()]);
    const hits = (text, list) => list.filter(pattern => text.search(pattern) >= 0).length;
    const results = [];
    for (const section of sections) {
      const title = section.heading?.textContent || section.label;
      const full = [section.label, title, ...section.blocks.map(block => block.text)].join('\n');
      if (hits(full, patterns) < patterns.length) continue;
      let target = section.blocks[0], best = 0;
      for (const block of section.blocks) {
        // 제목은 목록에 따로 나오므로 같은 조건이면 본문을 미리보기로 쓴다.
        const score = hits(block.text, patterns) * 2 + hits(block.text, [phrase]) * 2 + (block.element === section.heading ? 0 : 1);
        if (hits(block.text, patterns) && score > best) { best = score; target = block; }
      }
      const inTitle = hits(title, patterns) === patterns.length;
      results.push({ section, title, target: inTitle ? section.blocks[0] : target, preview: target,
        score: (inTitle ? 4 : 0) + hits(full, [phrase]) * 2 + (hits(full, literal) === literal.length ? 1 : 0) });
    }
    return { results: results.sort((a, b) => b.score - a.score), patterns };
  }

  /** 찾은 글자를 mark로 감싼다. 본문이 길면 첫 번째 결과 주변만 보여 준다. */
  function markedText(tag, className, text, patterns, limit = Infinity) {
    const element = document.createElement(tag);
    element.className = className;
    const first = matchRanges(text, patterns)[0]?.[0] || 0;
    const start = text.length > limit ? Math.max(0, first - 24) : 0;
    const shown = (start ? '...' : '') + text.slice(start, start + limit).trim() + (start + limit < text.length ? '...' : '');
    let at = 0;
    for (const [from, to] of matchRanges(shown, patterns)) {
      if (from < at) continue;
      const mark = document.createElement('mark');
      mark.textContent = shown.slice(from, to);
      element.append(shown.slice(at, from), mark);
      at = to;
    }
    element.append(shown.slice(at));
    return element;
  }

  /** DOM을 바꾸지 않고 본문에 찾은 글자를 표시한다. 지원하지 않는 브라우저는 이동만 한다. */
  function highlightBody(sections, patterns) {
    if (!window.CSS?.highlights || !window.Highlight) return;
    CSS.highlights.delete(HIGHLIGHT);
    if (!patterns.length) return;
    const ranges = [];
    for (const block of sections.flatMap(section => section.blocks)) {
      const locate = (offset, end) => {
        const entry = block.nodes.findLast(([, start]) => end ? start < offset : start <= offset);
        return [entry[0], Math.min(offset - entry[1], entry[0].length)];
      };
      for (const [from, to] of matchRanges(block.text, patterns)) {
        const range = document.createRange();
        range.setStart(...locate(from, false));
        range.setEnd(...locate(to, true));
        ranges.push(range);
      }
    }
    CSS.highlights.set(HIGHLIGHT, new Highlight(...ranges));
  }

  /**
   * 검색창을 연결한다. 안내서를 다시 불러오면 이전 연결을 끊고 새 본문으로 다시 만든다.
   * @param {{panel:HTMLElement,label:string}[]} panels 메뉴별 본문과 메뉴 이름
   * @param {(panel:HTMLElement, element:HTMLElement)=>void} go 메뉴를 열고 해당 위치로 이동
   */
  window.initAboutSearch = function initAboutSearch(panels, go) {
    const box = document.getElementById('aboutSearch');
    const input = document.getElementById('aboutSearchInput');
    const popup = document.getElementById('aboutSearchResults');
    const list = popup.querySelector('.about-search-list');
    const status = popup.querySelector('.about-search-status');
    controller?.abort();
    controller = new AbortController();
    const { signal } = controller;
    const sections = collectSections(panels);
    let results = [], active = -1;

    const setOpen = open => {
      popup.hidden = !open;
      input.setAttribute('aria-expanded', String(open));
      if (!open) input.removeAttribute('aria-activedescendant');
    };
    const setActive = index => {
      active = index;
      [...list.children].forEach((row, i) => {
        row.setAttribute('aria-selected', String(i === active));
        if (i !== active) return;
        row.scrollIntoView({ block: 'nearest' });
        input.setAttribute('aria-activedescendant', row.id);
      });
    };
    const update = () => {
      const found = search(sections, input.value);
      results = found.results;
      highlightBody(sections, found.patterns);
      list.replaceChildren(...results.map(({ section, title, preview }, index) => {
        const row = document.createElement('div');
        row.id = `aboutSearchResult${index}`;
        row.className = 'about-search-row';
        row.setAttribute('role', 'option');
        const path = document.createElement('span');
        path.className = 'about-search-path';
        path.textContent = section.label;
        row.append(path, markedText('strong', 'about-search-title', title, found.patterns));
        if (preview.element !== section.heading) {
          row.append(markedText('span', 'about-search-text', preview.text.replace(/\s+/g, ' '), found.patterns, 90));
        }
        return row;
      }));
      list.hidden = !results.length;
      list.scrollTop = 0;
      status.textContent = results.length ? `${results.length}개 항목을 찾았습니다.` : '검색 결과가 없습니다.';
      setOpen(found.patterns.length > 0);
      if (results.length) setActive(0);
    };
    const choose = index => {
      const result = results[index];
      if (!result) return;
      setActive(index);
      setOpen(false);
      go(result.section.panel, result.target.element);
    };

    input.addEventListener('input', update, { signal });
    input.addEventListener('focus', () => { if (input.value.trim()) setOpen(true); }, { signal });
    input.addEventListener('click', () => { if (input.value.trim()) setOpen(true); }, { signal });
    input.addEventListener('keydown', event => {
      if (event.isComposing) return;
      if (event.key === 'Escape') {
        event.preventDefault(); event.stopPropagation();
        if (!popup.hidden) setOpen(false);
        else { input.value = ''; update(); }
      } else if (event.key === 'Enter') {
        event.preventDefault();
        // 목록이 닫힌 뒤에 Enter를 다시 누르면 다음 결과로 넘어간다.
        choose(popup.hidden ? (active + 1) % results.length : active);
      } else if (['ArrowDown', 'ArrowUp'].includes(event.key) && results.length) {
        event.preventDefault();
        const step = event.key === 'ArrowDown' ? 1 : -1;
        const next = popup.hidden ? active : (active + step + results.length) % results.length;
        setOpen(true);
        setActive(next);
      }
    }, { signal });
    // 목록을 눌러도 입력창의 포커스를 유지해 Enter로 다음 결과를 이어서 볼 수 있게 한다.
    list.addEventListener('mousedown', event => event.preventDefault(), { signal });
    list.addEventListener('click', event => {
      const row = event.target.closest('.about-search-row');
      if (row) choose([...list.children].indexOf(row));
    }, { signal });
    document.addEventListener('pointerdown', event => { if (!box.contains(event.target)) setOpen(false); }, { signal });
    box.addEventListener('focusout', event => {
      if (event.relatedTarget && !box.contains(event.relatedTarget)) setOpen(false);
    }, { signal });
    if (input.value) { update(); setOpen(false); }
  };
})();
