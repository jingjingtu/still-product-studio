import express from 'express';
import multer from 'multer';
import { randomUUID, createHmac, createHash, timingSafeEqual } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, existsSync, renameSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { lookup } from 'node:dns/promises';
import https from 'node:https';
import { getSecrets } from './secrets.mjs';

const {master, apiKey} = getSecrets();
const app = express(), port = Number(process.env.PORT || 3000);
const root = resolve('.'), dataDir = resolve('.data');
mkdirSync(dataDir, {recursive:true, mode:0o700});
const base = (process.env.DIFY_BASE_URL || 'https://api.dify.ai/v1').replace(/\/$/,'');
const ratios = ['1:1','3:4','4:3','2:3','3:2','16:9','9:16'];
const scenes = ['两种都要','纯商品展示场景','人机交互场景'];
const jobsPath = resolve(dataDir,'jobs.json');
const jobs = new Map(existsSync(jobsPath) ? JSON.parse(readFileSync(jobsPath,'utf8')).map(j=>[j.id,j]) : []);
for(const j of jobs.values()) if(j.status === 'running') { j.status='error'; j.error='本地服务已重启，上一任务已中断。请重新生成。'; }
const listeners = new Map();
const sign = value => createHmac('sha256',master).update(value).digest('hex');
const publicJob = ({owner,...j}) => j;
function persist() { writeFileSync(jobsPath+'.tmp',JSON.stringify([...jobs.values()]),{mode:0o600}); renameSync(jobsPath+'.tmp',jobsPath); }
function update(job, patch = {}) {
 Object.assign(job,patch); persist();
 for(const res of listeners.get(job.id)||[]) res.write(`data: ${JSON.stringify(publicJob(job))}\n\n`);
}
function safeError(error) {
 const raw = String(error?.message || error || '未知错误');
 if(/invalid iterator value/i.test(raw)) return 'Dify 的迭代节点配置有误：收到的是对象，期望的是数组。请将迭代输入选择为「写生图提示词」输出中的 prompts 数组，重新发布应用后再试。';
 if(/fetch failed|ECONN|ENOTFOUND|ETIMEDOUT|socket|network|timed out|timeout|aborted/i.test(raw)) return '网络连接中断或超时，已停止本次生成，没有自动重试。请确认网络后手动重试。';
 return raw.replaceAll(apiKey,'[redacted]').replace(/Bearer\s+\S+/gi,'[redacted]').slice(0,500);
}
app.disable('x-powered-by');
app.use((req,res,next)=>{
 // Local-only host and same-origin checks also protect this credential-bearing service from drive-by requests.
 if(!['localhost','127.0.0.1'].includes(req.hostname)) return res.status(403).json({error:'仅允许本机访问'});
 const origin=req.get('origin');
 if(origin && ![`http://localhost:${port}`,`http://127.0.0.1:${port}`].includes(origin)) return res.status(403).json({error:'不允许跨站请求'});
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('Referrer-Policy','no-referrer');
 next();
});
app.use('/api',(req,res,next)=>{
 res.setHeader('Cache-Control','no-store');
 const token=(req.headers.cookie||'').split('; ').find(x=>x.startsWith('still_session='))?.split('=')[1]||'';
 const [id,mac]=token.split('.');
 let valid=false;
 if(id && /^[a-f0-9]{64}$/.test(mac||'')) valid=timingSafeEqual(Buffer.from(mac),Buffer.from(sign(id)));
 req.owner=valid?id:randomUUID();
 if(!valid) res.cookie('still_session',`${req.owner}.${sign(req.owner)}`,{httpOnly:true,sameSite:'strict',maxAge:365*86400000,path:'/'});
 next();
});
app.use(express.json({limit:'20kb'}));
app.get('/api/jobs',(req,res)=>res.json([...jobs.values()].filter(j=>j.owner===req.owner).map(publicJob)));
app.get('/api/health',(_,res)=>res.json({ready:true}));
function owned(req,res) { const job=jobs.get(req.params.id); if(!job||job.owner!==req.owner) {res.status(404).json({error:'找不到任务'});return null;} return job; }
app.get('/api/jobs/:id/events',(req,res)=>{
 const job=owned(req,res); if(!job) return;
 res.set({'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform','Connection':'keep-alive','X-Accel-Buffering':'no'}); res.flushHeaders();
 res.write(`data: ${JSON.stringify(publicJob(job))}\n\n`);
 if(!listeners.has(job.id))listeners.set(job.id,new Set());
 listeners.get(job.id).add(res);
 const heartbeat=setInterval(()=>res.write(': heartbeat\n\n'),15000);
 req.on('close',()=>{clearInterval(heartbeat); listeners.get(job.id)?.delete(res);});
});
app.get('/api/jobs/:id/images/:image',(req,res)=>{
 const job=owned(req,res);if(!job)return;
 const img=job.images.find(x=>x.id===req.params.image);
 if(!img)return res.status(404).json({error:'找不到图片'});
 const path=resolve(dataDir,job.id,img.file);
 if(req.query.download==='1') return res.download(path,`STILL-${job.ratio.replace(':','x')}-${img.id}${img.extension}`,{dotfiles:'allow'});
 res.sendFile(path,{dotfiles:'allow'});
});
app.get('/api/jobs/:id/source',(req,res)=>{const j=owned(req,res);if(j)res.sendFile(resolve(dataDir,j.id,'source.jpg'),{dotfiles:'allow'});});
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:3_000_000,files:1,fields:4,fieldSize:5000}});
app.post('/api/generate',upload.single('image'),(req,res)=>{
 const {ratio,scene,prompt=''}=req.body, count=Number(req.body.count);
 if(!ratios.includes(ratio)||!scenes.includes(scene)||!Number.isInteger(count)||count<1||count>4) return res.status(400).json({error:'请选择有效的比例、场景和 1–4 张图片'});
 const f=req.file;
 if(!f || f.mimetype!=='image/jpeg' || f.buffer[0]!==0xff || f.buffer[1]!==0xd8) return res.status(400).json({error:'请上传经过浏览器处理的商品照片'});
 if([...jobs.values()].some(j=>j.owner===req.owner&&j.status==='running')) return res.status(409).json({error:'已有任务正在生成，请等待完成'});
 const id=randomUUID();mkdirSync(resolve(dataDir,id),{mode:0o700});
 writeFileSync(resolve(dataDir,id,'source.jpg'),f.buffer,{mode:0o600});
 const job={id,owner:req.owner,ratio,scene,count,prompt:String(prompt).slice(0,2000),createdAt:Date.now(),status:'running',stage:'正在上传商品照',steps:[],images:[],answer:'',uploadedBytes:f.size};
 jobs.set(id,job);update(job);res.status(202).json(publicJob(job));
 void generate(job,f.buffer);
});
async function dify(path,options={}) {
 const response=await fetch(`${base}${path}`,{...options,headers:{...options.headers,Authorization:`Bearer ${apiKey}`}});
 if(!response.ok) { const e=await response.json().catch(()=>({}));throw new Error(`Dify ${response.status}：${e.message||'请求失败'}`); }
 return response;
}
function imageUrls(value,set,depth=0) {
 if(depth>18||value==null)return;
 if(typeof value==='string') {
  if(/^\/files\//.test(value)) set.add(new URL(value,base).href);
  for(const m of value.matchAll(/!\[[^\]]*\]\(\s*(https?:\/\/[^\s)]+)\s*\)/g)) set.add(m[1]);
  for(const m of value.matchAll(/https?:\/\/[^\s<>"'\\)]+/g)) if(/\.(png|jpe?g|webp)(?:\?|$)|\/image-preview|\/files\/tools\//i.test(m[0]))set.add(m[0]);
  if(/^[\[{]/.test(value.trim()))try{imageUrls(JSON.parse(value),set,depth+1);}catch{}
 } else if(Array.isArray(value))value.forEach(x=>imageUrls(x,set,depth+1));
 else if(typeof value==='object') {
  if((value.type==='image'||value.mime_type?.startsWith('image/')) && typeof value.url==='string')set.add(value.url);
  Object.values(value).forEach(x=>imageUrls(x,set,depth+1));
 }
}
// Pin DNS resolution for each HTTPS download, reject private/loopback networks and validate every redirect.
async function downloadImage(input,redirects=0) {
 const url=new URL(input);
 if(url.protocol!=='https:'||url.username||url.password||redirects>3)throw new Error('图片下载地址不受支持');
 let dnsTimer;
 const addresses=await Promise.race([lookup(url.hostname,{all:true}),new Promise((_,reject)=>{dnsTimer=setTimeout(()=>reject(new Error('图片地址解析网络超时')),10000);})]).finally(()=>clearTimeout(dnsTimer));
 const isPublic=({address:a,family:f})=>f===4 && !/^(0\.|10\.|127\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|192\.0\.|192\.88\.99\.|198\.(1[89])\.|198\.51\.100\.|203\.0\.113\.|22[4-9]\.|2[3-5]\d\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(a);
 const addr=addresses.find(isPublic);if(!addr)throw new Error('图片地址必须是公网 HTTPS 地址');
 return new Promise((resolvePromise,reject)=>{
  const request=https.get(url,{lookup:(_host,opts,cb)=>opts.all?cb(null,[addr]):cb(null,addr.address,addr.family)},response=>{
   if([301,302,303,307,308].includes(response.statusCode)) {response.resume();downloadImage(new URL(response.headers.location,url).href,redirects+1).then(resolvePromise,reject);return;}
   if(response.statusCode!==200){response.resume();reject(new Error(`图片下载失败（${response.statusCode}）`));return;}
   const mime=String(response.headers['content-type']||'').split(';')[0];
   const ext={'image/png':'.png','image/jpeg':'.jpg','image/webp':'.webp'}[mime];
   if(!ext){response.resume();reject(new Error('生成结果不是可下载的图片'));return;}
   const chunks=[];let total=0;
   response.on('data',c=>{total+=c.length;if(total>25_000_000)request.destroy(new Error('生成图片超过 25 MB'));else chunks.push(c);});
   response.on('end',()=>resolvePromise({buffer:Buffer.concat(chunks),extension:ext}));response.on('error',reject);
  });
  const deadline=setTimeout(()=>request.destroy(new Error('图片下载网络超时')),30000);
  request.on('close',()=>clearTimeout(deadline));request.setTimeout(30000,()=>request.destroy(new Error('图片下载网络超时')));request.on('error',reject);
 });
}
async function generate(job,buffer) {
 const ctrl=new AbortController(), timer=setTimeout(()=>ctrl.abort(),6*60*1000);
 let answer='', workflowDone=false, messageDone=false, workflowSeen=false;
 const urls=new Set();
 try {
  const form=new FormData();form.append('file',new Blob([buffer],{type:'image/jpeg'}),'product.jpg');form.append('user',job.owner);
  const file=await (await dify('/files/upload',{method:'POST',body:form,signal:ctrl.signal})).json();
  update(job,{stage:'正在分析商品，准备创作'});
  const ref={type:'image',transfer_method:'local_file',upload_file_id:file.id};
  const query=job.prompt || `请根据商品照生成 ${job.count} 张 ${job.ratio} 的商品场景图，场景类型为${job.scene}。保持商品外观一致，返回生成的图片。`;
  // Dify inputs are bound at conversation creation. A fresh run allows every selected setting to take effect.
  const response=await dify('/chat-messages',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({inputs:{product_image:ref,ratio:job.ratio,scene:job.scene,count:job.count},query,response_mode:'streaming',user:job.owner,auto_generate_name:false}),signal:ctrl.signal});
  const decoder=new TextDecoder();let pending='';
  function onEvent(e) {
   if(e.event==='error')throw new Error(e.message||'Dify 生成失败');
   if(e.event==='workflow_started'){workflowSeen=true;job.workflowId=e.workflow_run_id;}
   if(e.event==='workflow_paused'||e.event==='human_input_required')throw new Error('Dify 流程需要人工输入，请在应用中完成配置后重新生成');
   if(e.event==='node_started') {
    const d=e.data||{}, title=String(d.title||'生成步骤');
    job.steps.push({id:d.id||randomUUID(),title,status:'running'});
    update(job,{stage:title});
   }
   if(e.event==='node_finished') {
    const d=e.data||{}, step=job.steps.findLast(x=>x.id===d.id);
    if(step)step.status=d.status==='failed'?'error':'done';
    imageUrls(d.outputs,urls);
    update(job);
    if(d.status==='failed')throw new Error(d.error||`${d.title||'生成节点'}执行失败`);
   }
   if(e.event==='message'||e.event==='agent_message'){answer+=e.answer||'';}
   if(e.event==='message_replace')answer=e.answer||'';
   if(e.event==='message_file'&&e.type==='image'&&e.url)urls.add(e.url);
   if(e.event==='message_end'){messageDone=true;job.conversationId=e.conversation_id;imageUrls(e.files,urls);}
   if(e.event==='workflow_finished') {
    workflowDone=true;imageUrls(e.data?.outputs,urls);
    if(e.data?.status && e.data.status!=='succeeded')throw new Error(e.data.error||'Dify 工作流未成功完成');
   }
  }
  function drain(final=false){
   pending=pending.replace(/\r\n/g,'\n');
   let i;
   while((i=pending.indexOf('\n\n'))>=0){const frame=pending.slice(0,i);pending=pending.slice(i+2);const payload=frame.split('\n').filter(l=>l.startsWith('data:')).map(l=>l.slice(5).trimStart()).join('\n');if(payload&&payload!=='[DONE]')onEvent(JSON.parse(payload));}
   if(final&&pending.trim()){const line=pending.trim();pending='';if(line.startsWith('data:'))onEvent(JSON.parse(line.slice(5)));}
  }
  for await(const chunk of response.body){pending+=decoder.decode(chunk,{stream:true});drain();}
  pending+=decoder.decode();drain(true);
  if(!(workflowDone||(messageDone&&!workflowSeen)))throw new Error('网络流提前中断，未收到生成完成确认；已停止，没有自动重试');
  imageUrls(answer,urls);
  const cleanAnswer=answer.replace(/!\[[^\]]*\]\([^)]*\)/g,'').replace(/https?:\/\/\S+/g,'').replace(/\n{3,}/g,'\n\n').trim();
  update(job,{stage:'正在保存生成的图片',answer:cleanAnswer.slice(0,4000)});
  let idx=0;
  const seenContent = new Set(), seenFiles = new Set();
  for(const url of urls){
   if(url.includes(file.id))continue;
   const parsed = new URL(url);
   // Dify repeats the same signed tool file in node outputs, final output and message events.
   const fileIdentity = /\/files\/(?:tools\/)?[0-9a-f-]{36}/i.test(parsed.pathname)
    ? parsed.origin + parsed.pathname : parsed.href;
   if(seenFiles.has(fileIdentity)) continue;
   seenFiles.add(fileIdentity);
   const downloaded=await downloadImage(url);
   const digest=createHash('sha256').update(downloaded.buffer).digest('hex');
   if(seenContent.has(digest)) continue;
   seenContent.add(digest);
   const id=String(++idx).padStart(2,'0'),name=`image-${id}${downloaded.extension}`;
   writeFileSync(resolve(dataDir,job.id,name),downloaded.buffer,{mode:0o600});
   job.images.push({id,file:name,extension:downloaded.extension,url:`/api/jobs/${job.id}/images/${id}`});update(job);
  }
  if(!job.images.length)throw new Error('Dify 已运行完成，但没有返回可下载的图片。请检查 Chatflow 的生图节点及最终回复。');
  update(job,{status:'done',stage:'生成完成',finishedAt:Date.now(),notice:job.images.length!==job.count?`请求 ${job.count} 张，Dify 实际返回 ${job.images.length} 张，已完整保留结果。`:null});
 } catch(error) {update(job,{status:'error',error:safeError(error),finishedAt:Date.now(),answer:answer.replace(/https?:\/\/\S+/g,'').slice(0,2000)});}
 finally {clearTimeout(timer);}
}
app.use('/api',(req,res)=>res.status(404).json({error:'接口不存在'}));
app.use((error,req,res,next)=>{if(res.headersSent)return next(error);res.status(error.code==='LIMIT_FILE_SIZE'?413:400).json({error:error.code==='LIMIT_FILE_SIZE'?'图片必须小于 3 MB':safeError(error)});});
if(process.argv.includes('--dev')) {
 const {createServer}=await import('vite');
 const vite=await createServer({server:{middlewareMode:true},appType:'spa'});app.use(vite.middlewares);
} else {
 app.use(express.static(resolve(root,'dist'),{dotfiles:'deny'}));
 app.get('/{*path}',(_,res)=>res.sendFile(resolve(root,'dist/index.html')));
}
app.listen(port,'127.0.0.1',()=>console.log(`STILL studio ready at http://localhost:${port}`));
