# The voices of the clip "voice"

What Mia says (`asks-…`) and what the assistant says (`answers-…`), in English and German: Ogg Opus, one channel, 48 kbit/s.

These voices are synthetic, and nobody's: each was made by [VoxCPM2](https://huggingface.co/openbmb/VoxCPM2) (OpenBMB, weights
under the Apache License 2.0) from a description in words alone, without a recording of a person. One such sample for each
voice and language then served the same model as the reference for its sentences, so that they sound alike. The recordings
are part of this repository, under its licence.

The descriptions:

- Mia: "A young woman around thirty, friendly and natural, clear voice, everyday conversational tone, medium pace, close
  microphone, quiet room"
- The assistant: "A man around forty, calm and warm, low clear voice, helpful and relaxed, medium pace, close microphone,
  quiet room"

Which sentence each file holds stands in `lib/spoken.mjs`. For a new one: no silence longer than 0.2 seconds within it, or the
app takes it for the end of the turn, and as loud as the others. Wherever the sound is published, it is said that the voices
are synthetic.
