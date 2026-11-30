import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {latestDestination,sortProjects}=require('../tools/navigation.cjs');
test('latest activity routes to algorithm, project readme, or note category',()=>{
 assert.equal(latestDestination({platform:'gitee',sha:'abc'}),'/algorithms/?commit=abc#latest-code');
 assert.equal(latestDestination({platform:'github',repo:'my repo'}),'/projects/?repo=my%20repo#project-my%20repo');
 assert.equal(latestDestination({platform:'blog'},[{category:'算法笔记'}]),'/archives/?category='+encodeURIComponent('算法笔记'));
});
test('project order uses newest push and does not mutate input',()=>{
 const repos=[{name:'old',updatedAt:'2025-01-01'},{name:'new',updatedAt:'2026-01-01'}];
 assert.equal(sortProjects(repos)[0].name,'new');assert.equal(repos[0].name,'old');
});
