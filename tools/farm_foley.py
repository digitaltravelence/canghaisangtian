"""Render the farm's quiet action cues with NumPy and the bundled acoustic takes."""

from functools import lru_cache
from pathlib import Path
import wave
import zlib

import numpy as np


RATE = 24_000
TAU = 2 * np.pi
HERE = Path(__file__).resolve().parent
OUT = HERE.parent / "assets" / "audio"

# Broad resonances of rubbing surfaces, specified in Hz, width in octaves and gain.
SURFACES = {
    "soil": ((180, .8, .9), (620, .65, .55), (1390, .4, .13)),
    "leaf": ((610, .65, .43), (1390, .59, .85), (2450, .34, .27)),
    "linen": ((260, .65, .7), (805, .57, .75), (1820, .42, .20)),
    "paper": ((520, .52, .5), (1110, .50, .67), (2090, .47, .41)),
    "wicker": ((240, .52, .64), (745, .59, .85), (1540, .4, .22)),
    "air": ((225, .7, .75), (680, .65, .47), (1360, .50, .16)),
    "water": ((360, .72, .55), (1040, .56, .83), (2330, .48, .31)),
}

# Different hollow bodies answer a short contact. Each mode has its own decay.
BODIES = {
    "earth": ((1, .80, 33), (1.71, .49, 48), (3.26, .16, 65)),
    "rim": ((1, .77, 21), (2.25, .36, 34), (3.53, .19, 47)),
    "wood": ((1, .79, 27), (1.46, .50, 39), (3.08, .25, 53)),
    "stem": ((1, .66, 52), (2.54, .48, 57), (4.38, .19, 90)),
    "brass": ((1, .65, 8), (1.94, .30, 16), (2.78, .20, 25), (3.89, .10, 37)),
    "glass": ((1, .78, 11), (2.79, .26, 22), (4.18, .15, 30)),
}


def time(seconds):
    return np.arange(round(seconds * RATE)) / RATE


def noise(rng, count, spectrum):
    frequencies = np.fft.rfftfreq(count, d=1 / RATE)
    octaves = np.log2(np.maximum(frequencies, 1))
    color = np.zeros_like(frequencies)
    for freq, width, gain in spectrum:
        color += gain * np.exp(-.5 * ((octaves - np.log2(freq)) / width) ** 2)
    color[0] = 0
    signal = np.fft.irfft(np.fft.rfft(rng.normal(size=count)) * color, n=count)
    return signal / np.sqrt(np.mean(signal ** 2))


def fade(length):
    return np.sin(np.linspace(0, np.pi / 2, length)) ** 2


@lru_cache(maxsize=None)
def recorded(instrument, note):
    with wave.open(str(HERE / "score_samples" / instrument / f"{note}-a.wav"), "rb") as wav:
        if (wav.getnchannels(), wav.getsampwidth(), wav.getframerate()) != (1, 2, RATE):
            raise ValueError(f"Expected a {RATE} Hz mono take of {instrument} {note}")
        return np.frombuffer(wav.readframes(wav.getnframes()), dtype="<i2") / 32768.


