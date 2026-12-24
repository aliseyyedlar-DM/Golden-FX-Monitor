// Usage: node pages/refresh.mjs --out DIR --seed seed-store.json --previous-url URL [--previous-run ID]
// Produces DIR/ (static dashboard + data/*.json + data/store.json). Exits non-zero, writing nothing, when no source answers.
import {readFile, writeFile, mkdir, cp, rm, mkdtemp} from 'node:fs/promises';
import {pathToFileURL, fileURLToPath} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {getJson} from '../http.mjs';
import {SLOT, RANGES, emptyStore, validateStore, applyObservation, addReconstructed, compact, buildDashboard, SERIES} from './store.mjs';
import {collectQuotes, reconstructMissing} from './sources.mjs';

const STALE_AFTER_MS = 50 * 60_000;

// Restore the last successful deployment's artifact only when the live store has disappeared.
async function recoverArtifact(runId, repo) {
  if (!/^\d+$/.test(runId) || !repo) throw new Error('invalid previous workflow run');
  const run = promisify(execFile);
  const dir = await mkdtemp(join(tmpdir(), 'gold-fx-pages-'));
  try {
    await run('gh', ['run', 'download', runId, '--repo', repo, '--name', 'github-pages', '--dir', dir], {timeout: 60_000});
    const {stdout} = await run('tar', ['-xOf', join(dir, 'artifact.tar'), './data/store.json'], {timeout: 15_000, maxBuffer: 16 * 1024 * 1024});
    return JSON.parse(stdout);
  } finally {
    await rm(dir, {recursive: true, force: true});
  }
}

export async function loadPrevious({url, seedPath, allowSeed = true, recoverPrevious}, fetchImpl = fetch) {
  let response;
  try {
    response = await fetchImpl(url + '?t=' + Date.now(), {signal: AbortSignal.timeout(30000), headers: {'Cache-Control': 'no-cache'}});
  } catch (error) {
    throw new Error('previous store unreachable: ' + error.message);
  }
  // A 404 after a successful deployment must never reset history to the seed.
  if (response.status === 404 && !allowSeed) {
    if (recoverPrevious) {
      try {
        const store = validateStore(await recoverPrevious());
        if (!store.rows.length || !Number.isSafeInteger(store.updated_ms) || store.updated_ms <= 0) throw new Error('empty or invalid backup');
        return {store, from: 'previous successful artifact'};
      } catch (error) {
        throw new Error('previous store missing (404) and artifact recovery failed; refusing to reset history', {cause: error});
      }
    }
    throw new Error('previous store missing (404) after an earlier successful deployment; refusing to reset history');
  }
  if (response.status === 404) return {store: validateStore(JSON.parse(await readFile(seedPath, 'utf8'))), from: 'seed'};
  if (!response.ok) throw new Error('previous store HTTP ' + response.status);
  return {store: validateStore(await response.json()), from: 'deployed'};
}

export async function refresh(store, {now: fixedNow, fetchJson = getJson} = {}) {
  const {quotes, errors, now} = await collectQuotes(fetchJson, fixedNow ?? Date.now);
  const slot = Math.floor(now / SLOT) * SLOT;
  const ok = Object.keys(quotes);
  if (!ok.length) throw new Error('no source answered: ' + JSON.stringify(errors));
  for (const [series, quote] of Object.entries(quotes)) {
    applyObservation(store, series, slot, quote.rate);
    store.latest[series] = {slot_ms: slot, ...quote};
  }
  let reconstructed = 0;
  let reconstructError = null;
  try {
    reconstructed = addReconstructed(store, await reconstructMissing(store, fetchJson, now));
  } catch (error) {
    reconstructError = String(error.message).slice(0, 120);
  }
  const failed = SERIES.filter(series => errors[series]);
  const status = !quotes.gold ? 'gold_unavailable' : failed.length ? 'partial' : 'ok';
  store.collector = {attempted_ms: now, status};
  store.refresh = {
    updated_ms: now, status, source: 'github-actions', schedule_minutes: 5,
    series: Object.fromEntries(SERIES.map(series => [series, quotes[series] ? 'ok' : 'failed'])),
    errors, reconstructed_slots_added: reconstructed, reconstruct_error: reconstructError,
    stale_after_ms: STALE_AFTER_MS
  };
  store.updated_ms = now;
  compact(store, now);
  return store;
}

export async function writeSite(store, outDir, publicDir, now = store.updated_ms) {
  await rm(outDir, {recursive: true, force: true});
  await mkdir(outDir + '/data', {recursive: true});
  await cp(publicDir, outDir, {recursive: true});
  const indexPath = outDir + '/index.html';
  let html = await readFile(indexPath, 'utf8');
  html = html.replace('<meta name="data-source" content="api">', '<meta name="data-source" content="static">')
    .replace(/<footer>[^<]*<\/footer>/, '<footer>به‌روزرسانی خودکار با GitHub Actions تقریباً هر ۵ دقیقه (ممکن است با تأخیر انجام شود) · زمان‌ها به وقت تهران</footer>');
  await writeFile(indexPath, html);
  for (const range of Object.keys(RANGES)) {
    await writeFile(`${outDir}/data/${range}.json`, JSON.stringify(buildDashboard(store, range, now)));
  }
  await writeFile(outDir + '/data/store.json', JSON.stringify(store));
  await writeFile(outDir + '/data/status.json', JSON.stringify(store.refresh));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = Object.fromEntries(process.argv.slice(2).reduce((acc, v, i, all) => (v.startsWith('--') ? [...acc, [v.slice(2), all[i + 1]]] : acc), []));
  const {store, from} = await loadPrevious({url: args['previous-url'], seedPath: args.seed, allowSeed: args['allow-seed'] !== 'false',
    recoverPrevious: args['previous-run'] ? () => recoverArtifact(args['previous-run'], process.env.GITHUB_REPOSITORY) : undefined});
  console.log('previous store from', from, 'rows', store.rows.length);
  await refresh(store);
  await writeSite(store, args.out, new URL('../public', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
  console.log(JSON.stringify(store.refresh));
}
