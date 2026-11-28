export function shanghaiDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error('无效提交日期');
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

export function normalizeCommit(item, platform, account, repo, emails = []) {
  const author = item.commit?.author;
  if (!item.sha || !author?.date) return null;
  const owned = item.author?.login?.toLowerCase() === account.toLowerCase() || emails.some(email => email.toLowerCase() === author.email?.toLowerCase());
  if (!owned) return null;
  return { sha: item.sha, date: shanghaiDate(author.date), timestamp: new Date(item.commit.committer?.date || author.date).toISOString(), platform, repo, message: (item.commit.message || '').split('\n')[0], url: `https://${platform === 'github' ? 'github.com' : 'gitee.com'}/${account}/${repo}/commit/${item.sha}` };
}

export function summarize(entries, year, platform = 'all') {
  const unique = new Map();
  for (const entry of entries) {
    if (Number(entry.date.slice(0, 4)) !== Number(year) || (platform !== 'all' && entry.platform !== platform)) continue;
    if (!unique.has(entry.sha)) unique.set(entry.sha, entry);
  }
  const days = {};
  for (const entry of unique.values()) (days[entry.date] ??= []).push(entry);
  let longest = 0, streak = 0, previous = 0;
  for (const date of Object.keys(days).sort()) {
    const timestamp = Date.parse(`${date}T00:00:00Z`);
    streak = timestamp - previous === 86400000 ? streak + 1 : 1;
    longest = Math.max(longest, streak);
    previous = timestamp;
  }
  return { total: unique.size, activeDays: Object.keys(days).length, longest, days };
}

export async function paginate(load, size = 100) {
  const result = [];
  for (let page = 1; ; page++) {
    const items = await load(page);
    if (!Array.isArray(items)) throw new Error('接口返回格式异常');
    result.push(...items);
    if (items.length < size) return result;
    if (page >= 1000) throw new Error('历史超过分页上限，本次数据未覆盖旧快照');
  }
}

export function mergeSource(previous, fresh, error) {
  if (fresh) return { ...fresh, stale: false, error: null };
  return { commits: [], repositories: [], updatedAt: null, ...previous, stale: true, error };
}
