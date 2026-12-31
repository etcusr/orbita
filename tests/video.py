"""Export and decode a clip from the offline build. Run python3 tests/video.py."""
import re
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import expect, sync_playwright
from browser import ERRORS, NETWORK, open_test, state


def solo(page):
    # Leave the first beat empty. Any preset music leaking into the solo
    # or a shifted soundtrack will be audible in the decoded waveform.
    page.click('#mute')
    page.click('#loop-open')
    page.select_option('#loop-length', '4')
    page.select_option('#grid', '1')
    page.click('#solo')
    page.locator('#piano-roll').focus()
    for key in ['Home', 'ArrowRight', 'Enter', 'ArrowDown', 'ArrowRight', 'Enter']:
        page.keyboard.press(key)
    piece = state(page)['score']
    assert piece['loop']['solo']
    assert [n['beat'] for n in piece['loop']['notes']] == [1, 2]
    return piece


def open_video(page):
    page.click('#export')
    page.click('[data-type="video"]')
    expect(page.locator('[data-type="video"]')).to_have_attribute('aria-pressed', 'true')
    expect(page.locator('[data-seconds="60"]')).to_be_visible()
    expect(page.locator('[data-seconds="120"]')).to_be_hidden()
    status = page.locator('#output-type')
    expect(status).to_have_text(re.compile(r'^(MP4|WebM|Браузер не умеет)'))
    return status.inner_text()


def unavailable(page):
    expect(page.locator('#output-type')).to_contain_text('Браузер не умеет записывать видео')
    expect(page.locator('#download')).to_be_disabled()
    expect(page.locator('#film-preview')).to_be_hidden()
    page.click('[data-type="wav"]')
    expect(page.locator('#download')).to_be_enabled()
    expect(page.locator('#download')).to_contain_text('WAV')
    print('Without a video encoder, the dialog explains the limitation and offers WAV')


def cancel(page, escape):
    page.click('#download')
    expect(page.locator('#cancel-film')).to_be_visible()
    # Audio encoding occupies the first 8%. Cancel during frame production.
    expect(page.locator('#film-meter')).to_have_attribute('value', re.compile(r'^0\.[1-9]'), timeout=15000)
    for selector in ['#download', '#titled', '[data-format="tall"]', '[data-type="wav"]']:
        expect(page.locator(selector)).to_be_disabled()
    if escape:
        page.keyboard.press('Escape')
        expect(page.locator('#dialog')).to_be_hidden()
    else:
        page.click('#cancel-film')
        expect(page.locator('#film-progress')).to_be_hidden()
        expect(page.locator('#dialog')).to_be_visible()
        expect(page.locator('#download')).to_be_enabled()
        expect(page.locator('#render-error')).to_be_hidden()


def portrait(page):
    page.click('[data-seconds="15"]')
    expect(page.locator('[data-seconds="15"]')).to_have_attribute('aria-pressed', 'true')
    page.click('[data-format="tall"]')
    expect(page.locator('[data-format="tall"]')).to_have_attribute('aria-pressed', 'true')
    expect(page.locator('#output-type')).to_contain_text('720 × 1280')
    preview = page.locator('#film-preview')
    expect(preview).to_be_visible()
    assert preview.evaluate('c => [c.width,c.height]') == [720, 1280]
    title = page.locator('#titled')
    expect(title).to_be_checked()

    def lettering():
        expect(page.locator('#download')).to_be_enabled()
        # Count bright text pixels at the bottom of the actual preview.
        return preview.evaluate('''c => {
            const data = c.getContext('2d').getImageData(0, 940, c.width, 160).data;
            return data.reduce((n, v, i) => n + (i % 4 === 0 && v > 200), 0);
        }''')

    bright = lettering()
    title.uncheck()
    assert bright > lettering() + 100
    title.check()
    assert lettering() > 100


