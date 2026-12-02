// The CI workflow and .gitignore are easy to lose in a merge. These are the parts that protect main and local secrets.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = path => readFileSync(new URL('../../../' + path, import.meta.url), 'utf8');
const workflow = read('.github/workflows/site.yml');
const job = name => workflow.match(new RegExp(`\\n  ${name}:\\n[\\s\\S]*?(?=\\n  [a-z]+:\\n|$)`))?.[0] ?? '';

test('the server job runs the database tests against Postgres and fails when they were skipped', () => {
  const server = job('server');
  assert.match(server, /image: postgres:17/);
  assert.match(server, /npm run -s test:server/);
  assert.match(server, /pass \[1-9\]/, 'a run with every test skipped must not pass');
});

test('database changes start the workflow on pull requests and on main', () => {
  const paths = workflow.match(/^\s+paths: .*$/gm) ?? [];
  assert.equal(paths.length, 2);
  for (const line of paths) for (const path of ['"db/**"', '"test/server/**"', '"scripts/db-*.mjs"', '"catalog/**"', '"scripts/seed-demo-catalog.mjs"']) {
    assert.ok(line.includes(path), path + ' missing in ' + line.trim().slice(0, 30));
  }
});

test('AD-008: automerge waits for both test jobs and a person\'s approval of the tested commit', () => {
  const automerge = job('automerge');
  assert.match(automerge, /needs: \[test, server\]/);
  assert.match(automerge, /- name: Require a person's approval of the tested commit\n\s+id: approval/);
  assert.match(automerge, /\.commit_id == \$sha/);
  assert.match(automerge, /- name: Merge the ready commit that was tested\n\s+if: steps\.approval\.outputs\.approved == 'true'/);
  assert.match(automerge, /!github\.event\.pull_request\.draft/);
  assert.match(automerge, /--json labels,isDraft/);
  assert.match(automerge, /--match-head-commit "\$SHA"/);
  assert.doesNotMatch(automerge, /gh pr ready/);
  assert.match(workflow, /pull_request_review:\n\s+types: \[submitted\]/);
});

test('draft PRs skip only browser shards and ready PRs still require the full matrix', () => {
  assert.match(workflow, /pull_request:\n\s+types: \[opened, reopened, synchronize, ready_for_review, converted_to_draft\]/);
  assert.match(workflow, /github\.run_attempt == '1' &&\s+\(github\.event_name == 'pull_request'/);
  assert.match(workflow, /cancel-in-progress: \$\{\{ github\.run_attempt == '1' && github\.event_name == 'pull_request' \}\}/);
  const browser = job('browser');
  assert.match(browser, /!github\.event\.pull_request\.draft/);
  assert.match(browser, /suite: \[fast-route, desktop-journey, phone-journey, desktop-scenarios, phone-scenarios, overflow\]/);
  const gate = job('test');
  assert.match(gate, /needs: browser/);
  assert.match(gate, /if \[\[ "\$DRAFT_PR" == true \]\]; then\s+test "\$BROWSER_RESULT" = skipped\s+else\s+test "\$BROWSER_RESULT" = success/);
  assert.match(gate, /run: npm test/);
  assert.match(gate, /run: sh scripts\/build-site\.sh/);
});

test('the browser flow runs with the demo catalogue and the curation flag', () => {
  const browser = job('browser');
  assert.match(browser, /node scripts\/seed-demo-catalog\.mjs/);
  assert.match(browser, /SPACE_CURATION_ENABLED: "1"/);
});

test('.gitignore keeps local secrets, local data and catalogue databases out of the repository', () => {
  const ignored = read('.gitignore').split('\n');
  for (const rule of ['.env', '.env.*', '!.env.example', '.data/', '.claude/', '/catalog/*.sqlite*', '/catalog/.demo-*/']) {
    assert.ok(ignored.includes(rule), rule + ' is not ignored');
  }
});
