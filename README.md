
# راهنمای استقرار فایل‌های PWA در گیت‌هاب (GALAM_YAR)

برای افزودن فایل‌های مربوط به Progressive Web App (PWA) به مخزن خود، مراحل زیر را دنبال کنید:

1. فایل‌های تولید شده در پوشه `icons`، فایل `manifest.json`، فایل `sw.js` و فایل `register-sw.js` را دانلود و در ریشه پروژه خود (یا پوشه مشخص شده در manifest) کپی کنید.
2. مطمئن شوید که فایل `index.html` فایل `register-sw.js` را قبل از بسته شدن تگ `</body>` فراخوانی می‌کند.
3. تغییرات را به مخزن گیت‌هاب خود (GALAM_YAR) ارسال (commit) و به سرور (push) کنید:

```bash
git add .
git commit -m "Add PWA files: manifest, service worker, and icons"
git push origin main
```

پس از انتشار، آدرس سایت شما باید توسط PWABuilder تحلیل شود تا تاییدیه‌های لازم صادر گردند.
