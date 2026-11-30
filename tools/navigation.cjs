exports.sortProjects = repos => repos.slice().sort((a,b)=>(Date.parse(b.updatedAt)||0)-(Date.parse(a.updatedAt)||0)||a.name.localeCompare(b.name));
exports.latestDestination = (entry,notes=[]) => {
 if(entry?.platform==='gitee')return '/algorithms/?commit='+encodeURIComponent(entry.sha)+'#latest-code';
 if(entry?.platform==='github')return '/projects/?repo='+encodeURIComponent(entry.repo)+'#project-'+encodeURIComponent(entry.repo);
 if(entry?.platform==='blog'&&notes[0]?.category)return '/archives/?category='+encodeURIComponent(notes[0].category);
 return '/archives/';
};
