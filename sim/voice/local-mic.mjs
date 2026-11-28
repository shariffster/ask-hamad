export async function localMic({onText,onStatus,onEnd}){
 const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}});
 let ctx,source,work,done=false,endTimer,lastSpeech=0,began=performance.now();const chunks=[];
 async function finish(send=true){
   if(done)return;done=true;clearTimeout(endTimer);
   stream.getTracks().forEach(t=>t.stop());source?.disconnect();work?.disconnect();if(ctx)await ctx.close();
   try{
    if(!send)return;
    onStatus('Recognizing on this Mac…');
    const r=await fetch('/api/local-speech',{method:'POST',headers:{'content-type':'application/octet-stream'},body:new Blob(chunks),signal:AbortSignal.timeout(12000)});
    const data=await r.json();if(!r.ok)throw Error(data.error);
    if(data.text)await onText(data.text);else onStatus('No speech heard. Try again closer to the microphone.');
   }catch(e){onStatus(e.message)}finally{onEnd()}
 }
 try{
 ctx=new AudioContext({sampleRate:16000});await ctx.audioWorklet.addModule(new URL('./capture.mjs',import.meta.url));
 source=ctx.createMediaStreamSource(stream);work=new AudioWorkletNode(ctx,'hamad-mono');source.connect(work);work.connect(ctx.destination);await ctx.resume();
 work.port.onmessage=({data})=>{
  if(done)return;chunks.push(data.buffer);const now=performance.now();if(data.rms>.013)lastSpeech=now;
  if(lastSpeech&&now-lastSpeech>750&&now-began>1000)void finish();
 };endTimer=setTimeout(()=>void finish(),6500);onStatus('Listening locally. Say “show me that plane.”');
 return finish;
 }catch(e){await finish(false);throw e}
}
