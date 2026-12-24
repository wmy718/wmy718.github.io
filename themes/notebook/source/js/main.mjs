let activityRequest, redrawCalendar;
const { summarize, shanghaiDate } = await import('./activity-core.mjs' + new URL(import.meta.url).search);

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const element = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
};

function setupZoomGuard() {
  window.addEventListener('wheel', event => {
    if (event.ctrlKey || event.metaKey) event.preventDefault();
  }, { passive: false });
  document.addEventListener('keydown', event => {
    if (!(event.ctrlKey || event.metaKey)) return;
    if (['+', '-', '=', '_', '0'].includes(event.key) || ['NumpadAdd', 'NumpadSubtract', 'Numpad0'].includes(event.code)) {
      event.preventDefault();
    }
  });
  document.addEventListener('gesturestart', event => event.preventDefault(), { passive: false });
  document.addEventListener('gesturechange', event => event.preventDefault(), { passive: false });
}

async function setupActivity() {
  const panel = $('[data-activity]');
  if (!panel) return;
  const status = $('#activity-status');
  let data;
  try {
    const response = await loadActivity();
    if (!response.ok) throw new Error('数据不可用');
    data = await response.json();
  } catch {
    status.textContent = '记录暂时无法读取，请刷新重试，或直接查看 GitHub / Gitee。';
    $$('button,select', panel).forEach(control => { control.disabled = true; });
    return;
  }
  const entries = Object.values(data.sources).flatMap(source => source.commits || []);
  const today = shanghaiDate(new Date());
  const currentYear = Number(today.slice(0, 4));
  const firstYear = Math.min(currentYear, ...entries.map(entry => Number(entry.date.slice(0, 4))));
  const yearSelect = $('#activity-year');
  yearSelect.replaceChildren();
  for (let year = currentYear; year >= firstYear; year--) yearSelect.add(new Option(String(year), String(year)));
  let source = 'all';
  let selectedDay;

  function showDay(date, summary, button) {
    $$('#heatmap button[aria-pressed=true]').forEach(node => node.setAttribute('aria-pressed', 'false'));
    button?.setAttribute('aria-pressed', 'true');
    const items = summary.days[date] || [];
    $('#day-summary').textContent = `${date} · ${items.length} 次提交${source === 'all' ? '（跨平台去重）' : ''}`;
    const list = $('#day-commits');
    list.replaceChildren();
    if (!items.length) list.append(element('li', '这一天没有统计范围内的代码提交。'));
    for (const item of items) {
      const li = element('li');
      li.append(element('span', item.platform === 'blog' ? '博客发布' : item.platform === 'github' ? 'GitHub' : 'Gitee'));
      const link = element('a', `${item.message} ↗`);
      link.href = item.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      li.append(link, element('span', `${item.repo} · ${item.sha.slice(0, 7)}`));
      list.append(li);
    }
    $('#day-details').open = true;
    selectedDay = date;
  }

  function render() {
    const year = Number(yearSelect.value);
    const summary = summarize(entries.filter(entry => entry.date <= today), year, source);
    $('#total-count').textContent = summary.total;
    $('#active-days').textContent = summary.activeDays;
    $('#longest-streak').textContent = summary.longest;
    const grid = $('#heatmap');
    grid.replaceChildren();
    const start = new Date(Date.UTC(year, 0, 1));
    const offset = (start.getUTCDay() + 6) % 7;
    const count = (Date.UTC(year + 1, 0, 1) - start.getTime()) / 86400000;
    const columns = Math.ceil((count + offset) / 7);
    const monthRow = $('#heatmap-months');
    monthRow.replaceChildren();
    for (let month = 0; month < 12; month++) {
      const dayIndex = Math.floor((Date.UTC(year, month, 1) - start.getTime()) / 86400000);
      const label = element('span', `${month + 1}月`);
      label.style.left = `${Math.floor((dayIndex + offset) / 7) / columns * 100}%`;
      monthRow.append(label);
    }
    const activeButtons = [];
    for (let index = 0; index < columns * 7; index++) {
      const date = new Date(start.getTime() + (index - offset) * 86400000).toISOString().slice(0, 10);
      if (index < offset || index >= count + offset || date > today) {
        const cell = element('span');
        cell.className = index < offset || index >= count + offset ? 'blank' : 'future';
        cell.setAttribute('aria-hidden', 'true');
        grid.append(cell);
        continue;
      }
      const total = (summary.days[date] || []).length;
      const button = element('button');
      button.type = 'button';
      button.dataset.date = date;
      button.dataset.level = total === 0 ? '0' : total < 2 ? '1' : total < 4 ? '2' : total < 7 ? '3' : '4';
      button.setAttribute('aria-label', `${date}，${total} 次提交`);
      button.setAttribute('aria-pressed', 'false');
      button.title = `${date} · ${total} 次提交`;
      button.tabIndex = -1;
      button.addEventListener('click', () => {
        activeButtons.forEach(node => node.tabIndex = -1);
        button.tabIndex = 0;
        showDay(date, summary, button);
      });
      grid.append(button);
      activeButtons.push(button);
    }
    grid.onkeydown = event => {
      const index = activeButtons.indexOf(document.activeElement);
      if (index === -1) return;
      const step = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 }[event.key];
      let next;
      if (step !== undefined) next = Math.max(0, Math.min(activeButtons.length - 1, index + step));
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = activeButtons.length - 1;
      else return;
      event.preventDefault();
      activeButtons[index].tabIndex = -1;
      activeButtons[next].tabIndex = 0;
      activeButtons[next].focus();
    };
    const initial = activeButtons.find(button => button.dataset.date === selectedDay) || [...activeButtons].reverse().find(button => summary.days[button.dataset.date]) || activeButtons.at(-1);
    if (initial) initial.tabIndex = 0;
    if (selectedDay && initial) showDay(initial.dataset.date, summary, initial);
    const scroller = $('.heatmap-scroll', panel);
    if (scroller && !selectedDay) {
      requestAnimationFrame(() => { scroller.scrollLeft = scroller.scrollWidth; });
    }
    const sourceNames = source === 'all' ? ['github', 'gitee'] : [source];
    status.textContent = sourceNames.map(key => {
      const s = data.sources[key];
      const name = key === 'github' ? 'GitHub' : 'Gitee';
      if (!s?.updatedAt) return `${name} 尚未同步成功`;
      const date = new Date(s.updatedAt).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
      return `${name} ${s.stale ? '同步失败，保留快照' : '已同步'} ${date}`;
    }).join(' · ');
  }
  $$('[data-source]', panel).forEach(button => button.addEventListener('click', () => {
    source = button.dataset.source;
    $$('[data-source]', panel).forEach(node => node.setAttribute('aria-pressed', String(node === button)));
    render();
  }));
  yearSelect.addEventListener('change', render);
  redrawCalendar = next => {
    data = next;
    entries.splice(0, entries.length, ...Object.values(data.sources).flatMap(s => s.commits || []));
    render();
  };
  render();
}

