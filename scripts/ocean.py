"""Generate the lunar ocean materials offline with the scene's own painter."""
from pathlib import Path
import argparse
from base64 import b64decode
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def generate(target):
    with sync_playwright() as pw, pw.chromium.launch(args=['--mute-audio', '--disable-webgl', '--disable-gpu']) as browser:
        page = browser.new_page(offline=True)
        page.add_script_tag(path=str(ROOT / 'src/ocean.js'))
        encoded = page.evaluate("""() => {
            const canvas = OrbitaOcean.bake();
            const result = canvas.toDataURL('image/webp', .88);
            if (!result.startsWith('data:image/webp;base64,')) throw Error('WebP unavailable');
            return result.split(',')[1];
        }""")
        target.write_bytes(b64decode(encoded))
        print(target, target.stat().st_size)


if __name__ == '__main__':
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument('output', type=Path, nargs='?', default=ROOT / 'assets/ocean.webp')
    generate(args.parse_args().output)
