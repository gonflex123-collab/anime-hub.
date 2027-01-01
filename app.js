const ANILIST_URL = 'https://graphql.anilist.co';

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

const DAYS_MAP = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6
};

async function fetchAniList(query, variables = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(ANILIST_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({ query, variables }),
      signal: controller.signal
    });
    if (!res.ok) {
      throw new Error(`تعذر جلب البيانات من AniList (رمز ${res.status}).`);
    }
    const json = await res.json();
    if (json.errors?.length) {
      throw new Error(json.errors[0].message || 'حدث خطأ في استعلام البيانات.');
    }
    return json.data;
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error('انتهت مهلة الاتصال. تأكد من الإنترنت وجرب مرة أخرى.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function getTitle(media) {
  return media.title?.english || media.title?.romaji || media.title?.native || 'بدون عنوان';
}

function renderAnime(list, label) {
  statusText.textContent = `${label} (${list.length} نتيجة)`;
  grid.innerHTML = '';

  if (!list.length) {
    grid.innerHTML = '<p>لا توجد نتائج مطابقة.</p>';
    return;
  }

  for (const media of list) {
    const card = document.createElement('article');
    card.className = 'card';
    const title = getTitle(media);
    const imgSrc = media.coverImage?.large || media.coverImage?.medium || '';
    const score = media.averageScore ? (media.averageScore / 10).toFixed(1) : 'N/A';
    const episodes = media.episodes ?? 'مستمر';

    card.innerHTML = `
      <img src="${imgSrc}" alt="${title}" loading="lazy" />
      <div class="card-body">
        <h3 class="card-title">${title}</h3>
        <div class="meta">التقييم: ${score} · الحلقات: ${episodes}</div>
      </div>
    `;

    card.addEventListener('click', () => openDetails(media));
    grid.appendChild(card);
  }
}

function openDetails(media) {
  modalTitle.textContent = getTitle(media);
  const studios = (media.studios?.nodes || []).map(s => s.name).join(', ') || 'غير محدد';
  const nextEp = media.nextAiringEpisode
    ? `الحلقة ${media.nextAiringEpisode.episode} بعد ${Math.max(0, Math.round((media.nextAiringEpisode.airingAt * 1000 - Date.now()) / 3600000))} ساعة`
    : 'غير محدد';
  modalMeta.textContent = `النوع: ${media.format || '-'} | الاستوديو: ${studios} | الحلقة القادمة: ${nextEp}`;

  const cleanDesc = (media.description || 'الملخص غير متوفر حالياً.').replace(/<[^>]+>/g, '');
  modalSynopsis.textContent = cleanDesc;
  modalOfficialLink.href = media.siteUrl || '#';
  modalOfficialLink.textContent = 'فتح صفحة الأنمي الرسمية (AniList)';

  if (media.trailer?.site === 'youtube' && media.trailer?.id) {
    trailerWrap.style.display = 'block';
    trailerWrap.innerHTML = `<iframe src="https://www.youtube.com/embed/${media.trailer.id}" allowfullscreen loading="lazy"></iframe>`;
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

const MEDIA_FIELDS = `
  id
  siteUrl
  title { romaji english native }
  coverImage { large medium }
  averageScore
  episodes
  format
  description(asHtml: false)
  studios(isMain: true) { nodes { name } }
  trailer { id site }
  nextAiringEpisode { episode airingAt }
`;

async function loadSeasonNow() {
  statusText.textContent = 'جاري تحميل أنميات الموسم الحالي...';
  const query = `
    query {
      Page(page: 1, perPage: 24) {
        media(type: ANIME, status: RELEASING, sort: POPULARITY_DESC) {
          ${MEDIA_FIELDS}
        }
      }
    }
  `;
  try {
    const data = await fetchAniList(query);
    renderAnime(data?.Page?.media || [], 'الأنميات المستمرة حالياً');
  } catch (err) {
    statusText.textContent = err.message;
  }
}

async function searchAnime() {
  const q = searchInput.value.trim();
  if (!q) return;
  daySelect.value = '';
  statusText.textContent = `جاري البحث عن "${q}"...`;
  const query = `
    query ($search: String) {
      Page(page: 1, perPage: 24) {
        media(type: ANIME, search: $search, sort: SEARCH_MATCH) {
          ${MEDIA_FIELDS}
        }
      }
    }
  `;
  try {
    const data = await fetchAniList(query, { search: q });
    renderAnime(data?.Page?.media || [], `نتائج البحث عن "${q}"`);
  } catch (err) {
    statusText.textContent = err.message;
  }
}

async function loadScheduleByDay(day) {
  if (!day) return;
  const targetDay = DAYS_MAP[day];
  statusText.textContent = `جاري تحميل جدول يوم ${day}...`;
  const nowSec = Math.floor(Date.now() / 1000);
  const weekLaterSec = nowSec + 7 * 24 * 3600;
  const query = `
    query ($start: Int, $end: Int) {
      Page(page: 1, perPage: 50) {
        airingSchedules(airingAt_greater: $start, airingAt_lesser: $end, sort: TIME) {
          airingAt
          media {
            ${MEDIA_FIELDS}
          }
        }
      }
    }
  `;
  try {
    const data = await fetchAniList(query, { start: nowSec, end: weekLaterSec });
    const filtered = (data?.Page?.airingSchedules || [])
      .filter(s => new Date(s.airingAt * 1000).getDay() === targetDay)
      .map(s => s.media);
    renderAnime(filtered, `جدول حلقات يوم ${day}`);
  } catch (err) {
    statusText.textContent = err.message;
  }
}

document.getElementById('searchBtn').addEventListener('click', searchAnime);
searchInput.addEventListener('keydown', e => {
  if (e.key === 'Enter') searchAnime();
});
document.getElementById('seasonBtn').addEventListener('click', () => {
  daySelect.value = '';
  loadSeasonNow();
});
daySelect.addEventListener('change', e => loadScheduleByDay(e.target.value));
document.getElementById('closeModal').addEventListener('click', closeDetails);
modal.addEventListener('click', e => {
  if (e.target === modal) closeDetails();
});

loadSeasonNow();
