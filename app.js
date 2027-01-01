const ANILIST_URL = 'https://graphql.anilist.co';
const KITSU_URL = 'https://kitsu.io/api/edge';
const JIKAN_URL = 'https://api.jikan.moe/v4';

const grid = document.getElementById('animeGrid');
const statusText = document.getElementById('statusText');
const sourceBadge = document.getElementById('sourceBadge');
const searchInput = document.getElementById('searchInput');
const daySelect = document.getElementById('daySelect');

const modal = document.getElementById('detailModal');
const modalTitle = document.getElementById('modalTitle');
const modalMeta = document.getElementById('modalMeta');
const modalAiring = document.getElementById('modalAiring');
const modalSynopsis = document.getElementById('modalSynopsis');
const modalOfficialLink = document.getElementById('modalOfficialLink');
const trailerWrap = document.getElementById('trailerWrap');
const relationsList = document.getElementById('relationsList');
const episodesList = document.getElementById('episodesList');
const epCountEl = document.getElementById('epCount');
const epFilterInput = document.getElementById('epFilter');

const pills = {
  season: document.getElementById('seasonBtn'),
  latest: document.getElementById('latestEpBtn'),
  trending: document.getElementById('trendingBtn'),
  top: document.getElementById('topBtn')
};

const DAYS_MAP = {
  sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6
};

let currentMode = 'season';
let allEpisodesCache = [];

function setActivePill(mode) {
  currentMode = mode;
  Object.entries(pills).forEach(([k, el]) => el?.classList.toggle('active', k === mode));
}

async function fetchJson(url, options = {}, timeoutMs = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function mapAniList(list) {
  return (list || []).map(m => ({
    id: m.id,
    idMal: m.idMal || null,
    title: m.title?.english || m.title?.romaji || m.title?.native || 'بدون عنوان',
    img: m.coverImage?.large || m.coverImage?.medium || '',
    score: m.averageScore ? (m.averageScore / 10).toFixed(1) : 'N/A',
    episodes: m.episodes ?? m.nextAiringEpisode?.episode ?? 'مستمر',
    latestEpisodeNum: m.nextAiringEpisode ? Math.max(1, m.nextAiringEpisode.episode - 1) : (m.episodes || null),
    meta: `النوع: ${m.format || '-'} · الاستوديو: ${(m.studios?.nodes || []).map(s => s.name).join(', ') || '-'}`,
    airing: m.nextAiringEpisode
      ? `الحلقة القادمة: #${m.nextAiringEpisode.episode} — ${new Date(m.nextAiringEpisode.airingAt * 1000).toLocaleString('ar-EG')}`
      : 'مكتمل أو لا يوجد موعد حلقة قادمة',
    synopsis: (m.description || '').replace(/<[^>]+>/g, ''),
    url: m.siteUrl || '#',
    youtubeId: m.trailer?.site === 'youtube' ? m.trailer?.id : '',
    streamingEpisodes: m.streamingEpisodes || [],
    relations: (m.relations?.edges || [])
      .filter(e => e.node?.type === 'ANIME')
      .map(e => ({
        id: e.node.id,
        relationType: e.relationType,
        title: e.node.title?.english || e.node.title?.romaji || 'جزء مرتبط'
      }))
  }));
}

function mapKitsu(list) {
  return (list || []).map(d => {
    const a = d.attributes || {};
    return {
      id: null,
      idMal: null,
      title: a.canonicalTitle || a.titles?.en || a.titles?.en_jp || 'بدون عنوان',
      img: a.posterImage?.large || a.posterImage?.medium || '',
      score: a.averageRating ? (Number(a.averageRating) / 10).toFixed(1) : 'N/A',
      episodes: a.episodeCount ?? 'مستمر',
      latestEpisodeNum: a.episodeCount || null,
      meta: `النوع: ${a.showType || '-'} · الحالة: ${a.status || '-'}`,
      airing: `الحالة: ${a.status || 'غير محدد'}`,
      synopsis: a.synopsis || '',
      url: `https://kitsu.app/anime/${d.id}`,
      youtubeId: a.youtubeVideoId || '',
      streamingEpisodes: [],
      relations: []
    };
  });
}

function renderCards(items, label, source) {
  sourceBadge.textContent = source;
  statusText.textContent = `${label} (${items.length} نتيجة)`;
  grid.innerHTML = '';

  if (!items.length) {
    grid.innerHTML = '<div class="error-box">لا توجد نتائج مطابقة.</div>';
    return;
  }

  for (const item of items) {
    const card = document.createElement('article');
    card.className = 'card';
    const epBadge = item.latestEpisodeNum ? `أحدث حلقة: ${item.latestEpisodeNum}` : `الحلقات: ${item.episodes}`;
    card.innerHTML = `
      <div class="card-poster">
        <img src="${item.img}" alt="${item.title}" loading="lazy" />
        <span class="score-tag">★ ${item.score}</span>
      </div>
      <div class="card-body">
        <h3 class="card-title">${item.title}</h3>
        <div class="card-meta">${epBadge}</div>
      </div>
    `;
    card.addEventListener('click', () => openDetails(item));
    grid.appendChild(card);
  }
}

function renderError(message) {
  sourceBadge.textContent = 'ERROR';
  statusText.textContent = 'تعذر تحميل البيانات';
  grid.innerHTML = `<div class="error-box">${message}</div>`;
}

async function loadAnimeById(id) {
  const query = `query($id:Int){Media(id:$id,type:ANIME){id idMal siteUrl title{romaji english native}coverImage{large medium}averageScore episodes format description studios(isMain:true){nodes{name}}trailer{id site}nextAiringEpisode{episode airingAt}streamingEpisodes{title url site}relations{edges{relationType node{id type title{romaji english}}}}}}`;
  const data = await fetchJson(ANILIST_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables: { id } })
  });
  if (!data?.data?.Media) return null;
  return mapAniList([data.data.Media])[0];
}

