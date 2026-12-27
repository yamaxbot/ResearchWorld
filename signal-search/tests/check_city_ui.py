"""Optional end-to-end check for a published release with observations and Chrome."""
import json
import os
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright
from researchworld.server import Handler, LocalHTTPServer, release_folder


def main():
    folder = release_folder()
    assert folder is not None, 'No local or bundled release available'
    release = folder.name
    checked = {}
    for path in folder.glob('*/*.json'):
        city = json.loads(path.read_text(encoding='utf8'))
        assert city['releaseId'] == release
        for tech in city['technologies']:
            insights = tech['insights']
            assert insights['asOf'] == tech['analytics']['windowEnd']
            assert insights['cited'] <= insights['sample']
            assert len(insights['activity']) in (0, 3)
            assert all(m['url'].startswith('https://') for m in insights['metrics'].values())
            checked[tech['id']] = insights
    print(len(checked), 'topics')
    with LocalHTTPServer(('127.0.0.1', 0), Handler) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever, daemon=True).start()
        app = f'http://127.0.0.1:{server.server_port}/game/web/'
        browser = pw.chromium.launch(channel='chrome', headless=True,
            args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        page = browser.new_page(viewport={'width': 1440, 'height': 900})
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(app+'tests/test-runner.html')
        tests = page.wait_for_function('window.__TEST_RESULTS__').json_value()
        print(tests['passed'], '/', tests['total'])
        assert not tests['failed'], tests['results']
        page.goto(app+'#/demo')
        page.wait_for_selector('#catalog-grid .city-card')
        assert page.locator('#catalog-view').is_visible()
        assert page.locator('#city-view canvas').count() == 0
        assert page.locator('a[href="#/demo"]').count() == 0
        page.goto(app+'#/my-city')
        page.wait_for_selector('#city-view canvas')
        page.wait_for_selector('#city-loading', state='hidden')
        assert page.locator('body').get_attribute('data-city-mode') == 'custom'
        page.goto(app+'#/city/artificial-intelligence/weak')
        page.wait_for_selector('canvas')
        geometry = page.evaluate("async()=> (await import('./tests/geometry.js')).audit()")
        assert geometry['examined'] > 0 and geometry['minGap'] > 0
        print(geometry)
        page.wait_for_selector('#city-loading', state='hidden')
        for layer in ('potential', 'fwci', 'funding'):
            page.select_option('#rw-layer', layer)
            page.wait_for_timeout(300)
            assert page.locator('html').get_attribute('data-rw-layer') == layer
        if os.getenv('RW_SHOTS'):
            page.screenshot(path=Path(os.environ['RW_SHOTS'])/'layers.png')
        page.click('#btn-toggle-list')
        page.select_option('#signal-filter', '*')
        assert page.locator('.tech-list-btn:visible').count()
        page.locator('.tech-list-btn:visible').first.click()
        page.wait_for_selector('.rw-hypothesis')
        page.locator('[data-insight="funding"] summary').first.click()
        if os.getenv('RW_SHOTS'):
            page.screenshot(path=Path(os.environ['RW_SHOTS'])/'analytics.png')
        page.goto(app+'#/city/artificial-intelligence/popular')
        page.wait_for_function("document.querySelector('#rw-layer option[value=investment]').disabled === false")
        page.wait_for_selector('#city-loading', state='hidden')
        for layer in ('popularity', 'potential', 'fwci', 'funding', 'investment', 'patents', 'vacancies'):
            page.select_option('#rw-layer', layer, timeout=5000)
            page.wait_for_timeout(250)
            assert page.locator('html').get_attribute('data-rw-layer') == layer
        assert page.locator('.city-switch a:visible').count() == 2
        page.click('#btn-toggle-list')
        links = page.locator('.tech-list-btn')
        assert links.count() > 13
        assert page.locator('.tech-list-btn[data-technology-id="T12026"]').count() == 1
        page.goto(app+'#/city/artificial-intelligence/all?tech=T11612')
        page.wait_for_function("location.hash.includes('/weak?tech=T11612') && document.querySelector('#city-loading').hidden")
        assert 'Данные' in page.locator('#rw-coverage').inner_text()
        assert page.locator('#webgl-fallback').is_hidden()
        assert not errors, errors
        browser.close()
        server.shutdown()


if __name__ == '__main__':
    main()
