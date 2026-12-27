const $ = (selector) => document.querySelector(selector);
let token = sessionStorage.getItem('monitor-token');
let base = localStorage.getItem('monitor-base') || 'http://localhost:4010';
let services = [];
let session = 0;
$('#base').value = base;
$('#statistics input').value = new Date().toISOString().slice(0, 10);
function notice(message = '', error = false) {
  $('#notice').textContent = message;
  $('#notice').classList.toggle('error', error);
}
function showSession() {
  $('#auth').hidden = !!token;
  $('#dashboard').hidden = !token;
  $('#logout').hidden = !token;
}
function logout() {
  session++;
  token = null;
  sessionStorage.removeItem('monitor-token');
  services = [];
  $('#urls').replaceChildren();
  $('#stats-result').replaceChildren();
  $('#alerts-result').replaceChildren();
  document.querySelectorAll('select').forEach(select => select.replaceChildren());
  showSession();
}
async function api(path, method = 'GET', body, protectedRequest = true) {
  const generation = session;
  let response;
  try {
    response = await fetch(base + path, { method, headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(protectedRequest ? { Authorization: `Bearer ${token}` } : {})
    }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(15000) });
  } catch { throw Error('ارتباط با سرور برقرار نشد. آدرس سرور، اتصال شبکه و تنظیمات CORS را بررسی کنید.'); }
  if (generation !== session) throw Error('نشست کاربری تغییر کرده است. دوباره تلاش کنید.');
  if (response.status === 401 && protectedRequest) {
    logout();
    throw Error('اعتبار ورود شما تمام شده است. دوباره وارد حساب شوید.');
  }
  const data = await response.json().catch(() => { throw Error('پاسخ سرور در قالب JSON معتبر نیست.'); });
  if (!response.ok) {
    const messages = { conflict: 'این نام کاربری قبلا ثبت شده است.', url_limit_reached: 'به سقف ۲۰ سرویس رسیده اید.', not_found: 'سرویس مورد نظر پیدا نشد.', unauthorized: 'نام کاربری یا رمز عبور اشتباه است.', invalid_request: 'مقادیر ارسال شده مورد قبول سرور نیست.', unsupported_media_type: 'سرور درخواست را فقط در قالب JSON قبول می کند.', internal_error: 'سرور با خطای داخلی مواجه شده است. دوباره تلاش کنید.' };
    throw Error(messages[data.code] || `درخواست با خطا مواجه شد (کد ${response.status}).`);
  }
  return data;
}
async function busy(element, action) {
  const buttons = [...element.querySelectorAll('button')];
  if (element.matches('button')) buttons.push(element);
  buttons.forEach(button => button.disabled = true);
  element.setAttribute('aria-busy', 'true');
  notice('در حال دریافت اطلاعات…');
  try { await action(); } catch (error) { notice(error.message, true); }
  finally { buttons.forEach(button => button.disabled = false); element.removeAttribute('aria-busy'); }
}
function settings(form) {
  return { interval_seconds: Number(form.elements.interval_seconds.value), failure_threshold: Number(form.elements.failure_threshold.value) };
}
function renderServices() {
  $('#urls').replaceChildren();
  if (!services.length) $('#urls').textContent = 'هنوز سرویسی ثبت نشده است. از فرم پایین اولین سرویس را ثبت کنید.';
  for (const service of services) {
    const card = $('#service-template').content.firstElementChild.cloneNode(true);
    card.querySelector('h3').textContent = service.url;
    const badge = card.querySelector('.badge');
    badge.textContent = ({ up: 'در دسترس', down: 'از دسترس خارج', pending: 'در انتظار بررسی' })[service.status] || 'وضعیت نامشخص';
    if (['up', 'down', 'pending'].includes(service.status)) badge.classList.add(service.status);
    const fields = { 'بازه بررسی': `${service.interval_seconds.toLocaleString('fa-IR')} ثانیه`, 'آستانه خطا': service.failure_threshold,
      'آخرین بررسی': service.last_checked_at ? new Date(service.last_checked_at).toLocaleString('fa-IR') : 'هنوز بررسی نشده است',
      'آخرین کد HTTP': service.last_status_code ?? 'پاسخی ثبت نشده است', 'خطاهای متوالی': service.consecutive_failures };
    for (const [label, value] of Object.entries(fields)) {
      const dt = document.createElement('dt'); dt.textContent = label;
      const dd = document.createElement('dd'); dd.textContent = value;
      card.querySelector('dl').append(dt, dd);
    }
    const form = card.querySelector('form');
    form.elements.interval_seconds.value = service.interval_seconds;
    form.elements.failure_threshold.value = service.failure_threshold;
    form.addEventListener('submit', event => {
      event.preventDefault();
      busy(form, async () => {
        const updated = await api(`/urls/${service.id}`, 'PATCH', settings(form));
        services = services.map(item => item.id === service.id ? updated : item);
        renderServices(); notice('تنظیمات ذخیره شد. نتیجه دریافتی از سرور نمایش داده شده است.');
      });
    });
    $('#urls').append(card);
  }
  document.querySelectorAll('select').forEach(select => {
    const previous = select.value;
    select.replaceChildren(...services.map(service => new Option(service.url, service.id)));
    if (services.some(service => String(service.id) === previous)) select.value = previous;
  });
}
async function refresh() {
  services = await api('/urls'); renderServices(); notice('لیست سرویس ها دوباره دریافت شد.');
}
$('#logout').onclick = () => { logout(); notice('از حساب خارج شدید.'); };
$('#connection').onsubmit = event => {
  event.preventDefault();
  const url = new URL($('#base').value);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) return notice('آدرس پایه باید با HTTP یا HTTPS شروع شود و شامل نام کاربری، رمز عبور، پارامتر یا بخش # نباشد.', true);
  base = url.href.replace(/\/$/, ''); localStorage.setItem('monitor-base', base);
  logout(); notice('آدرس سرور ذخیره شد. برای اتصال به این سرور وارد حساب شوید.');
};
$('#credentials').onsubmit = event => {
  event.preventDefault();
  const form = event.currentTarget;
  const action = event.submitter?.value || 'login';
  busy(form, async () => {
    const data = await api(`/${action}`, 'POST', { username: form.elements.username.value, password: form.elements.password.value }, false);
    form.elements.password.value = '';
    if (action === 'users') return notice(`حساب کاربری ${data.username} ساخته شد. حالا می توانید وارد شوید.`);
    token = data.access_token; sessionStorage.setItem('monitor-token', token); showSession();
    await refresh();
  });
};
$('#refresh').onclick = event => busy(event.currentTarget, refresh);
$('#create').onsubmit = event => {
  event.preventDefault(); const form = event.currentTarget;
  if (services.length >= 20) return notice('به سقف ۲۰ سرویس رسیده اید.', true);
  const url = new URL(form.elements.url.value);
  if (!['http:', 'https:'].includes(url.protocol)) return notice('آدرس باید با HTTP یا HTTPS شروع شود.', true);
  busy(form, async () => {
    const created = await api('/urls', 'POST', { url: form.elements.url.value, ...settings(form) });
    services = [...services.filter(item => item.id !== created.id), created].sort((a,b) => a.id-b.id);
    renderServices(); form.reset(); notice('سرویس ثبت شد. نتیجه دریافتی از سرور نمایش داده شده است.');
  });
};
$('#statistics').onsubmit = event => {
  event.preventDefault(); const form = event.currentTarget;
  $('#stats-result').textContent = 'در حال دریافت آمار…';
  busy(form, async () => {
    try {
      const data = await api(`/urls/${form.elements.id.value}/statistics?date=${encodeURIComponent(form.elements.date.value)}`);
      const result = $('#stats-result'); result.replaceChildren();
      const title = document.createElement('p'); title.textContent = `${data.date} · UTC`; result.append(title);
      const metrics = document.createElement('div'); metrics.className = 'metrics';
      for (const [key,label] of [['total_checks','کل بررسی ها'],['successful_checks','موفق'],['failed_checks','ناموفق']]) {
        const item = document.createElement('div'), value = document.createElement('strong'), caption = document.createElement('span');
        value.textContent = data[key].toLocaleString('fa-IR'); caption.textContent = label; item.append(value,caption); metrics.append(item);
      }
      result.append(metrics);
      if (!data.total_checks) { const empty = document.createElement('p'); empty.textContent = 'در این روز بر اساس UTC هیچ بررسی انجام نشده است.'; result.append(empty); }
      else {
        const bar = document.createElement('div'); bar.className = 'bar'; bar.setAttribute('role','img');
        bar.setAttribute('aria-label',`${data.successful_checks.toLocaleString('fa-IR')} بررسی موفق و ${data.failed_checks.toLocaleString('fa-IR')} بررسی ناموفق`);
        for (const [key,cls] of [['successful_checks','success'],['failed_checks','failure']]) { const segment = document.createElement('span'); segment.className = cls; segment.style.width = `${100*data[key]/data.total_checks}%`; bar.append(segment); }
        result.append(bar);
      }
      notice('آمار دریافت شد.');
    } catch (error) { $('#stats-result').textContent = 'آمار دریافت نشد. دوباره تلاش کنید.'; throw error; }
  });
};
$('#alerts').onsubmit = event => {
  event.preventDefault(); const form = event.currentTarget;
  $('#alerts-result').textContent = 'در حال دریافت هشدارها…';
  busy(form, async () => {
    try {
      const alerts = await api(`/urls/${form.elements.id.value}/alerts`);
      $('#alerts-result').replaceChildren();
      if (!alerts.length) $('#alerts-result').textContent = 'برای این سرویس هشداری ثبت نشده است.';
      for (const alert of alerts) {
        const item = document.createElement('div'); item.className = 'alert';
        item.textContent = `${new Date(alert.created_at).toLocaleString('fa-IR')} · ${alert.failure_count.toLocaleString('fa-IR')} خطای متوالی · آستانه خطا: ${alert.failure_threshold.toLocaleString('fa-IR')}`;
        $('#alerts-result').append(item);
      }
      notice('هشدارها دریافت شدند.');
    } catch (error) { $('#alerts-result').textContent = 'هشدارها دریافت نشدند. دوباره تلاش کنید.'; throw error; }
  });
};
showSession();
if (token) busy($('#refresh'), refresh);
