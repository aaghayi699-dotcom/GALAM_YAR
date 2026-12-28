// GhalamYar: polished PWA shell. Live AI, voice, broadcast, and task handlers are bound in api-integration.js.
const $ = (s) => document.querySelector(s),
  $$ = (s) => [...document.querySelectorAll(s)],
  fa = (x) => String(x ?? "").replace(/[0-9]/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[d]),
  esc = (x) =>
    String(x ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
let channels = [];
const themes = [
  {
    id: "emerald",
    name: "سبز فیروزه‌ای و زیتونی مسجدی",
    colors: ["#147d68", "#82a770", "#bd9855"],
  },
  {
    id: "navy",
    name: "سرمه‌ای و کهربایی شاهانه",
    colors: ["#344d83", "#748cb9", "#d8a84e"],
  },
  {
    id: "crimson",
    name: "زرشکی و طلایی کانون",
    colors: ["#9a344b", "#c36d75", "#d4aa58"],
  },
  {
    id: "oled",
    name: "تم تیره شب / اولد",
    colors: ["#101614", "#43c69e", "#d6b65e"],
  },
];
const defaults = {
  theme: "emerald",
  folder: "همه",
  selected: [],
  selectedIds: [],
  tasks: [],
  taskFilter: "today",
  news: "",
  customPrompt: "",
  mode: "forward",
};
let state = {
    ...defaults,
    ...JSON.parse(localStorage.getItem("ghalamyar-state") || "{}"),
    tasks: [],
  },
  currentFolder = state.folder,
  taskFilter = state.taskFilter,
  image = null,
  canvasShareFile = null,
  streamTimer = null,
  recording = false;
function syncSelectedIds() {
  state.selectedIds = state.selected
    .map((i) => channels[i]?.id)
    .filter(Boolean);
  window.dispatchEvent(new CustomEvent("ghalamyar:selection-changed"));
}
function save() {
  state.folder = currentFolder;
  state.taskFilter = taskFilter;
  const { tasks, ...preferences } = state;
  localStorage.setItem("ghalamyar-state", JSON.stringify(preferences));
}
function toast(s) {
  let t = $("#toast");
  t.textContent = s;
  t.classList.add("show");
  setTimeout(() => t.classList.remove("show"), 2300);
}
function applyTheme() {
  document.body.dataset.theme = state.theme;
  document.querySelector('meta[name="theme-color"]').content = themes.find(
    (t) => t.id === state.theme,
  ).colors[0];
  save();
}
async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.append(area);
  area.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {}
  area.remove();
  return ok;
}
function shareText() {
  const text = $("#newsOutput")?.innerText?.trim() || "";
  return text || "گزارش تازه‌ای از قلم‌یار";
}
function shareImageFile() {
  const canvas = $("#finalCanvas");
  if (
    canvas &&
    canvas.width &&
    canvas.height &&
    $("#canvasResult").style.display !== "none" &&
    canvasShareFile
  )
    return canvasShareFile;
  return $("#imageFile")?.files?.[0] || null;
}
function openEitaa() {
  window.open("https://web.eitaa.com/", "_blank", "noopener,noreferrer");
}
async function sharePost(includeImage = true) {
  const text = shareText(),
    payload = { title: "گزارش قلم‌یار", text };
  if (includeImage) {
    try {
      const file = shareImageFile();
      if (file && navigator.canShare?.({ files: [file] }))
        payload.files = [file];
    } catch {}
  }
  if (typeof navigator.share === "function") {
    try {
      await navigator.share(payload);
      toast("پنجرهٔ اشتراک‌گذاری باز شد");
      return;
    } catch (error) {
      if (error?.name === "AbortError") return;
    }
  }
  openEitaa();
  const copied = await copyText(text);
  toast(
    copied
      ? "متن کپی شد! در حال هدایت به ایتا..."
      : "کپی خودکار انجام نشد؛ متن را کپی کنید و در ایتا بچسبانید",
  );
}
function icons(root = document) {
  if (window.lucide) lucide.createIcons({ root, attrs: { "stroke-width": 2 } });
}
function themeHTML() {
  return themes
    .map(
      (t) =>
        `<button class="theme-opt" data-theme-option="${t.id}" ${state.theme === t.id ? 'aria-current="true"' : ""}><span class="swatch">${t.colors.map((c) => `<i style="background:${c}"></i>`).join("")}</span><span style="flex:1;text-align:right">${t.name}</span><span class="icon-badge"><i data-lucide="${state.theme === t.id ? "check" : "palette"}"></i></span></button>`,
    )
    .join("");
}
function renderThemes() {
  $("#themeList").innerHTML = themeHTML();
  $("#modalThemes").innerHTML = themeHTML();
  icons($("#themeList"));
  icons($("#modalThemes"));
  $$("#themeList [data-theme-option],#modalThemes [data-theme-option]").forEach(
    (b) =>
      (b.onclick = (e) => {
        e.stopPropagation();
        if (!e.isTrusted) return;
        state.theme = b.dataset.themeOption;
        applyTheme();
        renderThemes();
        toast("تم جدید اعمال شد");
      }),
  );
}
function channelIcon(c) {
  return (
    { eitaa: "radio", telegram: "send", bale: "messages-square" }[c.platform] ||
    "radio"
  );
}
function renderFolders() {
  const folders = [
    "همه",
    ...new Set(
      channels
        .map((c) => c.folder)
        .filter((folder) => folder && folder !== "بدون پوشه"),
    ),
  ];
  const ic = { همه: "layers-3" };
  $("#folders").innerHTML = folders
    .map(
      (f) =>
        `<button class="pill folder-pill ${currentFolder === f ? "active" : ""}" data-folder="${esc(f)}"><i data-lucide="${ic[f] || "folder"}"></i>${f === "همه" ? "همه کانال‌ها" : esc(f)}</button>`,
    )
    .join("");
  icons($("#folders"));
  $$("[data-folder]").forEach(
    (b) =>
      (b.onclick = () => {
        currentFolder = b.dataset.folder;
        save();
        renderFolders();
        renderChannels();
      }),
  );
}
function visible() {
  return channels
    .map((c, i) => ({ ...c, i }))
    .filter((c) => currentFolder === "همه" || c.folder === currentFolder);
}
function renderChannels() {
  const list = visible();
  $("#channels").innerHTML = list.length
    ? list
        .map(
          (c) =>
            `<div class="card channel-select"><div class="check ${state.selected.includes(c.i) ? "on" : ""}" data-select="${c.i}">${state.selected.includes(c.i) ? "✓" : ""}</div><div class="avatar"><i data-lucide="${channelIcon(c)}"></i></div><div class="channel-info"><b>${esc(c.title)}</b><small>${c.members !== "" ? `${esc(c.members)} عضو` : "آمار اعضا در دسترس نیست"} · ${c.metadata?.admin ? "ادمین فعال" : "کانال عمومی"}</small><small class="channel-style-summary">${esc(c.metadata?.style_summary || "سبک نوشتاری هنوز تحلیل نشده است")}</small></div><span class="badge"><i data-lucide="radio"></i> ${esc(c.platform)}</span><button class="iconbtn channel-refresh" type="button" data-refresh-channel="${esc(c.id)}" aria-label="بروزرسانی وضعیت"><i data-lucide="refresh-cw"></i></button></div>`,
        )
        .join("")
    : '<div class="card channel-empty">هنوز کانالی ثبت نشده است؛ برای شروع لینک کانال را وارد کنید.</div>';
  icons($("#channels"));
  $$("[data-select]").forEach(
    (el) =>
      (el.onclick = () => {
        const i = Number(el.dataset.select);
        state.selected = state.selected.includes(i)
          ? state.selected.filter((x) => x !== i)
          : [...state.selected, i];
        syncSelectedIds();
        save();
        renderChannels();
        renderBroadcastChannels();
      }),
  );
  $("#selectionCount").textContent =
    `${fa(state.selected.filter((i) => visible().some((c) => c.i === i)).length)} کانال از ${fa(list.length)} کانال این پوشه انتخاب شده`;
}
function renderBroadcastChannels() {
  const root = $("#broadcastChannels");
  root.innerHTML = channels.length
    ? channels
        .map(
          (c, i) =>
            `<div class="card channel-select" style="padding:10px;margin-bottom:7px"><div class="check ${state.selected.includes(i) ? "on" : ""}" data-bselect="${i}">${state.selected.includes(i) ? "✓" : ""}</div><div class="avatar"><i data-lucide="${channelIcon(c)}"></i></div><div class="channel-info"><b>${esc(c.title)}</b><small>${c.members !== "" ? `${esc(c.members)} عضو` : "آمار اعضا در دسترس نیست"}</small><small class="channel-style-summary">${esc(c.metadata?.style_summary || "سبک نوشتاری هنوز تحلیل نشده است")}</small></div><span class="badge">${esc(c.platform)}</span><button class="iconbtn channel-refresh" type="button" data-refresh-channel="${esc(c.id)}" aria-label="بروزرسانی وضعیت"><i data-lucide="refresh-cw"></i></button></div>`,
        )
        .join("")
    : '<div class="card channel-empty">هنوز کانالی ثبت نشده است؛ برای شروع لینک کانال را وارد کنید.</div>';
  icons(root);
  $("#broadcastCount").textContent = `${fa(state.selected.length)} کانال`;
  $$("[data-bselect]").forEach(
    (el) =>
      (el.onclick = () => {
        const i = Number(el.dataset.bselect);
        state.selected = state.selected.includes(i)
          ? state.selected.filter((x) => x !== i)
          : [...state.selected, i];
        syncSelectedIds();
        save();
        renderChannels();
        renderBroadcastChannels();
      }),
  );
}
function chime() {
  try {
    let ctx = new AudioContext(),
      o = ctx.createOscillator(),
      g = ctx.createGain();
    o.frequency.value = 740;
    g.gain.value = 0.06;
    o.connect(g);
    g.connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.12);
  } catch {}
}
function renderTasks() {
  let ts = state.tasks,
    filtered = ts.filter((t) =>
      taskFilter === "calls"
        ? t.call
        : taskFilter === "done"
          ? t.done
          : !t.done,
    );
  $("#taskList").innerHTML = filtered.length
    ? filtered
        .map(
          (t) =>
            `<div class="card task ${t.done ? 'done' : ''}">${t.editable ? `<button type="button" class="check ${t.done ? 'on' : ''}" data-done="${esc(t.id)}" data-status="${t.done ? 'pending' : 'done'}" aria-label="تغییر وضعیت یادآور">${t.done ? '✓' : ''}</button>` : ''}<div class="tasktext">${esc(t.text)}<div class="tasktime"><i data-lucide="clock-3"></i> ${esc(t.time || 'بدون زمان')}</div></div>${t.editable ? `<button type="button" class="iconbtn" data-delete="${esc(t.id)}" aria-label="حذف یادآور"><i data-lucide="trash-2"></i></button>` : ''}</div>`,
        )
        .join("")
    : '<div class="card" style="font-size:11px;color:var(--muted);text-align:center">موردی در این فهرست نیست 🌿</div>';
  icons($("#taskList"));
  $("#openTasks").textContent =
    `${fa(ts.filter((t) => !t.done).length)} در انتظار`;
}
function go(id) {
  $$(".page").forEach((p) => p.classList.toggle("active", p.id === id));
  $$(".navitem").forEach((b) =>
    b.classList.toggle("active", b.dataset.go === id),
  );
  window.scrollTo({ top: 0, behavior: "smooth" });
  if (id === "tasks") renderTasks();
}
$$("[data-go]").forEach((b) => (b.onclick = () => go(b.dataset.go)));
$("#selectFolder").onclick = () => {
  let ids = visible().map((c) => c.i),
    all = ids.every((i) => state.selected.includes(i));
  state.selected = all
    ? state.selected.filter((i) => !ids.includes(i))
    : [...new Set([...state.selected, ...ids])];
  syncSelectedIds();
  save();
  renderChannels();
  renderBroadcastChannels();
};
$("#allChannels").onclick = () => {
  currentFolder = "همه";
  renderFolders();
  renderChannels();
  toast("همه کانال‌ها نمایش داده شدند");
};
$("#copyNews").onclick = async () =>
  toast(
    (await copyText(shareText()))
      ? "متن خبر کپی شد"
      : "کپی خودکار در این مرورگر در دسترس نیست",
  );