function setupSearch() {
  const dialog = $('#search-dialog');
  const input = $('#search-input');
  const status = $('#search-status');
  const results = $('#search-results');
  if (!dialog || !input) return;
  let indexPromise;
  let sequence = 0;
  const load = () => indexPromise ||= fetch('/data/search.json').then(response => {
    if (!response.ok) throw new Error('加载失败');
    return response.json();
  }).catch(error => { indexPromise = null; throw error; });
  const renderList = (matches, isDefault = false) => {
    results.replaceChildren();
    if (!matches.length) {
      status.textContent = isDefault ? '暂无手记。' : '没有匹配的手记，试试其他关键词。';
      return;
    }
    status.textContent = isDefault ? `最近 ${matches.length} 篇手记，可输入关键词筛选` : `找到 ${matches.length} 篇相关手记`;
    for (const post of matches) {
      const link = element('a', undefined, 'search-result');
      link.href = post.url;
      link.append(element('small', `${post.category} / ${post.date}`), element('strong', post.title), element('p', post.text.replace(/\s+/g, ' ').slice(0, 100) + '…'));
      results.append(link);
    }
  };
  const run = async () => {
    const id = ++sequence;
    const query = input.value.trim().toLocaleLowerCase();
    status.textContent = query ? '正在查找…' : '正在读取最近手记…';
    try {
      const index = await load();
      if (id !== sequence) return;
      if (!query) { renderList(index.slice(0, 5), true); return; }
      const matches = index.filter(post => `${post.title} ${post.text} ${post.category}`.toLocaleLowerCase().includes(query));
      renderList(matches, false);
    } catch { if (id === sequence) status.textContent = '搜索索引暂不可用，请稍后重试或前往手记页。'; }
  };
  const open = () => { dialog.showModal(); input.focus(); run(); };
  $('#search-open')?.addEventListener('click', open);
  $('#search-close')?.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
  document.addEventListener('keydown', event => {
    if (event.key === '/' && !/input|textarea|select/i.test(document.activeElement?.tagName || '') && !document.activeElement?.isContentEditable && !dialog.open) { event.preventDefault(); open(); }
  });
  input.addEventListener('input', run);
}

