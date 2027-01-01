const API_BASE = 'https://api.jikan.moe/v4';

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

async function fetchJson(url) {
  const res = await fetch(url);
  if (res.status === 429) {
    throw new Error('تم تجاوز حد الطلبات المؤقت لـ API، انتظر ثانية ثم أعد المحاولة.');
  }
  if (!res.ok) {
    throw new Error('تعذر جلب البيانات حالياً.');
  }
  return res.json();
}

function renderAnime(list, label) {
  statusText.textContent = `${label} (${list.length} نتيجة)`;
  grid.innerHTML = '';

  if (!list.length) {
    grid.innerHTML = '<p>لا توجد نتائج مطابقة.</p>';
    return;
  }

  for (const anime of list) {
    const card = document.createElement('article');
    card.className = 'card';
    const imgSrc = anime.images?.jpg?.large_image_url || anime.images?.jpg?.image_url || '';
    const score = anime.score ?? 'N/A';
    const episodes = anime.episodes ?? 'مستمر';

    card.innerHTML = `
      <img src="${imgSrc}" alt="${anime.title}" loading="lazy" />
      <div class="card-body">
        <h3 class="card-title">${anime.title}</h3>
        <div class="meta">التقييم: ${score} · الحلقات: ${episodes}</div>
      </div>
    `;

    card.addEventListener('click', () => openDetails(anime));
    grid.appendChild(card);
  }
}

function openDetails(anime) {
  modalTitle.textContent = anime.title;
  const studios = (anime.studios || []).map(s => s.name).join(', ') || 'غير محدد';
  const broadcast = anime.broadcast?.string || 'غير محدد';
  modalMeta.textContent = `النوع: ${anime.type || '-'} | الاستوديو: ${studios} | موعد العرض: ${broadcast}`;
  modalSynopsis.textContent = anime.synopsis || 'الملخص غير متوفر حالياً.';
  modalOfficialLink.href = anime.url;

  const embedUrl = anime.trailer?.embed_url;
  if (embedUrl) {
    trailerWrap.style.display = 'block';
    trailerWrap.innerHTML = `<iframe src="${embedUrl}" allowfullscreen loading="lazy"></iframe>`;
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

async function loadSeasonNow() {
  statusText.textContent = 'جاري تحميل أنميات الموسم الحالي...';
  try {
    const json = await fetchJson(`${API_BASE}/seasons/now?limit=24`);
    renderAnime(json.data || [], 'أنميات الموسم الحالي');
  } catch (err) {
    statusText.textContent = err.message;
  }
}

async function searchAnime() {
  const q = searchInput.value.trim();
  if (!q) return;
  daySelect.value = '';
  statusText.textContent = `جاري البحث عن "${q}"...`;
  try {
    const json = await fetchJson(`${API_BASE}/anime?q=${encodeURIComponent(q)}&limit=24`);
    renderAnime(json.data || [], `نتائج البحث عن "${q}"`);
  } catch (err) {
    statusText.textContent = err.message;
  }
}

async function loadScheduleByDay(day) {
  if (!day) return;
  statusText.textContent = `جاري تحميل جدول يوم ${day}...`;
  try {
    const json = await fetchJson(`${API_BASE}/schedules?filter=${encodeURIComponent(day)}&limit=24`);
    renderAnime(json.data || [], `جدول حلقات يوم ${day}`);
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
