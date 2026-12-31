"""Render the complete Orbita cycle to .scratch/record/dawn.m4a on macOS."""
from array import array
from base64 import b64decode
from pathlib import Path
from struct import iter_unpack, pack, unpack_from
import subprocess
from tempfile import TemporaryDirectory
import wave

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / '.scratch' / 'record'
RATE = 44100
TAIL = 1.75  # Fade duration used by OrbitaAudio.render.


def record(folder):
    chapters = []
    tail = ()
    options = dict(args=['--mute-audio'], downloads_path=folder)
    with sync_playwright() as pw, pw.chromium.launch(**options) as browser:
        page = browser.new_page(offline=True)
        page.set_content('<!doctype html><meta charset="utf-8"><canvas width="512" height="512"></canvas>')
        for name in ['assets/samples', 'src/score', 'src/album', 'src/audio', 'src/covers']:
            page.add_script_tag(path=ROOT / (name + '.js'))
        title, count, cover = page.evaluate('''() => {
            const {name, tracks} = OrbitaAlbum;
            const canvas = document.querySelector('canvas');
            OrbitaCovers.draw(canvas, tracks[0].score);
            return [name, tracks.length, canvas.toDataURL('image/png').split(',')[1]];
        }''')
        with wave.open(str(folder / 'master.wav'), 'wb') as master:
            master.setparams((2, 2, RATE, 0, 'NONE', 'not compressed'))
            for index in range(count):
                # Render some decay past the bar line. Only the outgoing
                # tail fades. The next downbeat always enters at full level.
                extra = TAIL if index + 1 < count else 0
                with page.expect_download(timeout=60000) as clip:
                    name, seconds = page.evaluate('''async ([index, extra]) => {
                        const {score, beats} = OrbitaAlbum.tracks[index];
                        const seconds = beats * 60 / score.bpm;
                        const notes = OrbitaScore.events(score, 0, beats)
                            .map(e => ({...e, time: e.beat * 60 / score.bpm}));
                        const wav = await new OrbitaAudio().render(notes, seconds + extra, score.space / 100);
                        const a = document.createElement('a');
                        a.href = URL.createObjectURL(wav);
                        a.download = 'part.wav';
                        a.click();
                        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
                        return [score.name, seconds];
                    }''', [index, extra])
                with wave.open(str(clip.value.path())) as part:
                    if (part.getnchannels(), part.getframerate(), part.getsampwidth()) != (2, RATE, 2):
                        raise ValueError('Expected stereo 16-bit PCM from OrbitaAudio')
                    frames = round(seconds * RATE)
                    pcm = array('h', part.readframes(frames))
                    for i, sample in enumerate(tail):
                        pcm[i] += sample
                    tail = array('h', part.readframes(round(extra * RATE)))
                clip.value.delete()
                chapters.append((name, frames))
                print(f'{master.tell() / RATE:7.3f}  {name}', flush=True)
                master.writeframesraw(pcm)
    return title, chapters, b64decode(cover)


# afconvert writes AAC with sample-accurate gapless information, but does not
# accept chapters or artwork. Keep its encoded packets and add those locally.
def u32(*values):
    return pack('>' + 'I' * len(values), *values)


def box(kind, *parts):
    data = b''.join(parts)
    return u32(len(data) + 8) + kind.encode('latin1') + data


def boxes(data):
    pos = 0
    while pos < len(data):
        size, kind = unpack_from('>I4s', data, pos)
        if not 8 <= size <= len(data) - pos:
            raise ValueError('Invalid M4A atom')
        yield kind.decode('latin1'), data[pos + 8:pos + size]
        pos += size


def chapter_track(chapters, samples, first, duration):
    # A QuickTime chapter list is a disabled timed text track, referenced
    # by the music track. Both use the same sample clock. Language is rus.
    matrix = u32(65536, 0, 0, 0, 65536, 0, 0, 0, 1 << 30)
    header = box('tkhd', u32(2, 0, 0, 2, 0, duration), bytes(16), matrix, bytes(8))
    clock = box('mdhd', u32(0, 0, 0, RATE, duration), pack('>HH', 0x4ab3, 0))
    handler = box('hdlr', bytes(8), b'text', bytes(13))
    media = box('gmhd', box('gmin', u32(0, 0x408000, 0x80008000, 0)), box('text', matrix))
    link = box('dinf', box('dref', u32(0, 1), box('url ', u32(1))))
    font = box('ftab', pack('>HHB', 1, 1, 5), b'Arial')
    style = pack('>HHHBBI', 0, 0, 1, 0, 12, 0xffffffff)
    desc = box('tx3g', u32(0, 1, 0), bytes(14), style, font)
    count = len(samples)
    table = box('stbl',
                box('stsd', u32(0, 1), desc),
                box('stts', u32(0, count), *(u32(1, n) for _, n in chapters)),
                box('stsc', u32(0, 1, 1, count, 1)),
                box('stsz', u32(0, 0, count), u32(*map(len, samples))),
                box('stco', u32(0, 1, first)))
    return box('trak', header, box('mdia', clock, handler, box('minf', media, link, table)))


