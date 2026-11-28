const fs = require('node:fs');
const path = require('node:path');
hexo.extend.helper.register('recent_commits', require('../tools/recent-commits.cjs'));
hexo.extend.generator.register('notebook-data', function (locals) {
  return [
    { path: 'js/activity-core.mjs', data: fs.readFileSync(path.join(hexo.base_dir, 'tools/activity.mjs'), 'utf8') },
    { path: 'data/search.json', data: JSON.stringify(locals.posts.sort('date', -1).map(post => ({ title: post.title, url: '/' + post.path, category: post.categories.length ? post.categories.first().name : '手记', date: post.date.format('YYYY-MM-DD'), text: post.content.replace(/<[^>]*>/g, ' ').slice(0, 800) }))) }
  ];
});
