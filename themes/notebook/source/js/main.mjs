const { summarize, shanghaiDate } = await import('./activity-core.mjs'+new URL(import.meta.url).search);

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const element = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
};

async function setupActivity() {
  const panel = $('[data-activity]');
  if (!panel) return;
  const status = $('#activity-status');
  let data;
  try {
    const response = await fetch('/data/activity.json');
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
      li.append(element('span', item.platform === 'github' ? 'GITHUB' : 'GITEE'));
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
  render();
}

function setupSearch() {
  const dialog = $('#search-dialog');
  const input = $('#search-input');
  const status = $('#search-status');
  const results = $('#search-results');
  let indexPromise;
  let sequence = 0;
  const load = () => indexPromise ||= fetch('/data/search.json').then(response => {
    if (!response.ok) throw new Error('加载失败');
    return response.json();
  }).catch(error => { indexPromise = null; throw error; });
  const open = () => { dialog.showModal(); input.focus(); };
  $('#search-open').addEventListener('click', open);
  $('#search-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => { if (event.target === dialog && (event.clientX < dialog.getBoundingClientRect().left || event.clientX > dialog.getBoundingClientRect().right || event.clientY < dialog.getBoundingClientRect().top || event.clientY > dialog.getBoundingClientRect().bottom)) dialog.close(); });
  document.addEventListener('keydown', event => {
    if (event.key === '/' && !/input|textarea|select/i.test(document.activeElement.tagName) && !document.activeElement.isContentEditable && !dialog.open) { event.preventDefault(); open(); }
  });
  input.addEventListener('input', async () => {
    const id = ++sequence;
    const query = input.value.trim().toLocaleLowerCase();
    results.replaceChildren();
    if (!query) { status.textContent = '输入关键词开始搜索。'; return; }
    status.textContent = '正在查找…';
    try {
      const index = await load();
      if (id !== sequence) return;
      const matches = index.filter(post => `${post.title} ${post.text} ${post.category}`.toLocaleLowerCase().includes(query));
      status.textContent = matches.length ? `找到 ${matches.length} 篇相关手记` : '还没有相关手记，试试其他关键词。';
      for (const post of matches) {
        const link = element('a', undefined, 'search-result');
        link.href = post.url;
        link.append(element('small', `${post.category} / ${post.date}`), element('strong', post.title), element('p', post.text.replace(/\s+/g, ' ').slice(0, 100) + '…'));
        results.append(link);
      }
    } catch { if (id === sequence) status.textContent = '搜索索引暂不可用，请修改关键词重试或前往手记页。'; }
  });
}

$('.archive-filters')?.addEventListener('click',event=>{
  const button=event.target.closest('[data-category]');
  if(!button) return;
  $$('[data-category]').forEach(node => node.setAttribute('aria-pressed', String(node === button)));
  $$('[data-note-category]').forEach(note => { note.hidden = button.dataset.category !== 'all' && note.dataset.noteCategory !== button.dataset.category; });
  const empty=$('#column-empty');
  if(empty) empty.hidden=$$('[data-note-category]').some(note=>!note.hidden);
});

async function setupColumns(){
  if(!$('#column-add')) return;
  const {loginAuthor,saveColumn,normalizeColumn}=await import('./columns-api.mjs'+new URL(import.meta.url).search);
  let authorization='';
  const dialog=$('#column-dialog'), login=$('#author-login'), create=$('#column-create'), status=$('#column-status');
  const message=(text,error=false)=>{status.textContent=text;status.classList.toggle('is-error',error);};
  $('#column-add').addEventListener('click',()=>{dialog.showModal();(authorization?$('#column-name'):$('#author-token')).focus();});
  $('#column-close').addEventListener('click',()=>dialog.close());
  $('#author-logout').addEventListener('click',()=>{authorization='';login.hidden=false;create.hidden=true;message('已退出作者登录。');});
  login.addEventListener('submit',async event=>{
    event.preventDefault();
    const candidate=$('#author-token').value.trim(), button=$('button[type=submit]',login);
    $('#author-token').value='';
    button.disabled=true;message('正在验证 GitHub 账号…');
    try{await loginAuthor(candidate);authorization=candidate;login.hidden=true;create.hidden=false;message('已连接，可以创建栏目。');$('#column-name').focus();}
    catch(error){message(error instanceof TypeError?'连接失败，请检查网络后重试。':error.message,true);}
    finally{button.disabled=false;}
  });
  create.addEventListener('submit',async event=>{
    event.preventDefault();
    const button=$('button[type=submit]',create),logout=$('#author-logout');
    try{
      const name=normalizeColumn($('#column-name').value);
      if($$('[data-category]').some(node=>node.dataset.category.normalize('NFKC').toLocaleLowerCase()===name.toLocaleLowerCase())) throw new Error('这个栏目已存在。');
      button.disabled=true;logout.disabled=true;message('正在保存栏目…');
      await saveColumn(authorization,name);
      const filter=element('button',name,'filter-button');filter.type='button';filter.dataset.category=name;filter.setAttribute('aria-pressed','false');
      $('.archive-filters').insertBefore(filter,$('#column-add'));
      $('#column-name').value='';
      message(`“${name}”已保存，网站正在自动发布。`);
    }catch(error){message(error instanceof TypeError?'保存失败，请检查网络后重试。':error.message,true);}
    finally{button.disabled=false;logout.disabled=false;}
  });
}

$$('.prose pre').forEach(pre => {
  const code = $('code', pre);
  if (!code) return;
  const button = element('button', '复制', 'copy-button');
  button.type = 'button';
  button.setAttribute('aria-label', '复制代码');
  button.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(code.textContent); button.textContent = '已复制'; }
    catch { button.textContent = '请选中代码复制'; }
    setTimeout(() => button.textContent = '复制', 1800);
  });
  pre.append(button);
});

setupSearch();
setupActivity();
setupColumns().catch(()=>{const status=$('#column-status');if(status)status.textContent='栏目管理加载失败，请刷新页面重试。';});
