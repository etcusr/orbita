"""Render an Orbita album on macOS or relabel its released M4A without re-encoding."""
import argparse
import json
from array import array
from base64 import b64decode
from pathlib import Path
from struct import iter_unpack, pack, unpack_from
import subprocess
from tempfile import TemporaryDirectory
import wave

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / '.scratch' / 'record'
RATE = 44100
TAIL = 1.75  # Fade duration used by OrbitaAudio.render.
RELEASES = {
    'night': ('Ночная линия', 5),
    'dawn': ('До рассвета', 6),
    'windows': ('Синие окна', 3),
    'classic': ('Классика', 8),
}


def record(folder, album='dawn'):
    from playwright.sync_api import sync_playwright

    chapters = []
    tail = ()
    options = dict(args=['--mute-audio'], downloads_path=folder)
    with sync_playwright() as pw, pw.chromium.launch(**options) as browser:
        page = browser.new_page(offline=True)
        page.set_content('<!doctype html><meta charset="utf-8"><canvas width="512" height="512"></canvas>')
        for name in ['assets/samples', 'src/score', 'src/arrange', 'src/night', 'src/standard',
                     'src/album', 'src/synth', 'src/audio', 'src/covers']:
            page.add_script_tag(path=ROOT / (name + '.js'))
        collection = 'tracks' if album == 'dawn' else album
        title, count, cover = page.evaluate('''key => {
            const name = key === 'tracks' ? OrbitaAlbum.name : OrbitaAlbum[key+'Name'];
            const tracks = OrbitaAlbum[key];
            // Classics uses the original sketch titles in order, starting with Cassiopeia.
            if (key === 'classic' && tracks.some((t,i) => t.score.name !== OrbitaScore.presets[i]?.name))
                throw Error('Unexpected chapter order for Classics');
            const canvas = document.querySelector('canvas');
            OrbitaCovers.draw(canvas, tracks[0].score);
            return [name, tracks.length, canvas.toDataURL('image/png').split(',')[1]];
        }''', collection)
        if (title, count) != RELEASES[album]:
            raise ValueError(f'Unexpected title or track count for {album}')
        with wave.open(str(folder / 'master.wav'), 'wb') as master:
            master.setparams((2, 2, RATE, 0, 'NONE', 'not compressed'))
            for index in range(count):
                # Render some decay past the bar line. Only the outgoing
                # tail fades. The next downbeat always enters at full level.
                extra = TAIL if index + 1 < count else 0
                with page.expect_download(timeout=60000) as clip:
                    name, seconds = page.evaluate('''async ([key, index, extra]) => {
                        const {score, beats} = OrbitaAlbum[key][index];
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
                    }''', [collection, index, extra])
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


def sample_table(track):
    for kind in ('mdia', 'minf', 'stbl'):
        track = dict(boxes(track))[kind]
    return dict(boxes(track))


def first_packet(track):
    return unpack_from('>I', sample_table(track)['stco'], 8)[0]


def unpack_release(encoded, expected_title=None):
    """Read the layout produced here: one text chunk, then contiguous AAC."""
    source = dict(boxes(encoded))
    movie = dict(boxes(source['moov']))
    music, text = [data for kind, data in boxes(source['moov']) if kind == 'trak']
    first = first_packet(music)
    pos = first_packet(text)
    if pos != len(encoded) - len(source['mdat']) or not pos < first < len(encoded):
        raise ValueError('Unexpected album media layout')
    table = sample_table(text)
    chapters = []
    sizes = []
    for count, duration in iter_unpack('>II', table['stts'][8:]):
        size, = unpack_from('>H', encoded, pos)
        if count != 1 or not duration or pos + size + 2 > first:
            raise ValueError('Unexpected chapter sample')
        name = encoded[pos + 2:pos + 2 + size].decode('utf-16')
        if not name.strip():
            raise ValueError('Missing chapter name')
        chapters.append((name, duration))
        sizes.append(2 + size)
        pos += 2 + size
    if (table['stts'][:8] != u32(0, len(chapters))
            or table['stsz'] != u32(0, 0, len(chapters), *sizes)):
        raise ValueError('Inconsistent chapter timing or sample sizes')
    if pos != first:
        raise ValueError('Unexpected data between chapters and music')
    meta = dict(boxes(dict(boxes(movie['udta']))['meta'][4:]))
    items = dict(boxes(meta['ilst']))
    if expected_title is not None and dict(boxes(items['©nam']))['data'][8:] != expected_title.encode():
        raise ValueError('Unexpected album title')
    artwork = items['covr']
    cover = dict(boxes(artwork))['data'][8:]
    return chapters, cover, encoded[first:]


