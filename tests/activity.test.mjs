import test from 'node:test';
import assert from 'node:assert/strict';
import { shanghaiDate, summarize, normalizeCommit, paginate, mergeSource } from '../tools/activity.mjs';

test('UTC 午夜边界按上海日期归档', () => {
  assert.equal(shanghaiDate('2026-12-31T17:00:00Z'), '2027-01-01');
});
test('相同 SHA 跨平台去重，来源视图保留', () => {
  const entries = [{ sha: 'abc', date: '2026-11-25', platform: 'github' }, { sha: 'abc', date: '2026-11-25', platform: 'gitee' }, { sha: 'def', date: '2026-11-26', platform: 'gitee' }];
  assert.equal(summarize(entries, 2026).total, 2);
  assert.equal(summarize(entries, 2026, 'gitee').total, 2);
  assert.equal(summarize(entries, 2026, 'github').total, 1);
  assert.equal(summarize(entries, 2026).longest, 2);
});
test('隔天与跨年正确计算，空年为零', () => {
  const entries = ['2025-12-31', '2026-01-01', '2026-01-03'].map((date, i) => ({ date, sha: String(i), platform: 'gitee' }));
  assert.equal(summarize(entries, 2026).longest, 1);
  assert.equal(summarize(entries, 2027).total, 0);
});
test('排除别人提交，账号忽略大小写，支持明确邮箱', () => {
  const c = { sha: 'abc', author: { login: 'other' }, commit: { author: { date: '2026-11-25T22:00:00Z', email: 'other@example.com' }, message: 'test' } };
  assert.equal(normalizeCommit(c, 'github', 'me', 'repo', []), null);
  c.author.login = 'ME';
  assert.equal(normalizeCommit(c, 'github', 'me', 'repo', []).date, '2026-11-26');
  c.author = null;
  assert.equal(normalizeCommit(c, 'github', 'me', 'repo', ['other@example.com']).sha, 'abc');
});
test('完整分页直到末页，不截取近期事件', async () => {
  const seen = [];
  const list = await paginate(async page => { seen.push(page); return page < 3 ? [1, 2] : [3]; }, 2);
  assert.deepEqual(seen, [1, 2, 3]);
  assert.equal(list.length, 5);
});
test('分页失败必须拒绝，不返回不完整列表', async () => {
  await assert.rejects(paginate(async page => { if (page === 2) throw new Error('network'); return [1, 2]; }, 2), /network/);
});
test('来源失败保留上次快照和成功时间，并标记过期', () => {
  const old = { commits: [{ sha: 'saved' }], updatedAt: '2026-01-01', repositories: [] };
  const result = mergeSource(old, null, '接口暂不可用');
  assert.equal(result.commits[0].sha, 'saved');
  assert.equal(result.updatedAt, '2026-01-01');
  assert.equal(result.stale, true);
});
