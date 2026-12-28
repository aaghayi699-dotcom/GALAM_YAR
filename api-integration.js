// Bind the existing polished UI to the FastAPI service after app.js initializes it.
(() => {
  const $ = (s) => document.querySelector(s),
    $$ = (s) => [...document.querySelectorAll(s)];
  // Delegated tab handling keeps input switching reliable even if app.js initialization changes.
  const inputTabs = $("#inputTabs");
  const setInputMode = (mode) => {
    const selected = ["raw", "voice", "copy"].includes(mode) ? mode : "raw";
    $$("#inputTabs .tab").forEach((tab) => {
      const active = tab.dataset.input === selected;
      tab.classList.toggle("active", active);
      tab.setAttribute("aria-pressed", String(active));
    });
    $("#newsInput").style.display = selected === "raw" ? "" : "none";
    $("#voiceInput").style.display = selected === "voice" ? "block" : "none";
    $("#copyInput").style.display = selected === "copy" ? "block" : "none";
  };
  inputTabs?.addEventListener("click", (event) => {
    const tab = event.target.closest(".tab[data-input]");
    if (tab && inputTabs.contains(tab)) setInputMode(tab.dataset.input);
  });
  setInputMode($("#inputTabs .tab.active")?.dataset.input || "raw");
  let recording = false,
    recordedBlob = null;
  const escapeHtml = (value) =>
    String(value).replace(
      /[&<>\"']/g,
      (char) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '\"': "&quot;",
          "'": "&#39;",
        })[char],
    );
  const toast = (message) => {
    const el = $("#toast");
    if (!el) return;
    el.textContent = message;
    el.classList.add("show");
    setTimeout(() => el.classList.remove("show"), 2800);
  };
  const fa = (n) => String(n).replace(/[0-9]/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[d]);
  const toneMap = {
    formal: "official",
    warm: "narrative",
    report: "statistical",
  };
  const readDraft = () => {
    try {
      return JSON.parse(localStorage.getItem("ghalamyar-api-draft") || "{}");
    } catch {
      return {};
    }
  };
  const writeDraft = (patch) =>
    localStorage.setItem(
      "ghalamyar-api-draft",
      JSON.stringify({ ...readDraft(), ...patch }),
    );
  const draft = readDraft();
  if (draft.raw) $("#newsInput").value = draft.raw;
  if (draft.broadcast) $("#savedPreview").innerText = draft.broadcast;
  $("#newsInput").addEventListener("input", (e) =>
    writeDraft({ raw: e.target.value }),
  );
  $("#savedPreview").addEventListener("input", (e) =>
    writeDraft({ broadcast: e.currentTarget.innerText }),
  );

  $("#generateBtn").onclick = async () => {
    const raw =
      $("#newsInput").value.trim() || $("#copyInput textarea").value.trim();
    if (!raw) return toast("متن خام یا متن پیاده‌شده را وارد کنید");
    const configuredChannels = window.GhalamYarUI?.getChannels() || [];
    const channelId = $("#newsChannelSelect")?.value;
    const channel =
      configuredChannels.find((item) => item.id === channelId) || null;
    const tone =
      channel?.tone &&
      ["official", "narrative", "statistical", "custom"].includes(channel.tone)
        ? channel.tone
        : toneMap[$('input[name="tone"]:checked').value] || "custom";
    const customPrompt = $("#customPrompt").value.trim();
    const channelContext = channel
      ? {
          id: channel.id,
          title: channel.title,
          tone: channel.tone,
          audience: channel.audience,
          style_summary: channel.metadata?.style_summary || "",
          recent_posts: (channel.metadata?.recent_posts || []).slice(0, 5),
        }
      : null;
    const target = $("#newsOutput"),
      button = $("#generateBtn");
    target.innerHTML =
      '<div class="thinking" aria-label="در حال آماده‌سازی خبر"></div>';
    button.disabled = true;
    try {
      const text = await GhalamYarAPI.rewrite(
        {
          raw_text: raw,
          tone,
          custom_prompt: customPrompt,
          channel_context: channelContext,
        },
        (full) => {
          target.textContent = full;
        },
      );
      target.textContent = text;
      writeDraft({ generated: text, raw, customPrompt });
      window.dispatchEvent(
        new CustomEvent("ghalamyar:news-ready", { detail: { text } }),
      );
    } catch (error) {
      target.textContent = "";
      toast("تولید خبر ناموفق بود: " + error.message);
    } finally {
      button.disabled = false;
    }
  };

  $("#recordBtn").onclick = async () => {
    if (!navigator.mediaDevices?.getUserMedia)
      return toast("ضبط صدا در این مرورگر در دسترس نیست");
    if (!recording) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
            audio: true,
          }),
          chunks = [];
        const recorder = new MediaRecorder(stream);
        recorder.ondataavailable = (e) => {
          if (e.data.size) chunks.push(e.data);
        };
        recorder.onstop = () => {
          recordedBlob = new Blob(chunks, {
            type: recorder.mimeType || "audio/webm",
          });
          stream.getTracks().forEach((t) => t.stop());
          toast("ضبط پایان یافت؛ برای تبدیل، دکمه تبدیل صدا به متن را بزنید");
        };
        recorder.start();
        window.currentRecorder = recorder;
        recording = true;
        $("#recordBtn").textContent = "⏹ توقف ضبط";
        toast("ضبط صدا آغاز شد");
      } catch {
        toast("دسترسی میکروفون داده نشد");
      }
    } else {
      window.currentRecorder?.stop();
      recording = false;
      $("#recordBtn").textContent = "🎙 شروع ضبط صدا";
    }
  };
  $("#transcribeBtn").onclick = async () => {
    const file =
      $("#audioFile").files[0] ||
      (recordedBlob &&
        new File([recordedBlob], "recording.webm", {
          type: recordedBlob.type,
        }));
    if (!file) return toast("ابتدا یک فایل صوتی انتخاب یا ضبط کنید");
    const button = $("#transcribeBtn");
    button.disabled = true;
    button.textContent = "در حال تبدیل گفتار…";
    try {
      const text = await GhalamYarAPI.transcribe(file);
      $("#newsInput").value = text;
      writeDraft({ raw: text });
      $("#inputTabs .tab").forEach((tab) =>
        tab.classList.toggle("active", tab.dataset.input === "raw"),
      );
      $("#voiceInput").style.display = "none";
      $("#copyInput").style.display = "none";
      $("#newsInput").style.display = "";
      toast("متن پیاده‌شده به ورودی خبر منتقل شد");
    } catch (error) {
      toast("تبدیل گفتار ناموفق بود: " + error.message);
    } finally {
      button.disabled = false;
      button.textContent = "تبدیل صدا به متن";
    }
  };

  const mediaInput = $('#broadcastMedia');
  const setMedia = file => {
    window.ghalamyarPendingMediaFile = file;
    $('#mediaStatus').textContent = file?.name || '';
    $('#clearMedia').hidden = !file;
    if (!file) mediaInput.value = '';
  };
  mediaInput.onchange = () => setMedia(mediaInput.files[0] || null);
  $('#clearMedia').onclick = () => setMedia(null);
  const selectedChannelIndices = () => Array.from(
    document.querySelectorAll('#broadcastChannels [data-bselect].on'),
    el => Number(el.dataset.bselect),
  );
  function renderForwardDestinations() {
    const channels = window.GhalamYarUI?.getChannels() || [];
    const list = $('#forwardDestinationList');
    list.replaceChildren();
    const selected = selectedChannelIndices().map(index => channels[index])
      .filter(channel => channel?.platform === 'eitaa');
    for (const channel of selected) {
      const row = document.createElement('li');
      const handle = channel.metadata?.handle || channel.id.replace(/^eitaa:/, '');
      row.textContent = /^[A-Za-z][A-Za-z0-9_]{3,63}$/.test(handle)
        ? `${channel.title} (@${handle})` : channel.title;
      list.append(row);
    }
    if (!selected.length) {
      const row = document.createElement('li');
      row.textContent = 'هنوز کانالی از ایتا انتخاب نشده است.';
      list.append(row);
    }
  }
  const forwardDestinations = $('#forwardDestinations');
  forwardDestinations.addEventListener('toggle', () => {
    if (forwardDestinations.open) renderForwardDestinations();
  });
  new MutationObserver(() => {
    if (forwardDestinations.open) renderForwardDestinations();
  }).observe($('#broadcastChannels'), {
    childList: true, subtree: true, attributes: true, attributeFilter: ['class'],
  });

  let sending = false;
  $("#sendBtn").onclick = async () => {
    if (sending) return;
    const selected = selectedChannelIndices();
    if (!selected.length) return toast("ابتدا دست‌کم یک کانال را انتخاب کنید");
    const configuredChannels = window.GhalamYarUI?.getChannels() || [];
    const all = configuredChannels.map((channel) => channel.title);
    const targets = selected
      .map((index) => configuredChannels[index])
      .filter(Boolean);
    if (targets.some((channel) => channel.platform !== "eitaa"))
      return toast(
        "ارسال مستقیم در نسخهٔ فعلی فقط برای کانال‌های ایتا فعال است",
      );
    const channelIds = readChannelIds();
    const ids = targets.map(
      (channel) =>
        channelIds[channel.id] ||
        channel.metadata?.eitaa_chat_id ||
        channel.id.replace(/^eitaa:/, ""),
    );
    if (ids.some((id) => !id || id.startsWith("eitaa:")))
      return toast("شناسهٔ واقعی هر کانال را در تنظیمات بررسی و ذخیره کنید");
    const content = $("#savedPreview").innerText.trim();
    if (!content && !window.ghalamyarPendingMediaFile) return toast("متن یا رسانه‌ای انتخاب کنید");
    sending = true;
    const button = $("#sendBtn");
    button.disabled = true;
    button.textContent = "در حال اتصال به ایتا…";
    $("#sendStatus").style.display = "";
    $("#sendStages").innerHTML = selected
      .map(
        (index, n) =>
          '<div class="stage-row" data-stage="' +
          n +
          '"><span class="stage-mark"><i data-lucide="check"></i></span><span>' +
          escapeHtml(all[index]) +
          "</span></div>",
      )
      .join("");
    if (window.lucide) lucide.createIcons({ root: $("#sendStages") });
    $("#progressFill").style.width = "0%";
    $("#pct").textContent = "۰٪";
    try {
      const payload = {
        channel_ids: ids,
        content,
        anti_flood_delay: 2,
        mode: 'clean',
      };
      const onProgress = (item, event) => {
        if (event === "done") return;
        const row = $('[data-stage="' + (item.index - 1) + '"]');
        if (item.status === "sending") {
          $("#sendLabel").textContent =
            "در حال ارسال به: " +
            item.channel_id +
            " [" +
            fa(item.index) +
            " از " +
            fa(item.total) +
            "]…";
          row?.classList.add("pending");
        } else {
          row?.classList.remove("pending");
          row?.classList.toggle("complete", item.status === "sent");
          row?.classList.toggle("failed", item.status === "failed");
          if (item.error && row) row.title = item.error;
          const percent = Math.round((item.index / item.total) * 100);
          $("#pct").textContent = fa(percent) + "٪";
          $("#ring").style.setProperty("--progress", percent + "%");
          $("#progressFill").style.width = percent + "%";
        }
      };
      const result = window.ghalamyarPendingMediaFile
        ? await GhalamYarAPI.broadcastMedia(
            payload,
            window.ghalamyarPendingMediaFile,
            onProgress,
          )
        : await GhalamYarAPI.broadcast(payload, onProgress);
      if (result.status === "completed") {
        setMedia(null);
        $("#sendLabel").textContent =
          "ارسال واقعی به " + fa(result.total) + " کانال تکمیل شد";
        $("#celebrateText").textContent =
          fa(result.total) + " کانال پاسخ موفق ایتا دادند.";
        $("#celebrateModal").classList.add("show");
        if (window.lucide) lucide.createIcons({ root: $("#celebrateModal") });
        toast("ارسال به ایتا تکمیل شد");
      } else {
        $("#sendLabel").textContent =
          "ارسال پایان یافت؛ " +
          fa(result.completed) +
          " از " +
          fa(result.total) +
          " موفق";
        toast("برخی ارسال‌ها ناموفق بودند؛ وضعیت هر کانال نمایش داده شده است");
      }
    } catch (error) {
      $("#sendLabel").textContent = "ارسال انجام نشد";
      toast("ارسال ایتا ناموفق بود: " + error.message);
    } finally {
      button.textContent = "ارسال دوباره";
      button.disabled = false;
      sending = false;
    }
  };

  $("#attachImage").onclick = async () => {
    const canvas = $("#finalCanvas");
    if (!canvas?.width || !canvas?.height)
      return toast("ابتدا تصویر را پردازش کنید");
    const blob = await new Promise((resolve) =>
      canvas.toBlob(resolve, "image/png"),
    );
    if (!blob) return toast("ساخت فایل تصویر ناموفق بود");
    mediaInput.value = '';
    setMedia(new File([blob], "ghalamyar-report.png", { type: "image/png" }));
    $('[data-go="broadcast"].navitem')?.click();
    toast("تصویر نهایی برای ارسال پیوست شد");
  };
  // Public channel analysis plus local Eitaa bot destination IDs.
  const settings = $("#settings");
  const channelCard = document.createElement("section");
  channelCard.className = "card channel-manager";
  channelCard.innerHTML = `
    <p class="hlabel"><i data-lucide="scan-search"></i> افزودن کانال عمومی</p>
    <p class="channel-help">پیوند عمومی یا شناسهٔ کانال ایتا، تلگرام یا بله را وارد کنید. تحلیل فقط از اطلاعات عمومی استفاده می‌کند.</p>
    <div class="channel-analyze-row">
      <select class="field" id="channelPlatform" aria-label="پیام‌رسان" style="max-width:120px">
        <option value="eitaa">ایتا</option><option value="telegram">تلگرام</option><option value="bale">بله</option>
      </select>
      <input class="field" id="channelLinkInput" placeholder="https://eitaa.com/channel یا @شناسه" dir="auto" autocomplete="url">
    </div>
    <label for="channelManualTitle">عنوان کانال (اختیاری)</label>
    <input class="field" id="channelManualTitle" maxlength="160">
    <label for="channelSamples">نمونهٔ دستی پست‌ها (یک خط خالی بین پست‌ها)</label>
    <textarea class="field" id="channelSamples" rows="3"></textarea>
    <button class="primarybtn" id="analyzeChannelBtn" type="button"><i data-lucide="scan-search"></i> تحلیل و افزودن کانال</button>
    <p id="channelAnalysisStatus" class="channel-help" role="status" aria-live="polite"></p>
    <div id="channelSettingsList"></div>
    <p class="hlabel" style="margin-top:15px">شناسهٔ مقصد ارسال با ربات ایتا</p>
    <p class="channel-help">ارسال فعلی فقط با ربات ایتا انجام می‌شود. شناسه‌های این بخش فقط در همین مرورگر ذخیره می‌شوند.</p>
    <div id="eitaaChannelIds" style="display:grid;gap:8px"></div>
    <button class="pill active" id="saveChannelIds" type="button" style="margin-top:10px">ذخیرهٔ شناسه‌های ارسال</button>`;
  settings.insertBefore(channelCard, $("#installBtn"));
  if (window.lucide) lucide.createIcons({ root: channelCard });

  const readChannelIds = () => {
    try {
      return JSON.parse(localStorage.getItem("ghalamyar-channel-ids") || "{}");
    } catch {
      return {};
    }
  };
  function renderChannelSettings() {
    const channels = window.GhalamYarUI?.getChannels() || [];
    const savedIds = readChannelIds();
    $("#channelSettingsList").innerHTML = channels.length
      ? '<div class="channel-help" style="margin:12px 0 6px">کانال‌های ذخیره‌شده: ' +
        fa(channels.length) +
        "</div>" +
        channels
          .map((channel) => {
            const memberCount = channel.metadata?.member_count;
            const members =
              memberCount == null
                ? "آمار اعضا در دسترس نیست"
                : fa(memberCount) + " عضو";
            return (
              '<div class="channel-config-row"><div class="channel-config-copy"><b>' +
              escapeHtml(channel.title) +
              "</b><small>" +
              escapeHtml(
                channel.metadata?.style_summary ||
                  "سبک نوشتاری آمادهٔ استفاده در بازنویسی",
              ) +
              '</small></div><span class="badge channel-member-count">' +
              members +
              '</span><button class="iconbtn channel-refresh" type="button" data-refresh-channel="' +
              escapeHtml(channel.id) +
              '" aria-label="بروزرسانی وضعیت کانال"><i data-lucide="refresh-cw"></i></button></div>'
            );
          })
          .join("")
      : '<div class="channel-help" style="margin-top:10px">هنوز کانالی ثبت نشده است؛ برای شروع لینک کانال را وارد کنید.</div>';
    const eitaaChannels = channels.filter(
      (channel) => channel.platform === "eitaa",
    );
    $("#eitaaChannelIds").innerHTML = eitaaChannels.length
      ? eitaaChannels
          .map((channel, index) => {
            const defaultId =
              channel.metadata?.eitaa_chat_id ||
              channel.id.replace(/^eitaa:/, "");
            const value = savedIds[channel.id] || savedIds[index] || defaultId;
            return (
              '<label class="channel-id-label">' +
              escapeHtml(channel.title) +
              '<input class="field" data-eitaa-id="' +
              escapeHtml(channel.id) +
              '" placeholder="@channel یا شناسه عددی" value="' +
              escapeHtml(value) +
              '" dir="ltr" style="margin-top:4px"></label>'
            );
          })
          .join("")
      : '<div class="channel-help">برای تنظیم مقصد ارسال، ابتدا یک کانال ایتا اضافه کنید.</div>';
    renderNewsChannelOptions();
  }
  function renderNewsChannelOptions() {
    const select = $("#newsChannelSelect");
    if (!select) return;
    const channels = window.GhalamYarUI?.getChannels() || [];
    const previous = select.value;
    select.innerHTML =
      '<option value="">بدون کانال اختصاصی</option>' +
      channels
        .map(
          (channel) =>
            '<option value="' +
            escapeHtml(channel.id) +
            '">' +
            escapeHtml(channel.title) +
            "</option>",
        )
        .join("");
    const selectedChannel =
      channels.find((channel) => channel.id === previous) ||
      window.GhalamYarUI?.getSelectedChannels()?.[0];
    if (selectedChannel) select.value = selectedChannel.id;
  }
  window.addEventListener("ghalamyar:channels-updated", renderChannelSettings);
  window.addEventListener(
    "ghalamyar:selection-changed",
    renderNewsChannelOptions,
  );
  async function refreshChannel(channelId, button) {
    const channel = (window.GhalamYarUI?.getChannels() || []).find(
      (item) => item.id === channelId,
    );
    if (!channel || button?.disabled) return;
    const hosts = { eitaa: "eitaa.com", telegram: "t.me", bale: "ble.ir" };
    const handle =
      channel.metadata?.handle ||
      channel.id.replace(/^(eitaa|telegram|bale):/, "");
    const url =
      channel.metadata?.public_url ||
      `https://${hosts[channel.platform] || hosts.eitaa}/${handle}`;
    const original = button?.innerHTML;
    if (button) {
      button.disabled = true;
      button.setAttribute("aria-busy", "true");
      button.innerHTML = '<i data-lucide="loader-circle"></i>';
      if (window.lucide) lucide.createIcons({ root: button });
    }
    $("#channelAnalysisStatus").textContent =
      `در حال به‌روزرسانی وضعیت «${channel.title}»…`;
    try {
      const result = await GhalamYarAPI.analyzeChannel(url);
      const channels = await GhalamYarAPI.getChannels();
      window.GhalamYarUI?.setChannels(channels);
      renderChannelSettings();
      const count = result.channel?.metadata?.member_count;
      const countWasScraped =
        result.channel?.metadata?.scrape_status !== "restricted_or_unavailable";
      $("#channelAnalysisStatus").textContent =
        count == null
          ? "اطلاعات سبک کانال به‌روز شد؛ شمار اعضا در صفحهٔ عمومی این کانال در دسترس نبود."
          : countWasScraped
            ? `وضعیت «${result.channel.title}» به‌روز شد؛ ${fa(count)} عضو ثبت شد.`
            : `اطلاعات عمومی موقتاً در دسترس نبود؛ آخرین آمار ثبت‌شدهٔ ${fa(count)} عضو حفظ شد.`;
      toast(
        count == null
          ? "اطلاعات کانال به‌روز شد"
          : countWasScraped
            ? `آمار کانال به‌روز شد؛ ${fa(count)} عضو`
            : "آخرین آمار کانال حفظ شد",
      );
    } catch (error) {
      $("#channelAnalysisStatus").textContent =
        `به‌روزرسانی «${channel.title}» انجام نشد.`;
      toast("به‌روزرسانی کانال ناموفق بود: " + error.message);
    } finally {
      if (button?.isConnected) {
        button.disabled = false;
        button.removeAttribute("aria-busy");
        button.innerHTML = original;
        if (window.lucide) lucide.createIcons({ root: button });
      }
    }
  }
  document.addEventListener("click", (event) => {
    const button = event.target.closest("[data-refresh-channel]");
    if (!button) return;
    event.preventDefault();
    event.stopPropagation();
    refreshChannel(button.dataset.refreshChannel, button);
  });
  $("#newsChannelSelect").addEventListener("change", () => {
    const channel = (window.GhalamYarUI?.getChannels() || []).find(
      (item) => item.id === $("#newsChannelSelect").value,
    );
    if (!channel) return;
    const preset =
      channel.tone === "official"
        ? "formal"
        : channel.tone === "statistical"
          ? "report"
          : "warm";
    const radio = $('input[name="tone"][value="' + preset + '"]');
    if (radio) radio.checked = true;
  });
  $("#analyzeChannelBtn").onclick = async () => {
    let value = $("#channelLinkInput").value.trim();
    if (!value) return toast("پیوند یا شناسهٔ کانال را وارد کنید");
    if (value.startsWith("@")) {
      const host = { eitaa: "eitaa.com", telegram: "t.me", bale: "ble.ir" }[
        $("#channelPlatform").value
      ];
      value = "https://" + host + "/" + value.slice(1);
    }
    const button = $("#analyzeChannelBtn");
    button.disabled = true;
    const originalButton = button.innerHTML;
    button.setAttribute("aria-busy", "true");
    button.innerHTML = '<i data-lucide="loader-circle"></i> در حال تحلیل…';
    if (window.lucide) lucide.createIcons({ root: button });
    $("#channelAnalysisStatus").textContent =
      "در حال بررسی اطلاعات عمومی کانال…";
    try {
      const samples = $('#channelSamples').value.trim().split(/\r?\n[\t ]*\r?\n/).map(p => p.trim()).filter(Boolean);
      const result = await GhalamYarAPI.analyzeChannel(value, samples, $('#channelManualTitle').value.trim());
      const channels = await GhalamYarAPI.getChannels();
      window.GhalamYarUI?.setChannels(channels, result.channel?.id);
      renderChannelSettings();
      $("#newsChannelSelect").value = result.channel?.id || "";
      const limited = result.channel?.metadata?.scrape_status !== "available";
      $("#channelAnalysisStatus").textContent = samples.length ? 'سبک کانال با نمونه‌های دستی ثبت شد.' : limited
        ? result.channel?.metadata?.scrape_status === "metadata_only"
          ? "کانال ذخیره شد؛ فقط معرفی عمومی آن در دسترس بود و سبک نوشتار با اطلاعات موجود برآورد شد."
          : "کانال ذخیره شد؛ محتوای عمومی آن در دسترس نبود و از برآورد پیش‌فرض سبک استفاده شد."
        : "پست‌های عمومی کانال بررسی و سبک نوشتاری آن برای بازنویسی ذخیره شد.";
      toast("کانال با موفقیت اضافه شد");
      $("#channelLinkInput").value = "";
      $('#channelManualTitle').value = '';
      $('#channelSamples').value = '';
    } catch (error) {
      $("#channelAnalysisStatus").textContent = "افزودن کانال انجام نشد.";
      toast("تحلیل کانال ناموفق بود: " + error.message);
    } finally {
      button.disabled = false;
      button.removeAttribute("aria-busy");
      button.innerHTML = originalButton;
      if (window.lucide) lucide.createIcons({ root: button });
    }
  };
  $("#channelLinkInput").addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      $("#analyzeChannelBtn").click();
    }
  });
  $("#saveChannelIds").onclick = () => {
    const ids = readChannelIds();
    $$("[data-eitaa-id]").forEach((input) => {
      if (input.value.trim()) ids[input.dataset.eitaaId] = input.value.trim();
      else delete ids[input.dataset.eitaaId];
    });
    localStorage.setItem("ghalamyar-channel-ids", JSON.stringify(ids));
    toast("شناسه‌های ارسال در همین دستگاه ذخیره شدند");
  };
  renderChannelSettings();
  GhalamYarAPI.health().then(result => {
    $('#apiStatus').textContent = result.ok ? 'سرور قلم‌یار در دسترس است.' : 'سرور آماده نیست.';
  }).catch(() => { $('#apiStatus').textContent = 'سرور قلم‌یار در دسترس نیست.'; });
  (async () => {
    try {
      const channels = await GhalamYarAPI.getChannels();
      window.GhalamYarUI?.setChannels(channels);
      renderChannelSettings();
    } catch (error) {
      $("#channelAnalysisStatus").textContent =
        "اتصال به سرور برقرار نشد؛ کانال‌ها بارگذاری نشدند.";
      console.warn("بارگذاری کانال‌های قلم‌یار ناموفق بود.", error);
    }
  })();
  const showTasks = async () => {
    const tasks = await GhalamYarAPI.getTasks();
    window.GhalamYarUI.setTasks(tasks.map(t => ({
      id: t.id, text: t.title, editable: t.dispatch === 'none',
      done: ['done', 'sent'].includes(t.status), call: Boolean(t.phone),
      time: t.due_at ? new Date(t.due_at).toLocaleString('fa-IR') : '',
    })));
  };
  const taskAction = async (button, action) => {
    if (button?.disabled) return;
    if (button) button.disabled = true;
    try {
      await action?.();
      await showTasks();
      $('#taskStatus').textContent = '';
    } catch (error) {
      $('#taskStatus').textContent = 'همگام‌سازی یادآورها ناموفق بود: ' + error.message;
    } finally {
      if (button) button.disabled = false;
    }
  };
  $('#taskList').addEventListener('click', e => {
    const button = e.target.closest('[data-done], [data-delete]');
    if (!button) return;
    taskAction(button, () => button.dataset.done
      ? GhalamYarAPI.updateTask(button.dataset.done, button.dataset.status)
      : GhalamYarAPI.deleteTask(button.dataset.delete));
  });
  $('.navitem[data-go="tasks"]').addEventListener('click', () => taskAction());
  $("#addTask").onclick = () => {
    const title = $("#taskInput").value.trim();
    if (!title) return toast('عنوان یادآور را وارد کنید');
    return taskAction($('#addTask'), async () => {
      const asciiTitle = title.replace(/[۰-۹]/g, (digit) =>
        String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)),
      );
      const match = asciiTitle.match(/([0-2]?\d):([0-5]\d)/);
      let due_at;
      if (match && Number(match[1]) < 24) {
        const date = new Date();
        date.setHours(Number(match[1]), Number(match[2]), 0, 0);
        due_at = date.toISOString();
      }
      await GhalamYarAPI.createTask({ title, due_at, dispatch: "none" });
      $('#taskInput').value = '';
    });
  };
})();
