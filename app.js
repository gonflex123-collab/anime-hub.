const ANILIST_URL = 'https://graphql.anilist.co';
const KITSU_URL = 'https://kitsu.io/api/edge';

const grid = document.getElementById('animeGrid');
const statusText = document.getElementById('statusText');
const searchInput = document.getElementById('searchInput');
const daySelect = document.getElementById('daySelect');

const modal = document.getElementById('detailModal');
const modalTitle = document.getElementById('modalTitle');
const modalMeta = document.getElementById('modalMeta');
const modalSynopsis = document.getElementById('modalSynopsis');
const modalOfficialLink = document.getElementById('modalOfficialLink');
const trailerWrap = document.getElementById('trailerWrap');

function showError(msg) {
  statusText.textContent = msg;
  grid.innerHTML = `<p style="color:#f87171;">${msg}</p>`;
}

async function fetchWithTimeout(url, options = {}, ms = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function renderCards(items, label) {
  statusText.textContent = `${label} (${items.length} نتيجة)`;
  grid.innerHTML = '';
  if (!items.length) {
    grid.innerHTML = '<p>لا توجد نتائج مطابقة.</p>';
    return;
  }
  for (const item of items) {
    const card = document.createElement('article');
    card.className = 'card';
    card.innerHTML = `
      <img src="${item.img}" alt="${item.title}" loading="lazy" />
      <div class="card-body">
        <h3 class="card-title">${item.title}</h3>
        <div class="meta">التقييم: ${item.score} · الحلقات: ${item.episodes}</div>
      </div>
    `;
    card.addEventListener('click', () => openDetails(item));
    grid.appendChild(card);
  }
}

function openDetails(item) {
  modalTitle.textContent = item.title;
  modalMeta.textContent = item.meta;
  modalSynopsis.textContent = item.synopsis || 'الملخص غير متوفر.';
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

function mapAniList(list) {
  return (list || []).map(m => ({
    title: m.title?.english || m.title?.romaji || m.title?.native || 'بدون عنوان',
    img: m.coverImage?.large || m.coverImage?.medium || '',
    score: m.averageScore ? (m.averageScore / 10).toFixed(1) : 'N/A',
    episodes: m.episodes ?? 'مستمر',
    meta: `النوع: ${m.format || '-'} | الاستوديو: ${(m.studios?.nodes || []).map(s => s.name).join(', ') || '-'}`,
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
      meta: `النوع: ${a.showType || '-'} | الحالة: ${a.status || '-'}`,
      synopsis: a.synopsis || '',
      url: `https://kitsu.app/anime/${d.id}`,
      youtubeId: a.youtubeVideoId || ''
    };
  });
}

async function loadSeasonNow() {
  statusText.textContent = 'جاري تحميل الأنميات الحالية...';
  const query = `query{Page(page:1,perPage:24){media(type:ANIME,status:RELEASING,sort:POPULARITY_DESC){siteUrl title{romaji english native}coverImage{large medium}averageScore episodes format description studios(isMain:true){nodes{name}}trailer{id site}}}}`;
  try {
    const data = await fetchWithTimeout(ANILIST_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query })
    });
    if (data.errors) throw new Error(data.errors[0].message);
    renderCards(mapAniList(data.data?.Page?.media), 'الأنميات المستمرة (AniList)');
  } catch (e1) {
    try {
      const k = await fetchWithTimeout(`${KITSU_URL}/anime?filter[status]=current&page[limit]=24`);
      renderCards(mapKitsu(k.data), 'الأنميات المستمرة (Kitsu)');
    } catch (e2) {
      showError(`فشل الاتصال بالمصادر (AniList: ${e1.message} | Kitsu: ${e2.message})`);
    }
  }
}

async function searchAnime() {
  const q = searchInput.value.trim();
  if (!q) return;
  daySelect.value = '';
  statusText.textContent = `جاري البحث عن "${q}"...`;
  const query = `query($s:String){Page(page:1,perPage:24){media(type:ANIME,search:$s,sort:SEARCH_MATCH){siteUrl title{romaji english native}coverImage{large medium}averageScore episodes format description studios(isMain:true){nodes{name}}trailer{id site}}}}`;
  try {
    const data = await fetchWithTimeout(ANILIST_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, variables: { s: q } })
    });
    if (data.errors) throw new Error(data.errors[0].message);
    renderCards(mapAniList(data.data?.Page?.media), `نتائج "${q}" (AniList)`);
  } catch (e1) {
    try {
      const k = await fetchWithTimeout(`${KITSU_URL}/anime?filter[text]=${encodeURIComponent(q)}&page[limit]=24`);
      renderCards(mapKitsu(k.data), `نتائج "${q}" (Kitsu)`);
    } catch (e2) {
      showError(`فشل البحث (AniList: ${e1.message} | Kitsu: ${e2.message})`);
    }
  }
}

document.getElementById('searchBtn').addEventListener('click', searchAnime);
searchInput.addEventListener('keydown', e => { if (e.key === 'Enter') searchAnime(); });
document.getElementById('seasonBtn').addEventListener('click', () => { daySelect.value = ''; loadSeasonNow(); });
daySelect.addEventListener('change', () => loadSeasonNow());
document.getElementById('closeModal').addEventListener('click', closeDetails);
modal.addEventListener('click', e => { if (e.target === modal) closeDetails(); });

window.addEventListener('error', e => showError(`خطأ في الصفحة: ${e.message}`));
loadSeasonNow();
