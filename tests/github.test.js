'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {repository, load} = require('../github.js');

const repo = 'Example-org/my.repo_2';
const issue = number => ({
  number, title: 'Issue ' + number, state: 'open', labels: [], assignees: [],
  user: null, milestone: null, body: null, comments: 0,
  html_url: `https://github.com/${repo}/issues/${number}`
});

test('parses repository names, clone URLs and filtered issue and PR lists', () => {
  for (const input of [` ${repo} `, `https://github.com/${repo}.git`,
    `github.com/${repo}/`, `https://github.com/${repo}/issues?q=is%3Aopen`,
    `https://github.com/${repo}/pulls?q=is%3Aclosed`]) {
    assert.equal(repository(input), repo);
  }
  for (const input of ['', 'owner', 'owner/..', 'org/repo/issues/5', 'owner/repo/pull/5',
    'https://github.com.evil.example/org/repo', 'https://gitlab.com/org/repo']) {
    assert.throws(() => repository(input), /repository/i);
  }
});

test('exports open, closed and merged pull requests with branches and draft status', async () => {
  const pull = {
    number: 6, title: 'Fix dates', user: {login: 'sam'}, state: 'open', draft: true,
    head: {ref: 'fix/dates'}, base: {ref: 'main'}, html_url: `https://github.com/${repo}/pull/6`
  };
  const date = '2026-02-10T10:25:00Z';
  const request = async href => {
    const url = new URL(href);
    assert.equal(url.origin + url.pathname, `https://api.github.com/repos/${repo}/pulls`);
    assert.equal(url.searchParams.get('state'), 'all');
    return Response.json([pull, {number: 5, state: 'closed', merged_at: null},
      {number: 4, state: 'closed', merged_at: date, draft: false}]);
  };
  const {rows} = await load(repo, {kind: 'pulls', state: 'all', request});
  assert.deepEqual(rows.map(row => [row.PR, row.State]), [[6, 'open'], [5, 'closed'], [4, 'merged']]);
  assert.equal(rows[0].URL, pull.html_url);
  assert.equal(rows[0].Head, 'fix/dates');
  assert.equal(rows[0].Base, 'main');
  assert.equal(rows[0].Draft, true);
  assert.equal(rows[2].Merged, date);
  assert.equal(rows[2].Draft, false);
  assert.ok(!('Issue' in rows[0]) && !('Comments' in rows[0]));
});

test('counts distinct issues across pages, skipping pull requests and stopping at the limit', async () => {
  const pages = [
    [issue(5), {number: 4, pull_request: {}}],
    [issue(5), issue(3), issue(2), issue(1)]
  ];
  const requested = [];
  const request = async href => {
    const url = new URL(href);
    assert.equal(url.origin + url.pathname, `https://api.github.com/repos/${repo}/issues`);
    assert.equal(url.searchParams.get('state'), 'all');
    requested.push(Number(url.searchParams.get('page')));
    const page = requested.length;
    assert.ok(page <= pages.length);
    url.searchParams.set('page', page + 1);
    return Response.json(pages[page - 1], {headers: {link: `<${url}>; rel="next"`}});
  };
  const result = await load(repo, {state: 'all', limit: 3, request});
  assert.equal(result.repo, repo);
  assert.deepEqual(requested, [1, 2]);
  assert.deepEqual(result.rows.map(row => row.Issue), [5, 3, 2]);
});

test('formats assignees and mixed labels, and leaves missing fields blank', async () => {
  const data = {...issue(7), user: {login: 'sam'}, milestone: {title: 'v1'},
    assignees: [{login: 'a'}, {login: 'b'}], labels: [{name: 'bug'}, 'help wanted']};
  const {rows: [row, empty]} = await load(repo, {request: async () => Response.json([data, issue(6)])});
  assert.equal(row.Author, 'sam');
  assert.equal(row.Assignees, 'a, b');
  assert.equal(row.Labels, 'bug, help wanted');
  assert.equal(row.Milestone, 'v1');
  assert.equal(row.URL, data.html_url);
  for (const key of ['Author', 'Assignees', 'Labels', 'Milestone', 'Description']) assert.equal(empty[key], '');
});

test('preserves emoji and line breaks when splitting descriptions across Excel cells', async () => {
  const body = 'a'.repeat(32766) + '🌏' + '\n'.repeat(254) + 'end';
  const {rows: [row]} = await load(repo, {request: async () => Response.json([{...issue(1), body}])});
  const parts = [row.Description, row['Description 2'], row['Description 3']];
  assert.equal(parts.join(''), body);
  for (const part of parts) {
    assert.ok(part.length <= 32767);
    assert.ok(part.split('\n').length <= 254);
    assert.doesNotMatch(part, /[\ud800-\udfff]/u);
  }
});

test('returns an empty list for empty repositories and pull-request-only pages', async () => {
  for (const items of [[], [{number: 1, pull_request: {}}]]) {
    const result = await load(repo, {request: async () => Response.json(items)});
    assert.deepEqual(result.rows, []);
  }
});

test('distinguishes missing repositories, disabled issues, rate limits and server errors', async () => {
  for (const [status, message, headers] of [
    [404, /not found/i], [410, /disabled/i], [429, /limit/i],
    [403, /limit/i, {'x-ratelimit-remaining': '0'}], [503, /503/]
  ]) {
    const request = async () => new Response(null, {status, headers});
    await assert.rejects(load(repo, {request}), message);
  }
  const request = async () => new Response(null, {status: 503});
  await assert.rejects(load(repo, {kind: 'pulls', request}), /pull requests \(503\)/);
});

test('stops before exhausting the quota on a repository that needs too many pages', async () => {
  const request = async () => Response.json([issue(5)], {headers: {
    'x-ratelimit-remaining': '2',
    link: '<https://api.github.com/repositories/123/issues?page=2>; rel="next", <https://api.github.com/repositories/123/issues?page=9>; rel="last"'
  }});
  await assert.rejects(load(repo, {limit: Infinity, request}), /hourly limit/);
  const result = await load(repo, {limit: 1, request});
  assert.equal(result.remaining, '2');
  assert.equal(result.rows.length, 1);
});
