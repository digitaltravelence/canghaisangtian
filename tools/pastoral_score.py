"""Render the farm's acoustic quartet and harp at a single walking pulse.

Run with Python 3 and NumPy. All notes are recorded instruments from
score_samples. The written meter is 4/4 and durations below are eighth notes.
"""
from dataclasses import dataclass
from pathlib import Path
import math
import wave

import numpy as np


RATE = 24_000
BPM = 60
BEAT = 60 / BPM
BAR = 4 * BEAT
SAMPLES = Path(__file__).resolve().parent / "score_samples"
DEFAULT_OUTPUT = SAMPLES.parents[1] / "assets/audio/pasture.wav"

# Fingerpicked guitar voicings: bass, two inner strings, treble. Several
# chords share an open G or E, so one string can ring across a change of bass.
VOICINGS = {
    "C6": (48, 55, 57, 64), "C/E": (40, 55, 60, 64),
    "Fmaj7": (41, 53, 60, 64), "Am7": (45, 55, 60, 64),
    "Dm7": (50, 57, 60, 65), "G/B": (47, 55, 59, 62),
    "Gsus": (43, 55, 60, 62), "G6": (43, 55, 59, 64),
    "Em7": (40, 55, 59, 62), "F/C": (48, 53, 57, 65),
    "Cadd9": (48, 55, 62, 64),
}

# Four eight-bar sentences. The opening E–F–E figure passes from the guitar
# to the flute, then turns downwards in the violin. Rests are marked "-".
# No player ever has to fill an eighth-note run.
SCORE = (
    ("C6",    "guitar",    "E4:4 F4:2 E4:2"),
    ("G/B",   "guitar",    "D4:3 E4:2 D4:2 -1"),
    ("Am7",   "flute",     "C4:3 D4:2 E4:3"),
    ("Fmaj7", "flute",     "F4:4 E4:2 -2"),
    ("C/E",   "violin",    "E4:3 G4:3 F4:2"),
    ("Dm7",   "violin",    "E4:2 D4:4 -2"),
    ("Gsus",  "harp",      "D4:3 E4:2 D4:3"),
    ("C6",    "harp",      "C4:4 -2 D4:2"),

    ("Fmaj7", "flute",     "E4:4 F4:2 G4:2"),
    ("C/E",   "flute",     "G4:3 E4:3 -2"),
    ("Dm7",   "flute",     "F4:3 E4:2 D4:3"),
    ("G6",    "flute",     "D4:4 E4:2 -2"),
    ("Am7",   "accordion", "E4:3 D4:2 C4:3"),
    ("Em7",   "accordion", "B3:3 D4:3 -2"),
    ("F/C",   "guitar",    "C4:2 D4:2 E4:4"),
    ("Gsus",  "guitar",    "D4:4 -2 E4:2"),

    ("Am7",   "violin",    "G4:4 F4:2 E4:2"),
    ("Em7",   "violin",    "D4:3 E4:3 -2"),
    ("Fmaj7", "violin",    "F4:4 E4:2 D4:2"),
    ("C/E",   "violin",    "C4:3 D4:2 E4:3"),
    ("Dm7",   "harp",      "F4:3 E4:2 D4:3"),
    ("Am7",   "harp",      "E4:4 C4:2 -2"),
    ("Gsus",  "accordion", "D4:4 C4:2 D4:2"),
    ("G6",    "accordion", "B3:3 D4:3 -2"),

    ("C6",    "guitar",    "E4:4 F4:2 E4:2"),
    ("G/B",   "guitar",    "D4:3 E4:2 G4:3"),
    ("Fmaj7", "flute",     "F4:4 E4:2 F4:2"),
    ("C/E",   "flute",     "G4:3 E4:3 -2"),
    ("Dm7",   "violin",    "F4:3 E4:2 D4:3"),
    ("G6",    "violin",    "D4:3 E4:3 -2"),
    ("F/C",   "guitar",    "F4:4 E4:2 D4:2"),
    ("Cadd9", "guitar",    "C4:4 D4:2 -2"),
)

