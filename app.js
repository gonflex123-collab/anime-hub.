const ANILIST_URL = 'https://graphql.anilist.co';
const KITSU_URL = 'https://kitsu.io/api/edge';

const grid = document.getElementById('animeGrid');
const statusText = document.getElementById('statusText');
const sourceBadge = document.getElementById('sourceBadge');
const searchInput = document.getElementById('searchInput');
const daySelect = document.getElementById('daySelect');

const modal = document.getElementById('detailModal');
const modalTitle = document.getElementById('modalTitle');
const modalMeta = document.getElementById('modalMeta');
const modalSynopsis = document.getElementById('modalSynopsis');
const modalOfficialLink = document.getElementById('modalOfficialLink');
const trailerWrap = document.getElementById('trailerWrap');

const pills = {
  season: document.getElementById('seasonBtn'),
  trending: document.getElementById('trendingBtn'),
  top: document.getElementById('topBtn')
};

let currentMode = 'season';

function setActivePill(mode) {
  currentMode = mode;
  Object.entries(pills).forEach(([k, el]) => el.classList.toggle('active', k === mode));
}

async function fetchJson(url, options = {}, timeoutMs = 10000) {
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
    title: m.title?.english || m.title?.romaji || m.title?.native || 'بدون عنوان',
    img: m.coverImage?.large || m.coverImage?.medium || '',
    score: m.averageScore ? (m.averageScore / 10).toFixed(1) : 'N/A',
    episodes: m.episodes ?? 'مستمر',
    meta: `النوع: ${m.format || '-'} · الاستوديو: ${(m.studios?.nodes || []).map(s => s.name).join(', ') || '-'}`,
    synopsis: (m.description || '').replace(/<[^>]+>/g, ''),
    url: m.siteUrl || '#',
    youtubeId: m.trailer?.site === 'youtube' ? m.trailer?.id : ''
  }));
}

function mapKitsu(list) {
  return (list || []).map(d => {
    const a = d.attributes || {};
    return {
      title: a.canonicalTitle || a.titles?.en || a.titles?.en_jp || 'بدون عنوان',
      img: a.posterImage?.large || a.posterImage?.medium || '',
      score: a.averageRating ? (Number(a.averageRating) / 10).toFixed(1) : 'N/A',
      episodes: a.episodeCount ?? 'مستمر',
      meta: `النوع: ${a.showType || '-'} · الحالة: ${a.status || '-'}`,
      synopsis: a.synopsis || '',
      url: `https://kitsu.app/anime/${d.id}`,
      youtubeId: a.youtubeVideoId || ''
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
    card.innerHTML = `
      <div class="card-poster">
        <img src="${item.img}" alt="${item.title}" loading="lazy" />
        <span class="score-tag">★ ${item.score}</span>
      </div>
      <div class="card-body">
        <h3 class="card-title">${item.title}</h3>
        <div class="card-meta">الحلقات: ${item.episodes}</div>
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

function openDetails(item) {
  modalTitle.textContent = item.title;
  modalMeta.textContent = `${item.meta} · التقييم: ${item.score}`;
  modalSynopsis.textContent = item.synopsis || 'الملخص غير متوفر حالياً.';
  modalOfficialLink.href = item.url || '#';
  if (item.youtubeId) {
    trailerWrap.style.display = 'block';
    trailerWrap.innerHTML = `<iframe src="https://www.youtube.com/embed/${item.youtubeId}" allowfullscreen loading="lazy"></iframe>`;
  } else {
    trailerWrap.style.display = 'none';
    trailerWrap.innerHTML = '';
  }
  modal.classList.add('open');
  modal.setAttribute('aria-hidden', 'false');
}

function closeDetails() {
  modal.classList.remove('open');
  modal.setAttribute('aria-hidden', 'true');
  trailerWrap.innerHTML = '';
}

async function queryAniList(filterPart, label) {
  const query = `query{Page(page:1,perPage:24){media(type:ANIME,${filterPart}){siteUrl title{romaji english native}coverImage{large medium}averageScore episodes format description studios(isMain:true){nodes{name}}trailer{id site}}}}`;
  const data = await fetchJson(ANILIST_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query })
  });
  if (data.errors) throw new Error(data.errors[0].message);
  return { items: mapAniList(data.data?.Page?.media), label };
}

async function loadFeed(mode = 'season') {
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
      const list = Array.isArray(k.data) ? k.data : [];
      renderCards(mapKitsu(list), label, 'KITSU');
    } catch (e2) {
      renderError(`فشل جلب البيانات من المصدرين. السبب: AniList (${e1.message}) / Kitsu (${e2.message}). جرّب إيقاف مانع الإعلانات أو DNS الخاص.`);
    }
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

document.getElementById('searchBtn').addEventListener('click', searchAnime);
searchInput.addEventListener('keydown', e => { if (e.key === 'Enter') searchAnime(); });
pills.season.addEventListener('click', () => { daySelect.value = ''; loadFeed('season'); });
pills.trending.addEventListener('click', () => { daySelect.value = ''; loadFeed('trending'); });
pills.top.addEventListener('click', () => { daySelect.value = ''; loadFeed('top'); });
document.getElementById('retryBtn').addEventListener('click', () => loadFeed(currentMode));
daySelect.addEventListener('change', () => loadFeed(currentMode));
document.getElementById('closeModal').addEventListener('click', closeDetails);
modal.addEventListener('click', e => { if (e.target === modal) closeDetails(); });

window.addEventListener('error', e => renderError(`خطأ في المتصفح: ${e.message}`));
loadFeed('season');
