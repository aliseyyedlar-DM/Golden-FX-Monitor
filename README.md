# Golden-FX-Monitor

<p align="center">
  <img src="docs/images/dashboard.png" alt="نمای داشبورد Golden-FX-Monitor" width="50%">
</p>

<p align="center" dir="rtl">
  اگر Golden-FX-Monitor برایتان مفید بود، با زدن ⭐ <strong>Star</strong> در بالای صفحه از پروژه حمایت کنید.
</p>

<p align="center" dir="rtl">
  🔗 <strong>داشبورد عمومی:</strong> <a href="https://aliseyyedlar-dm.github.io/Golden-FX-Monitor/">https://aliseyyedlar-dm.github.io/Golden-FX-Monitor/</a>
</p>

<p dir="rtl">
  توجه: صفحهٔ GitHub Pages با GitHub Actions تقریباً هر ۱۵ دقیقه به‌روزرسانی می‌شود (نه لحظه‌ای). زمان آخرین به‌روزرسانی و هشدار قدیمی‌بودن یا ناقص‌بودن داده در همان صفحه نمایش داده می‌شود. برای قیمت‌های هر ۵ دقیقه، پروژه را روی Codespaces یا VPS اجرا کنید.
</p>

<p dir="rtl">
  <strong>محدودیت‌های به‌روزرسانی خودکار Pages:</strong> اجرای زمان‌بندی‌شدهٔ GitHub Actions (<code>7,22,37,52 * * * *</code> به وقت UTC، فایل <code>.github/workflows/pages-refresh.yml</code>) ممکن است با تأخیر انجام شود یا در بار زیاد رد شود؛ در این حالت بازه‌ها با کندل‌های یک‌دقیقه‌ای والکس/بایننس <em>بازسازی</em> و در نمودار جدا از داده‌های مشاهده‌شده علامت‌گذاری می‌شوند. اگر یکی از منابع در دسترس نباشد، آخرین مقدار معتبر نگه داشته می‌شود و صفحه وضعیت ناقص را نشان می‌دهد. اگر هیچ منبعی پاسخ ندهد، اجرا شکست می‌خورد و نسخهٔ قبلی صفحه بدون تغییر می‌ماند. تاریخچه داخل خود نسخهٔ منتشرشده (<code>data/store.json</code>) نگه‌داری می‌شود: کندل‌های ۳۰ دقیقه‌ای ۴۵ روز اخیر، و پس از آن کندل‌های روزانه تا ۴۰۰ روز. گیت‌هاب اجرای زمان‌بندی‌شدهٔ مخزن‌های عمومی را پس از ۶۰ روز بدون فعالیت در مخزن غیرفعال می‌کند؛ در آن صورت از تب Actions دوباره فعالش کنید یا یک بار دستی اجرا کنید.
</p>

داشبورد فارسی برای مقایسهٔ قیمت مستقیم تتر در والکس با نرخ محاسبه‌شده از تترگلد، اتریوم و بیت‌کوین. قیمت‌ها به تومان نمایش داده می‌شوند و هر ۵ دقیقه به‌روزرسانی می‌شوند. نمودار بازه‌های روزانه، هفتگی، ماهانه و سالانه را دارد.

برای شروع یکی از دو روش زیر را انتخاب کنید. کافی است دستورهای هر مرحله را کامل کپی کنید.


## فهرست مطالب

