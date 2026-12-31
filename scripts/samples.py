"""Pack local Sound takes for the file:// sampler. Uses the standard library."""
from array import array
import base64
import json
from pathlib import Path
import sys
import wave

base = Path(__file__).resolve().parents[1]
# Tuning measured on the sustained part of each note, onset measured on transient.
takes = [
    ('felt', 260.9, .022, 3.50),
    ('string', 130.95, .080, 3.85),
    ('glass', 1042.4, 0, 4.10),
    ('cello', 147.30, .234, 1.96),
    ('marimba', 262.30, .139, 2.04),
    ('flute', 392.12, .025, 1.96),
    ('bass', 98.72, .276, 2.45),
    ('vibraphone', 294.00, .130, 3.80),
    ('epiano', 261.62, .051, 3.25),
    ('clarinet', 222.30, .204, 3.02),
    ('violin', 295.15, .034, 2.86),
    ('kalimba', 261.13, .357, 2.39),
]
bank = []
for name, hz, start, end in takes:
    with wave.open(str(next((base/'.originals'/name).glob('*.wav')))) as w:
        assert w.getnchannels() == 2 and w.getsampwidth() == 2 and w.getframerate() == 48000
        w.setpos(round(start*48000))
        raw = array('h', w.readframes(round((end-start)*48000)))
        if sys.byteorder == 'big':
            raw.byteswap()
        mono = [(a+b)/2 for a, b in zip(raw[::2], raw[1::2])]
        if name == 'vibraphone':
            # Soften the rotor flutter on low notes. Half a rotation is
            # 43 periods here, keeping the bar's fundamental in phase.
            shift = round(43 * 48000 / hz)
            mono = [.70*a + .30*b for a, b in zip(mono, mono[shift:])]
        elif name == 'clarinet':
            # Leave space for the next breath on closely spaced notes.
            mono = [x / (1 + (i / 72000)**2) for i, x in enumerate(mono)]
        elif name == 'violin':
            # The bow starts much softer than the peak of the swell.
            mono = [x * (1 + 2.8 * max(0, 1 - i/36000)) for i, x in enumerate(mono)]
        elif name == 'kalimba':
            # Keep the metallic attack in balance with the wooden body.
            # 23 frames is half a cycle of the strong 1047 Hz partial.
            mono = [.59*a + .41*b for a, b in zip(mono, mono[23:])]
            # A short triangular low-pass rounds the thumb click.
            for _ in range(2):
                mono = [sum(mono[i:i+5])/5 for i in range(len(mono)-4)]
        gain = 30000/max(map(abs, mono))
        out = array('h', (round(x*gain*min(i/110, 1, (len(mono)-1-i)/12000)) for i, x in enumerate(mono)))
        if sys.byteorder == 'big':
            out.byteswap()
        bank.append(dict(name=name, hz=hz, rate=48000, pcm=base64.b64encode(out).decode()))
(base/'assets'/'samples.js').write_text('window.ORBIT_SAMPLES = '+json.dumps(bank)+';\n')
