(function () {
  'use strict';

  function repository(input) {
    const match = input.trim().match(/^(?:(?:https?:\/\/)?(?:www\.)?github\.com\/)?([\w-]+)\/([\w.-]+?)(?:\.git)?(?:\/issues)?\/?(?:[?#].*)?$/i);
    if (!match || /^\.{1,2}$/.test(match[2])) {
      throw new Error('Enter owner/repository or a GitHub repository URL.');
    }
    return match[1] + '/' + match[2];
  }

  function issueRow(issue) {
    const row = {
      Issue: issue.number,
      Title: issue.title,
      State: issue.state,
      Author: issue.user?.login ?? '',
      Assignees: issue.assignees.map(user => user.login).join(', '),
      Labels: issue.labels.map(label => label.name ?? label).join(', '),
      Milestone: issue.milestone?.title ?? '',
      Comments: issue.comments,
      Created: issue.created_at,
      Updated: issue.updated_at,
      Closed: issue.closed_at,
      URL: issue.html_url
    };
    // Preserve long descriptions across cells within Excel's character and line limits.
    let body = issue.body || '', part = 1;
    do {
      let end = Math.min(body.length, 32767);
      if (end < body.length && /[\ud800-\udbff]/.test(body[end - 1])) end--;
      const lines = body.slice(0, end).split('\n', 254);
      const text = lines.join('\n');
      row[part === 1 ? 'Description' : 'Description ' + part] = text;
      body = body.slice(text.length);
      part++;
    } while (body);
    return row;
  }

  function failure(response) {
    const {status, headers} = response;
    if (status === 404) return 'Public repository not found. Check the owner and repository name.';
    if (status === 410) return 'Issues are disabled for this repository.';
    if (status === 429 || (status === 403 && headers.get('x-ratelimit-remaining') === '0')) {
      const reset = Number(headers.get('x-ratelimit-reset')) * 1000;
      const when = reset > Date.now() ? 'after ' + new Date(reset).toLocaleTimeString() : 'later';
      return 'GitHub request limit reached. Try again ' + when + '.';
    }
    return 'GitHub could not load issues (' + status + '). Try again later.';
  }

  async function load(input, {state = 'open', limit = 50, signal, onProgress, request = fetch} = {}) {
    const repo = repository(input);
    const url = new URL('https://api.github.com/repos/' + repo + '/issues');
    url.search = new URLSearchParams({state, per_page: 100, sort: 'created', direction: 'desc'});
    const issues = new Map();
    let remaining;
    for (let page = 1; issues.size < limit; page++) {
      onProgress?.(page, issues.size);
      url.searchParams.set('page', page);
      const response = await request(url.href, {signal, credentials: 'omit', referrerPolicy: 'no-referrer'});
      if (!response.ok) throw new Error(failure(response));
      const items = await response.json();
      for (const issue of items) {
        if (!issue.pull_request) issues.set(issue.number, issueRow(issue));
        if (issues.size === limit) break;
      }
      remaining = response.headers.get('x-ratelimit-remaining');
      const links = response.headers.get('link') || '';
      if (!items.length || !links.includes('rel="next"')) break;
      if (limit === Infinity && remaining !== null) {
        const last = links.match(/<([^>]+)>;\s*rel="last"/);
        const pages = last && Number(new URL(last[1]).searchParams.get('page'));
        if (pages > page + Number(remaining)) {
          throw new Error('All matching issues would exceed GitHub’s hourly limit. Choose a smaller number.');
        }
      }
    }
    return {repo, rows: [...issues.values()], remaining};
  }

  const api = {repository, load};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.GitHubIssues = api;
})();
