// Chromium resamples the microphone input to the AudioContext's 16 kHz rate.
class MonoCapture extends AudioWorkletProcessor{
 process(inputs){
   const frames=inputs[0]?.[0];if(!frames)return true;
   const pcm=new Int16Array(frames.length);let power=0;
   for(let i=0;i<frames.length;i++){power+=frames[i]*frames[i];pcm[i]=Math.round(Math.max(-1,Math.min(1,frames[i]))*32767)}
   this.port.postMessage({buffer:pcm.buffer,rms:Math.sqrt(power/frames.length)},[pcm.buffer]);return true;
 }
}
registerProcessor('hamad-mono',MonoCapture);