- [اجرای سریع در مرورگر با Codespaces](#user-content-codespaces)
- [نصب دائمی روی VPS](#user-content-vps)
- [اگر صفحه یا قیمت‌ها نمایش داده نشد](#user-content-troubleshooting)
- [تاریخچهٔ اولیه](#user-content-initial-history)
- [آزمون و تغییرات](#user-content-tests-changelog)
- [مجوز](#user-content-license)
- [تکمیل تاریخچهٔ ۳۰ روز گذشته روی VPS](#user-content-backfill)

<a name="codespaces"></a>

## اجرای سریع در مرورگر با Codespaces

۱. بالای صفحهٔ همین ریپازیتوری، **Code → Codespaces → Create codespace on main** را بزنید.

۲. پس از بازشدن محیط، در بخش **Terminal** پایین صفحه این دستورها را اجرا کنید.

```bash
sudo apt-get update && sudo apt-get install -y sqlite3
mkdir -p work
export GOLD_FX_DB="$PWD/work/history.db"
node -e "import('./db.mjs')"
node collect.mjs
node server.mjs
```

۳. در بخش **PORTS**، پورت **3080** را اضافه کنید و **Open in Browser** را بزنید. دسترسی را روی **Private** نگه دارید.

۴. از منوی **Terminal → New Terminal** یک ترمینال دوم باز کنید و دستور زیر را اجرا کنید تا قیمت‌ها هر ۵ دقیقه دریافت شوند.

```bash
export GOLD_FX_DB="$PWD/work/history.db"
while true; do node collect.mjs; sleep 300; done
```

با توقف Codespace، دریافت قیمت متوقف می‌شود. برای شروع دوباره، در ترمینال اول دستورهای زیر و در ترمینال دوم دستور مرحلهٔ ۴ را اجرا کنید.

```bash
export GOLD_FX_DB="$PWD/work/history.db"
node server.mjs
```

تاریخچه در همان Codespace باقی می‌ماند؛ حذف Codespace آن را پاک می‌کند.

برای دانلود پشتیبان، دستور زیر را اجرا کنید، سپس روی فایل **work/history-backup.db** راست‌کلیک کنید و **Download** را بزنید.

```bash
sqlite3 work/history.db ".backup 'work/history-backup.db'"
```

<a name="vps"></a>

## نصب دائمی روی VPS

به یک VPS با **Debian 13** و دسترسی **root** نیاز دارید. برنامه با خاموش‌شدن گوشی یا کامپیوتر شما هم به دریافت قیمت ادامه می‌دهد.

### ۱. اتصال و نصب

با نرم‌افزار SSH به سرور وصل شوید. وقتی خط فرمان سرور را دیدید، این بلوک را کامل اجرا کنید. مسیر /opt/gold-fx باید برای نصب تازه خالی باشد.

```bash
(
set -e
apt update
apt install -y nodejs sqlite3 git ca-certificates
# این پروژه به Node.js 22.13 یا جدیدتر نیاز دارد؛ اگر نسخهٔ بستهٔ دبیان قدیمی‌تر است، Node.js 24 را جایگزین کنید.
git clone https://github.com/aliseyyedlar-DM/Golden-FX-Monitor.git /opt/gold-fx
id goldfx >/dev/null 2>&1 || useradd --system --user-group --home-dir /opt/gold-fx --shell /usr/sbin/nologin goldfx
chown -R root:goldfx /opt/gold-fx
chmod 750 /opt/gold-fx
install -d -o goldfx -g goldfx -m 750 /var/lib/gold-fx
runuser -u goldfx -- node -e "import('/opt/gold-fx/db.mjs')"
install -m 644 /opt/gold-fx/systemd/gold-fx-* /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now gold-fx-web.service gold-fx-collect.timer
systemctl start gold-fx-collect.service
)
```

### ۲. بازکردن داشبورد

در کامپیوتر خودتان یک پنجرهٔ جدید PowerShell یا Terminal باز کنید. در دستور زیر، YOUR_IP را با IP سرور و YOUR_PORT را با پورت SSH خودتان جایگزین کنید.

```bash
ssh -p YOUR_PORT -N -L 3080:127.0.0.1:3080 root@YOUR_IP
```

پس از ورود، پنجره را باز نگه دارید و [داشبورد](http://localhost:3080) را در مرورگر همان کامپیوتر باز کنید. برای نمایش عمومی روی دامنه یا مسیر /golden-fx/، وب‌سرور سرور باید درخواست‌ها را به برنامه هدایت کند. این بخش به تنظیمات وب‌سرور شما بستگی دارد.

### ۳. به‌روزرسانی با حفظ تاریخچه

با SSH به VPS وصل شوید و بلوک زیر را در ترمینال سرور اجرا کنید. قیمت‌های قبلی حفظ می‌شوند و پیش از تغییر، یک نسخهٔ پشتیبان با تاریخ و ساعت ساخته می‌شود. اگر به‌روزرسانی متوقف شد، پس از رفع خطا با دستور زیر سرویس‌ها را روشن کنید.

```bash
systemctl start gold-fx-web.service gold-fx-collect.timer
```

بلوک به‌روزرسانی را کامل اجرا کنید.

```bash
(
set -e
systemctl stop gold-fx-collect.timer gold-fx-collect.service gold-fx-web.service
backup="/var/lib/gold-fx/history-$(date +%Y%m%d-%H%M%S).db"
runuser -u goldfx -- sqlite3 /var/lib/gold-fx/history.db ".backup '$backup'"
git -C /opt/gold-fx pull --ff-only
runuser -u goldfx -- node -e "import('/opt/gold-fx/db.mjs')"
install -m 644 /opt/gold-fx/systemd/gold-fx-* /etc/systemd/system/
systemctl daemon-reload
systemctl start gold-fx-web.service
systemctl restart gold-fx-collect.timer
)
```

پس از پایان، صفحهٔ داشبورد را با **Ctrl + F5** تازه کنید. این روش برای نصب‌هایی است که با دستور git clone انجام شده‌اند. اگر پیغام خطا دیدید، مراحل بعد را اجرا نکنید و متن خطا را بررسی کنید.

<a name="troubleshooting"></a>

## اگر صفحه یا قیمت‌ها نمایش داده نشد

- صفحهٔ localhost باز نمی‌شود؟ اتصال SSH را باز نگه دارید.
- نمودار خالی است؟ دسترسی به منابع قیمت و بازهٔ انتخاب‌شده را بررسی کنید. یک نمونه با خط کوتاه و نمونه‌های متوالی با خط پیوسته نمایش داده می‌شوند.
- قیمت قدیمی است؟ دسترسی سرور به والکس و بایننس و زمان آخرین معامله را بررسی کنید. زمان واقعی آخرین معامله نمایش داده می‌شود. قیمت‌های قدیمی با عنوان «آخرین قیمت معتبر» مشخص می‌شوند.
- برای دیدن گزارش خطا روی VPS این دستور را اجرا کنید.

```bash
journalctl -u gold-fx-web.service -u gold-fx-collect.service -n 30 --no-pager -o cat
```

تاریخچهٔ VPS در /var/lib/gold-fx/history.db ذخیره می‌شود. قیمت مستقیم تتر به‌صورت کندل و سه نرخ تخمینی به‌صورت خط نمایش داده می‌شوند. کندل‌ها در هر بازه این اندازه‌ها را دارند: روزانه ۴۸ کندل ۳۰ دقیقه‌ای، هفتگی ۸۴ کندل ۲ ساعته، ماهانه ۶۰ کندل ۱۲ ساعته و سالانه ۵۲ کندل هفتگی. تاریخچهٔ قبلی حفظ می‌شود و بازه‌های طولانی‌تر، داده‌های ثبت‌شدهٔ موجود را نمایش می‌دهند. کندل‌های زنده از نمونه‌های پنج‌دقیقه‌ای ساخته می‌شوند.

نرخ ضمنی از تقسیم قیمت تومانی یک دارایی در والکس بر قیمت تتری همان دارایی در بایننس به دست می‌آید. ورود دستی تترگلد نیز با ابزار manual.mjs و درج زمان واقعی مشاهده پشتیبانی می‌شود.

[مستندات والکس](https://api-docs.wallex.ir/) · [مستندات بایننس](https://github.com/binance/binance-spot-api-docs/blob/master/faqs/market_data_only.md)

<a name="initial-history"></a>

## تاریخچهٔ اولیه

فایل data/default-history.json شامل قیمت‌های ثبت‌شده در ۹ آذر ۱۴۰۵ است. برنامه این داده‌ها را همراه تاریخچهٔ نصب نمایش می‌دهد؛ در بازه‌های مشترک، دادهٔ پایگاه دادهٔ نصب اولویت دارد. زمان اصلی قیمت‌ها حفظ می‌شود و داده‌های قدیمی با برچسب تاریخچهٔ اولیه نمایش داده می‌شوند. هر بازه فقط داده‌های واقع‌شده در همان بازه را نشان می‌دهد.


<a name="tests-changelog"></a>

## آزمون و تغییرات

برای اجرای آزمون‌ها به Node.js 24 نیاز دارید. در پوشهٔ پروژه دستور زیر را اجرا کنید.

```bash
npm test
```

آزمون‌های محاسبه، اعتبارسنجی، تاریخچه و رابط با هر تغییر در GitHub Actions اجرا می‌شوند. آزمون‌ها از داده‌های کنترل‌شده استفاده می‌کنند. دسترسی واقعی سرور به صرافی‌ها باید هنگام نصب بررسی شود.

[تغییرات نسخه‌ها](CHANGELOG.md)


<a name="license"></a>

## مجوز

کد پروژه با [مجوز MIT](LICENSE) منتشر می‌شود. فونت وزیرمتن با [مجوز OFL](public/fonts/OFL.txt) ارائه شده است.



آخرین قیمت معامله حتی با زمان قدیمی پذیرفته می‌شود. در نرخ‌های تخمینی، آخرین قیمت موجود هر دو بازار استفاده می‌شود و ممکن است زمان معاملهٔ دو ورودی متفاوت باشد. تازگی نرخ بر اساس قدیمی‌ترین ورودی تعیین می‌شود. ورودی با زمان آینده، واحد اشتباه یا قیمت نامعتبر رد می‌شود.

<a name="backfill"></a>

## تکمیل تاریخچهٔ ۳۰ روز گذشته روی VPS (یک‌بار پس از به‌روزرسانی)

پس از دریافت آخرین کد، در ترمینال سرور اجرا کنید.

```bash
runuser -u goldfx -- node /opt/gold-fx/backfill.mjs
systemctl restart gold-fx-web.service
```

این عملیات حدود ۳۰ روز داده از والکس و بایننس می‌گیرد و در پایان تعداد بازه‌های موجود هر سری را چاپ می‌کند. سپس بازهٔ «ماهانه» را در داشبورد انتخاب کنید.

داده‌های واردشده کندل‌های نیم‌ساعته هستند که از کندل‌های یک‌دقیقه‌ای ساخته شده‌اند و با برچسب «تاریخی» در راهنمای نمودار نمایش داده می‌شوند. رکوردهای زندهٔ نصب (جدول samples و additional_rates) همچنان اولویت دارند و بازهٔ ۳۰ روز گذشته را از کندل‌های کامل بازنویسی می‌کنند. اجرای دوباره، دادهٔ تکراری ایجاد نمی‌کند. بازه‌هایی که قیمت لازم در منبع موجود نباشد خالی می‌مانند.

برای بررسی منابع و ذخیرهٔ فایل بدون تغییر پایگاه داده اجرا کنید.

```bash
node backfill.mjs --download-only work/history-30d.json
```

[تاریخچهٔ والکس](https://api-docs.wallex.ir/) · [کندل‌های بایننس](https://developers.binance.com/docs/binance-spot-api-docs/rest-api/market-data-endpoints)