# A second voice occasionally answers in the space surrounding a held note.
# The G at the very end is also a chord tone under bar one. Its natural
# resonance wraps around the file boundary and is present on first playback.
ANSWERS = {
    1: ("harp", 2.75, 55, 1.70),   3: ("harp", 3.0, 60, 1.68),
    5: ("flute", 2.90, 65, 1.12), 7: ("accordion", 1.75, 55, 1.65),
    9: ("harp", 3.0, 59, 1.65),   11: ("harp", 3.0, 62, 1.48),
    13: ("violin", 3.0, 55, 1.35), 15: ("harp", 2.35, 55, 1.72),
    17: ("guitar", 3.0, 59, 1.60), 19: ("harp", 2.8, 55, 1.50),
    21: ("flute", 2.75, 64, 1.25), 23: ("harp", 3.0, 59, 1.52),
    25: ("harp", 2.75, 55, 1.60), 27: ("accordion", 2.75, 59, 1.48),
    29: ("harp", 3.0, 62, 1.48),  31: ("harp", 3.0, 55, 2.40),
}
PAN = {"guitar": -.22, "flute": .10, "violin": .24, "harp": -.33, "accordion": .27}
LEAD_LEVEL = {"guitar": .66, "flute": .45, "violin": .41, "harp": .64, "accordion": .37}


def melody_notes(line):
    eighth = 0
    pitch_class = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
    for token in line.split():
        if token.startswith("-"):
            eighth += int(token[1:])
        else:
            note, length = token.split(":")
            pitch = 12 * (1 + int(note[-1])) + pitch_class[note[0]]
            duration = int(length)
            yield eighth * BEAT / 2, pitch, duration * BEAT / 2
            eighth += duration
    if eighth != 8:
        raise ValueError(f"Incomplete 4/4 bar: {line}")


@dataclass
class Take:
    root: int
    samples: np.ndarray
    level: float


