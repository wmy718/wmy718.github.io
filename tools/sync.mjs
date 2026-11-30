import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import { normalizeCommit, paginate, mergeSource } from './activity.mjs';
import { renderReadme } from './presentation.mjs';

const config = JSON.parse(await readFile(new URL('../settings.json', import.meta.url), 'utf8'));
const dataURL = new URL('../source/data/activity.json', import.meta.url);
let previous = { sources: {} };
try { previous = JSON.parse(await readFile(dataURL, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; }

async function request(platform, path) {
  const root = platform === 'github' ? 'https://api.github.com' : 'https://gitee.com/api/v5';
  const headers = { 'User-Agent': 'Minyu-Notes', Accept: 'application/json' };
  if (platform === 'github' && process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(root + path, { headers, signal: AbortSignal.timeout(25000) });
      if (!response.ok) {
        const error = new Error(`HTTP ${response.status}`);
        error.status = response.status;
        throw error;
      }
      return await response.json();
    } catch (error) {
      if (attempt === 2 || [401, 403, 404, 409, 422].includes(error.status)) throw error;
      await new Promise(resolve => setTimeout(resolve, 1000 * (attempt + 1)));
    }
  }
}

async function collect(platform) {
  const account = config[platform];
  const profile = await request(platform, `/users/${account}`);
  const repos = await paginate(page => request(platform, `/users/${account}/repos?per_page=100&page=${page}&type=owner`));
  const selected = repos.filter(repo => !repo.private && !repo.fork && (platform === 'github' ? !config.excludeGithubRepos.includes(repo.name) : config.giteeRepos.includes(repo.path || repo.name)));
  const commits = [], repositories = [];
  let skippedAuthors = 0;
  for (const repo of selected) {
    const name = platform === 'gitee' ? repo.path || repo.name : repo.name;
    console.log(`读取 ${platform}/${account}/${name}`);
    let raw;
    try {
      raw = await paginate(page => request(platform, `/repos/${account}/${encodeURIComponent(name)}/commits?sha=${encodeURIComponent(repo.default_branch)}&per_page=100&page=${page}`));
    } catch (error) {
      if (error.status === 409) raw = [];
      else throw error;
    }
    for (const item of raw) {
      const commit = normalizeCommit(item, platform, account, name, config.emails);
      if (commit) commits.push(commit);
      else skippedAuthors++;
    }
    let readmeHtml = '', readmeStatus = 'missing', readmeUrl = '';
    if (platform === 'github') {
      try {
        const readme = await request(platform, `/repos/${account}/${encodeURIComponent(name)}/readme?ref=${encodeURIComponent(repo.default_branch)}`);
        readmeHtml = renderReadme(Buffer.from(readme.content,'base64').toString('utf8'), { owner:account,name,branch:repo.default_branch,path:readme.path });
        readmeStatus = 'ready';
        readmeUrl = readme.html_url;
      } catch(error) {
        if(error.status !== 404 && error.status !== 409) {
          const cached = previous.sources[platform]?.repositories?.find(item=>item.name===name);
          readmeHtml = cached?.readmeHtml || '';
          readmeUrl = cached?.readmeUrl || '';
          readmeStatus = readmeHtml ? 'cached' : 'unavailable';
        }
      }
    }
    repositories.push({ name, title: repo.name, description: repo.description || '', language: repo.language || '', url: `https://${platform === 'github' ? 'github.com' : 'gitee.com'}/${account}/${name}`, updatedAt: repo.pushed_at || repo.updated_at, branch: repo.default_branch, stars: repo.stargazers_count || 0, readmeHtml, readmeStatus, readmeUrl });
  }
  let latestCode=previous.sources[platform]?.latestCode || null;
  if(platform==='gitee'&&commits.length){
    const latest=commits.slice().sort((a,b)=>Date.parse(b.timestamp)-Date.parse(a.timestamp))[0];
    try{
      const detail=await request(platform,'/repos/'+account+'/'+latest.repo+'/commits/'+latest.sha);
      const files=[];
      for(const file of (detail.files||[]).filter(f=>/\.(java|py|cpp|c|h|js|ts|go|rs|kt|cs)$/i.test(f.filename)).slice(0,10)){
        const path=file.filename;
        try{const blob=await request(platform,'/repos/'+account+'/'+latest.repo+'/contents/'+path.split('/').map(encodeURIComponent).join('/')+'?ref='+latest.sha);if(blob.encoding==='base64'&&blob.size<200000)files.push({path,content:Buffer.from(blob.content,'base64').toString('utf8')});}catch{}
      }
      latestCode={sha:latest.sha,url:latest.url,message:latest.message,files};
    }catch{}
  }
  return { latestCode, account, authorName:profile.name || account, avatar:profile.avatar_url || '', updatedAt: new Date().toISOString(), repositories, commits, skippedAuthors, scope: '公开自有非 Fork 仓库的默认分支完整提交历史；博客仓库除外' };
}

const sources = {};
for (const platform of ['github', 'gitee']) {
  try {
    const fresh = await collect(platform);
    sources[platform] = mergeSource(previous.sources[platform], fresh);
    console.log(`${platform}: ${fresh.commits.length} 条本人提交，${fresh.skippedAuthors} 条未归属本人，${fresh.repositories.length} 个仓库`);
  } catch (error) {
    sources[platform] = mergeSource(previous.sources[platform], null, `同步失败（${error.status ? 'HTTP ' + error.status : '网络或响应异常'}），保留上次成功记录`);
    console.warn(`${platform}: ${sources[platform].error}`);
  }
}
const result = { version: 1, checkedAt: new Date().toISOString(), timezone: 'Asia/Shanghai', sources };
await mkdir(new URL('../source/data/', import.meta.url), { recursive: true });
await mkdir(new URL('../source/_data/', import.meta.url), { recursive: true });
for (const url of [dataURL, new URL('../source/_data/activity.json', import.meta.url)]) {
  await writeFile(new URL(url.href + '.tmp'), JSON.stringify(result, null, 2) + '\n');
  await rename(new URL(url.href + '.tmp'), url);
}
if (Object.values(sources).every(source => !source.updatedAt)) process.exitCode = 1;
