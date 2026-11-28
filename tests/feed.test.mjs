import test from 'node:test';
import assert from 'node:assert/strict';
import recentCommits from '../tools/recent-commits.cjs';
import { normalizeCommit } from '../tools/activity.mjs';

test('最近提交按两个平台精确时间合并排序，不修改原数据', () => {
  const sources = { github: { commits: [{ sha: 'a', date: '2026-11-28', timestamp: '2026-11-28T01:00:00Z', platform: 'github' }] }, gitee: { commits: [{ sha: 'b', date: '2026-11-28', timestamp: '2026-11-28T05:00:00Z', platform: 'gitee' }, { sha: 'c', date: '2026-11-27', platform: 'gitee' }] } };
  assert.deepEqual(recentCommits({ sources }, 2).map(c => c.sha), ['b', 'a']);
  assert.equal(sources.gitee.commits.length, 2);
});
test('重复 SHA 只显示一次，空数据能正常展示空列表', () => {
  assert.deepEqual(recentCommits({}), []);
  assert.equal(recentCommits({ sources: { github: { commits: [{ sha: 'a', date: '2026-11-28' }] }, gitee: { commits: [{ sha: 'a', date: '2026-11-28' }] } } }).length, 1);
});
test('规范化保留精确提交时间，日历仍按作者日期归档', () => {
  const result = normalizeCommit({ sha: 'a', author: { login: 'me' }, commit: { author: { date: '2026-11-27T10:00:00Z' }, committer: { date: '2026-11-28T05:00:00Z' }, message: '更新代码' } }, 'github', 'me', 'repo');
  assert.equal(result.timestamp, '2026-11-28T05:00:00.000Z');
  assert.equal(result.date, '2026-11-27');
});
