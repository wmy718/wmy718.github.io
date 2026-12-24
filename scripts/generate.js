const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const escapeEditorial = value => String(value).replace(/[&<>"']/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
hexo.extend.helper.register('editorial', function(key) {
  const value = hexo.locals.get('data').editorial?.[key];
  if (typeof value !== 'string') throw new Error('Missing editorial string: ' + key);
  return value;
});
hexo.extend.helper.register('editorial_lines', function(key) {
  return escapeEditorial(this.editorial(key)).replace(/\r\n?|\n/g, '<br>');
});
const navigation=require('../tools/navigation.cjs');
hexo.extend.helper.register('latest_destination',navigation.latestDestination);
hexo.extend.helper.register('sort_projects',navigation.sortProjects);
hexo.extend.helper.register('recent_commits', require('../tools/recent-commits.cjs'));
hexo.extend.helper.register('asset_url', function(file) {
  const bytes = fs.readFileSync(path.join(hexo.base_dir, 'themes/notebook/source',file.replace(/^\//,'')));
  const hash=crypto.createHash('sha256').update(bytes);
  if(file==='/js/main.mjs') {
    hash.update(fs.readFileSync(path.join(hexo.base_dir,'tools/activity.mjs')));
  }
  return this.url_for(file)+'?v='+hash.digest('hex').slice(0,12);
});
hexo.extend.filter.register('before_generate', function(){ const data=hexo.locals.get('data'); if(data.activity){data.activity.sources.blog={commits:data.releases||[]};} });
hexo.extend.filter.register('before_generate',require('../tools/register-helpers.cjs').bind(null,hexo));
hexo.extend.generator.register('notebook-data', function (locals) {
  return [
    { path: 'data/activity.json', data: JSON.stringify({...locals.data.activity,sources:{...locals.data.activity.sources,blog:{commits:locals.data.releases||[]}}}) },
    { path: 'data/build.json', data: JSON.stringify({commit: process.env.GITHUB_SHA || 'local', builtAt: new Date().toISOString()}) },
    ...(locals.posts.length ? [] : [{ path:'index.html', layout:'index', data:{__index:true} }]),
    { path: 'js/activity-core.mjs', data: fs.readFileSync(path.join(hexo.base_dir, 'tools/activity.mjs'), 'utf8') },
    { path: 'data/search.json', data: JSON.stringify(locals.posts.sort('date', -1).map(post => ({ title: post.title, url: '/' + post.path, category: post.categories.length ? post.categories.first().name : '手记', date: post.date.format('YYYY-MM-DD'), text: post.content.replace(/<[^>]*>/g, ' ').slice(0, 800) }))) }
  ];
});

const editablePages = require('../tools/editable-pages.cjs');
hexo.extend.helper.register('compose_editable_page',function(page, body){
 const key = this.is_home() ? 'home' : page.kind || (page.path === 'archives/index.html' ? 'archives' : page.path === 'about/index.html' ? 'about' : '');
 const entries = hexo.locals.get('data').pages;
 const entry = entries?.[key];
 if(key==='about' && entry?.css) return '<style>'+entry.css.replace(/<\/style/gi,'<\\/style')+'</style>'+body;
 return editablePages.compose(body,entry);
});
hexo.extend.generator.register('publication', function ({pages, posts}) {
  const xml = value => escapeEditorial(String(value).replace(/[^\x09\x0A\x0D\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, ''));
  const url = file => xml(new URL(file.replace(/index\.html$/, ''), hexo.config.url + '/').href);
  const articles = posts.sort('date', -1).toArray();
  const paths = new Set(['', ...pages.map(p => p.path), ...articles.map(p => p.path)]);
  paths.delete('404.html');
  paths.delete('/404.html');
  const declaration = '<?xml version="1.0" encoding="UTF-8"?>\n';
  const locations = [...paths].map(file => '<url><loc>' + url(file) + '</loc></url>');
  const items = articles.map(post => {
    const link = url(post.path);
    const summary = post.description || post.content.replace(/<[^>]*>/g, ' ').trim().slice(0, 240);
    return `<item><title>${xml(post.title)}</title><link>${link}</link><guid>${link}</guid>
      <pubDate>${post.date.toDate().toUTCString()}</pubDate><description>${xml(summary)}</description></item>`;
  });
  return [
    {path: 'sitemap.xml', data: declaration + `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${locations.join('\n')}</urlset>`},
    {path: 'rss.xml', data: declaration + `<rss version="2.0"><channel>
      <title>${xml(hexo.config.title)}</title><link>${url('')}</link>
      <description>${xml(hexo.config.description)}</description><language>zh-CN</language>
      ${items.join('\n')}</channel></rss>`}
  ];
});