function renderEpisodesFiltered(filterText = '') {
  const q = filterText.trim().toLowerCase();
  const list = q
    ? allEpisodesCache.filter(ep =>
        String(ep.number).includes(q) || (ep.title || '').toLowerCase().includes(q)
      )
    : allEpisodesCache;

  if (epCountEl) epCountEl.textContent = String(allEpisodesCache.length);
  if (!list.length) {
    episodesList.innerHTML = '<div class="ep-item">لا توجد حلقات مطابقة للفلتر.</div>';
    return;
  }

  episodesList.innerHTML = list.map(ep => `
    <div class="ep-item ${ep.isNew ? 'ep-new' : ''}">
      <span class="ep-num">الحلقة ${ep.number}${ep.isNew ? ' · جديد' : ''}</span>
      <div>${ep.title || 'بدون عنوان'}</div>
      ${ep.aired ? `<small style="color:#94a3b8;">${ep.aired}</small>` : ''}
      ${ep.url ? `<div><a href="${ep.url}" target="_blank" rel="noopener noreferrer" style="color:#22d3ee;font-size:0.75rem;">رابط رسمي ↗</a></div>` : ''}
    </div>
  `).join('');
}

async function fetchAllJikanEpisodesPartialSafe(idMal) {
  const byNum = new Map();
  let page = 1;
  let hasNext = true;
  const maxPages = 20;

  while (hasNext && page <= maxPages) {
    try {
      const res = await fetchJson(`${JIKAN_URL}/anime/${idMal}/episodes?page=${page}`, {}, 9000);
      const data = res?.data || [];
      if (!data.length) break;
      for (const ep of data) {
        const num = Number(ep.mal_id);
        if (!Number.isFinite(num)) continue;
        byNum.set(num, {
          number: num,
          title: ep.title || '',
          aired: ep.aired ? String(ep.aired).slice(0, 10) : '',
          url: ep.url || '',
          isNew: false
        });
      }
      hasNext = Boolean(res?.pagination?.has_next_page);
      page += 1;
      if (hasNext) await new Promise(r => setTimeout(r, 450));
    } catch {
      // لا نسقط الحلقات التي تم جلبها بالفعل؛ نكتفي بما وصل
      break;
    }
  }
  return Array.from(byNum.values());
}

