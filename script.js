const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

const orbitStage = document.querySelector('[data-card-wheel]');
const orbitCards = [...document.querySelectorAll('.orbit-card')];
const orbitPrev = document.querySelector('.orbit-prev');
const orbitNext = document.querySelector('.orbit-next');
const orbitCount = document.querySelector('.orbit-count');
const orbitMobile = window.matchMedia('(max-width: 760px)');
const orbitCloneCount = 2;
let orbitIndex = 0;
let orbitSlots = [];
let orbitScrollFrame = 0;
let orbitSettleTimer = 0;
let orbitArrowTarget = null;
let orbitTouching = false;
let orbitVideoTimer = 0;
let orbitStageVisible = false;

function pauseOrbitVideo(video) {
  if (!video.paused) video.pause();
  if (video.readyState >= 1 && video.currentTime > 0) video.currentTime = 0;
}

// Only the real, front-facing card may play. Mobile's duplicate edge slots
// show static posters, so one and only one video can run after snapping.
function isOrbitVideoEligible(video) {
  const card = orbitCards[orbitIndex];
  if (!card?.contains(video) || !orbitStageVisible || document.hidden || reduceMotion.matches) return false;
  if (!orbitMobile.matches) return true;
  return !orbitTouching && orbitArrowTarget === null && orbitSlots.length &&
    Math.abs(orbitStage.scrollLeft - orbitSlotLeft(card)) <= 3;
}

function updateOrbitVideo() {
  clearTimeout(orbitVideoTimer);
  orbitCards.forEach(card => {
    const video = card.querySelector('video[data-orbit-video]');
    if (!video) return;
    if (!isOrbitVideoEligible(video)) { pauseOrbitVideo(video); return; }
    if (!video.paused) return;
    // Desktop cards rotate over 500ms; start after the card faces forward.
    orbitVideoTimer = setTimeout(() => {
      if (!isOrbitVideoEligible(video)) return;
      video.muted = true;
      video.play().then(() => {
        if (!isOrbitVideoEligible(video)) pauseOrbitVideo(video);
      }).catch(() => {});
    }, orbitMobile.matches ? 0 : 520);
  });
}

function modulo(index, length) { return (index % length + length) % length; }

function circularOffset(cardIndex, activeIndex, length) {
  let offset = cardIndex - activeIndex;
  const half = Math.floor(length / 2);
  if (offset > half) offset -= length;
  if (offset < -half) offset += length;
  return offset;
}

// Depth follows the actual native scrolling position, including duplicate
// slots used for the seamless loop. These CSS effects do not change snap geometry.
function paintOrbitDepth() {
  if (!orbitMobile.matches || !orbitSlots.length) return;
  const center = orbitStage.scrollLeft + orbitStage.clientWidth / 2;
  const slotWidth = orbitSlots[0].offsetWidth;
  const step = slotWidth + 6;
  orbitSlots.forEach(slot => {
    const phase = Math.max(-2,Math.min(2,(slot.offsetLeft + slot.offsetWidth/2 - center)/step));
    const depth = Math.abs(phase);
    const direction = Math.max(-1,Math.min(1,phase));
    const scale = 1 - .115*Math.min(depth,1.7);
    slot.style.setProperty('--panel-scale',scale.toFixed(3));
    slot.style.setProperty('--panel-yaw',(reduceMotion.matches?0:-direction*17).toFixed(2)+'deg');
    slot.style.setProperty('--panel-shift',(-direction * Math.min(23, slotWidth*.075)).toFixed(2)+'px');
    slot.style.setProperty('--panel-opacity',(1-.32*Math.min(depth,1.6)).toFixed(3));
  });
}