class Cue:
    def __init__(self, name, seconds):
        self.track = np.zeros((round(RATE * seconds), 2))
        self.rng = np.random.default_rng(zlib.crc32(("farm-lane/" + name).encode()))

    def add(self, at, signal, level, pan=0):
        start = round(at * RATE)
        count = min(len(signal), len(self.track) - start)
        angle = (pan + 1) * np.pi / 4
        self.track[start:start + count] += signal[:count, None] * (
            level * np.array([np.cos(angle), np.sin(angle)])
        )

    def stroke(self, at, material, seconds, level, pan=0, crest=.45):
        """Friction follows the hand pressure, with a different irregular weave each stroke."""
        t = time(seconds)
        x = t / seconds
        contour = np.interp(x, (0, crest*.38, crest, (1+crest)*.5, 1),
                            (0, .24, 1, .48, 0))
        knots = np.arange(0, seconds+.027, .027)
        weave = np.interp(t, knots, self.rng.uniform(.57, 1.15, len(knots)))
        self.add(at, noise(self.rng, len(t), SURFACES[material]) * contour * weave, level, pan)

    def contact(self, at, material, pitch, level, pan=0, damping=1):
        modes = BODIES[material]
        t = time(min(.67, 5 / (modes[0][2] * damping)))
        # A compressible contact rises gradually. Later modes die sooner as
        # a wood sign, a leaf stem or a bell held in cloth absorbs the blow.
        signal = sum(gain * np.sin(TAU * pitch * ratio * t)
                     * np.exp(-loss * damping * t) for ratio, gain, loss in modes)
        signal *= (1 - np.exp(-t / .0037)) ** 2
        signal[-round(.016 * RATE):] *= fade(round(.016 * RATE))[::-1]
        self.add(at, signal, level, pan)

    def trickle(self, at, pitch, seconds, level, pan):
        t = time(seconds)
        cycles = pitch * (t - .008 * (1 - np.exp(-t / .025)))
        signal = np.sin(TAU * cycles) * np.exp(-4.8 * t / seconds)
        signal *= 1 - np.exp(-t / .003)
        signal *= np.maximum(0, 1 - t / seconds)
        self.add(at, signal, level, pan)

    def string(self, at, instrument, note, hold, level, pan):
        sample = recorded(instrument, note)[:round(RATE * hold)].copy()
        head = min(round(.009 * RATE), len(sample))
        tail = min(round(.18 * RATE), len(sample) // 2)
        sample[:head] *= fade(head)
        sample[-tail:] *= fade(tail)[::-1]
        self.add(at, sample / max(.01, np.max(abs(sample))), level, pan)


def till(s):
    # A spade presses in heel first, then turns a clod over beside the blade.
    s.contact(.018, "earth", 98, .72, -.12)
    s.stroke(.040, "soil", .28, .35, -.14, .29)
    s.stroke(.20, "soil", .32, .24, .12, .40)
    s.contact(.32, "earth", 130, .46, .15, 1.35)
    s.stroke(.38, "soil", .17, .11, .19, .2)


def sow(s):
    # Seeds slip between the fingers on a single throw. Separate small dry
    # ticks, rather than an ascending melody, blend when several plots are sown.
    s.stroke(.002, "paper", .13, .13, -.08)
    for at, pitch, gain, pan in ((.060, 403, .53, -.12), (.089, 343, .29, -.07),
                                 (.120, 465, .40, .06), (.175, 375, .31, .16)):
        s.contact(at, "stem", pitch, gain, pan, 1.35)
    s.stroke(.157, "soil", .14, .08, .15, .25)


def water(s):
    # A handle lifts before the first visible drops; the broad stream travels
    # across a row and narrows to two last drops as the can is righted.
    s.stroke(.015, "linen", .21, .08, -.1)
    s.contact(.075, "rim", 214, .11, -.14, 1.2)
    s.stroke(.32, "water", .92, .30, -.14, .60)
    s.stroke(.74, "water", .94, .27, .17, .32)
    for at in np.sort(s.rng.uniform(.47, 1.56, 42)):
        pan = .26 * (at - 1)
        s.trickle(at, s.rng.uniform(450, 1120), s.rng.uniform(.04, .11), s.rng.uniform(.11, .35), pan)
    s.trickle(1.66, 530, .17, .31, .23)
    s.trickle(1.83, 698, .13, .19, .20)


def fertilize(s):
    s.stroke(.004, "paper", .18, .20, -.17, .28)
    s.stroke(.11, "paper", .20, .14, -.16, .61)
    # Two small pours from a folded packet. Each pellet has an independent
    # landing time and material pitch; the second pour is almost empty.
    for start, amount, level in ((.17, 18, 1), (.43, 9, .65)):
        for offset in np.sort(s.rng.uniform(0, .20, amount)):
            s.contact(start+offset, "wood", s.rng.uniform(240, 660),
                      s.rng.uniform(.09, .21)*level, s.rng.uniform(-.22, .22), 2.2)
        s.stroke(start, "soil", .23, .13*level, .10, .48)


def reap(s):
    s.stroke(.002, "leaf", .24, .24, -.20, .76)
    s.stroke(.132, "leaf", .24, .33, .06, .42)
    for at in (.164, .193, .201, .218, .258):
        s.contact(at, "stem", s.rng.uniform(380, 590), .22, .06, 1.48)
    s.stroke(.263, "linen", .18, .17, .21, .24)


def pick(s):
    s.stroke(0, "leaf", .105, .14, -.10, .59)
    s.contact(.071, "stem", 302, .88, .03, .85)
    s.contact(.089, "stem", 619, .27, .04, 1.2)
    s.stroke(.118, "leaf", .17, .10, .11, .31)


def harvest_reward(s):
    # Produce meets the shallow basket, rolls along its lining, then settles.
    s.stroke(.004, "wicker", .14, .17, .04, .25)
    s.contact(.035, "earth", 155, .74, .02)
    s.contact(.126, "rim", 236, .32, .16, 1.2)
    s.stroke(.12, "wicker", .18, .12, .18, .25)


def uproot(s):
    s.stroke(.002, "soil", .32, .27, -.1, .73)
    s.stroke(.11, "leaf", .21, .20, .01, .67)
    s.contact(.25, "earth", 86, .87, -.05, .95)
    for at, pitch in ((.28, 173), (.352, 145), (.416, 204)):
        s.contact(at, "earth", pitch, .24, .12, 1.36)
    s.stroke(.30, "soil", .26, .19, .18, .25)


def pest(s):
    # A fine net passes through leaves; the hoop touches a stem on the way back.
    s.stroke(.03, "linen", .30, .17, -.14, .64)
    s.stroke(.35, "air", .40, .26, .08, .70)
    s.stroke(.60, "leaf", .26, .20, .17, .32)
    s.contact(.70, "rim", 378, .28, .16, 1.5)
    s.stroke(.82, "linen", .21, .10, -.02, .25)


def bird(s):
    # Sleeves wave, then two receding pairs of feather strokes; no alarm whistle.
    s.stroke(.01, "linen", .26, .21, -.15, .63)
    for at, level, pan in ((.17,.33,.03), (.32,.23,.11), (.54,.20,.18), (.69,.12,.24)):
        s.stroke(at, "air", .15, level, pan, .26)
        s.stroke(at+.056, "leaf", .10, level*.47, pan, .58)


def cast(s):
    s.stroke(.010, "linen", .14, .12, -.18)
    s.contact(.080, "wood", 183, .21, -.20, 1.32)
    s.stroke(.09, "air", .36, .38, -.05, .73)
    s.stroke(.29, "linen", .34, .18, .23, .21)


def float_splash(s):
    s.contact(.002, "earth", 131, .38, .02)
    s.trickle(.008, 281, .22, .87, 0)
    s.stroke(.02, "water", .16, .29, -.07, .22)
    for at, pitch, pan in ((.066, 472, -.19), (.134, 780, .18), (.227, 544, .06)):
        s.trickle(at, pitch, .11, .26, pan)


def bite(s):
    # The cork pulls once; two soft rings identify the short strike window.
    s.trickle(.002, 327, .16, .35, -.08)
    s.contact(.038, "brass", 684, .56, .01, 1.28)
    s.contact(.223, "brass", 701, .44, .10, 1.06)
    s.stroke(.239, "water", .11, .08, .07, .25)


def fish_catch(s):
    s.stroke(.004, "linen", .30, .22, -.22, .55)
    for at, pitch in ((.032, 293), (.114, 348), (.197, 289)):
        s.contact(at, "rim", pitch, .26, -.15, 1.8)
    s.stroke(.263, "water", .23, .34, .09, .27)
    s.contact(.312, "earth", 147, .68, .10)
    s.trickle(.482, 558, .12, .29, .19)


def ui_click(s):
    # Felt-backed wooden button, one tactile indentation, no ringing note.
    s.contact(.003, "wood", 488, .83, 0, 2.75)
    s.stroke(.004, "linen", .054, .15, 0, .26)


def trade(s):
    # Coins slip from a felt purse. Their edges sound against each other
    # rather than ringing hard on an uncovered table.
    s.stroke(.003, "linen", .17, .12, -.13)
    s.contact(.082, "brass", 902, .40, -.09, 2.6)
    s.contact(.148, "brass", 742, .52, .08, 2.3)
    s.contact(.202, "wood", 251, .46, .14, 1.55)
    s.stroke(.21, "linen", .16, .11, .13, .25)


def purchase(s):
    s.stroke(.004, "wicker", .17, .18, -.17, .55)
    s.contact(.114, "rim", 196, .64, -.08)
    s.contact(.209, "wood", 440, .43, .14, 1.2)
    s.stroke(.246, "paper", .20, .15, .17, .28)


def unlock(s):
    # Two unhurried recorded harp notes, allowed to ring over one another.
    s.string(.008, "harp", 55, .82, .53, -.12)
    s.string(.485, "harp", 62, .99, .37, .11)


def travel(s):
    # A watch cover opens onto air. Only two escapement ticks punctuate the turn.
    s.contact(.003, "rim", 507, .28, -.13, 1.50)
    s.contact(.102, "brass", 645, .25, -.10, 1.9)
    s.stroke(.13, "air", .77, .22, .06, .48)
    s.contact(.30, "wood", 631, .20, .04, 2.3)
    s.contact(.55, "wood", 447, .15, .11, 2.3)
    s.stroke(.55, "linen", .48, .13, .20, .32)


def deposit(s):
    s.contact(.008, "rim", 177, .30, -.15)
    s.stroke(.03, "wicker", .17, .17, -.12, .55)
    for at in np.sort(s.rng.uniform(.15, .39, 13)):
        s.contact(at, "rim", s.rng.uniform(240, 465), s.rng.uniform(.10, .23), .05, 1.68)
    s.stroke(.20, "wicker", .26, .15, .12)
    s.contact(.48, "wood", 161, .48, .15, 1.31)


def incubate(s):
    s.stroke(.002, "linen", .17, .12, -.12)
    s.contact(.080, "glass", 569, .19, -.02, 1.85)
    s.trickle(.181, 239, .22, .43, -.05)
    s.trickle(.380, 330, .25, .51, .13)
    s.trickle(.58, 274, .16, .21, .12)


def collect_seeds(s):
    s.stroke(.004, "paper", .18, .22, -.13)
    s.contact(.105, "glass", 834, .18, -.15, 2.24)
    for at, pitch in ((.192, 366), (.240, 482), (.329, 390)):
        s.contact(at, "wood", pitch, .32, .10, 1.55)
    s.stroke(.32, "paper", .20, .18, .14, .70)


def sleep(s):
    s.stroke(.004, "linen", .63, .17, -.13, .54)
    s.string(.30, "guitar", 52, 1.15, .39, .04)
    s.string(.82, "guitar", 48, 1.22, .33, -.07)


def drone_flight(s):
    # A shared turbulent wake and much quieter blade pressure. Generate the air
    # and the blade cycles on the circle so that the motor never pulses at the seam.
    n = len(s.track)
    theta = TAU * np.arange(n) / n
    wake = noise(s.rng, n, ((210, .66, .90), (489, .55, .38)))
    for ch, offset in enumerate((.00, .32)):
        rotors = np.zeros(n)
        for turns, drift, phase in ((347, .51, .7), (361, .66, 2.3)):
            blade = turns*theta + drift*np.sin(2*theta+phase) + .28*np.cos(theta+offset)
            rotors += .12*np.cos(blade+offset) + .05*np.cos(2*blade+.3+offset)
        diffuse = noise(s.rng, n, ((302, .73, .74), (770, .48, .22)))
        flutter = .92 + .07*np.sin(89*theta+offset) + .016*np.sin(177*theta)
        s.track[:, ch] = (.58*wake + .26*diffuse)*flutter + rotors


# Length, RMS and peak cap at full channel volume. Common buttons and the
# continuous flight bed are deliberately quiet; fishing retains a distinct cue.
CUES = {
    "till": (till, .60, .041, .25),
    "sow": (sow, .33, .029, .19),
    "water": (water, 2.02, .038, .20),
    "fertilize": (fertilize, .72, .034, .21),
    "reap": (reap, .48, .041, .24),
    "pick": (pick, .32, .032, .21),
    "harvest-reward": (harvest_reward, .34, .032, .19),
    "uproot": (uproot, .60, .040, .24),
    "pest": (pest, 1.10, .033, .19),
    "bird": (bird, .90, .031, .19),
    "cast": (cast, .67, .031, .19),
    "float-splash": (float_splash, .41, .039, .22),
    "bite": (bite, .76, .048, .24),
    "fish-catch": (fish_catch, .67, .040, .23),
    "ui-click": (ui_click, .091, .027, .15),
    "trade": (trade, .43, .036, .20),
    "purchase": (purchase, .48, .034, .21),
    "unlock": (unlock, 1.56, .042, .23),
    "travel": (travel, 1.12, .033, .19),
    "deposit": (deposit, .69, .034, .20),
    "incubate": (incubate, .81, .033, .18),
    "collect-seeds": (collect_seeds, .60, .032, .19),
    "sleep": (sleep, 2.11, .031, .18),
    "drone-flight": (drone_flight, 6.0, .013, .08),
}


def render_all(output_dir=OUT):
    output_dir = Path(output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)
    for name, (perform, seconds, target, ceiling) in CUES.items():
        cue = Cue(name, seconds)
        perform(cue)
        track = cue.track
        if name != "drone-flight":
            # A small early reflection gives the materials a common acoustic space.
            offset = round(.024 * RATE)
            track[offset:] += .046 * track[:-offset, ::-1].copy()
            track[:48] *= fade(48)[:, None]
            track[-480:] *= fade(480)[::-1, None]
        scale = min(target / np.sqrt(np.mean(track*track)), ceiling / np.max(abs(track)))
        pcm = np.rint(track*scale*32767).astype("<i2")
        with wave.open(str(output_dir / f"{name}.wav"), "wb") as wav:
            wav.setparams((2, 2, RATE, 0, "NONE", "not compressed"))
            wav.writeframes(pcm.tobytes())


if __name__ == "__main__":
    render_all()