def tag(encoded, title, chapters, cover):
    source = dict(boxes(encoded))
    movie = dict(boxes(source['moov']))
    old = dict(boxes(dict(boxes(movie['udta']))['meta'][4:]))
    gapless = next(data for kind, data in boxes(old['ilst'])
                   if kind == '----' and b'iTunSMPB' in data)
    counts = dict(boxes(gapless))['data'][8:].split()
    trim, frames = int(counts[1], 16), int(counts[3], 16)
    duration = sum(n for _, n in chapters)
    mvhd = movie['mvhd']
    if (frames != duration or mvhd[0] != 0 or unpack_from('>I', mvhd, 12)[0] != RATE
            or b'stco' not in movie['trak'] or b'edts' in movie['trak']):
        raise ValueError('Unexpected afconvert track layout or sample count')

    fields = [('©nam', title), ('©ART', 'Орбита'), ('©alb', title), ('aART', 'Орбита')]
    tags = [box(key, box('data', u32(1, 0), value.encode())) for key, value in fields]
    image = box('covr', box('data', u32(14, 0), cover))
    items = box('ilst', box('----', gapless), *tags, image)
    meta = box('meta', u32(0), box('hdlr', old['hdlr']), items)
    names = [b'\xfe\xff' + name.encode('utf-16-be') for name, _ in chapters]
    samples = [pack('>H', len(s)) + s for s in names]
    chapter_bytes = b''.join(samples)

    # Strip creation dates and give non-iTunes players an explicit edit list
    # to skip AAC priming. The media clock still counts all coded packets.
    header = box('mvhd', bytes(12), u32(RATE, duration), mvhd[20:-4], u32(3))
    edits = box('edts', box('elst', u32(0, 1, duration, trim, 65536)))
    reference = box('tref', box('chap', u32(2)))

    def audio(data, first):
        result = []
        for kind, body in boxes(data):
            if kind in ('mdia', 'minf', 'stbl'):
                body = audio(body, first)
            elif kind == 'tkhd':
                body = body[:4] + bytes(8) + body[12:20] + u32(duration) + body[24:]
                result.extend([box(kind, body), edits, reference])
                continue
            elif kind == 'mdhd':
                body = body[:4] + bytes(8) + body[12:]
            elif kind == 'stco':
                offsets = [n for n, in iter_unpack('>I', body[8:])]
                body = body[:8] + u32(*(first + x - offsets[0] for x in offsets))
            result.append(box(kind, body))
        return b''.join(result)

    def index(start):
        sound = box('trak', audio(movie['trak'], start + len(chapter_bytes)))
        text = chapter_track(chapters, samples, start, duration)
        return box('moov', header, sound, text, box('udta', meta))

    # Put the cover and chapters first. Compute the final chunk offsets once
    # the length of the new index is known.
    ftyp = box('ftyp', source['ftyp'])
    start = len(ftyp) + len(index(0)) + 8
    return ftyp + index(start) + box('mdat', chapter_bytes, source['mdat'])


def build():
    DEST.mkdir(parents=True, exist_ok=True)
    target = DEST / 'dawn.m4a'
    with TemporaryDirectory(dir=DEST) as temp:
        folder = Path(temp)
        title, chapters, cover = record(folder)
        aac = folder / 'music.m4a'
        subprocess.run(['afconvert', folder / 'master.wav', aac, '-f', 'm4af', '-d', 'aac',
                        '-b', '256000', '-q', '127', '-s', '2'], check=True)
        finished = folder / target.name
        finished.write_bytes(tag(aac.read_bytes(), title, chapters, cover))
        # Decode the entire file before replacing a previous successful export.
        decoded = folder / 'decoded.wav'
        subprocess.run(['afconvert', finished, decoded, '-f', 'WAVE', '-d', 'LEI16'], check=True)
        with decoded.open('rb') as wav:
            header = wav.read(4096)
        frames = sum(n for _, n in chapters)
        size, = unpack_from('<I', header, header.index(b'data') + 4)
        if size != frames * 4 or unpack_from('<HI', header, 22) != (2, RATE):
            raise ValueError('Decoded audio differs in length, channels or sample rate')
        finished.replace(target)
    print(f'{title} · {frames / RATE:.3f} s · {target}')


if __name__ == '__main__':
    build()
