"""Generate one radio pack. Pass --local for the explicitly labelled offline voices."""
import argparse, array, hashlib, json, math, os, random, subprocess, tempfile, urllib.request, wave
from pathlib import Path
root=Path(__file__).resolve().parents[1]
target=root/'sim/voice/audio'
parser=argparse.ArgumentParser()
parser.add_argument('--local',action='store_true')
parser.add_argument('--recordings', type=Path, help='Directory of the four ElevenLabs connector MP3 recordings.')
args=parser.parse_args()
roles={'pilot':('Daniel','JBFqnCBsd6RMkjVDRZzb'),'ground':('Samantha','EXAVITQu4vr4xnSDxMaL')}
calls=[('stand','On stand','Ground, Hamad seven two, on stand Alpha three.','Hamad seven two, roger. Stand by.'),
       ('crew','Flight crew aboard','Ground, Hamad seven two, flight crew aboard at Alpha three.','Hamad seven two, copied.')]
token=os.environ.get('ELEVENLABS_API_KEY')
if not args.local and not args.recordings and not token: raise SystemExit('ELEVENLABS_API_KEY is required for ElevenLabs generation.')
rng=random.Random(72)
with tempfile.TemporaryDirectory() as temp:
 work=Path(temp);entries=[]
 for ident,title,pilot,ground in calls:
  output=array.array('h')
  for role,line in [('pilot',pilot),('ground',ground)]:
   name,voice=roles[role];wav=work/(ident+role+'.wav')
   if args.recordings:
    source=args.recordings/(ident+role+'.mp3')
    subprocess.run(['afconvert','-f','WAVE','-d','LEI16@22050',str(source),str(wav)],check=True)
    with wave.open(str(wav)) as src: samples=array.array('h',src.readframes(src.getnframes()))
   elif args.local:
    raw=wav.with_suffix('.aiff');subprocess.run(['say','-v',name,'-r','170','-o',str(raw),line],check=True)
    subprocess.run(['afconvert','-f','WAVE','-d','LEI16@22050',str(raw),str(wav)],check=True)
    with wave.open(str(wav)) as src: samples=array.array('h',src.readframes(src.getnframes()))
   else:
    req=urllib.request.Request('https://api.elevenlabs.io/v1/text-to-speech/'+voice+'?output_format=pcm_22050',data=json.dumps({'text':line,'model_id':'eleven_multilingual_v2'}).encode(),headers={'Content-Type':'application/json','xi-api-key':token})
    with urllib.request.urlopen(req,timeout=50) as res: samples=array.array('h',res.read())
   last=next((i for i in range(len(samples)-1,-1,-1) if abs(samples[i])>100),len(samples)-1)
   lo=hi=0
   for v in samples[:last+260]:
    lo+=.54*(v-lo);hi+=.075*(lo-hi);output.append(round(max(-27000,min(27000,1.75*(lo-hi)+rng.uniform(-70,70)))))
   output.extend(round((1-i/760)*rng.uniform(-850,850)) for i in range(760));output.extend([0]*6000)
  path=work/(ident+'.wav')
  with wave.open(str(path),'wb') as dest:dest.setparams((1,2,22050,0,'NONE','not compressed'));dest.writeframes(output.tobytes())
  file=ident+'-'+hashlib.sha256(path.read_bytes()).hexdigest()[:10]+'.wav'
  entries.append(dict(id=ident,title=title,pilot=pilot,ground=ground,file=file))
  os.replace(path,target/file)
 manifest=target/'pack.tmp';manifest.write_text(json.dumps({'provider':'Device voices' if args.local else 'ElevenLabs','calls':entries},indent=2))
 os.replace(manifest,target/'pack.json')
