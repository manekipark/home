(() => {
  const list = document.getElementById('workList');
  if (!list) return;
  const sheetUrl = 'https://docs.google.com/spreadsheets/d/1BjRAC35G74CYgUUkntD-I8NwLE8aiNt6KH_8lLLQALQ/gviz/tq?tqx=out:csv&gid=20261227&headers=1';
  function parseCsv(text) {
    const rows = [];
    let row = [], value = '', quoted = false;
    for (let i = 0; i < text.length; i++) {
      const char = text[i], next = text[i + 1];
      if (quoted) {
        if (char === '"' && next === '"') { value += '"'; i++; }
        else if (char === '"') quoted = false;
        else value += char;
      } else if (char === '"') quoted = true;
      else if (char === ',') { row.push(value); value = ''; }
      else if (char === '\n') {
        row.push(value);
        if (row.some(cell => cell.trim())) rows.push(row);
        row = []; value = '';
      } else if (char !== '\r') value += char;
    }
    row.push(value);
    if (row.some(cell => cell.trim())) rows.push(row);
    return rows;
  }
  function normalize(rows) {
    const headers = rows.shift()?.map(v => v.trim().replace(/^\uFEFF/, '')) || [];
    if (!['開催日','主催・開催先','実績名','URL'].every(h => headers.includes(h))) throw new Error('Invalid sheet headers');
    return rows.map(values => {
      const get = h => (values[headers.indexOf(h)] || '').trim();
      return {date:get('開催日'), host:get('主催・開催先'), title:get('実績名'), type:get('区分'), role:get('役割・所属等'), description:get('概要'), url:get('URL')};
    }).filter(item => item.title).sort((a,b) => {
      const dateKey = s => s.split(/[/-]/).map((part, i) => part.padStart(i === 0 ? 4 : 2, '0')).join('');
      return dateKey(b.date).localeCompare(dateKey(a.date));
    });
  }
  function status(message) {
    const p = document.createElement('p');
    p.className = 'media-status'; p.textContent = message; list.replaceChildren(p);
  }
  function render(items) {
    if (!items.length) { status('講演実績は掲載準備中です。'); return; }
    list.replaceChildren(...items.map(item => {
      const article = document.createElement('article'); article.className = 'media-item';
      const meta = document.createElement('div');
      if (item.date) { const time = document.createElement('time'); time.textContent = item.date; const parts = item.date.split(/[/-]/); if (parts.length === 3 && parts.every(p => /^\d+$/.test(p))) time.dateTime = parts.map((p,i)=>p.padStart(i===0?4:2,'0')).join('-'); meta.append(time); }
      if (item.host) { const host = document.createElement('span'); host.className = 'media-source'; host.textContent = item.host; meta.append(host); }
      const title = document.createElement('h3');
      let url;
      try { const parsed = new URL(item.url); if (['https:', 'http:'].includes(parsed.protocol)) url = parsed.href; } catch (_) {}
      if (url) {
        const anchor = document.createElement('a');
        anchor.href = url; anchor.target = '_blank'; anchor.rel = 'noopener noreferrer'; anchor.textContent = item.title;
        title.append(anchor);
      } else title.textContent = item.title;
      article.append(meta, title);
      if (item.role || item.type) {
        const p = document.createElement('p'); p.textContent = [item.type, item.role].filter(Boolean).join('｜'); article.append(p);
      }
      if (item.description) { const p = document.createElement('p'); p.textContent = item.description; article.append(p); }
      return article;
    }));
  }
  (async () => {
    try {
      const response = await fetch(sheetUrl);
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const items = normalize(parseCsv(await response.text()));
      if (!items.length) throw new Error('Empty feed');
      render(items);
    } catch (_) { if (!list.querySelector('.media-item')) status('講演実績を読み込めませんでした。'); }
  })();
})();
