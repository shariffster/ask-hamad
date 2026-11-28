import {catalogueMatch} from './model-preview.mjs';
import {flightRequest,describeFlight} from './search.mjs';
import {radioLines} from './schedule-audio.mjs';

const clock=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Qatar',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
const date=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Qatar',day:'numeric',month:'short'});
export function createVoiceSchedule(host) {
  let catalog,loading,bookmark,lastFlight,lastQuery;
  async function data(){
    if(!loading)loading=Promise.all([host.ledger(),fetch(new URL('./airports.json',import.meta.url)).then(r=>{if(!r.ok)throw Error('Airport directory unavailable.');return r.json()})]).then(([ledger,airports])=>{
      catalog={ledger,airports,prefixes:new Set(ledger.rows.map(r=>r.flightNumber.slice(0,2).toUpperCase()))};return catalog;
    }).catch(e=>{loading=null;throw e});
    return loading;
  }
  function timeFor(row){return (row.direction==='arrivals'?Math.ceil(row.at/60):Math.floor(row.at/60))*60}
  function projected(row,time){return host.apron(time).find(item=>item.row.legId===row.legId)}
  function call(row){
    return {id:row.legId,row,time:timeFor(row),number:row.flightNumber,clock:clock.format(new Date(row.scheduledAt)),day:date.format(new Date(row.scheduledAt)),title:row.flightNumber+' · '+row.origin+' → '+row.destination,...radioLines(row)};
  }
  function events(from,to) {
    if(!catalog||!host.owner()||from>to)return [];
    const l=catalog.ledger,rows=l.rows.slice(l.bound(Math.max(0,from)),l.bound(to,true));
    // Sample transmissions from legs which have a model on the apron at their timetable event.
    return rows.filter(r=>projected(r,timeFor(r))).map(call);
  }
  async function tune(){
    await data(); await host.enable();host.run(true);
    const now=host.owner().getTime();
    return events(Math.max(0,now-3600),now).slice(-12);
  }
  function next(){
    const t=host.owner()?.getTime();if(t==null)return null;
    const l=catalog.ledger;
    for(let i=l.bound(t,true);i<l.rows.length;i++){
      const r=l.rows[i];if(projected(r,timeFor(r))){host.seek(timeFor(r));return call(r)}
    }
    return null;
  }
  function remember(){if(!bookmark)bookmark=host.bookmark()}
  function restore(){const saved=bookmark;bookmark=null;if(saved&&saved.owner===host.owner())host.restore(saved)}
  async function show(row,{at,runAfter=host.isPlaying(),allowSeek=true}={}){
    await host.enable();
    const owner=host.owner();host.run(false);
    if(at!==undefined && allowSeek)host.seek(at);
    let now=owner.getTime(),item=projected(row,now);
    if(!item&&allowSeek&&at===undefined){
      now=timeFor(row);host.seek(now);item=projected(row,now);
    }
    if(item&&await host.focus(item,owner)){
      host.run(runAfter);lastFlight=row;
      return 'Showing '+row.flightNumber+' on the simulated apron. '+describeFlight(row,catalog.airports).split(' · ').slice(1).join(' · ');
    }
    if(host.owner()!==owner)return 'The simulation changed before this aircraft could be shown.';
    // The board selects from the active service day. Keep its clock when possible.
    if(catalog.ledger.dateAt(now)!==catalog.ledger.dateAt(row.at))host.seek(row.at);
    host.board(row);host.run(runAfter);lastFlight=row;
    return describeFlight(row,catalog.airports)+' Showing its flight-board entry.';
  }
  async function focusCall(c,replay=false){
    if(!c?.row)return 'Play a schedule call first.';
    if(replay){restore();remember();}
    return show(c.row,{at:replay?c.time:undefined,runAfter:!replay&&host.isPlaying()});
  }
  async function answer(raw,{another=false}={}) {
    const {ledger,airports,prefixes}=await data();
    const req=flightRequest(raw,airports,prefixes);
    if(!req)return null;
    if(req.unknownRoute)return 'I couldn’t match that route. Use an airport name or its three-letter code.';
    const previousLeg=another?lastFlight?.legId:null;
    const all=ledger.rows.filter(r=>r.legId!==previousLeg&&req.matches(r));
    lastQuery=raw;
    if(!all.length){
      const match=catalogueMatch(req);
      if(match){lastFlight=null;await host.preview(match);return 'No matching scheduled leg. Showing the catalogue model: '+match.body.name+' · '+match.livery.label+'.'}
      return 'No matching flight in the saved timetable. Try an airline, aircraft family, city or flight number.';
    }
    await host.enable();
    const now=host.owner().getTime(), active=host.apron(now);
    if(/\b(?:how many|list|which flights)\b/i.test(raw)){
      const day=ledger.dateAt(now),onDay=ledger.day(day).filter(r=>req.matches(r));
      const examples=onDay.filter(r=>r.at>=now).slice(0,3);
      return onDay.length+' matching scheduled flights on '+day+' (Doha)'+(examples.length?'. Upcoming: '+examples.map(r=>r.flightNumber+' '+clock.format(new Date(r.scheduledAt))).join(', '):'')+'.';
    }
    const current=!req.temporal&&active.find(i=>i.row.legId!==previousLeg&&req.matches(i.row)&&host.visible(i.row.legId));
    let row=current?.row;
    if(!row){
      const ordered=req.previous?all.filter(r=>r.at<=now).reverse():all.filter(r=>r.at>=now);
      if(!ordered.length && !req.temporal)ordered.push(...[...all].reverse());
      if(!ordered.length)return req.previous?'No earlier matching flight in this timetable.':'No later matching flight in this timetable.';
      row=ordered[0];
      if(!req.temporal&&!req.flight)row=ordered.slice(0,80).find(r=>projected(r,timeFor(r)))??row;
    }
    const prefix=req.observed?'The schedule records planned times only. ':'';
    if(/^(?:what|when|which|how|tell me|where is|is there|are there)\b/i.test(raw.trim())&&!/\b(?:show|take me|focus)\b/i.test(raw)){lastFlight=row;return prefix+describeFlight(row,airports)}
    return prefix+await show(row,{at:current?now:timeFor(row)});
  }
  async function clockControl(run){
    if(run){await data();await host.enable()}else if(!host.owner())return 'The sourced flight schedule is not running.';
    host.run(run);const now=host.owner().getTime();
    return (run?'Running':'Paused')+' the saved schedule at '+catalog.ledger.dateAt(now)+' '+clock.format(new Date(Date.parse(catalog.ledger.manifest.epochISO)+now*1000))+' Doha time.';
  }
  async function visible(){
    await data();await host.enable();
    const items=host.apron(host.owner().getTime()).filter(i=>host.visible(i.row.legId));
    if(!items.length)return 'There are no loaded schedule aircraft on the apron at this instant. Try a flight number or Next departure.';
    return items.length+' modeled aircraft on the apron. '+items.slice(0,4).map(i=>i.row.flightNumber+' ('+i.body.name.split(' · ')[0]+')').join(', ')+'.';
  }
  return {tune,next,events,answer,focusCall,restore,clockControl,visible,another:()=>lastQuery?answer(lastQuery,{another:true}):'Find a flight by route, airline or aircraft type first.',time:()=>host.owner()?.getTime()??null,owner:host.owner,
    scrub:t=>{if(bookmark&&host.owner()===bookmark.owner)host.seek(t,false)},isReplaying:()=>!!bookmark,
    showLast:()=>lastFlight?show(lastFlight):'Find a flight or play a radio call first.',
    currentFlight:()=>lastFlight?describeFlight(lastFlight,catalog.airports):'Select a flight first.'};
}
