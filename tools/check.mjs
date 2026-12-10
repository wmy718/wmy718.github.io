import { readFile, stat, readdir } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

const root = path.resolve('public');
const required = ['index.html', 'archives/index.html', 'projects/index.html', 'algorithms/index.html', 'about/index.html', '404.html', 'data/activity.json', 'data/search.json', 'data/build.json', 'js/main.mjs', 'js/activity-core.mjs', 'css/style.css'];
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
  assert.ok((text.match(/<h1(?:\s|>)/g) || []).length >= 1, file + ' 应有页面标题');
  assert.ok(!text.includes('localhost:'), '构建文件不应包含开发地址');
  for (const match of text.matchAll(/(?:href|src)="(\/[^"?#]*)(?:\?[^"#]*)?(?:#[^"]*)?"/g)) {
    let target = decodeURI(match[1]);
    if (target.endsWith('/')) target += 'index.html';
    assert.ok((await stat(path.join(root, target))).isFile(), `${file} 链接不存在：${target}`);
  }
}
const customPages=JSON.parse(await readFile('source/_data/pages.json','utf8'));
const hasCustomPage=Object.values(customPages).some(p=>p.html||p.markdown);
const data = JSON.parse(await readFile(path.join(root, 'data/activity.json'), 'utf8'));
const home = await readFile(path.join(root, 'index.html'), 'utf8');
if(!hasCustomPage){
assert.ok(home.includes('id="commits-title"'), '首页应包含最近提交区域');
assert.ok(home.includes('id="notes-title"'), '首页应保留最近手记区域');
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
assert.ok(archives.includes('class="archive-filters"'),'手记页提供栏目筛选');
const mainScript=await readFile(path.join(root,'js/main.mjs'),'utf8');
assert.ok(!mainScript.includes('setupColumns') && !mainScript.includes('columns-api.mjs'),'前端不再加载栏目写入功能');
await assert.rejects(stat(path.join(root,'js/columns-api.mjs')),/ENOENT/);
const editorial = JSON.parse(await readFile('source/_data/editorial.json', 'utf8'));
const editorialPages = {
  hero_before:home, hero_emphasis:home, hero_after:home, hero_description:home,
  contribution_title:home, commits_title:home, notes_title:home, sidebar_title:home, sidebar_description:home,
  archives_title:archives, archives_description:archives, projects_title:projects, projects_description:projects,
  algorithms_title:algorithms, algorithms_description:algorithms, footer_text:home
};
assert.ok(editorial && typeof editorial === 'object' && !Array.isArray(editorial), '文案配置应为扁平对象');
assert.deepEqual(Object.keys(editorial).sort(), Object.keys(editorialPages).sort(), '文案字段结构应稳定');
const escapeEditorial = value => value.replace(/[&<>"']/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
for (const [key, rendered] of Object.entries(editorialPages)) {
  assert.equal(typeof editorial[key], 'string', key + ' 应为字符串');
  const expected = escapeEditorial(editorial[key]).replace(/\r\n?|\n/g, '<br>');
  assert.ok(rendered.includes(expected), key + ' 应安全渲染配置文案');
}
assert.ok(home.includes('class="hand-underline"'), '保留主标题强调样式');
assert.ok(home.includes('href="https://minyu-blog-author.reassuringfly4.chatgpt.site/">作者登录</a>'), '页脚提供作者后台入口');
}
const build = JSON.parse(await readFile(path.join(root, 'data/build.json'), 'utf8'));
assert.equal(build.commit, process.env.GITHUB_SHA || 'local');
assert.ok(Number.isFinite(Date.parse(build.builtAt)), '发布信息包含构建时间');
assert.equal(data.timezone, 'Asia/Shanghai');
assert.ok(data.sources.github && data.sources.gitee);
assert.ok(!JSON.stringify(data).includes('ghp_'));
const search = JSON.parse(await readFile(path.join(root, 'data/search.json'), 'utf8'));
assert.ok(Array.isArray(search));
assert.ok(search.every(post=>!['使用指南','博客说明'].includes(post.category)));
console.log(`构建检查通过：${required.length} 个必要文件，${htmlCount} 个 HTML 页，所有站内资源链接可用。`);
