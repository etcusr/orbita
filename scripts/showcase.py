"""Generate the v2 listening example through the same buttons as a user."""
from pathlib import Path
import argparse
import json

from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
MESSAGE = 'Сыграй со мной. Нажми 4 и 8 вместе, затем 3, 2 и снова 4.'


def assemble(folder):
    folder.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw, pw.chromium.launch(args=['--mute-audio']) as browser:
        ctx = browser.new_context(offline=True, viewport=dict(width=1440, height=900))
        faults = []
        ctx.on('weberror', lambda event: faults.append(str(event.error)))
        p = ctx.new_page()
        p.goto((ROOT/'index.html').as_uri()+'#studio')
        p.evaluate('document.fonts.ready')
        expect(p.locator('#title')).to_have_text('Кассиопея')
        p.keyboard.press('ArrowLeft')
        expect(p.locator('#title')).to_have_text('После полуночи')
        expect(p.locator('#pads .pad')).to_have_count(8)
        expect(p.locator('#looper')).to_be_visible()
        for kind in ['json', 'html', 'video']:
            p.click('#export')
            p.click('[data-type="'+kind+'"]')
            if kind == 'html':
                p.fill('#message', MESSAGE)
            if kind == 'video':
                expect(p.locator('#output-type')).to_contain_text('1280 × 720')
                expect(p.locator('[data-seconds="30"]')).to_have_attribute('aria-pressed','true')
            with p.expect_download(timeout=120000) as download:
                p.click('#download')
            file = download.value
            suffix = Path(file.suggested_filename).suffix
            path = folder / ('midnight' + suffix)
            file.save_as(path)
            print(path.name, path.stat().st_size)
        saved = json.loads((folder/'midnight.json').read_text())
        assert saved['score'] == p.evaluate('OrbitaScore.presets.at(-1)')
        card = ctx.new_page()
        card.goto((folder/'midnight.html').resolve().as_uri())
        card.evaluate('document.fonts.ready')
        expect(card.locator('#message')).to_have_text(MESSAGE)
        expect(card.locator('#pads .pad')).to_have_count(8)
        assert card.evaluate('JSON.parse(document.getElementById("letter").textContent).score') == saved['score']
        for key in ['Digit8','KeyK','Numpad8']:
            card.keyboard.down(key)
            expect(card.locator('.held kbd')).to_have_text('8')
            card.keyboard.up(key)
        card.keyboard.press('Space')
        expect(card.locator('#play-label')).to_have_text('Пауза')
        card.keyboard.press('Space')
        card.close()
        ctx.close()
        assert not faults, faults


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path, nargs='?', default=ROOT/'.scratch'/'showcase')
    assemble(parser.parse_args().folder)
