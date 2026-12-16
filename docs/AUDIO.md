# Game audio

The earlier single oscillator beep has been replaced by short, layered Web Audio scores. There are no downloaded samples or background music loops.

| Situation | Feedback |
| --- | --- |
| Select | Quiet, short confirmation |
| Place | Soft arrival and a material landing |
| Classic movement | Brush/slide and settled tap |
| Cats | Padded bounding footfalls |
| Robots | Servo glide and mechanical steps |
| Humans | Alternating dry footsteps |
| Birds | Filtered wingbeats and a small chirp |
| Skulls | Low floating shimmer and air |
| Mill | Three ascending chimes after landing |
| Capture | Short removal swish and descending chimes |
| Result | Warm win phrase or gentler draw phrase |

Wood and dock themes use a woody tap; glass rings; sand/grass soften impacts; other hard surfaces use a denser click. Stereo positioning is limited to a gentle left/right cue. A master gain and compressor bound overlapping voices. At most six scores can remain active.

`soundScore.ts` defines deterministic score data and derives events from consecutive authoritative game revisions. `GameAudio.ts` synthesizes and releases the audio graph. `useGameAudio.ts` handles preferences, gesture unlock, visibility, lifecycle, and shared local/online state observation.

Sound starts off for a first-time visitor. Enabling it plays a quiet confirmation and stores the choice. Muting cancels scheduled voices immediately and suspends the context. Hidden tabs pause audio. Moves received before a browser gesture unlock are discarded rather than queued. Restored games, duplicate SSE snapshots, presence changes, rematches, and missed-revision catch-up cannot replay old action sounds. Invalid actions produce no game sound. Reduced motion replaces character movement sequences with an immediate material tap.

## Verification

Node tests cover event derivation, capture/mill/win handling, destination panning, duplicate/reset suppression, every style/material score, and reduced-motion shortening. Browser checks verify the real context unlock, mute and persisted preference, no duplicated or invalid-move cues, silent restoration, live online action playback, and 72 OfflineAudioContext stereo renders across six families and four representative materials. The offline render checks measure signal energy, bounded peaks, and left/right direction. The runtime compressor adds further headroom.

The offline tests render the same score/synthesizer code as the game. They do not substitute for listening on real phone speakers or headphones. Device volume and mute state are never modified by the game.
