// Bind the existing polished UI to the FastAPI service after app.js initializes it.
(() => {
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  // Delegated tab handling keeps input switching reliable even if app.js initialization changes.
  const inputTabs = $('#inputTabs');
  const setInputMode = mode => {
    const selected = ['raw', 'voice', 'copy'].includes(mode) ? mode : 'raw';
    $$('#inputTabs .tab').forEach(tab => {
      const active = tab.dataset.input === selected;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-pressed', String(active));
    });
    $('#newsInput').style.display = selected === 'raw' ? '' : 'none';
    $('#voiceInput').style.display = selected === 'voice' ? 'block' : 'none';
    $('#copyInput').style.display = selected === 'copy' ? 'block' : 'none';
  };
  inputTabs?.addEventListener('click', event => {
    const tab = event.target.closest('.tab[data-input]');
    if (tab && inputTabs.contains(tab)) setInputMode(tab.dataset.input);
  });
  setInputMode($('#inputTabs .tab.active')?.dataset.input || 'raw');
  let recording = false, recordedBlob = null;
  const escapeHtml = value => String(value).replace(/[&<>\"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '\"': '&quot;', "'": '&#39;' }[char]));
  const toast = message => { const el = $('#toast'); if (!el) return; el.textContent = message; el.classList.add('show'); setTimeout(() => el.classList.remove('show'), 2800); };
  const fa = n => String(n).replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
  const toneMap = { formal: 'official', warm: 'narrative', report: 'statistical' };
  const readDraft = () => { try { return JSON.parse(localStorage.getItem('ghalamyar-api-draft') || '{}'); } catch { return {}; } };
  const writeDraft = patch => localStorage.setItem('ghalamyar-api-draft', JSON.stringify({ ...readDraft(), ...patch }));
  const draft = readDraft();
  if (draft.raw) $('#newsInput').value = draft.raw;
  if (draft.broadcast) $('#savedPreview').innerText = draft.broadcast;
  $('#newsInput').addEventListener('input', e => writeDraft({ raw: e.target.value }));
  $('#savedPreview').addEventListener('input', e => writeDraft({ broadcast: e.currentTarget.innerText }));

  $('#generateBtn').onclick = async () => {
    const raw = $('#newsInput').value.trim() || $('#copyInput textarea').value.trim();
    if (!raw) return toast('متن خام یا متن پیاده‌شده را وارد کنید');
    const tone = toneMap[$('input[name="tone"]:checked').value] || 'custom';
    const customPrompt = $('#customPrompt').value.trim();
    const channelTitle = $('#channels .channel-select .channel-info b')?.textContent || 'کانال مسجد';
    const target = $('#newsOutput'), button = $('#generateBtn');
    target.innerHTML = '<div class="thinking" aria-label="در حال آماده‌سازی خبر"></div>'; button.disabled = true;
    try {
      const text = await GhalamYarAPI.rewrite({ raw_text: raw, tone, custom_prompt: customPrompt, channel_context: { title: channelTitle, audience: 'مخاطبان مسجد و اهالی محله' } }, full => { target.textContent = full; });
      target.textContent = text; writeDraft({ generated: text, raw, customPrompt }); window.dispatchEvent(new CustomEvent('ghalamyar:news-ready', { detail: { text } }));
    } catch (error) { target.textContent = ''; toast('تولید خبر ناموفق بود: ' + error.message); }
    finally { button.disabled = false; }
  };

  $('#recordBtn').onclick = async () => {
    if (!navigator.mediaDevices?.getUserMedia) return toast('ضبط صدا در این مرورگر در دسترس نیست');
    if (!recording) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true }), chunks = [];
        const recorder = new MediaRecorder(stream); recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
        recorder.onstop = () => { recordedBlob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }); stream.getTracks().forEach(t => t.stop()); toast('ضبط پایان یافت؛ برای تبدیل، دکمه تبدیل صدا به متن را بزنید'); };
        recorder.start(); window.currentRecorder = recorder; recording = true; $('#recordBtn').textContent = '⏹ توقف ضبط'; toast('ضبط صدا آغاز شد');
      } catch { toast('دسترسی میکروفون داده نشد'); }
    } else { window.currentRecorder?.stop(); recording = false; $('#recordBtn').textContent = '🎙 شروع ضبط صدا'; }
  };
  $('#transcribeBtn').onclick = async () => {
    const file = $('#audioFile').files[0] || (recordedBlob && new File([recordedBlob], 'recording.webm', { type: recordedBlob.type }));
    if (!file) return toast('ابتدا یک فایل صوتی انتخاب یا ضبط کنید');
    const button = $('#transcribeBtn'); button.disabled = true; button.textContent = 'در حال تبدیل گفتار…';
    try { const text = await GhalamYarAPI.transcribe(file); $('#newsInput').value = text; writeDraft({ raw: text }); $('#inputTabs .tab').forEach(tab => tab.classList.toggle('active', tab.dataset.input === 'raw')); $('#voiceInput').style.display = 'none'; $('#copyInput').style.display = 'none'; $('#newsInput').style.display = ''; toast('متن پیاده‌شده به ورودی خبر منتقل شد'); }
    catch (error) { toast('تبدیل گفتار ناموفق بود: ' + error.message); }
    finally { button.disabled = false; button.textContent = 'تبدیل صدا به متن'; }
  };

  let sending = false;
  $('#sendBtn').onclick = async () => {
    if (sending) return; const selected = [...document.querySelectorAll('#broadcastChannels [data-bselect]')].filter(el => el.classList.contains('on')).map(el => Number(el.dataset.bselect));
    if (!selected.length) return toast('ابتدا دست‌کم یک کانال را انتخاب کنید');
    const all = [ ...document.querySelectorAll('#broadcastChannels .channel-info b') ].map(el => el.textContent);
    // Destination IDs are entered in Settings and synced to the API.
    const channelIds = JSON.parse(localStorage.getItem('ghalamyar-channel-ids') || '{}'); const missing = selected.filter(index => !channelIds[index]); if (missing.length) return toast('شناسه واقعی کانال‌ها را در تنظیمات وارد و ذخیره کنید'); const ids = selected.map(index => channelIds[index]);
    const content = $('#savedPreview').innerText.trim(); if (!content) return toast('متن پیامی برای ارسال وارد کنید'); sending = true; const button = $('#sendBtn'); button.disabled = true; button.textContent = 'در حال اتصال به ایتا…'; $('#sendStatus').style.display = '';
    $('#sendStages').innerHTML = selected.map((index, n) => '<div class="stage-row" data-stage="' + n + '"><span class="stage-mark"><i data-lucide="check"></i></span><span>' + all[index] + '</span></div>').join(''); if (window.lucide) lucide.createIcons({ root: $('#sendStages') });
    $('#progressFill').style.width = '0%'; $('#pct').textContent = '۰٪';
    try {
      const payload = { channel_ids: ids, content, anti_flood_delay: 2, mode: document.querySelector('[data-mode].active')?.dataset.mode || 'clean' };
      const onProgress = (item, event) => {
        if (event === 'done') return; const row = $('[data-stage="' + (item.index - 1) + '"]');
        if (item.status === 'sending') { $('#sendLabel').textContent = 'در حال ارسال به: ' + item.channel_id + ' [' + fa(item.index) + ' از ' + fa(item.total) + ']…'; row?.classList.add('pending'); }
        else { row?.classList.remove('pending'); row?.classList.toggle('complete', item.status === 'sent'); row?.classList.toggle('failed', item.status === 'failed'); if (item.error && row) row.title = item.error; const percent = Math.round(item.index / item.total * 100); $('#pct').textContent = fa(percent) + '٪'; $('#ring').style.setProperty('--progress', percent + '%'); $('#progressFill').style.width = percent + '%'; }
      };
      const result = window.ghalamyarPendingMediaFile ? await GhalamYarAPI.broadcastMedia(payload, window.ghalamyarPendingMediaFile, onProgress) : await GhalamYarAPI.broadcast(payload, onProgress);
      if (result.status === 'completed') { window.ghalamyarPendingMediaFile = null; $('#sendLabel').textContent = 'ارسال واقعی به ' + fa(result.total) + ' کانال تکمیل شد'; $('#celebrateText').textContent = fa(result.total) + ' کانال پاسخ موفق ایتا دادند.'; $('#celebrateModal').classList.add('show'); if (window.lucide) lucide.createIcons({ root: $('#celebrateModal') }); toast('ارسال به ایتا تکمیل شد'); }
      else { $('#sendLabel').textContent = 'ارسال پایان یافت؛ ' + fa(result.completed) + ' از ' + fa(result.total) + ' موفق'; toast('برخی ارسال‌ها ناموفق بودند؛ وضعیت هر کانال نمایش داده شده است'); }
    } catch (error) { $('#sendLabel').textContent = 'ارسال انجام نشد'; toast('ارسال ایتا ناموفق بود: ' + error.message); }
    finally { button.textContent = 'ارسال دوباره'; button.disabled = false; sending = false; }
  };



  $('#attachImage').onclick = async () => {
    const canvas = $('#finalCanvas');
    if (!canvas?.width || !canvas?.height) return toast('ابتدا تصویر را پردازش کنید');
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob) return toast('ساخت فایل تصویر ناموفق بود');
    window.ghalamyarPendingMediaFile = new File([blob], 'ghalamyar-report.png', { type: 'image/png' });
    $('[data-go="broadcast"].navitem')?.click();
    toast('تصویر نهایی برای ارسال پیوست شد');
  };
  // Channel handles/IDs are private account configuration and stay in this browser profile.
  const settings = $('#settings');
  const channelCard = document.createElement('div'); channelCard.className = 'card'; channelCard.innerHTML = '<p class="hlabel">شناسه کانال‌های ایتا</p><p style="font-size:10px;color:var(--muted)">@نام‌کانال یا شناسه عددی‌ای را وارد کنید که ربات در آن دسترسی ارسال دارد.</p><div id="eitaaChannelIds" style="display:grid;gap:8px"></div><button class="pill active" id="saveChannelIds" style="margin-top:10px">ذخیره شناسه‌ها و همگام‌سازی</button>';
  settings.insertBefore(channelCard, $('#installBtn'));
  const titles = [...document.querySelectorAll('#broadcastChannels .channel-info b')].map(el => el.textContent);
  const savedIds = JSON.parse(localStorage.getItem('ghalamyar-channel-ids') || '{}');
  $('#eitaaChannelIds').innerHTML = titles.map((title, index) => '<label style="font-size:10px">' + escapeHtml(title) + '<input class="field" data-eitaa-id="' + index + '" placeholder="@channel یا شناسه عددی" value="' + escapeHtml(savedIds[index] || '') + '" dir="ltr" style="margin-top:4px"></label>').join('');
  $('#saveChannelIds').onclick = async () => {
    const ids = {}; $$('[data-eitaa-id]').forEach(input => { if (input.value.trim()) ids[input.dataset.eitaaId] = input.value.trim(); });
    localStorage.setItem('ghalamyar-channel-ids', JSON.stringify(ids));
    try { await GhalamYarAPI.syncChannels(titles.map((title, index) => ({ id: ids[index] || 'unconfigured-' + index, title, folder: '', audience: '', tone: 'narrative', metadata: { configured: Boolean(ids[index]) } }))); toast('شناسه‌ها ذخیره و کانال‌ها همگام شدند'); }
    catch (error) { toast('شناسه‌ها در دستگاه ذخیره شد؛ همگام‌سازی سرور ناموفق بود: ' + error.message); }
  };
  const oldAddTask = $('#addTask').onclick;
  $('#addTask').onclick = async () => { const title = $('#taskInput').value.trim(); if (!title) return oldAddTask?.(); try { const asciiTitle = title.replace(/[۰-۹]/g, digit => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit))); const match = asciiTitle.match(/([0-2]?\d):([0-5]\d)/); let due_at; if (match && Number(match[1]) < 24) { const date = new Date(); date.setHours(Number(match[1]), Number(match[2]), 0, 0); due_at = date.toISOString(); } await GhalamYarAPI.createTask({ title, due_at, dispatch: 'none' }); oldAddTask?.(); } catch (error) { toast('ذخیره روی سرور ناموفق بود: ' + error.message); } };
})();
