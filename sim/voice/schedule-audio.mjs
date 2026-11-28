const spelling = Object.fromEntries('Alfa Bravo Charlie Delta Echo Foxtrot Golf Hotel India Juliett Kilo Lima Mike November Oscar Papa Quebec Romeo Sierra Tango Uniform Victor Whiskey X-ray Yankee Zulu'.split(' ').map((word,i)=>[String.fromCharCode(65+i),word]));
const digits = ['zero','one','two','three','four','five','six','seven','eight','niner'];
function callsign(row) {
  const letters = row.flightNumber.match(/^([A-Z0-9]{2})([0-9]+[A-Z]?)$/i);
  const prefix = letters ? row.carrier : '';
  const operator = ['QTR','BAW'].includes(prefix) ? [prefix] : [...(prefix || '')];
  return [...operator,...(letters?.[2] || row.flightNumber)].filter(s=>/^(?:[A-Z0-9]|QTR|BAW)$/.test(s));
}
export function radioLines(row) {
  const arrival=row.direction==='arrivals';
  const spoken=callsign(row).map(x=>({QTR:'Qatari',BAW:'Speedbird'})[x]??spelling[x]??digits[Number(x)]).join(' ');
  return {pilot:'Doha apron, '+spoken+'. '+(arrival?'Arrival':'Departure')+' check.',ground:'Roger. '+(arrival?'Arrival':'Departure')+' noted. Stand by.'};
}
let loading;
async function load() {
  const fetchAsset=async(file,method)=>{const r=await fetch(new URL('./audio/'+file,import.meta.url));if(!r.ok)throw Error('Schedule radio audio unavailable.');return r[method]()};
  const [meta,buffer]=await Promise.all([fetchAsset('schedule-radio.json','json'),fetchAsset('schedule-radio.wav','arrayBuffer')]);
  return { ...meta, samples:new Int16Array(buffer,44) };
}
export async function scheduleAudio(row) {
  loading??=load().catch(e=>{loading=null;throw e;});
  const {sampleRate,segments,samples}=await loading;
  const parts=['intro',...callsign(row),row.direction,row.direction==='arrivals'?'arrivalReply':'departureReply'];
  const clips=parts.map(k=>samples.subarray(...segments[k]));
  const gaps=parts.map((_,i)=>Math.round(sampleRate*(i===parts.length-2?.32:.055)));
  const size=clips.reduce((n,c,i)=>n+c.length+gaps[i],0),pcm=new Int16Array(size);
  let offset=0;clips.forEach((c,i)=>{pcm.set(c,offset);offset+=c.length+gaps[i]});
  const buffer=new ArrayBuffer(44),v=new DataView(buffer);
  const tag=(at,word)=>[...word].forEach((c,i)=>v.setUint8(at+i,c.charCodeAt(0)));
  tag(0,'RIFF');v.setUint32(4,36+pcm.byteLength,true);tag(8,'WAVE');tag(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,sampleRate,true);v.setUint32(28,sampleRate*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);tag(36,'data');v.setUint32(40,pcm.byteLength,true);
  return URL.createObjectURL(new Blob([buffer,pcm],{type:'audio/wav'}));
}