def load_instrument(instrument):
    takes = []
    for path in sorted((SAMPLES / instrument).glob("*.wav")):
        with wave.open(str(path), "rb") as sample:
            if (sample.getnchannels(), sample.getsampwidth(), sample.getframerate()) != (1, 2, RATE):
                raise ValueError(f"Expected mono {RATE} Hz 16-bit PCM in {path}")
            pcm = np.frombuffer(sample.readframes(sample.getnframes()), dtype="<i2") / 32768.
        # Match differently miked instruments by their body rather than their
        # peak, while retaining small strength differences between registers.
        window = RATE // 20
        early = pcm[:RATE]
        frames = early[:len(early) // window * window].reshape(-1, window)
        body = np.percentile(np.sqrt(np.mean(frames ** 2, axis=1)), 80)
        takes.append(Take(int(path.stem.split("-")[0]), pcm, max(body, .0001)))
    if not takes:
        raise FileNotFoundError(f"Missing recorded {instrument} in {SAMPLES}")
    typical = np.median([take.level for take in takes])
    for take in takes:
        take.samples /= typical * (take.level / typical) ** .8
    return takes


class Performance:
    def __init__(self, length):
        self.mix = np.zeros((length, 2), dtype=np.float64)
        self.takes = {name: load_instrument(name) for name in PAN}
        self.rng = np.random.default_rng(19173)
        self.last_take = {}

    def play(self, instrument, pitch, at, held, level, linked=False):
        takes = self.takes[instrument]
        distance = min(abs(t.root - pitch) for t in takes)
        nearest = [t for t in takes if abs(t.root - pitch) == distance]
        previous = self.last_take.get((instrument, pitch))
        options = [t for t in nearest if t is not previous] or nearest
        take = options[self.rng.integers(len(options))]
        self.last_take[instrument, pitch] = take
        pluck = instrument in ("guitar", "harp")
        ratio = 2 ** ((pitch - take.root) / 12)
        offset = round(RATE * self.rng.uniform(.035, .065)) if linked and not pluck else 0
        release = .36 if pluck else .20
        length = min(int((len(take.samples) - offset) / ratio), round((held + release) * RATE))
        pos = offset + np.arange(length) * ratio
        i = pos.astype(np.intp)
        sound = take.samples[i] + (pos - i) * (take.samples[np.minimum(i+1, len(take.samples)-1)] - take.samples[i])
        if pluck:
            # Tuck the close-miked fingertip attack beneath the resonating wood.
            onset = min(length, round(.16 * RATE))
            sound[:onset] *= np.interp(np.arange(onset) / RATE,
                                       [0, .025, .07, .16], [.65, .72, .90, 1])
        attack = .009 if pluck else (.075 if linked else .043)
        edge = min(length, round(attack * RATE))
        sound[:edge] *= np.sin(np.linspace(0, math.pi / 2, edge)) ** 2
        edge = min(length, round(release * RATE))
        sound[-edge:] *= np.cos(np.linspace(0, math.pi / 2, edge)) ** 2
        if not pluck:
            sound *= np.interp(np.linspace(0, 1, length), [0, .32, .72, 1], [.89, 1, .98, .85])
        angle = (1 + PAN[instrument]) * math.pi / 4
        stereo = sound[:, None] * (level * np.array([math.cos(angle), math.sin(angle)]))
        start = round(at * RATE) % len(self.mix)
        first = min(length, len(self.mix) - start)
        self.mix[start:start+first] += stereo[:first]
        if first < length:
            self.mix[:length-first] += stereo[first:]

    def guitar(self, chord, bar, lead, start):
        # The thumb and upper strings keep a spacious four-beat cradle. A few
        # milliseconds separate simultaneous fingers; the beat never moves.
        patterns = (
            ((0, 0), (1, 1), (2, 2), (3, 1)),
            ((0, 0), (1, 2), (2, 3), (3, 1)),
            ((0, 0), (1.5, 1), (2.5, 3), (3.5, 2)),
            ((0, 0), (1, 2), (2, 1)),
        )
        for beat, string in patterns[bar % 4]:
            # When carrying the tune, keep the supporting hand in the lower register.
            if lead == "guitar" and string == 3:
                string = 2
            strength = (.47, .33, .35, .32)[string]
            at = start + beat * BEAT + (.014 if string == 0 else .027)
            self.play("guitar", chord[string], at, 2.1 if string == 0 else 1.65,
                      strength * self.rng.uniform(.97, 1.03))


def render(output_path=DEFAULT_OUTPUT):
    performance = Performance(round(len(SCORE) * BAR * RATE))
    for bar, (harmony, player, line) in enumerate(SCORE):
        start = bar * BAR
        performance.guitar(VOICINGS[harmony], bar, player, start)
        previous_end = -1
        for onset, pitch, duration in melody_notes(line):
            performance.play(player, pitch, start + onset + .045, duration - .055,
                             LEAD_LEVEL[player], linked=onset == previous_end)
            previous_end = onset + duration
        if bar in ANSWERS:
            instrument, beat, pitch, duration = ANSWERS[bar]
            performance.play(instrument, pitch, start + beat * BEAT + .030, duration,
                             LEAD_LEVEL[instrument] * .63)

    # Short, quiet room reflections use circular delay so that the last
    # string rings naturally through the first chord on each replay.
    dry = performance.mix
    mix = dry.copy()
    for delay, strength in ((.019, .065), (.038, .046), (.063, .032), (.109, .023), (.183, .012)):
        mix += strength * np.roll(dry[:, ::-1], round(delay * RATE), axis=0)
    # Export from the ringing pickup, half a beat before the first downbeat.
    # No transient, fade-in or duplicate beat marks the playback boundary.
    mix = np.roll(mix, round(.5 * BEAT * RATE), axis=0)
    mix -= mix.mean(axis=0)
    mix *= min(.061 / np.sqrt(np.mean(mix * mix)), .43 / np.max(np.abs(mix)))
    path = Path(output_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as stream:
        stream.setparams((2, 2, RATE, 0, "NONE", "not compressed"))
        stream.writeframes(np.rint(mix * 32767).astype("<i2").tobytes())


if __name__ == "__main__":
    render()
