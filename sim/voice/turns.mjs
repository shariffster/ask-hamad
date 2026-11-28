// Reuse the same action when the model delegates after a spoken shortcut already ran.
const actionRequest = text => /^(?:(?:hey |okay |ok )?(?:hamad[, ]+)?(?:please |can you |could you |would you )?)?(?:(?:replay|rewind|repeat) (?:that|the|this|it|last)(?: (?:call|moment|transmission|again))?|(?:show|take|bring|find|locate|open|close|return|pause|resume|list|navigate|go)\s+\S.+|(?:what|which|when|where|how many)\s+.+(?:flights?|planes?|aircraft|departures?|arrivals?|gate|airport|schedule)\b.*)[.!?\s]*$/i.test(text.trim());
function forSpeech(result){
  if(result.startsWith('Showing ')&&result.includes(' on the simulated apron.'))return result.split(' on the simulated apron.')[0]+' on the simulated apron.';
  return result;
}
export function liveTurns({command,send}) {
  const turns=[],delegations=new Set();
  let timer,closed=false;
  function create(start){const t={start,end:start,text:'',id:null,action:null};turns.push(t);if(turns.length>16)turns.shift();return t}
  function dispatch(t){
    if(closed||!t.text.trim()||(!t.id&&!actionRequest(t.text)))return;
    if(t.action)return;
    const initialId=t.id;
    t.action=Promise.resolve().then(()=>command(t.text.trim())).catch(()=>'I could not open that scene. Try the flight board.');
    t.action.then(result=>{
      if(closed)return;
      send({type:'session.commentary.append',delegation_id:t.id??initialId,content:forSpeech(result)});
      t.reported=true;
    });
  }
  function arm(t){
    clearTimeout(timer);
    timer=setTimeout(()=>dispatch(t),t.id?320:1100);
  }
  return {
    input(msg){
      const start=Number.isFinite(msg.start_ms)?msg.start_ms:performance.now();
      const end=Number.isFinite(msg.end_ms)?msg.end_ms:start;
      let t=turns.at(-1);
      const content=msg.delta??'';
      if(!t||(t.action&&/\w/.test(content)&&start-t.end>=450)||(!t.action&&!t.id&&start-t.end>1700))t=create(start);
      t.text+=content;t.end=Math.max(t.end,end);arm(t);
    },
    delegation(msg){
      const id=msg.delegation?.id;
      if(!id||msg.delegation.target!=='client'||delegations.has(id))return;
      delegations.add(id);
      const at=Number.isFinite(msg.offset_ms)?msg.offset_ms:Infinity;
      const t=turns.findLast(t=>t.start<=at+400)??turns.at(-1)??create(Number.isFinite(at)?at:0);
      t.id=id;
      if(t.reported)t.action.then(result=>{if(!closed)send({type:'session.thinking.append',delegation_id:id,content:'Already applied: '+forSpeech(result)})});
      else arm(t);
    },
    close(){closed=true;clearTimeout(timer)}
  };
}
