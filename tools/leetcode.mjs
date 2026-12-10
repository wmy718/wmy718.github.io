import {readFile,writeFile} from 'node:fs/promises';
const {leetcode}=JSON.parse(await readFile('source/data/connections.json','utf8'));
const query=`query { recentACSubmissions(userSlug: ${JSON.stringify(leetcode)}) { submissionId submitTime question { title translatedTitle titleSlug questionFrontendId } } }`;
try {
 const response=await fetch('https://leetcode.cn/graphql/noj-go/',{method:'POST',headers:{'Content-Type':'application/json','Referer':'https://leetcode.cn/u/'+encodeURIComponent(leetcode)+'/'},body:JSON.stringify({query}),signal:AbortSignal.timeout(20000)});
 const payload=await response.json();
 if(!response.ok||!Array.isArray(payload.data?.recentACSubmissions))throw new Error(JSON.stringify(payload.errors||response.status));
 const items=payload.data.recentACSubmissions.map(s=>({id:String(s.submissionId),title:s.question.translatedTitle||s.question.title,number:s.question.questionFrontendId,timestamp:new Date(Number(s.submitTime)*1000).toISOString(),url:`https://leetcode.cn/submissions/detail/${s.submissionId}/`}));
 await writeFile('source/_data/leetcode.json',JSON.stringify({account:leetcode,updatedAt:new Date().toISOString(),items},null,2));
 console.log(`力扣：${items.length} 条公开通过记录`);
}catch(error){console.warn('力扣同步暂未成功，保留已有快照：'+error.message);}


