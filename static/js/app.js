'use strict';

/* ==========================================================================
   FitLog — Клиентская логика (Практическая работа № 3: связь с FastAPI + SQLite)
   Правила: безопасный вывод текста через textContent, CSS-классы состояний, строгое сравнение ===
   ========================================================================== */

const CITIES = {
  spb: { name: 'Санкт-Петербург', lat: 59.9386, lon: 30.3141 },
  msk: { name: 'Москва', lat: 55.7558, lon: 37.6173 },
  kzn: { name: 'Казань', lat: 55.7961, lon: 49.1064 },
  sochi: { name: 'Сочи', lat: 43.5855, lon: 39.7231 }
};

const WEATHER_CODES = {
  0: 'Ясно',
  1: 'Преимущественно ясно',
  2: 'Переменная облачность',
  3: 'Пасмурно',
  45: 'Туман',
  48: 'Изморозь',
  51: 'Лёгкая морось',
  53: 'Умеренная морось',
  55: 'Плотная морось',
  61: 'Небольшой дождь',
  63: 'Умеренный дождь',
  65: 'Сильный дождь',
  71: 'Небольшой снег',
  73: 'Умеренный снег',
  75: 'Сильный снег',
  80: 'Ливневый дождь',
  95: 'Гроза'
};

const INTENSITY_LABELS = {
  light: 'Лёгкая',
  medium: 'Средняя',
  hard: 'Высокая'
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// --- Общие утилиты ---
function showFieldError(inputEl, message) {
  const errorId = inputEl.dataset.errorId;
  const errorEl = errorId ? document.getElementById(errorId) : null;
  inputEl.classList.add('is-error');
  inputEl.setAttribute('aria-invalid', 'true');
  if (errorEl !== null) {
    errorEl.textContent = message;
    errorEl.classList.remove('is-hidden');
  }
}

function clearFieldError(inputEl) {
  const errorId = inputEl.dataset.errorId;
  const errorEl = errorId ? document.getElementById(errorId) : null;
  inputEl.classList.remove('is-error');
  inputEl.removeAttribute('aria-invalid');
  if (errorEl !== null) {
    errorEl.textContent = '';
    errorEl.classList.add('is-hidden');
  }
}

function formatNumberRu(num) {
  return new Intl.NumberFormat('ru-RU').format(Math.round(num));
}

function formatDateRu(isoDate) {
  const parts = String(isoDate).split('-');
  if (parts.length !== 3) {
    return String(isoDate);
  }
  return parts[2] + '.' + parts[1] + '.' + parts[0];
}

function extractApiError(data, fallbackMessage) {
  if (!data) {
    return fallbackMessage;
  }
  if (typeof data.detail === 'string') {
    return data.detail;
  }
  if (Array.isArray(data.detail) && data.detail.length > 0 && data.detail[0].msg) {
    return String(data.detail[0].msg);
  }
  return fallbackMessage;
}

async function apiRequest(url, options) {
  const fetchOptions = Object.assign({ credentials: 'same-origin' }, options || {});
  const response = await fetch(url, fetchOptions);

  if (response.status === 204) {
    return null;
  }

  let data = null;
  try {
    data = await response.json();
  } catch (_err) {
    data = null;
  }

  if (!response.ok) {
    const err = new Error(extractApiError(data, 'Ошибка сервера (' + response.status + ')'));
    err.status = response.status;
    throw err;
  }
  return data;
}

function createExerciseCardElement(ex, lazy) {
  const article = document.createElement('article');
  article.className = 'card';
  article.dataset.id = String(ex.id);
  article.dataset.muscle = ex.muscle;
  article.dataset.level = ex.level;

  const mediaDiv = document.createElement('div');
  mediaDiv.className = 'card-media';
  const img = document.createElement('img');
  img.src = ex.img_path;
  img.alt = ex.alt;
  img.width = 600;
  img.height = 400;
  if (lazy) {
    img.loading = 'lazy';
  }
  mediaDiv.append(img);

  const bodyDiv = document.createElement('div');
  bodyDiv.className = 'card-body';

  const metaUl = document.createElement('ul');
  metaUl.className = 'card-meta';
  metaUl.setAttribute('aria-label', 'Параметры упражнения');

  const liMuscle = document.createElement('li');
  liMuscle.className = 'badge';
  liMuscle.textContent = ex.muscle;

  const liLevel = document.createElement('li');
  liLevel.className = 'badge badge-neutral';
  liLevel.textContent = ex.level;

  const liReps = document.createElement('li');
  liReps.className = 'badge badge-neutral';
  liReps.textContent = ex.reps;

  metaUl.append(liMuscle, liLevel, liReps);

  const h3 = document.createElement('h3');
  h3.textContent = ex.title;

  const descP = document.createElement('p');
  descP.className = 'card-desc';
  descP.textContent = ex.short_desc;

  const footerDiv = document.createElement('div');
  footerDiv.className = 'card-footer';
  const link = document.createElement('a');
  link.className = 'btn btn-secondary';
  link.href = 'exercise.html?id=' + encodeURIComponent(String(ex.id));
  link.textContent = 'Техника: ' + ex.title;
  footerDiv.append(link);

  bodyDiv.append(metaUl, h3, descP, footerDiv);
  article.append(mediaDiv, bodyDiv);
  return article;
}

// ==========================================================================
// 1. Шапка: состояние авторизации на всех страницах (/api/auth/me, /logout)
// ==========================================================================
async function initHeaderAuth() {
  const authContainer = document.querySelector('#nav-auth-area');
  if (authContainer === null) {
    return null;
  }

  try {
    const data = await apiRequest('/api/auth/me');
    if (data && data.authenticated && data.user) {
      const pill = document.createElement('span');
      pill.className = 'user-pill';
      pill.textContent = data.user.username;

      const logoutBtn = document.createElement('button');
      logoutBtn.type = 'button';
      logoutBtn.className = 'btn btn-secondary btn-sm';
      logoutBtn.textContent = 'Выйти';

      logoutBtn.addEventListener('click', async () => {
        logoutBtn.disabled = true;
        try {
          await apiRequest('/api/auth/logout', { method: 'POST' });
        } finally {
          window.location.href = 'index.html';
        }
      });

      authContainer.replaceChildren(pill, logoutBtn);
      return data.user;
    }
  } catch (_err) {
    // Если сервер недоступен, оставляем кнопку входа
  }

  const loginLink = document.createElement('a');
  loginLink.className = 'btn btn-primary btn-sm';
  loginLink.href = 'auth.html';
  loginLink.textContent = 'Войти';
  authContainer.replaceChildren(loginLink);
  return null;
}

// ==========================================================================
// 2. Главная страница: виджет погоды Open-Meteo + 6 упражнений из БД
// ==========================================================================
function getWorkoutWeatherAdvice(temp, wind, code) {
  if (code >= 51) {
    return 'Ожидаются осадки — сегодня лучше провести силовую или кардио в зале.';
  }
  if (temp < -10) {
    return 'Сильный мороз — рекомендуем тренировку в помещении или тёплую экипировку.';
  }
  if (wind >= 25) {
    return 'Сильный ветер — для пробежки выбирайте защищённый парк или беговую дорожку.';
  }
  if (temp >= 5 && temp <= 24) {
    return 'Отличные условия для пробежки, разминки или воркаута на открытом воздухе.';
  }
  return 'Погода подходит для короткой уличной тренировки при правильной одежде.';
}

function initWeatherWidget() {
  const widget = document.querySelector('#weather-widget');
  if (widget === null) {
    return;
  }

  const citySelect = widget.querySelector('#weather-city');
  const refreshBtn = widget.querySelector('#weather-refresh');
  const retryBtn = widget.querySelector('#weather-retry');
  const stateLoading = widget.querySelector('#weather-loading');
  const stateSuccess = widget.querySelector('#weather-success');
  const stateEmpty = widget.querySelector('#weather-empty');
  const stateError = widget.querySelector('#weather-error');
  const errorText = widget.querySelector('#weather-error-text');

  const tempEl = widget.querySelector('#weather-temp');
  const feelsEl = widget.querySelector('#weather-feels');
  const windEl = widget.querySelector('#weather-wind');
  const descEl = widget.querySelector('#weather-desc');
  const adviceEl = widget.querySelector('#weather-advice');
  const updatedEl = widget.querySelector('#weather-updated');

  function setWeatherState(activeState) {
    stateLoading.classList.toggle('is-hidden', activeState !== 'loading');
    stateSuccess.classList.toggle('is-hidden', activeState !== 'success');
    stateEmpty.classList.toggle('is-hidden', activeState !== 'empty');
    stateError.classList.toggle('is-hidden', activeState !== 'error');
    if (refreshBtn !== null) {
      refreshBtn.disabled = activeState === 'loading';
    }
  }

  async function loadWeather() {
    const cityKey = citySelect !== null ? citySelect.value : 'spb';
    const city = CITIES[cityKey] || CITIES.spb;
    const url =
      'https://api.open-meteo.com/v1/forecast' +
      '?latitude=' + encodeURIComponent(city.lat) +
      '&longitude=' + encodeURIComponent(city.lon) +
      '&current=temperature_2m,apparent_temperature,wind_speed_10m,weather_code' +
      '&timezone=auto';

    setWeatherState('loading');

    try {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error('Сервер погоды ответил кодом ' + response.status);
      }

      const data = await response.json();
      if (!data || !data.current || typeof data.current.temperature_2m !== 'number') {
        setWeatherState('empty');
        return;
      }

      const current = data.current;
      const temp = Math.round(current.temperature_2m);
      const feels = Math.round(current.apparent_temperature);
      const wind = Math.round(current.wind_speed_10m);
      const code = current.weather_code;
      const desc = WEATHER_CODES[code] || 'Переменная погода';

      tempEl.textContent = (temp > 0 ? '+' : '') + temp + ' °C';
      feelsEl.textContent = (feels > 0 ? '+' : '') + feels + ' °C';
      windEl.textContent = wind + ' км/ч';
      descEl.textContent = desc;
      adviceEl.textContent = city.name + ': ' + getWorkoutWeatherAdvice(temp, wind, code);
      updatedEl.textContent = 'Обновлено: ' + new Date().toLocaleTimeString('ru-RU', {
        hour: '2-digit',
        minute: '2-digit'
      });

      setWeatherState('success');
    } catch (error) {
      errorText.textContent =
        'Не удалось загрузить прогноз погоды (' +
        error.message +
        '). Остальные разделы сайта работают.';
      setWeatherState('error');
    }
  }

  if (citySelect !== null) citySelect.addEventListener('change', loadWeather);
  if (refreshBtn !== null) refreshBtn.addEventListener('click', loadWeather);
  if (retryBtn !== null) retryBtn.addEventListener('click', loadWeather);
  loadWeather();
}

