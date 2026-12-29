(function () {
  'use strict';

  function repository(input = '') {
    const match = input.trim().match(/^(?:(?:https?:\/\/)?(?:www\.)?github\.com\/)?([\w-]+)\/([\w.-]+?)(?:\.git)?(?:\/(?:issues|pulls))?\/?(?:[?#].*)?$/i);
    if (!match || /^\.{1,2}$/.test(match[2])) {
      throw new Error('Enter owner/repository or a GitHub repository URL.');
    }
    return match[1] + '/' + match[2];
  }

  function exportRow(item, pulls) {
    const row = {
      [pulls ? 'PR' : 'Issue']: item.number,
      Title: item.title,
      State: pulls && item.merged_at ? 'merged' : item.state,
      Author: item.user?.login ?? '',
      Assignees: (item.assignees || []).map(user => user.login).join(', '),
      Labels: (item.labels || []).map(label => label.name ?? label).join(', '),
      Milestone: item.milestone?.title ?? '',
      ...(pulls ? {
        Draft: item.draft,
        Head: item.head?.ref,
        Base: item.base?.ref,
        Merged: item.merged_at
      } : {Comments: item.comments}),
      Created: item.created_at,
      Updated: item.updated_at,
      Closed: item.closed_at,
      URL: item.html_url
    };
    // Preserve long descriptions across cells within Excel's character and line limits.
    let body = item.body || '', part = 1;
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

  function failure(response, label) {
    const {status, headers} = response;
    if (status === 404) return 'Public repository not found. Check the owner and repository name.';
    if (status === 410) return 'This repository has disabled ' + label + '.';
    if (status === 429 || (status === 403 && headers.get('x-ratelimit-remaining') === '0')) {
      const reset = Number(headers.get('x-ratelimit-reset')) * 1000;
      const when = reset > Date.now() ? 'after ' + new Date(reset).toLocaleTimeString() : 'later';
      return 'GitHub request limit reached. Try again ' + when + '.';
    }
    return 'GitHub could not load ' + label + ' (' + status + '). Try again later.';
  }

  async function load(input, {kind = 'issues', state = 'open', limit = 50, signal, onProgress, request = fetch} = {}) {
    const repo = repository(input);
    const pulls = kind === 'pulls';
    const label = pulls ? 'pull requests' : 'issues';
    const url = new URL('https://api.github.com/repos/' + repo + (pulls ? '/pulls' : '/issues'));
    url.search = new URLSearchParams({state, per_page: 100, sort: 'created', direction: 'desc'});
    const rows = new Map();
    let remaining;
    for (let page = 1; rows.size < limit; page++) {
      onProgress?.(page, rows.size);
      url.searchParams.set('page', page);
      const response = await request(url.href, {signal, credentials: 'omit', referrerPolicy: 'no-referrer'});
      if (!response.ok) throw new Error(failure(response, label));
      const items = await response.json();
      for (const item of items) {
        if (pulls || !item.pull_request) rows.set(item.number, exportRow(item, pulls));
        if (rows.size === limit) break;
      }
      remaining = response.headers.get('x-ratelimit-remaining');
      const links = response.headers.get('link') || '';
      if (!items.length || !links.includes('rel="next"')) break;
      if (limit === Infinity && remaining !== null) {
        const last = links.match(/<([^>]+)>;\s*rel="last"/);
        const pages = last && Number(new URL(last[1]).searchParams.get('page'));
        if (pages > page + Number(remaining)) {
          throw new Error('All matching ' + label + ' would exceed GitHub’s hourly limit. Choose a smaller number.');
        }
      }
    }
    return {repo, rows: [...rows.values()], remaining};
  }

  const api = {repository, load, columns: kind => Object.keys(exportRow({}, kind === 'pulls'))};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.GitHubIssues = api;
})();
