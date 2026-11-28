import {gateOptions} from '../gate-finder.js';
import {spokenQuery,gateRequest,placeMatches} from './search.mjs';
import {scheduleAudio} from './schedule-audio.mjs';
import {localMic} from './local-mic.mjs';
import {connectLive} from './live.mjs';
const doha=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Qatar',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});
export function mountHamadVoice(sim){
 const root=document.createElement('div');root.id='hamad-voice';
 root.innerHTML=`<div class="hv-tools"><button class="hv-ask" aria-expanded="false"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4m-4 0h8"/></svg> Ask Hamad</button><button class="hv-present" aria-pressed="false">Presenter mode</button></div>
 <section class="hv-dialog" aria-label="Ask Hamad" hidden><header><h2>Ask Hamad</h2><button data-close aria-label="Close Ask Hamad">Close</button></header>
 <p class="hv-status" role="status">Find a place, an aircraft or a scheduled flight.</p><button class="hv-mic">Start GPT-Live-1 mic</button> <button class="hv-device">Local mic</button><form><input aria-label="Type a request" placeholder="Show me that plane…" maxlength="180"><button>Send</button></form>
 <div class="hv-choices"><button>Show me that plane</button><button>Replay that moment</button><button>Next flight to London</button><button>Show me the Lamp Bear</button><button>Show me an A380</button></div><div class="hv-results" aria-label="Matching places"></div></section>
 <aside class="hv-radio" aria-label="Hamad Radio"><header><h2>Hamad Radio</h2><button class="hv-mute" aria-pressed="false">Mute</button><button class="hv-min" aria-label="Minimize radio" aria-expanded="true">−</button></header>
 <div class="hv-body"><div class="hv-channel"><select aria-label="Radio channel" class="hv-select"><option value="schedule">Schedule apron</option><option value="a3">Ground · A3 crew</option></select><span>Simulated radio</span></div>
 <p class="hv-info" role="status">Tune in to the saved flight schedule.</p><div class="hv-history"></div><div class="hv-buttons"><button class="hv-play">Start radio</button><button class="hv-replay" hidden>Replay moment</button><button class="hv-next" hidden>Next call</button><button class="hv-return" hidden>Return to current view</button></div><small class="hv-credit"></small></div></aside>`;
 document.getElementById('experience').append(root);
 const el=s=>root.querySelector(s),say=t=>el('.hv-status').textContent=t,info=t=>el('.hv-info').textContent=t;
 const pack=fetch('./voice/audio/pack.json').then(r=>{if(!r.ok)throw Error('Radio audio pack unavailable.');return r.json()});
 const audio=new Audio(),speaker=new Audio();
 let calls=[],selected=null,heard=null,sourceSession='',tuned=false,busy=false,replay=null,muted=false,liveStop=null,recognizer=null,connecting=false;
 let voiceAnchor=null,voiceOn=false,playGeneration=0,objectURL=null;
 let lastSubject='radio';
 let channel='schedule',scheduleOwner=null,lastTime=null;
 const isSchedule=()=>channel==='schedule';
 const heardCall=()=>calls.find(c=>c.id===(voiceOn?voiceAnchor:heard))??null;
 function presenter(on){document.body.classList.toggle('hv-presenting',on);el('.hv-present').textContent=on?'Exit presenter':'Presenter mode';el('.hv-present').setAttribute('aria-pressed',String(on));requestAnimationFrame(()=>dispatchEvent(new Event('resize')))}
 el('.hv-present').onclick=()=>presenter(!document.body.classList.contains('hv-presenting'));presenter(new URLSearchParams(location.search).has('presenter'));
 function panel(open){el('.hv-dialog').hidden=!open;el('.hv-ask').setAttribute('aria-expanded',String(open));root.classList.toggle('hv-asking',open);if(open)el('input').focus();else {micGeneration++;stopMic()}}
 el('.hv-ask').onclick=()=>panel(el('.hv-dialog').hidden);el('[data-close]').onclick=()=>panel(false);
 el('.hv-min').onclick=()=>{const b=el('.hv-body');b.hidden=!b.hidden;el('.hv-min').textContent=b.hidden?'+':'−';el('.hv-min').setAttribute('aria-expanded',String(!b.hidden));el('.hv-min').setAttribute('aria-label',b.hidden?'Expand radio':'Minimize radio')};
 el('.hv-mute').onclick=()=>{audio.muted=muted=!muted;el('.hv-mute').textContent=muted?'Unmute':'Mute';el('.hv-mute').setAttribute('aria-pressed',String(muted))};
 function render(){
   const log=el('.hv-history');log.replaceChildren();
   for(const c of [...calls].reverse()){
    const row=document.createElement('div'),button=document.createElement('button');button.className='hv-event';button.textContent=(c.day?c.day+' ':'')+c.clock+'  ·  '+c.title;
    button.setAttribute('aria-pressed',String(c===selected));button.onclick=()=>{selected=c;render()};row.append(button);
    if(c===selected){const link=document.createElement('button');link.className='hv-plane';link.textContent=c.number||'Hamad 72';link.onclick=()=>void focus(c).catch(e=>info(e.message));
     const pilot=document.createElement('p'),ground=document.createElement('p');pilot.append(link,'  '+c.pilot);ground.textContent='Ground  ·  '+c.ground;row.append(pilot,ground)}log.append(row)
   }
   el('.hv-replay').hidden=!selected;el('.hv-next').hidden=!tuned||(!isSchedule()&&calls.some(c=>c.id==='crew'))||!!replay;
   el('.hv-return').hidden=!replay;
   el('.hv-play').textContent=!tuned?'Start radio':!audio.paused?'Stop call':'Listen again';
 }
 function stopAudio(){++playGeneration;audio.pause();audio.ontimeupdate=null;audio.onended=null;if(objectURL){URL.revokeObjectURL(objectURL);objectURL=null}}
 function restore(){stopAudio();if(replay?.row){sim.schedule.restore();lastTime=sim.schedule.time()}else if(replay)sim.live();replay=null;info('Current simulation view');render()}
 async function play(c,watch=false){
    if(!c)return;if(replay)restore();else stopAudio();const gen=playGeneration;
    if(watch){
      replay=c;
      if(c.row)await sim.schedule.focusCall(c,true);else sim.replay(c.time);
      if(gen!==playGeneration)return;
      info('Replaying '+c.clock+' · '+(c.number||'A3'));
    }
    if(c.row){
      const url=await scheduleAudio(c.row);
      if(gen!==playGeneration){URL.revokeObjectURL(url);return}
      objectURL=url;audio.src=url;
    }else audio.src=c.url;
    audio.muted=muted;audio.volume=voiceOn?.32:1;
    audio.ontimeupdate=()=>{if(watch&&gen===playGeneration){if(c.row)sim.schedule.scrub(c.time+audio.currentTime);else sim.scrub(c.time+audio.currentTime)}};
    audio.onended=()=>{if(gen!==playGeneration)return;info(watch?'Replay complete · '+c.clock:'Channel quiet · '+c.clock);render()};
    try{await audio.play();if(gen!==playGeneration)return;heard=c.id;lastSubject='radio';if(voiceOn)voiceAnchor=c.id;if(!watch)info('On air · '+c.clock);render()}
    catch{if(gen===playGeneration){info('Audio paused. Select Listen again to play.');render()}}
 }
 async function focus(c){if(c?.row){const result=await sim.schedule.focusCall(c);say(result);info(result);return result}
   if(!c||!sim.focus())return 'Tune in and play a call first.';const result='Showing Hamad 72, the aircraft from the '+c.clock+' call at A3.';say(result);info('Following Hamad 72 · A3');return result}
 let recordings;
 function observe(auto){
   const s=sim.state();if(!s){if(tuned){tuned=false;stopAudio();calls=[];selected=heard=replay=null;sourceSession='';info('Tune in for the A3 ground call.');render()}return}
   if(sourceSession!==s.session){calls=[];heard=null;selected=null;sourceSession=s.session;el('.hv-credit').textContent=recordings.provider+' · training callsign'+(s.source?' for '+s.source.number:' · A3 scenario')}
   for(const entry of recordings.calls){
    const time=entry.id==='stand'?0:s.allAboard;if(time==null||calls.some(c=>c.id===entry.id))continue;
    const c={...entry,time,session:s.session,clock:doha.format(Date.parse(s.epoch)+time*1000),url:'./voice/audio/'+entry.file};calls.push(c);selected=c;render();if(auto&&!replay&&!voiceOn)void play(c);
   }
 }
 function addSchedule(entries){
   for(const c of entries)if(!calls.some(existing=>existing.id===c.id))calls.push(c);
   calls.sort((a,b)=>a.time-b.time||a.id.localeCompare(b.id));
   if(calls.length>36)calls=calls.filter(c=>[heard,voiceAnchor,selected?.id,replay?.id].includes(c.id)||calls.indexOf(c)>=calls.length-32);
 }
 function clearChannel(){
   if(replay)restore();else stopAudio();
   calls=[];selected=null;heard=voiceAnchor=null;sourceSession='';tuned=false;lastTime=null;scheduleOwner=null;el('.hv-credit').textContent='';render();
 }
 async function switchChannel(value){
   if(channel===value)return;
   const wasA3=!isSchedule()&&tuned;clearChannel();if(wasA3)await sim.leave();
   channel=value;el('.hv-select').value=value;info(isSchedule()?'Tune in to the saved flight schedule.':'Tune in for the A3 ground call.');render();
 }
 async function tune(){
   if(busy)return;busy=true;el('.hv-play').disabled=el('.hv-select').disabled=true;info(isSchedule()?'Opening the schedule apron channel…':'Opening the A3 ground channel…');
   try{
     if(isSchedule()){
       const history=await sim.schedule.tune();scheduleOwner=sim.schedule.owner();lastTime=sim.schedule.time();
       tuned=true;addSchedule(history);selected=calls.at(-1);
       if(!selected){const c=sim.schedule.next();if(c){addSchedule([c]);selected=c;lastTime=sim.schedule.time()}}
       el('.hv-credit').textContent='ElevenLabs · saved timetable · simulated exchanges';
     }else{recordings=await pack;await sim.tune();tuned=true;observe(false)}
     if(selected)await play(selected);else info('No further modeled calls in this timetable.');
   }catch(e){info(e.message)}finally{busy=false;el('.hv-play').disabled=el('.hv-select').disabled=false;render()}
 }
 el('.hv-select').onchange=e=>void switchChannel(e.target.value).catch(e=>info(e.message));
 el('.hv-play').onclick=()=>{if(!tuned)return tune();if(!audio.paused){stopAudio();info('Playback stopped');render()}else void play(selected).catch(e=>info(e.message))};
 el('.hv-replay').onclick=()=>play(selected,true).catch(e=>info(e.message));el('.hv-return').onclick=restore;
 async function nextCall(){try{
   if(!isSchedule()){sim.next();observe(true);return}
   const c=sim.schedule.next();if(!c){info('End of the saved timetable.');return}lastTime=sim.schedule.time();addSchedule([c]);selected=c;render();await play(c);
 }catch(e){info(e.message)}}
 el('.hv-next').onclick=nextCall;
 setInterval(()=>{
   if(!tuned||busy||replay)return;
   if(!isSchedule()){observe(true);return}
   if(scheduleOwner!==sim.schedule.owner()){clearChannel();info('Schedule channel idle. Select Start radio.');return}
   const now=sim.schedule.time();if(now==null||now===lastTime)return;
   const seek=now<lastTime||now-lastTime>180;
   const rows=sim.schedule.events(seek?Math.max(0,now-1800):Math.floor(lastTime)+1,now);
   lastTime=now;if(!rows.length)return;
   addSchedule(rows);if(!selected||(!voiceOn&&audio.paused))selected=rows.at(-1);render();
   if(!seek&&!voiceOn&&audio.paused)void play(rows.at(-1)).catch(e=>info(e.message));
 },650);
 async function leaveRadio(){if(replay)restore();if(tuned&&!isSchedule()){clearChannel();await sim.leave()}}
 const results=el('.hv-results');
 function offer(items){
   results.replaceChildren();
   for(const item of items){const b=document.createElement('button');b.type='button';b.textContent=item.title;b.onclick=()=>{void (pending=pending.then(()=>visit(item)).then(say).catch(e=>say(e.message)))};results.append(b)}
 }
 async function interpretPlace(raw,places){
   const labels=places.map(p=>(p.title+' · '+p.key).slice(0,120));
   try{
     const r=await fetch('/api/place-match',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({query:raw,labels}),signal:AbortSignal.timeout(14000)});
     const {index}=await r.json();return Number.isInteger(index)?places[index]:null;
   }catch{return null}
 }
 function suggestCommands(names){
   for(const name of names){const b=document.createElement('button');b.type='button';b.textContent=name;b.onclick=()=>void run(name);results.append(b)}
 }
 async function visit(item){
   if(!item.located)return item.title+' is listed in the airport directory without a modeled location.';
   await leaveRadio();sim.go(item);return 'Showing '+item.title.replace(/[.]$/,'')+'.';
 }
 async function command(raw){
   const q=spokenQuery(raw);let result;offer([]);sim.closePreview();
   if(!q)return 'Please repeat the request.';
   const ref=/selected (?:call|moment)|this selected/.test(q)?selected:heardCall();
   if(/replay|rewind|watch.*moment/.test(q)){if(!ref)return 'Play a radio call first.';await play(ref,true);result='Replaying the '+ref.clock+' exchange with '+(ref.number||'Hamad 72')+'.'}
   else if(/return|go back|current view/.test(q)&&replay){restore();result='Back at the current simulation time.'}
   else if(/(?:previous|earlier|last) (?:radio )?(?:call|transmission)/.test(q)&&calls.length){const i=calls.findIndex(c=>c.id===(ref?.id??selected?.id));const c=calls[Math.max(0,i-1)];selected=c;await play(c,true);result='Replaying the '+c.clock+' exchange with '+(c.number||'Hamad 72')+'.'}
   else if(/next (?:radio )?(?:call|transmission)/.test(q)){if(!tuned)await tune();else await nextCall();result=el('.hv-info').textContent}
   else if(/where.*(?:going|headed|coming from)|what.*(?:route|type).*that|tell me (?:about (?:it|that (?:aircraft|plane|flight))|more about (?:it|that flight))\b|flight details/.test(q)){result=lastSubject==='radio'&&ref?.row?ref.number+' · '+ref.row.origin+' to '+ref.row.destination+' · '+ref.row.aircraftDescription:sim.schedule.currentFlight()}
   else if(/that (plane|aircraft|flight)|hamad (seven two|72)|plane i.*heard|plane.*just heard/.test(q)){result=ref&&(lastSubject==='radio'||/heard|radio|call/.test(q))?await focus(ref):await sim.schedule.showLast()}
   else if(/what can|give me (?:examples|ideas)|how (?:do|can) i use|^help$/.test(q)){result='You can visit airport places, find a scheduled flight by route, airline, type or number, ask how many flights are scheduled, and replay a radio call. Try “Next flight to Singapore”.'}
   else if(/(?:show|find|see|try).*another(?: one| plane| flight| aircraft| example)?$|^another one$/.test(q)){result=await sim.schedule.another();lastSubject='flight'}
   else if(/(?:run|play|start|activate|enable|switch to|turn on|resume).*(?:timetable|schedule|flight mode)|(?:pause|stop).*(?:timetable|schedule|flight clock)/.test(q)&&!/radio/.test(q)){if(replay)restore();result=await sim.schedule.clockControl(!/^(?:please )?(?:pause|stop)/.test(q))}
   else if(/(?:what|which|list|how many).*(?:apron|planes.*visible|aircraft.*visible)|(?:what|which).*(?:planes|aircraft).*(?:on screen|can i see)/.test(q)){result=await sim.schedule.visible()}
   else if(/radio|hear.*call|play.*call/.test(q)){if(/a3|crew/.test(q))await switchChannel('a3');else if(/schedule|apron/.test(q))await switchChannel('schedule');if(!tuned)await tune();else await play(selected);result=heard?'Playing the '+(isSchedule()?'schedule apron':'A3 ground')+' call.':'The channel has no call at this time.'}
   else if(/presenter/.test(q)){presenter(!/exit|leave|off/.test(q));result=el('.hv-present').textContent==='Exit presenter'?'Presenter mode on.':'Toolbar restored.'}
   else if(/close.*(menu|board|drawer)/.test(q)){sim.close();result='Closed.'}
   else if(/(?:what|how).*(?:happening|going on|sim time|simulation time|running|time is it)|(?:airport|sim) status/.test(q)){result=sim.status()}
   else{
     const gate=gateRequest(q);
     if(gate&&sim.hasView(gateOptions[gate])){await leaveRadio();sim.go(gateOptions[gate]);result='Showing gate '+gate+'.'}
     else if(/(?:flight|arrival|departure) board|open.*(?:board|map|schedule|timetable|journeys|catalog)|aircraft (?:catalog|catalogue)|^airport map$/.test(q)){
       const kind=/map/.test(q)?'map':/journeys/.test(q)?'journeys':/catalog/.test(q)?'catalogue':/schedule|timetable/.test(q)?'schedule':'board';
       await leaveRadio();sim.menu(kind);result='Opened '+kind+'.';
     }else{
       const places=sim.places(),ranked=placeMatches(raw,places);
       const flightLike=/\b(?:flight\w*|plane|aircraft|airline\w*|airways|airbus|boeing|incoming|outbound|landed|next|a3\d\d|7\d7)\b/.test(q);
       if(ranked[0]?.strong&&!flightLike&&!gate)result=await visit(ranked[0].item);
       else{
         if(replay)restore();
         const operational=sim.operation(q);
         const schedule=operational??await sim.schedule.answer(raw);
         if(schedule){result=schedule;if(!operational&&/^(?:Showing|[A-Z0-9]{2}\d)/.test(schedule))lastSubject='flight';if(/^(?:No matching|I couldn’t match|No later|No earlier)/.test(result))suggestCommands(['Next departure','Next arrival','Open aircraft catalogue'])}
         else if(ranked[0]?.strong&&!gate)result=await visit(ranked[0].item);
         else{
           const resolved=gate?null:await interpretPlace(raw,places);
           if(resolved){const answer=await visit(resolved);say(answer);return answer}
           const options=(gate?sim.places().filter(x=>x.view&&new RegExp('gate '+gate[0]+'\\d','i').test(x.title)):ranked.map(x=>x.item)).slice(0,3);
           offer(options);
           result=options.length?'I found no exact match. Similar names include '+options.map(p=>p.title.replace(/[.]$/,'')).join(', ')+'.':'I found no matching place or scheduled flight. Try an airport landmark, an airline name, or a destination.';
         }
       }
     }
   }
   say(result);return result;
 }
 let pending=Promise.resolve();const run=text=>{pending=pending.then(()=>command(text)).catch(e=>{const msg=e.message||'Could not change view.';say(msg);return msg});return pending};
 el('form').onsubmit=e=>{e.preventDefault();const field=el('input');void run(field.value);field.value=''};
 el('.hv-choices').onclick=e=>{if(e.target.tagName==='BUTTON')void run(e.target.textContent)};
 function micState(msg,on){voiceOn=on;audio.volume=on?.16:1;say(msg);el('.hv-mic').textContent=on?'Stop mic':'Start GPT-Live-1 mic'}
 function stopMic(){recognizer?.(false);recognizer=null;liveStop?.();liveStop=null;voiceOn=false;audio.volume=1}
 let micGeneration=0;
 el('.hv-mic').onclick=async()=>{
    if(connecting)return;if(liveStop&&voiceOn){stopMic();return}
    stopMic();const gen=++micGeneration;connecting=true;el('.hv-mic').disabled=true;voiceAnchor=heard;
    say('Connecting to GPT-Live-1…');
    try{const stop=await connectLive({command:run,status:micState,speaker});if(gen!==micGeneration||el('.hv-dialog').hidden)stop();else liveStop=stop}
    catch(e){micState(e.message,false)}finally{connecting=false;el('.hv-mic').disabled=false}
 };
 el('.hv-device').onclick=async()=>{
   if(connecting)return;if(recognizer){await recognizer(true);return}
   stopMic();voiceAnchor=heard;voiceOn=true;audio.volume=.16;const button=el('.hv-device');
   connecting=true;button.disabled=true;el('.hv-mic').disabled=true;
   try{
     const release=await localMic({onText:async text=>{const result=await run(text);info('Heard “'+text+'”');say(result)},onStatus:say,
       onEnd:()=>{recognizer=null;voiceOn=false;audio.volume=1;button.textContent='Local mic';el('.hv-mic').disabled=false}});
     if(el('.hv-dialog').hidden){await release(false)}else{recognizer=release;button.textContent='Finish speaking'}
   }catch(e){voiceOn=false;audio.volume=1;say(e.message);el('.hv-mic').disabled=false}
   finally{connecting=false;button.disabled=false}
 };
 window.addEventListener('pagehide',()=>{stopMic();stopAudio()});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!el('.hv-dialog').hidden){micGeneration++;panel(false);el('.hv-ask').focus()}});
 return root;
}
