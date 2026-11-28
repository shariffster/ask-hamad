# Ask Hamad

**[Watch the 40-second demo with sound and captions](https://shariffster.github.io/ask-hamad/)** · [Direct MP4](docs/media/ask-hamad.mp4)

When several aircraft share an apron, which one just called? Ask Hamad lets a visitor follow a simulated radio exchange into a 3D scene of Hamad International Airport. Say “show me that plane” and the camera follows the aircraft attached to the last call you heard. Say “replay that moment” and the simulator restores the same dated leg, simulation time and exchange.

[![QR816 replay in the simulator](docs/media/replay.jpg)](https://shariffster.github.io/ask-hamad/)

## The recorded run

| Spoken request | Result |
| --- | --- |
| “Show me that plane” | Focused QR816, scheduled from Doha to Hong Kong at 09:00 Doha time on 1 October. |
| “Replay that moment” | Returned to QR816 at 09:00 and replayed the same radio audio. The capture run checked that both audio buffers had the same SHA-256 digest. |
| “Show me the next flight to Singapore” | Found QR942, scheduled from Doha to Singapore at 20:00 that day. |

The capture sends prepared spoken requests into a live GPT-Live-1 session over WebRTC. You hear the input, the model response and the simulated ElevenLabs radio. Use the public player to jump between them. For offline review, download this repo and open [docs/index.html](docs/index.html), or play the MP4 directly.

## How it works

- [Voice connection](sim/voice/live.mjs) and [turn handling](sim/voice/turns.mjs) connect GPT-Live-1 to the browser and route spoken requests to scene actions. The [loopback server](serve.mjs) exchanges the WebRTC offer with the provider. The provider key stays on the server.
- [Radio console](sim/voice/console.mjs) remembers the heard event. [Schedule integration](sim/voice/schedule.mjs) resolves the leg, focuses an available modeled aircraft and saves the clock and camera for replay and return.
- [Radio assembly](sim/voice/schedule-audio.mjs) composes calls from prerecorded ElevenLabs pilot and ground segments using the scheduled carrier callsign, flight number and direction. The 36,167-leg timetable contains planned service. The apron exchanges are fictional.
- [Flight and place search](sim/voice/search.mjs) resolves requests against the simulator's directory and schedule. The flight board supplies a result when an aircraft has no available scene model.

Shariff Raffi built and presents the hackathon voice integration solo as **Airport Sim Live**. The live presentation runs on his existing private airport simulator. This public repository contains the authored voice integration and an independently playable recording. The integration modules use the private host's scene, timetable and aircraft catalogue.

**AI Voice Hackathon, Singapore · 28 November 2026 · Track 3, Best Use of Conversational GPT Live**