const noteRows = $$('[data-note-category]');
if ($('.archive-filters')) {
  let category = new URLSearchParams(location.search).get('category') || 'all', page = 1;
  if (!$$('[data-category]').some(n => n.dataset.category === category)) category = 'all';
  $$('[data-category]').forEach(n => n.setAttribute('aria-pressed', String(n.dataset.category === category)));
  const nav = element('nav', undefined, 'note-pagination'); nav.setAttribute('aria-label', '笔记分页'); $('.archive-list').after(nav);
  function renderNotes() {
    const rows = noteRows.filter(n => category === 'all' || n.dataset.noteCategory === category);
    const total = Math.max(1, Math.ceil(rows.length / 10));
    page = Math.min(page, total);
    noteRows.forEach(n => n.hidden = true);
    rows.slice((page - 1) * 10, page * 10).forEach(n => n.hidden = false);
    $('#column-empty').hidden = rows.length > 0;
    nav.replaceChildren();
    for (let i = 1; i <= total; i++) {
      const b = element('button', String(i));
      b.type = 'button';
      b.setAttribute('aria-current', i === page ? 'page' : 'false');
      b.onclick = () => { page = i; renderNotes(); };
      nav.append(b);
    }
  }
  $('.archive-filters').addEventListener('click', e => {
    const b = e.target.closest('[data-category]');
    if (!b) return;
    category = b.dataset.category;
    page = 1;
    $$('[data-category]').forEach(n => n.setAttribute('aria-pressed', String(n === b)));
    renderNotes();
  });
  renderNotes();
}

$$('.prose pre').forEach(pre => {
  const code = $('code', pre);
  if (!code) return;
  const button = element('button', '复制', 'copy-button');
  button.type = 'button';
  button.setAttribute('aria-label', '复制代码');
  button.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(code.textContent); button.textContent = '已复制 ✓'; button.classList.add('copied'); }
    catch { button.textContent = '请选中复制'; }
    setTimeout(() => { button.textContent = '复制'; button.classList.remove('copied'); }, 1800);
  });
  pre.append(button);
});

setupZoomGuard();
setupSearch();
setupActivity();
if ($('.commit-timeline') || $('[data-activity]')) {
  refreshTimelines();
  let lastCheck = Date.now();
  async function checkUpdates() {
    if (document.hidden || Date.now() - lastCheck < 15000) return;
    lastCheck = Date.now();
    try {
      const data = await (await loadActivity()).json();
      const before = JSON.stringify(Object.values(data.sources).map(s => s.commits?.map(c => c.sha)));
      await refreshProjects(data);
      activityRequest = Promise.resolve({ ok: true, json: async () => structuredClone(data) });
      if (before !== JSON.stringify(Object.values(data.sources).map(s => s.commits?.map(c => c.sha)))) {
        redrawCalendar?.(data);
        await refreshTimelines();
      }
    } catch {}
  }
  document.addEventListener('visibilitychange', checkUpdates);
  setInterval(checkUpdates, 90000);
}

const selectedProject = new URLSearchParams(location.search).get('repo');
if (selectedProject) {
  const row = $$('[data-project]').find(n => n.dataset.project === selectedProject);
  if (row) {
    const readme = $('details', row);
    if (readme) readme.open = true;
    row.scrollIntoView({ block: 'start' });
  }
}