async function initHomePopularExercises() {
  const grid = document.querySelector('#home-popular-grid');
  const totalStat = document.querySelector('#hero-exercises-count');
  const catalogBtn = document.querySelector('#home-all-exercises-link');
  if (grid === null) {
    return;
  }

  try {
    const data = await apiRequest('/api/exercises');
    if (totalStat !== null) {
      totalStat.textContent = String(data.total);
    }
    if (catalogBtn !== null) {
      catalogBtn.textContent = 'Все ' + data.total + ' упражнений в каталоге';
    }
    const frag = document.createDocumentFragment();
    data.items.slice(0, 6).forEach((ex, index) => {
      frag.append(createExerciseCardElement(ex, index >= 3));
    });
    grid.replaceChildren(frag);
  } catch (error) {
    const errBox = document.createElement('div');
    errBox.className = 'status-box status-error';
    errBox.textContent = 'Не удалось загрузить упражнения с сервера: ' + error.message;
    grid.replaceChildren(errBox);
  }
}

// ==========================================================================
// 3. Каталог упражнений с серверной фильтрацией (GET /api/exercises)
// ==========================================================================
function initCatalogPage() {
  const form = document.querySelector('#catalog-filter-form');
  const grid = document.querySelector('#catalog-grid');
  if (form === null || grid === null) {
    return;
  }

  const searchInput = form.querySelector('#search-query');
  const muscleSelect = form.querySelector('#filter-muscle');
  const levelSelect = form.querySelector('#filter-level');
  const sortSelect = form.querySelector('#sort-by');
  const resetBtn = form.querySelector('#filter-reset');
  const countHeading = document.querySelector('#list-title');
  const loadingBox = document.querySelector('#catalog-loading');
  const emptyBox = document.querySelector('#catalog-empty');
  const errorBox = document.querySelector('#catalog-error');

  let requestSeq = 0;

  async function loadCatalog() {
    const currentSeq = ++requestSeq;
    const params = new URLSearchParams({
      q: searchInput.value.trim(),
      muscle: muscleSelect.value,
      level: levelSelect.value,
      sort: sortSelect.value
    });

    if (loadingBox !== null) loadingBox.classList.remove('is-hidden');
    if (errorBox !== null) errorBox.classList.add('is-hidden');
    if (emptyBox !== null) emptyBox.classList.add('is-hidden');

    try {
      const data = await apiRequest('/api/exercises?' + params.toString());
      if (currentSeq !== requestSeq) {
        return;
      }

      if (loadingBox !== null) loadingBox.classList.add('is-hidden');
      if (countHeading !== null) {
        countHeading.textContent = 'Найдено упражнений: ' + data.count + ' из ' + data.total;
      }

      const frag = document.createDocumentFragment();
      data.items.forEach((ex, index) => {
        frag.append(createExerciseCardElement(ex, index >= 3));
      });
      grid.replaceChildren(frag);

      if (emptyBox !== null) {
        emptyBox.classList.toggle('is-hidden', data.count !== 0);
      }
    } catch (error) {
      if (currentSeq !== requestSeq) {
        return;
      }
      if (loadingBox !== null) loadingBox.classList.add('is-hidden');
      if (errorBox !== null) {
        errorBox.textContent = 'Ошибка загрузки каталога: ' + error.message;
        errorBox.classList.remove('is-hidden');
      }
    }
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    loadCatalog();
  });

  searchInput.addEventListener('input', loadCatalog);
  muscleSelect.addEventListener('change', loadCatalog);
  levelSelect.addEventListener('change', loadCatalog);
  sortSelect.addEventListener('change', loadCatalog);

  if (resetBtn !== null) {
    resetBtn.addEventListener('click', () => {
      form.reset();
      loadCatalog();
    });
  }

  loadCatalog();
}

