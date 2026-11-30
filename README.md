# پایش نرخ ضمنی تتر

داشبورد سبک برای مقایسهٔ چهار نرخ، با تاریخچهٔ SQLite و جمع‌آوری خودکار هر پنج دقیقه روی VPS.

- نرخ ضمنی تتر از تقسیم قیمت تومانی XAUT در والکس بر قیمت XAUT/USDT در بایننس
- قیمت مستقیم USDT به تومان در والکس
- نرخ ضمنی تتر از تقسیم قیمت تومانی ETH در والکس بر قیمت ETH/USDT در بایننس
- نرخ ضمنی تتر از تقسیم قیمت تومانی BTC در والکس بر قیمت BTC/USDT در بایننس

هر چهار سری روی یک نمودار ۲۴ساعته نمایش داده می‌شوند. واحد خروجی تومان برای هر USDT است. زمان‌ها در صفحه با منطقهٔ زمانی تهران نمایش داده می‌شوند.

## منابع و اعتبارسنجی

منابع زیر در ۳۰ نوامبر ۲۰۲۶ با درخواست عمومی بدون کلید پاسخ معتبر دادند. دسترسی از IP و کشور VPS و تازگی معاملات باید هنگام نصب دوباره بررسی شود.

| بازار | منبع عمومی |
| --- | --- |
| XAUT/USDT | https://data-api.binance.vision/api/v3/trades?symbol=XAUTUSDT&limit=1 |
| BTC/USDT | https://data-api.binance.vision/api/v3/trades?symbol=BTCUSDT&limit=1 |
| BTC/تومان | https://api.wallex.ir/v1/trades?symbol=BTCTMN |
| ETH/USDT | https://data-api.binance.vision/api/v3/trades?symbol=ETHUSDT&limit=1 |
| XAUT/تومان | https://api.wallex.ir/v1/trades?symbol=XAUTTMN |
| ETH/تومان | https://api.wallex.ir/v1/trades?symbol=ETHTMN |
| USDT/تومان | https://api.wallex.ir/v1/trades?symbol=USDTTMN |

