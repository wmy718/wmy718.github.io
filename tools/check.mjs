import { readFile, stat, readdir } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

const root = path.resolve('public');
const required = ['index.html', 'archives/index.html', 'projects/index.html', 'algorithms/index.html', 'about/index.html', '404.html', 'data/activity.json', 'data/search.json', 'js/main.mjs', 'js/activity-core.mjs', 'css/style.css'];
for (const file of required) assert.ok((await stat(path.join(root, file))).size > 0, `缺少生成文件 ${file}`);

async function walk(dir) {
  const list = [];
  for (const file of await readdir(dir, { withFileTypes: true })) {
    const name = path.join(dir, file.name);
    if (file.isDirectory()) list.push(...await walk(name));
    else list.push(name);
  }
  return list;
}

let htmlCount = 0;
for (const file of (await walk(root)).filter(name => name.endsWith('.html'))) {
  htmlCount++;
  const text = await readFile(file, 'utf8');
  assert.equal((text.match(/<h1(?:\s|>)/g) || []).length, 1, `${file} 应只有一个 h1`);
  assert.ok(!text.includes('localhost:'), '构建文件不应包含开发地址');
  for (const match of text.matchAll(/(?:href|src)="(\/[^"?#]*)(?:\?[^"#]*)?(?:#[^"]*)?"/g)) {
    let target = decodeURI(match[1]);
    if (target.endsWith('/')) target += 'index.html';
    assert.ok((await stat(path.join(root, target))).isFile(), `${file} 链接不存在：${target}`);
  }
}
const data = JSON.parse(await readFile(path.join(root, 'data/activity.json'), 'utf8'));
const home = await readFile(path.join(root, 'index.html'), 'utf8');
assert.ok(home.includes('id="commits-title">最近提交'), '首页应包含最近提交');
assert.ok(home.includes('id="notes-title">最近的手记'), '首页应保留最近的手记');
assert.ok(home.includes('class="commit-timeline"'), '提交记录应使用时间线');
assert.ok(!home.includes('recent-commit-row'), '移除旧提交列表');
assert.ok(/style\.css\?v=[a-f0-9]+/.test(home),'样式资源需要缓存版本');
const projects = await readFile(path.join(root,'projects/index.html'),'utf8');
assert.ok(projects.includes('class="project-stars"') && projects.includes('class="project-readme"'),'项目展示 Star 和 README');
assert.ok(!projects.includes('代码上传了，接着写写它'),'删除项目引导区域');
const algorithms=await readFile(path.join(root,'algorithms/index.html'),'utf8');
assert.ok(!algorithms.includes('algorithm-repo') && !algorithms.includes('一次提交，不一定是一道题'),'删除算法仓库卡和提醒区域');
const archives=await readFile(path.join(root,'archives/index.html'),'utf8');
assert.ok(!archives.includes('id="column-add"') && !archives.includes('id="author-login"') && !archives.includes('author-token'),'公开页面移除栏目创建与登录入口');
assert.ok(!archives.includes('使用指南') && !archives.includes('博客说明'),'移除指南与博客说明栏目');
assert.ok(archives.includes('data-category="算法笔记"'),'保留作者创建的算法笔记栏目');
const mainScript=await readFile(path.join(root,'js/main.mjs'),'utf8');
assert.ok(!mainScript.includes('setupColumns') && !mainScript.includes('columns-api.mjs'),'前端不再加载栏目写入功能');
await assert.rejects(stat(path.join(root,'js/columns-api.mjs')),/ENOENT/);
for(const phrase of ['写代码，','也写下','在项目里解决问题，在算法里练习思考。','这里存放代码之外，值得记录的部分。','每一格，都是一点进步','代码放在仓库，','思路留在这里。','项目的来龙去脉、一道题的解法、一次踩坑的复盘。写下来，下次就不必从头再来。']) assert.ok(home.includes(phrase),`保留指定文案：${phrase}`);
for(const phrase of ['写下来，','让思考有迹可循。','项目实践、算法学习，以及一路积累的经验。']) assert.ok(archives.includes(phrase),`保留手记页文案：${phrase}`);
for(const phrase of ['从一个想法，','到一份可以运行的代码。','这里连接我的 GitHub 项目，代码与开发记录都在仓库里。']) assert.ok(projects.includes(phrase),`保留项目页文案：${phrase}`);
for(const phrase of ['把一道题想明白，','再把思路写清楚。','算法代码保存在 Gitee，提交记录在这里连接起来。']) assert.ok(algorithms.includes(phrase),`保留算法页文案：${phrase}`);
assert.equal(data.timezone, 'Asia/Shanghai');
assert.ok(data.sources.github && data.sources.gitee);
assert.ok(!JSON.stringify(data).includes('ghp_'));
const search = JSON.parse(await readFile(path.join(root, 'data/search.json'), 'utf8'));
assert.ok(Array.isArray(search));
assert.ok(search.every(post=>!['使用指南','博客说明'].includes(post.category)));
console.log(`构建检查通过：${required.length} 个必要文件，${htmlCount} 个 HTML 页，所有站内资源链接可用。`);