// ==========================================================================
// 4. Страница упражнения из SQLite (GET /api/exercises/{id})
// ==========================================================================
async function initExerciseDetailPage() {
  const titleEl = document.querySelector('#exercise-title');
  if (titleEl === null) {
    return;
  }

  const params = new URLSearchParams(window.location.search);
  const rawId = Number(params.get('id'));
  const exerciseId = Number.isInteger(rawId) && rawId >= 1 ? rawId : 1;

  const breadcrumbCurrent = document.querySelector('#breadcrumb-current');
  const leadEl = document.querySelector('#exercise-lead');
  const imgEl = document.querySelector('#exercise-img');
  const captionEl = document.querySelector('#exercise-caption');
  const specsBody = document.querySelector('#exercise-specs');
  const stepsList = document.querySelector('#exercise-steps');
  const mistakesList = document.querySelector('#exercise-mistakes');
  const safetyEl = document.querySelector('#exercise-safety');
  const logLink = document.querySelector('#exercise-log-link');
  const errorBox = document.querySelector('#exercise-error');

  try {
    const item = await apiRequest('/api/exercises/' + encodeURIComponent(String(exerciseId)));

    document.title = item.title + ' — FitLog';
    titleEl.textContent = item.title;
    if (breadcrumbCurrent !== null) breadcrumbCurrent.textContent = item.title;
    if (leadEl !== null) leadEl.textContent = item.lead;
    if (imgEl !== null) {
      imgEl.src = item.img_path;
      imgEl.alt = item.alt;
    }
    if (captionEl !== null) {
      captionEl.textContent = 'Категория: ' + item.muscle + '. Уровень: ' + item.level + '.';
    }
    if (safetyEl !== null) safetyEl.textContent = item.safety;
    if (logLink !== null) logLink.href = 'diary.html?exercise=' + encodeURIComponent(String(item.id));

    if (specsBody !== null) {
      const rows = [
        ['Целевая группа мышц', item.muscle],
        ['Вспомогательные мышцы', item.secondary],
        ['Необходимый инвентарь', item.equipment],
        ['Уровень сложности', item.level],
        ['Рекомендуемый объём', item.reps],
        ['Отдых между подходами', item.rest]
      ];
      const frag = document.createDocumentFragment();
      rows.forEach(pair => {
        const tr = document.createElement('tr');
        const tdKey = document.createElement('td');
        const tdVal = document.createElement('td');
        tdKey.textContent = pair[0];
        tdVal.textContent = pair[1];
        tr.append(tdKey, tdVal);
        frag.append(tr);
      });
      specsBody.replaceChildren(frag);
    }

    if (stepsList !== null) {
      const frag = document.createDocumentFragment();
      item.steps.forEach(text => {
        const li = document.createElement('li');
        li.textContent = text;
        frag.append(li);
      });
      stepsList.replaceChildren(frag);
    }

    if (mistakesList !== null) {
      const frag = document.createDocumentFragment();
      item.mistakes.forEach(text => {
        const li = document.createElement('li');
        li.textContent = text;
        frag.append(li);
      });
      mistakesList.replaceChildren(frag);
    }
  } catch (error) {
    if (errorBox !== null) {
      errorBox.textContent = 'Не удалось загрузить упражнение: ' + error.message;
      errorBox.classList.remove('is-hidden');
    }
  }
}