function setOrbit(nextIndex) {
  if (!orbitCards.length) return;
  orbitIndex = modulo(nextIndex, orbitCards.length);
  orbitCards.forEach((card, cardIndex) => {
    const offset = circularOffset(cardIndex, orbitIndex, orbitCards.length);
    const oldOffset = card.dataset.orbitOffset;
    if (!orbitMobile.matches && oldOffset !== undefined && Math.abs(offset - Number(oldOffset)) > 1) {
      card.classList.add('is-repositioning');
      requestAnimationFrame(() => requestAnimationFrame(() => card.classList.remove('is-repositioning')));
    }
    card.dataset.orbitOffset = String(offset);
    const depth = Math.min(Math.abs(offset), 3);
    card.style.setProperty('--offset', offset);
    card.style.setProperty('--depth', depth);
    card.style.setProperty('--layer', 10 - depth);
    card.classList.toggle('is-active', cardIndex === orbitIndex);
    card.setAttribute('aria-current', cardIndex === orbitIndex ? 'true' : 'false');
  });
  orbitSlots.forEach(card => {
    if (card.dataset.orbitClone) card.classList.toggle('is-active', Number(card.dataset.orbitLogical) === orbitIndex);
  });
  paintOrbitDepth();
  if (orbitCount) orbitCount.textContent = `${String(orbitIndex + 1).padStart(2, '0')} / ${String(orbitCards.length).padStart(2, '0')}`;
  updateOrbitVideo();
}

function cloneOrbitCard(index) {
  const copy = orbitCards[index].cloneNode(true);
  copy.dataset.orbitClone = 'true';
  copy.dataset.orbitLogical = String(index);
  copy.classList.remove('is-repositioning');
  copy.removeAttribute('aria-current');
  copy.setAttribute('aria-hidden','true');
  copy.querySelectorAll('video[data-orbit-video]').forEach(video => {
    const poster = document.createElement('img');
    poster.src = video.getAttribute('poster');
    poster.className = 'manga-video-poster';
    poster.alt = '';
    poster.width = 960; poster.height = 540;
    video.replaceWith(poster);
  });
  copy.querySelectorAll('a,button,[tabindex]').forEach(x=>x.setAttribute('tabindex','-1'));
  return copy;
}

function orbitSlotLeft(slot) {
  return slot.offsetLeft - (orbitStage.clientWidth - slot.offsetWidth) / 2;
}

function closestOrbitSlotIndex() {
  if (!orbitSlots.length) return 0;
  const center = orbitStage.scrollLeft + orbitStage.clientWidth / 2;
  let closest = 0, min = Infinity;
  orbitSlots.forEach((slot,i) => {
    const distance = Math.abs(slot.offsetLeft + slot.offsetWidth / 2 - center);
    if (distance < min) { closest = i; min = distance; }
  });
  return closest;
}

function scrollToOrbitSlot(index, smooth = false) {
  const slot = orbitSlots[index];
  if (!slot) return;
  const left = orbitSlotLeft(slot);
  if (smooth && !reduceMotion.matches) orbitStage.scrollTo({left, behavior:'smooth'});
  else { orbitStage.scrollLeft = left; paintOrbitDepth(); updateOrbitVideo(); }
}

function settleOrbit() {
  clearTimeout(orbitSettleTimer);
  if (!orbitMobile.matches || !orbitSlots.length || orbitTouching) return;
  orbitArrowTarget = null;
  const nearest = orbitSlots[closestOrbitSlotIndex()];
  if (!nearest) return;
  const logical = Number(nearest.dataset.orbitLogical);
  setOrbit(logical);
  // The two duplicates at each edge provide the identical adjacent peeks.
  // Rebase to the corresponding real card instantly, after momentum stops.
  if (nearest.dataset.orbitClone) scrollToOrbitSlot(orbitCloneCount + logical);
  updateOrbitVideo();
}

function scheduleOrbitSettle() {
  clearTimeout(orbitSettleTimer);
  orbitSettleTimer = setTimeout(settleOrbit, 180);
}

function onOrbitScroll() {
  if (!orbitMobile.matches || !orbitSlots.length) return;
  cancelAnimationFrame(orbitScrollFrame);
  orbitScrollFrame = requestAnimationFrame(() => {
    const nearest = orbitSlots[closestOrbitSlotIndex()];
    if (nearest) setOrbit(Number(nearest.dataset.orbitLogical));
  });
  scheduleOrbitSettle();
}

