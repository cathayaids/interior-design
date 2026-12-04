import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { openCatalog } from '../../server/catalog-db.js';

const catalogModule = new URL('../../server/catalog-db.js', import.meta.url).href;

function worker(source, args) {
  const child = spawn(process.execPath, ['--no-warnings', '--input-type=module', '-e', source, ...args], {
    env: { PATH: process.env.PATH }, stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  });
  const closed = once(child, 'close');
  let output = '';
  child.stdout.on('data', b => { output += b; });
  child.stderr.on('data', b => { output += b; });
  const ready = new Promise((ok, fail) => {
    child.once('message', ok);
    child.once('error', fail);
    child.once('close', () => fail(new Error('worker exited before ready: ' + output)));
  });
  return { child, closed, ready, output: () => output };
}

async function fixture(mode) {
  const dir = await mkdtemp(join(tmpdir(), 'catalog-contention-'));
  const path = join(dir, 'catalog.sqlite');
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA journal_mode=${mode}; CREATE TABLE probe(value INTEGER); INSERT INTO probe VALUES(42);`);
  db.close();
  return { dir, path };
}

test('a catalogue reader waits for a short exclusive lock instead of failing immediately', { timeout: 15000 }, async () => {
  const { dir, path } = await fixture('DELETE');
  const writer = worker(`
    import { DatabaseSync } from 'node:sqlite';
    const db = new DatabaseSync(process.argv[1]);
    db.exec('BEGIN EXCLUSIVE; UPDATE probe SET value=43');
    process.send('locked');
    process.once('message', () => setTimeout(() => {
      db.exec('COMMIT'); db.close(); process.disconnect();
    }, 500));
  `, [path]);
  let db;
  try {
    assert.equal(await writer.ready, 'locked');
    writer.child.send('release shortly');
    db = openCatalog({ dbPath: path });
    assert.equal(db.prepare('SELECT value FROM probe').get().value, 43);
    assert.equal((await writer.closed)[0], 0, writer.output());
  } finally {
    db?.close();
    if (writer.child.exitCode === null) writer.child.kill('SIGKILL');
    await writer.closed;
    await rm(dir, { recursive: true, force: true });
  }
});

test('four processes can repeatedly open/read/close the same WAL catalogue without SQLITE_BUSY', { timeout: 60000 }, async () => {
  const { dir, path } = await fixture('WAL');
  const workers = Array.from({ length: 4 }, () => worker(`
    import { openCatalog } from ${JSON.stringify(catalogModule)};
    process.send('ready');
    process.once('message', () => {
      let failures = 0;
      const messages = new Set();
      for (let i=0; i<3000; i++) {
        let db;
        try {
          db = openCatalog({ dbPath: process.argv[1] });
          if (db.prepare('SELECT value FROM probe').get().value !== 42) throw new Error('unexpected data');
        } catch (error) { failures++; messages.add(error.message); }
        finally {
          try { db?.close(); } catch (error) { failures++; messages.add(error.message); }
        }
      }
      console.log(JSON.stringify({ failures, messages: [...messages] }));
      process.exitCode = failures ? 1 : 0;
      process.disconnect();
    });
  `, [path]));
  try {
    await Promise.all(workers.map(w => w.ready));
    for (const w of workers) w.child.send('start');
    const results = await Promise.all(workers.map(async w => ({ exit: (await w.closed)[0], output: w.output() })));
    assert.deepEqual(results.map(r => r.exit), [0,0,0,0], JSON.stringify(results));
    for (const r of results) assert.equal(JSON.parse(r.output).failures, 0);
  } finally {
    for (const w of workers) if (w.child.exitCode === null) w.child.kill('SIGKILL');
    await Promise.all(workers.map(w => w.closed));
    await rm(dir, { recursive: true, force: true });
  }
});