// ==========================================================================
// 5. Страница входа и регистрации (auth.html)
// ==========================================================================
function initAuthPage(currentUser) {
  const loginForm = document.querySelector('#login-form');
  const registerForm = document.querySelector('#register-form');
  if (loginForm === null || registerForm === null) {
    return;
  }

  const alreadyBox = document.querySelector('#auth-already-logged');
  if (currentUser !== null && alreadyBox !== null) {
    alreadyBox.textContent =
      'Вы уже вошли как ' + currentUser.username + ' (' + currentUser.email + '). Можно перейти в дневник тренировок.';
    alreadyBox.classList.remove('is-hidden');
  }

  // Кнопка быстрого заполнения демо-аккаунта
  const fillDemoBtn = document.querySelector('#fill-demo-btn');
  const loginEmail = loginForm.querySelector('#login-email');
  const loginPassword = loginForm.querySelector('#login-password');
  const loginStatus = document.querySelector('#login-status');

  if (fillDemoBtn !== null) {
    fillDemoBtn.addEventListener('click', () => {
      loginEmail.value = 'demo@fitlog.ru';
      loginPassword.value = 'Demo1234!';
      clearFieldError(loginEmail);
      clearFieldError(loginPassword);
    });
  }

  function validateLoginEmail() {
    const val = loginEmail.value.trim();
    if (!EMAIL_PATTERN.test(val)) {
      showFieldError(loginEmail, 'Введите корректный e-mail.');
      return false;
    }
    clearFieldError(loginEmail);
    return true;
  }

  function validateLoginPass() {
    if (loginPassword.value.length === 0) {
      showFieldError(loginPassword, 'Введите пароль.');
      return false;
    }
    clearFieldError(loginPassword);
    return true;
  }

  loginEmail.addEventListener('input', validateLoginEmail);
  loginPassword.addEventListener('input', validateLoginPass);

  loginForm.addEventListener('submit', async event => {
    event.preventDefault();
    const okEmail = validateLoginEmail();
    const okPass = validateLoginPass();
    if (!okEmail || !okPass) {
      return;
    }

    const submitBtn = loginForm.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    loginStatus.className = 'status-box status-loading';
    loginStatus.textContent = 'Проверяем учётные данные...';

    try {
      await apiRequest('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: loginEmail.value.trim(),
          password: loginPassword.value
        })
      });
      window.location.href = 'diary.html';
    } catch (error) {
      loginStatus.className = 'status-box status-error';
      loginStatus.textContent = error.message;
      submitBtn.disabled = false;
    }
  });

  // Регистрация нового пользователя
  const regName = registerForm.querySelector('#reg-username');
  const regEmail = registerForm.querySelector('#reg-email');
  const regPass = registerForm.querySelector('#reg-password');
  const regConfirm = registerForm.querySelector('#reg-password-confirm');
  const regStatus = document.querySelector('#register-status');

  function validateRegName() {
    if (regName.value.trim().length < 2) {
      showFieldError(regName, 'Имя должно содержать не менее 2 символов.');
      return false;
    }
    clearFieldError(regName);
    return true;
  }

  function validateRegEmail() {
    if (!EMAIL_PATTERN.test(regEmail.value.trim())) {
      showFieldError(regEmail, 'Введите корректный адрес почты.');
      return false;
    }
    clearFieldError(regEmail);
    return true;
  }

  function validateRegPass() {
    if (regPass.value.length < 6) {
      showFieldError(regPass, 'Пароль должен быть не короче 6 символов.');
      return false;
    }
    clearFieldError(regPass);
    return true;
  }

  function validateRegConfirm() {
    if (regConfirm.value !== regPass.value || regConfirm.value.length === 0) {
      showFieldError(regConfirm, 'Пароли не совпадают.');
      return false;
    }
    clearFieldError(regConfirm);
    return true;
  }

  regName.addEventListener('input', validateRegName);
  regEmail.addEventListener('input', validateRegEmail);
  regPass.addEventListener('input', validateRegPass);
  regConfirm.addEventListener('input', validateRegConfirm);

  registerForm.addEventListener('submit', async event => {
    event.preventDefault();
    const ok =
      validateRegName() &&
      validateRegEmail() &&
      validateRegPass() &&
      validateRegConfirm();

    if (!ok) {
      regStatus.className = 'status-box status-error';
      regStatus.textContent = 'Исправьте ошибки в форме регистрации.';
      return;
    }

    const submitBtn = registerForm.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    regStatus.className = 'status-box status-loading';
    regStatus.textContent = 'Создаём аккаунт...';

    try {
      await apiRequest('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: regName.value.trim(),
          email: regEmail.value.trim(),
          password: regPass.value
        })
      });
      window.location.href = 'diary.html';
    } catch (error) {
      regStatus.className = 'status-box status-error';
      regStatus.textContent = error.message;
      submitBtn.disabled = false;
    }
  });
}

