import {liveTurns} from './turns.mjs';
/** GPT-Live owns turn-taking and audio. Resolve client delegations against the local scene. */
export async function connectLive({command, status, speaker}) {
  const peer=new RTCPeerConnection(), abort=new AbortController();
  let stream, channel, timer, finalTimer, ending=false, active=false;
  const turns=liveTurns({command,send:msg=>{if(channel?.readyState==='open')channel.send(JSON.stringify(msg))}});
  function dispose(){
    if(peer.signalingState==='closed')return;
    turns.close();clearTimeout(timer);clearTimeout(finalTimer);abort.abort();stream?.getTracks().forEach(t=>t.stop());
    speaker.pause();speaker.srcObject=null;channel?.close();peer.close();status('Microphone off',false);
  }
  function end(){
    if(ending)return;ending=true;turns.close();stream?.getAudioTracks().forEach(t=>{t.enabled=false});
    if(active&&channel.readyState==='open'){channel.send(JSON.stringify({type:'session.close'}));finalTimer=setTimeout(dispose,3000)}else dispose();
  }
  try{
    const available=await fetch('/api/voice-status',{signal:abort.signal}).then(r=>r.json());
    if(!available.configured)throw Error('GPT-Live-1 needs the event project key. You can type a request below.');
    stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}});
    stream.getTracks().forEach(t=>peer.addTrack(t,stream));speaker.autoplay=true;
    peer.ontrack=e=>{speaker.srcObject=e.streams[0]??new MediaStream([e.track]);speaker.play().catch(()=>status('Allow audio playback to hear Hamad.',true))};
    channel=peer.createDataChannel('oai-events');
    channel.onmessage=async({data})=>{
      const msg=JSON.parse(data);
      if(msg.type==='session.started'){active=true;status('Listening · GPT-Live-1',true)}
      if(msg.type==='session.input_transcript.delta')turns.input(msg);
      if(msg.type==='session.delegation.created')turns.delegation(msg);
      if(msg.type==='session.closed')dispose();
      if(msg.type==='error'){end();status(msg.error?.message||'Voice session error',false)}
    };
    channel.onclose=dispose;peer.onconnectionstatechange=()=>{if(peer.connectionState==='failed')dispose()};
    await peer.setLocalDescription(await peer.createOffer());
    if(peer.iceGatheringState!=='complete')await new Promise((resolve,reject)=>{
      const fail=setTimeout(()=>{peer.removeEventListener('icegatheringstatechange',check);reject(Error('Microphone network negotiation timed out.'))},10000);
      function check(){if(peer.iceGatheringState==='complete'){clearTimeout(fail);peer.removeEventListener('icegatheringstatechange',check);resolve()}}
      peer.addEventListener('icegatheringstatechange',check);check();
    });
    const response=await fetch('/api/live',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sdp:peer.localDescription.sdp}),signal:AbortSignal.timeout(30000)});
    const result=await response.json();if(!response.ok)throw Error(result.error||'Voice connection unavailable.');
    await peer.setRemoteDescription({type:'answer',sdp:result.sdp});
    timer=setTimeout(end,120000);return end;
  }catch(e){dispose();throw e}
}
