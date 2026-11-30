import { positiveDecimal, utcTime, validateQuote } from './market.mjs';

const [amount, unit, timestamp] = process.argv.slice(2);
try {
  if (process.argv.length !== 5 || !/^\d+(?:\.\d+)?$/.test(amount)) throw new Error('Expected a decimal amount');
  const { price, time } = validateQuote({ price: positiveDecimal(amount), unit, time: utcTime(timestamp) },
    ['IRT', 'IRR'], Date.now());
  // Only validated numbers and allowlisted currency literals enter the statement.
  console.log(`INSERT INTO manual_quotes (observed_ms, price, unit) VALUES (${time}, ${price}, '${unit}') ON CONFLICT(observed_ms) DO UPDATE SET price=excluded.price, unit=excluded.unit;`);
} catch (error) {
  console.error(error.message);
  console.error('Usage: node manual.mjs <price per XAUT> <IRT|IRR> <actual UTC observation time ending in Z>');
  process.exitCode = 1;
}