function enableOrbitMobile() {
  if (!orbitStage || orbitSlots.length) return;
  const n = orbitCards.length;
  const before = Array.from({length:orbitCloneCount},(_,i)=>cloneOrbitCard(modulo(n-orbitCloneCount+i,n)));
  const after = Array.from({length:orbitCloneCount},(_,i)=>cloneOrbitCard(i%n));
  orbitStage.prepend(...before); orbitStage.append(...after);
  orbitSlots = [...before, ...orbitCards, ...after];
  setOrbit(orbitIndex);
  scrollToOrbitSlot(orbitCloneCount+orbitIndex);
  orbitStage.classList.add('orbit-native-ready');
  paintOrbitDepth();
}

function disableOrbitMobile() {
  clearTimeout(orbitSettleTimer);
  cancelAnimationFrame(orbitScrollFrame);
  orbitArrowTarget = null; orbitTouching = false;
  orbitSlots.filter(x=>x.dataset.orbitClone).forEach(x=>x.remove());
  orbitSlots = [];
  orbitStage.classList.remove('orbit-native-ready');
  orbitStage.scrollLeft = 0;
  setOrbit(orbitIndex);
}

function moveOrbit(step) {
  if (!orbitMobile.matches) { setOrbit(orbitIndex+step); return; }
  if (!orbitSlots.length) return;
  let base = orbitArrowTarget ?? closestOrbitSlotIndex();
  let next = base + step;
  if (next < 0 || next >= orbitSlots.length) {
    base = orbitCloneCount + Number(orbitSlots[base].dataset.orbitLogical);
    scrollToOrbitSlot(base); next = base + step;
  }
  orbitArrowTarget = next;
  setOrbit(Number(orbitSlots[next].dataset.orbitLogical));
  scrollToOrbitSlot(next,true);
  scheduleOrbitSettle();
}

if (orbitStage && orbitCards.length) {
  orbitCards.forEach((card,i)=>card.dataset.orbitLogical=String(i));
  orbitPrev?.addEventListener('click',()=>moveOrbit(-1));
  orbitNext?.addEventListener('click',()=>moveOrbit(1));
  orbitStage.addEventListener('keydown',e=>{
    if(e.key==='ArrowLeft'){e.preventDefault();moveOrbit(-1)}
    if(e.key==='ArrowRight'){e.preventDefault();moveOrbit(1)}
  });
  orbitCards.forEach((card,i)=>{
    card.addEventListener('focusin',()=>{
      if (!orbitMobile.matches) setOrbit(i);
      else if (!orbitTouching && orbitSlots.length && orbitIndex!==i) {
        setOrbit(i);scrollToOrbitSlot(orbitCloneCount+i);
      }
    });
    card.addEventListener('pointerenter',()=>{
      if (!orbitMobile.matches && window.matchMedia('(hover: hover) and (pointer: fine)').matches) setOrbit(i);
    });
  });
  orbitStage.addEventListener('scroll',onOrbitScroll,{passive:true});
  orbitStage.addEventListener('scrollend',settleOrbit,{passive:true});
  // Allow the browser and iOS WebKit to own the touch gesture and momentum.
  orbitStage.addEventListener('touchstart',()=>{orbitTouching=true;orbitArrowTarget=null;clearTimeout(orbitSettleTimer);updateOrbitVideo()},{passive:true});
  orbitStage.addEventListener('touchend',()=>{orbitTouching=false;scheduleOrbitSettle()},{passive:true});
  orbitStage.addEventListener('touchcancel',()=>{orbitTouching=false;scheduleOrbitSettle()},{passive:true});
  orbitStage.addEventListener('pointerdown',()=>{orbitArrowTarget=null},{passive:true});
  orbitStage.addEventListener('wheel',()=>{orbitArrowTarget=null},{passive:true});
  orbitMobile.addEventListener('change',e=>e.matches?enableOrbitMobile():disableOrbitMobile());
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      orbitStageVisible = entry.isIntersecting && entry.intersectionRatio >= .15;
      updateOrbitVideo();
    }, {threshold:[0,.15]}).observe(orbitStage);
  } else orbitStageVisible = true;
  document.addEventListener('visibilitychange',updateOrbitVideo);
  reduceMotion.addEventListener('change',updateOrbitVideo);
  setOrbit(0);
  if (orbitMobile.matches) enableOrbitMobile();
  let orbitLayoutWidth = orbitStage.clientWidth;
  window.addEventListener('resize',()=>{
    const width = orbitStage.clientWidth;
    if (width === orbitLayoutWidth) return;
    orbitLayoutWidth = width;
    if (orbitMobile.matches && !orbitTouching && orbitSlots.length) scrollToOrbitSlot(orbitCloneCount+orbitIndex);
  },{passive:true});
}