// ==========================================================================
// 6. Дневник тренировок: полный CRUD через FastAPI + SQLite (diary.html)
// ==========================================================================
async function initDiaryPage(currentUser) {
  const form = document.querySelector('#workout-form');
  const tbody = document.querySelector('#workouts-tbody');
  if (form === null || tbody === null) {
    return;
  }

  const guestBanner = document.querySelector('#diary-guest-banner');
  const diaryContent = document.querySelector('#diary-auth-content');

  if (currentUser === null) {
    if (guestBanner !== null) guestBanner.classList.remove('is-hidden');
    if (diaryContent !== null) diaryContent.classList.add('is-hidden');
    return;
  }

  if (guestBanner !== null) guestBanner.classList.add('is-hidden');
  if (diaryContent !== null) diaryContent.classList.remove('is-hidden');

  const formTitleEl = document.querySelector('#add-entry-title');
  const submitBtn = form.querySelector('#workout-submit-btn');
  const cancelEditBtn = form.querySelector('#workout-cancel-edit');
  const dateInput = form.querySelector('#workout-date');
  const exerciseSelect = form.querySelector('#workout-exercise');
  const weightInput = form.querySelector('#workout-weight');
  const setsInput = form.querySelector('#workout-sets');
  const repsInput = form.querySelector('#workout-reps');
  const noteInput = form.querySelector('#workout-note');
  const statusEl = document.querySelector('#workout-form-status');
  const emptyRow = document.querySelector('#workouts-empty');
  const dynamicsList = document.querySelector('#dynamics-list');
  const dynamicsEmpty = document.querySelector('#dynamics-empty');

  const statCountEl = document.querySelector('#stat-workouts-count');
  const statTonnageEl = document.querySelector('#stat-tonnage');
  const statSetsEl = document.querySelector('#stat-sets');
  const statLastEl = document.querySelector('#stat-last-tonnage');

  let editingWorkoutId = null;
  let cachedWorkouts = [];

  // Устанавливаем сегодняшнюю дату по умолчанию
  dateInput.value = new Date().toISOString().slice(0, 10);

  // Загружаем список всех 15 упражнений из БД в <select>
  try {
    const exData = await apiRequest('/api/exercises');
    const frag = document.createDocumentFragment();
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = 'Выберите упражнение';
    frag.append(placeholder);

    exData.items.forEach(ex => {
      const opt = document.createElement('option');
      opt.value = String(ex.id);
      opt.textContent = ex.title;
      frag.append(opt);
    });
    exerciseSelect.replaceChildren(frag);

    const params = new URLSearchParams(window.location.search);
    const preselectedId = params.get('exercise');
    if (preselectedId !== null) {
      const optExists = exerciseSelect.querySelector('option[value="' + preselectedId + '"]');
      if (optExists !== null) {
        exerciseSelect.value = preselectedId;
      }
    }
  } catch (error) {
    if (statusEl !== null) {
      statusEl.className = 'status-box status-error';
      statusEl.textContent = 'Не удалось загрузить справочник упражнений: ' + error.message;
    }
  }

  function resetEditMode() {
    editingWorkoutId = null;
    if (formTitleEl !== null) formTitleEl.textContent = 'Новая запись тренировки';
    if (submitBtn !== null) submitBtn.textContent = 'Сохранить запись';
    if (cancelEditBtn !== null) cancelEditBtn.classList.add('is-hidden');
    form.reset();
    dateInput.value = new Date().toISOString().slice(0, 10);
  }

  function enterEditMode(workout) {
    editingWorkoutId = workout.id;
    if (formTitleEl !== null) formTitleEl.textContent = 'Редактирование записи № ' + workout.id;
    if (submitBtn !== null) submitBtn.textContent = 'Сохранить изменения';
    if (cancelEditBtn !== null) cancelEditBtn.classList.remove('is-hidden');

    dateInput.value = workout.workout_date;
    exerciseSelect.value = String(workout.exercise_id);
    weightInput.value = String(workout.weight);
    setsInput.value = String(workout.sets);
    repsInput.value = String(workout.reps);
    noteInput.value = workout.note || '';

    const radio = form.querySelector('input[name="intensity"][value="' + workout.intensity + '"]');
    if (radio !== null) {
      radio.checked = true;
    }
    form.scrollIntoView({ behavior: 'smooth', block: 'start' });
    weightInput.focus();
  }

  function widthClassForPercent(pct) {
    const step = Math.min(100, Math.max(10, Math.round(pct / 10) * 10));
    return 'w-' + step;
  }

  function renderDynamics(dynamics) {
    if (dynamicsList === null) {
      return;
    }
    if (!dynamics || dynamics.length === 0) {
      dynamicsList.replaceChildren();
      if (dynamicsEmpty !== null) dynamicsEmpty.classList.remove('is-hidden');
      return;
    }
    if (dynamicsEmpty !== null) dynamicsEmpty.classList.add('is-hidden');

    const maxWeight = Math.max(...dynamics.map(d => Number(d.weight) || 0), 1);
    const frag = document.createDocumentFragment();
    dynamics.forEach(point => {
      const li = document.createElement('li');
      li.className = 'progress-row';

      const timeEl = document.createElement('time');
      timeEl.setAttribute('datetime', point.date);
      timeEl.textContent = formatDateRu(point.date);

      const track = document.createElement('div');
      track.className = 'progress-track';
      track.title = point.exercise_title;
      track.setAttribute('aria-hidden', 'true');

      const fill = document.createElement('div');
      const pct = ((Number(point.weight) || 0) / maxWeight) * 100;
      fill.className = 'progress-fill ' + widthClassForPercent(pct);
      track.append(fill);

      const strong = document.createElement('strong');
      strong.textContent = point.weight + ' кг';

      li.append(timeEl, track, strong);
      frag.append(li);
    });
    dynamicsList.replaceChildren(frag);
  }

  function buildWorkoutRow(entry) {
    const tr = document.createElement('tr');
    tr.dataset.id = String(entry.id);

    const tdDate = document.createElement('td');
    const timeEl = document.createElement('time');
    timeEl.setAttribute('datetime', entry.workout_date);
    timeEl.textContent = formatDateRu(entry.workout_date);
    tdDate.append(timeEl);

    const tdExercise = document.createElement('td');
    tdExercise.textContent = entry.exercise_title;

    const tdWeight = document.createElement('td');
    tdWeight.textContent = entry.weight + ' кг';

    const tdVolume = document.createElement('td');
    tdVolume.textContent = entry.sets + ' × ' + entry.reps;

    const tdTonnage = document.createElement('td');
    tdTonnage.textContent = formatNumberRu(entry.tonnage) + ' кг';

    const tdIntensity = document.createElement('td');
    tdIntensity.textContent = INTENSITY_LABELS[entry.intensity] || 'Средняя';

    const tdAction = document.createElement('td');
    const actionsDiv = document.createElement('div');
    actionsDiv.className = 'table-actions';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'btn btn-secondary btn-sm btn-edit-row';
    editBtn.textContent = 'Изменить';
    editBtn.setAttribute('aria-label', 'Изменить запись: ' + entry.exercise_title);

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-danger-outline btn-delete-row';
    delBtn.textContent = 'Удалить';
    delBtn.setAttribute('aria-label', 'Удалить запись: ' + entry.exercise_title);

    actionsDiv.append(editBtn, delBtn);
    tdAction.append(actionsDiv);

    tr.append(tdDate, tdExercise, tdWeight, tdVolume, tdTonnage, tdIntensity, tdAction);
    return tr;
  }

  async function refreshWorkouts() {
    try {
      const data = await apiRequest('/api/workouts');
      cachedWorkouts = data.items || [];

      if (statCountEl !== null) statCountEl.textContent = String(data.summary.count);
      if (statTonnageEl !== null) statTonnageEl.textContent = formatNumberRu(data.summary.total_tonnage) + ' кг';
      if (statSetsEl !== null) statSetsEl.textContent = String(data.summary.total_sets);
      if (statLastEl !== null) statLastEl.textContent = formatNumberRu(data.summary.last_tonnage) + ' кг';

      const frag = document.createDocumentFragment();
      cachedWorkouts.forEach(item => frag.append(buildWorkoutRow(item)));
      tbody.replaceChildren(frag);

      if (emptyRow !== null) {
        emptyRow.classList.toggle('is-hidden', cachedWorkouts.length !== 0);
      }
      renderDynamics(data.dynamics);
    } catch (error) {
      if (statusEl !== null) {
        statusEl.className = 'status-box status-error';
        statusEl.textContent = 'Не удалось загрузить записи: ' + error.message;
      }
    }
  }

  function validateDate() {
    const val = dateInput.value.trim();
    if (val === '') {
      showFieldError(dateInput, 'Укажите дату тренировки.');
      return false;
    }
    const todayIso = new Date().toISOString().slice(0, 10);
    if (val > todayIso) {
      showFieldError(dateInput, 'Дата тренировки не может быть в будущем.');
      return false;
    }
    clearFieldError(dateInput);
    return true;
  }

  function validateExercise() {
    if (exerciseSelect.value === '') {
      showFieldError(exerciseSelect, 'Выберите упражнение из списка.');
      return false;
    }
    clearFieldError(exerciseSelect);
    return true;
  }

  function validateWeight() {
    const raw = weightInput.value.trim();
    const num = Number(raw);
    if (raw === '' || Number.isNaN(num)) {
      showFieldError(weightInput, 'Укажите рабочий вес (0 для упражнений с собственным весом).');
      return false;
    }
    if (num < 0 || num > 500) {
      showFieldError(weightInput, 'Вес должен быть от 0 до 500 кг.');
      return false;
    }
    clearFieldError(weightInput);
    return true;
  }

  function validateSets() {
    const num = Number(setsInput.value);
    if (setsInput.value.trim() === '' || !Number.isInteger(num) || num < 1 || num > 20) {
      showFieldError(setsInput, 'Укажите целое число подходов от 1 до 20.');
      return false;
    }
    clearFieldError(setsInput);
    return true;
  }

  function validateReps() {
    const num = Number(repsInput.value);
    if (repsInput.value.trim() === '' || !Number.isInteger(num) || num < 1 || num > 100) {
      showFieldError(repsInput, 'Укажите целое число повторений от 1 до 100.');
      return false;
    }
    clearFieldError(repsInput);
    return true;
  }

  dateInput.addEventListener('input', validateDate);
  exerciseSelect.addEventListener('change', validateExercise);
  weightInput.addEventListener('input', validateWeight);
  setsInput.addEventListener('input', validateSets);
  repsInput.addEventListener('input', validateReps);

  if (cancelEditBtn !== null) {
    cancelEditBtn.addEventListener('click', resetEditMode);
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();

    const ok =
      validateDate() &&
      validateExercise() &&
      validateWeight() &&
      validateSets() &&
      validateReps();

    if (!ok) {
      if (statusEl !== null) {
        statusEl.className = 'status-box status-error';
        statusEl.textContent = 'Проверьте выделенные поля и исправьте ошибки перед сохранением.';
      }
      const firstInvalid = form.querySelector('.is-error');
      if (firstInvalid !== null) firstInvalid.focus();
      return;
    }

    const formData = new FormData(form);
    const payload = {
      workout_date: String(formData.get('workout_date')),
      exercise_id: Number(formData.get('exercise_id')),
      weight: Number(formData.get('weight')),
      sets: Number(formData.get('sets')),
      reps: Number(formData.get('reps')),
      intensity: String(formData.get('intensity') || 'medium'),
      note: String(formData.get('note') || '')
    };

    const isUpdate = editingWorkoutId !== null;
    const url = isUpdate ? '/api/workouts/' + editingWorkoutId : '/api/workouts';
    const method = isUpdate ? 'PUT' : 'POST';

    submitBtn.disabled = true;
    try {
      const saved = await apiRequest(url, {
        method: method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      resetEditMode();
      await refreshWorkouts();

      if (statusEl !== null) {
        statusEl.className = 'status-box status-success';
        statusEl.textContent = isUpdate
          ? 'Запись обновлена в базе данных (тоннаж: ' + formatNumberRu(saved.tonnage) + ' кг).'
          : 'Запись сохранена в базе данных SQLite (тоннаж: ' + formatNumberRu(saved.tonnage) + ' кг).';
      }
    } catch (error) {
      if (statusEl !== null) {
        statusEl.className = 'status-box status-error';
        statusEl.textContent = 'Ошибка сохранения: ' + error.message;
      }
    } finally {
      submitBtn.disabled = false;
    }
  });

  // Делегирование кликов в таблице для редактирования и удаления записей
  tbody.addEventListener('click', async event => {
    const editBtn = event.target.closest('.btn-edit-row');
    if (editBtn !== null) {
      const row = editBtn.closest('tr');
      const id = row ? Number(row.dataset.id) : 0;
      const target = cachedWorkouts.find(w => w.id === id);
      if (target) {
        enterEditMode(target);
      }
      return;
    }

    const deleteBtn = event.target.closest('.btn-delete-row');
    if (deleteBtn === null) {
      return;
    }
    const row = deleteBtn.closest('tr');
    const id = row ? Number(row.dataset.id) : 0;
    if (!id) {
      return;
    }

    deleteBtn.disabled = true;
    try {
      await apiRequest('/api/workouts/' + id, { method: 'DELETE' });
      if (editingWorkoutId === id) {
        resetEditMode();
      }
      await refreshWorkouts();
      if (statusEl !== null) {
        statusEl.className = 'status-box status-success';
        statusEl.textContent = 'Запись удалена из базы данных.';
      }
    } catch (error) {
      deleteBtn.disabled = false;
      if (statusEl !== null) {
        statusEl.className = 'status-box status-error';
        statusEl.textContent = 'Не удалось удалить запись: ' + error.message;
      }
    }
  });

  await refreshWorkouts();
}

// ==========================================================================
// 7. Форма обратной связи с сохранением в SQLite (POST /api/feedback)
// ==========================================================================
function initContactForm() {
  const form = document.querySelector('#contact-form');
  if (form === null) {
    return;
  }

  const nameInput = form.querySelector('#contact-name');
  const emailInput = form.querySelector('#contact-email');
  const topicSelect = form.querySelector('#contact-topic');
  const messageInput = form.querySelector('#contact-message');
  const consentInput = form.querySelector('#contact-consent');
  const statusEl = document.querySelector('#contact-form-status');

  function validateName() {
    const val = nameInput.value.trim();
    if (val === '') {
      showFieldError(nameInput, 'Введите ваше имя.');
      return false;
    }
    if (val.length < 2) {
      showFieldError(nameInput, 'Имя должно содержать не менее 2 символов.');
      return false;
    }
    clearFieldError(nameInput);
    return true;
  }

  function validateEmail() {
    const val = emailInput.value.trim();
    if (val === '') {
      showFieldError(emailInput, 'Укажите адрес электронной почты.');
      return false;
    }
    if (!EMAIL_PATTERN.test(val)) {
      showFieldError(emailInput, 'Некорректный формат почты (пример: anna@example.ru).');
      return false;
    }
    clearFieldError(emailInput);
    return true;
  }

  function validateMessage() {
    const val = messageInput.value.trim();
    if (val === '') {
      showFieldError(messageInput, 'Напишите текст сообщения.');
      return false;
    }
    if (val.length < 10) {
      showFieldError(messageInput, 'Сообщение слишком короткое (минимум 10 символов).');
      return false;
    }
    clearFieldError(messageInput);
    return true;
  }

  function validateConsent() {
    if (!consentInput.checked) {
      showFieldError(consentInput, 'Необходимо отметить согласие на обработку контактных данных.');
      return false;
    }
    clearFieldError(consentInput);
    return true;
  }

  nameInput.addEventListener('input', validateName);
  emailInput.addEventListener('input', validateEmail);
  messageInput.addEventListener('input', validateMessage);
  consentInput.addEventListener('change', validateConsent);

  form.addEventListener('submit', async event => {
    event.preventDefault();

    const ok =
      validateName() &&
      validateEmail() &&
      validateMessage() &&
      validateConsent();

    if (!ok) {
      if (statusEl !== null) {
        statusEl.className = 'status-box status-error';
        statusEl.textContent = 'Не удалось отправить сообщение: исправьте ошибки в форме.';
      }
      const firstInvalid = form.querySelector('.is-error');
      if (firstInvalid !== null) firstInvalid.focus();
      return;
    }

    const submitBtn = form.querySelector('button[type="submit"]');
    submitBtn.disabled = true;

    try {
      const result = await apiRequest('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: nameInput.value.trim(),
          email: emailInput.value.trim(),
          topic: topicSelect ? topicSelect.value : 'question',
          message: messageInput.value.trim()
        })
      });
      form.reset();
      if (statusEl !== null) {
        statusEl.className = 'status-box status-success';
        statusEl.textContent =
          'Спасибо! Обращение № ' + result.id + ' сохранено в базе данных сервера.';
      }
    } catch (error) {
      if (statusEl !== null) {
        statusEl.className = 'status-box status-error';
        statusEl.textContent = 'Ошибка отправки: ' + error.message;
      }
    } finally {
      submitBtn.disabled = false;
    }
  });
}

// Запуск модулей текущей страницы
async function bootstrap() {
  const currentUser = await initHeaderAuth();
  initWeatherWidget();
  initHomePopularExercises();
  initCatalogPage();
  initExerciseDetailPage();
  initAuthPage(currentUser);
  initDiaryPage(currentUser);
  initContactForm();
}

bootstrap();
