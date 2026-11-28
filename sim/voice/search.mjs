import registry from '../sourced-schedule/aircraft/registry.mjs';

const digitWords = {zero:'0',oh:'0',one:'1',two:'2',three:'3',four:'4',five:'5',six:'6',seven:'7',eight:'8',nine:'9',niner:'9'};
export function normalize(value) {
  return String(value??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[’']/g,'').replace(/[^a-z0-9]+/g,' ').trim();
}
const compact = s=>normalize(s).replaceAll(' ','');
const phrase=(q,x)=>(' '+q+' ').includes(' '+x+' ');
export function spokenQuery(raw) {
  return normalize(raw).replace(/\btriple seven\b/g,'777').replace(/\bdreamliner\b/g,'787')
    .replace(/\b(?:zero|oh|one|two|three|four|five|six|seven|eight|nine|niner)(?: (?:zero|oh|one|two|three|four|five|six|seven|eight|nine|niner))*\b/g,m=>m.split(' ').map(w=>digitWords[w]).join('')).replace(/\bq r\b/g,'qr');
}
const gateLetters={alpha:'a',alfa:'a',bravo:'b',charlie:'c',delta:'d',echo:'e',bee:'b',see:'c',dee:'d'};
export function gateRequest(q) {
  if(!/\bgate\b/.test(q)&&!/^([abcde]\s*\d{1,2})$/.test(q))return null;
  const m=/\b(?:gate\s+)?(alpha|alfa|bravo|charlie|delta|echo|bee|see|dee|[abcde])\s*0*(\d{1,2})\b/.exec(q);
  if(!m||(!q.includes('gate')&&/\b(?:airbus|flight|boeing)\b/.test(q)))return null;
  const id=(gateLetters[m[1]]??m[1]).toUpperCase()+Number(m[2]);return id;
}
const fillers=new Set('a an the can could would will you i me my we us please show take bring find locate go where is are to at for looking want get see visit around inside lets do have there airport hamad international on of any some in this simulation sim model modeled available again now view like whats what about tell point camera towards towards navigate over here something called named thats id love'.split(' '));
const placeAliases=[[/\b(?:yellow|teddy) bear\b/g,'lamp bear'],[/\b(?:subway|train station|metro station)\b/g,'metro platform'],[/\b(?:luggage|baggage) (?:claim|carousels?)\b/g,'baggage reclaim'],[/\b(?:control tower|atc tower)\b/g,'air traffic control tower'],[/\b(?:shopping|dutyfree)\b/g,'duty free']];
export function placeMatches(raw,places) {
  let q=normalize(raw);
  for(const [exp,replacement] of placeAliases)q=q.replace(exp,replacement);
  const words=q.split(' ').filter(w=>!fillers.has(w));if(!words.length)return [];
  const target=words.join(' '),matches=[];
  for(const item of places){
    const name=normalize(item.title),id=normalize(item.key), names=[name,id];
    const tags=normalize(item.tags),all=(name+' '+id+' '+tags).split(' ');
    const count=words.filter(w=>all.includes(w)).length;
    if(!count)continue;
    const exact=names.includes(target),contains=names.some(n=>phrase(n,target));
    const coverage=count/words.length;
    const score=(exact?120:contains?78:0)+coverage*45+count*4+(item.located?4:0)+(item.view?2:0)-Math.min(name.length,90)*.055;
    matches.push({item,score,strong:exact||contains||coverage===1});
  }
  return matches.sort((a,b)=>b.score-a.score||a.item.title.localeCompare(b.item.title));
}
const descriptionBodies=new Map(registry.bodies.flatMap(b=>b.descriptions.map(d=>[d.raw,b])));
const operators=new Map();
for(const body of registry.bodies)for(const paint of body.model?.appearances??[]){
  if(!paint.carrier)continue;
  const label=normalize(paint.label.split(' · ')[0]);
  for(const alias of [label,label.replace(/ (airlines|airways)$/,''),paint.carrier.toLowerCase()])
    if(alias.length>=2)operators.set(alias,paint.carrier);
}
const marketNumber=value=>String(value??'').toUpperCase().replace(/^([A-Z0-9]{2})0+(?=\d)/,'$1');
const aliasCities={nyc:'new york',jfk:'john f kennedy',bangalore:'bengaluru',bombay:'mumbai',madras:'chennai',peking:'beijing'};
export function flightRequest(raw,airports,prefixes) {
  let q=spokenQuery(raw);
  const operatorsByLength=[...operators].sort((a,b)=>b[0].length-a[0].length);
  const operator=operatorsByLength.find(([name])=>phrase(q,name)&&(/airlines|airways/.test(name)||!new RegExp('\\b(?:to|from|for|into) (?:the )?'+name+'(?: |$)').test(q)));
  const number=q.match(/\b([a-z][a-z0-9]|[0-9][a-z])\s*([0-9]{1,4}[a-z]?)\b/);
  const numberValid=number&&(prefixes.has(number[1].toUpperCase())||/\bflight\b/.test(q))&&!['to','at','in'].includes(number[1]);
  const type=q.match(/\b(?:airbus\s*|boeing\s*|embraer\s*)?([ab]?\s*3[0-9]{2}|b?7[0-9]7|e\s*19[05])(?:\s+(?:max\s*)?(\d{1,4}(?:er|lr|neo)?))?\b/);
  const direction=/\b(?:arriv\w*|incoming|inbound|land(?:ed|ing|s)?|from)\b/.test(q)?'arrivals':/\b(?:depart\w*|outbound|leav\w*|take ?off|taking off|to fly)\b/.test(q)?'departures':null;
  const previous=/\b(?:just|last|latest|previous|recently|most recent)\b/.test(q);
  const flightTerms=/\b(?:flight\w*|plane|aircraft|airline|fly|flying|flown|schedule\w*|takeoff|landing|landed|incoming|outbound|inbound|departures?|arrivals?)\b/.test(q);
  // Remove the carrier before route matching so "Singapore Airlines" alone means the airline.
  const routeText=(operator?q.replace(operator[0],' '):q).replace(/\b(?:take|bring) me to (?:the |a |an )?/, '');
  function airportCodes(text){
    const hints=[];
    for(const [alias,name] of Object.entries(aliasCities))if(phrase(text,alias))text+=' '+name;
    for(const [code,[city,name]] of Object.entries(airports)){
      const cityName=normalize(city),airportName=normalize(name).replace(/\b(?:international|airport)\b/g,'').replace(/\s+/g,' ').trim();
      const nick=airportName.split(' ').filter(w=>w.length>=4&&!cityName.split(' ').includes(w));
      const names=[cityName,airportName,...nick].filter(s=>s.length>=3&&!['city','saint','north','south','east','west','king','queen','international','airport','bin','new','state','sultan','president','island','area','metropolitan','county','national'].includes(s));
      if(flightTerms||operator||numberValid||type||/\b(?:to|from)\b/.test(q))names.push(code.toLowerCase());
      const hit=names.filter(x=>phrase(text,x)).sort((a,b)=>b.length-a.length)[0];
      if(hit)hints.push({code,hit});
    }
    const best=hints.reduce((s,x)=>Math.max(s,x.hit.length),0);
    return new Set(hints.filter(x=>x.hit.length===best).map(x=>x.code));
  }
  const routes=airportCodes(routeText);
  if(!flightTerms&&!numberValid&&!type&&!operator&&!routes.size&&!direction)return null;
  const originText=routeText.match(/\bfrom (.+?)(?=\bto |$)/)?.[1];
  const destText=routeText.match(/\b(?:to|bound for|headed for) (.+?)(?=\bfrom |$)/)?.[1];
  const origins=originText?airportCodes(originText):new Set(),destinations=destText?airportCodes(destText):new Set();
  const routeDirection=destinations.has('DOH')?'arrivals':origins.has('DOH')?'departures':direction??(destinations.size?'departures':null);
  const explicitRoute=/\b(?:flight\w*|fly|aircraft|plane|arriv\w*|depart\w*)\b.*\b(?:to|from|bound for|headed for)\s+(?!take off\b|land\b|depart\b)/.test(routeText);
  const unknownRoute=explicitRoute&&(!routes.size||(originText&&!origins.size)||(destText&&!destinations.size));
  const airlineNumber=operator&&(!type||/\bflight \d/.test(q))&&q.match(new RegExp('\\b'+operator[0]+' (?:flight )?(\\d{1,4})\\b'));
  const flight=numberValid?marketNumber(number[1]+number[2]):null;
  const typeDigits=type&&!(numberValid&&number.index<=type.index&&type.index<number.index+number[0].length)?compact(type[1]).replace(/^[abe]/,'')+(type[2]??''):null;
  const carrier=operator?.[1];
  const generic=!carrier&&!flight&&!typeDigits&&!routes.size;
  if(generic&&!direction&&!/\b(?:next|last|latest|just|many|list|which)\b/.test(q))return null;
  return {direction:routeDirection,previous,unknownRoute,flight,carrier,routes,typeDigits,
    numbered:!!airlineNumber,temporal:previous||/\bnext\b/.test(q),observed:/\b(?:landed|touchdown|queue|take ?off|taking off)\b/.test(q),
    matches(row){
      if(unknownRoute||(flight&&marketNumber(row.flightNumber)!==flight)||(carrier&&row.carrier!==carrier)||(routeDirection&&row.direction!==routeDirection))return false;
      if(origins.size&&!origins.has(row.origin)||destinations.size&&!destinations.has(row.destination))return false;
      if(!origins.size&&!destinations.size&&routes.size&&!routes.has(row.direction==='arrivals'?row.origin:row.destination))return false;
      if(airlineNumber&&Number(row.flightNumber.slice(2))!==Number(airlineNumber[1]))return false;
      const designation=descriptionBodies.get(row.aircraftDescription)?.id??'';
      if(typeDigits&&![row.aircraftDescription,designation].some(s=>compact(s).replace('max','').includes(typeDigits.toLowerCase())))return false;
      return true;
    }};
}
export function describeFlight(row,airports) {
  const city=code=>airports[code]?.[0]||code;
  const when=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Qatar',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(row.scheduledAt));
  const body=descriptionBodies.get(row.aircraftDescription);
  const type=body?.name?.includes('provisional')?body.name:row.aircraftDescription;
  return row.flightNumber+' · '+city(row.origin)+' to '+city(row.destination)+' · '+(type||'type unlisted')+'. Scheduled '+when+' Doha time.';
}