const mediaList = document.getElementById('mediaList');
const mediaSheetUrl = 'https://docs.google.com/spreadsheets/d/1BjRAC35G74CYgUUkntD-I8NwLE8aiNt6KH_8lLLQALQ/gviz/tq?tqx=out:csv&gid=0&headers=1';

function parseCsv(text) {
  const rows = [];
  let row = [];
  let value = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const next = text[i + 1];
    if (quoted) {
      if (char === '"' && next === '"') { value += '"'; i++; }
      else if (char === '"') quoted = false;
      else value += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') { row.push(value); value = ''; }
    else if (char === '\n') {
      row.push(value);
      rows.push(row);
      row = [];
      value = '';
    } else if (char !== '\r') value += char;
  }
  row.push(value);
  rows.push(row);
  return rows.filter(items => items.some(item => item.trim()));
}

function pick(row, names) {
  for (const name of names) {
    const value = row[name];
    if (value) return value.trim();
  }
  return '';
}

function normalizeMediaRows(rows) {
  const headers = rows.shift()?.map(header => header.trim()) || [];
  return rows.map(values => {
    const row = {};
    headers.forEach((header, index) => { row[header] = values[index] || ''; });
    return {
      date: pick(row, ['日付', '掲載日', '公開日', 'Date', 'Date / 掲載日']),
      source: pick(row, ['媒体', 'メディア', '掲載媒体', 'Media', 'Media / 媒体']),
      title: pick(row, ['タイトル', '記事名', '見出し', '掲載内容', 'Topic / 掲載内容', 'Title', 'Topic']),
      url: pick(row, ['URL', 'リンク', 'Link']),
      description: pick(row, ['概要', '説明', '内容', 'Description'])
    };
  }).filter(item => item.title || item.source || item.description);
}

function renderMediaItems(items) {
  if (!mediaList) return;
  if (!items.length) {
    mediaList.innerHTML = '<p class="media-status">掲載情報は準備中です。</p>';
    return;
  }
  mediaList.replaceChildren(...items.map(item => {
    const article = document.createElement('article');
    article.className = 'media-item';
    const meta = document.createElement('div');
    if (item.date) {
      const time = document.createElement('time');
      time.textContent = item.date;
      meta.appendChild(time);
    }
    if (item.source) {
      const source = document.createElement('span');
      source.className = 'media-source';
      source.textContent = item.source;
      meta.appendChild(source);
    }
    const title = document.createElement('h3');
    if (item.url) {
      const link = document.createElement('a');
      link.href = item.url;
      link.target = '_blank';
      link.rel = 'noopener';
      link.textContent = item.title || item.url;
      title.appendChild(link);
    } else title.textContent = item.title || item.source;
    article.append(meta, title);
    if (item.description) {
      const description = document.createElement('p');
      description.textContent = item.description;
      article.appendChild(description);
    }
    return article;
  }));
}

async function loadMediaItems() {
  if (!mediaList) return;
  try {
    const response = await fetch(mediaSheetUrl);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const rows = parseCsv(await response.text());
    renderMediaItems(normalizeMediaRows(rows));
  } catch (_) {
    mediaList.innerHTML = '<p class="media-status">掲載情報を読み込めませんでした。</p>';
  }
}

loadMediaItems();

// Open either park disclosure when its direct link is followed.
function revealParkDisclosure() {
  const id = location.hash.slice(1);
  if (id === 'park-origin' || id === 'earthquake-damage') {
    const item = document.getElementById(id);
    if (item) item.open = true;
  }
}
window.addEventListener('hashchange', revealParkDisclosure);
revealParkDisclosure();
