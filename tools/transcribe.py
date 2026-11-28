"""Read one bounded, 16 kHz mono PCM command on stdin and emit the local transcript."""
import json, sys
from pathlib import Path
from vosk import Model, KaldiRecognizer, SetLogLevel
SetLogLevel(-1)
model=Model(str(Path(__file__).resolve().parents[1]/'voice-model/vosk-model-small-en-us-0.15'))
recognizer=KaldiRecognizer(model,16000)
parts=[]
while True:
 block=sys.stdin.buffer.read(8000)
 if not block:break
 if recognizer.AcceptWaveform(block):parts.append(json.loads(recognizer.Result())['text'])
parts.append(json.loads(recognizer.FinalResult())['text'])
print(json.dumps({'text':' '.join(filter(None,parts)).strip()}))
