import test from 'node:test';
import assert from 'node:assert/strict';
import { groupTimeline, renderReadme } from '../tools/presentation.mjs';
import { normalizeColumn, appendColumn, loginAuthor, saveColumn } from '../themes/notebook/source/js/columns-api.mjs';

test('时间线按上海日期分组，同日提交保留在一个日期下', () => {
  const groups = groupTimeline([{sha:'a', timestamp:'2026-11-27T17:00:00Z',platform:'gitee'}, {sha:'b',timestamp:'2026-11-28T03:00:00Z',platform:'github'}]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].date, '2026-11-28');
  assert.deepEqual(groups[0].commits.map(c=>c.sha), ['b','a']);
});
test('README 保留代码并转换相对图片、链接，清理脚本和危险地址', () => {
  const html = renderReadme('# Demo\n\n![截图](images/demo.png)\n\n[指南](docs/start.md)\n\n<script>alert(1)</script><img src="x" onerror="alert(1)"><a href="javascript:alert(1)">bad</a>\n\n```js\nconst n = 1;\n```', { owner:'me', name:'repo', branch:'main', path:'README.md' });
  assert.ok(html.includes('https://raw.githubusercontent.com/me/repo/main/images/demo.png'));
  assert.ok(html.includes('https://github.com/me/repo/blob/main/docs/start.md'));
  assert.ok(html.includes('<code'));
  assert.ok(!/onerror|<script|javascript:/.test(html));
});
test('栏目名校验并防止重复，保持原数组不变', () => {
  assert.equal(normalizeColumn(' 算法笔记 '), '算法笔记');
  assert.throws(()=>normalizeColumn('   '));
  assert.throws(()=>normalizeColumn('<script>'));
  const columns=['算法笔记'];
  assert.deepEqual(appendColumn(columns,'项目实践'), ['算法笔记','项目实践']);
  assert.throws(()=>appendColumn(columns,'算法笔记'));
  assert.equal(columns.length,1);
});
test('README 目录片段链接定位原始文档，而不是博客项目页',()=>{
  const html=renderReadme('[Install](#install)\n\n## Install',{owner:'me',name:'repo',branch:'main',path:'README.md'});
  assert.ok(html.includes('href="https://github.com/me/repo/blob/main/README.md#install"'));
});
test('作者登录校验 Github 身份，拒绝其他账号', async () => {
  await assert.rejects(loginAuthor('token', async()=>({ok:true,json:async()=>({login:'someone-else'})})), /wmy718/);
});
test('保存栏目带原文件 SHA，并写入 UTF-8 内容，不把令牌写进文件', async () => {
  let sent;
  await saveColumn('secret', '算法笔记', async (url, options={}) => {
    if(options.method==='PUT') {sent=JSON.parse(options.body); return {ok:true,json:async()=>({commit:{sha:'new'}})};}
    return {ok:true,json:async()=>({sha:'old',content:btoa('[]')})};
  });
  assert.equal(sent.sha,'old');
  assert.equal(sent.branch,'main');
  assert.deepEqual(JSON.parse(Buffer.from(sent.content,'base64').toString('utf8')), ['算法笔记']);
  assert.ok(!JSON.stringify(sent).includes('secret'));
});
test('保存发生并发冲突时明确报错', async () => {
  await assert.rejects(saveColumn('secret','算法笔记',async(url,options={})=>options.method==='PUT'?{ok:false,status:409}:{ok:true,json:async()=>({sha:'old',content:btoa('[]')})}), /其他更新/);
});
