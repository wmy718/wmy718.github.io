import { spawnSync } from 'node:child_process';
import { writeFile, access, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
process.chdir(root);
const mode = process.argv[2];
if (!['--check', '--deploy'].includes(mode)) {
  console.log('检查 GitHub 登录：node tools/publish.mjs --check\n首次发布：node tools/publish.mjs --deploy');
  process.exit(0);
}
const owner = 'wmy718', name = 'wmy718.github.io';
const remote = `https://github.com/${owner}/${name}.git`;
function git(args, { quiet = false, allowFailure = false } = {}) {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8', timeout: 120000, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'Never' } });
  if (result.status !== 0 && !allowFailure) throw new Error(`Git 操作失败：${args[0]}。请检查远程状态和本地登录。`);
  if (!quiet && result.stdout) console.log(result.stdout.trim());
  return result;
}

async function main() {
  const credentials = spawnSync('git', ['credential', 'fill'], { input: 'protocol=https\nhost=github.com\n\n', encoding: 'utf8', timeout: 15000, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'Never' } });
  let token = process.env.GITHUB_TOKEN || (credentials.status === 0 ? credentials.stdout.split('\n').find(line => line.startsWith('password='))?.slice(9).trim() : null);
  if (!token) throw new Error('未找到 GitHub 登录凭据。请先通过 GitHub Desktop 或 Git Credential Manager 登录，再重新运行。');
  async function api(route, method = 'GET', body) {
    const response = await fetch(`https://api.github.com${route}`, { method, headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'Minyu-Blog-Publisher', 'X-GitHub-Api-Version': '2022-11-28', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(25000) });
    let data = null;
    if (response.status !== 204) { try { data = await response.json(); } catch {} }
    return { status: response.status, data };
  }
  const user = await api('/user');
  if (user.status !== 200 || user.data.login !== owner) throw new Error(`需要登录 ${owner} 的 GitHub 账号。`);
  console.log(`GitHub 已认证：${owner}`);
  let repo = await api(`/repos/${owner}/${name}`);
  if (![200, 404].includes(repo.status)) throw new Error(`无法检查博客仓库，HTTP ${repo.status}`);
  console.log(repo.status === 404 ? '博客专属仓库尚未创建。' : `博客仓库已存在：${repo.data.html_url}`);
  if (mode === '--check') return;
  const currentRemote = git(['remote', 'get-url', 'origin'], { quiet: true, allowFailure: true }).stdout.trim();
  if (currentRemote && ![remote, `git@github.com:${owner}/${name}.git`].includes(currentRemote)) throw new Error('本地 origin 指向其他仓库，已停止发布。');
  if (repo.status === 200 && repo.data.size > 0 && !currentRemote) throw new Error('远程博客已有内容，本地尚未连接。已停止，避免覆盖已有工作。');
  if (currentRemote && git(['branch', '--show-current'], { quiet: true }).stdout.trim() !== 'main') throw new Error('请先检查当前分支并切换到 main，脚本不会替你合并分支。');

  const npmCli = path.join(path.dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js');
  await access(npmCli);
  for (const args of [['test'], ['run', 'build'], ['run', 'check']]) {
    const result = spawnSync(process.execPath, [npmCli, ...args], { cwd: root, encoding: 'utf8', timeout: 120000, windowsHide: true });
    console.log(result.stdout.trim());
    if (result.status !== 0) throw new Error('本地检查未通过，尚未推送。');
  }
  if (repo.status === 404) {
    repo = await api('/user/repos', 'POST', { name, description: 'Minyu 的技术手记 · Hexo 博客与 GitHub / Gitee 联合提交日历', private: false, auto_init: false });
    if (repo.status !== 201) throw new Error(`创建仓库失败，HTTP ${repo.status}。可能需要 repo 权限。`);
    console.log(`已创建：${repo.data.html_url}`);
  }
  const initialized = git(['rev-parse', '--show-toplevel'], { quiet: true, allowFailure: true });
  if (initialized.status !== 0) {
    git(['init', '-b', 'main']);
  } else if (path.resolve(initialized.stdout.trim()).toLowerCase() !== path.resolve(root).toLowerCase()) throw new Error('目录位于其他 Git 仓库内部，已停止发布。');
  if (git(['rev-parse', '--verify', 'HEAD'], { quiet: true, allowFailure: true }).status !== 0) {
    git(['config', 'user.name', user.data.name || 'Minyu']);
    git(['config', 'user.email', `${user.data.id}+${owner}@users.noreply.github.com`]);
  }
  if (!currentRemote) git(['remote', 'add', 'origin', remote]);
  const dirty = git(['status', '--porcelain'], { quiet: true }).stdout.trim();
  if (dirty) {
    git(['add', '.']);
    git(['commit', '-m', '新增：个人技术博客与 GitHub/Gitee 联合提交日历']);
  }
  git(['push', '-u', 'origin', 'main']);
  let pages = await api(`/repos/${owner}/${name}/pages`);
  if (pages.status === 404) pages = await api(`/repos/${owner}/${name}/pages`, 'POST', { build_type: 'workflow' });
  else if (pages.status === 200 && pages.data.build_type !== 'workflow') pages = await api(`/repos/${owner}/${name}/pages`, 'PUT', { build_type: 'workflow' });
  if (![200, 201, 204].includes(pages.status)) throw new Error(`代码已推送，Pages 自动设置返回 HTTP ${pages.status}。请到 Settings → Pages → Source 选择 GitHub Actions。`);
  const dispatchedAt = Date.now() - 10000;
  const dispatch = await api(`/repos/${owner}/${name}/actions/workflows/pages.yml/dispatches`, 'POST', { ref: 'main' });
  if (dispatch.status !== 204) throw new Error(`源码已推送，启动工作流返回 HTTP ${dispatch.status}。请到 Actions → 发布博客 → Run workflow 手动启动。`);
  console.log('已启动自动发布，等待 GitHub Actions…');
  for (let attempt = 0; attempt < 70; attempt++) {
    const runs = await api(`/repos/${owner}/${name}/actions/workflows/pages.yml/runs?event=workflow_dispatch&per_page=5`);
    if (runs.status !== 200) throw new Error(`无法查询发布状态，HTTP ${runs.status}。请查看 GitHub Actions。`);
    const run = runs.data.workflow_runs.find(item => Date.parse(item.created_at) >= dispatchedAt);
    if (run?.status === 'completed') {
      if (run.conclusion !== 'success') throw new Error(`发布任务结果：${run.conclusion}。查看 ${run.html_url}`);
      const receipt = { repository: remote, url: `https://${owner}.github.io/`, workflow: run.html_url, conclusion: run.conclusion, completedAt: new Date().toISOString() };
      await mkdir(path.join(root, '.cache'), { recursive: true });
      await writeFile(path.join(root, '.cache/deployment.json'), JSON.stringify(receipt, null, 2));
      console.log(`发布成功：${receipt.url}\n工作流：${receipt.workflow}`);
      token = null;
      return;
    }
    await new Promise(resolve => setTimeout(resolve, 5000));
  }
  throw new Error(`自动发布仍在运行，请查看 https://github.com/${owner}/${name}/actions`);
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
