export const WINDOW = 300_000;
export const DAY = 86_400_000;
export const BINANCE = 'https://data-api.binance.vision/api/v3/trades?symbol=XAUTUSDT&limit=1';
export const WALLEX = 'https://api.wallex.ir/v1/trades?symbol=XAUTTMN';

export function positiveDecimal(value) {
  if (typeof value === 'string' && !/^\d+(?:\.\d+)?$/.test(value)) throw new Error('Invalid price');
  const number = Number(value);
  if (!['number', 'string'].includes(typeof value) || !Number.isFinite(number) ||
      number < 0.00000001 || number > Number.MAX_SAFE_INTEGER) throw new Error('Invalid price');
  return number;
}

export function utcTime(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value))
    throw new Error('Expected an ISO UTC timestamp');
  const time = Date.parse(value);
  if (!Number.isSafeInteger(time) || new Date(time).toISOString() !==
      (value.length === 20 ? value.replace('Z', '.000Z') : value)) throw new Error('Invalid timestamp');
  return time;
}

export function validateQuote({ price, time, unit }, allowedUnits, now) {
  if (!allowedUnits.includes(unit)) throw new Error('Unexpected quote unit');
  if (!Number.isSafeInteger(time) || time <= 0 || time > now || now - time > WINDOW)
    throw new Error('Quote timestamp outside the five-minute window');
  return { price: positiveDecimal(price), time, unit };
}

export function parseBinance(payload, now) {
  if (!Array.isArray(payload) || payload.length !== 1) throw new Error('Unexpected Binance response');
  return validateQuote({ ...payload[0], unit: 'USDT' }, ['USDT'], now);
}

export function parseWallex(payload, now) {
  const trades = payload?.result?.latestTrades;
  if (payload?.success !== true || !Array.isArray(trades) || !trades.length)
    throw new Error('Unexpected Wallex response');
  const trade = trades[0];
  if (trade?.symbol !== 'XAUTTMN') throw new Error('Unexpected Wallex symbol');
  return validateQuote({ price: trade.price, time: utcTime(trade.timestamp), unit: 'IRT' }, ['IRT'], now);
}

export function calculate(local, global, now) {
  const a = validateQuote(local, ['IRT', 'IRR'], now);
  const b = validateQuote(global, ['USDT'], now);
  if (Math.abs(a.time - b.time) > WINDOW) throw new Error('Quote timestamps are too far apart');
  const localIrt = a.unit === 'IRR' ? a.price / 10 : a.price;
  const rate = localIrt / b.price;
  if (!Number.isFinite(rate) || rate <= 0) throw new Error('Invalid implied rate');
  return { localIrt, rate };
}