function loadActivity() {
  const read = async response => { if (!response.ok) throw Error('activity'); return response.json(); };
  const snapshot = () => fetch('/data/activity.json', { cache: 'no-cache' }).then(read);
  const live = () => fetch('https://minyu-blog-author.reassuringfly4.chatgpt.site/api/activity', { signal: AbortSignal.timeout(4000) }).then(read);
  return activityRequest ||= Promise.allSettled([snapshot(), live()]).then(async ([saved, fresh]) => {
    if (saved.status !== 'fulfilled' && fresh.status !== 'fulfilled') throw Error('activity');
    const data = saved.value || fresh.value;
    if (fresh.value && saved.value) {
      for (const key of ['github', 'gitee']) {
        const latest = fresh.value.sources[key], baseline = saved.value.sources[key];
        if (latest?.account === baseline?.account && (!latest?.stale && (baseline?.stale || Date.parse(latest.updatedAt) >= Date.parse(baseline.updatedAt)))) data.sources[key] = latest;
      }
    }
    await refreshProjects(data);
    return { ok: true, json: async () => structuredClone(data) };
  });
}

async function refreshTimelines() {
  try {
    const response = await loadActivity(), data = await response.json();
    for (const timeline of $$('.commit-timeline')) {
      const home = !!timeline.closest('.recent-commits-section');
      const algorithm = location.pathname.startsWith('/algorithms');
      const entries = Object.entries(data.sources).filter(([key]) => home || key === (algorithm ? 'gitee' : 'github')).flatMap(([, v]) => v.commits || []).sort((a, b) => Date.parse(b.timestamp || b.date) - Date.parse(a.timestamp || a.date));
      const seen = new Set();
      const selected = entries.filter(e => { if (seen.has(e.sha)) return false; seen.add(e.sha); return true; }).slice(0, home ? 6 : 3);
      if (!selected.length) continue;
      timeline.replaceChildren();
      const days = new Map();
      for (const c of selected) {
        const day = c.timestamp ? shanghaiDate(c.timestamp) : c.date;
        if (!days.has(day)) {
          const li = element('li', undefined, 'timeline-day');
          const heading = element('h3', day, 'timeline-date'), rows = element('div', undefined, 'timeline-entries');
          li.append(heading, rows);
          timeline.append(li);
          days.set(day, rows);
        }
        const source = data.sources[c.platform] || {}, repo = source.repositories?.find(r => r.name === c.repo);
        const article = element('article', undefined, 'timeline-entry');
        const action = element('div', undefined, 'timeline-action');
        action.append(element('span', c.platform === 'blog' ? '发布博客更新' : '↑ 提交到 ' + (source.account || '') + '/' + c.repo + (repo?.branch ? ' 的 ' + repo.branch + ' 分支' : '')), element('span', c.platform === 'blog' ? '博客发布' : c.platform === 'github' ? 'GitHub' : 'Gitee', 'timeline-platform'));
        const row = element('div', undefined, 'timeline-commit');
        if (source.avatar) {
          const avatar = element('img', undefined, 'commit-avatar');
          avatar.src = source.avatar;
          avatar.alt = '作者头像';
          avatar.width = 24;
          avatar.height = 24;
          row.append(avatar);
        }
        if (c.platform !== 'blog') {
          const sha = element('a', c.sha.slice(0, 7), 'commit-sha');
          sha.href = c.url;
          sha.target = '_blank';
          sha.rel = 'noopener noreferrer';
          row.append(sha);
        }
        const message = element('a', c.message, 'commit-message');
        message.href = c.url;
        message.target = '_blank';
        message.rel = 'noopener noreferrer';
        row.append(message, element('time', new Date(c.timestamp || c.date).toLocaleTimeString('zh-CN', { timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit' }), 'commit-clock'));
        article.append(action, row);
        days.get(day).append(article);
      }
    }
    const latest = Object.values(data.sources).flatMap(s => s.commits || []).sort((a, b) => Date.parse(b.timestamp || b.date) - Date.parse(a.timestamp || a.date))[0];
    const hero = $('.hero-links .quiet-link');
    if (hero && latest && latest.platform !== 'blog') hero.href = latest.platform === 'gitee' ? '/algorithms/' : '/projects/?repo=' + encodeURIComponent(latest.repo) + '#project-' + encodeURIComponent(latest.repo);
    const ghCard = $('[data-latest-github-repo]');
    const latestRepo = (data.sources.github?.repositories || []).slice().sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0) || a.name.localeCompare(b.name))[0];
    if (ghCard && latestRepo) {
      ghCard.href = latestRepo.url;
      const titleEl = $('[data-repo-title]', ghCard), descEl = $('[data-repo-desc]', ghCard);
      const displayName = latestRepo.name === '-' ? '毕业设计' : (latestRepo.title || latestRepo.name);
      if (titleEl) { titleEl.textContent = displayName + ' '; titleEl.append(element('span', '↗')); }
      if (descEl) descEl.textContent = latestRepo.description ? latestRepo.description.slice(0, 42) : '最近更新的 GitHub 项目';
    }
  } catch {}
}

async function updateGithub(gh) {
  const get = async path => {
    const response = await fetch('https://api.github.com/' + path, { signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw Error('github');
    return response.json();
  };
  const account = gh.account.toLowerCase();
  const repos = await get('users/' + encodeURIComponent(account) + '/repos?sort=pushed&per_page=100');
  const changed = repos.filter(r => !r.private && !r.fork && r.name !== account + '.github.io' &&
    !gh.repositories.some(old => old.name === r.name && old.updatedAt === r.pushed_at));
  const commits = new Map(gh.commits.map(c => [c.sha, c]));
  const results = await Promise.allSettled(changed.slice(0, 8).map(async r => {
    const items = await get('repos/' + encodeURIComponent(account) + '/' + encodeURIComponent(r.name) + '/commits?per_page=100&sha=' + encodeURIComponent(r.default_branch));
    for (const c of items) {
      if (c.author?.login?.toLowerCase() !== account || commits.has(c.sha)) continue;
      const timestamp = c.commit.committer.date;
      commits.set(c.sha, { platform: 'github', repo: r.name, sha: c.sha, url: c.html_url, message: c.commit.message.split('\n')[0], timestamp, date: shanghaiDate(c.commit.author.date) });
    }
    const repo = { name: r.name, title: r.name, description: r.description || '', url: r.html_url, branch: r.default_branch, updatedAt: r.pushed_at, stars: r.stargazers_count };
    const old = gh.repositories.find(x => x.name === r.name);
    if (old) Object.assign(old, repo); else gh.repositories.push(repo);
  }));
  gh.commits = [...commits.values()].sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
  if (results.length === changed.length && results.every(r => r.status === 'fulfilled')) {
    gh.updatedAt = new Date().toISOString(); gh.stale = false; gh.error = null;
  }
}

async function refreshProjects(data) {
  await Promise.allSettled([updateGithub(data.sources.github), updateGitee(data.sources.gitee)]);
}

async function updateGitee(gt) {
  const repo = gt.repositories[0];
  const root = 'https://gitee.com/' + encodeURIComponent(gt.account) + '/' + encodeURIComponent(repo.name);
  const response = await fetch(root.replace('gitee.com/', 'gitee.com/api/v5/repos/') + '/commits?sha=' + encodeURIComponent(repo.branch) + '&per_page=30', { cache: 'no-store', signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw Error('gitee');
  const commits = new Map(gt.commits.map(c => [c.sha, c]));
  for (const c of await response.json()) {
    if (c.author?.login?.toLowerCase() !== gt.account.toLowerCase() || commits.has(c.sha)) continue;
    commits.set(c.sha, { platform: 'gitee', repo: repo.name, sha: c.sha, url: root + '/commit/' + c.sha, message: c.commit.message.split('\n')[0], timestamp: c.commit.committer.date, date: shanghaiDate(c.commit.author.date) });
  }
  gt.commits = [...commits.values()].sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
  gt.updatedAt = new Date().toISOString(); gt.stale = false; gt.error = null;
}