def decode(ctx, path, beat):
    # Feed the saved file back to Chromium, independent of the app's canvas
    # and WAV. Seek without playback and decode audio into an offline buffer.
    page = ctx.new_page()
    page.set_content('<input type="file"><video muted preload="auto"></video>')
    page.set_input_files('input', path)
    result = page.evaluate('''async () => {
        const file = document.querySelector('input').files[0];
        const video = document.querySelector('video');
        const url = URL.createObjectURL(file);
        const canvas = document.createElement('canvas');
        canvas.width = 180; canvas.height = 320;
        const c = canvas.getContext('2d', {willReadFrequently:true});
        function frame(time) {
            return new Promise(resolve => {
                video.onseeked = () => {
                    c.drawImage(video, 0, 0, canvas.width, canvas.height);
                    resolve(c.getImageData(0, 0, canvas.width, canvas.height).data);
                };
                video.currentTime = time;
            });
        }
        let timer;
        const failed = new Promise((_, reject) => {
            timer = setTimeout(() => reject(Error('Media decode timed out')), 15000);
            video.onerror = () => reject(Error(video.error.message));
        });
        async function read() {
            await new Promise(resolve => { video.onloadeddata = resolve; video.src = url; });
            const a = await frame(.4), b = await frame(12.5);
            const audio = await new OfflineAudioContext(2, 1, 44100).decodeAudioData(await file.arrayBuffer());
            const left = audio.getChannelData(0), right = audio.getChannelData(1);
            return {
                size: [video.videoWidth, video.videoHeight],
                video: video.duration, audio: audio.duration, channels: audio.numberOfChannels,
                motion: a.reduce((n, v, i) => n + (i % 4 === 0 && Math.abs(v - b[i]) > 50), 0),
                lettering: a.subarray(235*180*4,275*180*4).some((v,i) => i % 4 === 0 && v > 200),
                onset: left.findIndex(v => Math.abs(v) > .01) / audio.sampleRate,
                stereo: left.some((v, i) => Math.abs(v - right[i]) > .01),
                repeat: left.subarray(10 * audio.sampleRate).some(v => Math.abs(v) > .01)
            };
        }
        try { return await Promise.race([read(), failed]); }
        finally { clearTimeout(timer); URL.revokeObjectURL(url); }
    }''')
    page.close()
    print(path.suffix, path.stat().st_size, 'bytes', result)
    assert result['size'] == [720, 1280] and result['motion'] > 10 and result['lettering']
    assert all(abs(result[k] - 15) < 1 / 30 for k in ['video', 'audio'])
    assert result['channels'] == 2 and result['stereo'] and result['repeat']
    assert abs(result['onset'] - beat) < 1 / 30


def check_clip(ctx, folder):
    page = open_test(ctx)
    downloads = []
    page.on('download', lambda file: downloads.append(file.suggested_filename))
    piece = solo(page)
    status = open_video(page)
    if status.startswith('Браузер'):
        unavailable(page)
        print('SKIP clip decoding: this Chromium has no supported audio/video encoder pair')
        return
    assert '1280 × 720' in status
    wide = page.locator('#film-preview')
    expect(wide).to_be_visible()
    assert wide.evaluate('c => [c.width,c.height]') == [1280, 720]
    page.click('[data-seconds="60"]')
    expect(page.locator('[data-seconds="60"]')).to_have_attribute('aria-pressed', 'true')
    assert page.evaluate('new Set([...document.querySelectorAll("#lengths button:not([hidden])")].map(b=>b.offsetTop)).size===1')
    expect(page.locator('#download')).to_be_enabled()
    cancel(page, escape=False)
    cancel(page, escape=True)
    assert not downloads
    open_video(page)
    portrait(page)
    format_name = page.inner_text('#output-type').split()[0].lower()
    with page.expect_download(timeout=60000) as ready:
        page.click('#download')
    clip = ready.value
    path = folder / clip.suggested_filename
    assert format_name in ('mp4', 'webm') and path.name == piece['name'] + '.' + format_name
    clip.save_as(path)
    expect(page.locator('#dialog')).to_be_hidden()
    decode(ctx, path, 60 / piece['bpm'])
    assert downloads == [path.name], downloads
    assert state(page)['score'] == piece


if __name__ == '__main__':
    with TemporaryDirectory() as temp, sync_playwright() as pw:
        with pw.chromium.launch(args=['--mute-audio']) as browser:
            print('Chromium', browser.version)
            with browser.new_context(offline=True) as ctx:
                check_clip(ctx, Path(temp))
            with browser.new_context(offline=True) as ctx:
                ctx.add_init_script('Object.defineProperty(window,"VideoEncoder",{value:undefined})')
                page = open_test(ctx)
                open_video(page)
                unavailable(page)
    assert not ERRORS, ERRORS
    assert not NETWORK, NETWORK
    print('No JS errors or external requests')
