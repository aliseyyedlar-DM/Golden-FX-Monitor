export const WINDOW = 300_000;
export const DAY = 86_400_000;
export const INTERVAL = 1_800_000;

export const LOCAL_SYMBOLS = {gold: 'XAUTTMN', usdt_direct: 'USDTTMN', eth_implied: 'ETHTMN', btc_implied: 'BTCTMN'};
export const GLOBAL_SYMBOLS = {gold: 'XAUTUSDT', eth_implied: 'ETHUSDT', btc_implied: 'BTCUSDT'};

export const wallexTradesUrl = symbol => `https://api.wallex.ir/v1/trades?symbol=${symbol}`;
export const binanceTradesUrl = symbol => `https://data-api.binance.vision/api/v3/trades?symbol=${symbol}&limit=1`;
export const BINANCE = binanceTradesUrl(GLOBAL_SYMBOLS.gold);
export const WALLEX = wallexTradesUrl(LOCAL_SYMBOLS.gold);

export function positiveDecimal(value) {
  if (typeof value === 'string' && !/^\d+(?:\.\d+)?$/.test(value)) throw new Error('قیمت نامعتبر است');
  const number = Number(value);
  if (!['number', 'string'].includes(typeof value) || !Number.isFinite(number) ||
      number < 0.00000001 || number > Number.MAX_SAFE_INTEGER) throw new Error('قیمت نامعتبر است');
  return number;
}

export function utcTime(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value))
    throw new Error('زمان باید با قالب استاندارد UTC باشد');
  const time = Date.parse(value);
  if (!Number.isSafeInteger(time) || new Date(time).toISOString() !==
      (value.length === 20 ? value.replace('Z', '.000Z') : value)) throw new Error('زمان نامعتبر است');
  return time;
}

export function validateQuote({ price, time, unit }, allowedUnits, now, {allowStale = false} = {}) {
  if (!allowedUnits.includes(unit)) throw new Error('واحد قیمت نامعتبر است');
  if (!Number.isSafeInteger(time) || time <= 0 || time > now || (!allowStale && now - time > WINDOW))
    throw new Error('زمان قیمت نامعتبر یا خارج از بازهٔ مجاز است');
  return { price: positiveDecimal(price), time, unit };
}

export function parseBinance(payload, now, options) {
  if (!Array.isArray(payload) || payload.length !== 1) throw new Error('پاسخ بایننس نامعتبر است');
  return validateQuote({ ...payload[0], unit: 'USDT' }, ['USDT'], now, options);
}

export function parseWallex(payload, now, options, symbol = 'XAUTTMN') {
  const trades = payload?.result?.latestTrades;
  if (payload?.success !== true || !Array.isArray(trades) || !trades.length)
    throw new Error('پاسخ والکس نامعتبر است');
  const trade = trades[0];
  if (trade?.symbol !== symbol) throw new Error('نماد والکس نامعتبر است');
  return validateQuote({ price: trade.price, time: utcTime(trade.timestamp), unit: 'IRT' }, ['IRT'], now, options);
}

export function calculate(local, global, now, options = {}) {
  const a = validateQuote(local, ['IRT', 'IRR'], now, options);
  const b = validateQuote(global, ['USDT'], now, options);
  if (!options.allowStale && Math.abs(a.time - b.time) > WINDOW) throw new Error('اختلاف زمان قیمت‌ها بیش از حد مجاز است');
  const localIrt = a.unit === 'IRR' ? a.price / 10 : a.price;
  const rate = localIrt / b.price;
  if (!Number.isFinite(rate) || rate <= 0) throw new Error('نرخ ضمنی نامعتبر است');
  return { localIrt, rate };
}
