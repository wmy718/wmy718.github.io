const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
hexo.extend.helper.register('recent_commits', require('../tools/recent-commits.cjs'));
hexo.extend.helper.register('asset_url', function(file) {
  const bytes = fs.readFileSync(path.join(hexo.base_dir, 'themes/notebook/source',file.replace(/^\//,'')));
  const hash=crypto.createHash('sha256').update(bytes);
  if(file==='/js/main.mjs') {
    hash.update(fs.readFileSync(path.join(hexo.base_dir,'themes/notebook/source/js/columns-api.mjs')));
    hash.update(fs.readFileSync(path.join(hexo.base_dir,'tools/activity.mjs')));
  }
  return this.url_for(file)+'?v='+hash.digest('hex').slice(0,12);
});
hexo.extend.filter.register('before_generate',require('../tools/register-helpers.cjs').bind(null,hexo));
hexo.extend.generator.register('notebook-data', function (locals) {
  return [
    { path: 'js/activity-core.mjs', data: fs.readFileSync(path.join(hexo.base_dir, 'tools/activity.mjs'), 'utf8') },
    { path: 'data/search.json', data: JSON.stringify(locals.posts.sort('date', -1).map(post => ({ title: post.title, url: '/' + post.path, category: post.categories.length ? post.categories.first().name : '手记', date: post.date.format('YYYY-MM-DD'), text: post.content.replace(/<[^>]*>/g, ' ').slice(0, 800) }))) }
  ];
});