$("#shareNews").onclick = () => sharePost(true);
$("#shareStudio").onclick = () => sharePost(true);
$("#copyOpenEitaa").onclick = async () => {
  openEitaa();
  if (await copyText(shareText())) toast("متن کپی شد! در حال هدایت به ایتا...");
  else toast("کپی خودکار در این مرورگر در دسترس نیست");
};
$("#copyOpenEitaaStudio").onclick = $("#copyOpenEitaa").onclick;
$$("[data-mode]").forEach(
  (b) =>
    (b.onclick = () => {
      $$("[data-mode]").forEach((x) => x.classList.toggle("active", x === b));
      state.mode = b.dataset.mode;
      save();
    }),
);
$("#celebrateClose").onclick = () => {
  $("#celebrateModal").classList.remove("show");
  go("dashboard");
};
$("#celebrateModal").onclick = (e) => {
  if (e.target.id === "celebrateModal")
    e.currentTarget.classList.remove("show");
};
$("#imageFile").onchange = (e) => {
  let f = e.target.files[0];
  if (!f) return;
  let reader = new FileReader();
  reader.onload = () => {
    image = new Image();
    image.onload = () => {
      $("#drop").innerHTML = "";
      $("#drop").append(image);
      image.style.maxHeight = "210px";
      image.style.maxWidth = "100%";
    };
    image.src = reader.result;
  };
  reader.readAsDataURL(f);
};
$("#drop").ondragover = (e) => e.preventDefault();
$("#drop").ondrop = (e) => {
  e.preventDefault();
  let f = e.dataTransfer.files[0];
  if (f) {
    let dt = new DataTransfer();
    dt.items.add(f);
    $("#imageFile").files = dt.files;
    $("#imageFile").dispatchEvent(new Event("change"));
  }
};
$("#processImage").onclick = () => {
  if (!image) return toast("ابتدا یک تصویر انتخاب کنید");
  let c = $("#finalCanvas"),
    ctx = c.getContext("2d"),
    scale = Math.min(1, 1500 / image.width);
  c.width = Math.round(image.width * scale);
  c.height = Math.round(image.height * scale);
  ctx.drawImage(image, 0, 0, c.width, c.height);
  let h = Math.max(68, c.height * 0.13),
    pad = Math.max(18, c.width * 0.035),
    y = c.height - h,
    grad = ctx.createLinearGradient(0, y, 0, c.height);
  grad.addColorStop(0, "rgba(8,35,27,.1)");
  grad.addColorStop(1, "rgba(8,35,27,.88)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, y, c.width, h);
  let title = $("#watermarkTitle").value,
    date = $("#eventDate").value,
    right = $("#watermarkCorner").value.endsWith("r");
  ctx.fillStyle = "#fff";
  ctx.textBaseline = "middle";
  ctx.textAlign = right ? "right" : "left";
  ctx.font = `700 ${Math.max(15, c.width * 0.026)}px Vazirmatn,sans-serif`;
  ctx.fillText("✦ " + title, right ? c.width - pad : pad, c.height - h * 0.58);
  ctx.font = `500 ${Math.max(11, c.width * 0.017)}px Vazirmatn,sans-serif`;
  ctx.fillStyle = "#e4f1e8";
  ctx.fillText(
    "روایت خدمت · " + date,
    right ? c.width - pad : pad,
    c.height - h * 0.22,
  );
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.arc(
    right ? pad : c.width - pad,
    pad,
    Math.max(15, c.width * 0.025),
    0,
    Math.PI * 2,
  );
  ctx.fill();
  ctx.fillStyle = "#147d68";
  ctx.textAlign = "center";
  ctx.font = `700 ${Math.max(13, c.width * 0.025)}px Vazirmatn,sans-serif`;
  ctx.fillText("ق", right ? pad : c.width - pad, pad);
  $("#canvasResult").style.display = "";
  canvasShareFile = null;
  c.toBlob((blob) => {
    if (blob)
      canvasShareFile = new File([blob], "ghalamyar-watermarked.png", {
        type: "image/png",
      });
  }, "image/png");
  toast("نشان روی تصویر قرار گرفت");
};
$("#downloadImage").onclick = () => {
  let a = document.createElement("a");
  a.download = "ghalamyar-watermarked.png";
  a.href = $("#finalCanvas").toDataURL("image/png");
  a.click();
};
$("#attachImage").onclick = () => {
  go("broadcast");
  toast("تصویر آماده شد؛ فایل را به پیام پیوست کنید");
};
$("#addTask").onclick = () => {
  let text = $("#taskInput").value.trim();
  if (!text) return toast("متن کار را وارد کنید");
  let match = text.match(/(\d{1,2}[:٫]\d{2})/);
  state.tasks.unshift({
    id: Date.now(),
    text,
    time: match?.[1] || "امروز",
    call: /تماس|زنگ/.test(text),
    done: false,
  });
  $("#taskInput").value = "";
  save();
  renderTasks();
  toast("یادآور اضافه شد");
};
$("#taskInput").onkeydown = (e) => {
  if (e.key === "Enter") $("#addTask").click();
};
$$("#taskTabs .tab").forEach(
  (b) =>
    (b.onclick = () => {
      $$("#taskTabs .tab").forEach((x) =>
        x.classList.toggle("active", x === b),
      );
      taskFilter = b.dataset.filter;
      save();
      renderTasks();
    }),
);
$("#settingsBtn").onclick = () => $("#settingsModal").classList.add("show");
$("#closeModal").onclick = () => $("#settingsModal").classList.remove("show");
$("#settingsModal").onclick = (e) => {
  if (e.target.id === "settingsModal") e.currentTarget.classList.remove("show");
};
$("#installBtn").onclick = async () => {
  if (window.installPrompt) {
    window.installPrompt.prompt();
    await window.installPrompt.userChoice;
    window.installPrompt = null;
  } else toast("از منوی مرورگر گزینه «Install app» را انتخاب کنید");
};
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  window.installPrompt = e;
});
function dressControls() {
  [
    ["#shareNews", "share-2"],
    ["#shareStudio", "share-2"],
    ["#copyOpenEitaa", "external-link"],
    ["#copyOpenEitaaStudio", "external-link"],
  ].forEach(([sel, name]) => {
    let b = $(sel);
    if (b && !b.querySelector("i"))
      b.insertAdjacentHTML("afterbegin", `<i data-lucide="${name}"></i> `);
  });
  const sectionIcons = [
      "radio",
      "sparkles",
      "send",
      "image",
      "list-checks",
      "palette",
    ],
    heads = $$(".section-head h3");
  heads.forEach((h, i) => {
    if (!h.querySelector("[data-lucide]"))
      h.insertAdjacentHTML(
        "afterbegin",
        `<span class="icon-badge"><i data-lucide="${sectionIcons[i % sectionIcons.length]}"></i></span>`,
      );
  });
  $$(".hlabel").forEach((h, i) => {
    if (!h.querySelector("[data-lucide]"))
      h.insertAdjacentHTML(
        "afterbegin",
        `<span class="icon-badge"><i data-lucide="${["layers-3", "bookmark-check", "radio", "stamp", "settings-2"][i % 5]}"></i></span>`,
      );
  });
  $$("#inputTabs .tab").forEach((b, i) => {
    let n = ["file-text", "mic-2", "clipboard-copy"][i];
    if (!b.querySelector("i"))
      b.insertAdjacentHTML("afterbegin", `<i data-lucide="${n}"></i> `);
  });
  $$("[data-mode]").forEach((b, i) => {
    if (!b.querySelector("i"))
      b.insertAdjacentHTML(
        "afterbegin",
        `<i data-lucide="${i ? "copy" : "repeat-2"}"></i> `,
      );
  });
  $$("#taskTabs .tab").forEach((b, i) => {
    if (!b.querySelector("i"))
      b.insertAdjacentHTML(
        "afterbegin",
        `<i data-lucide="${["calendar-days", "phone-call", "circle-check"][i]}"></i> `,
      );
  });
  [
    ["#allChannels", "list-filter"],
    ["#selectFolder", "list-checks"],
    ["#copyNews", "copy"],
    ["#downloadImage", "download"],
    ["#attachImage", "paperclip"],
    ["#celebrateClose", "arrow-right"],
  ].forEach(([sel, name]) => {
    let b = $(sel);
    if (b && !b.querySelector("i"))
      b.insertAdjacentHTML("afterbegin", `<i data-lucide="${name}"></i> `);
  });
  icons();
}
$("#sendBtn").insertAdjacentHTML("afterbegin", '<i data-lucide="send"></i> ');
$("#generateBtn").insertAdjacentHTML(
  "afterbegin",
  '<i data-lucide="wand-sparkles"></i> ',
);
$("#processImage").insertAdjacentHTML(
  "afterbegin",
  '<i data-lucide="stamp"></i> ',
);
$("#addTask").innerHTML = '<i data-lucide="plus"></i>';
$("#settingsBtn").innerHTML = '<i data-lucide="settings-2"></i>';
$("#closeModal").innerHTML = '<i data-lucide="x"></i>';
$("#installBtn").insertAdjacentHTML(
  "afterbegin",
  '<i data-lucide="download"></i> ',
);
$("#customPrompt").value = state.customPrompt || "";
$("#customPrompt").oninput = () => {
  state.customPrompt = $("#customPrompt").value;
  save();
};
$$(".prompt-tag").forEach(
  (b) =>
    (b.onclick = () => {
      let input = $("#customPrompt"),
        tag = b.dataset.prompt;
      input.value = input.value.trim() ? `${input.value.trim()}؛ ${tag}` : tag;
      state.customPrompt = input.value;
      save();
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }),
);
window.GhalamYarUI = {
  getChannels: () => channels.slice(),
  getSelectedChannels: () =>
    state.selected.map((i) => channels[i]).filter(Boolean),
  setTasks(items) { state.tasks = items; renderTasks(); },
  setChannels: (items, selectId = null) => {
    const selectedIds = [
      ...new Set([
        ...(state.selectedIds || []),
        ...state.selected.map((i) => channels[i]?.id).filter(Boolean),
      ]),
    ];
    channels = (Array.isArray(items) ? items : []).map((row) => {
      const metadata =
        row.metadata && typeof row.metadata === "object" ? row.metadata : {};
      const platform = metadata.platform || "eitaa";
      const title = row.title || row.name || "کانال بدون نام";
      return {
        ...row,
        id: String(row.id),
        title,
        name: title,
        folder: row.folder || "بدون پوشه",
        audience: row.audience || "",
        tone: row.tone || "narrative",
        metadata,
        platform,
        members: metadata.member_count != null ? fa(metadata.member_count) : "",
        admin: Boolean(metadata.admin),
        icon: channelIcon({ platform }),
      };
    });
    state.selected = channels.flatMap((channel, index) =>
      selectedIds.includes(channel.id) || channel.id === selectId
        ? [index]
        : [],
    );
    state.selectedIds = state.selected
      .map((index) => channels[index]?.id)
      .filter(Boolean);
    if (
      currentFolder !== "همه" &&
      !channels.some((channel) => channel.folder === currentFolder)
    )
      currentFolder = "همه";
    $("#connectedCount").textContent = fa(channels.length);
    $("#connectedSummary").textContent = `${fa(channels.length)} کانال ثبت‌شده`;
    save();
    renderFolders();
    renderChannels();
    renderBroadcastChannels();
    window.dispatchEvent(
      new CustomEvent("ghalamyar:channels-updated", { detail: { channels } }),
    );
  },
};
dressControls();
applyTheme();
renderThemes();
renderFolders();
renderChannels();
renderBroadcastChannels();
renderTasks();
icons();
$("#todayDate").textContent = new Intl.DateTimeFormat("fa-IR", {
  weekday: "long",
  month: "long",
  day: "numeric",
}).format(new Date());
