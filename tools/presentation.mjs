import { marked } from 'marked';
import sanitizeHtml from 'sanitize-html';
import { shanghaiDate } from './activity.mjs';

export function groupTimeline(entries, activity = { sources: {} }) {
  const sorted = entries.slice().sort((a,b)=>Date.parse(b.timestamp || b.date)-Date.parse(a.timestamp || a.date));
  const groups = new Map();
  for (const entry of sorted) {
    const date = entry.timestamp ? shanghaiDate(entry.timestamp) : entry.date;
    const source = activity.sources?.[entry.platform] || {};
    const repository = source.repositories?.find(repo => repo.name === entry.repo);
    const commit = { ...entry, displayDate: date, branch: repository?.branch || '', account: source.account || (entry.platform === 'github' ? 'wmy718' : 'wzmilk'), authorName: source.authorName || (entry.platform === 'github' ? 'Minyu' : '旺仔牛奶'), avatar: source.avatar || '', repositoryUrl: repository?.url || entry.url?.split('/commit/')[0] || '' };
    if (!groups.has(date)) groups.set(date, []);
    groups.get(date).push(commit);
  }
  return [...groups].map(([date,commits])=>({date,commits}));
}

export function renderReadme(markdown, { owner, name, branch, path = 'README.md' }) {
  const basePath = path.includes('/') ? path.slice(0,path.lastIndexOf('/')+1) : '';
  const repo = `${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;
  const ref = encodeURIComponent(branch);
  const resolve = (value, image) => {
    if(value?.startsWith('#')) return `https://github.com/${repo}/blob/${ref}/${path}${value}`;
    if (!value || /^(https?:|mailto:)/i.test(value)) return value;
    if (/^[a-z][a-z\d+.-]*:/i.test(value)) return '';
    return new URL(value, image ? `https://raw.githubusercontent.com/${repo}/${ref}/${basePath}` : `https://github.com/${repo}/blob/${ref}/${basePath}`).href;
  };
  return sanitizeHtml(marked.parse(markdown), {
    allowedTags: sanitizeHtml.defaults.allowedTags.concat(['img','details','summary','del','input']),
    allowedAttributes: { a:['href','title','target','rel'], img:['src','alt','title','width','height','loading'], code:['class'], input:['type','checked','disabled'], '*':['id'] },
    allowedSchemes: ['http','https','mailto'],
    transformTags: {
      a: (tag,attrs)=>({tagName:tag,attribs:{...attrs,href:resolve(attrs.href,false),target:'_blank',rel:'noopener noreferrer'}}),
      img: (tag,attrs)=>({tagName:tag,attribs:{...attrs,src:resolve(attrs.src,true),loading:'lazy'}}),
      input: ()=>({tagName:'input',attribs:{type:'checkbox',disabled:''}}),
      h1: 'h2'
    }
  });
}
