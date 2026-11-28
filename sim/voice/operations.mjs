// Only answer physical activity questions from actors in this run.
export function movementQuery(q,snapshot) {
  const land=/\b(?:landed|touchdown)\b/.test(q);
  const inbound=/\b(?:landing|on approach|coming in to land)\b/.test(q);
  const queue=/\b(?:queue|queued|line up|in line)\b/.test(q)&&/take ?off|depart/.test(q);
  if(!(land||inbound||queue)||/\bscheduled?\b/.test(q))return null;
  const field=snapshot.operations?.airfield;
  if(!field?.actors?.length)return null;
  let actor,description;
  if(land){
    actor=field.actors.filter(a=>Number.isFinite(a.touchdownAt)&&a.touchdownAt<=snapshot.time).sort((a,b)=>b.touchdownAt-a.touchdownAt)[0];
    description='the latest modeled touchdown in this run';
  }else if(inbound){
    actor=field.actors.find(a=>a.phase==='approach'&&a.rendered);description='on approach in this run';
  }else{
    const queued=(field.resources??[]).flatMap(r=>(r.queueFlightIds??[]).slice(0,1));
    actor=field.actors.find(a=>queued.includes(a.flightId));description='first in its modeled departure resource queue';
  }
  if(!actor)return {message:'This run currently has '+(land?'no recorded touchdown':inbound?'no aircraft on approach':'no queued departure')+'. Ask for the '+(queue?'next scheduled departure':'latest scheduled arrival')+' to check the timetable.'};
  const f=(snapshot.flights??[]).find(f=>f.id===actor.flightId);
  return {actor,message:(f?.displayNumber??actor.id)+' is '+description+'. Current phase: '+String(actor.phase).replaceAll('_',' ')+'.'};
}
