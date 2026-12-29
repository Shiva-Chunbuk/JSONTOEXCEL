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

test('parses repository names, clone URLs and filtered issue lists', () => {
  for (const input of [` ${repo} `, `https://github.com/${repo}.git`,
    `github.com/${repo}/`, `https://github.com/${repo}/issues?q=is%3Aopen`]) {
    assert.equal(repository(input), repo);
  }
  for (const input of ['', 'owner', 'owner/..', 'org/repo/issues/5', 'owner/repo/pulls',
    'https://github.com.evil.example/org/repo', 'https://gitlab.com/org/repo']) {
    assert.throws(() => repository(input), /repository/i);
  }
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
