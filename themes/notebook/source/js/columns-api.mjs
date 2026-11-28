const repository = 'https://api.github.com/repos/wmy718/wmy718.github.io';
const file = `${repository}/contents/source/_data/columns.json`;

export function normalizeColumn(value) {
  const name = value.normalize('NFKC').trim();
  if (!name || name.length > 24 || /[<>/\\\p{Cc}]/u.test(name) || name === '全部') throw new Error('请输入 1～24 字的栏目名，使用文字、数字或常用标点。');
  return name;
}
export function appendColumn(columns, value) {
  const name = normalizeColumn(value);
  if (!Array.isArray(columns) || columns.some(item=>typeof item !== 'string')) throw new Error('栏目配置格式有误，请检查仓库中的 columns.json。');
  if (columns.some(column=>column.normalize('NFKC').toLocaleLowerCase() === name.toLocaleLowerCase())) throw new Error('这个栏目已存在。');
  return [...columns,name];
}
function headers(token) { return { Authorization:`Bearer ${token}`, Accept:'application/vnd.github+json', 'X-GitHub-Api-Version':'2022-11-28' }; }
function errorFor(status) {
  if(status===401) return new Error('登录已失效，请重新连接 GitHub。');
  if(status===403) return new Error('请确认令牌已授权 wmy718.github.io 的 Contents 读写权限。');
  if(status===409 || status===422) return new Error('仓库刚有其他更新，请重试以读取最新栏目。');
  return new Error(`GitHub 暂时无法保存（${status}），请稍后重试。`);
}
export async function loginAuthor(token, request = fetch) {
  const response = await request('https://api.github.com/user',{headers:headers(token),signal:AbortSignal.timeout(20000)});
  if(!response.ok) throw errorFor(response.status);
  const user = await response.json();
  if(user.login !== 'wmy718') throw new Error('请使用博客作者 wmy718 的账号登录。');
  const repo = await request(repository,{headers:headers(token),signal:AbortSignal.timeout(20000)});
  if(!repo.ok) throw errorFor(repo.status);
  return user;
}
export async function saveColumn(token, value, request = fetch) {
  const name = normalizeColumn(value);
  const response = await request(file+'?ref=main',{headers:headers(token),cache:'no-store',signal:AbortSignal.timeout(20000)});
  if(!response.ok) throw errorFor(response.status);
  const current = await response.json();
  const bytes = Uint8Array.from(atob(current.content.replace(/\s/g,'')),char=>char.charCodeAt(0));
  const columns = appendColumn(JSON.parse(new TextDecoder().decode(bytes)),name);
  const content = btoa(Array.from(new TextEncoder().encode(JSON.stringify(columns,null,2)+'\n'),byte=>String.fromCharCode(byte)).join(''));
  const saved = await request(file,{method:'PUT',headers:{...headers(token),'Content-Type':'application/json'},body:JSON.stringify({message:`栏目：新增${name}`,content,sha:current.sha,branch:'main'}),signal:AbortSignal.timeout(25000)});
  if(!saved.ok) throw errorFor(saved.status);
  return await saved.json();
}
