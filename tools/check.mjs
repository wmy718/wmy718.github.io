import { readFile, stat, readdir } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

const root = path.resolve('public');
const required = ['index.html', 'archives/index.html', 'projects/index.html', 'algorithms/index.html', 'about/index.html', '404.html', 'notes/git-first-commit/index.html', 'notes/publish-a-project/index.html', 'notes/two-code-histories/index.html', 'data/activity.json', 'data/search.json', 'js/main.mjs', 'js/activity-core.mjs', 'css/style.css'];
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
assert.equal(data.timezone, 'Asia/Shanghai');
assert.ok(data.sources.github && data.sources.gitee);
assert.ok(!JSON.stringify(data).includes('ghp_'));
const search = JSON.parse(await readFile(path.join(root, 'data/search.json'), 'utf8'));
assert.ok(search.length >= 3);
console.log(`构建检查通过：${required.length} 个必要文件，${htmlCount} 个 HTML 页，所有站内资源链接可用。`);