[مستندات والکس](https://api-docs.wallex.ir/) · [مستندات بازار عمومی بایننس](https://github.com/binance/binance-spot-api-docs/blob/master/faqs/market_data_only.md)

قیمت باید عدد مثبت و متناهی باشد. زمان معامله باید حداکثر پنج دقیقه قبل و حداکثر برابر ساعت بررسی باشد. اختلاف زمان دو ورودی نرخ ضمنی هم حداکثر پنج دقیقه است. نماد والکس دقیقاً بررسی می‌شود و درخواست‌های بایننس به نماد ثابت هر بازار ارسال می‌شوند. واحد TMN والکس در برنامه IRT، یعنی تومان است. ورودی دستی IRR یک بار بر ۱۰ تقسیم می‌شود.

در هر بازهٔ پنج‌دقیقه‌ای، اولین نمونهٔ معتبر هر سری ذخیره می‌شود. دادهٔ نامعتبر شکاف در نمودار ایجاد می‌کند. آخرین قیمت معتبر همراه با زمان و وضعیت انقضا نمایش داده می‌شود. تاریخچهٔ بیت‌کوین از زمان فعال‌سازی آن ثبت می‌شود. رابط، اعداد، تاریخ‌ها و پیام‌ها فارسی و راست‌به‌چپ هستند. نرخ‌های ضمنی، ارزش تتر برحسب تومان را برآورد می‌کنند.


## اجرا در GitHub Codespaces

### ساخت محیط و اجرای اولیه

در صفحهٔ ریپازیتوری، گزینهٔ **Code → Codespaces → Create codespace on main** را انتخاب کنید. پس از بازشدن محیط، ترمینال آن را باز کنید. دستورهای زیر را از پوشهٔ اصلی پروژه اجرا کنید.

```bash
sudo apt-get update && sudo apt-get install -y sqlite3
node --version
mkdir -p work
export GOLD_FX_DB="$PWD/work/history.db"
sqlite3 -bail "$GOLD_FX_DB" < schema.sql
node collect.mjs
node server.mjs
```

Node.js باید نسخهٔ ۲۰ یا جدیدتر باشد. در تب **PORTS**، پورت **3080** را اضافه کنید و **Open in Browser** را بزنید. دسترسی پورت را روی **Private** نگه دارید. برنامه از آدرس پیش‌نمایشی که Codespaces می‌دهد باز می‌شود. ترمینال اجرای سرور را باز نگه دارید.

### دریافت دوره‌ای قیمت

یک ترمینال دوم در همان محیط و پوشهٔ پروژه باز کنید و اجرا کنید.

```bash
export GOLD_FX_DB="$PWD/work/history.db"
while true; do
  node collect.mjs
  sleep 300
done
```

این حلقه پس از هر اجرا پنج دقیقه صبر می‌کند. برای پایان آن Ctrl+C بزنید. حلقه و وب‌سرور فقط هنگام اجرای Codespace فعال هستند. دسترسی صرافی‌ها از شبکهٔ Codespaces ممکن است محدود باشد؛ دریافت قیمت و زمان معتبر در خروجی جمع‌آورنده را بررسی کنید. قیمت‌های ردشده در نمودار شکاف ایجاد می‌کنند.

### حفظ تاریخچه و شروع دوباره

تاریخچه در فایل **work/history.db** داخل پوشهٔ پروژه ذخیره می‌شود. فایل‌های پروژه در مسیر /workspaces با توقف و شروع دوبارهٔ همان Codespace و بازسازی محیط حفظ می‌شوند. حذف Codespace، فایل پایگاه دادهٔ آن را هم حذف می‌کند. ساخت Codespace جدید، پایگاه دادهٔ جداگانه می‌سازد. هنگام توقف محیط، جمع‌آوری هم متوقف می‌شود و بازه‌های ازدست‌رفته بعداً بازسازی نمی‌شوند.

پس از بازکردن مجدد همان Codespace، در ترمینال پوشهٔ پروژه اجرا کنید.

```bash
export GOLD_FX_DB="$PWD/work/history.db"
node server.mjs
```

حلقهٔ جمع‌آوری را هم در ترمینال دوم دوباره اجرا کنید. متغیر GOLD_FX_DB باید در هر دو ترمینال تنظیم شود. نمودار فقط ۲۴ ساعت اخیر را نشان می‌دهد؛ ردیف‌های قدیمی در پایگاه داده باقی می‌مانند.

### پشتیبان‌گیری و دانلود

از پوشهٔ اصلی پروژه اجرا کنید.

```bash
sqlite3 work/history.db ".backup 'work/history-backup.db'"
```

سپس در فهرست فایل‌های Codespaces روی **work/history-backup.db** راست‌کلیک کنید و **Download** را بزنید. پوشهٔ work و فایل‌های پایگاه داده در gitignore قرار دارند و وارد ریپازیتوری نمی‌شوند.

این دستورها با ساختار فعلی پروژه تطبیق داده شده‌اند. اجرای کامل این نسخه داخل Codespaces هنوز بررسی عملی نشده است.

[ساخت Codespace](https://docs.github.com/en/codespaces/developing-in-a-codespace/creating-a-codespace-for-a-repository) · [بازکردن پورت](https://docs.github.com/en/codespaces/developing-in-a-codespace/forwarding-ports-in-your-codespace) · [ماندگاری فایل‌ها](https://docs.github.com/en/codespaces/developing-in-a-codespace/persisting-environment-variables-and-temporary-files)

## نصب روی Debian 13

دستورهای این بخش را در ترمینال VPS با دسترسی root اجرا کنید. Node.js 20 یا جدیدتر و ابزار sqlite3 لازم است.

### ۱. دریافت برنامه

```bash
apt update
apt install -y nodejs sqlite3 git ca-certificates
git clone https://github.com/aliseyyedlar-DM/Golden-FX-Monitor.git /opt/gold-fx
id goldfx >/dev/null 2>&1 || useradd --system --user-group --home-dir /opt/gold-fx --shell /usr/sbin/nologin goldfx
chown -R root:goldfx /opt/gold-fx
chmod 750 /opt/gold-fx
install -d -o goldfx -g goldfx -m 750 /var/lib/gold-fx
runuser -u goldfx -- sqlite3 /var/lib/gold-fx/history.db < /opt/gold-fx/schema.sql
```

### ۲. آزمایش دریافت قیمت

```bash
cd /opt/gold-fx
node --check collect.mjs
node --check server.mjs
node --check public/app.js
runuser -u goldfx -- node /opt/gold-fx/collect.mjs
```

هر سری با ورودی معتبر، خروجی status برابر ok دارد. خطای یک بازار در خروجی ثبت می‌شود. دریافت موفق یک بار، تضمین تازگی معاملات در دفعات بعدی نیست.

### ۳. فعال‌کردن سرویس‌ها

```bash
install -m 644 /opt/gold-fx/systemd/gold-fx-collect.service /etc/systemd/system/
install -m 644 /opt/gold-fx/systemd/gold-fx-collect.timer /etc/systemd/system/
install -m 644 /opt/gold-fx/systemd/gold-fx-web.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now gold-fx-collect.timer gold-fx-web.service
systemctl start gold-fx-collect.service
systemctl list-timers gold-fx-collect.timer --no-pager
curl -fsS --retry 5 --retry-connrefused --retry-delay 1 http://127.0.0.1:3080/api/dashboard
```

زمان‌بندی بر مبنای UTC روی دقیقه‌های ۰۰، ۰۵، ۱۰ و بعدی است. پس از خاموشی سرور، Persistent یک اجرای جبرانی انجام می‌دهد. دادهٔ بازار برای بازه‌های از دست‌رفته بازسازی نمی‌شود.

### ۴. دسترسی شخصی بدون دامنه

در PowerShell ویندوز یا ترمینال کامپیوتر شخصی، دستور زیر را با نام کاربری، IP و پورت SSH خودتان اجرا کنید.

```bash
ssh -p YOUR_SSH_PORT -N -L 3080:127.0.0.1:3080 -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 -o ServerAliveCountMax=3 YOUR_SSH_USER@YOUR_VPS_IP
```

پنجره را باز نگه دارید و http://localhost:3080 را در مرورگر همان کامپیوتر باز کنید. بستن تونل اتصال صفحه را قطع می‌کند. برنامه به‌صورت پیش‌فرض روی loopback سرور گوش می‌دهد.

برای Android باید از یک ابزار SSH دارای local port forwarding، تونل محلی مشابه بسازید و آدرس localhost را روی همان گوشی باز کنید. فایل manifest، آیکون و service worker در برنامه وجود دارند. نصب PWA به پشتیبانی مرورگر و دسترسی از localhost یا HTTPS وابسته است. برای استفاده از دامنه، یک reverse proxy دارای HTTPS و محدودیت دسترسی شخصی جلوی پورت داخلی ۳۰۸۰ تنظیم کنید.

## ورود دستی قیمت XAUT

وقتی والکس برای XAUT قیمت معتبر ندهد، یک مشاهدهٔ مستقل و تازه می‌تواند جایگزین ورودی تومانی طلا شود. ابتدا مقدار واقعی و زمان مشاهده را تعیین کنید.

```bash
cd /opt/gold-fx
OBSERVED_PRICE=YOUR_DECIMAL_PRICE
OBSERVED_AT=YOUR_ACTUAL_UTC_TIMESTAMP
QUOTE_SQL=$(node manual.mjs "$OBSERVED_PRICE" IRT "$OBSERVED_AT") &&
printf '%s\n' "$QUOTE_SQL" | runuser -u goldfx -- sqlite3 /var/lib/gold-fx/history.db
```

زمان باید به صورت ISO UTC، مانند YYYY-MM-DDTHH:mm:ssZ باشد. برای قیمت ریالی، IRT را با IRR جایگزین کنید. ورودی دستی پس از پنج دقیقه منقضی می‌شود. جمع‌آوری بعدی تنها هنگام نبود قیمت معتبر والکس و وجود قیمت معتبر جهانی از آن استفاده می‌کند. صفحه منبع دستی را مشخص می‌کند.

## عیب‌یابی

```bash
systemctl status gold-fx-web.service gold-fx-collect.timer --no-pager
journalctl -u gold-fx-web.service -n 30 --no-pager -o cat
journalctl -u gold-fx-collect.service -n 30 --no-pager -o cat
runuser -u goldfx -- sqlite3 /var/lib/gold-fx/history.db "PRAGMA integrity_check;"
```

- خطای connection refused در localhost کامپیوتر معمولاً به تونل SSH یا سرویس وب مربوط است.
- خطای 503 را با گزارش سرویس وب بررسی کنید. پوشهٔ پایگاه داده برای کاربر goldfx باید قابل نوشتن باشد تا فایل‌های جانبی WAL ساخته شوند.
- اگر فقط یک نقطه دیده می‌شود، برای ثبت نمونهٔ بعدی تا مرز پنج‌دقیقه‌ای صبر کنید.
- اگر بازار معاملهٔ تازه نداشته باشد، نمونهٔ آن سری رد می‌شود و قیمت قبلی با زمان خودش باقی می‌ماند.

## پشتیبان‌گیری و به‌روزرسانی

پشتیبان را خارج از پوشهٔ ریپازیتوری نگه دارید.

```bash
runuser -u goldfx -- sqlite3 /var/lib/gold-fx/history.db ".backup '/var/lib/gold-fx/history-backup.db'"
```

برای نصب‌های بعدی این ریپازیتوری، پس از گرفتن پشتیبان اجرا کنید.

```bash
systemctl stop gold-fx-collect.timer gold-fx-collect.service gold-fx-web.service
git -C /opt/gold-fx pull --ff-only
runuser -u goldfx -- sqlite3 -bail /var/lib/gold-fx/history.db < /opt/gold-fx/migrations/0002_btc.sql
runuser -u goldfx -- sqlite3 /var/lib/gold-fx/history.db < /opt/gold-fx/schema.sql
install -m 644 /opt/gold-fx/systemd/gold-fx-* /etc/systemd/system/
systemctl daemon-reload
systemctl start gold-fx-web.service gold-fx-collect.timer
```

مسیر پایگاه داده به‌صورت پیش‌فرض /var/lib/gold-fx/history.db است. برای آزمایش محلی می‌توان GOLD_FX_DB را تنظیم کرد. در سرویس‌های systemd، تغییر مسیر داده نیازمند اصلاح ReadWritePaths و دسترسی پوشه است.

## وضعیت بررسی

فرایند Debian، SQLite، سرویس پنج‌دقیقه‌ای، دریافت قیمت و API در نصب تعاملی آزمایش شدند. این نسخه همان اجزا را در یک جمع‌آورنده برای هر چهار سری بسته‌بندی می‌کند. نصب تازهٔ این بسته روی VPS و نصب واقعی PWA روی Android هنوز باید توسط نصب‌کننده بررسی شود.

## ارتقا از نسخهٔ سه‌خطی

فایل migrations/0002_btc.sql محدودیت جدول قبلی را برای سری بیت‌کوین گسترش می‌دهد و ردیف‌های قبلی را در یک تراکنش حفظ می‌کند. هنگام توقف سرویس‌ها و پس از پشتیبان‌گیری، مطابق دستورهای به‌روزرسانی بالا آن را اجرا کنید. اجرای دوبارهٔ فایل نیز ردیف‌ها را حفظ می‌کند. نصب تازه با schema.sql به‌تنهایی ساختار چهارخطی را می‌سازد.

رابط فارسی و جمع‌آوری بیت‌کوین در کد و آزمون‌های محلی بررسی شده‌اند. اجرای نسخهٔ جدید روی VPS و نصب PWA روی گوشی هنوز باید بررسی شود.