def chapter_track(chapters, samples, first, duration, language):
    # A QuickTime chapter list is a disabled timed text track, referenced
    # by the music track. Both use the same sample clock.
    matrix = u32(65536, 0, 0, 0, 65536, 0, 0, 0, 1 << 30)
    header = box('tkhd', u32(2, 0, 0, 2, 0, duration), bytes(16), matrix, bytes(8))
    code = {'rus': 0x4ab3, 'eng': 0x15c7}[language]
    clock = box('mdhd', u32(0, 0, 0, RATE, duration), pack('>HH', code, 0))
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


def tag(encoded, title, chapters, cover, artist='Орбита', language='rus'):
    source = dict(boxes(encoded))
    tracks = [data for kind, data in boxes(source['moov']) if kind == 'trak']
    movie = dict(boxes(source['moov']))
    sound = tracks[0]
    if len(tracks) == 2:
        # This is our existing release. Skip the text samples at the start
        # of its media data and rebuild the chapter reference and edit list.
        source['mdat'] = encoded[first_packet(sound):]
        sound = b''.join(box(k, v) for k, v in boxes(sound) if k not in ('edts', 'tref'))
    old = dict(boxes(dict(boxes(movie['udta']))['meta'][4:]))
    gapless = next(data for kind, data in boxes(old['ilst'])
                   if kind == '----' and b'iTunSMPB' in data)
    counts = dict(boxes(gapless))['data'][8:].split()
    trim, frames = int(counts[1], 16), int(counts[3], 16)
    duration = sum(n for _, n in chapters)
    mvhd = movie['mvhd']
    if (frames != duration or mvhd[0] != 0 or unpack_from('>I', mvhd, 12)[0] != RATE
            or b'stco' not in sound or b'edts' in sound):
        raise ValueError('Unexpected afconvert track layout or sample count')

    fields = [('©nam', title), ('©ART', artist), ('©alb', title), ('aART', artist)]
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
        music = box('trak', audio(sound, start + len(chapter_bytes)))
        text = chapter_track(chapters, samples, start, duration, language)
        return box('moov', header, music, text, box('udta', meta))

    # Put the cover and chapters first. Compute the final chunk offsets once
    # the length of the new index is known.
    ftyp = box('ftyp', source['ftyp'])
    start = len(ftyp) + len(index(0)) + 8
    return ftyp + index(start) + box('mdat', chapter_bytes, source['mdat'])


def english(album='dawn'):
    # Use the shipped recording as the authority for timing, audio and art.
    # No browser, external tools or additional compression are involved.
    title, count = RELEASES[album]
    source = ROOT / 'examples' / f'{album}.m4a'
    target = source.with_name(f'{album}-en.m4a')
    original = source.read_bytes()
    chapters, cover, packets = unpack_release(original, title)
    if len(chapters) != count:
        raise ValueError(f'Expected {count} chapters for {album}')
    labels = json.loads((ROOT / 'locales' / 'en.json').read_text('utf-8'))
    translated = [(labels[name], frames) for name, frames in chapters]
    result = tag(original, labels[title], translated, cover, artist=labels['Орбита'], language='eng')
    if unpack_release(result, labels[title]) != (translated, cover, packets):
        raise ValueError('The translated chapters, cover or AAC packets differ')
    DEST.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=DEST) as temp:
        copy = Path(temp) / target.name
        copy.write_bytes(result)
        copy.replace(target)
    print(f'{target} · {len(chapters)} chapters · {len(packets)} unchanged audio bytes')


def build(album='dawn'):
    DEST.mkdir(parents=True, exist_ok=True)
    target = DEST / f'{album}.m4a'
    with TemporaryDirectory(dir=DEST) as temp:
        folder = Path(temp)
        title, chapters, cover = record(folder, album)
        aac = folder / 'music.m4a'
        subprocess.run(['afconvert', folder / 'master.wav', aac, '-f', 'm4af', '-d', 'aac',
                        '-b', '256000', '-q', '127', '-s', '2'], check=True)
        finished = folder / target.name
        encoded = aac.read_bytes()
        result = tag(encoded, title, chapters, cover)
        if unpack_release(result, title) != (chapters, cover, dict(boxes(encoded))['mdat']):
            raise ValueError('The recorded chapters, cover or AAC packets differ')
        finished.write_bytes(result)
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
    parser = argparse.ArgumentParser(description=__doc__)
    select = parser.add_mutually_exclusive_group()
    parser.set_defaults(album='dawn')
    for key, name in [('night', 'Night Line'), ('windows', 'Blue Windows'), ('classic', 'Classics')]:
        select.add_argument('--' + key, action='store_const', const=key, dest='album',
                            help=f'Use {name} instead of Before Dawn')
    parser.add_argument('--english', action='store_true', help='Relabel examples/ALBUM.m4a as examples/ALBUM-en.m4a')
    args = parser.parse_args()
    if args.english:
        english(args.album)
    else:
        build(args.album)