async function loadAllEpisodes(item) {
  allEpisodesCache = [];
  if (epFilterInput) epFilterInput.value = '';
  if (epCountEl) epCountEl.textContent = '...';
  episodesList.innerHTML = '<div class="ep-item">جاري سحب جميع الحلقات...</div>';

  const merged = new Map();

  if (item.idMal) {
    const jikanEps = await fetchAllJikanEpisodesPartialSafe(item.idMal);
    for (const ep of jikanEps) merged.set(ep.number, ep);
  }

  if (Array.isArray(item.streamingEpisodes) && item.streamingEpisodes.length) {
    item.streamingEpisodes.forEach((ep, i) => {
      const num = item.streamingEpisodes.length - i;
      if (!merged.has(num)) {
        merged.set(num, {
          number: num,
          title: `${ep.title || 'حلقة'} (${ep.site || 'رسمي'})`,
          aired: '',
          url: ep.url || '',
          isNew: false
        });
      }
    });
  }

  const expectedMax = Math.min(
    Math.max(
      Number(item.latestEpisodeNum) || 0,
      typeof item.episodes === 'number' ? item.episodes : 0
    ),
    400
  );

  for (let n = 1; n <= expectedMax; n += 1) {
    if (!merged.has(n)) {
      merged.set(n, { number: n, title: 'حلقة متاحة', aired: '', url: item.url || '', isNew: false });
    }
  }

  const list = Array.from(merged.values()).sort((a, b) => b.number - a.number);
  if (!list.length) {
    episodesList.innerHTML = '<div class="ep-item">لا توجد حلقات مفهرسة حالياً لهذا العمل.</div>';
    return;
  }

  list[0].isNew = true;
  allEpisodesCache = list;
  renderEpisodesFiltered();
}

async function openDetails(item) {
  modalTitle.textContent = item.title;
  modalMeta.textContent = `${item.meta} · التقييم: ${item.score}`;
  modalAiring.textContent = item.airing || '';
  modalSynopsis.textContent = item.synopsis || 'الملخص غير متوفر حالياً.';
  modalOfficialLink.href = item.url || '#';

  if (item.youtubeId) {
    trailerWrap.style.display = 'block';
    trailerWrap.innerHTML = `<iframe src="https://www.youtube.com/embed/${item.youtubeId}" allowfullscreen loading="lazy"></iframe>`;
  } else {
    trailerWrap.style.display = 'none';
    trailerWrap.innerHTML = '';
  }

  if (item.relations?.length) {
    relationsList.innerHTML = '';
    for (const rel of item.relations) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'rel-chip';
      btn.textContent = `${rel.relationType}: ${rel.title}`;
      btn.addEventListener('click', async () => {
        relationsList.innerHTML = '<div class="ep-item">جاري فتح الموسم...</div>';
        const full = await loadAnimeById(rel.id);
        if (full) openDetails(full);
      });
      relationsList.appendChild(btn);
    }
  } else {
    relationsList.innerHTML = '<div class="ep-item">لا توجد مواسم مرتبطة مسجلة.</div>';
  }

  modal.classList.add('open');
  modal.setAttribute('aria-hidden', 'false');
  loadAllEpisodes(item);
}

function closeDetails() {
  modal.classList.remove('open');
  modal.setAttribute('aria-hidden', 'true');
  trailerWrap.innerHTML = '';
}

const MEDIA_QUERY_FIELDS = `
  id idMal siteUrl
  title { romaji english native }
  coverImage { large medium }
  averageScore episodes format description
  studios(isMain: true) { nodes { name } }
  trailer { id site }
  nextAiringEpisode { episode airingAt }
  streamingEpisodes { title url site }
  relations { edges { relationType node { id type title { romaji english } } } }
`;

async function queryAniList(filterPart, label) {
  const query = `query{Page(page:1,perPage:24){media(type:ANIME,${filterPart}){${MEDIA_QUERY_FIELDS}}}}`;
  const data = await fetchJson(ANILIST_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query })
  });
  if (data.errors) throw new Error(data.errors[0].message);
  return { items: mapAniList(data.data?.Page?.media), label };
}

async function loadLatestEpisodesFeed() {
  setActivePill('latest');
  statusText.textContent = 'جاري جلب أحدث الحلقات المضافة...';
  const nowSec = Math.floor(Date.now() / 1000);
  const query = `query($now:Int){Page(page:1,perPage:30){airingSchedules(airingAt_lesser:$now,sort:TIME_DESC){episode airingAt media{${MEDIA_QUERY_FIELDS}}}}}`;
  try {
    const data = await fetchJson(ANILIST_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, variables: { now: nowSec } })
    });
    const seen = new Set();
    const items = [];
    for (const row of data?.data?.Page?.airingSchedules || []) {
      if (!row?.media || seen.has(row.media.id)) continue;
      seen.add(row.media.id);
      const mapped = mapAniList([row.media])[0];
      mapped.latestEpisodeNum = row.episode;
      mapped.airing = `صدر مؤخراً: الحلقة #${row.episode} — ${new Date(row.airingAt * 1000).toLocaleString('ar-EG')}`;
      items.push(mapped);
    }
    renderCards(items, 'أحدث الحلقات الصادرة', 'ANILIST LIVE');
  } catch (e) {
    renderError(`تعذر جلب أحدث الحلقات: ${e.message}`);
  }
}

