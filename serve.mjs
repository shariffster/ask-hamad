import {interpretPlace} from './voice-directory.mjs';
import {spawn} from 'node:child_process';
import http from 'node:http';
import {readFile,stat,realpath} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('.',import.meta.url)), port=64871;
const types={html:'text/html',js:'text/javascript',mjs:'text/javascript',css:'text/css',json:'application/json',glb:'model/gltf-binary',png:'image/png',jpg:'image/jpeg',mp3:'audio/mpeg',wav:'audio/wav',svg:'image/svg+xml',woff2:'font/woff2',wasm:'application/wasm'};
async function key(){if(process.env.OPENAI_API_KEY)return process.env.OPENAI_API_KEY;try{return (await readFile(path.join(root,'.env.local'),'utf8')).match(/^\s*OPENAI_API_KEY\s*=\s*["']?([^"'\s#]+)/m)?.[1]}catch{return null}}
const host='127.0.0.1:'+port;let opening=false;
http.createServer(async(req,res)=>{
 const json=(status,data)=>{res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(data))};
 try{
 if(req.headers.host!==host && req.headers.host!=='localhost:'+port)return json(403,{error:'Loopback host required'});
 const url=new URL(req.url,'http://'+host),pathname=decodeURIComponent(url.pathname);
 if(pathname==='/api/local-speech'){
 if(req.method!=='POST'||req.headers.origin!=='http://'+req.headers.host)return json(403,{error:'Open the local simulator to use its microphone.'});
 const parts=[];let size=0;
 for await(const part of req){size+=part.length;if(size>256000)return json(413,{error:'Voice command too long'});parts.push(part)}
 if(!size)return json(400,{error:'Empty recording'});
 const child=spawn(path.join(root,'.voice-runtime/bin/python'),[path.join(root,'tools/transcribe.py')],{stdio:['pipe','pipe','ignore']});
 let out='';child.stdout.on('data',p=>out+=p);child.stdin.on('error',()=>{});
 const complete=new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',code=>code===0?resolve():reject(Error('Recognizer unavailable')))});
 child.stdin.end(Buffer.concat(parts));const timer=setTimeout(()=>child.kill(),11000);
 try{await complete;return json(200,JSON.parse(out))}finally{clearTimeout(timer)}
 }
 if(pathname==='/api/place-match'){
   if(req.method!=='POST'||req.headers.origin!=='http://'+req.headers.host)return json(403,{error:'Open the local simulator.'});
   let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>100000)return json(413,{error:'Directory request too large.'})}
   const {query,labels}=JSON.parse(raw);
   if(typeof query!=='string'||query.length>320||!Array.isArray(labels)||labels.length>1200||!labels.every(v=>typeof v==='string'&&v.length<=120))return json(400,{index:-1});
   const token=await key();if(!token)return json(200,{index:-1});
   try{return json(200,{index:await interpretPlace(token,query,labels)})}catch{return json(200,{index:-1})}
 }
 if(pathname==='/api/voice-status')return json(200,{configured:Boolean(await key())});
 if(pathname==='/api/live'){
 if(req.method!=='POST'||req.headers.origin!=='http://'+req.headers.host)return json(403,{error:'Open this simulator locally to connect.'});
 const token=await key();if(!token)return json(503,{error:'GPT-Live-1 needs the event project key. Typed commands are ready.'});
 if(opening)return json(429,{error:'A connection is already opening.'});
 let body='';for await(const part of req){body+=part;if(body.length>64000)return json(413,{error:'Offer too large'})}
 const {sdp}=JSON.parse(body);if(typeof sdp!=='string'||!sdp.startsWith('v=0'))return json(400,{error:'Invalid media offer'});
 opening=true;try{
 const upstream=await fetch('https://api.openai.com/v1/live/sessions',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},signal:AbortSignal.timeout(25000),body:JSON.stringify({session:{model:'gpt-live-1',delegation:{type:'client'},instructions:'You are Ask Hamad in a simulated airport. Delegate every request about a place, flight, airline, aircraft, route, airport activity, sim clock or interface, including follow-ups, to the client. It knows the actual scene, the dated timetable, and which radio call was heard. Use the returned flight number and time. Never assume a callsign, actual landing or stand. Say briefly when the client finds a catalogue example or a scheduled time. Speak only after the client returns its result. Keep replay confirmations very short so the radio is audible.'},transport:{type:'webrtc',sdp}})});
 const data=await upstream.json();if(!upstream.ok)return json(upstream.status,{error:'GPT-Live-1 could not connect ('+upstream.status+'). '+String(data.error?.code||'Check project access or credit.')});
 return json(201,{sdp:data.transport.sdp});
 }finally{opening=false}}
 if(!['GET','HEAD'].includes(req.method))return json(405,{error:'Unsupported method'});
 if(pathname==='/'){res.writeHead(302,{location:'/sim/'});return res.end()}
 if(!/^\/(sim|preview)\//.test(pathname)||pathname.split('/').some(p=>p.startsWith('.')))return json(404,{error:'Missing'});
 const file=await realpath(path.join(root,pathname,pathname.endsWith('/')?'index.html':''));if(!['sim','preview'].some(dir=>file.startsWith(path.join(root,dir)+path.sep)))return json(404,{error:'Missing'});
 const meta=await stat(file);if(!meta.isFile())return json(404,{error:'Missing'});
 res.writeHead(200,{'content-type':types[path.extname(file).slice(1)]||'application/octet-stream','content-length':meta.size});if(req.method==='HEAD')return res.end();
 const stream=createReadStream(file);stream.on('error',()=>res.destroy());res.on('close',()=>stream.destroy());stream.pipe(res);
 }catch(error){if(!res.headersSent)json(error.code==='ENOENT'?404:500,{error:error.code==='ENOENT'?'Missing file':'Request could not complete.'});else res.destroy()}
}).listen(port,'127.0.0.1',()=>console.log('HIA Voice http://'+host+'/sim/'));