async function loadFeed(mode = 'season') {
  if (mode === 'latest') return loadLatestEpisodesFeed();
  setActivePill(mode);
  statusText.textContent = 'جاري تحميل القائمة...';
  const sortMap = {
    season: ['status:RELEASING,sort:POPULARITY_DESC', 'أنميات الموسم الحالي', `${KITSU_URL}/anime?filter[status]=current&page[limit]=24`],
    trending: ['sort:TRENDING_DESC', 'الأكثر رواجاً الآن', `${KITSU_URL}/trending/anime?limit=24`],
    top: ['sort:SCORE_DESC', 'الأعلى تقييماً', `${KITSU_URL}/anime?sort=-averageRating&page[limit]=24`]
  };
  const [aniFilter, label, kitsuUrl] = sortMap[mode] || sortMap.season;

  try {
    const res = await queryAniList(aniFilter, label);
    renderCards(res.items, res.label, 'ANILIST');
  } catch (e1) {
    try {
      const k = await fetchJson(kitsuUrl);
      renderCards(mapKitsu(Array.isArray(k.data) ? k.data : []), label, 'KITSU');
    } catch (e2) {
      renderError(`فشل جلب البيانات: AniList (${e1.message}) / Kitsu (${e2.message})`);
    }
  }
}

async function loadScheduleByDay(day) {
  if (!day) return loadFeed(currentMode);
  const targetDay = DAYS_MAP[day];
  const nowSec = Math.floor(Date.now() / 1000);
  const endSec = nowSec + 7 * 24 * 3600;
  statusText.textContent = `جاري تحميل جدول يوم ${day}...`;
  const query = `query($start:Int,$end:Int){Page(page:1,perPage:50){airingSchedules(airingAt_greater:$start,airingAt_lesser:$end,sort:TIME){airingAt media{${MEDIA_QUERY_FIELDS}}}}} `;
  try {
    const data = await fetchJson(ANILIST_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, variables: { start: nowSec, end: endSec } })
    });
    const list = (data?.data?.Page?.airingSchedules || [])
      .filter(s => new Date(s.airingAt * 1000).getDay() === targetDay)
      .map(s => s.media);
    renderCards(mapAniList(list), `جدول ${day}`, 'ANILIST');
  } catch (e) {
    renderError(`تعذر جلب جدول اليوم: ${e.message}`);
  }
}

async function searchAnime() {
  const q = searchInput.value.trim();
  if (!q) return loadFeed(currentMode);
  daySelect.value = '';
  statusText.textContent = `جاري البحث عن "${q}"...`;
  const safeQ = q.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  try {
    const res = await queryAniList(`search:"${safeQ}",sort:SEARCH_MATCH`, `نتائج "${q}"`);
    renderCards(res.items, res.label, 'ANILIST');
  } catch (e1) {
    try {
      const k = await fetchJson(`${KITSU_URL}/anime?filter[text]=${encodeURIComponent(q)}&page[limit]=24`);
      renderCards(mapKitsu(k.data || []), `نتائج "${q}"`, 'KITSU');
    } catch (e2) {
      renderError(`فشل البحث عن "${q}". (${e1.message} / ${e2.message})`);
    }
  }
}

document.getElementById('searchBtn')?.addEventListener('click', searchAnime);
searchInput?.addEventListener('keydown', e => { if (e.key === 'Enter') searchAnime(); });
pills.season?.addEventListener('click', () => { daySelect.value = ''; loadFeed('season'); });
pills.latest?.addEventListener('click', () => { daySelect.value = ''; loadFeed('latest'); });
pills.trending?.addEventListener('click', () => { daySelect.value = ''; loadFeed('trending'); });
pills.top?.addEventListener('click', () => { daySelect.value = ''; loadFeed('top'); });
document.getElementById('retryBtn')?.addEventListener('click', () => loadFeed(currentMode));
daySelect?.addEventListener('change', e => loadScheduleByDay(e.target.value));
epFilterInput?.addEventListener('input', e => renderEpisodesFiltered(e.target.value));
document.getElementById('closeModal')?.addEventListener('click', closeDetails);
modal?.addEventListener('click', e => { if (e.target === modal) closeDetails(); });

window.addEventListener('error', e => renderError(`خطأ في المتصفح: ${e.message}`));
loadFeed('season');
